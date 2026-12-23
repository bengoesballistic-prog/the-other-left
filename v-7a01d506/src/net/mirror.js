// The driver's run on the other screen.
//
//   crew.car(pack(run, crew.run, [yaw, pitch]));      // the driver's computer: the whole truth, in about 300 characters
//
//   const mirror = new Mirror(stage);                 // the navigator's computer
//   mirror.reset(options);                            // a new attempt
//   crew.onCar = (p, at) => mirror.take(p, at, performance.now());
//   mirror.event(e, at);                              // something that happened, by letter
//   const events = mirror.update(now, dt);            // every frame. Then use mirror.run like any other run
//   const run = mirror.release();                     // the friend is gone: a RunSim that can be stepped on from here
//
// Three things keep it smooth:
//  - Every packet says for which tick of the simulation it is true. When it was sent and when it got here only decide how
//    far behind the picture has to stay. The picture has a clock of its own, which is bent by a few percent and never jumps.
//  - Between two packets everything runs on a curve through both places at both speeds. With 33 ms from one to the next that
//    is the true path to a fraction of a millimetre. A lost packet or two make it a millimetre or two.
//  - When the next one is late, the car keeps going the way it was going, for a quarter of a second or so. Then time itself
//    comes to a halt, in front of a tree at once. What this guess got wrong is not put right in one go, it is forgotten
//    over a third of a second.
//
// What follows from the rest is worked out here instead of being sent: what the wheels do is asked from the physics
// (Vehicle._sub), how much the mud covers from the cabin (Cabin._measure).
import { RunSim, TICK } from '../core/run.js';
import { CABIN, CAR as BODY, WIPER_SWEEP } from '../core/layout.js';
import { Rng, clamp, clamp01, damp, lerp, smoothstep, v3, vaddS, vdist, vlen, vscale, quat, qconj, qmul, qnorm, qrot, qyaw } from '../core/math.js';

/** @typedef {import('../types').GameEvent} GameEvent */
/** @typedef {import('./types').CarPacket} CarPacket */
/** @typedef {import('./types').Mirror} Playback */
/**
 * One packet, opened: true at moment t (s, on one long line of simulation time), when the driver's clock said `at` (ms).
 * @typedef {{ t: number, at: number, phase: import('../types').RunPhase, phaseTime: number, time: number, wreck: import('../types').WreckKind | null, thing: number, flags: number, mud: string, x: Float64Array }} Shot
 */

const PHASES = /** @type {const} */ (['ready', 'countdown', 'running', 'wrecked', 'finished']);
const WRECKS = /** @type {const} */ ([null, 'tree', 'roll', 'lost', 'fall']);
const COUNTDOWN = 3;            // s from the first count to GO, as in src/core/run.js

// ---------------------------------------------------------------- what travels
// How a number gets from one packet to the next: LINE straight, STEP all at once, TURN four of them are an orientation, OWN
// has a rule of its own. The name of another number means: on a curve, and that one is its speed.
const LINE = 1, STEP = 2, TURN = 3, OWN = 4;
const axes = (where, unit, most, how, names = 'xyz') => [...names].map((k) => [`${where}.${k}`, unit, -most, most, typeof how === 'string' ? `${how}.${k}` : how]);
const share = (where, how = LINE, unit = 0.001) => [where, unit, 0, 1, how];

/**
 * Where it lives in the run, one unit on the wire, the least and the most it can be, how it moves. They travel in this
 * order. An old page does not understand a changed list: raise PROTOCOL in crew.js.
 */
const ROWS = /** @type {[string, number, number, number, any][]} */ ([
  ['s', 0.01, -1e3, 1e5, LINE], ['best', 0.01, -1e3, 1e5, LINE], ['dropped', 1, 0, 1e4, STEP],
  ...axes('car.cgPos', 1e-4, 1e4, OWN), ...axes('car.quat', 1e-5, 1, TURN, 'xyzw'),
  ...axes('car.vel', 0.001, 200, LINE), ...axes('car.angVel', 0.001, 100, LINE), ...axes('car.acc', 0.01, 100, LINE),
  ['car.steerAngle', 1e-4, -1, 1, LINE], ['car.steer', 0.001, -1, 1, LINE],
  share('car.throttle'), share('car.brake'), share('car.engineLoad'),
  ['car.rpm', 1, 0, 1e4, LINE], ['car.gear', 1, -1, 5, STEP], ['car.shift', 0.001, -1, 1, STEP],
  ['car.airTime', 0.001, 0, 100, LINE], share('car.damage', STEP, 1e-4),
  ...[0, 1, 2, 3].map((i) => [`car.wheels.${i}.spinRate`, 0.01, -1e3, 1e3, LINE]),
  ...axes('cabin.tablet.pos', 1e-4, 50, 'cabin.tablet.vel'), ...axes('cabin.tablet.quat', 1e-5, 1, TURN, 'xyzw'),
  ...axes('cabin.tablet.vel', 0.001, 50, LINE), ...axes('cabin.tablet.angVel', 0.01, 1e3, LINE),
  share('cabin.tablet.grip'), share('cabin.tablet.reach', OWN),
  ['cabin.door.angle', 1e-4, 0, 2, 'cabin.door.vel'], ['cabin.door.vel', 0.001, -20, 20, LINE],
  share('cabin.wiper.phase', OWN, 1e-4), share('cabin.crack', STEP, 1e-4),
  ['cabin.dangle.x', 1e-4, -2, 2, 'cabin.dangle.vx'], ['cabin.dangle.z', 1e-4, -2, 2, 'cabin.dangle.vz'],
  ['cabin.dangle.vx', 0.001, -50, 50, LINE], ['cabin.dangle.vz', 0.001, -50, 50, LINE],
]);
/** Yes or no: a bit each. */
const FLAGS = [
  'options.mud', 'options.door', 'offFlag', 'car.handbrake', 'car.held', 'cabin.tablet.held', 'cabin.tablet.lost', 'cabin.tablet.reaching',
  'cabin.door.latched', 'cabin.door.grabbed', 'cabin.wiper.running', 'cabin.knobHeld',
];
const WIPING = 1 << FLAGS.indexOf('cabin.wiper.running');
/** In front of the rows: phase, wreck, ticks since the phase began, ticks on the stage clock, flags. */
const HEAD = 5;

