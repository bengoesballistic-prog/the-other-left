// Builds a drivable stage from a route description and a place: centreline, heights, trees, mud, sight lines, corners.
// Everything is derived from the route and one seed, so the physics, the map on the tablet,
// the AI crew and the 3D world all agree about where the road is.
// What is special about a kind of country (its land, what stands beside the road, how slippery it is) is in places/.
import { clamp, lerp, smoothstep, noise2, Rng, DEG } from './math.js';
import forest from './places/forest.js';

/** @typedef {import('../types').Stage} Stage */
/** @typedef {import('../types').Corner} Corner */

const NEAR_CELL = 4;      // lookup grid for "which bit of road is closest"
const TREE_CELL = 6;      // lookup grid for collisions

/** The four things a wheel can be on. The names are the forest's, but they are roles and the same everywhere:
 *  gravel = the road, verge = its ragged edge, forest = the country beside it, mud = the nasty patches. */
const ROLES = /** @type {const} */ (['gravel', 'verge', 'forest', 'mud']);
const surfacesOf = (/** @type {import('../types').Place} */ place) => Object.fromEntries(ROLES.map((type) => [type, { type, ...place.surfaces[type] }]));
export const SURFACES = surfacesOf(forest);

/** Curvature along one corner as [length, startK, endK] ramps. */
function cornerRamps(piece) {
  const sign = piece.kind === 'L' ? 1 : -1;
  const angle = piece.deg * DEG;
  const k1 = 1 / piece.r;
  const k2 = piece.tight ? 1 / piece.tight : k1;
  let ease = piece.ease ?? 13;
  const eased = (e) => (k1 * e) / 2 + (piece.tight ? ((k1 + k2) / 2) * e : 0) + (k2 * e) / 2;
  if (eased(ease) > angle) ease *= angle / eased(ease);
  const rest = angle - eased(ease);
  const ramps = [[ease, 0, k1]];
  if (piece.tight) {
    ramps.push([(rest * 0.45) / k1, k1, k1], [ease, k1, k2], [(rest * 0.55) / k2, k2, k2]);
  } else ramps.push([rest / k1, k1, k1]);
  ramps.push([ease, k2, 0]);
  return ramps.map(([len, a, b]) => [len, a * sign, b * sign]);
}

/**
 * The route laid out on the ground, seen from above: a point every metre, and where the special things are.
 * @param {import('../types').StageDef} def
 */
function trace(def) {
  const ds = 1, ramps = [[def.runUp, 0, 0]];
  const marks = [];            // mud, crests and things from the sky, positioned once lengths are known
  /** [where, height] of the road, for routes that say how much each piece climbs */
  const profile = [[0, 0], [def.runUp, 0]];
  /** pieces that are wider or narrower than the rest: [from, to, m] */
  const wides = [];
  /** stretches that have a name, for the place to do something special with @type {Record<string, [number, number][]>} */
  const parts = {};
  let up = 0, climbs = false;
  let along = def.runUp;
  for (const piece of def.route) {
    const bits = piece.kind === 'S' ? [[piece.len, 0, 0]] : cornerRamps(piece);
    const len = bits.reduce((t, r) => t + r[0], 0);
    if (piece.mud) marks.push({ mud: piece.mud, s: along + len * piece.mud[0] });
    if (piece.crest) marks.push({ crest: piece.crest, s: along + len * piece.crest[0] });
    if (piece.drop) marks.push({ drop: piece.drop, s: along + len * piece.drop[0] });
    if (piece.climb !== undefined) climbs = true;
    if (piece.wide) wides.push([along, along + len, piece.wide]);
    if (piece.part) {
      const list = (parts[piece.part] ??= []), last = list[list.length - 1];
      if (last && last[1] === along) last[1] = along + len; else list.push([along, along + len]);
    }
    ramps.push(...bits);
    along += len;
    up += piece.climb ?? 0;
    profile.push([along, up]);
  }
  ramps.push([def.runOff, 0, 0]);
  const length = along + def.runOff, n = Math.floor(length / ds) + 1;
  const px = new Float32Array(n), pz = new Float32Array(n), yaw = new Float32Array(n), curv = new Float32Array(n);
  const curvatureAt = (s) => {
    let t = s;
    for (const [len, a, b] of ramps) {
      if (t <= len) return len > 0 ? lerp(a, b, t / len) : b;
      t -= len;
    }
    return 0;
  };
  const sub = 8, h = ds / sub;
  let x = 0, z = 0, a = 0;
  for (let i = 0; i < n; i++) {
    px[i] = x; pz[i] = z; yaw[i] = a; curv[i] = curvatureAt(i * ds);
    for (let j = 0; j < sub; j++) {
      const k = curvatureAt(i * ds + (j + 0.5) * h);
      const mid = a + (k * h) / 2;
      x -= Math.sin(mid) * h; z -= Math.cos(mid) * h; a += k * h;
    }
  }
  return { ds, n, length, startS: def.runUp, finishS: along, px, pz, yaw, curv, marks, profile, climbs, wides, parts };
}

