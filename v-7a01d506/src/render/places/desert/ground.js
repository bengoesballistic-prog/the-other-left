// Everything you can stand on: the pale road, the red land beside it, the dry river, the mesa, and the plain out to the horizon.
// Up to 8 m from the edge the ground is a ribbon that follows the road (in the canyon it ends at the foot of the rock). Beyond it lie
// squares that grow with the distance, and past those one coarse sheet that reaches further than anybody can see.
import * as THREE from '../../../../vendor/three.module.js';
import { clamp, lerp, noise2, smoothstep } from '../../../core/math.js';
import { FOOT } from '../../../core/places/desert.js';
import { getRoadField } from '../../world/field.js';
import { SUN_DIR } from '../../look.js';
import { LIGHT, ROCK, bakery, litMaterial, shadeOf } from './light.js';
import { gritTexture, rockTexture } from './textures.js';

const LENGTH = 64, ROW = 1, NEAR = 85;            // m of road in one piece, m between rows, m up to which every row is drawn
const CORE = [0, 0.3, 0.56, 0.72, 0.88, 1.15, 1.7, 2.6];
const EDGE = [-0.75, -0.3, 0, 0.35, 0.8, 1.3, 2, 2.8, 3.8, 5, 6.4, 8];
const REACH = EDGE[EDGE.length - 1], TILE = 128, END = 116;
const SEE = 5200;                                 // m. The camera of the forest only sees 1400
const pause = () => new Promise((r) => setTimeout(r, 0));

/** The height of the land anywhere: the grid of the physics where there is one, the same country carried on elsewhere. @param {import('../../../types').Stage} stage */
export function landOf({ grid: { nx, nz, h }, minX, minZ, maxX, maxZ, place, survey }, seed = 44) {
  return (x, z) => {
    if (x <= minX + 1 || z <= minZ + 1 || x >= maxX - 1 || z >= maxZ - 1) return place.land(x, z, seed, 0, 999, 1, 0, survey);
    const fx = x - minX, fz = z - minZ, i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(nz - 2, Math.floor(fz)), tx = fx - i, tz = fz - j, g = j * nx + i;
    return (h[g] * (1 - tx) + h[g + 1] * tx) * (1 - tz) + (h[g + nx] * (1 - tx) + h[g + nx + 1] * tx) * tz;
  };
}
/** 1 where rock stands at both sides of the road */
export const inSlot = (stage, s) => (Number.isFinite(stage.walls.at[1][clamp(Math.round(s), 0, stage.n - 1)]) ? 1 : 0);

/** So deep between the walls that nothing outside can be seen, neither ahead nor in the mirror */
export const buried = ({ survey: v }, s) => s > v.slot0 + 90 && s < v.slot1 - 130;

