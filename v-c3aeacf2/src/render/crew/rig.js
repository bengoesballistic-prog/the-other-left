// Moves one person: a spine that leans, a neck that looks, arms and legs that reach for things.
// Works in the car's body frame. Nothing here allocates once built.
import * as THREE from '../../../vendor/three.module.js';
import { REST, BONES, PELVIS, SPINE, CHEST, NECK, HEAD, SEAT, arm, hand, leg, CLAVICLE, ARM_SWING, ARM_FULL, ELBOW, FORE, FORE_TWIST, THIGH, KNEE, SHIN, FOOT, UPPER_ARM, FOREARM } from './skeleton.js';
import { HAND_BONES, WRIST, FOREARM_END, POSE_SIZE, poseHand, restPose } from './hand.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), M = () => new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1), MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

const _x = V(), _y = V(), _z = V(), _m = M(), _q = Q(), _q2 = Q(), _v = V(), _w = V(), _n = V(), _u = V(), _o = V(), _f = V(), _l = V(), _e = V(), _c = V(), _eu = new THREE.Euler();
/** Frame with -Z along `dir` and +Y as near as possible to `up`. */
export function aim(out, dir, up) {
  _z.copy(dir).negate(); _y.copy(up).addScaledVector(_z, -up.dot(_z)).normalize(); _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
const FORWARD = new THREE.Vector3(0, 0, -1), UP = new THREE.Vector3(0, 1, 0);

/** Joint offsets of both sides, measured from their parent joint. */
const side3 = (p, s) => new THREE.Vector3(p[0] * s, p[1], p[2]);
const sub = (a, b) => new THREE.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const J = {
  waist: sub(REST.waist, REST.hips), chest: sub(REST.chest, REST.waist), neck: sub(REST.neck, REST.chest), head: sub(REST.head, REST.neck),
  shoulder: [-1, 1].map((s) => side3(REST.shoulder, s).sub(side3(REST.chest, 1))), hip: [-1, 1].map((s) => side3(REST.hip, s).sub(side3(REST.hips, 1))),
};
export const THIGH_L = side3(REST.hip, 1).distanceTo(side3(REST.knee, 1)), SHIN_L = side3(REST.knee, 1).distanceTo(side3(REST.ankle, 1));

/** Where the hand hangs while the arm is being modelled: straight on from the forearm, back of the hand outward. */
export function restHand(side) {
  const s = side ? 1 : -1, E = side3(REST.elbow, s), W = side3(REST.wrist, s), S = side3(REST.shoulder, s), f = W.clone().sub(E).normalize();
  const n = W.clone().sub(S).normalize(), o = E.clone().sub(S); o.addScaledVector(n, -o.dot(n)); o.addScaledVector(f, -o.dot(f)).normalize();
  const out = new THREE.Vector3().crossVectors(o, f).multiplyScalar(s);
  return { p: W, q: aim(Q(), f, out), out, f, E, S };
}

export class Rig {
  /** @param {{x:number,y:number,z:number}} origin half way between this person's shoulder joints, body frame */
  constructor(origin) {
    this.origin = new THREE.Vector3(origin.x, origin.y, origin.z);
    this.bones = Array.from({ length: BONES }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
    /** current position and orientation of every bone */
    this.p = this.bones.map(V); this.q = this.bones.map(Q);

    // ---- what the solver reads every frame ----
    /** lean of the whole torso: forward, to the right, turn to the left (rad) */
    this.lean = { pitch: 0, roll: 0, yaw: 0 };
    /** the pelvis sliding about on the seat, m */
    this.slide = V();
    /** the chest squashed down or stretched up, m */
    this.squash = 0;
    /** shrugged shoulders, m, and how far each is pushed forward to reach */
    this.shrug = 0;
    /** where the head looks, body frame: yaw + left, pitch + up, roll + to the left shoulder */
    this.look = { yaw: 0, pitch: 0, roll: 0 };
    this.arms = [0, 1].map((side) => ({
      side, sign: side ? 1 : -1,
      /** wrist target */ p: V(), q: Q(), pose: restPose(),
      /** preferred swing of the elbow: 0 = straight down, + = outward, rad */ swing: 0.7,
      /** elbows may not go past this |x| (doors), m */ wall: 0.655,
      /** 0..1: how much the comfort of the wrist counts. Low while the hand is on its way somewhere */ settled: 1,
      phi: 0.7, shift: V(), elbow: V(), stretch: 1, fresh: true, need: V(),
      frames: Array.from({ length: HAND_BONES }, M),
    }));
    this.legs = [0, 1].map((side) => ({ side, sign: side ? 1 : -1, /** ankle target */ p: V(), /** toe direction pitch, rad above level, and turn outward */ tilt: 0.86, turn: 0.05, open: 0.25 }));

    this._pose();
    this.skeleton = new THREE.Skeleton(this.bones, this._bind());
  }

  /** Bone matrices of the modelling pose, inverted. Everything is modelled round the person's own origin. */
  _bind() {
    const m = Array.from({ length: BONES }, M), at = (b, p, q = _q.identity()) => m[b].compose(_v.set(p[0], p[1], p[2]), q, ONE);
    at(PELVIS, REST.hips); at(SPINE, REST.waist); at(CHEST, REST.chest); at(NECK, REST.neck); at(HEAD, REST.head); at(SEAT, [0, 0, 0]);
    const rest = Array.from({ length: HAND_BONES }, M); poseHand(restPose(), rest);
    for (let side = 0; side < 2; side++) {
      const s = side ? 1 : -1, h = restHand(side), d = h.E.clone().sub(h.S).normalize(), up = aim(Q(), d, h.out), fore = aim(Q(), h.f, h.out), S = h.S.toArray(), E = h.E.toArray();
      at(arm(side, CLAVICLE), S); at(arm(side, ARM_SWING), S); at(arm(side, ARM_FULL), S, up);
      at(arm(side, ELBOW), E, up.clone().slerp(fore, 0.5)); at(arm(side, FORE), E, fore); at(arm(side, FORE_TWIST), E, fore);
      const H = M().compose(h.p, h.q, ONE);
      for (let b = 0; b < HAND_BONES; b++) { const local = b >= WRIST ? M() : rest[b].clone(); if (!side) local.premultiply(MIRROR).multiply(MIRROR); m[hand(side, b)].multiplyMatrices(H, local); }
      const hip = side3(REST.hip, s), knee = side3(REST.knee, s), ankle = side3(REST.ankle, s), a = knee.clone().sub(hip).normalize(), b2 = ankle.clone().sub(knee).normalize();
      const line = ankle.clone().sub(hip).normalize(), pole = knee.clone().sub(hip); pole.addScaledVector(line, -pole.dot(line)).normalize();
      const qa = aim(Q(), a, pole), qb = aim(Q(), b2, shinUp(qa, b2, V()));
      at(leg(side, THIGH), hip.toArray(), qa); at(leg(side, KNEE), knee.toArray(), qa.clone().slerp(qb, 0.5)); at(leg(side, SHIN), knee.toArray(), qb); at(leg(side, FOOT), ankle.toArray(), footQ(Q(), 0.86, 0.05 * s));
    }
    return m.map((x) => x.invert());
  }

  /** Everything at rest, so that the first frame has sensible numbers. */
  _pose() {
    for (const a of this.arms) { const h = restHand(a.side); a.p.copy(h.p).add(this.origin); a.q.copy(h.q); a.elbow.copy(h.E).add(this.origin); a.fresh = true; }
    for (const l of this.legs) l.p.copy(side3(REST.ankle, l.sign)).add(this.origin);
  }

  _set(b, p, q) { this.p[b].copy(p); this.q[b].copy(q); }

  /** Spine, neck and head. Call before reading shoulder positions. */
  solveBody() {
    const { p, q, lean, look, slide } = this;
    const turn = (share, roll, yaw) => _q.setFromEuler(_eu.set(-lean.pitch * share, lean.yaw * yaw, -lean.roll * roll, 'YXZ'));
    p[PELVIS].set(REST.hips[0], REST.hips[1], REST.hips[2]).add(this.origin).add(slide); q[PELVIS].copy(turn(0.30, 0.25, 0.10));
    p[SPINE].copy(J.waist).applyQuaternion(q[PELVIS]).add(p[PELVIS]); q[SPINE].copy(q[PELVIS]).multiply(turn(0.38, 0.40, 0.40));
    p[CHEST].copy(J.chest); p[CHEST].y += this.squash; p[CHEST].applyQuaternion(q[SPINE]).add(p[SPINE]); q[CHEST].copy(q[SPINE]).multiply(turn(0.32, 0.35, 0.50));
    // the head mostly keeps its own direction and only half follows the chest
    _q2.setFromEuler(_eu.set(look.pitch, look.yaw, look.roll, 'YXZ'));
    _q.copy(q[CHEST]).slerp(_q2, 0.45);
    p[NECK].copy(J.neck).applyQuaternion(q[CHEST]).add(p[CHEST]); q[NECK].copy(_q);
    p[HEAD].copy(J.head).applyQuaternion(q[NECK]).add(p[NECK]); q[HEAD].copy(_q2);
    p[SEAT].copy(this.origin); q[SEAT].identity();
  }

  /** Shoulder joint before it stretches forward for anything. */
  shoulder(side, out) { return out.copy(J.shoulder[side]).applyQuaternion(this.q[CHEST]).add(this.p[CHEST]); }

  /** @param {number} dt */
  solveArms(dt) { this._arm(this.arms[0], dt); this._arm(this.arms[1], dt); }

  _arm(a, dt) {
    const { p, q } = this, s = a.sign, side = a.side;
    // --- shoulder: slides toward whatever is far away
    this.shoulder(side, _c); _c.y += this.shrug;
    _v.copy(a.p).sub(_c); const far = _v.length(), want = clamp((far - 0.50) / 0.10, 0, 1) * 0.062;
    _v.multiplyScalar(want / (far || 1)); _v.y = _v.y * 0.7 + clamp((a.p.y - _c.y - 0.05) * 0.12, 0, 0.045);
    if (a.fresh) a.shift.copy(_v); else a.shift.lerp(_v, 1 - Math.exp(-14 * dt));
    const S = p[arm(side, CLAVICLE)].copy(_c).add(a.shift);
    q[arm(side, CLAVICLE)].copy(q[CHEST]);

    // --- how long the arm has to be
    _n.copy(a.p).sub(S); let D = _n.length(); _n.multiplyScalar(1 / (D || 1));
    // An arm that snaps dead straight looks broken, so the last bit is taken up gradually: by the sleeve, not the elbow.
    const reach = UPPER_ARM + FOREARM, soft = reach * 0.92, rest = reach - soft; let k = 1;
    if (D > soft) { const s = soft + rest * (1 - Math.exp((soft - D) / rest)); k = Math.min(1.17, D / s); D = Math.min(D, s * k); }
    if (D < 0.12) D = 0.12;
    a.stretch = k;
    const L1 = UPPER_ARM * k, L2 = FOREARM * k, W = _w.copy(S).addScaledVector(_n, D);
    const along = clamp((L1 * L1 - L2 * L2 + D * D) / (2 * D), -L1, L1), out = Math.sqrt(Math.max(0, L1 * L1 - along * along));

    // --- which way the elbow points: the cheapest of a fan of candidates
    _u.set(0, -1, 0.22); _u.addScaledVector(_n, -_u.dot(_n)).normalize();
    _o.crossVectors(_n, _u).multiplyScalar(-s);                             // outward
    const best = this._elbow(a, S, W, along, out);
    a.phi = a.fresh ? best : a.phi + clamp((best - a.phi) * (1 - Math.exp(-13 * dt)), -4.5 * dt, 4.5 * dt);     // elbows are heavy
    a.fresh = false;
    const c = Math.cos(a.phi), d = Math.sin(a.phi), E = p[arm(side, ELBOW)].copy(S).addScaledVector(_n, along).addScaledVector(_u, c * out).addScaledVector(_o, d * out);
    a.elbow.copy(E);

    // --- orientations. `_l` is the outer side of the arm, square to the plane it bends in. Taken from that plane and not from either half
    // of the arm: with the hand close to its own shoulder the forearm leans back past the line, and a side worked out from it would flip over.
    _e.copy(_u).multiplyScalar(c).addScaledVector(_o, d);                    // from the shoulder-wrist line to the elbow
    _l.crossVectors(_e, _n).multiplyScalar(s);
    const upper = _f.copy(E).sub(S).normalize();
    p[arm(side, ARM_FULL)].copy(S); aim(q[arm(side, ARM_FULL)], upper, _l);
    // the top of the sleeve follows the direction of the arm but not its twist
    _v.copy(upper).applyQuaternion(_q.copy(q[CHEST]).invert()); _q2.setFromUnitVectors(DIR[side], _v);
    p[arm(side, ARM_SWING)].copy(S); q[arm(side, ARM_SWING)].copy(q[CHEST]).multiply(_q2);

    const fore = _f.copy(W).sub(E).normalize();
    const qF = q[arm(side, FORE)]; p[arm(side, FORE)].copy(E); aim(qF, fore, _l);
    q[arm(side, ELBOW)].copy(q[arm(side, ARM_FULL)]).slerp(qF, 0.5);
    p[arm(side, ELBOW)].addScaledVector(_e, 0.004 * clamp(1.8 - D / reach * 1.6, 0, 1));    // the point of the elbow pushes out as it bends

    // --- hand, wrist and the turn of the forearm
    const H = hand(side, 0), end = hand(side, FOREARM_END), wr = hand(side, WRIST);
    _v.copy(FORWARD).applyQuaternion(a.q); _q2.setFromUnitVectors(_v, fore);
    p[end].copy(W); q[end].copy(_q2).multiply(a.q);
    p[wr].copy(W); q[wr].copy(q[end]).slerp(a.q, 0.5);
    _q.copy(qF).invert().multiply(q[end]); const twist = 2 * Math.atan2(_q.z, _q.w), t = twist > Math.PI ? twist - Math.PI * 2 : twist < -Math.PI ? twist + Math.PI * 2 : twist;
    p[arm(side, FORE_TWIST)].copy(E); q[arm(side, FORE_TWIST)].copy(qF).multiply(_q.setFromAxisAngle(ZED, t * 0.52));
    p[H].copy(W); q[H].copy(a.q);
  }

  /**
   * Which way the elbow should point, as an angle round the line from shoulder to wrist (`_n`), from down (`_u`) to outward (`_o`).
   * Tries 17 places and keeps the cheapest. Plain numbers throughout: it runs for four arms every frame and must not leave garbage behind.
   */
  _elbow(a, S, W, along, out) {
    const n = _n, u = _u, o = _o, cx = this.origin.x, chestZ = this.p[CHEST].z, side = a.sign, care = a.settled, swing = a.swing, old = a.phi, wall = a.wall, fresh = a.fresh;
    // where the hand's fingers and its back point
    const h = _v.copy(FORWARD).applyQuaternion(a.q), b = _f.copy(UP).applyQuaternion(a.q);
    let best = swing, low = 1e9, before = 0, after = 0, prev = 0, found = false;
    for (let i = 0; i < 17; i++) {
      const phi = -1.1 + i * 0.2, c = Math.cos(phi) * out, d = Math.sin(phi) * out;
      const px = u.x * c + o.x * d, py = u.y * c + o.y * d, pz = u.z * c + o.z * d;
      const ex = S.x + n.x * along + px, ey = S.y + n.y * along + py, ez = S.z + n.z * along + pz, off = (ex - cx) * side;
      let cost = 0.32 * (phi - swing) * (phi - swing) + (fresh ? 0 : 0.22 * (phi - old) * (phi - old));
      cost += bad(Math.abs(ex) - wall);                                                                   // door
      if (ey < S.y - 0.05 && ez > chestZ - 0.10) cost += bad(0.222 - off);                                 // ribs
      if (Math.abs(ex - cx) < 0.25 && ez < 0.26 && ez > -0.30) cost += bad(0.600 - ey);                   // lap
      if (ey < 0.78 && ez > 0.34) cost += bad(ez - 0.34);                                                  // side of the seat
      if (off < 0.05) cost += bad(0.05 - off) * 0.4;                                                       // do not cross the body
      // comfort of the wrist: how far it has to bend
      let fx = W.x - ex, fy = W.y - ey, fz = W.z - ez; const fl = 1 / (Math.sqrt(fx * fx + fy * fy + fz * fz) || 1); fx *= fl; fy *= fl; fz *= fl;
      const straight = h.x * fx + h.y * fy + h.z * fz, bend = Math.max(0, Math.acos(clamp(straight, -1, 1)) - 0.55); cost += care * 0.9 * bend * bend;
      // and to twist: the back of the hand, swung onto the line of the forearm, against the outer side of the arm
      const k = (b.x * fx + b.y * fy + b.z * fz) / Math.max(1e-6, 1 + straight), bx = b.x - k * (h.x + fx), by = b.y - k * (h.y + fy), bz = b.z - k * (h.z + fz);
      if (out > 1e-4) {
        const l = side / out, twist = Math.acos(clamp((bx * (py * n.z - pz * n.y) + by * (pz * n.x - px * n.z) + bz * (px * n.y - py * n.x)) * l, -1, 1)), t0 = Math.max(0, twist - 0.75), t1 = Math.max(0, twist - 1.45);
        cost += care * (0.55 * t0 * t0 + 2.5 * t1 * t1);
      }
      if (found) { after = cost; found = false; }
      if (cost < low) { low = cost; best = phi; before = prev; found = true; }
      prev = cost;
    }
    // the true low point lies somewhere between the places tried
    const dip = before - 2 * low + after;
    return dip > 1e-6 && before && after ? best + clamp((0.5 * (before - after)) / dip, -0.5, 0.5) * 0.2 : best;
  }

  solveLegs() {
    const { p, q } = this;
    for (let i = 0; i < 2; i++) {
      const l = this.legs[i], { side } = l, S = p[leg(side, THIGH)].copy(J.hip[side]).applyQuaternion(q[PELVIS]).add(p[PELVIS]);
      _n.copy(l.p).sub(S); let D = _n.length(); _n.multiplyScalar(1 / D); const most = (THIGH_L + SHIN_L) * 0.997;
      const A = p[leg(side, FOOT)].copy(S).addScaledVector(_n, Math.min(D, most)); D = Math.min(D, most);
      const along = (THIGH_L * THIGH_L - SHIN_L * SHIN_L + D * D) / (2 * D), out = Math.sqrt(Math.max(0, THIGH_L * THIGH_L - along * along));
      _u.set(Math.sin(l.open) * l.sign, Math.cos(l.open), 0); _u.addScaledVector(_n, -_u.dot(_n)).normalize();
      const K = p[leg(side, KNEE)].copy(S).addScaledVector(_n, along).addScaledVector(_u, out);
      _f.copy(K).sub(S).normalize(); aim(q[leg(side, THIGH)], _f, _u);
      _v.copy(A).sub(K).normalize(); p[leg(side, SHIN)].copy(K); aim(q[leg(side, SHIN)], _v, shinUp(q[leg(side, THIGH)], _v, _e));
      q[leg(side, KNEE)].copy(q[leg(side, THIGH)]).slerp(q[leg(side, SHIN)], 0.5);
      footQ(q[leg(side, FOOT)], l.tilt, l.turn * l.sign);
    }
  }

  /** Write everything into the bones the graphics card reads. */
  write() {
    const { p, q, bones } = this;
    for (let i = 0; i < 2; i++) {
      const a = this.arms[i], f = poseHand(a.pose, a.frames), H = _m.compose(p[hand(a.side, 0)], q[hand(a.side, 0)], ONE);
      for (let b = 0; b < WRIST; b++) { const w = bones[hand(a.side, b)].matrixWorld; if (!a.side) w.copy(f[b]).premultiply(MIRROR).multiply(MIRROR).premultiply(H); else w.multiplyMatrices(H, f[b]); }
    }
    for (let b = 0; b < BONES; b++) { if (isFinger[b]) continue; bones[b].matrixWorld.compose(p[b], q[b], ONE); }
  }

  /** Current helmet frame. */
  headMatrix(out) { return out.compose(this.p[HEAD], this.q[HEAD], ONE); }
}
const ZED = new THREE.Vector3(0, 0, 1);
/** cost of being a distance x too far into something solid */
const bad = (x) => (x > 0 ? 1600 * x * x + 2 * x : 0);
const isFinger = Array.from({ length: BONES }, (_, b) => [0, 1].some((s) => b >= hand(s, 0) && b < hand(s, WRIST)));
/** upper arm direction while modelling, per side */
const DIR = [0, 1].map((side) => { const h = restHand(side); return h.E.sub(h.S).normalize(); });

/** Up vector for the shin that keeps the knee a plain hinge: same sideways axis as the thigh. */
function shinUp(qThigh, shin, out) { return out.set(1, 0, 0).applyQuaternion(qThigh).cross(shin); }
function footQ(out, tilt, turn) { return out.setFromEuler(_eu.set(tilt, -turn, 0, 'YXZ')); }
export { POSE_SIZE };
