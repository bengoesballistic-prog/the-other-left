// How the two of them behave: what their hands are doing, where they look, how the car throws them about.
import * as THREE from '../../../vendor/three.module.js';
import { CABIN, doorPoint } from '../../core/layout.js';
import { clamp, clamp01, damp, lerp, smoothstep, noise2 } from '../../core/math.js';
import { Rig, aim } from './rig.js';
import { Hand } from './grasp.js';
import { REST } from './skeleton.js';
import { Head } from '../head.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
/** job names per side, spelled out once so that no frame has to glue strings together */
const DANGLE = ['dangle0', 'dangle1'], LAP = ['lap0', 'lap1'];
const _p = V(), _q = Q(), _r = Q(), _a = V(), _b = V(), _c = V(), _d = V(), _t = V(), _f = V(), _m = new THREE.Matrix4();
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), FORWARD = V(0, 0, -1);

/** Orientation of a hand from where its fingers point and where its thumb is. */
function handQ(side, fingers, thumb, out) {
  _c.copy(fingers).normalize().negate(); _d.copy(thumb); if (side) _d.negate(); _d.addScaledVector(_c, -_d.dot(_c)).normalize();
  return out.setFromRotationMatrix(_m.makeBasis(_d, _t.crossVectors(_c, _d), _c));
}

/** Follows a moving part of the cockpit by name, if there is one. */
class Part {
  constructor(name) { this.name = name; this.obj = null; }
  /** @param {boolean} again look it up afresh: the cockpit may have been rebuilt since the last time */
  find(scene, again) { if (!this.obj || again) this.obj = scene.getObjectByName(this.name) || null; return this.obj; }
  /** a point given in the part's own frame, now, in the body frame */
  point(x, y, z, out) { const o = this.obj; o.updateWorldMatrix(true, false); return out.set(x, y, z).applyMatrix4(o.matrixWorld); }
}

class Person {
  /** @param {'driver'|'navigator'} seat @param {any} scene */
  constructor(seat, scene) {
    const sh = seat === 'driver' ? CABIN.driverShoulders : CABIN.navShoulders;
    this.seat = seat; this.scene = scene;
    this.eye = seat === 'driver' ? CABIN.driverEye : CABIN.navEye;
    this.rig = new Rig({ x: (sh[0].x + sh[1].x) / 2, y: (sh[0].y + sh[1].y) / 2, z: (sh[0].z + sh[1].z) / 2 });
    this.o = this.rig.origin;
    this.hands = [new Hand(0), new Hand(1)];
    /** is this the player's own body? */
    this.own = false;
    /** where the player's eyes are, if we have been told: offset from the eye point in layout.js */
    this.eyeAt = V(); this.eyeKnown = 0;
    /** the game's own head, run a second time for when we have not been told */
    this.guess = new Head();
    this.reset();
  }

  reset() {
    /** upper body thrown about: displacement of the shoulders, m */ this.s = V(); this.sv = V();
    /** head on its neck: pitch, yaw, roll */ this.n = V(); this.nv = V();
    this.reach = { pitch: 0, roll: 0, yaw: 0 };
    this.lookYaw = 0; this.lookPitch = 0; this.tense = 0; this.lift = 0;
    this.wreck = -1; this.cheer = -1; this.wreckKind = ''; this.hit = 0;
    this.down = V(0, -1, 0);                       // which way is down in the car: matters once it is on its roof
    this.fresh = true;
    this.guess.reset(this.seat); this.eyeAt.set(0, 0, 0);
    for (const h of this.hands) h.key = '';
  }

  /** @param {import('../../types').GameEvent} e */
  event(e) {
    if (e.type === 'impact') {
      // the seat stops, they do not
      const k = Math.min(e.speed, 16) * (e.what === 'ground' ? 0.10 : 0.24);
      this.sv.x += e.dir.x * k; this.sv.z += e.dir.z * k; this.sv.y += k * 0.25;
      this.nv.x -= k * 2.6 * Math.max(0.2, -e.dir.z); this.nv.z += -e.dir.x * k * 3;
      this.hit = Math.max(this.hit, clamp01(e.speed / 9));
      this.guess.knock(e.speed, e.dir);
    } else if (e.type === 'wreck') { this.wreck = 0; this.wreckKind = e.kind; this.guess.knock(e.speed * 0.8, FORWARD); } else if (e.type === 'finish') this.cheer = 0;
    else if (e.type === 'land') { this.sv.y -= Math.min(1.4, e.speed * 0.22); this.nv.x -= Math.min(5, e.speed * 0.7); }
    else if (e.type === 'phase' && e.phase === 'ready') this.reset();
  }

