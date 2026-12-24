// A small modelling kit for the crew: points with skin weights, corners with texture coordinates, and
// triangles between them. Points are shared across texture seams so the shading stays smooth there.
import * as THREE from '../../../vendor/three.module.js';

/** Skin weights as a flat list: bone, weight, bone, weight (four pairs at most). @typedef {number[]} Skin */

export class MeshBuilder {
  constructor() {
    /** xyz per point @type {number[]} */
    this.p = [];
    /** @type {Skin[]} */
    this.skin = [];
    /** baked shading per point: how much open air it sees, 0..1 @type {number[]} */
    this.shade = [];
    /** per corner: point index @type {number[]} */
    this.cp = [];
    /** per corner: uv @type {number[]} */
    this.cuv = [];
    /** corner indices @type {number[]} */
    this.tri = [];
  }

  /** @param {Skin} skin @returns {number} point id */
  point(x, y, z, skin, shade = 1) {
    this.p.push(x, y, z);
    this.skin.push(skin);
    this.shade.push(shade);
    return this.skin.length - 1;
  }

  /** @returns {number} corner id */
  corner(point, u, v) {
    this.cp.push(point);
    this.cuv.push(u, v);
    return this.cp.length - 1;
  }

  face(a, b, c) {
    const { cp } = this;
    if (cp[a] === cp[b] || cp[b] === cp[c] || cp[c] === cp[a]) return;
    this.tri.push(a, b, c);
  }

  /** Corners in the order a-b-c-d around the quad, counter-clockwise seen from outside. */
  quad(a, b, c, d) {
    // split along the shorter diagonal: bends look rounder
    const { p, cp } = this;
    const d2 = (i, j) => { const m = cp[i] * 3, n = cp[j] * 3; return (p[m] - p[n]) ** 2 + (p[m + 1] - p[n + 1]) ** 2 + (p[m + 2] - p[n + 2]) ** 2; };
    if (d2(a, c) <= d2(b, d)) { this.face(a, b, c); this.face(a, c, d); } else { this.face(a, b, d); this.face(b, c, d); }
  }

  get triangles() { return this.tri.length / 3; }

