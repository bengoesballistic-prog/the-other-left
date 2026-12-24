// Dry grass where no wheel goes: in the middle of the track, along its edges, in the yard, and stubble where the harvester has been.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, noise2 } from '../../../core/math.js';
import { litMaterial } from './light.js';

const FLOATS = 7;                          // x y z turned | tall, how dry, which one
const RANGE = { low: [6, 16, 0.4], medium: [12, 40, 1], high: [16, 60, 1] };      // m behind, m ahead, how much of it

function tuft(blades) {
  const p = [], index = [];
  for (let b = 0; b < blades; b++) { const n = p.length / 3; p.push(b, 0, -1, b, 0, 1, b, 0.55, -1, b, 0.55, 1, b, 1, 0); index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4); }
  return { p, index };
}
const BLADES = {
  vertexHead: 'attribute vec4 iPlace; attribute vec3 iKind; varying vec3 vDye; varying vec3 vNorm; varying float vUp;',
  vertex: /* glsl */ `
    float b = position.x, t = position.y, k = hash1(iKind.z * 611.0 + b * 3.7), h = hash1(iKind.z * 377.0 + b * 9.1), g = iPlace.w + b * 2.4 + k, far = distance(iPlace.xyz, uEye);
    vec2 d = vec2(cos(g), sin(g)); float tall = iKind.x * (0.55 + 0.6 * h), out2 = tall * (0.25 + 0.75 * k) * t * t, wide = 0.0055 * (1.0 + 0.16 * far) * (1.0 + iKind.x) * (1.0 - 0.45 * t);
    vec3 q = vec3(d.x * (0.02 + 0.05 * h + out2), tall * (t - 0.32 * k * t * t), d.y * (0.02 + 0.05 * h + out2)) + vec3(-d.y, 0.0, d.x) * position.z * wide;
    q.xz += uWind * tall * t * t * 0.16 * sin(uTime * 2.6 + iPlace.x * 0.9 + iPlace.z * 0.7 + k * 2.0);
    // the wind of the car, and its floor
    vec2 off = iPlace.xz - uCar.xy; float near = length(off); q.xz += off / max(near, 0.3) * smoothstep(3.0, 1.0, near) * min(uCar.z * 0.02, 0.4) * tall * t;
    worldPos = iPlace.xyz + q; if (near < 2.3) { vec3 c = (uIntoCar * vec4(worldPos, 1.0)).xyz; if (abs(c.x) < 0.8 && c.y > 0.1) worldPos.y -= c.y - 0.1; }
    worldNormal = normalize(vec3(d.x * 0.5, 0.9, d.y * 0.5)); vNorm = worldNormal; vUp = t; vDye = vec3(iKind.y, h, k);`,
  fragmentHead: 'varying vec3 vDye; varying vec3 vNorm; varying float vUp;',
  fragment: /* glsl */ `
    float old = smoothstep(0.15, 0.75, vDye.x + 0.5 * (vDye.y - 0.5)); vec2 field = fieldAt(vWorld.xz);
    vec3 colour = mix(mix(vec3(0.105, 0.135, 0.030), vec3(0.20, 0.215, 0.060), vDye.z), mix(vec3(0.42, 0.31, 0.12), vec3(0.62, 0.48, 0.23), vDye.z), old), n = normalize(vNorm);
    float sky = mix(1.0, 0.36, smoothstep(-3.0, 1.0, field.y)) * mix(0.35, 1.0, vUp), s = max(dot(normalize(vWorld - uEye), uSun), 0.0);
    gl_FragColor = vec4(colour * (sunColour() * sunReaches(0.15 * vUp, field, 1.0) * (0.42 + 0.8 * s * s) * (0.4 + 0.6 * vUp) + softLight(n) * vec3(1.1, 0.95, 0.72) * sky), 1.0);`,
};

