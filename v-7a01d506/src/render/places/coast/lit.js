// One light for everything on the coast: a hard sun, a blue sky, and the bright ground throwing some of it back up.
import * as THREE from '../../../../vendor/three.module.js';
import { shadeOf, litMaterial, depthMaterial } from '../../forest/shade.js';

/** Fragment helpers. `lit(albedo, normal, open, taps)`: open 0..1 = how much sky gets there. taps > 1: soft shadow edges */
export const LIGHT = /* glsl */ `
  vec3 lit(vec3 albedo, vec3 n, float open, float taps) {
    float s = dot(n, uSun);
    vec3 sky = softLight(n) * open + sunColour() * 0.075 * open * (1.0 - 0.6 * n.y);      // sunlit rock all around
    return albedo * (sky + (s > 0.0 ? sunColour() * s * sunReaches(99.0, taps) : vec3(0.0)));
  }
  float gloss(vec3 n, float sharp) { vec3 v = normalize(uEye - vWorld); return pow(max(dot(reflect(-v, n), uSun), 0.0), sharp); }
`;

/**
 * For things built with Build (build.js): position, normal, uv into its sheet, a colour per corner, and how much of it swings in the wind.
 * `glsl` may change c (linear albedo), n and shine before they are lit.
 * @param {any} scene @param {{ map: any, glsl?: string, side?: any, uniforms?: Record<string, any>, instanced?: boolean }} o
 */
export function solidMaterial(scene, { map, glsl = '', side, uniforms = {}, instanced = false }) {
  return litMaterial(shadeOf(scene), {
    side, uniforms: { uMap: { value: map }, ...uniforms },
    vertexHead: 'attribute vec3 color; attribute float aSway; varying vec3 vDye; varying vec3 vN; varying vec2 vUv;',
    vertex: `mat4 m = modelMatrix${instanced ? ' * instanceMatrix' : ''}; worldPos = (m * vec4(position, 1.0)).xyz; worldNormal = normalize(mat3(m) * normal); vN = worldNormal; vDye = color; vUv = uv;
      if (aSway > 0.0) { float gust = sin(uTime * 1.7 + worldPos.x * 0.8 + worldPos.y) + 0.5 * sin(uTime * 4.3 + worldPos.z * 2.1); worldPos.xz += uWind * aSway * gust; }`,
    fragmentHead: `uniform sampler2D uMap; varying vec3 vDye; varying vec3 vN; varying vec2 vUv;\n${LIGHT}`,
    fragment: `vec4 t = texture2D(uMap, vUv); vec3 c = mix(t.rgb * vDye, t.rgb, t.a), n = normalize(vN); float shine = 0.0; if (!gl_FrontFacing) n = -n;
      ${glsl}
      gl_FragColor = vec4(lit(c, n, 0.95, 2.0) + shine * sunColour() * gloss(n, 60.0), 1.0);`,
  });
}
export { shadeOf, litMaterial, depthMaterial };
