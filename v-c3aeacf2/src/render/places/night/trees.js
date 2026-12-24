// The wood. A few shapes of old tree, each standing about many times, turned so that they lean over the lane.
// Detailed where the headlights are, plain beyond, and nothing at all where nobody could tell it from the night.
import * as THREE from '../../../../vendor/three.module.js';
import { hash2, noise2 } from '../../../core/math.js';
import { KIND } from '../../../core/places/night.js';
import { slopeAt } from '../../forest/trees.js';
import { edgeOf } from '../../lens.js';
import { depthMaterial, nightMaterial, shadeOf } from './light.js';
import { boulder, evergreen, oldTree, stump, youngTree } from './growth.js';
import { SPRAY, STUFF } from './textures.js';

/** normal bent by a slope given in uv */
export const BEND = /* glsl */ `
  vec3 bendBy(vec3 n, vec2 tilt, vec2 uv, vec3 p) {
    vec3 px = dFdx(p), py = dFdy(p); vec2 ux = dFdx(uv), uy = dFdy(uv); vec3 a = cross(py, n), b = cross(n, px), T = a * ux.x + b * uy.x, B = a * ux.y + b * uy.y;
    float m = max(dot(T, T), dot(B, B)); return m > 0.0 ? normalize(n - (T * tilt.x + B * tilt.y) * inversesqrt(m)) : n;
  }`;

const MOVE = /* glsl */ `
  mat4 m = modelMatrix * instanceMatrix; worldPos = (m * vec4(position, 1.0)).xyz; worldNormal = normalize(mat3(m) * normal); vN = worldNormal; vUv = uv; vSeed = aSeed; vUp = position.y;`;
const SWAY = /* glsl */ `
  { float h = max(0.0, position.y - 1.5) * 0.012; worldPos.xz += vec2(0.8, 0.5) * h * (sin(uClock * 1.7 + worldPos.x * 0.6 + aSeed * 9.0) + 0.5 * sin(uClock * 4.3 + worldPos.z * 1.9 + position.x)); }`;

export const WOOD = /* glsl */ `
  uniform highp sampler2DArray uStuff; varying vec3 vN; varying vec2 vUv; varying float vSeed; varying float vUp; ${BEND}`;
const WOOD_MAIN = /* glsl */ `
  vec3 n = normalize(vN), p = vWorld; float smoothBark = step(0.5, fract(vSeed * 0.5) * 2.0), seed = fract(vSeed);
  vec4 t = texture(uStuff, vec3(vUv, smoothBark > 0.5 ? ${STUFF.beech}.0 : ${STUFF.oak}.0)), big = texture(uStuff, vec3(p.xz * 0.11 + p.y * 0.07, ${STUFF.stone}.0));
  vec3 c = smoothBark > 0.5 ? mix(vec3(0.052, 0.056, 0.048), vec3(0.150, 0.148, 0.126), t.a * 0.7 + t.b * 0.3) : mix(vec3(0.034, 0.026, 0.020), vec3(0.205, 0.165, 0.125), t.b * (0.55 + 0.6 * t.a));
  c *= mix(0.72, 1.15, seed);
  // rain runs down one side and leaves it black, moss likes the foot and whatever faces up
  float run = smoothstep(0.35, 0.65, texture(uStuff, vec3(vUv.x * 0.31 + seed, 0.03 * vUv.y, ${STUFF.stone}.0)).b); c *= mix(0.45, 1.0, run);
  float moss = smoothstep(0.42, 0.68, big.b * 0.75 + 0.55 * exp(-max(0.0, vUp) * 0.7) + 0.35 * n.y + 0.22 * (t.b - 0.5) - 0.12);
  c = mix(c, mix(vec3(0.022, 0.040, 0.010), vec3(0.085, 0.118, 0.026), t.b * 0.6 + big.a * 0.5), moss * 0.88);
  float away = distance(p, uEye), close = 1.0 - smoothstep(16.0, 40.0, away);
  if (close > 0.0) n = bendBy(n, (t.xy - 0.5) * (smoothBark > 0.5 ? 1.0 : 2.4) * close * (1.0 - 0.5 * moss), vUv, p);
  gl_FragColor = vec4(night(p, n, c, 0.0, 2.0), 1.0);
  // wet bark shines along its edges
  gl_FragColor.rgb += beam(p) * shadeSeen * pow(1.0 - clamp(dot(n, normalize(uEye - p)), 0.0, 1.0), 3.0) * 0.012 * run;`;

export const LEAF = /* glsl */ `uniform sampler2D uSpray; varying vec3 vN; varying vec2 vUv; varying float vSeed; varying float vUp;
  float cut(float a) {
    #ifdef SOFT
      a = clamp((a - 0.42) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0); if (a < 0.02) discard; return a;
    #else
      if (a < 0.42) discard; return 1.0;
    #endif
  }`;
