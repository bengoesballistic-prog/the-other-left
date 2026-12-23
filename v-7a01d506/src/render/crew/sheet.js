// Painting cloth and leather. A Sheet is one texture page measured in millimetres, painted in three layers at once:
//   color    what it looks like
//   height   what sticks out (128 = level)
//   stuff    red: how grainy, green: how rough, blue: 0 suede grain .. 255 knitted ribs
// `finish` bakes them into two textures: the colour map, and a relief map holding slope x, slope y, roughness, cavity.
import * as THREE from '../../../vendor/three.module.js';
import { hash2 } from '../../core/math.js';

/** one full step of the height layer, black to white, in millimetres */
const HEIGHT_MM = 3.2;

const canvas = (w, h) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }));
};

/** Tileable soft noise, 0..1. */
export function clouds(size, cells, octaves, gain, seed, squash = 1) {
  const out = new Float32Array(size * size);
  let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const cy = Math.round(cells * 2 ** o), cx = Math.max(1, Math.round(cy / squash));
    if (cy > size / 2) break;
    const row = new Float32Array(cx + 1), at = new Int32Array(size), w = new Float32Array(size);
    for (let x = 0; x < size; x++) { const g = (x * cx) / size, f = g - (g | 0); at[x] = g | 0; w[x] = f * f * (3 - 2 * f); }
    for (let y = 0; y < size; y++) {
      const g = (y * cy) / size, j = g | 0, f = g - j, k = f * f * (3 - 2 * f), j1 = (j + 1) % cy;
      for (let i = 0; i < cx; i++) row[i] = hash2(i, j, seed + o) * (1 - k) + hash2(i, j1, seed + o) * k;
      row[cx] = row[0];
      for (let x = 0; x < size; x++) { const i = at[x]; out[y * size + x] += amp * (row[i] + (row[i + 1] - row[i]) * w[x]); }
    }
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

const T = 256;
/** shared noise tiles, made once @type {{soft:Float32Array, grit:Float32Array, patchy:Float32Array} | null} */
let tiles = null;
export function noiseTiles() {
  if (!tiles) tiles = { soft: clouds(T, 5, 5, 0.55, 11), grit: clouds(T, 60, 2, 0.7, 23), patchy: clouds(T, 9, 4, 0.6, 37) };
  return tiles;
}

/** Noise as a see-through ink, for staining the colour layer. */
function inkTile(data, lo, hi, rgb, strength) {
  const g = canvas(T, T), im = g.createImageData(T, T);
  for (let i = 0; i < T * T; i++) {
    let k = (data[i] - lo) / (hi - lo); k = k < 0 ? 0 : k > 1 ? 1 : k;
    im.data[i * 4] = rgb[0]; im.data[i * 4 + 1] = rgb[1]; im.data[i * 4 + 2] = rgb[2]; im.data[i * 4 + 3] = 255 * k * strength;
  }
  g.putImageData(im, 0, 0);
  return g.canvas;
}

export class Sheet {
  /** @param {number} px width in pixels @param {number} mmW @param {number} mmH */
  constructor(px, mmW, mmH = mmW) {
    this.k = px / mmW;
    this.w = px; this.h = Math.round(mmH * this.k);
    this.color = canvas(this.w, this.h); this.height = canvas(this.w, this.h); this.stuff = canvas(this.w, this.h);
    this.height.fillStyle = 'rgb(128,128,128)'; this.height.fillRect(0, 0, this.w, this.h);
    this.stuff.fillStyle = 'rgb(120,220,0)'; this.stuff.fillRect(0, 0, this.w, this.h);
    this.layers = [this.color, this.height, this.stuff];
    for (const g of this.layers) { g.lineJoin = 'round'; g.lineCap = 'round'; }
    /** more relief to add when finishing, for cloth folds @type {((f:Float32Array, w:number, h:number, k:number)=>void)[] | null} */
    this.extra = null;
  }

  /**
   * Paint inside one chart with the origin at its corner. Units are millimetres of the real thing.
   * @param {number[]} chart x, y, width, height on the page @param {(w:number,h:number)=>void} fn
   * @param {number[]} [real] width and height of the real piece, if the page holds it at another scale
   */
  at(chart, fn, real = null) {
    const [x, y, cw, ch] = chart, { k } = this, w = real ? real[0] : cw, h = real ? real[1] : ch;
    for (const g of this.layers) {
      g.save();
      g.setTransform((k * cw) / w, 0, 0, (k * ch) / h, x * k, y * k);
      g.beginPath(); g.rect(-0.8, -0.8, w + 1.6, h + 1.6); g.clip();
    }
    fn(w, h);
    for (const g of this.layers) g.restore();
  }

  /** Lay down a material. `path` draws the outline. @param {(g:CanvasRenderingContext2D)=>void} path */
  fill(path, { color = null, grain = null, rough = null, knit = 0, raise = 0, soft = 0 } = {}) {
    if (color) { const g = this.color; g.fillStyle = color; g.beginPath(); path(g); g.fill(); }
    if (grain !== null) { const g = this.stuff; g.fillStyle = `rgb(${grain * 255},${rough * 255},${knit * 255})`; g.beginPath(); path(g); g.fill(); }
    if (raise) this._raise((g) => g.fill(), path, raise, soft);
  }

  /** Adds to the height layer: positive amounts lighten, negative darken. Units are millimetres of relief. */
  _raise(paint, path, mm, soft = 0, width = 0) {
    const g = this.height, a = Math.min(1, Math.abs(mm) / HEIGHT_MM * 2);
    g.save();
    if (width) g.lineWidth = width;
    const tone = mm > 0 ? '255,255,255' : '0,0,0';
    if (soft) {
      // several passes, wide to narrow, make a rounded edge
      const n = 4;
      for (let i = 0; i < n; i++) {
        g.strokeStyle = g.fillStyle = `rgba(${tone},${a / n})`;
        g.beginPath(); path(g);
        if (width) { g.lineWidth = width + soft * 2 * (1 - (i + 0.5) / n); g.stroke(); } else { paint(g); g.lineWidth = soft * 2 * (1 - (i + 0.5) / n); g.stroke(); }
      }
    } else { g.strokeStyle = g.fillStyle = `rgba(${tone},${a})`; g.beginPath(); path(g); paint(g); }
    g.restore();
  }

  /** A line that only changes the relief. */
  ridge(path, mm, width, soft = 0) { this._raise((g) => g.stroke(), path, mm, soft, width); }

  line(path, color, width, { dash = null, alpha = 1 } = {}) {
    const g = this.color; g.save(); g.strokeStyle = color; g.lineWidth = width; g.globalAlpha = alpha; if (dash) { g.setLineDash(dash); g.lineCap = 'butt'; }
    g.beginPath(); path(g); g.stroke(); g.restore();
  }

  /** Two pieces sewn together: a groove, a shadow in it, and a row of thread on one side or both. */
  seam(path, { thread = '#d8cfb8', width = 1.1, depth = 0.8, piping = null, stitch = 1, offset = null, dark = 0.45 } = {}) {
    if (piping) { this.line(path, piping, width * 2.1); this.ridge(path, 0.55, width * 0.9, width * 0.7); return; }
    this.line(path, '#120d08', width * 1.8, { alpha: dark * 0.45 }); this.line(path, '#120d08', width * 0.7, { alpha: dark });
    this.ridge(path, 0.35, width * 3.2, width * 1.2); this.ridge(path, -depth, width * 0.7, width * 0.45);
    if (stitch) this.stitches(offset || path, thread, stitch);
  }

  /** Thread: little raised dashes with a needle hole at each end. */
  stitches(path, thread = '#d8cfb8', size = 1) {
    const on = 2.0 * size, off = 0.9 * size, w = 0.62 * size;
    this.line(path, '#120d08', w * 2.2, { alpha: 0.25 });
    this.line(path, thread, w, { dash: [on, off] });
    this.ridge(path, -0.35 * size, w * 2.6, w);
    const g = this.height; g.save(); g.strokeStyle = 'rgba(255,255,255,0.42)'; g.lineWidth = w; g.lineCap = 'butt'; g.setLineDash([on, off]); g.beginPath(); path(g); g.stroke(); g.restore();
  }

  /** Stains, fading and dirt from tiled noise. @param {'soft'|'grit'|'patchy'} tile @param {number[]} rgb */
  grime(tile, rgb, strength, { lo = 0.45, hi = 0.75, scale = 1, path = null, mode = 'source-over', shift = 0 } = {}) {
    const g = this.color, t = g.getTransform();
    g.save();
    if (path) { g.beginPath(); path(g); g.clip(); }
    g.globalCompositeOperation = /** @type {GlobalCompositeOperation} */ (mode);
    const ink = g.createPattern(inkTile(noiseTiles()[tile], lo, hi, rgb, strength), 'repeat');
    g.setTransform(scale, 0, 0, scale, t.e + shift, t.f + shift * 0.7);
    g.fillStyle = /** @type {CanvasPattern} */ (ink);
    g.fillRect(-4000, -4000, 9000, 9000);
    g.restore();
  }

  /** A soft round smudge. */
  smudge(x, y, r, color, alpha, squash = 1) {
    const g = this.color; g.save(); g.translate(x, y); g.scale(1, squash);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, color); f.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = alpha; g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
  }

  text(str, x, y, size, color, { font = '700 Xpx "Arial Narrow", Arial, sans-serif', align = 'center', raise = 0.35, spacing = 0, turn = 0, alpha = 1 } = {}) {
    for (const g of [this.color, this.height]) {
      if (g === this.height && !raise) continue;
      g.save(); g.translate(x, y); g.rotate(turn); g.font = font.replace('X', String(size)); g.textAlign = /** @type {CanvasTextAlign} */ (align); g.textBaseline = 'middle';
      if ('letterSpacing' in g) g.letterSpacing = `${spacing}px`;
      g.fillStyle = g === this.color ? color : `rgba(255,255,255,${Math.min(1, raise / HEIGHT_MM * 2)})`;
      g.globalAlpha = g === this.color ? alpha : 1;
      g.fillText(str, 0, 0); g.restore();
    }
  }

  /**
   * @param {{ depth?: number, grain?: number, anisotropy?: number, shrink?: number, relief?: THREE.DataTexture | null }} [o]
   *   shrink: work the relief out on a page this many times smaller (cloth folds are soft, stitches stay sharp in the colour)
   *   relief: use this one instead of working it out again (two suits cut from the same pattern)
   * @returns {{ map: THREE.Texture, relief: THREE.DataTexture }}
   */
  finish({ depth = 1, grain = 0.16, anisotropy = 8, shrink = 1, relief: shared = null } = {}) {
    const map = new THREE.CanvasTexture(this.color.canvas);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = anisotropy;
    if (shared) return { map, relief: shared };
    const { extra } = this, w = Math.round(this.w / shrink), h = Math.round(this.h / shrink), k = this.k / shrink;
    const read = (/** @type {CanvasRenderingContext2D} */ g) => { if (shrink === 1) return g.getImageData(0, 0, w, h).data; const s = canvas(w, h); s.imageSmoothingQuality = 'high'; s.drawImage(g.canvas, 0, 0, w, h); return s.getImageData(0, 0, w, h).data; };
    const H = read(this.height), M = read(this.stuff), { grit, soft } = noiseTiles();
    const f = new Float32Array(w * h), s = HEIGHT_MM / 255, ribX = new Float32Array(w), g255 = grain / 255;
    for (let x = 0; x < w; x++) ribX[x] = Math.sin(x * 1.45 * shrink) * 0.5;
    for (let y = 0; y < h; y++) {
      const row = (y & 255) * T, ribY = Math.sin(y * 1.9 * shrink) * 0.32;
      for (let x = 0, i = y * w, j = i * 4; x < w; x++, i++, j += 4) {
        const t = row + (x & 255), knit = M[j + 2];
        f[i] = (H[j] - 128) * s + ((grit[t] - 0.5) * (1 - knit * 0.00294) * 1.7 + (soft[t] - 0.5) * 1.1 + (ribX[x] + ribY) * knit * 0.00392) * M[j] * g255;
      }
    }
    if (extra) for (const add of extra) add(f, w, h, k);
    // what lies lower than its surroundings gets less light
    const blur = boxBlur(f, w, h, Math.max(2, Math.round(k * 1.6)));
    const out = new Uint8Array(w * h * 4), slope = depth * k * 0.5;
    for (let y = 0; y < h; y++) {
      const up = Math.max(0, y - 1) * w, dn = Math.min(h - 1, y + 1) * w, row = y * w;
      for (let x = 0; x < w; x++) {
        const i = row + x, l = x ? i - 1 : i, r = x < w - 1 ? i + 1 : i, j = i * 4;
        let dx = (f[r] - f[l]) * slope, dy = (f[dn + x] - f[up + x]) * slope;
        const n = 127 / Math.sqrt(dx * dx + dy * dy + 1); dx *= n; dy *= n;
        out[j] = 128 - dx; out[j + 1] = 128 + dy;
        out[j + 2] = M[j + 1];
        const c = 200 + (f[i] - blur[i]) * 210; out[j + 3] = c < 0 ? 0 : c > 255 ? 255 : c;
      }
    }
    const relief = new THREE.DataTexture(out, w, h);
    relief.flipY = true;                       // canvases count rows from the top, like the colour map
    relief.minFilter = THREE.LinearMipmapLinearFilter; relief.magFilter = THREE.LinearFilter; relief.generateMipmaps = true; relief.anisotropy = anisotropy;
    relief.needsUpdate = true;
    return { map, relief };
  }
}

/** Mean over a square, by running sums. */
function boxBlur(src, w, h, r) {
  const a = new Float32Array(src.length), b = new Float32Array(src.length), n = 1 / (r * 2 + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = src[o] * (r + 1); for (let x = 1; x <= r; x++) s += src[o + x];
    for (let x = 0; x < w; x++) { a[o + x] = s * n; s += src[o + (x + r + 1 < w ? x + r + 1 : w - 1)] - src[o + (x > r ? x - r : 0)]; }
  }
  // columns a whole row at a time: far kinder to the memory cache
  const sum = new Float32Array(w);
  for (let x = 0; x < w; x++) sum[x] = a[x] * (r + 1);
  for (let y = 1; y <= r; y++) for (let x = 0, o = y * w; x < w; x++) sum[x] += a[o + x];
  for (let y = 0; y < h; y++) {
    const o = y * w, p = (y + r + 1 < h ? y + r + 1 : h - 1) * w, q = (y > r ? y - r : 0) * w;
    for (let x = 0; x < w; x++) { b[o + x] = sum[x] * n; sum[x] += a[p + x] - a[q + x]; }
  }
  return b;
}
