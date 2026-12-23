// Everything the car rolls over and pushes through: gravel, verge, mud, air, and all the loose bits that shake.
// Left and right wheels are separate, so putting two wheels on the grass sounds like exactly that.
import { along, db, Dial, filter, gain, chain } from './dial.js';
import { smoothstep as smooth } from '../core/math.js';
import { Bed } from './places/bed.js';
import { Country } from './places/country.js';
import { PLACES, Spot, nearness } from './seat.js';

/** [m/s, dB] */
const ROLL = [[0, -60], [0.8, -34], [2.5, -21], [6, -11], [12, -5], [20, -1], [30, 2.5], [40, 4]];
const RUSH = [[0, -70], [5, -40], [12, -24], [20, -14], [30, -6], [40, -1]];

/** Overall balance, set by measuring each layer alone against the engine (see tools/sfx/scenes.js, 'steady'). */
export const LEVEL = { slow: db(-6), fast: db(-9), slide: db(-6), verge: db(-7), mud: db(-8), stones: db(-12), wind: db(-2), rattle: db(-3), door: db(1), flap: db(-7), creak: db(-8), motor: db(-20), steam: db(-18) };
/**
 * How the tyres behave: what a map may have different from the forest.
 * slow, fast, slide, verge, mud, stones: [playback rate at a standstill, more of it per m/s]
 */
const TYRES = {
  roll: ROLL,
  slow: [0.72, 0.045], fast: [0.74, 0.0145], slide: [0.82, 0.012], verge: [0.75, 0.018], mud: [0.75, 0.02], stones: [0.85, 0.014],
  /** m/s between which single stones melt into a roar */
  melt: [4, 13],
  /** Hz: what the tin shell keeps out */
  shell: 4300,
  /** how often one stone is big enough to notice, against gravel */
  pelt: 1,
  /** dB on every bump that comes through the shell */
  thud: 0,
};
/** @typedef {typeof TYRES} Tyres */
/**
 * What the two wheels on one side of the car are doing, all 0..1 unless it says otherwise.
 * @typedef {object} Side
 * @property {number} road on the road @property {number} soft beside it @property {number} country how much of that is not even verge any more @property {number} wet in a nasty patch
 * @property {number} touch wheels on the ground @property {number} slip @property {number} slide @property {number} weight N @property {number} near how close to your ear
 */

/** How much of the road noise goes round the cabin before it reaches you. */
const ROOM = 0.3;

export class RoadSound {
  /**
   * @param {BaseAudioContext} ctx
   * @param {import('./mixer.js').Mixer} mixer
   * @param {import('./bank.js').Bank} bank
   * @param {import('./hits.js').Hits} hits
   * @param {import('../core/math.js').Rng} rng
   */
  constructor(ctx, mixer, bank, hits, rng) {
    this.ctx = ctx; this.mixer = mixer; this.hits = hits; this.rng = rng;
    this.bank = bank;
    this.level = LEVEL; this.tyres = TYRES;
    /** What is only there on this map. @type {import('./places/country.js').Country | null} */
    this.country = null;
    /** @type {Bed[]} */
    this.beds = [];
    /** A loop that runs all the time at some level, often zero. Two copies of the same one start in different places, so left and right never match. */
    const bed = (name, out, glide = 0.05) => {
      const b = new Bed(ctx, name, out, glide, (this.beds.length * 0.382) % 1);
      b.play(bank.loops[name]);
      this.beds.push(b);
      return b;
    };

    this.spots = [];
    const spot = (place, out, width) => { const s = new Spot(ctx, place, out, width); this.spots.push(s); return s; };

    // A tin shell keeps the brightest part of the road noise out, until a door is open.
    this.sides = [PLACES.leftWheels, PLACES.rightWheels].map((place) => {
      const s = spot(place, mixer.car, 0.62);
      const shell = filter(ctx, 'lowpass', 4300, 0.5);
      const send = gain(ctx, ROOM);
      shell.connect(s.input); shell.connect(send); send.connect(mixer.cabinIn);
      return {
        spot: s, tin: shell, shell: new Dial(shell.frequency, 4300, 0.06, 0.03),
        /** @type {Side} */ feel: { road: 0, soft: 0, country: 0, wet: 0, touch: 0, slip: 0, slide: 0, weight: 0, near: 1 },
        slow: bed('gravel_slow', shell, 0.04), fast: bed('gravel_fast', shell, 0.04), slide: bed('slide', shell, 0.035),
        verge: bed('verge', shell, 0.05), mud: bed('mud', shell, 0.04), stones: bed('stones', shell, 0.06),
      };
    });

    const ahead = gain(ctx);
    ahead.connect(mixer.car);
    const leftAir = ctx.createStereoPanner(), rightAir = ctx.createStereoPanner();
    leftAir.pan.value = -0.7; rightAir.pan.value = 0.7;
    leftAir.connect(ahead); rightAir.connect(ahead);
    this.air = [bed('wind', leftAir, 0.12), bed('wind', rightAir, 0.12)];
    this.bits = [bed('rattle', leftAir, 0.05), bed('rattle', rightAir, 0.05)];

    const door = spot(PLACES.door, mixer.car, 0.7);
    this.doorAir = bed('door_wind', door.input, 0.05);
    this.doorAir2 = bed('door_wind', rightAir, 0.05);
    this.flap = bed('flap', door.input, 0.04);
    this.flap.node.connect(mixer.cabinIn);
    this.creak = bed('creak', door.input, 0.03);
    this.creak.node.connect(mixer.cabinIn);

    const dash = spot(PLACES.wipers, mixer.car, 0.5);
    this.motor = bed('wiper_motor', dash.input, 0.05);
    this.motor.node.connect(mixer.cabinIn);

    const nose = gain(ctx);
    chain(nose, filter(ctx, 'lowpass', 9000, 0.5), mixer.car);
    this.steam = bed('steam', nose, 0.9);
    this.steaming = false;

    /** what each wheel did last frame, to feel bumps */
    this.last = [0, 0, 0, 0];
    this.rest = [0, 0, 0, 0];
    this.shake = 0;
    this.rough = 0.3;                                    // m/s, how much the wheels have been moving lately
    this.nextStone = 0.5;
    this.lever = false; this.wiping = false;
    this.fresh = true;
    /** over the edge: since when, and how far it has got. @type {{ time: number, over: boolean, landed: boolean, quiet?: number } | null} */
    this.fall = null;
  }

