// One gloved right hand: bones, surface and finger poses. The left hand is its mirror image in x.
//
// Hand frame (right hand, palm down, reaching forward):
//   origin = middle of the wrist, fingers point along -Z, the back of the hand is +Y,
//   the thumb is on the -X side. For a left hand mirror x: the thumb is on the +X side.
import * as THREE from '../../../vendor/three.module.js';
import { MeshBuilder, limb, ellipsoid, melt, settle, fallOnto } from './mesh.js';

/**
 * @typedef {object} Finger
 * @property {number[]} base  knuckle joint
 * @property {number} yaw     which way it points, rad, + = toward the little finger
 * @property {number} roll    how its back is tilted, rad, + = toward the little finger
 * @property {number[]} len   three bones, the last one up to the very tip
 * @property {number[]} r     radius at the knuckle, middle joint, end joint and tip
 */
/** Little finger first: that is the order the mesh is woven in. @type {Finger[]} */
export const FINGERS = [
  { base: [0.0312, -0.0030, -0.0800], yaw: 0.150, roll: 0.20, len: [0.0360, 0.0220, 0.0225], r: [0.0095, 0.0092, 0.0083, 0.0076] },
  { base: [0.0122, 0.0012, -0.0895], yaw: 0.050, roll: 0.07, len: [0.0445, 0.0285, 0.0250], r: [0.0104, 0.0101, 0.0090, 0.0083] },
  { base: [-0.0088, 0.0026, -0.0945], yaw: -0.010, roll: -0.01, len: [0.0480, 0.0300, 0.0255], r: [0.0108, 0.0105, 0.0094, 0.0087] },
  { base: [-0.0302, 0.0010, -0.0910], yaw: -0.075, roll: -0.10, len: [0.0440, 0.0260, 0.0245], r: [0.0108, 0.0104, 0.0093, 0.0086] },
];
export const LITTLE = 0, RING = 1, MIDDLE = 2, INDEX = 3;

/** Thumb: joint at its root, direction and nail direction at rest, bones, radii (root, knuckle, joint, tip). */
export const THUMB = {
  base: [-0.0205, -0.0095, -0.0200],
  dir: [-0.58, -0.19, -0.79],
  nail: [-0.66, 0.70, 0.33],
  len: [0.0470, 0.0340, 0.0300],
  r: [0.0162, 0.0129, 0.0119, 0.0103],
};

/** How curled the hand is while it is being modelled: half way between flat and gripping bends best both ways. */
const REST = { mcp: 0.26, pip: 0.36, dip: 0.22, thumbMcp: 0.12, thumbIp: 0.14 };

// ---------------------------------------------------------------- bones

/** Bone numbers inside a hand. Every joint has a helper bone that turns half way, which keeps bent fingers round. */
export const HAND = 0;
export const fingerBone = (f, part) => 1 + f * 6 + part;          // part: 0 knuckle, 1 first, 2 joint, 3 second, 4 joint, 5 last
export const THUMB_META = 25, THUMB_K1 = 26, THUMB_1 = 27, THUMB_K2 = 28, THUMB_2 = 29;
/** driven by the arm: half way between hand and forearm, and the end of the forearm */
export const WRIST = 30, FOREARM_END = 31;
export const HAND_BONES = 32;

/**
 * A finger pose is a flat list of angles in radians so that two poses can be mixed:
 * for each finger (little first) [spread, knuckle, middle joint, end joint], then for the thumb
 * [swing away from the palm edge, drop under the palm, roll, knuckle, joint].
 */
export const POSE_SIZE = 21;
export const THUMB_AT = 16;

const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _o = new THREE.Vector3();

/** Frame at `o` whose -Z looks along `dir`, with +Y as close to `up` as possible. */
export function frame(out, o, dir, up) {
  _z.set(-dir[0], -dir[1], -dir[2]).normalize();
  _y.set(up[0], up[1], up[2]).addScaledVector(_z, -_z.dot(_y.set(up[0], up[1], up[2]))).normalize();
  _x.crossVectors(_y, _z);
  return out.makeBasis(_x, _y, _z).setPosition(o[0], o[1], o[2]);
}

const fingerFrames = FINGERS.map((f) => frame(new THREE.Matrix4(), f.base,
  [Math.sin(f.yaw), 0, -Math.cos(f.yaw)], [Math.sin(f.roll), Math.cos(f.roll), 0]));
const thumbFrame = frame(new THREE.Matrix4(), THUMB.base, THUMB.dir, THUMB.nail);

/**
 * The next bone: along the previous one by its length `lens[j]`, then bent by the angle `pose[k]` toward the palm (a negative turn about +X, for either hand).
 * `half` 0.5 gives the knuckle bone that sits between the two and rises by up to `bulge`. Written out by hand: it runs 112 times a frame.
 */
