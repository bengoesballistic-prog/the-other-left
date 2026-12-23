// A little workshop: boxes, tubes and sheets glued into one mesh, with pictures from the atlas and a colour per corner.
import * as THREE from '../../../vendor/three.module.js';
import { uvOf } from './paint.js';

const WHITE = [1, 1, 1];
/** sRGB hex to the linear numbers vertex colours are kept in */
export const tint = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };

export class Kit {
  constructor() {
    this.p = []; this.n = []; this.uv = []; this.c = []; this.i = [];
    this.m = new THREE.Matrix4(); this.stack = [];
    this.v = new THREE.Vector3(); this.q = new THREE.Vector3();
  }
  /** Everything built inside `fn` is moved, turned (radians, y then x then z) and scaled together. */
  at(x, y, z, fn, { yaw = 0, pitch = 0, roll = 0, scale = 1 } = {}) {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(scale, scale, scale)));
    fn(this);
    this.m = this.stack.pop();
    return this;
  }
  vertex(x, y, z, nx, ny, nz, u, v, c = WHITE) {
    this.v.set(x, y, z).applyMatrix4(this.m); this.q.set(nx, ny, nz).transformDirection(this.m);
    this.p.push(this.v.x, this.v.y, this.v.z); this.n.push(this.q.x, this.q.y, this.q.z); this.uv.push(u, v); this.c.push(c[0], c[1], c[2]);
    return this.p.length / 3 - 1;
  }
  /** Four corners, counter-clockwise seen from the front, starting bottom left. */
  quad(a, b, c, d, uv = uvOf('plain'), colour = WHITE, shade = [1, 1, 1, 1]) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n) || 1;
    const corner = (p, u, v, k) => this.vertex(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, u, v, [colour[0] * k, colour[1] * k, colour[2] * k]);
    const i = [corner(a, uv[0], uv[1], shade[0]), corner(b, uv[2], uv[1], shade[1]), corner(c, uv[2], uv[3], shade[2]), corner(d, uv[0], uv[3], shade[3])];
    this.i.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  /**
   * A box standing on y = 0 (its middle at x, z = 0).
   * @param {number} w @param {number} h @param {number} d
   * @param {{ skin?: string | number[], front?: string | number[], back?: string | number[], side?: string | number[], top?: string | number[], colour?: number[], low?: number, lean?: number }} [o]
   *   low = how dark the bottom edge is, 1 = not at all
   */
  box(w, h, d, { skin = 'plain', front = skin, back = skin, side = skin, top = side, colour = WHITE, low = 1 } = {}) {
    const x = w / 2, z = d / 2, uv = (s) => (typeof s === 'string' ? uvOf(s) : s), dark = [low, low, 1, 1];
    this.quad([-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], uv(front), colour, dark);
    this.quad([x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z], uv(back), colour, dark);
    this.quad([x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z], uv(side), colour, dark);
    this.quad([-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z], uv(side), colour, dark);
    this.quad([-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z], uv(top), colour);
    this.quad([-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], uv(top), colour, [low, low, low, low]);
  }
  /** Round bar from a to b. */
  bar(a, b, r0, r1 = r0, { sides = 8, skin = 'plain', colour = WHITE, caps = true, capSkin = skin } = {}) {
    const A = new THREE.Vector3(...a), dir = new THREE.Vector3(...b).sub(A), len = dir.length(); dir.normalize();
    const s = new THREE.Vector3(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize(), t = dir.clone().cross(s);
    const uv = uvOf(skin), first = this.p.length / 3, slope = (r0 - r1) / len;
    for (let i = 0; i <= sides; i++) {
      const g = (i / sides) * Math.PI * 2, cx = Math.cos(g), sx = Math.sin(g), nx = s.x * cx + t.x * sx, ny = s.y * cx + t.y * sx, nz = s.z * cx + t.z * sx;
      const u = uv[0] + (uv[2] - uv[0]) * (i / sides);
      this.vertex(A.x + nx * r0, A.y + ny * r0, A.z + nz * r0, nx + dir.x * slope, ny + dir.y * slope, nz + dir.z * slope, u, uv[1], colour);
      this.vertex(A.x + dir.x * len + nx * r1, A.y + dir.y * len + ny * r1, A.z + dir.z * len + nz * r1, nx + dir.x * slope, ny + dir.y * slope, nz + dir.z * slope, u, uv[3], colour);
    }
    for (let i = 0; i < sides; i++) { const a0 = first + i * 2; this.i.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3); }
    if (!caps) return;
    const cv = uvOf(capSkin), mu = (cv[0] + cv[2]) / 2, mv = (cv[1] + cv[3]) / 2, ru = (cv[2] - cv[0]) / 2, rv = (cv[3] - cv[1]) / 2;
    for (const e of [0, 1]) {
      const r = e ? r1 : r0, o = e ? len : 0, k = e ? 1 : -1, mid = this.vertex(A.x + dir.x * o, A.y + dir.y * o, A.z + dir.z * o, dir.x * k, dir.y * k, dir.z * k, mu, mv, colour);
      for (let i = 0; i <= sides; i++) { const g = (i / sides) * Math.PI * 2, cx = Math.cos(g), sx = Math.sin(g); this.vertex(A.x + dir.x * o + (s.x * cx + t.x * sx) * r, A.y + dir.y * o + (s.y * cx + t.y * sx) * r, A.z + dir.z * o + (s.z * cx + t.z * sx) * r, dir.x * k, dir.y * k, dir.z * k, mu + cx * ru, mv + sx * rv, colour); }
      for (let i = 0; i < sides; i++) this.i.push(mid, mid + 1 + i + (e ? 0 : 1), mid + 1 + i + (e ? 1 : 0));
    }
  }
  /** Stack of round (or oval) rings up the y axis: [y, rx, rz, colour?]. */
  turned(rings, sides = 14, skin = 'plain', capTop = true) {
    const uv = uvOf(skin), first = this.p.length / 3;
    rings.forEach(([y, rx, rz, c], k) => {
      const a = rings[Math.max(0, k - 1)], b = rings[Math.min(rings.length - 1, k + 1)], up = -(b[1] - a[1]) / ((b[0] - a[0]) || 1e-3);
      for (let i = 0; i <= sides; i++) { const g = (i / sides) * Math.PI * 2; this.vertex(Math.cos(g) * rx, y, Math.sin(g) * rz, Math.cos(g), up, Math.sin(g), uv[0] + (uv[2] - uv[0]) * (i / sides), uv[1] + (uv[3] - uv[1]) * (k / (rings.length - 1)), c || WHITE); }
    });
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) { const a = first + k * (sides + 1) + i, b = a + sides + 1; this.i.push(a, b, a + 1, a + 1, b, b + 1); }
    if (capTop) { const [y, rx, rz, c] = rings[rings.length - 1], mid = this.vertex(0, y, 0, 0, 1, 0, uv[0], uv[1], c || WHITE); for (let i = 0; i <= sides; i++) { const g = (i / sides) * Math.PI * 2; this.vertex(Math.cos(g) * rx, y, Math.sin(g) * rz, 0, 1, 0, uv[0], uv[1], c || WHITE); } for (let i = 0; i < sides; i++) this.i.push(mid, mid + 2 + i, mid + 1 + i); }
  }
  /** A short band round an upright post, middle at (x, y, z). */
  turnedAt(x, y, z, r, h, colour) { this.at(x, y - h / 2, z, () => this.turned([[0, r, r, colour], [h * 0.2, r * 1.06, r * 1.06, colour], [h * 0.8, r * 1.06, r * 1.06, colour], [h, r, r, colour]], 9, 'planks', false)); }
  get empty() { return this.i.length === 0; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}
