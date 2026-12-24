// The car seen from outside: a tired, cheerful, invented 1980s hatchback with rally bits bolted on.
// Everything is generated: shapes from a few curves, paint and stickers on canvases.
//
// The file has four parts
//   1. Kit          a small mesh builder (also used by tablet.js)
//   2. paintText    lettering drawn as strokes, because there is no font file we can count on
//   3. shapes       the curves that make this particular car
//   4. createCarBody
import * as THREE from '../../vendor/three.module.js';
import { CAR, CABIN } from '../core/layout.js';
import { fromTheRoad } from '../core/glass.js';
import { LOOK } from './look.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ================================================================ 1. mesh builder

/** Evenly spaced numbers from a to b, both included. */
export const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/**
 * A growing triangle mesh that carries a colour and a finish on every vertex, so a hundred small parts of
 * different stuff end up in one draw call.
 * finish = roughness, metalness, dirt (how well mud sticks, 0..1), lamp (which light circuit it glows on, 0 = none)
 */
export class Kit {
  constructor() {
    /** @type {number[]} */ this.pos = [];
    /** @type {number[]} */ this.nor = [];
    /** @type {number[]} */ this.col = [];
    /** @type {number[]} */ this.fin = [];
    /** @type {number[]} */ this.uvs = [];
    /** @type {number[]} */ this.tri = [];
    this.at = new THREE.Matrix4();
    this.atN = new THREE.Matrix3();
    this.mirrored = false;
    this.paint(0x808080);
  }

  get count() { return this.tri.length / 3; }

  /** Colour (sRGB hex) and finish of everything added from now on. */
  paint(hex, rough = 0.6, metal = 0, dirt = 1, lamp = 0) {
    _c.set(hex);
    this.ink = [_c.r, _c.g, _c.b];
    this.stuff = [rough, metal, dirt, lamp];
    return this;
  }

  /** Run `build` with its origin moved (metres), turned (radians, applied z, then x, then y) and scaled. sx = -1 mirrors left to right. */
  place([x, y, z], [rx, ry, rz], build, scale = [1, 1, 1]) {
    const before = this.at.clone();
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _v2.set(scale[0], scale[1], scale[2]));
    this._frame(before.clone().multiply(_m));
    build(this);
    this._frame(before);
    return this;
  }
  _frame(m) { this.at.copy(m); this.atN.getNormalMatrix(m); this.mirrored = m.determinant() < 0; }

  vert(x, y, z, nx, ny, nz, u = 0, v = 0) {
    _v.set(x, y, z).applyMatrix4(this.at);
    _n.set(nx, ny, nz).applyMatrix3(this.atN).normalize();
    this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z);
    this.col.push(this.ink[0], this.ink[1], this.ink[2]);
    this.fin.push(this.stuff[0], this.stuff[1], this.stuff[2], this.stuff[3]);
    this.uvs.push(u, v);
    return this.pos.length / 3 - 1;
  }
  face(a, b, c) { if (this.mirrored) this.tri.push(a, c, b); else this.tri.push(a, b, c); }
  /** Corners anticlockwise as seen from the front. */
  quad(a, b, c, d) { this.face(a, b, c); this.face(a, c, d); }

  /**
   * A curved sheet: `shape(u, v)` returns [x, y, z]. Its front is the side from which u runs right and v runs up.
   * Normals come from the slope of the shape itself, so neighbouring sheets shade as one surface.
   * @param {number[]} us @param {number[]} vs @param {(u:number, v:number) => number[]} shape
   * @param {{uv?: (u:number, v:number) => number[], eps?: number, tint?: (u:number, v:number) => number[]}} [o]
   */
  sheet(us, vs, shape, { uv, eps = 1e-3, tint } = {}) {
    const row = us.length, base = this.pos.length / 3, ink = this.ink;
    const u0 = Math.min(us[0], us[row - 1]), u1 = Math.max(us[0], us[row - 1]);
    const v0 = Math.min(vs[0], vs[vs.length - 1]), v1 = Math.max(vs[0], vs[vs.length - 1]);
    for (const v of vs) {
      for (const u of us) {
        const p = shape(u, v);
        // Slopes are measured a little inside the sheet: at a pinched edge the slope along the edge is zero.
        const uc = clamp(u, u0 + eps * 2, u1 - eps * 2), vc = clamp(v, v0 + eps * 2, v1 - eps * 2);
        const a = shape(uc - eps, vc), b = shape(uc + eps, vc), c = shape(uc, vc - eps), d = shape(uc, vc + eps);
        const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = d[0] - c[0], by = d[1] - c[1], bz = d[2] - c[2];
        if (tint) this.ink = tint(u, v);
        const t = uv ? uv(u, v) : _zero;
        this.vert(p[0], p[1], p[2], ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, t[0], t[1]);
      }
    }
    this.ink = ink;
    const flipU = us[row - 1] < us[0], flipV = vs[vs.length - 1] < vs[0], flip = flipU !== flipV;
    for (let j = 0; j + 1 < vs.length; j++) {
      for (let i = 0; i + 1 < row; i++) {
        const a = base + j * row + i;
        if (flip) this.quad(a, a + row, a + row + 1, a + 1); else this.quad(a, a + 1, a + row + 1, a + row);
      }
    }
    return this;
  }

  /** Box centred on the origin. `r` softens its edges (108 triangles instead of 12). */
  box(w, h, d, r = 0) {
    const H = [w / 2, h / 2, d / 2];
    const line = r > 0 ? [-1, -0.5, 0.5, 1] : [-1, 1];
    for (let axis = 0; axis < 3; axis++) {
      for (const side of [1, -1]) {
        const a = (axis + 1) % 3, b = (axis + 2) % 3, base = this.pos.length / 3, row = line.length;
        for (const v of line) for (const u of line) {
          const dir = [0, 0, 0];
          dir[axis] = side;
          if (r > 0) { dir[a] = Math.abs(u) === 1 ? u : 0; dir[b] = Math.abs(v) === 1 ? v : 0; }
          const l = Math.hypot(dir[0], dir[1], dir[2]);
          const p = [0, 0, 0];
          p[axis] = side * (H[axis] - r) + (dir[axis] / l) * r;
          p[a] = Math.sign(u) * (H[a] - r) + (dir[a] / l) * r;
          p[b] = Math.sign(v) * (H[b] - r) + (dir[b] / l) * r;
          this.vert(p[0], p[1], p[2], dir[0], dir[1], dir[2]);
        }
        for (let j = 0; j + 1 < row; j++) for (let i = 0; i + 1 < row; i++) {
          const k = base + j * row + i;
          if (side > 0) this.quad(k, k + 1, k + row + 1, k + row); else this.quad(k, k + row, k + row + 1, k + 1);
        }
      }
    }
    return this;
  }

  /**
   * Turned part around the Y axis. profile: [radius, y] pairs, from the bottom, outside on the right.
   * Bends sharper than `crease` radians stay crisp.
   */
  lathe(profile, seg = 16, { crease = 0.7, from = 0, to = TAU } = {}) {
    const slope = [];
    for (let k = 0; k + 1 < profile.length; k++) {
      const dr = profile[k + 1][0] - profile[k][0], dy = profile[k + 1][1] - profile[k][1], l = Math.hypot(dr, dy) || 1;
      slope.push([dy / l, -dr / l]);
    }
    const blend = (k, j) => {
      const a = slope[k], b = slope[j];
      if (!b || a[0] * b[0] + a[1] * b[1] < Math.cos(crease)) return a;
      return [a[0] + b[0], a[1] + b[1]];
    };
    for (let k = 0; k + 1 < profile.length; k++) {
      const lo = blend(k, k - 1), hi = blend(k, k + 1), base = this.pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = from + ((to - from) * i) / seg, s = Math.sin(a), c = Math.cos(a);
        this.vert(profile[k][0] * s, profile[k][1], profile[k][0] * c, lo[0] * s, lo[1], lo[0] * c, i / seg, k);
        this.vert(profile[k + 1][0] * s, profile[k + 1][1], profile[k + 1][0] * c, hi[0] * s, hi[1], hi[0] * c, i / seg, k + 1);
      }
      for (let i = 0; i < seg; i++) {
        const a = base + i * 2;
        if (profile[k][0] > 1e-6) this.face(a, a + 2, a + 1);
        if (profile[k + 1][0] > 1e-6) this.face(a + 1, a + 2, a + 3);
      }
    }
    return this;
  }
  /** Closed cylinder standing on the origin along +Y. */
  rod(r, h, seg = 10, r2 = r) { return this.lathe([[0, 0], [r, 0], [r2, h], [0, h]], seg); }

  /** Bent pipe through the points. */
  pipe(points, r, seg = 6, closed = false) {
    const P = points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), n = P.length;
    const dir = P.map((p, i) => {
      const a = P[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      return b.clone().sub(a).normalize();
    });
    const side = new THREE.Vector3(Math.abs(dir[0].y) > 0.9 ? 1 : 0, Math.abs(dir[0].y) > 0.9 ? 0 : 1, 0);
    const base = this.pos.length / 3, up = new THREE.Vector3(), rows = closed ? n + 1 : n;
    for (let k = 0; k < rows; k++) {
      const i = k % n;
      side.addScaledVector(dir[i], -side.dot(dir[i])).normalize();       // carry the frame along without twisting it
      up.crossVectors(dir[i], side);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * TAU, c = Math.cos(a), s = Math.sin(a);
        const nx = side.x * c + up.x * s, ny = side.y * c + up.y * s, nz = side.z * c + up.z * s;
        this.vert(P[i].x + nx * r, P[i].y + ny * r, P[i].z + nz * r, nx, ny, nz, j / seg, k);
      }
    }
    for (let k = 0; k + 1 < rows; k++) for (let j = 0; j < seg; j++) {
      const a = base + k * (seg + 1) + j;
      this.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
    return this;
  }

  /** Flat plate cut to an outline ([x, y] pairs, anticlockwise), facing +Z. */
  plate(outline) {
    const base = this.pos.length / 3;
    for (const p of outline) this.vert(p[0], p[1], 0, 0, 0, 1);
    for (const f of THREE.ShapeUtils.triangulateShape(outline.map((p) => new THREE.Vector2(p[0], p[1])), [])) this.face(base + f[0], base + f[1], base + f[2]);
    return this;
  }

  /**
   * Trim the triangles added since `from`: keep only where inside(x, y, z) < 0. Cuts run exactly along the zero line,
   * so window and wheel arch edges are smooth whatever the grid underneath.
   * @param {number} from a value of `count` noted earlier @param {(x:number, y:number, z:number) => number} inside
   */
  trim(from, inside) {
    const old = this.tri.splice(from * 3), val = new Map(), cut = new Map(), mid = new Map(), P = this.pos;
    const f = (i) => {
      let v = val.get(i);
      if (v === undefined) { v = inside(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); val.set(i, v); }
      return v;
    };
    const between = (a, b, t) => {
      for (const [arr, size] of /** @type {[number[], number][]} */ ([[this.pos, 3], [this.nor, 3], [this.col, 3], [this.fin, 4], [this.uvs, 2]])) {
        for (let k = 0; k < size; k++) arr.push(mix(arr[a * size + k], arr[b * size + k], t));
      }
      return this.pos.length / 3 - 1;
    };
    const cached = (map, key, make) => { let v = map.get(key); if (v === undefined) { v = make(); map.set(key, v); } return v; };
    /** where the outline crosses the edge from a (inside) to b (outside) */
    const cross = (a, b) => cached(cut, a * 2 ** 26 + b, () => {
      let lo = 0, hi = 1, fa = f(a), fb = f(b), t = 0;
      for (let k = 0; k < 4; k++) {
        t = lo + ((hi - lo) * fa) / (fa - fb);
        const v = inside(mix(P[a * 3], P[b * 3], t), mix(P[a * 3 + 1], P[b * 3 + 1], t), mix(P[a * 3 + 2], P[b * 3 + 2], t));
        if (Math.abs(v) < 1e-5) break;
        if (v < 0) { lo = t; fa = v; } else { hi = t; fb = v; }
      }
      return between(a, b, t);
    });
    const half = (a, b) => cached(mid, Math.min(a, b) * 2 ** 26 + Math.max(a, b), () => between(a, b, 0.5));
    const middle = (...v) => inside(v.reduce((s, i) => s + P[i * 3], 0) / v.length, v.reduce((s, i) => s + P[i * 3 + 1], 0) / v.length, v.reduce((s, i) => s + P[i * 3 + 2], 0) / v.length);
    const clip = (a, b, c, depth) => {
      const t = [a, b, c], out = [], ends = [];
      for (let k = 0; k < 3; k++) {
        const p = t[k], q = t[(k + 1) % 3], ip = f(p) < 0, iq = f(q) < 0;
        if (ip) out.push(p);
        if (ip !== iq) { const x = ip ? cross(p, q) : cross(q, p); out.push(x); ends.push(x); }
      }
      // A straight cut is wrong where the outline turns a corner inside this triangle: quarter it and try again.
      const wrong = ends.length ? Math.abs(middle(ends[0], ends[1])) > 0.0012 : middle(a, b, c) < 0 !== f(a) < 0;
      if (wrong && depth < 4) {
        const ab = half(a, b), bc = half(b, c), ca = half(c, a);
        clip(a, ab, ca, depth + 1); clip(ab, b, bc, depth + 1); clip(ca, bc, c, depth + 1); clip(ab, bc, ca, depth + 1);
        return;
      }
      if (out.length >= 3) this.tri.push(out[0], out[1], out[2]);
      if (out.length === 4) this.tri.push(out[0], out[2], out[3]);
    };
    for (let i = 0; i < old.length; i += 3) clip(old[i], old[i + 1], old[i + 2], 0);
    return this;
  }

  /**
   * Flat-projected texture coordinates. Each triangle picks the projection it faces most ('side' | 'top' | 'front' | 'rear'),
   * and vertices are split where two projections meet.
   * @param {(way: string, x: number, y: number, z: number) => number[]} map
   * @param {[number, number, string][]} [fixed] ranges of triangles [from, to, way] whose projection is decided for them
   */
  project(map, fixed = []) {
    const { pos, nor, tri } = this, seen = new Map();
    for (let i = 0; i < tri.length; i += 3) {
      let nx = 0, ny = 0, nz = 0;
      for (let k = 0; k < 3; k++) { const a = tri[i + k] * 3; nx += nor[a]; ny += nor[a + 1]; nz += nor[a + 2]; }
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      const own = fixed.find((r) => i / 3 >= r[0] && i / 3 < r[1]);
      const way = own ? own[2] : ay > ax && ay > az ? 'top' : ax >= az ? 'side' : nz < 0 ? 'front' : 'rear';
      for (let k = 0; k < 3; k++) {
        const a = tri[i + k], key = way + a;
        let b = seen.get(key);
        if (b === undefined) {
          b = pos.length / 3;
          for (const [arr, size] of /** @type {[number[], number][]} */ ([[this.pos, 3], [this.nor, 3], [this.col, 3], [this.fin, 4]])) for (let j = 0; j < size; j++) arr.push(arr[a * size + j]);
          const t = map(way, pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]);
          this.uvs.push(t[0], t[1]);
          seen.set(key, b);
        }
        tri[i + k] = b;
      }
    }
    return this;
  }

  /** @returns {THREE.BufferGeometry} only the vertices still in use */
  geometry() {
    const map = new Map(), order = [], index = [];
    for (const i of this.tri) {
      let k = map.get(i);
      if (k === undefined) { k = order.length; map.set(i, k); order.push(i); }
      index.push(k);
    }
    const pick = (src, size) => {
      const out = new Float32Array(order.length * size);
      order.forEach((i, k) => { for (let j = 0; j < size; j++) out[k * size + j] = src[i * size + j]; });
      return new THREE.BufferAttribute(out, size);
    };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', pick(this.pos, 3)); g.setAttribute('normal', pick(this.nor, 3));
    g.setAttribute('color', pick(this.col, 3)); g.setAttribute('finish', pick(this.fin, 4)); g.setAttribute('uv', pick(this.uvs, 2));
    g.setIndex(index);
    return g;
  }
}
const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _n = new THREE.Vector3(), _zero = [0, 0];

