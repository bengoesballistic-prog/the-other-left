// The country beyond what the wheels know: how far everything is from road and lake, and how high the ground is out there.
import { clamp, smoothstep } from '../../../core/math.js';
import { getRoadField } from '../../world/field.js';

const CELL = 4, ROOM = 72, REACH = 150;
/** m from the road and m from the shore at which the forest closes: the lake counts as if it were road, 66 m of it further out */
export const SHORE_IS = 66;

const cache = new WeakMap();
/** @param {import('../../../types').Stage} stage @returns {Land} */
export function landOf(stage) {
  let l = cache.get(stage);
  if (!l) cache.set(stage, (l = new Land(stage)));
  return l;
}

export class Land {
  /** @param {import('../../../types').Stage} stage */
  constructor(stage) {
    this.stage = stage; this.road = getRoadField(stage); this.cell = CELL;
    const { shape, lakeAt } = stage.survey, xs = shape.map((p) => p[0]), zs = shape.map((p) => p[1]);
    // whole metres from the corner of the stage, like everything that builds ground
    this.ox = Math.floor(Math.min(0, Math.min(...xs) - stage.minX) - ROOM); this.oz = Math.floor(Math.min(0, Math.min(...zs) - stage.minZ) - ROOM);
    this.minX = stage.minX + this.ox; this.minZ = stage.minZ + this.oz;
    const maxX = Math.max(stage.maxX, ...xs) + ROOM, maxZ = Math.max(stage.maxZ, ...zs) + ROOM;
    this.wide = Math.ceil(maxX - this.minX); this.deep = Math.ceil(maxZ - this.minZ);
    this.nx = Math.ceil(this.wide / CELL) + 1; this.nz = Math.ceil(this.deep / CELL) + 1;
    const d = (this.d = new Float32Array(this.nx * this.nz).fill(REACH * REACH)), r = Math.ceil(REACH / CELL);
    for (let i = 0; i < stage.n; i += 4) {
      const x = stage.px[i], z = stage.pz[i], cx = Math.round((x - this.minX) / CELL), cz = Math.round((z - this.minZ) / CELL);
      for (let gz = Math.max(0, cz - r); gz <= Math.min(this.nz - 1, cz + r); gz++) {
        const dz = this.minZ + gz * CELL - z, dz2 = dz * dz, row = gz * this.nx;
        for (let gx = Math.max(0, cx - r); gx <= Math.min(this.nx - 1, cx + r); gx++) { const dx = this.minX + gx * CELL - x, q = dx * dx + dz2; if (q < d[row + gx]) d[row + gx] = q; }
      }
    }
    for (let gz = 0, i = 0; gz < this.nz; gz++) for (let gx = 0; gx < this.nx; gx++, i++) {
      const wet = lakeAt(this.minX + gx * CELL, this.minZ + gz * CELL);
      d[i] = Math.min(Math.sqrt(d[i]), wet > 0 ? 0 : SHORE_IS - wet);
    }
  }
  /** m to the nearest road, or that and SHORE_IS to the nearest shore, whichever is less; capped at 150 */
  at(x, z) {
    const fx = clamp((x - this.minX) / CELL, 0, this.nx - 1.001), fz = clamp((z - this.minZ) / CELL, 0, this.nz - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, g = iz * this.nx + ix, { d } = this;
    const a = d[g] + (d[g + 1] - d[g]) * tx, b = d[g + this.nx] + (d[g + this.nx + 1] - d[g + this.nx]) * tx;
    return a + (b - a) * tz;
  }
  /** Height at whole metres counted from the stage's corner, also outside its grid */
  cellAt(ix, iz) {
    const { stage } = this, { grid, minX, minZ } = stage, x = minX + ix, z = minZ + iz;
    const inside = ix >= 0 && iz >= 0 && ix < grid.nx && iz < grid.nz;
    const y = inside ? grid.h[iz * grid.nx + ix] : stage.place.land(x, z, this.seed, 0, 200, 1, 0, stage.survey);
    const far = this.at(x, z);
    // behind the last trees the land climbs, so between two trunks there is more snow, never an edge
    return far < 76 ? y : y + smoothstep(76, 128, far) * 9;
  }
  get seed() { return this.stage.survey.seed; }
  height(x, z) {
    const fx = x - this.stage.minX, fz = z - this.stage.minZ, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const a = this.cellAt(ix, iz) * (1 - tx) + this.cellAt(ix + 1, iz) * tx, b = this.cellAt(ix, iz + 1) * (1 - tx) + this.cellAt(ix + 1, iz + 1) * tx;
    return a * (1 - tz) + b * tz;
  }
  /** Smooth normal at a grid corner. `step` widens the ruler for coarse squares */
  cellNormal(ix, iz, step, out) {
    const sx = (this.cellAt(ix + step, iz) - this.cellAt(ix - step, iz)) / (2 * step), sz = (this.cellAt(ix, iz + step) - this.cellAt(ix, iz - step)) / (2 * step), l = 1 / Math.sqrt(sx * sx + 1 + sz * sz);
    out[0] = -sx * l; out[1] = l; out[2] = -sz * l;
    return out;
  }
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

/** The ribbon of the road owns the ground this close to it; the terrain ducks under it. m from the edge */
export const RIBBON = Object.freeze({ reach: 4.4, overlapFrom: 3.35, overlapTo: 3.8 });
/** How far the terrain is pushed down at a spot the ribbon covers */
export function duck(edge, s, length) {
  if (edge > RIBBON.overlapFrom + 1) return 0;
  return 0.012 + 1.2 * smoothstep(1, 3, Math.min(s, length - s)) * clamp((RIBBON.overlapFrom - 0.05 - edge) / 1, 0, 1);
}
