// One light for everything in the desert: a sun straight from above and a bit from behind, and rock that throws it back orange.
// Near the car the scene's shadow map knows what is in the sun. Further away, and for how much sky a place can see, the answers
// are worked out once and travel with every corner of the ground (vBake: sun 0..1, sky 0..1).
import * as THREE from '../../../../vendor/three.module.js';
import { shadeOf, litMaterial, depthMaterial } from '../../forest/shade.js';
import { SUN_DIR } from '../../look.js';

/** `lit(albedo, normal, bake, taps)` in linear light. taps > 1: soft shadow edges */
export const LIGHT = /* glsl */ `
  const vec3 EMBER = vec3(0.40, 0.195, 0.090);          // what sunlight is after it has been on red rock
  float shut = 1.0;                                      // for corners where the shadow map leaks: no more sun than this
  vec3 lit(vec3 albedo, vec3 n, vec2 bake, float taps) {
    float s = dot(n, uSun), sun = 0.0;
    if (s > 0.0) {
      sun = sunReaches(99.0, taps);
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        vec2 e = abs(vDirectionalShadowCoord[0].xy - 0.5) * 2.0; sun = min(sun, mix(1.0, bake.x, smoothstep(0.78, 0.97, max(e.x, e.y))));
      #else
        sun = bake.x;
      #endif
      sun = min(sun, shut);
    }
    float deep = 1.0 - bake.y;
    vec3 sky = softLight(n) * mix(0.16, 1.0, bake.y * bake.y) + sunColour() * EMBER * (0.16 * (1.0 - 0.55 * n.y) * bake.y + deep * (0.95 + 0.35 * abs(n.y)));
    return albedo * (sky + sunColour() * max(s, 0.0) * sun);
  }
  float gloss(vec3 n, float sharp) { vec3 v = normalize(uEye - vWorld); return pow(max(dot(reflect(-v, n), uSun), 0.0), sharp); }
`;

/** Sandstone. `rockAt(world, normal, far)` gives the colour in rgb and how open it is in a, and bends the normal. Beds go through the whole country at the same height. */
export const ROCK = /* glsl */ `
  uniform sampler2D uRock, uGrit;
  vec3 beds(float y, float x) {
    float w = y + 1.6 * (texture2D(uGrit, vec2(x * 0.0021, y * 0.004)).g - 0.5) * 2.0;
    float a = texture2D(uGrit, vec2(w * 0.031, 0.137)).g, b = texture2D(uGrit, vec2(w * 0.117, 0.611)).g, c = texture2D(uGrit, vec2(w * 0.43, 0.873)).r;
    vec3 red = mix(vec3(0.40, 0.125, 0.048), vec3(0.62, 0.255, 0.095), smoothstep(0.30, 0.68, a));
    red = mix(red, vec3(0.72, 0.40, 0.20), smoothstep(0.58, 0.76, b) * 0.62);
    red = mix(red, vec3(0.27, 0.080, 0.036), smoothstep(0.42, 0.26, b) * 0.6);
    return red * (0.80 + 0.40 * c);
  }
  vec4 rockAt(vec3 p, inout vec3 n, float size, float rough) {
    vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
    vec4 a = texture2D(uRock, p.zy * size), b = texture2D(uRock, p.xy * size + 0.4), d = texture2D(uRock, p.xz * size * 0.7), r = a * w.x + b * w.z + d * w.y;
    vec4 huge = texture2D(uRock, vec2(p.x * 0.7 + p.z * 0.72, p.y) * size * vec2(0.17, 0.21) + 0.13);
    vec3 c = beds(p.y, p.x * 0.7 + p.z) * (0.50 + 0.62 * r.b + 0.42 * huge.b);
    // water that has run down once in a hundred years leaves dark curtains
    float varnish = smoothstep(0.56, 0.74, texture2D(uGrit, vec2((p.x * 0.7 + p.z * 0.72) * 0.045, p.y * 0.006)).g) * (1.0 - w.y);
    c = mix(c, vec3(0.105, 0.040, 0.028), 0.42 * varnish * smoothstep(0.35, 0.65, huge.b + 0.4 * (r.g - 0.5)));
    vec3 bumps = vec3(0.0); bumps.zy += (a.rg - 0.5) * w.x; bumps.xy += (b.rg - 0.5) * w.z; bumps.xz += (d.rg - 0.5) * w.y;
    n = normalize(n + bumps * rough);
    return vec4(c * mix(0.42, 1.0, r.a * (0.45 + 0.55 * huge.a) + 0.12), mix(0.55, 1.0, r.a));
  }
`;

/**
 * For things built with Build (build.js): a colour per corner, a place on the sheet of paint, and how much of it swings in the wind.
 * @param {any} scene @param {{ map: any, instanced?: boolean, side?: any, glsl?: string }} o
 */
export function solidMaterial(scene, { map, instanced = false, side, glsl = '' }) {
  return litMaterial(shadeOf(scene), {
    side, uniforms: { uMap: { value: map } },
    vertexHead: 'attribute vec3 color; attribute float aSway; varying vec3 vDye; varying vec3 vN; varying vec2 vUv;',
    vertex: `mat4 m = modelMatrix${instanced ? ' * instanceMatrix' : ''}; worldPos = (m * vec4(position, 1.0)).xyz; worldNormal = normalize(mat3(m) * normal); vN = worldNormal; vDye = color; vUv = uv;
      if (aSway > 0.0) { float gust = sin(uTime * 1.9 + worldPos.x * 0.8 + worldPos.y) + 0.5 * sin(uTime * 5.3 + worldPos.z * 2.1); worldPos.xz += uWind * aSway * gust; worldPos.y += 0.3 * aSway * gust; }`,
    fragmentHead: `uniform sampler2D uMap; varying vec3 vDye; varying vec3 vN; varying vec2 vUv;\n${LIGHT}`,
    fragment: `vec4 t = texture2D(uMap, vUv); vec3 c = mix(t.rgb * vDye, t.rgb, t.a), n = normalize(vN); if (!gl_FrontFacing) n = -n;
      ${glsl}
      gl_FragColor = vec4(lit(c, n, vec2(1.0), 2.0), 1.0);`,
  });
}

/**
 * How much sun and sky every point of the land gets, from the shape of the land alone.
 * @param {(x: number, z: number) => number} height
 */
export function bakery(height) {
  const flat = Math.hypot(SUN_DIR.x, SUN_DIR.z), sx = SUN_DIR.x / flat, sz = SUN_DIR.z / flat, climb = SUN_DIR.y / flat;
  return {
    /** @param {number} far m to look toward the sun */
    sun(x, y, z, far = 26, step = 1.6) {
      let least = 1;
      for (let d = step; d < far; d += step) { const over = y + 0.1 + d * climb - height(x + sx * d, z + sz * d); if (over < least) least = over; if (least < -0.5) return 0; }
      return Math.max(0, Math.min(1, least * 1.6 + 0.6));
    },
  };
}
export { THREE, shadeOf, litMaterial, depthMaterial };
