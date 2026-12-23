// Shaders for what is on the windscreen.
//
// The state of the glass is one small texture, painted and stepped entirely on the graphics card:
//   R  mud thickness / 2     G  wetness     B  thin smear left by the rubber     A  how clean of dust (1 = wiped)
// Three programs work on it: SPLAT throws mud on, STEP lets it run, dry and be wiped, START lays down old wiper marks.
// LOOK (at the bottom) is what the glass itself is drawn with.
import { CABIN } from '../../core/layout.js';
import { GLASS_L, GLASS_W0, GLASS_W1, GLASS_N, PIVOTS, BLADE_FROM } from './wipers.js';
import { OUTSIDE_GLSL } from './material.js';

const f = (x) => { const s = String(Math.round(x * 1e5) / 1e5); return s.includes('.') || s.includes('e') ? s : s + '.0'; };

export const NOISE = /* glsl */ `
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
  float vnoise(vec2 p) { vec2 i = floor(p), q = p - i; q = q * q * (3.0 - 2.0 * q); return mix(mix(hash(i), hash(i + vec2(1, 0)), q.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), q.x), q.y); }
  float vnoise(float x) { float i = floor(x), q = x - i; return mix(hash(i), hash(i + 1.0), q * q * (3.0 - 2.0 * q)); }
  float fbm(vec2 p) { return vnoise(p) * 0.5 + vnoise(p * 2.03 + 7.1) * 0.27 + vnoise(p * 4.1 + 3.7) * 0.15 + vnoise(p * 8.3 + 1.9) * 0.08; }`;

/** Glass coordinates (u, v) to metres on the glass, and the wipers in those metres. */
export const GLASS = /* glsl */ `
  const float GLASS_L = ${f(GLASS_L)};
  const float FROM = ${f(BLADE_FROM)};
  const vec2 PIVOT[2] = vec2[2](vec2(${f(PIVOTS[0].x)}, ${f(PIVOTS[0].y)}), vec2(${f(PIVOTS[1].x)}, ${f(PIVOTS[1].y)}));
  const vec2 REACH = vec2(${f(PIVOTS[0].r)}, ${f(PIVOTS[1].r)});
  float halfWidth(float v) { return ${f(GLASS_W0)} + ${f(GLASS_W1 - GLASS_W0)} * v; }
  vec2 metres(vec2 uv) { return vec2((uv.x * 2.0 - 1.0) * halfWidth(uv.y), uv.y * GLASS_L); }
  vec2 fromMetres(vec2 m) { float v = m.y / GLASS_L; return vec2(m.x / halfWidth(v) * 0.5 + 0.5, v); }`;

/** Plain full-target triangle. */
export const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// ---------------------------------------------------------------- one blob of mud arriving
export const SPLAT_VERT = /* glsl */ `
  attribute vec4 aBlob; attribute vec2 aMore;                       // u, v, radius (m), strength / seed, spread
  varying vec2 q; varying float vA; varying float vSeed; varying float vGrow; varying float vR;
  void main() {
    q = position.xy * 2.7; vA = aBlob.w; vSeed = aMore.x; vGrow = aMore.y; vR = aBlob.z;
    vec2 at = aBlob.xy + q * aBlob.z / vec2(1.24, ${f(GLASS_L)});
    gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
  }`;
