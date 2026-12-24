// One attempt at a stage: ready, 3-2-1, driving, then finished or wrapped round a tree.
// Pure rules and physics. Whoever sits in the seats (you or the AI) just supplies inputs.
import { clamp, wrapAngle, lerp } from './math.js';
import { Vehicle, WRECK_SPEED } from './vehicle.js';
import { Cabin } from './cabin.js';

export const TICK = 1 / 120;
const COUNTDOWN = 3;
const WEDGED = 10;             // s of trying in vain before we call it a day
const IDLE_DRIVER = { steer: 0, throttle: 0, brake: 0, handbrake: false };
const NO_NAV = { toggleTablet: false, holdKnob: false, doorTarget: null };

/** @typedef {import('../types').Run} Run */
/** @implements {Run} */
export class RunSim {
  /**
   * @param {import('../types').Stage} stage
   * @param {Partial<import('../types').RunOptions>} [options]
   */
  constructor(stage, options = {}) {
    this.stage = stage;
    this.options = { mud: true, door: true, seed: 1, ...options };
    this.car = new Vehicle(stage);
    this.cabin = new Cabin(this.options.seed);
    /** @type {import('../types').GameEvent[]} */
    this.events = [];
    this.pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
    this.restart();
  }

  restart() {
    this.car.reset();
    this.cabin.reset();
    this.events.length = 0;
    /** @type {import('../types').RunPhase} */
    this.phase = 'ready';
    this.phaseTime = 0;
    this.time = 0;
    /** @type {import('../types').WreckKind | null} */
    this.wreck = null;
    this.wreckThing = -2;
    this.stage.locate(this.car.pos.x, this.car.pos.z, this.stage.spawnS, this.pos);
    this.s = this.pos.s; this.lat = this.pos.lat; this.offRoad = 0;
    this.best = this.s;            // furthest point reached by actually driving there
    this.offFlag = false; this.offTime = 0; this.rollTime = 0;
    this.wet = false;              // in the sea
    this.trying = 0; this.triedAt = { x: 0, z: 0 };        // s with a foot down and not a metre to show for it, and where that began
    this.dropped = 0;              // how many of the things from the sky have come down
    this.car.held = true;
  }

  ready() { if (this.phase === 'ready') { this._phase('countdown'); this.events.push({ type: 'count', n: COUNTDOWN }); } }

  _phase(p) { this.phase = p; this.phaseTime = 0; this.events.push({ type: 'phase', phase: p }); }

  drainEvents() { const e = this.events; this.events = []; return e; }

  /**
   * @param {number} dt always TICK
   * @param {import('../types').DriverInput} driver
   * @param {import('../types').NavInput} nav
   */
  step(dt, driver, nav) {
    const { car, cabin, stage } = this;
    const before = this.phaseTime;
    this.phaseTime += dt;
    let input = driver || IDLE_DRIVER;
    if (this.phase === 'countdown') {
      const n0 = Math.max(0, Math.ceil(COUNTDOWN - before)), n1 = Math.max(0, Math.ceil(COUNTDOWN - this.phaseTime));
      if (n1 !== n0) this.events.push({ type: 'count', n: n1 });
      if (this.phaseTime >= COUNTDOWN) { this._phase('running'); car.held = false; }
    } else if (this.phase === 'running') this.time += dt;
    else if (this.phase === 'wrecked') input = { steer: car.steer, throttle: 0, brake: 0.3, handbrake: false };        // any harder and, once it stands, that means reverse
    else if (this.phase === 'finished') input = this._rollOut();

    car.step(dt, input);
    cabin.step(dt, car, this.phase === 'wrecked' ? NO_NAV : nav || NO_NAV, this.options);

    stage.locate(car.pos.x, car.pos.z, this.s, this.pos);
    this.lat = this.pos.lat;
    this.offRoad = Math.max(0, this.pos.edge);
    // no driving straight through the forest to the finish: progress only counts if it is continuous
    const skipped = this.pos.s - this.s > 40;
    if (!skipped) this.s = this.pos.s;
    this.best = Math.max(this.best, this.s);

    const { place, drops } = stage;
    if (this.phase === 'running' && this.options.mud) {
      while (this.dropped < drops.length && this.s >= drops[this.dropped].s) cabin.hit(drops[this.dropped++].amount);
      if (place.weather) cabin.weather(dt, place.weather * (1 + 1.5 * stage.front(this.s)));
    }
    if (stage.water !== null && !this.wet && car.pos.y + 0.35 < stage.water) {
      // straight off the quay, or some time after it went over the edge
      const speed = Math.hypot(car.vel.x, car.vel.y, car.vel.z);
      this.wet = true;
      this.events.push({ type: 'water', speed });
      this._wreck('fall', speed, -3);
    }
    if (this.phase === 'running') {
      if (place.fall && car.pos.y < stage.py[Math.round(this.s / stage.ds)] - place.fall) this._wreck('fall', Math.abs(car.vel.y));
      for (const e of car.events) if (e.type === 'impact' && e.what !== 'ground' && e.speed >= WRECK_SPEED) { this._wreck('tree', e.speed, e.thing); break; }
      if (car.bogged) {
        // nose first into a bank of snow. The rest of it is on the windscreen
        this._wreck('tree', car.speed, -1);
        if (this.options.mud) for (let i = 0; i < 4; i++) cabin.hit(1);
      }
      this.rollTime = car.upY < 0.25 && Math.abs(car.speed) < 6 ? this.rollTime + dt : 0;
      if (this.rollTime > 1.4) this._wreck('roll', 0);
      const off = this.offFlag ? this.offRoad > 0.3 : this.offRoad > 1.1;
      if (off !== this.offFlag) { this.offFlag = off; this.events.push({ type: 'offRoad', on: off }); }
      this.offTime = this.offRoad > 9 ? this.offTime + dt : 0;
      if (Math.hypot(car.pos.x - this.triedAt.x, car.pos.z - this.triedAt.z) > 1.2) { this.trying = 0; this.triedAt.x = car.pos.x; this.triedAt.z = car.pos.z; } else if (!input.handbrake && Math.max(input.throttle, input.brake) > 0.4) this.trying += dt;
      if (this.trying > WEDGED) this._wreck('lost', 0, -4);
      if (skipped || this.offRoad > (place.lostBeyond ?? 38) || this.offTime > (place.lostAfter ?? 14)) this._wreck('lost', 0);
      if (this.phase === 'running' && this.s >= stage.finishS) {
        this._phase('finished');
        this.events.push({ type: 'finish', time: this.time });
      }
    }
    if (car.events.length) { this.events.push(...car.events); car.events.length = 0; }
    if (cabin.events.length) { this.events.push(...cabin.events); cabin.events.length = 0; }
  }

  _wreck(kind, speed, thing = -2) {
    if (this.phase !== 'running') return;
    this.wreck = kind;
    this.wreckThing = thing;
    this._phase('wrecked');
    this.events.push({ type: 'wreck', kind, speed, thing });
  }

  /** After the line: whoever was driving, bring it to a tidy stop. */
  _rollOut() {
    const { car, stage } = this;
    const t = stage.at(this.pos.s + clamp(4 + car.speed * 0.45, 5, 18), _at);
    const want = wrapAngle(Math.atan2(-(t.x - car.pos.x), -(t.z - car.pos.z)) - car.yaw);
    return { steer: clamp(want * 3, -1, 1), throttle: 0, brake: car.speed > 0.5 ? lerp(0.35, 0.8, clamp((this.s - stage.finishS) / 60, 0, 1)) : 0.2, handbrake: car.speed < 1 };
  }
}
const _at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 };
