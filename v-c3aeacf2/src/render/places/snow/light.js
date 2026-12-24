// How light behaves in snow. Everything in this place (ground, trees, cabins) asks these functions, so that they agree:
//   sun     : sharp shadows from the shadow map near the car, soft ones worked out ahead of time further away
//   shade   : the blue of the open sky, brighter where the snow beside it is lit: snow in shade is never dark
//   edges   : light creeps a little way into snow, so the border between sun and shade is soft and warm
//   sparkle : single flakes that happen to be turned the right way
import * as THREE from '../../../../vendor/three.module.js';
import { LOOK, skyGlsl, skyUniforms } from '../../look.js';

export const SNOW_LIGHT = /* glsl */ `
  // how much sun the shadow map near the car lets through; .y = how much it has a say here
  vec2 nearSun(float taps) {
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz; vec2 e = abs(c.xy - 0.5) * 2.0;
      float says = 1.0 - smoothstep(0.86, 0.98, max(max(e.x, e.y), abs(c.z - 0.5) * 2.0));
      if (says <= 0.0) return vec2(1.0, 0.0);
      float lit;
      if (taps > 1.0) lit = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, 1.0, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
      #if defined(SHADOWMAP_TYPE_PCF)
        else lit = texture(directionalShadowMap[0], vec3(c.xy, c.z + directionalLightShadows[0].shadowBias));
      #else
        else lit = 1.0;
      #endif
      return vec2(lit, says);
    #else
      return vec2(1.0, 0.0);
    #endif
  }
  // white stuff. sun: 0..1, open: how much sky is overhead, warm: how much lit snow is near by
  vec3 snowShine(vec3 colour, vec3 n, float sun, float open, float hollow) {
    float facing = dot(n, uSun), front = max(facing, 0.0), creep = smoothstep(-0.32, 0.18, facing) * (1.0 - smoothstep(0.0, 0.5, facing));
    vec3 direct = (front + creep * vec3(0.075, 0.05, 0.04)) * sun * sunColour();
    vec3 soft = softLight(n) * mix(0.62, 1.0, open) * hollow;
    // what comes out of the snow again on the shady side, blue because the red has stayed inside
    soft += vec3(0.014, 0.028, 0.052) * (0.6 + 0.8 * open);
    return colour * (direct + soft);
  }
  float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  // flakes: one per cell, each facing its own way. Cells grow with distance, so they never get smaller than a pixel
  float flakes(vec3 p, vec3 n, vec3 toEye, float far) {
    float size = 0.013 * exp2(floor(log2(max(far, 1.4) * 0.72))), near = 1.0 - smoothstep(16.0, 34.0, far);
    if (near <= 0.0) return 0.0;
    vec3 q = p / size, cell = floor(q); float roll = hash3(cell);
    if (roll < 0.60) return 0.0;
    vec3 tilt = vec3(hash3(cell + 7.1), hash3(cell + 3.7), hash3(cell + 11.3)) - 0.5;
    vec3 f = fract(q) - 0.5; float dot2 = smoothstep(0.46, 0.16, length(f - tilt * 0.4));
    float glint = max(dot(normalize(n + tilt * 3.2), normalize(uSun + toEye)), 0.0);        // crystals lie every which way
    return dot2 * smoothstep(0.968, 0.994, glint) * near;
  }
`;

/** The sky as a function, for ice and polish to mirror: `vec3 skyColor(vec3 d)`. Its names must not clash with what every snow material has */
export const mirrorSky = () => skyGlsl().replace('uniform vec3 uSun; ', '').replace(/uSunDisc/g, '0.0').replace('uniform float 0.0;', '');
export function mirrorUniforms() { const { uZenith, uHorizon, uSunColor } = skyUniforms(0); return { uZenith, uHorizon, uSunColor }; }

/** Sunlight as it reaches a flat surface, for things that are drawn without three's lights */
export const sunTint = () => new THREE.Color(LOOK.sunColor).multiplyScalar(LOOK.sunIntensity / Math.PI);