/** What the menu needs to know about a stage without building it. @param {import('../types').StageDef} def @returns {import('../types').StageOutline} */
export function outline(def) {
  const { px, pz, startS, finishS } = trace(def), route = [];
  for (let i = startS; i <= finishS; i += 6) route.push([px[i], pz[i]]);
  return { id: def.id, name: def.name, about: def.about, place: def.place.id, length: finishS - startS, route };
}

/** @param {import('../types').StageDef} def @returns {Stage} */
export function createStage(def) {
  const seed = def.seed;
  /** @type {import('../types').Place} */
  const place = def.place || forest;
  const MARGIN = place.margin ?? 80, surfaces = surfacesOf(place);

  // ------------------------------------------------ centreline
  const { ds, n, length, startS, finishS, px, pz, yaw, curv, marks, profile, climbs, wides, parts } = trace(def), up = profile[profile.length - 1][1];
  const py = new Float32Array(n), width = new Float32Array(n), bank = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // a little wider at the start, the finish and in hairpins; narrower in the thick of the forest
    const s = i * ds;
    const open = Math.max(1 - smoothstep(startS + 5, startS + 45, s), smoothstep(finishS - 40, finishS - 5, s));
    width[i] = def.width + 1.5 * open + 0.9 * smoothstep(0.045, 0.075, Math.abs(curv[i])) + 0.35 * noise2(s / 37, 3.3, seed);
    // wider or narrower over 16 m, half of it before the piece begins
    for (const [from, to, w] of wides) width[i] += (w - def.width) * smoothstep(from - 8, from + 8, s) * (1 - smoothstep(to - 8, to + 8, s));
    bank[i] = clamp(-curv[i] * 1.5, -0.06, 0.06);
  }

  // ------------------------------------------------ heights
  {
    let y = new Float32Array(n);
    if (climbs) {
      profile.push([length + 1, up]);
      for (let i = 0, k = 0; i < n; i++) { while (profile[k + 1][0] < i * ds) k++; const [a, ya] = profile[k], [b, yb] = profile[k + 1]; y[i] = lerp(ya, yb, clamp((i * ds - a) / (b - a || 1), 0, 1)); }
    } else for (let i = 0; i < n; i++) y[i] = place.hills(px[i], pz[i], seed);
    const steep = place.steepest ?? 0.105, least = climbs ? 1 : 3;
    // the road was built by people with a digger: smooth it along its length until no slope is silly
    for (let pass = 0; pass < 60; pass++) {
      const t = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = 0, w = 0;
        for (let k = -6; k <= 6; k++) { const j = clamp(i + k * 2, 0, n - 1); sum += y[j]; w++; }
        t[i] = sum / w;
      }
      y = t;
      let steepest = 0;
      for (let i = 4; i < n; i++) steepest = Math.max(steepest, Math.abs(y[i] - y[i - 4]) / (4 * ds));
      if (pass > least && steepest < steep) break;
    }
    const level = y[Math.round(startS)];
    for (let i = 0; i < n; i++) {
      // flat place to queue at the start
      const flat = 1 - smoothstep(startS + 8, startS + 80, i * ds);
      py[i] = lerp(y[i], level, flat);
    }
  }
  const crests = [];
  for (const m of marks) {
    if (!m.crest) continue;
    const [, height, len] = m.crest;
    crests.push({ s: m.s, len, height });
    for (let i = Math.max(0, Math.floor(m.s - len)); i < Math.min(n, m.s + len); i++) {
      const d = (i * ds - m.s) / (len / 2);
      if (Math.abs(d) < 1) py[i] += height * 0.5 * (1 + Math.cos(Math.PI * d));
    }
  }

  /** whatever the place wants to work out once from the finished road, before the land around it is made */
  const survey = place.survey?.({ ds, n, px, py, pz, yaw, curv, width, startS, finishS, seed, crests, parts });
  /** grip of the dry road, everywhere along it */
  const grip = new Float32Array(n);
  for (let i = 0; i < n; i++) grip[i] = surfaces.gravel.grip * (place.grip ? place.grip(i * ds, survey) : 1);

  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]);
    minZ = Math.min(minZ, pz[i]); maxZ = Math.max(maxZ, pz[i]);
  }
  minX = Math.floor(minX - MARGIN); minZ = Math.floor(minZ - MARGIN);
  maxX = Math.ceil(maxX + MARGIN); maxZ = Math.ceil(maxZ + MARGIN);

  /** Road surface height at (s, lat): camber, banking and two worn wheel tracks. */
  const roadHeight = (s, lat) => {
    const f = clamp(s / ds, 0, n - 1.001), i = Math.floor(f), t = f - i;
    const y = lerp(py[i], py[i + 1], t), b = lerp(bank[i], bank[i + 1], t);
    const a = Math.abs(lat);
    const rut = (a - 0.72) / 0.24;
    return y - Math.tan(b) * lat - 0.012 * a - 0.028 * Math.exp(-rut * rut);
  };

  // nearest-road lookup
  const nx4 = Math.ceil((maxX - minX) / NEAR_CELL) + 1, nz4 = Math.ceil((maxZ - minZ) / NEAR_CELL) + 1;
  const near = new Int16Array(nx4 * nz4).fill(-1);
  {
    const best = new Float32Array(nx4 * nz4).fill(Infinity);
    const reach = Math.ceil((MARGIN - 4) / NEAR_CELL);
    for (let i = 0; i < n; i += 2) {
      const cx = Math.round((px[i] - minX) / NEAR_CELL), cz = Math.round((pz[i] - minZ) / NEAR_CELL);
      for (let gz = Math.max(0, cz - reach); gz <= Math.min(nz4 - 1, cz + reach); gz++) {
        for (let gx = Math.max(0, cx - reach); gx <= Math.min(nx4 - 1, cx + reach); gx++) {
          const dx = minX + gx * NEAR_CELL - px[i], dz = minZ + gz * NEAR_CELL - pz[i], d = dx * dx + dz * dz;
          const g = gz * nx4 + gx;
          if (d < best[g]) { best[g] = d; near[g] = i; }
        }
      }
    }
  }

  const project = (x, z, i, out) => {
    // distance to the road segment around sample i
    const fx = -Math.sin(yaw[i]), fz = -Math.cos(yaw[i]);
    const dx = x - px[i], dz = z - pz[i];
    const fwd = clamp(dx * fx + dz * fz, -ds, ds);
    const s = clamp(i * ds + fwd, 0, (n - 1) * ds);
    const f = Math.min(s / ds, n - 1.001), j = Math.floor(f), t = f - j;
    const cx = lerp(px[j], px[j + 1], t), cz = lerp(pz[j], pz[j + 1], t);
    const a = lerp(yaw[j], yaw[j + 1], t);
    const rx = Math.cos(a), rz = -Math.sin(a);   // right-hand direction
    const ex = x - cx, ez = z - cz;
    out.s = s;
    out.lat = ex * rx + ez * rz;
    out.dist = Math.hypot(ex, ez);
    out.yaw = a;
    out.edge = out.dist - lerp(width[j], width[j + 1], t) / 2;
    return out;
  };
  const locate = (x, z, hintS, out) => {
    let i = -1, bestD = Infinity;
    if (hintS !== null && hintS !== undefined) {
      const c = Math.round(hintS / ds);
      for (let j = Math.max(0, c - 14); j <= Math.min(n - 1, c + 14); j++) {
        const d = (x - px[j]) ** 2 + (z - pz[j]) ** 2;
        if (d < bestD) { bestD = d; i = j; }
      }
      if (bestD > 45 * 45) i = -1;
    }
    if (i < 0) {
      const gx = clamp(Math.round((x - minX) / NEAR_CELL), 0, nx4 - 1), gz = clamp(Math.round((z - minZ) / NEAR_CELL), 0, nz4 - 1);
      const g = near[gz * nx4 + gx];
      if (g < 0) { out.s = 0; out.lat = 999; out.dist = 999; out.yaw = 0; out.edge = 999; return out; }
      bestD = Infinity;
      for (let j = Math.max(0, g - 8); j <= Math.min(n - 1, g + 8); j++) {
        const d = (x - px[j]) ** 2 + (z - pz[j]) ** 2;
        if (d < bestD) { bestD = d; i = j; }
      }
    }
    return project(x, z, i, out);
  };

  // height grid: the land, pulled to the road where the road runs
  const nx = maxX - minX + 1, nz = maxZ - minZ + 1;
  const h = new Float32Array(nx * nz);
  {
    const reach = place.reach ?? 15;
    const edge = new Float32Array(nx * nz).fill(Infinity);
    const sum = new Float32Array(nx * nz), wsum = new Float32Array(nx * nz), cut = new Float32Array(nx * nz);
    /** the nearest piece of road, and which side of it this is: positive = right */
    const nearest = new Float32Array(nx * nz);
    for (let i = 0; i < n; i++) {
      const fx = -Math.sin(yaw[i]), fz = -Math.cos(yaw[i]), rx = Math.cos(yaw[i]), rz = -Math.sin(yaw[i]);
      const cx = Math.round(px[i] - minX), cz = Math.round(pz[i] - minZ);
      const half = width[i] / 2;
      // earth pushed up on the inside of corners: that is what hides the exit
      const inside = smoothstep(0.012, 0.035, Math.abs(curv[i])) * Math.sign(curv[i]);
      for (let gz = Math.max(0, cz - reach); gz <= Math.min(nz - 1, cz + reach); gz++) {
        for (let gx = Math.max(0, cx - reach); gx <= Math.min(nx - 1, cx + reach); gx++) {
          const dx = minX + gx - px[i], dz = minZ + gz - pz[i];
          const lat = dx * rx + dz * rz, fwd = dx * fx + dz * fz;
          let e = Math.abs(lat) - half;
          // Each sample shapes a strip across the road. Outside a bend the strips fan apart, so they get wider with
          // distance; past the two ends of the road there is no next strip, so the last one covers everything beyond.
          const beyond = i === 0 ? -fwd : i === n - 1 ? fwd : 0;
          if (beyond > 0.75) e = Math.hypot(beyond, Math.max(0, e));
          else if (Math.abs(fwd) > 0.75 * (1 + Math.abs(lat * curv[i]))) continue;
          if (e > reach - 2) continue;
          const g = gz * nx + gx;
          const w = 1 / (0.05 + Math.max(0, e + half) ** 4);
          sum[g] += w * roadHeight(i * ds, clamp(lat, -half - 0.3, half + 0.3));
          wsum[g] += w;
          if (e < edge[g]) { edge[g] = e; cut[g] = Math.sign(-lat) === Math.sign(inside) ? Math.abs(inside) : 0; nearest[g] = (lat >= 0 ? 1 : -1) * (i * ds + 1); }
        }
      }
    }
    for (let gz = 0; gz < nz; gz++) {
      for (let gx = 0; gx < nx; gx++) {
        const g = gz * nx + gx, x = minX + gx, z = minZ + gz;
        // the road at its nearest, for land that has to know: a hillside, a cliff, a canyon
        let k = 0, side = 0, far = 0;
        if (wsum[g] > 0) { k = Math.abs(nearest[g]) - 1; side = Math.sign(nearest[g]); far = edge[g]; } else {
          const q = near[clamp(Math.round(gz / NEAR_CELL), 0, nz4 - 1) * nx4 + clamp(Math.round(gx / NEAR_CELL), 0, nx4 - 1)];
          if (q >= 0) { const dx = x - px[q], dz = z - pz[q]; k = q; side = dx * Math.cos(yaw[q]) - dz * Math.sin(yaw[q]) >= 0 ? 1 : -1; far = Math.hypot(dx, dz) - width[q] / 2; } else far = MARGIN;
        }
        const natural = place.land(x, z, seed, py[k], far, side, k * ds, survey);
        if (wsum[g] === 0) { h[g] = natural; continue; }
        h[g] = place.beside(edge[g], cut[g], sum[g] / wsum[g], natural, side, k * ds, survey);
      }
    }
  }
  const gridHeight = (x, z) => {
    const fx = clamp(x - minX, 0, nx - 1.001), fz = clamp(z - minZ, 0, nz - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, g = iz * nx + ix;
    return lerp(lerp(h[g], h[g + 1], tx), lerp(h[g + nx], h[g + nx + 1], tx), tz);
  };
  const _pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  const heightAt = (x, z) => {
    const p = locate(x, z, null, _pos);
    if (p.edge > 0.8) return gridHeight(x, z);
    const road = roadHeight(p.s, p.lat);
    return p.edge < 0.2 ? road : lerp(road, gridHeight(x, z), (p.edge - 0.2) / 0.6);
  };
  const normalAt = (x, z, out) => {
    const d = 0.3;
    const sx = heightAt(x + d, z) - heightAt(x - d, z), sz = heightAt(x, z + d) - heightAt(x, z - d);
    const l = Math.hypot(sx, 2 * d, sz);
    out.x = -sx / l; out.y = (2 * d) / l; out.z = -sz / l;
    return out;
  };

  // ------------------------------------------------ mud
  const puddles = [];
  for (const m of marks) {
    if (!m.mud) continue;
    const [, lat, len, wid] = m.mud;
    const i = Math.round(m.s / ds), rx = Math.cos(yaw[i]), rz = -Math.sin(yaw[i]);
    puddles.push({ s: m.s, lat, len, wid, x: px[i] + rx * lat, z: pz[i] + rz * lat, yaw: yaw[i] });
  }
  const surfaceAt = (x, z, out) => {
    const p = locate(x, z, null, _pos);
    let s = surfaces.gravel;
    if (p.edge > 1.3) s = surfaces.forest;
    else if (p.edge > 0.05) s = surfaces.verge;
    if (place.ground && p.edge > 0.05) { const role = place.ground(x, z, p, survey); if (role) s = surfaces[role]; }
    if (p.edge < 1) {
      for (const m of puddles) {
        const a = (p.s - m.s) / (m.len / 2);
        if (a < -1 || a > 1) continue;
        const b = (p.lat - m.lat) / (m.wid / 2);
        if (a * a + b * b < 1) { s = surfaces.mud; break; }
      }
    }
    out.type = /** @type {any} */ (s.type); out.grip = place.grip ? s.grip * place.grip(p.s, survey) : s.grip; out.drag = s.drag; out.rough = s.rough;
    return out;
  };

  // ------------------------------------------------ what stands beside the road
  const corners = findCorners();
  const rng = new Rng(seed * 977 + 5);
  const tr = { x: [], y: [], z: [], r: [], h: [], kind: [], rot: [], roadDist: [], soft: [] };
  /** @type {import('../types').Prop[]} */
  const props = [];
  const spot = (s, lat) => { const i = clamp(Math.round(s / ds), 0, n - 1); return { i, x: px[i] + Math.cos(yaw[i]) * lat, z: pz[i] - Math.sin(yaw[i]) * lat }; };
  /** What a place gets to work with. @type {import('../types').PlaceKit} */
  const kit = {
    rng, seed, ds, n, px, py, pz, yaw, curv, width, startS, finishS, minX, minZ, maxX, maxZ, margin: MARGIN, corners, crests, puddles, parts, survey, locate, heightAt,
    half: (s) => width[clamp(Math.round(s), 0, n - 1)] / 2,
    /** something solid, or soft, that stands there. y: its foot, if that is not the ground */
    add(x, z, { kind, r, h, edge = 0.6, soft = 0, y = gridHeight(x, z), rot = rng.range(0, Math.PI * 2) }) {
      tr.x.push(x); tr.z.push(z); tr.y.push(y); tr.r.push(r); tr.h.push(h);
      tr.kind.push(kind); tr.rot.push(rot); tr.roadDist.push(edge); tr.soft.push(soft);
    },
    /** something solid that nobody has to draw. Soft ones (straw) stop you without ending the run */
    post(s, lat, r, soft = 0, kind = 255) { const { x, z } = spot(s, lat); kit.add(x, z, { kind, r, h: 3, soft, rot: 0 }); },
    /** a thing for props to draw. No collider: add one with post() if it should have one */
    put(kind, s, lat, turn = 0, extra = {}) {
      const { i, x, z } = spot(s, lat);
      props.push({ kind, x, y: heightAt(x, z), z, yaw: yaw[i] + turn, s, seed: rng.int(1e6), ...extra });
      return { x, z };
    },
  };
  place.plant(kit);
  place.furnish(kit);
  const treeCount = tr.x.length;
  const trees = {
    n: treeCount,
    x: Float32Array.from(tr.x), y: Float32Array.from(tr.y), z: Float32Array.from(tr.z),
    r: Float32Array.from(tr.r), h: Float32Array.from(tr.h),
    kind: Uint8Array.from(tr.kind), rot: Float32Array.from(tr.rot), roadDist: Float32Array.from(tr.roadDist), soft: Uint8Array.from(tr.soft),
  };
  /** @type {Map<number, number[]>} */
  const treeGrid = new Map();
  const treeKey = (x, z) => Math.floor((x - minX) / TREE_CELL) * 4096 + Math.floor((z - minZ) / TREE_CELL);
  for (let i = 0; i < treeCount; i++) {
    const k = treeKey(trees.x[i], trees.z[i]);
    const a = treeGrid.get(k);
    if (a) a.push(i); else treeGrid.set(k, [i]);
  }
  // A lighthouse reaches far beyond the cell its middle is in. Trunks do not, so in a wood nobody has to look any further
  let wide = 0;
  for (let i = 0; i < trees.n; i++) if (trees.r[i] > 1) wide = Math.max(wide, trees.r[i]);
  const treesNear = (x, z, r, out) => {
    out.length = 0;
    const far = r + wide, x0 = Math.floor((x - far - minX) / TREE_CELL), x1 = Math.floor((x + far - minX) / TREE_CELL);
    const z0 = Math.floor((z - far - minZ) / TREE_CELL), z1 = Math.floor((z + far - minZ) / TREE_CELL);
    for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) {
      const cell = treeGrid.get(a * 4096 + b);
      if (cell) for (const i of cell) if ((trees.x[i] - x) ** 2 + (trees.z[i] - z) ** 2 < (r + trees.r[i]) ** 2) out.push(i);
    }
    return out;
  };

  // ------------------------------------------------ walls: snowbanks, rock, stones laid by hand. They run along the road without a gap
  /** @type {import('../types').Walls | null} */
  let walls = null;
  if (place.wall) {
    walls = { at: [new Float32Array(n), new Float32Array(n)], hard: [new Uint8Array(n), new Uint8Array(n)], top: [new Float32Array(n), new Float32Array(n)], holds: place.wallHolds ?? Infinity, keeps: !!place.wallKeeps };
    for (let i = 0; i < n; i++) for (const side of [0, 1]) {
      const w = place.wall(i * ds, side ? 1 : -1, kit);
      walls.at[side][i] = w ? w.at : Infinity; walls.hard[side][i] = w && w.hard ? 1 : 0; walls.top[side][i] = w?.top ?? place.wallTop ?? 1.2;
    }
  }
  /** what comes down on the windscreen by itself, in the order in which you drive past */
  /** what the tablet shows besides the road */
  const map = place.map?.(kit) || [];
  const drops = marks.filter((m) => m.drop).map((m) => ({ s: m.s, amount: m.drop[1] })).sort((a, b) => a.s - b.s);

  // ------------------------------------------------ what you can see from where
  const sight = new Float32Array(n), clear = new Float32Array(n);
  // m beyond the edge of the road that you can see past
  for (let i = 0; i < n; i++) clear[i] = typeof place.clear === 'function' ? place.clear(i * ds, survey) : place.clear ?? 1.7;
  {
    const step = 2, maxLook = 170, most = Math.min(maxLook, place.sight ?? maxLook);      // in the dark nobody sees further than the headlights
    for (let i = 0; i < n; i += 1) {
      const ex = px[i], ez = pz[i], ey = py[i] + 1.15;
      let seen = 6;
      for (let j = i + 6; j < Math.min(n, i + most); j += step) {
        const tx = px[j] - ex, tz = pz[j] - ez, len = Math.hypot(tx, tz) || 1, ty = py[j] + 0.25 - ey;
        const ux = tx / len, uz = tz / len;
        let blocked = false;
        for (let k = i + 3; k < j; k += step) {
          const dx = px[k] - ex, dz = pz[k] - ez;
          const f = dx * ux + dz * uz, off = Math.abs(dx * uz - dz * ux);
          if (off > width[k] / 2 + clear[k]) { blocked = true; break; }
          if (py[k] + 0.12 > ey + (ty * f) / len) { blocked = true; break; }
        }
        if (blocked) break;
        seen = (j - i) * ds;
      }
      sight[i] = seen;
    }
  }

  // ------------------------------------------------ weather that lies across the road, and that you drive into
  const fronts = (place.fronts || []).map((f) => {
    const spot = (/** @type {import('../types').Spot} */ w) => { if (typeof w === 'number') return w; const list = parts[w[0]]; if (!list) throw new Error(`no part ${w[0]} for a front`); return lerp(list[0][0], list[list.length - 1][1], w[1]) + (w[2] || 0); };
    const [come, go] = Array.isArray(f.soft) ? f.soft : [f.soft ?? 60, f.soft ?? 60];
    return { from: spot(f.from), to: spot(f.to), come, go, sees: f.sees ?? 30, word: f.word };
  });
  /** How thick it is here, 0 clear .. 1 right inside. Everybody asks this one: eyes, picture, sound, glass */
  const front = (s) => { let most = 0; for (const f of fronts) most = Math.max(most, smoothstep(f.from, f.from + f.come, s) * smoothstep(f.to, f.to - f.go, s)); return most; };
  if (fronts.length) {
    // The view ends where what lies between adds up to a wall, so looking into it, being in it and looking out of it all agree
    const sum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { let thin = Infinity; for (const f of fronts) if (i * ds >= f.from && i * ds <= f.to) thin = Math.min(thin, f.sees); sum[i + 1] = sum[i] + (front(i * ds) * ds) / thin; }
    for (let i = 0, j = 0; i < n; i++) { j = Math.max(i, j); while (j < n && sum[j] - sum[i] < 1) j++; if (j < n) sight[i] = Math.min(sight[i], Math.max(6, (j - i) * ds)); }
  }

  function findCorners() {
    /** @type {Corner[]} */
    const list = [];
    const on = 1 / 150;
    let i = 0;
    while (i < n) {
      if (Math.abs(curv[i]) < on) { i++; continue; }
      const dir = Math.sign(curv[i]);
      let j = i, angle = 0, tight = i;
      while (j < n && curv[j] * dir > on) {
        angle += Math.abs(curv[j]) * ds;
        if (Math.abs(curv[j]) > Math.abs(curv[tight]) + 1e-6) tight = j;
        j++;
      }
      const minR = 1 / Math.abs(curv[tight]);
      if (angle > 12 * DEG) {
        const hairpin = angle > 130 * DEG && minR < 16;
        /** @type {1|2|3} */
        let strength = 1;
        // graded by how much you have to slow down, so the same bend is harder on snow than on tarmac
        const feels = minR * grip[tight];
        if (feels < 27 && angle > 55 * DEG) strength = 3;
        else if ((feels < 48 && angle > 30 * DEG) || (feels < 85 && angle > 40 * DEG)) strength = 2;
        const prevEnd = list.length ? list[list.length - 1].s1 : 0;
        list.push({
          i: list.length, s0: i * ds, sApex: ((i + j) / 2) * ds, s1: j * ds,
          dir: /** @type {1|-1} */ (dir), angle, minR, strength, hairpin, gapBefore: i * ds - prevEnd, seenFrom: 0,
        });
      }
      i = j;
    }
    return list;
  }
  for (const c of corners) {
    // first place on the approach from which the road is seen to bend
    let from = Math.round(c.s0) - 5;
    for (let k = Math.round(c.s0) - 5; k > Math.max(0, c.s0 - 165); k--) {
      if (k * ds + sight[k] < c.s0 + 7) break;
      from = k;
    }
    c.seenFrom = c.s0 - from * ds;
  }

  const at = (s, out) => {
    const f = clamp(s / ds, 0, n - 1.001), i = Math.floor(f), t = f - i;
    out.x = lerp(px[i], px[i + 1], t); out.y = lerp(py[i], py[i + 1], t); out.z = lerp(pz[i], pz[i + 1], t);
    out.yaw = lerp(yaw[i], yaw[i + 1], t); out.curv = lerp(curv[i], curv[i + 1], t);
    out.width = lerp(width[i], width[i + 1], t); out.sight = lerp(sight[i], sight[i + 1], t);
    return out;
  };

  return {
    id: def.id, name: def.name, place, ds, n, length: (n - 1) * ds,
    px, py, pz, yaw, curv, width, bank, sight, grip,
    startS, finishS, spawnS: startS - 5,
    corners, puddles, crests, trees, props, walls, drops, fronts, front, map, parts, survey, water: place.water ? place.water(survey) : null,
    minX, minZ, maxX, maxZ, grid: { nx, nz, cell: 1, h },
    heightAt, normalAt, surfaceAt, locate, at, treesNear,
  };
}
