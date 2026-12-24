// A huge evening sky. Its clouds are painted once while loading, onto a panorama; after that the sky costs one look into a picture.
import * as THREE from '../../../../vendor/three.module.js';
import { offscreen, paint, painter } from '../../forest/bake.js';
import { LOOK, SUN_DIR, skyGlsl, skyUniforms } from '../../look.js';

/** The clear sky, for reflections and soft light too: gold at the horizon round the sun, dusty blue above, rose opposite. */
export const EVENING = /* glsl */ `
  vec3 skyColor(vec3 d) {
    float up = clamp(d.y, 0.0, 1.0), s = max(dot(d, uSun), 0.0), low = exp(-up * 5.5), toward = 0.5 + 0.5 * dot(normalize(d.xz + 0.0001), normalize(uSun.xz));
    vec3 c = mix(uZenith, uHorizon * mix(vec3(0.80, 0.83, 0.98), vec3(1.15, 1.0, 0.78), toward * toward), low);
    c += uSunColor * (0.20 * pow(s, 5.0) + 0.42 * pow(s, 40.0) + 1.4 * pow(s, 700.0) + uSunDisc * smoothstep(0.99985, 0.99993, s) * 40.0);
    return mix(c, vec3(0.20, 0.15, 0.07), smoothstep(0.0, -0.12, d.y));
  }`;
/** What reflections see round the horizon: a wall of crop, lit on the side that faces the sun. */
export const HEDGE = /* glsl */ `
  vec3 around(vec3 d, vec3 c) {
    float a = atan(d.x, d.z) * 40.0, top = 0.26 + 0.05 * sin(a) * sin(a * 2.7), lit = 0.5 - 0.5 * dot(normalize(d.xz + 0.0001), normalize(uSun.xz));
    vec3 crop = mix(vec3(0.05, 0.05, 0.016), vec3(0.42, 0.31, 0.11) * (0.35 + 0.9 * lit), smoothstep(-0.25, 0.25, d.y)) * (0.75 + 0.35 * sin(a * 3.1));
    return mix(crop, c, smoothstep(top - 0.04, top + 0.04, d.y));
  }`;

const CLOUDS = /* glsl */ `
  precision highp float; varying vec2 vUv; ${'SKY'}
  float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
    return mix(mix(mix(h31(i), h31(i + e.yxx), f.x), mix(h31(i + e.xyx), h31(i + e.yyx), f.x), f.y), mix(mix(h31(i + e.xxy), h31(i + e.yxy), f.x), mix(h31(i + e.xyy), h31(i + e.yyy), f.x), f.y), f.z); }
  float fbm(vec3 p, int n) { float s = 0.0, a = 0.5; for (int k = 0; k < 8; k++) { if (k >= n) break; s += a * n3(p); p = p * 2.07 + 11.3; a *= 0.5; } return s; }
  float billow(vec3 p, int n) { float s = 0.0, a = 0.5; for (int k = 0; k < 8; k++) { if (k >= n) break; s += a * (1.0 - abs(2.0 * n3(p) - 1.0)); p = p * 2.1 + 7.7; a *= 0.48; } return s; }
  // heaps of cloud with flat feet: how much of one is here. e = height over the horizon in radians
  float heap(vec3 d, int n) {
    float e = asin(clamp(d.y, -1.0, 1.0)); vec2 r = normalize(d.xz);
    float where = smoothstep(0.42, 0.72, n3(vec3(r * 2.3, 4.0))), tall = 0.05 + 0.34 * where * n3(vec3(r * 5.0, 9.0)) + 0.05 * where;
    float foot = 0.045 + 0.02 * n3(vec3(r * 6.0, 2.0)), up = (e - foot) / tall;
    float body = billow(vec3(r * 7.0, e * 9.0), n) + 0.35 * fbm(vec3(r * 3.0, e * 4.0 + 5.0), 3);
    return (body - 0.42 - 0.75 * up * up * smoothstep(0.0, 0.3, up)) * smoothstep(0.0, 0.05, up) * (0.25 + where);
  }
  void main() {
    float a = vUv.x * 6.2831853, e = vUv.y * vUv.y * 1.5708; vec3 d = vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e)), c = skyColor(d);
    float s = max(dot(d, uSun), 0.0);
    // high up: thin streaks, combed by the wind
    vec2 q = d.xz / (d.y + 0.16); float streak = fbm(vec3(q.x * 1.1 + q.y * 0.5, q.y * 3.4 - q.x * 1.2, 1.0) + 1.3 * fbm(vec3(q * 0.8, 4.0), 4), 8);
    float thin = smoothstep(0.50, 0.92, streak) * smoothstep(0.05, 0.30, d.y) * 0.75;
    c = mix(c, uSunColor * (0.55 + 1.3 * pow(s, 6.0)) + vec3(0.18, 0.16, 0.19), thin * 0.75);
    // low down: towers, gold on the side of the sun and blue-grey on the other
    float k = heap(d, 8);
    if (k > 0.0) {
      vec3 to = normalize(uSun - d * dot(uSun, d)); float lee = heap(normalize(d + to * 0.035), 6), lee2 = heap(normalize(d + to * 0.10), 5);
      float lit = clamp(0.62 + (k - lee) * 2.6 - max(lee2, 0.0) * 0.9, 0.0, 1.0), rim = smoothstep(0.16, 0.0, k);
      vec3 shade = mix(vec3(0.34, 0.33, 0.42), uHorizon * 0.75, 0.45 * exp(-e * 6.0)), sunny = uSunColor * vec3(1.25, 1.18, 1.10);
      vec3 cloud = mix(shade, sunny, lit * lit * (0.55 + 0.45 * smoothstep(0.0, 0.25, e))) + uSunColor * rim * pow(s, 8.0) * 1.6;
      cloud = mix(cloud, c, 0.72 * exp(-e * 15.0));
      c = mix(c, cloud, smoothstep(0.0, 0.085, k));
    }
    gl_FragColor = vec4(c, 1.0);
  }`;

/** @param {import('../../../types').RenderCtx} ctx */
export function createEveningSky({ renderer, scene, quality }) {
  const w = quality.level === 'low' ? 1024 : quality.level === 'medium' ? 2048 : 4096;
  const target = new THREE.WebGLRenderTarget(w, w / 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  const brush = painter(CLOUDS.replace('SKY', skyGlsl()), skyUniforms(0));
  offscreen(renderer, () => paint(renderer, brush, target)); brush.dispose();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    uniforms: { uSky: { value: target.texture }, uSun: { value: SUN_DIR.clone() }, uSunColor: { value: new THREE.Color(LOOK.sunColor) }, uUnder: { value: new THREE.Color(LOOK.haze) } },
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `varying vec3 vDir; uniform sampler2D uSky; uniform vec3 uSun; uniform vec3 uSunColor; uniform vec3 uUnder;
      void main() { vec3 d = normalize(vDir); float e = asin(clamp(d.y, 0.0, 1.0)), s = max(dot(d, uSun), 0.0);
        // no picture knows where it begins: take the slope from the direction, not from u, or the seam shows
        vec3 c = textureLod(uSky, vec2(atan(d.x, d.z) / 6.2831853, sqrt(e / 1.5708)), 0.0).rgb;
        c += uSunColor * smoothstep(0.99985, 0.99993, s) * 30.0;
        gl_FragColor = vec4(mix(c, uUnder, smoothstep(0.004, -0.01, d.y)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.name = 'sky'; mesh.frustumCulled = false; mesh.renderOrder = 900;                      // after everything solid
  scene.add(mesh);
  return { mesh, dispose() { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); target.dispose(); } };
}
