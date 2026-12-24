// The race suit with a person in it: torso, sleeves, trouser legs, collar and neck, all as bent tubes of cloth.
// Built once in the person frame (see skeleton.js), then moved by bones.
import * as THREE from '../../../vendor/three.module.js';
import { MeshBuilder, limb, melt } from './mesh.js';
import { dress } from './gear.js';
import { REST, UPPER_ARM, PELVIS, SPINE, CHEST, NECK, arm, hand, leg, CLAVICLE, ARM_SWING, ARM_FULL, ELBOW, FORE, FORE_TWIST, FOREARM_END, THIGH, KNEE, SHIN, FOOT } from './skeleton.js';
import { SUIT_CHARTS, SUIT_PAGE } from './suit.js';

const TAU = Math.PI * 2;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const bump = (x, at, wide) => { const t = (x - at) / wide; return t > -1 && t < 1 ? (1 - t * t) ** 2 : 0; };
/** @param {number[][]} t rows of [x, value, value...], smooth between them */
const table = (t) => (x, k = 1) => {
  let i = 1; while (i < t.length - 1 && t[i][0] < x) i++;
  const a = t[i - 1], b = t[i], p = t[Math.max(0, i - 2)], q = t[Math.min(t.length - 1, i + 1)], h = b[0] - a[0], u = clamp01((x - a[0]) / h);
  const ma = ((b[k] - p[k]) / (b[0] - p[0] || 1)) * h, mb = ((q[k] - a[k]) / (q[0] - a[0] || 1)) * h, u2 = u * u, u3 = u2 * u;
  return a[k] * (2 * u3 - 3 * u2 + 1) + ma * (u3 - 2 * u2 + u) + b[k] * (3 * u2 - 2 * u3) + mb * (u3 - u2);
};
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// y, middle z, half width, front, back, squareness
const TORSO = [
  [-0.478, -0.088, 0.110, 0.095, 0.095, 2.2], [-0.462, -0.088, 0.160, 0.130, 0.122, 2.4], [-0.425, -0.087, 0.184, 0.142, 0.130, 2.6],
  [-0.375, -0.084, 0.186, 0.136, 0.126, 2.6], [-0.325, -0.078, 0.175, 0.128, 0.117, 2.5], [-0.275, -0.070, 0.166, 0.128, 0.110, 2.5],
  [-0.225, -0.059, 0.162, 0.130, 0.110, 2.5], [-0.175, -0.046, 0.163, 0.131, 0.113, 2.5], [-0.125, -0.032, 0.168, 0.132, 0.117, 2.5],
  [-0.080, -0.019, 0.175, 0.131, 0.119, 2.5], [-0.040, -0.008, 0.178, 0.124, 0.117, 2.5], [-0.005, 0.000, 0.176, 0.110, 0.110, 2.4],
  [0.024, 0.006, 0.164, 0.093, 0.099, 2.3], [0.048, 0.011, 0.137, 0.079, 0.087, 2.2], [0.066, 0.014, 0.102, 0.069, 0.076, 2.1], [0.078, 0.016, 0.078, 0.062, 0.066, 2.0],
];
const shape = [1, 2, 3, 4, 5].map((k) => { const f = table(TORSO); return (y) => f(y, k); });


/** A bent path: points with a rounded corner, sampled at given distances, each with a frame carried along without twisting. */
function path(points, round) {
  const p = points.map(V), seg = [], at = [0];
  for (let i = 1; i < p.length; i++) { const d = p[i].clone().sub(p[i - 1]); at.push(at[i - 1] + d.length()); seg.push(d.normalize()); }
  const point = (s) => {
    let i = 1; while (i < p.length - 1 && s > at[i]) i++;
    for (const j of [i - 1, i]) if (j > 0 && j < p.length - 1 && Math.abs(s - at[j]) < round[j]) {
      // quadratic round the corner
      const r = round[j], t = (s - at[j] + r) / (2 * r), a = p[j].clone().addScaledVector(seg[j - 1], -r), b = p[j].clone().addScaledVector(seg[j], r);
      const q = a.multiplyScalar((1 - t) ** 2).addScaledVector(p[j], 2 * t * (1 - t)).addScaledVector(b, t * t);
      return { q, d: seg[j - 1].clone().multiplyScalar(1 - t).addScaledVector(seg[j], t).normalize() };
    }
    return { q: p[i - 1].clone().addScaledVector(seg[i - 1], s - at[i - 1]), d: seg[i - 1].clone() };
  };
  return { point, at, length: at[at.length - 1] };
}

