// Shaders for whatever is on the windscreen in the other countries: snow, desert dust, gulls, rain, corn husks.
// Mud, and everything they all have in common with it, is in mud.js. Read that first.
//
// Each kind has its own SPLAT (arrive), STEP (melt, run, be wiped) and LOOK, compiled only where it is needed.
// What the four numbers of the state texture mean:
//              R                    G                      B                       A
//   snow       thickness / 2        how dry (1 = powder)   wet streaks             how clean of dust
//   dust       how much of a film   -                      -                       how clean of old dust
//   gulls      thickness / 2        wetness                what the blade spread   dark core
//   rain       height of the drops  wiped by a drop        fine beads              sheet of water
//   husks      yellow dust          colour of a bit        bits of chaff           how clean of old dust
//
// How much one stroke leaves comes from the same table as the simulation (src/core/glass.js), and whatever the grid of the
// simulation does by itself (melting, new flakes, leaves blown away) is followed here: see `cover`.
import { GLASS as RULES } from '../../core/glass.js';
import { NOISE, GLASS, LOOK_PARS, LOOK_NORMAL, LOOK_OUT, FINISH_LIGHT, FINISH_DUST, FINISH_REST } from './mud.js';

const f = (x) => { const s = String(Math.round(x * 1e5) / 1e5); return /[.e]/.test(s) ? s : s + '.0'; };
/** kept() of src/core/glass.js */
const kept = (kind, x) => `mix(${f(RULES[kind].keep[0])}, ${f(RULES[kind].keep[1])}, ${x} * ${x})`;