  /** Springs: a torso held by belts, and a heavy helmet on a neck. */
  _springs(dt, acc) {
    const { s, sv, n, nv } = this, steps = Math.min(12, Math.ceil(dt * 240)), h = dt / steps;
    const ax = clamp(acc.x, -45, 45), ay = clamp(acc.y, -45, 45), az = clamp(acc.z, -45, 45);
    for (let i = 0; i < steps; i++) {
      sv.x += (-ax * 0.95 - s.x * 125 - sv.x * 8.5) * h; sv.y += (-ay * 0.85 - s.y * 230 - sv.y * 11) * h; sv.z += (-az * 0.95 - s.z * 120 - sv.z * 9) * h;
      s.addScaledVector(sv, h);
      if (s.z > 0.014) { s.z = 0.014; if (sv.z > 0) sv.z *= -0.25; }                                 // the backrest
      if (s.z < -0.30) { s.z = -0.30; if (sv.z < 0) sv.z *= -0.3; }                                  // the end of the belts
      if (s.y < -0.022) { s.y = -0.022; if (sv.y < 0) sv.y *= -0.2; } if (s.y > 0.075) { s.y = 0.075; if (sv.y > 0) sv.y *= -0.2; }
      if (Math.abs(s.x) > 0.16) { s.x = Math.sign(s.x) * 0.16; sv.x *= -0.3; }
      nv.x += (-az * 3.3 - ay * 1.5 - n.x * 165 - nv.x * 7.6) * h; nv.y += (ax * 1.0 - n.y * 190 - nv.y * 9) * h; nv.z += (ax * 3.0 - n.z * 150 - nv.z * 7.4) * h;
      n.addScaledVector(nv, h);
      n.x = clamp(n.x, -0.75, 0.45); n.y = clamp(n.y, -0.4, 0.4); n.z = clamp(n.z, -0.6, 0.6);
    }
  }

  /** How far the torso has to go so that both hands can get where they are going. */
  _reaching(dt, most) {
    let pitch = 0, roll = 0, yaw = 0;
    for (const h of this.hands) {
      const s = h.side ? 1 : -1; _a.set(this.o.x + REST.shoulder[0] * s, this.o.y, this.o.z); _b.copy(h.p).sub(_a);
      const L = _b.length(), over = Math.max(0, L - 0.585); if (over <= 0) continue;
      _b.multiplyScalar(over / L); const fwd = -_b.z, dn = -_b.y;
      const p = clamp((fwd * 1.05 + Math.max(0, dn) * 0.8) / 0.40, 0, most), r = clamp(_b.x / 0.40, -most * 0.8, most * 0.8);
      if (p > pitch) pitch = p; if (Math.abs(r) > Math.abs(roll)) roll = r; yaw += s * clamp(fwd * 1.5 + Math.abs(_b.x) * 0.3, 0, 0.42);
    }
    const r = this.reach, k = this.fresh ? 1 : 1 - Math.exp(-11 * dt);
    r.pitch += (pitch - r.pitch) * k; r.roll += (roll - r.roll) * k; r.yaw += (clamp(yaw, -0.45, 0.45) - r.yaw) * k;
  }

  _look(dt, yaw, pitch) {
    if (this.fresh) { this.lookYaw = yaw; this.lookPitch = pitch; }
    this.lookYaw = damp(this.lookYaw, clamp(yaw, -1.3, 1.3), 15, dt); this.lookPitch = damp(this.lookPitch, clamp(pitch, -1.05, 0.45), 15, dt);
  }

  /**
   * Torso and head from everything above, plus what this person is doing on purpose.
   * @param {number} dt @param {number} time @param {number} pitch lean forward @param {number} roll lean right
   * @param {number} headRoll @param {number} forward slide toward the front of the seat, m @param {number} shake 0..1+
   */
  _posture(dt, time, pitch, roll, headRoll, forward, shake) {
    const { rig, s, n, reach } = this, t = time + (this.seat === 'driver' ? 0 : 7.3), L = rig.lean, look = rig.look;
    const breath = Math.sin(t * (1.5 + this.tense * 2.2)) * (0.0016 + 0.0022 * this.tense);
    if (this.own) {
      // The player's own chest hangs under the camera: it goes where the eyes go, and leans a little to reach.
      const e = this.eyeAt;
      L.pitch = clamp(-e.z / 0.46, -0.10, 1.0) + Math.min(0.15, reach.pitch * 0.5); L.roll = clamp(e.x / 0.46, -0.6, 0.6) + clamp(reach.roll, -0.16, 0.16); L.yaw = reach.yaw * 0.7;
      const drop = 0.46 * (1 - Math.cos(clamp(Math.hypot(L.pitch, L.roll), 0, 1.2)));
      rig.slide.set(e.x * 0.12, clamp(e.y + drop, -0.07, 0.05) * 0.8, 0.012 + Math.min(0, e.z) * 0.1); rig.squash = breath - 0.008;
      rig.shrug = 0.012 * this.tense;
      look.yaw = this.lookYaw; look.pitch = this.lookPitch; look.roll = 0;
      this._wrecked(dt, 0.35);
      rig.solveBody(); return;
    }
    const buzz = shake, w1 = noise2(t * 13, 1.5, 3) * buzz, w2 = noise2(t * 15, 4.5, 4) * buzz, w3 = noise2(t * 11, 7.5, 5) * buzz;
    L.pitch = pitch + reach.pitch - s.z / 0.36 + w1 * 0.03; L.roll = roll + reach.roll + s.x / 0.38 + w2 * 0.03; L.yaw = reach.yaw + this.lookYaw * 0.16;
    rig.slide.set(s.x * 0.22, Math.max(-0.018, s.y), Math.min(0, s.z) * 0.22 - forward);
    rig.squash = clamp(s.y * 0.5, -0.016, 0.02) + breath; rig.shrug = 0.030 * this.tense + breath;
    look.yaw = this.lookYaw + n.y + w3 * 0.11 + L.yaw * 0.15; look.pitch = this.lookPitch + n.x + w1 * 0.09 - Math.max(0, L.pitch) * 0.12; look.roll = headRoll + n.z + w2 * 0.09 - L.roll * 0.45;
    this._wrecked(dt, 1);
    rig.solveBody();
  }

