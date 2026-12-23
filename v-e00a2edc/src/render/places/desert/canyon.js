// The slot: two walls of sandstone that the wind and a river have carved together, and a bridge of rock over the road.
// The foot of the wall stands where the physics has its wall (FOOT m from the edge). Everything above the roof of a car may bulge, lean and hang over.
import * as THREE from '../../../../vendor/three.module.js';
import { clamp, lerp, noise2, smoothstep } from '../../../core/math.js';
import { FOOT } from '../../../core/places/desert.js';
import { skyInSlot } from './ground.js';
import { LIGHT, ROCK, litMaterial, shadeOf } from './light.js';

const LENGTH = 40, UP = [0, 0.35, 0.8, 1.4, 2.0, 2.7, 3.5, 4.3, 5.2, 6.1, 7, 8, 9, 10.1, 11.2, 12.4, 13.6, 14.8, 16];   // m, for a wall of 16 m

/** m from the edge of the road to the rock, `y` m up a wall that is h m high */
function carve(s, w, y, h) {
  const t = y / h, free = smoothstep(1.7, 5, y);
  // long waves that lean along the road, the way water went round the bends; thin beds on top of them
  const wave = 0.95 * noise2(s / 13 + 31 * w, y / 5.5 + s / 60, 71) + 0.42 * noise2(s / 5.2 - 17 * w, y / 2.4, 72) + 0.26 * Math.sin(y * 1.35 + s * 0.11 + 2.2 * noise2(s / 21, w * 3, 73));
  const thin = 0.10 * noise2(s / 9, y * 1.7 + 11 * w, 74) + 0.06 * noise2(s / 1.6, y * 2.3, 75);
  return clamp(FOOT + 0.04 + 0.05 * noise2(s / 2.3, y + w * 5, 76) + free * (0.35 + 1.0 * t * t + 1.15 * wave) + (0.25 + free) * thin, y < 1.7 ? FOOT - 0.02 : 0.15, 3.3);
}

/** @param {import('../../../types').RenderCtx} ctx @param {any} ground */
export function createCanyon(ctx, ground) {
  const { stage, scene, quality } = ctx, v = stage.survey, group = new THREE.Group(), lite = quality.level === 'low'; group.name = 'canyon';
  const material = rockMaterial(scene, ground), meshes = [];
  const add = (g, name) => { const m = new THREE.Mesh(g, material); m.name = name; m.matrixAutoUpdate = false; m.castShadow = quality.shadows; m.receiveShadow = true; m.renderOrder = 8; group.add(m); meshes.push(m); return m; };
  for (let s = v.slot0 - 16; s < v.slot1 + 16; s += LENGTH) for (const w of [-1, 1]) add(wall(stage, ground, s, Math.min(v.slot1 + 16, s + LENGTH), w, lite ? 2 : 1), 'canyon wall');
  for (const p of stage.props) if (p.kind === 'arch') add(arch(stage, ground, p.s), 'arch');
  scene.add(group);
  return { group, meshes, update() {}, dispose() { scene.remove(group); for (const m of meshes) m.geometry.dispose(); material.dispose(); } };
}

/**
 * The cabin is a scene of its own and knows nothing of rock. So the walls stand in there as well, as shadows only.
 * @param {import('../../../types').RenderCtx} ctx @param {{ meshes: any[] }} canyon
 */
export function createSlotShade({ scene, stage }, { meshes }) {
  const v = stage.survey, group = new THREE.Group(), ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), into = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  group.name = 'canyon shade'; group.matrixAutoUpdate = false;
  for (const m of meshes) { const g = new THREE.Mesh(m.geometry, ghost); g.castShadow = true; g.matrixAutoUpdate = false; g.renderOrder = -10; group.add(g); }
  scene.add(group);
  return {
    update(dt, run) {
      group.visible = run.s > v.slot0 - 40 && run.s < v.slot1 + 40; if (!group.visible) return;
      const { pos, quat } = run.car; group.matrix.copy(into.compose(p.set(pos.x, pos.y, pos.z), q.set(quat.x, quat.y, quat.z, quat.w), one)).invert(); group.matrixWorldNeedsUpdate = true;
      meshes.forEach((m, i) => { const { center, radius } = m.geometry.boundingSphere; group.children[i].visible = center.distanceTo(p) < radius + 24; });
    },
    dispose() { scene.remove(group); ghost.dispose(); },
  };
}

