// The winter wood. Three levels of model per kind (near, middle, a flat photograph of the near one), picked afresh for
// every view, and a fourth that only the sun sees.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, lerp, smoothstep, TAU } from '../../../core/math.js';
import { KIND } from '../../../core/places/snow.js';
import { LOOK, SUN_DIR } from '../../look.js';
import { COMMON, depthMaterial, litMaterial, shadeOf } from '../../forest/shade.js';
import { Batch, Cells, STRIDE, viewPlanes } from '../../forest/cells.js';
import { offscreen } from '../../forest/bake.js';
import { SNOW_LIGHT } from './light.js';
import { frostedBirch, loadedSpruce, lump, spruceShadow, twigSheet } from './shapes.js';

// Per tree: iPos = x, y, z of its foot, sun at its foot and at its top (packed); iDim = height, how wide for its height, kind + openness * 0.99, seed 0..1
const VERTEX_HEAD = /* glsl */ `
  attribute vec4 iPos; attribute vec4 iDim; attribute vec4 aPart;
  uniform vec4 uHit; uniform vec2 uHitDir; uniform vec4 uRange;
  varying vec2 vTwig; varying vec4 vPart; varying vec3 vN; varying vec4 vTree; varying float vSwap; varying vec3 vOwn;
  float swapAt(float d, float seed) {
    float s = fract(seed * 31.7), in0 = mix(uRange.x, uRange.y, s * 0.62), in1 = in0 + (uRange.y - uRange.x) * 0.38, out0 = mix(uRange.z, uRange.w, s * 0.62), out1 = out0 + (uRange.w - uRange.z) * 0.38;
    return d < in1 ? clamp((d - in0) / (in1 - in0), 0.0, 1.0) - 1.0 : clamp((d - out0) / (out1 - out0), 0.0, 1.0);
  }`;
const VERTEX = /* glsl */ `
  float seed = iDim.w, tall = iDim.x, y01 = position.y, kind = floor(iDim.z);
  vec3 p = position; float turnBy = seed * PI2, round0 = atan(p.z, p.x);
  // no two alike: fuller on one side, a storey missing here and there
  float woody = step(kind, 12.5); 
  p.xz *= iDim.y * (1.0 + woody * (0.13 * sin(round0 * 2.0 + seed * 91.0) + 0.10 * sin(y01 * 17.0 + seed * 57.0 + round0)));
  p.y += woody * 0.012 * sin(round0 * 3.0 + seed * 40.0) * smoothstep(0.0, 0.2, y01);
  p.xz = turn(p.xz, turnBy); vec3 nn = normal; nn.xz = turn(nn.xz, turnBy);
  vec2 lean = vec2(cos(seed * 77.0), sin(seed * 77.0)) * (0.045 * fract(seed * 13.7)) * y01 * y01;
  // under this load only the very tops still move
  lean += uWind * sin(uTime * 0.7 + dot(iPos.xz, vec2(0.11, 0.07))) * 0.0035 * y01 * y01;
  float hitHere = step(distance(uHit.xy, iPos.xz), 0.6) * uHit.w, since = uTime - uHit.z;
  lean += uHitDir * hitHere * 0.05 * y01 * sin(since * 13.0 - y01 * 2.5) * exp(-since * 1.7);
  worldPos = iPos.xyz + vec3(p.x + lean.x, p.y, p.z + lean.y) * tall;
  worldNormal = nn; vN = nn; vTwig = uv; vPart = aPart; vOwn = vec3(p.xz, y01) * tall;
  vTree = vec4(mix(floor(iPos.w) / 63.0, fract(iPos.w), smoothstep(0.12, 0.8, y01)), fract(iDim.z), seed, hitHere * smoothstep(0.0, 0.5, since - (1.0 - y01) * 0.55) * 0.9);
  // small things need less; stones and stumps have no middle distance
  vSwap = kind > 13.5 ? 0.0 : swapAt(distance(uEye.xz, iPos.xz) * (tall < 2.0 ? 2.2 : 1.0), seed);`;