  /** The dashboard, eaten. Then a slow slump over whatever stopped them. */
  _wrecked(dt, much) {
    if (this.wreck < 0) return;
    this.wreck += dt;
    if (this.wreckKind === 'roll') return;                      // hanging in the belts, see the hands
    const t = this.wreck, { lean, look, slide } = this.rig, drv = this.seat === 'driver', full = drv ? 0.98 : 1.34;
    // out, off the dash, back down, and settling
    const hit = this.wreckKind === 'tree' ? 1 : 0, go = hit ? smoothstep(0, 0.13, t) : smoothstep(0.1, 1.1, t);
    const bounce = hit * Math.exp(-3.2 * Math.max(0, t - 0.13)) * Math.sin(clamp01((t - 0.13) / 0.36) * Math.PI) * 0.42, settle = 1 - 0.05 * smoothstep(0.5, 2.5, t);
    const k = go * much * (settle - bounce);
    if (!this.own) {
      lean.pitch = lerp(lean.pitch, full, k); lean.roll = lerp(lean.roll, drv ? 0.10 : -0.10, k); lean.yaw = lerp(lean.yaw, 0, k); slide.z -= 0.045 * k; slide.y = lerp(slide.y, 0, k);
      // face first, then the head rolls over toward the other one
      const side = (drv ? -1 : 1) * smoothstep(0.6, 1.5, t);
      look.pitch = lerp(look.pitch, lerp(-0.45, drv ? -0.80 : -0.95, smoothstep(0.05, 0.5, t)) + bounce * 0.9, go); look.yaw = lerp(look.yaw, side * 0.62, go); look.roll = lerp(look.roll, side * -0.30, go);
      this.rig.shrug = lerp(this.rig.shrug, 0.012, go);
    }
  }

  /** Let an arm hang, whichever way down is. */
  _dangle(h, x, z) {
    const s = h.side ? 1 : -1; h.job(DANGLE[h.side], 0.30, 0, 0.02, 0);
    this.rig.shoulder(h.side, _a);
    _p.copy(_a).addScaledVector(this.down, 0.47); _p.x += s * x; _p.z += z;
    if (this.down.y < -0.5) _p.y = Math.max(_p.y, 0.40);
    _f.copy(this.down).multiplyScalar(0.9); _f.z -= 0.35; _f.normalize();
    handQ(h.side, _f, _b.set(-s * 0.2, 0.1, -1), _q); h.hold('limp', _p, _q);
  }

  /** Hand on something flat: fingers one way, back of the hand another. */
  _lay(h, name, x, y, z, fx, fy, fz, bx, by, bz) { aim(_q, _f.set(fx, fy, fz).normalize(), _b.set(bx, by, bz)); return h.hold(name, _p.set(x, y, z), _q); }

  /** Resting on the thigh. */
  /** Still slumped over, one thumb goes up: held out over the middle of the car, the back of the hand to whoever sits in the other seat. */
  _thumb(h, t) {
    const s = h.side ? 1 : -1; h.job('thumb', 0.55, 0, 0.04, 0.02);
    handQ(h.side, _f.set(s * 0.62, 0.10, -0.78), _b.set(s * 0.08, 1, 0.10), _q); h.hold('thumbUp', _p.set(0, 0.88 + Math.sin(t * 9) * 0.012, -0.25), _q);
  }
  _lap(h) { const s = h.side ? 1 : -1; h.job(LAP[h.side], 0.28); this._lay(h, 'open', this.o.x + s * 0.112, 0.598 + Math.max(0, this.rig.slide.y), -0.035, -s * 0.22, -0.05, -1, s * 0.18, 1, 0); }

  _forearm(h, out) { return out.copy(h.p).sub(this.rig.arms[h.side].elbow).normalize(); }

  /** Hands, arms, legs, bones. */
  _finish(dt) {
    const { rig, hands } = this;
    for (const h of hands) { h.step(dt); const a = rig.arms[h.side]; a.p.copy(h.p); a.q.copy(h.q); a.pose.set(h.pose); a.settled = 0.2 + 0.8 * h.arrived; if (this.fresh) a.fresh = true; }
    rig.solveArms(this.fresh ? 1 : dt); rig.solveLegs(); rig.write();
    this.fresh = false;
  }

