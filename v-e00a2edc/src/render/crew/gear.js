// Things worn on top of the suit: harness, epaulettes, sewn-on patches, boots. They are laid onto the finished body
// by shooting rays at it, so they follow every fold, and they borrow the bones of whatever cloth they land on.
import * as THREE from '../../../vendor/three.module.js';
import { MeshBuilder, limb, melt, fallOnto, settle } from './mesh.js';
import { REST, CHEST, HEAD, SEAT, arm, leg, FOOT, SHIN, CLAVICLE } from './skeleton.js';
import { SUIT_CHARTS as C, SUIT_PAGE } from './suit.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _h = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Vector3();

/** Shoots rays at a mesh. Only for building: it simply tries every triangle inside a box. */
export class Surface {
  /** @param {MeshBuilder} mesh @param {(bone:number)=>boolean} [keep] only hit cloth that mostly follows these bones */
  constructor(mesh, keep = null) {
    this.mesh = mesh; this.normals = mesh.normals();
    /** first corner of every triangle worth trying @type {number[]} */
    this.list = [];
    this.near = { o: new THREE.Vector3(), d: new THREE.Vector3(), list: null };
    for (let t = 0; t < mesh.tri.length; t += 3) if (!keep || keep(mesh.skin[mesh.cp[mesh.tri[t]]][0])) this.list.push(t);
  }

  /**
   * First hit along a ray. @param {THREE.Vector3} o @param {THREE.Vector3} d unit
   * @returns {{ p: THREE.Vector3, n: THREE.Vector3, skin: number[], t: number } | null}
   */
  hit(o, d, far = 0.6) {
    const { p, tri, cp, skin } = this.mesh, nm = this.normals;
    let best = far, at = -1, bu = 0, bv = 0;
    // rays come in bundles: keep the triangles near the last one, and only look further afield when this one is elsewhere
    const { near } = this, side = _c.crossVectors(_h.copy(o).sub(near.o), near.d);
    if (!near.list || d.dot(near.d) < 0.997 || side.lengthSq() > 0.0022) {
      near.o.copy(o); near.d.copy(d); near.list = [];
      for (const t of this.list) { const i = cp[tri[t]] * 3, x = p[i] - o.x, y = p[i + 1] - o.y, z = p[i + 2] - o.z, al = x * d.x + y * d.y + z * d.z; if (x * x + y * y + z * z - al * al < 0.0144) near.list.push(t); }
    }
    for (const t of near.list) {
      const i = cp[tri[t]] * 3, j = cp[tri[t + 1]] * 3, k = cp[tri[t + 2]] * 3;
      _a.set(p[i], p[i + 1], p[i + 2]);
      // most triangles are nowhere near the ray
      const wx = _a.x - o.x, wy = _a.y - o.y, wz = _a.z - o.z, al = wx * d.x + wy * d.y + wz * d.z;
      if (wx * wx + wy * wy + wz * wz - al * al > 0.0036) continue;
      _e1.set(p[j], p[j + 1], p[j + 2]).sub(_a); _e2.set(p[k], p[k + 1], p[k + 2]).sub(_a);
      _h.crossVectors(d, _e2); const det = _e1.dot(_h);
      if (det < 1e-12) continue;                                                     // edge on, or the back of a face
      _s.copy(o).sub(_a); const u = _s.dot(_h) / det; if (u < -1e-4 || u > 1.0001) continue;
      _q.crossVectors(_s, _e1); const v = d.dot(_q) / det; if (v < -1e-4 || u + v > 1.0001) continue;
      const len = _e2.dot(_q) / det;
      if (len > 0 && len < best) { best = len; at = t; bu = u; bv = v; }
    }
    if (at < 0) return null;
    const ids = [cp[tri[at]], cp[tri[at + 1]], cp[tri[at + 2]]], w = [1 - bu - bv, bu, bv], n = new THREE.Vector3(), mix = new Map();
    ids.forEach((id, k) => { n.x += nm[id * 3] * w[k]; n.y += nm[id * 3 + 1] * w[k]; n.z += nm[id * 3 + 2] * w[k]; const s = skin[id]; for (let i = 0; i < s.length; i += 2) mix.set(s[i], (mix.get(s[i]) || 0) + s[i + 1] * w[k]); });
    const bones = [...mix].sort((x, y) => y[1] - x[1]).slice(0, 4).flat();
    return { p: new THREE.Vector3().copy(o).addScaledVector(d, best), n: n.normalize(), skin: bones, t: best };
  }
}