/** What the surface is, before any light falls on it */
const SURFACE = /* glsl */ `
  uniform mediump sampler2DArray tSnow; uniform sampler2D uTwigs;
  varying vec2 vTwig; varying vec4 vPart; varying vec3 vN; varying vec4 vTree; varying float vSwap; varying vec3 vOwn;
  struct Wood { vec3 colour; vec3 normal; float hollow; float thin; float alpha; };
  Wood wood() {
    Wood w; vec3 n = normalize(vN); w.alpha = 1.0; w.thin = 0.0; w.hollow = vPart.z;
    float kind = floor(vPart.y + 0.5);
    if (vTwig.x > -0.5) {
      vec4 t = texture2D(uTwigs, vTwig); vec2 dx = dFdx(vTwig) * vec2(1536.0, 512.0), dy = dFdy(vTwig) * vec2(1536.0, 512.0);
      // twigs get thinner in small pictures; give back what the mip levels took
      float a = t.a * (1.0 + (kind > 1.5 ? 0.13 : 0.16) * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))));
      #ifdef SOFT_EDGES
        w.alpha = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0); if (w.alpha < 0.02) discard;
      #else
        if (a < 0.5) discard;
      #endif
      if (kind > 1.5) { w.colour = t.rgb * (0.85 + 0.3 * vPart.w); w.thin = 0.75; w.normal = normalize(vec3(vOwn.x, 1.4, vOwn.y)); return w; }
      bool top = vPart.x > 0.5; float snow = smoothstep(0.30, 0.56, t.b) * (1.0 - vTree.w);
      // seen from below, or shaken bare: green so dark that it is nearly black, with a breath of frost
      vec3 needles = min(t.rgb, vec3(0.12, 0.15, 0.14)) * 1.3;
      w.colour = top ? mix(needles, t.rgb * vec3(1.0, 1.0, 0.985), snow) : mix(vec3(0.055, 0.075, 0.072), vec3(0.32, 0.36, 0.41), 0.72 * snow);
      w.normal = gl_FrontFacing ? n : -n; w.thin = 0.10;
      #ifdef FINE
        if (top) {
          float h = t.b, hx = texture2D(uTwigs, vTwig + vec2(0.0024, 0.0)).b - h, hy = texture2D(uTwigs, vTwig + vec2(0.0, 0.0072)).b - h;
          vec3 px = dFdx(vWorld), py = dFdy(vWorld), rx = cross(py, w.normal), ry = cross(w.normal, px); float area = dot(px, rx);
          vec2 duv1 = dFdx(vTwig), duv2 = dFdy(vTwig); vec2 g = vec2(hx, hy) / vec2(0.0024, 0.0072);
          vec3 grad = sign(area) * (dot(g, duv1) * rx + dot(g, duv2) * ry);
          w.normal = normalize(abs(area) * w.normal - 0.055 * grad);
          w.hollow *= 0.62 + 0.42 * h;
        }
      #endif
      return w;
    }
    // from below, the picture is the dark side
    if (!gl_FrontFacing) n = -n;
    vec2 q = kind < 0.5 || kind > 2.5 ? vOwn.xy + vec2(0.0, vOwn.z) : vec2(vPart.w * 2.0, vOwn.z);
    vec4 fine = texture(tSnow, vec3(q / 1.7 + vTree.z * 7.0, 0.0)), clods = texture(tSnow, vec3(q / 1.5 + vTree.z * 5.0, 2.0)), coarse = texture(tSnow, vec3(q / 4.3 + vTree.z * 3.0, 0.0));
    float snow = smoothstep(0.34, 0.56, vPart.x * (1.0 - vTree.w) + 0.55 * (coarse.z - 0.5) + 0.40 * (fine.a - 0.5));
    vec3 base;
    if (kind < 0.5) base = mix(vec3(0.040, 0.062, 0.054), vec3(0.14, 0.175, 0.155), fine.a) ;
    else if (kind < 1.5) base = mix(vec3(0.050, 0.038, 0.032), vec3(0.155, 0.118, 0.098), coarse.z);
    else if (kind < 2.5) {
      // birch: paper with black eyes, black and split at the foot
      float ring = texture(tSnow, vec3(vPart.w * 0.7 + vTree.z, vOwn.z * 1.6 + vTree.z * 9.0, 0.0)).z, eye = smoothstep(0.56, 0.66, ring) * smoothstep(0.40, 0.55, fine.z);
      base = mix(vec3(0.58, 0.56, 0.54), vec3(0.055, 0.048, 0.045), max(eye, smoothstep(1.3, 0.1, vOwn.z + coarse.z) * 0.85));
    } else base = mix(vec3(0.09, 0.10, 0.115), vec3(0.24, 0.245, 0.25), coarse.z * 0.6 + fine.a * 0.4);
    w.colour = mix(base, vec3(0.87, 0.89, 0.93), snow);
    #ifdef FINE
      // lumps in the snow, bristles in the needles
      vec2 b = (fine.xy * 2.0 - 1.0) * mix(1.3, 0.6, snow) + ((coarse.xy * 2.0 - 1.0) * 0.6 + (clods.xy * 2.0 - 1.0) * 1.1) * snow;
      vec3 side = normalize(cross(n, vec3(0.0, 1.0, 0.001))), up = cross(side, n);
      n = normalize(n - side * b.x - up * b.y);
    #endif
    w.normal = n; w.hollow *= mix(0.85, 0.80 + 0.36 * clods.z, snow);
    return w;
  }`;

