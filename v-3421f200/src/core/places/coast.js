// Coast: warm tarmac, U-turns down a cliff to the harbour. Rock on the uphill side, nothing at all on the other.
// The country is made in three layers: the coastline and the mountain behind it (macro), the slope the serpentine hangs on (base), and what
// the people who built the road did to it (beside): blasted a face on one side, tipped the rubble over the other.
import { clamp, clamp01, lerp, noise2, smoothstep } from '../math.js';
import { landFrom } from './land.js';

/** m: the quay above the water, and how deep the water is where a car can get into it */
const QUAY = 2.1, DEEP = 9;
/** the coast beyond the road, seen from far above: [x, z], sea on the -z side */
const EAST = [[1500, -330], [900, -230], [560, -240], [330, -150], [205, -205], [128, -168], [72, -196]];
const WEST = [[-398, -292], [-424, -352], [-500, -392], [-566, -500], [-760, -560], [-900, -720], [-1500, -880]];

/** Where the houses of the village begin and end along the finish straight: [from, to, side, m from the edge] relative to the line */
const STREET = [[-46, -19, -1, 2.3], [-40, -19, 1, 2.3], [-19, 22, -1, 7.5], [-19, 22, 1, 7.2], [22, 90, -1, 2.6], [22, 90, 1, 2.6]];

const at = (list, s) => list[clamp(Math.round(s), 0, list.length - 1)];

