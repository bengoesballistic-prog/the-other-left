// Dry maize leaves and straw on the outside of the windscreen: real little sheets, stuck by one end and flapping at the other.
//
// They come with the splashes (the seed of a blob says what it is, so a friend sees the same leaf), the blades push them along,
// and one by one they let go where the grid of the simulation says that the wind has cleared the glass.
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp, clamp01 } from '../../core/math.js';
import { CABIN, WIPER_SWEEP } from '../../core/layout.js';
import { NU, NV } from '../../core/glass.js';
import { GLASS_L, GLASS_W0, GLASS_W1, GLASS_N, GLASS_BOW, PIVOTS, BLADE_FROM } from './wipers.js';
import { LOOK_CATCH } from './mud.js';

const MOST = 120, WIDTH = 1.24, half = (y) => GLASS_W0 + (GLASS_W1 - GLASS_W0) * (y / GLASS_L);
const f = (x) => x.toFixed(5);

/** A strip from the stuck end (x = 0) to the loose one (x = 1), y across it. */
function strip() {
  const n = 9, pos = [], idx = [];
  for (let i = 0; i <= n; i++) for (const y of [-1, 0, 1]) pos.push(i / n, y, 0);
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const a = i * 3 + k; idx.push(a, a + 3, a + 4, a, a + 4, a + 1); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3)); g.setIndex(idx);
  return g;
}

const VERT = /* glsl */ `
  attribute vec4 aSpot; attribute vec4 aLeaf; attribute float aLoose; uniform float uTime; uniform float uWind; varying vec3 vLeaf; varying float vHue;
  vec3 onGlass(vec2 m, float h) {
    float v = m.y / ${f(GLASS_L)}, c = m.x / (${f(GLASS_W0)} + ${f(GLASS_W1 - GLASS_W0)} * v);
    return vec3(m.x, ${f(CABIN.screenBaseY)} + ${f((CABIN.screenTopY - CABIN.screenBaseY) / GLASS_L)} * m.y + ${f(GLASS_N[1])} * h, ${f(CABIN.screenBaseZ)} + ${f((CABIN.screenTopZ - CABIN.screenBaseZ) / GLASS_L)} * m.y + ${f(GLASS_BOW)} * c * c + ${f(GLASS_N[2])} * h);
  }
  // aSpot: x, y on the glass (m), direction, length. aLeaf: half width (m), curl, own time, hue. aLoose: 0 stuck .. 1 gone
  vec3 leafAt(vec2 p) {
    float t = p.x, w = aLeaf.x * (aLeaf.x < 0.003 ? 1.0 : pow(max(sin(3.1416 * clamp(t * 0.93 + 0.07, 0.0, 1.0)), 0.0), 0.6)), own = aLeaf.z * 6.2832;
    float flap = uWind * t * t * (0.55 + 0.45 * sin(uTime * (17.0 + 9.0 * aLeaf.z) + own - t * 5.0)) * (0.5 + 0.5 * sin(uTime * 2.3 + own * 3.0));
    float bow = aLeaf.y * t * t * 0.45, side = p.y * w; vec2 along = vec2(cos(aSpot.z + bow), sin(aSpot.z + bow));
    vec2 m = aSpot.xy + along * t * aSpot.w * (1.0 - 0.25 * flap) + vec2(-along.y, along.x) * side;
    m.x += 0.015 * uWind * t * sin(uTime * 11.0 + own); 
    // a trough along the middle, a curl at the end, and off the glass altogether when the wind has it
    float h = 0.0035 + w * 0.42 * p.y * p.y * (0.4 + t) + aSpot.w * (0.05 * t * t * abs(aLeaf.y) + 0.30 * flap * t) + aLoose * (0.10 + 0.5 * t);
    return onGlass(m, h);
  }`;

