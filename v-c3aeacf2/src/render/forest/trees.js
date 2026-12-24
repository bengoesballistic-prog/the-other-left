// The trees: three levels of model per kind, picked afresh for every view.
//   near : full trunk with roots and relief, every dead twig, a crown of folded branch cards
//   mid  : slimmer trunk, fewer and larger branches
//   far  : one flat picture turned to the viewer, photographed from the near model at load time
// Neighbouring levels overlap by some metres and trade places pixel by pixel, which reads as nothing at all.
import * as THREE from '../../../vendor/three.module.js';
import { litMaterial, depthMaterial, LEAF_GLSL } from './shade.js';
import { KIND, TRUNK_VERTEX, CARD_VERTEX, SWAP, SWAP_GLSL, packSlope, trunkGeometry, cardGeometry, cardsFor, RINGS_NEAR, RINGS_MID, RINGS_FAR } from './shape.js';
import { Batch, Cells, STRIDE, viewPlanes } from './cells.js';
import { BARK } from './bark.js';
import { clamp01, smoothstep, lerp, TAU } from '../../core/math.js';

/** What every surface hands to the light, and how the light answers. */
export const SURFACE_GLSL = /* glsl */ `
  struct Surface { vec3 colour; vec3 normal; float shade; float glow; float alpha; };
  // no two trees quite the same colour; seed in, multiplier out
  vec3 treeTint(float seed, float leafy) {
    float a = fract(seed * 23.7), b = fract(seed * 41.3);
    vec3 warm = mix(vec3(0.90, 0.97, 1.02), vec3(1.14, 1.04, 0.84), b);
    return mix(vec3(1.0), warm, 0.35 + 0.65 * leafy) * mix(0.78, 1.16, a);
  }
  // "above" = metres over the forest floor, "open" = how much sky is overhead
  vec3 shine(Surface s, float above, float open, float taps) {
    vec3 view = normalize(vWorld - uEye);
    float sun = sunReaches(above, taps), facing = dot(s.normal, uSun);
    float front = mix(max(facing, 0.0), clamp(facing * 0.72 + 0.28, 0.0, 1.0), step(0.001, s.glow));
    // looking toward the sun, leaves light up from behind
    float toward = clamp(dot(view, uSun) * 0.5 + 0.5, 0.0, 1.0);
    float through = s.glow * (0.12 + 0.85 * toward * toward * toward * toward);
    vec3 direct = s.colour * front * mix(1.0, s.shade, 0.55) + s.colour * vec3(1.18, 1.16, 0.55) * through * mix(0.35, 1.0, s.shade);
    float sky = mix(mix(0.34, 1.0, open), 1.0, smoothstep(4.0, 15.0, above)) * s.shade;
    return direct * sun * sunColour() + s.colour * softLight(s.normal) * sky;
  }
`;