const page = (chart, u, v) => [(chart[0] + u * chart[2]) / SUIT_PAGE.w, 1 - (chart[1] + v * chart[3]) / SUIT_PAGE.h];

/**
 * A strap laid over the body: a path outside it, shot inward.
 * @param {{ from: THREE.Vector3, to: THREE.Vector3, side: THREE.Vector3, free?: number[] | null }[]} stations where each ray starts, where it aims, and which way is across
 */
function strap(mesh, body, stations, { width, thick = 0.0032, chart, u0 = 0, u1 = 1, lift = 0.0012, stiff = 0.6, shade = 0.9, tension = 10, belted = 0 }) {
  const cols = [-0.5, -0.5, -0.17, 0.17, 0.5, 0.5], rows = [];
  const d = new THREE.Vector3(), o = new THREE.Vector3();
  for (const st of stations) {
    const line = [-0.5, -0.17, 0.17, 0.5].map((x) => { o.copy(st.from).addScaledVector(st.side, x * width); d.copy(st.to).sub(st.from).normalize(); return st.free ? { p: o.clone().addScaledVector(d, st.from.distanceTo(st.to)), n: d.clone().negate(), skin: st.free, t: 0 } : body.hit(o, d); });
    if (line.some((h) => !h)) continue;
    // webbing is stiff across: it bridges folds instead of dropping into them
    const n = new THREE.Vector3(); for (const h of line) n.add(h.n); n.normalize();
    const high = Math.max(...line.map((h) => h.p.dot(n)));
    rows.push({ n, line, high });
  }
  // and pulled tight along its length: it cannot sag into a hollow, only lie on top of what sticks out
  for (let pass = 0; pass < 3; pass++) rows.forEach((r, i) => { const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)]; r.n.add(a.n).add(b.n).normalize(); });
  for (let pass = 0; pass < tension; pass++) for (let i = 1; i + 1 < rows.length; i++) {
    const r = rows[i], a = rows[i - 1], b = rows[i + 1];
    for (let k = 0; k < 4; k++) { const out = _a.copy(a.line[k].p).add(b.line[k].p).multiplyScalar(0.5).sub(r.line[k].p); const d = out.dot(r.n); if (d > 0) r.line[k].p.addScaledVector(r.n, d * 0.95); r.line[k].p.addScaledVector(out.addScaledVector(r.n, -d), 0.25); }
  }
  for (const r of rows) r.high = Math.max(...r.line.map((h) => h.p.dot(r.n)));
  // Webbing goes with the ribs, and only a little with the shoulder under it. Neighbouring rows must agree or it tears.
  const pull = rows.map((r) => r.line.map((h) => { let w = 0; for (let i = 0; i < h.skin.length; i += 2) if (h.skin[i] >= arm(0, 0) && h.skin[i] < leg(0, 0)) w += h.skin[i + 1]; return w; }));
  const even = rows.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 3); k <= Math.min(rows.length - 1, i + 3); k++) for (const w of pull[k]) { s += w; n++; } return s / n; });
  if (belted) rows.forEach((r, i) => { for (const h of r.line) {
    const side = h.p.x > 0 ? 1 : 0, w = even[i] * 0.45, rest = []; let sum = 0;
    for (let k = 0; k < h.skin.length; k += 2) if (h.skin[k] < arm(0, 0) || h.skin[k] >= leg(0, 0)) { rest.push(h.skin[k], h.skin[k + 1]); sum += h.skin[k + 1]; }
    if (!sum) { rest.push(CHEST, 1); sum = 1; }
    // the tail runs back through the seat and stays there however far he leans
    const tail = i / (rows.length - 1) > belted ? (i / (rows.length - 1) - belted) / (1 - belted) : 0;
    h.skin = [...rest.slice(0, 4).map((v, k) => (k % 2 ? (v / sum) * (1 - w) * (1 - tail) : v)), arm(side, CLAVICLE), w * (1 - tail), SEAT, tail];
  } });
  const ids = rows.map((r, i) => {
    // both ends tuck in under whatever they are sewn to
    const up = i === 0 || i === rows.length - 1 ? -0.003 : lift + thick;
    const top = r.line.map((h) => { const flat = r.high - h.p.dot(r.n); return h.p.clone().addScaledVector(r.n, flat * stiff + up); });
    const edge = (h, q) => q.clone().addScaledVector(r.n, -thick - 0.002);
    const pts = [edge(r.line[0], top[0]), top[0], top[1], top[2], top[3], edge(r.line[3], top[3])], from = [0, 0, 1, 2, 3, 3];
    return pts.map((q, k) => mesh.point(q.x, q.y, q.z, r.line[from[k]].skin, shade));
  });
  let run = 0; const lens = rows.map((r, i) => { if (i) run += r.line[1].p.distanceTo(rows[i - 1].line[1].p); return run; });
  const vs = [0.955, 0.95, 0.66, 0.34, 0.05, 0.045], corner = ids.map((l, i) => l.map((id, k) => mesh.corner(id, ...page(chart, chart === C.belt ? u0 + lens[i] / (C.beltReal[0] * 0.001) : u0 + (u1 - u0) * (lens[i] / (run || 1)), vs[k]))));
  if (rows.length < 2) return rows;
  // outside is the side the rays came from
  const pt = (id, v) => v.set(mesh.p[id * 3], mesh.p[id * 3 + 1], mesh.p[id * 3 + 2]);
  const mid = rows.length >> 1; pt(ids[mid - 1][2], _a); pt(ids[mid - 1][3], _b).sub(_a); pt(ids[mid][2], _c).sub(_a);
  const flip = _b.cross(_c).dot(rows[mid].n) < 0;
  for (let i = 0; i + 1 < corner.length; i++) for (let k = 0; k + 1 < cols.length; k++) { const a = corner[i][k], b = corner[i][k + 1], c = corner[i + 1][k + 1], e = corner[i + 1][k]; if (flip) mesh.quad(a, e, c, b); else mesh.quad(a, b, c, e); }
  return rows;
}