/** Points of a rounded rectangle, anticlockwise from the right-hand side. */
export function roundRect(w, h, r, seg = 4) {
  const out = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= seg; i++) {
      const a = (a0 + i / seg) * (Math.PI / 2);
      out.push([sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r]);
    }
  }
  return out;
}

/**
 * Standard material that takes roughness, metalness and lamp circuit from the Kit's vertices.
 * @param {Record<string, any>} [params]
 * @param {{ lamps?: {value: THREE.Vector4}, extend?: (shader: any) => void, key?: string }} [o] lamps: brightness of circuits 1..4
 */
export function kitMaterial(params = {}, { lamps, extend, key = 'kit' } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...params });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLamps = lamps || { value: new THREE.Vector4(1, 1, 1, 1) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 finish;\nvarying vec4 vFinish;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vFinish;\nuniform vec4 uLamps;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
      .replace('#include <emissivemap_fragment>', `
        float circuit = floor(vFinish.w + 0.5);
        if (circuit > 0.5) totalEmissiveRadiance += diffuseColor.rgb * (circuit < 1.5 ? uLamps.x : circuit < 2.5 ? uLamps.y : circuit < 3.5 ? uLamps.z : uLamps.w);`);
    if (extend) extend(sh);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// ================================================================ 2. lettering

// Each glyph: [width, strokes as an SVG path]. Capitals are 7 units tall, y runs down from the top.
/** @type {Record<string, [number, string]>} */
const GLYPHS = {
  A: [4, 'M0 7L1.7 0H2.3L4 7M.7 4.7H3.3'],
  B: [4, 'M0 0H2.4Q3.8 0 3.8 1.7Q3.8 3.4 2.4 3.4H0M2.4 3.4Q4 3.4 4 5.2Q4 7 2.4 7H0V0'],
  C: [4, 'M4 1.8Q4 0 2.3 0H1.7Q0 0 0 1.8V5.2Q0 7 1.7 7H2.3Q4 7 4 5.2'],
  D: [4, 'M0 0H2Q4 0 4 2.2V4.8Q4 7 2 7H0V0'],
  E: [3.7, 'M3.7 0H0V7H3.7M0 3.5H3.1'],
  F: [3.6, 'M3.6 0H0V7M0 3.6H3'],
  G: [4, 'M4 1.8Q4 0 2.3 0H1.7Q0 0 0 1.8V5.2Q0 7 1.7 7H2.3Q4 7 4 5.2V3.8H2.4'],
  H: [4, 'M0 0V7M4 0V7M0 3.5H4'],
  I: [0.01, 'M0 0V7'],
  J: [3.4, 'M3.4 0V5.2Q3.4 7 1.7 7Q0 7 0 5.2'],
  K: [4, 'M0 0V7M3.8 0L.2 4M1.5 2.7L4 7'],
  L: [3.5, 'M0 0V7H3.5'],
  M: [5, 'M0 7V0L2.5 4.4L5 0V7'],
  N: [4, 'M0 7V0L4 7V0'],
  O: [4, 'M1.8 0H2.2Q4 0 4 1.9V5.1Q4 7 2.2 7H1.8Q0 7 0 5.1V1.9Q0 0 1.8 0Z'],
  P: [3.9, 'M0 7V0H2.3Q3.9 0 3.9 2Q3.9 4 2.3 4H0'],
  Q: [4, 'M1.8 0H2.2Q4 0 4 1.9V5.1Q4 7 2.2 7H1.8Q0 7 0 5.1V1.9Q0 0 1.8 0ZM2.5 5L4.2 7.5'],
  R: [4, 'M0 7V0H2.3Q3.9 0 3.9 2Q3.9 4 2.3 4H0M2.1 4L4 7'],
  S: [4, 'M3.9 1.7Q3.9 0 2.2 0H1.7Q.1 0 .1 1.7Q.1 3.2 2 3.45Q4 3.7 4 5.3Q4 7 2.3 7H1.8Q0 7 0 5.3'],
  T: [4, 'M0 0H4M2 0V7'],
  U: [4, 'M0 0V5.2Q0 7 1.7 7H2.3Q4 7 4 5.2V0'],
  V: [4, 'M0 0L2 7L4 0'],
  W: [5.6, 'M0 0L1.4 7L2.8 1.8L4.2 7L5.6 0'],
  X: [4, 'M0 0L4 7M4 0L0 7'],
  Y: [4, 'M0 0L2 3.7L4 0M2 3.7V7'],
  Z: [4, 'M0 0H4L0 7H4'],
  0: [4, 'M1.8 0H2.2Q4 0 4 1.9V5.1Q4 7 2.2 7H1.8Q0 7 0 5.1V1.9Q0 0 1.8 0Z'],
  1: [1.7, 'M0 1.3L1.7 0V7'],
  2: [4, 'M0 1.9Q0 0 1.8 0H2.2Q4 0 4 1.9Q4 3.1 3 4L0 7H4'],
  3: [4, 'M0 1.6Q.1 0 1.9 0Q3.8 0 3.8 1.7Q3.8 3.4 2.1 3.4H1.3M2.1 3.4Q4 3.4 4 5.2Q4 7 1.9 7Q.1 7 0 5.4'],
  4: [4, 'M3 7V0L0 4.9H4'],
  5: [4, 'M3.7 0H.4L.2 3.1Q1 2.6 2 2.6Q4 2.6 4 4.8Q4 7 1.9 7Q.2 7 0 5.5'],
  6: [4, 'M3.7 1.3Q3.4 0 2.1 0Q0 0 0 2.4V4.9Q0 7 2 7Q4 7 4 4.9Q4 2.9 2 2.9Q0 2.9 0 4.9'],
  7: [4, 'M0 0H4L1.5 7'],
  8: [4, 'M2 0Q3.8 0 3.8 1.7Q3.8 3.3 2 3.3Q.2 3.3 .2 1.7Q.2 0 2 0ZM2 3.3Q4 3.3 4 5.15Q4 7 2 7Q0 7 0 5.15Q0 3.3 2 3.3Z'],
  9: [4, 'M.3 5.7Q.6 7 1.9 7Q4 7 4 4.6V2.1Q4 0 2 0Q0 0 0 2.1Q0 4.1 2 4.1Q4 4.1 4 2.1'],
  '.': [0.01, 'M0 6.75V7'], ',': [0.3, 'M.3 6.7L0 7.9'], '!': [0.01, 'M0 0V4.5M0 6.75V7'], ':': [0.01, 'M0 2V2.25M0 5.75V6'],
  '?': [3.8, 'M0 1.7Q0 0 1.8 0Q3.8 0 3.8 1.8Q3.8 3 2.6 3.6Q1.9 4 1.9 4.9M1.9 6.75V7'],
  '-': [2.2, 'M0 3.7H2.2'], "'": [0.01, 'M0 0V1.7'], '/': [2.8, 'M0 7.3L2.8 -.3'], '+': [3, 'M0 3.7H3M1.5 2.2V5.2'],
  '&': [4.2, 'M4.2 7L.9 2.5Q.2 0 1.9 0Q3.4 0 3.2 1.4Q3 2.6 1.3 3.3Q0 4 0 5.3Q0 7 1.8 7Q3.7 7 4.1 4.2'],
  '*': [2.4, 'M1.2 .2V2.8M.1 .9L2.3 2.1M2.3 .9L.1 2.1'], ' ': [2, ''],
};
/** @type {Map<string, Path2D>} */
const glyphPaths = new Map();

/**
 * Draw a line of capitals on a canvas. (x, y) is the middle of their height at the left, centre or right of the text.
 * One skeleton, many typefaces: weight, stretch and slant do the rest. Uses the context's strokeStyle unless `ink` is given.
 * @param {CanvasRenderingContext2D} g
 * @param {string} text
 * @param {number} x @param {number} y
 * @param {number} size height of a capital in pixels
 * @param {{weight?: number, stretch?: number, track?: number, slant?: number, align?: 'left'|'center'|'right', square?: boolean, ink?: string, fit?: number, wobble?: number}} [o]
 *   weight and track are in sevenths of the height. fit = widest allowed, shrinks the text. wobble = hand-writing
 * @returns {number} width drawn
 */
export function paintText(g, text, x, y, size, { weight = 1, stretch = 1, track = 0.9, slant = 0, align = 'left', square = false, ink, fit = 0, wobble = 0 } = {}) {
  const chars = [...text.toUpperCase()].map((c) => GLYPHS[c] || GLYPHS['?']);
  const gap = weight + track;
  let units = -gap;
  for (const c of chars) units += c[0] * stretch + gap;
  units += weight;                                                        // strokes stick out by half their width at both ends
  let k = size / (7 + weight);
  if (fit && units * k > fit) k = fit / units;
  g.save();
  g.translate(x - (align === 'center' ? 0.5 : align === 'right' ? 1 : 0) * units * k, y);
  g.scale(k, k);
  g.transform(1, 0, -slant, 1, 0, 0);
  g.translate(weight / 2, -3.5);
  g.lineWidth = weight;
  g.lineCap = square ? 'butt' : 'round';
  g.lineJoin = square ? 'miter' : 'round';
  g.miterLimit = 3;
  if (ink) g.strokeStyle = ink;
  chars.forEach((c, i) => {
    const d = c[1];
    if (d) {
      let p = glyphPaths.get(d);
      if (!p) { p = new Path2D(d); glyphPaths.set(d, p); }
      g.save();
      if (wobble) { g.translate(0, Math.sin(i * 7.3 + chars.length) * wobble); g.rotate(Math.sin(i * 4.1 + 1) * wobble * 0.09); }
      g.scale(stretch, 1);
      g.stroke(p);
      g.restore();
    }
    g.translate(c[0] * stretch + gap, 0);
  });
  g.restore();
  return units * k;
}

// ================================================================ 3. shapes
// Body frame: metres, -Z forward, +X right, ground at y = 0. Only the right half is described; the left is its mirror image.

/** Smooth curve through [x, y] points. */
function curve(...pts) {
  const n = pts.length;
  const slope = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > pts[i + 1][0]) i++;
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = x1 - x0, t = clamp((x - x0) / h, 0, 1), u = 1 - t;
    return u * u * (1 + 2 * t) * y0 + t * t * (3 - 2 * t) * y1 + h * t * u * (u * slope[i] - t * slope[i + 1]);
  };
}

const CREASE = 0.545;                             // the one sharp line along the flanks
const FLANK = curve([-1.93, 0.752], [-1.6, 0.778], [-1, 0.796], [0, 0.802], [1, 0.8], [1.6, 0.785], [1.93, 0.76]);
const TUCK = curve([0.17, 0.06], [0.21, 0.028], [0.27, 0.012], [0.38, 0.003], [CREASE, 0]);
const LEAN = curve([CREASE, 0], [0.7, 0.01], [0.93, 0.04]);
const NOSE = curve([0.17, -1.8], [0.3, -1.855], [0.55, -1.872], [0.76, -1.846]);
const TAIL = curve([0.17, 1.76], [0.3, 1.805], [0.55, 1.815], [0.62, 1.812], [0.93, 1.705]);
const RIM = curve([-1.93, 0.748], [-1.8, 0.778], [-1.5, 0.815], [-1.15, 0.85], [-0.85, 0.885], [-0.5, 0.9], [0.2, 0.913], [1.2, 0.925], [1.75, 0.93]);

/** Everything below the windows. */
const HULL = {
  half: (z, y) => FLANK(z) - (y <= CREASE ? TUCK(y) : LEAN(y) + 0.007 * ramp(CREASE, CREASE + 0.012, y)),
  nose: (x, y) => NOSE(y) + 0.055 * (x / 0.76) ** 2,
  tail: (x, y) => TAIL(y) - 0.03 * (x / 0.76) ** 2,
  // bonnet: gently domed, with a flat raised middle
  lid: (x, z) => RIM(z) + ramp(-0.8, -1, z) * (0.026 * (1 - Math.min(1, (x / 0.74) ** 2)) + 0.011 * ramp(0.4, 0.36, Math.abs(x)) * ramp(-1.8, -1.45, z)),
  rise: (v, top) => (v < 0.5 ? mix(0.185, CREASE, v * 2) : mix(CREASE, top, v * 2 - 1)),
  r: 0.042, rNose: 0.1, rTail: 0.1, level: 0.8, spine: [-1.4, 1.3],
};
const BELT = curve([-0.9, 0.722], [-0.5, 0.738], [0.5, 0.742], [1.2, 0.73], [1.65, 0.7]);
const EAVES = curve([-0.9, 0.585], [-0.3, 0.598], [0.4, 0.606], [1.2, 0.592], [1.65, 0.57]);
/** Pillars and roof. The windscreen follows CABIN's glass, 3 cm further out. */
const CABINET = {
  half: (z, y) => { const t = (y - 0.9) / 0.4; return mix(BELT(z), EAVES(z), t) + 0.01 * Math.sin(Math.PI * clamp(t, 0, 1)); },
  nose: (x, y) => -0.875 + (y - 0.9) * 1.33 + 0.07 * (x / 0.66) ** 2,
  tail: (x, y) => 1.64 - (y - 0.92) * 0.8 - 0.035 * (x / 0.66) ** 2,
  lid: (x, z) => 1.343 - 0.018 * ((z - 0.45) / 0.85) ** 2 + 0.04 * (1 - Math.min(1, (x / 0.56) ** 2)),
  rise: (v, top) => mix(0.885, top, v),
  r: 0.045, rNose: 0.06, rTail: 0.08, level: 1.28, spine: [0.1, 0.9],
};

