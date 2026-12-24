// Relief and grime textures, computed at load time.
//
// `relief` is one texture array: every layer is a tileable 256 px patch of some material, packed as
//   R,G  slope of the surface   B  brightness (0.5 = no change)   A  roughness change (0.5 = none)
// `grime` is one big tileable patch of unrelated noises used at room scale:
//   R  soft clouds (dust, stains)   G  hard islands (chips, splashes)   B  scratches   A  specks
import * as THREE from '../../../vendor/three.module.js';
import { hash2 } from '../../core/math.js';

const S = 256;

/** Layer numbers in the relief array. */
export const LAYER = Object.freeze({
  PLAIN: 0, GRAIN: 1, FLOCK: 2, BRUSHED: 3, PAINT: 4, RUBBER: 5, RIBS: 6, CLOTH: 7,
  WEBBING: 8, FOAM: 9, PERF: 10, TAPE: 11, CHECKER: 12, PAN: 13, CARD: 14, PLAID: 15,
});
/** Metres covered by one repeat of each layer. */
export const TILE = Object.freeze([0.1, 0.052, 0.04, 0.13, 0.17, 0.08, 0.06, 0.032, 0.05, 0.05, 0.066, 0.045, 0.11, 0.24, 0.1, 0.032]);

const wrap = (i, n) => ((i % n) + n) % n;

/** Tileable value noise: `cx` by `cy` lattice cells across the square, values 0..1. */
function noise(size, cx, cy, seed) {
  const out = new Float32Array(size * size), row = new Float32Array(cx + 1);
  const i0 = new Int32Array(size), f = new Float32Array(size);
  for (let x = 0; x < size; x++) { const g = (x * cx) / size; i0[x] = g | 0; const t = g - i0[x]; f[x] = t * t * (3 - 2 * t); }
  for (let y = 0; y < size; y++) {
    const g = (y * cy) / size, a = g | 0, t = g - a, w = t * t * (3 - 2 * t), b = (a + 1) % cy;
    for (let c = 0; c < cx; c++) row[c] = hash2(c, a, seed) * (1 - w) + hash2(c, b, seed) * w;
    row[cx] = row[0];
    for (let x = 0; x < size; x++) { const k = i0[x]; out[y * size + x] = row[k] + (row[k + 1] - row[k]) * f[x]; }
  }
  return out;
}
/** Several octaves of it, still 0..1. */
function clouds(size, cells, octaves, gain, seed, stretch = 1) {
  const out = new Float32Array(size * size); let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const c = cells << o; if (c > size / 2) break;
    const n = noise(size, Math.max(1, Math.round(c / stretch)), c, seed + o * 17);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
/** Distance to the nearest and second nearest of n*n scattered points, in cell units. */
function cells(size, n, jitter, seed) {
  const f1 = new Float32Array(size * size), f2 = new Float32Array(size * size), id = new Float32Array(size * size);
  const px = new Float32Array(n * n), py = new Float32Array(n * n), luck = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) luck[i] = hash2(i, 5, seed);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { px[j * n + i] = 0.5 + (hash2(i, j, seed) - 0.5) * jitter; py[j * n + i] = 0.5 + (hash2(i, j, seed + 1) - 0.5) * jitter; }
  for (let y = 0; y < size; y++) {
    const gy = (y * n) / size, cy = gy | 0, rows = [cy ? cy - 1 : n - 1, cy, cy + 1 < n ? cy + 1 : 0];
    for (let x = 0; x < size; x++) {
      const gx = (x * n) / size, cx = gx | 0; let a = 9, b = 9, k = 0;
      for (let j = 0; j < 3; j++) for (let di = -1; di <= 1; di++) {
        const c = cx + di, q = rows[j] * n + (c < 0 ? c + n : c >= n ? c - n : c), dx = c + px[q] - gx, dy = cy + j - 1 + py[q] - gy, d = dx * dx + dy * dy;
        if (d < a) { b = a; a = d; k = q; } else if (d < b) b = d;
      }
      const o = y * size + x; f1[o] = Math.sqrt(a); f2[o] = Math.sqrt(b); id[o] = luck[k];
    }
  }
  return { f1, f2, id };
}
const each = (fn) => { const h = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = fn(x / S, y / S, y * S + x); return h; };
const TAU = Math.PI * 2, sin = Math.sin, abs = Math.abs;
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Writes one layer. `h` is height; `k` how deep it is. `tone` and `gloss` are 0.5-centred, or null. */
function pack(out, layer, h, k, tone, gloss) {
  let o = layer * S * S * 4;
  for (let y = 0; y < S; y++) {
    const up = (y ? y - 1 : S - 1) * S, dn = (y + 1 < S ? y + 1 : 0) * S, row = y * S;
    for (let x = 0; x < S; x++) {
      const c = row + x, dx = (h[row + (x + 1 < S ? x + 1 : 0)] - h[row + (x ? x - 1 : S - 1)]) * k, dy = (h[dn + x] - h[up + x]) * k, l = 127 / Math.sqrt(dx * dx + dy * dy + 1);
      out[o] = 128 - dx * l; out[o + 1] = 128 - dy * l;
      out[o + 2] = tone ? Math.max(0, Math.min(255, tone[c] * 255)) : 128;
      out[o + 3] = gloss ? Math.max(0, Math.min(255, gloss[c] * 255)) : 128;
      o += 4;
    }
  }
}

