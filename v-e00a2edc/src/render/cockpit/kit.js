// Small modelling kit: every solid thing in the car is built from these few shapes at load time.
//
// A Batch collects triangles. Each vertex also carries what the surface is MADE of (colour, roughness, metal,
// which relief texture, how worn, how dusty), so a dashboard with twenty materials is still one draw call.
import * as THREE from '../../../vendor/three.module.js';

/**
 * What a surface is made of.
 * @typedef {object} Stuff
 * @property {number[]} color  linear rgb
 * @property {number} rough    0 mirror .. 1 matt
 * @property {number} metal    0..1
 * @property {number} layer    which relief pattern, see LAYER in detail.js
 * @property {number} wear     0..1, how rubbed and chipped the edges are
 * @property {number} dust     0..1, how much dirt settles on it
 * @property {number} fuzz     0..1, cloth and flock brighten at grazing angles
 * @property {number} glow     self-lit strength (dial lighting)
 */

const _c = new THREE.Color();
/** @param {number} hex sRGB colour @param {Partial<Stuff>} [o] @returns {Stuff} */
export function stuff(hex, o = {}) {
  _c.set(hex);
  return { color: [_c.r, _c.g, _c.b], rough: 0.7, metal: 0, layer: 0, wear: 0.3, dust: 0.3, fuzz: 0, glow: 0, ...o };
}
/** The same material in another shade. @param {Stuff} s @param {number} k @returns {Stuff} */
export const shade = (s, k, o = {}) => ({ ...s, color: [s.color[0] * k, s.color[1] * k, s.color[2] * k], ...o });

/** Placement matrix: move, then turn (radians, applied Y then X then Z like a camera). */
export function place(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  m.scale(new THREE.Vector3(sx, sy, sz));
  m.setPosition(x, y, z);
  return m;
}
/** Placement from an origin and two directions: local +X along `right`, local +Y as near `up` as it can be, +Z out. */
export function frame(o, right, up) {
  const x = new THREE.Vector3(...right).normalize();
  const z = new THREE.Vector3().crossVectors(x, new THREE.Vector3(...up)).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(o[0], o[1], o[2]);
}

export class Batch {
  constructor() {
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.mat = []; this.fx = []; this.idx = [];
    this.n = 0;
    this.m = new THREE.Matrix4();
    this.nm = new THREE.Matrix3();
    this.turned = false;
  }
  /** Build something inside a moved / turned / mirrored frame. */
  at(matrix, fn) {
    const m0 = this.m, n0 = this.nm, t0 = this.turned;
    this.m = m0.clone().multiply(matrix); this.nm = new THREE.Matrix3().getNormalMatrix(this.m); this.turned = true;
    fn();
    this.m = m0; this.nm = n0; this.turned = t0;
    return this;
  }
  /** @param {Stuff} s @returns {number} index of the new vertex */
  v(x, y, z, nx, ny, nz, u, w, s, k = 1) {
    if (this.turned) {
      const e = this.m.elements, q = this.nm.elements;
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      const NX = q[0] * nx + q[3] * ny + q[6] * nz, NY = q[1] * nx + q[4] * ny + q[7] * nz, NZ = q[2] * nx + q[5] * ny + q[8] * nz;
      x = X; y = Y; z = Z; nx = NX; ny = NY; nz = NZ;
    }
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    this.pos.push(x, y, z); this.nor.push(nx / l, ny / l, nz / l); this.uv.push(u, w);
    this.col.push(s.color[0] * k, s.color[1] * k, s.color[2] * k);
    this.mat.push(s.rough, s.metal, s.layer, s.wear); this.fx.push(1, s.dust, s.fuzz, s.glow);
    return this.n++;
  }
  /** Winding is worked out from the vertex normals, so callers (and mirrored frames) never have to care. */
  tri(a, b, c) {
    const p = this.pos, n = this.nor, A = a * 3, B = b * 3, C = c * 3;
    const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2];
    const vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * fx + fy * fy + fz * fz < 1e-16) return;       // sliver
    const d = fx * (n[A] + n[B] + n[C]) + fy * (n[A + 1] + n[B + 1] + n[C + 1]) + fz * (n[A + 2] + n[B + 2] + n[C + 2]);
    if (d >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  get triangles() { return this.idx.length / 3; }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 4));
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 4));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------- shapes

