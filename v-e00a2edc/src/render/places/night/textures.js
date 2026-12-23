// Everything this wood is made of, painted once: wet leaves, tarmac, bark, stone, and the sprays of leaves that hang on the trees.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, smoothstep } from '../../../core/math.js';
import { addOctave, fbm } from '../../world/noise.js';

/** Layers of `stuff`: r, g = slope, b = height, a = tone. Metres one tile covers are in METRES. */
export const STUFF = Object.freeze({ oak: 0, beech: 1, stone: 2, tar: 3 });
/** Layers of `leaves`: a closed carpet, and single ones stuck to the road (alpha = there is one) */
export const CARPET = 0, STUCK = 1;
/** Cells of the sheet with sprays of leaves, 4 x 2 */
export const SPRAY = Object.freeze({ oak: 0, beech: 1, ivy: 2, twigs: 3, fern: 4, holly: 5, bramble: 6, drift: 7 });

const AUTUMN = ['#8a3a0c', '#a2470e', '#b8620f', '#c98a1c', '#d2a530', '#7a4a1c', '#5e3616', '#8d5a26', '#4b2c14', '#a86a1e'];

/** The outline of one leaf, tip up, about 1 long. @param {CanvasRenderingContext2D} g @param {'oak' | 'beech' | 'ivy' | 'maple'} kind */
function outline(g, kind) {
  g.beginPath();
  if (kind === 'beech') { g.moveTo(0, 0.5); g.bezierCurveTo(-0.36, 0.2, -0.32, -0.25, 0, -0.5); g.bezierCurveTo(0.32, -0.25, 0.36, 0.2, 0, 0.5); }
  else if (kind === 'oak') {
    g.moveTo(0, 0.5);
    for (const s of [-1, 1]) {
      const p = [[0.10, 0.40], [0.20, 0.26], [0.10, 0.17], [0.29, 0.05], [0.14, -0.06], [0.30, -0.20], [0.13, -0.26], [0.19, -0.40], [0.0, -0.5]], way = s < 0 ? p : [[0.13, -0.26], [0.30, -0.20], [0.14, -0.06], [0.29, 0.05], [0.10, 0.17], [0.20, 0.26], [0.10, 0.40], [0, 0.5]];
      let [x0, y0] = s < 0 ? [0, 0.5] : [0.19, -0.40]; if (s > 0) g.lineTo(x0, y0);
      for (const [x, y] of way) { g.quadraticCurveTo(s * x * 1.12, (y + y0) / 2, s * x, y); x0 = x; y0 = y; }
    }
  } else if (kind === 'ivy') { g.moveTo(0, 0.42); for (const [x, y] of [[-0.18, 0.30], [-0.46, 0.22], [-0.30, 0.0], [-0.30, -0.12], [0, -0.5], [0.30, -0.12], [0.30, 0.0], [0.46, 0.22], [0.18, 0.30], [0, 0.42]]) g.lineTo(x, y); }
  else { g.moveTo(0, 0.5); for (const [x, y] of [[-0.05, 0.22], [-0.38, 0.30], [-0.30, 0.10], [-0.5, -0.08], [-0.24, -0.08], [-0.28, -0.34], [-0.10, -0.22], [0, -0.5], [0.10, -0.22], [0.28, -0.34], [0.24, -0.08], [0.5, -0.08], [0.30, 0.10], [0.38, 0.30], [0.05, 0.22]]) g.lineTo(x, y); }
  g.closePath();
}

const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const sheet = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.lineCap = 'round'; return g; };

/** One leaf with a midrib and a few veins. @param {any} g @param {any} rng @param {any} kind @param {number} x @param {number} y @param {number} size @param {number} turn @param {string} colour */
function leaf(g, rng, kind, x, y, size, turn, colour) {
  g.save(); g.translate(x, y); g.rotate(turn); g.scale(size * rng.range(0.78, 1), size);
  outline(g, kind);
  const a = g.createLinearGradient(-0.35, 0.2, 0.35, -0.2), k = rng.range(0.75, 1.15); a.addColorStop(0, shade(colour, 0.68 * k)); a.addColorStop(0.49, shade(colour, 0.95 * k)); a.addColorStop(0.51, shade(colour, 1.2 * k)); a.addColorStop(1, shade(colour, 0.9 * k));
  g.fillStyle = a; g.fill();
  g.strokeStyle = shade(colour, 0.5 * k); g.lineWidth = 0.035; g.beginPath(); g.moveTo(0, 0.62); g.lineTo(0, -0.44);
  for (let i = -2; i < 3; i++) { g.moveTo(0, i * 0.14 + 0.08); g.lineTo(0.2, i * 0.14 - 0.06); g.moveTo(0, i * 0.14 + 0.08); g.lineTo(-0.2, i * 0.14 - 0.06); }
  g.stroke(); g.restore();
}