/**
 * One unbroken skin over half a body. t runs round the plan outline: 0 middle of the nose, 1..2 front corner, 2..3 flank,
 * 3..4 rear corner, 5 middle of the tail. v climbs the wall (0..1), rolls over the shoulder (1..2) and closes in to the centre line (2..3).
 */
function skin(S) {
  const outline = (t, y) => {
    const a = S.rNose, b = S.rTail;
    let zf = S.nose(0, y) + a, zr = S.tail(0, y) - b, xf = 0, xr = 0;
    for (let k = 0; k < 3; k++) { xf = S.half(zf, y) - a; zf = S.nose(xf, y) + a; xr = S.half(zr, y) - b; zr = S.tail(xr, y) - b; }
    if (t < 1) { const x = xf * t; return [x, S.nose(x, y), 0, -1]; }
    if (t < 2) { const c = (t - 1) * TAU / 4; return [xf + a * Math.sin(c), zf - a * Math.cos(c), Math.sin(c), -Math.cos(c)]; }
    if (t < 3) { const z = mix(zf, zr, t - 2); return [S.half(z, y), z, 1, 0]; }
    if (t < 4) { const c = (t - 3) * TAU / 4; return [xr + b * Math.cos(c), zr + b * Math.sin(c), Math.cos(c), Math.sin(c)]; }
    const x = xr * (5 - t);
    return [x, S.tail(x, y), 0, 1];
  };
  const point = (t, v) => {
    const ref = outline(t, S.level), top = S.lid(ref[0] - ref[2] * S.r, ref[1] - ref[3] * S.r) - S.r;
    if (v <= 1) { const y = S.rise(v, top), o = outline(t, y); return [o[0], y, o[1]]; }
    const o = outline(t, top), c = (Math.min(v - 1, 1) * TAU) / 4, d = S.r * (1 - Math.cos(c));
    const x = o[0] - o[2] * d, z = o[1] - o[3] * d;
    if (v <= 2) return [x, top + S.r * Math.sin(c), z];
    const q = v - 2, xs = mix(x, 0, q), zs = mix(z, clamp(z, S.spine[0], S.spine[1]), q);
    return [xs, S.lid(xs, zs), zs];
  };
  return { outline, point };
}
const hull = skin(HULL), cabinet = skin(CABINET);

/** x of the right-hand side at (z, y), whichever skin is there. */
function flankX(z, y) {
  const top = RIM(z) - HULL.r;
  if (y <= top) return HULL.half(z, y);
  if (y <= top + HULL.r) return HULL.half(z, top) - HULL.r * (1 - Math.sqrt(Math.max(0, 1 - ((y - top) / HULL.r) ** 2)));
  return CABINET.half(z, y);
}

/** A convex outline with rounded corners: signed distance to it, and a walk round it. */
function pane(pts, r) {
  let area = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
  if (area < 0) pts = [...pts].reverse();
  const n = pts.length;
  const N = pts.map((p, i) => { const q = pts[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });    // outward
  const core = pts.map((p, i) => { const a = N[(i + n - 1) % n], b = N[i], k = r / (1 + a[0] * b[0] + a[1] * b[1]); return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k]; });
  return {
    /** below 0 inside */
    sd(a, b) {
      let d = Infinity, inside = true;
      for (let i = 0; i < n; i++) {
        const p = core[i], q = core[(i + 1) % n], ex = q[0] - p[0], ey = q[1] - p[1], wx = a - p[0], wy = b - p[1];
        const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1);
        d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
        if (wx * N[i][0] + wy * N[i][1] > 0) inside = false;
      }
      return (inside ? -d : d) - r;
    },
    /** points [a, b, outward a, outward b], anticlockwise, no further apart than `step` on the straights */
    walk(step = 0.2, arc = 4) {
      const out = [];
      for (let i = 0; i < n; i++) {
        const c = core[i], a = N[(i + n - 1) % n], b = N[i], a0 = Math.atan2(a[1], a[0]);
        let turn = Math.atan2(b[1], b[0]) - a0; if (turn < 0) turn += TAU;
        for (let k = 0; k <= arc; k++) { const g = a0 + (turn * k) / arc; out.push([c[0] + Math.cos(g) * r, c[1] + Math.sin(g) * r, Math.cos(g), Math.sin(g)]); }
        const d = core[(i + 1) % n], len = Math.hypot(d[0] - c[0], d[1] - c[1]), m = Math.ceil(len / step);
        for (let k = 1; k < m; k++) out.push([mix(c[0], d[0], k / m) + b[0] * r, mix(c[1], d[1], k / m) + b[1] * r, b[0], b[1]]);
      }
      return out;
    },
  };
}
/** Run a strip round a pane. profile: [outward, height] pairs; put(a, b, height) places a point on the body. */
function strip(kit, walk, profile, put, flip = false) {
  const n = walk.length;
  kit.sheet(steps(0, n, n), steps(0, profile.length - 1, profile.length - 1), (u, v) => {
    if (flip) u = n - u;
    const f = ((u % n) + n) % n, i = Math.floor(f), t = f - i, a = walk[i], b = walk[(i + 1) % n];
    const j = Math.min(profile.length - 2, Math.floor(v)), s = v - j;
    const out = mix(profile[j][0], profile[j + 1][0], s), high = mix(profile[j][1], profile[j + 1][1], s);
    return put(mix(a[0], b[0], t) + mix(a[2], b[2], t) * out, mix(a[1], b[1], t) + mix(a[3], b[3], t) * out, high);
  });
}

const DOOR = pane([[-0.62, 0.265], [0.475, 0.265], [0.475, 1.3], [-0.2, 1.295], [-0.62, 0.99]], 0.028);
const WINDOW = pane([[-0.585, 0.945], [-0.585, 1.003], [-0.239, 1.266], [0.435, 1.275], [0.435, 0.945]], 0.02);
const QUARTER = pane([[0.545, 0.945], [0.545, 1.275], [1.07, 1.262], [1.255, 0.955]], 0.028);
const SCREEN = pane([[-0.655, 0.925], [0.655, 0.925], [0.555, 1.284], [-0.555, 1.284]], 0.045);
const HATCH = pane([[-0.6, 0.97], [0.6, 0.97], [0.505, 1.272], [-0.505, 1.272]], 0.05);
const FACE = pane([[-0.7, 0.573], [0.7, 0.573], [0.685, 0.737], [-0.685, 0.737]], 0.022);

/** Wheel arches are slightly square circles. Value = "radius", so arch < 0.352 is open air. */
const ARCH = 0.352, SQUARE = 2.4;
function arch(z, y) {
  const dz = Math.min(Math.abs(z - CAR.frontAxleZ), Math.abs(z - CAR.rearAxleZ)), dy = Math.max(0, y - CAR.wheelRadius);
  return (dz ** SQUARE + dy ** SQUARE) ** (1 / SQUARE);
}
/** Point on an arch: a runs 0 (rear) .. PI (front) over the top, a little beyond at both ends goes straight down. */
function archPoint(a, size) {
  if (a < 0) return [size, a * 0.3];
  if (a > Math.PI) return [-size, (Math.PI - a) * 0.3];
  const c = Math.cos(a), s = Math.sin(a), k = size / (Math.abs(c) ** SQUARE + Math.abs(s) ** SQUARE) ** (1 / SQUARE);
  return [c * k, s * k];
}

// ---------------------------------------------------------------- the livery: one picture for all painted metal

/** Stripes running the length of the car over bonnet, roof and tail: [x from, x to, colour]. Exported so the bonnet seen from the seats can match. */
export const STRIPES = Object.freeze([[-0.47, -0.29, '#e4d8b8'], [-0.262, -0.232, '#b9541d']]);

/** Pixels per metre at full quality, and where each view of the car sits in the 2048 x 2600 sheet. */
const PX = 500, SHEET = [2048, 2600];
const VIEWS = { right: [0, 0], left: [0, 595], top: [0, 1190], front: [0, 2015], rear: [825, 2015] };
/** Body point -> sheet pixel. Every view is drawn as an observer standing on that side would see it, so lettering is never mirrored. */
function sheetAt(way, x, y, z) {
  if (way === 'side') way = x > 0 ? 'right' : 'left';
  if (way === 'front' && y > 0.85) way = 'top';                    // the frame over the windscreen
  const v = VIEWS[way];
  if (way === 'right') return [v[0] + (1.9 - z) * PX, v[1] + (1.36 - y) * PX];
  if (way === 'left') return [v[0] + (z + 1.9) * PX, v[1] + (1.36 - y) * PX];
  if (way === 'top') return [v[0] + (z + 1.87) * PX, v[1] + (0.82 - x) * PX];
  if (way === 'front') return [v[0] + (0.82 - x) * PX, v[1] + (0.82 - y) * PX];
  return [v[0] + (x + 0.82) * PX, v[1] + (1.34 - y) * PX];
}
const sheetUV = (way, x, y, z) => { const p = sheetAt(way, x, y, z); return [p[0] / SHEET[0], 1 - p[1] / SHEET[1]]; };
/** Loose pictures that do not belong to a view: [x, y, w, h] in sheet pixels. */
const CELLS = {
  strip: [0, 2352, 820, 84], plateFront: [0, 2442, 300, 72], plateRear: [306, 2442, 300, 72],
  flapLeft: [1660, 2015, 150, 200], flapRight: [1816, 2015, 150, 200],
};

