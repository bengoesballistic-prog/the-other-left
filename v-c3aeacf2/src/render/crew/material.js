// One material for everything the crew wears. The sheets (sheet.js) say what each spot is made of; this adds what
// the car does to it: daylight that only comes in through the glass, dust on whatever faces up, a fuzzy edge on cloth.
import * as THREE from '../../../vendor/three.module.js';
import { CABIN } from '../../core/layout.js';
import { clouds } from './sheet.js';

/**
 * Light inside the car that is not the sun itself. The cockpit keeps its own copy of these and changes them as the
 * sun swings round; `follow()` makes the crew use the same numbers so that people and seats sit in the same room.
 */
export const cabinLight = {
  uFill: { value: new THREE.Color(0.1, 0.085, 0.06) },
  uRoom: { value: new THREE.Color(0.05, 0.042, 0.032) },
  uDust: { value: new THREE.Color(0x9a8a6c) },
};
/** The tablet is a lamp too: it lights thumbs, chins and visors. Position, facing, and colour times strength. */
export const tabletLight = { uTabletAt: { value: new THREE.Vector3(0, -9, 0) }, uTabletN: { value: new THREE.Vector3(0, 1, 0) }, uTabletGlow: { value: new THREE.Color(0, 0, 0) } };
/** @type {Record<string, {value:any}> | null} */
let source = null;
// optional on purpose: the crew must also work on its own, in previews and if the cockpit is ever reorganised
import('../cockpit/material.js').then((m) => { source = /** @type {any} */ (m).light || null; }).catch(() => {});
export function followCabinLight() {
  if (!source) return;
  for (const k in cabinLight) { const v = source[k]?.value; if (v?.isColor) cabinLight[k].value.copy(v); }
}

const F = (x) => x.toFixed(4);
const { screenBaseY: BY, screenBaseZ: BZ, screenTopY: TY, screenTopZ: TZ, dashTopY: DY, dashBackZ: DZ } = CABIN;
const SLOPE = Math.hypot(TY - BY, TZ - BZ), NY = (TZ - BZ) / SLOPE, NZ = -(TY - BY) / SLOPE;     // the windscreen's outward normal

/** How much sky a spot in the cabin sees, as if every window were a lamp. Per vertex: it changes slowly. */
const DAYLIGHT = /* glsl */ `
  float pane(vec3 p, vec3 n, vec3 c, vec3 w, float area) {
    vec3 d = c - p; float r2 = dot(d, d); d *= inversesqrt(r2);
    return area * max(0.0, dot(n, d) * 0.82 + 0.18) * max(0.08, dot(w, d)) / (3.14159 * r2 + area);
  }
  float daylightAt(vec3 p, vec3 n) {
    // the dash hides the lower part of the screen from laps and footwells
    float edge = atan(${F(DY)} - p.y, max(0.001, p.z - ${F(DZ)})), top = atan(${F(TY)} - p.y, max(0.001, p.z - ${F(TZ)})), low = atan(${F(BY)} - p.y, p.z - ${F(BZ)});
    float seen = clamp((top - max(edge, low)) / max(0.05, top - low), 0.0, 1.0);
    float s = pane(p, n, vec3(0.0, ${F((BY + TY) / 2)}, ${F((BZ + TZ) / 2)}), vec3(0.0, ${F(NY)}, ${F(NZ)}), 0.8) * seen;
    float sill = smoothstep(0.35, 0.95, p.y) * 0.8 + 0.2;                       // doors hide the side glass from low down
    s += (pane(p, n, vec3(-0.72, 1.1, 0.2), vec3(-1.0, 0.0, 0.0), 0.44) + pane(p, n, vec3(0.72, 1.1, 0.2), vec3(1.0, 0.0, 0.0), 0.44)) * sill;
    s += pane(p, n, vec3(0.0, 1.1, 1.6), vec3(0.0, 0.0, 1.0), 0.32) * 0.5;
    return min(1.0, s * 1.25 + 0.03);
  }`;

