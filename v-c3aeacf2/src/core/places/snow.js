// Winter: a ploughed road between snowbanks you can lean on, spruces bent under the snow, and a lake you drive straight across.
import { clamp01, lerp, noise2, smoothstep } from '../math.js';
import { gates } from './forest.js';
import { landFrom, within } from './land.js';

/** Kinds of things that stand in the snow, and the [collision radius, height] of an ordinary one. From `house` on they are drawn by the props */
export const KIND = { spruce: 10, candle: 11, birch: 12, ghost: 13, boulder: 14, stump: 15, house: 16, hut: 17, wood: 18, snowman: 19 };
const SPECS = { 10: [0.24, 13], 11: [0.17, 11.5], 12: [0.13, 11], 13: [0.12, 2.6], 14: [0.6, 1.0], 15: [0.25, 0.6] };
/** m from the edge of the road to the snowbank, and how high the plough has pushed it */
export const BANK = 0.55;
export const bankHeight = (s, side) => 0.82 + 0.16 * noise2(s / 11, side * 5.3, 77) + 0.1 * noise2(s / 3.1, side * 9.7, 78);

/**
 * The lake, as corners seen from the middle of the crossing: [along the crossing as a share of half its length, m to the right of it].
 * The way over cuts off its northern end; the rest of it lies open to the south, towards the sun.
 */
const SHORE = [[-1, -16], [-0.72, -46], [-0.3, -66], [0.15, -58], [0.55, -42], [0.82, -22], [1, -12], [1.03, 30], [1.35, 110], [1.75, 230], [1.7, 390], [1.1, 520], [0.3, 575], [-0.2, 500], [-0.35, 360], [-0.8, 250], [-0.75, 130], [-1.02, 60], [-1, 14]];

/** Where the lake is. @returns {{ lakeAt(x: number, z: number): number, shape: number[][] }} lakeAt: m from the shore, positive on the ice */
function findLake({ px, pz }, [from, to]) {
  const a = Math.round(from), b = Math.round(to), mx = (px[a] + px[b]) / 2, mz = (pz[a] + pz[b]) / 2;
  const half = Math.hypot(px[b] - px[a], pz[b] - pz[a]) / 2, ux = (px[b] - px[a]) / half / 2, uz = (pz[b] - pz[a]) / half / 2;
  // rounded off, because nobody digs a lake with a ruler
  let shape = SHORE.map(([u, v]) => [mx + ux * u * half - uz * v, mz + uz * u * half + ux * v]);
  for (let pass = 0; pass < 3; pass++) shape = shape.flatMap(([x, z], i) => { const [x2, z2] = shape[(i + 1) % shape.length]; return [[lerp(x, x2, 0.25), lerp(z, z2, 0.25)], [lerp(x, x2, 0.75), lerp(z, z2, 0.75)]]; });
  const far = (x, z) => {
    let best = Infinity, inside = false;
    for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
      const [ax, az] = shape[i], [bx, bz] = shape[j], dx = bx - ax, dz = bz - az;
      const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2;
      if (d < best) best = d;
      if (az > z !== bz > z && x < (dx * (z - az)) / dz + ax) inside = !inside;
    }
    return (inside ? 1 : -1) * Math.sqrt(best);
  };
  // asked for every square metre, so worked out every six
  const CELL = 6, ROUND = 120, x0 = Math.min(...shape.map((p) => p[0])) - ROUND, z0 = Math.min(...shape.map((p) => p[1])) - ROUND;
  const w = Math.ceil((Math.max(...shape.map((p) => p[0])) + ROUND - x0) / CELL) + 1, h = Math.ceil((Math.max(...shape.map((p) => p[1])) + ROUND - z0) / CELL) + 1;
  const grid = new Float32Array(w * h).map((_, g) => far(x0 + (g % w) * CELL, z0 + Math.floor(g / w) * CELL));
  return {
    shape,
    lakeAt(x, z) {
      const fx = (x - x0) / CELL, fz = (z - z0) / CELL;
      if (fx < 0 || fz < 0 || fx >= w - 1 || fz >= h - 1) return -ROUND;
      const i = Math.floor(fx), j = Math.floor(fz), g = j * w + i, tx = fx - i;
      return lerp(lerp(grid[g], grid[g + 1], tx), lerp(grid[g + w], grid[g + w + 1], tx), fz - j) + 2.4 * noise2(x / 23, z / 23, 5);
    },
  };
}

