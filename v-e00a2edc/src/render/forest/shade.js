// How light behaves in the forest. One lighting model for trunks, needles, ferns and far-off impostors, so
// nothing changes colour when one kind of model hands over to another:
//   sun      : the scene's own directional light, cut by its shadow map near the car and by a baked map of
//              the whole forest further away (see sunmap.js)
//   ambient  : measured from the scene (sky dome + hemisphere light) in six directions, dimmer deep in the trees
//   leaves   : let warm light through when you look toward the sun
import * as THREE from '../../../vendor/three.module.js';
import { SUN_DIR } from '../look.js';
import { offscreen } from './bake.js';

const byScene = new WeakMap();
/** The one shade of a scene: forest and props stand in the same light. */
export function shadeOf(scene) {
  if (!byScene.has(scene)) byScene.set(scene, createShade());
  return byScene.get(scene);
}

/** Until somebody bakes a sun map: everything far away stands in the light. One for all, so that nobody has to throw it away. */
const open = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); open.needsUpdate = true;

/** Uniforms every forest material points at. Change a value once, everything follows. */
export function createShade() {
  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(0.86, 0.5) },
    uEye: { value: new THREE.Vector3() },
    uSun: { value: SUN_DIR.clone() },
    uAmbient: { value: Array.from({ length: 6 }, () => new THREE.Color(0.2, 0.22, 0.24)) },
    uSunMap: { value: /** @type {any} */ (open) },
    uSunMapMatrix: { value: new THREE.Matrix4() },
    /** the tree somebody just drove into: x, z, when, how hard */
    uHit: { value: new THREE.Vector4(0, 0, -99, 0) },
    uHitDir: { value: new THREE.Vector2(1, 0) },
  };
  let seenEnv = null, seenLevel = -1;
  return {
    uniforms,
    /** Forget the baked map (its forest is being taken down). */
    clearSunMap() { uniforms.uSunMap.value = open; },
    /** Six coloured cards lit by a copy of the scene's soft light tell us what the shade looks like from here. */
    measure(renderer, scene) {
      const level = scene.environment ? scene.environmentIntensity : 0;
      if (scene.environment === seenEnv && level === seenLevel) return;
      seenEnv = scene.environment; seenLevel = level;
      const set = new THREE.Scene();
      set.environment = scene.environment; set.environmentIntensity = scene.environmentIntensity;
      if (scene.environmentRotation) set.environmentRotation.copy(scene.environmentRotation);
      scene.traverse((o) => { if (o.isHemisphereLight || o.isAmbientLight) set.add(o.clone()); });
      const white = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
      const cards = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n, i) => {
        const g = new THREE.PlaneGeometry(1, 1), a = g.attributes.normal;
        for (let v = 0; v < a.count; v++) a.setXYZ(v, n[0], n[1], n[2]);
        const m = new THREE.Mesh(g, white); m.position.set(i + 0.5, 0.5, -1); set.add(m);
        return g;
      });
      const cam = new THREE.OrthographicCamera(0, 6, 1, 0, 0.1, 5);
      const target = new THREE.WebGLRenderTarget(6, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
      const px = new Uint16Array(24);
      offscreen(renderer, () => {
        renderer.setRenderTarget(target); renderer.render(set, cam);
        renderer.readRenderTargetPixels(target, 0, 0, 6, 1, px);
      });
      for (let i = 0; i < 6; i++) uniforms.uAmbient.value[i].setRGB(THREE.DataUtils.fromHalfFloat(px[i * 4]), THREE.DataUtils.fromHalfFloat(px[i * 4 + 1]), THREE.DataUtils.fromHalfFloat(px[i * 4 + 2]));
      target.dispose(); white.dispose(); cards.forEach((g) => g.dispose());
    },
  };
}

/** Small helpers for both shader stages. */
export const COMMON = /* glsl */ `
  uniform float uTime; uniform vec2 uWind; uniform vec3 uEye; uniform vec3 uSun;
  float hash1(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
  vec2 turn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x + s * v.y, c * v.y - s * v.x); }
`;

const VERTEX_HEAD = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  #include <shadowmap_pars_vertex>
  varying vec3 vWorld;
  ${COMMON}
`;
/** Expects worldPos and worldNormal. */
const VERTEX_TAIL = /* glsl */ `
  vWorld = worldPos;
  vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(worldPos + worldNormal * directionalLightShadows[0].shadowNormalBias, 1.0);
  #endif
  #include <fog_vertex>
