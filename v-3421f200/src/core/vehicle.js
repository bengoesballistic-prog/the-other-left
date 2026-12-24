// The car: a small, light, rear-happy hatchback on gravel. A real rigid body on four sprung wheels,
// tuned to be "slidey, messy, never a sim": it breaks away early, slides a long way, and forgives a lot.
import {
  clamp, clamp01, lerp, damp, approach, smoothstep, noise2,
  v3, vcopy, vset, vaddS, vdot, vcross, vlen, quat, qrot, qrotInv, qintegrate, qeuler, qyaw,
} from './math.js';
import { CAR } from './layout.js';

const G = 9.81;
const MASS = 960;
const INERTIA = { x: 1150, y: 1250, z: 380 };   // pitch, yaw, roll
const SUB = 2;                                  // physics substeps per call

// suspension
const REST = 0.3, SPRING = 20000, BUMP = 1250, REBOUND = 1500, STOP_AT = 0.235, STOP_SPRING = 150000;
const MOUNT_Y = 0.482;                          // top of the suspension travel, above ground at rest

// tyres
const MU = 0.98;                                // on clean gravel, before the slip curve
const SLIP_B = 6.2, SLIP_C = 1.42;              // sin(C atan(B a)): peaks near 18 degrees, holds on well past it
const REAR_GRIP = 0.93;                         // the back always wants to come round
const DRIVE_FRONT = 0.3;                        // rear-biased four wheel drive

// engine
const IDLE = 950, REDLINE = 7300;
const RATIOS = [0, 3.3, 2.12, 1.52, 1.16, 0.92];
const REVERSE = 3.2, FINAL = 4.55, EFF = 0.9;
const TORQUE = [[0, 80], [1500, 112], [3000, 148], [4500, 164], [5800, 160], [6800, 138], [7300, 104], [7800, 0]];
const torqueAt = (rpm) => {
  for (let i = 1; i < TORQUE.length; i++) if (rpm <= TORQUE[i][0]) return lerp(TORQUE[i - 1][1], TORQUE[i][1], (rpm - TORQUE[i - 1][0]) / (TORQUE[i][0] - TORQUE[i - 1][0]));
  return 0;
};

/** Hit a tree squarely faster than this (m/s into the trunk) and the run is over. */
export const WRECK_SPEED = 8.2;

const HALF_X = CAR.width / 2, HALF_Z = CAR.length / 2;
// points on the shell that can touch the ground when the car is upside down or nose first
const SHELL = [[-0.7, 0.3, -1.85], [0.7, 0.3, -1.85], [-0.7, 0.35, 1.85], [0.7, 0.35, 1.85], [-0.55, 1.36, -0.25], [0.55, 1.36, -0.25], [-0.55, 1.36, 1.1], [0.55, 1.36, 1.1], [-0.8, 0.7, 0], [0.8, 0.7, 0]];

/** A bad road: ripples, washboard in patches, and the odd pothole. Felt more than seen. */
function bumps(x, z, rough) {
  const patch = noise2(x / 14, z / 14, 13);
  const hole = noise2(x * 0.62, z * 0.62, 14);
  return 2.5 * rough * (1.3 * noise2(x * 0.9, z * 0.9, 11) + 0.9 * noise2(x * 2.3, z * 2.3, 12) * (1 + patch) - 5 * Math.max(0, hole - 0.62));
}

export class Vehicle {
  /** @param {import('../types').Stage} stage */
  constructor(stage) {
    this.stage = stage;
    this.gravity = stage.place?.gravity ?? G;
    this.pos = v3(); this.quat = quat(); this.vel = v3(); this.angVel = v3();
    this.cgPos = v3();
    this.acc = v3();
    this.wheels = [0, 1, 2, 3].map((i) => ({
      compression: 0.1, contact: true, spin: 0, spinRate: 0, slip: 0, surface: /** @type {any} */ ('gravel'), load: 0,
      x: (i % 2 ? 1 : -1) * CAR.track / 2, z: i < 2 ? CAR.frontAxleZ : CAR.rearAxleZ, front: i < 2,
      surf: /** @type {import('../types').Surface} */ ({ type: 'gravel', grip: 1, drag: 0, rough: 0 }),
    }));
    /** @type {import('../types').GameEvent[]} */
    this.events = [];
    this.reset();
  }

