// What lands on the windscreen, and how it behaves there: one table with every number, and the few rules that read it.
// This is the coarse truth (cabin.mud.grid: how much of each patch of glass nobody can see through, 0..1) that the AI crew
// looks through. The picture (src/render/windscreen.js) is painted much finer, but follows the grid wherever the two disagree.
//
// Mud is the forest's and has rules of its own in cabin.js: it sticks, halves with every stroke, and never does anything by itself.
import { clamp01, smoothstep } from './math.js';

/** The grid. A row is about 4.7 cm of glass, a column 3.9 cm. */
export const NU = 32, NV = 14;
/** screen height / width along the glass, so round splats are round */
export const ASPECT = 0.53;
/** Bands along a wiper blade, each of which carries its own load of dirt */
export const RINGS = 10;

/**
 * @typedef {object} GlassRules
 * Under the wipers:
 * @property {[number, number]} keep  what one stroke leaves behind: share of a thin layer, share of a thick one
 * @property {[number, number]} smear  how much of what is on the rubber ends up behind the blade again: thin, thick. 0 = it does not smear
 * @property {number} heap  share of what the blade pushed that stays lying where it turns back, and beside its tip
 * By itself:
 * @property {[number, number]} melt  share that goes away in a second: at the dash, at the roof
 * @property {[number, number]} drain  whatever is above the first number runs off quickly: share per second
 * @property {[number, number]} creep  rows a second downhill, and how much of it stays behind as a run: 0 = it slides as a whole
 * @property {number} lift  rows a second that the wind pushes it uphill at 25 m/s
 * @property {[number, number, number]} blow  the wind takes some: from this speed (m/s), share per second at 25 m/s, but never less than this stays
 * Arriving:
 * @property {number} full  as bad as Place.weather and splashes get by themselves
 * @property {number} veil  a splash of amount 1 puts this much on the whole screen
 * @property {{ n: [number, number], r: [number, number], a: [number, number], fine: number, soft: number }} splash
 *   n: blobs in a splash of amount 0 and 1, r: size against the width of the glass, a: strength, fine: share of them that is small stuff, soft: 0 = has an edge, 1 = a cloud
 * @property {{ n: [number, number], r: [number, number] }} [drop]  what comes from above, if it is not just a big splash
 */

/** @type {Record<Exclude<import('../types').GlassKind, 'mud'>, GlassRules>} */
export const GLASS = {
  // a slap of powder. Comes off at once, but you get the heap at the end of the sweep, and new flakes all the time
  snow: {
    keep: [0.1, 0.3], smear: [0, 0], heap: 0.75,
    melt: [0.05, 0.014], drain: [1, 0], creep: [0.22, 0], lift: 0, blow: [16, 0.02, 0.1],
    full: 0.92, veil: 0.18, splash: { n: [5, 13], r: [0.13, 0.26], a: [0.85, 1], fine: 0.3, soft: 0.15 },
  },
  // a film that never leaves by itself. The first stroke only takes half of it
  dust: {
    keep: [0.06, 0.6], smear: [0, 0], heap: 0,
    melt: [0, 0], drain: [1, 0], creep: [0, 0], lift: 0, blow: [0, 0, 1],
    full: 0.9, veil: 0.07, splash: { n: [3, 7], r: [0.17, 0.3], a: [0.12, 0.3], fine: 0, soft: 1 },
  },
  // paint, more or less. The first stroke spreads it over everything the blade can reach
  gulls: {
    keep: [0.25, 0.8], smear: [0.2, 0.9], heap: 0.2,
    melt: [0, 0], drain: [1, 0], creep: [0.35, 0.78], lift: 0, blow: [0, 0, 1],
    full: 1, veil: 0, splash: { n: [2, 7], r: [0.008, 0.02], a: [0.35, 0.6], fine: 0, soft: 0 },        // only a little wet sand from the road
    drop: { n: [2, 3], r: [0.115, 0.17] },
  },
  // never clean for long. A puddle is a sheet of water: blind for a second, then it runs off
  rain: {
    keep: [0.03, 0.1], smear: [0, 0], heap: 0,
    melt: [0, 0], drain: [0.43, 2.6], creep: [0.06, 0], lift: 0.25, blow: [0, 0, 1],
    full: 0.92, veil: 0.3, splash: { n: [6, 12], r: [0.2, 0.3], a: [0.85, 1], fine: 0, soft: 0.4 },
  },
  // leaves and straw on a film of yellow dust. Speed takes some of the leaves, the blades sweep the rest into a heap
  husks: {
    keep: [0.12, 0.34], smear: [0, 0], heap: 0.9,
    melt: [0, 0], drain: [1, 0], creep: [0.05, 0], lift: 0, blow: [13, 0.07, 0.17],
    full: 0.92, veil: 0.06, splash: { n: [4, 12], r: [0.035, 0.09], a: [0.8, 1], fine: 0.35, soft: 0 },
  },
};

const mix = (/** @type {[number, number]} */ [a, b], k) => a + (b - a) * k;
/** What a stroke leaves of x: thick layers clog the rubber. */
export const kept = (/** @type {GlassRules} */ rules, x) => { const y = x * mix(rules.keep, x * x); return y < 0.03 ? 0 : y; };
/** What rubber that carries c paints onto the glass behind it. */
export const smeared = (/** @type {GlassRules} */ rules, c) => { const y = c * mix(rules.smear, c); return y < 0.03 ? 0 : y; };