function paintLivery(q) {
  const cv = document.createElement('canvas');
  cv.width = Math.round(SHEET[0] * q); cv.height = Math.round(SHEET[1] * q);
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  g.scale(q, q);
  let seed = 41;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const base = '#' + LOOK.carPaint.toString(16).padStart(6, '0'), cream = '#e4d8b8', rust = '#6b3a18', ink = '#15120e';
  g.fillStyle = base; g.fillRect(0, 0, SHEET[0], SHEET[1]);

  /** a = z on the flanks and on top, x at the ends. b = y, or x on top */
  const at = (way, a, b) => (way === 'top' ? sheetAt('top', b, 0, a) : way === 'front' || way === 'rear' ? sheetAt(way, a, b, 0) : sheetAt(way, 0, b, a));
  const trace = (way, pts, close = true) => { g.beginPath(); pts.forEach((p, i) => { const s = at(way, p[0], p[1]); if (i) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); }); if (close) g.closePath(); };
  const area = (way, a0, b0, a1, b1, colour) => { trace(way, [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]); g.fillStyle = colour; g.fill(); };
  /** a gap between two panels: dark, with light catching its lower lip */
  const gap = (way, pts, close = false, w = 0.0055) => {
    g.lineJoin = 'round'; g.lineCap = 'butt';
    g.save(); g.translate(1.5, 2); trace(way, pts, close); g.strokeStyle = 'rgba(255,238,190,.35)'; g.lineWidth = w * PX; g.stroke(); g.restore();
    trace(way, pts, close); g.strokeStyle = 'rgba(16,10,3,.9)'; g.lineWidth = w * PX; g.stroke();
  };
  const blot = (x, y, r, rgb, a) => { const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, `rgba(${rgb},${a})`); f.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); };

  // --- stripes, sprayed on by a friend
  for (const [x0, x1, c] of STRIPES) { area('top', -1.87, x0, 1.87, x1, c); area('front', x0, 0.17, x1, 0.84, c); area('rear', x0, 0.18, x1, 1.34, c); }
  for (const way of ['left', 'right']) { area(way, -1.9, 0.558, 1.9, 0.648, cream); area(way, -1.9, 0.664, 1.9, 0.678, STRIPES[1][2]); }
  // the cream has gone chalky and thin in places
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(201,149,44,${0.05 + rnd() * 0.22})`; const x = rnd() * 1900, y = rnd() < 0.5 ? rnd() * 1185 : 1190 + 700 * rnd(); g.fillRect(x, y, 4 + rnd() * 60, 1 + rnd() * 2.5); }

  // --- black underseal along the bottom, chipped along its edge
  for (const way of ['left', 'right']) {
    area(way, -1.9, 0.1, 1.9, 0.268, '#1c1a17'); area(way, -1.9, 0.1, -1.5, 0.345, '#1c1a17'); area(way, 1.5, 0.1, 1.9, 0.345, '#1c1a17');
    for (let i = 0; i < 160; i++) { const s = at(way, -1.9 + rnd() * 3.8, 0.268 + (rnd() - 0.6) * 0.02); g.fillStyle = rnd() < 0.5 ? '#1c1a17' : base; g.fillRect(s[0], s[1], 2 + rnd() * 9, 1 + rnd() * 4); }
  }
  area('front', -0.82, 0.16, 0.82, 0.345, '#1c1a17'); area('rear', -0.82, 0.17, 0.82, 0.345, '#1c1a17');

  // --- panel gaps
  for (const way of ['left', 'right']) {
    gap(way, DOOR.walk(0.1), true, 0.006);
    gap(way, [[-1.78, 0.545], [-1.56, 0.545]]); gap(way, [[-0.62, 0.9], [-0.86, 0.888]]);
    gap(way, [[1.66, 0.3], [1.66, 0.6], [1.9, 0.6]]);
    for (let i = 0; i < 4; i++) {                                    // air slots in the rear pillar
      const z = 1.305 + i * 0.036;
      trace(way, [[z, 1.02], [z + 0.017, 1.02], [z - 0.053, 1.11], [z - 0.07, 1.11]]); g.fillStyle = '#120e08'; g.fill();
    }
  }
  const cap = pane([[1.15, 0.77], [1.15, 0.885], [1.285, 0.885], [1.285, 0.77]], 0.02);
  gap('right', cap.walk(0.2), true);
  { const s = at('right', 1.263, 0.827); g.fillStyle = '#2a231a'; g.beginPath(); g.arc(s[0], s[1], 4.5, 0, 7); g.fill(); }
  for (const x of [-0.695, 0.695]) gap('top', [[-1.9, x * 0.985], [-1.2, x], [-0.93, x]]);
  gap('top', [[-0.93, -0.72], [-0.93, 0.72]]);
  area('top', -0.925, -0.76, -0.8, 0.76, '#191713');               // cowl under the wipers
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {           // bonnet louvres
    const z = -1.2 + i * 0.034;
    trace('top', [[z, s * 0.20], [z + 0.016, s * 0.20], [z + 0.016, s * 0.335], [z, s * 0.335]]); g.fillStyle = '#17120a'; g.fill();
    trace('top', [[z + 0.017, s * 0.20], [z + 0.022, s * 0.20], [z + 0.022, s * 0.335], [z + 0.017, s * 0.335]]); g.fillStyle = 'rgba(255,240,200,.35)'; g.fill();
  }
  gap('rear', [[-0.665, 0.915], [-0.665, 0.6], [0.665, 0.6], [0.665, 0.915]]);

  // --- number panels and people who should know better
  /** sticker centred on (a, b), size in metres */
  const sticker = (way, a, b, w, h, bg, draw, turn = 0, round = 0.012) => {
    const s = at(way, a, b);
    g.save(); g.translate(s[0], s[1]); g.rotate(turn);
    if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect((-w / 2) * PX, (-h / 2) * PX, w * PX, h * PX, round * PX); g.fill(); }
    draw((w * PX), (h * PX));
    g.restore();
  };
  const word = (text, o) => (w, h) => paintText(g, text, 0, 0, h * (o.high || 0.55), { align: 'center', fit: w * 0.9, weight: 1.6, ...o });
  const number = (way, sponsor, colour) => sticker(way, -0.05, 0.655, 0.46, 0.42, '#efe9da', (w, h) => {
    paintText(g, '02', 0, h * 0.105, h * 0.68, { align: 'center', weight: 1.75, track: 0.95, stretch: 1.12, square: true, ink });
    g.save(); g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, 6); g.clip(); g.fillStyle = colour; g.fillRect(-w / 2, -h / 2, w, h * 0.19); g.restore();
    paintText(g, sponsor, 0, -h * 0.405, h * 0.1, { align: 'center', fit: w * 0.92, weight: 1.6, track: 0.8, ink: '#f7efdc' });
    g.strokeStyle = ink; g.lineWidth = 2.5; g.beginPath(); g.roundRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 5); g.stroke();
  }, 0, 0.014);
  number('right', 'SHUTRITE DOOR LATCHES', '#a82a1c'); number('left', 'WRONGWAY MAPS', '#23507a');
  for (const way of ['left', 'right']) {
    const red = '#a82a1c', blue = '#23507a', green = '#2e6446', white = '#ece6d6', black = '#1a1814';
    // front wing, behind the wheel
    sticker(way, -0.705, 0.845, 0.135, 0.042, white, word('CLUNK', { ink: red, slant: 0.25, stretch: 1.3 }));
    sticker(way, -0.705, 0.795, 0.135, 0.042, black, word('SLIK OIL', { ink: '#e8b437', stretch: 1.1 }));
    sticker(way, -0.705, 0.745, 0.135, 0.042, green, word('FERN & SON', { ink: white, weight: 1.3 }));
    // behind the door
    sticker(way, 0.625, 0.845, 0.24, 0.06, red, word('BODGE TAPE', { ink: white, stretch: 1.15 }));
    sticker(way, 0.625, 0.765, 0.24, 0.075, white, (w, h) => { paintText(g, 'NOPE', 0, -h * 0.12, h * 0.5, { align: 'center', weight: 2, stretch: 1.4, ink: blue }); paintText(g, 'INSURANCE', 0, h * 0.3, h * 0.17, { align: 'center', weight: 1.1, track: 1.6, ink: blue }); });
    sticker(way, 0.625, 0.435, 0.27, 0.1, black, (w, h) => { paintText(g, 'DUBIOUS', 0, -h * 0.1, h * 0.46, { align: 'center', fit: w * 0.9, weight: 1.9, slant: 0.2, stretch: 1.2, ink: '#e8b437' }); paintText(g, 'TYRES', 0, h * 0.33, h * 0.17, { align: 'center', weight: 1.2, track: 3, ink: white }); });
    sticker(way, -0.05, 0.335, 0.86, 0.052, null, word('SEE YOU SOON TOWING CO.', { ink, high: 0.72, weight: 1.35, track: 1.1, stretch: 1.25 }));
    // whose car it is
    sticker(way, way === 'left' ? 1.22 : 0.945, way === 'left' ? 0.835 : 0.805, way === 'left' ? 0.62 : 0.36, 0.05, null, word(way === 'left' ? 'DAVE / OTHER DAVE' : 'OTHER DAVE / DAVE', { ink, high: 0.66, weight: 1.2 }));
    sticker(way, 1.72, 0.79, 0.1, 0.1, '#e0b02c', word('GO', { ink: black, weight: 2.1, high: 0.5 }), 0, 0.05);
  }
  sticker('top', -1.32, 0.44, 0.34, 0.34, '#efe9da', word('02', { ink, square: true, weight: 1.75, track: 0.95, stretch: 1.12, high: 0.68 }), Math.PI / 2);
  sticker('top', -1.62, 0, 0.5, 0.085, null, word('TURNIP RACING', { ink, weight: 1.7, stretch: 1.35, slant: 0.15, high: 0.8 }), Math.PI / 2);
  sticker('top', 0.62, 0.22, 0.42, 0.42, '#efe9da', word('02', { ink, square: true, weight: 1.75, track: 0.95, stretch: 1.12, high: 0.68 }), Math.PI / 2);
  sticker('rear', 0.42, 0.875, 0.34, 0.05, null, word('BISCUIT 1300', { ink: '#1b1712', high: 0.72, weight: 1.2, stretch: 1.5, slant: 0.2 }));
  sticker('rear', 0.12, 0.885, 0.2, 0.05, '#ece6d6', word('NO LEFT TURNS', { ink: '#a82a1c', weight: 1.3 }), 0.03);

  // tow points and the electrics cut-out, as the scrutineers demand
  const arrow = (way, a, b, size) => sticker(way, a, b, size, size, null, (w) => { g.fillStyle = '#c42a1a'; g.strokeStyle = '#efe9da'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, w * 0.5); g.lineTo(-w * 0.5, -w * 0.4); g.lineTo(w * 0.5, -w * 0.4); g.closePath(); g.stroke(); g.fill(); });
  arrow('front', -0.5, 0.54, 0.05); arrow('rear', 0.47, 0.565, 0.055);
  sticker('left', -0.79, 0.855, 0.05, 0.05, null, (w) => { g.fillStyle = '#23507a'; g.beginPath(); g.moveTo(0, -w * 0.5); g.lineTo(w * 0.55, w * 0.42); g.lineTo(-w * 0.55, w * 0.42); g.closePath(); g.fill(); g.strokeStyle = '#e8b437'; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.08, -w * 0.2); g.lineTo(-w * 0.1, w * 0.1); g.lineTo(w * 0.08, w * 0.08); g.lineTo(-w * 0.06, w * 0.34); g.stroke(); });

  // --- somebody tried to fix the passenger door
  const gaffer = (way, a0, b0, a1, b1, w) => {
    const p = at(way, a0, b0), r = at(way, a1, b1), ang = Math.atan2(r[1] - p[1], r[0] - p[0]), len = Math.hypot(r[0] - p[0], r[1] - p[1]);
    g.save(); g.translate(p[0], p[1]); g.rotate(ang);
    g.fillStyle = '#7d807d'; g.beginPath(); g.moveTo(0, (-w / 2) * PX); g.lineTo(len, (-w / 2) * PX);
    for (let k = 0; k <= 6; k++) g.lineTo(len + rnd() * 5, (k / 6 - 0.5) * w * PX);
    for (let k = 6; k >= 0; k--) g.lineTo(-rnd() * 5, (k / 6 - 0.5) * w * PX);
    g.fill();
    for (let k = 0; k < 8; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '215,218,214' : '50,52,50'},${0.1 + rnd() * 0.2})`; g.fillRect(rnd() * len, (-w / 2) * PX, 1 + rnd() * 7, w * PX); }
    g.restore();
  };
  gaffer('right', 0.33, 0.70, 0.60, 0.692, 0.05); gaffer('right', 0.36, 0.60, 0.57, 0.612, 0.05); gaffer('right', 0.30, 0.335, 0.56, 0.32, 0.05);
  gaffer('front', 0.52, 0.55, 0.66, 0.50, 0.045);

  // --- stone chips, scratches, rust
  const speckle = (way, n, a0, a1, b0, b1, max) => { for (let i = 0; i < n; i++) { const s = at(way, mix(a0, a1, rnd()), mix(b0, b1, rnd())), r = 0.6 + rnd() * rnd() * max; g.fillStyle = rnd() < 0.55 ? `rgba(70,58,44,${0.5 + rnd() * 0.5})` : `rgba(214,206,186,${0.4 + rnd() * 0.5})`; g.beginPath(); g.ellipse(s[0], s[1], r, r * (0.5 + rnd() * 0.6), rnd() * 3, 0, 7); g.fill(); } };
  speckle('top', 260, -1.87, -1.45, -0.72, 0.72, 2.6); speckle('front', 260, -0.8, 0.8, 0.5, 0.82, 2.8);
  for (const way of ['left', 'right']) { speckle(way, 150, -1.88, -1.6, 0.3, 0.8, 2.4); speckle(way, 170, -0.85, -0.3, 0.28, 0.5, 2.4); speckle(way, 120, 0.55, 0.9, 0.28, 0.55, 2.4); }
  g.lineCap = 'round';
  for (const way of ['left', 'right']) for (let i = 0; i < 26; i++) {
    const a = -1.8 + rnd() * 3.5, b = 0.32 + rnd() * 0.5, s = at(way, a, b), l = 20 + rnd() * 130;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(236,214,160,.4)' : 'rgba(60,40,14,.35)'; g.lineWidth = 0.7 + rnd() * 1.4;
    g.beginPath(); g.moveTo(s[0], s[1]); g.quadraticCurveTo(s[0] + l / 2, s[1] + rnd() * 9 - 4, s[0] + l, s[1] + rnd() * 16 - 8); g.stroke();
  }
  const rusty = (way, a, b, r) => {                                  // a scab, and the stain that runs down from it
    const s = at(way, a, b), R = r * PX;
    blot(s[0], s[1], R, '107,58,24', 0.5);
    for (let i = 0; i < 6; i++) { const x = s[0] + (rnd() - 0.5) * R, l = R * (0.6 + rnd() * 1.6), f = g.createLinearGradient(0, s[1], 0, s[1] + l); f.addColorStop(0, 'rgba(110,60,25,.4)'); f.addColorStop(1, 'rgba(110,60,25,0)'); g.fillStyle = f; g.fillRect(x, s[1], 1 + rnd() * 3, l); }
    for (let i = 0; i < 130; i++) { const k = rnd() * TAU, d = Math.sqrt(rnd()) * R * 0.62 * (0.7 + 0.3 * Math.sin(k * 3 + a * 9)); g.fillStyle = rnd() < 0.6 ? rust : rnd() < 0.5 ? '#43230f' : '#8a4c20'; g.fillRect(s[0] + Math.cos(k) * d, s[1] + Math.sin(k) * d * 0.7, 1 + rnd() * 2.4, 1 + rnd() * 2); }
  };
  for (const way of ['left', 'right']) { rusty(way, -0.56, 0.285, 0.045); rusty(way, 0.44, 0.283, 0.05); rusty(way, 0.8, 0.46, 0.035); rusty(way, -1.6, 0.63, 0.03); rusty(way, 1.62, 0.6, 0.04); }
  rusty('rear', -0.6, 0.62, 0.05); rusty('rear', 0.34, 0.61, 0.035); rusty('top', -0.95, 0.6, 0.04);

  // where the dents are, the paint has been rubbed through
  for (const [x, y, z, r] of DENTS) {
    const way = z > 1.7 ? 'rear' : Math.abs(x) > 0.5 ? (x > 0 ? 'right' : 'left') : 'top', s = way === 'rear' ? at(way, x, y) : way === 'top' ? at(way, z, x) : at(way, z, y);
    for (let i = 0; i < 34; i++) {
      const u = s[0] + (rnd() - 0.5) * r * PX * 0.9, v = s[1] + (rnd() - 0.5) * r * PX * 0.7, l = 6 + rnd() * r * PX * 0.45, lean = (rnd() - 0.3) * 8;
      g.strokeStyle = rnd() < 0.55 ? `rgba(150,138,116,${0.25 + rnd() * 0.4})` : `rgba(58,36,14,${0.25 + rnd() * 0.45})`; g.lineWidth = 0.6 + rnd() * 1.6;
      g.beginPath(); g.moveTo(u, v); g.lineTo(u + l, v + lean); g.stroke();
    }
  }

  // --- loose pictures
  const cell = (name, bg, draw) => { const [x, y, w, h] = CELLS[name]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = bg; g.fillRect(x, y, w, h); g.translate(x + w / 2, y + h / 2); draw(w, h); g.restore(); };
  cell('strip', '#17140f', (w, h) => paintText(g, 'NO! THE OTHER LEFT!', 0, 2, h * 0.6, { align: 'center', fit: w * 0.86, weight: 1.7, stretch: 1.25, slant: 0.14, track: 1.1, ink: '#efe6d0' }));
  const plate = (text) => (w, h) => { g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); g.roundRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 7); g.stroke(); paintText(g, text, 0, 0, h * 0.62, { align: 'center', weight: 1.25, track: 1.4, ink }); };
  cell('plateFront', '#ddd8c8', plate('LEFT 01')); cell('plateRear', '#d9a92e', plate('LEFT 02'));
  const flap = (lines) => (w, h) => lines.forEach((t, i) => paintText(g, t, 0, (i - (lines.length - 1) / 2) * 46 + 4, 34, { align: 'center', fit: w * 0.86, weight: 1.6, ink: '#efe6d0' }));
  cell('flapLeft', '#8f2a1c', flap(['LEFT'])); cell('flapRight', '#8f2a1c', flap(['OTHER', 'LEFT']));

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

