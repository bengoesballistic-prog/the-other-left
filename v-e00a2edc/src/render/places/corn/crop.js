// The maize. Every plant that anybody can see is a real one, in rows, always in the same spot; the graphics card gets the ones near the car,
// better ones the closer they are. Behind the first few metres the crop closes: a dark wall between the stalks, and a roof of tassels
// that is only ever seen from the hump. Where a car goes through, plants go down and stay down.
import * as THREE from '../../../../vendor/three.module.js';
import { hash2, noise2, smoothstep } from '../../../core/math.js';
import { CAR } from '../../../core/layout.js';
import { CROP, getField } from './field.js';
import { depthMaterial, litMaterial } from './light.js';
import { PLANT_FRAGMENT, PLANT_FRAGMENT_HEAD, PLANT_VERTEX, PLANT_VERTEX_HEAD, SHAPES } from './plant.js';

const ROW = 0.8, STEP = 0.32;              // m between rows (they run north to south) and between plants in a row
const TILE = 8, FLOATS = 11;               // x y z size | turned which deep dry | fall: way, when, how flat
const CLOSED = 5;                          // m into the crop where it closes
const JUNGLE = 12;                         // m: lost in the crop, this is as far as anybody can see
const TILE_ROWS = Math.round(TILE / ROW), IN_ROW = Math.round(TILE / STEP);

/** How far each kind of plant reaches (m), how many there may be. */
const REACH = {
  low: { near: 4.5, mid: 13, far: 75, most: [160, 900, 3600], shade: false },
  medium: { near: 6.5, mid: 20, far: 150, most: [620, 3200, 9000], shade: true },
  high: { near: 12, mid: 32, far: 190, most: [1300, 5600, 14000], shade: true },
};

