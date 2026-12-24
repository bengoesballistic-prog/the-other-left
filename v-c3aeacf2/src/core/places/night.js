// Night: a sunken lane through old autumn woods in the rain. Nobody sees further than the headlights.
// Half of it runs between banks that have grown up on both sides, some of it between dry-stone walls, and half way there is a graveyard.
import { clamp, lerp, noise2, smoothstep } from '../math.js';
import { gates } from './forest.js';
import { within } from './land.js';

/** The kinds of `trees` that belong to this country. */
export const KIND = { oak: 40, beech: 41, young: 42, holly: 43, grave: 44, yew: 45, stump: 46, rock: 47, pub: 48 };
/** The pub: m along the road from the start, m from its edge, length along the road and depth */
export const PUB = { s: 34, back: 2.7, w: 10, d: 6 };
/** The graveyard behind its gate: m to either side of the gate, m deep, and where the ruined chapel stands in it */
export const YARD = { half: 13, deep: 24, gate: 1.5, chapel: 19 };

const hills = (x, z, seed) => 11 * noise2(x / 190 + 3.7, z / 190 + 9.2, seed) + 3.5 * noise2(x / 70, z / 70, seed + 1);

/** Where the pub and the graveyard are, worked out from the finished road. */
function survey({ px, py, pz, yaw, curv, width, startS, parts, ds }) {
  // the gate stands where the headlights point when the road has already gone: a little way into the U-turn, on the outside
  const { walled } = parts; let i = Math.round(walled[0][0] / ds);
  while (curv[i] < 1 / 15) i++;
  i += 6;
  const at = width[i] / 2 + 0.7, c = Math.cos(yaw[i]), k = Math.sin(yaw[i]);
  /** u: along the wall, v: into the graveyard */
  const yard = { s: i * ds, x: px[i] + c * at, z: pz[i] - k * at, y: py[i], ux: -k, uz: -c, vx: c, vz: -k };
  /** 0..1: how much this belongs to the level ground round the gate */
  const inYard = (x, z) => {
    const dx = x - yard.x, dz = z - yard.z, u = Math.abs(dx * yard.ux + dz * yard.uz), v = dx * yard.vx + dz * yard.vz;
    return smoothstep(YARD.half + 6, YARD.half, u) * smoothstep(-2.5, 0.5, v) * smoothstep(YARD.deep + 8, YARD.deep, v);
  };
  return { walled, hollow: parts.hollow, yard, inYard, pub: startS + PUB.s };
}
/** 0..1: on the level ground the pub stands on */
const atPub = (kit, e, side, s) => (side > 0 ? smoothstep(PUB.w / 2 + 7, PUB.w / 2 + 1, Math.abs(s - kit.pub)) * smoothstep(16, 11, e) : 0);