const LIGHT = /* glsl */ `
  Wood w = wood();
  if (vSwap != 0.0) { float q = speckle(); if (vSwap < 0.0 ? q >= 1.0 + vSwap : q < vSwap) discard; }
  vec3 toEye = uEye - vWorld; float far = length(toEye); toEye /= far;
  vec2 near = nearSun(1.0); float sun = mix(vTree.x, near.x, near.y);
  float open = mix(vTree.y, 1.0, smoothstep(2.0, 11.0, vOwn.z)) ;
  // frost lets light through: looking toward the sun, twigs burn white
  float toward = max(dot(-toEye, uSun), 0.0), through = w.thin * (0.10 + 0.9 * toward * toward * toward * toward);
  gl_FragColor = vec4(snowShine(w.colour, w.normal, sun, open, w.hollow * mix(1.0, 0.8, 1.0 - open)) + w.colour * through * sun * sunColour(), w.alpha);
  #ifdef SPARKLE
    gl_FragColor.rgb += sunColour() * flakes(vWorld, w.normal, toEye, far) * step(0.5, w.colour.b) * sun * 1.6;
  #endif`;

const FAR = {
  head: /* glsl */ `
    attribute vec4 iPos; attribute vec4 iDim; uniform vec4 uRange; uniform vec4 uSheet[6];
    varying vec2 vPic; varying vec4 vTree; varying vec3 vRight; varying vec3 vBack; varying float vSwap; varying float vUp;`,
  body: /* glsl */ `
    float kind = floor(iDim.z) - 10.0, seed = iDim.w, tall = iDim.x;
    vec4 sheet = uSheet[int(kind)];
    vec3 back = vec3(uEye.x - iPos.x, 0.0, uEye.z - iPos.z); float d = length(back); back /= max(d, 0.001);
    vec3 right = vec3(back.z, 0.0, -back.x); float flip = fract(seed * 77.7) > 0.5 ? 1.0 : -1.0;
    worldPos = iPos.xyz + right * (position.x * sheet.z * tall * iDim.y); worldPos.y += (position.y * 1.04 - 0.03) * tall; worldNormal = back;
    float cell = sheet.x + floor(fract(seed * 5.71) * sheet.y);
    vPic = vec2((cell + 0.5 + position.x * 0.5 * flip) / sheet.w, position.y);
    vTree = vec4(mix(floor(iPos.w) / 63.0, fract(iPos.w), smoothstep(0.12, 0.8, position.y)), fract(iDim.z), seed, 0.0);
    vRight = right * flip; vBack = back; vUp = position.y * tall;
    float s = fract(seed * 31.7), in0 = mix(uRange.x, uRange.y, s * 0.62), in1 = in0 + (uRange.y - uRange.x) * 0.38, seems = tall < 2.0 ? d * 2.2 : d;
    // at the far end they dissolve one by one, each at a distance of its own
    float out0 = mix(uRange.z, uRange.w, s * 0.86), long0 = (uRange.w - uRange.z) * 0.14;
    vSwap = kind < 3.5 && seems < in1 ? clamp((seems - in0) / (in1 - in0), 0.0, 1.0) - 1.0 : clamp((d - out0) / long0, 0.0, 1.0);`,
  fragmentHead: /* glsl */ `
    uniform sampler2D uPicture; uniform sampler2D uPictureLight; uniform vec2 uPictureSize;
    varying vec2 vPic; varying vec4 vTree; varying vec3 vRight; varying vec3 vBack; varying float vSwap; varying float vUp;`,
  fragment: /* glsl */ `
    vec4 c = texture2D(uPicture, vPic), l = texture2D(uPictureLight, vPic);
    vec2 dx = dFdx(vPic) * uPictureSize, dy = dFdy(vPic) * uPictureSize; float a = c.a * (1.0 + 0.12 * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))));
    #ifdef SOFT_EDGES
      a = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0); if (a < 0.02) discard;
    #else
      if (a < 0.5) discard; a = 1.0;
    #endif
    if (vSwap != 0.0) { float q = speckle(); if (vSwap < 0.0 ? q >= 1.0 + vSwap : q < vSwap) discard; }
    vec3 n = vec3(l.xy * 2.0 - 1.0, 0.0); n.z = sqrt(max(0.02, 1.0 - dot(n.xy, n.xy))); n = normalize(vRight * n.x + vec3(0.0, n.y, 0.0) + vBack * n.z);
    vec2 near = nearSun(1.0); float open = mix(vTree.y, 1.0, smoothstep(2.0, 11.0, vUp)), toward = max(dot(-vBack, uSun), 0.0);
    float sun = mix(vTree.x, near.x, near.y);
    gl_FragColor = vec4(snowShine(c.rgb, n, sun, open, l.b * mix(1.0, 0.8, 1.0 - open)) + c.rgb * l.a * (0.1 + 0.9 * toward * toward * toward * toward) * sun * sunColour(), a);`,
};