/** Everything that follows from the finished road. The picture reads it too. */
function survey({ n, px, py, pz, yaw, curv, width, finishS, seed, parts }) {
  const sea = Math.min(...py) - QUAY, base = landFrom({ n, px, py, pz }, { soft: 9, step: 3, cell: 4 });
  const [quayFrom, quayTo] = parts.harbour[0], wallTo = quayFrom + 46;
  const off = (s, lat) => { const i = clamp(Math.round(s), 0, n - 1); return [px[i] + Math.cos(yaw[i]) * lat, pz[i] - Math.sin(yaw[i]) * lat]; };

  // the shore follows the road down the last leg, round the harbour and past the finish
  const shore = [...EAST];
  for (let s = quayFrom - 128; s < quayFrom - 6; s += 12) shore.push(off(s, width[Math.round(s)] / 2 + 5.5 + 0.55 * (at(py, s) - sea) + 1.5 * noise2(s / 14, 2.2, seed)));
  for (let s = quayFrom; s < wallTo; s += 6) shore.push(off(s, width[Math.round(s)] / 2 + 5));
  for (let s = wallTo; s < quayTo - 4; s += 6) shore.push(off(s, width[Math.round(s)] / 2 + 1.7));
  for (const s of [quayTo + 2, finishS - 30, finishS, finishS + 30, n - 1]) shore.push(off(s, width[Math.round(s)] / 2 + 17));
  shore.push(...WEST);

  const measure = (x, z) => {
    let best = Infinity, land = false;
    for (let k = 0; k < shore.length - 1; k++) {
      const [ax, az] = shore[k], [bx, bz] = shore[k + 1], dx = bx - ax, dz = bz - az;
      const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2;
      if (d < best) best = d;
      if ((ax > x) !== (bx > x) && z > az + (dz * (x - ax)) / dx) land = !land;
    }
    return (land || Math.abs(x) > 1500 ? 1 : -1) * Math.sqrt(best);
  };
  /** m inland from the water's edge, negative at sea. Asked for half a million times near the road, so there it is worked out beforehand */
  const inland = table(measure, Math.min(...px) - 108, Math.min(...pz) - 108, Math.max(...px) + 108, Math.max(...pz) + 108, 4);
  /** 0..1: where the mountain leaves room for a village */
  const gentle = (x) => smoothstep(-178, -236, x) * (1 - smoothstep(-372, -470, x));
  /** the country without the road */
  const macro = (x, z, d = inland(x, z)) => {
    if (d < 0) return sea - Math.min(DEEP, 0.4 + 0.75 * -d);
    const rolling = 14 * noise2(x / 170, z / 170, seed + 11) + 5 * noise2(x / 60, z / 60, seed + 12);
    const cliff = 1 + (20 + 6 * noise2(x / 40, z / 40, seed + 13)) * smoothstep(0, 10, d) + 112 * clamp01((d - 6) / 140) + 60 * (1 - Math.exp(-Math.max(0, d - 146) / 260));
    const slope = QUAY * smoothstep(0, 1.6, d) + 0.42 * Math.max(0, d - 42) + 0.0009 * Math.max(0, d - 42) ** 2;
    return sea + lerp(cliff + rolling * smoothstep(20, 160, d), Math.min(slope, 190) + rolling * smoothstep(50, 200, d), gentle(x));
  };
  // level places: for the lighthouse, for the chapel you drive straight at, and the top of the cliff where it all begins
  const pads = [{ x: 25, z: -84, r: 6.5, y: at(py, 80) + 0.6, fade: 5 }, { x: 43, z: -146, r: 7, y: at(py, 470) + 0.9, fade: 5 }, { x: 8, z: -22, r: 40, y: py[0], fade: 50 }];
  const natural = (x, z, edge) => {
    const d = inland(x, z), far = Math.max(smoothstep(11, 42, edge), 1 - smoothstep(-1, 7, d));
    let y = far < 1 ? lerp(base(x, z), macro(x, z, d), far) : macro(x, z, d);
    const level = pads.map((p) => 1 - smoothstep(p.r, p.r + p.fade, Math.hypot(x - p.x, z - p.z)));
    y = lerp(y, pads[2].y, level[2]);
    if (d > 0) y += (2 * noise2(x / 19, z / 19, seed) + 0.8 * noise2(x / 6.5, z / 6.5, seed + 1)) * smoothstep(1, 8, edge) * smoothstep(1, 6, d) * (1 - 0.9 * gentle(x)) * (1 - 0.7 * level[2]);
    for (const k of [0, 1]) y = lerp(y, pads[k].y, level[k]);
    return y;
  };

  // How steeply the land has to go up or down on either side to get to the next leg, to the sea or up the mountain.
  // That decides who gets a rock face and who gets a view
  const tilt = [-1, 1].map((side) => {
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const rx = Math.cos(yaw[i]) * side, rz = -Math.sin(yaw[i]) * side;
      let near = 70, y = 0;
      for (let j = 0; j < n; j += 3) {
        const dx = px[j] - px[i], dz = pz[j] - pz[i], lat = dx * rx + dz * rz, d = Math.hypot(dx, dz);
        if (lat > 10 && d < near && lat > 0.75 * d) { near = d; y = py[j]; }
      }
      for (let d = 6; d < near; d += 6) if (inland(px[i] + rx * d, pz[i] + rz * d) < 0) { near = d; y = sea; }
      if (near === 70) { near = 45; y = macro(px[i] + rx * 45, pz[i] + rz * 45); }
      raw[i] = (y - py[i]) / Math.max(8, near - 5);
    }
    return raw.map((_, i) => { let sum = 0; for (let k = -10; k <= 10; k++) sum += raw[clamp(i + k, 0, n - 1)]; return (sum / 21) * smoothstep(64, 104, i); });
  });
  return { sea, base, shore, inland, gentle, macro, natural, pads, tilt, off, curv: Float32Array.from(curv), quayFrom, quayTo, wallTo, finishS, street: STREET.map(([a, b, side, back]) => ({ from: finishS + a, to: finishS + b, side, back })) };
}

