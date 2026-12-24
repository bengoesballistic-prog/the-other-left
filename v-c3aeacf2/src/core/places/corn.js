// Corn: flat land, square corners, walls of maize higher than the car. Nothing out there wrecks you. You just get lost.
// Wherever the road turns, a mown track goes on in some other direction and ends at a cow. Where corn stands and where it does not is
// decided here, once, in survey(): the picture, the map and whatever can be hit all go by that.
import { clamp, lerp, noise2, smoothstep, TAU } from '../math.js';
import { gates } from './forest.js';

/** What stands at the end of a wrong track, or in the yard. Kinds of `trees`: 50 post, 51 wall, 52 silo, 53 tractor, 54 trailer, 55 combine, 56 scarecrow, 57 cow, 58 privy, 59 furniture */
const SOLID = {
  //          kind, radius, height, soft, [along, right] of each cylinder
  tractor: [53, 0.85, 2.4, 0, [[-0.9, 0], [0.7, 0]]],
  marshal: [56, 0.16, 2.1, 1, [[0, 0]]],
  helmet: [56, 0.16, 2.1, 1, [[0, 0]]],
  codriver: [56, 0.16, 2.1, 1, [[0, 0]]],
  cow: [57, 0.42, 1.45, 1, [[-0.55, 0], [0.35, 0]]],
  privy: [58, 0.62, 2.3, 1, [[0, 0]]],
  sofa: [59, 0.5, 0.85, 1, [[0, -0.55], [0, 0.55]]],
  bath: [59, 0.45, 0.65, 1, [[-0.4, 0], [0.4, 0]]],
  trailer: [54, 1.05, 2.6, 0, [[-2.6, 0], [-0.9, 0], [0.9, 0], [2.6, 0]]],
  crowd: [54, 1.05, 2.6, 0, [[-2.6, 0], [-0.9, 0], [0.9, 0], [2.6, 0], [4.6, 0], [6.2, 0]]],
  combine: [55, 1.5, 3.8, 0, [[-2.6, 0], [-0.4, 0], [1.8, 0], [3.9, -1.7], [3.9, 0], [3.9, 1.7]]],
  silo: [52, 2.3, 11, 0, [[0, 0]]],
};

/**
 * The wrong tracks, by the number of the corner they leave from. way 'on': straight on where the road turns. 'back': the other way than the road.
 * 'side': off a straight, `at` m before that corner, side 1 = left. len: m from the crossing. then: it turns off again, [1 = left, m]. end: what is there. name: what the map calls it
 * @type {{ corner: number, way: 'on' | 'back' | 'side', len: number, at?: number, side?: number, then?: [number, number], end?: string, name?: string }[]}
 */
const WRONG = [
  { corner: 0, way: 'on', len: 33, end: 'marshal', name: 'GERALD' },
  { corner: 1, way: 'on', len: 25, end: 'tractor', name: 'TRACTOR' },
  { corner: 2, way: 'on', len: 29, then: [1, 13] },
  { corner: 2, way: 'back', len: 20, end: 'circle', name: '?' },
  { corner: 3, way: 'on', len: 31, end: 'privy', name: 'WC' },
  { corner: 4, way: 'on', len: 24, then: [-1, 18], end: 'cow', name: 'COW' },
  { corner: 5, way: 'on', len: 26, end: 'helmet', name: 'STEVE' },
  { corner: 6, way: 'on', len: 20, end: 'bath', name: 'BATH' },
  { corner: 7, way: 'on', len: 19 },
  { corner: 8, way: 'on', len: 32, end: 'cow', name: 'COW 2' },
  { corner: 8, way: 'back', len: 27, then: [-1, 14] },
  { corner: 9, way: 'on', len: 31, end: 'sofa', name: 'SOFA' },
  { corner: 10, way: 'on', len: 24, end: 'cow', name: 'NOT A COW' },
  { corner: 11, way: 'on', len: 24, end: 'privy', name: 'WC 2' },
  { corner: 12, way: 'on', len: 32, end: 'trailer', name: 'TRAILER' },
  { corner: 12, way: 'back', len: 19 },
  { corner: 13, way: 'on', len: 20, then: [-1, 13], end: 'tractor', name: 'TRACTOR 2' },
  { corner: 14, way: 'on', len: 33, end: 'cow', name: 'COW' },
  { corner: 15, way: 'on', len: 22 },
  { corner: 4, way: 'side', side: 1, at: 24, len: 27 },
  { corner: 5, way: 'side', side: -1, at: 74, len: 30, then: [1, 12], end: 'codriver', name: 'YOUR EX' },
  { corner: 9, way: 'side', side: 1, at: 30, len: 25, end: 'bath', name: 'BATH 2' },
  { corner: 12, way: 'side', side: 1, at: 9, len: 24 },
];
const HALF = 1.9;                           // m, half a mown track
/** m from the edge of a road that lies h higher than the field to the foot of its bank */
const BANK = (h) => 2.5 + 1.2 * h;
const ROW = 0.95;                           // m beyond the edge of the road where the first stalks stand