export const SPLAT_FRAG = /* glsl */ `
  varying vec2 q; varying float vA; varying float vSeed; varying float vGrow; varying float vR;
  ${NOISE}
  void main() {
    // q is in radii, +y up the glass. The air pushes mud up, so blobs are longer and ragged on that side.
    float s = vSeed, big = smoothstep(0.035, 0.10, vR);
    vec2 p = q / vGrow; p.y *= p.y > 0.0 ? 0.86 : 1.12;
    vec2 bent = p + (vec2(fbm(p * 1.3 + s), fbm(p * 1.3 + s + 40.0)) - 0.5) * 0.7;
    float d = length(bent), a = atan(p.y, p.x), turn = a / 6.2831853 + 0.5, upward = max(0.0, sin(a));
    vec2 ring = vec2(cos(a), sin(a));

    // the lump: uneven outline, thick and thin inside, so light still finds a way through some of it
    float outline = 0.78 + 0.40 * (vnoise(ring * 1.4 + s) - 0.5) + 0.26 * (vnoise(ring * 3.3 + s * 1.7) - 0.5);
    float edge = smoothstep(outline + 0.035, outline - 0.10, d), body = fbm(p * 2.3 + s * 0.7);
    float lump = edge * (0.30 + 1.15 * smoothstep(0.22, 0.72, body)) * (1.05 - 0.25 * d) + edge * 0.10 * vnoise(p * 14.0 + s);

    // tongues thrown out of it: few, fat at the root, breaking into beads
    float n = floor(mix(6.0, 11.9, big)), c = turn * n + fract(s), i = mod(floor(c), n),       // whole sectors, or there is a seam where the angle wraps
      h1 = hash(vec2(i, s)), h2 = hash(vec2(i + 31.0, s)), h3 = hash(vec2(i, s + 77.0));
    float len = outline + (0.18 + 0.95 * h1 * h1 * mix(0.6, 1.15, big)) * (1.0 + 0.6 * upward), sway = (vnoise(d * 2.2 + i * 9.0) - 0.5) * 0.22;
    float off = abs(fract(c) - 0.5 + (h2 - 0.5) * 0.45 + sway) * 6.2831853 / n * d, run = clamp((d - outline * 0.7) / max(len - outline * 0.7, 1e-3), 0.0, 1.0);
    float w = (0.06 + 0.13 * h2) * (1.0 - 0.72 * run), tongue = smoothstep(w, w * 0.45, off) * smoothstep(len, len - 0.05, d) * step(0.34, h3);
    tongue *= mix(1.0, smoothstep(0.30, 0.55, vnoise(d * 7.5 + i * 7.0)), smoothstep(0.25, 0.6, run));
    float bead = smoothstep(1.0, 0.5, length(vec2((d - len) * 0.6, off)) / (0.035 + 0.075 * h2)) * step(0.34, h3);
    float flung = max(tongue * (0.85 - 0.25 * run), bead * 0.9);

    // loose drops: a few big ones near by, many small ones farther out, all stretched along the way they flew
    float drops = 0.0;
    for (int k = 0; k < 3; k++) {
      float cell = k == 0 ? 0.62 : k == 1 ? 0.30 : 0.14; vec2 g = p / cell, i0 = floor(g);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 id = i0 + vec2(x, y); float ha = hash(id + s * 3.1), hb = hash(id.yx + s * 5.7 + 11.0), hc = hash(id * 1.7 + s); vec2 at = (id + 0.5 + (vec2(ha, hb) - 0.5) * 0.9) * cell; float far = length(at);
        if (hc > smoothstep(2.45, 0.75, far) * (k == 0 ? 0.34 : k == 1 ? 0.5 : 0.62) * mix(0.55, 1.0, big) * (at.y > 0.0 ? 1.15 : 0.8)) continue;
        vec2 e = p - at, dir = at / max(far, 1e-3); float along = dot(e, dir), side = length(e - dir * along), r = cell * (0.10 + 0.27 * ha * hb) * (1.2 - 0.25 * far);
        drops = max(drops, smoothstep(1.0, 0.55, length(vec2(along * mix(0.9, 0.5, hb), side)) / max(r, 1e-3)) * (0.45 + 0.55 * ha));
      }
    }
    float t = max(lump, max(flung, drops * 0.85)) * vA;
    // a fine wet mist round big hits
    float mist = smoothstep(1.9, 0.6, d) * (0.05 + 0.30 * smoothstep(0.45, 0.8, vnoise(p * 30.0 + s))) * big * vA;
    if (max(t, mist) < 0.004) discard;
    gl_FragColor = vec4(min(t, 2.0) * 0.5, step(0.004, t) * 0.98 + mist * 0.4, mist, 0.0);
  }`;

