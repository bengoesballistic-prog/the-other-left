// Motes of dust drifting between the trees. They only show where the sun gets through, so they trace the shafts of
// light the forest draws. A box of specks travels with the eye and wraps round it; the graphics card does the rest.
import * as THREE from '../../../vendor/three.module.js';
import { Rng } from '../../core/math.js';
import { card } from './pool.js';

const BOX = 15;           // metres each way

/** @param {import('../../types').RenderCtx} ctx */
export function createAir(ctx, shared) {
  const count = { low: 0, medium: 420, high: 900 }[ctx.quality.level], rng = new Rng(99);
  const g = new THREE.InstancedBufferGeometry(), sq = card(), seat = new Float32Array(count * 4);
  for (let i = 0; i < seat.length; i++) seat[i] = rng.next();
  g.setAttribute('position', sq.attributes.position); g.setIndex(sq.index);
  g.setAttribute('aSeat', new THREE.InstancedBufferAttribute(seat, 4)); g.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uTime: { value: 0 }, uFloor: { value: 0 } }, transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: /* glsl */ `
      attribute vec4 aSeat; uniform float uTime; uniform float uFloor; uniform vec3 uSun; uniform sampler2D tCanopy; uniform vec4 uCanopy; uniform mat4 uCarInv;
      varying vec2 vUv; varying float vGlow;
      void main() {
        const vec3 box = vec3(${(BOX * 2).toFixed(1)}, 5.0, ${(BOX * 2).toFixed(1)});
        vec3 drift = vec3(0.22, -0.03, 0.13) * uTime + vec3(sin(uTime * 0.6 + aSeat.w * 40.0), sin(uTime * 0.43 + aSeat.w * 70.0), cos(uTime * 0.5 + aSeat.w * 90.0)) * 0.25;
        vec3 centre = vec3(cameraPosition.x, uFloor + 2.4, cameraPosition.z);
        vec3 p = centre + (fract(aSeat.xyz + (drift - centre) / box) - 0.5) * box;
        // follow the sunbeam down to the ground: is that spot lit?
        float up = max(0.0, p.y - uFloor) / uSun.y, d = distance(p, cameraPosition);
        float lit = textureLod(tCanopy, (p.xz - uSun.xz * up) * uCanopy.xy + uCanopy.zw, 0.0).r;
        vec3 q = abs((uCarInv * vec4(p, 1.0)).xyz - vec3(0.0, 0.8, 0.3)) - vec3(0.85, 0.65, 1.3);
        float clear = step(0.0, max(q.x, max(q.y, q.z)));                       // none inside the cabin
        float toward = max(0.0, dot(normalize(p - cameraPosition), uSun));
        vGlow = smoothstep(0.35, 0.8, lit) * clear * (0.10 + pow(toward, 3.0)) * smoothstep(1.4, 2.6, d) * smoothstep(${BOX.toFixed(1)}, ${(BOX * 0.6).toFixed(1)}, d);
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        if (vGlow < 0.02) return;
        vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += position.xy * (0.004 + 0.005 * aSeat.w);
        vUv = position.xy; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying float vGlow;
      void main() { float a = max(0.0, 1.0 - dot(vUv, vUv)); gl_FragColor = vec4(vec3(1.0, 0.88, 0.66) * a * vGlow * 0.55, 1.0); }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'motes'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 6; mesh.visible = count > 0;
  return {
    mesh,
    /** @param {number} floor ground height under the eye */
    update(time, floor) { mat.uniforms.uTime.value = time % 3600; mat.uniforms.uFloor.value = floor; },
    dispose() { g.dispose(); mat.dispose(); },
  };
}