/** Tileable splatter: red = cloudy dust, green = thrown drops. */
function paintGrime() {
  const n = 512, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d'));
  let seed = 97;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wrap = (x, y, r, fn) => { for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) if (x + dx + r > 0 && x + dx - r < n && y + dy + r > 0 && y + dy - r < n) fn(x + dx, y + dy); };
  g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 420; i++) {
    const x = rnd() * n, y = rnd() * n, r = 14 + rnd() * rnd() * 110, up = rnd() < 0.5;
    wrap(x, y, r, (u, v) => { const f = g.createRadialGradient(u, v, 0, u, v, r); f.addColorStop(0, up ? 'rgba(255,0,0,.12)' : 'rgba(0,0,0,.12)'); f.addColorStop(1, up ? 'rgba(255,0,0,0)' : 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(u - r, v - r, r * 2, r * 2); });
  }
  // Drops add up in green. Each fades from its middle, so a rising threshold grows it from a dot to a splat.
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 1500; i++) {
    const x = rnd() * n, y = rnd() * n, big = rnd() < 0.09, r = big ? 9 + rnd() * 17 : 1.4 + rnd() * rnd() * 7, a = 0.45 + rnd() * 0.55, long = 1 + rnd() * 0.8;
    wrap(x, y, r * 2, (u, v) => { g.save(); g.translate(u, v); g.scale(1, long); const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, `rgba(0,255,0,${a})`); f.addColorStop(0.6, `rgba(0,255,0,${a * 0.7})`); f.addColorStop(1, 'rgba(0,255,0,0)'); g.fillStyle = f; g.fillRect(-r, -r, r * 2, r * 2); g.restore(); });
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------- where the dirt lands

/** 0..1: how much of the road ends up on this bit of the car. */
function dirtAt(x, y, z) {
  const low = ramp(0.8, 0.16, y);
  const wake = (from, len) => { const d = z - from; return d < -0.42 ? 0 : Math.exp(-((Math.max(0, d) / len) ** 2)) * ramp(-0.42, -0.3, d); };
  const spray = Math.max(wake(-0.86, 0.75), wake(1.56, 0.6)) * ramp(0.86, 0.3, y);      // thrown back from each wheel
  const rim = Math.exp(-Math.max(0, arch(z, y) - ARCH) / 0.06) * (Math.abs(x) > 0.6 ? 1 : 0);
  const tail = ramp(1.5, 1.8, z) * mix(0.34, 0.8, ramp(0.95, 0.4, y));                    // hatchbacks suck their own dust onto the tailgate
  const nose = ramp(-1.6, -1.85, z) * mix(0.12, 0.65, ramp(0.72, 0.36, y));
  return clamp(0.13 + 0.42 * low * low + 0.62 * spray + 0.4 * rim * ramp(0.8, 0.5, y) + Math.max(tail, nose), 0, 1);
}
/** Knocks and bruises: [x, y, z, radius]. They are only light and shade, worked out per pixel, so they cost no triangles. */
const DENTS = [[-0.77, 0.715, -1.64, 0.1], [-0.8, 0.42, 0.3, 0.15], [-0.79, 0.735, 0.66, 0.085], [0.8, 0.44, -0.35, 0.15], [0.75, 0.71, 1.67, 0.12], [0.76, 0.74, -1.65, 0.09], [0.34, 0.83, -1.55, 0.11], [-0.3, 0.55, 1.8, 0.12]];

/** Note how dirty each point of a finished part gets. */
function weather(kit) {
  for (let i = 0; i < kit.pos.length / 3; i++) kit.fin[i * 4 + 2] *= dirtAt(kit.pos[i * 3], kit.pos[i * 3 + 1], kit.pos[i * 3 + 2]);
  return kit;
}

const GRIME_GLSL = /* glsl */ `
  varying vec3 vObj; varying vec3 vObjN;
  uniform sampler2D uGrime; uniform float uDirt; uniform vec3 uDust; uniform vec3 uMudDark; uniform vec3 uMudPale;
  float gGrime;                               // 0 clean .. 1 caked
  float gThick;                               // metres of mud
  // Three flat projections blended by which way the surface faces: no seams, no texture coordinates needed.
  vec2 grimeAt(float size) {
    vec3 w = pow(abs(normalize(vObjN)), vec3(4.0)); w /= w.x + w.y + w.z;
    return texture2D(uGrime, vObj.zy * size).rg * w.x + texture2D(uGrime, vObj.xz * size).rg * w.y + texture2D(uGrime, vObj.xy * size).rg * w.z;
  }`;