// ---------------------------------------------------------------- running, drying, wiping
export const STEP_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uState; uniform sampler2D uCover;
  uniform vec2 uTexel; uniform float uFlow; uniform float uDry; uniform float uAge; uniform vec3 uWipe; uniform float uPass;   // uWipe: from, to, which way
  ${NOISE} ${GLASS}
  // Thin-film flow: how much leaves a spot per step grows with the square of its depth, so a thick head runs away from
  // its own thin trail. Only in the narrow channels water likes to take. (Kept gentle enough to be numerically stable.)
  float leaves(vec4 s, vec2 uv) {
    float lane = vnoise(vec2(uv.x * 118.0 + 1.6 * vnoise(uv.y * 7.0 + 5.0), uv.y * 1.7)), need = mix(0.20, 2.4, smoothstep(0.15, 0.30, lane));
    float over = max(0.0, s.r * 2.0 - need); return min(0.24 * over * over, 0.42 * s.r * 2.0) * smoothstep(0.15, 0.7, s.g) * 0.5;
  }
  void main() {
    vec4 s = texture2D(uState, vUv);
    if (uFlow > 0.0) {
      vec2 up = vUv + vec2(0.0, uTexel.y * uFlow);                      // uFlow is the stride in pixels, it varies from step to step
      vec4 a = up.y < 1.0 ? texture2D(uState, up) : vec4(0.0);
      float gone = leaves(s, vUv), come = leaves(a, up);
      if (come > 0.0004) s.g = max(s.g, a.g * 0.995);
      s.r += come - gone;
    }
    s.g *= uDry; s.b *= uAge;

    if (uWipe.z != 0.0) {
      vec2 m = metres(vUv); float lo = min(uWipe.x, uWipe.y), hi = max(uWipe.x, uWipe.y), span = hi - lo, cover = texture2D(uCover, vUv).r;
      for (int i = 0; i < 2; i++) {
        vec2 d = m - PIVOT[i]; float r = length(d), a = atan(d.y, d.x), reach = i == 0 ? REACH.x : REACH.y;
        if (r < FROM - 0.004 || r > reach + 0.014) continue;
        bool rubber = r > FROM && r < reach;
        if (rubber && a >= lo && a <= hi) {
          // the strip right in front of where the blade last stood holds the mud it was pushing, and that moves on with it:
          // go by the glass just beyond, or every frame would leave its own little ridge
          if ((a - uWipe.x) * uWipe.z * r < 0.017) { float b = a + uWipe.z * 0.019 / r; s.r = min(s.r, texture2D(uState, fromMetres(PIVOT[i] + r * vec2(cos(b), sin(b)))).r); }
          // worn rubber: some lines wipe clean, some skip. The pattern belongs to the blade, with a little luck each pass.
          float nick = vnoise(r * 210.0 + float(i) * 50.0), pass = vnoise(r * 95.0 + uPass * 13.0), hair = vnoise(r * 620.0 + uPass * 3.0);
          float skip = smoothstep(0.45, 0.95, nick * 0.62 + pass * 0.5), chatter = 0.85 + 0.3 * vnoise(vec2(a * 36.0, r * 24.0));
          float keep = mix(0.05, 0.78, skip) * chatter * mix(0.35, 1.0, smoothstep(0.0, 0.3, cover));
          float was = s.r * 2.0;
          s.r *= keep; if (s.r < 0.006) s.r = 0.0;
          s.b = max(s.b * mix(0.34, 0.8, skip) * smoothstep(-0.02, 0.05, cover + was * 0.2), min(1.0, was * 0.9) * (0.10 + 0.7 * hair * nick + 0.3 * skip));
          s.g = max(s.g, 0.75 * step(0.01, was));
          s.a = min(1.0, s.a + (1.0 - s.a) * (0.25 + 0.6 * min(1.0, was)));
        }
        // what the blade pushes along in front of it; left behind as a ridge when the blade turns back
        float ahead = (a - uWipe.y) * uWipe.z * r, wide = 0.004 + 0.011 * vnoise(vec2(r * 70.0, uPass));
        if (r > FROM && ahead > 0.0 && ahead < wide) {
          float load = 0.0; for (int k = 0; k < 4; k++) { float b = uWipe.y - uWipe.z * span * (float(k) + 0.5) * 0.25; load += texture2D(uState, fromMetres(PIVOT[i] + r * vec2(cos(b), sin(b)))).r * 0.25; }
          float b = a - uWipe.z * span; float before = texture2D(uState, fromMetres(PIVOT[i] + r * vec2(cos(b), sin(b)))).r;
          float bank = min(0.85, before * 0.97 + load * span * r / 0.05 * 0.55) * (1.0 - 0.55 * ahead / wide);
          if (bank > s.r) { s.r = bank; s.g = max(s.g, 0.9); }
        }
        // squeezed off the tip
        if (!rubber && r > reach && a >= lo && a <= hi) { vec2 in2 = PIVOT[i] + (reach - 0.012) * d / r; float side = texture2D(uState, fromMetres(in2)).r; s.r = min(0.8, max(s.r, side * 0.75 * smoothstep(0.014, 0.0, r - reach) * (0.4 + 0.9 * vnoise(a * 60.0)))); if (side > 0.02) s.g = max(s.g, 0.85); }
      }
    }
    gl_FragColor = clamp(s, 0.0, 1.0);
  }`;

/** A screen that has been wiped a hundred times before: cleaner fans, dust everywhere else. */
export const START_FRAG = /* glsl */ `
  varying vec2 vUv; ${NOISE} ${GLASS}
  void main() {
    vec2 m = metres(vUv); float clean = 0.0;
    for (int i = 0; i < 2; i++) { vec2 d = m - PIVOT[i]; float r = length(d), a = atan(d.y, d.x), reach = i == 0 ? REACH.x : REACH.y;
      float in1 = smoothstep(FROM - 0.003, FROM + 0.004, r) * smoothstep(reach + 0.002, reach - 0.004, r) * smoothstep(-0.02, 0.02, a) * smoothstep(1.915, 1.885, a);
      clean = max(clean, in1 * (0.8 - 0.42 * smoothstep(0.62, 0.9, vnoise(r * 210.0 + float(i) * 50.0)) - 0.12 * vnoise(r * 30.0))); }
    gl_FragColor = vec4(0.0, 0.0, 0.0, clean);
  }`;

// ---------------------------------------------------------------- how it looks
export const LOOK_PARS = /* glsl */ `
  uniform sampler2D uState; uniform sampler2D uGrime; uniform sampler2D uCracks; uniform vec2 uTexel; uniform float uCrack; uniform mat4 uSunMatrix; uniform vec3 uRoom; uniform vec3 uFill;
  varying vec2 vGlass; varying vec3 vBody;
  ${NOISE} ${GLASS} ${OUTSIDE_GLSL}
  const vec3 OUT = vec3(0.0, ${f(GLASS_N[1])}, ${f(GLASS_N[2])});
  // sunlight as it arrives at this spot, shadows included; filled in by the light loop
  vec3 sunHere = vec3(0.0); vec3 sunDir = vec3(0.0, 0.0, 1.0);`;

export const LOOK_CATCH = /* glsl */ `
  void directAndRemember(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight r) {
    sunHere = l.color; sunDir = l.direction; RE_Direct_Physical(l, p, n, v, cn, m, r);
  }
  #undef RE_Direct
  #define RE_Direct directAndRemember`;