const STEP_PARS = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uState; uniform sampler2D uCover; uniform vec2 uTexel;
  uniform float uDt; uniform vec2 uClock; uniform vec3 uWipe; uniform float uPass;        // s in this pass; the clock before and after it; wipe: from, to, which way
  ${NOISE} ${GLASS}
  vec4 ring(vec2 pivot, float r, float a) { return texture2D(uState, fromMetres(pivot + r * vec2(cos(a), sin(a)))); }`;

/** Goes over the glass with both blades. rubber: what happens under them. `was`: the state before. */
const wiped = (rubber, { bank = 0, tip = 0, load = 'r' } = {}) => /* glsl */ `
    if (uWipe.z != 0.0) {
      vec2 m = metres(vUv); float lo = min(uWipe.x, uWipe.y), hi = max(uWipe.x, uWipe.y), span = hi - lo;
      for (int i = 0; i < 2; i++) {
        vec2 d = m - PIVOT[i]; float r = length(d), a = atan(d.y, d.x), reach = i == 0 ? REACH.x : REACH.y;
        if (r < FROM - 0.004 || r > reach + 0.02) continue;
        bool under = r > FROM && r < reach;
        if (under && a >= lo && a <= hi) {
          vec4 was = s;
          ${bank ? `// the ridge the blade was pushing a moment ago has moved on with it
          if ((a - uWipe.x) * uWipe.z * r < 0.022) was.${load} = min(was.${load}, ring(PIVOT[i], r, a + uWipe.z * 0.024 / r).${load});` : ''}
          float nick = vnoise(r * 210.0 + float(i) * 50.0), pass = vnoise(r * 95.0 + uPass * 13.0), hair = vnoise(r * 620.0 + uPass * 3.0);
          float skip = smoothstep(0.25, 0.85, nick * 0.55 + pass * 0.5), chatter = 0.85 + 0.3 * vnoise(vec2(a * 36.0, r * 24.0));
          ${rubber}
        }
        ${bank ? `float ahead = (a - uWipe.y) * uWipe.z * r, wide = 0.006 + ${f(bank * 0.016)} * vnoise(vec2(r * 60.0, uPass));
        if (under && ahead > 0.0 && ahead < wide) {
          float load = 0.0; for (int k = 0; k < 4; k++) load += ring(PIVOT[i], r, uWipe.y - uWipe.z * span * (float(k) + 0.5) * 0.25).${load} * 0.25;
          float heap = min(0.85, ring(PIVOT[i], r, a - uWipe.z * span).${load} * 0.97 + load * span * r / 0.05 * ${f(bank)}) * (1.0 - 0.5 * ahead / wide);
          s.${load} = max(s.${load}, heap);
        }` : ''}
        ${tip ? `if (r > reach && a >= lo && a <= hi) s.${load} = max(s.${load}, ring(PIVOT[i], reach - 0.012, a).${load} * ${f(tip)} * smoothstep(0.02, 0.0, r - reach) * (0.4 + 0.9 * vnoise(a * 60.0)));` : ''}
      }
    }`;

const splatFrag = (body) => /* glsl */ `
  varying vec2 q; varying float vA; varying float vSeed; varying float vGrow; varying float vR;
  ${NOISE}
  void main() { float s = vSeed; ${body} }`;

/** Surface: declares mudA (what covers the glass), wet, tilt. Body: declares `vec3 mud`, its colour. Then the same dust, shine and cracks as over mud. */
const look = ({ pars = '', surface, body, out = LOOK_OUT }) => ({
  pars: LOOK_PARS + pars,
  surface: `
  #include <metalnessmap_fragment>
  vec4 st = texture2D(uState, vGlass);
  vec2 gm = metres(vGlass);
  vec4 g1 = texture2D(uGrime, gm * 1.3), g2 = texture2D(uGrime, gm * 5.3 + 0.37), g3 = texture2D(uGrime, gm * 17.0 + 0.71);
  ${surface}`,
  normal: LOOK_NORMAL, finish: FINISH_LIGHT + FINISH_DUST + body + FINISH_REST, out,
});
const SLOPE = (ch) => `vec2(texture2D(uState, vGlass + vec2(uTexel.x, 0.0)).${ch} - texture2D(uState, vGlass - vec2(uTexel.x, 0.0)).${ch}, texture2D(uState, vGlass + vec2(0.0, uTexel.y)).${ch} - texture2D(uState, vGlass - vec2(0.0, uTexel.y)).${ch})`;
const LAMP2 = 'normalize(vec2(L.x, L.y * 0.6 - L.z * 0.8) + 1e-4)';

// ---------------------------------------------------------------- snow
/** reach: how many radii a blob is drawn across. adds: clouds that add up. */
const SNOW = {
  reach: 2.4,
  splat: splatFrag(/* glsl */ `
    vec2 p = q / vGrow; p.y *= p.y > 0.0 ? 0.85 : 1.1;
    float n = fbm(p * 1.7 + s), a = atan(p.y, p.x), d = length(p) + (n - 0.5) * 0.75 + 0.16 * (vnoise(vec2(cos(a), sin(a)) * 3.1 + s) - 0.5);
    // powder: thick in the middle, crumbling away at the edge, a spray of single crumbs beyond
    float crumb = vnoise(p * mix(13.0, 30.0, smoothstep(0.04, 0.16, vR)) + s), fine = vnoise(p * mix(30.0, 75.0, smoothstep(0.04, 0.16, vR)) + s * 1.3);
    float body = smoothstep(1.12, 0.55, d + (crumb - 0.5) * 0.34) * (0.55 + 0.75 * fbm(p * 3.1 + s * 0.3)), far = smoothstep(0.7, 2.25, length(p));
    float spray = smoothstep(mix(0.42, 0.97, far), mix(0.62, 1.05, far), fine * 0.62 + crumb * 0.38) * 0.42;
    float t = max(body, spray) * vA;
    if (t < 0.004) discard;
    gl_FragColor = vec4(min(t, 1.6) * 0.5, smoothstep(0.0, 0.1, t), 0.0, 0.0);`),
  step: /* glsl */ `${STEP_PARS}
  void main() {
    vec4 s = texture2D(uState, vUv);
    if (uDt > 0.0) {
      // it slides, and the pattern in which it melts slides with it. In whole pixels, or it would blur away on the way down
      const float PACE = 8.0; float k = floor(uClock.y * PACE) - floor(uClock.x * PACE);
      if (k > 0.0) { vec2 up = vUv + vec2(0.0, k * uTexel.y); vec4 u = up.y < 1.0 ? texture2D(uState, up) : vec4(0.0); s.rgb = mix(u.rgb, s.rgb, 0.5 * smoothstep(0.5, 1.0, max(s.g, u.g)) * step(0.05, s.r)); }
      // where the simulation has less snow than before some of it goes, crumb by crumb; where it has more, new flakes stay
      float cover = texture2D(uCover, vUv).r, n = smoothstep(0.27, 0.73, fbm((metres(vUv) + vec2(0.0, floor(uClock.y * PACE) * uTexel.y * GLASS_L)) * vec2(36.0, 31.0))), stays = smoothstep(n - 0.16, n + 0.10, cover * 1.18 - 0.06), was = s.r;
      s.r = min(s.r, max(s.r * exp(-uDt * 1.0), stays * 0.6)); if (s.r < 0.004) s.r = 0.0;
      float crust = stays * 0.20 * smoothstep(0.05, 0.22, cover); if (crust > s.r) { s.r = min(crust, s.r + uDt * 0.05); s.g = max(s.g, 0.55); }
      s.b = max(s.b * exp(-uDt / 5.0), min(1.0, max(0.0, was - s.r) * 5.0)); s.g *= exp(-uDt / 7.0);
    }
    ${wiped(/* glsl */ `
          float x = min(1.0, was.r * 2.0);
          float slush = smoothstep(0.38, 0.72, 0.55 * vnoise(vec2(a * 24.0 + uPass * 3.0, r * 75.0)) + 0.45 * pass);
          s.r = was.r * ${kept('snow', 'x')} * (0.10 + 0.7 * skip + 1.9 * slush); if (s.r < 0.008) s.r = 0.0;
          s.g *= 0.25; s.b = max(s.b * 0.45, smoothstep(0.02, 0.3, was.r) * (0.25 + 0.75 * hair * nick * 1.6)); s.a = min(1.0, s.a + (1.0 - s.a) * (0.3 + 0.6 * x));`, { bank: 0.9, tip: 0.85 })}
    gl_FragColor = clamp(s, 0.0, 1.0);
  }`,
  look: look({
    surface: /* glsl */ `
  float thick = st.r * 2.0, wet = 1.0 - st.g;
  float grit = (g3.g - 0.5) * 0.42 + (g2.g - 0.5) * 0.30 + (vnoise(gm * 540.0) - 0.5) * 0.34;
  float bodyT = max(0.0, thick + grit * mix(0.30, 0.16, wet) * smoothstep(0.01, 0.2, thick) * smoothstep(1.5, 0.5, thick));
  float mudA = (1.0 - exp(-bodyT * mix(6.5, 4.2, wet))) * smoothstep(0.015, 0.09, bodyT);
  vec2 slope = ${SLOPE('r')} * 2.0, wetSlope = ${SLOPE('b')};
  vec2 lumps = vec2(texture2D(uGrime, gm * 5.3 + 0.37 + vec2(0.004, 0.0)).g - g2.g, texture2D(uGrime, gm * 5.3 + 0.37 + vec2(0.0, 0.004)).g - g2.g);
  vec2 tilt = (slope * 1.6 + lumps * 1.2) * smoothstep(0.02, 0.2, mudA);
  diffuseColor.rgb = vec3(0.80, 0.83, 0.88);
  roughnessFactor = mix(0.95, 0.35, wet);`,
    body: /* glsl */ `
  // ---- snow: daylight comes through it, bluer and darker the thicker it is ----
  float soak = exp(-thick * 1.5);
  vec3 white = mix(vec3(0.95, 0.97, 1.0), vec3(0.70, 0.80, 0.94), smoothstep(0.15, 1.2, thick)) * (0.84 + 0.30 * g2.r) * mix(1.0, 0.74, wet * (0.4 + 0.6 * soak));
  vec3 mud = reflectedLight.directDiffuse * 0.8 + reflectedLight.indirectDiffuse * 0.4
    + white * (skyOut * (0.80 + 0.55 * soak) + sunR * onOut * (0.10 + 0.50 * soak) + sunR * vec3(1.0, 0.93, 0.84) * soak * (0.30 * pow(toSun, 3.0) + 1.1 * pow(toSun, 20.0)));
  mud *= 1.0 + 0.30 * clamp(dot(slope + lumps * 0.35, ${LAMP2}) * 5.0, -1.0, 1.0);
  // melted: clear water that bends the light, bright on one side of a streak and dark on the other
  { float water = smoothstep(0.03, 0.5, st.b) * (1.0 - mudA), bend = clamp(dot(wetSlope, ${LAMP2}) * 9.0, -1.0, 1.0) + (g3.g - 0.5) * 0.5;
    vec3 drip = (skyOut * 1.1 + sunR * 0.25) * smoothstep(-0.1, 0.9, bend); float dripA = water * (0.12 + 0.42 * abs(bend));
    film = mix(film, drip, dripA / max(dripA + filmA, 1e-3)); filmA = clamp(filmA + dripA, 0.0, 0.75); }
