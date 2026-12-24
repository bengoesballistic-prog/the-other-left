// Where sunlight lands on the forest floor, worked out once from the tree list.
// The real shadow map only reaches about 45 m. Past it the road would suddenly lie in full sun and then grow
// shadows as you arrive. This map continues the same shadows to the horizon, darkens the ground under dense trees,
// and tells the dust where the shafts of light are.
import * as THREE from '../../../vendor/three.module.js';
import { clamp, clamp01, smoothstep } from '../../core/math.js';
import { LOOK, SUN_DIR } from '../look.js';
import { getRoadField } from './field.js';

const CELL = 0.5;           // metres per texel, or a little more where the country is large:
const WIDEST = 4096;        // texels. Not every graphics card takes more
const SKY_CELL = 2;

const cache = new WeakMap();
/** @param {import('../../types').Stage} stage @returns {Canopy} */
export function getCanopy(stage) {
  let c = cache.get(stage);
  if (!c) cache.set(stage, (c = new Canopy(stage)));
  return c;
}

export class Canopy {
  constructor(stage) {
    this.stage = stage;
    /** what casts shade here, by kind, and the light where nothing is planted any more. See LOOK.crowns */
    this.crowns = LOOK.crowns; this.farSun = LOOK.farSun; this.farSky = LOOK.farSky;
    this.minX = stage.minX; this.minZ = stage.minZ;
    const cell = this.cell = Math.max(CELL, (stage.maxX - stage.minX) / WIDEST, (stage.maxZ - stage.minZ) / WIDEST);
    this.w = Math.round((stage.maxX - stage.minX) / cell); this.h = Math.round((stage.maxZ - stage.minZ) / cell);
    /** interleaved: direct sun, open sky. 0..255 */
    this.data = new Uint8Array(this.w * this.h * 2);
    this.hasSun = false;
    this._sky();
  }

  /** Work the sun out from the tree list, unless the forest has already handed over something better. */
  ensureSun() { if (!this.hasSun) { this._sun(); if (this._texture) this._texture.needsUpdate = true; } }

  _sun() {
    const { w, h, data, minX, minZ, stage, cell } = this, { trees, grid } = stage;
    const light = new Float32Array(w * h).fill(1);
    const flat = Math.hypot(SUN_DIR.x, SUN_DIR.z), ax = -SUN_DIR.x / flat, az = -SUN_DIR.z / flat;     // the way shadows fall
    const climb = SUN_DIR.y / flat;                                                                    // rise of a ray per metre travelled
    for (let i = 0; i < trees.n; i++) {
      const kind = trees.kind[i];
      const crown = this.crowns[kind];
      if (crown === undefined || trees.roadDist[i] > 62) continue;
      const tall = trees.h[i], girth = trees.r[i], size = clamp(tall / 17, 0.6, 1.3);
      const reach = crown ? crown.wide * size : girth, tx = trees.x[i], tz = trees.z[i], base = trees.y[i], foot = crown ? crown.foot * tall : tall;
      const long = (tall / climb) * 1.25 + 1, side = reach + 0.4;
      const zEnds = [-side, side, long * az - side, long * az + side];
      const z0 = Math.max(0, Math.floor((tz + Math.min(...zEnds) - minZ) / cell)), z1 = Math.min(h - 1, Math.ceil((tz + Math.max(...zEnds) - minZ) / cell));
      for (let gz = z0; gz <= z1; gz++) {
        const dz = minZ + (gz + 0.5) * cell - tz;
        // the strip |across| < side crosses this row between two x values
        const e0 = (dz * ax - side) / az, e1 = (dz * ax + side) / az, f0 = (-side - dz * az) / ax, f1 = (long - dz * az) / ax;
        const lo = Math.max(Math.min(e0, e1), Math.min(f0, f1)), hi = Math.min(Math.max(e0, e1), Math.max(f0, f1));
        const x0 = Math.max(0, Math.ceil((tx + lo - minX) / cell - 0.5)), x1 = Math.min(w - 1, Math.floor((tx + hi - minX) / cell - 0.5));
        for (let gx = x0; gx <= x1; gx++) {
          const wx = (gx + 0.5) * cell, dx = minX + wx - tx, along = dx * ax + dz * az, across = Math.abs(dx * az - dz * ax);
          const ground = grid.h[Math.min(grid.nz - 1, Math.round((gz + 0.5) * cell)) * grid.nx + Math.min(grid.nx - 1, Math.round(wx))];
          const up = ground - base + along * climb;               // height at which the ray through here passes the trunk
          if (up < -0.3 || up > tall) continue;
          let block = 0;
          if (crown && up > foot - 0.8) {
            const t = clamp01((up - foot) / (tall - foot)), rad = (crown.wide + (crown.top - crown.wide) * t) * size * smoothstep(foot - 0.8, foot + 0.6, up);
            if (across < rad) block = 1 - Math.exp(-crown.solid * 2 * Math.sqrt(rad * rad - across * across));
          }
          if (along > 0 && across < girth + cell / 2) block = Math.max(block, Math.min(1, (girth + cell / 2 - across) / cell) * Math.min(1, (2 * girth) / cell + 0.15));
          light[gz * w + gx] *= 1 - block;
        }
      }
    }
    const field = getRoadField(stage);
    for (let gz = 0, i = 0; gz < h; gz++) for (let gx = 0; gx < w; gx++, i++) {
      const deep = field.near(minX + gx * cell, minZ + gz * cell) > 52 ? smoothstep(52, 70, field.at(minX + gx * cell, minZ + gz * cell)) : 0;
      data[i * 2] = (light[i] * (1 - deep) + this.farSun * deep) * 255;
    }
    this.hasSun = true;
  }