/** Fields and clearings beside the road, 0 = woods .. 1 = open. They are what lets the low sun in, so there are more on its side. */
const openAt = (s, side, seed) => smoothstep(0.02, 0.26, noise2(s / 88, side * 7.7, seed + 20) + (side > 0 ? 0.1 : -0.06));
/** m between the edge of the road and the first trees */
const gapAt = (s, side, { startS, finishS, seed, lake }) => {
  const busy = Math.max(1 - smoothstep(startS + 25, startS + 60, s), smoothstep(finishS - 45, finishS - 10, s));
  return 2.5 + 2.6 * clamp01(0.5 + 0.9 * noise2(s / 27, side * 9.1, seed + 9)) + 6 * busy + 46 * openAt(s, side, seed) * (1 - busy) * (1 - within(lake, s, 40));
};

/** 1 where the bank is a wall from end to end, 0 where it is only scenery: round the start and the finish, and on the lake */
const ploughed = (s, { lake, startS, finishS }) => smoothstep(startS + 20, startS + 28, s) * smoothstep(finishS - 18, finishS - 26, s) * (1 - smoothstep(0, 0.4, within(lake, s, 30)));
/** The snow beside the road as you see it, m: a wall right at the edge, falling off to the snowfield behind it. Across the lake only what the broom has left */
export function bankAt(e, road, natural, side, s, { lake }) {
  const ice = within(lake, s, 34), heap = lerp(bankHeight(s, side), 0.1, ice) * smoothstep(BANK - 0.35, BANK + 0.45, e) * (1 - smoothstep(1.7, 5.2, e));
  return lerp(road, natural, smoothstep(1.3, lerp(10, 4, ice), e)) + heap;
}

/**
 * What people have built here: [what the props call it, kind, s, m right of the road, turn, [m along its own x, m along its z, m high], more].
 * People live here, all year round, on purpose.
 * @param {import('../../types').PlaceKit} kit @returns {[string, number, number, number, number, number[], object?][]}
 */
function buildings({ startS, finishS, corners, half, parts }) {
  const LODGE = [7.5, 5.2, 4.6], BARN = [9, 6, 4.6], HUT = [2.5, 2.1, 2.3], WOOD = [3.4, 0.6, 1.3], [[ice0, ice1]] = parts.lake, first = corners.find((c) => c.strength === 3 && !c.hairpin);
  return [
    ['lodge', KIND.house, startS + 9, -14, 0.25, LODGE], ['woodpile', KIND.wood, startS + 2, -10.6, 0.25, WOOD],
    ['lodge', KIND.house, finishS + 16, 14, -0.3, LODGE], ['woodpile', KIND.wood, finishS + 9, 11.2, -0.3, WOOD],
    // round the first hard corner, and on the outside of it a retired co-driver
    ...(first ? /** @type {any[]} */ ([
      ['lodge', KIND.house, first.s1 + 34, 13, 0.12, LODGE], ['woodpile', KIND.wood, first.s1 + 27, 9.8, 0.12, WOOD], ['barn', KIND.house, first.s1 + 58, 17, -0.2, BARN],
      ['snowman', KIND.snowman, first.s0 - 6, first.dir * (half(first.s0) + 3.4), first.dir * 1.2, [0.9, 0.9, 1.9]],
    ]) : []),
    // huts on runners, dragged out onto the lake in December
    ['hut', KIND.hut, ice0 + 150, 30, 0.7, HUT], ['hut', KIND.hut, ice0 + 232, 62, -0.5, HUT, { paint: 1 }], ['hut', KIND.hut, ice1 - 120, -21, 2.6, HUT, { paint: 2 }],
  ];
}
/** Chevrons on the outside of whatever is not easy, where you look when you have got it wrong */
const chevrons = ({ corners, half }) => corners.filter((c) => c.strength > 1 && !c.hairpin).map((c) => /** @type {const} */ (['arrow', 0, c.sApex - 4, c.dir * (half(c.sApex) + 2.5), 0, [6, 1], { len: c.dir }]));
/** Nobody lets a spruce grow in front of the window: is this spot in somebody's yard, or in the way of the view from the road as you come? */
const inYard = (built, s, lat) => built.some(([, , at, across, , [long, wide]]) => {
  const far = Math.abs(across) + wide / 2 + 2.5, ahead = at - s, out = lat * Math.sign(across), open = long / 2 + 2.5;
  return out > 0 && out < far && ahead > -open && (ahead < open || out < far * (1 - (ahead - open) / 34));
});