`,
  }),
};

// ---------------------------------------------------------------- dust, dry and wet
const PUFF = /* glsl */ `
    vec2 bent = q + (vec2(fbm(q * 1.5 + s), fbm(q * 1.5 + s + 40.0)) - 0.5) * 0.5;
    float d = length(bent), t = (1.0 - smoothstep(0.0, 1.5, d)) * (0.55 + 0.9 * fbm(q * 3.0 + s * 0.7)) * vA;`;
/** Follow a film in the grid: some difference is fine, that is what streaks are. */
const film = (share, slow) => /* glsl */ `
    if (uDt > 0.0) { float c = texture2D(uCover, vUv).r * ${f(share)}, mottle = 0.75 + 0.5 * vnoise(metres(vUv) * 26.0);
      s.r = max(min(s.r, max(c * 1.6 + 0.02, s.r * exp(-uDt * ${f(slow)}))), min(c * 0.62 * mottle, s.r + uDt * 0.25)); }`;
const dustWiped = (kind) => /* glsl */ `
          float x = was.r, line = 0.25 * hair + 0.75 * smoothstep(0.2, 0.8, 0.5 * pass + 0.5 * vnoise(r * 34.0 + uPass * 5.0 + float(i) * 9.0));
          s.r = x * min(1.0, ${kept(kind, 'x')} * (0.30 + 1.4 * line) * chatter); if (s.r < 0.012) s.r = 0.0;
          s.a = min(1.0, s.a + (1.0 - s.a) * 0.5);`;
const DUST = {
  reach: 1.7, adds: true,
  splat: splatFrag(PUFF + ' if (t < 0.002) discard; gl_FragColor = vec4(t, 0.0, 0.0, 0.0);'),
  step: /* glsl */ `${STEP_PARS}
  void main() {
    vec4 s = texture2D(uState, vUv); ${film(1, 0.7)}
    ${wiped(dustWiped('dust'), { bank: 0.25 })}
    gl_FragColor = clamp(s, 0.0, 1.0);
  }`,
  look: look({
    pars: 'uniform sampler2D uMarks; uniform vec3 uDirt;',
    surface: /* glsl */ `
  // thick at the edges, and somebody has had their fingers on it
  float edge = smoothstep(0.16, 0.0, min(min(vGlass.x, 1.0 - vGlass.x) * 1.6, min(vGlass.y, 1.0 - vGlass.y))), marks = texture2D(uMarks, vGlass).r;
  float thick = st.r * (0.78 + 0.32 * g1.r + 0.22 * (g2.r - 0.5) + 0.16 * (g3.a - 0.3)) * (1.0 + 0.6 * edge) * (1.0 - marks * mix(0.8, 0.25, smoothstep(0.5, 0.95, st.r))) + edge * 0.06, wet = 0.0;
  float mudA = 1.0 - exp(-max(thick, 0.0) * 2.1);
  vec2 tilt = vec2(0.0), slope = vec2(0.0);
  diffuseColor.rgb = uDirt; roughnessFactor = 1.0;`,
    body: /* glsl */ `
  // ---- a dry film. Looking toward the sun it lights up and there is nothing behind it any more ----
  float glare = 0.10 + 0.55 * pow(toSun, 3.0) + 1.5 * pow(toSun, 14.0) + 5.0 * pow(toSun, 90.0);
  vec3 mud = reflectedLight.directDiffuse * 0.6 + reflectedLight.indirectDiffuse * 0.3 + uDirt * (skyOut * 1.15 + sunR * (0.45 * onOut + 0.25) + uFill * 0.4) + sunR * mix(uDirt, vec3(1.0, 0.95, 0.85), 0.5) * glare;
  mudA = clamp(1.0 - pow(1.0 - mudA, 1.0 + 1.1 * pow(toSun, 3.0)), 0.0, 0.97);