/** A flat badge pressed onto the body around one ray. `up` is which way its picture stands, `round` cuts it to a disc. */
export function patch(mesh, body, { from, dir, up, w, h, chart, nx = 6, ny = 4, lift = 0.0011, shade = 0.95, round = false }) {
  const o = new THREE.Vector3(...from), d = new THREE.Vector3(...dir).normalize(), across = new THREE.Vector3().crossVectors(d, new THREE.Vector3(...up)).normalize(), v = new THREE.Vector3().crossVectors(across, d).normalize();
  const ids = [], p = new THREE.Vector3();
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    let x = (i / nx) * 2 - 1, y = (j / ny) * 2 - 1;
    if (round) { const q = x * Math.sqrt(1 - (y * y) / 2); y *= Math.sqrt(1 - (x * x) / 2); x = q; }
    p.copy(o).addScaledVector(across, x * w * 0.5).addScaledVector(v, -y * h * 0.5);
    const hit = body.hit(p, d);
    if (!hit) return false;
    hit.p.addScaledVector(hit.n, lift);
    ids.push(mesh.corner(mesh.point(hit.p.x, hit.p.y, hit.p.z, hit.skin, shade), ...page(chart, 0.5 + x * 0.5, 0.5 + y * 0.5)));
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; mesh.quad(ids[a], ids[a + nx + 1], ids[a + nx + 2], ids[a + 1]); }
  return true;
}

