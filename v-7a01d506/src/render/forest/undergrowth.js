// What grows between the trees: grass and weeds along the verge, ferns, bilberry, spruce saplings.
// Every plant is a handful of cards with one of the pictures from foliage.js. They are planted once, sorted into
// squares, and each frame the squares in view are copied into one list per kind, nearest first.
// Toward the end of their range plants sink into the ground, so none ever appears out of nothing.
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp01, lerp, noise2, smoothstep, TAU } from '../../core/math.js';
import { LEAF } from './foliage.js';
import { litMaterial, depthMaterial, LEAF_GLSL } from './shade.js';
import { SURFACE_GLSL } from './trees.js';
import { Batch, Cells, STRIDE } from './cells.js';

export const PLANT = Object.freeze({ grass: 0, straw: 1, fern: 2, bilberry: 3, willowherb: 4, parsley: 5, sapling: 6 });
const KINDS = 7;

/**
 * One card of a plant.
 * @typedef {object} Leaf
 * @property {number} turn azimuth 0..1
 * @property {number} lean 0 = upright, 1 = lying flat
 * @property {number} curl how much further it bends over by the tip, rad
 * @property {number} length m
 * @property {number} width m
 * @property {number} [from] distance from the middle of the plant, m
 * @property {number} [lift] height where it starts, m
 * @property {number} picture
 */
