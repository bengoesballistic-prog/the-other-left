// The road and its verges as one long ribbon that follows the centreline, cut into chunks.
// Vertices sit exactly on stage.heightAt where wheels run; only the verge gets extra lumps of its own.
import * as THREE from '../../../vendor/three.module.js';
import { clamp, clamp01, lerp, smoothstep } from '../../core/math.js';
import { getGround, RIBBON } from './ground.js';
import { getMasks } from './masks.js';

const CHUNK = 32;                  // metres of road per piece
const ROW = 0.5;                   // metres between rows close up
const COARSE = 4;                  // far away only every 4th row is used
export const MUD_APRON = 4;        // metres of splashed road before and after a mud patch
export const MUD_RELIEF = 5;       // the shader gets mud height as 0.5 + metres * this

// Cross-section, one side. Fine around the worn wheel track at 0.72 m.
const INNER = [0.24, 0.46, 0.6, 0.72, 0.84, 0.98, 1.22];
export const CORE_EDGE = INNER[INNER.length - 1];    // the core mesh ends and the verge mesh begins here
const FROM_EDGE = [-0.6, -0.22, 0.08, 0.4, 0.75, 1.1, 1.5, 1.95, 2.4, 2.9, 3.35, 3.8, RIBBON.reach];
const WANDER = 0.13;               // metres the lip of the road strays sideways
const HALF_COLS = INNER.length + FROM_EDGE.length;
const COLS = HALF_COLS * 2 + 1;
const CORE = INNER.length;         // columns out to here never see anything but road

/**
 * @typedef {{ s0: number, s1: number, mud: import('../../types').Puddle | null, core: THREE.BufferGeometry, verge: THREE.BufferGeometry, fine: number[], coarse: number[] }} RoadChunk
 * fine and coarse hold index counts: [core, verge]
 */

/** @param {import('../../types').Stage} stage @returns {RoadChunk[]} */
export function buildRoad(stage) {
  // cut points: every CHUNK metres, plus the ends of every mud patch so mud can have its own material and finer rows
  const cuts = new Set([0, stage.length]);
  const muddy = stage.puddles.map((p) => ({ p, s0: Math.round(p.s - p.len / 2 - MUD_APRON), s1: Math.round(p.s + p.len / 2 + MUD_APRON) }));
  for (let s = CHUNK; s < stage.length - CHUNK / 2; s += CHUNK) if (!muddy.some((m) => s > m.s0 - 6 && s < m.s1 + 6)) cuts.add(s);
  for (const m of muddy) { cuts.add(m.s0); cuts.add(m.s1); }
  const list = [...cuts].sort((a, b) => a - b), chunks = [];
  for (let i = 0; i + 1 < list.length; i++) {
    const m = muddy.find((q) => q.s0 === list[i]);
    chunks.push(buildChunk(stage, list[i], list[i + 1], m ? m.p : null));
  }
  return chunks;
}