  reset() { this.fresh = true; this.shake = 0; this.rough = 0.3; this.steaming = false; this.fall = null; this.country?.reset(); }

  /**
   * Another map: other loops where it has its own, other levels, and whatever else is to be heard out there. null: the forest.
   * @param {import('./bank.js').Extra | null} extra @param {import('./places/country.js').Recipe | null} recipe
   */
  wear(extra, recipe) {
    for (const b of this.beds) { const loop = extra?.loops[b.name] || this.bank.loops[b.name]; if (loop !== b.loop) b.play(loop); }
    this.level = recipe?.level ? { ...LEVEL, ...recipe.level } : LEVEL;
    this.tyres = recipe?.tyres ? { ...TYRES, ...recipe.tyres } : TYRES;
    this.country?.leave();
    this.country = extra && recipe ? new Country(this, extra, recipe) : null;
  }

  /** @param {number} dt @param {import('../types').Run} run @param {number} now @param {number} glide */
  update(dt, run, now, glide) {
    const { car, cabin } = run, w = car.wheels;
    for (const s of this.spots) s.update(now);
    const v = Math.hypot(car.vel.x, car.vel.z), still = run.phase === 'ready' || run.phase === 'countdown';
    // off the latch, the seal is broken and it is already loud; wide open is louder
    const { level, tyres, country } = this;
    const door = cabin.door, open = door.latched ? 0 : 0.4 + 0.6 * smooth(0.03, 0.4, door.angle);

    // --- bumps through the shell. A rough road moves the wheels all the time; only a knock well above what has been
    // usual for the last second or so deserves a thud of its own.
    if (this.fresh) { this.fresh = false; for (let i = 0; i < 4; i++) this.last[i] = w[i].compression; }
    let jolt = 0;
    const thump = Math.max(1.2, this.rough * 4);
    for (let i = 0; i < 4; i++) {
      const c = w[i].compression, rate = dt > 0 ? (c - this.last[i]) / dt : 0;
      this.last[i] = c; this.rest[i] -= dt;
      jolt += Math.min(8, Math.abs(rate)) * 0.25;
      if (rate > thump && this.rest[i] <= 0) {
        const hard = Math.min(1, (rate / thump - 1) / 1.2) * Math.min(1, rate / 3);
        const side = i % 2 ? PLACES.rightWheels : PLACES.leftWheels;
        this.hits.at('thud', -18 + 15 * hard + tyres.thud, side.x, i < 2 ? -0.9 : 1.0, { rate: this.rng.range(0.88, 1.14) * (i < 2 ? 1 : 0.92), room: 0.35 });
        this.rest[i] = 0.18;
      }
    }
    this.rough += (jolt - this.rough) * (1 - Math.exp(-dt / 1.5));
    const loosened = Math.min(1.2, 0.35 * (this.rough / (this.rough + 0.8)) + 0.5 * Math.max(0, jolt - this.rough * 1.5));
    this.shake += (loosened - this.shake) * (1 - Math.exp(-dt * (loosened > this.shake ? 22 : 4)));

    // --- the handbrake lever, once per pull
    if (car.handbrake && !this.lever) this.hits.play('handbrake', -11, { place: 'gearbox', rate: this.rng.range(0.93, 1.08), room: 0.5 });
    this.lever = car.handbrake;

    // --- each side of the car
    let spray = 0;
    for (let k = 0; k < 2; k++) {
      const s = this.sides[k], a = w[k], b = w[k + 2], near = nearness(s.spot.place.x, s.spot.place.z);
      let gravel = 0, soft = 0, wild = 0, wet = 0, slip = 0, weight = 0, touch = 0, spin = 0;
      for (let j = 0; j < 2; j++) {
        const q = j ? b : a;
        if (!q.contact) continue;
        touch += 0.5; weight += q.load;
        if (q.surface === 'mud') { wet += 0.5; gravel += 0.12; } else if (q.surface === 'gravel') gravel += 0.5; else { soft += 0.5; if (q.surface === 'verge') gravel += 0.18; else { gravel += 0.08; wild += 0.5; } }
        const sp = Math.abs(q.spinRate) * 0.3;
        if (sp > spin) spin = sp;
        if (q.slip > slip) slip = q.slip;
      }
      const roll = db(along(tyres.roll, v)) * near * (0.86 + 0.14 * Math.min(2, weight / 4700));
      const flat = smooth(tyres.melt[0], tyres.melt[1], v);
      s.slow.dial.to(gravel * roll * (1 - flat) * level.slow * s.slow.trim, now, glide);
      s.fast.dial.to(gravel * roll * (0.12 + 0.88 * flat) * level.fast * s.fast.trim, now, glide);
      s.slow.rate.to(tyres.slow[0] + v * tyres.slow[1], now);
      s.fast.rate.to(tyres.fast[0] + v * tyres.fast[1], now);

      // sliding sideways, locked, or spinning up on the spot
      const rub = Math.max(v, Math.min(spin, 22) * 0.75);
      const slide = still ? 0 : touch * smooth(0.16, 0.8, slip) * smooth(1.5, 11, rub);
      s.slide.dial.to(slide * near * level.slide * (soft + wet > 0.4 ? 0.55 : 1) * s.slide.trim, now, glide);
      s.slide.rate.to(tyres.slide[0] + rub * tyres.slide[1] + slip * 0.08, now);
      spray += slide;

      const brush = Math.min(1, soft + (run.offRoad > 0.2 ? 0.25 : 0)) * smooth(1, 14, v);
      s.verge.dial.to(brush * near * level.verge * s.verge.trim, now, glide);
      s.verge.rate.to(tyres.verge[0] + v * tyres.verge[1], now);
      s.mud.dial.to(wet * near * smooth(0.5, 9, v) * level.mud * s.mud.trim, now, glide);
      s.mud.rate.to(tyres.mud[0] + v * tyres.mud[1], now);
      s.stones.dial.to(gravel * near * (smooth(3, 24, v) * 0.75 + slide * 0.8) * level.stones * s.stones.trim, now, glide);
      s.stones.rate.to(tyres.stones[0] + v * tyres.stones[1], now);
      s.shell.to(tyres.shell + 7500 * open * (k ? 1 : 0.6), now);
      if (country) { const f = s.feel; f.road = gravel; f.soft = soft; f.country = wild; f.wet = wet; f.touch = touch; f.slip = slip; f.slide = slide; f.weight = weight; f.near = near; }
    }

    // --- single stones, big enough to notice, at random
    this.nextStone -= dt * (0.02 * v + 5 * Math.min(1, spray)) * (car.airborne || still ? 0 : tyres.pelt);
    if (this.nextStone <= 0) {
      this.nextStone = -Math.log(1 - this.rng.next() * 0.98) * 0.55 + 0.05;
      const big = this.rng.next();
      this.hits.at('stone', -25 + 13 * big * big + Math.min(4, v * 0.12), this.rng.range(-0.6, 0.6), this.rng.range(-0.7, 1.1), { rate: this.rng.range(0.78, 1.3), room: 0.55 });
    }

    // --- air
    if (run.phase === 'running') this._edge(run);
    const { fall } = this;
    if (fall) this._falling(dt, run);
    const rush = fall ? (fall.over ? 0 : db(-13 + 12 * Math.min(1, fall.time))) : db(along(RUSH, v));
    for (const b of this.air) { b.dial.to(rush * (1 + open * 0.7) * level.wind * b.trim, now, 0.1); b.rate.to(0.8 + v * 0.011, now); }
    // the one noise that can really bury a voice, so it gives way a bit more than the rest of the car does
    const gale = open * Math.pow(Math.min(1.5, v / 20), 1.4) * (now < this.mixer.quietUntil ? 0.66 : 1);
    this.doorAir.dial.to(gale * level.door * nearness(PLACES.door.x, PLACES.door.z) * this.doorAir.trim, now, 0.04);
    this.doorAir2.dial.to(gale * level.door * 0.4 * this.doorAir2.trim, now, 0.04);
    this.doorAir.rate.to(0.82 + v * 0.011, now); this.doorAir2.rate.to(0.78 + v * 0.011, now);
    const swing = door.latched ? 0 : Math.abs(door.vel);
    this.flap.dial.to(door.latched || door.grabbed ? 0 : (1 - smooth(0.12, 0.4, door.angle)) * smooth(2, 18, v) * level.flap * this.flap.trim, now, 0.04);
    this.flap.rate.to(0.85 + v * 0.01, now);
    this.creak.dial.to(Math.min(1, swing * 0.55) * level.creak * this.creak.trim, now, 0.03);
    this.creak.rate.to(0.62 + Math.min(1.4, swing * 0.3), now, 0.05);

    // --- loose bits
    const loose = 0.10 * smooth(2, 22, v) + 0.85 * Math.min(1.5, this.shake) + (car.damage || 0) * 0.5 * smooth(1, 15, v);
    for (const b of this.bits) b.dial.to(still ? 0 : loose * level.rattle * b.trim, now, 0.04);

    // --- wiper motor: labours in the middle of each sweep
    const wiper = cabin.wiper;
    if (wiper.running && !this.wiping && wiper.phase < 0.25) this.hits.sweep(run);     // the first pass; later ones are events
    this.wiping = wiper.running;
    this.motor.dial.to(wiper.running ? level.motor * this.motor.trim : 0, now, wiper.running ? 0.03 : 0.07);
    if (wiper.running) this.motor.rate.to(1.06 - 0.16 * Math.abs(Math.sin(wiper.phase * Math.PI * 2)), now, 0.04);

    country?.update(dt, run, now, glide, v, open);

    this.steam.dial.to(this.steaming ? level.steam * this.steam.trim : 0, now, this.steaming ? 1.1 : 0.05);
  }

