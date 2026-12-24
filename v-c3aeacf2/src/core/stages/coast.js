// CLIFFHANGER: the shortest and the steepest. From the lighthouse to the harbour, by way of four U-turns one below the other.
//
// Design intent: the straights are just long enough to be going too fast. Every second one shows you the harbour, the others show you rock.
import { S, L, R } from './pieces.js';
import coast from '../places/coast.js';

/** @type {import('../../types').StageDef} */
export default {
  id: 'coast',
  name: 'CLIFFHANGER',
  place: coast,
  about: 'Good tarmac, great view, no guardrail.',
  seed: 52,
  width: 5, runUp: 30, runOff: 70,
  route: [
    // straight at the sea, then think better of it
    S(48, { climb: -2 }), L(76, 24, { climb: -6 }),
    S(66, { climb: -9, drop: [0.55, 0.7] }), R(22, 64, { climb: -4 }), S(34, { climb: -4 }),
    R(176, 11.5, { climb: -4, ease: 8 }),
    S(38, { climb: -5 }), L(26, 56, { climb: -4 }), S(70, { climb: -9 }),
    L(178, 11, { climb: -4, ease: 8 }),
    S(56, { climb: -8, drop: [0.6, 0.9] }), R(28, 46, { climb: -4 }), S(44, { climb: -6 }),
    R(174, 11.5, { climb: -4, ease: 8 }),
    S(40, { climb: -6 }), L(30, 42, { climb: -4 }), S(62, { climb: -8, drop: [0.5, 1] }),
    L(162, 11.5, { climb: -4, ease: 8 }),
    // the last leg: the surf is right underneath now
    S(70, { climb: -10 }), R(18, 80, { climb: -3 }), S(26, { climb: -3 }),
    // behind the harbour wall, along the water, and home between the houses
    L(78, 26, { climb: -2, part: 'harbour' }), S(92, { climb: -1, part: 'harbour', mud: [0.42, 0.7, 15, 3.6], drop: [0.8, 0.6] }),
    R(76, 21, { climb: 0, part: 'harbour' }), S(62, { climb: 0, part: 'village' }),
  ],
};
