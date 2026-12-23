// A small builder's yard: boxes, roofs, tubes and hulls glued into one mesh, and the sheet of plaster, shutters, tiles and stone they
// are papered with. Alpha in that sheet does not mean see-through: it means "this has a colour of its own", and the rest takes the
// colour of whatever is being built.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng } from '../../../core/math.js';

export const SKIN = { plain: 0, blue: 1, green: 2, brown: 3, door: 4, tiles: 5, stone: 6, small: 7, stripes: 8, wood: 9, bar: 10, clock: 11, cloth: 12, milestone: 13, arch: 14, rust: 15 };
const GRID = 4;
export const skinUv = (k, x0 = 0, y0 = 0, x1 = 1, y1 = 1) => { const x = k % GRID, y = Math.floor(k / GRID), m = 0.004, w = 1 / GRID - 2 * m, u = x / GRID + m, v = 1 - (y + 1) / GRID + m; return [u + w * x0, v + w * y0, u + w * x1, v + w * y1]; };

export function skinTexture(renderer, cell = 256) {
  const size = cell * GRID, canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true })), rng = new Rng(909), r = (a, b) => rng.range(a, b);
  // drawn twice: once the colours, once the mask that says which of them are the picture's own
  const own = document.createElement('canvas'); own.width = own.height = size; const o = /** @type {CanvasRenderingContext2D} */ (own.getContext('2d', { willReadFrequently: true })); o.fillStyle = '#000'; o.fillRect(0, 0, size, size);
  const square = (k, fn) => { for (const q of [c, o]) { q.save(); q.translate((k % GRID) * cell, Math.floor(k / GRID) * cell); q.beginPath(); q.rect(0, 0, cell, cell); q.clip(); q.scale(cell, cell); } fn(); c.restore(); o.restore(); };
  const box = (x, y, w, h, colour, mine = true) => { c.fillStyle = colour; c.fillRect(x, y, w, h); if (mine) { o.fillStyle = '#fff'; o.fillRect(x, y, w, h); } };
  const plaster = (dirt = 1) => {
    box(0, 0, 1, 1, '#f4f4f4', false);
    for (let k = 0; k < 60 * dirt; k++) { const g = c.createRadialGradient(0, 0, 0, 0, 0, 1), q = r(0.04, 0.2); c.save(); c.translate(rng.next(), rng.next()); c.scale(q, q * r(0.6, 1.8)); g.addColorStop(0, `rgba(120,105,85,${r(0.02, 0.08)})`); g.addColorStop(1, 'rgba(120,105,85,0)'); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); }
    for (let k = 0; k < 500; k++) box(rng.next(), rng.next(), 0.006, 0.006, `rgba(${rng.chance(0.5) ? '255,255,255' : '90,80,70'},0.10)`, false);
  };
  const window_ = (paint, dark, x = 0.33, y = 0.24, w = 0.34, h = 0.5) => {
    plaster();
    box(x - 0.03, y - 0.035, w + 0.06, h + 0.06, 'rgba(255,255,255,0.55)', false); box(x, y, w, h, '#20262b'); box(x, y, w, 0.05, '#0d1114');
    c.fillStyle = 'rgba(150,185,205,0.35)'; c.fillRect(x + 0.02, y + 0.12, w * 0.4, h * 0.4); box(x + w / 2 - 0.009, y, 0.018, h, '#d8d2c4'); box(x, y + h * 0.42, w, 0.014, '#d8d2c4');
    box(x - 0.05, y + h, w + 0.1, 0.035, '#cfc7b6'); box(x - 0.05, y + h + 0.035, w + 0.1, 0.02, 'rgba(60,50,40,0.45)', false);
    for (const side of [x - w * 0.52, x + w * 1.02]) { box(side + 0.012, y + 0.012, w * 0.5, h, 'rgba(50,40,30,0.4)', false); box(side, y, w * 0.5, h, paint); for (let k = 0; k < 17; k++) box(side + 0.018, y + 0.02 + k * (h - 0.04) / 17, w * 0.5 - 0.036, 0.009, dark); }
    // rain has run down from the sill for a hundred years
    for (let k = 0; k < 7; k++) box(x - 0.04 + rng.next() * (w + 0.08), y + h + 0.035, r(0.008, 0.02), r(0.05, 0.2), 'rgba(110,95,75,0.13)', false);
  };
  square(SKIN.plain, () => plaster());
  square(SKIN.blue, () => window_('#2f6d9e', '#1f4c72')); square(SKIN.green, () => window_('#3f7a55', '#2a5539')); square(SKIN.brown, () => window_('#7a4a2e', '#54301d'));
  square(SKIN.small, () => { plaster(); box(0.42, 0.34, 0.16, 0.2, '#1c2126'); box(0.40, 0.54, 0.2, 0.025, '#cfc7b6'); });
  square(SKIN.door, () => { plaster(); box(0.30, 0.17, 0.4, 0.83, '#cbbfa8'); box(0.34, 0.21, 0.32, 0.79, '#35607c'); for (const x of [0.36, 0.51]) for (const y of [0.26, 0.5, 0.74]) { box(x, y, 0.13, 0.19, '#28506a'); box(x + 0.01, y + 0.01, 0.11, 0.17, '#3e6d8a'); } box(0.60, 0.62, 0.025, 0.025, '#d9b54a'); });
  square(SKIN.arch, () => { plaster(); c.fillStyle = '#c4b79e'; c.beginPath(); c.arc(0.5, 0.42, 0.3, Math.PI, 0); c.lineTo(0.8, 1); c.lineTo(0.2, 1); c.fill(); o.fillStyle = '#fff'; o.beginPath(); o.arc(0.5, 0.42, 0.3, Math.PI, 0); o.lineTo(0.8, 1); o.lineTo(0.2, 1); o.fill(); c.fillStyle = '#1b1712'; c.beginPath(); c.arc(0.5, 0.42, 0.24, Math.PI, 0); c.lineTo(0.74, 1); c.lineTo(0.26, 1); c.fill(); });
  square(SKIN.tiles, () => {
    box(0, 0, 1, 1, '#8a4a2c');
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) { const l = r(38, 58), h = r(12, 24), s = r(38, 58); box(x / 10 + 0.008, y / 10, 0.084, 0.1, `hsl(${h} ${s}% ${l}%)`); const g = c.createLinearGradient(x / 10, 0, (x + 1) / 10, 0); g.addColorStop(0, 'rgba(40,15,5,0.65)'); g.addColorStop(0.3, 'rgba(255,220,180,0.22)'); g.addColorStop(0.75, 'rgba(60,20,5,0.05)'); g.addColorStop(1, 'rgba(40,15,5,0.7)'); c.fillStyle = g; c.fillRect(x / 10, y / 10, 0.1, 0.1); box(x / 10, y / 10 + 0.085, 0.1, 0.015, 'rgba(45,18,8,0.55)'); }
  });
  square(SKIN.stone, () => {
    box(0, 0, 1, 1, '#9a8d74', false);
    for (let y = 0; y < 7; y++) { let x = -r(0, 0.15); while (x < 1) { const w = r(0.10, 0.24), l = r(72, 92); c.fillStyle = `hsl(${r(30, 44)} ${r(8, 20)}% ${l}%)`; c.beginPath(); c.roundRect(x + 0.008, y / 7 + 0.008, w - 0.016, 1 / 7 - 0.016, 0.022); c.fill(); for (let k = 0; k < 12; k++) box(x + 0.01 + rng.next() * (w - 0.03), y / 7 + 0.012 + rng.next() * 0.11, 0.01, 0.008, `rgba(70,55,40,${r(0.1, 0.35)})`, false); x += w; } }
  });
  square(SKIN.stripes, () => { for (let k = 0; k < 8; k++) box(k / 8, 0, 1 / 8, 1, k % 2 ? '#f3ede0' : '#c33a2c'); });
  square(SKIN.cloth, () => { box(0, 0, 1, 1, '#ffffff', false); for (let k = 0; k < 9; k++) box(r(0, 1), 0, r(0.01, 0.05), 1, 'rgba(80,80,100,0.09)', false); });
  square(SKIN.wood, () => { for (let k = 0; k < 8; k++) { const l = r(74, 96); box(k / 8, 0, 1 / 8, 1, `hsl(34 14% ${l}%)`, false); box(k / 8, 0, 0.008, 1, 'rgba(30,20,10,0.6)', false); for (let j = 0; j < 14; j++) box(k / 8 + rng.next() * 0.11, rng.next(), 0.004, r(0.05, 0.3), 'rgba(60,40,20,0.25)', false); } });
  square(SKIN.bar, () => { box(0, 0, 1, 1, '#1d3f5c'); box(0.02, 0.02, 0.96, 0.96, '#e9dfc6'); box(0.04, 0.04, 0.92, 0.92, '#1d3f5c'); c.fillStyle = '#f1e7cd'; c.textAlign = 'center'; c.save(); c.scale(0.01, 0.01); c.font = '700 34px Georgia, serif'; c.fillText('BAR', 50, 42); c.font = 'italic 15px Georgia, serif'; c.fillText('Da Nonno', 50, 64); c.font = '9px Georgia, serif'; c.fillText('no racing drivers', 50, 82); c.restore(); });
  square(SKIN.clock, () => { plaster(); c.fillStyle = '#f7f2e4'; o.fillStyle = '#fff'; for (const q of [c, o]) { q.beginPath(); q.arc(0.5, 0.5, 0.36, 0, 7); q.fill(); } c.strokeStyle = '#2a2620'; c.lineWidth = 0.03; c.stroke(); for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; c.beginPath(); c.moveTo(0.5 + Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.3); c.lineTo(0.5 + Math.cos(a) * 0.25, 0.5 + Math.sin(a) * 0.25); c.stroke(); } c.beginPath(); c.moveTo(0.5, 0.5); c.lineTo(0.5, 0.24); c.moveTo(0.5, 0.5); c.lineTo(0.67, 0.6); c.stroke(); });
  square(SKIN.milestone, () => { box(0, 0, 1, 1, '#f4f0e2'); box(0, 0, 1, 0.42, '#e8b41c'); c.fillStyle = '#1c1a16'; c.textAlign = 'center'; c.save(); c.scale(0.01, 0.01); c.font = '700 26px sans-serif'; c.fillText('SS 02', 50, 32); c.font = '700 34px sans-serif'; c.fillText('PORTO', 50, 68, 92); c.font = '700 18px sans-serif'; c.fillText('piano!', 50, 90); c.restore(); for (let k = 0; k < 60; k++) box(rng.next(), rng.next(), r(0.005, 0.03), r(0.005, 0.02), 'rgba(110,80,50,0.3)'); });
  square(SKIN.rust, () => { box(0, 0, 1, 1, '#e8e8e8', false); for (let k = 0; k < 40; k++) box(rng.next(), rng.next(), r(0.01, 0.06), r(0.02, 0.16), `rgba(130,62,24,${r(0.15, 0.6)})`, false); });

  const a = c.getImageData(0, 0, size, size).data, b = o.getImageData(0, 0, size, size).data, out = new Uint8Array(a.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, j = ((size - 1 - y) * size + x) * 4; out[j] = a[i]; out[j + 1] = a[i + 1]; out[j + 2] = a[i + 2]; out[j + 3] = b[i]; }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  return t;
}