function plantGeometry(leaves, along, ridge = false) {
  const pos = [], leaf = [], size = [], index = [], cols = ridge ? [-1, 0, 1] : [-1, 1], rng = new Rng(77);
  for (const l of leaves) {
    const first = pos.length / 3, id = rng.next() * 0.999;
    for (let j = 0; j <= along; j++) for (const s of cols) {
      pos.push(s, j / along, l.from || 0);
      leaf.push(l.turn * TAU, l.lean * Math.PI / 2, l.curl, l.picture + id);
      size.push(l.length, l.width, l.lift || 0);
    }
    const w = cols.length;
    for (let j = 0; j < along; j++) for (let i = 0; i < w - 1; i++) { const a = first + j * w + i, b = a + w; index.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('leaf', new THREE.Float32BufferAttribute(leaf, 4));
  g.setAttribute('size', new THREE.Float32BufferAttribute(size, 3));
  g.setIndex(index);
  return g;
}

/** @param {'low'|'medium'|'high'} level @returns {(() => any)[]} by PLANT number */
function plantModels(level) {
  const lush = level !== 'low', rng = new Rng(99);
  const crossed = (n, picture, length, width, lean = 0.08) => Array.from({ length: n }, (_, i) => ({ turn: (i / n) * 0.5 + rng.range(-0.03, 0.03) + (i & 1 ? 0.5 : 0), lean: lean * rng.range(0.4, 1.6), curl: 0.12, length: length * rng.range(0.85, 1.1), width, picture, from: rng.range(-0.05, 0.05) }));
  const fern = (n) => Array.from({ length: n }, (_, i) => ({ turn: (i * 0.381966) % 1, lean: lerp(0.18, 0.62, i / n), curl: 1.15, length: lerp(0.95, 0.62, i / n) * rng.range(0.85, 1.12), width: 0.27, picture: LEAF.fern, from: 0.02 }));
  // a small Christmas tree, 1 m tall before scaling: flat whorls, shorter and steeper toward the top
  const sapling = (n) => Array.from({ length: n }, (_, i) => {
    const c = (i + rng.next() * 0.6) / n;
    return { turn: (i * 0.381966) % 1, lean: lerp(1.04, 0.62, c * c), curl: lerp(0.22, -0.25, c), length: 0.40 * (1 - c) ** 0.85 + 0.075, width: 0.19 * (1 - c * 0.55), lift: 0.05 + c * 0.86, picture: i % 3 ? LEAF.spruce : LEAF.spruceOld };
  });
  return [
    () => plantGeometry(crossed(lush ? 5 : 3, LEAF.grass, 0.42, 0.52), lush ? 2 : 1),
    () => plantGeometry(crossed(3, LEAF.straw, 0.78, 0.6, 0.1), 1),
    () => plantGeometry(fern(lush ? 10 : 6), lush ? 3 : 2),
    () => plantGeometry([...crossed(lush ? 5 : 3, LEAF.bilberry, 0.36, 0.52, 0.2), ...(lush ? [{ turn: 0.3, lean: 0.75, curl: 0.3, length: 0.34, width: 0.42, picture: LEAF.bilberry, lift: 0.14 }, { turn: 0.8, lean: 0.75, curl: 0.3, length: 0.34, width: 0.42, picture: LEAF.bilberry, lift: 0.14 }] : [])], 1),
    () => plantGeometry(crossed(3, LEAF.willowherb, 1.15, 0.6, 0.07), 1),
    () => plantGeometry(crossed(3, LEAF.parsley, 0.85, 0.62, 0.09), 1),
    () => plantGeometry([{ turn: 0, lean: 0, curl: 0, length: 0.34, width: 0.09, lift: 0.76, picture: LEAF.spruce }, { turn: 0.25, lean: 0, curl: 0, length: 0.34, width: 0.09, lift: 0.76, picture: LEAF.spruce }, { turn: 0, lean: 0, curl: 0, length: 0.8, width: 0.07, lift: 0, picture: LEAF.spruceOld }, ...sapling(level === 'high' ? 64 : lush ? 48 : 24)], 1, lush),
  ];
}

const VERTEX = {
  head: /* glsl */ `
    attribute vec4 iPos;     // ground x, y, z, spin
    attribute vec4 iDim;     // size, seed, openness, how strongly it glows with the sun behind it
    attribute vec4 leaf; attribute vec3 size;
    varying vec3 vLeafUv; varying vec3 vNormalW; varying vec4 vPlant;
    uniform vec2 uReach;     // starts to sink at x, gone at y`,
  body: /* glsl */ `
    float seed = iDim.y, id = fract(leaf.w), r1 = hash1(id * 311.0 + seed * 733.0), r2 = hash1(id * 197.0 + seed * 419.0 + 5.0);
    float away = distance(uEye.xz, iPos.xz), rise = 1.0 - smoothstep(uReach.x, uReach.y, away + (seed - 0.5) * 4.0);
    float turnBy = leaf.x + iPos.w + (r1 - 0.5) * 0.7, side = position.x, v = position.y;
    float len = size.x * mix(0.78, 1.2, r2) * iDim.x, wide = size.y * iDim.x;
    vec3 out3 = vec3(cos(turnBy), 0.0, sin(turnBy)), up = vec3(0.0, 1.0, 0.0), across = vec3(-out3.z, 0.0, out3.x);
    // the card follows an arc: it starts at "lean" from upright and keeps bending
    float a0 = leaf.y + (r1 - 0.5) * 0.22, a1 = a0 + leaf.z * v, am = a0 + leaf.z * v * 0.5;
    vec3 line = (out3 * sin(am) + up * cos(am)) * len * v;
    float bend = v * v * len;
    vec2 gust = uWind * (sin(uTime * 1.35 + dot(iPos.xz, vec2(0.31, 0.23))) + 0.6 * sin(uTime * 2.9 + seed * 40.0 + id * 9.0));
    worldPos = iPos.xyz + out3 * position.z * iDim.x + up * size.z * iDim.x + line + across * side * wide * 0.5;
    #ifdef RIDGE
      worldPos.y -= abs(side) * wide * 0.28;
    #endif
    worldPos.xz += gust * bend * 0.075;
    worldPos.y -= (1.0 - rise) * (size.x * iDim.x + size.z * iDim.x + 0.1);
    vec3 face = out3 * -cos(a1) + up * sin(a1);                // upper side of a leaf that leans outward
    worldNormal = normalize(face * sign(face.y + 0.001) + up * 0.75 + across * side * 0.35 + out3 * 0.25);
    vNormalW = worldNormal;
    vLeafUv = vec3(side * 0.5 + 0.5, v, floor(leaf.w));
    vPlant = vec4(seed, iDim.z, iDim.w, mix(0.30, 1.0, smoothstep(0.0, 0.75, v * mix(1.0, 0.55, step(0.05, size.z)) + size.z * 0.7)));`,
};
const SURFACE = /* glsl */ `
  ${LEAF_GLSL}
  varying vec3 vLeafUv; varying vec3 vNormalW; varying vec4 vPlant;
  Surface plantSurface() {
    vec4 t = leafTexel(vLeafUv);
    Surface s;
    s.alpha = leafEdge(t.a);
    s.normal = normalize(vNormalW);
    s.colour = t.rgb * treeTint(vPlant.x, 0.7);
    s.shade = vPlant.w; s.glow = vPlant.z;
    return s;
  }`;

/** Where things are allowed to grow, and what likes to grow there. */
function plant(stage, density) {
  const rng = new Rng(stage.trees.n * 31 + 7), seed = 903;
  /** @type {number[][]} */
  const rows = [];
  const pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, near = [];
  // people, huts and vans keep their feet clear
  const clear = stage.props.map((p) => [p.x, p.z, p.kind === 'cabin' ? 4.2 : p.kind === 'van' ? 3.6 : p.kind === 'logs' ? 2.6 : p.kind === 'spectator' || p.kind === 'marshal' ? 0.8 : 0.5]);
  const taken = (x, z) => clear.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < r * r);
  const crowd = stage.props.filter((p) => p.kind === 'spectator' || p.kind === 'cabin' || p.kind === 'van');
  const trodden = (x, z) => crowd.reduce((t, p) => Math.max(t, 1 - Math.hypot(p.x - x, p.z - z) / 4.5), 0);
  const glow = [0.5, 0.5, 0.9, 0.6, 0.7, 0.6, 0.3];
  const put = (kind, x, z, size, edge) => {
    if (taken(x, z)) return;
    stage.treesNear(x, z, 0.02, near);
    if (near.length) return;
    rows.push([x, stage.heightAt(x, z) - 0.03, z, rng.next() * TAU, size, rng.next() * 0.999, lerp(1, 0.15, smoothstep(1.5, 15, edge)), glow[kind], kind]);
  };

  // ---- the verge, walked metre by metre on both sides: thin at the very edge, thicker toward the ditch, with bald patches
  const { n, ds, width, yaw, px, pz } = stage;
  for (let i = 2; i < n - 2; i++) for (const side of [-1, 1]) {
    const s = i * ds, thick = clamp01(0.55 + 0.75 * noise2(s / 11, side * 5.3, seed)), tall = clamp01(0.5 + 0.9 * noise2(s / 27, side * 3.1, seed + 1));
    const tries = Math.floor(density * 14 + rng.next());
    for (let k = 0; k < tries; k++) {
      const e = 0.12 + rng.next() ** 0.8 * 1.9;
      if (rng.next() > thick * (0.30 + 0.70 * smoothstep(0.15, 1.0, e))) continue;
      const along = rng.range(-0.5, 0.5), lat = side * (width[i] / 2 + e), fx = -Math.sin(yaw[i]), fz = -Math.cos(yaw[i]);
      const x = px[i] + Math.cos(yaw[i]) * lat + fx * along, z = pz[i] - Math.sin(yaw[i]) * lat + fz * along;
      if (trodden(x, z) > rng.next()) continue;
      const roll = rng.next(), low = lerp(0.55, 1, smoothstep(0.2, 1.1, e));      // nothing tall right at the gravel
      if (e > 0.9 && roll < 0.10 * tall) put(tall > 0.62 && noise2(s / 19, side * 7.7, seed + 2) > 0 ? PLANT.willowherb : PLANT.parsley, x, z, rng.range(0.6, 1.0), e);
      else if (roll < 0.08 + 0.16 * tall) put(PLANT.straw, x, z, rng.range(0.5, 0.95) * low, e);
      else put(PLANT.grass, x, z, (0.42 + 0.85 * rng.next() ** 1.6) * low, e);
    }
  }
  // ---- the forest floor, one try per square, thinning with distance from the road
  const cell = 0.95, depth = 24;
  for (let z = stage.minZ; z < stage.maxZ; z += cell) for (let x = stage.minX; x < stage.maxX; x += cell) {
    const jx = x + rng.next() * cell, jz = z + rng.next() * cell, dice = rng.next();
    stage.locate(jx, jz, null, pos);
    const e = pos.edge;
    if (e < 1.5 || e > depth) continue;
    const often = density * lerp(1, 0.16, smoothstep(3, depth, e));
    if (dice > often) continue;
    const fernish = noise2(jx / 8, jz / 8, seed + 3) + 0.35 * noise2(jx / 3, jz / 3, seed + 4), berries = noise2(jx / 13, jz / 13, seed + 5) + 0.3 * noise2(jx / 4, jz / 4, seed + 6), young = noise2(jx / 19, jz / 19, seed + 7);
    const roll = rng.next();
    if (trodden(jx, jz) > rng.next()) continue;
    if (e > 2.6 && roll < 0.035 + 0.09 * smoothstep(0.25, 0.7, young)) put(PLANT.sapling, jx, jz, 0.45 + 1.9 * rng.next() ** 2.2, e);
    else if (fernish > 0.12 && roll < 0.80) put(PLANT.fern, jx, jz, rng.range(0.62, 1.18), e);
    else if (berries > -0.08 && roll < 0.92) put(PLANT.bilberry, jx, jz, rng.range(0.75, 1.35), e);
    else if (e < 7 && roll < 0.55) put(rng.chance(0.3) ? PLANT.straw : PLANT.grass, jx, jz, rng.range(0.6, 1.15), e);
    else if (e < 5 && roll < 0.60) put(PLANT.parsley, jx, jz, rng.range(0.6, 1), e);
  }
  return rows;
}

/**
 * @param {import('../../types').RenderCtx} ctx
 * @param {any} shade
 * @param {{ texture: any }} leaf
 * @param {boolean} soft
 */
export function createUndergrowth(ctx, shade, leaf, soft) {
  const { stage, quality } = ctx, level = quality.level;
  const rows = plant(stage, quality.grass), records = new Float32Array(rows.length * STRIDE);
  rows.forEach((r, i) => { for (let k = 0; k < STRIDE; k++) records[i * STRIDE + k] = r[k]; });
  const cells = new Cells(records, rows.length, 8, 2.4, 0.8, KINDS, (i) => rows[i][STRIDE]);
  const range = { low: 34, medium: 52, high: 72 }[level];
  // small things may stop sooner than tall ones
  const reach = [0.80, 0.86, 0.95, 0.85, 1, 0.95, 1].map((k) => new THREE.Vector2(range * k * 0.74, range * k - 3));
  const models = plantModels(level), group = new THREE.Group();
  const capacity = { low: 2600, medium: 6500, high: 12000 }[level];
  const batches = models.map((model, kind) => {
    const material = litMaterial(shade, {
      vertexHead: VERTEX.head, vertex: VERTEX.body, fragmentHead: SURFACE_GLSL + SURFACE,
      fragment: 'Surface s = plantSurface(); gl_FragColor = vec4(shine(s, 0.3, vPlant.y, 1.0), s.alpha);',
      uniforms: { uLeaf: { value: leaf.texture }, uReach: { value: reach[kind] } },
      defines: { ...(soft ? { SOFT_EDGES: 1 } : {}), ...(kind === PLANT.sapling && level !== 'low' ? { RIDGE: 1 } : {}) }, side: THREE.DoubleSide, alphaToCoverage: soft,
    });
    const b = new Batch(model(), material, capacity, 14);
    group.add(b.mesh);
    return b;
  });
  // ferns and saplings close to the car throw shadows; grass is too fine to be missed
  const casters = [];
  if (quality.shadows && level !== 'low') for (const kind of [PLANT.fern, PLANT.sapling, PLANT.bilberry]) {
    const material = depthMaterial(shade, {
      vertexHead: VERTEX.head, vertex: VERTEX.body, fragmentHead: 'uniform sampler2DArray uLeaf; varying vec3 vLeafUv;', fragment: 'if (texture(uLeaf, vLeafUv).a < 0.5) discard;',
      uniforms: { uLeaf: { value: leaf.texture }, uReach: { value: reach[kind] } }, defines: kind === PLANT.sapling ? { RIDGE: 1 } : {},
    });
    const b = new Batch(models[kind](), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 900, -39);
    b.mesh.customDepthMaterial = material; b.mesh.castShadow = true; b.mesh.receiveShadow = false;
    b.mesh.onBeforeShadow = () => { b.geometry.instanceCount = b.count; };
    b.mesh.onAfterShadow = () => { b.geometry.instanceCount = 0; };
    group.add(b.mesh);
    casters.push({ kind, b, r2: (level === 'high' ? 26 : 18) ** 2 });
  }

  return {
    group, batches: [...batches, ...casters.map((c) => c.b)], count: rows.length, bytes: records.byteLength,
    /** @param {any} eye @param {any[]} planes @param {boolean} shadows @param {number} detail */
    select(eye, planes, shadows, detail) {
      for (const b of batches) b.clear();
      for (const c of casters) c.b.clear();
      for (const cell of cells.look(eye, range * (detail < 1 ? 0.6 : 1), planes)) {
        for (let kind = 0; kind < KINDS; kind++) batches[kind].addRun(cells.records, cells.from(cell, kind), cells.to(cell, kind));
        if (shadows) for (const c of casters) if (cells.far[cell] < c.r2) c.b.addRun(cells.records, cells.from(cell, c.kind), cells.to(cell, c.kind));
      }
      for (const b of batches) b.commit();
      for (const c of casters) { c.b.commit(); c.b.geometry.instanceCount = 0; }
    },
    dispose() { for (const b of [...batches, ...casters.map((c) => c.b)]) { b.dispose(); b.mesh.material.dispose(); b.mesh.customDepthMaterial?.dispose(); } },
  };
}
