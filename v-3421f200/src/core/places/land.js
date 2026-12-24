// Help for places whose road goes up and down by itself (Piece.climb): land that fits a finished road.
import { clamp, lerp } from '../math.js';

/**
 * The height of the road, spread out over the country round it: smooth, near the road it is the road's own height, between
 * two bits of road something in between, and level far away from everything.
 * @param {{ n: number, px: Float32Array, py: Float32Array, pz: Float32Array }} road
 * @param {{ soft?: number, step?: number, cell?: number, reach?: number }} [o]
 *   soft: m, how much it is smoothed. step: m between the bits of road it looks at. cell: m between the points it works out. reach: m beyond the road
 * @returns {(x: number, z: number) => number}
 */
export function landFrom({ n, px, py, pz }, { soft = 22, step = 6, cell = 8, reach = 110 } = {}) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, px[i]); x1 = Math.max(x1, px[i]); z0 = Math.min(z0, pz[i]); z1 = Math.max(z1, pz[i]); }
  x0 -= reach; z0 -= reach;
  const w = Math.ceil((x1 + reach - x0) / cell) + 1, h = Math.ceil((z1 + reach - z0) / cell) + 1, y = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i * cell, z = z0 + j * cell;
    let sum = 0, all = 0;
    for (let k = 0; k < n; k += step) { const d = (px[k] - x) ** 2 + (pz[k] - z) ** 2 + soft * soft, q = 1 / (d * d); sum += py[k] * q; all += q; }
    y[j * w + i] = sum / all;
  }
  return (x, z) => {
    const fx = clamp((x - x0) / cell, 0, w - 1.001), fz = clamp((z - z0) / cell, 0, h - 1.001), i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, g = j * w + i;
    return lerp(lerp(y[g], y[g + 1], tx), lerp(y[g + w], y[g + w + 1], tx), tz);
  };
}

/** How far inside one of these stretches s is: 0 at the ends, 1 from `ease` metres in, 0 outside. @param {[number, number][] | undefined} ranges */
export function within(ranges, s, ease = 20) {
  let most = 0;
  for (const [a, b] of ranges || []) most = Math.max(most, clamp(Math.min(s - a, b - s) / ease, 0, 1));
  return most;
}