const step = (out, from, lens, j, pose, k, half, bulge) => {
  const f = from.elements, o = out.elements, a = pose[k], c = Math.cos(a * half), s = Math.sin(a * half), back = lens ? lens[j] : 0, lift = bulge ? bulge * Math.sin(Math.max(0, a) * 0.5) : 0;
  const yx = f[4], yy = f[5], yz = f[6], zx = f[8], zy = f[9], zz = f[10];
  o[0] = f[0]; o[1] = f[1]; o[2] = f[2]; o[3] = 0;
  o[4] = yx * c - zx * s; o[5] = yy * c - zy * s; o[6] = yz * c - zz * s; o[7] = 0;
  o[8] = yx * s + zx * c; o[9] = yy * s + zy * c; o[10] = yz * s + zz * c; o[11] = 0;
  o[12] = f[12] + yx * lift - zx * back; o[13] = f[13] + yy * lift - zy * back; o[14] = f[14] + yz * lift - zz * back; o[15] = 1;
};

/**
 * All bone matrices of a right hand for a pose, relative to the hand frame.
 * @param {ArrayLike<number>} pose @param {THREE.Matrix4[]} out HAND_BONES matrices (the last two are left alone)
 */
export function poseHand(pose, out) {
  out[HAND].identity();
  for (let f = 0; f < 4; f++) {
    const { len } = FINGERS[f], a = f * 4;
    _r.makeRotationY(-pose[a]).premultiply(fingerFrames[f]);
    step(out[fingerBone(f, 0)], _r, null, 0, pose, a + 1, 0.5, 0.0016);
    step(out[fingerBone(f, 1)], _r, null, 0, pose, a + 1, 1, 0);
    step(out[fingerBone(f, 2)], out[fingerBone(f, 1)], len, 0, pose, a + 2, 0.5, 0.0014);
    step(out[fingerBone(f, 3)], out[fingerBone(f, 1)], len, 0, pose, a + 2, 1, 0);
    step(out[fingerBone(f, 4)], out[fingerBone(f, 3)], len, 1, pose, a + 3, 0.5, 0.0006);
    step(out[fingerBone(f, 5)], out[fingerBone(f, 3)], len, 1, pose, a + 3, 1, 0);
  }
  const t = THUMB_AT;
  _r.makeRotationFromEuler(_e.set(-pose[t + 1], pose[t], 0, 'YXZ'));
  _m.copy(thumbFrame).setPosition(0, 0, 0);
  _r.multiply(_m).multiply(_m.makeRotationZ(pose[t + 2])).setPosition(THUMB.base[0], THUMB.base[1], THUMB.base[2]);
  out[THUMB_META].copy(_r);
  step(out[THUMB_K1], _r, THUMB.len, 0, pose, t + 3, 0.5, 0.0008);
  step(out[THUMB_1], _r, THUMB.len, 0, pose, t + 3, 1, 0);
  step(out[THUMB_K2], out[THUMB_1], THUMB.len, 1, pose, t + 4, 0.5, 0.0010);
  step(out[THUMB_2], out[THUMB_1], THUMB.len, 1, pose, t + 4, 1, 0);
  return out;
}

/** @returns {Float32Array} */
export function restPose() {
  const p = new Float32Array(POSE_SIZE);
  for (let f = 0; f < 4; f++) p.set([0, REST.mcp, REST.pip, REST.dip], f * 4);
  p.set([0, 0, 0, REST.thumbMcp, REST.thumbIp], THUMB_AT);
  return p;
}

// ---------------------------------------------------------------- surface

/** Where each part of the hand sits in the glove texture, millimetres on a 276 x 276 sheet: x, y, width, height. */
export const GLOVE_SHEET = 276;
export const GLOVE_CHARTS = {
  finger: [[208, 0, 66, 92], [139, 0, 67, 92], [69, 0, 68, 92], [0, 0, 67, 92]],   // little .. index
  palm: [0, 94, 212, 112],
  thumb: [194, 207, 81, 68],
  cuff: [0, 207, 192, 68],
  tape: [[215, 95, 28, 54], [246, 95, 28, 54]],                                    // worn on the left, on the right hand
};
/** Distances along each tube where something happens (joints), mm down its chart. Filled in by buildHand, read by the painter. */
export const GLOVE_MARKS = { finger: [], thumb: null, palm: null };

