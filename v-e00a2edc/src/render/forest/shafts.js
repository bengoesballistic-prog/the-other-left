// Sunlight made visible: soft slanting beams where the crowns let a patch of sun through, hanging in the haze.
// Each beam is one card turned about its own axis to face the eye, added over the picture, no depth written.
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp01, smoothstep } from '../../core/math.js';
import { COMMON } from './shade.js';

const LONG = 15;     // metres of beam from the ground up: it must be gone before it leaves the crowns, or it hangs in the open sky

/**
 * Pick gaps: spots on or beside the road that are sunny while most of their surroundings are not.
 * @param {import('../../types').Stage} stage
 * @param {{ read(points: Float32Array): Float32Array }} sunMap
 */
function findGaps(stage, sunMap) {
  const rng = new Rng(4242), spots = [], points = [];
  const ring = [[2.2, 0], [-2.2, 0], [0, 2.2], [0, -2.2], [1.6, 1.6], [-1.6, 1.6], [1.6, -1.6], [-1.6, -1.6]];
  for (let i = 4; i < stage.n - 4; i += 2) for (let k = 0; k < 5; k++) {
    const lat = rng.range(-13, 13), x = stage.px[i] + Math.cos(stage.yaw[i]) * lat, z = stage.pz[i] - Math.sin(stage.yaw[i]) * lat, y = stage.heightAt(x, z);
    spots.push({ x, y, z, s: i * stage.ds, lat });
    for (const [a, b] of [[0, 0], ...ring]) points.push(x + a, y, z + b);
  }
  const light = sunMap.read(Float32Array.from(points)), per = ring.length + 1, out = [];
  spots.forEach((p, i) => {
    const here = light[i * per]; let around = 0;
    for (let k = 1; k < per; k++) around += light[i * per + k] / ring.length;
    const value = here - around;
    if (here > 0.62 && around < 0.62) out.push({ ...p, value });
  });
  // the clearest gaps first, then no two beams on top of each other
  out.sort((a, b) => b.value - a.value);
  const kept = [];
  for (const p of out) if (!kept.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 5.5 ** 2)) kept.push(p);
  return { kept, rng };
}

/**
 * @param {import('../../types').RenderCtx} ctx
 * @param {any} shade
 * @param {any} sunMap
 */
export function createShafts(ctx, shade, sunMap) {
  const { stage, quality } = ctx;
  const { kept, rng } = findGaps(stage, sunMap), n = kept.length;
  const max = quality.level === 'high' ? 26 : 16, reach = quality.level === 'high' ? 62 : 48;
  const all = new Float32Array(n * 8);
  kept.forEach((p, i) => all.set([p.x, p.y, p.z, rng.range(0.55, 1.5), clamp01(0.35 + p.value) * smoothstep(0, 40, p.s) * rng.range(0.7, 1), rng.next(), 0, 0], i * 8));
  const data = new Float32Array(max * 8), buffer = new THREE.InstancedInterleavedBuffer(data, 8); buffer.setUsage(THREE.DynamicDrawUsage);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('iDim', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  g.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shade.uniforms, uReachFar: { value: reach } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: /* glsl */ `
      ${COMMON}
      attribute vec4 iPos; attribute vec4 iDim; uniform float uReachFar;
      varying vec3 vBeam; varying float vSeed; varying vec3 vRay;
      void main() {
        // widens a little toward the ground, as gaps between moving branches do
        vec3 base = iPos.xyz - uSun * 0.6, mid = base + uSun * position.y * ${LONG.toFixed(1)};
        vec3 look = normalize(mid - uEye), side = normalize(cross(uSun, look));
        float wide = iPos.w * mix(1.15, 0.75, position.y);
        vec3 p = mid + side * position.x * wide;
        float d = distance(uEye.xz, iPos.xz), toward = max(dot(look, uSun), 0.0);
        // haze scatters light forward: bright against the sun, almost nothing with the sun behind you
        float bright = (0.10 + 0.90 * toward * toward * toward) * iDim.x;
        bright *= smoothstep(3.0, 9.0, d) * (1.0 - smoothstep(uReachFar * 0.6, uReachFar, d));
        bright *= 0.85 + 0.15 * sin(uTime * 0.6 + iDim.y * 40.0);
        vBeam = vec3(position.x, position.y, bright); vSeed = iDim.y; vRay = p - uEye;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vBeam; varying float vSeed; varying vec3 vRay;
      void main() {
        float x = vBeam.x, across = 1.0 - x * x; across *= across;
        // a few finer streaks inside each beam
        across *= 0.72 + 0.28 * sin(x * 9.0 + vSeed * 40.0) * sin(x * 21.0 + vSeed * 90.0);
        float along = smoothstep(0.0, 0.14, vBeam.y) * smoothstep(1.0, 0.30, vBeam.y);
        // beams belong between the trunks. Higher up there is often open sky behind them, where they look like a mistake
        float low = 1.0 - smoothstep(0.10, 0.30, vRay.y / length(vRay));
        gl_FragColor = vec4(vec3(1.0, 0.80, 0.52) * across * along * low * vBeam.z * 0.32, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 30;
  const near = [];
  return {
    mesh, count: n,
    /** @param {any} eye @param {any[]} planes */
    select(eye, planes) {
      near.length = 0;
      for (let i = 0; i < n; i++) {
        const dx = all[i * 8] - eye.x, dz = all[i * 8 + 2] - eye.z, d = dx * dx + dz * dz;
        if (d < reach * reach) {
          let seen = true;
          for (let p = 0; p < 4 && seen; p++) {
            const { normal: q, constant: k } = planes[p], foot = q.x * all[i * 8] + q.y * all[i * 8 + 1] + q.z * all[i * 8 + 2] + k, s = shade.uniforms.uSun.value;
            if (Math.max(foot, foot + (q.x * s.x + q.y * s.y + q.z * s.z) * LONG) < -1.5) seen = false;
          }
          if (seen) near.push([d, i]);
        }
      }
      near.sort((a, b) => a[0] - b[0]);
      const m = Math.min(max, near.length);
      for (let k = 0; k < m; k++) for (let j = 0; j < 8; j++) data[k * 8 + j] = all[near[k][1] * 8 + j];
      g.instanceCount = m; mesh.visible = m > 0; buffer.needsUpdate = true;
    },
    dispose() { g.dispose(); material.dispose(); },
  };
}
