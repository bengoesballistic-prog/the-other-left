// What the hands can do. Every grip is a list of joint angles (see hand.js) plus a "hold": the frame, inside the
// hand, of the thing being held. To put a hand on an object you line the hold up with the object.
//
// The four fingers are closed here by walking each joint shut until it touches. The thumb angles were found once,
// offline, by a small search for "pad on the object, nothing passing through anything", and are written in as numbers.
import * as THREE from '../../../vendor/three.module.js';
import { FINGERS, POSE_SIZE, THUMB_AT, frame, poseHand, restPose, fingerBone, HAND_BONES } from './hand.js';

const D = Math.PI / 180;

/** @typedef {{ pose: Float32Array, hold: THREE.Matrix4 }} Grip */

/**
 * @param {number[][]} fingers  little .. index: [spread, knuckle, middle joint, end joint] in degrees
 * @param {number[]} thumb      [swing out, drop, roll, knuckle, joint] in degrees
 */
function angles(fingers, thumb) {
  const p = new Float32Array(POSE_SIZE);
  fingers.forEach((f, i) => f.forEach((a, k) => { p[i * 4 + k] = a * D; }));
  thumb.forEach((a, k) => { p[THUMB_AT + k] = a * D; });
  return p;
}

const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
const work = Array.from({ length: HAND_BONES }, () => new THREE.Matrix4());

/** Closest a finger bone comes to a point or, with `dir`, to a line through it. */
function gap(m, length, point, dir) {
  _a.setFromMatrixPosition(m); _d.setFromMatrixColumn(m, 2).negate();
  let best = 9;
  for (let i = 0; i <= 6; i++) {
    _p.copy(_a).addScaledVector(_d, (length * i) / 6).sub(point);
    best = Math.min(best, Math.sqrt(Math.max(0, _p.lengthSq() - (dir ? _p.dot(dir) ** 2 : 0))));
  }
  return best;
}

/**
 * Close the four fingers round something until they touch it, the way fingers do: first the knuckles, then the
 * middle joints, then the tips.
 * @param {THREE.Vector3} point @param {THREE.Vector3 | null} dir unit, or null for a ball @param {number} radius
 */
function wrapFingers(pose, point, dir, radius, { squeeze = 0.0012, first = 78, middle = 105, last = 62, startAt = 8, only = [0, 1, 2, 3] } = {}) {
  for (const f of only) {
    const F = FINGERS[f], a = f * 4;
    pose[a + 1] = startAt * D; pose[a + 2] = 6 * D; pose[a + 3] = 4 * D;
    const close = (slot, bone, length, r, max) => {
      const start = pose[a + slot];
      for (let deg = 0; start + deg * D < max * D; deg += 1.5) {
        pose[a + slot] = start + deg * D;
        poseHand(pose, work);
        if (gap(work[fingerBone(f, bone)], length, point, dir) < radius + r - squeeze) break;
      }
    };
    close(1, 1, F.len[0], (F.r[0] + F.r[1]) / 2, first);
    close(2, 3, F.len[1], (F.r[1] + F.r[2]) / 2, middle);
    close(3, 5, F.len[2] - F.r[3], (F.r[2] + F.r[3]) / 2, last);
  }
  return pose;
}

/**
 * A bar gripped across the palm. `slant` turns it toward the way a hammer sits in a fist.
 * The hold's +X runs along the bar toward the thumb, +Y points out of the back of the hand.
 */
function barGrip(radius, slant, thumb, spread = [4, 1, 0, -2], opts = {}) {
  const point = new THREE.Vector3(0, -(0.0150 + radius), opts.z ?? -0.0760);
  const dir = new THREE.Vector3(-Math.cos(slant * D), 0, -Math.sin(slant * D)), up = new THREE.Vector3(0, 1, 0);
  const pose = wrapFingers(angles(spread.map((s) => [s, 0, 0, 0]), thumb), point, dir, radius, opts);
  return { pose, hold: new THREE.Matrix4().makeBasis(dir, up, _b.crossVectors(dir, up)).setPosition(point) };
}

/** A knob under the palm, like a gear lever. The hold's -Z is where the fingers point, +Y the back of the hand. */
function ballGrip(radius, thumb) {
  const point = new THREE.Vector3(-0.004, -(0.0145 + radius), -0.0740);
  const pose = wrapFingers(angles([[2, 0, 0, 0], [1, 0, 0, 0], [0, 0, 0, 0], [-2, 0, 0, 0]], thumb), point, null, radius, { first: 62, middle: 84, last: 46 });
  return { pose, hold: new THREE.Matrix4().setPosition(point) };
}

/** Angle of the knuckles that lays the finger pads flat against a sheet `depth` below the hand. */
function layOn(pose, depth) {
  for (let f = 0; f < 4; f++) {
    const F = FINGERS[f], a = f * 4;
    for (let deg = -25; deg < 40; deg += 0.5) {
      pose[a + 1] = deg * D; poseHand(pose, work);
      let low = 9;
      for (const [b, l, r] of [[1, F.len[0], F.r[1]], [3, F.len[1], F.r[2]], [5, F.len[2] - F.r[3], F.r[3]]]) { _p.set(0, 0, -l).applyMatrix4(work[fingerBone(f, b)]); low = Math.min(low, _p.y - r); }
      if (low < -depth) break;
    }
  }
  return pose;
}

