// Everything you can stand on: tarmac, the rock it was blasted out of, dry grass, the paving of the harbour, and the mountains further off.
// The physics works with a height every metre. Drawn like that a rock face beside a slanting road would be a staircase, so everything
// up to 4 m from the edge is a ribbon along the road with faces of its own, and the ground beyond it starts underneath.
import * as THREE from '../../../../vendor/three.module.js';
import { clamp, lerp, noise2, smoothstep } from '../../../core/math.js';
import { getCanopy } from '../../world/canopy.js';
import { getRoadField } from '../../world/field.js';
import { buildTerrain } from '../../world/terrain.js';
import { LIGHT, litMaterial, shadeOf } from './lit.js';
import { gritTexture, rockTexture } from './textures.js';

const LENGTH = 64, ROW = 1, NEAR = 90;           // m of road in one piece, m between rows, m up to which every row is drawn
const CORE = [0, 0.3, 0.56, 0.72, 0.88, 1.15, 1.6];
const STEPS = 9;                                  // rows of points up a rock face
const FACE = 0.93, LIP = 1.08;                    // m from the edge: where rock begins, and where the ground ends

/** @param {import('../../../types').RenderCtx} ctx */
export async function createGround(ctx) {
  const { stage, scene, renderer, quality } = ctx, v = stage.survey, group = new THREE.Group(); group.name = 'ground';
  const rock = rockTexture(renderer), grit = gritTexture(renderer);
  const canopy = getCanopy(stage);
  await pause();
  const material = groundMaterial(scene, stage, { rock, grit, canopy, lite: quality.level === 'low' }), lite = quality.level === 'low';
  const add = (g, name) => { const m = new THREE.Mesh(g, material); m.name = name; m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = 20; group.add(m); return m; };

  const pieces = [];
  for (let s = 0; s < stage.length - 1; s += LENGTH) { const { g, near, far } = ribbon(stage, s, Math.min(stage.length, s + LENGTH)), m = add(g, 'road'); pieces.push({ m, near, far, c: g.boundingSphere }); }
  await pause();
  const tiles = buildTerrain(stage);
  await pause();
  const lands = [];
  for (let i = 0; i < tiles.length; i++) { const g = reshape(tiles[i], stage); if (g) lands.push(add(g, 'land')); if (i % 12 === 11) await pause(); }
  const far = farLand(stage); add(far, 'far land').renderOrder = 21;
  scene.add(group);

  const eye = new THREE.Vector3(), reach = quality.drawDistance * 2.6;
  return {
    group, rock, grit, material,
    update(dt, run, view, camera) {
      canopy.ensureSun();
      eye.setFromMatrixPosition(camera.matrixWorld);
      for (const p of pieces) {
        const d = p.c.center.distanceTo(eye) - p.c.radius, fine = d < (lite ? NEAR / 2 : NEAR);
        p.m.geometry.setDrawRange(fine ? 0 : p.near, fine ? p.near : p.far);
      }
      for (const m of lands) m.visible = m.geometry.boundingSphere.center.distanceTo(eye) - m.geometry.boundingSphere.radius < reach;
    },
    dispose() { scene.remove(group); for (const m of /** @type {any[]} */ (group.children)) m.geometry.dispose(); material.dispose(); rock.dispose(); grit.dispose(); canopy.texture.dispose(); },
  };
}
const pause = () => new Promise((r) => setTimeout(r, 0));