const TRUNK_SURFACE = /* glsl */ `
  uniform sampler2DArray uBark; uniform sampler2DArray uRelief;
  varying vec3 vBark; varying vec4 vTree; varying vec3 vNormalW; varying vec2 vCut; varying float vSwap;
  Surface trunkSurface() {
    float kind = floor(vTree.x + 0.5), seed = vTree.z, up = vBark.z;      // interpolation is never quite exact
    vec3 n = normalize(vNormalW);
    vec2 uv = vTree.w > 0.5 ? vCut : vBark.xy, gx = dFdx(uv), gy = dFdy(uv);
    float layer = vTree.w > 0.5 ? ${BARK.rings}.0 : kind == 1.0 ? ${BARK.pine}.0 : kind == 2.0 ? ${BARK.birch}.0 : kind == 3.0 ? ${BARK.dead}.0 : ${BARK.spruce}.0;
    vec4 c = textureGrad(uBark, vec3(uv, layer), gx, gy);
    // from thirty metres on nobody can see the relief
    #ifdef NO_RELIEF
      #define RELIEF(l) vec3(0.5)
    #else
      #define RELIEF(l) textureGrad(uRelief, vec3(uv, l), gx, gy).rgb
    #endif
    vec3 r = RELIEF(layer);
    float patchy = 0.5 + 0.5 * sin(vWorld.x * 3.1 + vWorld.y * 4.7 + seed * 50.0) * sin(vWorld.z * 3.7 - vWorld.y * 2.9 + seed * 90.0);
    if (vTree.w < 0.5) {
      if (kind == 1.0) {               // pines turn from grey plates to orange paper as they rise
        float t = smoothstep(2.4, 6.0, up + 2.4 * (c.a - 0.5) + patchy);
        if (t > 0.0) { c = mix(c, textureGrad(uBark, vec3(uv, ${BARK.pineTop}.0), gx, gy), t); r = mix(r, RELIEF(${BARK.pineTop}.0), t); }
      } else if (kind == 2.0) {        // old birch feet are black and cracked
        float t = smoothstep(1.25, 0.10, up + 0.9 * (patchy - 0.5) + 0.5 * (c.a - 0.5));
        if (t > 0.0) { vec4 f = textureGrad(uBark, vec3(uv, ${BARK.pine}.0), gx, gy); c = mix(c, vec4(f.rgb * 0.55, f.a), t); r = mix(r, RELIEF(${BARK.pine}.0), t); }
      }
      // moss climbs the shady side of the foot
      float shady = 0.5 - 0.5 * dot(n.xz, normalize(uSun.xz));
      float reachUp = mix(0.25, 1.5, fract(seed * 7.7)) * (0.45 + 0.75 * shady);
      float m = smoothstep(0.0, 0.32, (reachUp - up) / (reachUp + 0.2) + 0.55 * (patchy - 0.5) + 0.35 * (c.a - 0.6)) * (kind == 2.0 ? 0.6 : 1.0);
      if (m > 0.0) { c = mix(c, textureGrad(uBark, vec3(uv, ${BARK.moss}.0), gx, gy), m); r = mix(r, RELIEF(${BARK.moss}.0), m); }
    } else c.rgb = mix(c.rgb, vec3(0.20, 0.185, 0.165), kind == 3.0 ? 0.75 : 0.45);
    vec3 t3 = normalize(cross(n, vec3(0.0, 1.0, 0.0)) + vec3(0.0001, 0.0, 0.0)), b3 = cross(t3, n);
    vec2 bump = r.xy * 2.0 - 1.0;
    Surface s;
    s.normal = normalize(n * sqrt(max(0.05, 1.0 - dot(bump, bump))) + t3 * bump.x + b3 * bump.y);
    s.colour = c.rgb * treeTint(seed, 0.0) * mix(0.86, 1.08, patchy);
    s.shade = mix(0.55, 1.0, c.a) * mix(0.45, 1.0, smoothstep(-0.05, 0.55, up));
    s.glow = 0.0; s.alpha = 1.0;
    return s;
  }`;

const CARD_SURFACE = /* glsl */ `
  ${LEAF_GLSL}
  varying vec3 vLeafUv; varying vec3 vNormalW; varying vec4 vTree; varying vec3 vCard; varying float vSwap;
  Surface cardSurface() {
    vec4 t = leafTexel(vLeafUv);
    Surface s;
    s.alpha = leafEdge(t.a);
    s.normal = normalize(vNormalW);
    #if PART == 0
      s.colour = t.rgb * treeTint(vTree.z, 0.0); s.shade = 0.9; s.glow = 0.0;
      if (abs(vTree.x - 1.0) < 0.5) s.colour *= mix(vec3(1.0), vec3(1.75, 1.0, 0.62), smoothstep(4.0, 8.0, vTree.w));
    #else
      s.colour = t.rgb * treeTint(vTree.z, 1.0) * mix(0.82, 1.14, vCard.z); s.shade = vCard.x; s.glow = vCard.y;
    #endif
    return s;
  }`;

