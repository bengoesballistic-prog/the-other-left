// How much of the car and the country is in the picture. Only numbers, no three.js: the tests use it to look out of both seats.
import { DEG, smoothstep } from '../core/math.js';

/** Windows that are less wide than this get a taller picture, so that both door mirrors and the tablet still fit side to side. */
const SQUARISH = 1.66, TALLEST = 88;
/**
 * The slider is about looking at the road. Whoever puts his nose in the map does not need all of the car: between these two angles below
 * the horizon (rad) the picture closes in, by this share of everything above so many degrees.
 */
const DOWN = [0.18, 0.4], SHARE = 0.6, ENOUGH = 64;

/**
 * Up and down, degrees.
 * @param {number} asked what the slider says @param {number} aspect width / height of the window @param {number} [down] rad below the horizon, for somebody with a map in his lap
 */
export function fieldOfView(asked, aspect, down = 0) {
  const v = asked - Math.max(0, asked - ENOUGH) * SHARE * smoothstep(DOWN[0], DOWN[1], down);
  if (aspect >= SQUARISH) return v;
  return Math.min(TALLEST, (2 * Math.atan(Math.tan((v * DEG) / 2) * Math.min(1.6, SQUARISH / Math.max(0.5, aspect)))) / DEG);
}

/** m/s: nothing smears below the first, and nothing more above the second */
const FROM = 50 / 3.6, FULL = 130 / 3.6;
/** How much of what flies past smears at this speed (blur.js), 0..1. @param {number} speed m/s */
export const smearAt = (speed) => smoothstep(FROM, FULL, speed);

/**
 * For whoever leaves out by direction what need not be drawn: the cosine of how far beside the middle of its picture a camera sees, looked
 * at from above. `spare` (rad) is for things that are wide themselves, and for heads that turn a little before anybody looks again.
 * @param {any} camera @param {number} spare
 */
export const edgeOf = (camera, spare) => Math.cos(Math.min(Math.PI / 2, Math.atan(1 / camera.projectionMatrix.elements[0]) + spare));