  /** Bookkeeping shared by both: which way is down, how frightened, how hard was that. */
  _begin(dt, run, view, tense) {
    this.own = (view.role === 'driver') === (this.seat === 'driver');
    const c = run.car, q = c.quat, x = -q.x, y = -q.y, z = -q.z, w = q.w;                             // world down, seen from the car
    this.down.set(-2 * (x * y - w * z), -(1 - 2 * (x * x + z * z)), -2 * (y * z + w * x));
    this.tense = damp(this.tense, clamp01(tense), tense > this.tense ? 12 : 3, dt); this.hit = damp(this.hit, 0, 2.2, dt);
    if (this.cheer >= 0) this.cheer += dt;
    this._springs(dt, c.acc);
    if (this.own) { if (this.eyeKnown > 0) this.eyeKnown -= dt; else this._guessEye(dt, run); }
  }

  /** Told nothing about the camera: run the same head the renderer runs, at the default amount of head motion. */
  _guessEye(dt, run) {
    const g = this.guess, e = this.eye;
    g.update(dt, run, 0.7);
    this.eyeAt.set(g.px - e.x, g.py - e.y, g.pz - e.z);
  }
}

// ================================================================ driver

const W = CABIN.wheelCentre, TILT = CABIN.wheelTilt, WN = V(0, Math.sin(TILT), Math.cos(TILT)), WU = V(0, Math.cos(TILT), -Math.sin(TILT)), RIM = CABIN.wheelRadius;
const TURNS = 7;                          // steering wheel per road wheel
const PI = Math.PI;
/** Quarter to three, with the little finger resting on the spoke: hands that sit any lower fall off the bottom of the driver's picture. */
const REST_AT = 0.12;
/** Measured up from there, rad: the lowest a hand ever goes, where it drops out of sight, the highest, and the least room between two hands. */
const LOWEST = -0.95, SEEN = -0.20, HIGHEST = 1.9, APART = 0.5;

export class Driver extends Person {
  constructor(scene) { super('driver', scene); this.lever = new Part('gearLever'); this.brakeLever = new Part('handbrake'); }

  reset() {
    super.reset();
    /** where on the rim each hand holds, rad round from three o'clock */ this.grip = [PI - REST_AT, REST_AT];
    this.regrip = [0, 0]; this.slip = [0, 0]; /** how far each hand is above its resting place on the rim, rad, on either side */ this.at = [0, 0]; /** and the lowest it may sink */ this.low = [LOWEST, LOWEST]; this.wrong = [0, 0]; this.turn = 0; this.shift = -1; this.gas = 0; this.brake = 0; this.foot = 0; this.clutch = 0; this.lean = 0; this.hunch = 0; this.pull = 0;
  }

  event(e) { super.event(e); if (e.type === 'gear') this.shift = 0; }

  /** @param {number} dt @param {import('../../types').Run} run @param {import('../../types').ViewState} view */
  update(dt, run, view) {
    const { car, cabin } = run, pose = view.driverPose;
    if (this.fresh) this.turn = car.steerAngle * TURNS;
    this._begin(dt, run, view, pose.panic);
    const running = run.phase === 'running', mud = running ? smoothstep(0.25, 0.7, cabin.mud.driverCover) : 0;
    this.hunch = damp(this.hunch, mud, 4, dt);
    // leans into the bend on purpose, while the bend throws him out of it
    this.lean = damp(this.lean, clamp(-car.acc.x / 9, -1, 1) * 0.6 + clamp(car.steerAngle / 0.35, -1, 1) * 0.4, 5, dt);
    this._look(dt, pose.lookYaw * (1 - 0.15 * this.hunch), pose.lookPitch + 0.10 * this.hunch);
    this._reaching(dt, 0.5);
    this._posture(dt, view.time, 0.02 + 0.30 * this.hunch + 0.05 * this.tense, -this.lean * 0.10, this.lean * 0.17, 0.03 * this.hunch, 0.25 + 0.9 * pose.panic + this.hit);
    this._hands(dt, run, pose, view.time);
    this._feet(dt, run);
    this._finish(dt);
  }

  _hands(dt, run, pose, time) {
    const { car } = run, [l, r] = this.hands, before = this.turn; this.turn = car.steerAngle * TURNS;
    const rate = (this.turn - before) / Math.max(dt, 1e-4), waiting = run.phase === 'ready' || run.phase === 'countdown';
    if (this.shift >= 0) this.shift += dt; if (this.shift > 0.34) this.shift = -1;
    if (this.wreck >= 0) return this._limp(run);
    const pull = car.handbrake || pose.handbrakeHand && run.phase === 'running';
    this._rim(l, dt, rate, r, time, waiting);
    if (this.cheer > 0.25 && this.cheer < 3 && !this.own) this._fist(r, time, -0.10);
    else if (pull) this._handbrake(r, car.handbrake);
    else if (this.shift >= 0 || (waiting && run.phaseTime > 0.4 && !this.own)) this._gear(r);
    else this._rim(r, dt, rate, l, time, waiting);
    for (const a of this.rig.arms) { a.swing = 0.78 + 0.25 * this.tense + 0.10 * noise2(time * 6, a.side * 9 + 0.5, 8) * (0.2 + this.tense); a.wall = 0.655; }
  }

