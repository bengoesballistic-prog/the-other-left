// The two small pictures every effect is made of, painted at load.
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp01, smoothstep } from '../../core/math.js';
import { blur, fbm } from '../world/noise.js';

/** Four billows of dust. Red: how thick, green + blue: which way the surface faces, alpha: a second, finer thickness for tearing it apart with age. */
export function billows(size = 256) {
  const n = size * size, half = size / 2, thick = new Float32Array(n);
  const big = fbm(size, 5, 5, 3301, 0.62), fine = fbm(size, 14, 4, 3302, 0.6);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, u = ((x % half) + 0.5) / half * 2 - 1, v = ((y % half) + 0.5) / half * 2 - 1, r = Math.hypot(u, v);
    // lumps like cauliflower: the ridges of the noise point outward
    const lump = 1 - Math.abs(big[i]) * 0.9;
    thick[i] = clamp01(smoothstep(0.98, 0.25, r + 0.28 * (1 - lump) + 0.1 * fine[i]) * (0.45 + 0.65 * lump));
  }
  const soft = blur(thick, size, 3, 2), out = new Uint8Array(n * 4), m = size - 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = 9;
    const dx = (soft[y * size + ((x - 1) & m)] - soft[y * size + ((x + 1) & m)]) * k, dy = (soft[((y - 1) & m) * size + x] - soft[((y + 1) & m) * size + x]) * k, l = Math.sqrt(1 + dx * dx + dy * dy);
    const u = ((x % half) + 0.5) / half * 2 - 1, v = ((y % half) + 0.5) / half * 2 - 1;
    out[i * 4] = thick[i] * 255;
    // half the small lumps, half the roundness of the whole puff
    out[i * 4 + 1] = clamp01(0.5 + 0.5 * (dx / l * 0.6 + u * 0.55)) * 255; out[i * 4 + 2] = clamp01(0.5 + 0.5 * (dy / l * 0.6 + v * 0.55)) * 255;
    out[i * 4 + 3] = clamp01(0.5 + 0.5 * fine[i]) * 255;
  }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Order matters: the index is the particle's kind. */
export const BIT = Object.freeze({ stone: 0, chip: 1, clod: 2, drop: 3, leaf: 4, leafOld: 5, splinter: 6, needle: 7 });

/** Solid little things in a row of eight cells, grey-shaded so the particle's own colour does the rest. */
export function scraps(cell = 64) {
  const c = document.createElement('canvas'); c.width = cell * 8; c.height = cell;
  const g = c.getContext('2d'), rng = new Rng(88), k = cell / 64;
  const at = (i, draw) => { g.save(); g.beginPath(); g.rect(i * cell, 0, cell, cell); g.clip(); g.translate((i + 0.5) * cell, cell / 2); g.scale(k, k); draw(); g.restore(); };
  const lumpy = (n, r, lo) => { g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, q = r * rng.range(lo, 1); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
  const lit = (x, y, r) => { const s = g.createRadialGradient(-x, -y, 2, 0, 0, r); s.addColorStop(0, '#fff'); s.addColorStop(0.55, '#b4b4b4'); s.addColorStop(1, '#5a5a5a'); return s; };
  at(0, () => { lumpy(7, 28, 0.75); g.fillStyle = lit(8, 10, 30); g.fill(); });
  at(1, () => { lumpy(5, 29, 0.6); g.fillStyle = lit(6, 12, 30); g.fill(); g.strokeStyle = '#e8e8e8'; g.lineWidth = 3; g.beginPath(); g.moveTo(-14, -8); g.lineTo(10, -14); g.stroke(); });
  at(2, () => { lumpy(13, 28, 0.62); g.fillStyle = lit(6, 9, 30); g.fill(); for (let i = 0; i < 16; i++) { g.fillStyle = rng.chance(0.5) ? '#7a7a7a' : '#c8c8c8'; g.fillRect(rng.range(-16, 14), rng.range(-16, 14), 5, 4); } });
  at(3, () => { g.beginPath(); g.moveTo(-29, 0); g.quadraticCurveTo(6, -15, 24, -8); g.quadraticCurveTo(31, 0, 24, 8); g.quadraticCurveTo(6, 15, -29, 0); g.fillStyle = '#a8a8a8'; g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(15, -4, 7, 2.6, 0, 0, 7); g.fill(); });
  for (const i of [4, 5]) at(i, () => {
    g.beginPath(); g.moveTo(-28, 0);
    for (let q = 1; q <= 16; q++) { const u = q / 16, w = Math.sin(Math.pow(u, 0.7) * 3.14) * (i === 4 ? 19 : 14) * (1 + (q & 1 ? 0.12 : -0.04)); g.lineTo(-28 + u * 56, -w); }
    for (let q = 15; q >= 1; q--) { const u = q / 16, w = Math.sin(Math.pow(u, 0.7) * 3.14) * (i === 4 ? 19 : 14) * (1 + (q & 1 ? 0.12 : -0.04)); g.lineTo(-28 + u * 56, w); }
    g.closePath(); g.fillStyle = i === 4 ? '#d0d0d0' : '#a0a0a0'; g.fill();
    g.strokeStyle = i === 4 ? '#fff' : '#d8d8d8'; g.lineWidth = 2; g.beginPath(); g.moveTo(-28, 0); g.lineTo(27, 0); for (let q = -14; q < 18; q += 8) { g.moveTo(q, 0); g.lineTo(q + 8, -10); g.moveTo(q, 0); g.lineTo(q + 8, 10); } g.stroke();
  });
  at(6, () => { g.fillStyle = '#c4c4c4'; g.beginPath(); g.moveTo(-30, -3); g.lineTo(-8, -9); g.lineTo(30, -2); g.lineTo(12, 5); g.lineTo(-24, 6); g.fill(); g.strokeStyle = '#707070'; g.lineWidth = 2; for (let q = -4; q < 5; q += 3) { g.beginPath(); g.moveTo(-26, q); g.lineTo(20, q * 0.5 - 1); g.stroke(); } });
  at(7, () => { g.fillStyle = '#d8d8d8'; g.beginPath(); g.ellipse(0, 0, 30, 4.5, 0, 0, 7); g.fill(); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
