// Where the wipers are. The cockpit draws the arms with this and the windscreen clears the mud with it,
// so the clean glass always starts exactly at the rubber.
import { CABIN, WIPERS } from '../../core/layout.js';

const DY = CABIN.screenTopY - CABIN.screenBaseY, DZ = CABIN.screenTopZ - CABIN.screenBaseZ;
/** Length of the glass measured up its slope, m. */
export const GLASS_L = Math.hypot(DY, DZ);
export const GLASS_W0 = CABIN.screenHalfBase, GLASS_W1 = CABIN.screenHalfTop, GLASS_BOW = 0.07;
/** Rubber runs from this far out along the arm to the full length. */
export const BLADE_FROM = 0.115;
/** Pivots in glass metres: x across from the middle, y up the slope from the dash edge. */
export const PIVOTS = WIPERS.map((w) => ({ x: (w.u * 2 - 1) * (GLASS_W0 + (GLASS_W1 - GLASS_W0) * w.v), y: w.v * GLASS_L, r: w.length }));

const UP = [0, DY / GLASS_L, DZ / GLASS_L];                       // up the slope
/** Outward normal of the flat glass. */
export const GLASS_N = [0, DZ / GLASS_L, -DY / GLASS_L];

/** Glass metres (x across, y up the slope) plus a height above the outside surface, to the body frame. */
export function glassPoint(x, y, h = 0, out = [0, 0, 0]) {
  const v = y / GLASS_L, c = x / (GLASS_W0 + (GLASS_W1 - GLASS_W0) * v), dz = GLASS_BOW * c * c;
  // the glass bends back toward the pillars, so its normal leans outward there
  const nx = (2 * GLASS_BOW * c) / (GLASS_W0 + (GLASS_W1 - GLASS_W0) * v) * 0.61, l = Math.hypot(nx, 1);
  out[0] = x + (nx / l) * h; out[1] = CABIN.screenBaseY + UP[1] * y + (GLASS_N[1] / l) * h; out[2] = CABIN.screenBaseZ + UP[2] * y + dz + (GLASS_N[2] / l) * h;
  return out;
}
/** Point on wiper i at angle a: r out along the blade, w across it (+ = toward the top at park), h above the glass. */
export function wiperPoint(i, a, r, w, h, out) {
  const p = PIVOTS[i], c = Math.cos(a), s = Math.sin(a);
  return glassPoint(p.x + c * r - s * w, p.y + s * r + c * w, h, out);
}