export const LEAF_MAIN = /* glsl */ `
  vec4 t = texture2D(uSpray, vUv); float a = cut(t.a); vec3 n = normalize(vN), p = vWorld, view = normalize(p - uEye); if (dot(n, view) > 0.0) n = -n;
  float seed = fract(vSeed * 7.3); vec3 c = t.rgb * mix(vec3(0.78, 0.72, 0.8), vec3(1.25, 1.12, 0.9), seed);
  // wet leaves on this side are darker, and shine; those with the light behind them glow
  gl_FragColor = vec4(night(p, normalize(n - view * 0.7), c, 0.55, 1.0), a);
  gl_FragColor.rgb += beam(p) * shadeSeen * 0.010 * smoothstep(0.5, 0.9, t.g + 0.4 * abs(n.y));`;

/** @param {import('../../../types').RenderCtx} ctx @param {{ stuff: any, sprays: any }} maps */
export function createTrees(ctx, maps) {
  const { scene, stage, quality } = ctx, { trees } = stage, low = quality.level === 'low', soft = !low, shade = shadeOf(scene);
  const group = new THREE.Group(); group.name = 'trees';
  const oak = (seed, o = {}) => ({ seed, tall: 16, r: 0.45, fork: 4.4, limbs: 5, lean: 0.42, spread: 0.95, spray: SPRAY.oak, leaves: 84, ivy: 0, rough: 1, ...o }), beech = (seed, o = {}) => ({ seed, tall: 19, r: 0.36, fork: 6.2, limbs: 5, lean: 0.30, spread: 0.80, spray: SPRAY.beech, leaves: 92, ivy: 0, rough: 0.3, ...o });
  const old = (o) => (fine) => oldTree({ ...o, fine, leaves: fine ? o.leaves : Math.round(o.leaves * 0.5), ivy: fine ? o.ivy : Math.min(4, o.ivy) });
  /** shape, height and radius it was made with, kinds it stands for */
  const models = [
    { kind: KIND.oak, tall: 16, r: 0.45, make: old(oak(3, { ivy: 12 })) }, { kind: KIND.oak, tall: 16, r: 0.45, make: old(oak(8, { fork: 3.3, limbs: 6, lean: 0.6 })) }, { kind: KIND.oak, tall: 16, r: 0.45, make: old(oak(14, { fork: 5.3, limbs: 4, lean: 0.35, ivy: 7 })) },
    { kind: KIND.beech, tall: 19, r: 0.36, make: old(beech(21)) }, { kind: KIND.beech, tall: 19, r: 0.36, make: old(beech(27, { fork: 4.6, lean: 0.5 })) },
    { kind: KIND.young, tall: 7.5, r: 0.1, make: (fine) => youngTree(5, 7.5, 0.1, fine) },
    { kind: KIND.holly, tall: 3.2, r: 0.13, make: (fine) => evergreen(9, 3.2, 0.95, fine ? 34 : 16) },
    { kind: KIND.yew, tall: 8.5, r: 0.55, make: (fine) => evergreen(12, 8.5, 2.6, fine ? 60 : 40) },
    { kind: KIND.rock, tall: 1.35, r: 1, make: () => boulder(3) }, { kind: KIND.stump, tall: 1, r: 1, make: () => stump(2) },
  ];
  const uniforms = { uStuff: { value: maps.stuff }, uSpray: { value: maps.sprays } };
  const wood = nightMaterial(scene, { uniforms, vertexHead: 'attribute float aSeed; varying vec3 vN; varying vec2 vUv; varying float vSeed; varying float vUp;', vertex: MOVE, fragmentHead: WOOD, fragment: WOOD_MAIN });
  const leaf = nightMaterial(scene, { uniforms, defines: soft ? { SOFT: 1 } : {}, alphaToCoverage: soft, side: THREE.DoubleSide, vertexHead: 'attribute float aSeed; uniform float uClock; varying vec3 vN; varying vec2 vUv; varying float vSeed; varying float vUp;', vertex: MOVE + SWAY, fragmentHead: LEAF, fragment: LEAF_MAIN });
  const flat = { vertexHead: 'attribute float aSeed; varying vec2 vUv; varying vec3 vN; varying float vSeed; varying float vUp;', vertex: MOVE };
  const woodDepth = depthMaterial(shade, flat), leafDepth = depthMaterial(shade, { ...flat, uniforms, fragmentHead: 'uniform sampler2D uSpray; varying vec2 vUv;', fragment: 'if (texture2D(uSpray, vUv).a < 0.45) discard;' });
  const MOST = [90, 200], sets = [], still = (kind) => kind === KIND.rock || kind === KIND.stump;
  for (const m of models) for (const far of [0, 1]) {
    if (still(m.kind) ? !far : low && !far && m.kind !== KIND.oak && m.kind !== KIND.beech) continue;
    const g = m.make(!far), most = MOST[far], seeds = new THREE.InstancedBufferAttribute(new Float32Array(most), 1); seeds.setUsage(THREE.DynamicDrawUsage);
    const parts = (g.leaf.p.length ? ['wood', 'leaf'] : ['wood']).map((part) => {
      const geo = g.geometry(/** @type {any} */ (part)); geo.setAttribute('aSeed', seeds);
      const mesh = new THREE.InstancedMesh(geo, part === 'wood' ? wood : leaf, most); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.customDepthMaterial = part === 'wood' ? woodDepth : leafDepth;
      mesh.castShadow = quality.shadows && (!far || part === 'wood' || still(m.kind)) && !(low && part === 'leaf'); mesh.frustumCulled = false; mesh.count = 0; mesh.name = `${part} ${m.kind}${far ? ' far' : ''}`; mesh.renderOrder = part === 'leaf' ? 10 : far ? 5 : 1; group.add(mesh); return mesh;
    });
    if (parts[1]) parts[1].instanceMatrix = parts[0].instanceMatrix;             // the leaves hang where the wood is
    sets.push({ m, far, parts, seeds });
  }
  scene.add(group);

  // where every tree stands, once: a matrix each, turned to lean over the road
  const list = [], pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
  for (let i = 0; i < trees.n; i++) {
    const kind = trees.kind[i], fits = models.filter((m) => m.kind === kind); if (!fits.length || trees.roadDist[i] > 48) continue;
    const pick = fits[Math.floor(hash2(i, 7, 3) * fits.length) % fits.length], x = trees.x[i], z = trees.z[i], r = trees.r[i] / pick.r, tall = trees.h[i] / pick.tall;
    stage.locate(x, z, null, pos);
    // toward the lane, more or less: the first row leans in, the others lean wherever they like
    const inward = pos.yaw + (pos.lat > 0 ? Math.PI : 0), any = trees.rot[i], near = trees.roadDist[i] < 5 && kind <= KIND.beech, turn = near ? inward + 0.75 * noise2(x, z, 5) : any;
    const [gx, gz] = slopeAt(stage, x, z), sink = Math.min(0.45, Math.hypot(gx, gz) * trees.r[i] * 1.1) + (kind === KIND.rock ? 0.25 * trees.r[i] : 0);
    M.compose(P.set(x, trees.y[i] - sink, z), Q.setFromEuler(E.set(0, turn, 0)), S.set(kind === KIND.holly || kind === KIND.yew ? tall : (r + tall) / 2, tall, kind === KIND.holly || kind === KIND.yew ? tall : (r + tall) / 2));
    // the trunk has to be as thick as what the car hits
    if (kind <= KIND.beech || still(kind)) S.setX(r), M.compose(P, Q, S.setZ(r));
    list.push({ x, z, model: pick, matrix: M.toArray(), seed: hash2(i, 3, 9) * 0.98 + (kind === KIND.oak || kind === KIND.stump ? 0 : 1), low: kind === KIND.holly || still(kind) });
  }
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), was = new THREE.Vector3(1e9, 0, 0), faced = new THREE.Vector3(); let edge = 0;
  const NEAR = low ? 14 : quality.level === 'high' ? 34 : 23, FAR = low ? 46 : 68;
  const place = () => {
    for (const s of sets) s.n = 0;
    for (const t of list) {
      const dx = t.x - eye.x, dz = t.z - eye.z, d2 = dx * dx + dz * dz; if (d2 > FAR * FAR) continue;
      const d = Math.sqrt(d2), ahead = (dx * look.x + dz * look.z) / (d + 1e-3); if (ahead < edge && d > 13 && !(ahead < -0.86 && d < 34)) continue;
      if (t.low && d > 44) continue;
      const set = sets.find((s) => s.m === t.model && s.far === (d < NEAR && ahead > 0.1 ? 0 : 1)) || sets.find((s) => s.m === t.model && s.far); if (set.n >= set.seeds.count) continue;
      set.parts[0].instanceMatrix.array.set(t.matrix, set.n * 16); set.seeds.array[set.n++] = t.seed;
    }
    for (const s of sets) { for (const p of s.parts) { p.count = s.n; p.visible = s.n > 0; } s.parts[0].instanceMatrix.needsUpdate = true; s.seeds.needsUpdate = true; }
  };
  return {
    group,
    update(dt, run, view, camera) {
      if (!camera) return;
      eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(look); look.y = 0; look.normalize();
      if (eye.distanceToSquared(was) < 2.2 && look.dot(faced) > 0.985) return;
      was.copy(eye); faced.copy(look); edge = edgeOf(camera, 0.375); place();
    },
    dispose() { scene.remove(group); for (const s of sets) for (const p of s.parts) { p.geometry.dispose(); p.dispose(); } for (const m of [wood, leaf, woodDepth, leafDepth]) m.dispose(); },
  };
}