/** Flat picture of a tree, always turned to face the eye. */
const FAR_VERTEX = {
  head: /* glsl */ `
    attribute vec4 iPos; attribute vec4 iDim;
    varying vec2 vPic; varying vec4 vTree; varying vec3 vRight; varying vec3 vBack; varying float vSwap;
    ${SWAP_GLSL}
    uniform vec4 uSheet[4];   // per kind: first picture, how many, half width / height, pictures across`,
  body: /* glsl */ `
    float kind = floor(iDim.z), seed = iDim.w, h = iDim.x;
    vec4 sheet = uSheet[int(kind)];
    vec3 back = vec3(uEye.x - iPos.x, 0.0, uEye.z - iPos.z); float d = length(back); back /= max(d, 0.001);
    vec3 right = vec3(back.z, 0.0, -back.x);
    float flip = fract(seed * 77.7) > 0.5 ? 1.0 : -1.0, k = position.y;
    float gust = sin(uTime * 0.83 + dot(iPos.xz, vec2(0.11, 0.07)));
    worldPos = iPos.xyz + right * (position.x * sheet.z * h) + vec3(uWind.x, 0.0, uWind.y) * gust * k * k * h * 0.007;
    worldPos.y += (k * 1.03 - 0.02) * h;
    worldNormal = back;
    float open = fract(iDim.z), some = max(1.0, sheet.y * 0.5);      // roadside trees have pictures of their own
    float cell = sheet.x + (open > 0.5 ? 0.0 : floor(sheet.y * 0.5)) + floor(fract(seed * 5.71) * some);
    vPic = vec2((cell + 0.5 + position.x * 0.5 * flip) / sheet.w, k);
    vTree = vec4(kind, open, seed, k * h);
    vRight = right * flip; vBack = back;
    vSwap = swapAt(d, seed);`,
};
const FAR_SURFACE = /* glsl */ `
  uniform sampler2D uPicture; uniform sampler2D uPictureLight; uniform vec2 uPictureSize;
  varying vec2 vPic; varying vec4 vTree; varying vec3 vRight; varying vec3 vBack; varying float vSwap;
  Surface farSurface() {
    vec4 c = texture2D(uPicture, vPic), l = texture2D(uPictureLight, vPic);
    vec2 dx = dFdx(vPic) * uPictureSize, dy = dFdy(vPic) * uPictureSize;
    float a = c.a * (1.0 + 0.12 * max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))));
    #ifdef SOFT_EDGES
      a = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0); if (a < 0.02) discard;
    #else
      if (a < 0.5) discard; a = 1.0;
    #endif
    Surface s;
    vec3 n = vec3(l.xy * 2.0 - 1.0, 0.0); n.z = sqrt(max(0.02, 1.0 - dot(n.xy, n.xy)));
    s.normal = normalize(vRight * n.x + vec3(0.0, n.y, 0.0) + vBack * n.z);
    s.colour = c.rgb * treeTint(vTree.z, step(0.02, l.a)); s.shade = l.b; s.glow = l.a; s.alpha = a;
    return s;
  }`;

const light = (surface, taps, above) => /* glsl */ `
  Surface s = ${surface}();
  ${SWAP}
  gl_FragColor = vec4(shine(s, ${above}, vTree.y, ${taps}), s.alpha);`;