`,
  }),
};

// ---------------------------------------------------------------- gulls
const GULLS = {
  reach: 2.7,
  splat: splatFrag(/* glsl */ `
    vec2 p = q / vGrow; float a = atan(p.y, p.x), turn = a / 6.2831853 + 0.5, big = smoothstep(0.035, 0.09, vR);
    vec2 bent = p + (vec2(fbm(p * 1.6 + s), fbm(p * 1.6 + s + 40.0)) - 0.5) * 0.55; float d = length(bent);
    // sand off the road is only a speck
    if (vA < 0.7) { float g = smoothstep(1.0, 0.7, d) * vA; if (g < 0.01) discard; gl_FragColor = vec4(g * 0.35, 0.3, 0.0, 0.6 * g); return; }
    // it came down fast: a round pool and long thin rays, each ending in a drop
    float outline = 0.66 + 0.30 * (vnoise(vec2(cos(a), sin(a)) * 1.7 + s) - 0.5), pool = smoothstep(outline + 0.04, outline - 0.12, d);
    float rays = 0.0;
    for (int k = 0; k < 2; k++) {
      float n = k == 0 ? 11.0 : 17.0, c = turn * n + fract(s * (1.0 + float(k))), i = mod(floor(c), n), h1 = hash(vec2(i, s + float(k) * 7.0)), h2 = hash(vec2(i + 31.0, s)), h3 = hash(vec2(i, s + 77.0));
      float len = outline + (0.15 + 1.5 * h1 * h1) * mix(0.5, 1.0, big) * (1.0 + 0.5 * max(0.0, -sin(a))), off = abs(fract(c) - 0.5 + (h2 - 0.5) * 0.5) * 6.2831853 / n * length(p), run = clamp((length(p) - 0.4) / max(len - 0.4, 1e-3), 0.0, 1.0);
      float w = (0.035 + 0.075 * h2) * (1.0 - 0.6 * run) * mix(1.0, 0.45, smoothstep(0.2, 0.5, vnoise(length(p) * 9.0 + i * 5.0)) * run);
      float bead = smoothstep(1.0, 0.5, length(vec2((length(p) - len) * 0.65, off)) / (0.03 + 0.06 * h2));
      rays = max(rays, max(smoothstep(w, w * 0.4, off) * step(length(p), len) * (0.8 - 0.3 * run), bead * 0.8) * step(0.3, h3));
    }
    float drops = 0.0; for (int k = 0; k < 2; k++) { float cell = k == 0 ? 0.5 : 0.24; vec2 id = floor(p / cell); float ha = hash(id + s), hb = hash(id.yx + s * 3.0); vec2 at = (id + 0.5 + (vec2(ha, hb) - 0.5) * 0.6) * cell; if (hash(id * 1.7 + s) < 0.30 * smoothstep(2.6, 0.9, length(at))) drops = max(drops, smoothstep(1.0, 0.6, length(p - at) / (cell * (0.08 + 0.16 * ha))) * 0.6); }
    float t = max(pool * (0.45 + 0.8 * smoothstep(0.25, 0.7, fbm(p * 2.6 + s))), max(rays, drops)) * vA;
    // what the gull had for lunch: dark, off the middle, stringy
    vec2 at = p - (vec2(hash(s + 3.0), hash(s + 9.0)) - 0.5) * 0.4; float swirl = fbm(at * 3.4 + s * 0.3 + 1.6 * fbm(at * 2.0 + s));
    float core = smoothstep(0.50, 0.12, length(at) + (swirl - 0.5) * 0.9) + 0.55 * smoothstep(0.62, 0.78, swirl) * smoothstep(0.75, 0.3, length(at)); t += core * 0.45 * pool * vA;
    if (t < 0.006) discard;
    gl_FragColor = vec4(min(t, 1.8) * 0.5, 1.0, 0.0, min(1.0, core * big) * step(0.02, t));`),
  step: /* glsl */ `${STEP_PARS}
  // like mud, only slower: it creeps in narrow runs that get thinner on the way
  float leaves(vec4 s, vec2 uv) {
    float lane = vnoise(vec2(uv.x * 96.0 + 1.4 * vnoise(uv.y * 9.0 + 5.0), uv.y * 1.3)), need = mix(0.34, 2.4, smoothstep(0.16, 0.32, lane)), over = max(0.0, s.r * 2.0 - need);
    return min(0.20 * over * over, 0.36 * s.r) * smoothstep(0.1, 0.5, s.g);
  }
  void main() {
    vec4 s = texture2D(uState, vUv);
    if (uDt > 0.0) {
      vec2 up = vUv + vec2(0.0, uTexel.y * (1.0 + mod(floor(uClock.y * 15.0), 3.0))); vec4 a = up.y < 1.0 ? texture2D(uState, up) : vec4(0.0); float gone = leaves(s, vUv), come = leaves(a, up);
      if (come > 0.0004) { s.g = max(s.g, a.g * 0.997); s.a = max(s.a, a.a * 0.985); }
      s.r += come - gone * 0.8; s.g *= exp(-uDt / 16.0);
      float c = texture2D(uCover, vUv).r; s.b = min(s.b, max(c * 1.35, s.b * exp(-uDt * 6.0)));                  // no more of it than the simulation has
    }
    ${wiped(/* glsl */ `
          // what lies here, and what the bands beside it have on the rubber already
          float x = max(min(1.0, was.r * 2.0), was.b), near = x;
          for (int k = -3; k <= 3; k++) if (k != 0) { float r2 = r + float(k) * 0.034; if (r2 > FROM && r2 < reach) { vec4 o = ring(PIVOT[i], r2, a); near = max(near, max(min(1.0, o.r * 2.0), o.b) * pow(0.9, abs(float(k)))); } }
          vec4 back = ring(PIVOT[i], r, uWipe.x - uWipe.z * 0.007 / r);
          float line = 0.62 + 0.30 * hair + 0.42 * smoothstep(0.2, 0.8, 0.5 * pass + 0.5 * nick);
          float mine = near * mix(${f(RULES.gulls.smear[0])}, ${f(RULES.gulls.smear[1])}, near) * line, theirs = back.b * exp(-0.15 * abs(a - uWipe.x));
          s.b = max(mine, theirs * (0.985 + 0.03 * vnoise(vec2(a * 50.0, r * 90.0)))); if (s.b < 0.02) s.b = 0.0;
          s.a = max(max(was.a * step(0.03, x) * 0.55, back.a * 0.985 * step(0.02, back.b)) - 0.004, 0.0) * smoothstep(0.02, 0.3, s.b);
          float y = min(1.0, was.r * 2.0); s.r = was.r * ${kept('gulls', 'y')} * (0.35 + 0.9 * skip) * 0.62; if (s.r < 0.01) s.r = 0.0; s.g = max(s.g, 0.8 * step(0.02, x));`, { bank: 0.35, tip: 0.6 })}
    gl_FragColor = clamp(s, 0.0, 1.0);
  }`,
  look: look({
    surface: /* glsl */ `
  float thick = st.r * 2.0, wet = st.g, lunch = st.a;
  { float fan = 0.0; for (int i = 0; i < 2; i++) { vec2 d = gm - PIVOT[i]; float r = length(d), a = atan(d.y, d.x), reach = i == 0 ? REACH.x : REACH.y; fan = max(fan, smoothstep(FROM - 0.003, FROM + 0.004, r) * smoothstep(reach + 0.002, reach - 0.004, r) * smoothstep(1.915, 1.885, a)); } st.a = fan * 0.7; }
  float rag = (g2.g - 0.5) * 0.16 + (g3.g - 0.5) * 0.12, bodyT = thick + rag * smoothstep(0.03, 0.3, thick) * smoothstep(1.4, 0.4, thick);
  float solid = smoothstep(0.10, 0.26, bodyT), spread = clamp(st.b * (0.78 + 0.42 * g2.r + 0.3 * (g3.b - 0.4)), 0.0, 1.0);
  float mudA = max(solid * 0.96, 1.0 - pow(1.0 - spread, 1.7));
  vec2 slope = ${SLOPE('r')} * 2.0;
  vec2 lumps = vec2(texture2D(uGrime, gm * 5.3 + 0.37 + vec2(0.004, 0.0)).g - g2.g, texture2D(uGrime, gm * 5.3 + 0.37 + vec2(0.0, 0.004)).g - g2.g);
  vec2 tilt = (slope * 1.9 + lumps * 0.9 * smoothstep(0.1, 0.6, thick)) * smoothstep(0.02, 0.2, mudA);
  lunch = clamp(lunch * (0.7 + 0.8 * g2.r) + (g3.g - 0.5) * 0.3 * lunch, 0.0, 1.0);
  vec3 paint = mix(mix(vec3(0.88, 0.88, 0.81), vec3(0.42, 0.45, 0.27), smoothstep(0.08, 0.45, lunch)), vec3(0.055, 0.062, 0.032), smoothstep(0.38, 0.8, lunch)) * (0.80 + 0.36 * g2.r);
  diffuseColor.rgb = paint; roughnessFactor = mix(0.85, 0.22, smoothstep(0.1, 0.8, wet));`,
    body: /* glsl */ `
  // ---- white paint with a dark heart, lit from outside and seen from behind ----
  float soak = exp(-thick * 1.9);
  vec3 mud = reflectedLight.directDiffuse * 0.8 + reflectedLight.indirectDiffuse * 0.6 + paint * (skyOut * (1.05 + 0.95 * soak) + sunR * onOut * (0.26 + 0.75 * soak) + sunR * vec3(1.0, 0.95, 0.82) * soak * (0.35 * pow(toSun, 2.0) + 1.4 * pow(toSun, 16.0)));
  float lens = clamp(dot(slope, ${LAMP2}) * 6.0, -1.0, 1.0) * smoothstep(0.3, 0.8, wet); mud *= 1.0 + 0.17 * lens;