  reset(s = this.stage.spawnS) {
    const at = this.stage.at(s, { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 });
    vset(this.pos, at.x, this.stage.heightAt(at.x, at.z) + 0.02, at.z);
    qeuler(this.quat, at.yaw, 0, 0);
    vset(this.vel, 0, 0, 0); vset(this.angVel, 0, 0, 0); vset(this.acc, 0, 0, 0);
    this._bodyToCg();
    this.yaw = at.yaw; this.pitch = 0; this.roll = 0;
    this.speed = 0; this.slipAngle = 0; this.steerAngle = 0; this.steer = 0;
    this.throttle = 0; this.brake = 0; this.handbrake = false;
    this.rpm = IDLE; this.gear = 1; this.shift = 0; this.engineLoad = 0;
    this.airborne = false; this.airTime = 0; this.damage = 0;
    /** up to the windows in what a wall was made of */
    this.bogged = false;
    this.reverseWait = 0;
    /** waiting at the start: the engine revs, the car stays put */
    this.held = false;
    this.touching = new Set();
    /** which corners of the car lean on a wall, one bit each, and where along the road that was looked up last */
    this.leaning = 0; this.wallS = null;
    /** s in which walls do not count, because the car has just burst through one */
    this.wallGap = 0;
    for (const w of this.wheels) { w.compression = 0.1; w.contact = true; w.spinRate = 0; w.slip = 0; }
    this.events.length = 0;
  }

  _bodyToCg() { qrot(_a, this.quat, CAR.cg); this.cgPos.x = this.pos.x + _a.x; this.cgPos.y = this.pos.y + _a.y; this.cgPos.z = this.pos.z + _a.z; }
  _cgToBody() { qrot(_a, this.quat, CAR.cg); this.pos.x = this.cgPos.x - _a.x; this.pos.y = this.cgPos.y - _a.y; this.pos.z = this.cgPos.z - _a.z; }

  /**
   * @param {number} dt fixed tick
   * @param {import('../types').DriverInput} input
   */
  step(dt, input) {
    vcopy(_v0, this.vel);
    this._controls(dt, input);
    const h = dt / SUB;
    for (let i = 0; i < SUB; i++) this._sub(h);
    this._hitTrees();
    this._hitWalls(dt);
    this._cgToBody();
    // what the crew feels: change of velocity seen from inside the car, smoothed a touch by seats and suspension
    _b.x = (this.vel.x - _v0.x) / dt; _b.y = (this.vel.y - _v0.y) / dt; _b.z = (this.vel.z - _v0.z) / dt;
    qrotInv(_c, this.quat, _b);
    this.acc.x = damp(this.acc.x, clamp(_c.x, -80, 80), 28, dt);
    this.acc.y = damp(this.acc.y, clamp(_c.y, -80, 80), 28, dt);
    this.acc.z = damp(this.acc.z, clamp(_c.z, -80, 80), 28, dt);
    this._derive();
  }

  _derive() {
    vset(_f, 0, 0, -1); qrot(_f, this.quat, _f);
    vset(_r, 1, 0, 0); qrot(_r, this.quat, _r);
    vset(_u, 0, 1, 0); qrot(_u, this.quat, _u);
    this.yaw = qyaw(this.quat);
    this.pitch = Math.asin(clamp(_f.y, -1, 1));
    this.roll = Math.asin(clamp(_r.y, -1, 1));
    this.upY = _u.y;
    this.speed = vdot(this.vel, _f);
    const side = vdot(this.vel, _r);
    this.slipAngle = Math.hypot(this.speed, side) > 1.5 ? Math.atan2(side, Math.abs(this.speed)) : 0;
  }

