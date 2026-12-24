// Finding what a camera can see, nearest first, without asking thousands of trees one by one.
import * as THREE from '../../../vendor/three.module.js';

/** Per instance: 8 numbers, two vec4 attributes called iPos and iDim. */
export const STRIDE = 8;

/** A mesh drawn many times, whose list of places is rewritten whenever the view changes. */
export class Batch {
  /** @param {any} geometry InstancedBufferGeometry @param {any} material @param {number} capacity @param {number} order draw order, solid near things first */
  constructor(geometry, material, capacity, order = 0) {
    this.data = new Float32Array(capacity * STRIDE);
    this.capacity = capacity;
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('iPos', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    geometry.setAttribute('iDim', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    geometry.instanceCount = 0;
    this.geometry = geometry;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;          // the list only ever holds what is in view
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = order;
    this.mesh.receiveShadow = true;
    this.count = 0;
  }
  clear() { this.count = 0; }
  /** @param {Float32Array} from @param {number} i which record */
  add(from, i) {
    if (this.count >= this.capacity) return;
    const d = this.data; let o = this.count++ * STRIDE, s = i * STRIDE;
    d[o++] = from[s++]; d[o++] = from[s++]; d[o++] = from[s++]; d[o++] = from[s++];
    d[o++] = from[s++]; d[o++] = from[s++]; d[o++] = from[s++]; d[o] = from[s];
  }
  /** Copy a run of records in one go. */
  addRun(from, start, end) {
    const n = Math.min(end - start, this.capacity - this.count);
    if (n <= 0) return;
    this.data.set(from.subarray(start * STRIDE, (start + n) * STRIDE), this.count * STRIDE);
    this.count += n;
  }
  commit() {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * STRIDE);
    this.buffer.needsUpdate = true;
  }
  dispose() { this.geometry.dispose(); }
}

/** Records sorted into square cells on the ground. */
export class Cells {
  /**
   * @param {Float32Array} records STRIDE numbers each, x y z first
   * @param {number} n
   * @param {number} size cell size, m
   * @param {number} tall how far things stick up above their ground point
   * @param {number} wide how far they reach sideways
   * @param {number} types if things come in types, records are also grouped by type inside each cell
   * @param {(i: number) => number} [typeOf]
   */
  constructor(records, n, size, tall, wide, types = 1, typeOf = () => 0) {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = records[i * STRIDE], z = records[i * STRIDE + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    if (!n) minX = minZ = maxX = maxZ = 0;
    const nx = Math.floor((maxX - minX) / size) + 1, nz = Math.floor((maxZ - minZ) / size) + 1, count = nx * nz;
    this.minX = minX; this.minZ = minZ; this.nx = nx; this.nz = nz; this.size = size; this.types = types;
    this.tall = tall; this.wide = wide;
    const slots = count * types;
    this.start = new Uint32Array(slots + 1);
    const slot = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const cell = Math.floor((records[i * STRIDE + 2] - minZ) / size) * nx + Math.floor((records[i * STRIDE] - minX) / size);
      slot[i] = cell * types + typeOf(i);
      this.start[slot[i] + 1]++;
    }
    for (let i = 0; i < slots; i++) this.start[i + 1] += this.start[i];
    const next = this.start.slice(0, slots);
    this.records = new Float32Array(n * STRIDE);
    this.low = new Float32Array(count).fill(Infinity); this.high = new Float32Array(count).fill(-Infinity);
    for (let i = 0; i < n; i++) {
      const at = next[slot[i]]++, cell = (slot[i] / types) | 0, y = records[i * STRIDE + 1];
      for (let k = 0; k < STRIDE; k++) this.records[at * STRIDE + k] = records[i * STRIDE + k];
      if (y < this.low[cell]) this.low[cell] = y;
      if (y > this.high[cell]) this.high[cell] = y;
    }
    this.far = new Float32Array(count);
    /** @type {number[]} cells found by the last look(), nearest first. Entirely visible ones have `whole` set. */
    this.seen = [];
    this.whole = new Uint8Array(count);
    this.byDistance = (a, b) => this.far[a] - this.far[b];
  }

  /**
   * @param {{ x: number, y: number, z: number }} eye
   * @param {number} range
   * @param {any[]} planes THREE.Plane, pointing inward
   */
  look(eye, range, planes) {
    const { minX, minZ, size, nx, nz, seen, far, low, high, tall, wide, whole } = this;
    seen.length = 0;
    const x0 = Math.max(0, Math.floor((eye.x - range - minX) / size)), x1 = Math.min(nx - 1, Math.floor((eye.x + range - minX) / size));
    const z0 = Math.max(0, Math.floor((eye.z - range - minZ) / size)), z1 = Math.min(nz - 1, Math.floor((eye.z + range - minZ) / size));
    for (let gz = z0; gz <= z1; gz++) {
      const bz = minZ + gz * size, dz = Math.max(bz - eye.z, 0, eye.z - bz - size);
      for (let gx = x0; gx <= x1; gx++) {
        const cell = gz * nx + gx;
        if (high[cell] === -Infinity) continue;
        const bx = minX + gx * size, dx = Math.max(bx - eye.x, 0, eye.x - bx - size), d = dx * dx + dz * dz;
        if (d > range * range) continue;
        let inside = 1, hidden = false;
        for (let p = 0; p < planes.length; p++) {
          const { x: a, y: b, z: c } = planes[p].normal, k = planes[p].constant;
          const xa = bx - wide, xb = bx + size + wide, ya = low[cell] - 0.5, yb = high[cell] + tall, za = bz - wide, zb = bz + size + wide;
          if (a * (a > 0 ? xb : xa) + b * (b > 0 ? yb : ya) + c * (c > 0 ? zb : za) + k < 0) { hidden = true; break; }
          if (inside && a * (a > 0 ? xa : xb) + b * (b > 0 ? ya : yb) + c * (c > 0 ? za : zb) + k < 0) inside = 0;
        }
        if (hidden) continue;
        const mx = bx + size / 2 - eye.x, mz = bz + size / 2 - eye.z;
        far[cell] = mx * mx + mz * mz; whole[cell] = inside;
        seen.push(cell);
      }
    }
    seen.sort(this.byDistance);
    return seen;
  }
  /** Range of records [from, to) of one type in one cell. */
  from(cell, type = 0) { return this.start[cell * this.types + type]; }
  to(cell, type = 0) { return this.start[cell * this.types + type + 1]; }
}

/** The six sides of what a camera sees, written into `out` (THREE.Frustum). */
export function viewPlanes(camera, out) {
  _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  out.setFromProjectionMatrix(_m, camera.coordinateSystem, camera.reversedDepth);
  return out;
}
const _m = new THREE.Matrix4();