/** 1 where a reflected ray leaves through glass, 0 where it hits the inside of the car. */
const OUTSIDE = /* glsl */ `
  float leaves(vec3 p, vec3 r, float blur) {
    vec3 q = vec3(abs(r.x) < 1e-3 ? 1e-3 : r.x, abs(r.y) < 1e-3 ? 1e-3 : r.y, abs(r.z) < 1e-3 ? 1e-3 : r.z);
    float tx = ((q.x > 0.0 ? 0.74 : -0.74) - p.x) / q.x, ty = ((q.y > 0.0 ? 1.34 : 0.1) - p.y) / q.y, tz = q.z > 0.0 ? (1.7 - p.z) / q.z : 1e3;
    float dn = q.y * ${F(NY)} + q.z * ${F(NZ)};
    float ts = dn > 1e-3 ? max(0.0, (${F(BY * NY + BZ * NZ)} - (p.y * ${F(NY)} + p.z * ${F(NZ)})) / dn) : 1e3;
    float t = min(min(tx, ty), min(tz, ts)); vec3 h = p + q * t; float e = 0.015 + blur * (0.05 + 0.4 * t);
    if (t == ts) return smoothstep(${F(BY)} - e, ${F(BY)} + e, h.y) * smoothstep(${F(TY)} + e, ${F(TY)} - e, h.y) * smoothstep(0.64 + e, 0.64 - e, abs(h.x));
    if (t == tx) return smoothstep(0.93 - e, 0.93 + e, h.y) * smoothstep(1.28 + e, 1.28 - e, h.y) * smoothstep(-0.62 - e, -0.62 + e, h.z) * smoothstep(1.2 + e, 1.2 - e, h.z) * (1.0 - 0.9 * smoothstep(0.05 + e, 0.05, abs(h.z - 0.52)));
    if (t == tz) return smoothstep(0.95 - e, 0.95 + e, h.y) * smoothstep(1.26 + e, 1.26 - e, h.y) * smoothstep(0.5 + e, 0.5 - e, abs(h.x));
    return 0.0;
  }`;

/** Woven cloth, one tile = 24 mm: slope x, slope y, brightness, spare. @type {THREE.DataTexture | null} */
let weave = null;
function weaveTexture() {
  if (weave) return weave;
  const S = 256, h = new Float32Array(S * S), out = new Uint8Array(S * S * 4), n = clouds(S, 70, 2, 0.6, 5), m = clouds(S, 8, 3, 0.6, 9);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // a twill: each thread goes over two and under one, so the surface runs in fine diagonals
    const u = (x / S) * 30, v = (y / S) * 30, i = Math.floor(u), j = Math.floor(v), a = Math.sin((u - i) * Math.PI), b = Math.sin((v - j) * Math.PI), over = ((i + j) % 3 + 3) % 3 !== 0;
    h[y * S + x] = (over ? a * (0.6 + 0.4 * b) : 0.62 * b * (0.6 + 0.4 * a)) * 0.75 + n[y * S + x] * 0.55 + m[y * S + x] * 0.5;
  }
  const at = (x, y) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = (y * S + x) * 4; let dx = (at(x + 1, y) - at(x - 1, y)) * 1.15, dy = (at(x, y + 1) - at(x, y - 1)) * 1.15;
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1); dx *= l; dy *= l;
    out[o] = 128 - dx * 127; out[o + 1] = 128 - dy * 127; out[o + 2] = Math.min(255, 128 + (at(x, y) - 0.98) * 90); out[o + 3] = 255;
  }
  weave = new THREE.DataTexture(out, S, S);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.minFilter = THREE.LinearMipmapLinearFilter; weave.magFilter = THREE.LinearFilter;
  weave.generateMipmaps = true; weave.anisotropy = 8; weave.needsUpdate = true;
  return weave;
}

/**
 * @param {object} o
 * @param {THREE.Texture} o.map @param {THREE.Texture} o.relief  from Sheet.finish()
 * @param {number} [o.weave]   how many cloth tiles across the sheet, 0 = none
 * @param {number} [o.fuzz]    pale rim on cloth seen edge-on
 * @param {number} [o.dust]    how much settles on top
 * @param {number} [o.gloss]   0 cloth .. 1 lacquer: roughness from the sheet is multiplied down by this
 * @param {{value:number}} [o.outdoors]  1 = lit as if standing outside the car (previews)
 */
