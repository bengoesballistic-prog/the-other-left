// The snowfields and the lake: squares of 1 m next to the road that grow to 8 m far from it. The camera never leaves the
// road, so all of it is planned once and nothing can pop. (The forest's terrain.js, taught about water and other country.)
import * as THREE from '../../../../vendor/three.module.js';
import { clamp } from '../../../core/math.js';
import { duck, landOf, RIBBON } from './land.js';

const TILE = 128, END = 124;
/** [closer than this to the road, size of a square], m. The road's own ribbon ends about 8 m from its middle, and there the squares have to be small */
const BANDS = { low: [[9.5, 1], [15, 2], [32, 4]], medium: [[14, 1], [27, 2], [60, 4]], high: [[18, 1], [34, 2], [72, 4]] };

/** @param {import('../../../types').Stage} stage @param {'low' | 'medium' | 'high'} level @returns {THREE.BufferGeometry[]} with aGround = m outside the edge of the road, m from the shore (+ on the ice), m to the road */
export function buildTerrain(stage, level) {
  const land = landOf(stage), { ox, oz, road } = land, { lakeAt } = stage.survey;
  const W = Math.ceil(land.wide / TILE) * TILE, H = Math.ceil(land.deep / TILE) * TILE, sizes = new Uint8Array(W * H);
  const dist = (x, z) => road.at(stage.minX + ox + x, stage.minZ + oz + z), reach = (x, z) => land.at(stage.minX + ox + x, stage.minZ + oz + z);
  const inRoadField = (x, z) => x + ox > -70 && z + oz > -70 && stage.minX + ox + x < stage.maxX + 70 && stage.minZ + oz + z < stage.maxZ + 70;
  const wanted = (x, z, size) => {
    if (!inRoadField(x, z)) return 8;
    const near = dist(x + size / 2, z + size / 2) - size * 0.71;
    for (const [d, q] of BANDS[level]) if (near < d) return q;
    return 8;
  };
  /** @type {number[][][]} */
  const tiles = [];
  for (let tz = 0; tz < H; tz += TILE) for (let tx = 0; tx < W; tx += TILE) {
    const leaves = [];
    const split = (x, z, size) => {
      if (reach(x + size / 2, z + size / 2) - size * 0.71 > END) return;
      if (size > 8 || size > wanted(x, z, size)) { const q = size / 2; split(x, z, q); split(x + q, z, q); split(x, z + q, q); split(x + q, z + q, q); return; }
      leaves.push([x, z, size]);
      for (let k = 0; k < size; k++) sizes.fill(size, (z + k) * W + x, (z + k) * W + x + size);
    };
    split(tx, tz, TILE);
    if (leaves.length) tiles.push(leaves);
  }
  const sizeAt = (x, z) => (x < 0 || z < 0 || x >= W || z >= H ? 0 : sizes[z * W + x]);

  const pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, n3 = [0, 0, 0], out = [], slot = new Int32Array((TILE + 1) * (TILE + 1));
  for (const leaves of tiles) {
    const tx = Math.floor(leaves[0][0] / TILE) * TILE, tz = Math.floor(leaves[0][1] / TILE) * TILE;
    slot.fill(-1);
    const P = [], N = [], G = [], I = [];
    const vertex = (x, z) => {
      const key = (z - tz) * (TILE + 1) + (x - tx);
      if (slot[key] >= 0) return slot[key];
      const ix = x + ox, iz = z + oz, wx = stage.minX + ix, wz = stage.minZ + iz, d = inRoadField(x, z) ? dist(x, z) : 150;
      let edge = d - 3, down = 0;
      if (d < 26) { stage.locate(wx, wz, null, pos); edge = pos.edge; down = duck(edge, pos.s, stage.length); }
      land.cellNormal(ix, iz, d < 14 ? 1 : d < 27 ? 2 : 3, n3);
      P.push(wx, land.cellAt(ix, iz) - down, wz); N.push(n3[0] * 32767, n3[1] * 32767, n3[2] * 32767, 0);
      G.push(Math.max(edge, RIBBON.overlapFrom - 0.9), clamp(lakeAt(wx, wz), -60, 60), d);
      return (slot[key] = P.length / 3 - 1);
    };
    const covered = (x, z) => { const d = dist(x, z); if (d > 7) return false; stage.locate(stage.minX + ox + x, stage.minZ + oz + z, null, pos); return pos.edge < RIBBON.overlapFrom - 1.2 && pos.s > 3 && pos.s < stage.length - 3; };
    for (const [x, z, q] of leaves) {
      // squares wholly under the road are never seen
      if (q === 1 && covered(x, z) && covered(x + 1, z) && covered(x, z + 1) && covered(x + 1, z + 1)) continue;
      // walk the outline, stopping at every corner a finer neighbour has: that keeps the mesh free of cracks
      const ring = [];
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x + k, z - 1) || q)) ring.push([x + k, z]);
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x + q, z + k) || q)) ring.push([x + q, z + k]);
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x + q - 1 - k, z + q) || q)) ring.push([x + q - k, z + q]);
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x - 1, z + q - 1 - k) || q)) ring.push([x, z + q - k]);
      const v = ring.map(([a, b]) => vertex(a, b));
      if (v.length === 4) {
        const y = (i) => P[v[i] * 3 + 1];                       // split along the flatter diagonal
        if (Math.abs(y(0) - y(2)) < Math.abs(y(1) - y(3))) I.push(v[0], v[2], v[1], v[0], v[3], v[2]); else I.push(v[0], v[3], v[1], v[1], v[3], v[2]);
      } else { const c = vertex(x + q / 2, z + q / 2); for (let i = 0; i < v.length; i++) I.push(c, v[(i + 1) % v.length], v[i]); }
    }
    if (!I.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(N), 4, true)); g.setAttribute('aGround', new THREE.BufferAttribute(new Float32Array(G), 3));
    g.setIndex(new THREE.BufferAttribute(P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1));
    g.computeBoundingSphere();
    out.push(g);
  }
  return out;
}