/** @param {import('../../../types').RenderCtx} ctx @param {{ over(x: number, z: number): number }} buttes what stands on the land and throws a shadow on it */
export async function createGround(ctx, buttes) {
  const { stage, scene, renderer, quality } = ctx, group = new THREE.Group(), lite = quality.level === 'low'; group.name = 'ground';
  const rock = rockTexture(renderer, lite ? 256 : 512), grit = gritTexture(renderer);
  await pause();
  const land = landOf(stage), height = (x, z) => Math.max(land(x, z), buttes.over(x, z)), bake = bakery(height), material = groundMaterial(scene, stage, { rock, grit });
  const add = (g, name) => { const m = new THREE.Mesh(g, material); m.name = name; m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = 20; group.add(m); return m; };
  const pieces = [];
  for (let s = 0; s < stage.length - 1; s += LENGTH) {
    const { g, near, far, last } = ribbon(stage, s, Math.min(stage.length, s + LENGTH), bake); pieces.push({ m: add(g, 'road'), near, far, last, c: g.boundingSphere });
    if (s % 512 === 0) await pause();
  }
  const lands = [], plains = [];
  for (const make of tiles(stage, land, bake, lite)) { const g = make(); if (g) { const m = add(g, 'land'); m.castShadow = quality.shadows && g.userData.steep; lands.push(m); } if (lands.length % 24 === 23) await pause(); }
  for (const g of plain(stage, land, bake)) { const m = add(g, 'plain'); m.renderOrder = 21; plains.push(m); }
  scene.add(group);

  const eye = new THREE.Vector3(), reach = lite ? 420 : 900;
  let camera_ = null, was = 0;
  return {
    group, rock, grit, land, bake, material,
    update(dt, run, view, camera) {
      if (camera && !camera_) { camera_ = camera; was = camera.far; camera.far = SEE; camera.updateProjectionMatrix(); }
      eye.setFromMatrixPosition(camera.matrixWorld);
      for (const p of pieces) { const d = p.c.center.distanceTo(eye) - p.c.radius; if (d < (lite ? NEAR / 2 : NEAR)) p.m.geometry.setDrawRange(0, p.near); else if (d < 260) p.m.geometry.setDrawRange(p.near, p.far); else p.m.geometry.setDrawRange(p.near + p.far, p.last); }
      const deep = buried(stage, run.s), see = deep ? 90 : reach; for (const m of plains) m.visible = !deep;
      for (const m of lands) m.visible = m.geometry.boundingSphere.center.distanceTo(eye) - m.geometry.boundingSphere.radius < see;
    },
    dispose() {
      if (camera_) { camera_.far = was; camera_.updateProjectionMatrix(); }
      scene.remove(group); for (const m of /** @type {any[]} */ (group.children)) m.geometry.dispose(); material.dispose(); rock.dispose(); grit.dispose();
    },
  };
}

/** How much sky the bottom of the canyon sees at s, `up` metres above the road */
export const skyInSlot = (stage, s, up = 0) => { const v = stage.survey, i = clamp(Math.round(s), 0, stage.n - 1), deep = v.rock(stage.px[i], stage.pz[i]); return lerp(1, clamp(0.26 + up / 22, 0, 1), deep); };

/** One piece of road with what is beside it. Index: every row, then every fourth. */
function ribbon(stage, s0, s1, bake) {
  const rows = Math.round((s1 - s0) / ROW) + 1, side = CORE.length - 1 + EDGE.length, cols = side * 2 + 1, n = rows * cols;
  const pos = new Float32Array(n * 3), road = new Float32Array(n * 4), light = new Float32Array(n * 3), at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }, v = stage.survey;
  for (let r = 0; r < rows; r++) {
    const s = Math.min(s1, s0 + r * ROW); stage.at(s, at);
    const half = at.width / 2, rx = Math.cos(at.yaw), rz = -Math.sin(at.yaw), slot = inSlot(stage, s), open = skyInSlot(stage, s), deep = v.rock(at.x, at.z);
    for (let c = -side; c <= side; c++) {
      const k = Math.abs(c), w = Math.sign(c), i = r * cols + c + side;
      let lat = k < CORE.length ? CORE[k] : half + (slot ? Math.min(FOOT + 1.4, EDGE[k - CORE.length]) : EDGE[k - CORE.length]);
      if (k < CORE.length) lat = Math.min(lat, half - 0.9 + k * 0.01);
      const x = at.x + rx * lat * w, z = at.z + rz * lat * w, e = lat - half;
      let y = stage.heightAt(x, z);
      if (e > 1 && slot) y = Math.min(y, at.y + 0.2);
      if (e >= REACH) y -= 0.45;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      road[i * 4] = s; road[i * 4 + 1] = lat * w; road[i * 4 + 2] = Math.max(e, 5 - Math.min(s, stage.length - s)); road[i * 4 + 3] = at.yaw;
      light[i * 3] = deep > 0.02 || k % 3 === 0 ? bake.sun(x, y, z, deep > 0.02 ? 34 : 20) : light[(i - 1) * 3]; light[i * 3 + 1] = open;
      // right at the foot of a wall that has the sun behind it there is none, whatever a height every metre says
      if (slot && e > 0.3 && (rx * SUN_DIR.x + rz * SUN_DIR.z) * w > 0.05) light[i * 3] = 0; light[i * 3 + 2] = Math.min(60, Math.abs(v.river(x, z)));
    }
  }
  const idx = [], strips = (by) => { const from = idx.length; for (let r = 0; r < rows - 1; r += by) { const q = Math.min(rows - 1, r + by); for (let c = 0; c < cols - 1; c++) { const a = r * cols + c, d = q * cols + c; idx.push(a, a + 1, d, a + 1, d + 1, d); } } return idx.length - from; };
  const near = strips(1), far = strips(4);
  // from far away a road is a ribbon with an edge, not a landscape
  const thin = [-side, -side + 2, -side + 5, -side + 8, -side + 10, -side + 12, -4, 0, 4].flatMap((c) => (c < 0 ? [c, -c] : [c])).filter((c, i, a) => a.indexOf(c) === i).sort((a, b) => a - b).map((c) => c + side), from = idx.length;
  for (let r = 0; r < rows - 1; r += 8) { const q = Math.min(rows - 1, r + 8); for (let k = 0; k < thin.length - 1; k++) { const a = r * cols + thin[k], b = r * cols + thin[k + 1], d = q * cols + thin[k], e = q * cols + thin[k + 1]; idx.push(a, b, d, b, e, d); } }
  const last = idx.length - from, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aRoad', new THREE.BufferAttribute(road, 4)); g.setAttribute('aBake', new THREE.BufferAttribute(light, 3));
  g.setIndex(idx.slice(0, near)); g.computeVertexNormals(); g.setIndex(idx);
  // the first and last row only know half their neighbours
  const o = { x: 0, y: 1, z: 0 }, { normal } = g.attributes;
  for (const r of [0, rows - 1]) for (let c = 0; c < cols; c++) { const i = r * cols + c; stage.normalAt(pos[i * 3], pos[i * 3 + 2], o); if (o.y > 0.8) normal.setXYZ(i, o.x, o.y, o.z); }
  g.computeBoundingSphere();
  return { g, near, far, last };
}