/** Distance to a line from a to b, and how far along it (0..1) that is. */
function toLine(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
/** Distance to a box that is turned by yaw, below 0 inside. half: [across, along] */
function toBox(x, z, b) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z, u = Math.abs(dx * c - dz * s) - b.half[0], v = Math.abs(dx * s + dz * c) - b.half[1];
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0);
}

/** Everything that is not corn: tracks, yard, the strip the combine has cut, the crop circle. */
function survey({ n, px, pz, yaw, curv, width, parts, crests, startS, finishS }) {
  const ahead = (a, d, side = 0) => [-Math.sin(a) * d + Math.cos(a) * side, -Math.cos(a) * d - Math.sin(a) * side];
  /** a place beside the road: m along, m right of the middle */
  const beside = (s, lat) => { const i = clamp(Math.round(s), 0, n - 1); return { x: px[i] + Math.cos(yaw[i]) * lat, z: pz[i] - Math.sin(yaw[i]) * lat, yaw: yaw[i] }; };
  const bends = [];
  for (let i = 0; i < n; i++) {
    if (Math.abs(curv[i]) < 1 / 150) continue;
    let j = i, angle = 0; const dir = Math.sign(curv[i]);
    while (j < n && curv[j] * dir > 1 / 150) angle += Math.abs(curv[j++]);
    if (angle > 0.5) bends.push({ i, j, dir, angle });
    i = j;
  }
  /** @type {{ points: number[][], half: number, end?: string, name?: string }[]} */
  const tracks = [];
  /** @type {{ what: string, x: number, z: number, yaw: number }[]} */
  const things = [];
  /** @type {{ x: number, z: number, r: number }[]} */
  const circles = [];
  for (const w of WRONG) {
    const b = bends[w.corner];
    if (!b) continue;
    const aside = w.way === 'side', a = yaw[b.i], out = yaw[Math.min(n - 1, b.j)];
    // where the two straights would cross
    const [fx, fz] = ahead(a, 1), [gx, gz] = ahead(out, 1), rx = px[b.j] - px[b.i], rz = pz[b.j] - pz[b.i], det = fx * gz - fz * gx;
    const far = aside ? -w.at : b.angle > 2.5 ? 13.5 : (rx * gz - rz * gx) / det, cx = px[b.i] + fx * far, cz = pz[b.i] + fz * far;
    const way = aside ? a + (w.side * Math.PI) / 2 : w.way === 'on' ? a : out + Math.PI, reach = (d) => ahead(way, d);
    const p0 = reach(aside ? 0 : -far * 0.62), p1 = reach(w.len), points = [[cx + p0[0], cz + p0[1]], [cx + p1[0], cz + p1[1]]];
    let last = way;
    if (w.then) { last = way + (w.then[0] * Math.PI) / 2; const q = ahead(last, w.then[1]); points.push([points[1][0] + q[0], points[1][1] + q[1]]); }
    const [ex, ez] = points[points.length - 1];
    tracks.push({ points, half: HALF, end: w.end, name: w.name });
    if (w.end === 'circle') { const q = ahead(last, 8.5); circles.push({ x: ex + q[0], z: ez + q[1], r: 9 }); things.push({ what: 'sofa', x: ex + q[0], z: ez + q[1], yaw: last + 2.6 }); continue; }
    if (!w.end) continue;
    circles.push({ x: ex, z: ez, r: 3.3 });            // room to turn round, which is what everybody does here
    const q = ahead(last, 1.6), across = ['cow', 'sofa', 'bath', 'trailer'].includes(w.end);
    things.push({ what: w.end, x: ex + q[0], z: ez + q[1], yaw: last + (across ? 1.35 : w.end === 'tractor' ? 0.35 : Math.PI) });
  }

  /** @type {{ x: number, z: number, yaw: number, half: number[] }[]} */
  const boxes = [];
  // Distance to the nearest edge of the corn, below 0 where there is none. Only what is near is looked at: this is asked a million times.
  const lines = tracks.flatMap(({ points, half }) => points.slice(1).map((p, i) => ({ a: points[i], b: p, half })));
  const mown = (x, z) => {
    let d = 60;
    for (const { a, b, half } of lines) {
      if (Math.abs(x - (a[0] + b[0]) / 2) > 40 || Math.abs(z - (a[1] + b[1]) / 2) > 40) continue;
      d = Math.min(d, toLine(x, z, a[0], a[1], b[0], b[1]) - half);
    }
    for (const c of circles) d = Math.min(d, Math.hypot(x - c.x, z - c.z) - c.r);
    for (const b of boxes) if (Math.abs(x - b.x) < 80 && Math.abs(z - b.z) < 80) d = Math.min(d, toBox(x, z, b));
    return d;
  };
  let barn = null, silo = null, combine = null;
  /** posts of fences: [x, z] in rows */
  const fences = [];
  if (parts.barn) {
    // the road goes round the end of it: in the middle of the U, with a yard on all sides
    const [s0, s1] = parts.barn[0], a = beside(s0, 0), b = beside(s1, 0), back = ahead(a.yaw, -3.6);
    barn = { x: (a.x + b.x) / 2 + back[0], z: (a.z + b.z) / 2 + back[1], yaw: a.yaw, half: [4.1, 6.2] };
    boxes.push({ ...barn, half: [9, 9.5] }); circles.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, r: 8.4 });
    const q = ahead(a.yaw, -15.5, -1.4);                // behind the barn, seen over it from everywhere
    silo = { what: 'silo', x: (a.x + b.x) / 2 + q[0], z: (a.z + b.z) / 2 + q[1], yaw: 0 };
    circles.push({ x: silo.x, z: silo.z, r: 4 }); things.push(silo);
    const round = [];
    for (let s = s0 + 3; s <= s1 - 3; s += 2.6) { const p = beside(s, width[Math.round(s)] / 2 + 3.1); round.push([p.x, p.z]); }
    // but not across the mouth of a wrong track: that has to look like an invitation
    fences.push(round.filter(([x, z]) => mown(x, z) > 0.4));
  }
  if (parts.combine) {
    const [s0, s1] = parts.combine[0], from = s0 + 24, at = s0 + (s1 - s0) * 0.7, lat = -(width[Math.round(at)] / 2 + 4.3);
    const mid = beside((from + at) / 2, lat);
    combine = { what: 'combine', ...beside(at, lat), s: at }; things.push(combine);
    boxes.push({ ...mid, half: [3.35, (at - from) / 2 + 3.2] });
  }
  // nothing grows on the bank of the hump, or it would hide the very view the hump is there for
  for (const c of crests) boxes.push({ ...beside(c.s, 0), half: [width[Math.round(c.s)] / 2 + BANK(c.height) + 0.4, c.len * 0.42] });
  // people need somewhere to stand at both ends, and a trailer to stand on
  for (const [s, side] of [[startS, 1], [finishS, -1]]) {
    const at = beside(s + 1, side * 5.6), lorry = beside(s + 3, side * 8.4);
    boxes.push({ ...at, half: [5.2, 19] }, { ...beside(s + 1, -side * 4.2), half: [2.9, 19] });
    things.push({ what: 'crowd', x: lorry.x, z: lorry.z, yaw: lorry.yaw + side * 0.12 });
    const row = [];
    for (let k = -10; k <= 9; k += 2.4) { const p = beside(s + k, -side * 6.2); row.push([p.x, p.z]); }
    fences.push(row);
  }

  return {
    tracks, things, circles, boxes, barn, silo, combine, fences, bends, mown,
    /** the first stalks stand this far beyond the edge of the road */
    row: ROW,
    /** What is under a wheel that is off the road: a mown track is not a crop. For stage.surfaceAt() */
    under: (x, z) => (mown(x, z) < 0.2 ? 'verge' : null),
  };
}

