// Bark, moss, rock and cut wood, painted by shaders at load time into two texture arrays:
//   colour : sRGB colour, alpha = cavity (0 in a crack, 1 on a ridge)
//   relief : normal map in rg, height in b
// One tile is 0.75 m wide and 1.5 m tall and repeats both ways without a seam.
import * as THREE from '../../../vendor/three.module.js';
import { offscreen, paint, painter, textureBytes } from './bake.js';

export const BARK = Object.freeze({ spruce: 0, pine: 1, pineTop: 2, birch: 3, dead: 4, moss: 5, rock: 6, rings: 7 });
const LAYERS = 8;
export const TILE = Object.freeze({ w: 0.75, h: 1.5 });

const NOISE = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform int uLayer;
  uint mixBits(uint h) { h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16; return h; }
  float h1(vec2 p, float s) { return float(mixBits(uint(int(p.x) + 4096) * 1973u + uint(int(p.y) + 4096) * 9277u + uint(int(s)) * 26699u) & 0xffffffu) / 16777215.0; }
  vec2 h2(vec2 p, float s) { return vec2(h1(p, s), h1(p, s + 57.0)); }
  // value noise that wraps after "per" cells
  float noise(vec2 p, vec2 per, float s) {
    vec2 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 a = mod(i, per), b = mod(i + 1.0, per);
    return mix(mix(h1(a, s), h1(vec2(b.x, a.y), s), f.x), mix(h1(vec2(a.x, b.y), s), h1(b, s), f.x), f.y);
  }
  float fbm(vec2 uv, vec2 per, int octaves, float s) {
    float v = 0.0, a = 0.5, t = 0.0;
    for (int i = 0; i < octaves; i++) { v += a * noise(uv * per, per, s + float(i) * 7.0); t += a; a *= 0.5; per *= 2.0; }
    return v / t;
  }
  // cracked-mud cells: x = distance to the middle, y = distance to the nearest edge, zw = two random numbers per cell
  vec4 cells(vec2 p, vec2 per, float s, float jitter) {
    vec2 i = floor(p), f = p - i; float best = 9.0, second = 9.0; vec2 id = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)), c = mod(i + g, per);
      vec2 d = g + 0.5 + (h2(c, s) - 0.5) * jitter - f;
      float l = dot(d, d);
      if (l < best) { second = best; best = l; id = c; } else if (l < second) second = l;
    }
    return vec4(sqrt(best), sqrt(second) - sqrt(best), h2(id, s + 91.0));
  }
  vec3 rgb(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
`;

const SURFACES = /* glsl */ `
  // every surface returns linear colour and height 0..1
  vec4 spruce(vec2 uv) {
    vec2 w = uv + (vec2(fbm(uv, vec2(6.0, 11.0), 4, 3.0), fbm(uv, vec2(6.0, 11.0), 4, 13.0)) - 0.5) * vec2(0.13, 0.065);
    vec4 scale = cells(w * vec2(25.0, 40.0), vec2(25.0, 40.0), 1.0, 1.0);
    vec4 chip = cells(w * vec2(55.0, 96.0), vec2(55.0, 96.0), 5.0, 1.0);
    float grain = fbm(uv, vec2(64.0, 110.0), 3, 21.0), wave = fbm(uv, vec2(5.0, 6.0), 4, 71.0);
    // thin scales, some already fallen: what is left stands at its own height, edges only just darker
    float there = smoothstep(0.10, 0.30, scale.z + 0.45 * (wave - 0.5) + 0.25 * (grain - 0.5));
    float edge = smoothstep(0.0, 0.30, scale.y + 0.22 * (grain - 0.5));
    float h = 0.26 + there * edge * (0.20 + 0.34 * scale.w) + 0.10 * smoothstep(0.0, 0.25, chip.y) + 0.16 * grain + 0.14 * (wave - 0.5);
    float tone = fbm(uv, vec2(3.0, 5.0), 4, 33.0);
    vec3 under = rgb(0.38, 0.325, 0.28), c = mix(rgb(0.42, 0.385, 0.345), rgb(0.56, 0.525, 0.475), scale.w * 0.8);
    c = mix(c, rgb(0.47, 0.46, 0.43), smoothstep(0.42, 0.72, tone) * 0.8);
    c = mix(under, c, there * (0.45 + 0.55 * edge));
    c *= 0.52 + 0.24 * chip.z + 0.74 * grain;
    c *= mix(0.74, 1.0, smoothstep(0.0, 0.16, scale.y + 0.5 * (1.0 - there) + 0.2 * (grain - 0.4)));
    c *= 0.86 + 0.30 * fbm(uv, vec2(16.0, 5.0), 4, 91.0);                 // faint streaks where rain runs down
    float lichen = smoothstep(0.64, 0.74, fbm(uv, vec2(9.0, 15.0), 5, 44.0) + 0.10 * (scale.w - 0.5));
    c = mix(c, rgb(0.585, 0.61, 0.53) * (0.7 + 0.5 * grain), lichen * 0.62);
    return vec4(c, h + lichen * 0.05);
  }
  vec4 pine(vec2 uv) {
    vec2 w = uv + (vec2(fbm(uv, vec2(6.0, 8.0), 5, 3.0), fbm(uv, vec2(6.0, 8.0), 5, 13.0)) - 0.5) * vec2(0.24, 0.20);
    vec4 plate = cells(w * vec2(10.0, 9.0), vec2(10.0, 9.0), 2.0, 1.0);
    vec4 sub = cells(w * vec2(23.0, 30.0), vec2(23.0, 30.0), 6.0, 1.0);
    float grain = fbm(uv, vec2(48.0, 80.0), 4, 21.0);
    // fissures open and close: wide here, healed over there, so the plates never read as a net
    float open = smoothstep(0.34, 0.66, fbm(uv, vec2(5.0, 6.0), 4, 81.0)), wide = 0.05 + 0.30 * open;
    float body = smoothstep(0.0, wide, plate.y + 0.16 * (grain - 0.5));
    // thin leaves of bark stacked on the plate, seen as contour lines
    float stack = fbm(uv, vec2(12.0, 17.0), 5, 71.0) + 0.35 * (plate.z - 0.5);
    float steps = floor(stack * 8.0) / 8.0, lip = fract(stack * 8.0);
    float h = mix(0.75, 1.0, open) * body * (0.42 + 0.42 * steps) + 0.10 * grain + 0.09 * smoothstep(0.0, 0.2, sub.y) * body;
    vec3 c = mix(rgb(0.42, 0.365, 0.33), rgb(0.61, 0.50, 0.435), steps);
    c = mix(c, rgb(0.55, 0.53, 0.50), smoothstep(0.42, 0.72, fbm(uv, vec2(3.0, 5.0), 4, 9.0)) * 0.7);
    c *= 0.48 + 0.74 * grain + 0.20 * lip + 0.20 * (sub.z - 0.5);
    c *= mix(0.72, 1.0, smoothstep(0.0, wide * 2.0, plate.y));           // plates darken toward the fissures
    vec3 deep = rgb(0.36, 0.265, 0.215) * (0.55 + 0.9 * grain);
    c = mix(deep, c, max(body, 0.45 * (1.0 - open)) * (0.80 + 0.20 * smoothstep(0.0, 0.14, sub.y)));
    return vec4(c, h);
  }
  vec4 pineTop(vec2 uv) {
    vec2 w = uv + (vec2(fbm(uv, vec2(5.0, 7.0), 3, 3.0), fbm(uv, vec2(5.0, 7.0), 3, 13.0)) - 0.5) * 0.12;
    float stack = fbm(w, vec2(9.0, 9.0), 5, 17.0);
    float steps = floor(stack * 9.0) / 9.0, lip = fract(stack * 9.0);
    float grain = fbm(uv, vec2(50.0, 70.0), 3, 23.0);
    vec3 c = mix(rgb(0.58, 0.32, 0.17), rgb(0.80, 0.53, 0.32), steps * 1.1);
    c = mix(c, rgb(0.86, 0.68, 0.48), smoothstep(0.72, 1.0, lip) * 0.55);     // curled paper-thin edges
    c = mix(c, rgb(0.33, 0.18, 0.11), smoothstep(0.12, 0.0, lip) * 0.6);
    c *= 0.78 + 0.4 * grain;
    return vec4(c, 0.35 + 0.45 * steps + 0.18 * lip + 0.06 * grain);
  }
  vec4 birch(vec2 uv) {
    float band = fbm(uv, vec2(2.0, 34.0), 3, 5.0), smear = fbm(uv, vec2(3.0, 8.0), 4, 15.0), grain = fbm(uv, vec2(40.0, 120.0), 2, 25.0);
    vec3 c = mix(rgb(0.90, 0.875, 0.835), rgb(0.72, 0.695, 0.66), smoothstep(0.42, 0.72, band) * 0.7);
    c = mix(c, rgb(0.82, 0.68, 0.57), smoothstep(0.58, 0.74, smear) * 0.55);
    c *= 0.88 + 0.2 * grain;
    float h = 0.62 + 0.1 * band;
    // breathing pores: thin dark lines lying across the trunk, a few long, most faint
    for (int k = 0; k < 2; k++) {
      vec2 per = k == 0 ? vec2(5.0, 58.0) : vec2(3.0, 33.0), p = uv * per + vec2(0.0, 0.25 * sin(uv.x * 6.2832 * 3.0 + float(k))), i = floor(p), f = p - i;
      i = mod(i, per); vec2 r = h2(i, 100.0 + float(k));
      float len = 0.10 + 0.34 * r.y, strong = h1(i, 160.0 + float(k)), on = step(h1(i, 140.0 + float(k)), 0.42) * (0.18 + 0.82 * strong * strong);
      float d = max(abs(f.x - 0.5) - len, 0.0) * per.y / per.x * 0.5 + abs(f.y - 0.5 - 0.2 * (r.x - 0.5));
      float dash = on * smoothstep(0.24, 0.06, d);
      c = mix(c, rgb(0.34, 0.295, 0.27), dash * 0.85); h -= dash * 0.12;
    }
    // black wounds where branches were: wide, ragged, with a moustache either side
    for (int k = 0; k < 2; k++) {
      vec2 per = k == 0 ? vec2(2.0, 5.0) : vec2(3.0, 9.0), p = uv * per, i = floor(p); vec2 f = p - i; i = mod(i, per);
      vec2 r = h2(i, 200.0 + float(k)); float on = step(h1(i, 240.0 + float(k)), k == 0 ? 0.55 : 0.34);
      vec2 q = (f - 0.5 - (r - 0.5) * 0.36) * vec2(1.0, 2.0 * per.x / per.y) * (k == 0 ? 1.0 : 1.7);
      float rag = (fbm(uv, vec2(12.0, 30.0), 4, 61.0) - 0.5) * 0.20;
      q.y += abs(q.x) * 0.55 - 0.03;
      float wound = on * smoothstep(0.11, 0.04, length(q * vec2(0.42, 1.25)) + rag);
      c = mix(c, rgb(0.085, 0.075, 0.07) * (0.7 + 0.8 * grain), wound); h = mix(h, 0.18 + 0.3 * grain, wound);
    }
    return vec4(c, h);
  }
  vec4 dead(vec2 uv) {
    vec2 w = uv + vec2((fbm(uv, vec2(3.0, 3.0), 3, 3.0) - 0.5) * 0.10, 0.0);
    float fibre = fbm(w, vec2(46.0, 3.0), 4, 7.0), wide = fbm(w, vec2(12.0, 2.0), 3, 17.0), grain = fbm(uv, vec2(80.0, 40.0), 2, 27.0);
    float crack = smoothstep(0.045, 0.0, abs(fbm(w, vec2(9.0, 2.0), 4, 37.0) - 0.5)) * smoothstep(0.35, 0.6, wide);
    vec3 c = mix(rgb(0.42, 0.385, 0.35), rgb(0.66, 0.63, 0.585), fibre);
    c = mix(c, rgb(0.46, 0.36, 0.27), smoothstep(0.5, 0.75, fbm(uv, vec2(3.0, 5.0), 4, 47.0)) * 0.6);
    c *= 0.8 + 0.3 * grain;
    c = mix(c, rgb(0.12, 0.10, 0.085), crack * 0.9);
    // the last scraps of bark
    vec4 scrap = cells(uv * vec2(10.0, 15.0), vec2(10.0, 15.0), 9.0, 0.9);
    float bark = smoothstep(0.60, 0.64, fbm(uv, vec2(3.0, 4.0), 4, 57.0));
    c = mix(c, rgb(0.33, 0.265, 0.22) * (0.6 + 0.6 * scrap.z) * smoothstep(-0.05, 0.2, scrap.y), bark);
    return vec4(c, mix(0.30 + 0.28 * fibre - 0.28 * crack, 0.62 + 0.2 * scrap.z, bark));
  }
  vec4 moss(vec2 uv) {
    float lump = fbm(uv, vec2(7.0, 14.0), 4, 3.0);
    vec4 tuft = cells(uv * vec2(30.0, 60.0), vec2(30.0, 60.0), 4.0, 0.95);
    float fine = fbm(uv, vec2(90.0, 180.0), 2, 9.0);
    float h = 0.45 * lump + 0.32 * (1.0 - tuft.x) + 0.23 * fine;
    vec3 c = mix(rgb(0.17, 0.19, 0.11), rgb(0.41, 0.445, 0.245), smoothstep(0.22, 0.72, h));
    c = mix(c, rgb(0.49, 0.46, 0.28), smoothstep(0.50, 0.85, fbm(uv, vec2(4.0, 8.0), 4, 19.0)) * 0.6);
    float needle = smoothstep(0.76, 0.80, fbm(uv, vec2(26.0, 200.0), 2, 29.0));
    c = mix(c, rgb(0.42, 0.30, 0.18), needle * 0.7);
    return vec4(c * (0.75 + 0.5 * fine), h);
  }
  vec4 rock(vec2 uv) {
    vec2 w = uv + (vec2(fbm(uv, vec2(4.0, 8.0), 4, 5.0), fbm(uv, vec2(4.0, 8.0), 4, 15.0)) - 0.5) * vec2(0.20, 0.10);
    float big = fbm(uv, vec2(3.0, 6.0), 5, 3.0), mid = fbm(uv, vec2(12.0, 24.0), 4, 13.0), fine = fbm(uv, vec2(80.0, 160.0), 2, 23.0);
    // a few long cracks, and flakes split off between them
    float line = abs(fbm(w, vec2(3.0, 6.0), 3, 63.0) - 0.5), crack = smoothstep(0.022, 0.0, line) * smoothstep(0.42, 0.60, fbm(uv, vec2(3.0, 5.0), 2, 73.0));
    float ledge = floor(fbm(w, vec2(4.0, 9.0), 4, 83.0) * 7.0) / 7.0;
    vec3 c = mix(rgb(0.33, 0.325, 0.315), rgb(0.57, 0.555, 0.53), big * 0.6 + ledge * 0.5);
    c *= 0.62 + 0.40 * fine + 0.36 * mid;
    c = mix(c, rgb(0.20, 0.195, 0.18), smoothstep(0.55, 0.75, fbm(uv, vec2(4.0, 5.0), 4, 33.0)) * 0.6);
    float pale = smoothstep(0.61, 0.66, fbm(uv, vec2(10.0, 20.0), 5, 43.0));
    c = mix(c, rgb(0.69, 0.71, 0.64) * (0.72 + 0.45 * fine), pale * 0.75);
    c = mix(c, rgb(0.10, 0.095, 0.085), crack * 0.85);
    return vec4(c, 0.30 * big + 0.30 * mid + 0.12 * fine + 0.30 * ledge - 0.35 * crack + 0.04 * pale);
  }
  // sawn end of a log: the tile is used once, flat, centre in the middle
  vec4 rings(vec2 uv) {
    vec2 p = (uv - 0.5) * 2.0; float a = atan(p.y, p.x), r = length(p);
    vec2 q = p * 3.0 + 40.0;
    float wob = noise(q, vec2(99.0), 3.0) * 0.10 + noise(q * 2.3, vec2(999.0), 5.0) * 0.04;
    float ring = fract((r + wob) * 13.0), grain = noise(q * 26.0, vec2(9999.0), 8.0);
    float line = smoothstep(0.55, 0.95, ring) * smoothstep(1.0, 0.97, ring);
    vec3 c = mix(rgb(0.80, 0.665, 0.475), rgb(0.60, 0.44, 0.28), line * 0.75);
    c = mix(c, rgb(0.66, 0.44, 0.27), smoothstep(0.55, 0.0, r) * 0.5);
    float cut = noise(vec2(p.x * 3.0 + p.y * 55.0, 7.0) + 500.0, vec2(9999.0), 9.0);
    c *= 0.80 + 0.22 * grain + 0.12 * cut;
    float split = smoothstep(0.035, 0.0, abs(sin(a * 2.5 + noise(vec2(r * 6.0, 3.0) + 9.0, vec2(99.0), 4.0) * 1.2)) * r) * smoothstep(0.05, 0.3, r) * step(0.35, noise(vec2(floor(a * 0.8 + 9.0), 1.0), vec2(99.0), 6.0));
    c = mix(c, rgb(0.13, 0.09, 0.06), split * 0.9);
    c = mix(c, rgb(0.22, 0.16, 0.12), smoothstep(0.93, 0.97, r + wob * 0.3));   // rim of bark
    return vec4(c, 0.5 - 0.18 * line - 0.4 * split + 0.08 * cut);
  }
  vec4 surface(vec2 uv) {
    if (uLayer == 0) return spruce(uv);
    if (uLayer == 1) return pine(uv);
    if (uLayer == 2) return pineTop(uv);
    if (uLayer == 3) return birch(uv);
    if (uLayer == 4) return dead(uv);
    if (uLayer == 5) return moss(uv);
    if (uLayer == 6) return rock(uv);
    return rings(uv);
  }
`;

// First everything is painted at twice the size with full precision; then colour and relief are taken from
// that, averaged, so grain finer than a texel does not turn into square crumbs.
const SKETCH = NOISE + SURFACES + /* glsl */ `
  void main() { vec4 s = surface(vUv); gl_FragColor = vec4(clamp(s.rgb, 0.0, 1.0), s.a); }`;
const COLOUR = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uSketch;
  void main() { vec4 s = texture2D(uSketch, vUv); gl_FragColor = vec4(s.rgb, smoothstep(0.1, 0.62, s.a)); }`;
const RELIEF = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uSketch; uniform vec2 uTexel; uniform float uDepth;
  void main() {
    // central differences; depth in metres over the size of a texel in metres
    float l = texture2D(uSketch, vUv - vec2(uTexel.x, 0.0)).a, r = texture2D(uSketch, vUv + vec2(uTexel.x, 0.0)).a;
    float d = texture2D(uSketch, vUv - vec2(0.0, uTexel.y)).a, u = texture2D(uSketch, vUv + vec2(0.0, uTexel.y)).a;
    vec2 slope = vec2(r - l, u - d) * uDepth / (2.0 * uTexel * vec2(${TILE.w.toFixed(3)}, ${TILE.h.toFixed(3)}));
    vec3 n = normalize(vec3(-slope, 1.0));
    gl_FragColor = vec4(n.xy * 0.5 + 0.5, texture2D(uSketch, vUv).a, 1.0);
  }`;

/** depth of the relief in metres, per layer */
const DEPTH = [0.0085, 0.017, 0.0045, 0.0035, 0.0045, 0.014, 0.022, 0.003];

const cache = new WeakMap();
/**
 * Made once per renderer and shared by trees, logs, rocks and props.
 * @param {any} renderer
 * @param {'low'|'medium'|'high'} level
 */
export function barkTextures(renderer, level) {
  const held = cache.get(renderer);
  if (held && held.level === level) { held.users++; return held; }
  const w = level === 'high' ? 512 : 256, h = level === 'low' ? 256 : level === 'medium' ? 512 : 1024;
  const make = (colorSpace) => {
    const t = new THREE.WebGLArrayRenderTarget(w, h, LAYERS, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace });
    t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping;
    t.texture.anisotropy = level === 'low' ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  const colour = make(THREE.SRGBColorSpace), relief = make(THREE.NoColorSpace);
  const sketch = new THREE.WebGLRenderTarget(w * 2, h * 2, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const layer = { value: 0 }, depth = { value: 0 }, uSketch = { value: sketch.texture };
  const first = painter(SKETCH, { uLayer: layer }), paintColour = painter(COLOUR, { uSketch });
  const paintRelief = painter(RELIEF, { uSketch, uDepth: depth, uTexel: { value: new THREE.Vector2(1 / w, 1 / h) } });
  offscreen(renderer, () => {
    for (let i = 0; i < LAYERS; i++) {
      layer.value = i; depth.value = DEPTH[i];
      paint(renderer, first, sketch);
      // the mip chain covers every layer, so build it only after the last one
      colour.texture.generateMipmaps = relief.texture.generateMipmaps = i === LAYERS - 1;
      paint(renderer, paintColour, colour, i);
      paint(renderer, paintRelief, relief, i);
    }
  });
  for (const thing of [first, paintColour, paintRelief, sketch]) thing.dispose();
  const made = {
    level, users: 1, colour: colour.texture, relief: relief.texture,
    bytes: textureBytes(w, h, LAYERS) * 2,
    dispose() { if (--made.users > 0) return; colour.dispose(); relief.dispose(); if (cache.get(renderer) === made) cache.delete(renderer); },
  };
  cache.set(renderer, made);
  return made;
}