  _controls(dt, input) {
    const v = Math.abs(this.speed);
    // Keys are on or off, so the wheel has to be turned at a human speed: quick to centre, slower to wind on.
    const want = clamp(input.steer, -1, 1);
    const rate = Math.sign(want) !== Math.sign(this.steer) || Math.abs(want) < Math.abs(this.steer) ? 7.5 : lerp(5.2, 3.0, clamp01(v / 28));
    this.steer = approach(this.steer, want, rate * dt);
    const lock = lerp(0.62, 0.17, smoothstep(2, 30, v));
    // The front wheels want to follow the way the car is really going. That self-steer is what lets a keyboard hold a slide.
    const selfSteer = this.speed > 4 ? clamp(-this.slipAngle * 0.55, -0.32, 0.32) : 0;
    this.steerAngle = damp(this.steerAngle, clamp(this.steer * lock + selfSteer, -0.66, 0.66), 22, dt);

    let throttle = clamp01(input.throttle), brake = clamp01(input.brake);
    if (this.held) {
      this.throttle = damp(this.throttle, throttle, 14, dt); this.brake = 1; this.handbrake = false; this.gear = 1; this.shift = 0;
      this.rpm = damp(this.rpm, IDLE + this.throttle * 5400, this.throttle > 0.3 ? 7 : 3.5, dt);
      this.engineLoad = damp(this.engineLoad, this.throttle, 16, dt);
      return;
    }
    // holding the brake at a standstill selects reverse
    if (this.gear >= 0 && brake > 0.3 && throttle < 0.1 && v < 0.6) { this.reverseWait += dt; if (this.reverseWait > 0.25) { this.gear = -1; this.events.push({ type: 'gear', gear: -1 }); } } else this.reverseWait = 0;
    if (this.gear === -1) {
      if (throttle > 0.1 && this.speed > -0.8) { this.gear = 1; this.events.push({ type: 'gear', gear: 1 }); } else [throttle, brake] = [this.speed > -7 ? brake : 0, throttle];
    }
    this.throttle = damp(this.throttle, throttle, 14, dt);
    this.brake = damp(this.brake, brake, 16, dt);
    this.handbrake = !!input.handbrake;

    // gearbox: automatic, a bit slow, always one good clunk
    const driven = this.wheels.reduce((t, w) => t + Math.abs(w.spinRate), 0) / 4;
    const ratio = (this.gear === -1 ? REVERSE : RATIOS[this.gear]) * FINAL;
    const locked = driven * ratio * 9.549;
    const slipClutch = this.throttle * 2600 * (1 - smoothstep(0, 9, v));
    const target = clamp(Math.max(locked, IDLE + slipClutch), IDLE, REDLINE + 250);
    this.rpm = damp(this.rpm, this.shift > 0 ? lerp(IDLE, target, 0.7) : target, 18, dt);
    if (this.shift > 0) this.shift -= dt;
    else if (this.gear > 0) {
      const settled = !this.airborne && !this.handbrake;
      if (settled && locked > lerp(5200, 6900, this.throttle) && this.gear < 5) this._shiftTo(this.gear + 1);
      else if (this.gear > 1 && locked < lerp(2100, 3500, Math.max(this.throttle, this.brake * 0.8))) this._shiftTo(this.gear - 1);
    }
    this.engineLoad = damp(this.engineLoad, this.shift > 0 ? 0 : this.throttle, 16, dt);
  }
  _shiftTo(g) { this.gear = g; this.shift = 0.17; this.events.push({ type: 'gear', gear: g }); }