/** @type {import('../../types').Place} */
export default {
  id: 'coast',
  surfaces: {
    gravel: { grip: 1.3, drag: 0.014, rough: 0.004 },      // tarmac
    verge: { grip: 0.85, drag: 0.05, rough: 0.02 },        // grit and dry grass
    forest: { grip: 0.7, drag: 0.1, rough: 0.05 },
    mud: { grip: 0.72, drag: 0.055, rough: 0.012 },        // sand and pebbles the waves have thrown over the road
  },
  glass: 'gulls',
  casts: { 30: 0.8, 31: 2, 35: 1.7, 36: 3.6 },
  margin: 100, reach: 16,
  steepest: 0.17,
  fall: 3.6, lostAfter: 5,
  water: ({ sea }) => sea,
  rocks: [32, 38, 39], things: [37],
  wrecked: { 35: "PALM'D.", 37: "LAMP'D.", 38: "WALL'D.", 39: "LIGHTHOUSE'D." },
  /** past the edge of a cliff you see everything, past a rock face nothing */
  clear: (s, { tilt, curv }) => { const k = at(curv, s + 6), a = at(tilt[k > 0 ? 0 : 1], s); return Math.abs(k) > 0.055 ? 3 : a < -0.25 ? 10 : 0.9; },
  survey,
  hills: () => 0,
  land(x, z, seed, roadY, edge, side, s, { natural, tilt, quayFrom }) {
    const y = natural(x, z, edge), k = at(tilt[side > 0 ? 1 : 0], s), line = roadY + 0.92 * k * edge;
    return s > quayFrom - 12 ? y : lerp(k < 0 ? Math.min(y, line) : Math.max(y, line), y, smoothstep(9, 14, edge));
  },
  beside(e, inside, road, natural, side, s, { tilt, sea, quayFrom, quayTo, wallTo }) {
    if (s > quayFrom - 12) {
      // level ground at the harbour, and on the water side the edge of the quay
      const level = lerp(road, natural, smoothstep(9, 14, e)), t = smoothstep(quayFrom - 12, quayFrom + 6, s);
      const quay = s < quayTo + 4 && side > 0 ? lerp(road, sea - DEEP, smoothstep(s < wallTo ? 3 : 1.5, s < wallTo ? 6 : 2.5, e)) : level;
      return lerp(open(e, inside, road, natural, at(tilt[side > 0 ? 1 : 0], s)), quay, t);
    }
    return open(e, inside, road, natural, at(tilt[side > 0 ? 1 : 0], s));
  },
  wall(s, side, { survey: v, curv, heightAt, half, py }) {
    if (side > 0 && s > v.quayFrom - 8 && s < v.wallTo) return { at: 0.85, hard: true, top: 1.74 };
    for (const h of v.street) if (h.side === side && s >= h.from && s <= h.to) return { at: h.back, hard: true };
    if (s > v.quayFrom) return null;
    const k = at(curv, s);
    if (Math.abs(k) > 0.05 && side === -Math.sign(k)) return { at: 0.8, hard: true, top: 0.7 };        // the kerb of stones on the inside of the U-turns
    for (let j = -3; j <= 3; j++) { const [x, z] = v.off(s + j, side * (half(s + j) + 2.1)); if (heightAt(x, z) > at(py, s + j) + 1.1) return { at: 0.85, hard: true }; }
    return null;
  },
  wallTop: 5,

  // 30 cypress  31 olive  32 rock  33 agave (soft)  34 oleander (soft)  35 palm  36 stone pine  37 lamp post  38 what was built of stone  39 the lighthouse
  plant({ rng, minX, minZ, maxX, maxZ, locate, heightAt, add, half, survey: v, startS, finishS }) {
    const where = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, cell = 6;
    for (let z = minZ; z < maxZ; z += cell) for (let x = minX; x < maxX; x += cell) {
      const jx = x + rng.range(0, cell), jz = z + rng.range(0, cell), roll = rng.next(), k = rng.next(), big = rng.range(0.8, 1.25);
      locate(jx, jz, null, where);
      const { edge, s } = where, village = v.gentle(jx);
      if (edge < 1.7 || v.inland(jx, jz) < 5 || (s > v.quayFrom - 15 && edge < 14) || v.pads.slice(0, 2).some((p) => Math.hypot(jx - p.x, jz - p.z) < p.r + 1.5)) continue;
      const slope = Math.hypot(heightAt(jx + 1.2, jz) - heightAt(jx - 1.2, jz), heightAt(jx, jz + 1.2) - heightAt(jx, jz - 1.2)) / 2.4;
      const kind = k < 0.2 ? 30 : k < 0.44 ? 31 : k < 0.62 ? 32 : k < 0.76 ? 33 : k < 0.9 ? 34 : 36;
      // only a cypress holds on to a really steep slope. Nothing big at the edge, where it would be in the way of the view
      if (slope > (kind === 30 ? 1.2 : kind === 33 || kind === 34 ? 1 : 0.75) || roll > lerp(0.5, 0.34, village)) continue;
      if (edge < 4 && (kind === 36 || kind === 31)) continue;
      if (kind === 30) add(jx, jz, { kind, r: 0.2, h: rng.range(6, 11) * big, edge });
      else if (kind === 31) add(jx, jz, { kind, r: 0.3, h: rng.range(3.4, 4.6) * big, edge });
      else if (kind === 32) { const r = rng.range(0.35, 1.1); add(jx, jz, { kind, r, h: r * 1.15, edge }); }
      else if (kind === 33) add(jx, jz, { kind, r: 0.55 * big, h: 1.1 * big, edge, soft: 1 });
      else if (kind === 34) add(jx, jz, { kind, r: 0.9 * big, h: 2.1 * big, edge, soft: 1 });
      else if (edge > 7) add(jx, jz, { kind, r: 0.28, h: rng.range(8, 11) * big, edge });
    }
    const stand = (s, lat, kind, r, h) => { const [x, z] = v.off(s, lat); add(x, z, { kind, r, h, edge: Math.abs(lat) - half(s) }); };
    // a row of palms on the land side of the quay, a cypress each side of the start
    for (let s = v.wallTo - 26; s < v.quayTo - 24; s += 15) stand(s, -half(s) - 3.4, 35, 0.2, rng.range(6.5, 8.5));
    for (const side of [-1, 1]) stand(startS + 3, side * (half(startS) + 3.6), 30, 0.2, 9 + side);
    for (const s of [v.wallTo - 34, v.wallTo - 4, v.wallTo + 26, v.wallTo + 56]) stand(s, -half(s) - 1.5, 37, 0.07, 4.6);
    stand(finishS + 14, half(finishS + 14) + 5.2, 36, 0.28, 8.5);
  },

  furnish(kit) {
    const { rng, startS, finishS, corners, curv, half, put, post, add, survey: v } = kit;
    // start and finish, with less room than in a forest
    for (const [kind, s] of /** @type {[string, number][]} */ ([['start', startS], ['finish', finishS]])) {
      const w = half(s) + 0.75;
      put(kind, s, 0, 0, { len: w * 2 }); post(s, -w, 0.1); post(s, w, 0.1);
      put('flag', s, -w - 0.6); put('flag', s, w + 0.6);
      put('marshal', s + 2, w + 1.3, Math.PI / 2); put('marshal', s - 3, -w - 1.4, -Math.PI / 2);
      for (let k = 0; k < 10; k++) { const side = k % 2 ? 1 : -1; put('spectator', s - 12 + k * 2.9 + rng.range(-1, 1), side * (w + rng.range(2.4, 4.6)), side * Math.PI / 2 + rng.range(-0.5, 0.5)); }
      for (const side of [-1, 1]) put('tape', s - 13, side * (w + 1.2), 0, { len: 26 });
    }
    put('van', startS - 10, -8.5, 0.4);
    const [light, chapel] = v.pads;
    for (const [kind, p, r] of /** @type {[string, any, number][]} */ ([['lighthouse', light, 2.6], ['chapel', chapel, 3.4]])) {
      add(p.x, p.z, { kind: kind === 'lighthouse' ? 39 : 38, r, h: 12, y: p.y, rot: 0 });
      kit.locate(p.x, p.z, null, _w); put(kind, _w.s, _w.lat, kind === 'chapel' ? Math.PI / 2 : 0);
    }
    for (const c of corners) {
      if (!c.hairpin) continue;
      const out = c.dir;                 // outside of a left-hander is the right-hand side
      put('milestone', c.sApex, -out * (half(c.sApex) + 1.5), -out * Math.PI / 2);
      // a low wall round the outside, from where the rock ends. Somebody has already been through it: that is what the flowers are for
      const hole = c.sApex + rng.range(5, 8);
      for (let s = c.sApex - 6; s < c.s1 + 9; s += 1.5) {
        const lat = out * (half(s) + 0.95), rock = v.tilt[out > 0 ? 1 : 0][Math.round(s)] > 0.12;
        if (rock || Math.abs(s - hole) < 2.6) continue;
        put('lowwall', s, lat, 0, { len: 1.6 * (1 + (Math.abs(curv[Math.round(s)]) * half(s))) }); post(s, lat, 0.28, 0, 38);
      }
      put('flowers', hole, out * (half(hole) + 0.75), out * Math.PI / 2);
    }
    const turns = corners.filter((c) => c.hairpin);
    // people having lunch: on the wall with their backs to the view, or on the quay with their faces to it
    for (const c of turns) for (const s of [c.sApex - 1.5, c.sApex + 0.5]) if (v.tilt[c.dir > 0 ? 1 : 0][Math.round(s)] < 0.1) put('luncher', s, c.dir * (half(s) + 0.95), c.dir * Math.PI / 2);
    for (const k of [6, 21, 36, 51, 66]) put('table', v.wallTo + k, -half(v.wallTo + k) - 5.2, rng.range(-0.3, 0.3));
    // and the ones who came for the cars stand in the middle of the U-turns, behind the kerb
    for (const c of turns) for (let k = 0; k < 4; k++) put('spectator', c.sApex + rng.range(-7, 7), -c.dir * (half(c.sApex) + rng.range(2.6, 4.6)), -c.dir * Math.PI / 2 + rng.range(-0.4, 0.4));
    put('scooter', v.wallTo + 30, -half(v.wallTo) - 2.3, 0.3); put('cat', v.wallTo + 36, -half(v.wallTo) - 1.6, 1.2);
    put('nets', v.wallTo + 22, half(v.wallTo) + 0.9); put('nets', v.wallTo + 60, half(v.wallTo) + 0.9);
  },

  map({ survey: v, minX, maxX, minZ, maxZ, n, px, pz }) {
    const near = v.shore.filter(([x]) => x > minX - 200 && x < maxX + 200);
    const [light, chapel] = v.pads, e = Math.round(v.finishS) + 20, q = Math.round(v.quayTo);
    return [
      { fill: 'water', points: [...near, [minX - 200, minZ - 300], [maxX + 200, minZ - 300]] },
      { line: 'shore', width: 1.6, points: near },
      { fill: 'building', points: square(light.x, light.z, 3) }, { fill: 'building', points: square(chapel.x, chapel.z, 4) },
      { label: 'LIGHTHOUSE', x: light.x + 26, z: light.z + 14 },
      { label: 'HARBOUR', x: px[q] + 24, z: pz[q] + 30 }, { label: 'THE SEA', x: (minX + maxX) / 2 + 40, z: minZ + 24 },
      { label: 'VILLAGE', x: px[Math.min(e, n - 1)] - 6, z: pz[Math.min(e, n - 1)] + 42 },
    ];
  },
};
const _w = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
const square = (x, z, r) => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];