const flat = (x, z, seed) => 1.1 * noise2(x / 240, z / 240, seed);

/** @type {import('../../types').Place} */
export default {
  id: 'corn',
  surfaces: {
    gravel: { grip: 0.95, drag: 0.022, rough: 0.012 },     // a farm track
    verge: { grip: 0.8, drag: 0.09, rough: 0.024 },
    forest: { grip: 0.62, drag: 0.36, rough: 0.035 },      // straight through the crop
    mud: { grip: 0.6, drag: 0.1, rough: 0.012 },           // straw and chaff behind the harvester
  },
  glass: 'husks',
  dirty: { forest: 0.7 },
  ground: (x, z, pos, { under }) => under(x, z),
  lostAfter: 26,                      // down a wrong track, a look at the scarecrow, and all the way back out in reverse
  rocks: [51, 52],
  wrecked: { 50: "FENCE'D.", 51: "BARN'D.", 52: "SILO'D.", 53: "TRACTOR'D.", 54: "TRAILER'D.", 55: 'HARVESTED.' },
  clear: 0.35,
  casts: { 50: 0, 51: 0, 52: 0, 53: 0, 54: 0, 55: 0, 56: 0, 57: 0, 58: 0, 59: 0 },
  hills: flat,
  land: (x, z, seed) => flat(x, z, seed) + 0.12 * noise2(x / 14, z / 14, seed + 1),
  // the hump is a bank of earth with sides that a car can come down again
  beside: (e, inside, road, natural) => lerp(road, natural + 0.06, smoothstep(0.2, BANK(Math.max(0, road - natural)), e)),
  survey,

  plant({ survey: { things, barn, fences }, locate, add }) {
    const where = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
    const put = (x, z, o) => add(x, z, { ...o, edge: locate(x, z, null, where).edge });
    for (const t of things) {
      const [kind, r, h, soft, at] = SOLID[t.what], c = Math.cos(t.yaw), s = Math.sin(t.yaw);
      for (const [f, side] of at) put(t.x - s * f + c * side, t.z - c * f - s * side, { kind, r, h, soft, rot: t.yaw });
    }
    if (barn) {
      const [w, l] = barn.half, c = Math.cos(barn.yaw), s = Math.sin(barn.yaw), r = 0.5;
      const corner = [[-w + r, -l + r], [w - r, -l + r], [w - r, l - r], [-w + r, l - r]];
      corner.forEach(([u, v], k) => {
        const [u1, v1] = corner[(k + 1) % 4], m = Math.ceil(Math.hypot(u1 - u, v1 - v) / 0.8);
        for (let i = 0; i < m; i++) { const a = lerp(u, u1, i / m), b = lerp(v, v1, i / m); put(barn.x + a * c + b * s, barn.z - a * s + b * c, { kind: 51, r, h: 4, rot: barn.yaw }); }
      });
    }
    for (const [x, z] of fences.flat()) put(x, z, { kind: 50, r: 0.07, h: 1.15 });
  },

  furnish(kit) {
    const { rng, startS, finishS, heightAt, put, survey: { things } } = kit, nobody = { x: 0, z: 0 };
    // whoever would stand where the trailer is stands on it: the best seats, in two rows
    gates({ ...kit, put: (kind, s, lat, ...more) => (kind === 'spectator' && lat * (s < 200 ? 1 : -1) > 0 ? nobody : put(kind, s, lat, ...more)) });
    things.filter((t) => t.what === 'crowd').forEach((t, i) => {
      const side = i ? -1 : 1, s = i ? finishS : startS, y = heightAt(t.x, t.z) + 0.95;
      for (let k = 0; k < 7; k++) put('spectator', s + 0.3 + k * 0.85 + rng.range(-0.15, 0.15), side * (8.4 + (k % 2 ? 0.55 : -0.6)), side * Math.PI / 2 + rng.range(-0.4, 0.4), { y });
    });
  },

  map({ survey: { tracks, circles, barn, silo, combine }, minX, maxX, minZ, maxZ, margin }) {
    /** @type {import('../../types').MapShape[]} */
    const shapes = [];
    const ring = (x, z, r, m = 24) => Array.from({ length: m + 1 }, (_, i) => [x + Math.cos((i / m) * TAU) * r, z + Math.sin((i / m) * TAU) * r]);
    const x0 = minX + margin * 0.3, x1 = maxX - margin * 0.3, z0 = minZ + margin * 0.3, z1 = maxZ - margin * 0.3;
    shapes.push({ fill: 'field', line: 'fence', width: 1, points: [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]] });
    for (const t of tracks) {
      shapes.push({ line: 'track', width: 2.6, points: t.points.map((p) => [...p]) });
      const [x, z] = t.points[t.points.length - 1];
      if (t.name) shapes.push({ label: t.name, x, z });
    }
    for (const c of circles) if (c.r > 8) for (const k of [1, 0.66, 0.33]) shapes.push({ line: 'contour', width: 1, points: ring(c.x, c.z, c.r * k) });
    if (barn) {
      const [w, l] = barn.half, c = Math.cos(barn.yaw), s = Math.sin(barn.yaw);
      shapes.push({ fill: 'building', points: [[-w, -l], [w, -l], [w, l], [-w, l]].map(([a, b]) => [barn.x + a * c + b * s, barn.z - a * s + b * c]) });
      shapes.push({ fill: 'building', points: ring(silo.x, silo.z, 2.3, 12) }, { label: 'BARN', x: barn.x, z: barn.z });
    }
    if (combine) shapes.push({ label: 'HARVEST', x: combine.x, z: combine.z });
    shapes.push({ label: 'CORN', x: lerp(x0, x1, 0.52), z: lerp(z0, z1, 0.53) }, { label: 'MORE CORN', x: lerp(x0, x1, 0.12), z: lerp(z0, z1, 0.2) }, { label: 'ALSO CORN', x: lerp(x0, x1, 0.72), z: lerp(z0, z1, 0.55) }, { label: 'CORN (OLD)', x: lerp(x0, x1, 0.2), z: lerp(z0, z1, 0.93) });
    return shapes;
  },
};