const N = 40;               // points round the palm; a finger and the thumb have 16
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const at = (m, x, y, z) => { _o.set(x, y, z).applyMatrix4(m); return [_o.x, _o.y, _o.z]; };
/** For the left hand: the same sheet, but its own label, read the right way round. */
export function leftHandUv(u, v) {
  const S = GLOVE_SHEET, [lx, ly, w, h] = GLOVE_CHARTS.tape[0], [rx] = GLOVE_CHARTS.tape[1], x = u * S, y = (1 - v) * S;
  return x > rx - 0.5 && y > ly - 0.5 && y < ly + h + 0.5 && x < rx + w + 0.5 ? [(lx + (rx + w - x)) / S, v] : [u, v];
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Weave the hand: one skin running from the cuff over the palm into four fingers, with the thumb growing out of the side.
 * @returns {{mesh: MeshBuilder, bind: THREE.Matrix4[]}}
 */
export function buildHand() {
  const bind = Array.from({ length: HAND_BONES }, () => new THREE.Matrix4());
  poseHand(restPose(), bind);

  // --- the solid ---
  const chain = FINGERS.map((F, f) => {
    const joint = [0, 1, 2].map((k) => at(bind[fingerBone(f, k * 2 + 1)], 0, 0, 0));
    joint.push(at(bind[fingerBone(f, 5)], 0, 0, -F.len[2] + F.r[3]));
    return joint;
  });
  const T = [THUMB_META, THUMB_1, THUMB_2].map((b) => at(bind[b], 0, 0, 0));
  T.push(at(bind[THUMB_2], 0, 0, -THUMB.len[2] + THUMB.r[3]));

  const fingerSolid = FINGERS.map((F, f) => {
    const c = chain[f], a = limb(c[0], c[1], F.r[0], F.r[1]), b = limb(c[1], c[2], F.r[1], F.r[2]), d = limb(c[2], c[3], F.r[2], F.r[3]);
    // the pads on the palm side of a finger are fuller than its bones
    const pad1 = at(bind[fingerBone(f, 1)], 0, -F.r[0] * 0.20, -F.len[0] * 0.62), pad3 = at(bind[fingerBone(f, 5)], 0, -F.r[2] * 0.22, -F.len[2] * 0.52);
    const p1 = ellipsoid(pad1, [F.r[0] * 0.93, F.r[0] * 0.93, F.len[0] * 0.30]), p3 = ellipsoid(pad3, [F.r[2] * 0.95, F.r[2] * 0.90, F.len[2] * 0.42]);
    return (x, y, z) => melt(melt(melt(a(x, y, z), b(x, y, z), 0.004), d(x, y, z), 0.004), Math.min(p1(x, y, z), p3(x, y, z)), 0.005);
  });
  const palmParts = [
    limb([0.0155, -0.0015, -0.020], [0.0312, -0.0035, -0.0790], 0.0165, 0.0128),
    limb([0.0060, 0.0005, -0.020], [0.0122, 0.0000, -0.0890], 0.0180, 0.0138),
    limb([-0.0050, 0.0010, -0.020], [-0.0088, 0.0008, -0.0940], 0.0182, 0.0144),
    limb([-0.0145, -0.0005, -0.022], [-0.0302, -0.0005, -0.0905], 0.0168, 0.0140),
    limb([0.0215, -0.0095, -0.018], [0.0330, -0.0095, -0.0620], 0.0150, 0.0122),       // heel of the hand, little finger side
    limb([-0.0130, -0.0010, 0.030], [-0.0120, -0.0010, 0.002], 0.0195, 0.0190),       // wrist
    limb([0.0130, -0.0010, 0.030], [0.0120, -0.0012, 0.002], 0.0195, 0.0182),
  ];
  const thenar = limb([-0.0165, -0.0125, -0.0165], mix3(T[0], T[1], 0.88), 0.0180, 0.0142);
  const thumbSolid = (() => {
    const a = limb(T[0], T[1], THUMB.r[0], THUMB.r[1]), b = limb(T[1], T[2], THUMB.r[1], THUMB.r[2]), c = limb(T[2], T[3], THUMB.r[2], THUMB.r[3]);
    const pad = at(bind[THUMB_2], 0, -0.0030, -0.0150), p = ellipsoid(pad, [0.0112, 0.0098, 0.0135]);
    return (x, y, z) => melt(melt(melt(a(x, y, z), b(x, y, z), 0.005), c(x, y, z), 0.004), p(x, y, z), 0.005);
  })();
  // the fold of skin between thumb and first finger
  const webThumb = limb(mix3(T[0], T[1], 0.74), [-0.0292, -0.0030, -0.0660], 0.0098, 0.0100);
  const hollow = ellipsoid([0.0035, -0.0350, -0.0540], [0.0190, 0.0200, 0.0270]);
  const palm = (x, y, z) => {
    let d = palmParts[0](x, y, z);
    for (let i = 1; i < 4; i++) d = melt(d, palmParts[i](x, y, z), 0.010);
    d = melt(d, palmParts[4](x, y, z), 0.012);
    d = melt(d, Math.min(palmParts[5](x, y, z), palmParts[6](x, y, z)), 0.014);
    d = melt(d, thenar(x, y, z), 0.014);
    d = melt(d, webThumb(x, y, z), 0.012);
    return -melt(-d, hollow(x, y, z), 0.014);               // the cup of the palm
  };
  const web = [0, 1, 2].map((f) => {
    const a = at(bind[fingerBone(f, 1)], 0, -0.0012, -0.0155), b = at(bind[fingerBone(f + 1, 1)], 0, -0.0012, -0.0155);
    return limb(a, b, 0.0072, 0.0072);
  });
  const whole = (x, y, z) => {
    const p = palm(x, y, z);
    // most of the hand is nowhere near most of its fingers
    let d = x < 0.012 ? melt(p, thumbSolid(x, y, z), 0.012) : p;
    if (z < -0.052) {
      for (let f = 0; f < 4; f++) if (Math.abs(x - chain[f][1][0]) < 0.042) d = Math.min(d, melt(p, fingerSolid[f](x, y, z), 0.008));
      if (z < -0.072) for (let f = 0; f < 3; f++) d = melt(d, web[f](x, y, z), 0.005);
    }
    return d;
  };
  const oneFinger = (f) => (x, y, z) => {
    let d = melt(palm(x, y, z), fingerSolid[f](x, y, z), 0.008);
    if (f > 0) d = melt(d, web[f - 1](x, y, z), 0.005);
    if (f < 3) d = melt(d, web[f](x, y, z), 0.005);
    return d;
  };
  const thumbAndPalm = (x, y, z) => melt(palm(x, y, z), thumbSolid(x, y, z), 0.012);

  // --- the weave ---
  const mesh = new MeshBuilder();
  /** what each point is, for the padding and the painter @type {{part:string, f?:number, t?:number, ang?:number, row?:number, solid?:any, u?:number, v?:number}[]} */
  const info = [];
  const put = (q, solid, skin, meta) => {
    if (solid) settle(solid, q, 8);
    info[mesh.skin.length] = { ...meta, solid };
    return mesh.point(q[0], q[1], q[2], skin);
  };
  /** bones along a tube: before, at and after a joint */
  const bend = (t, joints, bones, w) => {
    for (let j = 0; j < joints.length; j++) {
      const s = (t - joints[j]) / w[j];
      if (s <= -1) return [bones[j * 2], 1];
      if (s < 0) return [bones[j * 2], -s, bones[j * 2 + 1], 1 + s];
      if (s < 1) return [bones[j * 2 + 1], 1 - s, bones[j * 2 + 2], s];
    }
    return [bones[joints.length * 2], 1];
  };
  const fingerSkin = (f, t) => {
    const F = FINGERS[f];
    return bend(t, [0, F.len[0], F.len[0] + F.len[1]],
      [HAND, fingerBone(f, 0), fingerBone(f, 1), fingerBone(f, 2), fingerBone(f, 3), fingerBone(f, 4), fingerBone(f, 5)],
      [0.0125, F.r[1] * 0.92, F.r[2] * 0.85]);
  };
  const half = (a, b) => { const o = []; for (const [s, k] of [[a, 0.5], [b, 0.5]]) for (let i = 0; i < s.length; i += 2) { const j = o.indexOf(s[i]); if (j >= 0 && j % 2 === 0) o[j + 1] += s[i + 1] * k; else o.push(s[i], s[i + 1] * k); } return o; };
  /** ring of 16 round a bone: 0 = little finger side, 4 = back, 8 = thumb side, 12 = palm */
  const ringAt = (m, z, r, i) => { const a = (i / 16) * Math.PI * 2; return at(m, Math.cos(a) * r, Math.sin(a) * r, z); };

  // palm: rows from the wrist (0) to the webs between the fingers (last)
  const ROWS = [0, 0.09, 0.19, 0.30, 0.41, 0.52, 0.62, 0.71, 0.79, 0.865, 0.935, 1];
  const HOLE0 = 1, HOLE1 = 5;                                  // the thumb grows out of rows 1..5
  const WEB_T = [0.0195, 0.0225, 0.0235, 0.0220];              // how far past the knuckle each finger comes free
  const wristAt = (j) => {
    const deg = j <= 2 ? j * 13 : j <= 18 ? 26 + (j - 2) * 8 : j <= 22 ? 154 + (j - 18) * 13 : j <= 38 ? 206 + (j - 22) * 8 : 334 + (j - 38) * 13;
    const a = (deg * Math.PI) / 180;
    return [Math.cos(a) * 0.0325, Math.sin(a) * 0.0205 - 0.001, 0.004];
  };
  /** which finger ring point a palm column runs into: [finger, ring index] and the neighbour finger on a border */
  const column = (j) => {
    if (j <= 2) return [[0, j]];
    if (j >= 38) return [[0, (j - 38 + 14) % 16]];
    if (j < 18) { const f = Math.floor((j - 2) / 4), i = 2 + ((j - 2) % 4); return i === 2 && f > 0 ? [[f, 2], [f - 1, 6]] : [[f, i]]; }
    if (j <= 22) return [[3, 6 + (j - 18)]];
    const f = 3 - Math.floor((j - 22) / 4), i = 10 + ((j - 22) % 4);
    return i === 10 && f < 3 ? [[f, 10], [f + 1, 14]] : [[f, i]];
  };
  const webEnd = [];
  for (let j = 0; j < N; j++) {
    const c = column(j).map(([f, i]) => ringAt(bind[fingerBone(f, 1)], -WEB_T[f], FINGERS[f].r[0], i));
    webEnd.push(c.length > 1 ? mix3(c[0], c[1], 0.5) : c[0]);
  }
  const knuckleT = (f, q) => { const m = fingerFrames[f].elements; return -((q[0] - m[12]) * m[8] + (q[1] - m[13]) * m[9] + (q[2] - m[14]) * m[10]); };
  const thumbPull = (q) => {
    // how much a point of the palm goes along when the thumb moves
    const ax = T[1][0] - T[0][0], ay = T[1][1] - T[0][1], az = T[1][2] - T[0][2], ll = ax * ax + ay * ay + az * az;
    const t = ((q[0] - T[0][0]) * ax + (q[1] - T[0][1]) * ay + (q[2] - T[0][2]) * az) / ll, k = Math.min(1, Math.max(0, t));
    const d = Math.hypot(q[0] - T[0][0] - ax * k, q[1] - T[0][1] - ay * k, q[2] - T[0][2] - az * k);
    return smooth(-0.10, 0.62, t) * (1 - smooth(0.0150, 0.0330, d));
  };
  /** @type {number[][]} point ids */
  const grid = [];
  ROWS.forEach((f, row) => {
    const line = [];
    for (let j = 0; j < N; j++) {
      if (row > HOLE0 && row < HOLE1 && j > 18 && j < 22) { line.push(-1); continue; }
      const q = mix3(wristAt(j), webEnd[j], f), cols = column(j);
      // come in from outside, straight at the side of the hand this column belongs to
      if (row > 0) {
        if (j >= 3 && j <= 18) fallOnto(whole, q, 0, -1, 0);
        else if (j >= 22 && j <= 37) fallOnto(whole, q, 0, 1, 0);
        else if (j > 18 && j < 22) { if (row === HOLE1) fallOnto(whole, q, 0.7, 0, 0.714); else fallOnto(whole, q, 1, 0, 0); }
        else fallOnto(whole, q, -1, 0, 0);
      }
      settle(whole, q, 4);
      const skins = cols.map(([g]) => fingerSkin(g, knuckleT(g, q)));
      let skin = skins.length > 1 ? half(skins[0], skins[1]) : skins[0];
      const pull = thumbPull(q);
      if (pull > 0.01) skin = [...skin.flatMap((v, i) => (i % 2 ? [v * (1 - pull)] : [v])), THUMB_META, pull];
      if (skin.length > 8) skin = skin.slice(0, 8);
      line.push(put(q, whole, skin, { part: 'palm', row, ang: j }));
    }
    grid.push(line);
  });
  const last = grid[ROWS.length - 1];

  // webs: three points between each pair of fingers
  const webs = [0, 1, 2].map((f) => [1, 2, 3].map((k) => {
    const a = ringAt(bind[fingerBone(f, 1)], -WEB_T[f] - 0.0015, FINGERS[f].r[0], 6 + k), b = ringAt(bind[fingerBone(f + 1, 1)], -WEB_T[f + 1] - 0.0015, FINGERS[f + 1].r[0], (18 - k) % 16);
    return put(mix3(a, b, 0.5), whole, [fingerBone(f, 1), 0.5, fingerBone(f + 1, 1), 0.5], { part: 'web', f });
  }));

  // --- fingers ---
  /** rings of point ids per finger, with their distance from the knuckle */
  const fingers = FINGERS.map((F, f) => {
    const first = [];
    for (let i = 0; i < 16; i++) {
      if (i >= 2 && i <= 6) first.push(last[2 + 4 * f + (i - 2)]);
      else if (i >= 10 && i <= 14) first.push(last[(38 - 4 * (f + 1) + (i - 10)) % N]);
      else if (i > 6 && i < 10) first.push(f < 3 ? webs[f][i - 7] : last[18 + (i - 6)]);
      else first.push(f > 0 ? webs[f - 1][i === 1 ? 0 : i === 0 ? 1 : 2] : last[i === 15 ? 39 : i]);
    }
    const L1 = F.len[0], L2 = L1 + F.len[1], L3 = L2 + F.len[2], w1 = F.r[1], w2 = F.r[2], start = WEB_T[f];
    const free = L1 - w1 * 1.02;
    const ts = [lerp(start, free, 0.5), free, L1 - w1 * 0.62, L1 - w1 * 0.25, L1 + w1 * 0.12, L1 + w1 * 0.5, L1 + w1 * 0.98,
      lerp(L1 + w1 * 0.98, L2 - w2 * 0.98, 0.5), L2 - w2 * 0.98, L2 - w2 * 0.45, L2 + w2 * 0.02, L2 + w2 * 0.5, L2 + w2 * 1.0,
      L3 - F.r[3] * 1.0];
    const rings = [first], along = [start];
    const place = (t, r) => {
      const ring = [];
      for (let i = 0; i < 16; i++) {
        // close to a joint the ring sits half way between the two bones, like the skin does
        const j1 = Math.abs(t - L1) < w1 * 0.55, j2 = Math.abs(t - L2) < w2 * 0.55;
        const a = j1 ? 2 : j2 ? 4 : t < L1 ? 1 : t < L2 ? 3 : 5, z = j1 ? t - L1 : j2 ? t - L2 : t < L1 ? t : t < L2 ? t - L1 : t - L2;
        const q = ringAt(bind[fingerBone(f, a)], -z, r, i);
        ring.push(put(q, oneFinger(f), fingerSkin(f, t), { part: 'finger', f, t, ang: i }));
      }
      rings.push(ring); along.push(t);
    };
    for (const t of ts) place(t, 0.0098);
    const rt = F.r[3];
    for (const a of [0.55, 1.02]) place(L3 - rt + Math.sin(a) * rt, Math.cos(a) * rt);
    const tip = put(at(bind[fingerBone(f, 5)], 0, 0, -F.len[2]), oneFinger(f), [fingerBone(f, 5), 1], { part: 'finger', f, t: L3, ang: 4 });
    return { rings, along, tip, length: L3, start };
  });

  // --- thumb ---
  const rim = [];
  for (const [r, j] of [[HOLE1, 20], [HOLE1, 19], [HOLE1, 18], [4, 18], [3, 18], [2, 18], [HOLE0, 18], [HOLE0, 19], [HOLE0, 20], [HOLE0, 21], [HOLE0, 22], [2, 22], [3, 22], [4, 22], [HOLE1, 22], [HOLE1, 21]]) rim.push(grid[r][j]);
  const TL1 = THUMB.len[0], TL2 = TL1 + THUMB.len[1], TL3 = TL2 + THUMB.len[2];
  const thumbSkin = (t) => bend(t, [TL1, TL2], [THUMB_META, THUMB_K1, THUMB_1, THUMB_K2, THUMB_2], [0.0105, 0.0098]);
  // thumb rings use the hand's up, not the nail, so they line up with the hole they grow from
  const thumbRing = (t, r, i) => {
    const b = t < TL1 ? THUMB_META : t < TL2 ? THUMB_1 : THUMB_2, z = t < TL1 ? t : t < TL2 ? t - TL1 : t - TL2;
    const o = at(bind[b], 0, 0, -z), dir = _z.setFromMatrixColumn(bind[b], 2).negate();
    const up = _y.set(0, 1, 0).addScaledVector(dir, -dir.y).normalize(), right = _x.crossVectors(dir, up);
    const a = (i / 16) * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r;
    return [o[0] + right.x * c + up.x * s, o[1] + right.y * c + up.y * s, o[2] + right.z * c + up.z * s];
  };
  const thumbRings = [rim], thumbAlong = [0.012];
  const pt = (id) => [mesh.p[id * 3], mesh.p[id * 3 + 1], mesh.p[id * 3 + 2]];
  const free = [];
  for (let i = 0; i < 16; i++) free.push(thumbRing(TL1 - 0.0035, THUMB.r[1], i));
  const middle = (ring) => { const c = [0, 0, 0]; for (const q of ring) { c[0] += q[0] / 16; c[1] += q[1] / 16; c[2] += q[2] / 16; } return c; };
  const rimMid = middle(rim.map(pt)), freeMid = middle(free);
  for (const k of [0.27, 0.52, 0.77]) {
    const ring = [], mid = mix3(rimMid, freeMid, k);
    for (let i = 0; i < 16; i++) {
      // start well outside the ball of the thumb and let the point fall onto it: from inside it could pop out of the wrong side
      const q = mix3(pt(rim[i]), free[i], k), ox = q[0] - mid[0], oy = q[1] - mid[1], oz = q[2] - mid[2], l = 0.011 / (Math.hypot(ox, oy, oz) || 1);
      q[0] += ox * l; q[1] += oy * l; q[2] += oz * l;
      settle(thumbAndPalm, q, 10);
      ring.push(put(q, thumbAndPalm, null, { part: 'thumb', t: lerp(0.012, TL1 - 0.0035, k), ang: i }));
    }
    thumbRings.push(ring); thumbAlong.push(lerp(0.012, TL1 - 0.0035, k));
  }
  const w1 = THUMB.r[1], w2 = THUMB.r[2];
  for (const t of [TL1 - 0.0035, TL1 + w1 * 0.25, TL1 + w1 * 0.8, lerp(TL1 + w1 * 0.8, TL2 - w2 * 0.9, 0.5), TL2 - w2 * 0.9, TL2 - w2 * 0.35, TL2 + w2 * 0.2, TL2 + w2 * 0.8, TL3 - THUMB.r[3]]) {
    thumbRings.push(Array.from({ length: 16 }, (_, i) => put(thumbRing(t, THUMB.r[2], i), thumbAndPalm, thumbSkin(t), { part: 'thumb', t, ang: i })));
    thumbAlong.push(t);
  }
  for (const a of [0.55, 1.02]) {
    const t = TL3 - THUMB.r[3] + Math.sin(a) * THUMB.r[3];
    thumbRings.push(Array.from({ length: 16 }, (_, i) => put(thumbRing(t, Math.cos(a) * THUMB.r[3], i), thumbAndPalm, [THUMB_2, 1], { part: 'thumb', t, ang: i })));
    thumbAlong.push(t);
  }
  const thumbTip = put(at(bind[THUMB_2], 0, 0, -THUMB.len[2]), thumbAndPalm, [THUMB_2, 1], { part: 'thumb', t: TL3, ang: 6 });

  // --- cuff: a strap at the wrist, then a stiff gauntlet flaring over the sleeve, its lining closing in on the arm ---
  const CUFF = [[0.004, 1, 1], [0.013, 1.0, 1.04], [0.020, 1.04, 1.16], [0.031, 1.17, 1.42], [0.045, 1.29, 1.68], [0.060, 1.38, 1.86], [0.071, 1.43, 1.95], [0.0725, 1.39, 1.90], [0.063, 1.28, 1.74], [0.050, 0.78, 1.08]];
  const cuff = CUFF.map(([z, k, ky], row) => {
    if (row === 0) return grid[0];
    const line = [];
    for (let j = 0; j < N; j++) {
      const a = wristAt(j), s = smooth(0.006, 0.040, z);
      // the opening is rounder than the wrist, and slightly lower at the back of the hand
      const q = [a[0] * k, (a[1] + 0.001) * ky - 0.001, z + (row > 2 ? 0.004 * (a[1] / 0.02) : 0)];
      line.push(put(q, null, s < 0.5 ? [HAND, 1 - 2 * s, WRIST, 2 * s] : [WRIST, 2 - 2 * s, FOREARM_END, 2 * s - 1], { part: 'cuff', row, ang: j, t: z }));
    }
    return line;
  });

  relax(mesh, info, { grid, fingers, thumbRings });
  // the skin between thumb and hand stretches: the further along the thumb, the more it follows the thumb
  for (let r = 1; r <= 7; r++) thumbRings[r].forEach((id, i) => {
    const q = pt(id), e = pt(rim[i]), pull = thumbPull(q), own = thumbAlong[r] < TL1 - 0.0036 ? [THUMB_META, 1] : thumbSkin(thumbAlong[r]);
    const s = pull + (1 - pull) * smooth(0, 0.017, Math.hypot(q[0] - e[0], q[1] - e[1], q[2] - e[2]));
    mesh.skin[id] = s > 0.995 ? own : [...own.map((v, k) => (k % 2 ? v * s : v)), HAND, 1 - s];
  });

  // --- padding: what turns a hand into a glove ---
  mesh.inflate((i) => {
    const m = info[i];
    if (m.part === 'finger') {
      const F = FINGERS[m.f], back = Math.max(0, Math.sin((m.ang / 16) * Math.PI * 2)), t = m.t;
      const pad = (a, b) => smooth(a, a + 0.005, t) * (1 - smooth(b - 0.005, b, t));
      return back * 0.0013 * (pad(0.010, F.len[0] - 0.004) + pad(F.len[0] + 0.004, F.len[0] + F.len[1] - 0.002));
    }
    if (m.part === 'palm') {
      // a soft roll over the knuckles
      const back = m.ang > 2 && m.ang < 18 ? 1 : 0;
      return back * (m.row === 7 || m.row === 8 ? 0.0014 : m.row === 6 || m.row === 9 ? 0.0008 : 0);
    }
    return 0;
  });

  // a label stuck on the back of the hand, laid over the finished glove a little crooked
  const label = /** @type {number[] & {cols?:number, rows?:number}} */ ([]);
  {
    const [, , cw, ch] = GLOVE_CHARTS.tape[1], turn = 0.07, c = Math.cos(turn), sn = Math.sin(turn), nx = 6, nz = 10;
    for (let b = 0; b <= nz; b++) for (let a = 0; a <= nx; a++) {
      const u = a / nx, v = b / nz, x = (u - 0.5) * cw * 0.00094, z = (v - 0.5) * ch * 0.00082;
      const q = [0.0015 + x * c + z * sn, 0, -0.0460 - x * sn + z * c]; fallOnto(whole, q, 0, -1, 0); q[1] += 0.0009;
      label.push(mesh.point(q[0], q[1], q[2], [HAND, 1])); info.push({ part: 'label', u, v });
    }
    label.cols = nx + 1; label.rows = nz + 1;
  }

  // --- skin it with triangles, one texture chart per part ---
  const S = GLOVE_SHEET;
  const uvIn = (chart, u, v) => [(chart[0] + u * chart[2]) / S, 1 - (chart[1] + v * chart[3]) / S];
  const wrap = (rows, chart, vs, seam, n, skip = null) => {
    // rows of ids going away from the wrist; `seam` is the column where the chart is cut open
    const lines = rows.map((ids, r) => Array.from({ length: n + 1 }, (_, k) => { const id = ids[(k + seam) % n]; return id < 0 ? -1 : mesh.corner(id, ...uvIn(chart, k / n, vs[r])); }));
    for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k < n; k++) {
      if (skip && skip(r, (k + seam) % n)) continue;
      mesh.quad(lines[r][k], lines[r + 1][k], lines[r + 1][k + 1], lines[r][k + 1]);
    }
    return lines;
  };
  {
    const corner = label.map((id) => mesh.corner(id, ...uvIn(GLOVE_CHARTS.tape[1], info[id].u, info[id].v))), n = label.cols;
    for (let b = 0; b + 1 < label.rows; b++) for (let a = 0; a + 1 < n; a++) mesh.quad(corner[b * n + a], corner[(b + 1) * n + a], corner[(b + 1) * n + a + 1], corner[b * n + a + 1]);
  }
  const palmV = ROWS.map((f) => 0.02 + 0.96 * f);
  wrap(grid, GLOVE_CHARTS.palm, palmV, 0, N, (r, j) => r >= HOLE0 && r < HOLE1 && j >= 18 && j < 22);
  GLOVE_MARKS.palm = { rows: palmV.map((v) => v * GLOVE_CHARTS.palm[3]), knuckles: [7, 8].map((r) => palmV[r] * GLOVE_CHARTS.palm[3]) };
  const cuffV = [0, 0.12, 0.22, 0.36, 0.55, 0.76, 0.92, 0.95, 0.98, 1];
  wrap(cuff.slice().reverse(), GLOVE_CHARTS.cuff, cuffV.slice().reverse(), 0, N);
  fingers.forEach((g, f) => {
    const v = (t) => ((t - g.start) / (g.length - g.start)) * 0.96 + 0.01, chart = GLOVE_CHARTS.finger[f];
    const lines = wrap(g.rings, chart, g.along.map(v), 12, 16);
    const end = lines[lines.length - 1];
    for (let k = 0; k < 16; k++) mesh.face(end[k], mesh.corner(g.tip, ...uvIn(chart, (k + 0.5) / 16, 0.99)), end[k + 1]);
    const F = FINGERS[f], mm = (t) => v(t) * chart[3];
    GLOVE_MARKS.finger[f] = { web: mm(g.start), pip: mm(F.len[0]), dip: mm(F.len[0] + F.len[1]), end: mm(g.length) };
  });
  {
    const v = (t) => (t - thumbAlong[0]) / (TL3 - thumbAlong[0]) * 0.96 + 0.01, chart = GLOVE_CHARTS.thumb;
    const lines = wrap(thumbRings, chart, thumbAlong.map(v), 14, 16), end = lines[lines.length - 1];
    for (let k = 0; k < 16; k++) mesh.face(end[k], mesh.corner(thumbTip, ...uvIn(chart, (k + 0.5) / 16, 0.99)), end[k + 1]);
    GLOVE_MARKS.thumb = { mcp: v(TL1) * chart[3], ip: v(TL2) * chart[3], end: v(TL3) * chart[3] };
  }
  return { mesh, bind };
}

