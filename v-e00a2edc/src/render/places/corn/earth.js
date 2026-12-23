// What a farm track is made of, painted by the graphics card once while loading: dust, dry grass, chaff, field soil. Four squares that repeat.
// First set: colour, and in alpha how high it lies. Second set: which way it slopes.
import * as THREE from '../../../../vendor/three.module.js';
import { offscreen, paint, painter } from '../../forest/bake.js';

const GLSL = /* glsl */ `
  precision highp float; varying vec2 vUv; uniform float uLayer;
  vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float grain(vec2 p, float per) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
    #define G(a) h22(mod(i + a, per) + per).x
    return mix(mix(G(vec2(0, 0)), G(vec2(1, 0)), f.x), mix(G(vec2(0, 1)), G(vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p, float per) { float s = 0.0, a = 0.5; for (int k = 0; k < 6; k++) { s += a * grain(p, per); p *= 2.0; per *= 2.0; a *= 0.52; } return s; }
  // round things: x = how high, y = which one
  vec2 stones(vec2 p, float per, float size, float share) { vec2 i = floor(p), best = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, y), r = h22(mod(c, per) + 7.3), q = h22(mod(c, per) + 91.0); if (q.y > share) continue;
      vec2 d = p - c - 0.15 - 0.7 * r; float a = q.x * 6.28; d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d; d.x *= 1.0 + 0.6 * r.x;
      float R = size * (0.45 + 0.55 * q.x), k = 1.0 - dot(d, d) / (R * R); if (k > 0.0 && sqrt(k) * R > best.x) best = vec2(sqrt(k) * R, fract(q.x * 7.0 + r.y)); }
    return best; }
  // straws, blades, husks: x = how high, y = which one, z = -1..1 across
  vec3 straws(vec2 p, float per, float len, float wide, float layers, float way) { vec3 best = vec3(0.0);
    for (float l = 0.0; l < layers; l++) { vec2 pp = p + l * 0.37, i = floor(pp);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, y), r = h22(mod(c, per) + l * 17.0 + 3.0), q = h22(mod(c, per) + l * 29.0 + 51.0);
        vec2 d = pp - c - r; float a = mix(q.x * 3.1416, 1.57 + (q.x - 0.5) * 0.9, way); vec2 dir = vec2(cos(a), sin(a)); float t = dot(d, dir), u = dot(d, vec2(-dir.y, dir.x)) + 0.25 * t * t * (q.y - 0.5) / len;
        float w = wide * (0.6 + 0.8 * q.y) * (1.0 - way * smoothstep(-len, len, t)), e = abs(u) / w; if (abs(t) > len * (0.5 + 0.5 * r.x) || e > 1.0) continue;
        float h = (l + q.y) / layers + 0.12 * (1.0 - e * e); if (h > best.x) best = vec3(h, fract(q.x * 13.0 + r.x), u / w); } }
    return best; }
  vec4 ground(vec2 uv) {
    float n = fbm(uv * 5.0, 5.0), m = fbm(uv * 13.0 + 0.5, 13.0);
    if (uLayer < 0.5) {                                                // dust, packed hard, with small stones and a straw here and there
      vec2 s = stones(uv * 26.0, 26.0, 0.34, 0.22), t = stones(uv * 70.0, 70.0, 0.38, 0.35);
      vec3 w = straws(uv * 9.0, 9.0, 0.34, 0.016, 1.0, 0.0);
      float h = 0.35 + 0.35 * (n - 0.5) + 0.18 * (m - 0.5);
      vec3 c = mix(vec3(0.30, 0.225, 0.14), vec3(0.46, 0.365, 0.245), smoothstep(0.25, 0.75, n * 0.55 + m * 0.45));
      c *= 0.86 + 0.28 * fbm(uv * 60.0, 60.0);
      if (t.x > 0.10) { h += t.x * 0.22; c = mix(c, mix(vec3(0.32, 0.27, 0.20), vec3(0.50, 0.43, 0.33), t.y), 0.55); }
      if (s.x > 0.09) { h += s.x * 0.5; c = mix(vec3(0.33, 0.29, 0.235), vec3(0.55, 0.49, 0.40), s.y) * (0.8 + 0.4 * m); }
      if (w.x > 0.45) { h += 0.05; c = mix(vec3(0.62, 0.47, 0.21), vec3(0.74, 0.60, 0.33), w.y); }
      return vec4(c, h);
    }
    if (uLayer < 1.5) {                                                // grass at the end of a dry summer
      vec3 a = straws(uv * 11.0, 11.0, 0.62, 0.055, 5.0, 0.55), b = straws(uv * 17.0 + 0.3, 17.0, 0.5, 0.04, 4.0, 0.0);
      vec3 base = mix(vec3(0.10, 0.075, 0.035), vec3(0.17, 0.135, 0.06), m), w = a.x > b.x * 0.9 ? a : b;
      vec3 green = mix(vec3(0.10, 0.125, 0.030), vec3(0.23, 0.235, 0.070), w.y), dry = mix(vec3(0.36, 0.28, 0.115), vec3(0.52, 0.42, 0.20), fract(w.y * 5.0));
      vec3 c = w.x > 0.05 ? mix(green, dry, step(0.62 - 0.3 * (n - 0.5), fract(w.y * 3.0))) * (0.35 + 0.75 * w.x) * (1.0 - 0.25 * abs(w.z)) : base * 0.5;
      return vec4(c, 0.15 + 0.7 * w.x);
    }
    if (uLayer < 2.5) {                                                // chaff and straw, ankle deep
      vec3 a = straws(uv * 9.0, 9.0, 0.75, 0.040, 6.0, 0.0), b = straws(uv * 21.0, 21.0, 0.55, 0.07, 4.0, 0.0), w = a.x > 0.3 ? a : b;
      vec3 c = mix(vec3(0.43, 0.31, 0.12), vec3(0.72, 0.57, 0.29), w.y) * (0.30 + 0.85 * w.x) * (1.0 - 0.3 * w.z * w.z);
      if (w.x < 0.03) c = vec3(0.17, 0.12, 0.055);
      return vec4(c, 0.1 + 0.85 * w.x);
    }
    vec2 s = stones(uv * 15.0, 15.0, 0.62, 0.8), t = stones(uv * 37.0, 37.0, 0.55, 0.7);      // soil between the rows, under last year's leaves
    vec3 w = straws(uv * 5.0, 5.0, 0.6, 0.075, 2.0, 0.0);
    float h = 0.2 + 0.45 * s.x + 0.3 * t.x + 0.3 * (n - 0.5);
    vec3 c = mix(vec3(0.085, 0.058, 0.035), vec3(0.20, 0.145, 0.085), h + 0.3 * (m - 0.5));
    if (w.x > 0.5) { h = max(h, 0.35 + 0.25 * w.x); c = mix(vec3(0.25, 0.18, 0.085), vec3(0.42, 0.32, 0.16), w.y) * (0.7 + 0.5 * m) * (1.0 - 0.35 * abs(w.z)); }
    return vec4(c, h);
  }
  void main() { gl_FragColor = ground(vUv); }`;