export function crewMaterial({ map, relief, weave: tiles = 0, fuzz = 0.5, dust = 0.35, gloss = 0, outdoors = { value: 0 } }) {
  const mat = new THREE.MeshStandardMaterial({ map, normalMap: relief, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, cabinLight, tabletLight, { uWeave: { value: weaveTexture() }, uTiles: { value: tiles }, uWear: { value: new THREE.Vector4(fuzz, dust, gloss, 0) }, uOutdoors: outdoors });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float shade; varying float vShade; varying float vDay; varying vec3 vBody; uniform float uOutdoors; ${DAYLIGHT}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vBody = (modelMatrix * vec4(transformed, 1.0)).xyz; vShade = shade;
        vDay = mix(daylightAt(vBody, normalize(mat3(modelMatrix) * objectNormal)) * shade, shade, uOutdoors);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vShade; varying float vDay; varying vec3 vBody;
        uniform vec3 uFill; uniform vec3 uRoom; uniform vec3 uDust; uniform sampler2D uWeave; uniform float uTiles; uniform vec4 uWear; uniform float uOutdoors;
        uniform vec3 uTabletAt; uniform vec3 uTabletN; uniform vec3 uTabletGlow; ${OUTSIDE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec4 relief = texture2D(normalMap, vNormalMapUv);
        vec4 thread = uTiles > 0.0 ? texture2D(uWeave, vMapUv * uTiles) : vec4(0.502, 0.502, 0.502, 1.0);
        float cavity = relief.a;
        vec3 faceN = normalize(vNormal);
        diffuseColor.rgb *= (0.52 + 0.62 * cavity) * (0.5 + thread.b);
        float up = (vec4(faceN, 0.0) * viewMatrix).y;
        float settle = uWear.y * smoothstep(0.1, 0.95, up) * (0.45 + 0.55 * smoothstep(0.95, 0.6, cavity));
        diffuseColor.rgb = mix(diffuseColor.rgb, uDust, settle * 0.55);
        diffuseColor.rgb *= 1.0 + uWear.x * pow(1.0 - clamp(dot(faceN, normalize(vViewPosition)), 0.0, 1.0), 3.0);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(relief.b, relief.b * relief.b * 0.6, uWear.z) + settle * 0.25;`)
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = vec3(relief.xy * 2.0 - 1.0, 0.0);
        mapN.xy *= normalScale;
        mapN.xy += (thread.xy * 2.0 - 1.0) * 0.55;
        mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));
        normal = normalize(tbn * mapN);`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        {
          vec3 away = (vec4(reflect(-geometryViewDir, normal), 0.0) * viewMatrix).xyz;
          radiance = mix(uRoom * (0.35 + vDay), radiance, max(uOutdoors, leaves(vBody, away, material.roughness * material.roughness)));
        }`)
      .replace('#include <aomap_fragment>', `
        {
          float crease = mix(1.0, smoothstep(0.1, 0.85, cavity), 0.5);
          reflectedLight.indirectDiffuse *= vDay * crease;
          // bounced sunlight. Kinder to people than to trim: faces of a story must not sink into the seat behind them
          reflectedLight.indirectDiffuse += uFill * diffuseColor.rgb * RECIPROCAL_PI * (0.6 + 1.1 * sqrt(vDay)) * (0.3 + 0.7 * vShade) * crease;
          vec3 lamp = uTabletAt - vBody; float reach = dot(lamp, lamp); lamp *= inversesqrt(reach);
          vec3 bodyN = (vec4(normal, 0.0) * viewMatrix).xyz;
          reflectedLight.indirectDiffuse += uTabletGlow * diffuseColor.rgb * max(0.0, dot(bodyN, lamp) * 0.8 + 0.2) * max(0.0, -dot(uTabletN, lamp)) / (1.0 + 40.0 * reach);
          float nv = clamp(dot(normal, geometryViewDir), 0.0, 1.0), ao = mix(vShade * crease, 1.0, 0.1);
          reflectedLight.indirectSpecular *= clamp(pow(nv + ao, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + ao, 0.0, 1.0);
        }`);
  };
  mat.customProgramCacheKey = () => 'crew';
  return mat;
}

/** The visor: nearly black, so all you see in it is the windows. */
export function visorMaterial({ outdoors = { value: 0 } } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.05, metalness: 1 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, cabinLight, tabletLight, { uOutdoors: outdoors });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vBody;').replace('#include <fog_vertex>', '#include <fog_vertex>\n vBody = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vBody; uniform vec3 uRoom; uniform float uOutdoors; uniform vec3 uTabletAt; uniform vec3 uTabletN; uniform vec3 uTabletGlow; ${OUTSIDE}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        {
          vec3 away = (vec4(reflect(-geometryViewDir, normal), 0.0) * viewMatrix).xyz;
          // smoked glass with a thin mirror coat: about a fifth comes back, more at a glance
          float graze = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 4.0);
          radiance = mix(uRoom * (1.1 + 1.3 * smoothstep(0.5, -0.5, away.y)), radiance + uRoom, max(uOutdoors, leaves(vBody, away, 0.01))) * (0.30 + 0.7 * graze);
          // and the screen he is staring at, small and square
          float t = dot(uTabletAt - vBody, uTabletN) / min(-1e-3, dot(away, uTabletN)); vec3 hit = vBody + away * t - uTabletAt;
          vec3 along = normalize(cross(vec3(0.0, 1.0, 0.0), uTabletN)), climb = cross(uTabletN, along);
          float pane = smoothstep(0.118, 0.110, abs(dot(hit, along))) * smoothstep(0.080, 0.072, abs(dot(hit, climb))) * step(0.0, t);
          radiance += uTabletGlow * pane * 0.34;
        }`);
  };
  mat.customProgramCacheKey = () => 'crew-visor';
  return mat;
}