  _sky() {
    const { w, h, data, minX, minZ, stage, cell } = this, { trees } = stage, field = getRoadField(stage);
    const nx = Math.ceil((w * cell) / SKY_CELL) + 1, nz = Math.ceil((h * cell) / SKY_CELL) + 1;
    let cover = new Float32Array(nx * nz);
    for (let i = 0; i < trees.n; i++) {
      const crown = this.crowns[trees.kind[i]];
      if (!crown) continue;
      const gx = Math.round((trees.x[i] - minX) / SKY_CELL), gz = Math.round((trees.z[i] - minZ) / SKY_CELL);
      if (gx >= 0 && gz >= 0 && gx < nx && gz < nz) cover[gz * nx + gx] += (Math.PI * crown.wide * crown.wide * (0.5 + crown.solid)) / (SKY_CELL * SKY_CELL);
    }
    // spread each crown over its neighbourhood
    const r = 2;
    for (let pass = 0; pass < 3; pass++) {
      const t = new Float32Array(nx * nz);
      for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { let s = 0; for (let k = -r; k <= r; k++) s += cover[z * nx + clamp(x + k, 0, nx - 1)]; t[z * nx + x] = s / (2 * r + 1); }
      for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { let s = 0; for (let k = -r; k <= r; k++) s += t[clamp(z + k, 0, nz - 1) * nx + x]; cover[z * nx + x] = s / (2 * r + 1); }
    }
    const open = new Float32Array(nx * nz);
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      // nobody planted trees past 74 m, but the forest is meant to go on
      const deep = smoothstep(52, 70, field.at(minX + x * SKY_CELL, minZ + z * SKY_CELL));
      open[z * nx + x] = Math.exp(-1.05 * cover[z * nx + x]) * (1 - deep) + this.farSky * deep;
    }
    for (let gz = 0; gz < h; gz++) {
      const fz = ((gz + 0.5) * cell) / SKY_CELL, iz = Math.min(nz - 2, Math.floor(fz)), tz = fz - iz;
      for (let gx = 0; gx < w; gx++) {
        const fx = ((gx + 0.5) * cell) / SKY_CELL, ix = Math.min(nx - 2, Math.floor(fx)), tx = fx - ix, g = iz * nx + ix, o = (gz * w + gx) * 2;
        const mix = (a) => (a[g] * (1 - tx) + a[g + 1] * tx) * (1 - tz) + (a[g + nx] * (1 - tx) + a[g + nx + 1] * tx) * tz;
        data[o + 1] = clamp01(mix(open)) * 255;
      }
    }
    // trunks and boulders sit in a little pool of shade
    for (let i = 0; i < trees.n; i++) {
      if (trees.roadDist[i] > 26 || this.crowns[trees.kind[i]] === undefined) continue;
      const rad = trees.r[i] + 0.9, cx = (trees.x[i] - minX) / cell - 0.5, cz = (trees.z[i] - minZ) / cell - 0.5, q = rad / cell;
      for (let gz = Math.max(0, Math.ceil(cz - q)); gz <= Math.min(h - 1, cz + q); gz++) for (let gx = Math.max(0, Math.ceil(cx - q)); gx <= Math.min(w - 1, cx + q); gx++) {
        const d = Math.hypot(gx - cx, gz - cz) / q;
        if (d < 1) data[(gz * w + gx) * 2 + 1] *= 0.45 + 0.55 * d;
      }
    }
  }

  /**
   * Take the light from the forest's own picture (createForest(...).sunMap) instead: its trees are the ones you see.
   * @param {{ read(points: Float32Array): Float32Array }} sunMap
   */
  adopt(sunMap) {
    const { w, h, data, minX, minZ, stage, cell } = this, field = getRoadField(stage), { grid } = stage;
    // only spots with planted trees around are worth asking about
    const where = new Uint32Array(w * h); let n = 0;
    for (let gz = 0, i = 0; gz < h; gz++) for (let gx = 0; gx < w; gx++, i++) {
      if (field.near(minX + (gx + 0.5) * cell, minZ + (gz + 0.5) * cell) > 72) data[i * 2] = this.farSun * 255; else where[n++] = i;
    }
    const points = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const x = ((where[k] % w) + 0.5) * cell, z = (Math.floor(where[k] / w) + 0.5) * cell;
      points[k * 3] = minX + x; points[k * 3 + 2] = minZ + z;
      points[k * 3 + 1] = grid.h[Math.min(grid.nz - 1, Math.round(z)) * grid.nx + Math.min(grid.nx - 1, Math.round(x))];
    }
    const light = sunMap.read(points);
    for (let k = 0; k < n; k++) {
      const deep = smoothstep(52, 70, field.near(points[k * 3], points[k * 3 + 2]));
      data[where[k] * 2] = (light[k] * (1 - deep) + this.farSun * deep) * 255;
    }
    this.hasSun = true;
    if (this._texture) this._texture.needsUpdate = true;
  }

  /** 0 = shade, 1 = full sun, for a point `up` metres above the ground there. */
  sunAt(x, z, up = 0) {
    this.ensureSun();
    // a point in the air is lit if the ray through it reaches the ground in the light
    const k = up / SUN_DIR.y;
    return this._read(x - SUN_DIR.x * k, z - SUN_DIR.z * k, 0);
  }
  /** Share of open sky overhead, 0..1. */
  skyAt(x, z) { return this._read(x, z, 1); }
  _read(x, z, c) {
    const { w, h, data, cell } = this, fx = clamp((x - this.minX) / cell - 0.5, 0, w - 1.01), fz = clamp((z - this.minZ) / cell - 0.5, 0, h - 1.01);
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, g = (iz * w + ix) * 2 + c, n = w * 2;
    return ((data[g] * (1 - tx) + data[g + 2] * tx) * (1 - tz) + (data[g + n] * (1 - tx) + data[g + n + 2] * tx) * tz) / 255;
  }

  /** Red: sun, green: sky. Look it up with (world.xz * uCanopyScale + uCanopyOffset). */
  get texture() {
    if (!this._texture) {
      const t = (this._texture = new THREE.DataTexture(this.data, this.w, this.h, THREE.RGFormat));
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
      t.unpackAlignment = 1; t.anisotropy = 4; t.needsUpdate = true;
    }
    return this._texture;
  }
  /** xy scale, zw offset */
  get transform() {
    const sx = 1 / (this.w * this.cell), sz = 1 / (this.h * this.cell);
    return new THREE.Vector4(sx, sz, -this.minX * sx, -this.minZ * sz);
  }
}