`,
  }),
};

// ---------------------------------------------------------------- husks: the dust and the small bits. The leaves themselves are in husks.js
const HUSKS = {
  reach: 2.2, adds: true,
  splat: splatFrag(PUFF + /* glsl */ `
    // chaff: short straight bits lying every way
    float bit = 0.0, hue = 0.0;
    for (int k = 0; k < 2; k++) {
      float cell = (k == 0 ? 0.026 : 0.011) / max(vR, 0.012); vec2 g = q / cell, i0 = floor(g);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 id = i0 + vec2(x, y); float ha = hash(id + s * 3.1), hb = hash(id.yx + s * 5.7 + 11.0); vec2 at = id + 0.5 + (vec2(ha, hb) - 0.5) * 0.8;
        if (hash(id * 1.7 + s) > 0.24 * smoothstep(2.1, 0.5, length(at * cell))) continue;
        float w = ha * 6.2831853; vec2 e = g - at; e = vec2(dot(e, vec2(cos(w), sin(w))), dot(e, vec2(-sin(w), cos(w))));
        float c = smoothstep(0.10, 0.0, abs(e.x) - 0.10 - 0.36 * hb) * smoothstep(0.06, 0.0, abs(e.y + e.x * e.x * 0.5) - 0.03 - 0.05 * ha); if (c > bit) { bit = c; hue = hb; }
      }
    }
    if (max(t, bit) < 0.004) discard;
    gl_FragColor = vec4(t * 0.35, hue * bit * 2.4, bit * 2.4, 0.0);`),
  step: /* glsl */ `${STEP_PARS}
  void main() {
    vec4 s = texture2D(uState, vUv); ${film(0.42, 0.4)}
    if (uDt > 0.0) { float c = texture2D(uCover, vUv).r, h = hash(floor(metres(vUv) / 0.012)); if (h > c * 3.0 + 0.12) s.b *= exp(-uDt * 1.5); }          // blown off bit by bit
    ${wiped(dustWiped('husks') + ' s.b = was.b * step(0.80, pass) * 0.8; if (s.b < 0.02) s.b = s.g = 0.0;', { bank: 0.5, tip: 0.7, load: 'b' })}
    gl_FragColor = clamp(s, 0.0, 1.0);
  }`,
  look: look({
    pars: 'uniform vec3 uDirt;',
    surface: /* glsl */ `
  float edge = smoothstep(0.12, 0.0, min(min(vGlass.x, 1.0 - vGlass.x) * 1.6, min(vGlass.y, 1.0 - vGlass.y)));
  float thick = st.r * (0.70 + 0.5 * g1.r + 0.5 * (g3.a - 0.3)) * (1.0 + 0.5 * edge) + edge * 0.04, wet = 0.0, bits = smoothstep(0.30, 0.62, st.b + (g3.g - 0.5) * 0.25);
  float dusty = 1.0 - exp(-max(thick, 0.0) * 2.0), mudA = max(dusty, bits * 0.95);
  vec2 slope = ${SLOPE('b')}, tilt = slope * 0.8 * bits;
  vec3 straw = mix(vec3(0.60, 0.44, 0.17), vec3(0.34, 0.20, 0.07), smoothstep(0.35, 0.9, st.g / max(st.b, 0.05)));
  diffuseColor.rgb = mix(uDirt, straw, bits); roughnessFactor = 0.95;`,
    body: /* glsl */ `
  float glare = 0.08 + 0.45 * pow(toSun, 3.0) + 1.2 * pow(toSun, 14.0) + 3.0 * pow(toSun, 90.0);
  vec3 mud = reflectedLight.directDiffuse * 0.6 + reflectedLight.indirectDiffuse * 0.4 + diffuseColor.rgb * (skyOut * mix(1.1, 0.65, bits) + sunR * (0.45 * onOut + 0.2) + uFill * 0.4) + sunR * mix(uDirt, vec3(1.0, 0.93, 0.75), 0.4) * glare * (1.0 - 0.8 * bits);