/** Dust and mud over any kit material. `home` puts a part that has its own origin back where it sits on the car. */
function muddy(sh, grime, dirt, home) {
  sh.uniforms.uGrime = { value: grime }; sh.uniforms.uDirt = dirt; sh.uniforms.uHome = { value: home };
  const { dust, dark, pale } = LOOK.grime;
  Object.assign(sh.uniforms, { uDust: { value: new THREE.Vector3(...dust) }, uMudDark: { value: new THREE.Vector3(...dark) }, uMudPale: { value: new THREE.Vector3(...pale) } });
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN; uniform vec3 uHome;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position + uHome; vObjN = normal;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\n' + GRIME_GLSL)
    .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float d = vFinish.z * uDirt;
        vec2 wide = grimeAt(0.7), mid = grimeAt(2.1), fine = grimeAt(5.3);
        float patchy = (wide.r - 0.5) * 0.7 + (mid.r - 0.5) * 0.45 + (fine.r - 0.5) * 0.3;
        float dust = smoothstep(0.02, 0.95, d + patchy * 0.7) * min(1.0, d * 8.0);
        // spatter: a haze of fine drops, bigger lumps where more was thrown, solid along the bottom
        float drops = smoothstep(0.0, 0.16, fine.g - 1.36 + d * 1.18 + patchy * 0.35);
        drops = max(drops, smoothstep(0.0, 0.10, mid.g - 1.52 + d * 1.22 + patchy * 0.4));
        float caked = smoothstep(0.66, 0.92, d + patchy * 0.75 + (fine.g - 0.4) * 0.1);
        float mud = clamp(max(drops, caked), 0.0, 1.0) * step(0.001, d);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDust, dust * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(uMudDark, uMudPale, clamp(0.25 + patchy * 1.6 + caked * 0.35, 0.0, 1.0)), mud * 0.94);
        gGrime = max(dust * 0.8, mud);
        gThick = mud * (0.6 + 0.8 * fine.r) * 0.002;
      }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {                                       // mud has thickness: tilt the surface at its edges, but only from close by, where it does not sparkle
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1), near = 1.0 - smoothstep(0.0012, 0.0045, length(sx) + length(sy));
        vec3 slope = sign(det) * (dFdx(gThick) * r1 + dFdy(gThick) * r2) * near;
        normal = normalize(normal - slope / max(abs(det), 1e-9) * min(1.0, 0.45 * abs(det) / max(length(slope), 1e-9)));
      }`)
    .replace('float roughnessFactor = vFinish.x;', 'float roughnessFactor = mix(vFinish.x, 0.93, gGrime);')
    .replace('float metalnessFactor = vFinish.y;', 'float metalnessFactor = vFinish.y * (1.0 - gGrime);');
}

// ---------------------------------------------------------------- panels

const SHELL_T = [...steps(0, 1, 7), ...steps(1, 2, 5).slice(1), ...[0.03, 0.055, 0.08, 0.105, 0.13, 0.155, 0.18, 0.205, 0.23, 0.255, 0.28, 0.31, 0.36, 0.42, 0.48, 0.54, 0.6, 0.66, 0.71, 0.735, 0.76, 0.785, 0.81, 0.835, 0.86, 0.885, 0.91, 0.935, 0.96, 0.98].map((s) => 2 + s), ...steps(3, 4, 5), ...steps(4, 5, 7).slice(1)];
const CABIN_T = [...steps(0, 1, 7), ...steps(1, 2, 4).slice(1), ...steps(2, 3, 18).slice(1), ...steps(3, 4, 4).slice(1), ...steps(4, 5, 7).slice(1)];
const back = (list) => list.map((t) => -t).reverse();              // seen from outside, right to left is front to rear
const LOW = [0, 0.035, 0.12, 0.25, 0.38, 0.5], HIGH = [0.5, 0.518, 0.6, 0.72, 0.86, 1, 1.25, 1.5, 1.75, 2, 2.07, 2.2, 2.42, 2.7, 3];
const POST = [0, 0.14, 0.34, 0.55, 0.77, 1, 1.25, 1.5, 1.75, 2, 2.12, 2.4, 2.7, 3];

/** In plan, is (x, z) under the windows? Below 0 = yes. */
function underRoof(x, z) {
  const a = CABINET.half(z, 0.91) - 0.012, r = 0.05, dx = Math.abs(x) - (a - r);
  const dz = Math.max(CABINET.nose(x, 0.91) + 0.012 + r - z, z - (CABINET.tail(x, 0.91) - 0.012 - r));
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - r;
}

/** Skins of one half of the car, with everything cut out that is not metal. On the right-hand side, keep either the passenger door or all the rest. */
function skins(kit, side, door) {
  kit.place([0, 0, 0], [0, 0, 0], (k) => {
    const from = k.count;
    k.sheet(back(SHELL_T), LOW, (u, v) => hull.point(-u, v));
    k.sheet(back(SHELL_T), HIGH, (u, v) => hull.point(-u, v));
    k.trim(from, (x, y, z) => Math.max(0.4 - arch(z, y), y > 0.7 ? -underRoof(x, z) : -1, z < -1.5 ? -FACE.sd(x, y) : -1));
    const above = k.count;
    k.sheet(back(CABIN_T), POST, (u, v) => cabinet.point(-u, v));
    k.trim(above, (x, y, z) => {
      const ax = Math.abs(x);
      return Math.max(z < -0.2 && ax < 0.7 ? -SCREEN.sd(x, y) : -1, z > 1.15 && ax < 0.64 ? -HATCH.sd(x, y) : -1, ax > 0.57 ? Math.max(-WINDOW.sd(z, y), -QUARTER.sd(z, y)) : -1);
    });
    if (side > 0) k.trim(from, door ? (x, y, z) => (x > 0.5 ? DOOR.sd(z, y) + 0.0035 : 1) : (x, y, z) => (x > 0.5 ? 0.0015 - DOOR.sd(z, y) : -1));
  }, [side, 1, 1]);
}

function buildPaint() {
  const body = new Kit(), door = new Kit();
  body.paint(0xffffff, 0.4); door.paint(0xf6f0dc, 0.44);            // the passenger door came off another car. Nearly the same yellow
  for (const side of [1, -1]) skins(body, side, false);
  skins(door, 1, true);

  // box flares: a hard-edged rim stood off the body, folded in at the wheel
  const flares = body.count;
  const FLARE = [[0.995, -0.03], [1, 0.015], [1.015, 0.022], [1.09, 0.022], [1.165, 0.018], [1.215, 0.003], [1.23, -0.004]];
  for (const side of [1, -1]) for (const cz of [CAR.frontAxleZ, CAR.rearAxleZ]) {
    body.place([0, 0, 0], [0, 0, 0], (k) => k.sheet(steps(-0.38, Math.PI + 0.38, 34), steps(0, FLARE.length - 1, FLARE.length - 1), (a, j) => {
      const i = Math.min(FLARE.length - 2, Math.floor(j)), t = j - i, s = mix(FLARE[i][0], FLARE[i + 1][0], t), h = mix(FLARE[i][1], FLARE[i + 1][1], t);
      const p = archPoint(a, ARCH), below = a < 0 || a > Math.PI, y = CAR.wheelRadius + p[1] * (below ? 1 : s), z = cz + p[0] * s;
      return [HULL.half(z, clamp(y, 0.2, 0.8)) + h, y, z];
    }), [side, 1, 1]);
  }
  const flaresEnd = body.count;
  // thickness of the door and of the hole it leaves
  const edge = DOOR.walk(0.12, 3), flank = (z, y, h) => [flankX(z, y) + h, y, z];
  strip(body, edge, [[0.0015, 0], [0.0015, -0.05], [-0.018, -0.055]], flank, true);
  strip(door, edge, [[-0.0035, 0], [-0.0035, -0.045]], flank);
  // air scoop on the roof
  const scoop = (u, v) => {                                          // u across, v from the mouth back over the top to the roof
    const w = 0.155 * mix(1, 0.9, v), e = clamp(1 - Math.abs(u) ** 6, 0, 1), z = -0.2 + v * 0.36, h = 0.062 * (1 - ramp(0.45, 1, v)) * e;
    return [u * w, CABINET.lid(u * w, z) + h - 0.002, z];
  };
  body.sheet(steps(1, -1, 12), steps(1, 0, 7), scoop);
  weather(body); body.project(sheetUV, [[flares, flaresEnd, 'side']]);
  weather(door); door.project(sheetUV);

  // pictures with their own place on the sheet
  const picture = (k, name, us, vs, shape) => {
    const [x, y, w, h] = CELLS[name];
    k.sheet(us, vs, shape, { uv: (u, v) => [(x + 2 + ((u - us[0]) / (us[us.length - 1] - us[0])) * (w - 4)) / SHEET[0], 1 - (y + 2 + (1 - (v - vs[0]) / (vs[vs.length - 1] - vs[0])) * (h - 4)) / SHEET[1]] });
  };
  body.paint(0xffffff, 0.5, 0, 0.1);
  picture(body, 'strip', steps(-1, 1, 12), [0, 1], (u, v) => {     // sun strip across the top of the windscreen
    const y = 1.205 + v * 0.083, x = -u * mix(0.598, 0.572, v);
    return [x, y, CABINET.nose(x, y) + 0.001];
  });
  body.paint(0xffffff, 0.45, 0, 0.45);
  const flat = (cx, cy, cz, w, h, lean, dir) => (u, v) => [cx + dir * (u - 0.5) * w, cy + (v - 0.5) * h * Math.cos(lean), cz + dir * (v - 0.5) * h * Math.sin(lean)];
  picture(body, 'plateFront', [0, 1], [0, 1], flat(0, 0.4, -1.937, 0.42, 0.1, 0, -1));
  picture(body, 'plateRear', [0, 1], [0, 1], flat(0, 0.705, 1.826, 0.42, 0.1, -0.12, 1));
  body.paint(0xffffff, 0.85, 0, 0.32);
  for (const side of [1, -1]) {
    const y0 = 0.285, high = 0.21;
    picture(body, side < 0 ? 'flapLeft' : 'flapRight', steps(0, 1, 4), steps(0, 1, 4), (u, v) => [side * 0.71 + (u - 0.5) * 0.21, y0 - high + v * high, 1.655 + 0.05 * (1 - v) + 0.006 * Math.sin(u * 9)]);
  }
  return { body, door };
}

// ---------------------------------------------------------------- everything that is not painted metal

const PLASTIC = 0x272624, RUBBER = 0x111110, HOLE = 0x070706, STEEL = 0xa9a79f, CAGE = 0xb7b2a2;
/** Lamp circuits (see kitMaterial) */
const HEAD = 1, TAILS = 2, RALLY = 3;
/** Not a lamp: parts marked with this shake with the engine. */
const LOOSE = 9;
const RALLY_LAMPS = [-0.31, -0.104, 0.104, 0.31].map((x) => [x, 0.684, -1.968 + 0.02 * Math.abs(x)]);

/** z of the nose or tail at (x, y), round the corners too. */
function endZ(x, y, rear = false) {
  const r = rear ? HULL.rTail : HULL.rNose, s = rear ? -1 : 1, f = rear ? HULL.tail : HULL.nose, ax = Math.abs(x);
  let z = f(0, y) + s * r, flat = 0;
  for (let k = 0; k < 3; k++) { flat = HULL.half(z, y) - r; z = f(flat, y) + s * r; }
  return ax <= flat ? f(x, y) : z - s * r * Math.sqrt(Math.max(0, 1 - ((ax - flat) / r) ** 2));
}

/** A lens built from small tilted panes of slightly different brightness, which is what fluted glass looks like from a few metres. */
const flutes = (hex, contrast = 0.25) => {
  const c = new THREE.Color(hex);
  return (u, v) => { const k = 1 - contrast * (((Math.round(u * 1000) * 7 + Math.round(v * 1000) * 13) % 5) / 4); return [c.r * k, c.g * k, c.b * k]; };
};
/** Round lamp glass on top of a housing whose rim is at y = 0: bright bulb, dim bowl, facets round the edge. */
function lens(kit, r, dome, hex, seg = 24) {
  const c = new THREE.Color(hex), light = (v, i) => (v < 0.1 ? 1.5 : v < 0.3 ? 1.05 : v < 0.55 ? 0.34 : v < 0.8 ? (i % 2 ? 0.62 : 0.3) : i % 2 ? 0.42 : 0.8);
  kit.sheet(steps(0, TAU, seg), [0, 0.2, 0.42, 0.68, 0.9, 1], (a, v) => [Math.sin(a) * v * r, dome * (1 - v * v), Math.cos(a) * v * r], { tint: (a, v) => { const k = light(v, Math.round((a / TAU) * seg)); return [c.r * k, c.g * k, c.b * k]; } });
}

function buildTrim() {
  const body = new Kit(), door = new Kit(), both = (fn) => { for (const s of [1, -1]) body.place([0, 0, 0], [0, 0, 0], (k) => fn(k, s), [s, 1, 1]); };
  /** @type {(x: number, y: number, h: number) => [number, number, number]} */
  const onGlass = (x, y, h) => [x, y + 0.8 * h, CABINET.nose(x, y) - 0.6 * h];
  const onHatch = (x, y, h) => [x, y + 0.62 * h, CABINET.tail(x, y) + 0.78 * h];
  const onSide = (z, y, h) => [CABINET.half(z, y) + h, y, z];
  const SEAL = [[0.008, 0], [0.005, 0.0045], [-0.011, 0.0045], [-0.017, -0.007]];

  // --- wheel wells
  body.paint(0x100e0c, 1, 0, 1);
  both((k) => {
    for (const cz of [CAR.frontAxleZ, CAR.rearAxleZ]) {
      const wall = (a, s) => { const p = archPoint(a, ARCH + 0.012); return [mix(0.79, 0.45, s), CAR.wheelRadius + p[1], cz + p[0]]; };
      k.sheet(steps(-0.36, Math.PI + 0.36, 14), [0, 1], wall);
      k.sheet(steps(-0.36, Math.PI + 0.36, 14), [0, 1], (a, s) => { const p = wall(a, 1); return [0.45, mix(p[1], 0.3, s), mix(p[2], cz, s)]; });
    }
  });
  // floor pan and sump guard
  body.sheet([-0.72, 0.72], [-1.74, 1.74], (x, z) => [x, 0.19, z]);
  body.paint(0x6d6b66, 0.5, 0.7, 1);
  body.sheet(steps(-0.44, 0.44, 4), steps(0, 1, 4), (x, v) => [x, mix(0.31, 0.172, ramp(0, 0.8, v)), mix(-1.885, -1.2, v)]);

  // --- rubber round the glass
  body.paint(RUBBER, 0.7, 0, 0.5);
  strip(body, SCREEN.walk(0.13), SEAL, onGlass); strip(body, HATCH.walk(0.13), SEAL, onHatch);
  both((k, s) => { strip(k, QUARTER.walk(0.12), SEAL, onSide); if (s < 0) strip(k, WINDOW.walk(0.12), SEAL, onSide); });
  door.paint(RUBBER, 0.7, 0, 0.5); strip(door, WINDOW.walk(0.12), SEAL, onSide);
  // gutters along the roof
  both((k) => k.pipe(steps(1.35, 3.7, 16).map((t) => cabinet.point(t, 1.12)).map((p) => [p[0] + 0.004, p[1], p[2]]), 0.0055, 4));

  // --- bumpers: one moulding each, wrapped round to the wheel arches
  const FRONT = [[-0.01, 0.497], [0.04, 0.499], [0.059, 0.488], [0.066, 0.464], [0.066, 0.428], [0.058, 0.421], [0.058, 0.403], [0.066, 0.396], [0.064, 0.356], [0.05, 0.329], [0, 0.315]];
  const moulding = (t, j) => { const i = Math.min(FRONT.length - 2, Math.floor(j)), f = j - i, end = 1 - Math.max(ramp(2.035, 2.05, t) * (t < 2.5 ? 1 : 0), ramp(2.955, 2.94, t) * (t > 2.5 ? 1 : 0)); const d = mix(FRONT[i][0], FRONT[i + 1][0], f) * end, y = mix(0.41, mix(FRONT[i][1], FRONT[i + 1][1], f), 0.4 + 0.6 * end); const o = hull.outline(t, 0.42); return [o[0] + o[2] * d, y, o[1] + o[3] * d]; };
  body.paint(PLASTIC, 0.72, 0, 0.72);
  const js = steps(0, FRONT.length - 1, FRONT.length - 1);
  both((k) => { k.sheet([0, 0.35, 0.7, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.035, 2.044, 2.05], js, moulding); k.sheet([2.94, 2.946, 2.955, 3, 3.2, 3.4, 3.6, 3.8, 4, 4.3, 4.65, 5], js, moulding); });
  body.paint(0xc9c1a8, 0.6, 0, 0.8);                               // a line of cream let into the groove
  both((k) => { for (const ts of [[0, 0.35, 0.7, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.034], [2.956, 3, 3.2, 3.4, 3.6, 3.8, 4, 4.3, 4.65, 5]]) k.sheet(ts, [0.405, 0.419], (t, y) => { const o = hull.outline(t, 0.42); return [o[0] + o[2] * 0.0595, y, o[1] + o[3] * 0.0595]; }); });

  // --- face: black recess, grille bars, square headlamps
  body.paint(HOLE, 0.9, 0, 0.6);
  strip(body, FACE.walk(0.12), [[0.004, 0.001], [0, 0.002], [-0.006, 0.0], [-0.008, -0.06]], (x, y, h) => [x, y, endZ(x, y) - h]);
  body.sheet(steps(-0.7, 0.7, 6), [0.56, 0.75], (x, y) => [x, y, -1.79]);
  body.paint(0x1d1c1a, 0.55, 0, 0.8);
  for (let i = 0; i < 6; i++) { const y = 0.592 + i * 0.0252; body.pipe(steps(-0.425, 0.425, 6).map((x) => [x, y, endZ(x, y) + 0.016]), 0.0062, 4); }
  const LAMP = pane([[0.44, 0.588], [0.44, 0.722], [0.665, 0.722], [0.665, 0.588]], 0.014);
  both((k) => {
    k.paint(0x8d8b84, 0.3, 0.9, 0.7); strip(k, LAMP.walk(0.12), [[0.004, 0.0], [0.002, 0.008], [-0.007, 0.007], [-0.009, -0.012]], (x, y, h) => [x, y, endZ(x, y) + 0.008 - h]);
    k.paint(0xffffff, 0.1, 0, 0.45, HEAD);
    k.sheet(steps(0.445, 0.66, 18), steps(0.592, 0.718, 6), (x, y) => [x, y, endZ(x, y) + 0.009 - 0.012 * (1 - ((x - 0.5525) / 0.115) ** 4) * (1 - ((y - 0.655) / 0.07) ** 4)], { tint: (x, y) => {
      const i = Math.round((x - 0.445) / (0.215 / 18)), hot = Math.exp(-(((x - 0.5525) / 0.035) ** 2) - ((y - 0.655) / 0.026) ** 2), edge = Math.max(((x - 0.5525) / 0.1075) ** 6, ((y - 0.655) / 0.063) ** 6);
      const g = (i % 2 ? 0.62 : 0.36) * (1 - 0.6 * edge) + 1.1 * hot;
      return [g, g * 0.985, g * 0.93];
    } });
    // amber corner lamps
    k.paint(RUBBER, 0.6); k.sheet(steps(1.24, 1.8, 5), [0.588, 0.722], (t, y) => { const o = hull.outline(t, y); return [o[0] + o[2] * 0.003, y, o[1] + o[3] * 0.003]; });
    k.paint(0xd9761a, 0.18, 0, 0.6);
    k.sheet(steps(1.27, 1.77, 7), steps(0.597, 0.713, 3), (t, y) => { const o = hull.outline(t, y), h = 0.004 + 0.006 * (1 - ((y - 0.655) / 0.06) ** 4); return [o[0] + o[2] * h, y, o[1] + o[3] * h]; }, { tint: flutes(0xd9761a, 0.35) });
  });

  // --- four rally lamps on a bar. The last one met a branch
  body.paint(0x151514, 0.5, 0, 0.6);
  body.pipe([[-0.47, 0.51, -1.87], [-0.45, 0.565, -1.925], [-0.42, 0.582, -1.94], [0, 0.582, -1.95], [0.42, 0.582, -1.94], [0.45, 0.565, -1.925], [0.47, 0.51, -1.87]], 0.012, 6);
  RALLY_LAMPS.forEach(([x, y, z], i) => {
    const dead = i === 3;
    body.paint(0x151514, 0.5, 0, 0.6); body.pipe([[x, 0.582, -1.945], [x, y - 0.075, z + 0.035]], 0.009, 5);
    body.place([x, y, z], [-Math.PI / 2 + (dead ? 0.13 : 0.02), dead ? -0.12 : 0, 0], (k) => {
      k.paint(0x1a1a19, 0.42, 0, 0.5); k.lathe([[0.016, -0.074], [0.046, -0.067], [0.075, -0.028], [0.0855, 0.0]], 24);
      k.paint(0xb9b7ae, 0.24, 1, 0.5); k.lathe([[0.0855, 0], [0.0895, 0.004], [0.0895, 0.016], [0.0835, 0.02]], 24);
      if (dead) {
        k.paint(0x6f726c, 0.12, 0.2, 0.5); lens(k, 0.0835, 0.01, 0x6f726c);
        k.paint(0x8a8d8a, 0.7, 0, 0.5);
        for (const a of [0.7, -0.75]) k.place([0, 0.021, 0], [0, a, 0], () => k.sheet(steps(-0.0885, 0.0885, 4), [-0.012, 0.012], (u, v) => [u, 0.008 - 0.009 * (u / 0.0885) ** 2, -v]));
      } else { k.paint(0xffffff, 0.08, 0, 0.3, RALLY); k.place([0, 0.0165, 0], [0, 0, 0], () => lens(k, 0.0835, 0.01, 0xffefd0)); }
    });
  });

  // --- tail lamps, wrapped round the corner
  both((k) => {
    const at = (h) => (t, y) => { const o = hull.outline(t, y); return [o[0] + o[2] * h, y, o[1] + o[3] * h]; };
    k.paint(RUBBER, 0.6); k.sheet(steps(3.22, 4.44, 9), steps(0.612, 0.812, 2), at(0.003));
    const cluster = (t0, t1, y0, y1, hex, circuit, n) => {
      k.paint(hex, 0.16, 0, 0.75, circuit);
      k.sheet(steps(t0, t1, n), steps(y0, y1, 3), (t, y) => at(0.0045 + 0.007 * (1 - Math.abs((2 * (y - y0)) / (y1 - y0) - 1) ** 4))(t, y), { tint: flutes(hex, 0.4) });
    };
    cluster(3.27, 4.19, 0.675, 0.803, 0xb3140c, TAILS, 9); cluster(3.27, 4.19, 0.622, 0.669, 0xd9761a, 0, 9); cluster(4.205, 4.41, 0.622, 0.803, 0xcfcabd, 0, 3);
  });
  // plate lamp housing and tailgate handle
  body.paint(PLASTIC, 0.6, 0, 0.8); body.place([0, 0.775, 1.785], [-0.12, 0, 0], (k) => k.box(0.46, 0.028, 0.05, 0.008));

  // --- lip at the back of the roof
  body.paint(0x1c1b1a, 0.55, 0, 0.6);
  body.sheet(steps(-0.53, 0.53, 8), steps(0, 6, 6), (x, j) => {
    const P = [[1.2, 0.003], [1.3, 0.016], [1.40, 0.022], [1.452, 0.016], [1.455, 0.006], [1.40, -0.006], [1.3, -0.02]], i = Math.min(5, Math.floor(j)), t = j - i, e = (x / 0.53) ** 4 * 0.02;
    const z = mix(P[i][0], P[i + 1][0], t), h = mix(P[i][1], P[i + 1][1], t);
    return [x, 1.364 + h - 0.02 * (x / 0.5) ** 2 - ramp(1.25, 1.45, z) * 0.012, z - e];
  });

  // --- wipers at rest, bonnet pins, vent mouth, tow eyes, aerial, exhaust
  body.paint(0x161615, 0.6, 0, 0.6);
  for (const [px, len] of [[-0.29, 0.5], [0.264, 0.4]]) {
    body.place(onGlass(px, 0.905, 0.012), [0, 0, 0], (k) => k.rod(0.014, 0.016, 8));
    body.pipe([[0, 0.012], [0.35, 0.02], [0.8, 0.03]].map(([f, h]) => onGlass(px + f * len, 0.915 + f * 0.03, h)), 0.0055, 4);
    body.pipe([0.24, 0.6, 1].map((f) => onGlass(px + f * len, 0.928 + f * 0.016, 0.011)), 0.006, 4);
  }
  both((k) => {
    const px = 0.49, pz = -1.645, y = HULL.lid(px, pz);
    k.paint(STEEL, 0.35, 0.9, 0.5); k.place([px, y - 0.001, pz], [0, 0, 0], () => k.lathe([[0.026, 0], [0.025, 0.003], [0.007, 0.004], [0.006, 0.026], [0, 0.027]], 10));
    k.pipe([[px, y + 0.016, pz - 0.028], [px, y + 0.016, pz + 0.03], [px + 0.01, y + 0.007, pz + 0.055], [px + 0.05, y + 0.002, pz + 0.07]], 0.0022, 4);
  });
  body.paint(HOLE, 1); body.sheet([-0.142, 0.142], [0, 1], (x, v) => [x, CABINET.lid(x, -0.19) + 0.004 + v * 0.05 * (1 - (x / 0.155) ** 6), -0.193]);
  body.paint(PLASTIC, 0.6);
  for (const x of [-0.06, 0.06]) body.place([x, CABINET.lid(0, -0.2) + 0.03, -0.2], [0, 0, 0], (k) => k.box(0.006, 0.05, 0.02));
  const eye = (x, y, z) => { body.paint(0xb32317, 0.45, 0, 0.8); body.place([x, y, z], [0, Math.PI / 2, 0], (k) => k.pipe(steps(0, TAU * 0.9, 9).map((a) => [Math.cos(a) * 0.034, Math.sin(a) * 0.034, 0]), 0.0085, 5, true)); };
  eye(-0.5, 0.345, -1.945); eye(0.47, 0.34, 1.905);
  body.paint(0x141413, 0.5, 0, 0.3, LOOSE);                        // whip aerial on the navigator's wing. The tennis ball is so you can find the car
  body.place([0.72, HULL.lid(0.7, -1.12) - 0.004, -1.12], [0.12, 0, -0.03], (k) => {
    k.lathe([[0.014, 0], [0.014, 0.006], [0.006, 0.024]], 8); k.pipe([[0, 0.02, 0], [0, 0.4, 0], [0, 0.78, 0]], 0.0024, 4);
    k.paint(0xd8641a, 1, 0, 0.2, LOOSE); k.place([0, 0.78, 0], [0, 0, 0], () => k.lathe([[0, -0.031], [0.02, -0.024], [0.031, 0], [0.02, 0.024], [0, 0.031]], 10, { crease: 3 }));
  });
  body.paint(0x5d564c, 0.5, 0.8, 0.8, LOOSE);
  body.pipe([[-0.4, 0.25, 1.45], [-0.41, 0.24, 1.7], [-0.42, 0.228, 1.965]], 0.029, 10);
  body.paint(0x080706, 1, 0, 0, LOOSE); body.pipe([[-0.419, 0.229, 1.9], [-0.42, 0.228, 1.966]], 0.024, 10); body.place([-0.419, 0.229, 1.9], [Math.PI / 2, 0, 0], (k) => k.rod(0.024, 0.001, 10));

  // --- doors: handles, mirrors, and the inside of the one that opens
  const furniture = (k) => {
    k.paint(HOLE, 0.8); k.place([HULL.half(0.33, 0.8) - 0.002, 0.8, 0.33], [0, 0, 0], () => k.box(0.008, 0.042, 0.17, 0.003));
    k.paint(PLASTIC, 0.5, 0, 0.5); k.place([HULL.half(0.33, 0.8) + 0.006, 0.804, 0.315], [0, 0, 0], () => k.box(0.014, 0.02, 0.13, 0.005));
    k.paint(STEEL, 0.4, 0.9); k.place([HULL.half(0.41, 0.79) + 0.001, 0.79, 0.412], [0, 0, -Math.PI / 2], () => k.rod(0.009, 0.003, 8));
    k.paint(PLASTIC, 0.62, 0, 0.6); k.place([0.86, 1.0, -0.535], [0, 0.12, 0], () => k.box(0.15, 0.1, 0.07, 0.022)); k.place([0.765, 0.965, -0.545], [0, 0, 0.35], () => k.box(0.09, 0.03, 0.045, 0.008));
    k.sheet([-0.612, -0.545], [0, 1], (z, v) => [CABINET.half(z, 0.95) + 0.004 - v * 0.02, 0.936 + v * (0.055 + (z + 0.612) * 0.75), z]);
    k.paint(0xcfd6d8, 0.06, 1, 0.2); k.place([0.86, 1.0, -0.4985], [0, 0.12, 0], () => k.sheet([-0.064, 0.064], [-0.04, 0.04], (u, v) => [u, v, 0]));
  };
  both((k, s) => { if (s < 0) furniture(k); });
  furniture(door);
  door.paint(0x201e1b, 0.9, 0, 0.3);
  door.sheet(steps(-0.6, 0.455, 4), [0.29, 0.6, 0.92], (z, y) => [HULL.half(z, y) - 0.047, y, z]);
  door.paint(0x5a2019, 0.9, 0, 0.2); door.sheet([-0.5, 0.36], [0.42, 0.72], (z, y) => [HULL.half(z, y) - 0.05, y, z]);
  door.paint(0xb9b4a2, 0.6, 0, 0.2); door.place([CABIN.doorHandle.x, CABIN.doorHandle.y, CABIN.doorHandle.z], [0, 0, 0], (k) => k.box(0.03, 0.03, 0.16, 0.01));
  return { body, door };
}

/** What you can make out through the glass: cage, seats, two people having a disagreement. */
function buildInside(kit) {
  kit.paint(0x0c0b0a, 1, 0, 0);
  kit.sheet([-0.7, 0.7], [-0.86, 1.62], (x, z) => [x, 0.3, z]);                                            // floor
  for (const s of [1, -1]) kit.sheet([-0.86, 1.62], [0.3, 0.9], (z, y) => [s * 0.72, y, z]);
  kit.place([0, 0.72, -0.66], [0, 0, 0], (k) => k.box(1.36, 0.32, 0.38, 0.05));                            // dash
  kit.sheet([-0.7, 0.7], [0, 1], (x, v) => [x, mix(0.62, 0.88, v), mix(0.95, 1.6, v)]);                     // boot floor, sloping up to the tailgate
  kit.paint(CAGE, 0.5, 0, 0);
  const bar = (pts) => kit.pipe(pts, 0.019, 6);
  for (const s of [1, -1]) {
    bar([[s * 0.64, 0.55, -0.72], [s * 0.6, 0.98, -0.6], [s * 0.545, 1.235, -0.27], [s * 0.53, 1.275, 0.1], [s * 0.53, 1.275, 0.62]]);
    bar([[s * 0.5, 1.24, 0.64], [s * 0.5, 0.62, 1.42]]);
  }
  bar([[-0.63, 0.35, 0.62], [-0.61, 0.95, 0.62], [-0.56, 1.2, 0.62], [-0.48, 1.28, 0.62], [0.48, 1.28, 0.62], [0.56, 1.2, 0.62], [0.61, 0.95, 0.62], [0.63, 0.35, 0.62]]);
  bar([[-0.6, 0.45, 0.62], [0.5, 1.26, 0.62]]); bar([[-0.6, 0.92, 0.6], [0.6, 0.92, 0.6]]);
  for (const [seat, suit, helmet, stripe, lean] of /** @type {[any, number, number, number, number][]} */ ([[CABIN.driverSeat, LOOK.driverSuit, 0xd8ccb0, 0x93301f, 0], [CABIN.navSeat, LOOK.navSuit, 0xcfd0c8, 0x2f4f7a, -0.2]])) {
    kit.paint(0x1a1b20, 0.95, 0, 0);
    kit.place([seat.x, 0.39, seat.z], [0, 0, 0], (k) => k.box(0.46, 0.14, 0.5, 0.05));
    kit.place([seat.x, 0.78, seat.z + 0.24], [0.2, 0, 0], (k) => { k.box(0.44, 0.72, 0.1, 0.04); k.place([0, 0.43, 0.0], [0, 0, 0], () => k.box(0.27, 0.2, 0.09, 0.04)); });
    kit.paint(suit, 0.95, 0, 0); kit.place([seat.x, 0.73, seat.z + 0.1], [0.18, 0, 0], (k) => k.box(0.42, 0.5, 0.24, 0.1));
    kit.place([seat.x, 0.78, seat.z - 0.16], [0.9, 0, 0], (k) => k.box(0.46, 0.38, 0.1, 0.045));
    kit.place([seat.x, 1.11, seat.z - 0.02], [lean, 0, 0], (k) => {
      k.paint(helmet, 0.35, 0, 0); k.lathe([[0.05, -0.14], [0.115, -0.12], [0.137, -0.03], [0.132, 0.04], [0.1, 0.105], [0.05, 0.135], [0, 0.142]], 14, { crease: 3 });
      k.paint(stripe, 0.35, 0, 0); k.sheet([-0.036, 0.036], steps(0.42, 2.7, 8), (x, a) => [x, Math.sin(a) * 0.144 + 0.002, -Math.cos(a) * 0.141]);
      k.paint(0x0a0a0b, 0.12, 0, 0); k.lathe([[0.1385, -0.055], [0.1425, -0.01], [0.137, 0.045]], 10, { from: Math.PI - 1.15, to: Math.PI + 1.15 });
      k.paint(0x1c1b1a, 0.6, 0, 0); k.place([0, 0.066, -0.142], [0.3, 0, 0], () => k.box(0.15, 0.007, 0.05));
    });
  }
  kit.paint(0x141414, 0.8, 0, 0);
  kit.place([CABIN.wheelCentre.x, CABIN.wheelCentre.y, CABIN.wheelCentre.z], [-CABIN.wheelTilt, 0, 0], (k) => k.pipe(steps(0, TAU * 15 / 16, 15).map((a) => [Math.cos(a) * CABIN.wheelRadius, Math.sin(a) * CABIN.wheelRadius, 0]), 0.014, 5, true));
  kit.paint(0x0f0f0f, 0.95, 0, 0); kit.place([0.12, 0.83, 1.28], [0.38, 0, 0], (k) => k.lathe([[0.17, -0.08], [0.27, -0.09], [0.29, -0.05], [0.29, 0.05], [0.27, 0.09], [0.17, 0.08]], 16));   // spare wheel
  kit.paint(0xbdb8a8, 0.6, 0, 0); kit.place([0.12, 0.83, 1.28], [0.38, 0, 0], (k) => k.lathe([[0.17, 0.05], [0, 0.03]], 12));
}

function buildGlass() {
  const body = new Kit(), door = new Kit();
  const cut = (k, a, b, put, inside) => { const from = k.count; k.sheet(a, b, put); k.trim(from, inside); };
  for (const k of [body, door]) k.paint(0x0b0d0c, 0.05, 0, 0.42);
  cut(body, steps(0.68, -0.68, 10), steps(0.9, 1.31, 4), (x, y) => [x, y - 0.004, CABINET.nose(x, y) + 0.004], (x, y) => SCREEN.sd(x, y + 0.004) - 0.004);
  cut(body, steps(-0.64, 0.64, 8), steps(0.94, 1.3, 4), (x, y) => [x, y - 0.003, CABINET.tail(x, y) - 0.005], (x, y) => HATCH.sd(x, y + 0.003) - 0.004);
  const side = (k, p, z0, z1, s) => k.place([0, 0, 0], [0, 0, 0], () => cut(k, steps(-z1, -z0, 6), steps(0.92, 1.3, 4), (u, y) => [CABINET.half(-u, y) - 0.006, y, -u], (x, y, z) => p.sd(z, y) - 0.004), [s, 1, 1]);
  side(body, QUARTER, 0.52, 1.28, 1); side(body, QUARTER, 0.52, 1.28, -1); side(body, WINDOW, -0.61, 0.46, -1); side(door, WINDOW, -0.61, 0.46, 1);
  return { body, door };
}

/** Gravel tyre on a slotted white wheel. Axle along X, outside facing +X. */
function buildWheel() {
  const kit = new Kit(), R = CAR.wheelRadius, half = 0.09;
  kit.place([0, 0, 0], [0, 0, -Math.PI / 2], (k) => {                // turned parts stand on Y; this lays them on X
    k.paint(0x181716, 0.95, 0, 1);
    k.lathe([[0.184, -half + 0.012], [0.205, -half + 0.002], [0.25, -half - 0.004], [0.281, -half + 0.012], [0.29, -0.058], [0.29, 0.058], [0.281, half - 0.012], [0.25, half + 0.004], [0.205, half - 0.002], [0.184, half - 0.012]], 30, { crease: 0.9 });
    // tread: three rows of blocks, the outer ones slanted
    const n = 25;
    for (let i = 0; i < n; i++) for (const row of [-1, 0, 1]) {
      k.place([0, 0, 0], [0, ((i + (row ? 0 : 0.5)) / n) * TAU, 0], () => k.place([0, row * 0.054, R - 0.0085], [0, 0, row * 0.32 + (row ? 0 : -0.25)], () => {
        const w = 0.047, h = row ? 0.046 : 0.042, d = 0.0085;
        k.sheet([-w / 2, w / 2], [-h / 2, h / 2], (u, v) => [u, v, d]);
        k.sheet([-1, 1], [0, 1], (u, v) => [u * w / 2, -h / 2 - 0.002 * (1 - v), v * (d + 0.006) - 0.006]); k.sheet([-1, 1], [0, 1], (u, v) => [-u * w / 2, h / 2 + 0.002 * (1 - v), v * (d + 0.006) - 0.006]);
        k.sheet([-1, 1], [0, 1], (u, v) => [w / 2 + 0.002 * (1 - v), u * h / 2, v * (d + 0.006) - 0.006]); k.sheet([-1, 1], [0, 1], (u, v) => [-w / 2 - 0.002 * (1 - v), -u * h / 2, v * (d + 0.006) - 0.006]);
      }));
    }
    k.paint(0xd2ccbd, 0.42, 0, 0.9);
    k.lathe([[0.178, -half + 0.014], [0.166, -0.05], [0.16, 0.02], [0.17, 0.05], [0.174, half - 0.022], [0.187, half - 0.012], [0.191, half - 0.005], [0.186, half - 0.002], [0.18, half - 0.009]], 30, { crease: 1.2 });
    k.paint(0x24211f, 0.6, 0.5, 1); k.lathe([[0.165, 0.002], [0.03, 0.002]], 20);                          // brake, in the dark behind
  });
  // the face: a dished plate with eight slots cut in it
  const dish = curve([0.03, 0.058], [0.055, 0.058], [0.075, 0.046], [0.105, 0.04], [0.15, 0.048], [0.176, 0.062]);
  const slot = pane([[-0.028, -0.018], [0.028, -0.024], [0.028, 0.024], [-0.028, 0.018]], 0.013), from = kit.count, N = 8;
  const local = (r, a) => { const k = Math.round((a / TAU) * N) * (TAU / N); return [r * Math.cos(a - k) - 0.122, r * Math.sin(a - k)]; };
  kit.paint(0xd2ccbd, 0.4, 0, 0.8);
  kit.sheet(steps(0, TAU, 48), [0.028, 0.055, 0.075, 0.092, 0.122, 0.152, 0.176], (a, r) => [dish(r), r * Math.sin(a), -r * Math.cos(a)]);
  kit.trim(from, (x, y, z) => { const p = local(Math.hypot(y, z), Math.atan2(y, -z)); return -slot.sd(p[0], p[1]); });
  for (let i = 0; i < N; i++) {
    const c = Math.cos((i / N) * TAU), s = Math.sin((i / N) * TAU);
    strip(kit, slot.walk(1, 2), [[0.0025, 0.0005], [0, 0.0005], [0, -0.012]], (a, b, h) => { const r = a + 0.122; return [dish(Math.hypot(r, b)) + h, r * s + b * c, -(r * c - b * s)]; }, true);
  }
  kit.place([0, 0, 0], [0, 0, -Math.PI / 2], (k) => {
    k.paint(0x3a3834, 0.4, 0.8, 0.6);
    for (let i = 0; i < 4; i++) { const a = (i / 4 + 0.125) * TAU; k.place([Math.sin(a) * 0.043, 0.056, Math.cos(a) * 0.043], [0, 0, 0], () => k.rod(0.0088, 0.012, 6)); }
    k.paint(0xb32317, 0.5, 0, 0.6); k.place([0, 0.05, 0], [0, 0, 0], () => k.rod(0.027, 0.016, 14, 0.024));
  });
  return kit;
}

/** Halos in front of the lamps that are lit: five quads that always face the camera and fade as the lamp turns away. */
function buildHalos() {
  const spots = [...RALLY_LAMPS.slice(0, 3).map((p) => [...p, 0.36, 0.42]), [-0.5525, 0.655, -1.845, 0.26, 0.24], [0.5525, 0.655, -1.845, 0.26, 0.24]];
  const pos = [], corner = [], tone = [], index = [];
  spots.forEach(([x, y, z, size, power], i) => {
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, z); corner.push(u, v); tone.push(size, power); }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2)); g.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 2));
  g.setIndex(index);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec2 corner; attribute vec2 tone; varying vec2 vCorner; varying float vPower;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vec3 toEye = normalize(-p.xyz);
        float facing = max(dot(normalize(mat3(modelViewMatrix) * vec3(0.0, 0.02, -1.0)), toEye), 0.0);
        vPower = tone.y * facing * facing;
        vCorner = corner;
        p.xyz += toEye * 0.09;                    // clear of the glass and its rim
        p.xy += corner * tone.x * (0.55 + 0.45 * facing);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vCorner; varying float vPower;
      void main() {
        float r = length(vCorner), glow = exp(-r * r * 14.0) * 0.55 + exp(-r * 5.0) * 0.32;
        glow += exp(-abs(vCorner.y) * 46.0 - abs(vCorner.x) * 4.5) * 0.22;           // a smear across a dirty lens
        gl_FragColor = vec4(vec3(1.0, 0.88, 0.66) * glow * vPower * smoothstep(1.0, 0.55, r), 1.0);
      }`,
  }));
  m.renderOrder = 8; m.frustumCulled = false;
  return m;
}