  /**
   * A hand on the wheel: travels with it, and takes a fresh hold before the arms get tied up.
   * The driver looks at the road and sees only the upper half of the rim, so fresh holds are always taken up there, and there is nearly always a hand in it.
   */
  _rim(h, dt, rate, other, time, waiting) {
    const i = h.side, up = i ? 1 : -1, home = i ? REST_AT : PI - REST_AT, tick = Math.max(dt, 1e-3), climb = rate * up;
    const alone = !other.key.startsWith('rim'), beside = this.at[1 - i];                            // is the other hand holding on too, and where
    if (!h.key.startsWith('rim')) { this.at[i] = clamp(this.turn * up, -0.1, 0.9); this.grip[i] = home + this.at[i] * up - this.turn; h.job('rim' + this.regrip[i], 0.20, 0, 0.02, 0.03); }
    let u = (this.grip[i] + this.turn - home) * up;
    this.wrong[i] = Math.abs(rate) < 1.2 && Math.abs(this.turn) < 0.7 && Math.abs(u) > 0.30 ? this.wrong[i] + dt : 0;
    const far = u < -0.80 || u > 1.40, lost = u < SEEN && beside < SEEN && (climb < -1 || climb <= 1 && u <= beside);      // both out of sight: the one going down lets go first
    if (h.t >= 1 && other.t >= 1 && !alone && (far || lost || this.wrong[i] > 0.28)) {
      // high enough to pull down again, or low enough to push up again; back home if the wheel is at rest. Then allow for how far it turns on the way there.
      const quick = Math.abs(rate) > 2, goal = this.wrong[i] > 0.28 ? 0 : climb < 0 ? (quick ? 0.80 : 0.35) : 0;
      this.at[i] = u = clamp(goal - climb * 0.07, -0.1, PI - 2 * REST_AT - APART - Math.max(0, beside));
      this.grip[i] = home + u * up - this.turn; this.regrip[i] ^= 1; this.wrong[i] = 0;
      const a = home + u * 0.5 * up; h.job('rim' + this.regrip[i], far || lost ? 0.17 : 0.26, Math.cos(a) * 0.035, 0.030 + Math.sin(a) * 0.02, 0.045);
    }
    // While the other one is at the gear lever or the handbrake, this one lets the rim run through its fingers and climbs back into sight.
    this.low[i] = alone ? Math.min(0, Math.max(this.low[i], u) + 5 * tick) : LOWEST;
    // A keyboard spins the wheel faster than any arm: past a certain speed it runs through the fingers as well.
    const most = 11 * tick, held = this.at[i] + clamp(clamp(u, this.low[i], HIGHEST) - this.at[i], -most, most), loose = Math.abs(held - u) / tick > 1.2;
    this.at[i] = held; if (held !== u) this.grip[i] = home + held * up - this.turn;
    this.slip[i] = damp(this.slip[i], loose ? 1 : 0, loose ? 25 : 8, dt);
    const a = home + held * up, c = Math.cos(a), s = Math.sin(a);
    _p.set(W.x, W.y, W.z).addScaledVector(X, c * RIM).addScaledVector(WU, s * RIM);
    _a.copy(X).multiplyScalar(-s).addScaledVector(WU, c); if (!i) _a.negate();                       // along the rim, toward the thumb
    _b.copy(X).multiplyScalar(c).addScaledVector(WU, s).addScaledVector(WN, 0.35);                   // back of the hand: outward and toward the driver
    h.bar('rim', _p, _a, _b, this._forearm(h, _f), 0.85);
    if (this.slip[i] > 0.01) h.fingers('rimLoose', this.slip[i]);
    if (waiting && !this.own) {                                                                      // drumming on the rim
      const beat = Math.max(0, Math.sin(time * 11 + i * 2)); for (let f = 0; f < 4; f++) h.to.pose[f * 4 + 1] -= 0.30 * Math.max(0, Math.sin(time * 11 + i * 2 - f * 0.7)) * (0.4 + beat * 0.6);
    }
  }

  _gear(h) {
    const part = this.lever.find(this.scene, h.job('gear', 0.12, 0.02, 0.03, 0.0));
    if (part) { this.lever.point(-0.0128, 0.232, 0.0395, _p); this.lever.point(-0.0128, 0.332, 0.0739, _a).sub(_p).normalize(); } else { _p.set(0.0, 0.6, -0.25); _a.set(0, 0.95, 0.3); }
    aim(_q, _f.set(0.34, -0.35, -1).normalize(), _a); h.hold('ball', _p, _q);
  }

