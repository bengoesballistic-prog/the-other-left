// What grows and lies below the trees: ferns gone brown, brambles, ivy hanging over the banks, saplings, and leaves blown together in heaps.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, noise2, smoothstep } from '../../../core/math.js';
import { YARD } from '../../../core/places/night.js';
import { within } from '../../../core/places/land.js';
import { edgeOf } from '../../lens.js';
import { Growth } from './growth.js';
import { depthMaterial, nightMaterial, shadeOf } from './light.js';
import { SPRAY } from './textures.js';
import { LEAF, LEAF_MAIN } from './trees.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** a rosette of fronds that rise and bend over */
function fern(seed) {
  const rng = new Rng(seed), g = new Growth(), n = 9;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.28 + rng.range(-0.3, 0.3), long = rng.range(0.6, 0.95), dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x).multiplyScalar(long * 0.36), { p, n: N, uv, i } = g.leaf, first = p.length / 3, u0 = 0.002, v0 = 0.503, bend = rng.range(0.7, 1.25);
    for (let t = 0; t <= 3; t++) { const f = t / 3, y = long * (0.95 * f - 0.72 * bend * f * f) + 0.03, out = long * (0.32 * f + 0.55 * f * f), w = 1; for (const s of [-1, 1]) { p.push(dir.x * out + side.x * s * w, y - (s ? 0.05 * f : 0), dir.z * out + side.z * s * w); N.push(dir.x * 0.3 - dir.x * f * 0.2, 0.9, dir.z * 0.3); uv.push(u0 + (s < 0 ? 0 : 0.246), v0 + 0.494 * (1 - f)); } }
    for (let t = 0; t < 3; t++) { const o = first + t * 2; i.push(o, o + 1, o + 3, o, o + 3, o + 2); }
  }
  return g;
}
/** crossed cards standing up */
function bush(seed, cell, cards, tall, wide) {
  const rng = new Rng(seed), g = new Growth();
  for (let k = 0; k < cards; k++) { const a = (k / cards) * Math.PI + rng.range(-0.25, 0.25), f = V(Math.cos(a), 0, Math.sin(a)), h = tall * rng.range(0.75, 1.1); g.card(V(rng.range(-0.15, 0.15) * wide, -0.05, rng.range(-0.15, 0.15) * wide), V(rng.range(-0.25, 0.25), h, rng.range(-0.25, 0.25)), f.multiplyScalar(wide * 0.5), cell, V(rng.range(-0.4, 0.4), 0.8, rng.range(-0.4, 0.4)).normalize()); }
  return g;
}
/** ivy that comes over the edge of a bank and hangs down it. Local -Z is downhill */
function curtain(seed) { const rng = new Rng(seed), g = new Growth(); for (let k = 0; k < 3; k++) { const h = rng.range(0.8, 1.2); g.card(V(rng.range(-0.5, 0.5), -0.72 + 0.1 * k, -0.62 + 0.05 * k), V(rng.range(-0.1, 0.1), h * 0.8, h * 0.62), V(rng.range(0.4, 0.55), 0, rng.range(-0.1, 0.1)), SPRAY.ivy, V(0, 0.62, -0.78)); } return g; }