function buildRelief() {
  const out = new Uint8Array(S * S * 4 * 16), L = LAYER;
  const fine = noise(S, 128, 128, 3), mid = clouds(S, 16, 3, 0.6, 5), soft = clouds(S, 4, 3, 0.55, 9), grit = noise(S, 90, 90, 21);
  const mix = (fn) => each(fn);

  pack(out, L.PLAIN, mix((u, v, i) => mid[i] * 0.6 + fine[i] * 0.12), 1.2, mix((u, v, i) => 0.47 + soft[i] * 0.06), mix((u, v, i) => 0.44 + soft[i] * 0.12));

  { // pebbled plastic: rounded islands with creases between
    const c = cells(S, 26, 0.85, 31), h = mix((u, v, i) => step(0.02, 0.34, c.f2[i] - c.f1[i]) * (0.75 + 0.25 * c.id[i]));
    pack(out, L.GRAIN, h, 1.5, mix((u, v, i) => 0.36 + h[i] * 0.18), mix((u, v, i) => 0.62 - h[i] * 0.2 + fine[i] * 0.05));
  }
  { // flock: short upright fibres, so mostly noise in the normal and a few pale bits of lint
    const a = noise(S, 120, 120, 41), b = noise(S, 64, 64, 43), lint = clouds(S, 24, 2, 0.6, 47);
    pack(out, L.FLOCK, mix((u, v, i) => a[i] * 0.6 + b[i] * 0.5), 1.5, mix((u, v, i) => 0.34 + a[i] * 0.22 + b[i] * 0.1 + step(0.8, 0.86, lint[i]) * 0.25), null);
  }
  { // brushed: long lines along U
    const a = noise(S, 3, 128, 51), b = noise(S, 2, 80, 53), c = noise(S, 9, 128, 57), h = mix((u, v, i) => a[i] * 0.45 + b[i] * 0.35 + c[i] * 0.35);
    pack(out, L.BRUSHED, h, 0.42, mix((u, v, i) => 0.4 + h[i] * 0.18), mix((u, v, i) => 0.28 + h[i] * 0.4));
  }
  { // sprayed paint: orange peel and brush-off hairlines
    const p = clouds(S, 40, 2, 0.5, 61);
    pack(out, L.PAINT, p, 0.13, mix((u, v, i) => 0.47 + soft[i] * 0.07), mix((u, v, i) => 0.42 + soft[i] * 0.18));
  }
  { const p = clouds(S, 60, 2, 0.6, 71); pack(out, L.RUBBER, p, 1.0, mix((u, v, i) => 0.4 + mid[i] * 0.2), mix((u, v, i) => 0.42 + mid[i] * 0.18)); }
  { // floor mat: ribs along U with muck between them
    const h = mix((u, v) => step(0.2, 0.42, abs(((v * 8) % 1) - 0.5) * -1 + 0.62));
    pack(out, L.RIBS, mix((u, v, i) => h[i] + grit[i] * 0.12), 1.8, mix((u, v, i) => 0.34 + h[i] * 0.2 + (1 - h[i]) * mid[i] * 0.3), mix((u, v, i) => 0.6 - h[i] * 0.22));
  }
  { // plain weave
    const h = mix((u, v) => { const x = u * 16, y = v * 16, o = ((x | 0) + (y | 0)) & 1, a = sin((x % 1) * Math.PI), b = sin((y % 1) * Math.PI); return o ? a * (0.55 + 0.45 * b) : b * (0.55 + 0.45 * a); });
    pack(out, L.CLOTH, mix((u, v, i) => h[i] + fine[i] * 0.35), 1.7, mix((u, v, i) => 0.3 + h[i] * 0.22 + fine[i] * 0.1), null);
  }
  { // seat belt webbing: one repeat is one strap width, ribs run along the strap (V)
    const h = mix((u, v) => { const a = abs(sin(u * TAU * 9)), z = sin((v * 24 + (((u * 18) | 0) & 1) * 0.5) * TAU) * 0.5 + 0.5; return a * 0.65 + z * 0.35 - step(0.44, 0.5, abs(u - 0.5)) * 0.6; });
    pack(out, L.WEBBING, h, 1.6, mix((u, v, i) => 0.36 + h[i] * 0.16 + fine[i] * 0.08), null);
  }
  { // closed-cell foam: skin with pin holes and dents
    const c = cells(S, 34, 1, 81), pit = mix((u, v, i) => 1 - step(0.1, 0.34, c.f1[i]) * 1 + 0), d = clouds(S, 6, 2, 0.5, 83);
    pack(out, L.FOAM, mix((u, v, i) => d[i] * 1.6 - pit[i] * step(0.45, 0.8, c.id[i]) * 0.8 + fine[i] * 0.2), 1.1, mix((u, v, i) => 0.5 - pit[i] * step(0.45, 0.8, c.id[i]) * 0.22 + mid[i] * 0.08), null);
  }
  { // headlining: vinyl punched with rows of holes
    const hole = mix((u, v) => { const x = ((u * 12) % 1) - 0.5, y = ((v * 12) % 1) - 0.5; return 1 - step(0.14, 0.24, Math.hypot(x, y)); });
    pack(out, L.PERF, mix((u, v, i) => mid[i] * 0.35 - hole[i] * 0.9), 1.2, mix((u, v, i) => 0.52 - hole[i] * 0.42 + soft[i] * 0.05), null);
  }
  { // cloth tape
    const h = mix((u, v) => abs(sin(u * TAU * 14)) * 0.5 + abs(sin(v * TAU * 14)) * 0.5), w = clouds(S, 3, 3, 0.5, 91, 0.5);
    pack(out, L.TAPE, mix((u, v, i) => h[i] * 0.35 + w[i] * 2.4), 1.1, mix((u, v, i) => 0.42 + h[i] * 0.08 + w[i] * 0.1), mix((u, v, i) => 0.38 + w[i] * 0.24));
  }
  { // tread plate: short bars, alternate ones turned
    const h = mix((u, v) => {
      const gx = u * 6, gy = v * 6, o = ((gx | 0) + (gy | 0)) & 1, x = (gx % 1) - 0.5, y = (gy % 1) - 0.5, a = o ? 0.785 : -0.785;
      const p = x * Math.cos(a) + y * sin(a), q = -x * sin(a) + y * Math.cos(a); return 1 - step(0.7, 1, Math.hypot(p / 0.52, q / 0.15));
    });
    pack(out, L.CHECKER, mix((u, v, i) => h[i] * 1.5 + grit[i] * 0.05), 1.6, mix((u, v, i) => 0.4 + h[i] * 0.14 + mid[i] * 0.04), mix((u, v, i) => 0.62 - h[i] * 0.3 + mid[i] * 0.08));
  }
  { // bare floor pan: dents, weld spatter
    const d = clouds(S, 5, 4, 0.5, 101), c = cells(S, 18, 1, 103);
    pack(out, L.PAN, mix((u, v, i) => d[i] * 3 + step(0.16, 0.08, c.f1[i]) * step(0.7, 0.75, c.id[i]) * 0.7), 1.1, mix((u, v, i) => 0.4 + d[i] * 0.2), mix((u, v, i) => 0.36 + soft[i] * 0.3));
  }
  { const d = clouds(S, 5, 3, 0.5, 111), f = noise(S, 20, 110, 113); pack(out, L.CARD, mix((u, v, i) => d[i] * 2 + f[i] * 0.2), 0.7, mix((u, v, i) => 0.46 + f[i] * 0.05 + soft[i] * 0.04), null); }
  out.copyWithin(L.PLAID * S * S * 4, L.CLOTH * S * S * 4, (L.CLOTH + 1) * S * S * 4);        // same weave, the check pattern is added in the shader

  const tex = new THREE.DataArrayTexture(out, S, S, 16);
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  return tex;
}