function buildChunk(stage, s0, s1, mud) {
  const ground = getGround(stage), masks = getMasks(stage);
  const step = mud ? 0.25 : ROW, rows = Math.max(COARSE, Math.round((s1 - s0) / step / COARSE) * COARSE) + 1, n = rows * COLS;
  const pos = new Float32Array(n * 3), nor = new Int16Array(n * 4), road = new Float32Array(n * 4);
  const mix = new Float32Array(8), mixA = new Uint8Array(n * 4), mixB = new Uint8Array(n * 4);
  const at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 };
  // two extra rows, before and after, so normals match across the cut
  const P = new Float32Array((rows + 2) * COLS * 3);
  for (let r = -1; r <= rows; r++) {
    const s = s0 + ((s1 - s0) * r) / (rows - 1);
    stage.at(clamp(s, 0, stage.length), at);
    const beyond = s - clamp(s, 0, stage.length), rx = Math.cos(at.yaw), rz = -Math.sin(at.yaw), half = at.width / 2;
    const ox = at.x - Math.sin(at.yaw) * beyond, oz = at.z - Math.cos(at.yaw) * beyond;
    for (let c = 0; c < COLS; c++) {
      const k = c - HALF_COLS, side = Math.sign(k), j = Math.abs(k) - 1;
      let a = j < 0 ? 0 : j < INNER.length ? INNER[j] : half + FROM_EDGE[j - INNER.length];
      // let the lip of the road wander a little, or the drop into the ditch looks cut with a knife
      if (j >= INNER.length) { const e = a - half; a += WANDER * smoothstep(-0.6, 0.1, e) * (1 - smoothstep(1.5, 2.9, e)) * (masks.mid.at(s / 4.3, side * 11.7) + 0.6 * masks.other.at(s / 1.7, side * 5.1)); }
      const lat = a * side, edge = a - half, x = ox + rx * lat, z = oz + rz * lat;
      let y = edge > 0.8 ? ground.height(x, z) : stage.heightAt(x, z);
      const lumpy = smoothstep(0.5, 1.3, edge) * (1 - smoothstep(2.6, 3.3, edge));
      if (lumpy > 0) y += lumpy * 0.05 * clamp01(0.3 + 0.7 * masks.mid.at(x / 1.9, z / 1.9) + 0.45 * masks.other.at(x / 0.9, z / 0.9));
      // a low bank of loose stones along each edge
      if (edge > -0.5 && edge < 0.5) y += 0.03 * Math.exp(-(((edge - 0.05) / 0.2) ** 2)) * clamp01(0.45 + 0.6 * masks.mid.at(s / 5, side * 3.1) + 0.5 * masks.other.at(s / 1.4, side));
      const relief = mud ? mudRelief(mud, s, lat, masks, x, z) : 0;
      y += relief;
      // what the cars before you threw to the side: a bank just off the road, so the patch shows from far away
      if (mud && edge > -0.1) y += 0.08 * smoothstep(-0.1, 0.25, edge) * (1 - smoothstep(0.45, 1.2, edge)) * smoothstep(1.15, 0.7, Math.abs(s - mud.s) / (mud.len / 2)) * clamp01(0.75 + 0.6 * masks.mid.at(x / 1.7, z / 1.7)) * (side * mud.lat > -0.5 ? 1 : 0);
      if (edge > RIBBON.overlapTo) y -= 0.35;
      const q = ((r + 1) * COLS + c) * 3;
      P[q] = x; P[q + 1] = y; P[q + 2] = z;
      if (r < 0 || r >= rows) continue;
      const i = r * COLS + c;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      // the gravel peters out at both ends of the road instead of stopping on a line
      const end = 4.5 - Math.min(s, stage.length - s);
      road[i * 4] = s; road[i * 4 + 1] = lat; road[i * 4 + 2] = at.yaw; road[i * 4 + 3] = Math.max(edge, end);
      if (edge > 0.5) ground.normal(x, z, _g); else { _g[0] = _g[2] = 0; _g[1] = 1; }
      _g[3] = smoothstep(2.4, 3.2, edge);
      nor[i * 4] = _g[0] * 32767; nor[i * 4 + 1] = _g[1] * 32767; nor[i * 4 + 2] = _g[2] * 32767; nor[i * 4 + 3] = _g[3] * 32767;
      if (r & 1) continue;                      // filled in below
      masks.write(mix, 0, x, z, road[i * 4 + 3], _g[1], s);
      // on the road nobody asks about bare earth: that number says how much mud has been dragged along instead
      if (edge < 0) mixDrag(mix, stage, s, masks);
      // inside a mud patch nothing grows on the crown: those two numbers carry the mud itself instead
      if (mud) { mix[6] = mudAmount(mud, s, lat, masks); mix[7] = clamp01(0.5 + relief * MUD_RELIEF); }
      for (let m = 0; m < 4; m++) { mixA[i * 4 + m] = mix[m] * 255; mixB[i * 4 + m] = mix[m + 4] * 255; }
    }
  }
  // what the ground is made of changes slowly: every other row is the average of its neighbours
  for (let r = 1; r < rows; r += 2) for (let i = r * COLS * 4, e = i + COLS * 4, w = COLS * 4; i < e; i++) { mixA[i] = (mixA[i - w] + mixA[i + w]) >> 1; mixB[i] = (mixB[i - w] + mixB[i + w]) >> 1; }
  // normal: from the mesh itself on the road, from the terrain's own normals where the two meet
  for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c, w = nor[i * 4 + 3] / 32767;
    if (w >= 1) continue;
    const l = ((r + 1) * COLS + Math.max(0, c - 1)) * 3, e = ((r + 1) * COLS + Math.min(COLS - 1, c + 1)) * 3, b = (r * COLS + c) * 3, f = ((r + 2) * COLS + c) * 3;
    const ax = P[e] - P[l], ay = P[e + 1] - P[l + 1], az = P[e + 2] - P[l + 2], bx = P[f] - P[b], by = P[f + 1] - P[b + 1], bz = P[f + 2] - P[b + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const k = Math.sign(ny) / Math.hypot(nx, ny, nz);
    nx = lerp(nx * k, nor[i * 4] / 32767, w); ny = lerp(ny * k, nor[i * 4 + 1] / 32767, w); nz = lerp(nz * k, nor[i * 4 + 2] / 32767, w);
    const q = 32767 / Math.hypot(nx, ny, nz);
    nor[i * 4] = nx * q; nor[i * 4 + 1] = ny * q; nor[i * 4 + 2] = nz * q;
  }

  const attrs = {
    position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 4, true), aRoad: new THREE.BufferAttribute(road, 4),
    aMixA: new THREE.BufferAttribute(mixA, 4, true), aMixB: new THREE.BufferAttribute(mixB, 4, true),
  };
  const isCore = (c) => c >= HALF_COLS - CORE && c < HALF_COLS + CORE;
  const make = (want) => {
    const idx = [], counts = [];
    for (const by of [1, COARSE]) {
      const from = idx.length;
      for (let r = 0; r + by < rows; r += by) for (let c = 0; c + 1 < COLS; c++) {
        if (want !== null && isCore(c) !== want) continue;
        const a = r * COLS + c, b = a + 1, d = a + by * COLS, e = d + 1;
        idx.push(a, b, d, b, e, d);
      }
      counts.push(idx.length - from);
    }
    const g = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(attrs)) g.setAttribute(name, attr);
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    g.setDrawRange(0, counts[0]);
    g.computeBoundingSphere();
    return { g, counts };
  };
  // a mud patch is drawn in one go: every part of it needs the full recipe anyway
  const core = make(mud ? null : true), verge = mud ? null : make(false);
  return { s0, s1, mud, core: core.g, verge: verge ? verge.g : null, fine: [core.counts[0], verge ? verge.counts[0] : 0], coarse: [core.counts[1], verge ? verge.counts[1] : 0] };
}
const _g = [0, 0, 0, 0];

