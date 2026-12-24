// Heights and normals of the natural ground, carried on past the edge of the stage's own grid.
import { clamp, clamp01, smoothstep } from '../../core/math.js';
import { getRoadField } from './field.js';

const cache = new WeakMap();
/** @param {import('../../types').Stage} stage @returns {Ground} */
export function getGround(stage) {
  let g = cache.get(stage);
  if (!g) cache.set(stage, (g = new Ground(stage)));
  return g;
}

export class Ground {
  constructor(stage) { this.stage = stage; this.field = getRoadField(stage); }

  /** Height at whole metres counted from the stage's corner. May be outside the grid. */
  cell(ix, iz) {
    const { grid, minX, minZ } = this.stage;
    const y = grid.h[clamp(iz, 0, grid.nz - 1) * grid.nx + clamp(ix, 0, grid.nx - 1)];
    // Past the last planted trees the land climbs, so between two trunks you see more forest floor, never an edge.
    if (this.field.near(minX + ix, minZ + iz) < 73) return y;
    return y + smoothstep(76, 128, this.field.at(minX + ix, minZ + iz)) * 11;
  }

  /** Bilinear height at a world position: the same surface the physics uses away from the road. */
  height(x, z) {
    const fx = x - this.stage.minX, fz = z - this.stage.minZ, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const a = this.cell(ix, iz) * (1 - tx) + this.cell(ix + 1, iz) * tx, b = this.cell(ix, iz + 1) * (1 - tx) + this.cell(ix + 1, iz + 1) * tx;
    return a * (1 - tz) + b * tz;
  }

  /** Smooth normal at a grid corner, written to out[0..2]. `step` widens the ruler for coarse cells. */
  cellNormal(ix, iz, step, out) {
    const sx = (this.cell(ix + step, iz) - this.cell(ix - step, iz)) / (2 * step), sz = (this.cell(ix, iz + step) - this.cell(ix, iz - step)) / (2 * step);
    const l = 1 / Math.sqrt(sx * sx + 1 + sz * sz);
    out[0] = -sx * l; out[1] = l; out[2] = -sz * l;
    return out;
  }

  /** The same normals, blended between corners. */
  normal(x, z, out) {
    const fx = x - this.stage.minX, fz = z - this.stage.minZ, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    out[0] = out[1] = out[2] = 0;
    for (let k = 0; k < 4; k++) {
      const w = (k & 1 ? tx : 1 - tx) * (k & 2 ? tz : 1 - tz);
      this.cellNormal(ix + (k & 1), iz + (k >> 1), 1, _n);
      out[0] += _n[0] * w; out[1] += _n[1] * w; out[2] += _n[2] * w;
    }
    const l = 1 / Math.hypot(out[0], out[1], out[2]);
    out[0] *= l; out[1] *= l; out[2] *= l;
    return out;
  }
}
const _n = [0, 0, 0];

/** The ribbon owns the ground this close to the road; the terrain ducks under it. Metres from the road edge. */
export const RIBBON = Object.freeze({ reach: 4.4, overlapFrom: 3.35, overlapTo: 3.8 });

/** How far the terrain is pushed down at a spot the ribbon covers. */
export function duck(edge, s, length) {
  if (edge > RIBBON.overlapFrom + 1) return 0;
  const along = smoothstep(1, 3, Math.min(s, length - s));     // the ribbon has ends
  return 0.012 + 0.6 * along * clamp01((RIBBON.overlapFrom - 0.05 - edge) / 1);
}