const N = ROWS.length, UNIT = ROWS.map((r) => r[1]), LEAST = ROWS.map((r) => Math.round(r[2] / r[1])), MOST = ROWS.map((r) => Math.round(r[3] / r[1]));
const HOW = ROWS.map((r) => (typeof r[4] === 'string' ? OWN : r[4]));
const row = (where) => ROWS.findIndex((r) => r[0] === where);
/** [place, speed] of everything that runs on a curve, except the car itself */
const CURVES = ROWS.flatMap((r, i) => (typeof r[4] === 'string' ? [[i, row(r[4])]] : []));
const ALONG = row('s'), CAR = row('car.cgPos.x'), QUAT = row('car.quat.x'), VEL = row('car.vel.x'), SPIN = row('car.angVel.x'), ACC = row('car.acc.x'), ROLL = row('car.wheels.0.spinRate');
const AIR = row('car.airTime'), DAMAGE = row('car.damage'), REACH = row('cabin.tablet.reach'), WIPER = row('cabin.wiper.phase'), DOOR = row('cabin.door.angle');
/** [orientation, spin] of the car and of the tablet */
const TURNS = [[QUAT, SPIN], [row('cabin.tablet.quat.x'), row('cabin.tablet.angVel.x')]];

/** Every row and flag of one run as [object, key]. The objects inside a run stay the same, except for the options: a new start brings new ones. */
const findIn = (run, where) => { const keys = where.split('.'), key = keys.pop(); return [keys.reduce((o, k) => o[k], run), key]; };
/** @type {WeakMap<object, { options: any, rows: any[], flags: any[] }>} */
const found = new WeakMap();
function placesIn(run) {
  let p = found.get(run);
  if (!p || p.options !== run.options) found.set(run, (p = { options: run.options, rows: ROWS.map((r) => findIn(run, r[0])), flags: FLAGS.map((f) => findIn(run, f)) }));
  return p;
}

// ---------------------------------------------------------------- the driver's side
/** Used in turn, so that nothing is left for the garbage collector. A packet stays as it is for the next seven calls, longer than any link holds on to it. */
const shelf = Array.from({ length: 8 }, () => /** @type {CarPacket} */ ({ r: 0, q: new Array(HEAD + N).fill(0), g: undefined, look: [0, 0] }));
let turn = 0;

/**
 * Everything about the run that the other screen needs.
 * @param {import('../types').Run} run
 * @param {number} runNumber Crew.run
 * @param {[number, number]} look where the driver looks: yaw, pitch
 * @returns {CarPacket}
 */
export function pack(run, runNumber, look = [0, 0]) {
  const p = shelf[(turn = (turn + 1) % shelf.length)], { q } = p, { rows, flags } = placesIn(run);
  let bits = 0;
  for (let i = 0; i < flags.length; i++) if (flags[i][0][flags[i][1]]) bits |= 1 << i;
  q[0] = PHASES.indexOf(run.phase); q[1] = Math.max(0, WRECKS.indexOf(run.wreck)) + 8 * (run.wreckThing + 4);      // how it ended, and against what
  q[2] = Math.round(run.phaseTime / TICK); q[3] = Math.round(run.time / TICK);
  q[4] = bits;
  for (let i = 0; i < N; i++) q[HEAD + i] = clamp(Math.round(rows[i][0][rows[i][1]] / UNIT[i]) || 0, LEAST[i], MOST[i]);
  p.r = runNumber;
  p.g = run.cabin.mud.cover > 0 ? spell(run.cabin.mud.grid) : undefined;
  p.look[0] = Math.round(look[0] * 1000) / 1000; p.look[1] = Math.round(look[1] * 1000) / 1000;
  return p;
}

