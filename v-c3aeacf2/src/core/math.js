// Small maths kit shared by the simulation, the AI and the renderer.
// No DOM, no three.js: everything in src/core and src/ai runs headless in node.
//
// Conventions used everywhere in this project
//   world   : metres, seconds, radians. +Y is up. Right-handed (same as three.js).
//   car/body: forward = -Z, right = +X, up = +Y (same as a three.js camera).
//   yaw     : rotation about +Y. Positive yaw turns LEFT. yaw 0 looks along -Z.
//   steer, curvature, call direction: positive = LEFT, negative = RIGHT.
//   lateral offset from the road centre (`lat`): positive = RIGHT of centre.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => (x - a) / (b - a);
export const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent approach: moves `a` toward `b` at `rate` per second. */
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
/** Constant-speed approach. */
export const approach = (a, b, maxStep) => (a < b ? Math.min(b, a + maxStep) : Math.max(b, a - maxStep));
export const wrapAngle = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

/** Seedable random numbers (mulberry32). Never use Math.random in core/ai: runs must be repeatable. */
export class Rng {
  /** @param {number} seed */
  constructor(seed = 1) {
    this.s = seed >>> 0;
  }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) {
    return a + (b - a) * this.next();
  }
  int(n) {
    return Math.floor(this.next() * n);
  }
  chance(p) {
    return this.next() < p;
  }
  /** @template T @param {T[]} arr @returns {T} */
  pick(arr) {
    return arr[this.int(arr.length)];
  }
  /** Roughly normal, mean 0, sd 1. */
  gauss() {
    return (this.next() + this.next() + this.next() + this.next() - 2) * 1.732;
  }
}

/** Integer lattice hash -> [0,1). */
export function hash2(ix, iz, seed = 0) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [-1, 1]. */
export function noise2(x, z, seed = 0) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (lerp(lerp(a, b, ux), lerp(c, d, ux), uz)) * 2 - 1;
}

// --- vectors: plain {x,y,z} objects, functions write into `out` ---
/** @typedef {{x:number,y:number,z:number}} V3 */
/** @typedef {{x:number,y:number,z:number,w:number}} Q4 */

/** @returns {V3} */
export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const vset = (o, x, y, z) => { o.x = x; o.y = y; o.z = z; return o; };
export const vcopy = (o, a) => { o.x = a.x; o.y = a.y; o.z = a.z; return o; };
export const vadd = (o, a, b) => { o.x = a.x + b.x; o.y = a.y + b.y; o.z = a.z + b.z; return o; };
export const vsub = (o, a, b) => { o.x = a.x - b.x; o.y = a.y - b.y; o.z = a.z - b.z; return o; };
export const vscale = (o, a, s) => { o.x = a.x * s; o.y = a.y * s; o.z = a.z * s; return o; };
export const vaddS = (o, a, b, s) => { o.x = a.x + b.x * s; o.y = a.y + b.y * s; o.z = a.z + b.z * s; return o; };
export const vdot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const vcross = (o, a, b) => {
  const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
  o.x = x; o.y = y; o.z = z; return o;
};
export const vlen = (a) => Math.hypot(a.x, a.y, a.z);
export const vdist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const vnorm = (o, a) => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  o.x = a.x / l; o.y = a.y / l; o.z = a.z / l; return o;
};
export const vlerp = (o, a, b, t) => { o.x = lerp(a.x, b.x, t); o.y = lerp(a.y, b.y, t); o.z = lerp(a.z, b.z, t); return o; };

// --- quaternions ---
/** @returns {Q4} */
export const quat = (x = 0, y = 0, z = 0, w = 1) => ({ x, y, z, w });
export const qcopy = (o, a) => { o.x = a.x; o.y = a.y; o.z = a.z; o.w = a.w; return o; };
export const qmul = (o, a, b) => {
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y;
  const y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w;
  const w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  o.x = x; o.y = y; o.z = z; o.w = w; return o;
};
export const qnorm = (o) => {
  const l = Math.hypot(o.x, o.y, o.z, o.w) || 1;
  o.x /= l; o.y /= l; o.z /= l; o.w /= l; return o;
};
export const qconj = (o, a) => { o.x = -a.x; o.y = -a.y; o.z = -a.z; o.w = a.w; return o; };
export const qaxis = (o, ax, ay, az, ang) => {
  const h = ang / 2, s = Math.sin(h);
  o.x = ax * s; o.y = ay * s; o.z = az * s; o.w = Math.cos(h); return o;
};
/** Yaw (about Y), then pitch (about X), then roll (about Z), like a first-person camera (three.js 'YXZ'). */
export const qeuler = (o, yaw, pitch, roll) => {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2);
  const cx = Math.cos(pitch / 2), sx = Math.sin(pitch / 2);
  const cz = Math.cos(roll / 2), sz = Math.sin(roll / 2);
  o.x = sx * cy * cz + cx * sy * sz;
  o.y = cx * sy * cz - sx * cy * sz;
  o.z = cx * cy * sz - sx * sy * cz;
  o.w = cx * cy * cz + sx * sy * sz;
  return o;
};
/** Rotate vector a by quaternion q. */
export const qrot = (o, q, a) => {
  const { x: qx, y: qy, z: qz, w: qw } = q, { x, y, z } = a;
  const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
  o.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
  o.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
  o.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
  return o;
};
/** Rotate vector a by the inverse of q (world -> body). */
export const qrotInv = (o, q, a) => {
  _qc.x = -q.x; _qc.y = -q.y; _qc.z = -q.z; _qc.w = q.w;
  return qrot(o, _qc, a);
};
const _qc = quat();
/** Integrate orientation by world angular velocity w over dt. */
export const qintegrate = (q, w, dt) => {
  const hx = w.x * dt * 0.5, hy = w.y * dt * 0.5, hz = w.z * dt * 0.5;
  const { x, y, z, w: qw } = q;
  q.x = x + hx * qw + hy * z - hz * y;
  q.y = y + hy * qw + hz * x - hx * z;
  q.z = z + hz * qw + hx * y - hy * x;
  q.w = qw - hx * x - hy * y - hz * z;
  return qnorm(q);
};
export const qslerp = (o, a, b, t) => {
  let c = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w, s = 1;
  if (c < 0) { c = -c; s = -1; }
  let ka = 1 - t, kb = t;
  if (c < 0.9995) {
    const th = Math.acos(c), si = Math.sin(th);
    ka = Math.sin((1 - t) * th) / si; kb = Math.sin(t * th) / si;
  }
  kb *= s;
  o.x = a.x * ka + b.x * kb; o.y = a.y * ka + b.y * kb;
  o.z = a.z * ka + b.z * kb; o.w = a.w * ka + b.w * kb;
  return qnorm(o);
};
/** Yaw of the body's forward vector (-Z). */
export const qyaw = (q) => {
  // forward = q * (0,0,-1)
  const fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  return Math.atan2(-fx, -fz);
};