  _sub(h) {
    const { stage } = this;
    vset(_f, 0, 0, -1); qrot(_f, this.quat, _f);
    vset(_r, 1, 0, 0); qrot(_r, this.quat, _r);
    vset(_u, 0, 1, 0); qrot(_u, this.quat, _u);
    vset(_force, 0, -MASS * this.gravity, 0);
    vset(_torque, 0, 0, 0);

    const v = vlen(this.vel);
    _force.x -= this.vel.x * v * 0.45; _force.z -= this.vel.z * v * 0.45;
    if (this.bogged) {
      _force.x -= this.vel.x * MASS * 4.2; _force.z -= this.vel.z * MASS * 4.2;
      vaddS(_torque, _torque, this.angVel, -3200);
    }
    if (stage.water !== null && this.cgPos.y < stage.water) {
      // it swims for a moment, badly, and then it does not
      const thick = MASS * (0.9 + 0.35 * v);
      vaddS(_force, _force, this.vel, -thick); _force.y += MASS * this.gravity * 0.78;
      vaddS(_torque, _torque, this.angVel, -1700);
    }

    // drive force at the road, shared between the axles
    const ratio = (this.gear === -1 ? -REVERSE : RATIOS[this.gear]) * FINAL;
    let drive = 0;
    if (this.shift <= 0 && !this.held) {
      drive = (torqueAt(this.rpm) * this.throttle * ratio * EFF) / CAR.wheelRadius;
      if (this.throttle < 0.12) drive -= Math.sign(this.speed) * Math.min(1, Math.abs(this.speed) / 3) * 1350 * Math.abs(ratio) / 9;  // engine braking
      drive *= 1 - this.damage * 0.25;
    }

    let contacts = 0, front = 0;
    for (const w of this.wheels) {
      // where the wheel hangs from the body
      vset(_p, w.x, MOUNT_Y, w.z); _p.x -= CAR.cg.x; _p.y -= CAR.cg.y; _p.z -= CAR.cg.z;
      qrot(_p, this.quat, _p);                                   // arm from the centre of gravity
      const wx = this.cgPos.x + _p.x, wy = this.cgPos.y + _p.y, wz = this.cgPos.z + _p.z;
      const lean = Math.max(_u.y, 0.35);
      const type = w.surf;
      stage.surfaceAt(wx, wz, type);
      const ground = stage.heightAt(wx, wz) + bumps(wx, wz, type.rough);
      const reach = (wy - ground) / lean;
      const squash = clamp(REST + CAR.wheelRadius - reach, 0, REST + 0.12);
      const rate = (squash - w.compression) / h;
      w.compression = squash;
      w.surface = /** @type {any} */ (type.type);
      if (squash <= 0 || _u.y < 0.15) { w.contact = false; w.load = 0; w.slip = 0; w.spinRate = damp(w.spinRate, (this.throttle * 60 + 4) * Math.sign(ratio), 2, h); w.spin += w.spinRate * h; continue; }
      w.contact = true; contacts++;
      if (w.front) front++;
      stage.normalAt(wx, wz, _n);

      let load = SPRING * squash + clamp(rate, -6, 6) * (rate > 0 ? BUMP : REBOUND);
      if (squash > STOP_AT) load += STOP_SPRING * (squash - STOP_AT);
      load = clamp(load, 0, 26000);
      w.load = load;

      // contact patch velocity
      vset(_q, wx - _u.x * reach - this.cgPos.x, wy - _u.y * reach - this.cgPos.y, wz - _u.z * reach - this.cgPos.z);
      vcross(_t, this.angVel, _q);
      _t.x += this.vel.x; _t.y += this.vel.y; _t.z += this.vel.z;

      // wheel axes on the ground
      const a = w.front ? this.steerAngle : 0, ca = Math.cos(a), sa = Math.sin(a);
      _wf.x = _f.x * ca - _r.x * sa; _wf.y = _f.y * ca - _r.y * sa; _wf.z = _f.z * ca - _r.z * sa;
      let k = vdot(_wf, _n); vaddS(_wf, _wf, _n, -k);
      k = 1 / (vlen(_wf) || 1); _wf.x *= k; _wf.y *= k; _wf.z *= k;
      vcross(_wr, _wf, _n);
      const vLong = vdot(_t, _wf), vLat = vdot(_t, _wr);

      const mu = MU * type.grip * (w.front ? 1 : REAR_GRIP);
      const limit = mu * load;
      const share = w.front ? DRIVE_FRONT / 2 : (1 - DRIVE_FRONT) / 2;
      let along = drive * share * (this.handbrake && !w.front ? 0 : 1);
      along -= Math.sign(vLong) * Math.min(1, Math.abs(vLong) / 0.5) * (this.brake * (w.front ? 3900 : 2300) + type.drag * load);
      const used = clamp(along / (limit || 1), -1.4, 1.4);
      const slide = Math.atan2(vLat, Math.max(Math.abs(vLong), 1.2));
      let side;
      if (this.handbrake && !w.front) {
        // locked rear wheels: rubber dragged over stones, pushing back against wherever it is going
        const sp = Math.hypot(vLong, vLat), g = Math.min(1, sp / 0.8) * limit * 0.62 / (sp || 1);
        along = -vLong * g; side = -vLat * g;
        w.slip = clamp01(sp / 6); w.spinRate = damp(w.spinRate, 0, 30, h);
      } else {
        along = clamp(along, -limit * 0.97, limit * 0.97);
        const room = Math.sqrt(Math.max(0.1, 1 - used * used * 0.82));
        side = -Math.sin(SLIP_C * Math.atan(SLIP_B * slide)) * limit * room;
        // do not let friction push the wheel backwards past standing still
        const cap = Math.abs(vLat) * MASS * 0.25 / h * 0.6;
        side = clamp(side, -cap, cap);
        const spinning = Math.max(0, Math.abs(used) - 0.92);
        w.slip = clamp01(Math.abs(Math.sin(slide)) * Math.min(1, Math.abs(vLong) / 5 + Math.abs(vLat) / 4) * 1.6 + spinning * 1.5);
        w.spinRate = damp(w.spinRate, vLong / CAR.wheelRadius + Math.sign(along) * spinning * 28, 25, h);
      }
      w.spin += w.spinRate * h;

      _s.x = _wf.x * along + _wr.x * side; _s.y = _wf.y * along + _wr.y * side; _s.z = _wf.z * along + _wr.z * side;
      // grip acts at the road, but we feel it a bit higher so the car leans without falling over
      vaddS(_q, _q, _u, 0.02);
      vcross(_t, _q, _s); _torque.x += _t.x; _torque.y += _t.y; _torque.z += _t.z;
      _s2.x = _n.x * load; _s2.y = _n.y * load; _s2.z = _n.z * load;
      vcross(_t, _p, _s2); _torque.x += _t.x; _torque.y += _t.y; _torque.z += _t.z;
      _force.x += _s.x + _s2.x; _force.y += _s.y + _s2.y; _force.z += _s.z + _s2.z;
    }

    // Arcade help: on the ground, nudge the spin toward what the front wheels are asking for.
    if (contacts >= 3 && !this.handbrake) {
      const fwd = vdot(this.vel, _f);
      const grip = this.wheels[0].surf.grip;
      const ask = clamp((fwd * Math.tan(this.steerAngle)) / CAR.wheelbase, -8.2 * grip / Math.max(4, Math.abs(fwd)), 8.2 * grip / Math.max(4, Math.abs(fwd)));
      const spin = vdot(this.angVel, _u);
      // on snow the tyres are slow to catch what they have let go. With nothing but keys to steer with there has to be more of it
      const calm = 1 + (stage.place?.steady ?? 0) * clamp01(1 - grip);
      const help = clamp((ask - spin) * 1100 * calm, -2100 * calm, 2100 * calm) * smoothstep(1.5, 7, Math.abs(fwd));
      vaddS(_torque, _torque, _u, help);
    }

    const wasAir = this.airborne;
    this.airborne = contacts === 0;
    if (this.airborne) this.airTime += h;
    else {
      if (wasAir && this.airTime > 0.18) this.events.push({ type: 'land', speed: Math.max(0, -this.vel.y) + this.airTime * 2 });
      this.airTime = 0;
    }

    vaddS(this.vel, this.vel, _force, h / MASS);
    // torque -> spin, in body axes where the inertia is simple
    qrotInv(_t, this.quat, _torque); qrotInv(_s, this.quat, this.angVel);
    _s.x += (_t.x / INERTIA.x) * h; _s.y += (_t.y / INERTIA.y) * h; _s.z += (_t.z / INERTIA.z) * h;
    const calm = this.airborne ? 1.1 : 0.55;
    _s.x *= Math.exp(-calm * h); _s.y *= Math.exp(-0.35 * h); _s.z *= Math.exp(-calm * h);
    qrot(this.angVel, this.quat, _s);
    vaddS(this.cgPos, this.cgPos, this.vel, h);
    qintegrate(this.quat, this.angVel, h);
    this._shellContacts();
  }