export const LOOK_SURFACE = /* glsl */ `
  #include <metalnessmap_fragment>
  vec4 st = texture2D(uState, vGlass);
  vec2 gm = metres(vGlass);
  vec4 g1 = texture2D(uGrime, gm * 1.3), g2 = texture2D(uGrime, gm * 5.3 + 0.37), g3 = texture2D(uGrime, gm * 17.0 + 0.71);
  float thick = st.r * 2.0, wet = st.g;
  // the state is coarse; fine noise eats into the edges so they stay crisp however close you look
  float rag = (g2.g - 0.5) * 0.20 + (g3.g - 0.5) * 0.12;
  float bodyT = thick + rag * smoothstep(0.03, 0.3, thick) * smoothstep(1.4, 0.4, thick);
  float solid = smoothstep(0.13, 0.30, bodyT), thin = 1.0 - exp(-max(bodyT, 0.0) * 3.4);
  float smear = st.b * (0.45 + 0.75 * g2.r);
  float mudA = clamp(max(solid * (0.90 + 0.1 * smoothstep(0.3, 0.8, thick)), thin * 0.72), 0.0, 1.0);
  mudA = max(mudA, clamp(smear * 0.62, 0.0, 0.6));
  // slope of the mud, from the state plus its own lumps
  vec2 slope = vec2(texture2D(uState, vGlass + vec2(uTexel.x, 0.0)).r - texture2D(uState, vGlass - vec2(uTexel.x, 0.0)).r, texture2D(uState, vGlass + vec2(0.0, uTexel.y)).r - texture2D(uState, vGlass - vec2(0.0, uTexel.y)).r) * 2.0;
  vec2 lumps = vec2(texture2D(uGrime, gm * 5.3 + 0.37 + vec2(0.004, 0.0)).g - g2.g, texture2D(uGrime, gm * 5.3 + 0.37 + vec2(0.0, 0.004)).g - g2.g);
  vec2 tilt = (slope * 2.1 + lumps * 1.5 * smoothstep(0.1, 0.6, thick)) * smoothstep(0.02, 0.2, mudA);
  vec3 dryMud = vec3(0.30, 0.205, 0.125), wetMud = vec3(0.150, 0.088, 0.048);
  vec3 mudColor = mix(dryMud, wetMud, smoothstep(0.1, 0.75, wet)) * (0.72 + 0.55 * g2.r) * (0.76 + 0.5 * g1.r) * mix(1.35, 0.9, smoothstep(0.1, 1.0, thick));
  diffuseColor.rgb = mudColor;
  roughnessFactor = mix(0.9, 0.2 + 0.25 * g3.r, smoothstep(0.1, 0.8, wet));`;

