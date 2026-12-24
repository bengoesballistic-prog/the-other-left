// One shader for everything underfoot: the polished road, the banks, the snowfields and the ice of the lake.
import * as THREE from '../../../../vendor/three.module.js';
import { LOOK } from '../../look.js';
import { litMaterial } from '../../forest/shade.js';
import { METRES, STEEP } from './textures.js';
import { SNOW_LIGHT, mirrorSky, mirrorUniforms } from './light.js';

const VERTEX_HEAD = /* glsl */ `
  varying vec3 vN; varying vec4 vRoad; varying vec4 vSnow; varying float vBend; varying float vWet; varying float vFar;
  #ifdef ROAD
    attribute vec4 aRoad; attribute vec4 aSnow; attribute float aBend;
  #else
    attribute vec3 aGround;
  #endif`;
const VERTEX = /* glsl */ `
  worldPos = position; worldNormal = normal.xyz; vN = normal.xyz;
  #ifdef ROAD
    vRoad = aRoad; vSnow = aSnow; vBend = aBend; vWet = aSnow.w > 0.0 ? 60.0 * aSnow.w : -30.0; vFar = 0.0;
  #else
    vRoad = vec4(0.0, 0.0, 0.0, aGround.x); vSnow = vec4(0.0, 1.0, 0.0, smoothstep(-0.5, 1.5, aGround.y)); vBend = 0.0; vWet = aGround.y; vFar = aGround.z;
  #endif`;

const FRAGMENT_HEAD = () => /* glsl */ `
  uniform mediump sampler2DArray tSnow; uniform sampler2D tNoise; uniform sampler2D tCanopy; uniform vec4 uCanopy; uniform vec2 uOpen;
  varying vec3 vN; varying vec4 vRoad; varying vec4 vSnow; varying float vBend; varying float vWet; varying float vFar;
  ${SNOW_LIGHT}
  ${mirrorSky()}
  const vec4 METRES = vec4(${METRES.map((m) => m.toFixed(1)).join(', ')});
  vec4 layer(vec2 p, int i, float metres) { vec4 t = texture(tSnow, vec3(p / metres, float(i))); t.xy = (t.xy * 2.0 - 1.0) * ${STEEP.toFixed(1)}; return t; }
  // the same inside an if: told how fast p changes from pixel to pixel, because in there nobody can find out
  vec4 layer(vec2 p, int i, float metres, vec2 dx, vec2 dy) { vec4 t = textureGrad(tSnow, vec3(p / metres, float(i)), dx / metres, dy / metres); t.xy = (t.xy * 2.0 - 1.0) * ${STEEP.toFixed(1)}; return t; }
  vec4 drifting(vec2 p, vec2 size, vec2 shift, vec2 dx, vec2 dy) { return textureGrad(tNoise, p * size + shift, dx * size, dy * size); }
  // a pair of wheels that went by: how close is this spot to where they ran?
  float pair(float lat, float middle, float wide) { float d = abs(abs(lat - middle) - 0.72) / wide; return exp(-d * d * d); }
`;

