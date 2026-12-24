// What a tree looks like, as shader code. Trunks, branches, shadows and impostors all call the same functions,
// so a branch always starts on its trunk. One small mesh per kind is bent into a different tree for every
// instance by its seed: no two alike, and hardly any draw calls.
//
// Per tree:  iPos = ground x, y, z, and the slope of the ground there (packSlope).
//            iDim = height, radius at bumper height, kind + openness * 0.99, seed 0..1 (which is also how far it is turned).
// Openness is how much sky the tree sees: 1 at the roadside, 0 deep in the forest.
import * as THREE from '../../../vendor/three.module.js';
import { Rng } from '../../core/math.js';
import { LEAF } from './foliage.js';

export const KIND = Object.freeze({ spruce: 0, pine: 1, birch: 2, dead: 3, boulder: 4, stump: 5 });

/** Rise of the ground per metre toward +x and +z, squeezed into one number that survives 32-bit floats. */
export function packSlope(gx, gz) {
  const q = (v) => Math.round((Math.min(1.2, Math.max(-1.2, v)) / 2.4 + 0.5) * 1023);
  return q(gx) * 1024 + q(gz);
}
export const FLAT = packSlope(0, 0);
export const SLOPE_GLSL = /* glsl */ `
  vec2 groundSlope(float f) { float a = floor(f / 1024.0); return (vec2(a, f - a * 1024.0) / 1023.0 - 0.5) * 2.4; }`;

export const SWAP_GLSL = /* glsl */ `
  uniform vec4 uRange;     // fade in from x to y, out from z to w, metres from the eye
  // every tree changes over at its own distance inside the range, and quickly, so few are ever caught between two models
  float swapAt(float d, float seed) {
    float s = fract(seed * 31.7);
    float in0 = mix(uRange.x, uRange.x + (uRange.y - uRange.x) * 0.62, s), in1 = in0 + (uRange.y - uRange.x) * 0.38;
    float out0 = mix(uRange.z, uRange.z + (uRange.w - uRange.z) * 0.62, s), out1 = out0 + (uRange.w - uRange.z) * 0.38;
    return d < in1 ? clamp((d - in0) / (in1 - in0), 0.0, 1.0) - 1.0 : clamp((d - out0) / (out1 - out0), 0.0, 1.0);
  }`;

export const TREE_GLSL = /* glsl */ `
  attribute vec4 iPos; attribute vec4 iDim;
  uniform vec4 uHit; uniform vec2 uHitDir;
  ${SWAP_GLSL}
  #define TREE_KIND floor(iDim.z)
  #define TREE_OPEN fract(iDim.z)
  #define TREE_SEED iDim.w
  #define TREE_SPIN (iDim.w * PI2)
  ${SLOPE_GLSL}

  // trunks lean a little, wander a little, and move with the wind high up
  vec2 trunkAxis(float y) {
    float h = iDim.x, s = TREE_SEED, k = max(y, 0.0) / h, a = s * 97.0;
    float loose = TREE_KIND == 0.0 ? 0.6 : TREE_KIND == 5.0 ? 0.0 : 1.35;
    vec2 lean = vec2(cos(a), sin(a)) * (0.006 + 0.03 * fract(s * 13.7)) * h * k * k * loose;
    vec2 wander = vec2(sin(y * 0.55 + a * 1.7), cos(y * 0.47 + a * 2.3)) * 0.045 * loose * smoothstep(0.4, 3.5, y);
    float gust = sin(uTime * 0.83 + dot(iPos.xz, vec2(0.11, 0.07))) + 0.45 * sin(uTime * 1.91 + a);
    // whoever has just been driven into shivers from the foot up, the top lagging behind
    float since = uTime - uHit.z, struck = step(distance(iPos.xz, uHit.xy), 0.05) * step(0.0, since);
    vec2 shiver = uHitDir * struck * uHit.w * exp(-1.9 * since) * sin(since * 19.0 - k * 4.0) * (0.004 * smoothstep(0.0, 1.0, y) + k * (1.0 - 0.3 * k)) * 0.5;
    return lean + wander + uWind * gust * k * k * h * 0.007 + shiver;
  }
  // r is the collision radius: true at bumper height, flaring into roots below and thinning above
  float trunkRadius(float y, float ang) {
    float h = iDim.x, r = iDim.y, s = TREE_SEED, kind = TREE_KIND, k = clamp((y - 0.5) / h, 0.0, 1.0);
    float thin = kind == 0.0 ? 1.0 - 0.95 * pow(k, 0.92) : kind == 1.0 ? 1.0 - 0.86 * pow(k, 1.35) : kind == 2.0 ? 1.0 - 0.96 * pow(k, 0.95) : kind == 3.0 ? 1.0 - 0.55 * k : 1.0;
    float lobes = floor(4.0 + s * 2.99);
    float root = 0.5 + 0.5 * sin(ang * lobes + s * 50.0 + 1.1 * sin(ang + s * 20.0));
    float flare = exp(-(y > 0.0 ? y / (0.085 + 0.22 * r) : -y / 0.35)) * (kind == 2.0 ? 0.55 : 1.0);
    float bumps = 0.035 * sin(ang * 2.0 + y * 1.3 + s * 30.0) + 0.025 * sin(ang * 3.0 - y * 2.3 + s * 70.0) + 0.018 * sin(ang * 7.0 + y * 5.1 + s * 11.0);
    return r * max(thin, 0.03) * (1.0 + bumps + flare * (0.24 + 0.74 * root * root));
  }
  float crownBase() {
    float h = iDim.x, s = fract(TREE_SEED * 17.31);
    // some spruces by the road keep their skirts; those inside have lost everything the sun cannot reach
    float low = mix(mix(0.33, 0.45, s), mix(0.13, 0.40, s), TREE_OPEN * TREE_OPEN);
    return h * (TREE_KIND == 0.0 ? low : TREE_KIND == 1.0 ? mix(0.56, 0.70, s) : mix(0.24, 0.40, s));
  }
`;

