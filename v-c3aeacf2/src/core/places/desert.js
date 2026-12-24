// Desert: a wide sandy road and long views, a dry river, a slot canyon with rock on both sides, a mesa to climb and to jump off.
import { clamp, clamp01, hash2, lerp, noise2, smoothstep } from '../math.js';
import { gates } from './forest.js';
import { landFrom, within } from './land.js';

/** What stands in the desert and can be hit */
export const KIND = { boulder: 20, saguaro: 21, bush: 22, pear: 23, pole: 24, wreck: 25, iron: 26, snag: 27, log: 28, spire: 29 };
/** m from the edge of the road to the foot of the canyon wall */
export const FOOT = 0.75;
/** m: how far the rock reaches round the road through it */
const THICK = 58;

/** Distance to a line of points, worked out once every `cell` metres. @param {number[][]} line @returns {(x: number, z: number) => number} m, 999 far from it */
function distanceTo(line, reach, cell = 3) {
  const x0 = Math.min(...line.map((p) => p[0])) - reach, z0 = Math.min(...line.map((p) => p[1])) - reach;
  const w = Math.ceil((Math.max(...line.map((p) => p[0])) + reach - x0) / cell) + 1, h = Math.ceil((Math.max(...line.map((p) => p[1])) + reach - z0) / cell) + 1, far = new Float32Array(w * h).fill(999);
  const r = Math.ceil(reach / cell);
  for (const [x, z] of line) {
    const ci = Math.round((x - x0) / cell), cj = Math.round((z - z0) / cell);
    for (let j = Math.max(0, cj - r); j <= Math.min(h - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(w - 1, ci + r); i++) {
      const d = Math.hypot(x0 + i * cell - x, z0 + j * cell - z); if (d < far[j * w + i]) far[j * w + i] = d;
    }
  }
  return (x, z) => {
    const fx = (x - x0) / cell, fz = (z - z0) / cell; if (fx < 0 || fz < 0 || fx >= w - 1 || fz >= h - 1) return 999;
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, g = j * w + i;
    return lerp(lerp(far[g], far[g + 1], tx), lerp(far[g + w], far[g + w + 1], tx), tz);
  };
}

/** The shape of the country, worked out once from the finished road. Drawn from as well, so that rock is where rock is. */
function survey(road) {
  const { px, pz, py, yaw, parts, seed } = road, at = (s) => Math.round(s);
  const line = (from, to, right = 0) => { const out = []; for (let i = at(from); i <= to; i += 4) out.push([px[i] + Math.cos(yaw[i]) * right, pz[i] - Math.sin(yaw[i]) * right, py[i]]); return out; };
  const base = landFrom(road, { soft: 30 });
  const [[slot0, slot1]] = parts.canyon, [[wash0, wash1]] = parts.wash, [[rim0, rim1]] = parts.rim, [[leap0, leap1]] = parts.leap;

  // the rock the canyon is cut into, and the mesa: everything within so many metres of a line
  const toSlot = distanceTo(line(slot0 + THICK, slot1 - THICK), 96);
  const rough = (x, z) => 9 * noise2(x / 34, z / 34, seed + 5) + 3 * noise2(x / 11, z / 11, seed + 6);
  /** 0 on the plain, 1 on top of the rock */
  const rock = (x, z) => { const d = toSlot(x, z); return d > 90 ? 0 : 1 - smoothstep(THICK - 9, THICK + 3, d + rough(x, z)); };
  const rockTop = (x, z) => 15.5 + 3.2 * noise2(x / 46, z / 46, seed + 7) + 1.2 * noise2(x / 13, z / 13, seed + 8);
  const mesaY = py[at(rim0 + 40)], back = 40, wide = 47;
  const toMesa = distanceTo(line(rim0 - 150, leap0 - 6, -back), 80);
  const mesa = (x, z) => { const d = toMesa(x, z); return d > 76 ? 0 : 1 - smoothstep(wide, wide + 14, d + 0.4 * rough(x, z)); };

  // the river: a band across the road, winding away on both sides
  const m = at((wash0 + wash1) / 2), dir = yaw[m] + 1.25, ux = Math.cos(dir), uz = -Math.sin(dir), bed = py[m];
  const river = (x, z) => {
    const dx = x - px[m], dz = z - pz[m], along = dx * ux + dz * uz, across = dx * -uz + dz * ux;
    return Math.abs(along) > 420 ? 999 : across - 24 * Math.sin(along / 62) * smoothstep(25, 90, Math.abs(along)) - 7 * noise2(along / 23, 2.2, seed);
  };
  return { base, canyon: parts.canyon, wash: parts.wash, dune: parts.dune, slot0, slot1, wash0, wash1, rim0, rim1, leap0, leap1, rock, rockTop, mesa, mesaY, river, bed, riverDir: [ux, uz], riverAt: [px[m], pz[m]],
    /** 0..1: how much the land beside the road falls away here, to the right along the rim and to both sides on the way down */
    drop: (s, side) => (side > 0 ? smoothstep(rim0 - 70, rim0 - 10, s) : smoothstep(leap0 + 4, leap0 + 40, s)) * (1 - smoothstep(leap1 - 60, leap1 + 30, s)) };
}

/** @type {import('../../types').Place} */
export default {
  id: 'desert',
  surfaces: {
    gravel: { grip: 0.92, drag: 0.022, rough: 0.013 },     // hard sand, combed into ripples by a thousand cars
    verge: { grip: 0.78, drag: 0.065, rough: 0.028 },
    forest: { grip: 0.66, drag: 0.12, rough: 0.05 },       // open sand and stones
    mud: { grip: 0.55, drag: 0.19, rough: 0.02 },          // deep, soft sand
  },
  glass: 'dust',
  dirty: { forest: 0.35, verge: 0.12 },
  weather: 0.004,
  // out of the rock and into the dust: up the mesa and along its rim. It tears open just before the leap
  fronts: [{ from: ['canyon', 1, 6], to: ['leap', 0, 14], sees: 26, soft: [60, 46], word: 'SANDSTORM' }],
  margin: 118, reach: 18,
  steepest: 0.25,
  fall: 9,
  rocks: [KIND.boulder, KIND.wreck, KIND.iron, KIND.spire],
  wrecked: { [KIND.saguaro]: "CACTUS'D.", [KIND.pear]: "CACTUS'D.", [KIND.boulder]: "ROCK'D.", [KIND.spire]: "ROCK'D.", [KIND.pole]: 'LINE DEAD.', [KIND.wreck]: 'TWO WRECKS.', [KIND.iron]: 'OUT OF GAS.', '-1': "CANYON'D." },
  casts: { [KIND.saguaro]: 0, [KIND.pole]: 0, [KIND.spire]: 0, [KIND.boulder]: 0 },

  survey,
  clear: (s, v) => lerp(lerp(16, 2, within(v.dune, s, 12)), 0.7, within(v.canyon, s, 6)),
  hills: () => 0,

  land(x, z, seed, roadY, edge, side, s, v) {
    const far = smoothstep(2, 40, edge);
    const waves = (2.6 * noise2(x / 95 + 1.3, z / 95 + 4.1, seed) + 0.6 * noise2(x / 21, z / 21, seed + 2)) * far + 0.14 * noise2(x / 5, z / 5, seed + 3) * smoothstep(1, 5, edge);
    // away from the road everything is the same plain
    let y = lerp(v.base(x, z), 0, Math.max(smoothstep(30, 95, edge), smoothstep(4.5, 18, edge) * v.drop(s, side))) + waves;
    const r = Math.abs(v.river(x, z));
    if (r < 60) y = lerp(v.bed + 0.35 * noise2(x / 14, z / 14, seed + 9), y, smoothstep(24, 37, r));
    const top = v.mesa(x, z); if (top > 0) y = lerp(y, v.mesaY + 0.4 * waves + 0.8 * smoothstep(6, 40, edge), top);
    const rock = v.rock(x, z); if (rock > 0) y = lerp(y, roadY * (1 - far) + v.rockTop(x, z), rock);
    return y;
  },
  beside(e, inside, road, natural, side, s, v) {
    // the rock starts behind the face that is drawn in front of it
    const slot = within(v.canyon, s, 8), open = lerp(road, natural, smoothstep(0.8, 15 - 5 * v.drop(s, side), e)), rock = lerp(road, natural, smoothstep(2.6, 6.5, e));
    const mound = 2.9 * inside * within(v.dune, s, 14) * smoothstep(1.2, 5, e) * (1 - smoothstep(8.5, 15.5, e));
    return lerp(open, rock, slot) + mound;
  },
  // solid from where the rock is as high as a wheel
  wall: (s, side, { px, pz, yaw, width, survey: v }) => {
    if (s < v.slot0 - 12 || s > v.slot1 + 12) return null;
    const i = Math.round(s), lat = side * (width[i] / 2 + 4); return v.rock(px[i] + Math.cos(yaw[i]) * lat, pz[i] - Math.sin(yaw[i]) * lat) > 0.08 ? { at: FOOT, hard: true } : null;
  },
  wallTop: 8,

  plant(kit) {
    const { rng, seed, minX, minZ, maxX, maxZ, startS, finishS, locate, add, half, survey: v, px, pz, yaw } = kit;
    const where = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
    const spot = (s, lat) => { const i = clamp(Math.round(s), 0, kit.n - 1); return [px[i] + Math.cos(yaw[i]) * lat, pz[i] - Math.sin(yaw[i]) * lat]; };

    // the telegraph line: on the left all the way to the second jump, a little behind the edge
    for (let k = 0, s = startS - 26; s < 1010; s += 37, k++) { const lat = -(half(s) + 6.2), [x, z] = spot(s, lat); add(x, z, { kind: KIND.pole, r: 0.16, h: 7.4, edge: 6.2, rot: yaw[Math.round(s)] }); }

    // rock needles where the road needs something to be measured against
    for (const [s, lat, r, h] of SPIRES(v, finishS)) { const [x, z] = spot(s, Math.sign(lat) * (half(s) + Math.abs(lat))); add(x, z, { kind: KIND.spire, r, h, edge: Math.abs(lat) }); }

    // driftwood and round stones in the river
    for (let k = 0; k < 90; k++) {
      const a = rng.range(-190, 190), b = rng.range(-23, 23), x = v.riverAt[0] + v.riverDir[0] * a - v.riverDir[1] * b, z = v.riverAt[1] + v.riverDir[1] * a + v.riverDir[0] * b, roll = rng.next(), r = rng.range(0.35, 1.0);
      locate(x, z, null, where);
      if (where.edge < 2.2 || Math.abs(v.river(x, z)) > 23) continue;
      if (roll < 0.3) add(x, z, { kind: KIND.log, r: 0.3, h: 0.55, edge: where.edge, soft: 1 }); else add(x, z, { kind: KIND.boulder, r, h: r * 1.1, edge: where.edge });
    }

    for (let z = minZ; z < maxZ; z += 7) for (let x = minX; x < maxX; x += 7) {
      const jx = x + rng.range(0, 7), jz = z + rng.range(0, 7), roll = rng.next(), k = rng.next(), size = rng.range(0.7, 1.3);
      locate(jx, jz, null, where);
      const { s, edge, lat } = where;
      if (edge < 1.7 || edge > 96 || Math.abs(v.river(jx, jz)) < 27 || v.rock(jx, jz) > 0) continue;
      const near = 1 - smoothstep(4, 30, edge), green = 0.5 + 0.5 * noise2(jx / 70, jz / 70, seed + 11);
      if (roll > 0.10 + 0.30 * near + 0.12 * green) continue;
      if (s < startS + 24 && s > startS - 60 && edge < 26) continue;                        // the filling station has swept its yard
      if (s > finishS - 24 && edge < 9) continue;
      if (v.drop(s, Math.sign(lat)) > 0.3 && edge > 4.5 && edge < 30) continue;             // nothing grows on a cliff
      if (k < 0.24) { const r = 0.35 * size + (edge > 5 ? rng.range(0, 1.1) : 0); add(jx, jz, { kind: KIND.boulder, r, h: r * 1.25, edge }); } else if (k < 0.24 + 0.34 * green) {
        if (edge > 2.6) add(jx, jz, { kind: KIND.saguaro, r: 0.27 * size, h: 4.4 * size + (roll < 0.06 ? 2 : 0), edge });
      } else if (k < 0.66) add(jx, jz, { kind: KIND.pear, r: 0.55 * size, h: 0.95 * size, edge, soft: 1 });
      else if (k < 0.70 && edge > 4) add(jx, jz, { kind: KIND.snag, r: 0.2 * size, h: 3.4 * size, edge });
      else add(jx, jz, { kind: KIND.bush, r: 0.45 * size, h: 0.75 * size, edge, soft: 1 });
    }
  },

  furnish(kit) {
    const { rng, startS, finishS, half, put, post, add, px, pz, yaw, corners, survey: v } = kit;
    gates(kit);
    /** a thing with a front: x to its right, z behind it, all solid spots given in its own axes */
    const solid = (s, lat, list) => { for (const [dx, dz, r, soft = 0] of list) post(s - dz, lat + dx, r, soft, KIND.iron); };
    // the filling station that sells no petrol, and the tower that holds no water
    const st = startS + 17, right = half(st) + 9.5;
    put('station', st, right, 0); solid(st, right, [[-1.6, -4.2, 0.2], [-1.6, 4.2, 0.2], [-1.7, -1.3, 0.45], [-1.7, 1.3, 0.45], [5.5, -4, 2], [5.5, 0, 2.2], [5.5, 4, 2]]);
    put('gasSign', startS + 34, half(startS + 34) + 4.2, 0.12); post(startS + 34, half(startS + 34) + 4.2, 0.2, 0, KIND.iron);
    put('tower', startS + 48, half(startS + 48) + 15, 0.2); post(startS + 48, half(startS + 48) + 15, 2, 0, KIND.iron);
    // half a car. The other half is under the sand
    for (const [s, lat, turn] of [[v.wash0 - 190, half(300) + 4.6, 2.2], [v.leap1 + 52, -(half(300) + 5.5), 0.7]]) { put('rust', s, lat, turn); for (const d of [-1.2, 0, 1.2]) post(s - Math.cos(turn) * d, lat - Math.sin(turn) * d, 0.8, 0, KIND.wreck); }
    for (const [s, lat] of [[startS + 150, 5.5], [v.wash1 - 14, -6.5], [v.slot0 - 46, -5], [v.leap1 + 130, 5.2], [v.rim0 - 24, -4]]) put('bones', s, Math.sign(lat) * (half(s) + Math.abs(lat) - 2), rng.range(0, 6));
    put('arch', (v.slot0 + v.slot1) / 2 + 24, 0, 0, { len: 15 });
    for (const s of [startS + 4, finishS + 3, finishS + 9, startS - 9]) for (const side of [-1, 1]) {
      const lat = side * (half(s) + rng.range(5.8, 7.5)); if (s < startS + 10 && s > startS - 30 && side > 0) continue;
      put('umbrella', s, lat, -side * Math.PI / 2);
      for (const d of [-0.9, 0.9]) put('chair', s + d, lat - side * 0.3, -side * (Math.PI / 2) + rng.range(-0.4, 0.4));
    }
    for (const c of corners) if (c.strength === 3 && !within(v.canyon, c.sApex, 1)) {
      // somebody has painted arrows on boards. Somebody else has shot at them
      for (const d of [-9, 0, 9]) put('arrow', c.sApex + d, c.dir * (half(c.sApex) + 3.4), -c.dir * 1.15, { len: c.dir });
      if (c.hairpin) for (let k = 0; k < 4; k++) put('spectator', c.sApex + rng.range(-8, 8), c.dir * (half(c.sApex) + rng.range(5, 7.5)), c.dir * Math.PI / 2 + rng.range(-0.4, 0.4));
    }
    // Where the dust will be, somebody has rolled rocks to the outside of the bends, so that nobody leaves the mesa by accident. The road itself is clear
    for (const c of corners) if (c.s0 > v.slot1 && c.s0 < v.leap0) for (let k = 0, s = c.s0 + 0.3 * (c.s1 - c.s0); s < c.s1 + 14; s += 5.2, k++) {
      if (c.strength === 3 && [-9, 0, 9].some((d) => Math.abs(c.sApex + d - s) < 1.6)) continue;
      const r = 0.62 + 0.5 * hash2(k, c.i, 71), lat = c.dir * (half(s) + 1.6 + r + 0.9 * hash2(k, c.i, 72)), i = Math.round(s);
      add(px[i] + Math.cos(yaw[i]) * lat, pz[i] - Math.sin(yaw[i]) * lat, { kind: KIND.boulder, r, h: r * 1.25, edge: Math.abs(lat) - half(s), rot: 6.2 * hash2(k, c.i, 73) });
    }
  },

  map({ px, pz, survey: v, startS }) {
    const side = (s, lat, yaw) => [px[Math.round(s)] + Math.cos(yaw) * lat, pz[Math.round(s)] - Math.sin(yaw) * lat], [ux, uz] = v.riverDir, [cx, cz] = v.riverAt;
    const banks = [[], []];
    for (let a = -260; a <= 260; a += 12) for (const k of [0, 1]) {
      // where the river is 0, by hand: it is a function of how far along it you are
      const t = k ? 26 : -26; let b = 0; for (let i = 0; i < 4; i++) b += t - v.river(cx + ux * a - uz * b, cz + uz * a + ux * b);
      banks[k].push([cx + ux * a - uz * b, cz + uz * a + ux * b]);
    }
    const mid = Math.round((v.slot0 + v.slot1) / 2), rim = Math.round(v.rim0 + 90), gas = side(startS + 20, 40, 0);
    return [
      { fill: 'field', points: [...banks[0], ...banks[1].reverse()] }, { line: 'shore', width: 1.4, points: banks[0] }, { line: 'shore', width: 1.4, points: banks[1] },
      { label: 'GAS', x: gas[0], z: gas[1] }, { label: 'RIVER (DRY)', x: cx + ux * 95, z: cz + uz * 95 },
      { label: 'THE SLOT', x: px[mid] + 60, z: pz[mid] + 40 }, { label: 'MESA', x: px[rim] - 40, z: pz[rim] - 40 },
    ];
  },
};

/** [s, m from the edge (right positive), radius, height] */
const SPIRES = (v, finishS) => [
  [v.wash1 + 96, -11, 2.0, 8], [v.wash1 + 128, 13, 2.4, 11], [v.slot0 - 74, 12, 1.7, 7], [v.slot1 + 52, 14, 2.4, 10], [v.leap1 + 30, 12, 2.2, 9],
  [v.leap1 + 96, -14, 2.6, 12], [v.leap1 + 210, 12, 2.0, 8], [finishS - 190, -10, 1.8, 7], [finishS - 70, 13, 2.4, 11], [520, 15, 2.2, 9], [760, 13, 1.8, 7.5],
];