// Mud: a character per cell, 64 shades. They start at 0 and leave out the backslash, which JSON would write twice.
const SHADES = 63;
const letters = new Uint8Array(32 * 14);
let word = '';
function spell(grid) {
  let news = !word;
  for (let i = 0; i < letters.length; i++) {
    const n = Math.round(clamp01(grid[i]) * SHADES), c = n < 44 ? n + 48 : n + 49;
    if (letters[i] !== c) { letters[i] = c; news = true; }
  }
  if (news) word = String.fromCharCode(...letters);       // most of the time nobody splashes or wipes
  return word;
}
/** Below zero: not one of ours. */
const shadeOf = (c) => (c < 48 || c > 112 || c === 92 ? -1 : (c < 92 ? c - 48 : c - 49) / SHADES);

// ---------------------------------------------------------------- from one packet to the next
const _q = quat(), _a = quat(), _b = quat(), _u = v3(), _v = v3(), _w = v3();
const vecAt = (o, x, i) => { o.x = x[i]; o.y = x[i + 1]; o.z = x[i + 2]; return o; };
const quatAt = (o, x, i) => { o.x = x[i]; o.y = x[i + 1]; o.z = x[i + 2]; o.w = x[i + 3]; return o; };
const putQuat = (x, i, q) => { x[i] = q.x; x[i + 1] = q.y; x[i + 2] = q.z; x[i + 3] = q.w; };

/** From a at speed va to b at speed vb in h seconds; u 0..1 of the way. */
const curve = (a, va, b, vb, h, u) => { const w = 1 - u; return a + (b - a) * u * u * (3 - 2 * u) + h * u * w * (va * w - vb * u); };
/** How far something still gets in t seconds when its speed dies away within k. */
const fading = (t, k) => k * (1 - Math.exp(-t / k));

/** The turn that leads from a to b, as axis times angle, the short way round. */
function turnBetween(o, a, b) {
  qmul(_q, b, qconj(_q, a));
  const s = Math.hypot(_q.x, _q.y, _q.z), k = s > 1e-9 ? (2 * Math.atan2(s, Math.abs(_q.w))) / s : 2;
  return vscale(o, _q, _q.w < 0 ? -k : k);
}
/** q, turned by r: axis times angle. */
function turned(o, q, r) {
  const l = vlen(r), k = l > 1e-9 ? Math.sin(l / 2) / l : 0.5;
  _q.x = r.x * k; _q.y = r.y * k; _q.z = r.z * k; _q.w = Math.cos(l / 2);
  return qnorm(qmul(o, _q, q));
}

/** The state at moment t, somewhere between two packets. @param {import('../types').Stage} stage @param {Shot} a @param {Shot} b @param {number} t @param {Float64Array} out */
function between(stage, a, b, t, out) {
  const A = a.x, B = b.x, h = b.t - a.t, u = (t - a.t) / h;
  for (let i = 0; i < N; i++) out[i] = HOW[i] === LINE ? A[i] + (B[i] - A[i]) * u : A[i];
  for (const [i, v] of CURVES) out[i] = curve(A[i], A[v], B[i], B[v], h, u);

  // The car. If it met a tree on the way it did not get as far as its speed says: do not swing past the place and back.
  const most = 3 * Math.hypot(B[CAR] - A[CAR], B[CAR + 1] - A[CAR + 1], B[CAR + 2] - A[CAR + 2]) + 0.05;
  const ka = Math.min(1, most / (h * vlen(vecAt(_v, A, VEL)) + 1e-9)), kb = Math.min(1, most / (h * vlen(vecAt(_v, B, VEL)) + 1e-9));
  for (let i = 0; i < 3; i++) out[CAR + i] = curve(A[CAR + i], A[VEL + i] * ka, B[CAR + i], B[VEL + i] * kb, h, u);
  // over a longer hole the curve may well pass under a hill, so there it goes along with the ground
  if (h > 0.15) out[CAR + 1] = stage.heightAt(out[CAR], out[CAR + 2]) + lerp(A[CAR + 1] - stage.heightAt(A[CAR], A[CAR + 2]), B[CAR + 1] - stage.heightAt(B[CAR], B[CAR + 2]), u);

  for (const [i, v] of TURNS) {
    const { x, y, z } = turnBetween(_u, quatAt(_a, A, i), quatAt(_b, B, i));
    vecAt(_v, A, v); vecAt(_w, B, v);
    // while the axis itself swings round, axis times angle does not grow at quite the speed of the spin
    _u.x = curve(0, _v.x, x, _w.x - (y * _w.z - z * _w.y) / 2, h, u);
    _u.y = curve(0, _v.y, y, _w.y - (z * _w.x - x * _w.z) / 2, h, u);
    _u.z = curve(0, _v.z, z, _w.z - (x * _w.y - y * _w.x) / 2, h, u);
    putQuat(out, i, turned(_b, _a, _u));
  }
  // A hand that is no longer reaching got there. Blades only ever go forward: src/render/windscreen.js takes the smallest step back for a whole sweep.
  out[REACH] = lerp(A[REACH], B[REACH] < A[REACH] ? 1 : B[REACH], u);
  out[WIPER] = (A[WIPER] + (B[WIPER] - A[WIPER] + (B[WIPER] < A[WIPER] ? 1 : 0)) * u) % 1;
}