/** @param {import('../../../types').RenderCtx} ctx @param {{ sprays: any }} maps */
export function createUndergrowth(ctx, maps) {
  const { scene, stage, quality } = ctx, low = quality.level === 'low', soft = !low, group = new THREE.Group(); group.name = 'undergrowth';
  const uniforms = { uSpray: { value: maps.sprays } }, head = 'attribute float aSeed; varying vec3 vN; varying vec2 vUv; varying float vSeed; varying float vUp;', body = 'mat4 m = modelMatrix * instanceMatrix; worldPos = (m * vec4(position, 1.0)).xyz; worldNormal = normalize(mat3(m) * normal); vN = worldNormal; vUv = uv; vSeed = aSeed; vUp = position.y;';
  const leaf = nightMaterial(scene, { uniforms, defines: soft ? { SOFT: 1 } : {}, alphaToCoverage: soft, side: THREE.DoubleSide, vertexHead: head + 'uniform float uClock;', vertex: body + ' worldPos.xz += position.y * 0.035 * vec2(sin(uClock * 2.3 + worldPos.x * 2.0), cos(uClock * 1.9 + worldPos.z * 2.0));', fragmentHead: LEAF, fragment: LEAF_MAIN });
  const depth = depthMaterial(shadeOf(scene), { vertexHead: head, vertex: body, uniforms, fragmentHead: 'uniform sampler2D uSpray; varying vec2 vUv;', fragment: 'if (texture2D(uSpray, vUv).a < 0.45) discard;' });
  /** most: how many can be seen at once, reach: m */
  const kinds = [
    { name: 'fern', g: fern(4), most: 240, reach: 34, shadow: true }, { name: 'fern b', g: fern(9), most: 240, reach: 34, shadow: true },
    { name: 'bramble', g: bush(3, SPRAY.bramble, 4, 0.75, 1.3), most: 130, reach: 36, shadow: false }, { name: 'sapling', g: bush(5, SPRAY.beech, 3, 1.5, 1.1), most: 90, reach: 44, shadow: false },
    { name: 'ivy', g: curtain(6), most: 150, reach: 34, shadow: false }, { name: 'heap', g: bush(8, SPRAY.drift, 2, 0.62, 0.95), most: 170, reach: 26, shadow: false },
  ].map((k) => {
    const most = low ? Math.round(k.most * 0.4) : k.most, geo = k.g.geometry('leaf'), seeds = new THREE.InstancedBufferAttribute(new Float32Array(most), 1); seeds.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aSeed', seeds);
    const mesh = new THREE.InstancedMesh(geo, leaf, most); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.customDepthMaterial = depth; mesh.castShadow = k.shadow && !low && quality.shadows; mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 12; mesh.name = k.name; group.add(mesh);
    return { ...k, n: 0, most, mesh, seeds, reach: low ? k.reach * 0.7 : k.reach };
  });
  scene.add(group);

  // strewn along the lane, so that a stretch of road knows its own plants
  const rng = new Rng(616), at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), T = new THREE.Quaternion(), up = V(0, 1, 0), nrm = V(0, 1, 0), pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, { survey } = stage, rows = [];
  const near = [];
  for (let s = 2; s < stage.length - 2; s += 0.42) for (const side of [-1, 1]) {
    stage.at(s, at); const wall = within(survey.walled, s, 4), deep = within(survey.hollow, s, 10), thick = 0.5 + 0.5 * noise2(s / 14, side * 7.7, 21), open = Math.max(1 - smoothstep(stage.startS + 10, stage.startS + 40, s), smoothstep(stage.finishS - 20, stage.finishS + 5, s));
    const put = (kind, edge, size, low2 = 0) => {
      const lat = side * (at.width / 2 + edge), x = at.x + Math.cos(at.yaw) * lat, z = at.z - Math.sin(at.yaw) * lat; stage.locate(x, z, null, pos); if (pos.edge < edge - 0.35) return;
      if (survey.inYard(x, z) > 0.1 && Math.abs((x - survey.yard.x) * survey.yard.ux + (z - survey.yard.z) * survey.yard.uz) < YARD.half - 1 || (side > 0 && Math.abs(s - survey.pub) < 9 && edge < 11)) return;
      if (stage.treesNear(x, z, 0.15, near).length) return;
      stage.normalAt(x, z, nrm); T.setFromUnitVectors(up, nrm.lerp(up, 0.35).normalize());
      const turn = kinds[kind].name === 'ivy' ? at.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2) + rng.range(-0.3, 0.3) : rng.range(0, 6.28); Q.setFromAxisAngle(up, turn).premultiply(T);
      M.compose(V(x, stage.heightAt(x, z) - low2, z), Q, V(size, size * rng.range(0.85, 1.15), size)); rows.push({ s, x, z, kind, seed: rng.next(), m: M.toArray() });
    };
    const from = wall > 0.3 ? 1.6 : 0.75;
    if (rng.chance(0.50 * (0.35 + thick) * (1 - 0.8 * open))) put(rng.int(2), from + rng.next() ** 1.6 * 5.5, rng.range(0.65, 1.25));
    if (rng.chance(0.15 * (0.3 + thick))) put(2, from + 0.5 + rng.next() * 5, rng.range(0.7, 1.35));
    if (rng.chance(0.07 * (1 - open))) put(3, from + 0.8 + rng.next() * 7, rng.range(0.7, 1.4));
    if (rng.chance(0.10 + 0.24 * deep) && wall < 0.3) put(4, 1.5 + deep * 0.7 + rng.range(0, 0.5), rng.range(0.8, 1.35));
    if (rng.chance(0.30)) put(5, wall > 0.3 ? 0.42 : rng.range(0.15, 1.1), rng.range(0.45, 0.95), 0.04);
  }
  const eye = V(0, 0, 0), look = V(0, 0, 0), was = V(1e9, 0, 0), faced = V(0, 0, 0); let edge = 0;
  const place = () => {
    for (const k of kinds) k.n = 0;
    for (const r of rows) { const k = kinds[r.kind], dx = r.x - eye.x, dz = r.z - eye.z, d2 = dx * dx + dz * dz; if (d2 > k.reach * k.reach || k.n >= k.most) continue; if (dx * look.x + dz * look.z < edge * Math.sqrt(d2) - 2.5) continue; k.mesh.instanceMatrix.array.set(r.m, k.n * 16); k.seeds.array[k.n++] = r.seed; }
    for (const k of kinds) { k.mesh.count = k.n; k.mesh.visible = k.n > 0; k.mesh.instanceMatrix.needsUpdate = true; k.seeds.needsUpdate = true; }
  };
  return {
    group,
    update(dt, run, view, camera) {
      if (!camera) return; eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(look); look.y = 0; look.normalize();
      if (eye.distanceToSquared(was) < 1.8 && look.dot(faced) > 0.985) return; was.copy(eye); faced.copy(look); edge = edgeOf(camera, 0.41); place();
    },
    dispose() { scene.remove(group); for (const k of kinds) { k.mesh.geometry.dispose(); k.mesh.dispose(); } leaf.dispose(); depth.dispose(); },
  };
}
