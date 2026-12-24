// The one material nearly everything in the cabin is made of. What each spot is made of arrives per vertex (kit.js);
// the shader adds relief, chipped edges, scratches, settled dust and mud, so nothing is ever one flat colour.
//
// Two things make it look like the inside of a car and not a showroom:
//   - every vertex knows how much daylight reaches it (bake.js), and
//   - reflections only see the outside through the windows (`outside()` below).
import * as THREE from '../../../vendor/three.module.js';
import { detailTextures, TILE } from './detail.js';

/** Uniforms shared by all cabin materials, updated once per frame by the cockpit. */
export const light = {
  /** sunlight that got in and bounced around, added everywhere */
  uFill: { value: new THREE.Color(0.1, 0.085, 0.06) },
  /** what a reflection sees when it hits the inside of the car */
  uRoom: { value: new THREE.Color(0.05, 0.042, 0.032) },
  uDust: { value: new THREE.Color(0x9a8a6c) },
  uMud: { value: new THREE.Color(0x5d4630) },
  /** brightness of dial and legend lighting */
  uDials: { value: 1 },
};

/** Shared by the windscreen and the lenses too. */
export const OUTSIDE_GLSL = /* glsl */ `
  // The cabin is a dark box with windows in it. 1 = this ray leaves through glass, 0 = it hits trim.
  float outside(vec3 p, vec3 r, float blur) {
    if (p.z < -0.87 || abs(p.x) > 0.785 || p.y > 1.345) return 1.0;           // bodywork, already outside
    vec3 q = vec3(abs(r.x) < 1e-3 ? 1e-3 : r.x, abs(r.y) < 1e-3 ? 1e-3 : r.y, abs(r.z) < 1e-3 ? 1e-3 : r.z);
    float tx = ((q.x > 0.0 ? 0.74 : -0.74) - p.x) / q.x;
    float ty = ((q.y > 0.0 ? 1.34 : 0.1) - p.y) / q.y;
    float tz = q.z > 0.0 ? (1.7 - p.z) / q.z : 1e3;
    float dn = q.y * 0.793 - q.z * 0.61;                                       // sloping windscreen
    float ts = dn > 1e-3 ? max(0.0, (1.214 - (p.y * 0.793 - p.z * 0.61)) / dn) : 1e3;
    float t = min(min(tx, ty), min(tz, ts));
    vec3 h = p + q * t;
    float e = 0.02 + blur * (0.05 + 0.4 * t);
    if (t == ts) return smoothstep(0.9 - e, 0.9 + e, h.y) * smoothstep(1.31 + e, 1.31 - e, h.y) * smoothstep(0.64 + e, 0.64 - e, abs(h.x));
    if (t == tx) return smoothstep(0.93 - e, 0.93 + e, h.y) * smoothstep(1.28 + e, 1.28 - e, h.y) * smoothstep(-0.62 - e, -0.62 + e, h.z) * smoothstep(1.2 + e, 1.2 - e, h.z) * (1.0 - 0.9 * smoothstep(0.06 + e, 0.06, abs(h.z - 0.52)));
    if (t == tz) return smoothstep(0.95 - e, 0.95 + e, h.y) * smoothstep(1.26 + e, 1.26 - e, h.y) * smoothstep(0.5 + e, 0.5 - e, abs(h.x));
    return 0.0;
  }`;

const VERT_PARS = /* glsl */ `
  attribute vec4 aMat; attribute vec4 aFx;
  varying vec4 vMat; varying vec4 vFx; varying vec2 vRelief; varying vec3 vLocal; varying vec3 vBody;`;
const VERT_MAIN = /* glsl */ `
  vMat = aMat; vFx = aFx; vRelief = uv; vLocal = position; vBody = (modelMatrix * vec4(transformed, 1.0)).xyz;`;