/** Leaves seen from above, lying on each other: colour and height, without a seam. @returns {{ rgb: Uint8ClampedArray, high: Uint8ClampedArray }} */
function lying(size, metres, count, seed, closed) {
  const rng = new Rng(seed), g = sheet(size), h = sheet(size), px = size / metres;
  if (closed) { g.fillStyle = '#1d1209'; g.fillRect(0, 0, size, size); }
  h.fillStyle = '#000'; h.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i++) {
    const kind = rng.pick(['oak', 'oak', 'beech', 'beech', 'maple']), long = rng.range(0.055, 0.115) * (kind === 'beech' ? 0.8 : 1) * px, turn = rng.range(0, 6.28), colour = rng.pick(AUTUMN), x = rng.next() * size, y = rng.next() * size, rise = closed ? 0.25 + 0.7 * (i / count) : 0.8, seedling = rng.int(1e6);
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const cx = x + ox, cy = y + oy; if (cx < -long || cy < -long || cx > size + long || cy > size + long) continue;
      if (closed) { g.save(); g.translate(cx + long * 0.07, cy + long * 0.09); g.rotate(turn); g.scale(long * 1.05, long * 1.05); outline(g, /** @type {any} */ (kind)); g.fillStyle = 'rgba(8,4,2,0.55)'; g.fill(); g.restore(); }
      leaf(g, new Rng(seedling), kind, cx, cy, long, turn, closed && i < count * 0.5 ? shade2(colour) : colour);
      h.save(); h.translate(cx, cy); h.rotate(turn); h.scale(long, long); outline(h, /** @type {any} */ (kind));
      const a = h.createLinearGradient(-0.4, 0, 0.4, 0), v = (k) => { const c = Math.round(255 * clamp01(rise * k)); return `rgb(${c},${c},${c})`; };
      a.addColorStop(0, v(1)); a.addColorStop(0.5, v(0.82)); a.addColorStop(1, v(1.04)); h.fillStyle = a; h.fill(); h.restore();
    }
  }
  return { rgb: g.getImageData(0, 0, size, size).data, high: h.getImageData(0, 0, size, size).data };
}
const shade2 = (hex) => { const c = new THREE.Color(hex).multiplyScalar(0.42); return `#${c.getHexString()}`; };

const array = (data, size, layers, srgb, aniso) => {
  const t = new THREE.DataArrayTexture(data, size, size, layers); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
};

/** @param {'low' | 'medium' | 'high'} level @param {number} most anisotropy */
export function leafCarpet(level, most) {
  const size = level === 'low' ? 512 : 1024, n = size * size, m = size - 1, colour = new Uint8Array(n * 8), relief = new Uint8Array(n * 8);
  [lying(size, 1.7, 1500, 11, true), lying(size, 1.7, 118, 12, false)].forEach(({ rgb, high }, layer) => {
    const at = (x, y) => high[((y & m) * size + (x & m)) * 4];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, o = (layer * n + i) * 4, dx = at(x + 1, y) - at(x - 1, y), dy = at(x, y + 1) - at(x, y - 1);
      colour[o] = rgb[i * 4]; colour[o + 1] = rgb[i * 4 + 1]; colour[o + 2] = rgb[i * 4 + 2]; colour[o + 3] = layer ? rgb[i * 4 + 3] : 255;
      relief[o] = clamp01(0.5 + dx / 190) * 255; relief[o + 1] = clamp01(0.5 + dy / 190) * 255; relief[o + 2] = high[i * 4]; relief[o + 3] = 255;
    }
  });
  const aniso = Math.min(most, { low: 4, medium: 8, high: 16 }[level]);
  return { colour: array(colour, size, 2, true, aniso), relief: array(relief, size, 2, false, Math.max(2, aniso / 2)), dispose() { this.colour.dispose(); this.relief.dispose(); } };
}

