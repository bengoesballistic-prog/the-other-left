// A sheet with everything on it that has holes: sprays of cypress, olive twigs, oleander, palm fronds, dry grass, netting.
// Sixteen squares, painted with a brush at load.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng } from '../../../core/math.js';

export const LEAF = { cypress: 0, olive: 1, pine: 2, oleander: 3, white: 4, scrub: 5, grass: 6, palm: 7, bougain: 8, bark: 9, silhouette: 10, broom: 11, net: 12, bunch: 13, palmBark: 14, agave: 15 };
const GRID = 4;
/** [u0, v0, u1, v1] of a square, v up @param {number} cell */
export const leafUv = (cell) => { const x = cell % GRID, y = Math.floor(cell / GRID), m = 0.004; return [x / GRID + m, 1 - (y + 1) / GRID + m, (x + 1) / GRID - m, 1 - y / GRID - m]; };

const hsl = (h, s, l) => `hsl(${h.toFixed(0)} ${s.toFixed(0)}% ${l.toFixed(0)}%)`;

/** @param {any} renderer @param {number} cell pixels across one square */
export function leafTexture(renderer, cell = 256) {
  const size = cell * GRID, canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true })), rng = new Rng(505), r = (a, b) => rng.range(a, b);
  /** paint one square; inside it x and y go from 0 to 1, y down */
  const square = (k, fn) => { c.save(); c.translate((k % GRID) * cell, Math.floor(k / GRID) * cell); c.beginPath(); c.rect(1, 1, cell - 2, cell - 2); c.clip(); c.scale(cell, cell); c.lineCap = 'round'; fn(); c.restore(); };
  const line = (pts, w, colour) => { c.strokeStyle = colour; c.lineWidth = w; c.beginPath(); c.moveTo(pts[0], pts[1]); if (pts.length === 6) c.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); else c.lineTo(pts[2], pts[3]); c.stroke(); };
  /** a leaf: x, y of its foot, which way, how long, how wide */
  const leaf = (x, y, a, long, wide, colour) => { c.fillStyle = colour; const dx = Math.cos(a), dy = Math.sin(a), px = -dy * wide, py = dx * wide; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + dx * long * 0.5 + px, y + dy * long * 0.5 + py, x + dx * long, y + dy * long); c.quadraticCurveTo(x + dx * long * 0.5 - px, y + dy * long * 0.5 - py, x, y); c.fill(); };
  const flower = (x, y, q, colour) => { for (let k = 0; k < 5; k++) { const a = k * 1.257 + r(0, 1); c.fillStyle = colour; c.beginPath(); c.ellipse(x + Math.cos(a) * q * 0.6, y + Math.sin(a) * q * 0.6, q * 0.62, q * 0.42, a, 0, 7); c.fill(); } c.fillStyle = '#f7e6a0'; c.beginPath(); c.arc(x, y, q * 0.22, 0, 7); c.fill(); };

  square(LEAF.cypress, () => { for (let k = 0; k < 620; k++) { const t = rng.next(), x = 0.5 + (rng.next() - 0.5) * (0.9 - 0.62 * t), y = 0.98 - t * 0.92, out = (x - 0.5) * 1.6; line([x, y, x + out * 0.05, y - 0.03, x + out * 0.09 + r(-0.012, 0.012), y - r(0.04, 0.085)], r(0.006, 0.014), hsl(r(86, 112), r(22, 38), r(9, 26) + 6 * t)); } });
  square(LEAF.silhouette, () => {
    for (let k = 0; k < 2600; k++) { const t = rng.next() ** 0.85, half = 0.135 * Math.sin(Math.PI * Math.min(1, (0.035 + t) ** 0.62)) ** 0.8 + 0.006, off = (rng.next() + rng.next() - 1) * 1.05, x = 0.5 + off * half, y = 0.985 - t * 0.955; line([x, y, x + off * 0.012, y - r(0.012, 0.034)], r(0.004, 0.009), hsl(r(86, 112), r(20, 36), r(8, 19) + 7 * (rng.next() < 0.5 ? 1 : 0) - 5 * Math.abs(off))); }
  });
  square(LEAF.olive, () => {
    for (let b = 0; b < 13; b++) { const a = r(-2.9, -0.24), x0 = 0.5 + r(-0.1, 0.1), y0 = 0.92, l = r(0.45, 0.85), x1 = x0 + Math.cos(a) * l * 0.62, y1 = y0 + Math.sin(a) * l; line([x0, y0, x0 + (x1 - x0) * 0.4, y0 + (y1 - y0) * 0.7, x1, y1], 0.007, '#6b6151');
      for (let k = 0; k < 34; k++) { const t = 0.15 + 0.85 * (k / 34), x = x0 + (x1 - x0) * t * (0.75 + 0.25 * t), y = y0 + (y1 - y0) * t, silver = rng.chance(0.4); leaf(x, y, a + (k % 2 ? 1 : -1) * r(0.4, 1.1), r(0.055, 0.1), 0.0105, silver ? hsl(r(78, 96), r(9, 18), r(48, 64)) : hsl(r(76, 92), r(18, 30), r(24, 40))); } }
  });
  square(LEAF.pine, () => { for (let b = 0; b < 120; b++) { const x = r(0.1, 0.9), y = r(0.12, 0.88); if (Math.hypot(x - 0.5, y - 0.5) > 0.42) continue; const l = r(18, 40); for (let k = 0; k < 17; k++) { const a = r(0, 6.28); line([x, y, x + Math.cos(a) * r(0.04, 0.085), y + Math.sin(a) * r(0.04, 0.085)], 0.0042, hsl(r(80, 104), r(28, 44), l * r(0.6, 1))); } } });
  const bush = (hue, sat, light, flowers, many = 330, long = 0.12) => {
    for (let k = 0; k < many; k++) { const a = r(-3.5, 0.36), d = Math.sqrt(rng.next()) * 0.44, x = 0.5 + Math.cos(a) * d, y = 0.62 + Math.sin(a) * d * 1.15; leaf(x, y, a + r(-0.7, 0.7), r(0.5, 1) * long, long * 0.13, hsl(hue + r(-10, 10), sat + r(-8, 8), light * r(0.45, 1.25))); }
    for (const [n, q, colours] of flowers) for (let k = 0; k < n; k++) { const a = r(-3.4, 0.3), d = Math.sqrt(rng.next()) * 0.42, x = 0.5 + Math.cos(a) * d, y = 0.6 + Math.sin(a) * d * 1.1; for (let j = 0; j < 3; j++) flower(x + r(-0.03, 0.03), y + r(-0.03, 0.03), q * r(0.7, 1.1), rng.pick(colours)); }
  };
  square(LEAF.oleander, () => bush(98, 32, 30, [[20, 0.026, ['#e2557f', '#d63a6b', '#f08aa8']]]));
  square(LEAF.white, () => bush(100, 28, 31, [[17, 0.026, ['#f6f0e6', '#fbe9e4']]]));
  square(LEAF.bougain, () => bush(96, 30, 28, [[62, 0.027, ['#b3176f', '#d12784', '#9a1560', '#e0489a']]], 240));
  square(LEAF.scrub, () => bush(72, 22, 38, [], 480, 0.085));
  square(LEAF.broom, () => bush(70, 30, 28, [[46, 0.015, ['#f0c419', '#e4b010', '#f7d850']]], 300, 0.09));
  square(LEAF.grass, () => { for (let k = 0; k < 190; k++) { const x = 0.5 + r(-0.24, 0.24), a = r(-2.3, -0.84), l = r(0.2, 0.95) ** 1.3; line([x, 1, x + Math.cos(a) * l * 0.25, 1 - l * 0.6, x + Math.cos(a) * l * 0.62, 1 + Math.sin(a) * l], r(0.003, 0.0075), hsl(r(38, 56), r(20, 38), r(34, 62))); } });
  square(LEAF.palm, () => { line([0.5, 1, 0.5, 0.5, 0.5, 0.02], 0.02, '#8a7a3e'); for (let k = 0; k < 74; k++) { const t = k / 74, y = 0.98 - t * 0.95, l = 0.44 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86)) ** 0.7; for (const w of [-1, 1]) leaf(0.5, y, -Math.PI / 2 + w * r(0.75, 1.0), l * r(0.85, 1.05), 0.012, hsl(r(74, 92), r(28, 42), r(24, 42))); } });
  square(LEAF.bark, () => { c.fillStyle = '#7d7060'; c.fillRect(0, 0, 1, 1); for (let k = 0; k < 420; k++) { const x = rng.next(), y = rng.next(); line([x, y, x + r(-0.03, 0.03), y + r(0.05, 0.2), x + r(-0.03, 0.03), y + r(0.1, 0.3)], r(0.004, 0.02), hsl(r(26, 40), r(8, 18), r(20, 58))); } });
  square(LEAF.palmBark, () => { c.fillStyle = '#84715a'; c.fillRect(0, 0, 1, 1); for (let y = 0; y < 12; y++) for (let x = -1; x < 6; x++) leaf((x + (y % 2) / 2 + 0.5) / 5, (y + 1.2) / 12, -Math.PI / 2, 0.17, 0.09, hsl(r(28, 38), r(16, 26), r(28, 54))); });
  square(LEAF.net, () => { c.strokeStyle = '#9a9c98'; c.lineWidth = 0.007; const q = 10; for (let k = -q; k <= 2 * q; k++) { c.beginPath(); c.moveTo(k / q, 0); c.lineTo(k / q + 1, 1); c.moveTo(k / q, 0); c.lineTo(k / q - 1, 1); c.stroke(); } });
  square(LEAF.bunch, () => { for (let k = 0; k < 60; k++) line([0.5 + r(-0.05, 0.05), 0.98, 0.5 + r(-0.12, 0.12), 0.6, 0.5 + r(-0.34, 0.34), r(0.15, 0.6)], 0.009, hsl(r(92, 116), 34, r(20, 38))); for (let k = 0; k < 34; k++) flower(0.5 + r(-0.34, 0.34), r(0.1, 0.55), r(0.035, 0.06), rng.pick(['#d8447a', '#f4f0e4', '#f4f0e4', '#b8285f', '#f0dc8a', '#8f5fb0'])); });
  square(LEAF.agave, () => { const g = c.createLinearGradient(0, 0, 1, 0); for (const [t, k] of /** @type {[number, string][]} */ ([[0, '#c3b876'], [0.09, '#6f8a78'], [0.3, '#90a893'], [0.5, '#6d8b7c'], [0.75, '#9cb29d'], [0.91, '#6f8a78'], [1, '#c3b876']])) g.addColorStop(t, k); c.fillStyle = g; c.fillRect(0, 0, 1, 1); });

  // What is see-through still has a colour, or every leaf gets a dark rim as soon as it is small
  const img = c.getImageData(0, 0, size, size), d = img.data;
  for (let k = 0; k < GRID * GRID; k++) {
    const x0 = (k % GRID) * cell, y0 = Math.floor(k / GRID) * cell; let R = 0, G = 0, B = 0, n = 0;
    for (let y = y0; y < y0 + cell; y += 2) for (let x = x0; x < x0 + cell; x += 2) { const i = (y * size + x) * 4; if (d[i + 3] > 200) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; } }
    if (n) for (let y = y0; y < y0 + cell; y++) for (let x = x0; x < x0 + cell; x++) { const i = (y * size + x) * 4; if (d[i + 3] < 40) { d[i] = R / n; d[i + 1] = G / n; d[i + 2] = B / n; } }
  }
  const flip = new Uint8Array(d.length); for (let y = 0; y < size; y++) flip.set(d.subarray(y * size * 4, (y + 1) * size * 4), (size - 1 - y) * size * 4);
  const t = new THREE.DataTexture(flip, size, size, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  return t;
}
