// DEAD OF NIGHT: narrow and crooked, in the dark, in the rain. Hardly ever two seconds without a corner,
// so whoever lets go of the map to wipe gives something up every single time.
import { S, L, R } from './pieces.js';
import night from '../places/night.js';

const walled = { part: 'walled' }, hollow = { part: 'hollow' };
const water = (/** @type {number} */ where, len = 12) => ({ mud: /** @type {[number, number, number, number]} */ ([where, 0, len, 5.6]) });

/** @type {import('../../types').StageDef} */
export default {
  id: 'night',
  name: 'DEAD OF NIGHT',
  place: night,
  about: 'Rain, leaves, two candles for headlights. Keep wiping.',
  seed: 63,
  width: 4.5, runUp: 30, runOff: 80,
  route: [
    // away from the pub, past the last lit window
    S(44), L(38, 42), R(60, 26), S(20), L(72, 23), S(30, water(0.55)), R(42, 40), L(58, 28), R(54, 30), S(30, { crest: [0.5, 0.7, 20] }), R(72, 23), S(18), L(36, 42),
    // between the walls, to the gate that is straight ahead, where the road is not
    S(12, walled), L(52, 28, walled), R(62, 25, walled), S(30, { ...walled, ...water(0.5) }), R(30, 54, walled), S(30, walled),
    L(162, 13.5, { ease: 9, part: 'walled' }), S(22, walled), R(36, 52), L(62, 26), R(44, 36),
    // the hollow way: a thousand years of wheels have dug it in
    S(28, { ...hollow, ...water(0.45, 14) }), R(76, 21, hollow), L(56, 28, hollow), S(28, { ...hollow, crest: [0.6, 0.7, 20] }), L(56, 28, hollow), R(96, 22, { tight: 16.5, part: 'hollow' }), S(22, hollow),
    // home, the long way
    L(38, 44), R(48, 31), S(26, water(0.5)), L(74, 25), S(22), R(52, 28), L(34, 46), R(40, 33), S(22), L(54, 28), S(26, water(0.5, 11)), R(46, 38), L(30, 60), S(34),
  ],
};