  /** Body panels against the ground: rollovers, nose dives, belly flops. */
  _shellContacts() {
    for (const [x, y, z] of SHELL) {
      vset(_p, x - CAR.cg.x, y - CAR.cg.y, z - CAR.cg.z); qrot(_p, this.quat, _p);
      const wx = this.cgPos.x + _p.x, wy = this.cgPos.y + _p.y, wz = this.cgPos.z + _p.z;
      const deep = this.stage.heightAt(wx, wz) - wy;
      if (deep <= 0) continue;
      this.stage.normalAt(wx, wz, _n);
      vcross(_t, this.angVel, _p); _t.x += this.vel.x; _t.y += this.vel.y; _t.z += this.vel.z;
      const into = vdot(_t, _n);
      this.cgPos.y += Math.min(deep, 0.05) * 0.4;
      if (into >= 0) continue;
      if (-into > 2.5) this._impact(-into * 0.8, _p, 'ground');
      this._push(_p, _n, -into * 1.15);
      // scrape
      vaddS(_t, _t, _n, -into); const sp = vlen(_t);
      if (sp > 0.05) { _t.x /= -sp; _t.y /= -sp; _t.z /= -sp; this._push(_p, _t, Math.min(sp, -into * 0.5 + 0.06)); }
    }
  }