  _handbrake(h, on) {
    const part = this.brakeLever.find(this.scene, h.job('handbrake', 0.15, -0.03, 0.05, 0.0)), H = CABIN.handbrake;
    if (part) { this.brakeLever.point(0, 0.115, -0.214, _p); this.brakeLever.point(0, 0.162, -0.302, _a).sub(_p).normalize(); } else { this.pull = damp(this.pull, on ? 1 : 0, 18, 1 / 60); _p.set(H.x, H.y + this.pull * 0.09, H.z + this.pull * 0.05); _a.set(0, 0.47 + this.pull * 0.4, -0.88 + this.pull * 0.2).normalize(); }
    h.bar('bar', _p, _a, _b.set(-0.15, 0.88, 0.45), this._forearm(h, _f), 0.7);
  }

  _fist(h, time, x) {
    h.job('fist', 0.3); const up = 0.05 * Math.sin(time * 13), s = h.side ? 1 : -1;
    handQ(h.side, _f.set(-s * 0.25, 0.92, -0.30), _b.set(-s, 0, 0.2), _q); h.hold('fist', _p.set(this.o.x + s * 0.20 + x * 0.2, 1.09 + up, -0.02), _q);
  }

  /** After the tree: one hand still loosely on the wheel, the other gone. Later, a thumb. */
  _limp(run) {
    const [l, r] = this.hands, t = this.wreck;
    if (this.wreckKind === 'roll' && !this.own) { this._dangle(l, 0.06, -0.16); this._dangle(r, 0.04, -0.30); return; }
    if (t < 0.10 && !this.fresh) return;
    const a = PI + 0.72; _p.set(W.x, W.y, W.z).addScaledVector(X, Math.cos(a) * RIM).addScaledVector(WU, Math.sin(a) * RIM);
    l.job('limpRim', 0.35); _a.copy(X).multiplyScalar(Math.sin(a)).addScaledVector(WU, -Math.cos(a)); _b.copy(X).multiplyScalar(-0.75).addScaledVector(WN, 0.7);
    l.bar('rim', _p, _a, _b, this._forearm(l, _f), 0.8); l.fingers('limp', 0.55);
    if (!this.own && t > 1.9 && t < 4.0) this._thumb(r, t); else this._dangle(r, 0.03, -0.16);
    void run;
  }

  _feet(dt, run) {
    const { car } = run, [l, r] = this.rig.legs;
    const gas = this.wreck >= 0 ? 0 : car.throttle, brake = this.wreck >= 0 ? 0 : car.brake;
    this.gas = damp(this.gas, gas, 18, dt); this.brake = damp(this.brake, brake, 18, dt);
    this.foot = damp(this.foot, brake > 0.12 && brake > gas ? 1 : 0, 16, dt); this.clutch = damp(this.clutch, this.shift >= 0 && this.shift < 0.2 ? 1 : 0, 22, dt);
    const f = this.foot, hop = Math.sin(clamp01(f) * PI) * 0.02, press = lerp(this.gas, this.brake, f), lift = Math.max(0, this.s.y) * 0.5;
    // ankle placed so that the ball of the foot sits on the pad and the heel on the floor
    r.p.set(lerp(-0.268, -0.352, f), 0.217 + hop + lift, -0.532 - 0.014 * press); r.tilt = 0.93 - 0.30 * press; r.turn = lerp(0.02, -0.10, f); r.open = 0.10;
    l.p.set(-0.482, 0.222 + lift, -0.528 - 0.022 * this.clutch); l.tilt = 0.93 - 0.34 * this.clutch; l.turn = 0.10; l.open = 0.20;
  }
}

// ================================================================ navigator

const TAB = CABIN.tabletSize, DASH_Y = 0.8815;

export class Navigator extends Person {
  constructor(scene) { super('navigator', scene); this.knobPart = new Part('wiperKnob'); }

  reset() { super.reset(); this.brace = 0; this.count = 0; this.countT = 9; this.pointT = 9; this.pointDir = 1; this.fetch = 1; this.twist = 0; /** the tablet, a frame ago */ this.tabP = V(); this.tabQ = Q(); }

  event(e) {
    super.event(e);
    if (e.type === 'count') { this.count = e.n; this.countT = 0; }
    if (e.type === 'tabletDrop' && e.thrown) { this.sv.z -= 0.25; this.sv.x += 0.2; }
  }

  /** @param {number} dt @param {import('../../types').Run} run @param {import('../../types').ViewState} view */
  update(dt, run, view) {
    const { car, cabin } = run, pose = view.navPose, t = cabin.tablet;
    this._begin(dt, run, view, Math.max(pose.brace, car.airborne ? 0.4 : 0));
    this.countT += dt; this.pointT += dt;
    // for the player 'brace' only means empty hands, for the AI it means that a tree is coming
    this.brace = damp(this.brace, this.wreck >= 0 ? 0 : pose.task === 'brace' ? Math.max(this.own ? 0.25 : 0.8, pose.brace) : pose.brace, 9, dt);
    // the head does most of the looking, the eyes behind the visor do the rest
    this._look(dt, pose.lookYaw * 0.92, pose.lookPitch * 0.86);
    this._reaching(dt, t.reaching || pose.task === 'reach' || cabin.door.grabbed || pose.task === 'door' ? 1.05 : 0.5);
    this._posture(dt, view.time, 0.03 - 0.05 * this.brace, 0, 0.05 * Math.sin(view.time * 0.23), -0.01 * this.brace, 0.22 + 0.75 * this.brace + this.hit);
    this._hands(dt, run, pose, view.time);
    this.tabP.set(t.pos.x, t.pos.y, t.pos.z); this.tabQ.set(t.quat.x, t.quat.y, t.quat.z, t.quat.w);
    this._feet(dt, run);
    this._finish(dt);
  }