/** The land from 7 m beyond the edge to the end of what the physics knows, as a list of things that each make one tile. */
function tiles(stage, land, bake, lite) {
  const field = getRoadField(stage), M = 24, ox = stage.minX - M, oz = stage.minZ - M, v = stage.survey;
  const W = Math.ceil((stage.maxX - stage.minX + 2 * M) / TILE) * TILE, H = Math.ceil((stage.maxZ - stage.minZ + 2 * M) / TILE) * TILE, sizes = new Uint8Array(W * H);
  const dist = (x, z) => field.at(ox + x, oz + z), pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  /** cliffs need small squares, wherever they are */
  const cliff = (x, z, q) => { const X = ox + x + q / 2, Z = oz + z + q / 2, a = v.mesa(X, Z), b = v.rock(X, Z), r = Math.abs(v.river(X, Z)); return (a > 0 && a < 1) || (b > 0 && b < 1) || (r > 22 && r < 40); };
  const wanted = (x, z, q) => { const d = dist(x + q / 2, z + q / 2) - q * 0.71; return d < 16 && !lite ? 1 : d < (lite ? 20 : 34) || cliff(x, z, q) ? 2 : d < (lite ? 46 : 66) ? 4 : 8; };
  const list = [];
  for (let tz = 0; tz < H; tz += TILE) for (let tx = 0; tx < W; tx += TILE) {
    const leaves = [];
    const split = (x, z, q) => {
      if (dist(x + q / 2, z + q / 2) - q * 0.71 > END) return;
      if (q > 8 || q > wanted(x, z, q)) { const h = q / 2; split(x, z, h); split(x + h, z, h); split(x, z + h, h); split(x + h, z + h, h); return; }
      leaves.push([x, z, q]); for (let k = 0; k < q; k++) sizes.fill(q, (z + k) * W + x, (z + k) * W + x + q);
    };
    split(tx, tz, TILE);
    if (leaves.length) list.push([tx, tz, leaves]);
  }
  const sizeAt = (x, z) => (x < 0 || z < 0 || x >= W || z >= H ? 0 : sizes[z * W + x]), slot = new Int32Array((TILE + 1) * (TILE + 1));
  return list.map(([tx, tz, leaves]) => () => {
    slot.fill(-1);
    const P = [], N = [], R = [], B = [], I = [], hidden = []; let steep = false;
    const vertex = (x, z, q) => {
      const key = (z - tz) * (TILE + 1) + (x - tx); if (slot[key] >= 0) return slot[key];
      const X = ox + x, Z = oz + z, near = dist(x, z) < 26; let y = land(X, Z), under = false;
      if (near) {
        stage.locate(X, Z, null, pos);
        // the ribbon does the talking here
        if (pos.s > 1 && pos.s < stage.length - 1) { if (inSlot(stage, pos.s)) under = pos.edge < 4.6; else if (pos.edge < REACH - 0.1) { under = pos.edge < REACH - 1.6; y -= 0.5 * clamp(REACH - 0.1 - pos.edge, 0, 1) + 0.02; } }
      } else { pos.s = 0; pos.edge = 60; }
      const d = Math.max(0.9, q * 0.6), sx = (land(X + d, Z) - land(X - d, Z)) / (2 * d), sz = (land(X, Z + d) - land(X, Z - d)) / (2 * d), l = 1 / Math.hypot(sx, 1, sz); if (l < 0.7) steep = true;
      P.push(X, y, Z); N.push(-sx * l, l, -sz * l); R.push(pos.s, 99, Math.max(3, pos.edge), 0); B.push(bake.sun(X, y, Z, 48, 2.4), 1, Math.min(60, Math.abs(v.river(X, Z)))); hidden.push(under);
      return (slot[key] = P.length / 3 - 1);
    };
    const tri = (a, b, c) => { if (!(hidden[a] && hidden[b] && hidden[c])) I.push(a, b, c); };
    for (const [x, z, q] of leaves) {
      // walk the outline, stopping at every corner a finer neighbour has: that keeps the mesh free of cracks
      const ring = [];
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x + k, z - 1) || q)) ring.push([x + k, z]);
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x + q, z + k) || q)) ring.push([x + q, z + k]);
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x + q - 1 - k, z + q) || q)) ring.push([x + q - k, z + q]);
      for (let k = 0; k < q; k += Math.min(q, sizeAt(x - 1, z + q - 1 - k) || q)) ring.push([x, z + q - k]);
      const c = ring.map(([a, b]) => vertex(a, b, q));
      if (c.length === 4) {
        const y = (i) => P[c[i] * 3 + 1];
        if (Math.abs(y(0) - y(2)) < Math.abs(y(1) - y(3))) { tri(c[0], c[2], c[1]); tri(c[0], c[3], c[2]); } else { tri(c[0], c[3], c[1]); tri(c[1], c[3], c[2]); }
      } else { const m = vertex(x + q / 2, z + q / 2, q); for (let i = 0; i < c.length; i++) tri(m, c[(i + 1) % c.length], c[i]); }
    }
    if (!I.length) return null;
    const g = sheet(P, N, R, B, I); g.userData.steep = steep; return g;
  });
}
function sheet(P, N, R, B, I) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(R, 4)); g.setAttribute('aBake', new THREE.Float32BufferAttribute(B, 3));
  g.setIndex(I); g.computeBoundingSphere(); return g;
}