/** Node positions along one axis of a rounded box: tight in the corners, one per `cell` along the flat. */
function nodes(half, r, seg, cell) {
  const out = [], inner = half - r;
  if (r > 0) for (let k = seg; k >= 1; k--) out.push(-(inner + r * Math.tan((k / seg) * Math.PI / 4)));
  const n = Math.max(1, Math.round((2 * inner) / cell));
  for (let i = 0; i <= n; i++) out.push(-inner + (2 * inner * i) / n);
  if (r > 0) for (let k = 1; k <= seg; k++) out.push(inner + r * Math.tan((k / seg) * Math.PI / 4));
  return out;
}

/**
 * Box with rounded edges, centred on the origin. `skip` leaves out faces nobody can see: letters from 'xXyYzZ' (small = negative side).
 * @param {Batch} b @param {Stuff} s
 */
export function box(b, w, h, d, r, s, { seg = 1, cell = 0.12, skip = '' } = {}) {
  r = Math.min(r, w / 2, h / 2, d / 2);
  const H = [w / 2, h / 2, d / 2];
  if (r > 0 && seg === 1 && Math.max(w, h, d) <= cell * 1.5) return chamfered(b, H, r, s, skip);
  const N = H.map((x) => nodes(x, r, seg, cell)), q = [0, 0, 0], c = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    if (skip.includes(side < 0 ? 'xyz'[axis] : 'XYZ'[axis])) continue;
    const a1 = (axis + 1) % 3, a2 = (axis + 2) % 3, A = N[a1], B = N[a2], base = b.n;
    for (let j = 0; j < B.length; j++) for (let i = 0; i < A.length; i++) {
      q[axis] = side * H[axis]; q[a1] = A[i]; q[a2] = B[j];
      let nx = 0, ny = 0, nz = 0;
      if (r > 0) {
        for (let k = 0; k < 3; k++) c[k] = Math.max(-(H[k] - r), Math.min(H[k] - r, q[k]));
        nx = q[0] - c[0]; ny = q[1] - c[1]; nz = q[2] - c[2];
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        b.v(c[0] + nx * r, c[1] + ny * r, c[2] + nz * r, nx, ny, nz, A[i] + axis * 0.31, B[j] + side * 0.17, s);
      } else {
        if (axis === 0) nx = side; else if (axis === 1) ny = side; else nz = side;
        b.v(q[0], q[1], q[2], nx, ny, nz, A[i] + axis * 0.31, B[j] + side * 0.17, s);
      }
    }
    for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < A.length - 1; i++) {
      const k = base + j * A.length + i;
      b.quad(k, k + 1, k + 1 + A.length, k + A.length);
    }
  }
}