/** One piece of road with what is beside it. Index: every row, then every fourth. */
function ribbon(stage, s0, s1) {
  const rows = Math.round((s1 - s0) / ROW) + 1, side = CORE.length - 1 + 5 + STEPS + 3, cols = side * 2 + 1, n = rows * cols;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), road = new Float32Array(n * 4), at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 };
  for (let r = 0; r < rows; r++) {
    const s = Math.min(s1, s0 + r * ROW); stage.at(s, at);
    const half = at.width / 2, rx = Math.cos(at.yaw), rz = -Math.sin(at.yaw), turn = smoothstep(0.03, 0.07, Math.abs(at.curv));
    const height = (e, w) => stage.heightAt(at.x + rx * w * (half + e), at.z + rz * w * (half + e));
    const put = (c, lat, y) => { const i = r * cols + c, e = Math.abs(lat) - half; pos[i * 3] = at.x + rx * lat; pos[i * 3 + 1] = y; pos[i * 3 + 2] = at.z + rz * lat; road[i * 4] = s; road[i * 4 + 1] = lat; road[i * 4 + 2] = e; road[i * 4 + 3] = turn; };
    put(side, 0, stage.heightAt(at.x, at.z));
    for (const w of [-1, 1]) {
      let k = 1;
      const next = (e, y) => put(side + w * k++, w * (half + e), y);
      for (let j = 1; j < CORE.length; j++) { const e = CORE[j] - half; next(e, height(e, w)); }
      for (const e of [-0.42, -0.12, 0.12, 0.4]) next(e, height(e, w));
      const foot = height(0.7, w), top = height(3, w), rise = top - foot, steep = smoothstep(0.9, 2.6, Math.abs(rise));
      next(0.7, foot);
      // the face: layers that stick out and layers that stay back
      const begin = rise > 0 ? FACE : LIP, deep = lerp(2.1, 0.75, steep), wild = steep * Math.min(1, Math.abs(rise) / 4);
      for (let j = 1; j <= STEPS; j++) {
        const t = j / STEPS, y = foot + rise * t, x = at.x + rx * w * half, z = at.z + rz * w * half;
        const bulge = noise2(s / 3.1 + 40 * w, y / 1.5, 5) * 0.34 + noise2(s / 1.2, y / 0.7 + 9 * w, 6) * 0.2 + 0.3 * noise2(s / 9 + w * 7, y / 4, 8);
        const e = begin + deep * (rise > 0 ? t : t ** 1.5) + wild * (0.4 + bulge) * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.5;
        next(Math.max(begin - 0.04, e), y + wild * 0.18 * noise2(x / 0.9, z / 0.9 + y, 7) * (j < STEPS ? 1 : 0));
      }
      for (const e of [3.2, 3.8, 4.5]) next(e, height(e, w) - (e > 4 ? 0.5 : e > 3.5 ? 0 : 0));
    }
  }
  const idx = [], strips = (by) => { const from = idx.length; for (let r = 0; r < rows - 1; r += by) { const q = Math.min(rows - 1, r + by); for (let c = 0; c < cols - 1; c++) { const a = r * cols + c, d = q * cols + c; idx.push(a, a + 1, d, a + 1, d + 1, d); } } return idx.length - from; };
  const near = strips(1), far = strips(4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aRoad', new THREE.BufferAttribute(road, 4));
  g.setIndex(idx.slice(0, near)); g.computeVertexNormals(); g.setIndex(idx);
  seam(stage, g, rows, cols);
  g.computeBoundingSphere();
  return { g, near, far };
}
/** The first and last row of a piece only know half their neighbours. On the road they get the road's own normal. */
function seam(stage, g, rows, cols) {
  const { position: p, normal: n } = g.attributes, o = { x: 0, y: 1, z: 0 };
  for (const r of [0, rows - 1]) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    if (n.getY(i) > 0.9) { stage.normalAt(p.getX(i), p.getZ(i), o); n.setXYZ(i, o.x, o.y, o.z); }
  }
}