`;

const FRAGMENT_HEAD = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  varying vec3 vWorld;
  ${COMMON}
  uniform vec3 uAmbient[6];
  uniform sampler2D uSunMap; uniform mat4 uSunMapMatrix;

  vec3 softLight(vec3 n) {
    vec3 q = n * n;
    return q.x * (n.x > 0.0 ? uAmbient[0] : uAmbient[1]) + q.y * (n.y > 0.0 ? uAmbient[2] : uAmbient[3]) + q.z * (n.z > 0.0 ? uAmbient[4] : uAmbient[5]);
  }
  // how much sun gets here. "above" is metres over the forest floor: the tops stand in full light
  float sunReaches(float above, float taps) {
    float far = 1.0, near = 1.0;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 c = vDirectionalShadowCoord[0].xyz;
      vec2 e = abs(c.xy - 0.5) * 2.0;
      far = smoothstep(0.84, 0.97, max(e.x, e.y));
      if (far < 1.0) {
        if (taps > 1.0) near = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, 1.0, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
        #if defined(SHADOWMAP_TYPE_PCF)
          else near = texture(directionalShadowMap[0], vec3(c.xy, c.z + directionalLightShadows[0].shadowBias));
        #endif
      }
    #endif
    if (far > 0.0) {
      #ifdef CASTS_ITSELF
        // The map holds everything along the ray, this very trunk included. Look past it, left and right.
        vec3 past = normalize(vec3(uSun.z, 0.0, -uSun.x)) * 0.9;
        float baked = 0.5 * (texture2D(uSunMap, (uSunMapMatrix * vec4(vWorld + past, 1.0)).xy).r + texture2D(uSunMap, (uSunMapMatrix * vec4(vWorld - past, 1.0)).xy).r);
      #else
        float baked = texture2D(uSunMap, (uSunMapMatrix * vec4(vWorld, 1.0)).xy).r;
      #endif
      near = mix(near, mix(baked, 1.0, smoothstep(6.0, 15.0, above)), far);
    }
    return near;
  }
  vec3 sunColour() {
    #if NUM_DIR_LIGHTS > 0
      return directionalLights[0].color * RECIPROCAL_PI;
    #else
      return vec3(1.337, 0.93, 0.45);
    #endif
  }
  // keep one pixel here and drop it there: two models can swap places without either popping
  float speckle() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
`;
const FRAGMENT_TAIL = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
`;

/**
 * A material for the visible pass.
 * @param {ReturnType<typeof createShade>} shade
 * @param {{ vertexHead: string, vertex: string, fragmentHead: string, fragment: string, uniforms?: Record<string, any>, defines?: Record<string, any>, side?: any, alphaToCoverage?: boolean }} o
 *   `vertex` must fill worldPos and worldNormal; `fragment` must write gl_FragColor in linear light
 */
export function litMaterial(shade, o) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shade.uniforms, ...o.uniforms },
    defines: o.defines || {}, lights: true, fog: true,
    side: o.side ?? THREE.FrontSide,
    // Coverage is taken from alpha, but the alpha itself must not end up in the canvas: the page behind the game
    // would shine through every leaf edge. So: colour replaces colour, alpha stays what it was.
    ...(o.alphaToCoverage ? { alphaToCoverage: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } : {}),
    vertexShader: `${VERTEX_HEAD}\n${o.vertexHead}\nvoid main() {\n vec3 worldPos; vec3 worldNormal;\n ${o.vertex}\n ${VERTEX_TAIL}\n}`,
    fragmentShader: `${FRAGMENT_HEAD}\n${o.fragmentHead}\nvoid main() {\n ${o.fragment}\n ${FRAGMENT_TAIL}\n}`,
  });
}

/**
 * Same shape, but only depth is wanted: used for the sun's shadow map.
 * @param {ReturnType<typeof createShade>} shade
 * @param {{ vertexHead: string, vertex: string, fragmentHead?: string, fragment?: string, uniforms?: Record<string, any>, defines?: Record<string, any>, side?: any }} o
 */
export function depthMaterial(shade, o) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shade.uniforms, ...(o.uniforms || {}) }, defines: o.defines || {}, side: o.side ?? THREE.DoubleSide,
    vertexShader: `#include <common>\n varying vec3 vWorld;\n ${COMMON}\n${o.vertexHead}\nvoid main() {\n vec3 worldPos; vec3 worldNormal;\n ${o.vertex}\n vWorld = worldPos;\n gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);\n}`,
    fragmentShader: `#include <common>\n varying vec3 vWorld;\n ${COMMON}\n${o.fragmentHead || ''}\nvoid main() {\n ${o.fragment || ''}\n gl_FragColor = vec4(1.0);\n}`,
  });
}

/** Leaf lookup shared by every card with foliage on it. */
export const LEAF_GLSL = /* glsl */ `
  uniform sampler2DArray uLeaf;
  vec4 leafTexel(vec3 uvl) { return texture(uLeaf, uvl); }
  // with multisampling a soft edge becomes coverage, without it a hard cut
  float leafEdge(float a) {
    #ifdef SOFT_EDGES
      a = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0);
      if (a < 0.02) discard;
      return a;
    #else
      if (a < 0.5) discard;
      return 1.0;
    #endif
  }
`;