const FRAGMENT = /* glsl */ `
  vec3 n = normalize(vN), toEye = uEye - vWorld; float far = length(toEye); toEye /= far;
  vec2 p = vWorld.xz, px = dFdx(p), py = dFdy(p);
  float detail = 1.0 - smoothstep(18.0, 70.0, far);
  vec4 big = texture2D(tNoise, p / 61.0), mid = texture2D(tNoise, p / 11.0 + 0.37);

  // ---- snow as it fell: hollows, ripples, flakes. The same picture twice, turned, so nobody finds the seam
  vec4 powder = layer(p, 0, METRES.x), wide = layer(vec2(p.y, -p.x) + 3.1, 0, METRES.x * 5.3);
  vec2 slope = powder.xy * 0.62 * detail + vec2(-wide.y, wide.x) * 0.85;
  vec3 colour = vec3(0.86, 0.885, 0.925) * (0.965 + 0.05 * mid.r); float gloss = 0.0, hollow = 0.93 + 0.14 * (powder.z - 0.5) * detail, glitter = 1.0, ice = 0.0, crack = 0.0;

  #ifdef ROAD
    float s = vRoad.x, lat = vRoad.y, edge = vRoad.w, bank = vSnow.x, drift = vSnow.z;
    float cy = cos(vRoad.z), sy = sin(vRoad.z); vec2 right = vec2(cy, -sy), ahead = vec2(-sy, -cy);
    vec2 q = vec2(lat, s);
    // where the others went. Most kept to the ruts; some did not, and leaned on the bank on the outside of the bend
    vec4 n1 = texture2D(tNoise, vec2(s / 173.0, 0.13)), n2 = texture2D(tNoise, vec2(s / 97.0, 0.61));
    float swing = vBend * 1.1;
    float ruts = pair(lat, 0.28 * (n1.r - 0.5), 0.31);
    float others = max(pair(lat, swing * 1.6 + 3.4 * (n1.g - 0.5), 0.17) * smoothstep(0.32, 0.5, n2.r), max(pair(lat, swing * 2.6 + 4.2 * (n1.b - 0.5), 0.15) * smoothstep(0.4, 0.56, n2.g), pair(lat, -swing + 3.0 * (n2.b - 0.5), 0.13) * smoothstep(0.5, 0.62, n2.a)));
    float onRoad = 1.0 - smoothstep(-0.25, 0.22, edge + 0.3 * (mid.g - 0.5));
    vec4 tramp = layer(q, 1, METRES.y), more = layer(q + 0.7, 1, METRES.y * 4.7);
    float worn = max(ruts, others * 0.8) * onRoad * (1.0 - 0.94 * smoothstep(0.12, 0.6, drift));
    // loose snow collects where no wheel has been, and more of it toward the sides
    float loose = clamp(0.30 + 0.9 * (more.z - 0.45) + 0.55 * (tramp.a - 0.4) + 0.25 * smoothstep(1.4, 3.0, abs(lat)) - worn * 1.05, 0.0, 1.0) * onRoad;
    float polished = worn * (1.0 - 0.75 * loose);
    vec2 hard = (right * tramp.x + ahead * tramp.y) * (0.75 - 0.35 * polished) + (right * more.x + ahead * more.y) * 0.8;
    float pack = onRoad * (1.0 - smoothstep(0.2, 0.75, drift));
    slope = mix(slope, hard * detail + (right * more.x + ahead * more.y) * 0.3, pack * (1.0 - 0.35 * loose));
    vec3 tread = mix(vec3(0.68, 0.735, 0.81), vec3(0.33, 0.42, 0.53), smoothstep(0.15, 0.95, polished));
    colour = mix(colour, mix(tread * (0.92 + 0.16 * more.z), vec3(0.85, 0.875, 0.915), smoothstep(0.2, 0.75, loose)), pack);
    gloss = pack * mix(0.10, 0.85, polished) * (1.0 - 0.8 * loose);
    glitter = 1.0 - 0.75 * pack * (1.0 - loose);
    hollow = mix(hollow, 0.92 + 0.12 * tramp.z, pack);
    // ---- the bank: cut by the blade, layer on layer, dirty where the salt lorry was not, soft on top
    vec2 c = vec2(s, vWorld.y * 1.15 + edge * 0.6), cx = dFdx(c), cz = dFdy(c), plies = vec2(s / 9.0, vWorld.y * 1.9 + s * 0.013), plyX = dFdx(plies), plyY = dFdy(plies);
    if (bank > 0.0) {
      float up = vSnow.y, face = bank * smoothstep(0.98, 0.62, up), top = bank * smoothstep(0.75, 1.0, up);
      vec4 clod = layer(c, 2, METRES.z, cx, cz), clod2 = layer(p + 5.0, 2, METRES.z * 1.4, px, py);
      float lines = textureGrad(tNoise, plies, plyX, plyY).r;
      // a face is lit by how it stands, so its lumps push the normal along the road and up
      vec3 bumpy = normalize(n + (vec3(ahead.x, 0.0, ahead.y) * -clod.x + vec3(0.0, 1.0, 0.0) * -clod.y) * 1.15 * detail);
      n = normalize(mix(n, bumpy, face));
      slope = mix(slope * (1.0 - 0.5 * face), clod2.xy * 0.55 * detail + slope * 0.5, top * smoothstep(1.5, 0.9, edge));
      colour = mix(colour, vec3(0.74, 0.785, 0.85) * (0.86 + 0.2 * clod.z) * (0.90 + 0.18 * smoothstep(0.35, 0.65, lines)), face * 0.85);
      hollow = mix(hollow, (0.40 + 0.72 * clod.z) * mix(0.66, 1.0, smoothstep(0.02, 0.5, up)), face);
      // scraped smooth where somebody has leaned on it, on the outside of a bend
      float rubbed = face * smoothstep(0.10, 0.30, -sign(lat) * -vBend * 0.7 - 0.02) * smoothstep(0.40, 0.55, n2.r + 0.25 * more.z) * smoothstep(0.75, 0.35, abs(up - 0.4));
      colour = mix(colour, vec3(0.50, 0.56, 0.64), rubbed * 0.55); gloss = max(gloss, rubbed * 0.4);
    }
    ice = vSnow.w * (1.0 - smoothstep(0.1, 0.6, drift));
  #else
    ice = vSnow.w;
  #endif

  // ---- the lake: black ice, and over it what the wind has left of the snow, in ribbons that all point one way
  const vec2 WIND = vec2(0.8645, 0.5026); vec2 w = vec2(dot(p, WIND), dot(p, vec2(-WIND.y, WIND.x))), wx = dFdx(w), wy = dFdy(w);
  if (ice > 0.0) {
    float ribbon = drifting(w, vec2(0.0075, 0.043), vec2(0.0), wx, wy).r * 0.55 + drifting(w, vec2(0.021, 0.16), vec2(0.4), wx, wy).g * 0.35 + drifting(w, vec2(0.09, 0.5), vec2(0.0), wx, wy).b * 0.10;
    float cover = smoothstep(0.475, 0.555, ribbon + 0.10 * (big.g - 0.5));
    #ifdef ROAD
      // the broom has been here: only a dusting in the lane, a ridge of sweepings beside it
      float lane = 1.0 - smoothstep(-0.35, 0.15, edge + 0.5 * (mid.g - 0.5));
      float film = smoothstep(0.52, 0.66, ribbon + 0.12 * (tramp.z - 0.5));
      cover = mix(max(cover, smoothstep(0.15, 0.5, edge) * smoothstep(2.6, 1.0, edge)), film * 0.42 * (1.0 - 0.85 * worn), lane);
    #endif
    #ifdef RICH
      // and some of it is on its way: threads of powder running over the ice
      float thread = drifting(w, vec2(0.030, 0.42), vec2(uTime * -0.055, 0.0), wx, wy).r * 0.6 + drifting(w, vec2(0.075, 1.1), vec2(uTime * -0.13, -0.3), wx, wy).g * 0.4;
      cover = max(cover, 0.62 * smoothstep(0.54, 0.70, thread) * smoothstep(70.0, 20.0, far));
      // the wind has carved what it could not carry
      slope += vec2(-WIND.y, WIND.x) * (drifting(w, vec2(0.05, 0.24), vec2(0.0, 0.012), wx, wy).r - drifting(w, vec2(0.05, 0.24), vec2(0.0), wx, wy).r) * 7.0 * ice * detail;
    #endif
    float shore = smoothstep(1.0, 9.0, vWet + 5.0 * (mid.b - 0.5)); cover = max(cover, 1.0 - shore);
    float bare = ice * (1.0 - cover);
    // cracks go down a hand's breadth, so what is below slides past underneath
    vec4 skin = layer(p, 3, METRES.w, px, py), deep = layer(p - toEye.xz / max(toEye.y, 0.12) * 0.16 + 4.0, 3, METRES.w * 0.8, px, py);
    crack = max(skin.z, deep.z * 0.42);
    vec3 below = mix(vec3(0.016, 0.042, 0.060), vec3(0.045, 0.105, 0.130), big.b) + vec3(0.03, 0.055, 0.065) * smoothstep(0.35, 0.8, deep.a);
    float frost = smoothstep(0.55, 0.82, skin.a) * 0.16;
    vec3 iceColour = mix(below, vec3(0.62, 0.72, 0.80), clamp(crack + frost, 0.0, 1.0));
    #ifdef ROAD
      iceColour = mix(iceColour, vec3(0.50, 0.60, 0.68), lane * (0.04 + 0.34 * others + 0.08 * tramp.a));      // studs leave white scratches
    #endif
    colour = mix(colour, iceColour, bare); slope = mix(slope, skin.xy * 0.5, bare);
    gloss = mix(gloss * (1.0 - ice), 1.0 - 0.75 * clamp(crack + frost, 0.0, 1.0), bare); glitter *= 1.0 - bare; hollow = mix(hollow, 1.0, bare);
    ice = bare;
  } else ice = 0.0;

  n = normalize(n + vec3(-slope.x, 0.0, -slope.y) * n.y);

  // ---- light
  vec2 map = texture2D(tCanopy, p * uCanopy.xy + uCanopy.zw).rg;
  // out on the lake nobody stands in the sun, whatever the map of the woods believes
  float free = smoothstep(0.0, 6.0, vWet) * smoothstep(44.0, 60.0, vFar); map = mix(map, vec2(1.0), free);
  #ifndef ROAD
    map = mix(map, uOpen, smoothstep(66.0, 82.0, vFar) * (1.0 - smoothstep(-6.0, 0.0, vWet)));
  #endif
  vec2 near = nearSun(2.0); float sun = mix(map.r, near.x, near.y);
  gl_FragColor = vec4(snowShine(colour, n, sun, map.g, hollow), 1.0);
  if (gloss > 0.02) {
    float edgeOn = 1.0 - max(dot(toEye, n), 0.0), mirror = (0.03 + 0.97 * edgeOn * edgeOn * edgeOn * edgeOn * edgeOn) * gloss;
    vec3 r = reflect(-toEye, normalize(mix(n, normalize(vN), ice * 0.4))); r.y = abs(r.y);
    // trees stand round the lake and along the road: low reflections are dark, unless you look out over the ice
    float open = mix(smoothstep(0.02, 0.42, r.y + 0.10 * (mid.a - 0.5)), smoothstep(0.0, 0.05, r.y), free);
    vec3 seen = mix(vec3(0.10, 0.145, 0.20), skyColor(r), open);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, seen, mirror * mix(0.62, 1.0, ice));
    float hot = max(dot(r, uSun), 0.0);
    gl_FragColor.rgb += sunColour() * sun * gloss * (pow(hot, 420.0) * 7.0 * ice + pow(hot, 38.0) * mix(0.55, 0.16, ice));
  }
  #ifdef RICH
    gl_FragColor.rgb += sunColour() * (flakes(vWorld, n, toEye, far) * glitter * sun * 4.0);
  #endif
`;

/**
 * @param {any} shade from shadeOf(scene) @param {{ snow: any, noise: any }} maps @param {import('../../world/canopy.js').Canopy} canopy
 * @param {boolean} road @param {boolean} rich flakes that glitter, snow that is on its way
 */
export function groundMaterial(shade, maps, canopy, road, rich) {
  return litMaterial(shade, {
    vertexHead: VERTEX_HEAD, vertex: VERTEX, fragmentHead: FRAGMENT_HEAD(), fragment: FRAGMENT,
    uniforms: { ...mirrorUniforms(), tSnow: { value: maps.snow }, tNoise: { value: maps.noise }, tCanopy: { value: canopy.texture }, uCanopy: { value: canopy.transform }, uOpen: { value: new THREE.Vector2(LOOK.farSun, LOOK.farSky) } },
    defines: { ...(road ? { ROAD: 1 } : {}), ...(rich ? { RICH: 1 } : {}) },
  });
}