  _hands(dt, run, pose, time) {
    const { cabin } = run, [l, r] = this.hands, t = cabin.tablet, task = pose.task;
    for (const a of this.rig.arms) { a.swing = 0.70 + 0.2 * this.tense + 0.10 * noise2(time * 6, a.side * 9 + 40.5, 8) * (0.15 + this.tense); a.wall = cabin.door.angle > 0.25 && a.side ? 1.2 : 0.655; }
    if (this.wreck >= 0) return this._limp(run);
    const knob = cabin.knobHeld || (task === 'knob' && !t.held), door = cabin.door.grabbed || (task === 'door' && !cabin.door.latched), brace = task === 'brace' || pose.brace > 0.7;
    const fetching = (t.reaching || task === 'reach') && !t.held && !t.lost;
    if (fetching && !this.fetching) this.fetch = t.pos.x > this.o.x + 0.06 ? 1 : 0;                   // nearest hand goes
    this.fetching = fetching;

    // --- left hand: the busy one
    const counting = !this.own && run.phase === 'countdown' && this.countT < 1.1 && this.count > 0, go = !this.own && this.count === 0 && this.countT < 0.75;
    const pointing = !this.own && (task === 'point' || go);
    if (knob) this._knob(l, cabin, time);
    else if (this.cheer > 0.25 && this.cheer < 3.2 && !this.own) this._fist(l, time);
    else if (counting) this._count(l, time);
    else if (pointing) this._point(l, run, pose, time, go);
    else if (t.held) this._tablet(l, t);
    else if (fetching && this.fetch === 0) this._fetch(l, t);
    else if (brace) this._dash(l, 0.235);
    else if (fetching) this._dash(l, 0.27); else this._lap(l);

    // --- right hand: the door, the cage, the other side of the tablet
    if (door) this._door(r, cabin.door.angle);
    else if (t.held && !(brace && !this.own)) this._tablet(r, t);
    else if (fetching && this.fetch === 1) this._fetch(r, t);
    else if (brace) this._cage(r);
    else if (knob || fetching) this._handle(r);
    else this._lap(r);
  }

  /** Exactly on the edge of the tablet, wherever the tablet is. */
  _tablet(h, t) {
    const s = h.side ? 1 : -1, caught = h.key === 'fetch';
    if (h.job('tablet', caught ? 0.16 : 0.22, 0, caught ? 0 : -0.02, caught ? 0.02 : 0.05)) h.riding = caught;
    // the hand that fished it out comes up together with it
    else if (h.riding && h.t < 1) h.ride(this.tabP, this.tabQ, _a.set(t.pos.x, t.pos.y, t.pos.z), _r.set(t.quat.x, t.quat.y, t.quat.z, t.quat.w));
    _q.set(t.quat.x, t.quat.y, t.quat.z, t.quat.w); _p.set(s * TAB.x / 2, -0.020, 0).applyQuaternion(_q); _p.x += t.pos.x; _p.y += t.pos.y; _p.z += t.pos.z;
    h.hold('plate', _p, _q);
  }

  /** Stretching after it: the hand goes from wherever it is to the near edge, and closes at the end. */
  _fetch(h, t) {
    const s = h.side ? 1 : -1; h.job('fetch', 0.25); this.had = false;
    this.rig.shoulder(h.side, _a); _b.set(t.pos.x, t.pos.y, t.pos.z).sub(_a).normalize();
    // come down on it from above, fingers first
    const k = smoothstep(0.15, 1, t.reach), grope = (1 - k) * 0.03;
    _f.copy(_b); _f.y = Math.min(_f.y, -0.25); _f.normalize(); aim(_q, _f, _d.set(s * 0.25, 1, 0.35));
    _p.set(t.pos.x + s * 0.07, t.pos.y + 0.012 + (1 - k) * 0.10, t.pos.z + 0.03).addScaledVector(_b, -(1 - k) * 0.22);
    _p.x += grope * Math.sin(t.reach * 21); _p.y = Math.max(_p.y, 0.18);
    h.hold('open', _p, _q); if (k > 0.7) h.fingers('plate', (k - 0.7) / 0.3);
  }

  _knob(h, cabin, time) {
    const K = CABIN.knob, part = this.knobPart.find(this.scene, h.job('knob', 0.20, 0, 0.05, 0.05));
    // he has to fight it: it wants to spring back, so the hand saws to and fro with the blades
    const w = cabin.wiper, saw = Math.sin(w.phase * Math.PI * 4) * 0.20 + Math.sin(time * 41) * 0.012, turn = part ? part.rotation.z : -0.6;
    this.twist = 0.30 + (turn + 0.115) * 0.62 + (w.running ? saw : 0);
    _q.setFromAxisAngle(Z, this.twist); h.hold('knob', _p.set(K.x, K.y, K.z + 0.003), _q);
  }