`,
  }),
};

// ---------------------------------------------------------------- rain. The big drops are in drops.js, they are drawn into R and G of the state every frame
/** Largest drop, m: a drop of radius r is r / DROP_MAX high in the middle, and then its slope tells where on it you are. */
export const DROP_MAX = 0.016;
const RAIN = {
  reach: 1.8,
  splat: splatFrag(PUFF + ' t = min(1.0, t * 1.5); if (t < 0.004) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, t);'),
  step: /* glsl */ `${STEP_PARS}
  void main() {
    vec4 s = texture2D(uState, vUv); s.r = 0.0;
    float pace = 60.0 + 260.0 * vnoise(vUv.x * 21.0), k = floor(uClock.y * pace) - floor(uClock.x * pace);
    float a = texture2D(uState, vUv + vec2(0.0, k * uTexel.y)).a * (vUv.y + k * uTexel.y < 1.0 ? 1.0 : 0.0);
    s.a = max(0.0, a * exp(-uDt * 1.1) - uDt * 0.16);
    s.g *= exp(-uDt / 2.5);
    s.b += clamp(texture2D(uCover, vUv).r - s.b, -uDt * 0.9, uDt * 0.6);
    ${wiped('s.g = 0.0; s.b *= 0.06; s.a = max(s.a * 0.12, 0.10 + 0.22 * hair * nick + 0.10 * skip);')}
    gl_FragColor = clamp(s, 0.0, 1.0);
  }`,
  dropVert: /* glsl */ `
  attribute vec4 aDrop; attribute vec2 aWay; varying vec2 q; varying float vR; varying float vTail;       // x, y, radius (m), tail / which way it runs
  ${GLASS}
  void main() {
    q = position.xy; vR = aDrop.z; vTail = aDrop.w; vec2 p = vec2(q.x * 1.15, q.y > 0.0 ? q.y * 1.15 : q.y * (1.15 + aDrop.w)); q = p;      // the tail is on the side it came from
    vec2 at = aDrop.xy + (p.x * vec2(aWay.y, -aWay.x) + p.y * aWay) * aDrop.z; gl_Position = vec4(fromMetres(at) * 2.0 - 1.0, 0.0, 1.0);
  }`,
  dropFrag: /* glsl */ `
  varying vec2 q; varying float vR; varying float vTail;
  void main() { vec2 e = q; if (e.y < 0.0) { e.x *= 1.0 + 0.5 * vTail * min(1.0, -e.y); e.y /= 1.0 + vTail; } float h = 1.0 - dot(e, e); if (h < 0.0) discard; gl_FragColor = vec4(h * vR / ${f(DROP_MAX)}, smoothstep(0.0, 0.25, h), 0.0, 0.0); }`,
  /** the last frame, made small: what the drops show */
  shrink: /* glsl */ `
  varying vec2 vUv; uniform sampler2D uFrame; uniform vec2 uStep;
  void main() { vec3 c = vec3(0.0); for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) c += texture2D(uFrame, vUv + (vec2(x, y) - 1.0) * uStep).rgb; gl_FragColor = vec4(c / 9.0, 1.0); }`,
  look: look({
    pars: /* glsl */ `
  uniform sampler2D uOutside; uniform vec2 uScreen;
  // small drops that just sit there: in each cell none or one, more of them the more it has rained. xy: where on the drop, -1..1
  vec3 bead(vec2 p, float cell, float have, float n) {
    p /= cell; vec2 i = floor(p); float h = hash(i + n), g = hash(i.yx * 1.7 + n + 9.0), k = hash(i * 2.3 + n + 4.0), size = (have - h) * 4.0; if (size <= 0.0) return vec3(0.0);
    float r = (0.15 + 0.29 * g) * min(1.0, size); vec2 e = (p - i - 0.5 - (vec2(k, fract(k * 7.31)) - 0.5) * (1.0 - 2.0 * r)) / r;
    return vec3(e, smoothstep(1.0, 0.8, length(e)));
  }
  vec3 seen(vec2 at) { return texture2D(uOutside, clamp(at, 0.01, 0.99)).rgb; }`,
    surface: /* glsl */ `
  vec2 slope = ${SLOPE('r')}, e = -slope / max(vec2(halfWidth(vGlass.y) * 2.0 * uTexel.x, GLASS_L * uTexel.y) * 2.0, 1e-5) * ${f(DROP_MAX / 2)};
  float sheet = smoothstep(0.03, 0.42, st.a), drop = smoothstep(0.03, 0.12, st.r), have = st.b * (1.0 - 0.92 * st.g) * (1.0 - sheet);
  if (drop < 0.5) { vec3 b = bead(gm + 0.003 * vnoise(gm * 90.0), 0.0190, have * 1.5, 1.0); if (b.z <= 0.0) b = bead(gm, 0.0115, have * 1.9, 40.0); if (b.z <= 0.0) b = bead(gm + 0.0021, 0.0070, have * 1.7, 80.0); if (b.z > drop) { e = b.xy; drop = b.z; } }
  if (length(e) > 1.0) e = normalize(e);
  float thick = 0.0, wet = 1.0, mudA = 0.0; vec2 tilt = -e * 0.5 * drop;
  st.a = 0.85;                                                                  // rain washes: only the corners keep their dust
  diffuseColor.rgb = vec3(0.02); roughnessFactor = 0.12;`,
    body: 'vec3 mud = vec3(0.0);',
    out: LOOK_OUT + /* glsl */ `
  { // every drop is a lens that turns the world upside down. The world is what the last frame showed, small and blurred
    vec2 here = gl_FragCoord.xy / uScreen, flow = vec2(vnoise(vec2(gm.x * 70.0, gm.y * 7.0 + st.a)), vnoise(vec2(gm.x * 30.0 + 9.0, gm.y * 16.0))) - 0.5;
    float rim = dot(e, e), veil = clamp(0.30 * st.b + 0.12 * texture2D(uState, vGlass).g, 0.0, 0.5) * (1.0 - drop);
    vec3 blur = seen(here); gl_FragColor.rgb = mix(gl_FragColor.rgb, blur, veil); gl_FragColor.a = mix(gl_FragColor.a, 1.0, veil);
    if (sheet > 0.0) { vec3 c = seen(here + flow * vec2(0.09, 0.20) * (0.2 + 0.8 * sheet)) * (0.86 + 0.5 * flow.x) + 0.04 * sheet * seen(vec2(0.5, 0.8)); gl_FragColor.rgb = mix(gl_FragColor.rgb, c, sheet * 0.95); gl_FragColor.a = mix(gl_FragColor.a, 1.0, sheet * 0.95); }
    if (drop > 0.0) { vec3 c = seen(here - e * vec2(0.11, 0.16)) * (1.12 - 0.72 * smoothstep(0.45, 1.0, rim)) + reflectedLight.directSpecular * 0.35; gl_FragColor.rgb = mix(gl_FragColor.rgb, c, drop); gl_FragColor.a = mix(gl_FragColor.a, 1.0, drop); }
  }`,
  }),
};

export const MUCK = { snow: SNOW, dust: DUST, gulls: GULLS, husks: HUSKS, rain: RAIN };
/** Nothing on it, and nothing to remember. */
export const EMPTY_FRAG = 'void main() { gl_FragColor = vec4(0.0); }';