/** Turned part: profile of [radius, height] along +Z of `m`. */
export function turned(mesh, m, profile, n, chart, skin, shade = 1) {
  const v = new THREE.Vector3(), rows = profile.map(([r, z]) => Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; v.set(Math.cos(a) * r, Math.sin(a) * r, z).applyMatrix4(m); return mesh.point(v.x, v.y, v.z, skin, shade); }));
  const c = rows.map((l, i) => Array.from({ length: n + 1 }, (_, k) => mesh.corner(l[k % n], ...page(chart, k / n, i / (rows.length - 1)))));
  for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < n; k++) mesh.quad(c[i][k], c[i][k + 1], c[i + 1][k + 1], c[i + 1][k]);
}

/** Six-point harness: two shoulder straps, two lap straps, one between the legs, and the buckle they all meet in. */
function harness(mesh, body, trunk) {
  const st = (from, to, side, free = null) => ({ from: new THREE.Vector3(...from), to: new THREE.Vector3(...to), side: new THREE.Vector3(...side).normalize(), free });
  const lerp = (a, b, t) => a + (b - a) * t;
  const buckle = body.hit(new THREE.Vector3(0, -0.262, -0.5), new THREE.Vector3(0, 0, 1));
  for (const s of [-1, 1]) {
    const up = [];
    // up the chest
    for (let i = 0; i <= 13; i++) { const t = i / 13, x = s * lerp(0.020, 0.078, t ** 0.8), y = lerp(-0.246, 0.012, t); up.push(st([x, y, -0.5], [x, y, 0], [1, 0, 0])); }
    // over the shoulder: the rays swing round from the front to above to behind
    for (let i = 1; i <= 10; i++) { const a = (i / 10) * 2.0, x = s * lerp(0.078, 0.088, i / 10), cy = 0.002, cz = 0.018; up.push(st([x, cy + Math.sin(a) * 0.4, cz - Math.cos(a) * 0.4], [x, cy, cz], [1, 0, 0])); }
    // and back to the slots in the seat
    const back = body.hit(new THREE.Vector3(s * 0.088, 0.4, 0.075), new THREE.Vector3(0, -1, 0));
    for (let i = 1; i <= 3; i++) { const t = i / 3, x = s * lerp(0.088, 0.092, t), y = lerp((back ? back.p.y : 0.03) - 0.004, -0.085, t), z = lerp(0.085, 0.205, t); up.push(st([x, y + 0.1, z + 0.03], [x, y, z], [1, 0, 0], [CHEST, 1])); }
    strap(mesh, body, up, { width: 0.070, chart: C.belt, u0: 0.02, belted: 0.80 });
    const lap = [];
    // across the lap: in from the front at the buckle, from above over the fold of the hip, from the side at the seat
    const out = [[0.02, 0.22, -0.97], [0.12, 0.62, -0.78], [0.42, 0.78, -0.46], [0.80, 0.58, -0.10], [0.98, 0.16, 0.10]], mid = [[0.016, -0.268, -0.06], [0.055, -0.300, -0.08], [0.095, -0.355, -0.075], [0.105, -0.385, -0.045], [0.090, -0.420, -0.010]];
    for (let i = 0; i <= 14; i++) {
      const f = (i / 14) * 4, k = Math.min(3, Math.floor(f)), t = f - k, o = out[k].map((v, q) => lerp(v, out[k + 1][q], t)), m = mid[k].map((v, q) => lerp(v, mid[k + 1][q], t));
      const across = [s * 0.25 * (i / 14), 0.55 + 0.1 * t, 0.45]; lap.push(st([s * (m[0] + o[0] * 0.3), m[1] + o[1] * 0.3, m[2] + o[2] * 0.3], [s * m[0], m[1], m[2]], i < 4 ? [0, 1, 0.1] : across));
    }
    strap(mesh, trunk, lap, { width: 0.050, chart: C.belt, u0: 0.60, tension: 24 });
  }
  const crotch = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8, y = lerp(-0.275, -0.445, t); crotch.push(st([0, y + 0.12, -0.5], [0, y, -0.08], [1, 0, 0])); }
  strap(mesh, trunk, crotch, { width: 0.044, chart: C.belt, u0: 0.46, shade: 0.6 });
  if (buckle) {
    const n = buckle.n, m = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3().crossVectors(n, new THREE.Vector3(1, 0, 0)).normalize(), n.clone()).setPosition(buckle.p.clone().addScaledVector(n, 0.004));
    // its back sinks well into the suit: when he bends, the belly drops away from under a flat disc
    turned(mesh, m, [[0.033, -0.026], [0.040, 0.0005]], 22, [C.buckle[0], C.buckle[1], C.buckle[2], 3], buckle.skin, 0.55);
    turned(mesh, m, [[0.040, 0], [0.040, 0.010], [0.0375, 0.0135], [0.0290, 0.0145], [0.0285, 0.0190], [0.0265, 0.0215], [0.0180, 0.0222], [0.0060, 0.0215], [0.0001, 0.0212]], 22, C.buckle, buckle.skin);
    // the lever you slap to get out
    const bar = new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeRotationZ(0.5));
    const v = new THREE.Vector3(), box = [[-0.030, -0.007], [0.030, -0.007], [0.030, 0.007], [-0.030, 0.007]], ids = [];
    for (const z of [0.021, 0.0285]) for (const [x, y] of box) { v.set(x * (z > 0.022 ? 0.93 : 1), y * (z > 0.022 ? 0.8 : 1), z).applyMatrix4(bar); ids.push(mesh.corner(mesh.point(v.x, v.y, v.z, buckle.skin), ...page(C.red, 0.5 + x * 14, 0.5 + y * 20))); }
    mesh.quad(ids[4], ids[5], ids[6], ids[7]); for (let k = 0; k < 4; k++) mesh.quad(ids[k], ids[(k + 1) % 4], ids[4 + ((k + 1) % 4)], ids[4 + k]);
  }
}