/** Frames along a path: `out` is carried from the sample nearest `from` in both directions. */
function carry(samples, from, out) {
  const turn = new THREE.Quaternion();
  let k = 0; samples.forEach((s, i) => { if (Math.abs(s.s - from) < Math.abs(samples[k].s - from)) k = i; });
  const start = out.clone().addScaledVector(samples[k].d, -out.dot(samples[k].d)).normalize();
  samples[k].o = start;
  for (let i = k + 1; i < samples.length; i++) samples[i].o = samples[i - 1].o.clone().applyQuaternion(turn.setFromUnitVectors(samples[i - 1].d, samples[i].d));
  for (let i = k - 1; i >= 0; i--) samples[i].o = samples[i + 1].o.clone().applyQuaternion(turn.setFromUnitVectors(samples[i + 1].d, samples[i].d));
}

/**
 * Sew a tube. `ring(row, a)` gives a point for angle a (0..TAU); `mm(row)` its place down the chart.
 * @returns {number[][]} point ids per row
 */
function tube(mesh, rows, n, { chart, real, ring, down, skin, shade, folds = null, foldGain = 1 }) {
  const ids = rows.map((r) => Array.from({ length: n }, (_, k) => { const a = (k / n) * TAU, q = ring(r, a); return mesh.point(q.x, q.y, q.z, skin(r, a, q), shade ? shade(r, a, q) : 1); }));
  const corner = ids.map((line, i) => Array.from({ length: n + 1 }, (_, k) => mesh.corner(line[k % n], (chart[0] + (k / n) * chart[2]) / SUIT_PAGE.w, 1 - (chart[1] + clamp01(down(rows[i]) / real[1]) * chart[3]) / SUIT_PAGE.h)));
  // which way round is outside?
  const c = new THREE.Vector3(), mid = Math.floor(rows.length / 2), pt = (id) => new THREE.Vector3(mesh.p[id * 3], mesh.p[id * 3 + 1], mesh.p[id * 3 + 2]);
  for (const id of ids[mid]) c.add(pt(id)); c.multiplyScalar(1 / n);
  const a = pt(ids[mid][0]), nrm = pt(ids[mid][1]).sub(a).cross(pt(ids[mid + 1][0]).sub(a)), flip = nrm.dot(a.clone().sub(c)) < 0;
  for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < n; k++) {
    const p = corner[i][k], q = corner[i][k + 1], r = corner[i + 1][k + 1], s = corner[i + 1][k];
    if (flip) mesh.quad(p, s, r, q); else mesh.quad(p, q, r, s);
  }
  if (folds) for (let i = 0; i < rows.length; i++) for (let k = 0; k < n; k++) folds.push([ids[i][k], (k / n) * real[0], down(rows[i]), foldGain]);
  return ids;
}

const two = (a, wa, b, wb) => (wa <= 0.001 ? [b, 1] : wb <= 0.001 ? [a, 1] : [a, wa, b, wb]);
/** bones along a limb: list of [distance, bone] with straight mixing between neighbours */
const along = (stops) => (s) => {
  if (s <= stops[0][0]) return [stops[0][1], 1];
  for (let i = 1; i < stops.length; i++) if (s <= stops[i][0]) { const t = (s - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]); return two(stops[i - 1][1], 1 - t, stops[i][1], t); }
  return [stops[stops.length - 1][1], 1];
};

/**
 * Sandwiches. Pushes stomach, belts and badges out together, so that one body can be tailored for two people.
 * @param {MeshBuilder} mesh @param {number} belly metres @param {number} wide metres
 */
export function fatten(mesh, belly, wide) {
  const out = Object.assign(new MeshBuilder(), mesh, { p: mesh.p.slice() }), { p } = out;
  for (let i = 0; i < out.skin.length; i++) {
    if (out.skin[i][0] > CHEST) continue;
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], u = x / shape[1](y), v = z - shape[0](y), w = v / (v < 0 ? shape[2](y) : shape[3](y)), r = Math.hypot(u, w);
    if (r < 0.5 || y < -0.47) continue;
    p[i * 3] += (u / r) * (wide * smooth(0.05, -0.05, y) + belly * 0.55 * bump(y, -0.25, 0.16));
    if (w < 0) p[i * 3 + 2] += (w / r) * belly * bump(y, -0.235, 0.17);
  }
  return out;
}

