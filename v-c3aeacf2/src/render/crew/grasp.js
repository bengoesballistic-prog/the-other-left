// Puts hands on things. A Hand always has one job (a key), and whenever the job changes it travels there from
// wherever it was: opening on the way out, closing on arrival, sticking exactly to the object once it is there.
import * as THREE from '../../../vendor/three.module.js';
import { GRIPS } from './poses.js';
import { POSE_SIZE } from './hand.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** For every grip and side: the hand as seen from the thing it holds. @type {Record<string, {p:THREE.Vector3, q:THREE.Quaternion, f:THREE.Vector3}[]>} */
const FROM = {};
for (const name in GRIPS) FROM[name] = [0, 1].map((side) => {
  const h = GRIPS[name].hold.clone(); if (!side) h.premultiply(MIRROR).multiply(MIRROR);
  const p = V(), q = Q(); h.invert().decompose(p, q, V());
  return { p, q, f: new THREE.Vector3(0, 0, -1).applyQuaternion(q) };          // f: where the fingers point, in the object's frame
});

const _x = V(), _y = V(), _z = V(), _q = Q(), _r = Q(), _m = new THREE.Matrix4(), _v = V();

export class Hand {
  /** @param {number} side 0 left, 1 right */
  constructor(side) {
    this.side = side; this.key = ''; this.t = 1; this.time = 0.2; this.since = 0;
    this.from = { p: V(), q: Q(), pose: new Float32Array(POSE_SIZE) };
    /** where the job wants the hand right now: written by the aim functions below */
    this.to = { p: V(), q: Q(), pose: new Float32Array(POSE_SIZE) };
    /** where it is */
    this.p = V(); this.q = Q(); this.pose = new Float32Array(POSE_SIZE).fill(0.3);
    /** which way it swings out on the way, body frame, m */
    this.lift = V();
    /** already holding on to the thing it is settling onto */
    this.riding = false;
  }

  /** @returns {boolean} true if this is a new job */
  job(key, time = 0.22, lx = 0, ly = 0.03, lz = 0.03) {
    if (key === this.key) return false;
    const first = this.key === '';
    this.key = key; this.time = time; this.t = first ? 1 : 0; this.since = 0; this.lift.set(lx, ly, lz);
    this.from.p.copy(this.p); this.from.q.copy(this.q); this.from.pose.set(this.pose);
    return true;
  }

  /**
   * Keep the starting point of a journey fixed to something that is itself moving, for a hand that already has hold of it.
   * @param {THREE.Vector3} p0 @param {THREE.Quaternion} q0 where the thing was last frame @param {THREE.Vector3} p1 @param {THREE.Quaternion} q1 where it is now
   */
  ride(p0, q0, p1, q1) {
    _q.copy(q1).multiply(_r.copy(q0).invert());
    this.from.p.sub(p0).applyQuaternion(_q).add(p1); this.from.q.premultiply(_q);
  }

  /** 1 when the hand has arrived. */
  get arrived() { return smooth(this.t); }

  step(dt) {
    const { from, to } = this;
    // a long way takes longer: hands are quick, not instant
    if (this.since === 0) this.time = Math.max(this.time, Math.min(0.34, from.p.distanceTo(to.p) / 2.7));
    this.since += dt;
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.time);
    const w = smooth(this.t), arc = Math.sin(Math.PI * w);
    this.p.copy(from.p).lerp(to.p, w).addScaledVector(this.lift, arc);
    this.q.copy(from.q).slerp(to.q, w);
    // fingers open while travelling and close last
    const g = smooth(clamp(this.t * 1.25 - 0.25, 0, 1)), ease = 1 - 0.38 * arc;
    for (let i = 0; i < POSE_SIZE; i++) { const v = from.pose[i] + (to.pose[i] - from.pose[i]) * g; this.pose[i] = i < 16 && i % 4 ? v * ease : v; }
  }

  // ---------------------------------------------------------------- ways to hold

  /** Mix in another finger pose. */
  fingers(name, k = 1) { const a = GRIPS[name].pose, o = this.to.pose; if (k >= 1) o.set(a); else for (let i = 0; i < POSE_SIZE; i++) o[i] += (a[i] - o[i]) * k; return this; }

  /** Object frame known completely: line the grip up with it. */
  hold(name, p, q) {
    const f = FROM[name][this.side];
    this.to.p.copy(f.p).applyQuaternion(q).add(p); this.to.q.copy(q).multiply(f.q);
    return this.fingers(name);
  }

  /**
   * A bar can be gripped at any angle round itself: pick the one that suits the forearm.
   * @param {string} name @param {THREE.Vector3} p @param {THREE.Vector3} thumb along the bar toward the thumb, unit
   * @param {THREE.Vector3} back where the back of the hand should roughly face @param {THREE.Vector3} forearm unit, elbow to wrist
   */
  bar(name, p, thumb, back, forearm, slack = 0.9) {
    const f = FROM[name][this.side];
    _x.copy(thumb); if (!this.side) _x.negate();
    _y.copy(back).addScaledVector(_x, -back.dot(_x)).normalize(); _z.crossVectors(_x, _y);
    const have = Math.atan2(f.f.z, f.f.y), want = Math.atan2(forearm.dot(_z), forearm.dot(_y));
    let turn = want - have; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); turn = clamp(turn, -slack, slack);
    const c = Math.cos(turn), s = Math.sin(turn);
    _v.copy(_y); _y.multiplyScalar(c).addScaledVector(_z, s); _z.multiplyScalar(c).addScaledVector(_v, -s);
    _q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    return this.hold(name, p, _q);
  }
}