/** Shoulder tabs: on old race suits they are there to drag the driver out by. */
function epaulettes(mesh, body) {
  for (const s of [-1, 1]) {
    const list = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8, x = s * (0.098 + 0.095 * t), z = 0.010 - 0.004 * t, lean = s * (0.05 + 0.50 * t * t); list.push({ from: new THREE.Vector3(x + lean * 0.3, 0.3, z), to: new THREE.Vector3(x, 0.0, z), side: new THREE.Vector3(0, 0, 1), free: null }); }
    strap(mesh, body, list, { width: 0.044, thick: 0.0030, chart: C.tab, stiff: 0.35, lift: 0.0010, shade: 1, tension: 2 });
  }
}

/** The right boot, in the person frame. Ankle-high, laced, with a thin sole. */
function boot() {
  const mesh = new MeshBuilder(), A = REST.ankle, K = REST.knee;
  // foot frame: heel under the ankle, sole tilted as if resting on a pedal
  const down = new THREE.Vector3(A[0] - K[0], A[1] - K[1], A[2] - K[2]).normalize(), tilt = 0.86;
  const toe = new THREE.Vector3(0.05, Math.sin(tilt) * 0.98, -Math.cos(tilt)).normalize(), sole = new THREE.Vector3(0, -Math.cos(tilt), -Math.sin(tilt)).addScaledVector(toe, 0).normalize();
  /** @returns {[number, number, number]} */
  const at = (f, d, x = 0) => [A[0] + x + toe.x * f + sole.x * d, A[1] + toe.y * f + sole.y * d, A[2] + toe.z * f + sole.z * d];
  const shaft = new THREE.Vector3(...at(0, 0)).addScaledVector(down, -0.115);
  const parts = [limb(shaft.toArray(), A, 0.0480, 0.0425), limb(at(-0.036, 0.036), at(0.020, 0.030), 0.0350, 0.0400), limb(at(0.010, 0.012), at(0.125, 0.046), 0.0430, 0.0350), limb(at(0.100, 0.048, 0.016), at(0.150, 0.050, 0.014), 0.0360, 0.0330), limb(at(0.105, 0.048, -0.018), at(0.162, 0.050, -0.012), 0.0350, 0.0320)];
  const floor = 0.0800, solid = (x, y, z) => {
    let d = parts[0](x, y, z); for (let i = 1; i < parts.length; i++) d = melt(d, parts[i](x, y, z), 0.026);
    const low = (x - A[0]) * sole.x + (y - A[1]) * sole.y + (z - A[2]) * sole.z - floor;
    return -melt(-d, -low, 0.010);
  };
  // rings swing from across the leg to across the foot, pivoting at the instep
  const N = 18, ids = [], rows = 17, up = down.clone().negate(), pivot = new THREE.Vector3(...at(0.062, -0.028));
  const right = new THREE.Vector3(1, 0, 0), ankle = new THREE.Vector3(...at(0, 0));
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1), c = new THREE.Vector3(), d = new THREE.Vector3();
    if (t < 0.25) { c.copy(shaft).lerp(ankle, (t / 0.25) * 0.72); d.copy(down); } else if (t < 0.60) { const k = (t - 0.25) / 0.35; d.copy(down).multiplyScalar(1 - k).addScaledVector(toe, k).normalize(); c.copy(ankle).addScaledVector(down, -0.032 * (1 - k)).lerp(new THREE.Vector3(...at(0.052, 0.034)), k); } else { const k = (t - 0.60) / 0.40; c.set(...at(0.052 + 0.150 * k ** 0.85, 0.034 + 0.020 * k)); d.copy(toe); }
    const front = new THREE.Vector3().crossVectors(d, right).normalize(); if (front.dot(up) < 0 && front.dot(toe) < 0) front.negate();
    const line = [];
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, dir = right.clone().multiplyScalar(Math.sin(a)).addScaledVector(front, Math.cos(a)), squeeze = r === rows - 1 ? 0.25 : r === rows - 2 ? 0.75 : 1;
      const q = [c.x + dir.x * 0.03 * squeeze, c.y + dir.y * 0.03 * squeeze, c.z + dir.z * 0.03 * squeeze];
      if (squeeze === 1) fallOnto(solid, q, -dir.x, -dir.y, -dir.z, 0.08); else fallOnto(solid, q, -toe.x, -toe.y, -toe.z, 0.08);
      settle(solid, q, 3);
      const w = THREE.MathUtils.smoothstep(t, 0.10, 0.34);
      line.push(mesh.point(q[0], q[1], q[2], [leg(1, SHIN), 1 - w, leg(1, FOOT), w], 0.75 - 0.3 * Math.max(0, -Math.cos(a))));
    }
    ids.push(line);
  }
  const corner = ids.map((l, r) => Array.from({ length: N + 1 }, (_, k) => mesh.corner(l[k % N], ...page(C.boot, r / (rows - 1), k / N))));
  for (let r = 0; r + 1 < rows; r++) for (let k = 0; k < N; k++) mesh.quad(corner[r][k], corner[r][k + 1], corner[r + 1][k + 1], corner[r + 1][k]);
  const end = fallOnto(solid, at(0.19, 0.055), -toe.x, -toe.y, -toe.z, 0.05), tip = mesh.point(end[0], end[1], end[2], [leg(1, FOOT), 1], 0.7);
  for (let k = 0; k < N; k++) mesh.face(corner[rows - 1][k], corner[rows - 1][k + 1], mesh.corner(tip, ...page(C.boot, 1, (k + 0.5) / N)));
  // turn it the right way out if the rings ran the other way round
  const n = mesh.normals(); let out = 0; for (let k = 0; k < N; k++) { const id = ids[2][k], a = (k / N) * Math.PI * 2; out += n[id * 3] * Math.sin(a); }
  if (out < 0) for (let t = 0; t < mesh.tri.length; t += 3) { const x = mesh.tri[t + 1]; mesh.tri[t + 1] = mesh.tri[t + 2]; mesh.tri[t + 2] = x; }
  return mesh;
}

