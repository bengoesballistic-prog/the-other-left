// DUST TO DUST: the longest and the widest. Flat out for ages, a river without water, a crack in the rock, a mountain with a flat top, and off it.
import { S, L, R } from './pieces.js';
import desert from '../places/desert.js';

const slot = { part: 'canyon', wide: 6 };
/** a dune has crept up to the inside of these bends: nobody sees the way out */
const dune = { part: 'dune' };

/** @type {import('../../types').StageDef} */
export default {
  id: 'desert',
  name: 'DUST TO DUST',
  place: desert,
  about: 'Sand, rock and air. Quite a lot of air.',
  seed: 44,
  width: 7.8, runUp: 40, runOff: 170,
  route: [
    // the telegraph road: flat out, two jumps, and a hard right behind the second one
    S(240, { climb: 0, crest: [0.72, 1.35, 46] }), L(24, 140, { climb: -2 }), S(150, { climb: 4, drop: [0.45, 0.8] }), R(44, 100, { climb: -3 }),
    S(195, { climb: 2, crest: [0.42, 1.8, 46] }), R(76, 29, dune), S(85, { climb: -3 }), L(70, 72, dune), S(115, { climb: 3, crest: [0.5, 1.3, 42] }),
    // down into the river, through its sand, out of it
    S(70, { climb: -8 }), S(66, { part: 'wash', mud: [0.5, 0, 42, 11] }), S(65, { climb: 8 }), R(62, 64, { ...dune, climb: 2 }), S(150, { climb: -2, crest: [0.33, 1.4, 42] }),
    // the slot
    S(60, slot), L(58, 32, slot), R(80, 30, slot), S(34, slot), L(94, 28, slot), R(54, 40, slot), S(58, slot), R(62, 32, slot), L(44, 60, slot), S(60, slot),
    // up the mesa
    S(70, { climb: 5 }), L(170, 15, { climb: 5 }), S(80, { climb: 9 }), R(170, 15, { climb: 5 }), S(110, { climb: 9 }),
    // along its rim
    { ...L(34, 170), part: 'rim' }, S(140, { part: 'rim', crest: [0.5, 1.4, 42], drop: [0.95, 0.7] }), R(56, 66, { part: 'rim' }), S(105, { part: 'rim' }),
    // and off it
    S(85, { climb: -16, part: 'leap', crest: [0.23, 3.2, 60] }), S(150, { climb: -17, part: 'leap' }), S(30),
    R(58, 84, { climb: 2 }), S(190, { climb: -3, crest: [0.4, 1.7, 46], drop: [0.8, 1] }), L(66, 52, { ...dune, climb: 2 }), S(130),
  ],
};
