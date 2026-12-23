// The ploughed road as one long ribbon, cut into chunks: the packed snow the wheels run on, exactly as high as the car
// thinks it is, and the banks the plough has left on both sides of it.
import * as THREE from '../../../../vendor/three.module.js';
import { clamp, clamp01, lerp, noise2, smoothstep } from '../../../core/math.js';
import { CAR } from '../../../core/layout.js';
import { bankAt, bankHeight } from '../../../core/places/snow.js';
import { within } from '../../../core/places/land.js';
import { landOf, RIBBON } from './land.js';

const CHUNK = 48, ROW = 0.5, COARSE = 4;
// Cross-section, one side. Fine around the worn track at 0.72 m, and again where the blade has cut the bank
const INNER = [0.24, 0.46, 0.6, 0.72, 0.84, 0.98, 1.22, 1.7];
const FROM_EDGE = [-0.75, -0.35, 0, 0.24, 0.4, 0.5, 0.57, 0.66, 0.8, 1.0, 1.3, 1.7, 2.2, 2.8, RIBBON.overlapFrom, RIBBON.overlapTo, RIBBON.reach];
/** the shape the blade leaves, at the same places: share of the bank's height. Beyond them the bank is what the ground is */
const CUT = [0, 0, 0, 0.02, 0.07, 0.22, 0.62, 0.92, 1.02, 1.06, 1.03, 0.94];
const HALF = INNER.length + FROM_EDGE.length, COLS = HALF * 2 + 1;

/** 0..1: how much powder lies here, in a tongue across the road with a tail that the wind has drawn out */
export function driftAt(p, s, lat) {
  const wob = 0.22 * noise2(s / 2.9, lat / 2.3 + 7, 3) + 0.1 * noise2(s / 0.9, lat / 0.9, 4);
  const a = (s - p.s) / (p.len / 2) + 0.16 * lat / 3, b = (lat - p.lat) / (p.wid / 2 + 0.6);
  return clamp01((1.06 + wob - Math.sqrt(a * a + b * b * 0.55)) / 0.42);
}

/** @typedef {{ s0: number, s1: number, geometry: THREE.BufferGeometry, fine: number, coarse: number, whole?: any[] | null, before?: any[] | null }} RoadChunk  whole: what it was when the run began. before: when a car went into it for good */

/**
 * @param {import('../../../types').Stage} stage
 * @returns {RoadChunk[]}
 *   aRoad = m along, m right of the middle, heading, m outside the edge. aSnow = bank 0..1, height on it 0..1, drift, ice. aBend = curvature x 40
 */