/** @param {import('../../../types').RenderCtx} ctx @param {import('./light.js').Light} light */
export function createCrop(ctx, light) {
  const { stage, scene, quality } = ctx, field = getField(stage), reach = REACH[quality.level];
  const group = new THREE.Group(); group.name = 'crop'; group.matrixAutoUpdate = false;

  // ------------------------------------------------ the plants
  /** @type {Map<number, { x: number, z: number, s: number, n: number, data: Float32Array }>} */
  const tiles = new Map();
  const pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  const nameOf = (i, j) => (i + 500) * 4096 + j + 500;
  /** all the plants of one square of land, planted when somebody first looks at it */
  const tileAt = (i, j) => {
    const name = nameOf(i, j); let t = tiles.get(name);
    if (t) return t;
    const x0 = i * TILE, z0 = j * TILE, list = [];
    for (let r = 0; r < TILE_ROWS; r++) for (let k = 0; k < IN_ROW; k++) {
      const a = i * TILE_ROWS + r, b = j * IN_ROW + k, h1 = hash2(a, b, 5), h2 = hash2(a, b, 6), h3 = hash2(a, b, 7);
      const x = x0 + (r + 0.5) * ROW + (h1 - 0.5) * 0.10, z = z0 + (k + 0.5) * STEP + (h2 - 0.5) * 0.17, deep = field.depth(x, z);
      if (deep < 0.03 * h3 || hash2(a, b, 8) < 0.035) continue;
      // poorer ones at the edge, taller ones in some places than in others
      const size = 1 + 0.10 * noise2(x / 19, z / 19, 3) + 0.13 * (h3 - 0.5) - 0.10 * (1 - smoothstep(0, 1.2, deep)) * hash2(a, b, 9);
      const dry = 0.36 + 0.34 * noise2(x / 27, z / 27, 11) + 0.42 * (hash2(a, b, 10) - 0.5);
      list.push(x, field.ground(x, z) - 0.02, z, size, h1 * 6.28, hash2(a, b, 12), deep, Math.min(1, Math.max(0, dry)), 0, 0, 0);
    }
    t = { x: x0 + TILE / 2, z: z0 + TILE / 2, s: stage.locate(x0 + TILE / 2, z0 + TILE / 2, null, pos).s, n: list.length / FLOATS, data: new Float32Array(list) };
    tiles.set(name, t);
    return t;
  };
  // what stands along the road is planted now, the rest when somebody goes there
  for (let i = Math.floor(stage.minX / TILE); i * TILE < stage.maxX; i++) for (let j = Math.floor(stage.minZ / TILE); j * TILE < stage.maxZ; j++) {
    const d = field.depth((i + 0.5) * TILE, (j + 0.5) * TILE);
    if (d > -14 && d < CLOSED + TILE) tileAt(i, j);
  }

  /** the camera that matters @type {any} */
  let seenBy = null;
  const layers = [['near', 1, true], ['mid', 1.15, true], ['far', 1.75, false]].map(([shape, wider, casts], k) => {
    const s = SHAPES[/** @type {'near'} */ (shape)](), g = new THREE.InstancedBufferGeometry(), data = new Float32Array(reach.most[k] * FLOATS), buffer = new THREE.InstancedInterleavedBuffer(data, FLOATS);
    buffer.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPart', s.part); g.setIndex(s.index);
    // three.js wants a position to count by
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.part.count * 3), 3));
    g.setAttribute('iPlace', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('iKind', new THREE.InterleavedBufferAttribute(buffer, 4, 4)); g.setAttribute('iFall', new THREE.InterleavedBufferAttribute(buffer, 3, 8));
    g.instanceCount = 0;
    const o = { vertexHead: PLANT_VERTEX_HEAD, vertex: PLANT_VERTEX, fragmentHead: PLANT_FRAGMENT_HEAD, fragment: PLANT_FRAGMENT, side: THREE.DoubleSide, defines: { WIDER: Number(wider).toFixed(2), TUFT: k === 2 ? '4.6' : k ? '2.1' : '1.0', ...(k === 2 ? { FLAT_STALK: 1 } : {}) } };
    const mesh = new THREE.Mesh(g, litMaterial(light, o));
    mesh.name = `corn ${shape}`; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = k; mesh.receiveShadow = true;
    g.setDrawRange(0, s.whole);
    // the mirror makes do with the cheap leaves too, and does not look far
    mesh.onBeforeRender = (_r, _s, camera) => { if (!seenBy || camera === seenBy) return; if (casts) g.setDrawRange(s.whole, s.index.length - s.whole); g.instanceCount = Math.min(g.instanceCount, 1500); };
    mesh.onAfterRender = () => { g.setDrawRange(0, s.whole); g.instanceCount = layer.count; };
    if (casts && quality.shadows && (k || reach.shade)) {
      mesh.castShadow = true; mesh.customDepthMaterial = depthMaterial(light, o);
      mesh.onBeforeShadow = () => g.setDrawRange(s.whole, s.index.length - s.whole); mesh.onAfterShadow = () => g.setDrawRange(0, s.whole);
    }
    group.add(mesh);
    const layer = { mesh, g, data, buffer, most: reach.most[k], count: 0, triangles: s.triangles };
    return layer;
  });

  // ------------------------------------------------ where it closes
  const closing = buildClosing(stage, field), open = { value: 0 }, walls = litMaterial(light, { ...WALL, uniforms: { uOpen: open } }), roof = litMaterial(light, { ...ROOF, uniforms: { uOpen: open } });
  for (const w of closing.walls) { const m = new THREE.Mesh(w, walls); m.name = 'corn wall'; m.renderOrder = 4; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); }
  const roofs = closing.roofs.map((r) => { const m = new THREE.Mesh(r, roof); m.name = 'corn roof'; m.renderOrder = 5; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); return m; });
  // lost in the field the wall is wherever you look: a ring of it goes with the car
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(JUNGLE, JUNGLE, 2.6, 40, 1, true).translate(0, 1.1, 0), litMaterial(light, { ...WALL, uniforms: { uOpen: { value: 0 } }, defines: { RING: 1 }, side: THREE.BackSide }));
  ring.name = 'corn ring'; ring.visible = false; ring.renderOrder = 4; group.add(ring);
  scene.add(group);

  // ------------------------------------------------ who is seen
  const last = { x: 1e9, z: 0, dx: 0, dz: 0, high: 0, field: false }, dir = new THREE.Vector3(), order = [];
  const fill = (run, eye, high, lost) => {
    for (const l of layers) l.count = 0;
    const s = run.s, ahead = stage.sight[Math.min(stage.n - 1, Math.max(0, Math.round(s)))] + 34, R = lost ? 45 : high > 0.05 ? Math.max(reach.far, 60) : reach.far;
    order.length = 0;
    const i0 = Math.floor((eye.x - R) / TILE), i1 = Math.floor((eye.x + R) / TILE), j0 = Math.floor((eye.z - R) / TILE), j1 = Math.floor((eye.z + R) / TILE);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const cx = (i + 0.5) * TILE - eye.x, cz = (j + 0.5) * TILE - eye.z, r = Math.hypot(cx, cz), f = cx * dir.x + cz * dir.z;
      if (r > R + 6 || (f < -7 && r > 34)) continue;                                       // behind us only as far as the mirror cares
      const close = r < 24, d = close ? 0 : field.depth((i + 0.5) * TILE, (j + 0.5) * TILE);
      if (!close && (d < -TILE || d > (high > 0.05 && r < 50 ? 30 : CLOSED + TILE * 0.7))) continue;
      // corn hides corn: along other bits of road nobody can see any
      const t = close || tiles.has(nameOf(i, j)) || high > 0.05 ? tileAt(i, j) : null;
      if (!t || !t.n || (!close && high < 0.05 && (t.s < s - 42 || t.s > s + ahead))) continue;
      order.push([r, t]);
    }
    order.sort((a, b) => a[0] - b[0]);
    for (const [, t] of order) for (let p = 0, d = t.data; p < d.length; p += FLOATS) {
      const dx = d[p] - eye.x, dz = d[p + 2] - eye.z, r = Math.sqrt(dx * dx + dz * dz), deep = d[p + 6];
      if (r > R) continue;
      const lim = lost && r < JUNGLE + 0.5 ? 99 : r < 26 ? CLOSED + 0.6 : 2.6;
      if (deep > (high > 0.05 ? Math.max(lim, high * (r < 45 ? 24 : 8)) : lim)) continue;
      if (deep > lim && r > 14 && d[p + 5] > 0.5) continue;                                 // on the hump: every second one will do
      if (r > 70 && d[p + 5] > 0.62) continue;
      const l = layers[r < reach.near * (lost ? 0.55 : 1) ? 0 : r < reach.mid * (lost ? 0.5 : 1) ? 1 : 2];
      if (l.count >= l.most) continue;
      const o = l.count++ * FLOATS, to = l.data;
      for (let k = 0; k < FLOATS; k++) to[o + k] = d[p + k];
    }
    for (const l of layers) { l.g.instanceCount = l.count; l.mesh.visible = l.count > 0; if (l.count) { l.buffer.clearUpdateRanges(); l.buffer.addUpdateRange(0, l.count * FLOATS); l.buffer.needsUpdate = true; } }
  };

  // ------------------------------------------------ who is run over
  const was = { x: 0, z: 0, yaw: 0, known: false };
  /** @type {number[]} plants that went down in this frame: x, y, z, x, y, z ... */
  const fallen = [];
  const trample = (car, time) => {
    fallen.length = 0;
    const { x, z } = car.pos, moved = Math.hypot(x - was.x, z - was.z), known = was.known && moved < 12, vx = car.vel.x, vz = car.vel.z, v = Math.hypot(vx, vz), way = Math.atan2(vz, vx);
    was.known = true;
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw), steps = known ? Math.max(1, Math.ceil(moved / 1.5)) : 1;
    if (field.depth(x, z) > -3 && (v > 0.3 || !known)) for (let q = 1; q <= steps; q++) {
      const px = known ? was.x + ((x - was.x) * q) / steps : x, pz = known ? was.z + ((z - was.z) * q) / steps : z;
      for (let i = Math.floor((px - 2.6) / TILE); i <= Math.floor((px + 2.6) / TILE); i++) for (let j = Math.floor((pz - 2.6) / TILE); j <= Math.floor((pz + 2.6) / TILE); j++) {
        const d = tileAt(i, j).data;
        for (let p = 0; p < d.length; p += FLOATS) {
          if (d[p + 10] > 0.8) continue;
          const dx = d[p] - px, dz = d[p + 2] - pz, side = Math.abs(dx * c - dz * s), along = Math.abs(dx * s + dz * c);
          if (side > CAR.width / 2 + 0.34 || along > CAR.length / 2 + 0.15) continue;
          const under = side < CAR.width / 2 + 0.06, flat = under ? 0.90 + 0.12 * d[p + 5] : 0.30 + 0.35 * d[p + 5];
          if (flat <= d[p + 10]) continue;
          if (under) fallen.push(d[p], d[p + 1], d[p + 2]);
          // most go down the way the car goes, those at its sides are pushed out of the lane
          d[p + 8] = v > 0.5 ? way + (dx * Math.sin(way) - dz * Math.cos(way) > 0 ? -1 : 1) * (under ? 0.25 + 0.4 * d[p + 5] : 1.1) : d[p + 4]; d[p + 9] = time; d[p + 10] = flat;
        }
      }
    }
    was.x = x; was.z = z;
    return fallen.length > 0;
  };

  /** how high the field lies round here. Not the ground below us: that may be the hump */
  const level = ({ x, z }) => Math.min(field.ground(x + 11, z), field.ground(x - 11, z), field.ground(x, z + 11), field.ground(x, z - 11));
  return {
    group, field, fallen, roof,
    update(run, camera, eye) {
      camera.getWorldDirection(dir); seenBy = camera;
      const { car } = run, time = light.uniforms.uTime.value, high = smoothstep(2.0, 2.5, eye.y - level(eye)), lost = field.depth(car.pos.x, car.pos.z) > 1.5;
      const down = trample(car, time);
      if (down || Math.hypot(eye.x - last.x, eye.z - last.z) > 1.1 || dir.x * last.dx + dir.z * last.dz < 0.97 * Math.hypot(dir.x, dir.z) || Math.abs(high - last.high) > 0.2 || lost !== last.field) {
        fill(run, eye, high, lost);
        const l = Math.hypot(dir.x, dir.z) || 1; Object.assign(last, { x: eye.x, z: eye.z, dx: dir.x / l, dz: dir.z / l, high, field: lost });
      }
      for (const r of roofs) r.visible = high > 0;                       // from the road nobody sees the top of anything
      ring.visible = lost; open.value = lost ? JUNGLE : 0;
      if (lost) { ring.position.set(eye.x, field.ground(eye.x, eye.z), eye.z); ring.updateMatrix(); ring.updateMatrixWorld(true); }
    },
    reset() { for (const t of tiles.values()) for (let p = 0; p < t.data.length; p += FLOATS) t.data[p + 10] = 0; was.known = false; last.x = 1e9; },
    stats: () => ({ plants: layers.map((l) => l.count), triangles: layers.map((l) => l.count * l.triangles), planted: [...tiles.values()].reduce((n, t) => n + t.n, 0) }),
    dispose() {
      scene.remove(group);
      group.traverse((/** @type {any} */ o) => { o.geometry?.dispose(); o.material?.dispose(); o.customDepthMaterial?.dispose(); });
    },
  };
}

