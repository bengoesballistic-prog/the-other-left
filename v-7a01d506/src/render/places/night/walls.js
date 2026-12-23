// Dry-stone walls: nobody has used a drop of mortar, or a spirit level. They stand exactly where stage.walls says.
import * as THREE from '../../../../vendor/three.module.js';
import { YARD } from '../../../core/places/night.js';
import { Mason, OF, Rng, builtMaterial, stand, tint } from './build.js';

const PIECE = 12, COURSES = 5, HIGH = 0.88;

/** @param {import('../../../types').RenderCtx} ctx @param {{ stuff: any }} maps */
export function createWalls(ctx, maps) {
  const { scene, stage } = ctx, { walls, survey } = stage, group = new THREE.Group(); group.name = 'walls';
  const material = builtMaterial(scene, maps.stuff), rng = new Rng(818), at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }, dark = tint(0x26221c, 0.6), cap = tint(0x77736a, 0.42), pieces = [];
  /** a point on the face of the wall */
  const face = (s, side, back = 0) => { stage.at(s, at); const lat = side * (at.width / 2 + walls.at[side > 0 ? 1 : 0][Math.round(s)] + back); return new THREE.Vector3(at.x + Math.cos(at.yaw) * lat, 0, at.z - Math.sin(at.yaw) * lat); };
  /** how much of a stone's length on the wall is a metre of road: more outside a bend, less inside */
  const stretch = (s, side) => { stage.at(s, at); return Math.max(0.4, 1 + side * at.curv * (at.width / 2 + 0.7)); };
  if (walls) for (const side of [-1, 1]) {
    const on = walls.at[side > 0 ? 1 : 0]; let from = -1;
    for (let i = 0; i <= stage.n; i++) {
      const here = i < stage.n && Number.isFinite(on[i]);
      if (here && from < 0) from = i; if (here || from < 0) continue;
      for (let a = from; a < i - 1; a += PIECE) {
        const b = Math.min(i - 1, a + PIECE), kit = new Mason();
        /** a frame on the wall at s: x along it to the right as seen from the road, z toward the road */
        const lay = (s, y, fn) => { const p = face(s, side), q = face(s + 0.05, side), dx = q.x - p.x, dz = q.z - p.z, foot = stage.heightAt(p.x, p.z); kit.at(p.x, foot + y, p.z, fn, { yaw: Math.atan2(-dz, dx) + (side > 0 ? 0 : Math.PI) }); };
        const gap = (s) => side > 0 && Math.abs(s - survey.yard.s) < (YARD.gate + 0.35) / stretch(survey.yard.s, side);
        for (let k = 0; k < COURSES; k++) {
          const y0 = (k * HIGH) / COURSES - (k ? 0 : 0.25), y1 = ((k + 1) * HIGH) / COURSES;
          for (let s = a + rng.range(0, 0.15); s < b;) { const l = rng.range(0.13, 0.44) * (k < 2 ? 1.25 : 1), ds = l / stretch(s, side); if (!gap(s)) lay(s + ds / 2, 0, () => kit.stone(rng, -l / 2 + 0.004, l / 2 - 0.004, y0 + rng.range(-0.03, 0.02), y1 + rng.range(-0.03, 0.03), 0.085)); s += ds; }
        }
        // the ones on top stand on edge, most of them
        for (let s = a; s < b;) { const l = rng.range(0.09, 0.19), ds = l / stretch(s, side); if (!gap(s) && rng.chance(0.96)) lay(s + ds / 2, HIGH - 0.02, () => kit.at(0, 0, -0.17, () => { const k = rng.range(0.75, 1.2); kit.block(l * 0.96, rng.range(0.17, 0.30), 0.40, OF.stone, cap.map((v) => v * k), { low: 0.6 }); }, { roll: rng.range(-0.22, 0.22), pitch: rng.range(-0.05, 0.05) })); s += ds; }
        // night between the stones, and the back of the wall
        for (let s = a; s < b; s++) { const e = Math.min(b, s + 1); if (gap(s) || gap(e)) continue; const p = face(s, side, 0.035), q = face(e, side, 0.035), P = face(s, side, 0.42), Q = face(e, side, 0.42), y = (v) => stage.heightAt(v.x, v.z); const c = [[p.x, y(p) - 0.2, p.z], [q.x, y(q) - 0.2, q.z], [q.x, y(q) + HIGH, q.z], [p.x, y(p) + HIGH, p.z]], d = [[P.x, y(p) - 0.3, P.z], [Q.x, y(q) - 0.3, Q.z], [Q.x, y(q) + HIGH, Q.z], [P.x, y(p) + HIGH, P.z]]; kit.quad(c[0], c[1], c[2], c[3], [0, 0, 0, 0], dark); kit.quad(d[1], d[0], d[3], d[2], [1, 1, 1, 1], cap, [0.4, 0.4, 1, 1]); kit.quad(c[3], c[2], d[2], d[3], [1, 1, 1, 1], cap); }
        if (!kit.empty) pieces.push(stand(group, kit, material, 'wall'));
      }
      from = -1;
    }
  }
  scene.add(group); const eye = new THREE.Vector3();
  return {
    group,
    update(dt, run, view, camera) { if (!camera) return; eye.setFromMatrixPosition(camera.matrixWorld); for (const m of pieces) { const b = m.geometry.boundingSphere; m.visible = b.center.distanceTo(eye) - b.radius < 62; } },
    dispose() { scene.remove(group); for (const m of pieces) m.geometry.dispose(); material.dispose(); },
  };
}