const FRAG_PARS = /* glsl */ `
  uniform highp sampler2DArray uRelief; uniform sampler2D uGrime;
  uniform vec3 uFill; uniform vec3 uRoom; uniform vec3 uDust; uniform vec3 uMud; uniform float uDials; uniform float uDaylight;
  varying vec4 vMat; varying vec4 vFx; varying vec2 vRelief; varying vec3 vLocal; varying vec3 vBody;
  const float TILES[16] = float[16](${TILE.map((t) => (1 / t).toFixed(4)).join(', ')});
  ${OUTSIDE_GLSL}
  // seat cloth: a tired 1980s check
  vec3 plaid(vec2 p) {
    vec2 q = fract(p / 0.056) , e = vec2(0.006);
    vec2 wide = smoothstep(vec2(0.0), e, q - 0.08) * smoothstep(vec2(0.0), e, 0.46 - q);
    vec2 thin = smoothstep(vec2(0.0), e, q - 0.62) * smoothstep(vec2(0.0), e, 0.67 - q);
    vec2 red = smoothstep(vec2(0.0), e, q - 0.8) * smoothstep(vec2(0.0), e, 0.86 - q);
    vec3 c = mix(vec3(0.030, 0.029, 0.029), vec3(0.105, 0.102, 0.096), 0.5 * (wide.x + wide.y));
    c = mix(c, vec3(0.36, 0.33, 0.27), 0.5 * (thin.x + thin.y));
    return mix(c, vec3(0.26, 0.045, 0.03), 0.5 * (red.x + red.y));
  }`;

