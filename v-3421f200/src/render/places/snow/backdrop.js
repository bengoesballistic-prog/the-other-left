// What closes the view: a painted wall of loaded spruces behind the last planted trees and all along the far shore,
// hills behind it, and a clear winter sky with a little ice high up in it.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, lerp, smoothstep } from '../../../core/math.js';
import { LOOK, SUN_DIR, createSky, skyGlsl, skyUniforms } from '../../look.js';
import { fbm } from '../../world/noise.js';
import { landOf } from './land.js';

const WALL_METRES = 90, WALL_TALL = 20;       // what one repeat of the painting covers
const RINGS = [{ at: 82, tall: 16.5, shift: 0 }, { at: 112, tall: 20, shift: 0.37 }];

/** Loaded trees behind loaded trees. Red: snow, green: how lit, blue: how far back; alpha only cuts along the tree tops */
function paintForest() {
  const W = 2048, H = 456, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), rng = new Rng(5151), mx = W / WALL_METRES, my = H / WALL_TALL;
  const col = (snow, lit, back) => `rgb(${Math.round(255 * clamp01(snow))},${Math.round(255 * clamp01(lit))},${Math.round(255 * clamp01(back))})`;
  const wrap = (x, half, draw) => { draw(x); if (x < half) draw(x + W); if (x > W - half) draw(x - W); };
  [[88, 13.5, 18.5, 0.75, 1.6], [74, 11, 16.5, 0.4, 0.8], [60, 8, 14, 0.05, 0]].forEach(([n, lo, hi, back, floor], row) => {
    const mist = g.createLinearGradient(0, H - 7 * my, 0, H); mist.addColorStop(0, col(0.12, 0.3, back)); mist.addColorStop(1, col(0.75, 0.42, back));
    if (row < 2) { g.fillStyle = mist; g.fillRect(0, H - 7.5 * my, W, 7.5 * my); }
    for (let i = 0; i < n; i++) {
      const x = ((i + rng.range(0.05, 0.95)) / n) * W, tall = rng.range(lo, hi), base = H - floor * my * rng.range(0.6, 1.2), top = H - tall * my, birch = rng.chance(0.14), tone = rng.range(0.85, 1.1), slim = rng.range(0.6, 1.1);
      wrap(x, 70, (cx) => {
        if (birch) {
          g.strokeStyle = col(0.62, 0.55 * tone, back); g.lineWidth = 0.16 * mx; g.beginPath(); g.moveTo(cx, base); g.lineTo(cx + rng.range(-8, 8), top + 12); g.stroke();
          for (let q = 0; q < 70; q++) { const t = rng.next() ** 0.7, y = lerp(base - (base - top) * 0.25, top, t), w = 1.9 * mx * Math.sin(0.35 + t * 2.5); g.fillStyle = col(rng.range(0.7, 1), rng.range(0.5, 0.95) * tone, back); g.globalAlpha = 0.75; g.beginPath(); g.ellipse(cx + rng.range(-1, 1) * w, y, rng.range(4, 9), rng.range(6, 15), rng.range(-0.4, 0.4), 0, 7); g.fill(); g.globalAlpha = 1; }
          return;
        }
        const steps = Math.round(tall * 0.95), wide = 1.85 * mx * slim;
        for (let s = 0; s < steps; s++) {
          const t = s / (steps - 1), y = lerp(base - (base - top) * 0.05, top + 6, t), w = wide * (1 - t) ** 0.8 + 3, deep = ((base - top) / steps) * 1.5;
          // the dark underneath first, then the load on it, in a row of heavy paws
          g.fillStyle = col(0.06, 0.32, back); g.beginPath(); g.moveTo(cx, y - deep); g.lineTo(cx + w * 1.02, y + deep * 0.52); g.lineTo(cx - w * 1.02, y + deep * 0.52); g.fill();
          const paws = Math.max(2, Math.round(w / 9));
          for (let q = 0; q <= paws; q++) { const u = (q / paws) * 2 - 1 + rng.range(-0.15, 0.15); g.fillStyle = col(rng.range(0.82, 1), (0.62 - 0.18 * u + 0.2 * t + rng.range(-0.1, 0.12)) * tone, back); g.beginPath(); g.ellipse(cx + u * w * 0.86, y + deep * (0.05 + 0.28 * Math.abs(u)) * rng.range(0.7, 1.3), rng.range(5, 10) * (0.5 + 0.5 * slim) * (1.15 - 0.5 * t), deep * 0.36, u * 0.5, 0, 7); g.fill(); }
        }
        g.fillStyle = col(1, 0.9, back); g.beginPath(); g.ellipse(cx, top + 5, 3.5, 9, 0, 0, 7); g.fill();
      });
    }
  });
  for (let i = 0; i < 420; i++) { const x = rng.next() * W, h = rng.range(8, 34); g.fillStyle = col(rng.range(0.85, 1), rng.range(0.45, 0.8), rng.range(0, 0.25)); wrap(x, 40, (cx) => { g.beginPath(); g.ellipse(cx, H + 4, rng.range(14, 38), h, 0, 0, 7); g.fill(); }); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

/** Lines at a fixed distance from road and lake, by marching squares over the distance field. @returns {number[][][]} */
function contour(field, level) {
  const { nx, nz, d, cell, minX, minZ } = field, next = new Map(), at = new Map();
  const edge = (gx, gz, dir) => {                // dir 0: along x from (gx, gz), 1: along z
    const key = (gz * nx + gx) * 2 + dir;
    if (!at.has(key)) { const a = d[gz * nx + gx], b = d[(gz + dir) * nx + gx + 1 - dir], t = clamp01((level - a) / (b - a)); at.set(key, [minX + (gx + (dir ? 0 : t)) * cell, minZ + (gz + (dir ? t : 0)) * cell]); }
    return key;
  };
  for (let gz = 0; gz + 1 < nz; gz++) for (let gx = 0; gx + 1 < nx; gx++) {
    const k = (d[gz * nx + gx] < level ? 1 : 0) | (d[gz * nx + gx + 1] < level ? 2 : 0) | (d[(gz + 1) * nx + gx + 1] < level ? 4 : 0) | (d[(gz + 1) * nx + gx] < level ? 8 : 0);
    if (k === 0 || k === 15) continue;
    const T = () => edge(gx, gz, 0), B = () => edge(gx, gz + 1, 0), L = () => edge(gx, gz, 1), R = () => edge(gx + 1, gz, 1);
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
  const land = landOf(stage), out = [];
  for (const ring of RINGS) for (const line of contour(land, ring.at)) {
    const P = [], N = [], U = [], I = [];
    let run = 0, since = 1e9, whole = 0;
    for (let i = 1; i < line.length; i++) whole += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    const [first, last] = [line[0], line[line.length - 1]], round = Math.hypot(first[0] - last[0], first[1] - last[1]) < 12;
    // a forest that does not go all the way round gets lower toward its ends. Cut off straight it looks like what it is
    const tall = () => ring.tall * (round ? 1 : 0.04 + 0.96 * smoothstep(0, Math.min(60, whole * 0.3), Math.min(run, whole - run)));
    const flush = () => {
      if (P.length >= 12) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P.slice(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N.slice(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U.slice(), 2));
        g.setIndex(I.slice()); g.computeBoundingSphere(); out.push(g);
      }
      P.length = N.length = U.length = I.length = 0;
    };
    const post = (x, z, dx, dz) => {
      const y = land.height(x, z) - 0.8, l = Math.hypot(dx, dz) || 1, n = P.length / 3, nx = -dz / l, nz = dx / l, s = land.at(x + nx * 5, z + nz * 5) < land.at(x, z) ? 1 : -1, u = run / WALL_METRES + ring.shift;
      P.push(x, y, z, x, y + tall(), z); N.push(nx * s, 0, nz * s, nx * s, 0, nz * s); U.push(u, 0, u, ring.tall / WALL_TALL);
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

/** Skylines for every compass direction: three rows of hills, height in radians above eye level */
function ridgeTexture() {
  const W = 2048, data = new Float32Array(W * 4), rng = new Rng(177);
  const wave = (cells, seed) => { const f = fbm(256, cells, 4, seed); return (x) => { const k = (x / W) * 256, i = Math.floor(k), t = k - i; return f[256 * 9 + (i & 255)] * (1 - t) + f[256 * 9 + ((i + 1) & 255)] * t; }; };
  const far = wave(6, 111), mid = wave(9, 112), near = wave(14, 113);
  let spike = 0;
  for (let x = 0; x < W; x++) {
    if (x % 2 === 0) spike = rng.next();
    data[x * 4] = 0.078 + 0.055 * far(x); data[x * 4 + 1] = 0.050 + 0.030 * mid(x) + 0.0015 * spike; data[x * 4 + 2] = 0.030 + 0.014 * near(x) + 0.0045 * spike; data[x * 4 + 3] = spike;
  }
  const t = new THREE.DataTexture(data, W, 1, THREE.RGBAFormat, THREE.FloatType);
  t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

function createDome(noise) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { tNoise: { value: noise }, tRidge: { value: ridgeTexture() }, uSun: { value: SUN_DIR.clone() }, uHaze: { value: new THREE.Color(LOOK.haze) }, uDrift: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform sampler2D tNoise; uniform highp sampler2D tRidge; uniform vec3 uSun; uniform vec3 uHaze; uniform float uDrift;
      vec4 ridges(float az) { float x = fract(az) * 2048.0, i = floor(x); return mix(texelFetch(tRidge, ivec2(i, 0), 0), texelFetch(tRidge, ivec2(mod(i + 1.0, 2048.0), 0), 0), x - i); }
      void main(){
        vec3 d = normalize(vDir);
        float s = max(dot(d, uSun), 0.0), away = dot(normalize(d.xz + 1e-5), normalize(uSun.xz)) * 0.5 + 0.5;
        // feathers of ice, very high up
        vec2 q = d.xz / (max(d.y, 0.0) + 0.16), w = vec2(q.x * 0.8 + q.y * 0.5, q.y * 0.8 - q.x * 0.5) * 0.05 + vec2(uDrift, uDrift * 0.3);
        float n = texture2D(tNoise, w * vec2(0.6, 1.9)).r * 0.6 + texture2D(tNoise, w * vec2(1.7, 7.0) + 0.37).g * 0.4;
        float cloud = smoothstep(0.50, 0.80, n) * smoothstep(0.04, 0.35, d.y) * 0.30;
        vec4 o = vec4(mix(vec3(0.72, 0.80, 0.92), vec3(1.25, 1.02, 0.78), 0.25 + 0.75 * pow(s, 2.0)), 1.0) * cloud;
        // too bright to have an edge
        float glare = min(1.0, 0.9 * pow(s, 1300.0) + 0.42 * pow(s, 120.0) + 0.10 * pow(s, 18.0));
        o = mix(o, vec4(1.9, 1.55, 1.12, 1.0), glare);
        if (d.y < 0.20) {
          vec4 h = ridges(atan(d.x, d.z) / 6.2831853);
          float soft = 0.0011, up = asin(clamp(d.y, -1.0, 1.0));
          vec3 haze = uHaze, glow = vec3(1.0, 0.72, 0.44) * 0.5 * pow(s, 6.0), k = smoothstep(h.xyz + soft, h.xyz - soft, vec3(up));
          // bare white fells far off, pink where the sun has them; wooded ones in front, dusted
          float slopes = texture2D(tNoise, vec2(atan(d.x, d.z) * 1.6, up * 7.0)).r;
          vec3 a = mix(mix(vec3(0.30, 0.42, 0.64), vec3(0.92, 0.74, 0.66), smoothstep(0.38, 0.62, slopes + 0.25 * (0.5 - away))), haze, 0.45) + glow;
          vec3 b = mix(mix(vec3(0.16, 0.25, 0.40), vec3(0.50, 0.52, 0.60), smoothstep(0.45, 0.7, slopes) * 0.7), haze, 0.42) + glow;
          vec3 e = mix(mix(vec3(0.075, 0.125, 0.20), vec3(0.42, 0.45, 0.52), h.w * 0.55 * smoothstep(0.0, 0.03, up)), haze, 0.30) + glow * 0.8;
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
  mesh.frustumCulled = false; mesh.renderOrder = -50;
  return mesh;
}

/** @param {import('../../../types').Stage} stage @param {THREE.Texture} noise */
export function createBackdrop(stage, noise) {
  const group = new THREE.Group(); group.name = 'backdrop';
  const map = paintForest();
  const wall = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...skyUniforms(0), tWall: { value: map }, uThick: { value: LOOK.hazeDensity } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying float vLit; varying vec3 vWorld; uniform vec3 uSun;
      void main() { vUv = uv; vLit = clamp(dot(normal, normalize(vec3(uSun.x, 0.0, uSun.z))) * 0.5 + 0.5, 0.0, 1.0); vWorld = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `${skyGlsl()}
      varying vec2 vUv; varying float vLit; varying vec3 vWorld; uniform sampler2D tWall; uniform float uThick;
      void main() {
        vec4 t = texture2D(tWall, vUv); if (t.a < 0.45) discard;
        // the low sun only reaches what sticks out at the top; facing it the wall is gold, against it a blue cut-out
        float high = smoothstep(0.25, 0.75, vUv.y), sun = vLit * vLit * high * smoothstep(0.35, 0.85, t.g);
        vec3 snow = mix(vec3(0.20, 0.30, 0.47), vec3(0.34, 0.44, 0.60), t.g) + vec3(0.78, 0.60, 0.42) * sun, dark = vec3(0.040, 0.064, 0.080) + vec3(0.055, 0.050, 0.03) * sun;
        vec3 c = mix(dark, snow, t.r); c = mix(c, vec3(0.30, 0.40, 0.56) + vec3(0.30, 0.2, 0.1) * sun, t.b * 0.6);
        // the far shore fades into the air in front of it, and that air is gold where the sun is and blue where it is not
        vec3 way = vWorld - cameraPosition; float far = length(way), f = 1.0 - exp(-uThick * uThick * far * far); way.y = abs(way.y) + far * 0.03;
        gl_FragColor = vec4(mix(c, skyColor(normalize(way)) * 0.86, f * 0.9), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const walls = buildWalls(stage).map((g) => { const m = new THREE.Mesh(g, wall); m.name = 'far forest'; m.matrixAutoUpdate = false; m.renderOrder = 800; group.add(m); return m; });
  const sky = createSky(); sky.renderOrder = 900;           // after everything solid: only the sky you can see costs anything
  const dome = createDome(noise);
  group.add(sky, dome);
  return {
    group, walls,
    update(eye, time) { sky.position.copy(eye); dome.position.copy(eye); dome.material.uniforms.uDrift.value = (time * 0.0004) % 1; },
    dispose() { for (const w of walls) w.geometry.dispose(); wall.dispose(); map.dispose(); dome.material.uniforms.tRidge.value.dispose(); for (const m of [sky, dome]) { m.geometry.dispose(); /** @type {any} */ (m.material).dispose(); } },
  };
}
