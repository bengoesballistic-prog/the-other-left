// What the ground is made of at any spot: moss here, leaves under the birches, bare earth on the steep bits.
// Worked out per vertex on the CPU, because it changes slowly and this way it costs the graphics card nothing.
// The road ribbon and the terrain ask the same question here, so the seam between them cannot be seen.
import { clamp01, smoothstep } from '../../core/math.js';
import { fbm } from './noise.js';
import { getCanopy } from './canopy.js';

/** Smooth noise read from a repeating 256x256 tile. Much cheaper than hashing. About -1..1. */
export class NoiseTile {
  constructor(seed, cells = 8, octaves = 4) { this.cells = cells; this.t = fbm(256, cells, octaves, seed); }
  /** x and z in "blobs": one unit is about one hill of the coarsest octave */
  at(x, z) {
    const k = 256 / this.cells; x *= k; z *= k;
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, { t } = this;
    const a = (iz & 255) * 256, b = ((iz + 1) & 255) * 256, i = ix & 255, j = (ix + 1) & 255;
    return (t[a + i] * (1 - fx) + t[a + j] * fx) * (1 - fz) + (t[b + i] * (1 - fx) + t[b + j] * fx) * fz;
  }
}

const cache = new WeakMap();
/** @param {import('../../types').Stage} stage @returns {Masks} */
export function getMasks(stage) {
  let m = cache.get(stage);
  if (!m) cache.set(stage, (m = new Masks(stage)));
  return m;
}

export class Masks {
  constructor(stage) {
    this.stage = stage;
    this.canopy = getCanopy(stage);
    this.big = new NoiseTile(71); this.mid = new NoiseTile(72); this.other = new NoiseTile(73);
    // how many birches stand around: their leaves pile up here
    const cell = 6, nx = Math.ceil((stage.maxX - stage.minX) / cell) + 1, nz = Math.ceil((stage.maxZ - stage.minZ) / cell) + 1;
    const birch = new Float32Array(nx * nz), { trees } = stage;
    for (let i = 0; i < trees.n; i++) {
      if (trees.kind[i] !== 2) continue;
      const fx = (trees.x[i] - stage.minX) / cell, fz = (trees.z[i] - stage.minZ) / cell, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, g = iz * nx + ix;
      birch[g] += (1 - tx) * (1 - tz); birch[g + 1] += tx * (1 - tz); birch[g + nx] += (1 - tx) * tz; birch[g + nx + 1] += tx * tz;
    }
    this.birch = { cell, nx, nz, d: birch };
  }

  _birch(x, z) {
    const { cell, nx, nz, d } = this.birch, fx = (x - this.stage.minX) / cell, fz = (z - this.stage.minZ) / cell;
    if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return 0;
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, g = iz * nx + ix;
    return (d[g] * (1 - tx) + d[g + 1] * tx) * (1 - tz) + (d[g + nx] * (1 - tx) + d[g + nx + 1] * tx) * tz;
  }

  /**
   * Writes eight 0..1 numbers into `out` at `o`:
   *   moss, leaves, grass, bare earth   |   brightness, damp, crown growth, loose stones
   * @param {number} edge metres outside the road edge (negative on the road)
   * @param {number} up y of the ground normal: how level it is
   * @param {number} s metres along the stage, only used on the road
   */
  write(out, o, x, z, edge, up, s) {
    const { big, mid, other } = this;
    const a = big.at(x / 23, z / 23), b = mid.at(x / 7.3, z / 7.3), c = other.at(x / 11, z / 11), d = other.at(x / 47 + 9.3, z / 47);
    const sky = this.canopy.skyAt(x, z), near = 1 - smoothstep(1.2, 4.2, edge + b * 0.9);
    const steep = 1 - smoothstep(0.8, 0.93, up + b * 0.03);
    const leaf = smoothstep(0.35, 1.5, this._birch(x, z) + b * 0.5);
    const grass = near * smoothstep(-0.6, 0.5, a + (sky - 0.5) * 1.6) * (1 - steep * 0.7);
    out[o] = clamp01(smoothstep(-0.35, 0.75, a * 0.7 + b * 0.75 + 0.1) * (1 - 0.75 * near) * (1 - steep * 0.6));
    out[o + 1] = clamp01(leaf * (0.85 + 0.4 * c));
    out[o + 2] = clamp01(grass);
    out[o + 3] = clamp01(Math.max(steep, smoothstep(0.5, 1.1, c + 0.25 * near) * 0.8));
    out[o + 4] = clamp01(0.5 + 0.3 * d + 0.24 * b);
    // damp: hollows and deep shade stay wet, open stretches dry out
    out[o + 5] = clamp01(smoothstep(0.35, 0.95, c * 0.8 + (0.55 - sky) * 0.9 + big.at(s / 31, 4.4) * 0.35));
    out[o + 6] = clamp01(smoothstep(0.1, 0.75, big.at(s / 26, 0.5) * 0.8 + mid.at(s / 7, 2.5) * 0.45 + 0.1));
    out[o + 7] = clamp01(0.5 + 0.55 * big.at(s / 19, 7.7) + 0.25 * b);
  }
}
