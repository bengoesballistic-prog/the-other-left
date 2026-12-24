// What was built along the road and the water: the harbour wall, the edge of the quay, the breakwater, the low walls and the milestones.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, lerp } from '../../../core/math.js';
import { Build, SKIN, dye, skinUv } from './build.js';
import { solidMaterial } from './lit.js';

/** A wall that follows the road: `profile` = [m from the edge, m above the road], going up one side, over the top and down the other. */
function along(b, stage, from, to, side, profile, colour, skin, step = 1.5) {
  const v = stage.survey, rows = [];
  for (let s = from; s <= to + 0.01; s += step) { const i = Math.min(stage.n - 1, Math.round(s)), half = stage.width[i] / 2; rows.push(profile.map(([e, y]) => { const [x, z] = v.off(s, side * (half + e)); return [x, stage.py[i] + y, z]; })); }
  for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k + 1 < profile.length; k++) {
    const p = profile[k], q = profile[k + 1], tall = Math.min(1, Math.hypot(q[0] - p[0], q[1] - p[1]) / 2.4), u = (r % 2) / 2, uv = skinUv(skin, u, 0, u + 0.5, Math.max(0.14, tall)), [A, B, C, D] = [rows[r][k], rows[r + 1][k], rows[r + 1][k + 1], rows[r][k + 1]];
    if (side > 0) b.quad(A, B, C, D, colour, uv); else b.quad(B, A, D, C, colour, uv);
  }
  for (const [row, turn] of /** @type {[number[][], number][]} */ ([[rows[0], 1], [rows[rows.length - 1], -1]])) for (let k = 1; k + 1 < row.length; k++) { const t = [row[0], row[k], row[k + 1]]; if (turn * side < 0) t.reverse(); b.tri(t[0], t[1], t[2], colour); }
}

/** @param {import('../../../types').RenderCtx} ctx */
export function createMasonry(ctx, skins) {
  const { stage, scene, quality } = ctx, v = stage.survey, group = new THREE.Group(); group.name = 'masonry', group.matrixAutoUpdate = false;
  const material = solidMaterial(scene, { map: skins }), meshes = [], rng = new Rng(616);
  const add = (b, name) => { const m = new THREE.Mesh(b.geometry(), material); m.name = name; m.matrixAutoUpdate = false; m.castShadow = quality.shadows && quality.level !== 'low'; m.receiveShadow = true; m.renderOrder = 7; group.add(m); meshes.push(m); };
  const pale = dye(0xe6d8bb), coping = dye(0xf3e8d0), deep = v.sea - 3;

  const b = new Build(), front = Math.round(v.quayFrom) - 8, y = stage.py[Math.round(v.wallTo)];
  along(b, stage, front, v.wallTo, 1, [[0.86, -0.4], [0.93, 1.5], [0.85, 1.52], [0.85, 1.74], [1.95, 1.74], [1.95, 1.5], [2.3, -4]], pale, SKIN.stone);
  along(b, stage, Math.floor(v.wallTo) - 2, v.quayTo + 8, 1, [[1.28, -0.1], [1.3, 0.13], [1.86, 0.13], [1.88, deep - y]], coping, SKIN.stone);
  // bollards, rings of rope, ladders
  for (let s = v.wallTo + 5; s < v.quayTo - 6; s += 9) { const [x, z] = v.off(s, stage.width[Math.round(s)] / 2 + 1.6); b.at(x, y + 0.12, z, 0, () => { b.turned([[0, 0.16], [0.3, 0.12], [0.36, 0.2], [0.48, 0.2], [0.52, 0.1], [0.52, 0]], 10, dye(0x34383a)); b.turned([[0.02, 0.24], [0.08, 0.29], [0.15, 0.24], [0.08, 0.17]], 10, dye(0xc7ad78)); }); }
  add(b, 'harbour wall');

  // the breakwater: a concrete path on a heap of rocks, and a green light at the end that means "right" to a ship
  const pier = new Build(), [ax, az] = v.off(v.wallTo - 22, stage.width[Math.round(v.wallTo)] / 2 + 2), dx = -0.925, dz = -0.38, turn = Math.atan2(-dx, -dz);
  for (let k = 0; k < 15; k++) pier.at(ax + dx * (k * 5 + 1), v.sea - 1.5, az + dz * (k * 5 + 1), turn, () => pier.box(3.2, 3.1 + 0.06 * (k % 2), 5.05, coping, SKIN.stone));
  pier.at(ax + dx * 74, v.sea + 1.6, az + dz * 74, 0, () => pier.turned([[0, 1.1, pale], [0.5, 1.0, pale], [0.5, 0.55, dye(0xf4f1e8)], [3.6, 0.42, dye(0xf4f1e8)], [3.6, 0.7, dye(0x2f7d4a)], [3.75, 0.7, dye(0x2f7d4a)], [3.75, 0.35, dye(0x2f9d55)], [4.4, 0.35, dye(0x2f9d55)], [4.8, 0, dye(0x2f7d4a)]], 14));
  add(pier, 'breakwater');

  // low walls round the outside of the U-turns, laid by hand and knocked about since. The milestones on the inside
  const low = new Build();
  for (const p of stage.props) {
    if (p.kind === 'lowwall') low.at(p.x, p.y - 0.12, p.z, p.yaw, () => {
      const r = new Rng(p.seed), l = p.len || 1.6, tall = r.chance(0.2) ? 1 : 2, tone = () => dye(0xe9dcc0, r.range(0.72, 1.05));
      for (let row = 0; row <= tall; row++) for (let z = -l / 2; z < l / 2 - 0.1;) { const w = Math.min(r.range(0.34, 0.62), l / 2 - z + 0.08), h = r.range(0.24, 0.31); if (row < tall || r.chance(0.75)) low.at(r.range(-0.03, 0.03), row * 0.27, z + w / 2, r.range(-0.07, 0.07), () => low.box(0.42 - row * 0.03, h, w - 0.02, tone(), SKIN.plain, 0.7), r.range(-0.03, 0.03), r.range(-0.05, 0.05)); z += w; }
    });
    else if (p.kind === 'milestone') low.at(p.x, p.y - 0.1, p.z, p.yaw + Math.PI, () => { low.box(0.62, 0.95, 0.24, dye(0xf4f0e2), SKIN.milestone, 1); low.at(0, 0.95, 0, 0, () => { for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI, c = ((k + 1) / 8) * Math.PI, q = 0.31, P = (t, z) => [Math.cos(t) * q, Math.sin(t) * q * 0.8, z]; low.quad(P(a, 0.12), P(a, -0.12), P(c, -0.12), P(c, 0.12), dye(0xe8b41c)); low.tri([0, 0, 0.12], P(a, 0.12), P(c, 0.12), dye(0xe8b41c)); low.tri([0, 0, -0.12], P(c, -0.12), P(a, -0.12), dye(0xe8b41c)); } }); });
  }
  // steps up to the lighthouse, where the steps have not fallen off
  add(low, 'low walls');
  scene.add(group);
  /** the heap the breakwater stands on, for rocks.js */
  const heap = Array.from({ length: 95 }, (_, k) => { const t = rng.next() * 78, side = k % 2 ? 1 : -1, out = rng.range(1.7, 4.6); return { x: ax + dx * t - dz * out * side, z: az + dz * t + dx * out * side, r: rng.range(0.7, 1.7), h: lerp(1.5, 0.7, (out - 1.7) / 3), yaw: rng.range(0, 6), seed: rng.int(1e6) }; });
  return { group, heap, update() {}, dispose() { scene.remove(group); for (const m of meshes) m.geometry.dispose(); material.dispose(); } };
}