/** how far the edge of a held sheet lies under the hand, and how its up runs across the palm */
export const PLATE = { depth: 0.0172, up: 52 * D, edge: [-0.0335, -0.0620] };

function plateGrip(thickness, thumb) {
  const c = Math.cos(PLATE.up), s = Math.sin(PLATE.up);
  const pose = layOn(angles([[9, 0, 20, 12], [4, 0, 19, 12], [0, 0, 18, 12], [-5, 0, 18, 12]], thumb), PLATE.depth);
  // the sheet's own axes: +X outward past its edge, +Y up along the edge, +Z out of its front
  const hold = new THREE.Matrix4().makeBasis(new THREE.Vector3(-s, 0, c), new THREE.Vector3(-c, 0, -s), new THREE.Vector3(0, -1, 0))
    .setPosition(PLATE.edge[0], -(PLATE.depth + thickness / 2), PLATE.edge[1]);
  return { pose, hold };
}

const at = (x, y, z, dir = [0, 0, -1], up = [0, 1, 0]) => frame(new THREE.Matrix4(), [x, y, z], dir, up);

/** middle of the knob a claw grip closes on, made for a grip 52 mm across */
const KNOB_AT = [-0.0160, -0.0560, -0.1200], KNOB_AXIS = [0.10, -0.909, -0.405];

/** @type {Record<string, Grip>} */
export const GRIPS = {
  /** round a wheel rim, thumb lying along the near side of it */
  rim: barGrip(0.0154, 20, [30, 16, 49, 39, 13]),
  /** the same with the fingers eased off, for letting the rim run through */
  rimLoose: barGrip(0.0225, 20, [26, 26, 60, 37, -3], [5, 1, 0, -3], { squeeze: -0.004 }),
  /** round a thin bar, thumb closed over the fingers */
  bar: barGrip(0.0160, 24, [-5, 44, 48, 45, 36]),
  /** round a roll cage tube with its foam on */
  tube: barGrip(0.0290, 14, [-23, 57, 52, 24, 34]),
  /** over a gear knob */
  ball: ballGrip(0.0235, [19, 20, 25, 44, 48]),
  /** a tablet by its edge: fingers flat behind, thumb over the front. For the hold see plateGrip. */
  plate: plateGrip(0.016, [7, 25, 56, 51, 56]),
  /** a fat dash knob between the finger ends, like the lid of a jar. The hold's -Z runs into the panel. */
  knob: { pose: angles([[-14, 7, 72, 22], [-4, 4, 66, 38], [-3, 2, 66, 36], [-3, 10, 50, 30]], [-7, 39, 57, 46, 20]), hold: at(KNOB_AT[0], KNOB_AT[1], KNOB_AT[2], KNOB_AXIS) },
  rest: { pose: restPose(), hold: at(0, -0.02, -0.07) },
  open: { pose: angles([[7, 20, 28, 16], [3, 17, 24, 14], [0, 14, 20, 12], [-5, 10, 16, 10]], [2, 4, 0, 8, 10]), hold: at(0, -0.0170, -0.070) },
  flat: { pose: angles([[13, 2, 7, 5], [6, 0, 6, 4], [-1, -1, 6, 4], [-8, -1, 6, 4]], [14, -8, 0, 2, 4]), hold: at(0, -0.0170, -0.070) },
  fist: { pose: angles([[0, 82, 98, 62], [0, 80, 100, 62], [0, 78, 100, 62], [0, 74, 98, 60]], [-12, 46, 58, 49, 57]), hold: at(0, -0.02, -0.07) },
  point: { pose: angles([[2, 78, 96, 60], [0, 76, 98, 60], [0, 70, 96, 58], [-1, 2, 6, 4]], [-22, 41, 56, 29, 56]), hold: at(0, 0, -0.18) },
  limp: { pose: angles([[3, 34, 38, 22], [1, 30, 34, 20], [0, 26, 30, 18], [-3, 20, 26, 14]], [-6, 14, 6, 14, 16]), hold: at(0, -0.02, -0.07) },
  // counting down with fingers, the way co-drivers do on the line
  three: { pose: angles([[0, 82, 98, 62], [4, 4, 6, 4], [0, 2, 6, 4], [-6, 2, 6, 4]], [-10, 44, 50, 40, 50]), hold: at(0, -0.02, -0.07) },
  two: { pose: angles([[0, 82, 98, 62], [0, 80, 100, 62], [3, 2, 6, 4], [-8, 2, 6, 4]], [-14, 48, 56, 44, 52]), hold: at(0, -0.02, -0.07) },
  one: { pose: angles([[0, 82, 98, 62], [0, 80, 100, 62], [0, 76, 98, 60], [-1, 2, 6, 4]], [-18, 46, 56, 34, 56]), hold: at(0, -0.02, -0.07) },
  thumbUp: { pose: angles([[0, 80, 98, 62], [0, 78, 100, 62], [0, 76, 100, 62], [0, 72, 98, 60]], [34, -14, 0, -6, -8]), hold: at(0, -0.02, -0.07) },
};