/** sRGB hex to linear */
export const dye = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
const WHITE = [1, 1, 1];

export class Build {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.w = []; this.i = []; this.m = new THREE.Matrix4(); this.stack = []; this.v = new THREE.Vector3(); this.q = new THREE.Vector3(); this.sway = 0; }
  /** Everything built inside `fn` stands at x, y, z, turned by yaw (then pitch, then roll) */
  at(x, y, z, yaw, fn, pitch = 0, roll = 0, scale = 1) {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(scale, scale, scale)));
    fn(this); this.m = this.stack.pop(); return this;
  }
  vertex(x, y, z, nx, ny, nz, u, v, c) {
    this.v.set(x, y, z).applyMatrix4(this.m); this.q.set(nx, ny, nz).transformDirection(this.m);
    this.p.push(this.v.x, this.v.y, this.v.z); this.n.push(this.q.x, this.q.y, this.q.z); this.uv.push(u, v); this.c.push(c[0], c[1], c[2]); this.w.push(this.sway);
    return this.p.length / 3 - 1;
  }
  /** Four corners, counter-clockwise from the front, bottom left first. low: how dark the bottom is */
  quad(a, b, c, d, colour = WHITE, uv = skinUv(SKIN.plain), low = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1, dark = colour.map((k) => k * low);
    const i = [this.vertex(...a, nx / l, ny / l, nz / l, uv[0], uv[1], dark), this.vertex(...b, nx / l, ny / l, nz / l, uv[2], uv[1], dark), this.vertex(...c, nx / l, ny / l, nz / l, uv[2], uv[3], colour), this.vertex(...d, nx / l, ny / l, nz / l, uv[0], uv[3], colour)];
    this.i.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  tri(a, b, c, colour = WHITE, uv = skinUv(SKIN.plain)) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1;
    this.i.push(this.vertex(...a, nx / l, ny / l, nz / l, uv[0], uv[1], colour), this.vertex(...b, nx / l, ny / l, nz / l, uv[2], uv[1], colour), this.vertex(...c, nx / l, ny / l, nz / l, (uv[0] + uv[2]) / 2, uv[3], colour));
  }
  /** A box standing on y = 0 with its middle at x = z = 0. Front is +z */
  box(w, h, d, colour = WHITE, skin = SKIN.plain, low = 0.85) {
    const x = w / 2, z = d / 2, uv = skinUv(skin);
    this.quad([-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], colour, uv, low); this.quad([x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z], colour, uv, low);
    this.quad([x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z], colour, uv, low); this.quad([-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z], colour, uv, low);
    this.quad([-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z], colour, uv);
  }
  /** Rings up the y axis: [y, radius, colour?], or [y, radius x, colour, radius z] */
  turned(rings, sides = 12, colour = WHITE, skin = SKIN.plain, repeat = 1) {
    const first = this.p.length / 3;
    rings.forEach(([y, r, c = colour, rz = r], k) => {
      const a = rings[Math.max(0, k - 1)], b = rings[Math.min(rings.length - 1, k + 1)], up = (a[1] - b[1]) / (b[0] - a[0] || 1e-3), l = Math.hypot(1, up);
      for (let i = 0; i <= sides; i++) { const g = (i / sides) * Math.PI * 2, uv = skinUv(skin, i & 1 && repeat > 1 ? 1 : (i / sides) % 1, k & 1, 1, 1); this.vertex(Math.cos(g) * r, y, Math.sin(g) * rz, Math.cos(g) / l, up / l, Math.sin(g) / l, uv[0], uv[1], c); }
    });
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) { const a = first + k * (sides + 1) + i, b = a + sides + 1; this.i.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  bar(a, b, r, colour = WHITE, sides = 6, r1 = r) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(A, q, new THREE.Vector3(1, 1, 1))); this.turned([[0, 0.001], [0, r], [l, r1], [l, 0.001]], sides, colour); this.m = this.stack.pop();
  }
  /** A roof over w by d, `rise` high, sticking out by `over`. hip: slopes on all four sides */
  roof(w, d, y, rise, over, colour = WHITE, hip = false) {
    const x = w / 2 + over, z = d / 2 + over, drop = (rise * over) / (d / 2), e = hip ? Math.min(x, z) * 0.9 : 0, uv = skinUv(SKIN.tiles, 0, 0, Math.min(1, w / 8), Math.min(1, d / 7));
    const A = [-x, y - drop, z], B = [x, y - drop, z], C = [x, y - drop, -z], D = [-x, y - drop, -z], P = [-x + e, y + rise, 0], Q = [x - e, y + rise, 0];
    this.quad(A, B, Q, P, colour, uv); this.quad(C, D, P, Q, colour, uv);
    if (hip) { this.tri(B, C, Q, colour, uv); this.tri(D, A, P, colour, uv); }
    // the underside, so that nobody sees the sky through the eaves
    this.quad(D, C, B, A, dye(0x8a7458, 0.6));
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.w, 1));
    g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}