// ---------------------------------------------------------------- the closed crop

/** Between the last stalks you can make out it is only dark, with a few paler ones in it. */
const WALL = {
  vertexHead: 'varying float vHigh; varying vec2 vRound;',
  vertex: 'worldPos = (modelMatrix * vec4(position, 1.0)).xyz; worldNormal = normal; vHigh = uv.y * 2.3; vRound = normal.xz;',
  fragmentHead: 'uniform float uOpen; varying float vHigh; varying vec2 vRound;',
  fragment: /* glsl */ `
    if (distance(vWorld.xz, uCar.xy) < uOpen) discard;
    vec2 field = fieldAt(vWorld.xz);
    #ifdef RING
      if (field.y < 4.5) discard;
    #endif
    float u = dot(vWorld.xz, vec2(-vRound.y, vRound.x)) * 7.0, i = floor(u), f = abs(fract(u) - 0.5 - 0.25 * (hash1(i) - 0.5)), stalk = smoothstep(0.10, 0.05, f) * step(0.35, hash1(i + 3.0));
    float leaves = hash1(floor(u * 1.7 + vHigh * 2.0) + floor(vHigh * 5.0 - fract(u * 1.7) * 1.4) * 37.0), up = smoothstep(0.1, 2.3, vHigh);
    vec3 colour = mix(vec3(0.045, 0.050, 0.016), vec3(0.125, 0.125, 0.040), leaves * leaves) + stalk * vec3(0.07, 0.06, 0.022);
    gl_FragColor = vec4(colour * (softLight(vec3(0.0, 1.0, 0.0)) * mix(0.10, 0.55, up * up) + sunColour() * 0.16 * up * up * up), 1.0);`,
};
/** The field from above: tassels in rows, gusts running over it. */
const ROOF = {
  vertexHead: 'varying float vDry;',
  vertex: 'worldPos = position; worldNormal = vec3(0.0, 1.0, 0.0); vDry = uv.x;',
  fragmentHead: /* glsl */ `varying float vDry; uniform float uOpen;
    float lump(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); float n = dot(i, vec2(1.0, 157.0)); return mix(mix(hash1(n), hash1(n + 1.0), f.x), mix(hash1(n + 157.0), hash1(n + 158.0), f.x), f.y); }`,
  fragment: /* glsl */ `
    vec2 p = vWorld.xz; if (distance(p, uCar.xy) < uOpen) discard;
    vec3 v = vWorld - uEye; float far = length(v), s = max(dot(v / far, uSun), 0.0);
    float blur = max(fwidth(p.x), fwidth(p.y)), close = smoothstep(0.9, 0.15, blur), row = 0.5 + 0.5 * cos(p.x * 7.854), tuft = lump(p * vec2(5.0, 3.1)), clump = lump(p * 0.9), patchy = lump(p * 0.06);
    float w = dot(p, uWind), wave = 0.5 + 0.5 * sin(w * 0.16 - uTime * 1.35 + 1.6 * sin(p.x * 0.043 + p.y * 0.031 + uTime * 0.21));
    float top = mix(0.62, smoothstep(0.25, 0.8, tuft * 0.7 + row * 0.5), close);
    vec3 colour = mix(vec3(0.050, 0.070, 0.014), mix(vec3(0.235, 0.205, 0.052), vec3(0.40, 0.285, 0.095), clump * 0.6 + 0.4 * patchy), top * (0.60 + 0.40 * vDry));
    colour *= (0.66 + 0.42 * patchy + 0.30 * wave + 0.15 * clump) * mix(0.42, 1.0, smoothstep(6.0, 48.0, far));      // close by you look down between the plants
    // toward the sun the tassels glow, away from it they are simply lit
    gl_FragColor = vec4(colour * (softLight(vec3(0.0, 1.0, 0.0)) * mix(0.55, 1.0, top) + sunColour() * (0.36 + 0.80 * s * s) * mix(0.40, 1.0, top)), 1.0);`,
};