/** Kinds in the order of their numbers from 10, and how their photograph is taken: how many, half its width as a share of the height */
const SITTERS = [{ n: 4, half: 0.175, h: 13 }, { n: 3, half: 0.115, h: 11.5 }, { n: 4, half: 0.27, h: 11 }, { n: 3, half: 0.52, h: 2.6 }, { n: 1, half: 0.95, h: 1 }, { n: 1, half: 0.65, h: 0.6 }];
const ACROSS = 16;

/** One sheet with colour and outline, one with which way the surface faces, how hollow it is and how much light comes through */
function photograph(renderer, shade, models, uniforms) {
  const cw = 96, ch = 256, width = cw * ACROSS, make = (colorSpace) => { const t = new THREE.WebGLRenderTarget(width, ch, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace }); t.texture.anisotropy = 2; return t; };
  const colour = make(THREE.SRGBColorSpace), light = make(THREE.NoColorSpace), scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, 0, 0.1, 80), pass = { value: 0 };
  const wind = shade.uniforms.uWind.value.clone(); shade.uniforms.uWind.value.set(0, 0);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shade.uniforms, ...uniforms, uRange: { value: new THREE.Vector4(-2, -1, 1e6, 2e6) }, uPass: pass }, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: `#include <common>\n varying vec3 vWorld;\n ${COMMON}\n${VERTEX_HEAD}\nvoid main() { vec3 worldPos; vec3 worldNormal;\n${VERTEX}\n vWorld = worldPos; gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0); }`,
    fragmentShader: `#include <common>\n varying vec3 vWorld;\n ${COMMON}\n #define FINE 1\n ${SURFACE}\nuniform float uPass; void main() { Wood w = wood(); gl_FragColor = uPass < 0.5 ? vec4(w.colour, 1.0) : vec4(w.normal.xy * 0.5 + 0.5, w.hollow, w.thin); }`,
  });
  const data = new Float32Array(STRIDE), buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
  const meshes = models.map((geometry) => {
    geometry.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); geometry.setAttribute('iDim', new THREE.InterleavedBufferAttribute(buffer, 4, 4)); geometry.instanceCount = 1;
    const m = new THREE.Mesh(geometry, material); m.frustumCulled = false; scene.add(m); return m;
  });
  const sheet = [];
  offscreen(renderer, () => {
    for (const target of [colour, light]) {
      pass.value = target === colour ? 0 : 1; renderer.setRenderTarget(target); renderer.setClearColor(pass.value ? 0x80a0c0 : 0x8b9cb4, 0); renderer.clear(true, true, true);
      target.texture.generateMipmaps = false;
      let cell = 0; const total = SITTERS.reduce((t, s) => t + s.n, 0);
      SITTERS.forEach((s, kind) => {
        if (!pass.value) sheet.push(new THREE.Vector4(cell, s.n, s.half, ACROSS));
        for (let i = 0; i < s.n; i++, cell++) {
          data.set([0, 0, 0, 63.98, s.h, 1, kind + 10.98, (0.137 + i * 0.6180339) % 1]); buffer.needsUpdate = true;
          meshes.forEach((m, k) => { m.visible = k === kind; });
          camera.left = -s.half * s.h; camera.right = s.half * s.h; camera.bottom = -0.03 * s.h; camera.top = 1.01 * s.h; camera.position.set(0, 0, 40); camera.updateProjectionMatrix();
          target.viewport.set(cell * cw, 0, cw, ch); target.scissor.set(cell * cw, 0, cw, ch); target.scissorTest = true;
          if (cell === total - 1) target.texture.generateMipmaps = true;
          renderer.setRenderTarget(target); renderer.render(scene, camera);
        }
      });
      target.scissorTest = false; target.viewport.set(0, 0, width, ch); target.scissor.set(0, 0, width, ch);
    }
  });
  shade.uniforms.uWind.value.copy(wind); material.dispose();
  return { colour: colour.texture, light: light.texture, sheet, size: new THREE.Vector2(width, ch), dispose() { colour.dispose(); light.dispose(); } };
}