/** Bark. position = (angle 0..1, metres, share of the height); `end` = 1 on the rim of the cut top, 2 in its middle. */
export const TRUNK_VERTEX = {
  head: /* glsl */ `
    ${TREE_GLSL}
    attribute float end;
    varying vec3 vBark;      // u, v, metres above ground
    varying vec4 vTree;      // kind, openness, seed, end grain 0/1
    varying vec3 vNormalW;
    varying vec2 vCut;
    varying float vSwap;`,
  body: /* glsl */ `
    float h = iDim.x, kind = TREE_KIND, seed = TREE_SEED;
    float ang = position.x * PI2, y = min(position.y + position.z * h, h);
    if (kind == 5.0 && position.y > 0.3) y = h;
    // a snapped trunk ends in splinters, a sawn one in a slightly slanted cut
    float ragged = kind == 3.0 ? 0.10 + 0.55 * hash1(floor(position.x * 13.0) + seed * 91.0) : 0.05 * sin(ang + seed * 40.0);
    if (end > 0.5 || (position.z > 0.99)) y -= kind == 3.0 || kind == 5.0 ? ragged * (end > 1.5 ? 0.6 : 1.0) : 0.0;
    float r = trunkRadius(y, ang);
    float e = 0.02;
    float slopeA = (trunkRadius(y, ang + 0.06) - trunkRadius(y, ang - 0.06)) / 0.12;
    float slopeY = (trunkRadius(y + e, ang) - trunkRadius(y - e, ang)) / (2.0 * e);
    float spun = ang + TREE_SPIN;
    vec2 dir = vec2(cos(spun), sin(spun)), tan2 = vec2(-dir.y, dir.x);
    // on a slope the roots reach further down on one side
    float follow = dot(groundSlope(iPos.w), dir) * r * exp(-max(y, 0.0) / 0.3) * (1.0 - step(0.5, end));
    vec3 n = vec3(dir * r - tan2 * slopeA, 0.0).xzy; n.y = -slopeY * r;
    worldNormal = normalize(n);
    if (end > 1.5) { r = 0.0; }
    if (end > 0.5) worldNormal = normalize(vec3(0.05 * cos(seed * 40.0), 1.0, 0.05 * sin(seed * 40.0)));
    vec2 axis = trunkAxis(y);
    worldPos = vec3(iPos.x + axis.x + dir.x * r, iPos.y + y + follow, iPos.z + axis.y + dir.y * r);
    // whole number of tiles round the trunk, so the seam closes
    float around = max(1.0, floor(iDim.y * PI2 / ${'0.75'} + 0.5));
    vBark = vec3(position.x * around + seed * 7.0, y / 1.5 + seed * 13.0, y);
    vTree = vec4(kind, TREE_OPEN, seed, end > 0.5 ? 1.0 : 0.0);
    vCut = dir * (end > 1.5 ? 0.0 : 0.47) + 0.5;
    vSwap = swapAt(distance(uEye.xz, iPos.xz), seed);`,
};

