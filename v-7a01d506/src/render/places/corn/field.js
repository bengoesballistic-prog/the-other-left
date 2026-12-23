// Where the corn stands, as pictures: how deep in the crop a spot is, and how high you would have to reach there to touch sunlight.
// The sun is low and the crop is taller than the car, so most of the road lies in shade. This works that out once, for the whole map,
// at any distance; the shadow map only adds the leaves close by.
import * as THREE from '../../../../vendor/three.module.js';
import { clamp, lerp } from '../../../core/math.js';
import { SUN_DIR } from '../../look.js';

export const CROP = 2.55;                  // m, how high ordinary corn stands
const SPAN = 9;                            // m of depth the picture can hold: 0 = this far out in the open, 1 = this deep in the crop
const cache = new WeakMap();

/** @param {import('../../../types').Stage} stage @returns {Field} */
export function getField(stage) {
  let f = cache.get(stage);
  if (!f) cache.set(stage, (f = new Field(stage)));
  return f;
}

export class Field {
  constructor(stage) {
    this.stage = stage;
    const { nx, nz, h } = stage.grid, d = new Float32Array(nx * nz), pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, { mown, row } = stage.survey;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = stage.minX + i, z = stage.minZ + j, edge = stage.locate(x, z, null, pos).edge;
      d[j * nx + i] = edge > 60 ? 60 : Math.min(edge - row, mown(x, z));
    }
    this.nx = nx; this.nz = nz; this.d = d; this.h = h;
  }

  _read(a, x, z) {
    const { nx, nz, stage } = this, fx = clamp(x - stage.minX, 0, nx - 1.001), fz = clamp(z - stage.minZ, 0, nz - 1.001);
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, g = j * nx + i;
    return lerp(lerp(a[g], a[g + 1], tx), lerp(a[g + nx], a[g + nx + 1], tx), tz);
  }
  /** m from the nearest edge of the crop, positive = inside it */
  depth(x, z) { return this._read(this.d, x, z); }
  ground(x, z) { return this._read(this.h, x, z); }

  /** R = height at which the sun gets through (0..1 = -1..4 m above the ground), G = depth. Half a metre per dot, and the matrix that finds it. */
  texture() {
    const { stage, nx, nz } = this, W = nx * 2, H = nz * 2, px = new Uint8Array(W * H * 2);
    const flat = Math.hypot(SUN_DIR.x, SUN_DIR.z), sx = SUN_DIR.x / flat, sz = SUN_DIR.z / flat, rise = SUN_DIR.y / flat, step = 0.6;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = stage.minX + (i + 0.5) / 2, z = stage.minZ + (j + 0.5) / 2, d = this.depth(x, z), y = this.ground(x, z), o = (j * W + i) * 2;
      let top = -1;
      if (d > 4) top = CROP; else for (let t = 0; t < CROP / rise + 1; t += step) {
        const qx = x + sx * t, qz = z + sz * t, thick = this.depth(qx, qz);
        // the first row of leaves lets a good deal through
        if (thick > -0.25) top = Math.max(top, this.ground(qx, qz) - y + CROP * clamp(0.6 + thick * 0.7, 0, 1) - t * rise);
      }
      px[o] = clamp((top + 1) * 51, 0, 255); px[o + 1] = clamp((d / SPAN) * 127.5 + 127.5, 0, 255);
    }
    const t = new THREE.DataTexture(px, W, H, THREE.RGFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return { map: t, frame: new THREE.Vector4(stage.minX, stage.minZ, 1 / nx, 1 / nz) };
  }
}
export const DEPTH_SPAN = SPAN;