/** @param {any} scene @param {any} ground */
export const rockMaterial = (scene, ground, instanced = false) => litMaterial(shadeOf(scene), {
  vertexHead: `${instanced ? '' : 'attribute vec2 aBake; '}varying vec2 vBake; varying vec3 vN;`,
  vertex: instanced ? 'mat3 k = mat3(instanceMatrix); worldPos = (instanceMatrix * vec4(position, 1.0)).xyz; worldNormal = normalize(k * (normal / vec3(dot(k[0], k[0]), dot(k[1], k[1]), dot(k[2], k[2])))); vN = worldNormal; vBake = vec2(1.0);' : 'worldPos = position; worldNormal = normal; vN = normal; vBake = aBake;',
  uniforms: { uRock: { value: ground.rock }, uGrit: { value: ground.grit } },
  fragmentHead: `varying vec2 vBake; varying vec3 vN;\n${ROCK}\n${LIGHT}`,
  fragment: /* glsl */ `
    vec3 n = normalize(vN); float up = smoothstep(0.55, 0.85, n.y); vec4 r = rockAt(vWorld, n, ${instanced ? '0.21' : '0.13'}, 1.35), g = texture2D(uGrit, vWorld.xz * 0.4);
    // sand lies on every ledge
    vec3 c = mix(r.rgb, vec3(0.60, 0.335, 0.175) * (0.75 + 0.5 * g.r), up * 0.75 * smoothstep(0.35, 0.6, g.g + 0.2));
    gl_FragColor = vec4(lit(c, n, vec2(vBake.x, vBake.y * r.a), 2.0), 1.0);`,
});

/** One side of a stretch of canyon, from the sand up and over the edge */
function wall(stage, ground, s0, s1, w, step) {
  const rows = Math.max(2, Math.round((s1 - s0) / step) + 1), cols = UP.length + 3, P = [], B = [], I = [], at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 };
  for (let r = 0; r < rows; r++) {
    const s = s0 + ((s1 - s0) * r) / (rows - 1); stage.at(s, at);
    const half = at.width / 2, rx = Math.cos(at.yaw) * w, rz = -Math.sin(at.yaw) * w, spot = (e) => [at.x + rx * (half + e), at.z + rz * (half + e)], top = (e) => ground.land(...spot(e)), h = Math.max(0.05, top(7) - at.y);
    const put = (e, y) => { const [x, z] = spot(e), Y = at.y + y; P.push(x, Y, z); B.push(ground.bake.sun(x + rx * -0.15, Y, z + rz * -0.15, 26, 1.1), skyInSlot(stage, s, y)); };
    let e = FOOT;
    for (const u of UP) { const y = (u / 16) * h; e = h < 0.4 ? FOOT + 1 : carve(s, w, y, Math.max(6, h)); put(e, y - (u ? 0 : 0.5)); }
    // over the edge, until the squares of the land take over
    put(lerp(e, 4, 0.35), h + 0.16); put(4.2, Math.max(h, top(4.2) - at.y) + 0.12); put(7.2, top(7.2) - at.y + 0.05);
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = r * cols + c, d = a + cols; if (w < 0) I.push(a, d, a + 1, a + 1, d, d + 1); else I.push(a, a + 1, d, a + 1, d + 1, d); }
  return shell(P, B, I);
}
function shell(P, B, I) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aBake', new THREE.Float32BufferAttribute(B, 2)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

/** What is left where the river once went under instead of round */
function arch(stage, ground, s) {
  const at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }; stage.at(s, at);
  const P = [], B = [], I = [], LONG = 26, ROUND = 14, rx = Math.cos(at.yaw), rz = -Math.sin(at.yaw), fx = -Math.sin(at.yaw), fz = -Math.cos(at.yaw), wide = at.width / 2 + 3.4;
  for (let i = 0; i <= LONG; i++) {
    const t = (i / LONG) * 2 - 1, thick = 1.15 + 1.5 * Math.abs(t) ** 2.4 + 0.22 * noise2(t * 3, 4, 81), mid = 10.3 - 3.6 * Math.abs(t) ** 2.6 + 0.5 * noise2(t * 2, 9, 82), skew = 1.6 * t + 0.5 * noise2(t * 2, 1, 83);
    for (let j = 0; j <= ROUND; j++) {
      const a = ((j % ROUND) / ROUND) * Math.PI * 2, bump = 1 + 0.16 * noise2(t * 5 + Math.cos(a), Math.sin(a) * 1.5, 84) + 0.08 * noise2(t * 13, a * 2, 85), q = Math.sin(a) * thick * bump * (Math.sin(a) > 0 ? 0.8 : 1), f = skew + Math.cos(a) * thick * 1.25 * bump;
      const x = at.x + rx * t * wide + fx * f, z = at.z + rz * t * wide + fz * f, y = at.y + mid + q; P.push(x, y, z); B.push(ground.bake.sun(x, y, z, 26, 1.1), clamp(0.55 + 0.4 * Math.sin(a), 0, 1));
    }
  }
  for (let i = 0; i < LONG; i++) for (let j = 0; j < ROUND; j++) { const a = i * (ROUND + 1) + j, d = a + ROUND + 1; I.push(a, a + 1, d, a + 1, d + 1, d); }
  return shell(P, B, I);
}