  /** The car hit something: all the loose bits jump. */
  knock(amount) { this.shake = Math.min(2.2, this.shake + amount); }

  /** Over the edge. Nothing under the wheels, a foot still on the floor: the engine screams, the wind comes up. */
  drop() { this.fall ||= { time: 0, over: false, landed: false }; }
  /** That begins long before anybody calls it the end of the run, and now and then it is not. @param {import('../types').Run} run */
  _edge(run) {
    const { car, stage } = run;
    if (!stage?.place?.fall) return;
    if (car.airborne) { if (run.offRoad > 0.5 && this._high(run) > 1.4) this.drop(); } else if (this.fall) { if (this.fall.over) this.hits.engine?.resume(); this.fall = null; }
  }
  /** m from the car down to whatever comes first. @param {import('../types').Run} run */
  _high({ stage, car: { pos } }) { return stage?.heightAt ? pos.y - Math.max(stage.heightAt(pos.x, pos.z), stage.water ?? -Infinity) : 9; }
  /** Then both of them stop, a moment before the rest does. @param {number} dt @param {import('../types').Run} run */
  _falling(dt, run) {
    const { fall } = this;
    fall.time += dt;
    if (fall.landed) return;
    const down = Math.max(0.1, -run.car.vel.y);
    if (!fall.over && fall.time > 0.45 && (this._high(run) / down < 0.28 || fall.time > 2.5)) { fall.over = true; fall.quiet = fall.time; this.hits.engine?.stop(0); }
    if (fall.over && run.phase === 'wrecked' && fall.time > fall.quiet + 0.8) this.landed();
  }
  /** The end of it. */
  landed() {
    const { fall } = this;
    if (!fall || fall.landed) return;
    fall.over = fall.landed = true;
    this.hits.theEnd();
  }
  /** What the engine listens to while the car falls. @param {import('../types').Run} run @returns {any} */
  freewheel(run) {
    const { fall } = this;
    if (!fall) return run;
    const { gear, wheels, damage } = run.car;
    return { car: { gear, wheels, damage, engineLoad: 1, rpm: Math.min(7300, 4600 + 5200 * fall.time) } };
  }
}