export const LOOK_NORMAL = /* glsl */ `
  #include <normal_fragment_maps>
  { vec3 tu = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz, tv = (viewMatrix * vec4(0.0, ${f((CABIN.screenTopY - CABIN.screenBaseY) / GLASS_L)}, ${f((CABIN.screenTopZ - CABIN.screenBaseZ) / GLASS_L)}, 0.0)).xyz;
    normal = normalize(normal - tu * tilt.x - tv * tilt.y); }`;

// The next pieces are shared by everything that can be on the glass (see muck.js). Joined up they are what mud is drawn with.
export const FINISH_LIGHT = /* glsl */ `
  vec3 V = normalize(cameraPosition - vBody), L = (vec4(sunDir, 0.0) * viewMatrix).xyz, outV = (viewMatrix * vec4(OUT, 0.0)).xyz;
  float onOut = max(dot(OUT, L), 0.0), toSun = max(dot(-V, L), 0.0);
  // sky and forest light on the outside face
  vec3 skyOut = vec3(0.25);
  #if NUM_HEMI_LIGHTS > 0
    skyOut = getHemisphereLightIrradiance(hemisphereLights[0], outV) * RECIPROCAL_PI;
  #endif
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
    skyOut += getIBLIrradiance(outV) * RECIPROCAL_PI;
  #endif
  vec3 sunR = sunHere * RECIPROCAL_PI;
`;
export const FINISH_DUST = /* glsl */ `
  // ---- dust: a pale film, bright when you look toward the sun through it ----
  float arcs = 0.0, haze = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 d = gm - PIVOT[i]; float r = length(d), a = atan(d.y, d.x), reach = i == 0 ? REACH.x : REACH.y;
    float in1 = smoothstep(FROM, FROM + 0.004, r) * smoothstep(reach + 0.001, reach - 0.003, r) * step(0.0, a) * smoothstep(1.91, 1.89, a);
    float hair = texture2D(uGrime, vec2(a * 0.35, r * 9.0 + float(i) * 0.3)).b;                                             // scratches run round the pivot
    vec3 tangent = normalize(vec3(-d.y, d.x * ${f((CABIN.screenTopY - CABIN.screenBaseY) / GLASS_L)}, d.x * ${f((CABIN.screenTopZ - CABIN.screenBaseZ) / GLASS_L)}));
    float across = dot(V + L, tangent);                                                                                      // a scratch lights up where it lies square to the glare
    arcs = max(arcs, in1 * (0.25 + hair) * exp(-across * across * 90.0)); haze = max(haze, in1 * hair);
  }
  float dust = (0.052 + 0.075 * g1.r + 0.05 * (g2.r - 0.5) + g2.a * 0.10 + g3.a * 0.06) * (1.0 - 0.8 * st.a);
  float rim = smoothstep(0.10, 0.0, min(min(vGlass.x, 1.0 - vGlass.x) * 1.6, min(vGlass.y, 1.0 - vGlass.y)));
  dust = clamp(dust + rim * (0.12 + 0.2 * g1.r) + haze * 0.025, 0.0, 0.6);
  float forward = 0.10 + 0.9 * pow(toSun, 5.0) + 3.2 * pow(toSun, 40.0);
  vec3 dustColor = vec3(0.50, 0.43, 0.32) * (skyOut * 0.75 + sunR * (0.35 * onOut + 0.12) + uFill * 0.3) + sunR * vec3(1.0, 0.92, 0.78) * forward * 0.8;
  vec3 film = dustColor; float filmA = clamp(dust * (0.75 + 0.9 * pow(toSun, 5.0)), 0.0, 0.75);
`;
const FINISH_MUD = /* glsl */ `
  // ---- mud: seen from behind. Lit by the cabin on this side, glowing where the sun soaks through thin edges ----
  float soak = exp(-thick * 4.2);
  vec3 mud = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse * 0.75
    + mudColor * (skyOut * (0.85 + 0.9 * soak) + sunR * onOut * (0.20 + 1.7 * soak) + sunR * vec3(1.0, 0.62, 0.32) * soak * (0.5 * pow(toSun, 2.0) + 2.0 * pow(toSun, 16.0)));
  // wet edges bend the sky like a lens: one bright side, one dark
  float lens = clamp(dot(normalize(slope + 1e-5), normalize(vec2(L.x, L.y * 0.6 - L.z * 0.8) + 1e-4)), -1.0, 1.0) * smoothstep(0.015, 0.09, length(slope)) * smoothstep(0.3, 0.8, wet);
  mud *= 1.0 + 0.38 * lens; mud += (skyOut * 0.06 + sunR * 0.07) * max(lens, 0.0) * smoothstep(0.8, 0.2, thick);
`;
export const FINISH_REST = /* glsl */ `
  vec3 color = mix(film, mud, mudA); float alpha = mudA + filmA * (1.0 - mudA); color = alpha > 0.0 ? (mud * mudA + film * filmA * (1.0 - mudA)) / alpha : film;

  // ---- light added on top: wet shine, scratches catching the sun, the dash reflected in the glass ----
  vec3 shine = (reflectedLight.directSpecular * 0.9 + reflectedLight.indirectSpecular * 0.5) * mudA * smoothstep(0.1, 0.7, wet);
  { // small glints on wet lumps that lean toward the light
    vec3 lamp = normalize(vec3(L.x, dot(L, vec3(0.0, -OUT.z, OUT.y)), 0.75)), lumpN = normalize(vec3(-tilt * 1.5, 1.0));
    float g = max(dot(lumpN, lamp), 0.0); shine += (skyOut * 0.20 + sunR * 0.30) * (pow(g, 26.0) * 0.45 + pow(g, 180.0)) * mudA * smoothstep(0.35, 0.85, wet) * smoothstep(0.05, 0.4, length(tilt)); }
  shine += sunR * vec3(1.0, 0.93, 0.8) * arcs * (0.035 + 0.9 * pow(toSun, 6.0)) * (1.0 - mudA);
  shine += sunR * vec3(1.0, 0.9, 0.72) * (0.05 * pow(toSun, 10.0) + 0.5 * pow(toSun, 220.0)) * (1.0 - mudA);
  { vec3 r = reflect(-V, -OUT); float t = (0.884 - vBody.y) / min(r.y, -0.05); vec3 h = vBody + r * t;                       // down onto the pad
    float F = 0.035 + 0.5 * pow(1.0 - abs(dot(V, OUT)), 5.0), on = step(-0.84, h.z) * smoothstep(-0.44, -0.47, h.z) * smoothstep(0.71, 0.69, abs(h.x)), lit = 1.0;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      lit = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, 1.0, directionalLightShadows[0].shadowBias, 3.0, uSunMatrix * vec4(h + vec3(0.0, 0.006, 0.0), 1.0));
    #endif
    float tape = smoothstep(0.002, 0.0, abs(h.x - 0.276 - (h.z + 0.6) * 0.05) - 0.023) * step(-0.62, h.z), hood = smoothstep(0.17, 0.15, abs(h.x + 0.35)) * smoothstep(-0.64, -0.6, h.z);
    vec3 pad = mix(vec3(0.028, 0.025, 0.021) * (0.6 + 0.9 * texture2D(uGrime, h.xz * 1.1).r), vec3(0.30, 0.29, 0.27), tape); pad = mix(pad, vec3(0.05, 0.045, 0.04), hood * 0.6);
    vec3 sunIn = directionalLights[0].color * RECIPROCAL_PI * max(L.y, 0.0) * lit;
    shine += F * (on * pad * (sunIn * 1.6 + uFill + 0.12) * 2.2 + (1.0 - on) * uRoom * 0.4) * (0.72 + 0.5 * g1.r) * (1.0 - 0.85 * mudA); }

  // ---- stone chips and cracks ----
  vec4 ck = texture2D(uCracks, vGlass); float born = ck.g / max(ck.r, 0.004), line = smoothstep(0.08, 0.6, ck.r) * smoothstep(born, born + 0.03, uCrack * 1.03) * step(0.001, uCrack);
  // each facet of a crack throws light its own way: some white, some black
  float facet = vnoise(gm * 70.0) * 0.6 + vnoise(gm.yx * 31.0 + 5.0) * 0.4, glint = smoothstep(0.30, 0.72, facet) * 1.9 + 0.06;
  vec3 crackColor = (skyOut * 1.25 + sunR * (0.35 + 1.4 * pow(toSun, 3.0) + 0.5 * onOut)) * glint;
  float crackA = max(line * 0.92, ck.b * 0.5) * (1.0 - 0.7 * mudA);
  color = (crackColor * crackA + color * alpha * (1.0 - crackA)) / max(crackA + alpha * (1.0 - crackA), 1e-4); alpha = crackA + alpha * (1.0 - crackA);

  gl_FragColor = vec4(color, alpha);`;
export const LOOK_FINISH = FINISH_LIGHT + FINISH_DUST + FINISH_MUD + FINISH_REST;

/** After tone mapping: colour weighted by coverage, then reflections simply added (kept linear, or faint ones would shout). */
export const LOOK_OUT = /* glsl */ `
  gl_FragColor.rgb = gl_FragColor.rgb * gl_FragColor.a + shine / (1.0 + shine * 0.7);`;