  /** Snowbanks, rock faces, stones laid by hand: whatever runs along the road without a gap. A soft one can be leaned on. */
  _hitWalls(dt) {
    const { walls, ds } = this.stage;
    if (!walls) return;
    if (this.wallGap > 0) { this.wallGap -= dt; return; }           // on the way through one
    // The bodywork meets a wall long before the middle of the car does. So if that is past it, we have jumped over
    this.stage.locate(this.cgPos.x, this.cgPos.z, this.wallS, _at);
    this.wallS = _at.s;
    if (_at.edge > walls.at[_at.lat > 0 ? 1 : 0][Math.round(_at.s / ds)]) { this.leaning = 0; return; }
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    for (let k = 0; k < FLANKS.length; k++) {
      const [x, zc] = FLANKS[k], z = zc - CAR.cg.z;
      vset(_p, x * cy + z * sy, 0.05, -x * sy + z * cy);
      this.stage.locate(this.cgPos.x + _p.x, this.cgPos.z + _p.z, this.wallS, _at);
      const i = Math.round(_at.s / ds), side = _at.lat > 0 ? 1 : 0, deep = _at.edge - walls.at[side][i];
      // too deep to be true: that wall stands on another bit of road, or we come from behind it. Nobody gets further in than this in one tick
      if (!(deep > 0) || deep > (this.leaning & (1 << k) ? 2.5 : 0.6) || this.cgPos.y - CAR.cg.y > this.stage.py[i] + walls.top[side][i]) { this.leaning &= ~(1 << k); continue; }
      const away = side ? -1 : 1, hard = walls.hard[side][i];
      vset(_n, away * Math.cos(_at.yaw), 0, -away * Math.sin(_at.yaw));
      vcross(_t, this.angVel, _p); _t.x += this.vel.x; _t.y += this.vel.y; _t.z += this.vel.z;
      const into = -(_t.x * _n.x + _t.z * _n.z);
      if (!hard && into > walls.holds) {
        // too fast, too square: it bursts, and the car is on the other side with what is left of its speed
        this._impact(into * 0.55, _p, 'ground', -1);
        this._push(_p, _n, into * (walls.keeps ? 0.45 : 0.35));
        this.wallGap = walls.keeps ? Infinity : 0.6; this.leaning = 0; this.bogged = walls.keeps;      // what keeps the car must not push it out again
        return;
      }
      this.cgPos.x += _n.x * deep; this.cgPos.z += _n.z * deep;
      if (into <= 0) continue;
      if (into > 0.9 && !(this.leaning & (1 << k))) this._impact(hard ? into : into * 0.55, _p, hard ? 'rock' : 'ground', -1);
      this.leaning |= 1 << k;
      this._push(_p, _n, into * (hard && into < WRECK_SPEED ? 1.2 : 1.03));
      vaddS(_t, _t, _n, into); _t.y = 0; const sp = Math.hypot(_t.x, _t.z);
      if (sp > 0.1) { _t.x /= -sp; _t.z /= -sp; this._push(_p, _t, Math.min(sp, into * (hard ? 0.35 : 0.22) + 0.012)); }
    }
  }

  /** Change the velocity at arm `p` by `dv` along unit direction `d`. */
  _push(p, d, dv) {
    vcross(_x1, p, d); qrotInv(_x1, this.quat, _x1);
    const inv = 1 / MASS + (_x1.x * _x1.x) / INERTIA.x + (_x1.y * _x1.y) / INERTIA.y + (_x1.z * _x1.z) / INERTIA.z;
    const j = dv / inv;
    vaddS(this.vel, this.vel, d, j / MASS);
    _x1.x *= j / INERTIA.x; _x1.y *= j / INERTIA.y; _x1.z *= j / INERTIA.z;
    qrot(_x1, this.quat, _x1);
    this.angVel.x += _x1.x; this.angVel.y += _x1.y; this.angVel.z += _x1.z;
  }