/** The cheap version for small parts: flat faces keep their own normals, the bevels blend between them. 44 triangles. */
function chamfered(b, H, r, s, skip) {
  const id = new Array(24), at = (sx, sy, sz, f) => id[((sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0)) * 3 + f], S2 = [-1, 1];
  for (const z of S2) for (const y of S2) for (const x of S2) {
    const c = ((x > 0 ? 1 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 4 : 0)) * 3, X = x * H[0], Y = y * H[1], Z = z * H[2], ix = X - x * r, iy = Y - y * r, iz = Z - z * r;
    id[c] = b.v(X, iy, iz, x, 0, 0, iz + 0.31, iy, s); id[c + 1] = b.v(ix, Y, iz, 0, y, 0, ix, iz + 0.17, s); id[c + 2] = b.v(ix, iy, Z, 0, 0, z, ix + 0.62, iy, s);
  }
  for (const q of S2) {
    if (!skip.includes(q < 0 ? 'x' : 'X')) b.quad(at(q, -1, -1, 0), at(q, 1, -1, 0), at(q, 1, 1, 0), at(q, -1, 1, 0));
    if (!skip.includes(q < 0 ? 'y' : 'Y')) b.quad(at(-1, q, -1, 1), at(1, q, -1, 1), at(1, q, 1, 1), at(-1, q, 1, 1));
    if (!skip.includes(q < 0 ? 'z' : 'Z')) b.quad(at(-1, -1, q, 2), at(1, -1, q, 2), at(1, 1, q, 2), at(-1, 1, q, 2));
    for (const p of S2) {
      b.quad(at(q, p, -1, 0), at(q, p, 1, 0), at(q, p, 1, 1), at(q, p, -1, 1));
      b.quad(at(-1, q, p, 1), at(1, q, p, 1), at(1, q, p, 2), at(-1, q, p, 2));
      b.quad(at(q, -1, p, 0), at(q, 1, p, 0), at(q, 1, p, 2), at(q, -1, p, 2));
      for (const t of S2) b.tri(at(q, p, t, 0), at(q, p, t, 1), at(q, p, t, 2));
    }
  }
}

/** Straight segments with their corners rounded to radius `bend`, sampled every `step`. @returns {THREE.Vector3[]} */
export function path(points, bend = 0, step = 0.12, closed = false) {
  const P = points.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2]))), out = [], n = P.length;
  const corner = (i) => {
    const a = P[(i - 1 + n) % n], p = P[i], c = P[(i + 1) % n];
    const d1 = a.clone().sub(p), d2 = c.clone().sub(p), l1 = d1.length(), l2 = d2.length();
    d1.divideScalar(l1); d2.divideScalar(l2);
    const ang = Math.PI - Math.acos(Math.max(-1, Math.min(1, d1.dot(d2))));
    if (ang < 0.03 || bend <= 0) return [p.clone()];
    const cut = Math.min(bend * Math.tan(ang / 2), l1 * 0.48, l2 * 0.48), k = Math.max(2, Math.ceil(ang / 0.26));
    const s = p.clone().addScaledVector(d1, cut), e = p.clone().addScaledVector(d2, cut), arc = [];
    // a circular arc is indistinguishable from this blend at pipe scale
    for (let j = 0; j <= k; j++) {
      const t = j / k, w = 1 / (2 * Math.cos(ang / 2)), a0 = (1 - t) * (1 - t), a1 = 2 * t * (1 - t) * (w * 2 * Math.cos(ang / 2) * Math.cos(ang / 2)), a2 = t * t, sum = a0 + a1 + a2;
      arc.push(new THREE.Vector3((s.x * a0 + p.x * a1 + e.x * a2) / sum, (s.y * a0 + p.y * a1 + e.y * a2) / sum, (s.z * a0 + p.z * a1 + e.z * a2) / sum));
    }
    return arc;
  };
  const add = (list) => {
    for (const p of list) {
      const last = out[out.length - 1];
      if (last) {
        const d = last.distanceTo(p), k = Math.floor(d / step);
        for (let j = 1; j <= k; j++) if (j / (k + 1) < 1) out.push(last.clone().lerp(p, j / (k + 1)));
        if (d < 1e-6) continue;
      }
      out.push(p);
    }
  };
  for (let i = 0; i < n; i++) add(!closed && (i === 0 || i === n - 1) ? [P[i].clone()] : corner(i));
  if (closed) add([out[0].clone()]);
  return out;
}