/** Marching squares through the depth of the field: a wall where the crop closes, and a roof over everything behind it. */
function buildClosing(stage, field) {
  const C = 2, PART = 96, walls = new Map(), roofs = new Map(), nx = Math.floor((stage.maxX - stage.minX) / C), nz = Math.floor((stage.maxZ - stage.minZ) / C);
  const bucket = (map, x, z) => { const k = `${Math.floor(x / PART)},${Math.floor(z / PART)}`; if (!map.has(k)) map.set(k, { p: [], n: [], uv: [], i: [] }); return map.get(k); };
  const D = (i, j) => field.depth(stage.minX + i * C, stage.minZ + j * C);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = stage.minX + i * C, z = stage.minZ + j * C, c = [[x, z, D(i, j)], [x + C, z, D(i + 1, j)], [x + C, z + C, D(i + 1, j + 1)], [x, z + C, D(i, j + 1)]], cut = [];
    for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4]; if (a[2] > CLOSED !== b[2] > CLOSED) { const t = (CLOSED - a[2]) / (b[2] - a[2]); cut.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] > CLOSED]); } }
    for (let k = 0; k + 1 < cut.length; k += 2) {
      // with the crop on the left the wall faces us
      const [a, b] = cut[k][2] ? [cut[k], cut[k + 1]] : [cut[k + 1], cut[k]], o = bucket(walls, x, z), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l], at = o.p.length / 3;
      const out = field.depth((a[0] + b[0]) / 2 + n[0], (a[1] + b[1]) / 2 + n[2]) < CLOSED ? 1 : -1;
      for (const q of [a, b]) for (const up of [0, 1]) { o.p.push(q[0], field.ground(q[0], q[1]) + (up ? 2.32 : -0.15), q[1]); o.n.push(n[0] * out, 0, n[2] * out); o.uv.push(0, up); }
      if (out > 0) o.i.push(at, at + 1, at + 2, at + 2, at + 1, at + 3); else o.i.push(at, at + 2, at + 1, at + 2, at + 3, at + 1);
    }
  }
  // the roof: small squares where the crop begins, big ones in the middle of the field
  const roofAt = (x, z, size) => {
    const o = bucket(roofs, x, z), at = o.p.length / 3;
    for (const [a, b] of [[0, 0], [size, 0], [0, size], [size, size]]) { o.p.push(x + a, field.ground(x + a, z + b) + CROP - 0.47 + 0.10 * noise2((x + a) / 7, (z + b) / 7, 21), z + b); o.n.push(0, 1, 0); o.uv.push(0.5 + 0.5 * noise2((x + a) / 27, (z + b) / 27, 11), 0); }
    o.i.push(at, at + 2, at + 1, at + 1, at + 2, at + 3);
  };
  for (let j = 0; j < nz; j += 4) for (let i = 0; i < nx; i += 4) {
    const x = stage.minX + i * C, z = stage.minZ + j * C, all = [0, 1, 2, 3, 4].flatMap((b) => [0, 1, 2, 3, 4].map((a) => D(i + a, j + b)));
    if (Math.min(...all) > 9) { roofAt(x, z, C * 4); continue; }
    for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) if (Math.min(all[b * 5 + a], all[b * 5 + a + 1], all[b * 5 + a + 5], all[b * 5 + a + 6]) > 1.1) roofAt(x + a * C, z + b * C, C);
  }
  const make = (o) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2)); g.setIndex(o.i); g.computeBoundingSphere(); return g; };
  return { walls: [...walls.values()].map(make), roofs: [...roofs.values()].map(make) };
}