/** Models for one level of detail. */
export function treeModels(level) {
  const n = { low: [9, 26, 42, 30, 26], medium: [12, 40, 90, 54, 44], high: [16, 54, 124, 70, 60] }[level];
  const [sides, twigs, spruce, pine, birch] = n;
  return {
    near: {
      trunk: () => trunkGeometry(sides, RINGS_NEAR),
      twigs: () => cardGeometry(cardsFor('twigs', twigs, 1, 31), 2, false),
      spruce: () => cardGeometry(cardsFor('spruce', spruce, level === 'low' ? 1.18 : 1, 32), 2, true, level === 'low' ? [0.7] : level === 'medium' ? [0.34, 0.6, 0.86] : [0.25, 0.45, 0.66, 0.88]),
      pine: () => cardGeometry(cardsFor('pine', pine, level === 'low' ? 1.45 : 1.2, 33), 1, true),
      birch: () => cardGeometry(cardsFor('birch', birch, level === 'low' ? 1.2 : 1, 34), 3, false),
    },
    mid: {
      trunk: () => trunkGeometry(level === 'low' ? 5 : 7, RINGS_MID),
      twigs: () => cardGeometry(cardsFor('twigs', level === 'low' ? 8 : 18, 1.2, 31), 1, false),
      spruce: () => cardGeometry(cardsFor('spruce', level === 'high' ? 60 : level === 'medium' ? 50 : 28, 1.2, 32), 1, true, level === 'low' ? [] : [0.62]),
      pine: () => cardGeometry(cardsFor('pine', level === 'low' ? 18 : 36, level === 'low' ? 1.75 : 1.45, 33), 1, false),
      birch: () => cardGeometry(cardsFor('birch', level === 'low' ? 13 : 20, 1.32, 34), 2, false),
    },
    shadow: {
      trunk: () => trunkGeometry(5, RINGS_FAR),
      trunkFar: () => trunkGeometry(4, [[-0.45, 0], [0, 0.35], [0, 1]]),
      spruce: () => cardGeometry(cardsFor('spruce', level === 'low' ? 13 : 20, 1.2, 32), 1, false),
      pine: () => cardGeometry(cardsFor('pine', 12, 1.7, 33), 1, false),
      birch: () => cardGeometry(cardsFor('birch', 12, 1.2, 34), 1, false),
    },
  };
}
const PART = { twigs: 0, spruce: 1, pine: 2, birch: 3 };

/** @param {boolean} fine shadow edges filtered with five samples instead of one @param {boolean} relief */
export function trunkMaterial(shade, bark, range, fine, relief) {
  return litMaterial(shade, {
    vertexHead: TRUNK_VERTEX.head, vertex: `${TRUNK_VERTEX.body}\n vNormalW = worldNormal;`,
    fragmentHead: SURFACE_GLSL + TRUNK_SURFACE, fragment: light('trunkSurface', fine ? '2.0' : '1.0', 'vBark.z'),
    uniforms: { uBark: { value: bark.colour }, uRelief: { value: bark.relief }, uRange: { value: range } }, defines: { CASTS_ITSELF: 1, ...(relief ? {} : { NO_RELIEF: 1 }) },
  });
}
export function cardMaterial(shade, leaf, part, range, soft) {
  return litMaterial(shade, {
    vertexHead: CARD_VERTEX.head, vertex: CARD_VERTEX.body,
    fragmentHead: SURFACE_GLSL + CARD_SURFACE, fragment: light('cardSurface', '1.0', 'vTree.w'),
    uniforms: { uLeaf: { value: leaf.texture }, uRange: { value: range } },
    defines: { PART: PART[part], ...(soft ? { SOFT_EDGES: 1 } : {}) }, side: THREE.DoubleSide, alphaToCoverage: soft,
  });
}
/** Vertex and surface code for the camera that photographs the near models (see impostors.js). */
export const PHOTO = { SURFACE_GLSL, TRUNK_SURFACE, CARD_SURFACE, TRUNK_VERTEX, CARD_VERTEX, PART };

/** Rise of the ground per metre toward +x and +z, straight from the height grid. */
export function slopeAt(stage, x, z) {
  const { nx, nz, h } = stage.grid, gx = Math.min(nx - 2, Math.max(1, Math.round(x - stage.minX))), gz = Math.min(nz - 2, Math.max(1, Math.round(z - stage.minZ))), g = gz * nx + gx;
  return [(h[g + 1] - h[g - 1]) / 2, (h[g + nx] - h[g - nx]) / 2];
}