  /** Smooth normals per point, weighted by corner angle so uneven triangles do not pull the shading about. */
  normals() {
    const { p, cp, tri } = this, n = new Float64Array(p.length);
    const e = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let t = 0; t < tri.length; t += 3) {
      const i = [cp[tri[t]] * 3, cp[tri[t + 1]] * 3, cp[tri[t + 2]] * 3];
      for (let k = 0; k < 3; k++) {
        const a = i[k], b = i[(k + 1) % 3];
        e[k * 3] = p[b] - p[a]; e[k * 3 + 1] = p[b + 1] - p[a + 1]; e[k * 3 + 2] = p[b + 2] - p[a + 2];
      }
      const nx = e[1] * e[5] - e[2] * e[4], ny = e[2] * e[3] - e[0] * e[5], nz = e[0] * e[4] - e[1] * e[3];
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-14) continue;
      for (let k = 0; k < 3; k++) {
        const q = ((k + 2) % 3) * 3, r = k * 3;
        const dot = -(e[r] * e[q] + e[r + 1] * e[q + 1] + e[r + 2] * e[q + 2]);
        const w = Math.atan2(l, dot) / l;
        n[i[k]] += nx * w; n[i[k] + 1] += ny * w; n[i[k] + 2] += nz * w;
      }
    }
    for (let k = 0; k < n.length; k += 3) {
      const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1;
      n[k] /= l; n[k + 1] /= l; n[k + 2] /= l;
    }
    return n;
  }

  /** Move every point along its own normal. @param {(i:number)=>number} amount metres */
  inflate(amount) {
    const n = this.normals();
    for (let i = 0; i < this.skin.length; i++) {
      const a = amount(i);
      this.p[i * 3] += n[i * 3] * a; this.p[i * 3 + 1] += n[i * 3 + 1] * a; this.p[i * 3 + 2] += n[i * 3 + 2] * a;
    }
  }

  /** Copies another builder in, optionally moved, mirrored in x and with its bones renumbered. */
  add(other, { mirror = false, bone = (b) => b, uv = (u, v) => [u, v], move = null } = {}) {
    const p0 = this.skin.length, c0 = this.cp.length, s = mirror ? -1 : 1;
    for (let i = 0; i < other.skin.length; i++) {
      let x = other.p[i * 3] * s, y = other.p[i * 3 + 1], z = other.p[i * 3 + 2];
      if (move) [x, y, z] = move(x, y, z);
      this.point(x, y, z, other.skin[i].map((v, k) => (k % 2 ? v : bone(v))), other.shade[i]);
    }
    for (let i = 0; i < other.cp.length; i++) { const [u, v] = uv(other.cuv[i * 2], other.cuv[i * 2 + 1]); this.corner(other.cp[i] + p0, u, v); }
    for (let t = 0; t < other.tri.length; t += 3) {
      const a = other.tri[t] + c0, b = other.tri[t + 1] + c0, c = other.tri[t + 2] + c0;
      if (mirror) this.tri.push(a, c, b); else this.tri.push(a, b, c);
    }
    return this;
  }

  /** @returns {THREE.BufferGeometry} */
  build() {
    const { p, cp, cuv, tri, skin, shade } = this, count = cp.length, n = this.normals();
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(cuv), sh = new Float32Array(count);
    const si = new Uint16Array(count * 4), sw = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const q = cp[i];
      for (let k = 0; k < 3; k++) { pos[i * 3 + k] = p[q * 3 + k]; nor[i * 3 + k] = n[q * 3 + k]; }
      sh[i] = shade[q];
      const s = skin[q];
      let sum = 0;
      for (let k = 0; k < s.length && k < 8; k += 2) sum += s[k + 1];
      for (let k = 0; k < s.length && k < 8; k += 2) { si[i * 4 + k / 2] = s[k]; sw[i * 4 + k / 2] = s[k + 1] / (sum || 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('shade', new THREE.BufferAttribute(sh, 1));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(tri) : new Uint16Array(tri), 1));
    return g;
  }
}

// ---------------------------------------------------------------- rounded solids, as distance functions
// Hands and helmets are modelled as a few soft shapes melted together; the vertices are then pulled onto that skin.

/** @typedef {(x:number,y:number,z:number)=>number} Sdf */

/** Smooth union: `k` is how wide the join is, metres. */
export const melt = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** A limb: capsule from a to b with a different radius at each end. @returns {Sdf} */
export function limb(a, b, ra, rb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], ll = dx * dx + dy * dy + dz * dz || 1e-9;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    let t = (px * dx + py * dy + pz * dz) / ll; t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
  };
}

/** @returns {Sdf} roughly a distance: good enough to walk along */
export function ellipsoid(c, r) {
  return (x, y, z) => {
    const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
    const k0 = Math.hypot(px, py, pz), k1 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
    return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
  };
}

/** Pull a point onto the surface of a solid. @param {Sdf} f @param {number[]} q changed in place */
export function settle(f, q, steps = 6) {
  const e = 0.0005;
  for (let i = 0; i < steps; i++) {
    const x = q[0], y = q[1], z = q[2], d = f(x, y, z);
    if (d < 2e-5 && d > -2e-5) break;
    // slope from the four corners of a tetrahedron: two fewer looks than along the axes
    const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), g = f(x + e, y + e, z + e);
    const gx = a - b - c + g, gy = -a - b + c + g, gz = -a + b - c + g, l = (d * 0.92) / (Math.hypot(gx, gy, gz) || 1);
    q[0] = x - gx * l; q[1] = y - gy * l; q[2] = z - gz * l;
  }
  return q;
}

/** Drop a point onto a solid along a direction, starting well outside it. */
export function fallOnto(f, q, dx, dy, dz, from = 0.05) {
  q[0] -= dx * from; q[1] -= dy * from; q[2] -= dz * from;
  for (let i = 0, gone = 0; i < 40 && gone < from * 2; i++) {
    const d = f(q[0], q[1], q[2]);
    if (d < 2e-5) break;
    q[0] += dx * d; q[1] += dy * d; q[2] += dz * d; gone += d;
  }
  return q;
}