/** Bark, stone and tarmac: slopes, height and tone. @param {'low' | 'medium' | 'high'} level */
export function stuffTexture(level) {
  const size = level === 'low' ? 256 : 512, n = size * size, m = size - 1, out = new Uint8Array(n * 16);
  const write = (layer, h, tone, steep) => {
    let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, o = (layer * n + i) * 4, k = steep * (size / 512);
      out[o] = clamp01(0.5 + k * (h[y * size + ((x + 1) & m)] - h[y * size + ((x - 1) & m)])) * 255; out[o + 1] = clamp01(0.5 + k * (h[((y + 1) & m) * size + x] - h[((y - 1) & m) * size + x])) * 255;
      out[o + 2] = ((h[i] - lo) / (hi - lo)) * 255; out[o + 3] = clamp01(tone(i)) * 255;
    }
  };
  const grain = (cells, seed, cy = cells) => addOctave(new Float32Array(n), size, cells, 1, new Rng(seed), cy);
  {   // oak: deep furrows that split and meet again
    const a = grain(17, 21, 4), b = grain(29, 22, 7), c = grain(60, 23, 26), d = grain(size / 3, 24), h = new Float32Array(n);
    for (let i = 0; i < n; i++) { const ridge = 1 - Math.abs(a[i] + 0.45 * b[i]) * 1.9; h[i] = 0.75 * smoothstep(-0.1, 0.85, ridge) + 0.18 * c[i] + 0.05 * d[i] + 0.1 * smoothstep(0.75, 0.95, Math.abs(c[i])); }
    write(STUFF.oak, h, (i) => 0.45 + 0.4 * b[i] + 0.2 * d[i], 1.3);
  }
  {   // beech: grey and smooth, with rings of old wrinkles
    const a = fbm(size, 4, 5, 31, 0.5), b = grain(5, 32, 34), c = grain(9, 33, 70), d = grain(size / 3, 34), h = new Float32Array(n);
    for (let i = 0; i < n; i++) h[i] = 0.25 * a[i] + 0.12 * smoothstep(0.35, 0.8, b[i]) - 0.10 * smoothstep(0.55, 0.9, c[i]) + 0.02 * d[i];
    write(STUFF.beech, h, (i) => 0.5 + 0.32 * a[i] + 0.1 * c[i], 1.1);
  }
  {   // stone: lichen in patches, chipped
    const a = fbm(size, 5, 6, 41, 0.6), b = fbm(size, 9, 4, 42, 0.5), d = grain(size / 3, 43), h = new Float32Array(n);
    for (let i = 0; i < n; i++) h[i] = 0.35 * a[i] + 0.12 * Math.abs(b[i]) + 0.05 * d[i];
    write(STUFF.stone, h, (i) => smoothstep(0.15, 0.75, b[i] + 0.4 * a[i]), 1.0);
  }
  {   // tarmac of the last century: chippings that stand proud
    const a = grain(size / 6, 51), b = grain(size / 9, 52), c = fbm(size, 4, 4, 53, 0.5), d = grain(size / 2, 54), h = new Float32Array(n);
    for (let i = 0; i < n; i++) h[i] = 0.5 * smoothstep(-0.1, 0.6, Math.max(a[i], b[i])) + 0.06 * d[i] + 0.1 * c[i];
    write(STUFF.tar, h, (i) => 0.5 + 0.35 * c[i] + 0.35 * a[i], 0.9);
  }
  const t = array(out, size, 4, false, level === 'low' ? 2 : 6); return t;
}