const SURFACE = /* glsl */ `
  #include <metalnessmap_fragment>
  vec3 faceN = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 bodyN = (vec4(faceN, 0.0) * viewMatrix).xyz;
  float daylight = mix(vFx.x, 1.0, uDaylight);
  int layer = int(vMat.z + 0.5);
  roughnessFactor *= vMat.x; metalnessFactor *= vMat.y;
  vec3 base = diffuseColor.rgb;

  // clouds are laid over the whole car; chips and scratches follow each part's own surface so they never smear
  vec2 flat2 = vLocal.x * vec2(1.0, 0.0) + vLocal.y * vec2(-0.5, 0.866) + vLocal.z * vec2(-0.5, -0.866);
  #ifdef DECAL
    vec2 along = flat2;
  #else
    vec2 along = vRelief + vColor.rg * 3.7;
  #endif
  vec4 big = texture2D(uGrime, flat2 * 0.62), fine = texture2D(uGrime, along * 2.7 + 0.31), tiny = texture2D(uGrime, along * 8.3 + 0.67);
  vec4 relief = vec4(0.5);
  #ifndef DECAL
    relief = texture(uRelief, vec3(vRelief * TILES[layer], float(layer)));
    if (layer == 15) base = plaid(vRelief);
    base *= mix(0.5, 1.5, relief.b);
  #endif
  roughnessFactor += (relief.a - 0.5) * 0.7;

  // rubbed edges: tight curves are edges, whatever the shape
  float curve = length(fwidth(faceN)) / max(length(fwidth(vViewPosition)), 1e-5);
  float edge = smoothstep(60.0, 360.0, curve) * smoothstep(1.4, 0.9, length(fwidth(faceN)));
  float rub = vMat.w;
  if (layer == 4) {
    // paint chips down to primer, then steel, then rust
    float depth = edge * rub * 0.66 + rub * 0.27 + (tiny.g - 0.5) * 0.85 + (fine.r - 0.5) * 0.5 + (big.r - 0.5) * 0.3 - 0.70;
    float chip = smoothstep(0.0, 0.03, depth), steel = smoothstep(0.045, 0.075, depth);
    vec3 under = mix(vec3(0.34, 0.31, 0.28), mix(vec3(0.16, 0.145, 0.13), vec3(0.17, 0.075, 0.036), smoothstep(0.4, 0.6, big.g)), steel);
    base = mix(base, under, chip);
    roughnessFactor = mix(roughnessFactor, 0.62, chip); metalnessFactor = mix(metalnessFactor, 0.55, steel);
    float line = fine.b * rub * (1.0 - chip);
    base = mix(base, base * 0.6 + 0.09, line * 0.55); roughnessFactor += line * 0.2;
  } else if (vMat.y > 0.5) {
    base *= 1.0 + edge * rub * 0.35; roughnessFactor += (fine.b * 0.28 - edge * 0.14) * rub;
    base *= mix(1.0, 0.62 + 0.5 * fine.r, 0.5);                                // tarnish
  } else {
    float pale = clamp(edge * rub * (0.35 + 0.9 * fine.r) + fine.b * rub * 0.5, 0.0, 1.0);
    base = mix(base, base * 1.55 + 0.022, pale); roughnessFactor -= pale * 0.16;
    base *= 0.86 + 0.28 * big.r;                                               // sun-faded unevenly
  }

  // dust lies on whatever faces up, and in the creases
  float up = smoothstep(0.05, 0.9, bodyN.y);
  float settle = vFx.y * ((0.14 + 0.9 * up) * (0.2 + 1.25 * big.r) * (0.6 + 0.8 * fine.r) + (0.5 - relief.b) * 0.8 + fine.a * up * 0.5);
  settle = clamp(settle, 0.0, 0.9);
  base = mix(base, uDust, settle); roughnessFactor = mix(roughnessFactor, 0.97, settle); metalnessFactor *= 1.0 - settle;
  // boots and wheels throw mud at everything below the knees
  float low = smoothstep(0.56, 0.13, vBody.y) * vFx.y;
  float film = clamp(low * low * (0.25 + 0.95 * big.r + 0.5 * (fine.r - 0.5)), 0.0, 0.85);                 // dried wash
  float splat = max(film, max(fine.a, tiny.a * 0.8) * smoothstep(0.02, 0.3, low) * smoothstep(0.25, 0.7, big.g + low * 0.35));   // and flecks
  base = mix(base, uMud * (0.72 + 0.55 * fine.r), splat * 0.92); roughnessFactor = mix(roughnessFactor, 0.92, splat); metalnessFactor *= 1.0 - splat;

  float facing = clamp(dot(faceN, normalize(vViewPosition)), 0.0, 1.0);
  base *= 1.0 + vFx.z * 1.9 * pow(1.0 - facing, 3.0);
  diffuseColor.rgb = base;
  roughnessFactor = clamp(roughnessFactor, 0.06, 1.0);`;

const RELIEF_NORMAL = /* glsl */ `
  #include <normal_fragment_maps>
  #ifndef DECAL
  {
    vec2 tilt = (relief.xy * 2.0 - 1.0) * (1.0 - settle * 0.7) * (1.0 - splat * 0.6);
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(vRelief), uy = dFdy(vRelief);
    vec3 a = cross(py, normal), c = cross(normal, px);
    vec3 T = a * ux.x + c * uy.x, B = a * ux.y + c * uy.y;
    float m = max(dot(T, T), dot(B, B));
    if (m > 0.0) normal = normalize(normal + (T * tilt.x + B * tilt.y) * inversesqrt(m));
  }
  #endif`;

const GLOW = /* glsl */ `
  #include <emissivemap_fragment>
  totalEmissiveRadiance += base * vFx.w * uDials;`;

const REFLECT = /* glsl */ `
  #include <lights_fragment_maps>
  {
    vec3 away = (vec4(reflect(-geometryViewDir, normal), 0.0) * viewMatrix).xyz;
    radiance = mix(uRoom * (0.35 + daylight), radiance, outside(vBody, away, material.roughness * material.roughness));
  }`;

