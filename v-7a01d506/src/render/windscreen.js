// The windscreen: dust, mud, wiper marks, chips and cracks, drawn as one curved pane.
//
// All the mud lives in a small texture on the graphics card (see cockpit/mud.js). When nothing is moving on the glass,
// nothing is computed; when it is, one or two passes over that texture per frame.
//
// Other countries throw other things (Place.glass): snow, dust, gulls, rain, husks. Each has programs of its own in cockpit/muck.js,
// and only those of one kind are ever compiled. Unlike mud they also do things nobody announces: snow melts, rain falls, leaves
// blow away. The simulation tells by its coarse grid alone, so the picture keeps an eye on that.
import * as THREE from '../../vendor/three.module.js';
import { screenPoint, WIPER_SWEEP } from '../core/layout.js';
import { Rng, clamp01 } from '../core/math.js';
import { detailTextures } from './cockpit/detail.js';
import { light } from './cockpit/material.js';
import { GLASS_N, GLASS_BOW, GLASS_L, GLASS_W0, GLASS_W1 } from './cockpit/wipers.js';
import { QUAD_VERT, SPLAT_VERT, SPLAT_FRAG, STEP_FRAG, START_FRAG, LOOK_PARS, LOOK_CATCH, LOOK_SURFACE, LOOK_NORMAL, LOOK_FINISH, LOOK_OUT } from './cockpit/mud.js';
import { MUCK, EMPTY_FRAG } from './cockpit/muck.js';
import { createDrops, createLookback } from './cockpit/drops.js';
import { createHusks } from './cockpit/husks.js';

/** The simulation measures blobs against a glass this wide (see cabin.js). */
const WIDTH = 1.24;
const MAX_BLOBS = 96, SPREAD_TIME = 0.075, FLOW_STEP = 1 / 60;
/** Seconds after the last hit during which mud can still run or dry. */
const SETTLE = 22;
/** The same for the others, and how often a picture of slow things needs painting. s */
const PACE = { snow: { settle: 9, every: 1 / 15 }, dust: { settle: 4, every: 0.1 }, gulls: { settle: 25, every: 1 / 15 }, husks: { settle: 6, every: 0.1 }, rain: { settle: 6, every: 0 } };
/** Flakes a second that land in full view, for a Place.weather of 1. */
const FLAKES = 2500;
/** Colour of dry dust on the glass, linear, unless the place says what its dust in the air looks like (PlaceView.fx.dust). */
const DIRT = { dust: [0.55, 0.41, 0.26], husks: [0.52, 0.41, 0.19] };

/**
 * Cracks as a drawing: red = line, green = red * moment it appears (0..1), blue = stone chips that were always there.
 * Dividing green by red gives the birth time back even on soft line edges.
 */