/**
 * One splash as a handful of blobs, thrown up by the front wheels. At most 16, none larger than 0.3, or they do not fit through src/net/wire.js.
 * @param {GlassRules} rules @param {any} rng @param {number} amount 0..1 @param {number} from @param {number} to across the glass, 0..1
 * @returns {import('../types').Splat[]}
 */
export function thrown({ splash }, rng, amount, from, to) {
  const out = [];
  for (let i = 0, n = Math.min(16, Math.round(mix(splash.n, amount))); i < n; i++) {
    const fine = rng.chance(splash.fine);
    out.push({
      u: clamp01(rng.range(from, to)), v: clamp01(rng.range(0.05, 0.98)),
      r: Math.min(0.3, rng.range(...splash.r) * (0.6 + 0.45 * amount)) * (fine ? 0.35 : 1), a: rng.range(...splash.a), seed: rng.int(65536),
    });
  }
  return out;
}
/** A few big ones from above, the first of them right in front of one of you. @param {GlassRules} rules @param {any} rng @param {number} amount 0..1 @returns {import('../types').Splat[]} */
export function dropped({ drop }, rng, amount) {
  const out = [], first = rng.chance(0.6) ? 0.26 : 0.72;
  for (let i = 0, n = Math.round(mix(drop.n, amount)); i < n; i++) {
    const u = i ? rng.range(0.1, 0.9) : first + rng.range(-0.05, 0.05), v = i ? rng.range(0.35, 0.85) : rng.range(0.42, 0.62);
    out.push({ u, v, r: rng.range(...drop.r) * (0.8 + 0.2 * amount) * (i ? 0.75 : 1), a: 1, seed: rng.int(65536) });
    for (let k = 0; k < 3; k++) out.push({ u: clamp01(u + rng.range(-0.16, 0.16)), v: clamp01(v + rng.range(-0.35, 0.3)), r: rng.range(0.012, 0.03), a: 0.9, seed: rng.int(65536) });
  }
  return out;
}

/** How much of a blob is over a spot `d` away from its middle, 0..1. @param {GlassRules} rules */
export const under = ({ splash: { soft } }, r, d) => 1 - smoothstep(r * 0.6 * (1 - soft), r * (1.15 + 0.35 * soft), d);

/**
 * What everything on the glass does by itself in dt seconds (about a tenth). Returns whether anything did.
 * @param {GlassRules} rules @param {Float32Array} grid @param {number} dt @param {number} speed of the car, m/s @param {any} rng
 */
export function left(rules, grid, dt, speed, rng) {
  const { melt, drain, creep, lift, blow } = rules, wind = Math.abs(speed) / 25;
  const gust = blow[1] * clamp01((Math.abs(speed) - blow[0]) / (25 - blow[0])) ** 2 * dt, runOff = 1 - Math.exp(-drain[1] * dt), slide = (creep[0] - lift * wind) * dt;
  let changed = false;
  for (let j = 0; j < NV; j++) {
    const thaw = mix(melt, (j + 0.5) / NV) * dt;
    for (let i = 0; i < NU; i++) {
      const g = j * NU + i, was = grid[g];
      if (was === 0) continue;
      let x = was * (1 - thaw);
      if (x > drain[0]) x -= (x - drain[0]) * runOff;
      if (gust && x > blow[2]) x -= (x - blow[2]) * Math.min(1, gust * rng.range(0, 2));
      grid[g] = x < 5e-4 ? 0 : x;                // less than a tenth of a second of the thinnest snowfall, or none would ever settle
      changed ||= grid[g] !== was;
    }
  }
  if (slide === 0) return changed;
  // Downhill row by row from the bottom, uphill from the top, so that nothing travels two rows at once.
  const down = slide > 0, step = Math.abs(slide);
  // The first row goes over the edge. A run of paint has dried before it gets there.
  for (let i = 0, g = down ? 0 : NU * (NV - 1); !creep[1] && i < NU; i++, g++) if (grid[g] > 0) { grid[g] *= 1 - step; changed = true; }
  for (let n = 1; n < NV; n++) {
    const j = down ? n : NV - 1 - n, to = down ? -NU : NU;
    for (let i = 0; i < NU; i++) {                        // a thin run of paint dries where it is
      const g = j * NU + i, x = grid[g], y = grid[g + to];
      if (x === 0) continue;
      const goes = creep[1] ? (x > 0.4 ? Math.max(0, x * creep[1] - y) * step : 0) : x * (1 - y) * step;
      if (goes < (creep[1] ? 1e-3 : 1e-4)) continue;
      grid[g + to] = y + goes; if (!creep[1]) grid[g] = x - goes;
      changed = true;
    }
  }
  return changed;
}

/** Did a splash come up from under the wheels? If not, it fell out of the sky: a gull, a branch full of snow. @param {import('../types').Run} run */
export function fromTheRoad({ car, stage }) {
  const { dirty } = stage.place;
  return car.wheels.slice(0, 2).some((w) => w.contact && (w.surface === 'mud' || !!dirty?.[w.surface]));
}