/** Directions along a path plus a sideways direction that does not twist. */
function frames(pts, side) {
  const n = pts.length, T = [], S = [];
  for (let i = 0; i < n; i++) T.push(pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize());
  let s = side ? new THREE.Vector3(...side) : Math.abs(T[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < n; i++) { s = s.clone().addScaledVector(T[i], -s.dot(T[i])).normalize(); S.push(s); }
  return { T, S };
}

/**
 * Round bar along a path. `radiusAt(t, len)` can swell or pinch it.
 * @param {Batch} b @param {Stuff} s
 */
export function tube(b, points, radius, s, { radial = 12, bend = 0, step = 0.12, caps = true, radiusAt = null, closed = false, start = 0 } = {}) {
  const pts = path(points, bend, step, closed), { T, S } = frames(pts, null), n = pts.length;
  const B = new THREE.Vector3(), base = b.n; let len = start; const lens = [];
  for (let i = 0; i < n; i++) { if (i) len += pts[i].distanceTo(pts[i - 1]); lens.push(len); }
  for (let i = 0; i < n; i++) {
    B.crossVectors(T[i], S[i]);
    const r = radiusAt ? radiusAt((lens[i] - start) / (len - start), lens[i]) : radius, p = pts[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
      const nx = S[i].x * c + B.x * q, ny = S[i].y * c + B.y * q, nz = S[i].z * c + B.z * q;
      b.v(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, (j / radial) * Math.PI * 2 * radius, lens[i], s);
    }
  }
  const w = radial + 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) { const k = base + i * w + j; b.quad(k, k + 1, k + 1 + w, k + w); }
  if (caps && !closed) for (const e of [0, n - 1]) {
    const d = e ? 1 : -1, t = T[e], p = pts[e], ring = [], r = radiusAt ? radiusAt(e ? 1 : 0, lens[e]) : radius;
    B.crossVectors(T[e], S[e]);
    const mid = b.v(p.x, p.y, p.z, t.x * d, t.y * d, t.z * d, 0, 0, s);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, c = Math.cos(a) * r, q = Math.sin(a) * r;
      ring.push(b.v(p.x + S[e].x * c + B.x * q, p.y + S[e].y * c + B.y * q, p.z + S[e].z * c + B.z * q, t.x * d, t.y * d, t.z * d, c, q, s));
    }
    for (let j = 0; j < radial; j++) b.tri(mid, ring[j], ring[j + 1]);
  }
  return len;
}

/**
 * Turned part around the local Y axis. Profile is [radius, height] pairs running bottom centre -> outside -> top centre.
 * Corners sharper than `crease` stay sharp.
 * @param {Batch} b @param {Stuff | ((segment:number)=>Stuff)} s
 */
export function lathe(b, profile, s, { seg = 24, crease = 0.7, from = 0, to = Math.PI * 2 } = {}) {
  const pick = typeof s === 'function' ? s : () => s, dirs = [], lens = [0];
  for (let i = 0; i < profile.length - 1; i++) {
    const dr = profile[i + 1][0] - profile[i][0], dy = profile[i + 1][1] - profile[i][1], l = Math.hypot(dr, dy) || 1;
    dirs.push([dy / l, -dr / l]); lens.push(lens[i] + l);
  }
  for (let i = 0; i < dirs.length; i++) {
    const soft = (a, c) => a && c && a[0] * c[0] + a[1] * c[1] > Math.cos(crease);
    const d = dirs[i], n0 = soft(dirs[i - 1], d) ? [d[0] + dirs[i - 1][0], d[1] + dirs[i - 1][1]] : d;
    const n1 = soft(d, dirs[i + 1]) ? [d[0] + dirs[i + 1][0], d[1] + dirs[i + 1][1]] : d, base = b.n, st = pick(i);
    for (let k = 0; k < 2; k++) {
      const [r, y] = profile[i + k], nn = k ? n1 : n0;
      for (let j = 0; j <= seg; j++) {
        const a = from + ((to - from) * j) / seg, c = Math.cos(a), q = Math.sin(a);
        b.v(r * c, y, r * q, nn[0] * c, nn[1], nn[0] * q, ((to - from) * j / seg) * Math.max(r, 0.004), lens[i + k], st);
      }
    }
    for (let j = 0; j < seg; j++) b.quad(base + j, base + j + 1, base + j + 1 + seg + 1, base + j + seg + 1);
  }
}