const SLOPES = /* glsl */ `
  precision highp float; precision highp sampler2DArray; varying vec2 vUv; uniform float uLayer; uniform sampler2DArray uHeights; uniform float uTexel;
  float h(float x, float y) { return texture(uHeights, vec3(vUv + vec2(x, y) * uTexel, uLayer)).a; }
  void main() { gl_FragColor = vec4(0.5 + 1.1 * vec2(h(1.0, 0.0) - h(-1.0, 0.0), h(0.0, 1.0) - h(0.0, -1.0)), 0.0, 1.0); }`;

/** @param {any} renderer @param {'low'|'medium'|'high'} level */
export function paintEarth(renderer, level) {
  const size = level === 'high' ? 1024 : 512, sharp = Math.min(level === 'low' ? 2 : 8, renderer.capabilities.getMaxAnisotropy()), LAYERS = 4;
  const make = (colorSpace) => {
    const t = new THREE.WebGLArrayRenderTarget(size, size, LAYERS, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace });
    t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping; t.texture.anisotropy = sharp;
    return t;
  };
  const colour = make(THREE.SRGBColorSpace), slope = make(THREE.NoColorSpace), uLayer = { value: 0 };
  const first = painter(GLSL, { uLayer }), second = painter(SLOPES, { uLayer, uHeights: { value: colour.texture }, uTexel: { value: 1 / size } });
  offscreen(renderer, () => {
    for (const [target, m] of /** @type {[any, any][]} */ ([[colour, first], [slope, second]])) for (let i = 0; i < LAYERS; i++) {
      uLayer.value = i; target.texture.generateMipmaps = i === LAYERS - 1;        // the mip chain covers every layer, so only after the last one
      paint(renderer, m, target, i);
    }
  });
  first.dispose(); second.dispose();
  return { colour: colour.texture, slope: slope.texture, dispose() { colour.dispose(); slope.dispose(); } };
}