/** Sprays of leaves for cards: 4 x 2 cells, colour and how much of it is there. @param {'low' | 'medium' | 'high'} level */
export function sprays(level, most) {
  const cell = level === 'low' ? 256 : 512, g = sheet(cell * 4, cell * 2), rng = new Rng(77);
  /** draws one cell in units of its own size, 0..1, with y down */
  const cellAt = (i, fn) => { g.save(); g.beginPath(); g.rect((i % 4) * cell + 1, Math.floor(i / 4) * cell + 1, cell - 2, cell - 2); g.clip(); g.translate((i % 4) * cell, Math.floor(i / 4) * cell); g.scale(cell, cell); fn(); g.restore(); };
  const twig = (x0, y0, x1, y1, w, colour = '#241a12') => { g.strokeStyle = colour; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + rng.range(-0.04, 0.04), (y0 + y1) / 2 + rng.range(-0.04, 0.04), x1, y1); g.stroke(); };
  /** a branch from the bottom that forks, with leaves near its ends */
  const branch = (kind, colours, size, much, bare = 0) => {
    const ends = [];
    const grow = (x, y, a, long, w, deep) => { const x1 = x + Math.sin(a) * long, y1 = y - Math.cos(a) * long; twig(x, y, x1, y1, w); if (deep > 0) for (let k = 0; k < 3; k++) { const t = rng.range(0.45, 1); grow(x + (x1 - x) * t, y + (y1 - y) * t, a + rng.range(-0.95, 0.95), long * rng.range(0.5, 0.74), w * 0.6, deep - 1); } if (deep < 3) ends.push([x, y, x1, y1, a]); };
    grow(0.5, 1, rng.range(-0.1, 0.1), 0.42, 0.022, 3);
    for (let i = 0; i < much; i++) { const [x0, y0, x1, y1, a] = rng.pick(ends), t = rng.range(0.1, 1.05); if (rng.next() < bare) continue; const x = x0 + (x1 - x0) * t + rng.range(-0.03, 0.03), y = y0 + (y1 - y0) * t + rng.range(-0.03, 0.03); if (x < 0.05 || x > 0.95 || y < 0.05) continue; leaf(g, rng, kind, x, y, size * rng.range(0.75, 1.2), a + rng.range(-1.6, 1.6), rng.pick(colours)); }
  };
  cellAt(SPRAY.oak, () => branch('oak', ['#8a4a12', '#a8641a', '#7a3f12', '#c08a28', '#6e5a20', '#93701f'], 0.078, 300));
  cellAt(SPRAY.beech, () => branch('beech', ['#b8641a', '#c9861f', '#a04a12', '#d8a838', '#8c4a18'], 0.062, 360));
  cellAt(SPRAY.ivy, () => { for (let k = 0; k < 7; k++) { let x = 0.12 + k * 0.125, y = 1; for (let i = 0; i < 14; i++) { const nx = x + rng.range(-0.05, 0.05), ny = y - 0.075; twig(x, y, nx, ny, 0.008, '#2a2117'); x = nx; y = ny; for (let q = 0; q < 2; q++) leaf(g, rng, 'ivy', x + rng.range(-0.06, 0.06), y + rng.range(-0.04, 0.04), rng.range(0.07, 0.115), rng.range(-1.2, 1.2), rng.pick(['#14260f', '#1c3214', '#0f2010', '#283f1a', '#182a16'])); } } });
  cellAt(SPRAY.twigs, () => branch('beech', ['#8c4a18', '#b8641a'], 0.06, 26));
  cellAt(SPRAY.fern, () => {   // one frond, gone brown, tip up
    for (let i = 0; i < 26; i++) { const y = 0.96 - i * 0.036, w = 0.40 * Math.sin(Math.PI * Math.min(1, 0.16 + i / 27)) ** 0.8; for (const s of [-1, 1]) for (let q = 1; q <= 7; q++) { const t = q / 7, x = 0.5 + s * w * t, yy = y - 0.05 * t + 0.03 * t * t; leaf(g, rng, 'beech', x, yy, 0.055 * (1.1 - 0.6 * t), s * 1.2 + rng.range(-0.3, 0.3), rng.pick(['#7a4a1e', '#8c5a26', '#6b3c16', '#9a6a2c', '#5c4a1c'])); } }
    twig(0.5, 1, 0.5, 0.04, 0.012, '#3a2414');
  });
  cellAt(SPRAY.holly, () => branch('ivy', ['#12301a', '#1c4022', '#0f2716', '#28502a'], 0.085, 260));
  cellAt(SPRAY.bramble, () => { for (let k = 0; k < 5; k++) { let x = 0.2 + k * 0.15, y = 1, a = rng.range(-0.5, 0.5); for (let i = 0; i < 16; i++) { a += rng.range(0.02, 0.2) * (k % 2 ? 1 : -1); const nx = x + Math.sin(a) * 0.065, ny = y - Math.cos(a) * 0.065; twig(x, y, nx, ny, 0.009, '#4a2028'); x = nx; y = ny; if (i > 1) for (const s of [-1, 0, 1]) leaf(g, rng, 'beech', x + s * 0.035, y + rng.range(-0.03, 0.03), 0.065, s * 1.1 + rng.range(-0.4, 0.4), rng.pick(['#3a4a1e', '#54401a', '#6e2f18', '#2f3d1c'])); } } });
  cellAt(SPRAY.drift, () => { for (let i = 0; i < 230; i++) { const x = 0.5 + rng.gauss() * 0.2, y = 0.98 - Math.abs(rng.gauss()) * 0.16 * Math.exp(-(((x - 0.5) / 0.3) ** 2)); leaf(g, rng, rng.pick(['oak', 'beech']), x, y, rng.range(0.065, 0.11), rng.range(0, 6.28), rng.pick(AUTUMN)); } });
  // transparent texels take the colour of the leaves, or every edge gets a dark seam in the distance
  const img = g.getImageData(0, 0, cell * 4, cell * 2), d = img.data;
  for (let q = 0; q < 8; q++) { let r = 0, gr = 0, b = 0, c = 0; const X = (q % 4) * cell, Y = Math.floor(q / 4) * cell; for (let y = 0; y < cell; y += 3) for (let x = 0; x < cell; x += 3) { const o = ((Y + y) * cell * 4 + X + x) * 4; if (d[o + 3] > 128) { r += d[o]; gr += d[o + 1]; b += d[o + 2]; c++; } } for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) { const o = ((Y + y) * cell * 4 + X + x) * 4; if (d[o + 3] < 8) { d[o] = r / c; d[o + 1] = gr / c; d[o + 2] = b / c; } } }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), cell * 4, cell * 2, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(most, 4); t.flipY = false; t.needsUpdate = true;
  return t;
}