/** The squares of the ground beyond the ribbon, at the heights this country really has. */
function reshape(tile, stage) {
  const v = stage.survey, { position: p } = tile.attributes, pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, n = p.count, edge = new Float32Array(n), road = new Float32Array(n * 4), nor = new Float32Array(n * 3);
  const height = heightOf(stage);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), z = p.getZ(i); stage.locate(x, z, null, pos);
    let y = height(x, z); edge[i] = pos.edge;
    if (pos.edge < 3.3 && pos.s > 0.5 && pos.s < stage.length - 0.5) {
      // under the ribbon. Where that is a rock face, hide behind its foot
      const e = 3.3 - pos.edge, w = Math.sign(pos.lat) || 1, out = stage.heightAt(x + Math.cos(pos.yaw) * w * e, z - Math.sin(pos.yaw) * w * e);
      y = Math.min(y, out) - 0.5;
    }
    p.setY(i, y);
    road[i * 4] = pos.s; road[i * 4 + 1] = pos.lat; road[i * 4 + 2] = Math.max(1.5, pos.edge);
    const d = 0.9, sx = (height(x + d, z) - height(x - d, z)) / (2 * d), sz = (height(x, z + d) - height(x, z - d)) / (2 * d), l = 1 / Math.hypot(sx, 1, sz);
    nor[i * 3] = -sx * l; nor[i * 3 + 1] = l; nor[i * 3 + 2] = -sz * l;
  }
  const old = tile.index.array, idx = [];
  for (let k = 0; k < old.length; k += 3) {
    const a = old[k], b = old[k + 1], c = old[k + 2];
    if (edge[a] < 2.7 && edge[b] < 2.7 && edge[c] < 2.7 || Math.max(p.getY(a), p.getY(b), p.getY(c)) < v.sea - 1.5) continue;
    idx.push(a, b, c);
  }
  tile.deleteAttribute('aEdge'); tile.deleteAttribute('aMixA'); tile.deleteAttribute('aMixB'); tile.deleteAttribute('normal');
  if (!idx.length) { tile.dispose(); return null; }
  tile.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); tile.setAttribute('aRoad', new THREE.BufferAttribute(road, 4)); tile.setIndex(idx); tile.computeBoundingSphere();
  return tile;
}
/** Inside the stage what the physics says, beyond it the same country carried on. */
export function heightOf(stage) {
  const { minX, maxX, minZ, maxZ, survey } = stage;
  return (x, z) => (x > minX + 1 && x < maxX - 1 && z > minZ + 1 && z < maxZ - 1 ? stage.heightAt(x, z) : survey.natural(x, z, 99));
}

/** The coast to the left and right and the mountains behind, for looking at only. */
function farLand(stage) {
  const v = stage.survey, field = getRoadField(stage), P = [], N = [], R = [], I = [];
  const x0 = -1450, x1 = 1450, z0 = -960, z1 = 760, size = 20, w = (x1 - x0) / size + 1, h = (z1 - z0) / size + 1, slot = new Int32Array(w * h).fill(-1);
  const inside = (x, z) => x > field.minX && x < field.maxX && z > field.minZ && z < field.maxZ, near = (x, z) => (inside(x, z) ? field.near(x, z) : 999);
  const y = (x, z) => v.macro(x, z) + (v.inland(x, z) > 6 ? 5 * noise2(x / 34, z / 34, 21) : 0);
  const vertex = (i, j) => {
    const q = j * w + i; if (slot[q] >= 0) return slot[q];
    const x = x0 + i * size, z = z0 + j * size, d = 9, sx = (y(x + d, z) - y(x - d, z)) / (2 * d), sz = (y(x, z + d) - y(x, z - d)) / (2 * d), l = 1 / Math.hypot(sx, 1, sz);
    P.push(x, y(x, z) - 4 * (1 - smoothstep(112, 150, near(x, z))), z); N.push(-sx * l, l, -sz * l); R.push(0, 0, 200, 0);
    return (slot[q] = P.length / 3 - 1);
  };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const x = x0 + (i + 0.5) * size, z = z0 + (j + 0.5) * size;
    if (near(x, z) < 100 || v.inland(x, z) < -size) continue;
    const a = vertex(i, j), b = vertex(i + 1, j), c = vertex(i, j + 1), d = vertex(i + 1, j + 1);
    I.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(R, 4));
  g.setIndex(I); g.computeBoundingSphere();
  return g;
}

