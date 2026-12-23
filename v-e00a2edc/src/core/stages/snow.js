// COLD SHOULDER: long, fast and slippery. Everything flows into the next thing, and the banks forgive everything but going in nose first.
import { S, L, R } from './pieces.js';
import snow from '../places/snow.js';

/** @type {import('../../types').StageDef} */
export default {
  id: 'snow',
  name: 'COLD SHOULDER',
  place: snow,
  about: 'Snow and ice. Lean on the banks, not on the brakes.',
  seed: 31,
  width: 6.2, runUp: 40, runOff: 120,
  route: [
    // through the woods, opening up: one long bend hands you to the next
    S(65), L(26, 146), S(25, { climb: 1 }), R(52, 132, { climb: 1 }), L(54, 126, { climb: 2, drop: [0.6, 0.35] }),
    S(60, { climb: 1, crest: [0.55, 0.9, 34] }), R(40, 146, { climb: -1 }), S(65, { climb: -1, mud: [0.5, 0, 14, 8] }), L(82, 41, { climb: -1 }),
    S(78, { climb: 2, crest: [0.6, 1.2, 40] }),
    // the pendulum: right and left and right again, each one asks for the next
    R(60, 112, { climb: -1 }), L(58, 104), R(60, 104, { climb: 1 }), S(84, { climb: 1, crest: [0.42, 1.3, 42], mud: [0.86, 1.2, 12, 6] }),
    // down through the birches to the shore
    L(22, 145, { climb: -2 }), R(56, 118, { climb: -4 }), S(40, { climb: -3 }), R(62, 136, { climb: -4 }), S(30, { climb: -1 }),
    // the lake: black ice between spruce twigs, and nothing to lean on
    S(118, { part: 'lake', climb: 0 }), R(24, 146, { part: 'lake' }), S(65, { part: 'lake', mud: [0.5, -0.6, 15, 8] }), L(42, 142, { part: 'lake' }), S(88, { part: 'lake' }),
    // round the only corner that wants to be left alone, and up the other side
    S(25, { climb: 1 }), L(162, 14.5, { climb: 3, part: 'turn' }), S(50, { climb: 5 }), R(50, 140, { climb: 4 }), S(75, { climb: 2, crest: [0.5, 1.1, 40] }),
    L(30, 146, { climb: 1 }), S(40, { mud: [0.5, 0, 14, 8] }), R(66, 96, { climb: 1 }), S(40, { climb: 1, drop: [0.5, 0.35] }), L(56, 125, { climb: 1 }), S(72, { climb: -1, crest: [0.45, 1.4, 42] }),
    R(62, 41, { climb: -1 }), L(28, 145, { climb: 1 }), S(66),
  ],
};