/** The plain to the horizon: rings of squares round the whole stage, each ring twice as coarse as the one inside it. */
function plain(stage, land, bake) {
  const field = getRoadField(stage), cx = (stage.minX + stage.maxX) / 2, cz = (stage.minZ + stage.maxZ) / 2, sheets = [];
  let P = [], N = [], R = [], B = [], I = [], slots = new Map();
  const inside = (x, z) => x > field.minX && x < field.maxX && z > field.minZ && z < field.maxZ, near = (x, z) => (inside(x, z) ? field.at(x, z) : 150);
  const out = (x, z) => Math.max(0, Math.max(Math.abs(x - cx) - (stage.maxX - stage.minX) / 2, Math.abs(z - cz) - (stage.maxZ - stage.minZ) / 2));
  // the further away, the more the country rolls. Close by it ducks under the fine squares
  const y = (x, z) => land(x, z) + smoothstep(100, 900, out(x, z)) * (14 * noise2(x / 700, z / 700, 31) + 4 * noise2(x / 210, z / 210, 32) + 6) - 1.6 * (1 - smoothstep(END - 14, END + 20, near(x, z)));
  const vertex = (x, z, q) => {
    const key = x * 100003 + z; if (slots.has(key)) return slots.get(key);
    const d = q * 0.5, sx = (y(x + d, z) - y(x - d, z)) / (2 * d), sz = (y(x, z + d) - y(x, z - d)) / (2 * d), l = 1 / Math.hypot(sx, 1, sz), Y = y(x, z);
    P.push(x, Y, z); N.push(-sx * l, l, -sz * l); R.push(0, 99, 200, 0); B.push(out(x, z) < 300 ? bake.sun(x, Y, z, 60, 5) : 1, 1, Math.min(60, Math.abs(stage.survey.river(x, z)))); slots.set(key, P.length / 3 - 1); return P.length / 3 - 1;
  };
  const span = Math.max(stage.maxX - stage.minX, stage.maxZ - stage.minZ) / 2;
  const X0 = Math.round(cx), Z0 = Math.round(cz), split = (x, z, q) => {
    const far = out(x + q / 2, z + q / 2) - q * 0.7, want = far < 0 ? (near(x + q / 2, z + q / 2) < 132 ? 16 : 32) : far < 200 ? 32 : far < 700 ? 64 : 256;
    if (q > want) { const h = q / 2; split(x, z, h); split(x + h, z, h); split(x, z + h, h); split(x + h, z + h, h); return; }
    if (near(x + q / 2, z + q / 2) + q * 0.71 < END - 6) return;
    const a = vertex(x, z, q), b = vertex(x + q, z, q), c = vertex(x, z + q, q), d = vertex(x + q, z + q, q); I.push(a, c, b, b, c, d);
    // squares of different sizes do not quite meet: a skirt hides that
    if (q >= 32) for (const [i, j] of [[b, a], [a, c], [c, d], [d, b]]) { const k = P.length / 3; for (const s of [i, j]) { P.push(P[s * 3], P[s * 3 + 1] - q * 0.12, P[s * 3 + 2]); N.push(N[s * 3], N[s * 3 + 1], N[s * 3 + 2]); R.push(0, 99, 200, 0); B.push(B[s * 3], 1, B[s * 3 + 2]); } I.push(i, j, k, j, k + 1, k); }
  };
  const big = 2048, m = Math.ceil((span + 4200) / big);
  const close = () => { if (I.length) sheets.push(sheet(P, N, R, B, I)); P = []; N = []; R = []; B = []; I = []; slots = new Map(); };
  // in four pieces where the squares are small, so that what is behind you is not drawn
  for (let j = -m; j < m; j++) for (let i = -m; i < m; i++) { const q = big / 2, near = i >= -1 && i < 1 && j >= -1 && j < 1; for (const [a, b] of near ? [[0, 0], [q, 0], [0, q], [q, q]] : [[0, 0]]) { split(X0 + i * big + a, Z0 + j * big + b, near ? q : big); if (near) close(); } if (!near && i === m - 1) close(); }
  close(); return sheets;
}

