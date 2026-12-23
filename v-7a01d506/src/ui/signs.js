// Everything that gets painted by hand. Positions are in the sign's own units, tuned by eye, and so are the
// seeds: try others with paintSign({ ...TITLE, seed: 9 }, 600).
import { TAR } from './paint.js';

/** @typedef {import('./paint.js').Sign} Sign */

/** Flecks get no undercoat: at that size there would be more undercoat than paint. */
const flecks = (n) => ({ spatter: n, under: null, dry: 0.2 });

/** The game's title. Somebody painted the arrow the wrong way first. @type {Sign} */
export const TITLE = {
  w: 1000, h: 710, seed: 4,
  layers: [
    flecks(16),
    {
      strokes: [
        { pts: [[905, 568], [600, 610], [300, 637], [70, 641]], width: 30, dry: 0.45 },
        { pts: [[178, 582], [110, 615], [58, 643]], width: 26, dry: 0.3 },
        { pts: [[58, 641], [108, 661], [170, 677]], width: 26, dry: 0.4 },
        { pts: [[842, 526], [880, 551], [925, 566]], width: 22, dry: 0.3 },
        { pts: [[925, 564], [890, 596], [862, 618]], width: 22, dry: 0.4 },
      ],
      drips: 2, dripLength: 34,
    },
    { words: [{ text: 'LEFT!', x: 26, y: 554, size: 328, rot: -0.075, wild: 0.8 }], drips: 5, dripLength: 62 },
    { words: [{ text: 'NO!', x: 24, y: 252, size: 236, rot: -0.13, wild: 0.8 }], drips: 2, dripLength: 50 },
    { words: [{ text: 'THE', x: 478, y: 132, size: 96, rot: -0.05, wild: 0.8 }, { text: 'OTHER', x: 470, y: 250, size: 132, rot: -0.055, wild: 0.7 }] },
    {
      paint: TAR, dry: 0.3, underWidth: 2.5, underShift: [2, 3],
      strokes: [
        { pts: [[832, 506], [890, 566], [952, 624]], width: 16, dry: 0.4 },
        { pts: [[950, 514], [888, 568], [828, 628]], width: 16, dry: 0.5 },
      ],
    },
  ],
};

/** One word across the whole screen. w: how wide it is with a hand's breadth on either side. @returns {Sign} */
export const verdict = (text, w, seed) => ({
  w, h: 620, seed,
  layers: [
    flecks(70),
    { words: [{ text, x: 40, y: 450, size: 400, rot: -0.055, wild: 0.8, gap: 0.035 }], drips: 9, dripLength: 100, dry: 0.7, underWidth: 5, underShift: [7, 9] },
  ],
});
/** What the screen says, by kind of wreck. @type {Record<import('../types').WreckKind, Sign>} */
export const VERDICTS = {
  tree: verdict("TREE'D.", 1430, 7),
  roll: verdict("ROOF'D.", 1490, 2),
  lost: verdict('LOST.', 1130, 7),
  fall: verdict('BYE BYE.', 1640, 3),
};
/** The same words for people who cannot see the paint. */
export const VERDICT_WORDS = { tree: "TREE'D.", roll: "ROOF'D.", lost: 'LOST.', fall: 'BYE BYE.' };

/** @returns {Sign} */
const short = (text, w, seed) => ({
  w, h: 480, seed,
  layers: [flecks(12), { words: [{ text, x: 40, y: 380, size: 400, rot: -0.07, wild: 0.6 }], drips: 2, dripLength: 60, underWidth: 5, underShift: [7, 8] }],
});
/** The start count, by number. 0 is GO. @type {Record<number, Sign>} */
export const COUNT = { 3: short('3', 380, 8), 2: short('2', 400, 5), 1: short('1', 340, 8), 0: short('GO!', 860, 6) };

/** Slapped across the timing screen. @type {Sign} */
export const NEW_BEST = {
  w: 900, h: 300, seed: 8,
  layers: [flecks(14), { words: [{ text: 'NEW BEST!', x: 24, y: 224, size: 168, rot: -0.05, wild: 0.7 }], drips: 3, dripLength: 36 }],
};

/** Dried mud, thrown at the corner of the sat-nav. Not lettering, but the same bucket. @type {Sign} */
export const DIRT = {
  w: 600, h: 420, seed: 19,
  layers: [
    { paint: [104, 82, 58], under: null, dry: 0.3, splash: 240 },
    { paint: [78, 59, 40], under: null, dry: 0.3, splash: 150 },
  ],
};
