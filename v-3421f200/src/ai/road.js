// Reading the road: helpers shared by both AI crew members.
import { clamp, smoothstep, wrapAngle } from '../core/math.js';

const G = 9.81;

/** How much the road holds at s, 1 = dry gravel. @param {import('../types').Stage} stage @param {number} s */
export const gripAt = (stage, s) => stage.grip[clamp(Math.round(s / stage.ds), 0, stage.n - 1)];
/** ... and round a corner. @param {import('../types').Stage} stage @param {import('../types').Corner} c */
export const gripIn = (stage, c) => gripAt(stage, c.sApex);

/** Was that a tree? Nobody says "you found a tree" about a wall, a rock or a snowman. @param {import('../types').Place} place @param {number} thing a kind of `trees`, -1 a wall */
export const aTree = (place, thing) => thing >= 0 && thing !== 255 && !(place.rocks ?? [4]).includes(thing) && !place.things?.includes(thing);

/**
 * How hard a bend is, the way the map grades them: 0 not worth a word, 1 soft, 2 a proper corner, 3 HARD, 4 a U-turn.
 * @param {number} r m, where it is tightest @param {number} angle rad, how far round @param {number} [grip] of the road. 1 = what it looks like on the map, whatever is under the wheels
 */
export const gradeOf = (r, angle, grip = 1) => (angle > 2.2 && r < 16 ? 4 : r * grip < 27 && angle > 0.96 ? 3 : (r * grip < 48 && angle > 0.5) || (r * grip < 85 && angle > 0.7) ? 2 : angle > 0.2 ? 1 : 0);

/** Speed (m/s) a tidy driver carries round radius r. `dare` about 0.5 careful, 0.62 brisk, 0.7 on the edge. `grip`: what the road gives, 1 = dry gravel. */
export const cornerSpeed = (r, dare = 0.6, grip = 1) => Math.min(42, Math.sqrt(dare * grip * G * Math.max(4, r)));

/** Metres needed to slow from v0 to v1. 5.2 m/s² is gravel: times the grip for anything else. */
export const brakeDistance = (v0, v1, decel = 5.2) => Math.max(0, (v0 * v0 - v1 * v1) / (2 * decel));

/** How far through the mud on the driver's half you can see, 0 (nothing) .. 1 (clean). */
export const glassClarity = (cabin, who = 'driver') => 1 - smoothstep(0.22, 0.6, who === 'driver' ? cabin.mud.driverCover : cabin.mud.navCover);

/** Metres of road a person in that seat can actually see from here. */
export function visibleRoad(run, who = 'driver') {
  const { stage } = run;
  const i = clamp(Math.round(run.s / stage.ds), 0, stage.n - 1);
  const clear = glassClarity(run.cabin, who);
  return Math.min(stage.sight[i], 7 + 150 * clear * clear);
}

const STRAIGHT = 1 / 150;       // 1/m, anything less is not a bend

/**
 * A track that leaves the road and looks just like it. s: where, way: which way it goes, against the road before it (rad, + = left)
 * @typedef {{ s: number, way: number }} Fork
 */
/** Every track the country has. They stand there for anybody to see, and the driver only thinks of one when he is looking at it. @param {import('../types').Stage} stage @returns {Fork[]} */
export function forksOf(stage) {
  const forks = [], p = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  for (const { line, points } of stage.map) {
    if (line !== 'track' || !points || points.length < 2) continue;
    const [[x, z], [x1, z1]] = points, long = Math.hypot(x1 - x, z1 - z), yaw = Math.atan2(x - x1, z - z1);
    // the last bit of it that is still on the road
    let mouth = -1;
    for (let d = 0; d < Math.min(long, 30); d++) if (stage.locate(x - Math.sin(yaw) * d, z - Math.cos(yaw) * d, null, p).edge < 0) mouth = p.s;
    if (mouth < 0) continue;
    // on a bend the road before it is what counts
    let before = Math.round(mouth);
    while (before > 0 && Math.abs(stage.curv[before]) > STRAIGHT) before--;
    forks.push({ s: mouth, way: wrapAngle(yaw - stage.yaw[before]) });
  }
  return forks;
}

/** The next corners whose bend starts after s (or is still going on). */
export function cornersAhead(stage, s, count = 4) {
  const out = [];
  for (const c of stage.corners) if (c.s1 > s) { out.push(c); if (out.length >= count) break; }
  return out;
}

/**
 * Metres before c.s0 at which a car doing `v` has to be braking to make the corner.
 * @param {import('../types').Corner} c @param {number} v @param {number} [dare] see cornerSpeed @param {number} [grip] of the road
 */
export const brakingPoint = (c, v, dare = 0.6, grip = 1) => brakeDistance(v, cornerSpeed(c.minR, dare, grip), 5.2 * grip);
