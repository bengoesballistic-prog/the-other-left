// What happens in the car, squeezed into something small enough to be repeated in every packet until it has arrived.
//
//   crew.tell('event', [at, packEvent(e)]);      // on the driver's computer
//   const e = unpackEvent(data[1]);              // on the other one: a GameEvent, or null if it is not one
//
// The other end is somebody else's computer. Whatever comes from there is taken apart field by field, and one field that
// cannot be right makes the whole thing null. An event that this version does not know is null as well.
import { clamp } from '../core/math.js';

/** @typedef {import('../types').GameEvent} GameEvent */
/** @typedef {[squeeze: (x: any) => any, open: (x: any) => any]} Field open() gives undefined for what cannot be right */

const isWhole = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

/** A number between lo and hi, sent as so many units. @returns {Field} */
const number = (unit, lo, hi) => [
  (x) => Math.round(clamp(+x || 0, lo, hi) / unit),
  (x) => (isWhole(x, Math.round(lo / unit), Math.round(hi / unit)) ? x * unit : undefined),
];
/** @returns {Field} */
const whole = (lo, hi) => [(x) => x, (x) => (isWhole(x, lo, hi) ? x : undefined)];
/** @returns {Field} */
const oneOf = (...names) => [(x) => names.indexOf(x), (x) => (isWhole(x, 0, names.length - 1) ? names[x] : undefined)];
/** @type {Field} */
const flag = [(x) => (x ? 1 : 0), (x) => (isWhole(x, 0, 1) ? x === 1 : undefined)];
/** Goes as it is, so that both computers show the same hundredth. @type {Field} */
const time = [(x) => x, (x) => (typeof x === 'number' && x >= 0 && x < 1e5 ? x : undefined)];
const speed = number(0.01, 0, 200);
/** What was hit: a kind of `trees`, -1 a wall, -2 nobody knows, -3 the sea, -4 stuck. @type {Field} */
const thing = [(x) => (isWhole(x, -4, 255) ? x : -2), (x) => (isWhole(x, -4, 255) ? x : undefined)];

const way = number(0.01, -1, 1);
/** @type {Field} */
const direction = [
  (d) => [way[0](d.x), way[0](d.y), way[0](d.z)],
  (x) => {
    if (!Array.isArray(x) || x.length !== 3) return undefined;
    const [a, b, c] = x.map(way[1]);
    return a === undefined || b === undefined || c === undefined ? undefined : { x: a, y: b, z: c };
  },
];

/** One blob: u, v, r, a, seed. All blobs of a splash go in one flat list. */
const BLOB = /** @type {[string, Field][]} */ ([['u', number(0.001, 0, 1)], ['v', number(0.001, 0, 1)], ['r', number(0.001, 0, 0.3)], ['a', number(0.01, 0, 1)], ['seed', whole(0, 65535)]]);
const MOST_BLOBS = 16;
/** @type {Field} */
const splats = [
  (list) => list.slice(0, MOST_BLOBS).flatMap((s) => BLOB.map(([key, [squeeze]]) => squeeze(s[key]))),
  (x) => {
    if (!Array.isArray(x) || x.length % BLOB.length || x.length > MOST_BLOBS * BLOB.length) return undefined;
    const out = [];
    for (let i = 0; i < x.length; i += BLOB.length) {
      const s = {};
      for (let k = 0; k < BLOB.length; k++) if ((s[BLOB[k][0]] = BLOB[k][1][1](x[i + k])) === undefined) return undefined;
      out.push(s);
    }
    return out;
  },
];

/** Every GameEvent of src/types.d.ts and what it carries, in the order it travels: [type, field, field ...]. */
const EVENTS = /** @type {Record<string, [string, Field][]>} */ ({
  phase: [['phase', oneOf('ready', 'countdown', 'running', 'wrecked', 'finished')]],
  count: [['n', whole(0, 3)]],
  impact: [['speed', speed], ['dir', direction], ['what', oneOf('tree', 'rock', 'ground')], ['thing', thing]],
  wreck: [['kind', oneOf('tree', 'roll', 'lost', 'fall')], ['speed', speed], ['thing', thing]],
  land: [['speed', speed]],
  water: [['speed', speed]],
  splash: [['amount', number(0.01, 0, 1)], ['splats', splats]],
  doorOpen: [], doorShut: [['speed', speed]], doorBang: [['speed', speed]],
  tabletDrop: [['thrown', flag]], tabletGrab: [], tabletHit: [['speed', speed]], tabletLost: [],
  wiperTurn: [],
  gear: [['gear', whole(-1, 5)]],
  offRoad: [['on', flag]],
  finish: [['time', time]],
});

/** @param {GameEvent} e @returns {any} plain JSON, or null for something this version cannot send */
export function packEvent(e) {
  const fields = Object.hasOwn(EVENTS, e.type) ? EVENTS[e.type] : null;
  return fields && [e.type, ...fields.map(([key, [squeeze]]) => squeeze(e[key]))];
}

/** @param {any} x whatever arrived @returns {GameEvent | null} */
export function unpackEvent(x) {
  if (!Array.isArray(x) || typeof x[0] !== 'string' || !Object.hasOwn(EVENTS, x[0])) return null;
  const fields = EVENTS[x[0]], e = { type: x[0] };
  if (x.length !== fields.length + 1) return null;
  for (let i = 0; i < fields.length; i++) {
    const [key, [, open]] = fields[i], value = open(x[i + 1]);
    if (value === undefined) return null;
    e[key] = value;
  }
  return /** @type {GameEvent} */ (e);
}