const AMBIENT = /* glsl */ `
  {
    float crease = mix(1.0, smoothstep(0.0, 0.55, relief.b), 0.35);
    reflectedLight.indirectDiffuse *= daylight * crease * 1.75;
    // sun on the floor and seats is thrown back up, so ceilings and undersides get more of it
    reflectedLight.indirectDiffuse += uFill * material.diffuseContribution * RECIPROCAL_PI * (0.25 + 0.75 * sqrt(daylight)) * (1.0 + 1.9 * clamp(-bodyN.y, 0.0, 1.0)) * crease;
    float nv = clamp(dot(normal, geometryViewDir), 0.0, 1.0);
    reflectedLight.indirectSpecular *= clamp(pow(nv + daylight, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + daylight, 0.0, 1.0);
  }`;

/**
 * @param {{ atlas?: any, daylight?: {value:number} }} [o] `atlas` turns it into the decal version: lettering, dials, stickers.
 *   `daylight` is for parts that move out into the open (the door): 0 = as baked, 1 = fully outdoors.
 */
export function cabinMaterial({ atlas = null, daylight = { value: 0 } } = {}) {
  const { relief, grime } = detailTextures();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, vertexColors: true, map: atlas });
  if (atlas) { mat.transparent = true; mat.depthWrite = false; mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -4; }
  else mat.shadowSide = THREE.DoubleSide;                // open sheets must cast shadows whichever way they face
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, light, { uRelief: { value: relief }, uGrime: { value: grime }, uDaylight: daylight });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERT_PARS).replace('#include <fog_vertex>', '#include <fog_vertex>' + VERT_MAIN);
    sh.fragmentShader = (atlas ? '#define DECAL\n' : '') + sh.fragmentShader
      .replace('#include <common>', '#include <common>' + FRAG_PARS)
      .replace('#include <metalnessmap_fragment>', SURFACE)
      .replace('#include <normal_fragment_maps>', RELIEF_NORMAL)
      .replace('#include <emissivemap_fragment>', GLOW)
      .replace('#include <lights_fragment_maps>', REFLECT)
      .replace('#include <aomap_fragment>', AMBIENT);
  };
  mat.customProgramCacheKey = () => (atlas ? 'cabin-decal' : 'cabin');
  return mat;
}

/** Side glass and dial lenses: a film of dust, and reflections that stay bright however clear the glass is. */
export function glassMaterial({ film = 0.1, tint = 0xb9ab8c, daylight = { value: 0 } } = {}) {
  const { grime } = detailTextures();
  const mat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.07, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, light, { uGrime: { value: grime }, uFilm: { value: film }, uDaylight: daylight });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aFx; varying vec4 vFx; varying vec2 vRelief; varying vec3 vBody;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
      vFx = aFx; vRelief = uv; vBody = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uGrime; uniform float uFilm; uniform float uDaylight; uniform vec3 uRoom;
        varying vec4 vFx; varying vec2 vRelief; varying vec3 vBody; ${OUTSIDE_GLSL}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        vec4 g1 = texture2D(uGrime, vRelief * 0.9), g2 = texture2D(uGrime, vRelief * 3.1 + 0.4);
        float dirt = clamp(uFilm * (0.35 + 1.1 * g1.r + 0.35 * g2.r) + vFx.y * (0.25 + 0.75 * g2.r) + g2.a * uFilm * 0.8 + g2.b * 0.05, 0.0, 0.95);
        diffuseColor.a = dirt; roughnessFactor = 0.06 + dirt * 0.25;`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        { vec3 away = (vec4(reflect(-geometryViewDir, normal), 0.0) * viewMatrix).xyz;
          radiance = mix(uRoom, radiance, max(uDaylight, outside(vBody, away, 0.02))); }`)
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(totalDiffuse, diffuseColor.a);')
      // weighted after tone mapping; reflections are added as they are, or the faintest one would turn the pane milky
      .replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor.rgb = gl_FragColor.rgb * gl_FragColor.a + totalSpecular / (1.0 + totalSpecular * 0.7);');
  };
  mat.customProgramCacheKey = () => 'cabin-glass';
  return mat;
}
