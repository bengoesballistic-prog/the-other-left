// A small builder's yard: boxes, tubes and sheets of iron glued into one mesh, and the paint they are covered with, most of which has come off.
// Alpha in that sheet does not mean see-through: it means "this has a colour of its own". The rest takes the colour of whatever is being built.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng } from '../../../core/math.js';

export const SKIN = { plain: 0, iron: 1, planks: 2, wall: 3, gas: 4, last: 5, pump: 6, window: 7, arrow: 8, stripes: 9, cloth: 10, tank: 11, bone: 12, door: 13, closed: 14, rust: 15 };
const GRID = 4;
export const skinUv = (k, x0 = 0, y0 = 0, x1 = 1, y1 = 1) => { const x = k % GRID, y = Math.floor(k / GRID), m = 0.004, w = 1 / GRID - 2 * m, u = x / GRID + m, v = 1 - (y + 1) / GRID + m; return [u + w * x0, v + w * y0, u + w * x1, v + w * y1]; };

export function skinTexture(renderer, cell = 256) {
  const size = cell * GRID, sheets = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = size; return /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true })); }), [c, o] = sheets, rng = new Rng(919), r = (a, b) => rng.range(a, b);
  o.fillStyle = '#000'; o.fillRect(0, 0, size, size);
  const square = (k, fn) => { for (const q of sheets) { q.save(); q.translate((k % GRID) * cell, Math.floor(k / GRID) * cell); q.beginPath(); q.rect(0, 0, cell, cell); q.clip(); q.scale(cell, cell); } fn(); for (const q of sheets) q.restore(); };
  const box = (x, y, w, h, colour, mine = true) => { c.fillStyle = colour; c.fillRect(x, y, w, h); if (mine) { o.fillStyle = '#fff'; o.fillRect(x, y, w, h); } };
  const text = (s, y, px, colour, font = 'Impact, "Arial Black", sans-serif', wide = 0.9) => { for (const q of sheets) { q.save(); q.scale(0.01, 0.01); q.textAlign = 'center'; q.font = `700 ${px}px ${font}`; q.fillStyle = q === c ? colour : '#fff'; q.fillText(s, 50, y * 100, wide * 100); q.restore(); } };
  /** the sun, sand and somebody with a rifle have been here */
  const wear = (n, colour, least = 0.004, most = 0.03, mine = true) => { for (let k = 0; k < n; k++) { const x = rng.next(), y = rng.next(), q = least + (most - least) * rng.next() ** 3; for (const g of mine ? sheets : [c]) { g.fillStyle = g === c ? colour : '#fff'; g.beginPath(); g.ellipse(x, y, q, q * r(0.4, 1.4), r(0, 3), 0, 7); g.fill(); } } };
  const holes = (n) => { for (let k = 0; k < n; k++) { const x = r(0.08, 0.92), y = r(0.1, 0.9); for (const [q, col] of /** @type {[number, string][]} */ ([[0.024, '#7a3b1c'], [0.014, '#0c0a08']])) for (const g of sheets) { g.fillStyle = g === c ? col : '#fff'; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); } } };
  const runs = (n, colour) => { for (let k = 0; k < n; k++) box(rng.next(), r(0, 0.7), r(0.004, 0.03), r(0.08, 0.5), colour, false); };
  square(SKIN.plain, () => { box(0, 0, 1, 1, '#f0f0f0', false); wear(260, 'rgba(90,70,50,0.12)', 0.01, 0.09, false); });
  square(SKIN.iron, () => { box(0, 0, 1, 1, '#d8d8d8', false); for (let k = 0; k < 16; k++) { const g = c.createLinearGradient(k / 16, 0, (k + 1) / 16, 0); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0.55)'); c.fillStyle = g; c.fillRect(k / 16, 0, 1 / 16, 1); } runs(34, 'rgba(120,56,22,0.5)'); });
  square(SKIN.planks, () => { for (let k = 0; k < 8; k++) { const l = r(66, 98); box(0, k / 8, 1, 1 / 8, `hsl(30 12% ${l}%)`, false); box(0, k / 8, 1, 0.01, 'rgba(20,14,8,0.8)', false); for (let j = 0; j < 26; j++) box(rng.next(), k / 8 + rng.next() * 0.12, r(0.05, 0.4), 0.004, 'rgba(50,34,20,0.3)', false); } });
  square(SKIN.wall, () => { box(0, 0, 1, 1, '#f2ece0', false); wear(160, 'rgba(150,110,80,0.16)', 0.02, 0.15, false); for (let k = 0; k < 7; k++) { const x = rng.next(), y = r(0.5, 1); box(x, y, r(0.05, 0.2), r(0.03, 0.12), '#a8765068'); } runs(14, 'rgba(140,95,60,0.18)'); });
  square(SKIN.gas, () => { box(0, 0, 1, 1, '#a62a1c'); box(0.05, 0.05, 0.9, 0.9, '#e2d6b8'); text('GAS', 0.62, 50, '#a62a1c'); text('ICE COLD BEER (SOLD OUT)', 0.82, 9, '#2f4a5c', 'Arial, sans-serif', 0.8); wear(60, '#8a5a36', 0.006, 0.05); holes(6); });
  square(SKIN.last, () => { box(0, 0, 1, 1, '#d9cba6'); text('LAST GAS', 0.36, 24, '#28506a'); text('FOR 1000 MILES', 0.60, 14, '#28506a'); text('(IN 1974)', 0.84, 13, '#a62a1c'); wear(50, '#a58a62', 0.006, 0.06); holes(4); });
  square(SKIN.pump, () => { box(0, 0, 1, 1, '#b3402a'); box(0.12, 0.06, 0.76, 0.3, '#ddd3bb'); box(0.18, 0.11, 0.64, 0.08, '#1b1a18'); text('0 0 0 0', 0.18, 8, '#e8dcc0', 'monospace', 0.6); box(0.18, 0.23, 0.64, 0.08, '#1b1a18'); text('SUPER', 0.55, 17, '#ddd3bb'); wear(90, '#7d4a2c', 0.008, 0.05); runs(12, 'rgba(90,42,18,0.6)'); });
  square(SKIN.window, () => { box(0, 0, 1, 1, '#cfc2a8'); box(0.07, 0.07, 0.86, 0.86, '#14181a'); for (let k = 0; k < 6; k++) { c.strokeStyle = 'rgba(190,205,205,0.5)'; c.lineWidth = 0.008; c.beginPath(); c.moveTo(0.6, 0.4); c.lineTo(0.6 + Math.cos(k * 1.1) * 0.5, 0.4 + Math.sin(k * 1.1) * 0.5); c.stroke(); } box(0.09, 0.62, 0.5, 0.29, 'rgba(170,190,195,0.30)'); box(0.48, 0.07, 0.04, 0.86, '#cfc2a8'); });
  square(SKIN.arrow, () => { box(0, 0, 1, 1, '#d8ccb0'); for (const g of sheets) { g.fillStyle = g === c ? '#b5301f' : '#fff'; for (const x of [0.06, 0.50]) { g.beginPath(); g.moveTo(x + 0.26, 0.10); g.lineTo(x + 0.44, 0.10); g.lineTo(x + 0.20, 0.5); g.lineTo(x + 0.44, 0.9); g.lineTo(x + 0.26, 0.9); g.lineTo(x, 0.5); g.fill(); } } wear(36, '#9c7c56', 0.005, 0.04); holes(5); });
  square(SKIN.stripes, () => { for (let k = 0; k < 8; k++) box(k / 8, 0, 1 / 8, 1, k % 2 ? '#efe6d2' : '#c1442e'); });
  square(SKIN.cloth, () => { box(0, 0, 1, 1, '#fff', false); for (let k = 0; k < 5; k++) box(k / 5 + 0.03, 0, 0.1, 1, '#f1ead8'); });
  square(SKIN.tank, () => { for (let k = 0; k < 18; k++) { const l = r(58, 90); box(k / 18, 0, 1 / 18, 1, `hsl(28 20% ${l}%)`, false); box(k / 18, 0, 0.006, 1, 'rgba(20,12,6,0.8)', false); } for (const y of [0.12, 0.5, 0.86]) box(0, y, 1, 0.025, '#4c2c1a'); runs(16, 'rgba(70,40,22,0.4)'); });
  square(SKIN.bone, () => { box(0, 0, 1, 1, '#f3ebda', false); wear(200, 'rgba(150,120,85,0.25)', 0.006, 0.05, false); });
  square(SKIN.door, () => { box(0, 0, 1, 1, '#4f6e6a'); box(0.12, 0.08, 0.76, 0.36, '#15191a'); box(0.12, 0.52, 0.76, 0.4, '#3f5a57'); box(0.8, 0.5, 0.06, 0.05, '#c9a24a'); wear(50, '#8d8468', 0.005, 0.04); });
  square(SKIN.closed, () => { box(0, 0, 1, 1, '#ded2b4'); text('CLOSED', 0.5, 25, '#8f2418'); text('back in 5 min', 0.76, 13, '#3a3a34', 'Georgia, serif'); wear(26, '#a88f68', 0.005, 0.03); });
  square(SKIN.rust, () => { box(0, 0, 1, 1, '#d4d0c8', false); wear(150, 'rgba(116,52,22,0.35)', 0.02, 0.20, false); wear(70, 'rgba(56,24,12,0.35)', 0.005, 0.07, false); runs(20, 'rgba(96,44,20,0.25)'); });
  const a = c.getImageData(0, 0, size, size).data, b = o.getImageData(0, 0, size, size).data, out = new Uint8Array(a.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, j = ((size - 1 - y) * size + x) * 4; out[j] = a[i]; out[j + 1] = a[i + 1]; out[j + 2] = a[i + 2]; out[j + 3] = b[i]; }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  return t;
}

/** sRGB hex to linear @param {number} hex */
export const dye = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
const WHITE = [1, 1, 1];

export class Build {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.w = []; this.i = []; this.m = new THREE.Matrix4(); this.stack = []; this.v = new THREE.Vector3(); this.q = new THREE.Vector3(); this.sway = 0; }
  /** Everything built inside `fn` stands at x, y, z, turned by yaw (then pitch, then roll) */
  at(x, y, z, yaw, fn, pitch = 0, roll = 0) {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    fn(this); this.m = this.stack.pop(); return this;
  }
  vertex(x, y, z, nx, ny, nz, u, v, c) {
    this.v.set(x, y, z).applyMatrix4(this.m); this.q.set(nx, ny, nz).transformDirection(this.m);
    this.p.push(this.v.x, this.v.y, this.v.z); this.n.push(this.q.x, this.q.y, this.q.z); this.uv.push(u, v); this.c.push(c[0], c[1], c[2]); this.w.push(this.sway);
    return this.p.length / 3 - 1;
  }
  /** Four corners, counter-clockwise from the front, bottom left first */
  quad(a, b, c, d, colour = WHITE, uv = skinUv(SKIN.plain), low = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1, dark = colour.map((k) => k * low);
    const i = [this.vertex(...a, nx / l, ny / l, nz / l, uv[0], uv[1], dark), this.vertex(...b, nx / l, ny / l, nz / l, uv[2], uv[1], dark), this.vertex(...c, nx / l, ny / l, nz / l, uv[2], uv[3], colour), this.vertex(...d, nx / l, ny / l, nz / l, uv[0], uv[3], colour)];
    this.i.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  /** A box standing on y = 0 with its middle at x = z = 0. Front is +z. front: another skin for that side only */
  box(w, h, d, colour = WHITE, skin = SKIN.plain, front = skin) {
    const x = w / 2, z = d / 2, uv = skinUv(skin), low = 0.85;
    this.quad([-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], colour, skinUv(front), low); this.quad([x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z], colour, uv, low);
    this.quad([x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z], colour, uv, low); this.quad([-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z], colour, uv, low);
    this.quad([-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z], colour, uv); this.quad([-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], colour, uv, 0.6);
  }
  /** Rings up the y axis: [y, radius, x, z] */
  turned(rings, sides = 10, colour = WHITE, skin = SKIN.plain) {
    const first = this.p.length / 3, last = rings.length - 1;
    rings.forEach(([y, r, x = 0, z = 0], k) => {
      const a = rings[Math.max(0, k - 1)], b = rings[Math.min(last, k + 1)], up = (a[1] - b[1]) / (b[0] - a[0] || 1e-3), l = Math.hypot(1, up);
      for (let i = 0; i <= sides; i++) { const g = (i / sides) * Math.PI * 2, uv = skinUv(skin, i / sides, k / last, 1, 1); this.vertex(x + Math.cos(g) * r, y, z + Math.sin(g) * r, Math.cos(g) / l, up / l, Math.sin(g) / l, uv[0], uv[1], colour); }
    });
    for (let k = 0; k < last; k++) for (let i = 0; i < sides; i++) { const a = first + k * (sides + 1) + i, b = a + sides + 1; this.i.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  bar(a, b, r, colour = WHITE, sides = 5, skin = SKIN.plain, r1 = r) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1))); this.turned([[0, r], [l, r1], [l, 0.001]], sides, colour, skin); this.m = this.stack.pop();
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.w, 1));
    g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}