/** Everything sewn, strapped or laced on. `body` must be finished (folds pushed out) before this is called. */
export function dress(mesh) {
  const body = new Surface(mesh), trunk = new Surface(mesh, (b) => b <= CHEST || b >= leg(0, 0));
  epaulettes(mesh, body);
  // name on the left breast, team on the right, a round one on each upper arm
  patch(mesh, trunk, { from: [-0.112, -0.104, -0.30], dir: [0.10, 0, 1], up: [0, 1, 0], w: 0.092, h: 0.030, chart: C.name });
  patch(mesh, trunk, { from: [0.112, -0.102, -0.30], dir: [-0.10, 0, 1], up: [0, 1, 0], w: 0.088, h: 0.040, chart: C.team });
  // the club badge, on the outside of each upper arm where the other one can read it
  const S = new THREE.Vector3(...REST.shoulder), E = new THREE.Vector3(...REST.elbow), at = S.clone().lerp(E, 0.36), out = new THREE.Vector3(1, 0.42, -0.10).normalize(), up = S.clone().sub(E).normalize();
  for (const m of [-1, 1]) patch(mesh, body, { from: [(at.x + out.x * 0.2) * m, at.y + out.y * 0.2, at.z + out.z * 0.2], dir: [-out.x * m, -out.y, -out.z], up: [up.x * m, up.y, up.z], w: 0.066, h: 0.066, chart: C.arm, nx: 7, ny: 7, round: true });
  harness(mesh, body, trunk);
  const b = boot(), swap = (k) => (k >= leg(1, 0) ? k - 4 : k);
  mesh.add(b).add(b, { mirror: true, bone: swap });
}