/** eight numbers per tree, in the order the shaders read them */
export function treeRecords(stage) {
  const { trees } = stage, out = new Float32Array(trees.n * STRIDE);
  for (let i = 0; i < trees.n; i++) {
    const o = i * STRIDE, [gx, gz] = slopeAt(stage, trees.x[i], trees.z[i]);
    out[o] = trees.x[i]; out[o + 1] = trees.y[i]; out[o + 2] = trees.z[i]; out[o + 3] = packSlope(gx, gz);
    out[o + 4] = trees.h[i]; out[o + 5] = trees.r[i];
    out[o + 6] = trees.kind[i] + 0.99 * lerp(1, 0, smoothstep(1.5, 15, trees.roadDist[i]));
    // the way a tree is turned is as random as any number, so it doubles as its seed
    out[o + 7] = clamp01(trees.rot[i] / TAU) * 0.999;
  }
  return out;
}

/** metres: near models fade out over [0,1], mid over [2,3] */
const REACH = { low: [15, 20, 42, 52], medium: [24, 31, 62, 74], high: [36, 45, 88, 104] };

/**
 * @param {import('../../types').RenderCtx} ctx
 * @param {ReturnType<typeof import('./shade.js').createShade>} shade
 * @param {{ colour: any, relief: any }} bark
 * @param {{ texture: any, size: number }} leaf
 * @param {any} pictures from impostors.js
 * @param {boolean} soft edges drawn with multisample coverage
 */
