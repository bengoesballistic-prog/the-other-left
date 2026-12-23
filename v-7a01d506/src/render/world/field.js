// How far any point is from the road, on a coarse grid that reaches past the edge of the stage.
// Used to decide where detail is worth having, where the forest curtain stands and where the world may stop.

const CELL = 4;
export const WORLD_MARGIN = 72;      // metres of extra ground outside the stage's own height grid
const REACH = 150;

const cache = new WeakMap();

/** @param {import('../../types').Stage} stage @returns {RoadField} */
export function getRoadField(stage) {
  let f = cache.get(stage);
  if (!f) cache.set(stage, (f = new RoadField(stage)));
  return f;
}

class RoadField {
  constructor(stage) {
    this.stage = stage;
    this.minX = stage.minX - WORLD_MARGIN; this.minZ = stage.minZ - WORLD_MARGIN;
    this.maxX = stage.maxX + WORLD_MARGIN; this.maxZ = stage.maxZ + WORLD_MARGIN;
    this.cell = CELL;
    this.nx = Math.ceil((this.maxX - this.minX) / CELL) + 1; this.nz = Math.ceil((this.maxZ - this.minZ) / CELL) + 1;
    const d = (this.d = new Float32Array(this.nx * this.nz).fill(REACH * REACH));
    const r = Math.ceil(REACH / CELL);
    for (let i = 0; i < stage.n; i += 4) {
      const x = stage.px[i], z = stage.pz[i], cx = Math.round((x - this.minX) / CELL), cz = Math.round((z - this.minZ) / CELL);
      for (let gz = Math.max(0, cz - r); gz <= Math.min(this.nz - 1, cz + r); gz++) {
        const dz = this.minZ + gz * CELL - z, dz2 = dz * dz, row = gz * this.nx;
        for (let gx = Math.max(0, cx - r); gx <= Math.min(this.nx - 1, cx + r); gx++) {
          const dx = this.minX + gx * CELL - x, q = dx * dx + dz2;
          if (q < d[row + gx]) d[row + gx] = q;
        }
      }
    }
    for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
  }

  /** The same without blending between grid points: rougher, much faster. */
  near(x, z) {
    const gx = Math.round((x - this.minX) / CELL), gz = Math.round((z - this.minZ) / CELL);
    return this.d[Math.min(Math.max(gz, 0), this.nz - 1) * this.nx + Math.min(Math.max(gx, 0), this.nx - 1)];
  }

  /** Metres to the nearest bit of road centreline, capped at 150. */
  at(x, z) {
    const fx = Math.min(Math.max((x - this.minX) / CELL, 0), this.nx - 1.001), fz = Math.min(Math.max((z - this.minZ) / CELL, 0), this.nz - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, g = iz * this.nx + ix, { d } = this;
    const a = d[g] + (d[g + 1] - d[g]) * tx, b = d[g + this.nx] + (d[g + this.nx + 1] - d[g + this.nx]) * tx;
    return a + (b - a) * tz;
  }
}