/** The soft darkness under a car, which the sun's shadow alone does not give. Drapes over the road. */
function buildShade() {
  const us = steps(-1.45, 1.45, 14), vs = steps(-2.55, 2.55, 20), pos = [], col = [], index = [];
  for (const z of vs) for (const x of us) {
    const out = Math.hypot(Math.max(0, Math.abs(x) - 0.62), Math.max(0, Math.abs(z) - 1.62)), tyre = Math.exp(-(((Math.abs(x) - 0.71) / 0.16) ** 2) - ((Math.abs(z) - 1.22) / 0.24) ** 2);
    pos.push(x, 0, z); col.push(0.02, 0.018, 0.015, Math.min(0.82, 0.62 * (1 - ramp(0, 0.72, out)) ** 1.6 + 0.35 * tyre));
  }
  const row = us.length;
  for (let j = 0; j + 1 < vs.length; j++) for (let i = 0; i + 1 < row; i++) { const a = j * row + i; index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(index);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  m.renderOrder = 1; m.frustumCulled = false;
  return m;
}

// ================================================================ 4. the module

/** Height of a wheel hub above the body origin when its spring is fully extended (vehicle.js: MOUNT_Y - REST). */
const HUB_LOW = 0.206;

/**
 * @param {import('../types').RenderCtx} ctx  ctx.scene is the world scene
 * @returns {import('../types').RenderModule & { group: THREE.Group, wheels: THREE.Object3D[] }}
 *   Move `group` with the car. `wheels` are the hubs (FL, FR, RL, RR), kept up to date by update().
 */
export function createCarBody(ctx) {
  const q = { low: 0.5, medium: 0.8, high: 1 }[ctx.quality.level] || 1;
  const livery = paintLivery(q), grime = paintGrime();
  const dirt = { value: 1 }, lamps = { value: new THREE.Vector4(0.5, 0.3, 0.85, 0) }, shake = { value: new THREE.Vector3() };
  const HINGE = new THREE.Vector3(CABIN.doorHinge.x, 0, CABIN.doorHinge.z), HOME = new THREE.Vector3();

  const loose = (sh) => {                                            // exhaust and aerial rattle about their mountings
    sh.uniforms.uShake = shake;
    sh.vertexShader = sh.vertexShader
      .replace('uniform vec3 uHome;', 'uniform vec3 uHome; uniform vec3 uShake;')
      .replace('vFinish = finish;', `vFinish = finish;
        if (finish.w > 8.5) { transformed += uShake * (position.y > 0.6 ? pow(max(0.0, position.y - 0.87), 1.6) * 5.0 : max(0.0, position.z - 1.4) * 1.8); vFinish.w = 0.0; }`);
  };
  const paintMat = (home) => {
    const mat = new THREE.MeshPhysicalMaterial({ map: livery, vertexColors: true, side: THREE.DoubleSide, clearcoat: 0.7, clearcoatRoughness: 0.16 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; varying vec4 vFinish;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vFinish;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= (1.0 - gGrime) * (1.0 - smoothstep(0.55, 0.8, vFinish.x));');
      muddy(sh, grime, dirt, home);
      // Thirty years of sun: chalky where it faces the sky, uneven everywhere. Done here rather than in the picture so that no seam shows.
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        {
          float cloud = grimeAt(0.45).r - 0.5, sky = smoothstep(0.1, 0.95, normalize(vObjN).y);
          float grey = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(1.2, 1.04, 0.72) + 0.015, clamp(0.02 + 0.10 * sky + cloud * 0.42, 0.0, 0.34));
          diffuseColor.rgb *= 1.0 + cloud * 0.3;
        }`);
      sh.uniforms.uDents = { value: DENTS.map((d) => new THREE.Vector4(d[0], d[1], d[2], d[3])) };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying mat3 vToView;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvToView = normalMatrix;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying mat3 vToView; uniform vec4 uDents[${DENTS.length}];`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          {
            vec3 lean = vec3(0.0);
            for (int i = 0; i < ${DENTS.length}; i++) {
              vec3 d = vObj - uDents[i].xyz; float r2 = uDents[i].w * uDents[i].w, q = dot(d, d) / r2;
              if (q < 4.0) lean -= d * (q * exp(-0.8 * q * q) * 0.095 / r2);     // a dish with a definite rim
            }
            normal = normalize(normal + vToView * lean); nonPerturbedNormal = normal;
          }
          // the inside of a panel is dark, whatever is painted on the outside
          if (!gl_FrontFacing) { diffuseColor.rgb = vec3(0.012); gGrime = 1.0; }`);
    };
    mat.customProgramCacheKey = () => 'car paint';
    return mat;
  };
  const trimMat = (home) => kitMaterial({ side: THREE.DoubleSide }, { lamps, key: 'car trim', extend: (sh) => { muddy(sh, grime, dirt, home); loose(sh); } });
  const glassMat = (home) => {
    // reflections stay at full strength however clear the glass is
    const mat = kitMaterial({ transparent: true, opacity: 0.62, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, { key: 'car glass', extend: (sh) => {
      muddy(sh, grime, dirt, home);
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = mix(gl_FragColor.a, 1.0, gGrime * 0.8);');
    } });
    return mat;
  };

  const group = new THREE.Group();                                   // the lead moves this one
  group.name = 'car body';
  const shell = new THREE.Group();                                   // this one trembles with the engine
  const doorGroup = new THREE.Group();
  doorGroup.position.copy(HINGE);
  group.add(shell); shell.add(doorGroup);
  const paint = buildPaint(), trim = buildTrim(), glass = buildGlass();
  for (const k of [trim.body, trim.door, glass.body, glass.door]) weather(k);
  buildInside(trim.body);
  const mats = [paintMat(HOME), trimMat(HOME), glassMat(HOME), paintMat(HINGE), trimMat(HINGE), glassMat(HINGE)];
  /** @type {[Kit, number, THREE.Group][]} */
  const parts = [[paint.body, 0, shell], [trim.body, 1, shell], [glass.body, 2, shell], [paint.door, 3, doorGroup], [trim.door, 4, doorGroup], [glass.door, 5, doorGroup]];
  const meshes = parts.map(([kit, i, parent]) => {
    const g = kit.geometry();
    if (parent === doorGroup) g.translate(-HINGE.x, -HINGE.y, -HINGE.z);
    const m = new THREE.Mesh(g, mats[i]);
    const clear = i === 2 || i === 5;
    m.castShadow = !clear; m.receiveShadow = !clear;
    if (clear) m.renderOrder = 5;
    parent.add(m);
    return m;
  });

  // Four wheels in one draw call. The hubs are plain objects so anyone can ask where a wheel is.
  const wheelKit = buildWheel();
  for (let i = 0; i < wheelKit.fin.length; i += 4) { const r = Math.hypot(wheelKit.pos[(i / 4) * 3 + 1], wheelKit.pos[(i / 4) * 3 + 2]); wheelKit.fin[i + 2] *= mix(0.5, 0.92, ramp(0.03, 0.27, r)); }
  const wheelMat = trimMat(HOME), rolling = new THREE.InstancedMesh(wheelKit.geometry(), wheelMat, 4);
  rolling.castShadow = rolling.receiveShadow = true; rolling.frustumCulled = false;
  group.add(rolling);
  const wheels = [0, 1, 2, 3].map((i) => {
    const hub = new THREE.Object3D();
    hub.name = 'hub ' + ['FL', 'FR', 'RL', 'RR'][i];
    hub.position.set((i % 2 ? 1 : -1) * CAR.track / 2, CAR.wheelRadius, i < 2 ? CAR.frontAxleZ : CAR.rearAxleZ);
    group.add(hub);
    return hub;
  });
  const steer = new THREE.Quaternion(), roll = new THREE.Quaternion(), about = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), X0 = new THREE.Vector3();

  const halos = buildHalos(), shade = buildShade();
  shell.add(halos); group.add(shade);
  const lastPose = new THREE.Matrix4().makeScale(0, 0, 0), toBody = new THREE.Matrix4(), spot = new THREE.Vector3();
  /** Lay the soft shadow on the road under wherever the car is now. */
  const drape = (stage) => {
    group.updateMatrixWorld();
    if (!stage) { shade.position.y = 0.012; return; }
    let moved = 0;
    for (let i = 0; i < 16; i++) moved = Math.max(moved, Math.abs(lastPose.elements[i] - group.matrixWorld.elements[i]));
    if (moved < 0.004) return;
    lastPose.copy(group.matrixWorld);
    toBody.copy(group.matrixWorld).invert();
    const at = shade.geometry.attributes.position;
    spot.setFromMatrixPosition(group.matrixWorld);
    const lift = spot.y - stage.heightAt(spot.x, spot.z);
    shade.visible = lift < 0.5 && group.matrixWorld.elements[5] > 0.5;
    if (!shade.visible) return;
    shade.material.opacity = clamp(1.25 - Math.max(0, lift) * 3.5, 0, 1);
    for (let i = 0; i < at.count; i++) {
      spot.set(at.getX(i), 0, at.getZ(i)).applyMatrix4(group.matrixWorld);
      spot.y = stage.heightAt(spot.x, spot.z) + 0.02;
      spot.applyMatrix4(toBody);
      at.setY(i, spot.y);
    }
    at.needsUpdate = true;
  };

  ctx.scene.add(group);
  let mudOn = 0;

  return {
    group, wheels,
    update(dt, run, view) {
      const { car, cabin } = run, t = view.time;
      for (let i = 0; i < 4; i++) {
        const w = car.wheels[i], hub = wheels[i];
        hub.position.y = HUB_LOW + clamp(w.compression, 0, 0.17);
        steer.setFromAxisAngle(Y, i < 2 ? car.steerAngle : 0);       // + = left
        roll.setFromAxisAngle(X, -w.spin);                           // rolling forward (-Z) turns the top of the wheel forward
        hub.quaternion.copy(steer).multiply(roll);
        if (i % 2 === 0) hub.quaternion.multiply(about);             // left-hand wheels are the same wheel turned round
        hub.updateMatrix();
        rolling.setMatrixAt(i, hub.matrix);
      }
      rolling.instanceMatrix.needsUpdate = true;
      doorGroup.rotation.y = cabin.door.angle;

      // an old engine: worst at idle, smoother as it revs
      const rough = clamp(1.5 - car.rpm / 2600, 0.25, 1) * (run.phase === 'wrecked' && run.phaseTime > 0.6 ? 0 : 1);
      const a = Math.sin(t * 71) + 0.6 * Math.sin(t * 113 + 1), b = Math.sin(t * 83 + 2) + 0.5 * Math.sin(t * 131);
      shell.position.set(0, a * 0.0006 * rough, 0);
      shell.rotation.set(0, 0, b * 0.0007 * rough);
      // the aerial also whips back when the car is thrown about
      const g = car.acc || X0;
      shake.value.set(b * 0.009 * rough - clamp(g.x, -20, 20) * 0.0012, a * 0.011 * rough, -clamp(g.z, -20, 20) * 0.0012);

      if (group.visible) drape(run.stage || null);
      lamps.value.y = car.brake > 0.05 ? 1.7 : 0.3;                    // any more and film turns red into pink
      dirt.value = LOOK.grime.much * (0.9 + 0.35 * mudOn);
    },
    onEvents(events, run) { for (const e of events) if (e.type === 'splash' && fromTheRoad(run)) mudOn = Math.min(1, mudOn + 0.12 * e.amount); },
    reset() { mudOn = 0; },
    dispose() {
      ctx.scene.remove(group);
      for (const m of meshes) { m.geometry.dispose(); m.material.dispose(); }
      for (const m of [halos, shade]) { m.geometry.dispose(); /** @type {THREE.Material} */ (m.material).dispose(); }
      rolling.geometry.dispose(); wheelMat.dispose(); rolling.dispose(); livery.dispose(); grime.dispose();
    },
  };
}
