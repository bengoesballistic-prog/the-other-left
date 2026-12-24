// The forest floor. Squares of 1 m next to the road grow to 8 m far from it, all planned once at load:
// the camera never leaves the road, so nothing needs to change while driving and nothing can pop.
import * as THREE from '../../../vendor/three.module.js';
import { getRoadField, WORLD_MARGIN } from './field.js';
import { duck, getGround, RIBBON } from './ground.js';
import { getMasks } from './masks.js';

const TILE = 64;
export const TERRAIN_END = 122;    // metres from the road where the ground may stop: behind the forest curtain
const BANDS = [[14, 1], [27, 2], [60, 4], [Infinity, 8]];     // [closer than this to the centreline, square size]

/** @param {import('../../types').Stage} stage @returns {THREE.BufferGeometry[]} */
export function buildTerrain(stage) {
  const field = getRoadField(stage), ground = getGround(stage), masks = getMasks(stage);
  const ox = -WORLD_MARGIN, oz = -WORLD_MARGIN;                // everything below counts whole metres from the stage corner
  const W = Math.ceil((stage.maxX - stage.minX + 2 * WORLD_MARGIN) / TILE) * TILE, H = Math.ceil((stage.maxZ - stage.minZ + 2 * WORLD_MARGIN) / TILE) * TILE;
  const sizes = new Uint8Array(W * H);                         // which square covers each metre, 0 = nothing
  const dist = (x, z) => field.at(stage.minX + ox + x, stage.minZ + oz + z);
  const wanted = (x, z, size) => {
    const near = dist(x + size / 2, z + size / 2) - size * 0.71;
    for (const [d, q] of BANDS) if (near < d) return q;
    return 8;
  };
  /** @type {number[][][]} */
  const tiles = [];
  for (let tz = 0; tz < H; tz += TILE) for (let tx = 0; tx < W; tx += TILE) {
    const leaves = [];
    const split = (x, z, size) => {
      if (dist(x + size / 2, z + size / 2) - size * 0.71 > TERRAIN_END) return;
      if (size > 8 || size > wanted(x, z, size)) { const q = size / 2; split(x, z, q); split(x + q, z, q); split(x, z + q, q); split(x + q, z + q, q); return; }
      leaves.push([x, z, size]);
      for (let k = 0; k < size; k++) sizes.fill(size, (z + k) * W + x, (z + k) * W + x + size);
    };
    split(tx, tz, TILE);
    if (leaves.length) tiles.push(leaves);
  }
  const sizeAt = (x, z) => (x < 0 || z < 0 || x >= W || z >= H ? 0 : sizes[z * W + x]);

  const pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, n3 = [0, 0, 0], mix = new Float32Array(8), out = [];
  const slot = new Int32Array((TILE + 1) * (TILE + 1));
  for (const leaves of tiles) {
    const tx = Math.floor(leaves[0][0] / TILE) * TILE, tz = Math.floor(leaves[0][1] / TILE) * TILE;
    slot.fill(-1);
    const P = [], N = [], E = [], A = [], B = [], I = [];
    const vertex = (x, z, size) => {
      const key = (z - tz) * (TILE + 1) + (x - tx);
      if (slot[key] >= 0) return slot[key];
      const ix = x + ox, iz = z + oz, wx = stage.minX + ix, wz = stage.minZ + iz, d = dist(x, z);
      let edge = d - 2.4, down = 0, s = 0;
      if (d < 26) { stage.locate(wx, wz, null, pos); edge = pos.edge; s = pos.s; down = duck(edge, s, stage.length); }
      ground.cellNormal(ix, iz, d < 14 ? 1 : d < 27 ? 2 : 3, n3);
      masks.write(mix, 0, wx, wz, edge, n3[1], s);
      P.push(wx, ground.cell(ix, iz) - down, wz); N.push(n3[0] * 32767, n3[1] * 32767, n3[2] * 32767, 0);
      // never let the terrain think it is road: where they overlap the ribbon does the talking
      E.push(Math.max(edge, RIBBON.overlapFrom - 0.9));
      for (let m = 0; m < 4; m++) { A.push(mix[m] * 255); B.push(mix[m + 4] * 255); }
      return (slot[key] = P.length / 3 - 1);
    };
    const covered = (x, z) => { const d = dist(x, z); if (d > 6.5) return false; stage.locate(stage.minX + ox + x, stage.minZ + oz + z, null, pos); return pos.edge < RIBBON.overlapFrom - 1.2 && pos.s > 3 && pos.s < stage.length - 3; };
    for (const [x, z, q] of leaves) {
      // squares wholly under the ribbon are never seen
      if (q === 1 && covered(x, z) && covered(x + 1, z) && covered(x, z + 1) && covered(x + 1, z + 1)) continue;
      // walk the outline, stopping at every corner a finer neighbour has: that is what keeps the mesh free of cracks
      const ring = [];
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x + k, z - 1) || q)) ring.push([x + k, z]);
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x + q, z + k) || q)) ring.push([x + q, z + k]);
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x + q - 1 - k, z + q) || q)) ring.push([x + q - k, z + q]);
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x - 1, z + q - 1 - k) || q)) ring.push([x, z + q - k]);
      const v = ring.map(([a, b]) => vertex(a, b, q));
      if (v.length === 4) {
        // split along the flatter diagonal
        const y = (i) => P[v[i] * 3 + 1];
        if (Math.abs(y(0) - y(2)) < Math.abs(y(1) - y(3))) I.push(v[0], v[2], v[1], v[0], v[3], v[2]); else I.push(v[0], v[3], v[1], v[1], v[3], v[2]);
      } else {
        const c = vertex(x + q / 2, z + q / 2, q);
        for (let i = 0; i < v.length; i++) I.push(c, v[(i + 1) % v.length], v[i]);
      }
    }
    if (!I.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(N), 4, true));
    g.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(E), 1));
    g.setAttribute('aMixA', new THREE.BufferAttribute(new Uint8Array(A), 4, true));
    g.setAttribute('aMixB', new THREE.BufferAttribute(new Uint8Array(B), 4, true));
    g.setIndex(new THREE.BufferAttribute(P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1));
    g.computeBoundingSphere();
    out.push(g);
  }
  return out;
}