/** How much sun gets to the foot and to the top of every tree, past all the others: [foot, top, foot, top, ...] */
function sunOnTrees({ trees }) {
  const flat = Math.hypot(SUN_DIR.x, SUN_DIR.z), sx = SUN_DIR.x / flat, sz = SUN_DIR.z / flat, climb = SUN_DIR.y / flat, CELL = 8, out = new Float32Array(trees.n * 2).fill(1), grid = new Map(), key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
  for (let i = 0; i < trees.n; i++) if (LOOK.crowns[trees.kind[i]]) { const k = key(trees.x[i], trees.z[i]), a = grid.get(k); if (a) a.push(i); else grid.set(k, [i]); }
  for (let i = 0; i < trees.n; i++) {
    const seen = new Set();
    for (let d = 4; d < 62; d += 6) for (const w of [-4, 4]) {
      const cell = grid.get(key(trees.x[i] + sx * d - sz * w, trees.z[i] + sz * d + sx * w));
      if (!cell || seen.has(cell)) continue;
      seen.add(cell);
      for (const j of cell) {
        const dx = trees.x[j] - trees.x[i], dz = trees.z[j] - trees.z[i], ahead = dx * sx + dz * sz, across = Math.abs(dx * sz - dz * sx);
        if (j === i || ahead < 1) continue;
        const { wide, solid } = LOOK.crowns[trees.kind[j]], size = trees.h[j] / 13;
        for (let k = 0; k < 2; k++) {
          const up = (trees.y[i] + trees.h[i] * (k ? 0.8 : 0.2) + ahead * climb - trees.y[j]) / trees.h[j]; if (up > 1) continue;
          const r = wide * size * (1 - Math.max(0, up)) + 0.35;
          if (across < r + 0.6) out[i * 2 + k] *= 1 - Math.min(1, solid) * 0.8 * smoothstep(r + 0.6, r - 0.6, across);
        }
      }
    }
  }
  return out;
}

/** The way across the lake is marked with the tops of little spruces, stuck into drilled holes: [x, y, z, height, seed] */
function markers(stage) {
  const [[from, to]] = stage.parts.lake, out = [], at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }, rng = new Rng(515);
  for (let s = from + 6; s < to - 4; s += 12) for (const side of [-1, 1]) {
    stage.at(s, at); const lat = side * (at.width / 2 + rng.range(0.7, 1.0)), x = at.x + Math.cos(at.yaw) * lat, z = at.z - Math.sin(at.yaw) * lat;
    out.push([x, stage.heightAt(x, z) - 0.03, z, rng.range(0.95, 1.4), rng.next() * 0.999]);
  }
  return out;
}