/**
 * Curved sheet from a function: fn(u, v) -> [x, y, z] for u, v in 0..1.
 * `flip` picks the visible side; `tint(u, v)` darkens or lightens it.
 * @param {Batch} b @param {Stuff | ((u:number, v:number)=>Stuff)} s
 */
export function sheet(b, nu, nv, fn, s, { flip = false, tint = null, closeU = false, uvAt = null, hole = null } = {}) {
  const w = nu + 1, P = new Array(w * (nv + 1)), pick = typeof s === 'function' ? s : () => s;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P[j * w + i] = fn(i / nu, j / nv);
  const mid = (nv >> 1) * w; let Lu = 0, Lv = 0; const U = [0], V = [0];
  for (let i = 1; i <= nu; i++) { const a = P[mid + i], c = P[mid + i - 1]; Lu += Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]); U.push(Lu); }
  for (let j = 1; j <= nv; j++) { const a = P[j * w + (nu >> 1)], c = P[(j - 1) * w + (nu >> 1)]; Lv += Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]); V.push(Lv); }
  const base = b.n, sg = flip ? -1 : 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = P[j * w + i];
    const i0 = closeU ? P[j * w + ((i - 1 + nu) % nu)] : P[j * w + Math.max(0, i - 1)], i1 = closeU ? P[j * w + ((i + 1) % nu)] : P[j * w + Math.min(nu, i + 1)];
    const j0 = P[Math.max(0, j - 1) * w + i], j1 = P[Math.min(nv, j + 1) * w + i];
    const ax = i1[0] - i0[0], ay = i1[1] - i0[1], az = i1[2] - i0[2], bx = j1[0] - j0[0], by = j1[1] - j0[1], bz = j1[2] - j0[2];
    const nx = (ay * bz - az * by) * sg, ny = (az * bx - ax * bz) * sg, nz = (ax * by - ay * bx) * sg;
    const uv = uvAt ? uvAt(i / nu, j / nv) : [U[i], V[j]];
    b.v(p[0], p[1], p[2], nx, ny, nz, uv[0], uv[1], pick(i / nu, j / nv), tint ? tint(i / nu, j / nv) : 1);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (hole && hole((i + 0.5) / nu, (j + 0.5) / nv)) continue;
    const k = base + j * w + i;
    b.quad(k, k + 1, k + 1 + w, k + w);
  }
}

/**
 * Cross-section pushed along a path (seals, trims, straps). Section is a list of [side, up] points; `up` is the hint
 * for which way the section's second axis points. Open sections are seen from the `up` side, or from below if `inside`.
 * @param {Batch} b @param {Stuff} s
 */