  _door(h, angle) {
    h.job('door', 0.18, -0.02, 0.05, 0);
    const D = CABIN.doorHandle; doorPoint(angle, D.x, D.y, _p); _c.set(Math.cos(angle), 0, -Math.sin(angle));       // outward through the door
    _p.addScaledVector(_c, -0.030); _a.set(-Math.sin(angle), 0, -Math.cos(angle));                                    // along the handle, forward
    h.bar('bar', _p, _a, _b.copy(_c).multiplyScalar(0.55).addScaledVector(Y, 0.85), this._forearm(h, _f), 1.0);
  }

  _dash(h, x) { h.job('dash', 0.16, 0, 0.06, 0); this._lay(h, 'flat', x, DASH_Y, -0.520, h.side ? -0.15 : 0.18, -0.02, -1, 0, 1, 0); }
  _handle(h) { h.job('handle', 0.22); h.bar('bar', _p.set(0.475, 0.7885, -0.447), _a.set(-1, 0, 0), _b.set(0, 0.75, 0.65), this._forearm(h, _f), 0.8); }

  /** The foam-wrapped bar above his door. */
  _cage(h) { h.job('cage', 0.20, 0, 0.04, 0.02); h.bar('tube', _p.set(0.533, 1.2785, 0.005), _a.set(0, 0, -1), _b.set(-0.75, -0.35, 0), this._forearm(h, _f), 1.0); this.rig.arms[h.side].swing = 1.1; }

  /** That way! */
  _point(h, run, pose, time, go) {
    if (h.job('point', 0.17, 0, 0.05, 0.03)) {
      this.pointT = 0;
      const next = run.stage && run.stage.corners ? run.stage.corners.find((c) => c.s1 > run.s) : null;
      this.pointDir = Math.abs(pose.lookYaw) > 0.3 ? Math.sign(pose.lookYaw) : next ? next.dir : 1;
    }
    const jab = Math.max(0, Math.sin(this.pointT * 19)) ** 2 * 0.055, d = go ? 0 : this.pointDir;
    _f.set(d ? -d * 0.90 : 0, d ? 0.10 : 0.06, d ? -0.42 : -1).normalize();
    // left across the driver's nose; right with the arm folded in front of himself
    if (d > 0) _p.set(-0.015, 0.975, -0.330); else if (d < 0) _p.set(0.165, 0.985, -0.300); else _p.set(0.05, 0.985, -0.390);
    _p.addScaledVector(_f, jab); handQ(h.side, _f, _b.set(d ? 0 : 0.6, 1, d ? 0.55 : 0), _q); h.hold('point', _p, _q);
    this.rig.arms[h.side].swing = d < 0 ? 1.0 : 0.8;
  }

  /** Three, two, one, held up where the driver can see it. */
  _count(h, time) {
    const n = clamp(this.count, 1, 3), name = n === 3 ? 'three' : n === 2 ? 'two' : 'one'; h.job('count', 0.25);
    const chop = Math.exp(-this.countT * 9) * 0.035;
    // palm toward the driver, or the fingers line up and he sees only one
    handQ(h.side, _f.set(0.02, 0.98, -0.14), _b.set(-0.79, 0, -0.61), _q); h.hold(name, _p.set(0.005, 0.965 - chop, -0.270), _q); void time;
  }

  _fist(h, time) { h.job('fist', 0.3); const up = 0.05 * Math.sin(time * 12 + 1), s = h.side ? 1 : -1; handQ(h.side, _f.set(-s * 0.2, 0.92, -0.3), _b.set(-s, 0, 0.2), _q); h.hold('fist', _p.set(this.o.x + s * 0.21, 1.08 + up, -0.03), _q); }

  _limp(run) {
    const [l, r] = this.hands, t = this.wreck;
    if (this.wreckKind === 'roll' && !this.own) { this._dangle(l, 0.04, -0.30); this._dangle(r, 0.08, -0.16); return; }
    if (t < 0.10 && !this.fresh) return;
    // one arm thrown over the dash, the other hanging
    r.job('sprawl', 0.22, 0, 0.05, 0); this._lay(r, 'flat', 0.520, DASH_Y, -0.590, -0.35, 0, -1, 0.05, 1, 0); r.fingers('limp', 0.45);
    if (!this.own && t > 2.1 && t < 4.3) this._thumb(l, t); else this._dangle(l, 0.02, -0.20);
    void run;
  }

  _feet(dt, run) {
    const push = this.brace * 0.03, lift = Math.max(0, this.s.y);
    for (const g of this.rig.legs) { g.p.set(this.o.x + g.sign * 0.105, 0.226 + lift * 0.6, -0.515 - push); g.tilt = 0.80; g.turn = 0.12; g.open = 0.22; }
    void dt; void run;
  }
}
