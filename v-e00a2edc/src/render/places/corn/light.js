// The light of a golden evening between walls of corn, for everything this place draws itself: one low sun, cut by the crop, a big sky,
// leaves that glow when the sun is behind them, and dust in the air that lights up toward it.
import * as THREE from '../../../../vendor/three.module.js';
import { LOOK, SUN_DIR } from '../../look.js';
import { COMMON, shadeOf } from '../../forest/shade.js';
import { DEPTH_SPAN, getField } from './field.js';

/** @typedef {ReturnType<typeof createLight>} Light */

/** The uniforms everything here shares. The forest's `shade` measures the soft light and keeps the time; the rest is ours. */
export function createLight(ctx) {
  const shade = shadeOf(ctx.scene), { map, frame } = getField(ctx.stage).texture();
  const uniforms = {
    ...shade.uniforms,
    uField: { value: map }, uFrame: { value: frame },
    uHaze: { value: new THREE.Color(LOOK.haze) }, uGlow: { value: new THREE.Color(LOOK.glow) }, uThick: { value: LOOK.hazeDensity },
    /** the car: x, z, how fast (m/s), how far it is into the crop (m) */
    uCar: { value: new THREE.Vector4() },
    /** from the world into the car's own axes: nothing that flies or falls may end up on somebody's lap */
    uIntoCar: { value: new THREE.Matrix4() },
  };
  uniforms.uSun.value.copy(SUN_DIR);
  return {
    shade, uniforms,
    update(dt, run, view, eye) {
      const { car } = run;
      uniforms.uEye.value.copy(eye); uniforms.uTime.value = view ? view.time : uniforms.uTime.value + dt;
      uniforms.uCar.value.set(car.pos.x, car.pos.z, Math.hypot(car.vel.x, car.vel.z), Math.max(0, run.offRoad - 1));
      uniforms.uIntoCar.value.compose(_p.copy(car.pos), _q.copy(car.quat), _one).invert();
      shade.measure(ctx.renderer, ctx.scene);
    },
    dispose() { map.dispose(); },
  };
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1);

export const FIELD_GLSL = /* glsl */ `
  uniform sampler2D uField; uniform vec4 uFrame; uniform vec4 uCar; uniform mat4 uIntoCar;
  vec2 fieldAt(vec2 p) { vec2 q = texture2D(uField, (p - uFrame.xy) * uFrame.zw).rg; return vec2(q.x * 5.0 - 1.0, (q.y - 0.50196) * ${(DEPTH_SPAN * 2).toFixed(1)}); }
`;

const VERTEX_HEAD = /* glsl */ `
  #include <common>
  #include <shadowmap_pars_vertex>
  varying vec3 vWorld;
  ${COMMON}${FIELD_GLSL}`;
const VERTEX_TAIL = /* glsl */ `
  vWorld = worldPos;
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(worldPos + worldNormal * directionalLightShadows[0].shadowNormalBias, 1.0);
  #endif`;
const FRAGMENT_HEAD = /* glsl */ `
  #include <common>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  varying vec3 vWorld;
  ${COMMON}${FIELD_GLSL}
  uniform vec3 uAmbient[6]; uniform vec3 uHaze; uniform vec3 uGlow; uniform float uThick;
  vec3 softLight(vec3 n) {
    vec3 q = n * n;
    return q.x * (n.x > 0.0 ? uAmbient[0] : uAmbient[1]) + q.y * (n.y > 0.0 ? uAmbient[2] : uAmbient[3]) + q.z * (n.z > 0.0 ? uAmbient[4] : uAmbient[5]);
  }
  vec3 sunColour() {
    #if NUM_DIR_LIGHTS > 0
      return directionalLights[0].color * RECIPROCAL_PI;
    #else
      return vec3(1.3, 0.85, 0.4);
    #endif
  }
  // above: m over the ground. field: fieldAt() here. Leaves close by are in the shadow map; further away the picture of the field knows
  float sunReaches(float above, vec2 field, float taps) {
    float lit = smoothstep(field.x - 0.35, field.x + 0.45, above);
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz;
      vec2 e = abs(c.xy - 0.5) * 2.0;
      float outside = smoothstep(0.86, 0.98, max(e.x, e.y));
      if (outside < 1.0) {
        float near = 1.0;
        if (taps > 1.0) near = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, 1.0, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
        #if defined(SHADOWMAP_TYPE_PCF)
          else near = texture(directionalShadowMap[0], vec3(c.xy, c.z + directionalLightShadows[0].shadowBias));
        #endif
        lit = mix(near * mix(1.0, lit, smoothstep(11.0, 17.0, distance(vWorld.xz, uEye.xz))), lit, outside);
      }
    #endif
    return lit;
  }
  /** dust in the evening air: pale, and gold where you look toward the sun */
  vec3 air(vec3 colour) {
    vec3 v = vWorld - uEye; float far = length(v), a = uThick * far;
    float s = max(dot(v / max(far, 0.01), uSun), 0.0);
    return mix(colour, uHaze + uGlow * (0.55 * s * s * s + 0.6 * pow(s, 16.0)), 1.0 - exp(-a * a - 0.35 * a));
  }
`;
const FRAGMENT_TAIL = /* glsl */ `
  gl_FragColor.rgb = air(gl_FragColor.rgb);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

/**
 * A material for the visible pass. `vertex` fills worldPos and worldNormal, `fragment` writes gl_FragColor in linear light.
 * @param {Light} light
 * @param {{ vertexHead?: string, vertex: string, fragmentHead?: string, fragment: string, uniforms?: Record<string, any>, defines?: Record<string, any>, side?: any, more?: object }} o
 */
export function litMaterial(light, o) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...light.uniforms, ...o.uniforms }, defines: o.defines || {}, lights: true, side: o.side ?? THREE.FrontSide, ...o.more,
    vertexShader: `${VERTEX_HEAD}\n${o.vertexHead || ''}\nvoid main() {\n vec3 worldPos; vec3 worldNormal;\n ${o.vertex}\n ${VERTEX_TAIL}\n}`,
    fragmentShader: `${FRAGMENT_HEAD}\n${o.fragmentHead || ''}\nvoid main() {\n ${o.fragment}\n ${FRAGMENT_TAIL}\n}`,
  });
}

/** The same shape, for the shadow map. @param {Light} light */
export function depthMaterial(light, o) {
  return new THREE.ShaderMaterial({
    uniforms: { ...light.uniforms, ...o.uniforms }, defines: o.defines || {}, side: THREE.DoubleSide,
    vertexShader: `#include <common>\n varying vec3 vWorld;\n ${COMMON}${FIELD_GLSL}\n${o.vertexHead || ''}\nvoid main() {\n vec3 worldPos; vec3 worldNormal;\n ${o.vertex}\n vWorld = worldPos;\n gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);\n}`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
  });
}