/** @param {Record<'sleeve'|'torso'|'leg'|'collar', import('./folds.js').Folds>} folds */
export function buildBody(folds) {
  const mesh = new MeshBuilder(), lift = [];

  // ---------------------------------------------------------------- torso
  const ys = [-0.478, -0.468, -0.452, -0.43, -0.405, -0.38, -0.355, -0.33, -0.305, -0.28, -0.255, -0.23, -0.205, -0.18, -0.155, -0.13, -0.105, -0.08, -0.055, -0.03, -0.006, 0.016, 0.034, 0.05, 0.063, 0.073, 0.079];
  const torsoRing = (y, a) => {
    // a = 0 back, then the person's right side, front, left side
    const s = Math.sin(a), c = Math.cos(a), e = 2 / shape[4](y), front = c < 0;
    const x = Math.sign(s) * Math.abs(s) ** e * shape[1](y), z = shape[0](y) + Math.sign(c) * Math.abs(c) ** e * (front ? shape[2](y) : shape[3](y));
    // the neck of the suit sits lower at the front
    const tilt = smooth(0.0, 0.078, y) * 0.016;
    return new THREE.Vector3(x, y + tilt * c, z);
  };
  const spine = along([[-0.40, PELVIS], [-0.265, SPINE], [-0.10, CHEST]]);
  const torso = tube(mesh, ys.map((y) => ({ y })), 44, {
    chart: SUIT_CHARTS.torso, real: SUIT_CHARTS.torsoReal, ring: (r, a) => torsoRing(r.y, a), down: (r) => (0.079 - r.y) * 1000,
    skin: (r, a, q) => {
      const base = spine(r.y), side = q.x > 0 ? 1 : 0;
      const pull = smooth(0.075, 0.165, Math.abs(q.x)) * smooth(-0.13, -0.02, r.y) * smooth(0.078, 0.05, r.y) * 0.75;
      const s = pull > 0.02 ? [...base.map((v, i) => (i % 2 ? v * (1 - pull) : v)), arm(side, CLAVICLE), pull] : base;
      return s;
    },
    shade: (r, a, q) => {
      const front = Math.max(0, -Math.cos(a)), pit = bump(r.y, -0.07, 0.10) * smooth(0.13, 0.17, Math.abs(q.x));
      const lap = smooth(-0.24, -0.42, r.y) * (0.45 + 0.25 * front), chin = smooth(-0.05, 0.079, r.y) * front * 0.38;
      return clamp01(1 - 0.6 * pit - lap - chin - (1 - front) * 0.35 * smooth(0.05, 0.0, r.y));
    },
    folds: lift, foldGain: 1,
  });
  // close the bottom, and the neck hole so nobody sees down inside an empty suit
  // The player looks straight down on the top one, so it is cut from the same cloth as the yoke round it.
  const lid = (ids, y, z, skin, up, shade) => {
    const chart = SUIT_CHARTS.torso, real = SUIT_CHARTS.torsoReal, flat = (x, q) => [(chart[0] + (0.58 + x / (real[0] * 0.001)) * chart[2]) / SUIT_PAGE.w, 1 - (chart[1] + ((0.045 + q) / (real[1] * 0.001)) * chart[3]) / SUIT_PAGE.h];
    const mid = mesh.point(0, y, z, skin, shade), n = ids.length, c = mesh.corner(mid, ...flat(0, 0)), ring = ids.map((id) => mesh.corner(id, ...flat(mesh.p[id * 3] * 0.5, (z - mesh.p[id * 3 + 2]) * 0.4)));
    for (let k = 0; k < n; k++) if (up) mesh.face(ring[k], ring[(k + 1) % n], c); else mesh.face(ring[(k + 1) % n], ring[k], c);
  };
  lid(torso[0], -0.482, -0.088, [PELVIS, 1], false, 0.3);
  lid(torso[ys.length - 1], 0.084, 0.014, [CHEST, 1], true, 0.8);

  // ---------------------------------------------------------------- sleeves (the right one; the left is its mirror image)
  const S = V(REST.shoulder), E = V(REST.elbow), W = V(REST.wrist);
  const u = E.clone().sub(S).normalize(), f = W.clone().sub(E).normalize();
  const limbMesh = new MeshBuilder(), limbLift = [];
  {
    const p = path([[0.084, 0.012, 0.007], REST.shoulder, REST.elbow, [W.x - f.x * 0.040, W.y - f.y * 0.040, W.z - f.z * 0.040]], [0, 0.052, 0.064, 0]);
    const s0 = p.at[1], sE = p.at[2], sEnd = p.length;
    const ss = [0, 0.026, 0.046, 0.062, 0.076, 0.089, 0.092, 0.108, 0.126, 0.146, 0.168, 0.192, 0.216, 0.240, 0.262];
    const rows = [];
    for (const s of ss) rows.push(s);
    for (let i = 0; i < 9; i++) rows.push(lerp(sE - 0.074, sE + 0.066, i / 8));
    for (let i = 1; i <= 7; i++) rows.push(lerp(sE + 0.064, sEnd - 0.072, i / 8));
    for (const d of [0.072, 0.061, 0.051, 0.042, 0.034, 0.025, 0.012, 0]) rows.push(sEnd - d);
    const samples = rows.filter((s, i) => i === 0 || s > rows[i - 1] + 0.003).map((s) => { const { q, d } = p.point(s); return { s, q, d, o: null, l: null }; });
    const pole = E.clone().sub(S.clone().lerp(W, 0.5)).normalize();
    carry(samples, sE, pole);
    for (const r of samples) { r.l = r.o.clone().cross(r.d).normalize(); if (r.l.x < 0 && r.s > 0.2) r.l.negate(); }
    // keep the side vector pointing away from the body all the way up
    for (let i = samples.length - 2; i >= 0; i--) if (samples[i].l.dot(samples[i + 1].l) < 0) samples[i].l.negate();
    // distance from the shoulder joint: radius toward the elbow side, radius sideways
    const R = table([[-0.075, 0.056, 0.056], [-0.03, 0.063, 0.064], [0.0, 0.0675, 0.0665], [0.04, 0.0675, 0.0665], [0.09, 0.0645, 0.0635], [0.16, 0.0600, 0.0600], [0.24, 0.0560, 0.0575], [0.30, 0.0555, 0.0570], [0.35, 0.0545, 0.0575], [0.41, 0.0505, 0.0540], [0.455, 0.0470, 0.0500], [0.482, 0.0475, 0.0490], [0.494, 0.0430, 0.0430], [0.503, 0.0310, 0.0300], [0.525, 0.0285, 0.0270], [0.58, 0.0260, 0.0250]]);
    // the root of the sleeve stays inside the chest, so that a far reach stretches cloth and does not open a hole
    const bones = along([[-0.085, CHEST], [-0.020, arm(1, CLAVICLE)], [0.032, arm(1, ARM_SWING)], [0.105, arm(1, ARM_SWING)], [0.190, arm(1, ARM_FULL)], [UPPER_ARM - 0.048, arm(1, ARM_FULL)], [UPPER_ARM, arm(1, ELBOW)], [UPPER_ARM + 0.048, arm(1, FORE)], [UPPER_ARM + 0.125, arm(1, FORE_TWIST)], [UPPER_ARM + 0.192, hand(1, FOREARM_END)]]);
    tube(limbMesh, samples, 28, {
      chart: SUIT_CHARTS.sleeve, real: SUIT_CHARTS.sleeveReal, folds: limbLift,
      down: (r) => (r.s - s0 + 0.045) * 1000,
      ring: (r, a) => {
        // a = 0 at the point of the elbow, a quarter turn = away from the body, half = the crook of the arm
        const s = r.s - s0, c = Math.cos(a), n = Math.sin(a);
        let ro = R(s, 1), rl = R(s, 2);
        ro += Math.max(0, c) * (0.0130 * bump(s, 0.302, 0.065) + 0.003 * bump(s, 0.17, 0.12));          // elbow, triceps
        // biceps, and the crook: kept shallow, or the rings cross while the arm is bent and gape when it straightens
        ro += Math.max(0, -c) * (0.0040 * bump(s, 0.17, 0.10) - 0.0160 * bump(s, 0.300, 0.075));
        rl += Math.max(0, n) * 0.0035 * bump(s, 0.355, 0.075);
        return r.q.clone().addScaledVector(r.o, c * ro).addScaledVector(r.l, n * rl);
      },
      skin: (r) => bones(r.s - s0),
      shade: (r, a) => { const s = r.s - s0, inner = Math.max(0, -Math.sin(a)); return clamp01(1 - inner * (0.72 * smooth(0.15, 0.02, s) + 0.28) - 0.18 * Math.max(0, Math.cos(a)) - 0.5 * smooth(0.492, 0.505, s)); },
    });
  }
  const sleeve = limbMesh.skin.length;

  // ---------------------------------------------------------------- legs (right)
  {
    const hipIn = [REST.hip[0] - 0.012, REST.hip[1] - 0.004, REST.hip[2] + 0.060], A = V(REST.ankle), K = V(REST.knee), d = A.clone().sub(K).normalize();
    const p = path([hipIn, REST.hip, REST.knee, [A.x - d.x * 0.006, A.y - d.y * 0.006, A.z - d.z * 0.006]], [0, 0.03, 0.062, 0]);
    const s0 = p.at[1], sK = p.at[2], sEnd = p.length, rows = [];
    for (let i = 0; i < 12; i++) rows.push(lerp(0, sK - 0.085, i / 11));
    for (let i = 1; i < 8; i++) rows.push(lerp(sK - 0.085, sK + 0.085, i / 8));
    for (let i = 0; i <= 8; i++) rows.push(lerp(sK + 0.085, sEnd - 0.055, i / 8));
    for (const e of [0.040, 0.028, 0.016, 0.0]) rows.push(sEnd - e);
    const samples = rows.map((s) => { const { q, d: t } = p.point(s); return { s, q, d: t, o: null, l: null }; });
    carry(samples, sK, new THREE.Vector3(0, 1, -0.3).normalize());
    for (const r of samples) { r.l = r.o.clone().cross(r.d).normalize(); if (r.l.x < 0) r.l.negate(); }
    // distance from the hip: up, down, sideways
    const R = table([[-0.08, 0.088, 0.075, 0.088], [0.0, 0.092, 0.080, 0.096], [0.06, 0.092, 0.081, 0.097], [0.14, 0.088, 0.080, 0.092], [0.24, 0.079, 0.076, 0.083], [0.34, 0.071, 0.070, 0.074], [0.42, 0.071, 0.064, 0.070], [0.48, 0.066, 0.064, 0.067], [0.56, 0.060, 0.070, 0.066], [0.66, 0.055, 0.063, 0.060], [0.76, 0.052, 0.056, 0.055], [0.80, 0.055, 0.058, 0.057], [0.83, 0.049, 0.050, 0.050]]);
    const kn = sK - s0, bones = along([[-0.055, PELVIS], [0.045, leg(1, THIGH)], [kn - 0.060, leg(1, THIGH)], [kn, leg(1, KNEE)], [kn + 0.060, leg(1, SHIN)], [sEnd - s0 - 0.03, leg(1, SHIN)], [sEnd - s0 + 0.05, leg(1, FOOT)]]);
    tube(limbMesh, samples, 24, {
      chart: SUIT_CHARTS.leg, real: SUIT_CHARTS.legReal, folds: limbLift,
      down: (r) => r.s * 1000,
      ring: (r, a) => {
        // a = 0 underneath, a quarter turn = the outside of the leg, half = on top
        const s = r.s - s0, c = -Math.cos(a), n = Math.sin(a);
        let v = c > 0 ? R(s, 1) : R(s, 2);
        v += Math.max(0, c) * 0.006 * bump(s, kn + 0.005, 0.06);                                          // kneecap
        return r.q.clone().addScaledVector(r.o, c * v).addScaledVector(r.l, n * R(s, 3));
      },
      skin: (r) => bones(r.s - s0),
      shade: (r, a) => { const s = r.s - s0, under = Math.max(0, Math.cos(a)), inner = Math.max(0, -Math.sin(a)); return clamp01(1 - 0.6 * under - inner * lerp(0.62, 0.30, smooth(0, 0.35, s)) - 0.35 * smooth(0.10, -0.03, s)); },
    });
  }

  // where sleeve and torso meet, ease both toward each other so the armhole is a soft crease and not a cut
  {
    const arms = [1, -1].map((m) => { const a = limb([0.140 * m, 0.004, 0.003], [S.x * m, S.y, S.z], 0.064, 0.0665), b = limb([S.x * m, S.y, S.z], [S.x * m + u.x * 0.2 * m, S.y + u.y * 0.2, S.z + u.z * 0.2], 0.0675, 0.0590); return (x, y, z) => melt(a(x, y, z), b(x, y, z), 0.02); });
    const trunk = (x, y, z) => { const c = y > 0.078 ? 0.078 : y < -0.47 ? -0.47 : y, zc = z - shape[0](c), hw = shape[1](c), hd = zc < 0 ? shape[2](c) : shape[3](c), e = shape[4](c), rho = (Math.abs(x / hw) ** e + Math.abs(zc / hd) ** e) ** (1 / e); return Math.max((rho - 1) * Math.min(hw, hd), Math.abs(y - c) - 0.0); };
    const ease = (m, n, count, other, k) => {
      const e = 0.002, from = m.p.slice();
      for (let i = 0; i < count; i++) {
        const x = from[i * 3], y = from[i * 3 + 1], z = from[i * 3 + 2], d = other(x, y, z);
        if (Math.abs(d) > k) continue;
        const h = 1 - Math.abs(d) / k, push = h * h * k * 0.25;
        const gx = other(x + e, y, z) - other(x - e, y, z), gy = other(x, y + e, z) - other(x, y - e, z), gz = other(x, y, z + e) - other(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1;
        const vx = n[i * 3] + (gx / l) * h, vy = n[i * 3 + 1] + (gy / l) * h, vz = n[i * 3 + 2] + (gz / l) * h, q = push / (Math.hypot(vx, vy, vz) || 1);
        m.p[i * 3] += vx * q; m.p[i * 3 + 1] += vy * q; m.p[i * 3 + 2] += vz * q;
      }
    };
    ease(mesh, mesh.normals(), ys.length * 44, (x, y, z) => Math.min(arms[0](x, y, z), arms[1](x, y, z)), 0.075);
    ease(limbMesh, limbMesh.normals(), sleeve, trunk, 0.075);
  }

  // push the folds out along the surface, then double the limbs
  const press = (m, list) => { const byId = new Map(list.map(([id, x, y, g, map]) => [id, [x, y, g, map]])); m.inflate((i) => { const l = byId.get(i); return l ? l[3].at(l[0], l[1]) * 0.00125 * l[2] : 0; }); };
  press(mesh, lift.map((l) => [...l, folds.torso]));
  press(limbMesh, limbLift.map((l) => [...l, l[0] < sleeve ? folds.sleeve : folds.leg]));
  const swap = (b) => (b >= arm(1, 0) && b < arm(1, 0) + 38 ? b - 38 : b >= leg(1, 0) ? b - 4 : b);
  mesh.add(limbMesh).add(limbMesh, { mirror: true, bone: swap });
  dress(mesh);

  // ---------------------------------------------------------------- collar and neck: last, so they can be left out for the player's own body
  const own = mesh.tri.length;
  {
    const rows = [[0.060, 0.074, 0], [0.076, 0.0770, 1], [0.090, 0.0755, 1], [0.106, 0.0750, 1], [0.119, 0.0765, 1], [0.124, 0.0755, 1], [0.1235, 0.0715, 1], [0.108, 0.0690, 1], [0.085, 0.0690, 0]].map(([y, r, on], i) => ({ y, r, on, i }));
    const wob = (a, y) => 0.0022 * Math.sin(a * 3 + 1) + 0.0016 * Math.sin(a * 7 + y * 60);
    tube(mesh, rows, 32, {
      chart: SUIT_CHARTS.collar, real: SUIT_CHARTS.collarReal, down: (r) => [0, 4, 16, 30, 43, 48, 52, 66, 80][r.i],
      ring: (r, a) => { const c = Math.cos(a), s = Math.sin(a), k = r.r + wob(a, r.y), gap = Math.exp(-((a - Math.PI) ** 2) / 0.05); return new THREE.Vector3(s * k * 0.98, r.y + 0.014 * c - gap * 0.012 * smooth(0.09, 0.12, r.y), 0.012 + c * k * 0.93 - gap * 0.004 - (r.y - 0.076) * 0.12); },
      skin: (r) => two(CHEST, 1 - 0.55 * smooth(0.08, 0.125, r.y), NECK, 0.55 * smooth(0.08, 0.125, r.y)),
      shade: (r, a) => (r.i > 5 ? 0.25 : 0.8 - 0.35 * Math.max(0, -Math.cos(a))),
    });
    const neck = [[0.050, 0.064], [0.080, 0.059], [0.110, 0.057], [0.140, 0.058], [0.175, 0.064]].map(([y, r]) => ({ y, r }));
    tube(mesh, neck, 20, {
      chart: SUIT_CHARTS.neck, real: SUIT_CHARTS.neckReal, down: (r) => (r.y - 0.05) * 1000,
      ring: (r, a) => new THREE.Vector3(Math.sin(a) * r.r, r.y, 0.010 - (r.y - 0.07) * 0.2 + Math.cos(a) * r.r),
      skin: (r) => (r.y < 0.09 ? two(CHEST, 0.5, NECK, 0.5) : r.y < 0.13 ? [NECK, 1] : two(NECK, 0.4, NECK + 1, 0.6)),
      shade: () => 0.35,
    });
  }
  return { mesh, own };
}
