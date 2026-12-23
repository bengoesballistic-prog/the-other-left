// Creases in cloth, kept as a height map in millimetres for one piece of a garment. The same map bends the
// geometry (big folds, silhouettes) and is added to the relief texture (crisp folds), so the two always agree.
import { clouds } from './sheet.js';

const CELL = 2.5;
/** one knob for how rumpled everybody looks */
const GAIN = 1.7;
const T = 256;
/** @type {Float32Array[] | null} */
let warp = null;
const tile = (a, x, y) => a[(((y | 0) % T + T) % T) * T + (((x | 0) % T + T) % T)];

export class Folds {
  /** @param {number} w millimetres around @param {number} h millimetres along @param {boolean} [round] joins up left to right */
  constructor(w, h, round = true) {
    this.w = w; this.h = h; this.round = round;
    this.nx = Math.ceil(w / CELL); this.ny = Math.ceil(h / CELL) + 1;
    this.a = new Float32Array(this.nx * this.ny);
    warp ||= [clouds(T, 4, 4, 0.5, 71), clouds(T, 5, 4, 0.5, 83), clouds(T, 14, 3, 0.55, 97)];
  }

  /**
   * One fold: a rounded ridge with a tuck beside it, dying away at both ends.
   * @param {number} x @param {number} y middle, mm
   * @param {number} angle direction it runs, degrees, 0 = around the limb
   * @param {number} length mm @param {number} width mm @param {number} height mm, negative for a pinched crease
   */
  crease(x, y, angle, length, width, height, bow = 0) {
    const { nx, ny, a, w } = this, c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180), half = length / 2, reach = half + width * 3.2 + Math.abs(bow);
    const [w0, w1] = /** @type {Float32Array[]} */ (warp);
    const j0 = Math.max(0, Math.floor((y - reach) / CELL)), j1 = Math.min(ny - 1, Math.ceil((y + reach) / CELL)), i0 = Math.floor((x - reach) / CELL), i1 = Math.ceil((x + reach) / CELL);
    const kx = w / nx;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (!this.round && (i < 0 || i >= nx)) continue;
      if (this.round && (i - i0) >= nx) break;
      const px = i * kx - x, py = j * CELL - y, along = (px * c + py * s) / half;
      if (along < -1.15 || along > 1.15) continue;
      const wob = (tile(w0, x + i, y + j) - 0.5) * width * 1.5;
      const across = (-px * s + py * c - bow * (along * along - 0.33) + wob) / width;
      if (across < -3.2 || across > 3.2) continue;
      const end = Math.max(0, 1 - along * along), fade = end * end * (0.75 + 0.5 * tile(w1, x + i * 1.7, y - j));
      const ridge = Math.exp(-across * across) - 0.5 * Math.exp(-((Math.abs(across) - 1.55) ** 2) * 1.6);
      a[j * nx + ((i % nx) + nx) % nx] += height * GAIN * fade * ridge;
    }
  }

  /**
   * Cloth pushed together: many folds side by side that wander, split and merge.
   * @param {(x:number,y:number)=>number} mask 0..1 where @param {number} pitch mm from fold to fold
   */
  bunch(mask, angle, pitch, height, wander = 1, seed = 0) {
    const { nx, ny, a, w } = this, c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180), kx = w / nx, [w0, w1, w2] = /** @type {Float32Array[]} */ (warp);
    // the wandering must join up where the cloth meets itself, so noise is read round a circle's worth of tile
    const tx = this.round ? T / nx : 0.9;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = i * kx, y = j * CELL, m = mask(x, y);
      if (m <= 0.002) continue;
      const u = i * tx + seed * 31, v = j * 0.85 + seed * 57;
      let t = (y * c - (this.round && angle ? Math.round((w * s) / pitch) * pitch / w * x : x * s)) / pitch;
      t += (tile(w0, u, v) - 0.5) * 3.4 * wander + (tile(w2, u * 1, v) - 0.5) * 0.9 * wander;
      const f = t - Math.floor(t), ridge = Math.sin(Math.PI * f) ** 0.8 - 0.62;           // round tops, tight valleys
      a[j * nx + i] += m * height * 1.25 * ridge * (0.45 + 1.1 * tile(w1, u, v + 40));
    }
  }

  /** Soft unevenness everywhere. */
  lumps(height, seed = 0) {
    const { nx, ny, a } = this, [w0, w1] = /** @type {Float32Array[]} */ (warp), tx = this.round ? T / nx : 0.8;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) a[j * nx + i] += ((tile(w1, i * tx + seed * 17, j * 1.1 + seed * 29) - 0.5) * 1.6 + (tile(w0, i * tx, j * 2.1 + seed) - 0.5) * 0.7) * height;
  }

  /** Flatten where something presses on the cloth. */
  press(mask) { const { nx, ny, a, w } = this, kx = w / nx; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) a[j * nx + i] *= 1 - mask(i * kx, j * CELL); }

  /** Height at a spot, mm. */
  at(x, y) {
    const { nx, ny, a } = this;
    let gx = (x / this.w) * nx, gy = y / CELL;
    gy = gy < 0 ? 0 : gy > ny - 1.001 ? ny - 1.001 : gy;
    if (this.round) gx = ((gx % nx) + nx) % nx; else gx = gx < 0 ? 0 : gx > nx - 1.001 ? nx - 1.001 : gx;
    const i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, i1 = i + 1 >= nx ? (this.round ? 0 : nx - 1) : i + 1, o = j * nx, q = o + nx;
    return (a[o + i] * (1 - fx) + a[o + i1] * fx) * (1 - fy) + (a[q + i] * (1 - fx) + a[q + i1] * fx) * fy;
  }

  /** Adds one line of the map, times `much`, into `out`: n samples `step` mm apart, y mm down. */
  row(out, from, n, y, step, much) {
    const { nx, ny, a } = this, gy = Math.min(ny - 1.001, Math.max(0, y / CELL)), j = gy | 0, fy = gy - j, o = j * nx, q = o + nx, s = (step / this.w) * nx;
    for (let i = 0, g = 0; i < n; i++, g += s) {
      const c = Math.min(nx - 1, g | 0), d = c + 1 >= nx ? (this.round ? 0 : c) : c + 1, fx = g - c;
      out[from + i] += much * ((a[o + c] * (1 - fx) + a[o + d] * fx) * (1 - fy) + (a[q + c] * (1 - fx) + a[q + d] * fx) * fy);
    }
  }
}