function groundMaterial(scene, stage, { rock, grit }) {
  const p = stage.puddles[0];
  return litMaterial(shadeOf(scene), {
    vertexHead: 'attribute vec4 aRoad; attribute vec3 aBake; varying vec4 vRoad; varying vec3 vBake; varying vec3 vN;',
    vertex: 'worldPos = position; worldNormal = normal; vN = normal; vRoad = aRoad; vBake = aBake;',
    uniforms: { uRock: { value: rock }, uGrit: { value: grit }, uSand: { value: new THREE.Vector4(p.s, p.lat, p.len / 2, p.wid / 2) } },
    fragmentHead: /* glsl */ `uniform vec4 uSand; varying vec4 vRoad; varying vec3 vBake; varying vec3 vN;\n${ROCK}\n${LIGHT}`,
    fragment: /* glsl */ `
      float s = vRoad.x, lat = vRoad.y, e = vRoad.z, d = distance(vWorld, uEye); vec3 n = normalize(vN); vec2 q = vWorld.xz, along = vec2(-sin(vRoad.w), -cos(vRoad.w));
      vec4 fine = texture2D(uGrit, q * 0.83), wide = texture2D(uGrit, q * 0.057), broad = texture2D(uGrit, q * 0.0087 + 0.3), vast = texture2D(uGrit, q * 0.0011 + 0.7); vec3 c;
      float close = 1.0 - smoothstep(18.0, 60.0, d), blur = 1.0 - smoothstep(40.0, 260.0, d);
      // how much of this is road: no line anywhere, sand creeps in and gravel creeps out
      float ragged = e + (wide.g - 0.5) * 1.9 + (texture2D(uGrit, q * 0.31).g - 0.5) * 0.8, road = 1.0 - smoothstep(-0.55, 0.75, ragged);
      float steep = 1.0 - smoothstep(0.66, 0.86, n.y + 0.16 * (wide.g - 0.5));
      // red earth, swept by the wind: bare here, a crust of dark pebbles there, pale sand where it lies in the lee
      vec3 earth = mix(vec3(0.37, 0.145, 0.058), vec3(0.48, 0.225, 0.098), smoothstep(0.28, 0.72, 0.5 * wide.g + 0.5 * broad.g));
      earth = mix(earth, vec3(0.27, 0.105, 0.050), smoothstep(0.45, 0.80, broad.g + 0.22 * (wide.a - 0.5)) * 0.7);
      earth = mix(earth, vec3(0.55, 0.305, 0.150), smoothstep(0.44, 0.78, 0.6 * vast.g + 0.4 * broad.g + 0.10 * (wide.g - 0.5)) * 0.62);
      float peb = smoothstep(0.35, 0.75, wide.g + 0.3 * (broad.g - 0.5)) * blur;
      earth *= mix(1.0, 0.66 + 0.68 * fine.a, peb) * (0.86 + 0.28 * fine.r);
      n = normalize(n + vec3(fine.a - 0.5, 0.0, fine.r - 0.5) * 0.34 * blur * (1.0 - steep));
      // little ripples the wind has made, and bushes too far away to be drawn
      float comb = sin(dot(q, vec2(0.83, 0.55)) * 21.0 + 9.0 * wide.g + 14.0 * broad.g); n = normalize(n + vec3(0.83, 0.0, 0.55) * comb * 0.11 * close * smoothstep(0.52, 0.68, broad.r + wide.g - 0.5) * smoothstep(0.6, 2.0, e));
      float scrub = smoothstep(0.735, 0.80, texture2D(uGrit, q * 0.094).r + 0.12 * (broad.g - 0.5)) * smoothstep(70.0, 190.0, d); earth = mix(earth, vec3(0.135, 0.115, 0.055), scrub * 0.62 * (1.0 - steep));
      c = earth;
      if (steep > 0.0) { vec3 m = n; vec4 r = rockAt(vWorld, m, 0.075, 1.5); c = mix(c, r.rgb, steep); n = normalize(mix(n, m, steep)); }
      float bed = 1.0 - smoothstep(21.0, 27.0, vBake.z + 3.0 * (wide.g - 0.5));
      if (bed > 0.0) {
        // where the river was: mud that has dried and torn, sand in the channels
        float net = texture2D(uGrit, q * 0.17).b, small = texture2D(uGrit, q * 0.47 + 0.2).b, mud = smoothstep(0.36, 0.56, wide.g * 0.5 + broad.g * 0.5 + 0.02), ink = mix(1.0, min(net, 0.45 + 0.55 * small), mud * (1.0 - smoothstep(60.0, 150.0, d)));
        vec3 dry = mix(vec3(0.66, 0.43, 0.25), vec3(0.50, 0.375, 0.27), mud) * (0.84 + 0.3 * fine.r) * mix(0.24, 1.0, ink); c = mix(c, dry, bed * (1.0 - steep));
      }
      if (road > 0.0) {
        // washboard: ripples right across, deepest where everybody brakes and accelerates
        float wob = 0.7 * sin(lat * 1.3 + s * 0.05) + 2.2 * wide.g, wave = sin(s * 10.4 + wob), much = smoothstep(0.30, 0.62, texture2D(uGrit, vec2(s * 0.0062, 0.37)).g + 0.15 * (wide.g - 0.5));
        float l = abs(lat - 0.25 * sin(s * 0.043)), track = exp(-pow((l - 0.74) / 0.24, 2.0)), second = exp(-pow((abs(lat - 0.8 * sin(s * 0.021 + 1.0)) - 1.75) / 0.22, 2.0)), ridge = exp(-pow((l - 1.22) / 0.16, 2.0));
        vec3 sand = mix(vec3(0.60, 0.385, 0.215), vec3(0.70, 0.485, 0.295), smoothstep(0.3, 0.7, wide.g)) * (0.90 + 0.2 * fine.r);
        sand *= 1.0 - 0.17 * track - 0.09 * second * smoothstep(0.3, 0.6, broad.g + 0.2); sand *= 1.0 + 0.10 * ridge;
        sand *= mix(1.0, 0.72 + 0.56 * fine.a, 0.55 * blur * (0.35 + 0.65 * smoothstep(-1.6, 0.0, e)) * (1.0 - track));
        // tyres that went across it sideways
        float skid = texture2D(uGrit, vec2(lat * 0.21 + 0.13 * sin(s * 0.06), s * 0.011)).g; sand *= 1.0 - 0.12 * smoothstep(0.60, 0.72, skid) * blur;
        float ripple = much * (1.0 - 0.45 * ridge) * (1.0 - smoothstep(14.0, 52.0, d)); sand *= 1.0 + 0.03 * wave * ripple;
        vec3 m = normalize(vN + vec3(along.x, 0.0, along.y) * cos(s * 10.4 + wob) * 0.12 * ripple + vec3(fine.r - 0.5, 0.0, fine.a - 0.5) * 0.20 * blur + vec3(-along.y, 0.0, along.x) * sign(lat) * (l - 0.74) * track * 0.5);
        c = mix(c, sand, road); n = normalize(mix(n, m, road));
      }
      if (abs(s - uSand.x) < uSand.z * 1.6 && e < 6.0) {
        // the deep sand: churned, soft, and paler than everything
        vec2 f = (vec2(s, lat) - uSand.xy) / uSand.zw; float far = length(f) + 0.22 * (wide.g - 0.5) + 0.10 * (fine.r - 0.5), sand = smoothstep(1.10, 0.84, far);
        float churn = texture2D(uGrit, vec2(lat * 0.24 + 0.05 * sin(s * 0.3), s * 0.035)).g, lump = texture2D(uGrit, q * 0.23).g;
        vec3 soft = vec3(0.86, 0.645, 0.42) * (0.62 + 0.42 * churn + 0.34 * lump) * (0.92 + 0.16 * fine.r); c = mix(c, soft, sand);
        n = normalize(n + (vec3(-along.y, 0.0, along.x) * (churn - 0.5) * 1.5 + vec3(lump - 0.5, 0.0, fine.r - 0.5) * 0.6) * sand * blur);
      }
      if (vBake.y < 0.8) shut = mix(1.0, vBake.x, smoothstep(0.1, 0.6, e));
      gl_FragColor = vec4(lit(c, n, vBake.xy, 2.0), 1.0);
      // the haze is thicker down where the dust is
      gl_FragColor.rgb += sunColour() * gloss(n, 9.0) * 0.012 * road;`,
  });
}