export function buildRoad(stage) {
  const chunks = [], cuts = [];
  for (let s = 0; s < stage.length - CHUNK / 2; s += CHUNK) cuts.push(s);
  cuts.push(stage.length);
  const land = landOf(stage), at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }, n3 = [0, 1, 0], { walls, parts } = stage;
  /** 1 where the car meets a bank, fading over a few metres where that ends */
  const cutAt = (s, side) => { let sum = 0; for (let k = -4; k <= 4; k++) sum += Number.isFinite(walls.at[side > 0 ? 1 : 0][clamp(Math.round(s + k), 0, stage.n - 1)]) ? 1 : 0; return smoothstep(0, 9, sum); };
  for (let c = 0; c + 1 < cuts.length; c++) {
    const s0 = cuts[c], s1 = cuts[c + 1], rows = Math.max(COARSE, Math.round((s1 - s0) / ROW / COARSE) * COARSE) + 1, n = rows * COLS;
    const pos = new Float32Array(n * 3), nor = new Int16Array(n * 4), road = new Float32Array(n * 4), snow = new Uint8Array(n * 4), bend = new Float32Array(n);
    const P = new Float32Array((rows + 2) * COLS * 3);          // two extra rows, so normals match across the cut
    const drifts = stage.puddles.filter((p) => p.s + p.len > s0 - 2 && p.s - p.len < s1 + 2);
    for (let r = -1; r <= rows; r++) {
      const s = s0 + ((s1 - s0) * r) / (rows - 1);
      stage.at(clamp(s, 0, stage.length), at);
      const beyond = s - clamp(s, 0, stage.length), rx = Math.cos(at.yaw), rz = -Math.sin(at.yaw), half = at.width / 2, ox = at.x - Math.sin(at.yaw) * beyond, oz = at.z - Math.cos(at.yaw) * beyond;
      const ice = within(parts.lake, s, 14);
      for (let k = 0; k < COLS; k++) {
        const j = Math.abs(k - HALF) - 1, side = Math.sign(k - HALF), q = j - INNER.length;
        let a = j < 0 ? 0 : q < 0 ? INNER[j] : half + FROM_EDGE[q], high = 0, cut = 0;
        const sides = side || 1;
        if (q >= 2) {
          cut = cutAt(s, sides);
          // the blade shakes: the face is chipped and bulges, the top is whatever came to lie there
          const chip = 0.075 * noise2(s / 0.62, q * 0.37 + sides * 9, 11) + 0.06 * noise2(s / 2.3, sides * 3.3 + q * 0.12, 12);
          if (q >= 4 && q <= 9) a += chip * cut;
        }
        const lat = a * side, edge = a - half, x = ox + rx * lat, z = oz + rz * lat;
        let y = edge > 0.8 ? land.height(x, z) : stage.heightAt(x, z);
        if (q >= 2 && cut > 0) {
          const H = bankHeight(s, sides) * (1 + 0.13 * noise2(s / 0.8, q * 0.6 + sides, 13) * smoothstep(0.3, 0.7, edge));
          const flat = at.y - Math.tan(stage.bank[clamp(Math.round(s), 0, stage.n - 1)]) * clamp(lat, -half - 0.3, half + 0.3) - 0.012 * Math.min(a, half + 0.3);
          // the wheels find a ditch here (see beside() in core/places/snow.js); what lies in it is only in the picture
          if (edge > 0.45 && edge < 3.1) y = lerp(bankAt(edge, flat, stage.place.land(x, z, stage.survey.seed, at.y, edge, sides, s, stage.survey), sides, s, stage.survey), y, smoothstep(2.5, 3.1, edge));
          const cutY = q < CUT.length ? flat + H * CUT[q] : y;
          y = lerp(y, lerp(cutY, y, smoothstep(1.2, 2.4, edge)), cut);
          y += cut * 0.05 * smoothstep(0.7, 1.1, edge) * (1 - smoothstep(2.6, 3.3, edge)) * (noise2(x / 0.55, z / 0.55, 14) + noise2(x / 1.3, z / 1.3, 15));
          high = clamp01(CUT[Math.min(q, CUT.length - 1)]) * (q < CUT.length ? 1 : 0.9);
        }
        let drift = 0;
        for (const p of drifts) drift = Math.max(drift, driftAt(p, s, lat));
        if (drift > 0 && edge < 0.6) {
          // Powder is deeper than the wheels know: they sink into it. Only where the cars before you went is it pressed down
          const rut = Math.exp(-(((a - 0.72) / 0.3) ** 2));
          y += drift * (0.02 + (1 - rut) * (0.06 + 0.035 * noise2(x / 1.1, z / 1.1, 16) + 0.07 * smoothstep(1.4, half, a))) * smoothstep(0.6, 0.2, edge);
        }
        if (edge > RIBBON.overlapTo) y -= 0.5;
        const e = ((r + 1) * COLS + k) * 3; P[e] = x; P[e + 1] = y; P[e + 2] = z;
        if (r < 0 || r >= rows) continue;
        const i = r * COLS + k;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        road[i * 4] = s; road[i * 4 + 1] = lat; road[i * 4 + 2] = at.yaw; road[i * 4 + 3] = Math.max(edge, 4.5 - Math.min(s, stage.length - s));
        snow[i * 4] = 255 * cut * smoothstep(0.2, 0.55, edge); snow[i * 4 + 1] = 255 * high; snow[i * 4 + 2] = 255 * drift; snow[i * 4 + 3] = 255 * ice;
        bend[i] = at.curv * 40;
        if (edge > 1.6) land.normal(x, z, n3); else { n3[0] = n3[2] = 0; n3[1] = 1; }
        nor[i * 4] = n3[0] * 32767; nor[i * 4 + 1] = n3[1] * 32767; nor[i * 4 + 2] = n3[2] * 32767; nor[i * 4 + 3] = smoothstep(2.4, 3.2, edge) * 32767;
      }
    }
    // normals: from the ribbon itself, and the terrain's own where the two meet
    for (let r = 0; r < rows; r++) for (let k = 0; k < COLS; k++) {
      const i = r * COLS + k, w = nor[i * 4 + 3] / 32767;
      if (w >= 1) continue;
      const l = ((r + 1) * COLS + Math.max(0, k - 1)) * 3, e = ((r + 1) * COLS + Math.min(COLS - 1, k + 1)) * 3, b = (r * COLS + k) * 3, f = ((r + 2) * COLS + k) * 3;
      const ax = P[e] - P[l], ay = P[e + 1] - P[l + 1], az = P[e + 2] - P[l + 2], bx = P[f] - P[b], by = P[f + 1] - P[b + 1], bz = P[f + 2] - P[b + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const m = Math.sign(ny || 1) / Math.hypot(nx, ny, nz);
      nx = lerp(nx * m, nor[i * 4] / 32767, w); ny = lerp(ny * m, nor[i * 4 + 1] / 32767, w); nz = lerp(nz * m, nor[i * 4 + 2] / 32767, w);
      const q = 32767 / Math.hypot(nx, ny, nz);
      nor[i * 4] = nx * q; nor[i * 4 + 1] = ny * q; nor[i * 4 + 2] = nz * q;
    }
    const idx = [], counts = [];
    for (const by of [1, COARSE]) {
      const from = idx.length;
      for (let r = 0; r + by < rows; r += by) for (let k = 0; k + 1 < COLS; k++) { const a = r * COLS + k, b = a + 1, d = a + by * COLS, e = d + 1; idx.push(a, b, d, b, e, d); }
      counts.push(idx.length - from);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aRoad', new THREE.BufferAttribute(road, 4));
    g.setAttribute('aSnow', new THREE.BufferAttribute(snow, 4, true)); g.setAttribute('aBend', new THREE.BufferAttribute(bend, 1));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1)); g.setDrawRange(0, counts[0]); g.computeBoundingSphere();
    chunks.push({ s0, s1, geometry: g, fine: counts[0], coarse: counts[1] });
  }
  return chunks;
}