  /** @param {number} [thing] what it was: a kind of tree, -1 for a wall */
  _impact(speed, arm, what, thing = -2) {
    qrotInv(_x2, this.quat, arm);
    const l = Math.hypot(_x2.x, _x2.z) || 1;
    this.damage = clamp01(this.damage + (speed > 2 ? speed * 0.012 : 0));
    this.events.push({ type: 'impact', speed, dir: { x: _x2.x / l, y: 0, z: _x2.z / l }, what, thing });
  }

  _hitTrees() {
    const near = this.stage.treesNear(this.cgPos.x, this.cgPos.z, 2.4, _near);
    if (!near.length) { if (this.touching.size) this.touching.clear(); return; }
    const { trees } = this.stage;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    for (const i of near) {
      const top = trees.y[i] + trees.h[i];
      if (top < this.cgPos.y - 0.25) continue;     // low stump under the sill
      // trunk centre in the car's flat frame: right, back
      const dx = trees.x[i] - this.cgPos.x, dz = trees.z[i] - this.cgPos.z;
      const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy + CAR.cg.z;
      const qx = clamp(lx, -HALF_X, HALF_X), qz = clamp(lz, -HALF_Z, HALF_Z);
      let nx = qx - lx, nz = qz - lz, d = Math.hypot(nx, nz);
      const r = trees.r[i];
      if (d >= r) { this.touching.delete(i); continue; }
      if (d < 1e-4) {
        // trunk is inside the bodywork: leave by the nearest side
        const ox = HALF_X - Math.abs(lx), oz = HALF_Z - Math.abs(lz);
        if (ox < oz) { nx = -Math.sign(lx) || 1; nz = 0; d = -ox; } else { nx = 0; nz = -Math.sign(lz) || 1; d = -oz; }
      } else { nx /= d; nz /= d; }
      vset(_n, nx * cy + nz * sy, 0, -nx * sy + nz * cy);              // away from the trunk, world
      vset(_p, qx * cy + (qz - CAR.cg.z) * sy, 0.05, -qx * sy + (qz - CAR.cg.z) * cy);
      const out = r - d;
      this.cgPos.x += _n.x * out; this.cgPos.z += _n.z * out;
      vcross(_t, this.angVel, _p); _t.x += this.vel.x; _t.y += this.vel.y; _t.z += this.vel.z;
      const into = -(_t.x * _n.x + _t.z * _n.z);
      if (into <= 0) continue;
      const soft = trees.soft[i];                    // straw: a dull thump and a dead stop, never the end
      if (into > 0.7 && !this.touching.has(i)) this._impact(soft ? into * 0.6 : into, _p, soft ? 'ground' : this.stage.place.rocks?.includes(trees.kind[i]) ?? trees.kind[i] === 4 ? 'rock' : 'tree', trees.kind[i]);
      this.touching.add(i);
      this._push(_p, _n, into * (soft || into > WRECK_SPEED ? 1.02 : 1.18));
      // bark is rough
      vaddS(_t, _t, _n, into); _t.y = 0; const sp = Math.hypot(_t.x, _t.z);
      if (sp > 0.1) { _t.x /= -sp; _t.z /= -sp; _t.y = 0; this._push(_p, _t, Math.min(sp, into * 0.35)); }
    }
  }
}

/** The corners of the bodywork, and the middle of each side: right, back. */
const FLANKS = [[-HALF_X, -HALF_Z], [HALF_X, -HALF_Z], [-HALF_X, HALF_Z], [HALF_X, HALF_Z], [-HALF_X, 0], [HALF_X, 0]];
const _at = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
const _near = [];
const _a = v3(), _b = v3(), _c = v3(), _v0 = v3(), _f = v3(), _r = v3(), _u = v3(), _n = v3(), _p = v3(), _q = v3(), _t = v3(), _s = v3(), _s2 = v3();
const _wf = v3(), _wr = v3(), _force = v3(), _torque = v3(), _x1 = v3(), _x2 = v3();