function groundMaterial(scene, stage, { rock, grit, canopy, lite }) {
  const v = stage.survey, p = stage.puddles[0];
  return litMaterial(shadeOf(scene), {
    defines: lite ? { LITE: 1 } : {},
    vertexHead: 'attribute vec4 aRoad; varying vec4 vRoad; varying vec3 vN;',
    vertex: 'worldPos = position; worldNormal = normal; vN = normal; vRoad = aRoad;',
    uniforms: {
      uRock: { value: rock }, uGrit: { value: grit }, uSea: { value: v.sea }, uSand: { value: new THREE.Vector4(p.s, p.lat, p.len / 2, p.wid / 2) }, uHarbour: { value: v.quayFrom },
      uShade: { value: canopy.texture }, uShadeBox: { value: canopy.transform },
    },
    fragmentHead: /* glsl */ `
      uniform sampler2D uRock, uGrit; uniform float uSea, uHarbour; uniform vec4 uSand, uShadeBox; uniform sampler2D uShade; varying vec4 vRoad; varying vec3 vN;
      ${LIGHT}
      float box(float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * (1.0 - smoothstep(b - soft, b + soft, x)); }
      vec3 tarmac(float s, float lat, float e, float turn, vec4 fine, vec4 wide) {
        vec3 c = mix(vec3(0.150, 0.147, 0.142), vec3(0.235, 0.228, 0.212), smoothstep(0.25, 0.8, wide.g));
        c *= 0.72 + 0.56 * fine.r;
        // polished where the wheels go
        float track = exp(-pow((abs(lat) - 0.74) / 0.30, 2.0)); c *= 1.0 - 0.17 * track;
        // where the road has been dug up and filled in again
        float cell = floor(s / 9.0), k = hash1(cell * 7.3 + step(0.0, lat) * 31.0), from = hash1(cell + 3.7) * 4.0, x = s - cell * 9.0;
        float patchy = step(k, 0.17) * box(x + 0.5 * (fine.g - 0.5), from, from + 1.5 + 3.0 * hash1(cell + 9.1), 0.06) * box(abs(lat) + 0.4 * (fine.g - 0.5), 0.35 + 0.6 * hash1(cell + 5.0), 1.3 + 0.8 * hash1(cell + 6.0), 0.05);
        c = mix(c, vec3(0.100, 0.100, 0.104) * (0.75 + 0.5 * fine.r), patchy * 0.8);
        // cracks, and the tar somebody poured into them
        float worn = smoothstep(0.42, 0.62, wide.g), crack = (1.0 - texture2D(uGrit, vWorld.xz * 0.21).b) * worn * (1.0 - patchy);
        c = mix(c, vec3(0.045), crack * 0.8);
        // black lines through the U-turns
        float wander = 0.35 * sin(s * 0.21) + 0.15 * sin(s * 0.53 + 1.0), black = 0.0;
        for (float i = 0.0; i < 3.0; i++) { float l = lat - wander * (1.0 + 0.4 * i) - (i - 1.0) * 0.5; black = max(black, (exp(-pow((l - 0.72) / 0.09, 2.0)) + exp(-pow((l + 0.72) / 0.09, 2.0))) * smoothstep(0.35, 0.75, hash1(floor(s / 11.0 + i * 0.37) + i * 17.0) + 0.3 * fine.g)); }
        c = mix(c, vec3(0.030, 0.030, 0.033), clamp(black, 0.0, 1.0) * (0.78 * turn + 0.10) * (0.6 + 0.4 * fine.r));
        // the white line along the edge, what is left of it
        float line = box(e, -0.34, -0.22, 0.012 + 0.4 * fwidth(e)) * smoothstep(0.30, 0.46, 0.6 * fine.r + 0.55 * wide.g + 0.1 * hash1(floor(s * 0.6)));
        return mix(c, vec3(0.62, 0.61, 0.57) * (0.8 + 0.3 * fine.r), line * 0.85);
      }`,
    fragment: /* glsl */ `
      float s = vRoad.x, lat = vRoad.y, e = vRoad.z; vec3 n = normalize(vN); vec2 q = vWorld.xz;
      vec4 fine = texture2D(uGrit, q * 0.9), wide = texture2D(uGrit, q * 0.061), broad = texture2D(uGrit, q * 0.0093 + 0.3);
      float ragged = e + (wide.r - 0.5) * 0.14 + (texture2D(uGrit, q * 0.35).g - 0.5) * 0.3;
      float road = 1.0 - smoothstep(-0.02, 0.05, ragged), flat_ = smoothstep(0.62, 0.86, n.y + 0.22 * (wide.g - 0.5)) , open = 1.0; vec3 c;
      if (road > 0.99) { c = tarmac(s, lat, e, vRoad.w, fine, wide); n = normalize(n + vec3(fine.r - 0.5, 0.0, fine.a - 0.5) * 0.16); }
      else {
        // limestone: three looks at it, one from each side
        vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z; float size = 0.135;
        #ifdef LITE
          // one look instead of three, from the side that matters most
          vec2 k = w.x > 0.5 ? vWorld.zy : w.z > 0.4 ? vWorld.xy : q; vec4 r = texture2D(uRock, k * size), a = r, b = r, d = r;
        #else
          vec4 a = texture2D(uRock, vWorld.zy * size), b = texture2D(uRock, vWorld.xy * size + 0.4), d = texture2D(uRock, q * size), r = a * w.x + b * w.z + d * w.y;
        #endif
        vec2 along = vec2(vWorld.x * 0.8 + vWorld.z * 0.6, vWorld.y); vec4 huge = texture2D(uRock, along * vec2(0.021, 0.034) + 0.13); r = mix(r, huge, 0.33);
        float stain = smoothstep(0.40, 0.70, 0.55 * broad.g + 0.45 * huge.b + 0.12 * sin(vWorld.y * 0.9 + 4.0 * wide.g));
        vec3 stone = mix(vec3(0.62, 0.555, 0.45), vec3(0.56, 0.36, 0.185), stain * 0.85); stone *= (0.45 + 1.0 * r.b) * (0.75 + 0.5 * huge.b);
        stone *= mix(0.30, 1.0, r.a); stone = mix(stone, vec3(0.30, 0.29, 0.26), 0.35 * smoothstep(0.62, 0.8, huge.b));
        vec3 bumps = vec3(0.0); bumps.zy += (a.rg - 0.5) * w.x; bumps.xy += (b.rg - 0.5) * w.z; bumps.xz += (d.rg - 0.5) * w.y;
        // earth, dry grass, and the low scrub that smells of thyme
        vec3 earth = mix(vec3(0.42, 0.31, 0.19), vec3(0.55, 0.46, 0.33), wide.g) * (0.7 + 0.6 * fine.r);
        vec3 grass = mix(vec3(0.42, 0.34, 0.165), vec3(0.30, 0.27, 0.12), fine.a) * (0.65 + 0.7 * fine.a);
        vec3 scrub = mix(vec3(0.100, 0.115, 0.050), vec3(0.23, 0.23, 0.105), fine.a);
        float dry = smoothstep(0.30, 0.55, wide.a * 0.6 + broad.g * 0.5) * smoothstep(0.5, 1.6, e), bushy = smoothstep(0.45, 0.54, 0.55 * broad.a + 0.45 * wide.g + 0.10 * (fine.a - 0.5)) * smoothstep(3.0, 7.0, e);
        vec3 soil = mix(mix(earth, grass, dry), scrub, bushy); soil = mix(soil, stone * 1.05, smoothstep(0.60, 0.72, 0.6 * broad.a + 0.4 * wide.g + 0.25 * (r.b - 0.4)) * 0.85);
        c = mix(stone, soil, flat_); open = mix(mix(0.45, 1.0, r.a), 1.0 - 0.25 * bushy, flat_);
        n = normalize(n + bumps * mix(1.5, 0.25, flat_) + vec3(fine.r - 0.5, 0.0, fine.a - 0.5) * 0.35 * flat_);
        #ifndef LITE
        // wire netting over the worst of it, held by a cable along the top
        float bay = floor(s / 23.0), net = step(hash1(bay + 0.7), 0.34) * step(s, uHarbour - 30.0) * box(fract(s / 23.0), 0.04, 0.96, 0.002) * step(e, 2.6) * (1.0 - smoothstep(16.0, 34.0, distance(vWorld, uEye))) * (1.0 - flat_) * step(0.93, e);
        if (net > 0.0) { vec2 g = vec2(s, vWorld.y) * 6.0; g = abs(fract(vec2(g.x + g.y, g.x - g.y) + 0.12 * fine.rg) - 0.5); float w2 = 0.045 + 0.5 * fwidth(vWorld.y); c = mix(c, vec3(0.20, 0.20, 0.19), net * 0.75 * (1.0 - smoothstep(w2 * 0.6, w2, min(g.x, g.y))) * min(1.0, 0.05 / w2 * 1.6)); }
        #endif
        // the harbour is paved with the same stone, by somebody with more patience
        float paved = smoothstep(uSea + 5.2, uSea + 4.2, vWorld.y) * step(uSea + 1.0, vWorld.y) * smoothstep(0.93, 0.98, vN.y) * smoothstep(uHarbour - 14.0, uHarbour - 6.0, s) * step(e, 60.0);
        if (paved > 0.0) {
          vec2 g = vec2(s, e) / vec2(0.9, 0.6); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 f = abs(fract(g) - 0.5); float gap = max(smoothstep(0.45, 0.485, f.x), smoothstep(0.43, 0.475, f.y)), tone = hash1(dot(floor(g), vec2(1.0, 57.0)));
          vec3 slab = mix(vec3(0.46, 0.42, 0.35), vec3(0.58, 0.54, 0.46), tone) * (0.72 + 0.35 * fine.r + 0.2 * wide.g) * (1.0 - 0.5 * gap); c = mix(c, slab, paved); open = mix(open, 1.0, paved);
        }
        if (road > 0.0) c = mix(c, tarmac(s, lat, e, vRoad.w, fine, wide), road);
        // wet and dark at the waterline
        c *= mix(0.42, 1.0, smoothstep(uSea + 0.4, uSea + 1.7 + wide.g, vWorld.y));
      }
      if (e < 3.0) {
        // grit from the verge on the tarmac, sand and pebbles from the sea
        c = mix(c, vec3(0.50, 0.42, 0.30) * (0.7 + 0.6 * fine.r), smoothstep(-0.55, 0.1, e + 0.5 * (wide.a - 0.5)) * road * 0.55 * step(0.45, fine.r + 0.3 * wide.g));
        vec2 f = (vec2(s, lat) - uSand.xy) / uSand.zw; float far = length(f) + 0.28 * (wide.g - 0.5) + 0.12 * (fine.a - 0.5), sand = smoothstep(1.08, 0.86, far) + 0.55 * smoothstep(1.9, 0.9, far) * step(0.52, fine.r);
        if (sand > 0.0) { float peb = texture2D(uRock, q * 0.9).a, tone = texture2D(uRock, q * 0.9).b; vec3 beach = mix(vec3(0.60, 0.49, 0.33) * (0.8 + 0.35 * fine.r), mix(vec3(0.30, 0.29, 0.28), vec3(0.66, 0.63, 0.57), tone) * peb, step(0.55, wide.a * 0.5 + fine.g * 0.5 + 0.1 * tone)); c = mix(c, beach, clamp(sand, 0.0, 1.0)); }
      }
      // soft shade from whatever grows there, beyond the reach of the real shadows
      vec2 shade = texture2D(uShade, q * uShadeBox.xy + uShadeBox.zw).rg; float away = smoothstep(34.0, 44.0, distance(vWorld, uEye));
      gl_FragColor = vec4(lit(c, n, open * mix(1.0, shade.g, 0.6), 2.0) * mix(1.0, 0.35 + 0.65 * shade.r, away * flat_ * step(e, 120.0)), 1.0);
      if (road > 0.5) gl_FragColor.rgb += sunColour() * gloss(n, 14.0) * 0.018;`,
  });
}