/** No news yet: the way it was going, t seconds on. @param {import('../types').Stage} stage @param {Float64Array} A @param {number} t @param {Float64Array} out */
function beyond(stage, A, t, out) {
  out.set(A);
  for (const [i, v] of CURVES) out[i] = A[i] + A[v] * fading(t, 0.06);
  for (const [i, v] of TURNS) {
    const f = fading(t, i === QUAT ? 0.1 : 0.06);
    vecAt(_v, A, v); _v.x *= f; _v.z *= f; _v.y *= i === QUAT ? t : f;        // rocking dies away, a corner goes on
    putQuat(out, i, turned(_b, quatAt(_a, A, i), _v));
  }
  const calm = Math.exp(-t / 0.1);
  out[SPIN] *= calm; out[SPIN + 2] *= calm;

  const { x: ax, z: az } = qrot(_v, quatAt(_a, A, QUAT), vecAt(_v, A, ACC)), x = A[CAR], y = A[CAR + 1], z = A[CAR + 2], vx = A[VEL], vy = A[VEL + 1], vz = A[VEL + 2];
  // somebody on the brakes comes to a stop. They do not go into reverse
  const slowing = -(ax * vx + az * vz), until = slowing > 0 ? Math.min(t, (vx * vx + vz * vz) / slowing) : t;
  const hereX = (out[CAR] = x + vx * until + (ax * until * until) / 2), hereZ = (out[CAR + 2] = z + vz * until + (az * until * until) / 2);
  // On its wheels it goes along with the ground, in the air it falls: whichever is higher.
  const climbAt = (px, pz) => (stage.heightAt(px + vx * 0.05, pz + vz * 0.05) - stage.heightAt(px, pz)) / 0.05;
  const g = stage.place?.gravity ?? 9.81, ground = stage.heightAt(hereX, hereZ), climb = climbAt(x, z), upright = 1 - 2 * (_a.x * _a.x + _a.z * _a.z) > 0.5;
  const along = ground + y - stage.heightAt(x, z) + (vy - climb) * fading(t, 0.08), falling = y + vy * t - (g * t * t) / 2, low = upright ? Math.min(along, ground + 0.47) : along;
  if (upright && falling > low) { out[CAR + 1] = falling; out[VEL + 1] = vy - g * t; } else { out[CAR + 1] = low; out[VEL + 1] = climbAt(hereX, hereZ) + (vy - climb) * Math.exp(-t / 0.08); }
}

/** Is there a trunk in the bodywork, or half the car in a wall? Measured like Vehicle does it. @param {import('../types').Stage} stage @param {Float64Array} x */
function stuck(stage, x) {
  const { trees, walls } = stage, yaw = qyaw(quatAt(_a, x, QUAT)), c = Math.cos(yaw), s = Math.sin(yaw), side = BODY.width / 2, end = BODY.length / 2;
  for (const i of stage.treesNear(x[CAR], x[CAR + 2], 2.4, _near)) {
    if (trees.y[i] + trees.h[i] < x[CAR + 1] - 0.25) continue;        // a low stump, under the sill
    const dx = trees.x[i] - x[CAR], dz = trees.z[i] - x[CAR + 2], right = dx * c - dz * s, back = dx * s + dz * c + BODY.cg.z;
    if (Math.hypot(right - clamp(right, -side, side), back - clamp(back, -end, end)) < trees.r[i] * 0.8) return true;
  }
  if (!walls) return false;
  stage.locate(x[CAR], x[CAR + 2], x[ALONG], _spot);
  const i = Math.round(_spot.s / stage.ds), hand = _spot.lat > 0 ? 1 : 0, deep = _spot.edge - walls.at[hand][i];
  return deep > -0.3 && deep < 2.5 && x[CAR + 1] - BODY.cg.y < stage.py[i] + walls.top[hand][i];         // else over it, or on the far side already
}
const _near = [], _spot = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };

/** What it takes to get from b to a. An orientation gives axis times angle, in its first three places. */
function apart(out, a, b) {
  for (let i = 0; i < N; i++) out[i] = HOW[i] === STEP || HOW[i] === TURN ? 0 : a[i] - b[i];
  out[WIPER] -= Math.round(out[WIPER]);
  for (const [i] of TURNS) { const { x, y, z } = turnBetween(_u, quatAt(_a, b, i), quatAt(_b, a, i)); out[i] = x; out[i + 1] = y; out[i + 2] = z; }
}
/** x, moved by that much. */
function shift(x, by) {
  for (let i = 0; i < N; i++) if (HOW[i] !== TURN) x[i] += by[i];
  x[WIPER] -= Math.floor(x[WIPER]);
  for (const [i] of TURNS) putQuat(x, i, turned(_b, quatAt(_a, x, i), vecAt(_u, by, i)));
}