/** Drops pixels in a fixed pattern while one model takes over from the next. vSwap: -1..0 arriving, 0..1 leaving. */
export const SWAP = /* glsl */ `
  if (vSwap != 0.0) { float q = speckle(); if (vSwap < 0.0 ? q >= 1.0 + vSwap : q < vSwap) discard; }`;

/** @param {number} sides @param {[number, number][]} rings [metres, share of height] from below ground to the tip */
export function trunkGeometry(sides, rings) {
  const pos = [], end = [], index = [];
  const ring = (m, f, e) => { for (let i = 0; i <= sides; i++) { pos.push(i / sides, m, f); end.push(e); } };
  for (const [m, f] of rings) ring(m, f, 0);
  const row = sides + 1;
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < sides; i++) {
    const a = r * row + i, b = a + row;
    index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  // the cut: its own rim (different normal) and a middle
  const rim = pos.length / 3; ring(0, 1, 1);
  const mid = pos.length / 3; pos.push(0, 0, 1); end.push(2);
  for (let i = 0; i < sides; i++) index.push(rim + i, mid, rim + i + 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('end', new THREE.Float32BufferAttribute(end, 1));
  g.setIndex(index);
  return g;
}
export const RINGS_NEAR = /** @type {[number, number][]} */ ([[-0.45, 0], [0, 0], [0.07, 0], [0.16, 0], [0.30, 0], [0.55, 0], [1.1, 0], [0, 0.14], [0, 0.24], [0, 0.36], [0, 0.5], [0, 0.68], [0, 0.86], [0, 1]]);
export const RINGS_MID = /** @type {[number, number][]} */ ([[-0.45, 0], [0.02, 0], [0.24, 0], [0.8, 0], [0, 0.22], [0, 0.42], [0, 0.7], [0, 1]]);
export const RINGS_FAR = /** @type {[number, number][]} */ ([[-0.45, 0], [0.25, 0], [0, 0.3], [0, 1]]);

/**
 * Foliage and dead twigs are cards fixed to the trunk.
 *   position = (side -1..1, along 0..1, 0), or for a curtain hanging from a branch: z = how far along that branch 0..1
 *   card     = (where on its part of the trunk 0..1, azimuth 0..1, random id 0..1, picture + size/10)
 */
export const CARD_VERTEX = {
  head: /* glsl */ `
    ${TREE_GLSL}
    attribute vec4 card;
    varying vec3 vLeafUv; varying vec3 vNormalW;
    varying vec4 vTree;      // kind, openness, seed, metres above ground
    varying vec3 vCard;      // shade inside the crown, how much light passes, random
    varying float vSwap;`,
  body: /* glsl */ `
    float h = iDim.x, seed = TREE_SEED, kind = TREE_KIND, id = card.z;
    float r1 = hash1(id * 311.0 + seed * 733.0), r2 = hash1(id * 571.0 + seed * 391.0 + 3.0), r3 = hash1(id * 97.0 + seed * 1171.0 + 7.0);
    float picture = floor(card.w), size = fract(card.w) * 10.0;
    float side = position.x, v = position.y, c = card.x;
    float base = crownBase(), y, reach, wide, pitch, droop, fold, inside, glow;
    float azimuth = card.y * PI2 + seed * PI2 + (r1 - 0.5) * 1.1;
    #if PART == 0
      // dead lower twigs: spruce mostly, a few stubs on the others
      y = mix(0.7, max(base + 1.2, 3.2), c) + (r2 - 0.5) * 0.35;
      reach = (0.45 + 1.25 * r3 * r3 + 0.35 * r1) * mix(0.7, 1.0, smoothstep(0.6, 2.2, y)) * size;
      wide = reach * 0.62; pitch = mix(-0.38, 0.10, r1); droop = 0.14 + 0.26 * r2; fold = 0.0;
      if (kind == 1.0) { y = mix(h * 0.30, h * 0.95, c); reach *= 1.0 + 0.9 * smoothstep(0.5, 0.7, y / h); pitch += 0.35; }   // pines: the bare orange boughs inside the crown
      if (kind == 2.0) { reach *= 0.55; if (r2 > 0.35) reach = 0.0; }
      if (kind == 3.0) y = mix(1.2, h * 0.92, c);
      inside = 1.0; glow = 0.0;
    #elif PART == 1
      // spruce: whorls that hang low at the bottom and reach up at the top, side twigs dangling like a roof
      y = mix(base, h * 0.985, c) + (r2 - 0.5) * 0.5 * (1.0 - c);
      float spread = mix(1.5, 2.35, fract(seed * 5.13)) * h / 17.0;
      reach = (spread * pow(1.0 - c, 0.70) * (0.66 + 0.34 * smoothstep(0.0, 0.10, c)) * (0.62 + 0.55 * r3) + 0.36) * size;
      wide = clamp(reach * 0.42, 0.34, 0.95) * mix(1.0, 1.25, r1);
      pitch = mix(-0.12, 0.85, c * c) + (r1 - 0.5) * 0.35; droop = mix(0.46, 0.0, c); fold = mix(0.75, 0.35, c);
      inside = mix(0.30, 1.0, smoothstep(0.05, 0.85, v)) * mix(0.62, 1.0, c); glow = 0.35;
    #elif PART == 2
      // pine: bare to the top, then a broken umbrella of clumps
      y = mix(base, h * 0.97, c);
      float dome = sqrt(max(0.0, 1.0 - pow(abs(c * 1.75 - 0.75), 2.2)));
      reach = (0.95 + 0.55 * r1) * size;       // the clump itself; where it sits is up to "along" below
      wide = reach * 0.95; pitch = mix(-0.05, 1.0, c * c) + (r1 - 0.5) * 0.9; droop = 0.08; fold = (r2 - 0.5) * 1.3;
      inside = mix(0.42, 1.0, smoothstep(0.2, 0.9, v)) * mix(0.72, 1.0, c); glow = 0.4;
    #else
      // birch: thin branches climbing, then hanging in curtains
      y = mix(base, h * 0.98, c) + (r2 - 0.5) * 0.4;
      reach = (0.55 + 1.75 * sqrt(max(0.0, sin(PI * pow(c, 0.7) * 0.94 + 0.1))) * (0.6 + 0.55 * r3)) * h / 14.0 * size;
      wide = clamp(reach * 0.42, 0.35, 0.8); pitch = mix(0.35, 1.1, c) + (r1 - 0.5) * 0.4; droop = mix(1.15, 0.35, c) * (0.7 + 0.6 * r2); fold = (r3 - 0.5) * 0.9;
      inside = mix(0.55, 1.0, smoothstep(0.0, 0.7, v)); glow = 1.0;
    #endif
    vec3 out3 = vec3(cos(azimuth), 0.0, sin(azimuth)), up = vec3(0.0, 1.0, 0.0);
    // branch line: out along the pitch, then gravity takes over toward the tip
    float cp = cos(pitch), sp = sin(pitch), sag = droop * reach;
    float flutter = sin(uTime * (1.7 + r1) + id * 40.0 + seed * 60.0) * 0.022 * v * v * reach * float(PART > 0);
    vec3 line = out3 * (cp * v * reach) + up * (sp * v * reach - sag * v * v + flutter);
    vec3 forward = normalize(out3 * cp + up * (sp - 2.0 * droop * v));
    vec3 across = normalize(cross(up, out3));
    float roll = (r2 - 0.5) * (PART == 0 ? 2.6 : PART == 1 ? 0.7 : 2.2);
    vec3 lift = normalize(cross(forward, across)); lift *= sign(lift.y + 0.0001);
    vec3 a2 = across * cos(roll) + lift * sin(roll), l2 = lift * cos(roll) - across * sin(roll);
    vec2 axis = trunkAxis(y);
    float start = trunkRadius(y, azimuth - TREE_SPIN) * 0.7;
    #if PART == 2
      start += 2.0 * dome * sqrt(r3) * h / 16.0;     // clumps sit at the ends of boughs, not on the trunk
    #endif
    #if PART == 1
      if (position.z > 0.0) {
        // side twigs of old spruces hang straight down from the branch, like washing
        float at = position.z, k = hash1(id * 53.0 + at * 91.0 + seed * 17.0), long2 = (0.30 + 0.30 * reach * (1.0 - 0.55 * at)) * (0.7 + 0.6 * k) * mix(1.0, 0.62, smoothstep(0.7, 1.0, c));
        vec3 down = normalize(out3 * (0.42 + 0.35 * at) + across * (k - 0.5) * 1.5 - up * mix(1.15, 0.35, c));
        line = out3 * (cp * at * reach) + up * (sp * at * reach - sag * at * at) + down * v * long2; wide = long2 * 0.62;
        a2 = normalize(cross(down, vec3(cos(k * 40.0), 0.25, sin(k * 40.0)))); l2 = normalize(cross(a2, down)); fold = 0.25; inside *= mix(0.9, 0.62, v);
      }
    #endif
    vec3 tip = vec3(iPos.x + axis.x, iPos.y + y, iPos.z + axis.y) + out3 * start + line;
    worldPos = tip + a2 * (side * wide * 0.5) - l2 * (abs(side) * fold * wide * 0.5);
    vec3 flatN = normalize(l2 + a2 * side * fold);
    vec3 puff = normalize(out3 * (0.55 + 0.45 * v) + up * mix(0.15, 0.9, c));
    worldNormal = normalize(mix(flatN, puff, PART == 0 ? 0.35 : 0.62));
    vNormalW = worldNormal;
    vLeafUv = vec3(side * 0.5 + 0.5, v, picture);
    vTree = vec4(kind, TREE_OPEN, seed, y);
    vCard = vec3(inside, glow, r3);
    vSwap = swapAt(distance(uEye.xz, iPos.xz), seed);`,
};

/**
 * @param {{ c: number, a: number, id: number, picture: number, size: number }[]} cards
 * @param {number} along segments along the card
 * @param {boolean} ridge a middle row of vertices, so the card can fold like a roof
 * @param {number[]} [curtains] places along each branch where a bunch of twigs hangs down
 */
export function cardGeometry(cards, along, ridge, curtains = []) {
  const pos = [], card = [], index = [];
  const sheet = (k, steps, cols, hang) => {
    const first = pos.length / 3, w = cols.length;
    for (let j = 0; j <= steps; j++) for (const s of cols) { pos.push(s, j / steps, hang); card.push(k.c, k.a, k.id, k.picture + Math.min(0.999, k.size / 10)); }
    for (let j = 0; j < steps; j++) for (let i = 0; i < w - 1; i++) { const a = first + j * w + i, b = a + w; index.push(a, a + 1, b, a + 1, b + 1, b); }
  };
  for (const k of cards) {
    sheet(k, along, ridge ? [-1, 0, 1] : [-1, 1], 0);
    // the very top has nothing to hang from
    if (k.c < 0.94) for (const at of curtains) sheet(k, 1, [-1, 1], at);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('card', new THREE.Float32BufferAttribute(card, 4));
  g.setIndex(index);
  return g;
}

/** Evenly spread cards up a trunk, golden angle round it, `n` of them. Bigger ones when there are few. */
export function cardsFor(part, n, size, seed) {
  const rng = new Rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const even = (i + rng.next() * 0.8) / n;
    // crowns are widest low down, so that is where most branches go
    const c = part === 'spruce' ? 1 - Math.pow(1 - even, 0.86) : even;
    const picture = part === 'twigs' ? (rng.chance(0.55) ? LEAF.twigLichen : LEAF.twig) : part === 'spruce' ? (rng.chance(0.42 - 0.3 * c) ? LEAF.spruceOld : LEAF.spruce) : part === 'pine' ? LEAF.pine : LEAF.birch;
    out.push({ c, a: (i * 0.381966) % 1, id: rng.next(), picture, size });
  }
  // the ones that hide most come first in each draw
  return out;
}