function crackTexture() {
  const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')), r = new Rng(77), mx = W / WIDTH, my = H / GLASS_L;       // px per metre
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighten'; g.lineCap = 'round';
  const seg = (x0, y0, x1, y1, w, t, k = 1) => { g.strokeStyle = `rgb(${255 * k},${255 * k * Math.min(0.99, t)},0)`; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  /** One crack wandering away from (x, y) metres-from-top-left; returns its corner points. */
  const crack = (x, y, a, len, t0, t1, w, forks) => {
    const pts = [[x, y, t0]]; let d = 0, bend = r.range(-1, 1);
    while (d < len) {
      const step = r.range(0.007, 0.024), k = d / len; a += r.gauss() * 0.13 + bend * 0.018; if (r.chance(0.05)) bend = r.range(-1.6, 1.6);
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step, t = t0 + (t1 - t0) * k; d += step;
      seg(x * mx, y * my, nx * mx, ny * my, w * (1 - 0.55 * k), t, 1 - 0.3 * k); x = nx; y = ny; pts.push([x, y, t]);
      if (x < -0.02 || y < -0.02 || x > WIDTH + 0.02 || y > GLASS_L + 0.02) break;
      if (forks > 0 && r.chance(0.07)) { forks--; crack(x, y, a + r.range(0.35, 0.8) * (r.chance(0.5) ? 1 : -1), (len - d) * r.range(0.3, 0.7), t, t1, w * 0.7, 0); }
    }
    return pts;
  };
  // where heads, branches and stones hit, and when
  for (const [u, v, t0, size, n] of [[0.8, 0.34, 0.02, 0.4, 11], [0.1, 0.3, 0.24, 0.42, 11], [0.55, 0.72, 0.44, 0.5, 12], [0.33, 0.47, 0.66, 0.8, 19]]) {
    const x = u * WIDTH, y = (1 - v) * GLASS_L, rays = [], a0 = r.range(0, 6);
    for (let i = 0; i < n; i++) rays.push(crack(x, y, a0 + (i / n) * Math.PI * 2 + r.range(-0.2, 0.2), size * r.range(0.35, 1.1), t0, Math.min(0.98, t0 + 0.34), r.range(2.2, 4.2), 3));
    // rings joining the rays: a web
    for (let q = 1; q < 8; q++) for (let i = 0; i < n; i++) { const A = rays[i][q * 2], B = rays[(i + 1) % n][q * 2]; if (A && B && r.chance(0.92 - q * 0.085)) { const mxp = (A[0] + B[0]) / 2 + (x - (A[0] + B[0]) / 2) * 0.1, myp = (A[1] + B[1]) / 2 + (y - (A[1] + B[1]) / 2) * 0.1, t = Math.max(A[2], B[2]) + 0.03; seg(A[0] * mx, A[1] * my, mxp * mx, myp * my, 1.5, t, 0.85); seg(mxp * mx, myp * my, B[0] * mx, B[1] * my, 1.5, t, 0.85); } }
    // crushed glass in the middle
    for (let i = 0; i < 150; i++) { const a = r.range(0, 7), d = r.next() ** 1.7 * 0.024, l = r.range(0.0015, 0.006); seg((x + Math.cos(a) * d) * mx, (y + Math.sin(a) * d) * my, (x + Math.cos(a) * d + Math.cos(a + r.range(-1, 1)) * l) * mx, (y + Math.sin(a) * d + Math.sin(a + r.range(-1, 1)) * l) * my, r.range(0.8, 2.4), t0, r.range(0.4, 0.95)); }
  }
  // stone chips from years of gravel
  for (let i = 0; i < 17; i++) {
    const x = r.range(0.03, 0.97) * W, y = r.range(0.1, 0.96) * H, q = r.range(1.6, 4.2); g.fillStyle = 'rgb(0,0,235)'; g.beginPath(); g.ellipse(x, y, q, q * r.range(0.6, 1), r.range(0, 3), 0, 7); g.fill();
    g.strokeStyle = 'rgb(0,0,120)'; g.lineWidth = 1; for (let j = 0; j < 4; j++) { const a = r.range(0, 7), l = q + r.range(2, 9); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

/** Where somebody has touched the inside of a dusty screen, and what somebody else has written on the outside of it. */
function marksTexture() {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')), r = new Rng(31); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round';
  const grey = (k) => `rgba(255,255,255,${k})`;
  /** a finger pulled along: it wipes cleanest where it started, and pushes a little ridge to both sides */
  const pull = (x, y, a, len, w, bend) => { for (let d = 0; d < len; d += 1.5) { const k = d / len; a += bend * 0.01 + r.gauss() * 0.004; x += Math.cos(a) * 1.5; y += Math.sin(a) * 1.5; g.fillStyle = grey(0.20 * (1 - 0.75 * k)); g.beginPath(); g.ellipse(x, y, w, w * 0.8, a, 0, 7); g.fill(); } };
  for (const [x, y, a, len, bend] of [[395, 300, -0.35, 150, 0.5], [640, 180, 2.7, 110, -0.6]]) for (let i = 0; i < 4; i++) pull(x - Math.sin(a) * i * 19 + r.range(-4, 4), y + Math.cos(a) * i * 19, a + (i - 1.5) * 0.05, len * r.range(0.75, 1.1), 7.5, bend);
  // finger tips, with their lines
  for (let i = 0; i < 13; i++) {
    const x = r.range(60, W - 60), y = r.range(60, H - 40), a = r.range(-0.7, 0.7); g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 8, 11, 0, 0, 7); g.clip();
    g.strokeStyle = grey(0.7); g.lineWidth = 0.9; for (let k = 1; k < 9; k++) { g.beginPath(); g.ellipse(r.range(-0.4, 0.4), 3, k * 1.3, k * 1.7, 0, 0, 7); g.stroke(); } g.restore();
  }
  // written with a finger, from outside: mirrored for whoever sits in the car
  g.save(); g.translate(905, 62); g.rotate(0.07); g.scale(-1, 1); g.strokeStyle = grey(0.85); g.lineWidth = 7;
  const LETTERS = { W: [[0, 0, 0.2, 1, 0.45, 0.35, 0.7, 1, 0.9, 0]], A: [[0, 1, 0.35, 0, 0.7, 1], [0.12, 0.65, 0.58, 0.65]], S: [[0.62, 0.1, 0.3, 0, 0.05, 0.22, 0.32, 0.48, 0.62, 0.72, 0.35, 1, 0, 0.88]], H: [[0, 0, 0, 1], [0.6, 0, 0.6, 1], [0, 0.52, 0.6, 0.48]], M: [[0, 1, 0.1, 0, 0.42, 0.6, 0.74, 0, 0.85, 1]], E: [[0.55, 0, 0, 0.02, 0, 1, 0.58, 0.97], [0, 0.5, 0.45, 0.48]] };
  for (const [word, x0, y0] of /** @type {[string, number, number][]} */ ([['WASH', 0, 0], ['ME', 48, 56]])) { let x = x0; for (const ch of word) { for (const s of LETTERS[ch]) { g.beginPath(); for (let i = 0; i < s.length; i += 2) g.lineTo(x + s[i] * 38 + r.range(-1.5, 1.5), y0 + s[i + 1] * 40 + r.range(-1.5, 1.5)); g.stroke(); } x += 41; } }
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

/** The pane: follows screenPoint(), seen from inside. */
function pane() {
  const nu = 36, nv = 14, pos = [], nor = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, p = screenPoint(u, v), half = GLASS_W0 + (GLASS_W1 - GLASS_W0) * v, nx = ((2 * GLASS_BOW * (u * 2 - 1)) / half) * 0.61, l = Math.hypot(nx, 1);
    pos.push(p.x, p.y, p.z); nor.push(-nx / l, -GLASS_N[1] / l, -GLASS_N[2] / l); uv.push(u, v);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

/**
 * @param {import('../types').RenderCtx} ctx  scene must be the CABIN scene
 * @returns {import('../types').RenderModule & { mesh: any }}
 */
export function createWindscreen(ctx) {
  const kind = MUCK[ctx.stage?.place?.glass] ? ctx.stage.place.glass : 'mud', own = MUCK[kind], pace = PACE[kind];
  const { renderer } = ctx, level = ctx.quality ? ctx.quality.level : 'high', SW = (level === 'low' ? 768 : level === 'medium' ? 1024 : 1280) * (kind === 'rain' ? 0.75 : 1), SH = SW / 2;     // rain is painted anew for every frame
  const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const target = () => new THREE.WebGLRenderTarget(SW, SH, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
  let now = target(), next = target();
  const texel = new THREE.Vector2(1 / SW, 1 / SH), cam = new THREE.Camera();

  // --- painting programs ---
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const cover = new THREE.DataTexture(new Uint8Array(32 * 14), 32, 14, THREE.RedFormat); cover.minFilter = cover.magFilter = THREE.LinearFilter; cover.unpackAlignment = 1; cover.needsUpdate = true;
  const pass = (frag, uniforms = {}) => { const m = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending }), mesh = new THREE.Mesh(tri, m), s = new THREE.Scene(); mesh.frustumCulled = false; s.add(mesh); return { scene: s, u: uniforms, m }; };
  const step = pass(own ? own.step : STEP_FRAG, { uDt: { value: 0 }, uClock: { value: new THREE.Vector2() }, uState: { value: null }, uCover: { value: cover }, uTexel: { value: texel }, uFlow: { value: 0 }, uDry: { value: 1 }, uAge: { value: 1 }, uWipe: { value: new THREE.Vector3() }, uPass: { value: 1 } });
  const start = pass(kind === 'gulls' || kind === 'rain' ? EMPTY_FRAG : START_FRAG);
  const blobs = (() => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOBS * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOBS * 2), 2); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aBlob', a); g.setAttribute('aMore', b);
    // keep whichever is thicker: overlapping blobs merge instead of piling up for ever
    const m = new THREE.ShaderMaterial({ vertexShader: own ? SPLAT_VERT.replace('* 2.7', `* ${own.reach.toFixed(2)}`) : SPLAT_VERT, fragmentShader: own ? own.splat : SPLAT_FRAG, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    // clouds of dust do add up, but never to more than full
    if (own?.adds) { m.blendEquation = THREE.AddEquation; m.blendDst = THREE.OneMinusSrcColorFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
    const mesh = new THREE.Mesh(g, m), s = new THREE.Scene(); mesh.frustumCulled = false; s.add(mesh); return { scene: s, g, a, b, m };
  })();
  /** Runs painting work without disturbing whatever the game was rendering to. */
  const paint = (fn) => { const rt = renderer.getRenderTarget(), auto = renderer.autoClear, face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(); renderer.autoClear = false; fn(); renderer.setRenderTarget(rt, face, mip); renderer.autoClear = auto; };
  const draw = (scene, rt) => { renderer.setRenderTarget(rt); renderer.render(scene, cam); };

  // --- the pane ---
  const uniforms = { uState: { value: now.texture }, uGrime: { value: detailTextures().grime }, uCracks: { value: crackTexture() }, uTexel: { value: texel }, uCrack: { value: 0 }, uSunMatrix: { value: new THREE.Matrix4() }, uRoom: light.uRoom, uFill: light.uFill };
  const drops = kind === 'rain' ? createDrops(level === 'low' ? 200 : 380) : null, back = drops && createLookback(renderer, tri), leaves = kind === 'husks' ? createHusks(ctx, light) : null;
  if (back) Object.assign(uniforms, { uOutside: { value: back.texture }, uScreen: { value: back.size } });
  if (DIRT[kind]) Object.assign(uniforms, { uDirt: { value: new THREE.Color(...(ctx.view?.fx?.dust || DIRT[kind])) } });
  if (kind === 'dust') Object.assign(uniforms, { uMarks: { value: marksTexture() } });
  const look = own?.look || { pars: LOOK_PARS, surface: LOOK_SURFACE, normal: LOOK_NORMAL, finish: LOOK_FINISH, out: LOOK_OUT };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false });
  mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGlass; varying vec3 vBody;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvGlass = uv; vBody = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + look.pars)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>' + LOOK_CATCH)
      .replace('#include <metalnessmap_fragment>', look.surface)
      .replace('#include <normal_fragment_maps>', look.normal)
      .replace('#include <opaque_fragment>', look.finish)
      .replace('#include <premultiplied_alpha_fragment>', look.out);
  };
  mat.customProgramCacheKey = () => 'windscreen ' + kind;
  const mesh = new THREE.Mesh(pane(), mat); mesh.name = 'windscreen'; mesh.receiveShadow = true; mesh.renderOrder = 5; ctx.scene.add(mesh);
  if (back) mesh.onBeforeRender = () => back.catch();

  // compile the painting programs now, not on the first splash: draw one blob far off the glass and one idle step
  paint(() => { blobs.a.setXYZW(0, -9, -9, 0.01, 1); blobs.b.setXY(0, 1, 1); blobs.g.instanceCount = 1; draw(blobs.scene, now); step.u.uState.value = now.texture; draw(step.scene, next); draw(start.scene, now); if (drops) draw(drops.scene, next); });

  // --- state ---
  /** @type {{ s: import('../types').Splat, age: number, shown: number }[]} */
  let fresh = [];
  let angle = 0, phase = 0, strokes = 1, wayLast = 1, flow = 0, stride = 0, quiet = 1e9, dryWait = 0, needStart = true, sun = null;
  let clock = 0, slow = 0;
  const dice = new Rng(5);

  /** Returns whether the simulation has changed anything since the last time. */
  function sendCover(run) {
    const m = run.cabin.mud, d = /** @type {Uint8Array} */ (cover.image.data); if (m.nu * m.nv !== d.length) return false;
    let news = false;
    for (let i = 0; i < d.length; i++) { const x = (m.grid[i] * 255) | 0; if (d[i] !== x) { d[i] = x; news = true; } }
    if (news) cover.needsUpdate = true;
    return news;
  }
  /** One pass over everything that is not mud: dt seconds of melting and running, and the way the blades went, if they did. */
  function age(dt, from = 0, to = 0) {
    const u = step.u, way = Math.sign(to - from); if (way && way !== wayLast) { strokes++; wayLast = way; }
    u.uState.value = now.texture; u.uDt.value = dt; u.uClock.value.set(clock, clock + dt); u.uWipe.value.set(from, to, way); u.uPass.value = strokes; clock = (clock + dt) % 600;
    draw(step.scene, next); const t = now; now = next; next = t;
  }
  /** Snow, dust, gulls, rain and husks. */
  function others(dt, run, legs) {
    const { grid } = run.cabin.mud, { speed } = run.car;
    // single flakes, far too small for the grid: they land, and are gone in a second
    if (kind === 'snow' && run.phase === 'running' && run.options.mud && dice.chance(dt * FLAKES * (run.stage.place.weather || 0))) fresh.push({ s: { u: dice.next(), v: dice.next(), r: dice.range(0.004, 0.011), a: dice.range(0.6, 1), seed: dice.int(65536) }, age: 0, shown: 0 });
    if (sendCover(run) || legs.length) quiet = 0; else quiet += dt;
    slow += dt; leaves?.move(dt, grid, speed, legs, strokes);
    if (quiet > pace.settle && !fresh.length) { slow = 0; return; }
    if (!fresh.length && !legs.length && (slow < pace.every || dt === 0)) return;
    drops?.move(dt, grid, speed, legs);
    paint(() => {
      let n = 0;
      for (const b of fresh) {
        if (n >= MAX_BLOBS) break;
        b.age += dt; const k = Math.min(1, own.adds ? b.age / 0.2 : 0.35 + 0.65 * Math.sqrt(b.age / SPREAD_TIME));
        // what adds up arrives in portions; what lies on top of itself just grows
        blobs.a.setXYZW(n, b.s.u, b.s.v, b.s.r * WIDTH, own.adds ? 1 - Math.pow(1 - Math.min(0.95, b.s.a), k - b.shown) : b.s.a); blobs.b.setXY(n, (b.s.seed % 997) * 0.731, own.adds ? 1 : k); n++; b.shown = k;
      }
      if (n) { blobs.g.instanceCount = n; blobs.a.needsUpdate = blobs.b.needsUpdate = true; draw(blobs.scene, now); fresh = fresh.filter((b) => b.shown < 1); }
      const due = slow >= pace.every ? Math.min(slow, 0.2) : 0; if (due) slow = 0;
      if (legs.length) legs.forEach(([a, b], i) => age(i ? 0 : due, a, b)); else if (due) age(due);
      if (drops) { draw(drops.scene, now); back.shrink(draw); }
    });
  }
  /** One pass of running / drying / wiping. */
  function advance(flowAmount, dry, age, from, to, way) {
    const u = step.u; u.uState.value = now.texture; u.uFlow.value = flowAmount; u.uDry.value = dry; u.uAge.value = age; u.uWipe.value.set(from, to, way); u.uPass.value = strokes;
    draw(step.scene, next); const t = now; now = next; next = t;
  }

  return {
    mesh,
    /** @param {number} dt @param {import('../types').Run} run @param {import('../types').ViewState} view */
    update(dt, run, view) {
      void view; dt = Math.min(dt, 0.1);
      const w = run.cabin.wiper; uniforms.uCrack.value = clamp01(run.cabin.crack);
      if (!sun) ctx.scene.traverse((o) => { if (!sun && o.isDirectionalLight) sun = o; });
      if (sun && sun.shadow) uniforms.uSunMatrix.value = sun.shadow.matrix;
      if (needStart) { needStart = false; paint(() => draw(start.scene, now)); angle = w.angle; phase = w.phase; }

      // where the blades went since the last frame; if they turned back in between, they still reached the end
      let to = w.angle, moved = Math.abs(to - angle) > 1e-4; const legs = [];
      if (moved) {
        const turnedTop = phase < 0.5 && w.phase >= 0.5, turnedLow = phase > 0.5 && w.phase < phase && w.phase < 0.5;
        if (turnedTop && angle < WIPER_SWEEP) { legs.push([angle, WIPER_SWEEP]); angle = WIPER_SWEEP; } else if (turnedLow && angle > 0) { legs.push([angle, 0]); angle = 0; }
        if (Math.abs(to - angle) > 1e-5) legs.push([angle, to]);
      }
      phase = w.phase; angle = to;

      if (own) { others(dt, run, legs); uniforms.uState.value = now.texture; return; }
      quiet += dt; dryWait += dt; flow = Math.min(flow + dt, FLOW_STEP * 3);
      const live = quiet < SETTLE;
      if (!fresh.length && !legs.length && !live) { uniforms.uState.value = now.texture; flow = 0; return; }
      if (legs.length) sendCover(run);
      paint(() => {
        if (fresh.length) {
          // blobs spread for a few frames, which is what makes them arrive with a slap
          let n = 0;
          for (const b of fresh) { if (n >= MAX_BLOBS) break; b.age += dt; const k = Math.min(1, 0.35 + 0.65 * Math.sqrt(b.age / SPREAD_TIME)); blobs.a.setXYZW(n, b.s.u, b.s.v, b.s.r * WIDTH, b.s.a); blobs.b.setXY(n, (b.s.seed % 997) * 0.731, k); n++; b.shown = k; }
          blobs.g.instanceCount = n; blobs.a.needsUpdate = blobs.b.needsUpdate = true; draw(blobs.scene, now); fresh = fresh.filter((b) => b.shown < 1);
        }
        for (const [a, b] of legs) { const way = Math.sign(b - a); if (way !== wayLast) { strokes++; wayLast = way; } advance(0, 1, 1, a, b, way); }
        // slow things happen in fixed steps so that they look the same at any frame rate
        let dry = 1, age = 1; if (dryWait > 0.12) { dry = Math.exp(-dryWait / 13); age = Math.exp(-dryWait / 60); dryWait = 0; }
        while (live && flow >= FLOW_STEP) { flow -= FLOW_STEP; stride = (stride % 3) + 1; advance(stride, dry, age, 0, 0, 0); dry = age = 1; }
      });
      uniforms.uState.value = now.texture;
    },
    /** @param {import('../types').GameEvent[]} events */
    onEvents(events) {
      for (const e of events) if (e.type === 'splash') { for (const s of e.splats) fresh.push({ s, age: 0, shown: 0 }); quiet = 0; leaves?.land(e.splats); if (e.amount > 0.3) drops?.flush(); }
    },
    reset() { fresh = []; quiet = 1e9; flow = 0; needStart = true; drops?.clear(); leaves?.clear(); },
    dispose() { drops?.dispose(); back?.dispose(); leaves?.dispose(); uniforms.uMarks?.value.dispose(); ctx.scene.remove(mesh); mesh.geometry.dispose(); mat.dispose(); now.dispose(); next.dispose(); tri.dispose(); blobs.g.dispose(); step.m.dispose(); start.m.dispose(); blobs.m.dispose(); uniforms.uCracks.value.dispose(); cover.dispose(); },
  };
}