// ---------------------------------------------------------------- the navigator's side
const LEAST_DELAY = 0.08, MOST_DELAY = 0.25;     // s, on top of the trip
const MARGIN = 0.012;           // s more than has been needed lately
const SLEPT = 0.15;             // s: after a frame this long nobody has been watching (a hiccup, a pause, a hidden tab)
const HOPELESS = 3;             // s behind: nobody wants to see all that
const GUESS_FULL = 0.1, GUESS_END = 0.35;        // s past the last packet: until here at full speed, there time stands still
const GENTLY = 15;              // 1/s, how fast the pace itself may change
const FORGET = 13;              // 1/s, how fast a wrong guess is forgotten
const MOST_SHOTS = 256;

/** How fast to play when we are `late` seconds behind where we want to be, or ahead of it. Nobody notices a few percent. */
const pace = (late) => clamp(1 + clamp(late / 0.8, -0.06, 0.06) + (late > 0.12 ? (late - 0.12) / 0.25 : late < -0.12 ? (late + 0.12) / 0.4 : 0), 0, 6);

/** @implements {Playback} */
export class Mirror {
  /** @param {import('../types').Stage} stage */
  constructor(stage) {
    /** where the next run will be: may be changed at any time, and counts from reset() on */ this.stage = stage;
    /** never stepped, only filled in */ this.run = new RunSim(stage);
    /** the state on show, one number per row */ this.x = new Float64Array(N);
    /** what is left of wrong guesses, and how fast it is going away */ this.off = new Float64Array(N); this.offV = new Float64Array(N);
    /** how long each of the last packets, about four seconds of them, would have kept us waiting, s */ this.waits = new Float64Array(128).fill(0.1); this.waited = 0;
    this.want = 0.11;
    /** quickest delivery lately, ms, in two buckets of a few seconds */ this.quick = Infinity; this.quickOld = Infinity; this.quickSince = 0;
    /** @type {Shot[]} used ones */ this.spare = [];
    /** which run the packets belong to. -1: none yet */ this.number = -1;
    /** the run before. Its packets may still be on their way, until the driver's clock says staleUntil */ this.stale = -1; this.staleUntil = 0;
    this._forget();
  }

  /** A new attempt. The car is back at the start at once. On another stage: set mirror.stage first. @param {import('../types').RunOptions} options */
  reset(options) {
    if (this.run.stage !== this.stage) this.run = new RunSim(this.stage);
    const { run } = this;
    if (this.number >= 0) { this.stale = this.number; this.staleUntil = this.newestAt + 1000; }
    run.options = { mud: true, door: true, seed: 1, ...options };
    run.cabin.rng = new Rng(run.options.seed);
    run.restart();
    this._forget();
  }

  _forget() {
    /** packets, oldest first. The picture is always between the first two, or past the only one. @type {Shot[]} */ this.shots = [];
    /** the moment on show. null: nothing to show yet @type {number | null} */ this.t = null;
    /** GO on the same line, once it is known @type {number | null} */ this.go = null;
    this.rate = 1; this.now = 0;
    this.number = -1; this.newestAt = -Infinity; this.heard = -Infinity;
    this._settle();
    /** @type {{ e: GameEvent, at: number, age: number }[]} */ this.queue = [];
    /** the packet ahead, once an event has told what is in it @type {Shot | null} */ this.told = null;
    this.mud = ''; this.odd = 0;
    /** how far the picture is behind the freshest news there could be, ms. The trip itself (crew.mate.lag) comes on top */
    this.delay = Math.round(this.want * 1000);
  }
  /** No guess was ever wrong. */
  _settle() { this.easing = false; this.off.fill(0); this.offV.fill(0); }

  // ---------------------------------------------------------------- packets
  /** @param {CarPacket} p @param {number} at the driver's clock when this was true, ms @param {number} now ours, ms */
  take(p, at, now) {
    if (!p || typeof p !== 'object' || !Number.isFinite(at) || !Number.isFinite(now)) return;
    // of a run that is over
    if ((p.r === this.stale && at < this.staleUntil) || (this.number >= 0 && p.r !== this.number && at < this.newestAt)) return;
    const s = this._open(p, at);
    if (!s) return;
    const last = this.shots[this.shots.length - 1], news = at > this.newestAt;
    // They have started again and we have not been told yet. This is a cut, not a flight.
    if (last && news && (p.r !== this.number || s.t < last.t - 1)) { this._forget(); this.run.restart(); s.t = this._line(s); }
    this.number = p.r;
    if (news) { this.newestAt = at; this.heard = now; }
    this._clockIn(s, now - at, now);
    this._insert(s);
  }