/** @type {import('../../types').Place} */
export default {
  id: 'snow',
  surfaces: {
    gravel: { grip: 0.64, drag: 0.02, rough: 0.008 },      // packed snow, studded tyres
    verge: { grip: 0.5, drag: 0.09, rough: 0.02 },
    forest: { grip: 0.42, drag: 0.3, rough: 0.03 },        // knee-deep
    mud: { grip: 0.5, drag: 0.13, rough: 0.02 },           // a drift right across the road
  },
  glass: 'snow',
  dirty: { forest: 0.8, verge: 0.12 },
  weather: 0.008,
  // it comes down on the lake, half way over, and lets go of you again up in the woods
  fronts: [{ from: ['lake', 0.55], to: ['turn', 1, 640], sees: 30, soft: 60, word: 'WHITE-OUT' }],
  rocks: [KIND.boulder], things: [KIND.house, KIND.hut, KIND.wood, KIND.snowman],
  wrecked: { [-1]: 'SNOWED IN.', [KIND.birch]: "BIRCH'D.", [KIND.boulder]: "ROCK'D.", [KIND.stump]: 'STUMPED.', [KIND.house]: 'MOVED IN.', [KIND.hut]: 'GONE FISHING.', [KIND.wood]: 'LOGGED OFF.', [KIND.snowman]: "SNOWMAN'D." },
  casts: { 10: 1.9, 11: 1.2, 12: 1.7, 13: 0.8, 16: 0 },
  steepest: 0.1,

  survey(road) {
    const { lake = [[0, 2]] } = road.parts, [[a, b]] = lake, { startS, finishS, seed } = road;
    return { lake, startS, finishS, seed, base: landFrom(road), level: road.py[Math.round((a + b) / 2)], ...findLake(road, [a, b]) };
  },
  /** blue ice on the lake */
  grip: (s, { lake }) => lerp(1, 0.72, within(lake, s, 15)),
  /** beside the crossing there is nothing to hide behind */
  clear: (s, survey) => lerp(Math.min(gapAt(s, 1, survey), gapAt(s, -1, survey)), 60, within(survey.lake, s, 25)),
  hills: () => 0,
  land(x, z, seed, roadY, edge, side, s, { base, level, lakeAt }) {
    const wet = lakeAt(x, z);
    if (wet > 3) return level - 0.03;
    const away = smoothstep(2, 46, edge), swell = 6.5 * noise2(x / 130 + 2.1, z / 130 + 7.3, seed) + 1.7 * noise2(x / 37, z / 37, seed + 2);
    // drifts: long, soft, all laid down by the same wind
    const drift = 0.34 * noise2((x + z * 0.45) / 7, (z - x * 0.45) / 21, seed + 3);
    const dry = base(x, z) + swell * away + 0.45 + drift, bank = level + 0.35 + 0.045 * -wet;
    // the shore is a low step, and the country climbs away from it
    return lerp(level - 0.03, lerp(Math.max(bank, level + 0.3), Math.max(dry, level + 0.5), smoothstep(-4, -34, wet)), smoothstep(3, -3, wet));
  },
  beside(e, inside, road, natural, side, s, survey) {
    // The plough has left it loose: wheels go straight down through it into the ditch underneath, and the car is in it up to the windows.
    // So this is what the wheels find. What you see is bankAt()
    return lerp(bankAt(e, road, natural, side, s, survey), road - 0.16, ploughed(s, survey) * smoothstep(0.5, 0.9, e) * smoothstep(2.3, 1.7, e));
  },
  wall: (s, side, { startS, finishS, survey }) => (s < startS + 12 || s > finishS - 6 || within(survey.lake, s, 30) > 0.5 ? null : { at: BANK, hard: false }),
  wallTop: 0.85, wallHolds: 7.2, wallKeeps: true,
  steady: 4,
  // whoever spins on the lake is a long way out, and may take their time to come back
  lostAfter: 26, lostBeyond: 90,

  plant(kit) {
    const { rng, seed, startS, finishS, minX, minZ, maxX, maxZ, margin, locate, survey } = kit, built = [...buildings(kit), ...chevrons(kit)], where = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
    /** felled trees still cost a random number, so that the others stay where they are */
    const add = (x, z, o) => { const rot = rng.range(0, Math.PI * 2); if (!inYard(built, where.s, where.lat)) kit.add(x, z, { ...o, rot }); };
    for (const [from, to, cell, keep] of [[0, 14, 2.9, 0.62], [14, 40, 3.9, 0.62], [40, margin - 5, 5.4, 0.6]]) {
      for (let z = minZ; z < maxZ; z += cell) for (let x = minX; x < maxX; x += cell) {
        const jx = x + rng.range(0.1, 0.9) * cell, jz = z + rng.range(0.1, 0.9) * cell, roll = rng.next(), k = rng.next(), big = rng.range(0.62, 1.28);
        locate(jx, jz, null, where);
        const { s, edge } = where, side = Math.sign(where.lat) || 1;
        if (edge < from || edge >= to || edge < 2.5 || survey.lakeAt(jx, jz) > -4) continue;
        const gap = gapAt(s, side, survey);
        if (edge < gap) {
          // in the open: here and there a young spruce the snow has swallowed, a boulder, a lone birch
          if (edge > 3.4 && roll < 0.035 && s > startS + 30 && s < finishS - 30) {
            const kind = k < 0.55 ? KIND.ghost : k < 0.72 ? KIND.boulder : k < 0.86 ? KIND.birch : KIND.stump, [r, h] = SPECS[kind];
            add(jx, jz, { kind, r: r * big, h: h * big, edge, soft: kind === KIND.ghost ? 1 : 0 });
          }
          continue;
        }
        if (roll > keep * (0.55 + 0.75 * (0.5 + 0.5 * noise2(jx / 21, jz / 21, seed + 4)))) continue;
        // birches keep to themselves, and to the edges and the shore
        const birchy = noise2(jx / 58, jz / 58, seed + 6) + 0.35 * (1 - smoothstep(0, 9, edge - gap)) * openAt(s, side, seed) + 0.3 * smoothstep(-30, -6, survey.lakeAt(jx, jz));
        const kind = k < (birchy > 0.24 ? 0.62 : 0.05) ? KIND.birch : k > 0.93 ? KIND.ghost : k > 0.905 && edge < 25 ? (k > 0.918 ? KIND.stump : KIND.boulder) : k > 0.66 ? KIND.candle : KIND.spruce;
        const [r, h] = SPECS[kind];
        add(jx, jz, { kind, r: r * big, h: h * big, edge, soft: kind === KIND.ghost ? 1 : 0 });
      }
    }
  },

  furnish(kit) {
    const { rng, startS, finishS, corners, half, put, post, add, yaw, parts } = kit, [[ice0, ice1]] = parts.lake;
    gates(kit);
    // as solid as they look: upright cylinders side by side along their length
    for (const [name, kind, s, lat, turn, [long, wide, h], more] of buildings(kit)) {
      const { x, z } = put(name, s, lat, turn, { len: long, ...more }), a = yaw[Math.round(s)] + turn, r = wide / 2, n = Math.max(1, Math.ceil(long / r) - 1);
      for (let i = 0; i < n; i++) { const q = n > 1 ? lerp(r - long / 2, long / 2 - r, i / (n - 1)) : 0; add(x + Math.cos(a) * q, z - Math.sin(a) * q, { kind, r, h, rot: 0 }); }
    }
    /** half a pallet burning in an oil drum: it stops you, but it does not end your day */
    const fire = (s, lat) => { put('drum', s, lat); post(s, lat, 0.32, 1); };
    /** somebody on a bucket. Whoever slides that far stops short of them */
    const angler = (s, lat, turn) => { put('angler', s, lat, turn); post(s, lat, 1.1, 1); };

    // fires, and wood to keep them going
    for (const s of [startS, finishS]) for (const side of [-1, 1]) fire(s - 7 * side - 2, side * (half(s) + 4.4));
    put('van', startS - 15, 9.5, 0.5);
    const turn = corners.find((c) => c.hairpin);
    if (turn) {
      const out = turn.dir;
      for (let k = 0; k < 8; k++) put('spectator', turn.sApex + rng.range(-8, 8), out * (half(turn.sApex) + rng.range(4.6, 8)), out * Math.PI / 2 + rng.range(-0.4, 0.4));
      put('tape', turn.sApex - 9, out * (half(turn.sApex) + 3.8), 0, { len: 18 });
      fire(turn.sApex + 4, out * (half(turn.sApex) + 6.2));
      put('marshal', turn.s0 - 5, out * (half(turn.s0) + 2.6), out * Math.PI / 2);
    }
    for (const [name, , s, lat, turned, , more] of chevrons(kit)) put(name, s, lat, turned, more);
    // the owners of the huts, and somebody who has come to ask whether they are biting
    angler(ice0 + 158, 24.5, 2.3); angler(ice0 + 219, 55, 1.1); angler(ice0 + 247, 57, -2.2); angler(ice1 - 112, -16.5, -1.9);
    put('spectator', ice0 + 146, 25.5, 1.4); put('spectator', ice0 + 148.5, 26.4, 1.7);
    put('sign', ice0 - 14, half(ice0) + 2.6, 0);
  },
  map({ parts, px, pz, survey }) {
    const [[a, b]] = parts.lake, i = Math.round((a + b) / 2), points = survey.shape;
    return [{ fill: 'ice', points }, { line: 'shore', width: 1.5, points: [...points, points[0]] }, { label: 'LAKE', x: px[i] + 60, z: pz[i] + 75 }];
  },
};