/** @param {import('../../../types').RenderCtx} ctx @param {import('./light.js').Light} light @param {any} field */
export function createGrass(ctx, light, field) {
  const { stage, scene, quality } = ctx, { survey } = stage, rng = new Rng(44), [behind, ahead, much] = RANGE[quality.level], pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  /** @type {number[][]} */
  const all = [];
  const add = (s, x, z, y, tall, dry) => { if (rng.next() < much) all.push([s, x, y, z, rng.range(0, 6.28), tall, dry, rng.next()]); };
  for (let s = 1; s < stage.length - 1; s += 0.24) {
    const i = Math.floor(s), yaw = stage.yaw[i], half = stage.width[i] / 2, f = s - i, x0 = stage.px[i] - Math.sin(yaw) * f, z0 = stage.pz[i] - Math.cos(yaw) * f, dry = 0.55 + 0.4 * noise2(s / 13, 3.1, 5);
    const at = (lat, tall, d) => { const x = x0 + Math.cos(yaw) * lat, z = z0 - Math.sin(yaw) * lat; if (tall > 0.2 && field.depth(x, z) < -2.5 && Math.abs(lat) > half + 0.5) return; add(s, x, z, stage.heightAt(x, z) - 0.01, tall, d); };
    if (noise2(s / 5, 9.2, 5) > -0.25) at(rng.range(-0.30, 0.30), rng.range(0.07, 0.15), dry);
    for (const side of [-1, 1]) { at(side * (half + rng.range(-0.25, 0.35)), rng.range(0.08, 0.2), dry + 0.1); if (rng.chance(0.8)) at(side * (half + rng.range(0.35, 1.2)), rng.range(0.16, 0.46), dry - 0.1 + rng.range(-0.2, 0.2)); }
  }
  for (const { points } of survey.tracks) for (let k = 1; k < points.length; k++) {
    const [ax, az] = points[k - 1], [bx, bz] = points[k], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    for (let u = 0; u < len; u += 0.16) {
      const lat = rng.chance(0.4) ? rng.range(-0.38, 0.38) : rng.range(1.0, 2.1) * (rng.chance(0.5) ? 1 : -1), x = ax + dx * u - dz * lat, z = az + dz * u + dx * lat;
      if (stage.locate(x, z, null, pos).edge < 0.2) continue;
      add(pos.s, x, z, stage.heightAt(x, z) - 0.01, Math.abs(lat) < 0.5 ? rng.range(0.10, 0.2) : rng.range(0.15, 0.36), 0.45 + rng.range(-0.2, 0.3));
    }
  }
  for (const b of survey.boxes) for (let n = b.half[0] * b.half[1] * 4 * 0.9; n > 0; n--) {
    // rows of stumps behind the harvester, anything at all in the yard and where people stand
    const cut = survey.combine && Math.hypot(b.x - survey.combine.x, b.z - survey.combine.z) < b.half[1] + 2, c = Math.cos(b.yaw), s = Math.sin(b.yaw), u = rng.range(-1, 1) * b.half[0], v = rng.range(-1, 1) * b.half[1];
    let x = b.x + u * c + v * s; const z = b.z - u * s + v * c; if (cut) x = (Math.floor(x / 0.8) + 0.5) * 0.8;
    if (stage.locate(x, z, null, pos).edge < 1 || field.depth(x, z) > 0 || stage.treesNear(x, z, 0.1, []).length) continue;
    add(pos.s, x, z, stage.heightAt(x, z) - 0.01, cut ? rng.range(0.16, 0.26) : rng.range(0.08, 0.26), cut ? 1.2 : 0.5 + rng.range(-0.2, 0.3));
  }
  all.sort((a, b) => a[0] - b[0]);
  const data = new Float32Array(all.length * FLOATS); all.forEach((a, i) => data.set(a.slice(1), i * FLOATS));
  /** where in the list every metre of road begins */
  const first = new Uint32Array(Math.ceil(stage.length) + 2); for (let s = 0, i = 0; s < first.length; s++) { while (i < all.length && all[i][0] < s) i++; first[s] = i; }
  const begin = (s) => first[Math.min(first.length - 1, Math.max(0, Math.floor(s)))];
  let most = 1; for (let s = 0; s < stage.length; s++) most = Math.max(most, begin(s + ahead + 1) - begin(s - behind - 1));

  const { p, index } = tuft(quality.level === 'low' ? 5 : 8), g = new THREE.InstancedBufferGeometry(), held = new Float32Array(most * FLOATS), buffer = new THREE.InstancedInterleavedBuffer(held, FLOATS); buffer.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(index); g.setAttribute('iPlace', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('iKind', new THREE.InterleavedBufferAttribute(buffer, 3, 4));
  const mesh = new THREE.Mesh(g, litMaterial(light, { ...BLADES, side: THREE.DoubleSide })); mesh.name = 'grass'; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = 6; scene.add(mesh);
  let shown = -1, count = 0, passed = 0, seenBy = null;
  // the mirror only needs what we have passed, and that comes first in the list
  mesh.onBeforeRender = (_r, _s, camera) => { if (seenBy && camera !== seenBy) g.instanceCount = passed; }; mesh.onAfterRender = () => { g.instanceCount = count; };
  return {
    mesh, count: all.length,
    update(s, camera) {
      seenBy = camera;
      if (Math.floor(s) === shown) return;
      shown = Math.floor(s); const a = begin(s - behind), b = Math.min(begin(s + ahead), a + most);
      held.set(data.subarray(a * FLOATS, b * FLOATS)); g.instanceCount = count = b - a; passed = Math.min(count, begin(s) - a); buffer.clearUpdateRanges(); buffer.addUpdateRange(0, (b - a) * FLOATS); buffer.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); g.dispose(); mesh.material.dispose(); },
  };
}