/**
 * Somebody has gone through the bank, or leaned on it harder than it liked: the same ribbon with a piece out of it.
 * @param {RoadChunk[]} chunks @param {number} s @param {number} side 1 = right @param {number} slant m along the road for every metre outward: the way the car went @param {number} much 1 = all the way through, less = a dent
 */
export function breakBank(chunks, s, side, slant, much) {
  const first = side > 0 ? HALF + 1 + INNER.length : 0, last = side > 0 ? COLS - 1 : FROM_EDGE.length - 1, back = FROM_EDGE.length - 3;      // columns of that side, and the one behind the bank
  for (const c of chunks) {
    if (c.s0 > s + 7 || c.s1 < s - 7) continue;
    const { position, normal, aRoad, aSnow } = c.geometry.attributes, P = /** @type {Float32Array} */ (position.array), N = normal.array, R = aRoad.array, W = aSnow.array, rows = P.length / 3 / COLS;
    c.whole ??= [P, N, W].map((a) => a.slice());
    let from = rows, to = -1;
    for (let q = 0; q < rows; q++) {
      const row = q * COLS, foot = P[(row + (side > 0 ? first + 2 : last - 2)) * 3 + 1], behind = P[(row + (side > 0 ? first + back : last - back)) * 3 + 1];
      for (let k = first; k <= last; k++) {
        const i = row + k, e = R[i * 4 + 3];
        if (e < 0.2 || e > 3.3) continue;
        const x = P[i * 3], z = P[i * 3 + 2], along = Math.abs(R[i * 4] - s - slant * (e - 0.55)), ragged = 0.3 * noise2(x / 0.7, z / 0.7, 31), open = much * smoothstep(1.75 + ragged, 0.85 + ragged, along) * (much < 1 ? smoothstep(1.5, 0.8, e) : 1);
        // what has been pushed aside lies along both edges of it
        const lip = 0.13 * much * Math.exp(-(((along - 1.75) / 0.4) ** 2)) * smoothstep(0.5, 0.9, e) * smoothstep(3.2, 1.6, e);
        if (open + lip < 0.01) continue;
        const rubble = 0.12 + 0.13 * noise2(x / 0.42, z / 0.42, 32) + 0.07 * noise2(x / 0.17, z / 0.17, 33), floor = lerp(foot, behind, smoothstep(0.3, 2.8, e)) + rubble * smoothstep(0.2, 0.7, e) * smoothstep(3.3, 2.4, e);
        P[i * 3 + 1] = lerp(P[i * 3 + 1], Math.min(P[i * 3 + 1], floor), open) + lip * (1 - open);
        W[i * 4 + 1] = lerp(W[i * 4 + 1], 110, open);
        from = Math.min(from, q); to = Math.max(to, q);
      }
    }
    if (to >= 0) settle(c, from, to);
  }
}
/** Rows [from, to] of a chunk have moved: turn the normals to where the snow faces now, and send everything to the graphics card */
function settle(/** @type {RoadChunk} */ { geometry }, from, to) {
  const { position, normal, aRoad, aSnow } = geometry.attributes, P = position.array, N = normal.array, R = aRoad.array, rows = P.length / 3 / COLS;
  for (let q = Math.max(0, from - 1); q <= Math.min(rows - 1, to + 1); q++) for (let k = 1; k <= COLS - 2; k++) {
    const i = q * COLS + k, l = (i - 1) * 3, e = (i + 1) * 3, b = (Math.max(0, q - 1) * COLS + k) * 3, f = (Math.min(rows - 1, q + 1) * COLS + k) * 3;
    if (R[i * 4 + 3] > 2.6) continue;                   // out there the normals are the terrain's
    const ax = P[e] - P[l], ay = P[e + 1] - P[l + 1], az = P[e + 2] - P[l + 2], bx = P[f] - P[b], by = P[f + 1] - P[b + 1], bz = P[f + 2] - P[b + 2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, m = (32767 * Math.sign(ny || 1)) / Math.hypot(nx, ny, nz);
    N[i * 4] = nx * m; N[i * 4 + 1] = ny * m; N[i * 4 + 2] = nz * m;
  }
  for (const a of [position, normal, aSnow]) a.needsUpdate = true;
}

/**
 * A car has gone into the bank nose first and stays there. The snow it has pushed up closes over the bonnet, leans against the doors and has
 * spilled back onto the road. May be called again and again while the car is still on its way in.
 * @param {RoadChunk[]} chunks @param {{ x: number, z: number, yaw: number, s: number }} car @param {number} side the bank it has chosen, 1 = right @param {number} more 0..1: what has come down on it since
 */
export function bury(chunks, { x: cx, z: cz, yaw, s }, side, more) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), W2 = CAR.width / 2 - 0.25, L2 = CAR.length / 2 - 0.25;
  for (const c of chunks) {
    if (c.s0 > s + 9 || c.s1 < s - 9) continue;
    const { position, normal, aRoad, aSnow } = c.geometry.attributes, P = position.array, N = normal.array, R = aRoad.array, W = aSnow.array, rows = P.length / 3 / COLS;
    c.whole ??= [P, N, W].map((a) => a.slice()); c.before ??= [P, N, W].map((a) => a.slice());
    [P, N, W].forEach((a, i) => a.set(c.before[i]));
    let from = rows, to = -1;
    for (let q = 0; q < rows; q++) {
      const foot = P[(q * COLS + HALF + side * (1 + INNER.length + 2)) * 3 + 1];
      for (let k = 1; k < COLS - 1; k++) {
        const i = q * COLS + k, e = R[i * 4 + 3];
        if ((k - HALF) * side <= 0 || e > 3.1) continue;
        // where this is, seen from the car: m from its bodywork (below 0 inside it), and m ahead of its middle
        const x = P[i * 3], z = P[i * 3 + 2], dx = x - cx, dz = z - cz, right = Math.abs(dx * cy - dz * sy), ahead = -dx * sy - dz * cy, qx = right - W2, qz = Math.abs(ahead) - L2;
        const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 0.25;
        if (d > 2.6) continue;
        const lumps = 0.6 * noise2(x / 0.55, z / 0.55, 41) + 0.4 * noise2(x / 0.2, z / 0.2, 42), deep = smoothstep(-1.3, 0.6, e), close = Math.exp(-((Math.max(d, 0) / 0.8) ** 2));
        const spill = (0.66 + 0.2 * more) * deep * close * smoothstep(-1.8, 0.2, ahead) * (1 + 0.45 * lumps);
        const wave = (0.34 + 0.2 * more) * deep * close * smoothstep(-0.7, 1.5, ahead) * smoothstep(3.1, 2.3, e) * (1 + 0.4 * lumps);
        // None of it gets in: where the two of them sit the ground stays below their knees. Nobody sees that from outside, and from inside
        // nothing in the world may come closer to an eye than 26 cm (see NEAREST in renderer.js)
        const room = smoothstep(0.12, -0.18, d) * smoothstep(1.3, 0.8, ahead), was = P[i * 3 + 1] - foot, full = Math.max(was, spill) + wave, now = lerp(full, Math.min(full, 0.25), room), fresh = clamp01(Math.abs(now - was) / 0.07);
        if (fresh < 0.02) continue;
        P[i * 3 + 1] = foot + now;
        // it is powder now, whatever it has been before: neither polished nor cut by a blade
        W[i * 4] = Math.max(W[i * 4], 255 * fresh); W[i * 4 + 1] = lerp(W[i * 4 + 1], 255, fresh); W[i * 4 + 2] = Math.max(W[i * 4 + 2], 255 * fresh);
        from = Math.min(from, q); to = Math.max(to, q);
      }
    }
    if (to >= 0) settle(c, from, to);
  }
}
/** How high the snow lies, as it is drawn, s m along the road and lat m right of its middle @param {RoadChunk[]} chunks */
export function snowAt(chunks, s, lat) {
  const c = chunks.find((q) => s >= q.s0 && s <= q.s1) || chunks[0], { position, aRoad } = c.geometry.attributes, rows = position.count / COLS, f = clamp(((s - c.s0) / (c.s1 - c.s0)) * (rows - 1), 0, rows - 1.001), q = Math.floor(f);
  const across = (/** @type {number} */ row) => { let k = row * COLS; while (k < (row + 1) * COLS - 2 && aRoad.getY(k + 1) < lat) k++; const a = aRoad.getY(k), b = aRoad.getY(k + 1); return lerp(position.getY(k), position.getY(k + 1), clamp01((lat - a) / (b - a || 1))); };
  return lerp(across(q), across(q + 1), f - q);
}
/** The plough has been round again. @param {RoadChunk[]} chunks */
export function mendBanks(chunks) {
  for (const c of chunks) {
    if (!c.whole) continue;
    const { position, normal, aSnow } = c.geometry.attributes;
    [position, normal, aSnow].forEach((a, i) => { a.array.set(c.whole[i]); a.needsUpdate = true; });
    c.whole = c.before = null;
  }
}