  /** A packet in SI units, or null if anything in it cannot be. @returns {Shot | null} */
  _open(p, at) {
    const { q, g } = p;
    if (!Number.isInteger(p.r) || !Array.isArray(q) || q.length !== HEAD + N) return null;
    for (let i = 0; i < q.length; i++) if (!Number.isInteger(q[i])) return null;
    if (!PHASES[q[0]] || WRECKS[q[1] & 7] === undefined || q[1] < 0 || q[1] >> 3 > 259 || q[2] < 0 || q[2] > 1e8 || q[3] < 0 || q[3] > 1e8) return null;
    for (let i = 0; i < N; i++) if (q[HEAD + i] < LEAST[i] || q[HEAD + i] > MOST[i]) return null;
    for (const [i] of TURNS) if (Math.abs(Math.hypot(q[HEAD + i], q[HEAD + i + 1], q[HEAD + i + 2], q[HEAD + i + 3]) * UNIT[i] - 1) > 0.01) return null;
    if (g !== undefined) {
      if (typeof g !== 'string' || g.length !== letters.length) return null;
      for (let i = 0; i < g.length; i++) if (shadeOf(g.charCodeAt(i)) < 0) return null;
    }
    const s = this.spare.pop() || /** @type {Shot} */ ({ x: new Float64Array(N) });
    for (let i = 0; i < N; i++) s.x[i] = q[HEAD + i] * UNIT[i];
    for (const [i] of TURNS) putQuat(s.x, i, qnorm(quatAt(_a, s.x, i)));
    s.at = at; s.phase = PHASES[q[0]]; s.wreck = WRECKS[q[1] & 7]; s.thing = (q[1] >> 3) - 4; s.phaseTime = q[2] * TICK; s.time = q[3] * TICK; s.flags = q[4]; s.mud = g || '';
    s.t = this._line(s);
    return s;
  }

  /** All phases on one line. Nobody knows beforehand how long the crew waits, so GO gets its place when the countdown is seen for the first time. */
  _line(s) {
    if (s.phase === 'ready') return s.phaseTime;
    const clock = s.phase === 'countdown' ? s.phaseTime - COUNTDOWN : s.phase === 'running' ? s.time : s.time + s.phaseTime;
    if (this.go === null) {
      const before = this.shots[this.shots.length - 1];
      this.go = before ? before.t + (s.at - before.at) / 1000 - clock : 0;
    }
    return this.go + clock;
  }

  /** What are the deliveries like? That decides how far behind we play. */
  _clockIn(s, trip, now) {
    if (Math.abs(trip - this._quickest()) > 1e4) { this.quick = this.quickOld = Infinity; this.quickSince = now; }     // another clock altogether
    if (now - this.quickSince > 4000) { this.quickOld = this.quick; this.quick = Infinity; this.quickSince = now; }
    this.quick = Math.min(this.quick, trip);
    const last = this.shots[this.shots.length - 1];
    if (!last || s.t <= last.t) return;
    // Until this one came, the one before was all we had.
    this.waits[this.waited++ % this.waits.length] = (trip - this._quickest()) / 1000 + s.t - last.t;
    // Long enough for all but the worst two: a hiccup is not the weather.
    _sorted.set(this.waits); _sorted.sort();
    this.want = clamp(_sorted[_sorted.length - 3] + MARGIN, LEAST_DELAY, MOST_DELAY);
  }
  _quickest() { return Math.min(this.quick, this.quickOld); }

  /** @param {Shot} s */
  _insert(s) {
    const { shots, t } = this;
    let i = shots.length;
    while (i > 0 && shots[i - 1].t >= s.t) i--;
    if (i < shots.length && shots[i].t === s.t) {           // the same twice, or the driver has paused: time goes on and nothing else does
      shots[i].at = Math.max(shots[i].at, s.at);
      this.spare.push(s);
    } else if (i === 0 && t !== null && shots.length && shots[0].t <= t) this.spare.push(s);        // too late to matter
    else if (t !== null && i <= 1) this._change(i, s);
    else shots.splice(i, 0, s);
    while (shots.length > MOST_SHOTS) this._drop();
  }

  /**
   * This one belongs right where the picture is, so what is true at this moment is not what we have been showing. The screen
   * must not jump for it: the difference is kept in off, and goes away in _ease().
   */
  _change(i, s) {
    this._state(this.t, _was);
    this.shots.splice(i, 0, s);
    this._tidy();
    this._state(this.t, _is);
    apart(_apart, _was, _is);
    for (let k = 0; k < N; k++) this.off[k] += _apart[k];
    this.easing = true;
  }

  /** Put away what the picture has left behind. One packet stays: the present curve begins there. */
  _tidy() { while (this.shots.length > 1 && this.shots[1].t <= this.t) this._drop(); }
  _drop() { this.spare.push(this.shots.shift()); if (this.shots[0] === this.told) this.told = null; }

  _state(t, out) {
    const [a, b] = this.shots;
    if (t <= a.t) out.set(a.x); else if (b) between(this.run.stage, a, b, Math.min(t, b.t), out); else beyond(this.run.stage, a.x, t - a.t, out);
  }

