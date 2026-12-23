// Everything past the last planted tree: a painted wall of forest that closes the gaps between trunks,
// hazy ridges above it, and the sky with a little high cloud.
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp01, lerp } from '../../core/math.js';
import { LOOK, SUN_DIR, createSky } from '../look.js';
import { getRoadField } from './field.js';
import { getGround } from './ground.js';
import { fbm } from './noise.js';

const WALL_METRES = 96, WALL_TALL = 24;       // what one repeat of the painting covers
const RINGS = [{ at: 83, tall: 21, shift: 0 }, { at: 113, tall: 25, shift: 0.37 }];

/** Trees behind trees behind trees, each row paler. Alpha is only cut along the tree tops. */
function paintForest() {
  const W = 2048, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), rng = new Rng(4242), mx = W / WALL_METRES, my = H / WALL_TALL;
  const wrap = (x, half, draw) => { draw(x); if (x < half) draw(x + W); if (x > W - half) draw(x - W); };
  const rows = [
    // [how many, height range, trunk grey, crown colour, haze 0..1, where the ground is]
    [100, 15, 20, 0.62, 2.0], [80, 14, 19, 0.4, 1.2], [64, 12, 18.5, 0.16, 0.5], [44, 11, 18, 0, 0],
  ];
  const haze = [168, 163, 140];
  const mixc = (r, gr, b, k) => `rgb(${Math.round(lerp(r, haze[0], k))},${Math.round(lerp(gr, haze[1], k))},${Math.round(lerp(b, haze[2], k))})`;
  rows.forEach(([n, lo, hi, far, floor], row) => {
    // the space between crowns and floor: dim, with a glow of haze low down
    const grd = g.createLinearGradient(0, H - 9.5 * my, 0, H);
    grd.addColorStop(0, mixc(38, 42, 28, far * 0.8)); grd.addColorStop(0.55, mixc(74, 72, 52, Math.min(1, far * 0.8 + 0.1))); grd.addColorStop(1, mixc(66, 56, 38, far * 0.6));
    if (row < 3) { g.fillStyle = grd; g.fillRect(0, H - 9.5 * my, W, 9.5 * my); }
    for (let i = 0; i < n; i++) {
      const x = ((i + rng.range(0.05, 0.95)) / n) * W, tall = rng.range(lo, hi), base = H - floor * my * rng.range(0.6, 1.2), top = H - tall * my, pine = rng.chance(0.18), birch = !pine && rng.chance(0.12);
      const tw = rng.range(0.16, 0.34) * mx, tone = rng.range(0.8, 1.2);
      const trunk = birch ? mixc(128 * tone, 124 * tone, 108 * tone, far) : pine ? mixc(108 * tone, 72 * tone, 46 * tone, far) : mixc(64 * tone, 54 * tone, 40 * tone, far);
      const crown = (k) => mixc((birch ? 74 : 40) * tone * k, (birch ? 78 : 54) * tone * k, (birch ? 34 : 28) * tone * k, far);
      const foot = pine ? 0.55 : birch ? 0.4 : rng.range(0.16, 0.34), wide = (pine ? 2.1 : birch ? 1.9 : 2.3) * mx * rng.range(0.8, 1.15);
      wrap(x, 60, (cx) => {
        g.fillStyle = trunk; g.beginPath(); g.moveTo(cx - tw, base); g.lineTo(cx - tw * 0.35, top + 20); g.lineTo(cx + tw * 0.35, top + 20); g.lineTo(cx + tw, base); g.fill();
        const y0 = base - (base - top) * foot, steps = pine || birch ? 7 : 15;
        for (let s = 0; s < steps; s++) {
          const t = s / (steps - 1), y = lerp(y0, top, t), w = pine || birch ? wide * Math.sin(0.5 + t * 2.5) * 0.9 : wide * (1 - t) ** 0.85 + 2;
          g.fillStyle = crown(rng.range(0.75, 1.25) * (0.8 + 0.35 * t));
          if (pine || birch) { for (let q = 0; q < 3; q++) { g.beginPath(); g.ellipse(cx + rng.range(-0.5, 0.5) * w, y + rng.range(-8, 8), w * rng.range(0.35, 0.7), 11 * rng.range(0.6, 1.2), 0, 0, 7); g.fill(); } }
          else {
            // a whorl of drooping branches with a ragged hem
            const drop = ((base - top) * (1 - foot)) / steps * 1.7;
            g.beginPath(); g.moveTo(cx, y - drop * 0.9);
            for (let q = 0; q <= 8; q++) { const u = q / 8 * 2 - 1; g.lineTo(cx + u * w * rng.range(0.85, 1.1), y + drop * (0.2 + 0.35 * Math.abs(u)) + (q & 1 ? -1 : 1) * rng.range(2, 7)); }
            g.closePath(); g.fill();
          }
        }
      });
    }
  });
  // brush and saplings hide where the wall meets the ground
  for (let i = 0; i < 700; i++) { const x = rng.next() * W, h = rng.range(6, 34); g.fillStyle = mixc(52 * rng.range(0.7, 1.3), 56 * rng.range(0.7, 1.3), 30, rng.range(0, 0.3)); wrap(x, 30, (cx) => { g.beginPath(); g.ellipse(cx, H, rng.range(8, 26), h, 0, 0, 7); g.fill(); }); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

/** Lines at a fixed distance from the road, by marching squares over the distance field. @returns {number[][][]} */
function contour(field, level) {
  const { nx, nz, d, cell, minX, minZ } = field, next = new Map(), at = new Map();
  const edge = (gx, gz, dir) => {
    // dir 0: along x from (gx,gz), 1: along z
    const key = (gz * nx + gx) * 2 + dir;
    if (!at.has(key)) { const a = d[gz * nx + gx], b = d[(gz + dir) * nx + gx + 1 - dir], t = clamp01((level - a) / (b - a)); at.set(key, [minX + (gx + (dir ? 0 : t)) * cell, minZ + (gz + (dir ? t : 0)) * cell]); }
    return key;
  };
  for (let gz = 0; gz + 1 < nz; gz++) for (let gx = 0; gx + 1 < nx; gx++) {
    const a = d[gz * nx + gx] < level ? 1 : 0, b = d[gz * nx + gx + 1] < level ? 2 : 0, c = d[(gz + 1) * nx + gx + 1] < level ? 4 : 0, e = d[(gz + 1) * nx + gx] < level ? 8 : 0, k = a | b | c | e;
    if (k === 0 || k === 15) continue;
    const T = () => edge(gx, gz, 0), B = () => edge(gx, gz + 1, 0), L = () => edge(gx, gz, 1), R = () => edge(gx + 1, gz, 1);
    // every segment runs with the road on the same hand
    const segs = { 1: [[L, T]], 2: [[T, R]], 3: [[L, R]], 4: [[R, B]], 5: [[L, T], [R, B]], 6: [[T, B]], 7: [[L, B]], 8: [[B, L]], 9: [[B, T]], 10: [[T, R], [B, L]], 11: [[B, R]], 12: [[R, L]], 13: [[R, T]], 14: [[T, L]] }[k];
    for (const [p, q] of segs) next.set(p(), q());
  }
  const lines = [];
  while (next.size) {
    const start = next.keys().next().value, line = [at.get(start)];
    let k = start;
    while (next.has(k)) { const n = next.get(k); next.delete(k); line.push(at.get(n)); k = n; }
    if (line.length > 6) lines.push(line);
  }
  return lines;
}

function buildWalls(stage) {
  const field = getRoadField(stage), ground = getGround(stage), out = [];
  for (const ring of RINGS) for (const line of contour(field, ring.at)) {
    // even steps of about 8 m, with corners rounded off by the resampling
    const P = [], N = [], U = [], I = [];
    let run = 0, since = 1e9;
    const flush = () => {
      if (P.length < 12) { P.length = N.length = U.length = I.length = 0; return; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P.slice(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N.slice(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U.slice(), 2));
      g.setIndex(I.slice()); g.computeBoundingSphere(); out.push(g);
      P.length = N.length = U.length = I.length = 0;
    };
    const post = (x, z, dx, dz) => {
      const y = ground.height(x, z) - 0.6, l = Math.hypot(dx, dz) || 1, n = P.length / 3;
      // facing the road
      const nx = -dz / l, nz = dx / l, s = field.at(x + nx * 4, z + nz * 4) < field.at(x, z) ? 1 : -1;
      P.push(x, y, z, x, y + ring.tall, z); N.push(nx * s, 0, nz * s, nx * s, 0, nz * s);
      const u = run / WALL_METRES + ring.shift; U.push(u, 0, u, ring.tall / WALL_TALL);
      if (n >= 2) I.push(n - 2, n, n - 1, n, n + 1, n - 1);
    };
    for (let i = 0; i < line.length; i++) {
      const [x, z] = line[i];
      if (i) { const q = Math.hypot(x - line[i - 1][0], z - line[i - 1][1]); run += q; since += q; }
      if (since < 8 && i < line.length - 1) continue;
      since = 0;
      const a = line[Math.max(0, i - 2)], b = line[Math.min(line.length - 1, i + 2)];
      post(x, z, b[0] - a[0], b[1] - a[1]);
      if (P.length / 3 >= 96) { flush(); post(x, z, b[0] - a[0], b[1] - a[1]); }
    }
    flush();
  }
  return out;
}

/** Skylines of far hills for every compass direction: four rows, height in radians above eye level. */
function ridgeTexture() {
  const W = 2048, data = new Float32Array(W * 4), rng = new Rng(77);
  const wave = (cells, seed) => { const f = fbm(256, cells, 4, seed); return (x) => { const k = (x / W) * 256, i = Math.floor(k), t = k - i; return f[256 * 9 + (i & 255)] * (1 - t) + f[256 * 9 + ((i + 1) & 255)] * t; }; };
  const far = wave(7, 11), mid = wave(10, 12), near = wave(13, 13);
  let spike = 0;
  for (let x = 0; x < W; x++) {
    // tree tops along the nearer skylines
    if (x % 3 === 0) spike = rng.next();
    const tip = spike * (1 - Math.abs((x % 3) - 1) * 0.6);
    data[x * 4] = 0.125 + 0.065 * far(x); data[x * 4 + 1] = 0.095 + 0.045 * mid(x) + 0.003 * tip; data[x * 4 + 2] = 0.066 + 0.028 * near(x) + 0.009 * tip; data[x * 4 + 3] = 0;
  }
  const t = new THREE.DataTexture(data, W, 1, THREE.RGBAFormat, THREE.FloatType);
  t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

function createDome(noise) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { tNoise: { value: noise }, tRidge: { value: ridgeTexture() }, uSun: { value: SUN_DIR.clone() }, uHaze: { value: new THREE.Color(LOOK.haze) }, uDrift: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform sampler2D tNoise; uniform highp sampler2D tRidge; uniform vec3 uSun; uniform vec3 uHaze; uniform float uDrift;
      vec4 ridges(float az) { float x = fract(az) * 2048.0, i = floor(x); return mix(texelFetch(tRidge, ivec2(i, 0), 0), texelFetch(tRidge, ivec2(mod(i + 1.0, 2048.0), 0), 0), x - i); }
      void main(){
        vec3 d = normalize(vDir);
        float s = max(dot(d, uSun), 0.0);
        // thin high cloud, combed by the wind
        vec2 q = d.xz / (max(d.y, 0.0) + 0.12);
        vec2 w = vec2(q.x * 0.8 + q.y * 0.35, q.y * 0.9 - q.x * 0.3) * 0.055 + vec2(uDrift, uDrift * 0.3);
        float n = texture2D(tNoise, w).r * 0.62 + texture2D(tNoise, w * vec2(2.3, 3.4) + 0.37).g * 0.38;
        float cloud = smoothstep(0.42, 0.74, n) * smoothstep(0.02, 0.3, d.y) * 0.62;
        vec3 c = mix(vec3(0.62, 0.64, 0.66), vec3(1.05, 0.94, 0.78), 0.35 + 0.65 * pow(s, 2.0));
        vec4 o = vec4(c, 1.0) * cloud;
        // the sun is too bright to have an edge: drown its rim in glare
        float glare = min(1.0, 0.85 * pow(s, 1500.0) + 0.45 * pow(s, 140.0) + 0.14 * pow(s, 24.0));
        o = mix(o, vec4(1.5, 1.32, 1.02, 1.0), glare);
        // hills, each row nearer and darker
        if (d.y < 0.30) {
          vec4 h = ridges(atan(d.x, d.z) / 6.2831853);
          float soft = 0.0016, up = asin(clamp(d.y, -1.0, 1.0));
          vec3 glow = vec3(1.0, 0.78, 0.5) * 0.35 * pow(s, 5.0);
          vec3 haze = uHaze * 0.92;
          vec3 k = smoothstep(h.xyz + soft, h.xyz - soft, vec3(up));
          vec3 a = mix(vec3(0.20, 0.26, 0.28), haze, 0.87) + glow, b = mix(vec3(0.13, 0.17, 0.14), haze, 0.62) + glow, e = mix(vec3(0.07, 0.09, 0.055), haze, 0.40 + 0.35 * smoothstep(0.08, 0.0, up)) + glow * 0.8;
          o = mix(o, vec4(a, 1.0), k.x); o = mix(o, vec4(b, 1.0), k.y); o = mix(o, vec4(e, 1.0), k.z);
        }
        if (o.a < 0.002) discard;
        gl_FragColor = vec4(o.rgb / o.a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * o.a, o.a);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -50;       // first of the see-through things
  return mesh;
}

/** @param {import('../../types').Stage} stage @param {THREE.Texture} noise */
export function createBackdrop(stage, noise) {
  const group = new THREE.Group(); group.name = 'backdrop';
  const map = paintForest();
  const wall = new THREE.MeshBasicMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide });
  wall.onBeforeCompile = (sh) => {
    sh.uniforms.uSun = { value: SUN_DIR };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSun; varying float vLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = clamp( dot( normal, normalize( vec3( uSun.x, 0.0, uSun.z ) ) ) * 0.5 + 0.5, 0.0, 1.0 );');
    // front-lit forest is warm and bright, back-lit forest is a dark cut-out
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix( vec3( 0.30, 0.34, 0.36 ), vec3( 1.15, 1.0, 0.72 ), vLit * vLit );');
  };
  const walls = buildWalls(stage).map((g) => { const m = new THREE.Mesh(g, wall); m.name = 'far forest'; m.matrixAutoUpdate = false; m.renderOrder = 800; group.add(m); return m; });
  const sky = createSky(); sky.renderOrder = 900;           // after everything solid: only the sky you can see costs anything
  const dome = createDome(noise);
  group.add(sky, dome);
  return {
    group, walls,
    update(eye, time) { sky.position.copy(eye); dome.position.copy(eye); dome.material.uniforms.uDrift.value = (time * 0.0006) % 1; },
    dispose() { map.dispose(); dome.material.uniforms.tRidge.value.dispose(); },
  };
}