export function createHusks(ctx, light) {
  const g = strip(), rng = new Rng(99), /** @type {any[]} */ list = [];
  const spot = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), leaf = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), loose = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1);
  for (const a of [spot, leaf, loose]) a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aSpot', spot); g.setAttribute('aLeaf', leaf); g.setAttribute('aLoose', loose); g.instanceCount = 0;
  const u = { uTime: { value: 0 }, uWind: { value: 0 }, uFill: light.uFill };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERT)
      .replace('#include <beginnormal_vertex>', `vec3 leafP = leafAt(position.xy), leafU = leafAt(position.xy + vec2(0.02, 0.0)) - leafP, leafV = leafAt(position.xy + vec2(0.0, 0.1)) - leafP;
        vec3 objectNormal = normalize(cross(leafU, leafV) + vec3(0.0, 1e-7, 0.0)); vLeaf = vec3(position.xy, aLeaf.x < 0.003 ? 1.0 : 0.0); vHue = aLeaf.w;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = leafP;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeaf; varying float vHue; uniform vec3 uFill; vec3 sunHere = vec3(0.0); vec3 sunDir = vec3(0.0, 0.0, 1.0);\nfloat h1(float n) { return fract(sin(n * 91.7) * 4375.5); } float n1(float x) { float i = floor(x), q = x - i; return mix(h1(i), h1(i + 1.0), q * q * (3.0 - 2.0 * q)); }')
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>' + LOOK_CATCH)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float vein = n1(vLeaf.y * 9.0 + vHue * 50.0) * 0.5 + n1(vLeaf.y * 23.0 + vHue * 90.0) * 0.5, blot = n1(vLeaf.x * 7.0 + vHue * 30.0) * n1(vLeaf.x * 3.0 + vLeaf.y * 2.0 + vHue * 70.0), rib = smoothstep(0.13, 0.05, abs(vLeaf.y));
          vec3 leaf = mix(vec3(0.60, 0.47, 0.24), vec3(0.36, 0.23, 0.11), vHue) * (0.72 + 0.5 * vein); leaf = mix(leaf, vec3(0.20, 0.11, 0.045), smoothstep(0.28, 0.6, blot)); leaf = mix(leaf, vec3(0.72, 0.60, 0.34), rib * 0.6);
          diffuseColor.rgb = mix(leaf, mix(vec3(0.70, 0.55, 0.24), vec3(0.52, 0.37, 0.14), vHue) * (0.8 + 0.3 * vein), vLeaf.z); }`)
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * sunHere * RECIPROCAL_PI * max(0.0, dot(-normal, sunDir)) * vec3(1.0, 0.85, 0.52) * mix(0.5, 0.25, vLeaf.z) + diffuseColor.rgb * uFill * 0.5;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'husks';
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'husks'; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.visible = false; ctx.scene.add(mesh);

  let slow = 0;
  const write = () => {
    list.forEach((p, i) => { spot.setXYZW(i, p.x, p.y, p.a, p.len); leaf.setXYZW(i, p.w, p.curl, p.own, p.hue); loose.setX(i, p.loose); });
    g.instanceCount = list.length; mesh.visible = list.length > 0; spot.needsUpdate = leaf.needsUpdate = loose.needsUpdate = true;
  };
  return {
    /** @param {import('../../types').Splat[]} splats */
    land(splats) {
      for (const s of splats) {
        const r = new Rng(s.seed + 1), y = clamp(s.v, 0.02, 0.98) * GLASS_L, straw = s.r < 0.03 || r.chance(0.25), n = straw ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const len = straw ? r.range(0.045, 0.13) : clamp(s.r * WIDTH * r.range(2.2, 3.8), 0.11, 0.32), a = r.range(0, 6.2832);
          list.push({ x: (s.u * 2 - 1) * half(y) - Math.cos(a) * len * 0.4 + (i ? r.range(-0.09, 0.09) : 0), y: clamp(y - Math.sin(a) * len * 0.4, 0.01, GLASS_L - 0.01), a, len, w: straw ? r.range(0.0011, 0.0022) : len * r.range(0.045, 0.085), curl: r.range(-1.2, 1.2) * (straw ? 0.3 : 1), own: r.next(), hue: r.next(), loose: 0 });
        }
      }
      if (list.length > MOST) list.splice(0, list.length - MOST);
      write();
    },
    /** @param {number} dt @param {Float32Array} grid @param {number} speed m/s @param {number[][]} legs @param {number} stroke */
    move(dt, grid, speed, legs, stroke) {
      if (!list.length) return;
      const wind = clamp01((Math.abs(speed) - 3) / 24); u.uTime.value += dt; u.uWind.value = wind;
      let moved = false;
      for (const [from, to] of legs) for (const p of list) for (const [i, b] of PIVOTS.entries()) {
        // a leaf is where its middle is
        const mx = p.x + Math.cos(p.a) * p.len * 0.4, my = p.y + Math.sin(p.a) * p.len * 0.4, dx = mx - b.x, dy = my - b.y, r = Math.hypot(dx, dy), w = Math.atan2(dy, dx), way = Math.sign(to - from), lead = way * 0.022 / r;
        if (p.loose || r < BLADE_FROM * 0.8 || r > b.r + 0.01 || (w - from - lead) * way < -0.02 || (w - to - lead) * way > 0) continue;
        if ((p.own * 7.13 + stroke * 0.619 + i * 0.37) % 1 < 0.2) continue;             // the rubber skips over some
        const q = to + lead, r2 = r + Math.abs(to - w) * 0.012;
        p.x += b.x + Math.cos(q) * r2 - mx; p.y += b.y + Math.sin(q) * r2 - my;
        // it ends up lying along the blade
        const turn = Math.sin(2 * (q - p.a)) / 2; p.a += clamp(turn, -0.2, 0.2); moved = true;
        if ((q < 0.07 && way < 0) || p.y < -0.03) p.loose = 2;                           // pushed over the lower edge
      }
      if (legs.some(([, to]) => to >= WIPER_SWEEP - 1e-3)) for (const p of list) p.x = clamp(p.x, -half(p.y) + 0.01, half(p.y) - 0.01);
      if ((slow += dt) > 0.15) {
        for (const p of list) {
          const c = clamp(Math.floor((p.y / GLASS_L) * NV), 0, NV - 1) * NU + clamp(Math.floor((p.x / half(p.y) * 0.5 + 0.5) * NU), 0, NU - 1);
          if (!p.loose && grid[c] < 0.32 && rng.chance(slow * (0.12 + 1.1 * wind) * (1 - grid[c]))) p.loose = 0.01;
          if (!p.loose && wind < 0.5) { p.y -= 0.0025 * slow; moved = true; }
        }
        slow = 0;
      }
      for (const p of list) if (p.loose) { p.loose += dt * (1.2 + 3 * wind); p.y += dt * (0.2 + 1.5 * wind) * p.loose; p.x += dt * p.x * wind; p.a += dt * 5 * (p.own - 0.5); moved = true; }
      if (!moved) return;
      for (let i = list.length; i--;) if (list[i].loose >= 1 || list[i].y < -0.05) list.splice(i, 1);
      write();
    },
    get any() { return list.length > 0; },
    clear() { list.length = 0; write(); },
    dispose() { ctx.scene.remove(mesh); g.dispose(); mat.dispose(); },
  };
}