/** Even out the spacing of the points without letting them leave the surface. */
function relax(mesh, info, { grid, fingers, thumbRings }) {
  const near = new Map();
  const link = (a, b) => { if (a < 0 || b < 0 || a === b) return; if (!near.has(a)) near.set(a, new Set()); if (!near.has(b)) near.set(b, new Set()); near.get(a).add(b); near.get(b).add(a); };
  const weave = (rows, n) => rows.forEach((ids, r) => { for (let k = 0; k < n; k++) { link(ids[k], ids[(k + 1) % n]); if (r + 1 < rows.length) link(ids[k], rows[r + 1][k]); } });
  weave(grid, N); fingers.forEach((g) => weave(g.rings.slice(0, 3), 16)); weave(thumbRings.slice(0, 6), 16);
  const hold = new Set(grid[0]);
  const { p } = mesh;
  // the root of the thumb starts out the least even, so it gets the most passes
  const root = new Set(thumbRings.slice(0, 5).flat());
  for (const id of thumbRings[0]) for (const j of near.get(id)) for (const k of near.get(j)) root.add(k);
  for (let pass = 0; pass < 26; pass++) {
    const next = [];
    for (const [i, set] of near) {
      if (hold.has(i) || !info[i].solid) continue;
      if (pass >= 6 && !root.has(i)) continue;
      if (info[i].part === 'finger' && info[i].t > 0.034) continue;
      let x = 0, y = 0, z = 0;
      for (const j of set) { x += p[j * 3]; y += p[j * 3 + 1]; z += p[j * 3 + 2]; }
      const k = 0.4 / set.size, q = [p[i * 3] * 0.6 + x * k, p[i * 3 + 1] * 0.6 + y * k, p[i * 3 + 2] * 0.6 + z * k];
      next.push(i, settle(info[i].solid, q, pass % 6 === 5 || pass === 25 ? 3 : 1));
    }
    for (let n = 0; n < next.length; n += 2) { const i = /** @type {number} */ (next[n]), q = next[n + 1]; p[i * 3] = q[0]; p[i * 3 + 1] = q[1]; p[i * 3 + 2] = q[2]; }
  }
}