function buildGrime() {
  const N = 512, out = new Uint8Array(N * N * 4);
  const a = clouds(N, 3, 6, 0.56, 201), b = clouds(N, 9, 5, 0.62, 211);
  // scratches are easiest to draw, then read back
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }));
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.lineCap = 'round';
  for (let i = 0; i < 190; i++) {
    const x = hash2(i, 0, 7) * N, y = hash2(i, 1, 7) * N, ang = hash2(i, 2, 7) * TAU, len = 12 + hash2(i, 3, 7) ** 3 * 190, bow = (hash2(i, 4, 7) - 0.5) * 30, al = 0.12 + hash2(i, 5, 7) ** 2 * 0.8;
    g.strokeStyle = `rgba(255,255,255,${al})`; g.lineWidth = 0.5 + hash2(i, 6, 7) ** 4 * 1.6;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      const X = x + ox, Y = y + oy, ex = X + Math.cos(ang) * len, ey = Y + sin(ang) * len;
      if (Math.max(X, ex) < -20 || Math.min(X, ex) > N + 20 || Math.max(Y, ey) < -20 || Math.min(Y, ey) > N + 20) continue;
      g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo((X + ex) / 2 - sin(ang) * bow, (Y + ey) / 2 + Math.cos(ang) * bow, ex, ey); g.stroke();
    }
  }
  const px = g.getImageData(0, 0, N, N).data;
  for (let i = 0; i < N * N; i++) {
    out[i * 4] = Math.max(0, Math.min(255, (a[i] - 0.5) * 420 + 128));
    out[i * 4 + 1] = Math.max(0, Math.min(255, (b[i] - 0.5) * 460 + 128));
    out[i * 4 + 2] = px[i * 4];
  }
  // specks: few big, many tiny
  for (let i = 0; i < 1300; i++) {
    const x = hash2(i, 0, 31) * N, y = hash2(i, 1, 31) * N, q = hash2(i, 2, 31), r = 0.6 + q ** 5 * 4.2, v = 255 * (0.4 + 0.6 * hash2(i, 3, 31)), R = Math.ceil(r + 1);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx + (x | 0) - x + 0.5, dy + (y | 0) - y + 0.5), k = (wrap((y | 0) + dy, N) * N + wrap((x | 0) + dx, N)) * 4 + 3;
      if (d < r + 0.5) out[k] = Math.max(out[k], v * Math.min(1, r + 0.5 - d));
    }
  }
  const tex = new THREE.DataTexture(out, N, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}

/** Built once and shared by the cockpit and the windscreen. @type {{relief: any, grime: any} | null} */
let made = null;
export function detailTextures() {
  if (!made) made = { relief: buildRelief(), grime: buildGrime() };
  return made;
}
