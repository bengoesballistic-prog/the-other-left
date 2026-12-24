// KERNEL PANIC: square corners between walls of corn. Every one of them looks like the one before.
import { S, L, R } from './pieces.js';
import corn from '../places/corn.js';

const C = 44;                               // m, the farmer's grid

/** What a corner of radius r with e metres of easing at both ends needs: how far before the crossing it begins, and how much the easing pushes it inwards. */
function corner(r, e) {
  const q = e / (2 * r), x = e - (e * q * q) / 10, y = (e * q) / 3, shift = y - r * (1 - Math.cos(q));
  return { from: x - r * Math.sin(q) + r + shift, shift };
}

/**
 * From crossing to crossing on the grid, so that the wrong tracks can lie on the same lines as the right one.
 * [x, y, radius, what is special about the straight before it]. x and y in squares, east and north. A radius of 0: the road ends there.
 * With `u` the corner goes on for 180 degrees and comes back u squares further along.
 */
function lay(/** @type {[number, number, number, any?][]} */ crossings) {
  const route = [];
  let x = 0, y = 0, dx = 0, dy = 1, used = 0;
  crossings.forEach(([tx, ty, r, more = {}], i) => {
    const { u = 0, bend = {}, ...rest } = more, next = crossings[i + 1];
    if (u) { const half = (u * C) / 2; r = half; for (let k = 0; k < 4; k++) r = half - corner(r, 5).shift; }
    const ease = r > 20 ? 8 : 5, need = r ? corner(r, ease).from : 0;
    route.push(S(Math.hypot(tx - x, ty - y) * C - used - need, rest));
    dx = Math.sign(tx - x); dy = Math.sign(ty - y); x = tx; y = ty; used = need;
    if (!next) return;
    if (u) { route.push(L(180, r, { ease, ...bend })); x += dy ? -dy * u : 0; y += dx * u; return; }
    const left = dx * Math.sign(next[1] - y) - dy * Math.sign(next[0] - x) > 0;
    route.push((left ? L : R)(90, r, { ease, ...bend }));
  });
  return route;
}

/** @type {import('../../types').StageDef} */
export default {
  id: 'corn',
  name: 'KERNEL PANIC',
  place: corn,
  about: 'Left, right, left, corn. No landmarks. Only corn.',
  seed: 75,
  width: 4.4, runUp: 30, runOff: 70,
  route: lay([
    [0, 2, 12],
    [2, 2, 28],
    [2, 4, 11],
    [1, 4, 11],
    [1, 6, 16],
    [5, 6, 30, { part: 'combine', mud: [0.53, 0.2, 46, 5], drop: [0.36, 0.5] }],
    [5, 4, 11, { u: 0.5, bend: { part: 'barn' } }],
    [5.5, 5, 14],
    [7, 5, 11],
    [7, 3, 11, { mud: [0.45, 0.6, 15, 3.4] }],
    [6, 3, 11],
    [6, 1, 30],
    [3, 1, 12, { crest: [0.4, 2.3, 42], part: 'hump' }],
    [3, -1, 20],
    [4, -1, 11],
    [4, -2, 28],
    [6.3, -2, 0],
  ]),
};
