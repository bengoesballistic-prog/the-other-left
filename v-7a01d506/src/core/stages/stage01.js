// PINE BOX. How a route is written is in pieces.js.
//
// Design intent: every fast bit ends in something you cannot see from where you need to brake for it.

import { S, L, R } from './pieces.js';
import forest from '../places/forest.js';

/** @type {import('../../types').StageDef} */
export default {
  id: 'stage01',
  name: 'PINE BOX',
  place: forest,
  about: 'Gravel, old spruces. The trees start where the road stops.',
  seed: 20,
  width: 4.7,
  runUp: 34,     // road behind the start line
  runOff: 95,    // road after the finish line
  route: [
    // out of the village, warm up: a bend you can take flat, then one you cannot
    S(54),
    L(28, 104),
    S(24),
    R(46, 40),
    S(46, { crest: [0.55, 0.8, 26] }),
    // the first proper left: this is where the door goes
    L(98, 23),
    S(26),
    R(44, 46),
    L(58, 34),
    // first fast bit: a harmless bend, mud, and a hard right hiding behind
    S(26),
    R(22, 112),
    S(58, { mud: [0.55, 0, 13, 5.4] }),
    R(66, 24),
    S(34),
    L(172, 12.5, { ease: 9 }),
    S(58, { crest: [0.6, 1.0, 26] }),
    R(62, 42),
    // blind crest straight into a left
    S(30, { crest: [0.75, 1.15, 26] }),
    L(52, 38),
    S(84, { mud: [0.35, 0.9, 10, 3.0] }),
    R(116, 25, { tight: 18 }),
    S(22, { mud: [0.6, 0, 11, 5.2] }),
    // the esses
    L(64, 32),
    R(66, 32),
    L(48, 38),
    // flat out through the clearing, big jump, then the hardest left on the stage
    S(30),
    L(20, 118),
    S(78, { crest: [0.42, 1.35, 30] }),
    L(84, 19),
    S(30),
    R(168, 13, { ease: 9 }),
    S(48, { mud: [0.55, 0, 13, 5.4] }),
    L(68, 30),
    S(12),
    R(32, 104),
    S(76, { crest: [0.36, 0.8, 28] }),
    L(128, 31, { tight: 20 }),
    S(40, { mud: [0.5, -0.8, 9, 3.0] }),
    R(50, 46),
    L(44, 46),
    // home straight, which is not
    S(52, { crest: [0.6, 0.8, 28] }),
    R(20, 118),
    S(34),
  ],
};