/** metres: near models fade out over [0, 1], middle ones over [2, 3] */
const REACH = { low: [13, 17, 36, 46], medium: [19, 25, 52, 64], high: [30, 38, 78, 94] };

class Grove extends THREE.LOD {
  constructor(onView) { super(); this.onView = onView; this.matrixAutoUpdate = false; }
  /** three.js asks every LOD what to show, once per camera: just what we need */
  update(camera) { this.onView(camera); }
}

/** @param {import('../../../types').RenderCtx} ctx @param {any} snow from snowTextures() @returns {import('../../../types').RenderModule & { group: any, stats: () => any }} */
export function createTrees(ctx, snow) {
  const { renderer, scene, quality, stage } = ctx, { trees } = stage, level = quality.level, shade = shadeOf(scene), soft = !!renderer.getContext().getContextAttributes()?.antialias;
  const twigs = twigSheet(level), uniforms = { tSnow: { value: snow }, uTwigs: { value: twigs } };
  const pictures = (() => { const models = [loadedSpruce('spruce', 0, 21, 'high'), loadedSpruce('candle', 0, 22, 'high'), frostedBirch(0, 23, 'high'), lump('ghost', 24, 'high'), lump('boulder', 25, 'high'), lump('stump', 26, 'high')], p = photograph(renderer, shade, models, uniforms); models.forEach((m) => m.dispose()); return p; })();

  const light = sunOnTrees(stage), twigsOnIce = markers(stage), records = new Float32Array((trees.n + twigsOnIce.length) * STRIDE);
  let n = 0;
  for (let i = 0; i < trees.n; i++) {
    const kind = trees.kind[i]; if (kind < KIND.spruce || kind > KIND.stump) continue;
    const seed = clamp01(trees.rot[i] / TAU) * 0.999, o = n++ * STRIDE;
    records[o] = trees.x[i]; records[o + 1] = trees.y[i] - 0.02; records[o + 2] = trees.z[i]; records[o + 3] = Math.floor(light[i * 2] * 63) + 0.98 * light[i * 2 + 1];
    records[o + 4] = trees.h[i]; records[o + 5] = kind === KIND.boulder ? trees.r[i] / trees.h[i] / 0.6 : lerp(0.86, 1.2, (seed * 53.3) % 1); records[o + 6] = kind + 0.99 * smoothstep(20, 1.5, trees.roadDist[i]); records[o + 7] = seed;
  }
  for (const [x, y, z, h, seed] of twigsOnIce) records.set([x, y, z, 63.98, h, 1.05, KIND.spruce + 0.98, seed], n++ * STRIDE);
  const cells = new Cells(records, n, 12, 18, 2.6), group = new THREE.Group(), near = new THREE.Vector4(), mid = new THREE.Vector4(), far = new THREE.Vector4(), always = new THREE.Vector4(-2, -1, 1e6, 2e6);
  /** @type {Batch[]} */ const batches = [];
  const batch = (geometry, material, capacity, order) => { const b = new Batch(geometry, material, capacity, order); batches.push(b); group.add(b.mesh); return b; };
  const material = (range, fine) => litMaterial(shade, {
    vertexHead: VERTEX_HEAD, vertex: VERTEX, fragmentHead: SNOW_LIGHT + SURFACE, fragment: LIGHT, uniforms: { ...uniforms, uRange: { value: range } },
    defines: { ...(fine ? { FINE: 1 } : {}), ...(fine && level !== 'low' ? { SPARKLE: 1 } : {}), ...(soft ? { SOFT_EDGES: 1 } : {}) }, side: THREE.DoubleSide, alphaToCoverage: soft,
  });
  const nearMaterial = material(near, true), midMaterial = material(mid, level !== 'low');
  const nearOf = [loadedSpruce('spruce', 0, 21, level), loadedSpruce('candle', 0, 22, level), frostedBirch(0, 23, level), lump('ghost', 24, level), lump('boulder', 25, level), lump('stump', 26, level)].map((g, k) => batch(g, nearMaterial, k > 3 ? 60 : 160, 1));
  const midOf = [loadedSpruce('spruce', 1, 21, level), loadedSpruce('candle', 1, 22, level), frostedBirch(1, 23, level), lump('ghost', 24, 'low')].map((g) => batch(g, midMaterial, 700, 2));
  const card = new THREE.InstancedBufferGeometry(); card.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); card.setIndex([0, 1, 2, 1, 3, 2]);
  const farMaterial = litMaterial(shade, {
    vertexHead: FAR.head, vertex: FAR.body, fragmentHead: SNOW_LIGHT + FAR.fragmentHead, fragment: FAR.fragment, side: THREE.DoubleSide, alphaToCoverage: soft, defines: soft ? { SOFT_EDGES: 1 } : {},
    uniforms: { uPicture: { value: pictures.colour }, uPictureLight: { value: pictures.light }, uPictureSize: { value: pictures.size }, uSheet: { value: pictures.sheet }, uRange: { value: far } },
  });
  const farOf = batch(card, farMaterial, 5000, 3);
  /** @type {Batch[]} */ const casters = [];
  const blind = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), depth = depthMaterial(shade, {
    vertexHead: VERTEX_HEAD, vertex: VERTEX, fragmentHead: 'uniform sampler2D uTwigs; varying vec2 vTwig;', fragment: 'if (vTwig.x > -0.5 && textureLod(uTwigs, vTwig, 3.0).a < 0.42) discard;', uniforms: { ...uniforms, uRange: { value: always } },
  });
  if (quality.shadows) for (const g of [spruceShadow('spruce', 21), spruceShadow('candle', 22), frostedBirch(2, 23, level), lump('ghost', 24, 'low'), lump('boulder', 25, 'low'), lump('stump', 26, 'low')]) {
    const b = batch(g, blind, 700, -40); b.mesh.customDepthMaterial = depth; b.mesh.castShadow = true; b.mesh.receiveShadow = false;
    // empty while the scene is drawn, filled only while the sun looks
    b.mesh.onBeforeShadow = () => { b.geometry.instanceCount = b.count; }; b.mesh.onAfterShadow = () => { b.geometry.instanceCount = 0; };
    casters.push(b);
  }

  const reach = REACH[level], horizon = Math.max(reach[3] + 20, Math.min(quality.drawDistance, 250)), frustum = new THREE.Frustum(), eye = new THREE.Vector3();
  const sun = SUN_DIR.clone(), sunRight = new THREE.Vector3(0, 1, 0).cross(sun).normalize(), sunUp = sun.clone().cross(sunRight);
  let mainCamera = null, sunLight = null, looked = false;
  const select = (camera) => {
    if (!looked) { looked = true; scene.traverse((/** @type {any} */ o) => { if (o.isDirectionalLight && o.castShadow) sunLight = o; }); }
    const main = !mainCamera || camera === mainCamera, detail = main ? 1 : 0.3, [a, b, c, d] = reach.map((v) => v * detail);
    shade.uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    const { planes } = viewPlanes(camera, frustum); eye.setFromMatrixPosition(camera.matrixWorld);
    // whoever can see the lake can see across it, to the trees on the other side
    const end = main ? lerp(horizon, horizon * 1.9, smoothstep(-115, -45, stage.survey.lakeAt(eye.x, eye.z))) : Math.min(horizon, 130);
    near.set(-2, -1, a, b); mid.set(a, b, c, d); far.set(c, d, end * 0.82, end);
    for (const q of batches) q.clear();
    const r = cells.records;
    for (const cell of cells.look(eye, end, planes)) for (let i = cells.from(cell), to = cells.to(cell); i < to; i++) {
      const o = i * STRIDE, x = r[o], y = r[o + 1], z = r[o + 2], h = r[o + 4];
      if (!cells.whole[cell]) { let out = false; for (let p = 0; p < 6 && !out; p++) { const { normal: q, constant: k } = planes[p], foot = q.x * x + q.y * y + q.z * z + k; out = Math.max(foot, foot + q.y * h) < -2.6; } if (out) continue; }
      const kind = (r[o + 6] | 0) - KIND.spruce; let q = (x - eye.x) ** 2 + (z - eye.z) ** 2; if (q > end * end) continue;
      if (h < 2) q *= 4.84;
      if (kind > 3) { if (q < c * c * 4) nearOf[kind].add(r, i); else farOf.add(r, i); continue; }
      if (q < b * b) nearOf[kind].add(r, i);
      if (q > a * a && q < d * d) midOf[kind].add(r, i);
      if (q > c * c) farOf.add(r, i);
    }
    if (main && sunLight && casters.length) {
      const box = sunLight.target.position, e = sunLight.shadow.camera.right, reachUp = 86, x0 = Math.min(box.x - e, box.x - e + sun.x * reachUp) - 6, x1 = Math.max(box.x + e, box.x + e + sun.x * reachUp) + 6, z0 = Math.min(box.z - e, box.z - e + sun.z * reachUp) - 6, z1 = Math.max(box.z + e, box.z + e + sun.z * reachUp) + 6;
      const gx0 = Math.max(0, Math.floor((x0 - cells.minX) / cells.size)), gx1 = Math.min(cells.nx - 1, Math.floor((x1 - cells.minX) / cells.size)), gz0 = Math.max(0, Math.floor((z0 - cells.minZ) / cells.size)), gz1 = Math.min(cells.nz - 1, Math.floor((z1 - cells.minZ) / cells.size)), long = 1 / sun.y;
      for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) for (let cell = gz * cells.nx + gx, i = cells.from(cell), to = cells.to(cell); i < to; i++) {
        const o = i * STRIDE, x = r[o], y = r[o + 1], z = r[o + 2], h = r[o + 4], rx = x - box.x, ry = y - box.y, rz = z - box.z, v = rx * sunUp.x + ry * sunUp.y + rz * sunUp.z;
        if (Math.abs(rx * sunRight.x + rz * sunRight.z) > e + 2.5 || v > e + 2.5 || v + h * sunUp.y < -e - 2.5 || Math.abs(rx * sun.x + ry * sun.y + rz * sun.z) > 86) continue;
        // no use drawing a shadow that falls where nobody is looking
        const tx = x - sun.x * h * long, tz = z - sun.z * h * long; let out = false;
        for (let p = 0; p < 6 && !out; p++) { const { normal: q, constant: k } = planes[p], foot = q.x * x + q.y * y + q.z * z + k; out = Math.max(foot, foot + q.y * h, q.x * tx + q.y * (y - 2) + q.z * tz + k) < -3.2; }
        if (!out) casters[(r[o + 6] | 0) - KIND.spruce].add(r, i);
      }
    }
    for (const q of batches) q.commit();
    for (const q of casters) q.geometry.instanceCount = 0;
  };
  const grove = new Grove(select); grove.name = 'winter wood'; grove.add(group); scene.add(grove);
  const close = [];
  return {
    group: grove,
    update(dt, run, view, camera) { mainCamera = camera || null; shade.uniforms.uTime.value = view ? view.time : shade.uniforms.uTime.value + dt; },
    /** A knock on a trunk goes all the way up, and everything that lay on the branches comes down */
    onEvents(events, run) {
      for (const e of events) {
        if (e.type !== 'impact' || e.what !== 'tree' || e.speed < 1.5) continue;
        const { pos, yaw } = run.car, c = Math.cos(yaw), s = Math.sin(yaw), dx = e.dir.x * c + e.dir.z * s, dz = -e.dir.x * s + e.dir.z * c;
        let best = -1, least = 9;
        for (const i of stage.treesNear(pos.x + dx * 1.6, pos.z + dz * 1.6, 1.8, close)) { const q = Math.hypot(trees.x[i] - pos.x - dx * 1.6, trees.z[i] - pos.z - dz * 1.6); if (trees.kind[i] >= KIND.spruce && trees.kind[i] <= KIND.birch && q < least) { least = q; best = i; } }
        if (best < 0) continue;
        shade.uniforms.uHit.value.set(trees.x[best], trees.z[best], shade.uniforms.uTime.value, Math.min(1, e.speed / 9)); shade.uniforms.uHitDir.value.set(dx, dz);
      }
    },
    reset() { shade.uniforms.uHit.value.set(0, 0, -99, 0); },
    stats: () => batches.map((b) => [b.count, b.geometry.index.count / 3]),
    dispose() {
      scene.remove(grove); for (const b of batches) b.dispose();
      for (const m of [nearMaterial, midMaterial, farMaterial, blind, depth]) m.dispose();
      pictures.dispose(); twigs.dispose();
    },
  };
}