/** Curly intercom lead from the jaw of the helmet to a clip on the belt, on the side the other one can see. */
export function intercom(mesh, side) {
  const curve = new THREE.CatmullRomCurve3([[0.090, 0.152, -0.030], [0.122, 0.140, -0.036], [0.146, 0.108, -0.052], [0.146, 0.072, -0.080], [0.128, 0.034, -0.108], [0.106, -0.012, -0.128], [0.082, -0.058, -0.147]].map(([x, y, z]) => new THREE.Vector3(x * side, y, z)));
  const N = 30, R = 6, frames = curve.computeFrenetFrames(N), rows = [], p = new THREE.Vector3(), c = C.cord;
  for (let i = 0; i <= N; i++) {
    const t = i / N, w = THREE.MathUtils.smoothstep(t, 0.12, 0.72), plug = t < 0.08 || t > 0.92, r = plug ? 0.0058 : 0.0044; curve.getPoint(t, p);
    rows.push(Array.from({ length: R + 1 }, (_, k) => {
      const a = (k / R) * Math.PI * 2, n = frames.normals[i], b = frames.binormals[i], x = Math.cos(a) * r, y = Math.sin(a) * r;
      return mesh.corner(mesh.point(p.x + n.x * x + b.x * y, p.y + n.y * x + b.y * y, p.z + n.z * x + b.z * y, [HEAD, 1 - w, CHEST, w], 0.8), ...page(c, plug ? 0.06 : 0.12 + 0.86 * t, k / R));
    }));
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < R; k++) mesh.quad(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
}