export function createTrees(ctx, shade, bark, leaf, pictures, soft) {
  const { stage, quality } = ctx, level = quality.level, trees = stage.trees;
  const reach = [...REACH[level]];
  // beyond this the haze has swallowed everything anyway
  const horizon = Math.max(reach[3] + 20, Math.min(quality.drawDistance, 260));
  // shared with the shaders and rewritten for every view
  const near = new THREE.Vector4(), mid = new THREE.Vector4(), far = new THREE.Vector4();

  // boulders are not tree-shaped and live in litter.js
  const all = treeRecords(stage), keep = [];
  for (let i = 0; i < trees.n; i++) if (trees.kind[i] !== KIND.boulder && trees.kind[i] <= KIND.stump) keep.push(i);
  const records = new Float32Array(keep.length * STRIDE);
  keep.forEach((t, i) => { for (let k = 0; k < STRIDE; k++) records[i * STRIDE + k] = all[t * STRIDE + k]; });
  const cells = new Cells(records, keep.length, 12, 22, 2.5);

  const models = treeModels(level), group = new THREE.Group();
  /** @type {Batch[]} */
  const batches = [];
  const batch = (geometry, material, capacity, order) => { const b = new Batch(geometry, material, capacity, order); batches.push(b); group.add(b.mesh); return b; };
  const crowns = /** @type {const} */ (['spruce', 'pine', 'birch']);
  const nearTrunk = batch(models.near.trunk(), trunkMaterial(shade, bark, near, level === 'high', true), 420, -30);
  const midTrunk = batch(models.mid.trunk(), trunkMaterial(shade, bark, mid, false, false), 1200, -20);
  const nearTwigs = batch(models.near.twigs(), cardMaterial(shade, leaf, 'twigs', near, soft), 420, 11);
  const midTwigs = batch(models.mid.twigs(), cardMaterial(shade, leaf, 'twigs', mid, soft), 1000, 13);
  const nearCrown = crowns.map((k) => batch(models.near[k](), cardMaterial(shade, leaf, k, near, soft), 300, 10));
  const midCrown = crowns.map((k) => batch(models.mid[k](), cardMaterial(shade, leaf, k, mid, soft), 900, 12));

  const card = new THREE.InstancedBufferGeometry();
  card.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  card.setIndex([0, 1, 2, 1, 3, 2]);
  const farMaterial = litMaterial(shade, {
    vertexHead: FAR_VERTEX.head, vertex: FAR_VERTEX.body, fragmentHead: SURFACE_GLSL + FAR_SURFACE, fragment: light('farSurface', '1.0', 'vTree.w'),
    uniforms: { uPicture: { value: pictures.colour }, uPictureLight: { value: pictures.light }, uPictureSize: { value: new THREE.Vector2(pictures.width, pictures.height) }, uSheet: { value: pictures.sheet }, uRange: { value: far } },
    defines: { CASTS_ITSELF: 1, ...(soft ? { SOFT_EDGES: 1 } : {}) }, side: THREE.DoubleSide, alphaToCoverage: soft,
  });
  const farTrees = batch(card, farMaterial, 5000, 20);

  // ---- shadows: their own lists, because trees behind you still throw shadows in front of you
  /** @type {Batch[]} */
  const casters = [];
  const always = new THREE.Vector4(-2, -1, 1e6, 2e6);
  if (quality.shadows) {
    // trunks are drawn from behind, so the lit bark never falls into its own shadow
    const caster = (geometry, material, capacity, side = /** @type {any} */ (THREE.DoubleSide)) => {
      const b = batch(geometry, new THREE.MeshBasicMaterial({ side }), capacity, -40);
      b.mesh.customDepthMaterial = material; b.mesh.castShadow = true; b.mesh.receiveShadow = false;
      // empty while the scene is drawn, filled only while the sun looks
      b.mesh.onBeforeShadow = () => { b.geometry.instanceCount = b.count; };
      b.mesh.onAfterShadow = () => { b.geometry.instanceCount = 0; };
      casters.push(b);
      return b;
    };
    caster(models.shadow.trunk(), depthMaterial(shade, { vertexHead: TRUNK_VERTEX.head, vertex: TRUNK_VERTEX.body, uniforms: { uRange: { value: always } } }), 900, THREE.FrontSide);
    for (const k of crowns) {
      caster(models.shadow[k](), depthMaterial(shade, {
        vertexHead: CARD_VERTEX.head, vertex: CARD_VERTEX.body, defines: { PART: PART[k] },
        fragmentHead: 'uniform sampler2DArray uLeaf; varying vec3 vLeafUv;', fragment: 'if (textureLod(uLeaf, vLeafUv, 3.4).a < 0.5) discard;',      // a shadow texel is about 4 cm
        uniforms: { uLeaf: { value: leaf.texture }, uRange: { value: always } },
      }), 700);
    }
  }

  const frustum = new THREE.Frustum(), eye = new THREE.Vector3();
  const sunRight = new THREE.Vector3(0, 1, 0).cross(shade.uniforms.uSun.value).normalize(), sunUp = shade.uniforms.uSun.value.clone().cross(sunRight);
  const flat = 1 / shade.uniforms.uSun.value.y;

  return {
    group, records, cells, batches, casters, horizon, reach, eye, frustum,
    /** Move the borders between near, mid and far models, metres: near ends in [a, b], mid in [c, d]. */
    setReach(a, b, c, d) { [a, b, c, d].forEach((v, i) => { reach[i] = v; }); },
    /**
     * Fill every list for one camera.
     * @param {any} camera
     * @param {{ x: number, y: number, z: number, extent: number } | null} box what the sun's shadow map covers, null = no shadows in this view
     * @param {number} [detail] 1 = full; less brings every border closer, for small pictures such as the mirrors
     */
    select(camera, box, detail = 1) {
      const [a, b2, c2, d2] = reach.map((v) => v * detail), end2 = detail < 1 ? Math.min(horizon, 130) : horizon;
      near.set(-2, -1, a, b2); mid.set(a, b2, c2, d2); far.set(c2, d2, end2 * 0.86, end2);
      viewPlanes(camera, frustum);
      const planes = frustum.planes;
      eye.setFromMatrixPosition(camera.matrixWorld);
      for (const b of batches) b.clear();
      const r = cells.records, n1 = b2 ** 2, m0 = a ** 2, m1 = d2 ** 2, f0 = c2 ** 2, f1 = end2 * end2, wide = 2.6;
      for (const cell of cells.look(eye, end2, planes)) {
        const whole = cells.whole[cell];
        for (let i = cells.from(cell), end = cells.to(cell); i < end; i++) {
          const o = i * STRIDE, x = r[o], y = r[o + 1], z = r[o + 2], h = r[o + 4];
          if (!whole) {
            let out = false;
            for (let p = 0; p < 6; p++) {
              const { normal: q, constant: k } = planes[p], foot = q.x * x + q.y * y + q.z * z + k;
              if (Math.max(foot, foot + q.y * h) < -wide) { out = true; break; }
            }
            if (out) continue;
          }
          const d = (x - eye.x) ** 2 + (z - eye.z) ** 2, kind = r[o + 6] | 0;
          if (d > f1) continue;
          if (d < n1) {
            nearTrunk.add(r, i);
            if (kind < KIND.dead) nearCrown[kind].add(r, i);
            if (kind !== KIND.stump) nearTwigs.add(r, i);
          }
          if (d > m0 && d < m1) {
            midTrunk.add(r, i);
            if (kind < KIND.dead) midCrown[kind].add(r, i);
            if (kind !== KIND.stump && kind !== KIND.birch) midTwigs.add(r, i);
          }
          if (d > f0 && kind !== KIND.stump) farTrees.add(r, i);
        }
      }
      if (box && casters.length) {
        const e = box.extent, [trunk, ...tops] = casters, su = sunRight, sv = sunUp, sd = shade.uniforms.uSun.value;
        const x0 = box.x - e * 1.6 - 4, x1 = box.x + e * 1.6 + 4, z0 = box.z - e * 1.6 - 4, z1 = box.z + e * 1.6 + 4;
        const gx0 = Math.max(0, Math.floor((x0 - cells.minX) / cells.size)), gx1 = Math.min(cells.nx - 1, Math.floor((x1 - cells.minX) / cells.size));
        const gz0 = Math.max(0, Math.floor((z0 - cells.minZ) / cells.size)), gz1 = Math.min(cells.nz - 1, Math.floor((z1 - cells.minZ) / cells.size));
        for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
          const cell = gz * cells.nx + gx;
          for (let i = cells.from(cell), end = cells.to(cell); i < end; i++) {
            const o = i * STRIDE, x = r[o], y = r[o + 1], z = r[o + 2], h = r[o + 4];
            const rx = x - box.x, ry = y - box.y, rz = z - box.z;
            if (Math.abs(rx * su.x + ry * su.y + rz * su.z) > e + 2.5) continue;
            const v = rx * sv.x + ry * sv.y + rz * sv.z;
            if (v > e + 2.5 || v + h * sv.y < -e - 2.5) continue;
            // no use drawing a shadow that falls where nobody is looking
            const tx = x - sd.x * h * flat, tz = z - sd.z * h * flat;
            let out = false;
            for (let p = 0; p < 6; p++) {
              const { normal: q, constant: k } = planes[p], foot = q.x * x + q.y * y + q.z * z + k;
              if (Math.max(foot, foot + q.y * h, q.x * tx + q.y * y + q.z * tz + k) < -wide - 1) { out = true; break; }
            }
            if (out) continue;
            const kind = r[o + 6] | 0;
            trunk.add(r, i);
            if (kind < KIND.dead) tops[kind].add(r, i);
          }
        }
      }
      for (const b of batches) b.commit();
      for (const b of casters) b.geometry.instanceCount = 0;
    },
    dispose() {
      for (const b of batches) { b.dispose(); b.mesh.material.dispose(); b.mesh.customDepthMaterial?.dispose(); }
    },
  };
}