/** 0 outside a mud patch, 1 in the thick of it. The rim wanders. */
export function mudAmount(p, s, lat, masks) {
  const a = (s - p.s) / (p.len / 2), b = (lat - p.lat) / (p.wid / 2);
  const wob = masks ? 0.16 * masks.mid.at(s / 3.1, lat / 2.3 + 7) + 0.08 * masks.other.at(s / 1.1, lat / 1.1) : 0;
  return clamp01((1.08 + wob - Math.sqrt(a * a + b * b)) / 0.3);
}

/** Cars carry mud out of a patch on their tyres. Fades over about 15 m, further on the way out than in. */
function mixDrag(mix, stage, s, masks) {
  let drag = 0;
  for (const p of stage.puddles) {
    const d = s - p.s, far = Math.abs(d) - p.len / 2;
    if (far < 24) drag = Math.max(drag, 1 - smoothstep(-1, d > 0 ? 22 : 12, far + 5 * masks.big.at(s / 9, 3.3)));
  }
  mix[3] = drag;
}

/** Ruts, and the muck squeezed out of them. Kept within 3 cm of the driving surface in the wheel tracks. */
function mudRelief(p, s, lat, masks, x, z) {
  const m = mudAmount(p, s, lat, masks);
  if (m <= 0) return 0;
  const wander = 0.12 * masks.big.at(s / 6, 1.5), rut = Math.exp(-(((Math.abs(lat - wander) - 0.72) / 0.21) ** 2));
  const lumps = masks.mid.at(x / 1.3, z / 1.3) * 0.6 + masks.other.at(x / 0.55, z / 0.55) * 0.5;
  // a rim of mud thrown outward, highest just inside the edge of the patch
  const rim = m * (1 - m) * 4;
  return m * (-0.028 * rut + (1 - rut) * (0.012 + 0.03 * lumps)) + rim * (1 - rut) * 0.035 * clamp01(0.6 + lumps);
}