export function sweep(b, section, points, s, { bend = 0, step = 0.1, closed = false, up = [0, 1, 0], upAt = null, crease = 0.6, loop = false, caps = true, inside = false } = {}) {
  const pts = path(points, bend, step, closed), n = pts.length, m = section.length, { T } = frames(pts, null);
  const A = [], Up = []; let hint = new THREE.Vector3(...up);
  for (let i = 0; i < n; i++) {
    if (upAt) hint = new THREE.Vector3(...upAt(pts[i], i / (n - 1)));
    const a = new THREE.Vector3().crossVectors(T[i], hint).normalize(); A.push(a); Up.push(new THREE.Vector3().crossVectors(a, T[i]).normalize());
  }
  const lens = [0]; for (let i = 1; i < n; i++) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const edges = loop ? m : m - 1, dirs = [];
  // outward: away from the middle of a closed section, toward `up` for an open one
  let turn = 0;
  for (let k = 0; k < edges; k++) { const p = section[k], q = section[(k + 1) % m]; turn += loop ? p[0] * q[1] - q[0] * p[1] : p[0] - q[0]; }
  const sg = (turn < 0 ? -1 : 1) * (inside ? -1 : 1);
  for (let k = 0; k < edges; k++) { const p = section[k], q = section[(k + 1) % m], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; dirs.push([(sg * dy) / l, (-sg * dx) / l]); }
  let run = 0;
  for (let k = 0; k < edges; k++) {
    const d = dirs[k], pr = loop ? dirs[(k - 1 + edges) % edges] : dirs[k - 1], nx = loop ? dirs[(k + 1) % edges] : dirs[k + 1], cs = Math.cos(crease);
    const n0 = pr && pr[0] * d[0] + pr[1] * d[1] > cs ? [d[0] + pr[0], d[1] + pr[1]] : d, n1 = nx && nx[0] * d[0] + nx[1] * d[1] > cs ? [d[0] + nx[0], d[1] + nx[1]] : d;
    const p = section[k], q = section[(k + 1) % m], l = Math.hypot(q[0] - p[0], q[1] - p[1]), base = b.n;
    for (let i = 0; i < n; i++) for (const [pt, nn, w] of /** @type {[number[], number[], number][]} */ ([[p, n0, run], [q, n1, run + l]])) {
      const a = A[i], h = Up[i], o = pts[i];
      b.v(o.x + a.x * pt[0] + h.x * pt[1], o.y + a.y * pt[0] + h.y * pt[1], o.z + a.z * pt[0] + h.z * pt[1], a.x * nn[0] + h.x * nn[1], a.y * nn[0] + h.y * nn[1], a.z * nn[0] + h.z * nn[1], w, lens[i], s);
    }
    for (let i = 0; i < n - 1; i++) { const o = base + i * 2; b.quad(o, o + 1, o + 3, o + 2); }
    run += l;
  }
  if (loop && caps && !closed) for (const e of [0, n - 1]) {
    const d = e ? 1 : -1, o = pts[e], a = A[e], h = Up[e], t = T[e], ring = section.map((p) => b.v(o.x + a.x * p[0] + h.x * p[1], o.y + a.y * p[0] + h.y * p[1], o.z + a.z * p[0] + h.z * p[1], t.x * d, t.y * d, t.z * d, p[0], p[1], s));
    for (let k = 1; k < m - 1; k++) b.tri(ring[0], ring[k], ring[k + 1]);
  }
}

/** Rounded-rectangle outline as a THREE.Shape centred on (x, y). */
export function rrect(w, h, r, x = 0, y = 0, target = new THREE.Shape()) {
  const l = x - w / 2, t = y + h / 2, R = x + w / 2, B = y - h / 2; r = Math.min(r, w / 2, h / 2);
  target.moveTo(l + r, B); target.lineTo(R - r, B); target.absarc(R - r, B + r, r, -Math.PI / 2, 0, false);
  target.lineTo(R, t - r); target.absarc(R - r, t - r, r, 0, Math.PI / 2, false); target.lineTo(l + r, t);
  target.absarc(l + r, t - r, r, Math.PI / 2, Math.PI, false); target.lineTo(l, B + r); target.absarc(l + r, B + r, r, Math.PI, Math.PI * 1.5, false);
  return target;
}
export const hole = (w, h, r, x, y) => rrect(w, h, r, x, y, /** @type {any} */ (new THREE.Path()));
export const round = (r, x, y) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, Math.PI * 2, true); return p; };

/** Flat part cut from sheet, lying in the local XY plane with its face at +Z (z from 0 to `depth`). Holes come with the shape. */
export function plate(b, shape, depth, s, { bevel = 0.0012, curve = 8, bevelSegments = 1, crease = 0.5 } = {}) {
  bevel = Math.min(bevel, depth * 0.49);
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments, curveSegments: curve });
  g.translate(0, 0, bevel);
  solid(b, g, s, { crease });
  g.dispose();
}