/** A smooth function, looked up in a grid of `cell` metres inside a rectangle and asked directly outside of it */
function table(f, x0, z0, x1, z1, cell) {
  const w = Math.ceil((x1 - x0) / cell) + 2, h = Math.ceil((z1 - z0) / cell) + 2, v = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) v[j * w + i] = f(x0 + i * cell, z0 + j * cell);
  return (x, z) => {
    const fx = (x - x0) / cell, fz = (z - z0) / cell, i = Math.floor(fx), j = Math.floor(fz), g = j * w + i;
    if (i < 0 || j < 0 || i > w - 2 || j > h - 2) return f(x, z);
    return lerp(lerp(v[g], v[g + 1], fx - i), lerp(v[g + w], v[g + w + 1], fx - i), fz - j);
  };
}

/** Beside the road on the mountain. tilt: how steeply the land goes up or down from here to whatever is next */
function open(e, inside, road, natural, tilt) {
  const deep = Math.abs(tilt) * 18;        // m to the next leg, more or less
  let cut;
  // (the first 1.3 m stay level: heights are kept a metre apart, and a wheel on the verge must not feel the cliff next to it)
  // the edge breaks off at once, then the slope takes over. The other way up it is the same, but not as high
  if (tilt < 0) cut = road - Math.min(0.6 * deep, 14) * smoothstep(1.3, 2.9, e); else cut = road + Math.min(0.42 * deep, 9) * smoothstep(1.3, 2.5, e);
  const y = lerp(cut, natural, smoothstep(3.5, 11, e));
  // a heap of rock on the inside of the U-turns. Low enough to look over
  return y + 0.75 * inside * smoothstep(1.2, 1.9, e) * (1 - smoothstep(4, 8, e));
}
