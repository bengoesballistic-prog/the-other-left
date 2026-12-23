// Noise that repeats without a seam, for textures made at load time.
import { Rng } from '../../core/math.js';

/**
 * Adds one octave of smooth noise (roughly -amp..amp) to a square field. The field wraps in both directions.
 * Works by stretching a small grid of random numbers, which is many times faster than hashing every texel.
 * @param {Float32Array} out size*size
 * @param {number} size
 * @param {number} cells random numbers across the field
 * @param {number} amp
 * @param {Rng} rng
 * @param {number} [cellsY] give a different number to get streaks
 */
export function addOctave(out, size, cells, amp, rng, cellsY = cells) {
  const grid = new Float32Array(cells * cellsY);
  for (let i = 0; i < grid.length; i++) grid[i] = (rng.next() * 2 - 1) * amp;
  // stretch every row sideways first, then blend between rows
  const rows = new Float32Array(cellsY * size);
  for (let x = 0; x < size; x++) {
    const f = (x / size) * cells, i = Math.floor(f), t = f - i, u = t * t * (3 - 2 * t), j = (i + 1) % cells;
    for (let r = 0; r < cellsY; r++) rows[r * size + x] = grid[r * cells + i] * (1 - u) + grid[r * cells + j] * u;
  }
  for (let y = 0; y < size; y++) {
    const f = (y / size) * cellsY, i = Math.floor(f), t = f - i, u = t * t * (3 - 2 * t);
    const a = i * size, b = ((i + 1) % cellsY) * size, o = y * size;
    for (let x = 0; x < size; x++) out[o + x] += rows[a + x] * (1 - u) + rows[b + x] * u;
  }
  return out;
}

/** Several octaves, each twice as fine and `gain` as strong. Roughly -1..1. */
export function fbm(size, cells, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size), rng = new Rng(seed);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves && cells <= size; o++) { addOctave(out, size, cells, amp, rng); total += amp * amp; amp *= gain; cells *= 2; }
  const k = 1.5 / Math.sqrt(total);
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}

/** Box blur that wraps. Two passes make it round enough. */
export function blur(src, size, radius, passes = 2) {
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  const w = 1 / (2 * radius + 1), m = size - 1;               // size is a power of two
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < size; y++) {
      const o = y * size; let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += a[o + (k & m)];
      for (let x = 0; x < size; x++) { b[o + x] = sum * w; sum += a[o + ((x + radius + 1) & m)] - a[o + ((x - radius) & m)]; }
    }
    // columns, walked row by row so memory is read in order
    const sums = new Float32Array(size);
    for (let k = -radius; k <= radius; k++) { const o = (k & m) * size; for (let x = 0; x < size; x++) sums[x] += b[o + x]; }
    for (let y = 0; y < size; y++) {
      const o = y * size, add = ((y + radius + 1) & m) * size, sub = ((y - radius) & m) * size;
      for (let x = 0; x < size; x++) { a[o + x] = sums[x] * w; sums[x] += b[add + x] - b[sub + x]; }
    }
  }
  return a;
}