/** Any three.js geometry, with normals smoothed only across edges softer than `crease`, and metric box-mapped UVs. */
export function solid(b, geometry, s, { crease = 0.6 } = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, P = g.attributes.position, n = P.count, cos = Math.cos(crease);
  const F = new Float32Array(n), at = new Map(), key = (i) => (Math.imul(Math.round(P.getX(i) * 2e4), 73856093) ^ Math.imul(Math.round(P.getY(i) * 2e4), 19349663) ^ Math.imul(Math.round(P.getZ(i) * 2e4), 83492791)) | 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), keys = [];
  for (let i = 0; i < n; i += 3) {
    A.fromBufferAttribute(P, i); B.fromBufferAttribute(P, i + 1).sub(A); C.fromBufferAttribute(P, i + 2).sub(A); B.cross(C);
    const area = B.length(); if (area > 0) B.divideScalar(area);
    F[i] = B.x; F[i + 1] = B.y; F[i + 2] = B.z;
    for (let k = 0; k < 3; k++) { const q = key(i + k); keys.push(q); let l = at.get(q); if (!l) at.set(q, (l = [])); l.push(i, area); }
  }
  for (let i = 0; i < n; i += 3) {
    const fx = F[i], fy = F[i + 1], fz = F[i + 2], ids = [0, 0, 0], ax = Math.abs(fx), ay = Math.abs(fy), az = Math.abs(fz);
    for (let k = 0; k < 3; k++) {
      let nx = 0, ny = 0, nz = 0; const l = at.get(keys[i + k]);
      for (let q = 0; q < l.length; q += 2) { const t = l[q]; if (F[t] * fx + F[t + 1] * fy + F[t + 2] * fz > cos) { nx += F[t] * l[q + 1]; ny += F[t + 1] * l[q + 1]; nz += F[t + 2] * l[q + 1]; } }
      const x = P.getX(i + k), y = P.getY(i + k), z = P.getZ(i + k);
      ids[k] = b.v(x, y, z, nx || fx, ny || fy, nz || fz, ax > ay && ax > az ? z : x, ay > ax && ay > az ? z : y, s);
    }
    b.tri(ids[0], ids[1], ids[2]);
  }
}

/** Ball, or part of one squashed by a scale. */
export function ball(b, r, s, { seg = 14, rings = 9, sx = 1, sy = 1, sz = 1 } = {}) {
  b.at(place(0, 0, 0, 0, 0, 0, sx, sy, sz), () => {
    const prof = []; for (let i = 0; i <= rings; i++) { const a = -Math.PI / 2 + (Math.PI * i) / rings; prof.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r]); }
    lathe(b, prof, s, { seg, crease: 1.2 });
  });
}

/** Doughnut lying in the local XY plane, axis +Z. */
export function torus(b, R, r, s, { segU = 48, segV = 12, radiusAt = null, squash = 1 } = {}) {
  sheet(b, segU, segV, (u, v) => {
    const a = u * Math.PI * 2, q = v * Math.PI * 2, rr = radiusAt ? radiusAt(a, q) : r, d = R + Math.cos(q) * rr;
    return [Math.cos(a) * d, Math.sin(a) * d, Math.sin(q) * rr * squash];
  }, s, { closeU: true });
}

/** Little fixings. Local +Z points out of the surface they sit in. */
export function screw(b, r, s, { slot = true, hex = false, washer = 0 } = {}) {
  b.at(place(0, 0, 0, Math.PI / 2), () => {
    const h = washer ? 0.0014 : 0;
    if (washer) lathe(b, [[washer, 0], [washer * 0.95, h], [r * 0.8, h]], s, { seg: 10 });
    if (hex) lathe(b, [[r, h], [r, h + r * 0.66], [r * 0.84, h + r * 0.78], [0, h + r * 0.78]], s, { seg: 6, crease: 0.3 });
    else lathe(b, [[r, h], [r * 0.86, h + r * 0.42], [0, h + r * 0.58]], s, { seg: 8, crease: 1 });
    if (slot && !hex) for (const a of [0, 1]) b.at(place(0, h + r * 0.56, 0, 0, 0.5 + a * Math.PI / 2), () => box(b, r * 1.15, r * 0.12, r * 0.24, 0, shade(s, 0.12, { metal: 0, rough: 1 }), { cell: 1, skip: 'xXyzZ' }));
  });
}