/** @type {import('../../types').Place} */
export default {
  id: 'night',
  surfaces: {
    gravel: { grip: 0.82, drag: 0.017, rough: 0.009 },     // old wet tarmac under leaves
    verge: { grip: 0.62, drag: 0.07, rough: 0.024 },       // more leaves than tarmac
    forest: { grip: 0.52, drag: 0.14, rough: 0.05 },
    mud: { grip: 0.45, drag: 0.12, rough: 0.008 },         // standing water, right across
  },
  glass: 'rain',
  dirty: { forest: 0.25 },
  weather: 0.05,
  // the close one is for whoever has just met the graveyard
  storm: [{ at: 8, far: 1900 }, { at: 23, far: 1050 }, { at: 40, far: 2400 }, { at: 55, far: 760 }, { at: 71, far: 110 }, { at: 91, far: 1500 }, { at: 112, far: 640 }, { at: 136, far: 2200 }],
  sight: 46,
  steepest: 0.1,
  rocks: [KIND.grave, KIND.rock, KIND.pub],
  wrecked: { [-1]: "WALL'D.", [KIND.pub]: 'LAST ORDERS.', [KIND.oak]: "OAK'D.", [KIND.beech]: "BEECH'D.", [KIND.grave]: 'R.I.P.', [KIND.yew]: "YEW'D." },
  survey,
  hills,
  land(x, z, seed, roadY, edge, side, s, kit) {
    const wild = hills(x, z, seed) + 1.4 * noise2(x / 27, z / 27, seed + 2) + 0.35 * noise2(x / 8, z / 8, seed + 3);
    return lerp(lerp(wild, roadY - 0.02, atPub(kit, edge, side, s)), kit.yard.y + 0.12 + 0.12 * noise2(x / 5, z / 5, seed + 5), kit.inYard(x, z));
  },
  /** a sunken lane: earth banks on both sides, higher than the car in the hollow way, and behind the walls what the walls are there to hold */
  beside(e, inside, road, natural, side, s, kit) {
    const wall = within(kit.walled, s, 5), deep = within(kit.hollow, s, 16), level = atPub(kit, e, side, s);
    const uneven = 0.75 + 0.45 * noise2(s / 13, side * 5.3, 77), high = lerp(lerp(0.85 + 0.6 * inside, 1.95 + 0.2 * inside, deep) * uneven, 0.7 * uneven, wall);
    const foot = lerp(0.9, 1.35, wall), yard = side > 0 ? smoothstep(YARD.half + 3, YARD.half - 1, Math.abs(s - kit.yard.s) * 1.35) * wall : 0;
    const bank = high * smoothstep(foot, foot + lerp(1.7, 2.2, deep), e) * (1 - smoothstep(5, lerp(11, 14, deep), e)) * (1 - level) * (1 - yard);
    return lerp(road, natural, lerp(smoothstep(1.6, 12, e), smoothstep(1.0, 3.5, e), Math.max(level, yard))) + bank;
  },
  /** dry-stone walls along some of it */
  wall: (s, side, { survey: { walled } }) => (within(walled, s, 6) > 0.5 ? { at: 0.7, hard: true } : null),
  wallTop: 1.0,

  plant(kit) {
    const { rng, seed, startS, finishS, minX, minZ, maxX, maxZ, margin, locate, add, half, px, pz, yaw, survey: { walled, hollow, yard, inYard, pub } } = kit;
    const where = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
    /** what stands already, so that no two trunks grow into each other */
    const taken = new Map(), key = (x, z) => Math.floor(x / 4) * 8192 + Math.floor(z / 4);
    const room = (x, z, r) => {
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of taken.get(key(x + a * 4, z + b * 4)) || []) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < (q[2] + r) ** 2) return false;
      return true;
    };
    const stand = (x, z, kind, r, h, space) => {
      const k = key(x, z); if (!taken.has(k)) taken.set(k, []);
      taken.get(k).push([x, z, space]); add(x, z, { kind, r, h, edge: where.edge });
    };
    /** m from the edge that stay free: walls, the start, the finish, the pub, the graveyard */
    const free = (x, z) => {
      if (inYard(x, z) > 0.02) return 99;
      if (where.lat > 0 && Math.abs(where.s - pub) < PUB.w / 2 + 3 && where.edge < PUB.back + PUB.d + 3) return 99;
      const open = Math.max(1 - smoothstep(startS + 6, startS + 26, where.s), smoothstep(finishS - 22, finishS, where.s));
      return 1.25 + 3.6 * open + 0.9 * within(walled, where.s, 4) + 0.75 * within(hollow, where.s, 10);
    };
    // first the old ones that lean over the lane: every few metres one, on both sides, right on top of the bank
    for (const side of [-1, 1]) for (let s = 3; s < finishS + 76; s += rng.range(4.6, 8.4)) {
      const i = Math.round(s), big = rng.range(0.78, 1.32), out = half(s) + rng.range(1.3, 3.1), roll = rng.next();
      const x = px[i] + Math.cos(yaw[i]) * out * side, z = pz[i] - Math.sin(yaw[i]) * out * side;
      locate(x, z, null, where);
      const beech = roll < 0.42, r = (beech ? 0.36 : 0.45) * big;
      if (where.edge < free(x, z) + r - 0.3 || !room(x, z, 1.9)) continue;
      stand(x, z, beech ? KIND.beech : KIND.oak, r, (beech ? 19 : 16) * Math.sqrt(big), 1.9);
    }
    // then the wood behind them
    for (const [from, to, cell, keep] of [[0, 15, 3.1, 0.52], [15, 40, 4.6, 0.55], [40, margin - 6, 6.4, 0.5]]) {
      for (let z = minZ; z < maxZ; z += cell) for (let x = minX; x < maxX; x += cell) {
        const jx = x + rng.range(0.1, 0.9) * cell, jz = z + rng.range(0.1, 0.9) * cell, roll = rng.next(), k = rng.next(), big = rng.range(0.7, 1.3);
        if (roll > keep * (0.65 + 0.6 * (0.5 + 0.5 * noise2(jx / 20, jz / 20, seed + 4)))) continue;
        locate(jx, jz, null, where);
        if (where.edge < from || where.edge >= to || where.edge < free(jx, jz) + 0.25) continue;
        const near = where.edge < 16;
        let kind = KIND.oak, r = 0.42 * big, h = 16 * big, space = 1.7;
        if (k > 0.93 && near) { kind = KIND.rock; r = rng.range(0.35, 0.75); h = r * 1.35; space = r; }
        else if (k > 0.89 && near) { kind = KIND.stump; r = rng.range(0.28, 0.5); h = rng.range(0.4, 0.9); space = 0.7; }
        else if (k > 0.8) { kind = KIND.holly; r = 0.13; h = rng.range(2.2, 4.2); space = 1.1; }
        else if (k > 0.52) { kind = KIND.young; r = 0.1 * big; h = 7.5 * big; space = 0.9; }
        else if (k > 0.26) { kind = KIND.beech; r = 0.32 * big; h = 18.5 * Math.sqrt(big); }
        if (where.edge > r + 0.9 && room(jx, jz, space)) stand(jx, jz, kind, r, h, space);
      }
    }
    // the dead, in rows, more or less
    const spot = (u, v) => ({ x: yard.x + yard.ux * u + yard.vx * v, z: yard.z + yard.uz * u + yard.vz * v }), facing = Math.atan2(-yard.vx, -yard.vz);
    const lay = (u, v, kind, r, h, rot) => { const { x, z } = spot(u, v); locate(x, z, null, where); if (where.edge > 1.8 + r) add(x, z, { kind, r, h, edge: where.edge, rot }); };
    for (let row = 0; row < 5; row++) for (let u = -YARD.half + 1.4; u < YARD.half - 1; u += rng.range(1.7, 2.5)) {
      const v = 3.1 + row * 3.1 + rng.range(-0.35, 0.35);
      if (Math.abs(u) < 1.25 || rng.chance(0.16) || (v > YARD.chapel - 4.5 && Math.abs(u) < 5.5)) continue;       // the path to the chapel stays free
      lay(u, v, KIND.grave, 0.3, rng.range(0.7, 1.25), facing + rng.range(-0.22, 0.22));
    }
    lay(-YARD.half + 3, 17.5, KIND.yew, 0.6, 9, 0); lay(YARD.half - 2.5, 19, KIND.yew, 0.55, 8, 2);
  },

  furnish(kit) {
    const { rng, corners, half, put, post, survey: { yard, pub } } = kit;
    gates(kit);
    // the pub, with a front wall that means it
    const front = half(pub) + PUB.back;
    put('pub', pub, front + PUB.d / 2, 0);
    for (let k = 0; k <= 11; k++) post(pub - PUB.w / 2 + (k * PUB.w) / 11, front + 0.45, 0.45, 0, KIND.pub);
    for (const end of [-1, 1]) for (let k = 1; k < 6; k++) post(pub + end * (PUB.w / 2 - 0.45), front + 0.45 + k * 0.95, 0.45, 0, KIND.pub);
    put('pubsign', pub - PUB.w / 2 - 3.5, front - 1.1, 0); post(pub - PUB.w / 2 - 3.5, front - 1.1, 0.12, 0, KIND.pub);
    const gate = half(yard.s) + 0.7;
    put('gate', yard.s, gate, 0); put('chapel', yard.s, gate + YARD.chapel, 0);
    // somebody has to stand out here all night
    for (const c of corners) {
      if (c.hairpin) { put('marshal', c.s0 - 9, -(half(c.s0 - 9) + 2.0), -Math.PI / 2); put('marshal', c.s1 + 5, half(c.s1 + 5) + 1.9, Math.PI / 2); }
      else if (c.strength === 3 && rng.chance(0.34)) put('marshal', c.s0 + 1, c.dir * (half(c.s0) + 2.7), c.dir * Math.PI / 2 + 0.3);
    }
    // eyes at the edge of the light: on the outside of a bend, where the beams go when the road does not
    let last = 0;
    for (const c of corners) {
      if (c.s0 - last < 70 || c.hairpin || Math.abs(c.s0 - pub) < 40) continue;
      last = c.s0;
      put(rng.chance(0.6) ? 'deer' : 'fox', c.s0 + rng.range(8, 14), c.dir * (half(c.s0) + rng.range(4, 7.5)), c.dir * Math.PI / 2 + rng.range(-0.9, 0.9));
    }
    put('owl', yard.s - 30, -(half(yard.s - 30) + 2.4), 0);
  },

  map({ survey: { yard, pub }, px, pz, yaw, half, finishS }) {
    const near = (s, lat) => { const i = clamp(Math.round(s), 0, px.length - 1); return [px[i] + Math.cos(yaw[i]) * lat, pz[i] - Math.sin(yaw[i]) * lat]; };
    const inside = (u, v) => [yard.x + yard.ux * u + yard.vx * v, yard.z + yard.uz * u + yard.vz * v];
    const front = half(pub) + PUB.back, w = PUB.w / 2, H = YARD.half, D = YARD.deep, sign = near(pub, front + 15), stone = inside(0, D + 9);
    return [
      { fill: 'building', points: [near(pub - w, front), near(pub + w, front), near(pub + w, front + PUB.d), near(pub - w, front + PUB.d)] },
      { fill: 'field', points: [inside(-H, 1), inside(H, 1), inside(H, D), inside(-H, D)] },
      { fill: 'building', points: [inside(-3, YARD.chapel - 1), inside(3, YARD.chapel - 1), inside(3, YARD.chapel + 4), inside(-3, YARD.chapel + 4)] },
      // footpaths. Nobody has walked them today
      { line: 'track', width: 1.2, points: [near(205, 3), near(212, 14), near(226, 30), near(238, 52)] },
      { line: 'track', width: 1.2, points: [near(finishS - 130, -3), near(finishS - 126, -18), near(finishS - 112, -36), near(finishS - 100, -60)] },
      { label: 'THE DRY FOX', x: sign[0], z: sign[1] },
      { label: "ST. OSWIN'S", x: stone[0], z: stone[1] },
    ];
  },
};
