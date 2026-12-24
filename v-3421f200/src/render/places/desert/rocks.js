// Loose rock: boulders, the pebbles along the road, and needles of sandstone that wear a harder stone as a hat.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, noise2, smoothstep } from '../../../core/math.js';
import { KIND } from '../../../core/places/desert.js';
import { rockMaterial } from './canyon.js';

/** A stone of radius 1 that has been broken more than once */
function boulder(seed, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    n.fromBufferAttribute(p, i).normalize();
    let r = 1 + 0.26 * noise2(n.x * 1.5 + seed * 3.1, n.z * 1.5 + n.y * 1.9, seed) + 0.10 * noise2(n.x * 4 + n.y * 3, n.z * 4 + seed, seed + 1);
    for (let k = 0; k < 7; k++) { const a = seed * 1.7 + k * 1.9, y = Math.sin(k * 2.3 + seed) * 0.75, q = Math.sqrt(1 - y * y), d = n.x * Math.cos(a) * q + n.y * y + n.z * Math.sin(a) * q; if (d * r > 0.74) r = 0.74 / d + (r - 0.74 / d) * 0.12; }
    p.setXYZ(i, n.x * r, n.y * r, n.z * r);
  }
  g.computeVertexNormals(); return g;
}
/** 1 m high and about 1 m in radius at the foot, which is what the physics thinks too */
function needle(seed, round) {
  const rows = 22, P = [], I = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= round; i++) {
    const t = j / rows, a = ((i % round) / round) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), hat = smoothstep(0.80, 0.83, t) * (1 - smoothstep(0.93, 1.0, t));
    const waist = 1.12 - 0.55 * smoothstep(0, 0.35, t) + 0.12 * noise2(t * 9, seed * 3.3, 41) + 0.06 * noise2(t * 26, seed, 42) - 0.16 * smoothstep(0.6, 0.8, t) + 0.36 * hat - 0.5 * smoothstep(0.95, 1.0, t);
    const r = Math.max(0.0, waist * (1 + 0.22 * noise2(c * 1.4 + seed, s * 1.4 + t, 43) + 0.08 * noise2(c * 4 + seed, s * 4 + t * 7, 44))) * (j === rows ? 0 : 1);
    P.push(c * r + 0.12 * Math.sin(t * 2.4 + seed), t, s * r + 0.1 * Math.sin(t * 3.1 + seed * 2));
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < round; i++) { const a = j * (round + 1) + i, b = a + round + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

/** @param {import('../../../types').RenderCtx} ctx @param {any} ground */
export function createRocks(ctx, ground) {
  const { stage, scene, quality } = ctx, { trees } = stage, lite = quality.level === 'low', group = new THREE.Group(), material = rockMaterial(scene, ground, true), rng = new Rng(8118), o = new THREE.Object3D(), sets = []; group.name = 'rocks';
  const big = [], pebbles = [], needles = [];
  const row = (x, y, z, wide, tall, yaw, tilt, k) => { o.position.set(x, y, z); o.rotation.set(tilt * Math.sin(k), yaw, tilt * Math.cos(k * 1.7)); o.scale.set(wide, tall, wide * (0.85 + 0.25 * Math.abs(Math.sin(k * 3)))); o.updateMatrix(); return { at: o.position.clone(), m: o.matrix.clone(), k }; };
  for (let i = 0; i < trees.n; i++) {
    const { x, y, z, r, h, rot } = trees;
    if (trees.kind[i] === KIND.boulder) big.push(row(x[i], y[i] + h[i] * 0.2, z[i], r[i] * 1.12, h[i] * 0.75, rot[i], 0.25, i));
    if (trees.kind[i] === KIND.spire) needles.push(row(x[i], y[i] - 0.3, z[i], r[i], h[i] + 0.3, rot[i], 0, i));
  }
  // stones the cars have thrown to the side, thickest just off the road; along the foot of the canyon what has come down from above
  for (let s = 3; s < stage.length - 3; s += lite ? 0.55 : 0.2) {
    const i = Math.round(s), side = rng.chance(0.5) ? 1 : -1, slot = Number.isFinite(stage.walls.at[side > 0 ? 1 : 0][i]), e = slot ? 0.2 + 0.5 * rng.next() ** 0.5 : 0.15 + 4.5 * rng.next() ** 2.2, r = (slot ? 0.10 : 0.075) * (0.35 + 1.5 * rng.next() ** 4), lat = side * (stage.width[i] / 2 + e), x = stage.px[i] + Math.cos(stage.yaw[i]) * lat, z = stage.pz[i] - Math.sin(stage.yaw[i]) * lat;
    if (noise2(s / 14, side * 7, 45) < -0.35) continue; pebbles.push(row(x, stage.heightAt(x, z) + r * 0.25, z, r, r * rng.range(0.6, 0.95), rng.range(0, 6.28), 0.4, pebbles.length));
  }
  const set = (rows, shapes, make, from, to, cast) => { for (let k = 0; k < shapes; k++) { const mine = rows.filter((r) => r.k % shapes === k), m = new THREE.InstancedMesh(make(k + 1), material, Math.max(1, mine.length)); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = quality.shadows && cast; m.renderOrder = 9; m.name = 'rocks'; m.count = 0; group.add(m); sets.push({ m, rows: mine, from, to }); } };
  const near = lite ? 25 : 42;
  set(big, 4, (k) => boulder(k, lite ? 1 : 2), 0, near, true); set(big, 2, (k) => boulder(k + 1, 1), near, lite ? 200 : 420, false);
  set(pebbles, 3, (k) => boulder(k + 5, 0), 0, lite ? 22 : 42, false); set(needles, 2, (k) => needle(k, lite ? 14 : 26), 0, 1200, true);
  scene.add(group);
  const eye = new THREE.Vector3(), was = new THREE.Vector3(1e9, 0, 0), dir = new THREE.Vector3();
  return {
    group,
    update(dt, run, view, camera) {
      eye.setFromMatrixPosition(camera.matrixWorld); if (eye.distanceToSquared(was) < 16) return; was.copy(eye); camera.getWorldDirection(dir);
      for (const { m, rows, from, to } of sets) { let n = 0; for (const r of rows) { const d = r.at.distanceTo(eye); if (d >= from && d < to && (d < 60 || (r.at.x - eye.x) * dir.x + (r.at.z - eye.z) * dir.z > 0)) m.setMatrixAt(n++, r.m); } m.count = n; m.visible = n > 0; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; }
    },
    dispose() { scene.remove(group); for (const { m } of sets) { m.geometry.dispose(); m.dispose(); } material.dispose(); },
  };
}