  // ---------------------------------------------------------------- what happened
  /** @param {GameEvent} e @param {number} at the driver's clock, ms */
  event(e, at) { if (e && typeof e.type === 'string') this.queue.push({ e, at: Number.isFinite(at) ? at : -Infinity, age: 0 }); }

  /** What the driver's clock said at the moment on show. */
  _clock() {
    const [a, b] = this.shots;
    return !a ? -Infinity : b && this.t > a.t ? lerp(a.at, b.at, (this.t - a.t) / (b.t - a.t)) : a.at + (this.t - a.t) * 1000;
  }

  /** @returns {GameEvent[]} */
  _due(dt) {
    const { queue, run, shots } = this, clock = this._clock(), out = [];
    // Nothing waits longer than a second: one wrong clock must not hold up everything behind it.
    while (queue.length && (queue[0].at <= clock || queue[0].age > 1)) {
      const { e, at } = queue.shift();
      if (shots[1] && at > shots[0].at) this.told = shots[1];
      if (e.type === 'phase') { if (e.phase === run.phase) continue; run.phase = e.phase; }
      if (e.type === 'wreck') { run.wreck = e.kind; run.wreckThing = e.thing; }
      if (e.type === 'water') run.wet = true;
      out.push(e);
    }
    for (const q of queue) q.age += dt;
    // If the packets have been saying something else for a second and no letter explains it, the packets are right.
    const a = this.shots[0];
    this.odd = a && a.phase !== run.phase && this.t > a.t ? this.odd + dt : 0;
    if (this.odd > 1) { run.phase = a.phase; out.push({ type: 'phase', phase: a.phase }); }
    return out;
  }

  // ---------------------------------------------------------------- the picture
  /** @param {number} now ms @param {number} dt s, as the game counts it. 0: the game is paused @returns {GameEvent[]} */
  update(now, dt) {
    dt = dt > 0 ? Math.min(dt, 1) : 0;
    const before = this.now, real = (now - before) / 1000, from = this.t;
    this.now = now;
    if (!this.shots.length) return dt ? this._due(dt) : [];
    // the game counts no more than 0.1 s per frame, but the driver has been driving all the while
    if (dt && from !== null && real > dt + 0.05) dt = Math.min(real, 10);
    if (dt || from === null) this._advance(now, dt, this.heard >= before);
    this._tidy();
    const events = dt ? this._due(Math.min(dt, SLEPT)) : [];
    this._state(this.t, this.x);
    if (this.easing) this._ease(dt);
    this._show(from, dt);
    return events;
  }

  /** Our own clock. It is bent, and never put forward or back, unless nobody can have seen it. news: something has come in since the last picture */
  _advance(now, dt, news) {
    const last = this.shots[this.shots.length - 1], freshest = last.t + (now - this._quickest() - last.at) / 1000, goal = freshest - this.want;
    if (this.t === null) this.t = Math.min(goal, last.t);
    else if (dt > SLEPT || goal - this.t - dt > HOPELESS) {
      // without news from after the break nobody knows how far the driver has got: stay, it will be here in a moment
      if (news && goal > this.t) { this.t = Math.min(goal, last.t); this.rate = 1; this._settle(); }
    } else {
      const over = this.t - last.t, wish = pace(goal - this.t - dt);
      let rate = damp(this.rate, over > 0 ? Math.min(1, wish) : wish, 8, dt);
      if (over > 0) rate = Math.min(rate, 1 - smoothstep(GUESS_FULL, GUESS_END, over));
      this.rate = clamp(rate, this.rate - GENTLY * dt, this.rate + GENTLY * dt);
      const t = Math.min(this.t + dt * this.rate, Math.max(this.t, last.t + GUESS_END));
      // not even a guess drives through a tree: wait for news in front of it
      if (t > last.t) beyond(this.run.stage, last.x, t - last.t, _is);
      if (t > last.t && stuck(this.run.stage, _is)) this.rate = 0; else this.t = t;
    }
    this.delay = (freshest - this.t) * 1000;
  }

  /** Lay what is left of the last wrong guess over the truth. It goes like a spring that does not bounce: slowly at first, and slowly at the end. */
  _ease(dt) {
    const { x, off, offV } = this, e = Math.exp(-FORGET * dt);
    let left = 0;
    for (let i = 0; i < N; i++) {
      const c = offV[i] + FORGET * off[i];
      off[i] = (off[i] + c * dt) * e; offV[i] = (offV[i] - c * FORGET * dt) * e;
      left = Math.max(left, Math.abs(off[i]), Math.abs(offV[i]));
    }
    if (left < 1e-4) { this._settle(); return; }
    shift(x, off);
    // If we guessed too far, wait for the truth to catch up. The car never rolls back for it.
    const { cgPos } = this.run.car, v = Math.hypot(x[VEL], x[VEL + 2]);
    if (v > 0.3) {
      const back = -((x[CAR] - cgPos.x) * x[VEL] + (x[CAR + 2] - cgPos.z) * x[VEL + 2]) / v;
      if (back > 0) for (const i of [0, 2]) { const d = (back * x[VEL + i]) / v; x[CAR + i] += d; off[CAR + i] += d; }
    }
  }

  /** Fill in the run. @param {number | null} from the moment of the last picture @param {number} dt */
  _show(from, dt) {
    const { run, x } = this, { car, cabin, stage } = run, { rows, flags } = placesIn(run), moved = from === null ? 0 : this.t - from;
    // What is yes or no changes together with the event that says so: whoever hears "wiperTurn" looks where the blades are.
    const a = this.told || this.shots[0];
    if (this.told && !(a.flags & WIPING)) x[WIPER] = a.x[WIPER];
    x[DOOR] = clamp(x[DOOR], 0, CABIN.doorMaxAngle);
    for (let i = 0; i < N; i++) { if (HOW[i] === STEP) x[i] = a.x[i]; rows[i][0][rows[i][1]] = x[i]; }
    for (let i = 0; i < flags.length; i++) flags[i][0][flags[i][1]] = ((a.flags >> i) & 1) === 1;

    // What the wheels do follows from where the car is, so the physics is asked: the two half steps that lead up to this
    // moment. It measures the springs at the start of a half step, so the last one begins that much earlier.
    const k = dt ? clamp01(this.rate / 0.9) : 1;            // when time comes to a halt for want of news, so does whatever goes with speed
    for (let i = 0; i < 4; i++) _spun[i] = car.wheels[i].spin;
    for (const t of [-TICK, -TICK / 2]) { this._pose(t, k); car._sub(TICK / 2); }
    this._pose(0, k);
    for (let i = 0; i < 4; i++) car.wheels[i].spin = _spun[i] + x[ROLL + i] * moved;
    vscale(car.acc, car.acc, k);
    car.airTime = x[AIR]; car.damage = x[DAMAGE]; car.events.length = 0;
    car._cgToBody(); car._derive();
    stage.locate(car.pos.x, car.pos.z, run.s, run.pos);
    if (Math.abs(run.pos.s - run.s) < 20) run.s = run.pos.s;               // else it has cut a corner, and the rules do not count that
    run.best = Math.max(run.best, run.s);
    run.lat = run.pos.lat; run.offRoad = Math.max(0, run.pos.edge);

    cabin.wiper.angle = (0.5 - 0.5 * Math.cos(cabin.wiper.phase * Math.PI * 2)) * WIPER_SWEEP;
    if (a.mud !== this.mud) {
      this.mud = a.mud;
      const { grid } = cabin.mud;
      for (let i = 0; i < grid.length; i++) grid[i] = a.mud ? shadeOf(a.mud.charCodeAt(i)) : 0;
      cabin._measure();
    }

    // The phase itself changes with its event. Its clocks come from any packet of the same phase.
    const s = this.shots.find((o) => o.phase === run.phase), over = run.phase === 'wrecked' || run.phase === 'finished';
    run.phaseTime = s ? Math.max(0, s.phaseTime + Math.max(this.t, this.shots[0].t) - s.t) : run.phaseTime + dt;
    run.time = run.phase === 'running' ? run.phaseTime : !over ? 0 : s ? s.time : run.time;
    run.wreck = run.phase !== 'wrecked' ? null : (s && s.wreck) || run.wreck;
    run.wreckThing = run.phase !== 'wrecked' ? -2 : s && s.wreck ? s.thing : run.wreckThing;
  }

  /** The car as it is on show, or t seconds from there, at k of its speed. */
  _pose(t, k) {
    const { x } = this, { car } = this.run;
    vscale(car.vel, vecAt(_v, x, VEL), k); vscale(car.angVel, vecAt(_v, x, SPIN), k);
    vaddS(car.cgPos, vecAt(_v, x, CAR), car.vel, t);
    turned(car.quat, quatAt(_a, x, QUAT), vscale(_v, car.angVel, t));
    for (let i = 0; i < 4; i++) car.wheels[i].spinRate = x[ROLL + i] * k;
  }

  // ---------------------------------------------------------------- the friend is gone
  /**
   * The run as it is on the screen, with all that the physics needs to go on from here. The mirror itself starts afresh:
   * whatever still arrives does not touch the run it gave away.
   */
  release() {
    const { run } = this, { car, cabin } = run;
    if (this.t !== null) { this._pose(0, 1); vecAt(car.acc, this.x, ACC); car._derive(); }        // at full speed again, if time had come to a halt
    car.reverseWait = 0; car.touching.clear();
    cabin.reachTime = clamp(0.2 + 0.55 * vdist(cabin.tablet.pos, CABIN.tabletHold), 0.25, 0.95);      // a hand on its way gets there. As in src/core/cabin.js
    run.offTime = run.rollTime = run.trying = 0;
    this.run = new RunSim(this.stage, run.options);
    this._forget();
    return run;
  }
}
const row0 = () => new Float64Array(N);
const _was = row0(), _is = row0(), _apart = row0(), _sorted = new Float64Array(128), _spun = [0, 0, 0, 0];
