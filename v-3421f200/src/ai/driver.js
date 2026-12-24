// The AI at the wheel, for when you hold the map.
//
// He is quick, brave and impatient, and he has never seen this road. He drives the road he has IN HIS HEAD:
//
//   Eyes      the only thing in this file that reads the stage ahead of the car, and it stops at visibleRoad().
//   Notes     what you told him, in order, until he has used it or forgotten it.
//   Picture   the road as he believes it runs: real as far as he has taken it in, imagined beyond that.
//             "LEFT LEFT LEFT" puts a hard left just past the last thing he can see. Silence puts a straight there.
//   Hands     drive that picture: a tidy line, brakes at the last sensible moment, slides caught.
//   Mouth     one mouth, a short temper, and some manners about not talking all the time.
//
// So a good call, a wrong call, a late call and no call all go through the same machinery. Nothing here decides
// that he crashes: he just meets a road that is not the one he was driving.
import { clamp, clamp01, lerp, damp, approach, smoothstep, wrapAngle, Rng, DEG } from '../core/math.js';
import { CAR } from '../core/layout.js';
import { aTree, forksOf, gradeOf, visibleRoad, glassClarity } from './road.js';
import { exactly, isLocal, local, recorded } from './lines.js';

/** @typedef {import('../types').Run} Run */
/** @typedef {import('../types').Call} Call */
/** @typedef {import('../types').Dir} Dir */
/** @typedef {import('../types').AiDriver} AiDriverContract */

const G = 9.81;
const NODE = 5;            // m between the points he threads his line through. Stage samples are 1 m apart.
const IMAGINE = 66;        // m of road he makes up past the last bit he has taken in
const BEND = 1 / 150;      // less curved than this and it is a straight to him
const THINK = 4;           // ticks between thoughts. Hands and feet work every tick.
const HALF_CAR = CAR.width / 2;
const WIDE_OPEN = 43;      // m/s, about all the car has. What anybody does where the road is wide and he can see to the end of it

/**
 * The same friend on three different days.
 *   grip      share of g he dares to use in a corner he can see
 *   brakes    how hard he plans to brake, m/s^2. The car can do nearly 9, so there is something left for mistakes.
 *   top       how fast he is happy to go with nothing in the way, m/s
 *   room      how much road he leaves beside the car, m
 *   surprise  seconds to take in a bend nobody told him about
 *   sizeUp    seconds after that before he knows how tight it is. Until then he believes what you said, or hopes for the best
 *   lull      how many times slower all that gets when it has been quiet for long: no news, he thinks, is good news
 *   fright    seconds he stands on the brake, wheels locked, when he finds out too late
 *   stubborn  seconds before he believes his eyes when you told him the other way
 *   wary      radius (m) of the corner he half expects behind everything when he hears nothing. 0 = none, foot in
 *   sloppy    size of his misjudgements
 *   blind     speed through a muddy screen, m/s
 *   patience  seconds of silence before it gets to him
 *   react     fastest and slowest reaction to a call, s
 */
const SKILLS = {
  rookie: { grip: 0.52, brakes: 5, top: 25, room: 0.55, surprise: 0.65, sizeUp: 0.85, lull: 2.4, fright: 0.5, stubborn: 2.6, wary: 130, sloppy: 0.055, blind: 9.6, patience: 3.6, react: [0.24, 0.35], trust: 0.5 },
  mate: { grip: 0.63, brakes: 5.8, top: 31, room: 0.4, surprise: 0.7, sizeUp: 0.9, lull: 2.2, fright: 0.6, stubborn: 3.2, wary: 0, sloppy: 0.035, blind: 10.8, patience: 5, react: [0.2, 0.32], trust: 0.55 },
  works: { grip: 0.69, brakes: 6.6, top: 42, room: 0.25, surprise: 1.0, sizeUp: 1.2, lull: 1.7, fright: 0.65, stubborn: 4, wary: 0, sloppy: 0.025, blind: 12, patience: 5.5, react: [0.18, 0.26], trust: 0.6 },
};

/**
 * What nothing, "soft left", "left", "HARD left" and "U-turn left" make him picture: radius (m) and how far round (rad), on dry gravel.
 * Corners are called by how much you have to slow down for them, so on ice "HARD left" means a wider bend, taken at the same speed.
 */
const TOLD = [
  { r: 140, turn: 16 * DEG },
  { r: 104, turn: 24 * DEG },
  { r: 37, turn: 54 * DEG },
  { r: 21, turn: 102 * DEG },
  { r: 12.5, turn: 170 * DEG },
];
/** Radius of the arc he steers for each of those when he cannot see at all, m. The blur of verge going by does the rest. */
const BLIND_RADIUS = [140, 85, 38, 23, 13];
const FORGET = 7;          // s before an unused call is stale
const EARLY = 6;           // m before the bend that he starts turning for one he has been told about
const EITHER = 1.4;        // s. Two opposite calls closer together than this: could be a pair of corners, could be a correction

/** A U-turn is as tight as it is, whatever is under the wheels. The others are a matter of grip. */
const radiusOf = (level, grip) => (level > 3 ? TOLD[level].r : TOLD[level].r / grip);

/** m from which he makes out that the road bends, and m from which he can tell how tight. In the woods the trees say so as soon as he can
 *  see that far at all. But a white road in white snow, or sand in sand, is only a road that goes on somewhere, and by the sea all that light
 *  comes from in front. Third, how much of his
 *  courage that costs him when nobody helps: not much, he is a rally driver. In a desert it is all one to him, there is nothing to hit. Fourth, how much
 *  sooner than elsewhere he nods off when nobody talks: a straight that takes half a minute does that to people. */
const FLAT_LIGHT = { snow: [44, 24, 0.05, 1], dust: [58, 30, 0, 1.6], gulls: [56, 28, 0, 1] };

/** Things the car taught him on gravel. [speed m/s, value] */
const STEER_GAIN = [[8, 1.1], [11, 0.94], [14, 0.78], [17, 0.645], [20, 0.53], [24, 0.427], [28, 0.35], [40, 0.22]];  // turning you get for a given lock, against a car on rails
const STEER_MOST = [[8, 1], [10, 0.8], [12, 0.62], [14, 0.52], [18, 0.47], [24, 0.5], [30, 0.6]];                     // more lock than this only ploughs or spins
const PEDAL = [[1.5, 0], [3.4, 0.2], [4.95, 0.35], [6.35, 0.5], [7.72, 0.7], [8.74, 1]];                                // [slowing m/s^2, pedal]

function table(rows, x) {
  if (x <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i++) if (x <= rows[i][0]) return lerp(rows[i - 1][1], rows[i][1], (x - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]));
  return rows[rows.length - 1][1];
}
/** ... and what other roads change about it. Measured: the same lock turns the car a little less, useful lock and useful pedal shrink with the grip. */
const gainOn = (grip) => grip ** 0.2;
const pedalOn = (grip) => clamp(1.3 * grip - 0.3, 0.25, 1);
/** Braking, against gravel. On tarmac there is more to be had than he quite trusts. */
const brakesOn = (grip) => Math.min(grip, 1.18);
/** The corner he pictures for a level, or for something between two levels: curvature (1/m) and how far round. */
const pictured = (level, grip) => {
  const i = clamp(Math.floor(level), 0, TOLD.length - 2), t = level - i, a = TOLD[i], b = TOLD[i + 1];
  return { k: lerp(1 / radiusOf(i, grip), 1 / radiusOf(i + 1, grip), t), turn: lerp(a.turn, b.turn, t) };
};
/** Smooth curve through four equally spaced values. */
const spline = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

// ---------------------------------------------------------------- eyes

/**
 * What he has seen of the road. look() is the only way in: one metre of road at a time, never past visibleRoad().
 * What he saw stays here after mud covers the glass. That is memory, not peeking.
 */
class Eyes {
  /** @param {number} n samples in the stage */
  constructor(n) {
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n);
    this.yaw = new Float32Array(n); this.curv = new Float32Array(n); this.width = new Float32Array(n);
    /** how much the road holds, 1 = dry gravel. Snow, ice, tarmac: that shows */
    this.grip = new Float32Array(n);
    /** when he first saw each metre */
    this.since = new Float32Array(n);
    this.far = -1; this.here = 0; this.reach = 0;
  }
  /** @param {number} s */
  forget(s) { this.far = Math.max(-1, Math.floor(s) - 14); }

  /** @param {Run} run @param {number} now */
  look(run, now) {
    const { stage } = run;
    this.reach = visibleRoad(run);
    this.here = clamp(Math.floor(run.s), 0, stage.n - 1);
    const end = Math.min(stage.n - 1, Math.floor(run.s + this.reach));
    for (let i = this.far + 1; i <= end; i++) {
      this.x[i] = stage.px[i]; this.y[i] = stage.py[i]; this.z[i] = stage.pz[i];
      this.yaw[i] = stage.yaw[i]; this.curv[i] = stage.curv[i]; this.width[i] = stage.width[i]; this.grip[i] = stage.grip[i];
      this.since[i] = now;
      this.far = i;
    }
  }

  /** Trunks right beside the car, seen through any window, for getting out of a ditch. @param {Run} run @returns {{x:number, z:number, r:number}[]} */
  around(run) {
    const { stage, car } = run, { trees } = stage;
    return stage.treesNear(car.pos.x, car.pos.z, 13, _trunks).map((i) => ({ x: trees.x[i], z: trees.z[i], r: trees.r[i] }));
  }
}
const _trunks = [];

// ---------------------------------------------------------------- the road in his head

/** Positions, line and speeds along the road as he believes it runs. Indexed by metre of stage, or by node (every 5 m). */
class Picture {
  /** @param {number} n */
  constructor(n) {
    const m = n + IMAGINE + 24, q = Math.ceil(m / NODE) + 4;
    this.x = new Float32Array(m); this.z = new Float32Array(m); this.yaw = new Float32Array(m);
    this.curv = new Float32Array(m); this.width = new Float32Array(m); this.grip = new Float32Array(m).fill(1);
    /** how fast the road falls away under the wheels, 1/m, + = crest */
    this.hump = new Float32Array(m);
    /** radius he believes in where the corner is worse or better than it looks: a floor or a stand-in for curv */
    this.fear = new Float32Array(m);
    this.end = 0;
    this.off = new Float32Array(q);     // his line: metres right of the centre at each node
    this.nx = new Float32Array(q); this.nz = new Float32Array(q);
    this.lx = new Float32Array(q); this.lz = new Float32Array(q);
    this.most = new Float32Array(q);    // speed each node allows by itself
    this.plan = new Float32Array(q);    // speed there if he also has to slow down for what follows
  }
  wipe() { this.off.fill(0); this.fear.fill(0); this.curv.fill(0); this.hump.fill(0); }

  /** One more metre of real road has sunk in. */
  learn(eyes, i) {
    this.x[i] = eyes.x[i]; this.z[i] = eyes.z[i]; this.yaw[i] = eyes.yaw[i];
    this.curv[i] = eyes.curv[i]; this.width[i] = eyes.width[i]; this.grip[i] = eyes.grip[i];
    this.fear[i] = 0;
    // needs a few metres either side, so it is filled in slightly behind the last thing he took in
    const c = i - 4;
    if (c >= 4) this.hump[c] = -(eyes.y[i] - 2 * eyes.y[c] + eyes.y[c - 4]) / 16;
    for (let k = i - 3; k <= i; k++) if (k > 0) this.hump[k] = Math.max(0, this.hump[Math.max(0, c)]);   // a brow keeps falling until you see that it does not
  }

  /**
   * Make up the road after `from`.
   * @param {number} from last real metre
   * @param {number[][]} parts [length, curvature at its start, curvature at its end]
   */
  imagine(from, parts) {
    let i = Math.max(from, 0), part = 0, along = 0;
    const end = Math.min(this.x.length - 1, i + IMAGINE);
    const wide = this.width[i] || 4.7, grip = this.grip[i];
    while (i < end) {
      while (part < parts.length && along >= parts[part][0]) { along -= parts[part][0]; part++; }
      const p = parts[part];
      const k = p ? lerp(p[1], p[2], clamp01((along + 0.5) / p[0])) : 0;
      const mid = this.yaw[i] + k / 2;
      this.x[i + 1] = this.x[i] - Math.sin(mid); this.z[i + 1] = this.z[i] - Math.cos(mid);
      this.yaw[i + 1] = this.yaw[i] + k;
      this.curv[i + 1] = k; this.width[i + 1] = wide; this.grip[i + 1] = grip;
      this.hump[i + 1] = i < from + 6 ? Math.max(0, this.hump[from]) : 0;
      this.fear[i + 1] = 0;
      i++; along++;
    }
    this.end = end;
  }

  _place(j) {
    const i = Math.min(j * NODE, this.end), c = Math.cos(this.yaw[i]), s = Math.sin(this.yaw[i]);
    this.nx[j] = c; this.nz[j] = -s;
    this.lx[j] = this.x[i] + c * this.off[j]; this.lz[j] = this.z[i] - s * this.off[j];
  }

  /**
   * Pull the line taut like a rubber band between the edges of the road: wide in, close to the inside, wide out.
   * A few pulls per thought are enough, because he starts from the line he already had.
   * @param {number} here metre he is at @param {number} room m he leaves beside the car
   * @param {{side:number, from:number, to:number}} lean metres to the right he wants to be, from which metre to which
   */
  thread(here, room, lean) {
    const { off, lx, lz, nx, nz } = this;
    const j0 = Math.max(2, Math.ceil((here + 3) / NODE)), j1 = Math.floor(this.end / NODE) - 2;
    for (let j = j0 - 2; j <= j1 + 2; j++) { if (j > j1) off[j] = 0; this._place(j); }
    for (let pull = 0; pull < 14; pull++) {
      for (let j = j0; j <= j1; j++) {
        const i = j * NODE, limit = Math.max(0.25, this.width[i] / 2 - HALF_CAR - room);
        const ax = (4 * (lx[j - 1] + lx[j + 1]) - lx[j - 2] - lx[j + 2]) / 6 - lx[j];
        const az = (4 * (lz[j - 1] + lz[j + 1]) - lz[j - 2] - lz[j + 2]) / 6 - lz[j];
        let to = (off[j] + ax * nx[j] + az * nz[j]) * 0.996;
        if (i > lean.from && i < lean.to) to += (lean.side - to) * 0.06;
        to = clamp(to, -limit, limit);
        lx[j] += nx[j] * (to - off[j]); lz[j] += nz[j] * (to - off[j]);
        off[j] = to;
      }
    }
  }

  /**
   * How fast each bit may be taken, then backwards: how fast he may be now and still make all of it.
   * For corners that are only a rumour so far he counts on braking harder than he likes to.
   * @param {number} here @param {number} known @param {number} dare share of the grip @param {number} brakes m/s^2 on gravel @param {number} bold m/s^2 @param {number} top m/s
   */
  pace(here, known, dare, brakes, bold, top) {
    const { lx, lz, most, plan } = this;
    const j0 = Math.max(1, Math.floor(here / NODE) - 1), j1 = Math.floor(this.end / NODE) - 1;
    for (let j = j0; j <= j1; j++) {
      const i = j * NODE, grip = dare * this.grip[i];
      const ax = lx[j] - lx[j - 1], az = lz[j] - lz[j - 1], bx = lx[j + 1] - lx[j], bz = lz[j + 1] - lz[j];
      const cx = ax + bx, cz = az + bz;
      const k = (2 * Math.abs(ax * bz - az * bx)) / (Math.hypot(ax, az) * Math.hypot(bx, bz) * Math.hypot(cx, cz) || 1);
      const believed = this.fear[i] < 0 ? Math.min(k, -this.fear[i]) : Math.max(k, this.fear[i]);
      // Over a brow the car goes light, and what grip there is goes with it, until the springs have settled ten metres later.
      // So a corner right behind one has to be slow enough to stay on the ground. If the road looks straight: who cares, fly.
      const light = Math.max(this.hump[i], 0.85 * this.hump[Math.max(0, i - NODE)], 0.6 * this.hump[Math.max(0, i - 2 * NODE)]);
      most[j] = Math.min(top, Math.sqrt((grip * G) / Math.max(1e-4, believed + grip * light * clamp01(believed * 160))));
    }
    let real = top, rumour = top;
    for (let j = j1; j >= j0; j--) {
      // There are no brakes in the air, nor for a moment after it. So what comes shortly after a hump is braked for before the hump.
      let hump = this.hump[j * NODE];
      for (let back = 1; back <= 3 && j > back; back++) hump = Math.max(hump, this.hump[(j - back) * NODE]);
      const load = clamp(1 - (Math.min(real, rumour) ** 2 * hump) / G, 0.08, 1.2) * NODE * brakesOn(this.grip[j * NODE]);
      real = Math.min(top, Math.sqrt(real * real + 2 * brakes * load)); rumour = Math.min(top, Math.sqrt(rumour * rumour + 2 * bold * load));
      if (j * NODE > known) rumour = Math.min(rumour, most[j]); else real = Math.min(real, most[j]);
      plan[j] = Math.min(real, rumour);
    }
    this.j0 = j0; this.j1 = j1;
  }

  /** @param {number} s @returns {number} speed he wants at s */
  speedAt(s) {
    const f = clamp(s / NODE, this.j0, this.j1 - 0.001), j = Math.floor(f);
    return lerp(this.plan[j], this.plan[j + 1], f - j);
  }
  /**
   * How hard he would have to brake, from now on, to be in time for everything he believes is coming, m/s^2.
   * @param {number} s @param {number} v @param {number} [spare] m/s that he does not mind being over
   */
  shortfall(s, v, spare = 0) {
    let worst = 0;
    // 80 m is far enough on gravel. Flat out through a desert, or on ice, it is not
    const far = 16 + Math.max(0, v - 31) * 1.4 + 20 * Math.max(0, 0.95 - this.grip[Math.round(s)]);
    for (let j = Math.max(this.j0, Math.ceil((s + 3.5) / NODE)); j <= Math.min(this.j1, this.j0 + far); j++) {
      const m = this.most[j] + spare;
      if (m < v) worst = Math.max(worst, (v * v - m * m) / (2 * (j * NODE - s)));
    }
    return worst;
  }
  /** Speed the road itself allows at s, never mind what follows. @param {number} s */
  mostAt(s) { return this.most[clamp(Math.round(s / NODE), this.j0, this.j1)]; }
  /** How light the car is about to get on a brow at this speed: 0 = not at all, 1 = it will fly. @param {number} s @param {number} v @param {number} [ahead] s */
  brow(s, v, ahead = 0.45) {
    let most = 0;
    for (let i = Math.floor(s), end = Math.min(this.end, s + 3 + v * ahead); i <= end; i += 2) most = Math.max(most, this.hump[i]);
    return smoothstep(0.55, 0.95, (v * v * most) / G);
  }
  /** Metres right of the centre his line runs at s. @param {number} s */
  offAt(s) {
    const q = clamp(s, 0, this.end - 1.001) / NODE, j = Math.floor(q);
    return spline(this.off[Math.max(0, j - 1)], this.off[j], this.off[j + 1], this.off[j + 2], q - j);
  }
  /** Where his line is at s. @param {number} s @param {{x:number, z:number}} out @param {number} [off] or any other line, m right of centre */
  lineAt(s, out, off = this.offAt(s)) {
    const f = clamp(s, 0, this.end - 1.001), i = Math.floor(f), t = f - i, a = lerp(this.yaw[i], this.yaw[i + 1], t);
    out.x = lerp(this.x[i], this.x[i + 1], t) + Math.cos(a) * off;
    out.z = lerp(this.z[i], this.z[i + 1], t) - Math.sin(a) * off;
    return out;
  }
}

// ---------------------------------------------------------------- what you told him

/**
 * One corner he has been told about.
 * @typedef {{ dir: Dir, level: number, heard: number, first: number, urgent?: boolean, more?: number, blind?: boolean, spent?: boolean }} Note
 *   level 1..3 = how many times you said it, 4 = hairpin. heard = latest mention, first = first mention (his clock, s)
 *   urgent = you only said it when he should have been braking already, more = shouted again when he was in it,
 *   blind = said while he could not see, or right after a bend: perhaps a corner and perhaps not, spent = he has already turned the wheel for it
 */
/**
 * One bend he has made out with his own eyes.
 * @typedef {{ from: number, dir: Dir, seen: number, note: Note | null, wrong: Note | null, late: boolean, turned: number, done: number, tight: number, feel: number, hand: boolean, met: number, shock: boolean, slow: number, open: boolean, lulled: number, gentle?: boolean }} Bend
 *   seen = when it came into view, met = when he took it in, feel and slow = how well he judges this one, open = you said it went straight on, lulled = how long it had been quiet, gentle = he can see all of it, and it is an easy one. note = the call he thinks was about it. wrong = the call that said the opposite.
 *   turned = rad of it behind him, done = the same as a share of the whole, tight = 1/m, tightest so far
 */

class Notes {
  constructor() { /** @type {Note[]} */ this.list = []; }
  wipe() { this.list.length = 0; }

  /**
   * The same direction again makes the last corner bigger, or reminds him of it. The other direction is one more corner.
   * @param {Dir} dir @param {number} level @param {number} now
   * @param {boolean} [blind] said while he could not see, or right after a bend: perhaps a corner, perhaps not
   */
  add(dir, level, now, blind = false) {
    const { list } = this;
    const last = list[list.length - 1];
    if (last && last.dir === dir) { last.level = Math.max(last.level, level); last.heard = now; return last; }
    /** @type {Note} */
    const note = { dir, level, heard: now, first: now, blind };
    list.push(note);
    if (list.length > 4) list.shift();
    return note;
  }

  /**
   * Which call is about a bend going this way? The first one he is waiting for. Or the last thing you said, if the first came
   * straight before it ("left, no, right!" and "left, then right" sound the same to him) or is getting old with nothing to show for it.
   * @param {number} dir @param {number} now @returns {number} index, -1 = none
   */
  match(dir, now) {
    const { list } = this, last = list.length - 1, a = list[0], b = list[last];
    if (!a) return -1;
    if (a.dir === dir) return 0;
    return last > 0 && b.dir === dir && (b.first - a.heard < EITHER || now - a.heard > 2) ? last : -1;
  }

  /** @param {number} now @returns {number} how many corners you promised that never came */
  fade(now) {
    let broken = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const n = this.list[i];
      // things further down the list have not had their turn yet, so they last a bit longer
      if (now - n.heard <= FORGET + Math.min(i, 2) * 2.5 && now - n.first <= 11) continue;
      if (!n.blind) broken++;
      this.list.splice(i, 1);
    }
    return broken;
  }
}

// ---------------------------------------------------------------- one mouth

class Mouth {
  /** @param {Rng} rng @param {import('../types').Place} place some things are only said in one country */
  constructor(rng, place) {
    this.rng = rng; this.place = place;
    /** @type {Map<string, number>} when each line, and each kind of line, was last used */
    this.used = new Map();
    this.wipe();
  }
  wipe() { this.until = -1; this.priority = 0; /** @type {import('../types').Utterance | null} */ this.out = null; }

  /**
   * Say something, if his mouth is free (or this matters more) and he has not only just said that kind of thing.
   * @param {string | string[]} what a line ('drv.wreck.e'), a kind of line ('drv.ask'), or a choice of those
   * @param {number} priority @param {number} now
   * @param {number} rest  s before he may say this kind of thing again
   * @param {number} [pause] s of quiet he wants before it
   */
  say(what, priority, now, rest, pause = 0) {
    if (now < this.until + pause && !(priority > this.priority)) return false;
    const kinds = Array.isArray(what) ? what : [what], ago = (id) => now - (this.used.get(id) ?? -99);
    const kind = kinds[0].replace(/\.[a-z]$/, '');
    if (ago(kind) < rest) return false;
    const fresh = recorded(kinds.flatMap((k) => local(k, this.place))).filter((id) => ago(id) > 25);
    const own = fresh.filter(isLocal), line = fresh.length ? exactly(this.rng.pick(own.length && this.rng.chance(0.5) ? own : fresh), priority) : null;
    if (!line) return false;
    this.used.set(line.id, now); this.used.set(kind, now);
    this.out = line; this.until = now + line.duration; this.priority = priority;
    return true;
  }
}

// ---------------------------------------------------------------- the man himself

/** One bit of a three-point turn: left of want metres to go. @typedef {{ gear: 1 | -1, steer: number, left: number, want: number, since: number }} Move */

/** @implements {AiDriverContract} */
export class AiDriver {
  /**
   * @param {import('../types').Stage} stage
   * @param {{ skill?: import('../types').Skill, seed?: number }} [options]
   */
  constructor(stage, { skill = 'mate', seed = 1 } = {}) {
    this.me = SKILLS[skill] ?? SKILLS.mate;
    // two streams, so that what he says never changes how he drives
    this.rng = new Rng(Math.imul(seed + 1, 2654435761));
    this.mouth = new Mouth(new Rng(Math.imul(seed + 7, 1597334677)), stage.place);
    this.eyes = new Eyes(stage.n);
    this.picture = new Picture(stage.n);
    this.notes = new Notes();
    this.forks = forksOf(stage);
    const [makesOut, judges, shy, drowsy] = FLAT_LIGHT[stage.place.glass] ?? [999, 999, 0, 1];
    this.makesOut = makesOut; this.judges = judges; this.shy = shy; this.drowsy = drowsy;
    /** @type {import('../types').DriverPose} */
    this.pose = { lookYaw: 0, lookPitch: 0, panic: 0, handbrakeHand: false };
    this._out = { input: { steer: 0, throttle: 0, brake: 0, handbrake: false }, say: /** @type {import('../types').Utterance | null} */ (null) };
    this.now = 0;              // his own clock. It never goes back, not even on a restart.
    this.greeted = false; this.wreckedLast = false;
    this._clean(stage.spawnS);
  }

  /** @param {Run} run */
  reset(run) {
    this._clean(run.s);
    this.eyes.look(run, this.now - 4);       // the road in front of the bonnet is no news to him
  }

  /** @param {number} s */
  _clean(s) {
    const { me } = this;
    this.tick = 0; this.speed = 0;
    this.eyes.forget(s); this.picture.wipe(); this.notes.wipe(); this.mouth.wipe();
    this.known = Math.max(0, Math.floor(s) - 14) - 1;      // last metre of road that has sunk in
    /** @type {Bend[]} bends he has made out and not finished, nearest first */
    this.bends = [];
    this.bending = 0;            // direction the road was going at `known`
    this.fooled = false;         // sees a bend, still believes it goes the way you said
    /** two roads, and nobody has told him which. at: where the right one turns off, since: when he saw that, dared: metres he goes down the other one before he admits it @type {{ at: number, since: number, dared: number } | null} */
    this.torn = null;
    this.outline = { at: -1, since: 0 };   // the bend he is making out in flat light, and since when
    this.astray = 0;             // m off the road
    this.sentBack = -99;         // when you told him that this is not it
    this.awake = this.rng.range(0.78, 1.28);
    /** @type {{ call: Call, at: number }[]} */
    this.inbox = [];
    /** 0..1, how hard he dares to drive on your word. Right calls in good time earn it. lastBend and trust are also read by callbook.js */
    this.trust = me.trust;
    /** 0..1, whether what you say is true. Being late is not lying */
    this.faith = 0.75;
    /** how much you exaggerate: levels he takes off when you shout, and past about 1 he stops listening */
    this.wolf = 0;
    this.lies = 0;               // times it went the other way, lately
    this.noise = 0;              // taps lately. Nobody can listen to a machine gun
    this.alarm = { first: -99, until: -1 };   // "brake!" and he has not seen why yet
    this.nerves = 0; this.panic = 0;
    this.quiet = 0;              // s since he last knew what was coming
    this.lastCall = -99;         // when you last said anything that made sense
    this.lastWord = this.now;    // when he last heard your voice, or GO
    this.blind = 0; this.blindFor = 0; this.sawNothing = false; this.held = 0;
    /** @type {{ dir: Dir, level: number, until: number } | null} lock he is holding because you said so and he cannot see */
    this.lock = null;
    this.flinch = 0;             // curvature: grass under one side, steer away
    this.dab = { until: -1, gas: 1, pedal: 0 };
    this.lean = { side: 0, until: -1, room: me.room };
    this.muddle = 0; this.told = { say: 0, at: -99 };
    /** the shout he is hearing and what he takes it to be about @type {{ dir: number, at: number, bend: Bend | null, note: Note | null }} */
    this.shout = { dir: 0, at: -99, bend: null, note: null };
    this.slow = { until: -1, cap: 99, pedal: 0 };
    this.scared = -1;
    this.open = -1; this.openFrom = 0;   // until when he believes it goes straight on, and from where
    this.careful = { until: -1, r: 40 };
    this.brace = { kind: '', until: -1 };
    this.hold = 1;               // grip of the road he is on. He feels it through the seat
    this.turning = 0;            // curvature he has been steering lately, 1/m
    this.steer = 0; this.gas = 0; this.pedal = 0; this.braking = false; this.handTime = 0;
    this.mood = 0; this.hand = 0;
    /** @type {Move | null} */
    this.move = null; this.trouble = 0; this.still = 0;
    /** @type {Move[]} what comes after this one */
    this.moves = [];
    this.boxed = true;
    this.stumped = 0;            // moves that did not work since he got into trouble
    this.down = 9;               // s since all four wheels were last off the ground
    /** @type {{ what: string | string[], priority: number, at: number, rest: number } | null} something he is about to say */
    this.thought = null;
    this.answered = -99; this.answer = false; this.doorOpen = 0; this.mapDown = 0;
    this.glance = -1; this.wreckAt = -1; this.wreckKind = 'tree'; this.foundTree = true; this.helloAt = 0.12; this.blip = 0; this.lastWrong = null; this.lastBend = null;
    const i = this._out.input; i.steer = 0; i.throttle = 0; i.brake = 0; i.handbrake = false;
  }

  // -------------------------------------------------------------- hearing

  /** @param {Call} call @param {Run} _run */
  hear(call, _run) {
    const [fast, slow] = this.me.react;
    this.inbox.push({ call: { ...call }, at: this.now + this.rng.range(fast, slow) });
  }

  /** What he makes of a call, once it has gone in. */
  _heed(call, run) {
    const { now, notes, belief } = this, level = call.hairpin ? 4 : call.strength, dir = /** @type {Dir} */ (call.dir);
    this.quiet = 0; this.lastWord = now;
    if (this._muddled(call)) return;
    this.lastCall = now;
    if (call.kind === 'turn' && dir) {
      this.open = -1;
      const blind = this.blind > 0.5, { shout } = this, louder = shout.dir === dir && now - shout.at < 0.9;
      if (blind) this._lockOn(dir, level);
      // "left-left-LEFT" is one shout. All of it is about the same corner.
      if (louder && shout.note) { shout.note.level = Math.max(shout.note.level, level); shout.note.heard = now; }
      else if (louder && shout.bend && this._couldMean(shout.bend, level)) this._claim(shout.bend, level, run, true);
      else {
        // "left... no, RIGHT!" while he is staring at a right-hander and wondering: that settles it
        if (this.fooled && this.eyes.curv[Math.min(this.known + 1, this.eyes.far)] * dir > 0) notes.wipe();
        const done = this.lastBend, after = !!done && done.dir === dir && !done.note && now - done.at < 1.3 && level < 3;
        shout.bend = this.bends.find((x) => x.dir === dir && this._couldMean(x, level)) ?? null; shout.note = null;
        if (shout.bend) this._claim(shout.bend, level, run);
        else {
          // Too late, that was the one, he says. But he keeps it in mind: perhaps there is another one coming
          if (after) this.thought = { what: 'drv.late', priority: 2, at: now + 0.2, rest: 9 };
          if (!blind || level > 1) shout.note = notes.add(dir, level, now, blind || after);
        }
      }
      shout.dir = dir; shout.at = now;
      // A shout does something to the car at once, whatever else it means: the foot comes up, the nose moves over.
      this.dab = { until: now + [0, 0.22, 0.3, 0.34, 0.36][level] * belief, gas: [0, 0.5, 0.15, 0, 0][level], pedal: [0, 0, 0, 0.24, 0.32][level] };
      this.lean = { side: dir * [0, 0.45, 0.8, 1, 1][level] * belief, until: now + 2.4, room: this.me.room };
      this._plan('ack', level, dir);
    } else if (call.kind === 'keep' && dir) {
      this.lean = { side: -dir * 1.4, until: now + 4, room: 0.1 };
      this.dab = { until: now + 0.2, gas: 0.6, pedal: 0 };
      if (this.blind > 0.5) this.lock = { dir, level: 1, until: now + 0.6 };
      this._plan('keep', 1, dir);
    } else if (call.kind === 'straight' || call.kind === 'go') {
      this.lock = null;
      this.open = now + (call.kind === 'go' ? 3.2 : 2.6); this.openFrom = run.s;
      this.dab.until = this.slow.until = this.careful.until = -1;
      this.nerves *= 0.3;
      this._plan(call.kind, 1, 0);
    } else if (call.kind === 'brake') {
      const v = Math.max(0, run.car.speed), n = call.strength;
      // off the road "stop", "wrong way" and "go back" all mean the same: this is not it
      if (this.astray > 0.5) this.sentBack = now;
      // one "brake!" always gets something. A tenth one in a row, with nothing there, does not.
      const heed = now - this.alarm.until > 1 ? Math.max(0.6, belief) : belief;
      if (now > this.alarm.until) this.alarm.first = now;
      this.alarm.until = now + 4;
      this.slow = { until: now + (0.7 + 0.3 * n) * heed, cap: [0, Math.max(9, v * 0.72), Math.min(12, v * 0.6), 6.5][n], pedal: [0, 0.32, 0.6, 1][n] };
      this.careful = { until: now + 4.5 * heed, r: [0, 42, 28, 17][n] };
      this.open = -1;
      this._plan('brake', n, 0);
    } else {
      this.brace = { kind: call.kind, until: now + 6 };
      this.dab = { until: now + 0.25, gas: 0.35, pedal: 0 };
      this._plan(call.kind, 1, 0);
    }
  }

  /** Left right straight left right, or one key like a machine gun: he stops listening and wants to know which it is. */
  _muddled(call) {
    const { now } = this, say = call.kind === 'turn' ? call.dir : call.kind === 'straight' || call.kind === 'go' ? 0 : null;
    if (this.blind > 0.5) return false;                            // while he cannot see, left-straight-left is just what he needs
    this.noise++;
    if (say !== null) {
      if (say !== this.told.say && now - this.told.at < 2.6) this.muddle += say && this.told.say ? 1 : 0.7;
      this.told = { say, at: now };
    }
    if (this.muddle < 2.3 && this.noise < 12) return false;
    this.muddle = 1.2; this.noise = 6;
    this.notes.wipe();
    this.lock = null; this.open = this.slow.until = this.careful.until = -1;
    this._learn(-0.2, -0.3);
    this.thought = { what: ['drv.ask.a', 'drv.ask.b'], priority: 3, at: now + 0.2, rest: 3 };
    this.glance = now + 0.9;
    return true;
  }

  /** "Left", and there is a left in front of him: that must be the one. louder = the same shout going on */
  _claim(b, level, run, louder = false) {
    const { now } = this;
    if (!b.note) {
      const v = Math.max(0, run.car.speed), grip = this.eyes.grip[b.from], slow = Math.sqrt(this.me.grip * grip * G * radiusOf(level, grip)), gap = b.from - run.s;
      // is there still time to use it?
      b.late = gap < 4 || (v * v - slow * slow) / (2 * gap) > this.me.brakes * brakesOn(grip) * 0.9;
      b.note = { dir: b.dir, level: 0, heard: now, first: now };
    }
    // Said again when he is already in it: he does it, but it does not count as having called it wrong in the first place.
    if (b.note.level && this.eyes.here >= b.from && !louder) b.note.more = Math.max(b.note.more ?? 0, level);
    else b.note.level = Math.max(b.note.level, level);
    b.note.urgent = b.late;
    if (b.note.level > 1) this.scared = Math.min(this.scared, now + 0.08);     // and it gets him off the brake and onto the wheel
  }

  /** Could "left" be about the left he is already looking at, or already in? */
  _couldMean(b, level) {
    const { eyes } = this, grip = eyes.grip[b.from];
    if (b.note && b.done > 0.6) return false;                    // you called that one, and he is nearly round it
    const seenEnd = b !== this.bends[this.bends.length - 1] || (this.known > b.from + 8 && Math.abs(this.picture.curv[this.known]) < BEND);
    let tight = 0;
    for (let i = b.from; i <= this.known && eyes.curv[i] * b.dir > BEND; i++) tight = Math.max(tight, Math.abs(eyes.curv[i]));
    if (seenEnd && level > 1 && tight < grip / 70) return false;    // nobody shouts about a bend you can take flat: it must be the next one
    if (eyes.here > b.from - 4 || !seenEnd) return true;         // in the middle of it, "left! LEFT!" means more, not another one
    return level < 3 || tight > grip / 36;
  }

  /** Cannot see: "left" means wind on left, now. */
  _lockOn(dir, level) {
    const { notes, now } = this;
    const same = this.lock && this.lock.dir === dir;
    let n = same ? Math.max(level, this.lock.level - 1) : level;
    // "left left left" before the mud, "left!" in it: that is the same corner
    const [head] = notes.list;
    if (head && head.dir === dir && !head.spent) { n = Math.max(n, head.level); head.spent = true; }
    this.lock = { dir, level: n, until: now + 1.45 + 0.15 * n };
    this.lastCall = now;
  }

  /** The level he takes a call for. Less than you said if you always shout. More if you only start shouting at the last moment. @param {Note} n */
  _worth(n) {
    const level = Math.max(n.level, n.more ?? 0);
    return clamp(level + (n.urgent && level < 3 ? 1 : 0) - (level > 1 ? Math.min(1, this.wolf) : 0), 1, 4);
  }
  /** How much your word counts, 0..1. He forgives a mistake or two. Lie to him, or shout HARD at every bend, and he drives by eye. */
  get belief() { return smoothstep(0, 0.4, this.faith) * (1 - smoothstep(0.75, 1.35, this.wolf)); }
  /** Learn from how a call turned out. @param {number} trust @param {number} faith both are changes */
  _learn(trust, faith) { this.trust = clamp01(this.trust + trust); this.faith = clamp01(this.faith + faith); }

  /** 1 while you keep talking, up to me.lull when he has not heard a word for a long time. Somebody who shouts the wrong side again and again is no help
   *  either: half his head is busy with working out what you could have meant. */
  get lulled() { return lerp(1, this.me.lull, Math.max(smoothstep(6, 13, (this.now - this.lastWord) * this.drowsy), smoothstep(1.5, 4, this.lies), smoothstep(0.25, 0.05, this.faith))); }

  // -------------------------------------------------------------- thinking, 30 times a second

  /** @param {Run} run @param {number} dt since the last thought */
  _think(run, dt) {
    const { eyes, picture, notes, me, now } = this;
    const view = eyes.reach;
    this.speed = Math.max(0, run.car.speed); this.astray = run.offRoad;
    if (now > this.glance) eyes.look(run, now);                  // nobody sees the road while he glares at the navigator
    else eyes.here = clamp(Math.floor(run.s), 0, eyes.far);
    if (this.brace.kind === 'jump' && (run.car.airTime > 0.1 || eyes.reach > view + 24)) this.brace.kind = '';   // over the brow: that was it
    const clear = glassClarity(run.cabin);
    this.blind = 1 - smoothstep(0.12, 0.36, clear);
    this.blindFor = this.blind > 0.5 ? this.blindFor + dt : 0;
    if (this.blind <= 0.5) this.lock = null;
    const broken = notes.fade(now);
    if (broken) this._learn(-0.09 * broken, -0.17 * broken);       // you promised him a corner
    if (this.alarm.first > 0 && now > Math.min(this.alarm.until, this.alarm.first + 5)) { this.alarm.first = -99; this._learn(-0.06, -0.14); }
    this.muddle = Math.max(0, this.muddle - dt * 0.13); this.noise = Math.max(0, this.noise - dt * 2);
    this._takeIn();
    this._follow(eyes.here);
    this._worry(run, dt);

    // slow drifts of mood, so that no two runs are the same
    this.mood = damp(this.mood, 0, 0.5, dt) + this.rng.gauss() * me.sloppy * 0.5 * Math.sqrt(dt);
    this.hand = damp(this.hand, 0, 1.2, dt) + this.rng.gauss() * me.sloppy * 3.2 * Math.sqrt(dt);

    this._imagine();
    const here = Math.min(eyes.here, this.known);
    // Getting over to one side is for the straight before a corner, not for the corner, and not for the moment before a jump.
    const v = Math.max(0, run.car.speed), b = this.bends[0], { lean } = this;
    const leaning = now < lean.until && (!b || b.from - run.s > v * 1.1) && picture.brow(run.s, v, 1.8) < 0.3;
    picture.thread(here, leaning ? lean.room : me.room, { side: leaning ? lean.side : this.hand, from: here + (leaning ? v * 0.7 : 0), to: here + (leaning ? 55 : 200) });

    const trust = this.trust, feel = this.bends[0]?.feel ?? 1;
    // a wide road that goes on for ever: anybody puts his foot down there
    const { shy } = this;
    const wide = smoothstep(5.8, 7.4, eyes.width[here]) * smoothstep(60, 120, eyes.reach) * (shy ? trust : 1);
    let top = me.top * lerp(1, Math.max(1, WIDE_OPEN / me.top), wide) * lerp(0.88 - shy, 1, trust) * (1 - 0.08 * this.nerves);
    // nobody goes flat out on ice for long
    const hold = Math.min(1, eyes.grip[here]);
    top = Math.min(top, WIDE_OPEN * Math.sqrt(hold));
    // Where there is little to hit he cannot tell a bad navigator by the trees, so there he goes by what your word has been worth.
    // As long as there is a word, and he believes it: with nobody to go by, or with somebody who lies to him, he keeps his foot in, as everywhere.
    // Unless he is the careful sort
    const minds = this.makesOut === 999 ? 0 : me.wary ? 1 : now - this.lastCall < 20 && this.lies < 1 ? this.belief : 0;
    const doubt = lerp(1, lerp(0.66, 1, smoothstep(0, 0.5, trust)), minds);
    top *= doubt;
    if (clear < 0.95) {
      // through mud he goes about as fast as he can see
      const metres = Math.max(2, 4 + 150 * clear * clear);
      top = Math.min(top, lerp(Math.sqrt(2 * me.brakes * metres + me.blind * me.blind), this._blindSpeed(), this.blind));
    }
    // this is where good calls show: braking later, more speed through everything
    // Only not on ice, where nobody has anything to spare
    const bonus = lerp(1, 1.1, smoothstep(0.5, 0.6, hold)), grip = me.grip * doubt * lerp(0.89 - shy, bonus, trust) * (1 + this.mood) * feel * hold ** 0.1 * (now < this.open ? 1.03 : 1);
    picture.pace(here, this.known, grip, me.brakes * lerp(0.88, 1.13, trust), me.brakes * lerp(1, 1.3, trust), top);
  }

  _blindSpeed() {
    const { me, lock } = this;
    if (lock) return me.blind * [1, 1.02, 0.96, 0.86, 0.68][lock.level];
    return me.blind * (this.now < this.open ? 1.18 : 1);
  }

  /** Seeing is one thing, taking it in is another. What you told him decides how long it takes. */
  _takeIn() {
    const { eyes, notes, me, now } = this;
    this.fooled = false;
    while (this.known < eyes.far) {
      const i = this.known + 1, k = eyes.curv[i], dir = Math.abs(k) > BEND ? Math.sign(k) : 0;
      let from = eyes.since[i], wait = 0.1;
      if (dir && dir !== this.bending) {
        // a bend is not a bend until there are a few metres of it to look at
        const enough = Math.min(i + 6, this.eyes.since.length - 1);
        if (eyes.far < enough) break;
        from = eyes.since[enough];
        const told = this.belief > 0.3 && notes.match(dir, now) >= 0;
        if (this.makesOut < 999) {
          // whoever knows what to look for finds it sooner
          if (i - eyes.here > this.makesOut * (told ? 1.7 : 1)) break;
          if (this.outline.at !== i) this.outline = { at: i, since: now };
          from = Math.max(from, this.outline.since);
        }
        const other = !told && this._otherWay(i, this.belief < 0.3 ? 0 : notes.list[0]?.dir ?? 0);
        if (told || (!other && notes.match(dir, now) >= 0)) wait = lerp(me.surprise * this.awake, 0.14, this.belief);
        else if (notes.list.length && this.belief > 0.3) {
          // You said the other way. He believes you until it has stared him in the face for a while, or he is in it.
          wait = other ? (this._admits(i) ? 0 : Infinity) : eyes.here - i > lerp(-3, 6, this.belief) || this._sent ? 0 : this._junction(i) ? Infinity : me.stubborn * lerp(0.4, 1.2, this.belief);
          this.fooled = true;
        } else if (other) wait = this._admits(i) ? 0 : Infinity;
        else wait = me.surprise * this.awake * this.lulled * (now < this.open ? lerp(1, 1.4, this.belief) : 1);
      }
      if (now - from < wait) break;
      if (this.fooled) for (let q = Math.max(0, i - EARLY); q < i; q++) this.picture.learn(eyes, q);   // rub out the corner that is not there
      this.fooled = false;
      if (dir && dir !== this.bending) this._meet(i, /** @type {Dir} */ (dir), from);
      this.bending = dir;
      this.known = i;
      this.picture.learn(eyes, i);
    }
  }

  /**
   * Where the road turns at i, does something else go the way he would rather believe? told: the side he was told, 0 = nothing.
   * With no word from anybody that is whatever goes straight on.
   */
  _otherWay(i, told) {
    return this.forks.some((f) => Math.abs(f.s - i) < 16 && (told ? Math.sign(f.way) === told && Math.abs(f.way) > 0.6 : Math.abs(f.way) < 0.6));
  }
  /** A crossing: from the approach nobody can tell which of the ways out is the road. */
  _junction(i) { return this.forks.some((f) => Math.abs(f.s - i) < 16); }
  /** "Go back!", and he is off the road: then he need not find out for himself */
  get _sent() { return this.now - this.sentBack < 5 && this.astray > 0.5; }
  /** Two roads. He takes the wrong one, and it takes him a while to see that nobody else has. Any word from you settles it sooner. */
  _admits(i) {
    const { torn, now } = this;
    if (this._sent) return true;
    if (torn?.at !== i) {
      if (i - this.eyes.here > 5 + 1.7 * this.speed) return false;       // still far off: somebody will say something
      this.torn = { at: i, since: now, dared: this.rng.range(5, 13) * this.lulled * (1 + 0.4 * Math.min(2, this.lies)) };
      if (!this.notes.list.length) {
        this.thought = { what: 'drv.fork', priority: 4, at: now + 0.1, rest: 6 };
        this.glance = now + 0.6;
      }
      return false;
    }
    return this.astray > torn.dared || (this.speed < 3 && (this.astray > 2 || this.eyes.here > i - 3));      // standing there, he can take his time
  }

  /** A new bend has sunk in. Which call was that? */
  _meet(from, dir, seen) {
    const { notes } = this, { list } = notes, n = notes.match(dir, this.now);
    /** @type {Bend} */
    const bend = {
      from, dir, seen, note: null, wrong: null, late: false, turned: 0, done: 0, tight: 0, hand: false, shock: false,
      open: this.now < this.open && from - this.openFrom < 1.8 * this.speed,
      lulled: n < 0 ? this.lulled : 1, met: Math.min(this.now, seen + 2), feel: 1 + this.rng.gauss() * this.me.sloppy, slow: this.rng.range(0.75, 1.25),
    };
    if (n >= 0) {
      bend.note = list.splice(0, n + 1)[n];
    } else if (list.length && list[0].first < seen - 0.2) {
      // you said the other way, before he could have known better
      bend.wrong = list.shift();
      this._wronged(bend);
    }
    this.bends.push(bend);
    this.awake = this.rng.range(0.78, 1.28);                     // some bends he spots sooner than others
  }

  /** Keep track of the bend he is in, and close it when it is behind him. */
  _follow(here) {
    const { eyes, bends } = this, b = bends[0];
    if (!b || here < b.from) return;
    b.turned = Math.abs(eyes.yaw[here] - eyes.yaw[b.from]);
    b.tight = Math.max(b.tight, eyes.curv[here] * b.dir);
    let end = here;
    while (end < this.known && eyes.curv[end] * b.dir > BEND) end++;
    const whole = end < this.known ? Math.abs(eyes.yaw[end] - eyes.yaw[b.from]) : Math.max(b.turned * 1.25, b.note ? pictured(this._worth(b.note), eyes.grip[b.from]).turn : 1);
    b.done = Math.min(b.turned / (whole || 1), end < this.known ? 1 : 0.5);     // not half way as long as he cannot see the end of it
    if (here > b.from + 6 && eyes.curv[here] * b.dir <= BEND) { bends.shift(); this._judge(b); }
  }

  /** How good was that call? This is what trust is made of. */
  _judge(b) {
    // by how it felt, which is how the map grades them too: the same bend is harder on snow. Nor has anybody lied who calls what the map shows
    const { now } = this, r = 1 / Math.max(b.tight, 1e-4), real = gradeOf(r, b.turned, this.eyes.grip[b.from + 6]), looks = gradeOf(r, b.turned);
    this.lastBend = { real, looks, dir: b.dir, note: b.note, wrong: b.wrong, late: b.late, at: now };
    if (!real) return;
    if (b.wrong) this._learn(-0.2, 0);
    else if (b.open) this._learn(-0.15, real >= 2 ? -0.25 : 0);                    // "straight", you said
    else if (!b.note) this._learn(real >= 2 ? -0.12 : -0.02, 0);                   // nobody said anything
    else {
      const off = b.note.level - real, right = off === 0 || (off === -1 && real === 4), looked = off < 0 && !right && b.note.level === looks;
      this.wolf = clamp(this.wolf + (off > 1 ? 0.45 : off > 0 ? 0.35 : -0.25), 0, 1.6);
      if (b.late) this._learn(this.trust > 0.35 ? -0.06 : 0, right || looked ? 0.08 : 0);    // true, and no use
      else if (looked) this._learn((0.45 - this.trust) * 0.25, 0.1);               // true as far as it goes. But whoever allows for the ice is worth more
      else if (right) this._learn(real > 1 ? 0.09 : 0.05, 0.15);
      else if (off === 1) this._learn(-0.025, 0.05);                               // better one too careful, but it is not fast
      else if (off > 1) this._learn(-0.06, -0.1);
      else this._learn(off < -1 ? -0.15 : -0.06, off < -1 ? -0.12 : -0.03);
      if (right) this.lies = Math.max(0, this.lies - 0.7);
      if (right && !b.late && real >= 2) this._plan('good', real, 0);
    }
  }

  /** It goes the other way! @param {Bend} b */
  _wronged(b) {
    const { now, belief } = this;
    this.lastWrong = { dir: b.wrong.dir, at: now }; this.lies++;
    this.thought = { what: b.wrong.dir > 0 ? 'drv.notL' : 'drv.notR', priority: 5, at: now + 0.35, rest: 6 };
    if (belief > 0.3) {                                          // he had stopped listening anyway
      this.panic = Math.max(this.panic, 0.75);
      this.dab = { until: now + 0.6, gas: 0, pedal: 0.3 };
    }
    this._learn(-0.08, -0.13);                                   // everybody mixes them up now and then
  }

  /** Silence gets to him, but only when he cannot see where the road goes. */
  _worry(run, dt) {
    const { me, now } = this, v = Math.max(6, run.car.speed);
    const ahead = (this.known - run.s) / v;                  // seconds of road he can count on
    const informed = this.belief > 0.4 && (this.notes.list.length > 0 || this.bends.some((b) => b.note) || now < this.open);
    if (informed || ahead > 4.2) this.quiet = Math.max(0, this.quiet - dt * 2);
    else this.quiet += dt * (ahead < 2 ? 1.25 : 1);
    this.nerves = approach(this.nerves, smoothstep(me.patience, me.patience + 5, this.quiet), dt * 0.6);
  }

  /**
   * How tight he thinks it is, given how tight it really is (1/m).
   * Harder than you said: nobody can see how tight a corner is until he is nearly in it, so that takes a moment.
   * Easier than you said: he does not quite believe it, and creeps round waiting for the bad bit.
   */
  _believed(bend, real) {
    // nobody said anything: then it cannot be much of a corner, can it
    const grip = this.eyes.grip[bend.from], nothing = 1 / radiusOf(0, grip);
    const told = lerp(nothing, bend.note ? pictured(this._worth(bend.note), grip).k : nothing, this.belief), sizeUp = this.me.sizeUp * bend.slow * bend.lulled;
    real = Math.abs(real);
    if (real > told) {
      const { eyes } = this, far = bend.from - eyes.here, late = Math.max(1, 1 / grip ** 1.5);     // on ice there is no such thing as the last moment
      let sunk = smoothstep(sizeUp * 0.6, sizeUp, this.now - bend.met) * smoothstep(this.judges * 1.35, this.judges, far);
      // he has your word for it, so he does not look again until he is nearly there
      if (bend.note && !bend.note.urgent) sunk *= lerp(1, smoothstep(26 * late, 6 * late, far), this.belief);
      // but once he is in it at that speed, the seat of his pants knows
      if (eyes.here > bend.from + 4) sunk = Math.max(sunk, smoothstep(0.5, 0.8, (this.speed * this.speed * Math.abs(eyes.curv[eyes.here])) / (G * eyes.grip[eyes.here])));
      return lerp(told, real, sunk);
    }
    // "Left" is a wide word. Once he has all of a long, open one in front of him, he can see that this is as bad as it gets
    if (bend.note && bend.gentle && this._worth(bend.note) < 2.6) return Math.max(real, told * 0.3);
    return bend.note ? Math.max(real, told * 0.62) : real;
  }

  /** Lay out what he expects beyond the last metre he has taken in. */
  _imagine() {
    const { picture, notes, known, trust, now, me } = this;
    /** @type {number[][]} */
    const parts = [];
    const put = (length, a, b) => { if (length > 0.1) parts.push([length, a, b]); };
    const k0 = picture.curv[known], b = this.bends[this.bends.length - 1], grip = picture.grip[known];
    const doubt = lerp(0.12, 1, this.belief) / lerp(0.9, 1.08, trust);
    let k = k0, gap = this.fooled ? 0 : lerp(1, 9, trust);
    if (b && k0 * b.dir > BEND) {
      const so = Math.abs(picture.yaw[known] - picture.yaw[b.from]);
      if (b.note) {
        // still turning where the view ends: believe what you said about it
        const p = pictured(this._worth(b.note), grip), hold = Math.max(this._believed(b, k0), p.k * doubt) * b.dir;
        const left = Math.max(0.2, p.turn - so);
        put(6, hold, hold); put(Math.max(0, (left - 6 * Math.abs(hold)) / Math.abs(hold)), hold, hold); put(8, hold, 0);
      } else { const hold = this._believed(b, k0) * b.dir; put(10, hold, hold); put(12, hold, 0); }
      gap = 6;
    } else if (Math.abs(k0) > 1e-3) put(6, k0, 0);
    k = 0;
    // "Jump!" does not cancel the corner he has been told about. It only means that there is a jump in front of it.
    if (this.brace.kind === 'jump' && now < this.brace.until) gap = Math.max(gap, 22);
    if (now >= this.open) {
      let last = notes.list[0];
      for (const n of notes.list) {
        if (n !== last) gap = n.first - last.heard < 1.2 ? 6 : 22;
        last = n;
        const p = pictured(this._worth(n), grip), c = n.dir * p.k * doubt, ease = n.level > 2 ? 7 : 10;
        put(gap, k, 0); put(ease, 0, c); put(Math.max(2, p.turn / Math.abs(c) - ease), c, c); put(ease, c, 0);
      }
    }
    // sure of himself: "left" means turning in a moment before he gets there
    picture.imagine(this.fooled ? Math.max(0, known - EARLY) : known, parts);

    // corners that he takes at more, or less, than face value
    const { fear } = picture;
    for (const bend of this.bends) {
      let most = 0, end = bend.from;
      for (; end <= known && this.eyes.curv[end] * bend.dir > BEND; end++) most = Math.max(most, Math.abs(this.eyes.curv[end]));
      const felt = this.eyes.grip[bend.from] / most;
      bend.gentle = end < known && felt > 52 && felt < 90;
      for (let i = Math.max(this.eyes.here, bend.from); i <= known && this.eyes.curv[i] * bend.dir > BEND; i++) {
        const real = Math.abs(this.eyes.curv[i]), k = this._believed(bend, real);
        fear[i] = k < real ? -k : k > real ? k : 0;
      }
    }
    // somebody shouted "brake", or he is the careful sort: half expect a corner, either way, just out of sight
    const r = now < this.careful.until ? this.careful.r / grip : me.wary && !notes.list.length && now > this.open ? me.wary : 0;
    if (r && Math.abs(k0) < BEND) for (let i = known + 8; i < Math.min(picture.end, known + 28); i++) fear[i] = Math.max(fear[i], 1 / r);
  }

  // -------------------------------------------------------------- hands and feet, every tick

  /**
   * Curvature of the arc from the car, going the way it is going, through a point.
   * "The way it is going" is half way between where it moves and where it points: steer by the movement alone and he
   * is always late and starts to weave, by the nose alone and he runs wide in every slide. A bit of slide in a corner is normal.
   */
  _toward(car, at, v) {
    const dx = at.x - car.pos.x, dz = at.z - car.pos.z, d = Math.hypot(dx, dz) || 1;
    const usual = 0.11 * Math.min(0.8, ((this.turning * v * v) / (G * this.hold)) ** 2) * Math.sign(this.turning);
    const going = v > 3 ? car.yaw - 0.5 * (car.slipAngle + usual) : car.yaw;
    return (2 * Math.sin(clamp(wrapAngle(Math.atan2(-dx, -dz) - going), -1.4, 1.4))) / d;
  }

  /** @param {number} dt @param {Run} run */
  _drive(dt, run) {
    const { car } = run, { picture, now } = this, input = this._out.input;
    const v = Math.hypot(car.vel.x, car.vel.z), hold = (this.hold = this.eyes.grip[this.eyes.here] || 1);
    // on ice the car answers late, so he looks further down the road and keeps his hands quiet
    const calm = hold < 1 ? hold ** -0.6 : 1;
    // he aims at a bit of road he has seen. What he imagines behind it sets his speed and his line, not his hands.
    const sure = this.fooled || this.blind > 0.5 ? Infinity : Math.max(5, this.known - run.s);
    picture.lineAt(run.s + Math.min(sure, clamp(2.5 + 0.48 * v, 5, 20) * calm), _aim);
    let turn = this._toward(car, _aim, v);
    // There is no steering in the air and not much for a moment after it. So over a brow he just follows the road,
    // wherever on it he happens to be, and leaves the clever lines for when all four wheels are down and quiet.
    this.down = car.airborne ? 0 : this.down + dt;
    const loose = Math.max(picture.brow(run.s, v), 1 - smoothstep(0.25, 0.8, this.down));
    if (loose > 0) {
      const ahead = run.s + clamp(0.75 * v, 9, 17);
      picture.lineAt(ahead, _aim, lerp(picture.offAt(ahead), run.lat, 0.75));
      turn = lerp(turn, this._toward(car, _aim, v), loose);
    }
    if (this.blind > 0) turn = this._feelTheWay(dt, run, turn, v);
    else this.flinch = 0;
    this.turning = damp(this.turning, turn, 8, dt);

    // hands
    const lock = lerp(0.62, 0.17, smoothstep(2, 30, v)), most = (0.92 * G * hold) / Math.max(v, 3);
    let steer = (turn * CAR.wheelbase) / (lock * table(STEER_GAIN, v) * gainOn(hold)) + 0.3 * (clamp(turn * v, -most, most) - car.angVel.y);
    const limit = Math.min(1, table(STEER_MOST, v) * hold) + 0.6 * Math.max(0, Math.sign(steer) * car.slipAngle);
    steer = clamp(steer, -limit, limit);
    if (car.airborne) steer *= 0.4;                              // nothing to steer with, and the landing wants straight wheels

    // feet: flat out until it is time to brake, then as hard as it takes and no harder
    const at = run.s + v * 0.12, next = Math.max(4, v * 0.25);
    let want = picture.speedAt(at);
    const soon = picture.speedAt(at + next), fall = Math.max(0, (want * want - soon * soon) / (2 * next));
    if (now < this.slow.until) want = Math.min(want, this.slow.cap);
    if (this.torn && this.torn.at === this.known + 1 && !this.fooled) want = Math.min(want, 11);      // two roads: that lifts anybody's foot
    const over = v - want, need = picture.shortfall(at, v);
    this.braking = this.braking ? over > -0.6 && (fall > 0.8 || over > 0.15) : over > (fall > 1.2 ? -0.25 : 0.9);
    // Tyres have one budget for turning and braking: in the middle of a hard corner there is room for a third of the pedal.
    // Unless he is so much too fast that turning is hopeless anyway. Then it is all brake.
    const side = Math.min(1, (v * Math.abs(car.angVel.y)) / (0.85 * G * hold)), hopeless = smoothstep(1.2, 1.45, v / picture.mostAt(run.s + 4));
    const spare = lerp(lerp(1, 0.3, side * side), 1, hopeless);
    let gas = 0, pedal = 0;
    if (this.braking) pedal = Math.min(table(PEDAL, clamp(Math.max(need * 1.06, 1.5 * over), 0, 9)), spare, pedalOn(hold));
    else gas = clamp((fall > 1 ? 0 : 0.3) - 0.7 * over, 0, 1);
    gas *= 1 - clamp((Math.abs(car.slipAngle) - 0.2) * 1.6, 0, 0.6);
    if (now < this.dab.until) { gas = Math.min(gas, this.dab.gas); pedal = Math.max(pedal, this.dab.pedal * spare); }
    if (now < this.slow.until && v > 3) { gas = 0; pedal = Math.max(pedal, this.slow.pedal * (v > this.slow.cap ? 1 : 0.4) * spare); }
    if (car.airborne) { gas = Math.min(gas, 0.35); pedal = 0; }

    // Too fast, and he has only just seen it: he stands on the brake and stares at the trees he is heading for.
    const b = this.bends[0];
    if (b && !b.shock && !car.airborne && this.blind < 0.5 && need > 7.4 * brakesOn(hold) && picture.shortfall(at, v, 2.2) > 6.5 * brakesOn(hold)) {
      b.shock = true; this.panic = 1;
      this.thought = { what: 'drv.scare', priority: 6, at: now + 0.12, rest: 8 };
      // a voice telling him which way is worth a lot at that moment, even if it comes late
      const helped = b.note && b.note.level > 1 && now - b.note.heard < 2;
      this.scared = now + this.me.fright * (helped ? 0.2 : 1);
    }
    if (now < this.scared) { gas = 0; pedal = 1; steer *= 0.4; }

    const hand = this._handbrake(dt, run, v);
    if (hand) { steer = hand; gas = 0; pedal = 0; }
    if (car.gear < 0) { gas = 0.9; pedal = 0; steer *= 0.3; }     // still rolling back from a three-point turn: find first

    this.steer = damp(this.steer, steer, 18, dt);
    this.gas = damp(this.gas, gas, 14, dt);
    this.pedal = damp(this.pedal, pedal, 14, dt);
    input.steer = this.steer; input.handbrake = hand !== 0;
    input.throttle = this.gas < 0.02 ? 0 : this.gas; input.brake = this.pedal < 0.03 ? 0 : this.pedal;
  }

  /** Through a muddy screen: what you say, the grass under the wheels, and a brown blur of the next few metres. */
  _feelTheWay(dt, run, seen, v) {
    const { car } = run, { eyes, lock, now } = this, [fl, fr, rl, rr] = car.wheels;
    const grass = (w) => (w.contact && (w.surface === 'verge' || w.surface === 'forest') ? 1 : 0);
    const away = Math.max(grass(fr), grass(rr)) - Math.max(grass(fl), grass(rl));
    this.flinch = damp(this.flinch, away * 0.045, away ? 9 : 4, dt);
    if (lock && now > lock.until) this.lock = null;
    const said = this.lock ? (this.lock.dir * (this.lock.level > 3 ? 1 : this.hold)) / BLIND_RADIUS[this.lock.level] : 0;
    this.held = damp(this.held, said, said ? 9 : 5, dt);
    const i = clamp(Math.floor(run.s + 6.5), 0, eyes.far);
    _near.x = eyes.x[i]; _near.z = eyes.z[i];
    const blur = this._toward(car, _near, v);
    // for a moment he still has the road in his mind's eye
    const memory = this.lock ? 0 : 1 - smoothstep(0.35, 1.15, this.blindFor);
    return lerp(seen, this.held + 0.22 * blur + this.flinch, this.blind * (1 - memory));
  }

  /** Hairpins he knows about get a tug on the lever to bring the tail round. @returns {number} direction, 0 = leave it alone */
  _handbrake(dt, run, v) {
    const { car } = run, b = this.bends[0];
    if (this.handTime > 0) {
      this.handTime -= dt;
      const spin = car.angVel.y * (b ? b.dir : 1);
      if (!b || spin > 1.7 || Math.abs(car.slipAngle) > 0.6 || v < 5) this.handTime = 0;
      return this.handTime > 0 && b ? b.dir : 0;
    }
    if (!b || b.hand || !b.note || b.note.level < 3 || this.blind > 0.5 || car.airborne) return 0;
    const into = run.s - b.from;
    if (into < 4 || into > 12 || v < 8 || v > 14.5) return 0;
    if (b.note.level < 4) {
      // you did not say hairpin, but he has eyes
      let tight = 0;
      for (let i = b.from; i <= this.known; i++) tight = Math.max(tight, Math.abs(this.eyes.curv[i]));
      if (tight < 1 / 16) return 0;
    }
    b.hand = true;
    this.handTime = 0.42;
    return b.dir;
  }

  // -------------------------------------------------------------- getting out of trouble

  /** Off the road, facing the wrong way or not moving: is this still driving, or is it parking? */
  _inTrouble(dt, run) {
    const { car } = run, { eyes } = this, i = Math.min(eyes.here, eyes.far);
    const v = Math.hypot(car.vel.x, car.vel.z), aim = wrapAngle(car.yaw - eyes.yaw[i]), turned = Math.abs(aim);
    this.still = v < 1.2 && run.time > 1.5 ? this.still + dt : 0;
    if (this.trouble) {
      // Good enough when one turn of the wheel finishes the job without leaving the road on the far side.
      const across = -run.lat * Math.sign(aim) + 4.5 * (1 - Math.cos(aim));
      if (run.offRoad < 0.2 && (turned < 0.4 || (turned < 1.15 && v < 5 && across < eyes.width[i] / 2 - 0.5))) { this.trouble = 0; this.move = null; this.still = 0; this.stumped = 0; } else this.trouble += dt;
    } else if (this.still > 0.45 || (v < 9 && (turned > 1.25 || run.offRoad > 2.2))) { this.trouble = dt; this.move = null; }
    return this.trouble > 0 && v < 9;
  }

  /** Three-point turns: short arcs, forwards and backwards, that miss the trunks and end on the road pointing the right way. */
  _wriggle(dt, run) {
    const { car } = run, { now, moves } = this, input = this._out.input;
    let m = this.move;
    const blocked = m && (now - m.since > 2.8 || (now - m.since > 0.75 && Math.abs(car.speed) < 0.2));
    if (!m || m.left <= 0 || blocked) {
      if (blocked && m.left > m.want / 2) this.stumped++;
      const next = blocked ? undefined : moves.shift();
      // look again after every change of direction: nothing ends quite where it should in a ditch
      if (m && next && next.gear === m.gear) m = next;
      else { this.moves = this._plot(run); m = this.moves.shift(); }
      m.since = now;
      this.move = m;
    }
    const { gear, steer } = m, v = car.speed * gear;
    m.left -= Math.max(0, v) * dt;
    this.steer = damp(this.steer, steer, 14, dt);
    // slow down for the end of it, or the next tree is the end of it
    const more = moves[0]?.gear === gear ? moves[0].left : 0;
    const most = Math.min((gear > 0 ? 4.8 : 4.2) * (this.boxed ? 1 : 1.7), (m.want < 0.9 ? 0.7 : 1.2) + 1.7 * Math.max(0, m.left + more)), push = v < 0 ? 0.8 : clamp(0.5 + 0.6 * (most - v), 0, 1);
    const stop = v > most + 0.5 ? 0.55 : 0;
    this.gas = gear > 0 ? (stop ? 0 : push) : car.gear < 0 ? stop : 0;
    this.pedal = gear > 0 ? stop : car.gear >= 0 ? 0.8 : stop ? 0 : push;
    this.braking = false; this.handTime = 0;
    input.steer = this.steer; input.throttle = this.gas; input.brake = this.pedal; input.handbrake = false;
  }

  /**
   * How do I get out of here? First in metres. If that gets him nowhere he is boxed in, and it takes centimetres.
   * Only runs when he is stuck or turned round, once per move: a millisecond, or twenty when he is boxed in.
   * @param {Run} run @returns {Move[]}
   */
  _plot(run) {
    const { car } = run;
    // something he cannot see has hold of the car: a wall under the sill, a post behind the wheel. Rock it, whatever the plan says
    if (this.stumped > 6 && this.stumped % 3) return [{ gear: this.stumped % 2 ? 1 : -1, steer: LOCKS[Math.floor(this.stumped / 3) % 3], left: 1.5, want: 1.5, since: 0 }];
    let way = this._search(run, 1, this.trouble > 7 ? 7000 : 1400);     // the simple ideas first
    if (way.left > 0 && (way.left > way.before - 1 || this.stumped > 3)) way = this._search(run, 0.2, 9000);
    if (way.moves.length) return way.moves;
    // nothing fits at all: lean on the nearest tree and turn the car a little further round each time
    const gear = /** @type {1 | -1} */ (car.gear < 0 ? 1 : -1), round = Math.sign(wrapAngle(this.eyes.yaw[this.eyes.here] - car.yaw)) || 1;
    return [{ gear, steer: gear * round * (Math.floor(this.stumped / 10) % 2 ? -1 : 1), left: 0.6, want: 0.6, since: 0 }];
  }

  /**
   * Tries short arcs, cheapest first, until one of them ends on the road.
   * @param {Run} run @param {number} step m @param {number} limit how many places to look at
   * @returns {{ moves: Move[], left: number, before: number }} left, before = metres still to go at the end of it, and now
   */
  _search(run, step, limit) {
    const { car } = run, { eyes } = this, trunks = eyes.around(run);
    this.boxed = trunks.length > 0 || !!run.stage.walls || !!run.stage.place.fall;      // nothing near: no need to creep
    const lo = Math.max(0, eyes.here - 12), hi = Math.min(eyes.far, eyes.here + 12), { walls, place } = run.stage;
    /** roughly how many metres of driving are still needed. 0 = on the road and pointing along it */
    const togo = (x, z, yaw) => {
      let best = Infinity, at = lo;
      for (let i = lo; i <= hi; i += 2) { const d = (x - eyes.x[i]) ** 2 + (z - eyes.z[i]) ** 2; if (d < best) { best = d; at = i; } }
      const fx = -Math.sin(eyes.yaw[at]), fz = -Math.cos(eyes.yaw[at]), off = Math.abs((x - eyes.x[at]) * fz - (z - eyes.z[at]) * fx) - (eyes.width[at] / 2 - 0.9);
      return Math.max(0, off) + 2.6 * Math.max(0, Math.abs(wrapAngle(yaw - eyes.yaw[at])) - 0.45);
    };
    /** m that the worst corner of the car is inside rock, a snowbank or thin air. He is standing next to it, so he can see it */
    const beyond = (x, z, yaw) => {
      let best = Infinity, at = lo, deep = -9;
      for (let i = lo; i <= hi; i += 2) { const d = (x - eyes.x[i]) ** 2 + (z - eyes.z[i]) ** 2; if (d < best) { best = d; at = i; } }
      const rx = Math.cos(eyes.yaw[at]), rz = -Math.sin(eyes.yaw[at]), lat = (x - eyes.x[at]) * rx + (z - eyes.z[at]) * rz, turn = yaw - eyes.yaw[at];
      for (const along of ENDS) for (const across of ENDS) {
        const to = lat + across * HALF_CAR * Math.cos(turn) - along * (CAR.length / 2) * Math.sin(turn), right = to > 0 ? 1 : 0, out = Math.abs(to) - eyes.width[at] / 2;
        if (walls) deep = Math.max(deep, out - walls.at[right][at]);
        if (place.fall && out > 0.4 && run.stage.heightAt(x + rx * (to - lat + (right ? 2 : -2)), z + rz * (to - lat + (right ? 2 : -2))) < eyes.y[at] - 1.2) deep = Math.max(deep, out - 0.4);
      }
      return deep;
    };
    const fenced = !!(walls || place.fall), leaning = fenced ? Math.max(0, beyond(car.pos.x, car.pos.z, car.yaw)) + 0.03 : 0;
    /** space left between the bodywork and the nearest trunk */
    const room = (x, z, yaw) => {
      const c = Math.cos(yaw), n = Math.sin(yaw);
      let gap = 9;
      for (const t of trunks) {
        const dx = t.x - x, dz = t.z - z;
        if (dx * dx + dz * dz > 7) continue;
        gap = Math.min(gap, Math.hypot(Math.max(0, Math.abs(dx * c - dz * n) - HALF_CAR), Math.max(0, Math.abs(dx * n + dz * c) - CAR.length / 2)) - t.r);
      }
      return gap;
    };
    // he may be leaning on one already
    const need = Math.min(step < 1 ? 0 : 0.08 + 0.05 * (this.stumped % 4), room(car.pos.x, car.pos.z, car.yaw) - 0.03);

    /** @typedef {{ x: number, z: number, yaw: number, gear: number, steer: number, cost: number, from: Spot | null }} Spot */
    /** @type {Spot} */
    const start = { x: car.pos.x, z: car.pos.z, yaw: car.yaw, gear: car.gear < 0 ? -1 : 1, steer: 9, cost: 0, from: null };
    const before = togo(start.x, start.z, start.yaw), cell = 2 / step, bend = step * 0.125;
    let best = start, least = before, tried = 0;
    /** @type {Spot[][]} waiting to be tried, sorted into bins by how long the whole way looks */
    const bins = [[start]], seen = new Set();
    for (let k = 0; k < bins.length && tried < limit && least > 0; k++) {
      while (bins[k]?.length && tried < limit && least > 0) {
        const p = bins[k].pop();
        tried++;
        for (const gear of GEARS) for (const steer of LOCKS) {
          const turn = gear * steer * bend, yaw = p.yaw + 2 * turn, x = p.x - Math.sin(p.yaw + turn) * gear * step, z = p.z - Math.cos(p.yaw + turn) * gear * step;
          const key = `${Math.round(x * cell)},${Math.round(z * cell)},${Math.round(yaw * cell * 2.5)},${gear}`;
          if (seen.has(key)) continue;
          seen.add(key);
          if (room(x, z, yaw) < need || (fenced && beyond(x, z, yaw) > leaning)) continue;
          const left = togo(x, z, yaw), cost = p.cost + step + (gear !== p.gear ? (step < 1 ? 0.3 : 1.6) : 0) + (steer !== p.steer ? 0.1 * step : 0);
          const q = { x, z, yaw, gear, steer, cost, from: p };
          if (left < least) { least = left; best = q; }
          const bin = Math.min(400, Math.floor((cost + 1.3 * left) * 2));
          (bins[Math.max(k, bin)] ??= []).push(q);
        }
      }
      bins[k + 1] ??= [];
      if (k > 400) break;
    }
    /** @type {Move[]} */
    const moves = [];
    for (let p = best; p.from; p = p.from) {
      const m = moves[0], gear = /** @type {1 | -1} */ (p.gear);
      if (m && m.gear === gear && m.steer === p.steer) m.left += step; else moves.unshift({ gear, steer: p.steer, left: step, want: 0, since: 0 });
    }
    for (const m of moves) m.want = m.left;
    return { moves, left: least, before };
  }

  // -------------------------------------------------------------- talking

  /** Maybe say something in a moment. Taps come in twos and threes, so an answer waits until you have finished. */
  _plan(kind, level, dir) {
    const { now, mouth } = this, { rng } = mouth, side = dir > 0 ? 'L' : 'R';
    const again = now - this.answered < 1.1;                     // the same shout getting louder: do not roll the dice twice
    this.answered = now;
    if (!again) this.answer = rng.chance(0.3 + 0.35 * Math.max(this.panic, this.blind, this.nerves));
    if (kind === 'good') { if (rng.chance(0.34)) this.thought = { what: 'drv.good', priority: 1, at: now + 0.3, rest: 16 }; return; }
    if (!this.answer) return;
    const turn = level === 4 ? 'drv.ack.uturn' : level === 3 ? `drv.ack.${side}3` : level === 1 && rng.chance(0.5) ? 'drv.ack.soft' : `drv.ack.${side}`;
    const what = { ack: turn, keep: 'drv.ack.keep', brake: 'drv.ack.brake', go: 'drv.ack.go' }[kind] ?? 'drv.ack.any';
    this.thought = { what, priority: 2, at: now + (kind === 'ack' ? 0.42 : 0.15), rest: 3 };
  }

  /** @param {number} dt @param {Run} run */
  _chat(dt, run) {
    const { now, mouth, me } = this, { cabin, car } = run;
    const t = this.thought;
    if (t && now >= t.at) {
      if (mouth.say(t.what, t.priority, now, t.rest) || now > t.at + 1.2) this.thought = null;
    }
    // mud
    if (this.blind > 0.5) {
      if (this.blindFor > 0.25 && mouth.say('drv.blind', 5, now, this.blindFor < 1 ? 1 : 4.5, 0.6)) this.sawNothing = true;
    } else if (this.sawNothing && this.blind < 0.15) { this.sawNothing = false; mouth.say('drv.clear', 3, now, 8); }
    // things you are supposed to be looking after
    this.doorOpen = cabin.door.latched ? 0 : this.doorOpen + dt;
    if (this.doorOpen > 0.8) mouth.say('drv.door', 4, now, 7.5, 0.5);
    const idle = !cabin.tablet.held && !cabin.tablet.lost && !cabin.tablet.reaching && !cabin.knobHeld && cabin.mud.wipeable < 0.15;
    this.mapDown = idle ? this.mapDown + dt : 0;
    if (this.mapDown > 1.7) mouth.say('drv.map', 4, now, 8, 0.5);
    if (this.trouble > 1 && this.move && this.move.gear < 0) mouth.say('drv.stuck', 3, now, 14, 0.4);
    // silence
    if (this.quiet > me.patience && this.blind < 0.5 && mouth.say('drv.ask', 3, now, me.patience * 0.85, 0.8)) this.glance = now + 0.75;
    // fun
    if (car.airTime > 0.34) mouth.say('drv.air', 3, now, 11);
  }

  /** @param {import('../types').GameEvent[]} events @param {Run} run */
  onEvents(events, run) {
    const { now, mouth } = this;
    for (const e of events) {
      if (e.type === 'impact' && run.phase === 'running') {
        this.panic = Math.max(this.panic, clamp01(e.speed / 5));
        if (e.what === 'ground') continue;
        this.trust = Math.max(0, this.trust - Math.min(0.1, e.speed * 0.014));
        if (e.speed > 2) this.thought = this._toldWrong(5) ? { what: this._toldWrong(5), priority: 7, at: now + 0.3, rest: 6 } : { what: 'drv.hit', priority: 6, at: now + 0.35, rest: 5 };
      } else if (e.type === 'wreck') { this.wreckAt = now; this.wreckKind = e.kind; this.foundTree = aTree(run.stage.place, e.thing); this.wreckedLast = true; this.thought = null; } else if (e.type === 'finish') this.wreckedLast = false;
      else if (e.type === 'phase' && e.phase === 'running') mouth.say('drv.go', 3, now, 5);
      else if (e.type === 'offRoad' && e.on && run.phase === 'running') { this.panic = Math.max(this.panic, 0.6); if (mouth.rng.chance(0.6)) mouth.say('drv.off', 4, now, 9); } else if (e.type === 'tabletLost') this.thought = { what: 'drv.lost', priority: 4, at: now + 0.7, rest: 30 };
    }
  }

  /** The line for "you said left!", if you did, and it was not. @param {number} within s */
  _toldWrong(within) {
    const w = this.lastWrong;
    return w && this.now - w.at < within ? (w.dir > 0 ? 'drv.saidL' : 'drv.saidR') : '';
  }

  /** Whose fault was that? Careful: he is only allowed to say you said nothing if you did. */
  _afterWreck() {
    const { now, mouth } = this, b = this.bends[0];
    if (this.wreckAt < 0 || now < this.wreckAt + 0.45) return;
    const silent = now - this.lastCall > 8, wrong = this._toldWrong(6);
    const what = { fall: ['drv.fall'], lost: ['drv.off'] }[this.wreckKind] ?? (this.foundTree ? ['drv.wreck.a', 'drv.wreck.b'] : ['drv.wreck.b']);
    const ids = wrong ? [wrong + '.a', 'drv.wreck.d'] : silent ? ['drv.wreck.e'] : b && b.note && !b.late ? ['drv.wreck.c', ...what] : what;
    mouth.say(ids, 8, now, 0);
    this.wreckAt = -1;
  }

  // -------------------------------------------------------------- body language

  /** @param {number} dt @param {Run} run */
  _look(dt, run) {
    const { pose, now, picture } = this, { car } = run;
    let yaw = 0, pitch = -0.03;
    if (now < this.glance) { yaw = -1.02; pitch = -0.06; } else if (run.phase === 'running' && this.known > 0) {
      picture.lineAt(Math.min(run.s + Math.max(9, car.speed * 1.15), this.known + 6), _aim);
      yaw = clamp(wrapAngle(Math.atan2(-(_aim.x - car.pos.x), -(_aim.z - car.pos.z)) - car.yaw) * 1.1, -0.85, 0.85);
      if (this.blind > 0.5) { yaw *= 0.3; pitch = 0.07; }        // craning over the smears
      if (car.gear < 0 && car.speed < -0.3) { yaw = 1.2; pitch = 0; }
    }
    pose.lookYaw = damp(pose.lookYaw, yaw, now < this.glance ? 14 : 7, dt);
    pose.lookPitch = damp(pose.lookPitch, pitch, 6, dt);
    pose.panic = damp(pose.panic, this.panic, this.panic > pose.panic ? 12 : 3, dt);
    const b = this.bends[0];
    pose.handbrakeHand = this.handTime > 0 || !!(b && b.note && b.note.level === 4 && !b.hand && b.from - run.s < 14 && run.phase === 'running');
  }

  /** On the line: sits still, talks once, cannot leave the throttle alone. */
  _wait(dt, run) {
    const { now, mouth } = this, input = this._out.input, { rng } = mouth;
    if (run.phase === 'ready' && run.phaseTime > this.helloAt) {
      this.helloAt = Infinity;
      if (mouth.say(this.wreckedLast ? 'drv.again' : 'drv.hello', 2, now, 0)) this.glance = now + 1.1;
      this.wreckedLast = false;
    }
    this.blip -= dt;
    if (this.blip < -0.28) this.blip = rng.range(1.6, 4.2);
    let gas = this.blip < 0 && now > this.glance ? 0.55 : 0;
    if (run.phase === 'countdown') { const t = run.phaseTime % 1; gas = run.phaseTime > 2.2 ? 0.95 : t > 0.12 && t < 0.34 ? 0.7 : 0.08; }
    this.gas = damp(this.gas, gas, 16, dt);
    input.steer = 0; input.brake = 0; input.handbrake = false; input.throttle = this.gas < 0.02 ? 0 : this.gas;
  }

  // -------------------------------------------------------------- one tick

  /** @param {number} dt @param {Run} run */
  update(dt, run) {
    this.now += dt;
    const out = this._out;
    for (let i = 0; i < this.inbox.length; i++) if (this.now >= this.inbox[i].at) { const [m] = this.inbox.splice(i--, 1); this._heed(m.call, run); }
    if (run.phase === 'running') {
      if (this.tick++ % THINK === 0) this._think(run, THINK * dt);
      if (this._inTrouble(dt, run)) this._wriggle(dt, run);
      else this._drive(dt, run);
      this._chat(dt, run);
      this.panic = Math.max(0, this.panic - dt * 0.45);
      if (this.blind > 0.5) this.panic = Math.max(this.panic, 0.7);
    } else if (run.phase === 'wrecked' || run.phase === 'finished') {
      out.input.steer = 0; out.input.throttle = 0; out.input.brake = 0; out.input.handbrake = false;
      if (run.phase === 'wrecked') this._afterWreck();
    } else { this._wait(dt, run); this.lastWord = this.now; }
    this._look(dt, run);
    out.say = this.mouth.out;
    this.mouth.out = null;
    return out;
  }
}
const GEARS = /** @type {(1 | -1)[]} */ ([1, -1]), LOCKS = [-1, 0, 1], ENDS = [-1, 1];
const _aim = { x: 0, z: 0 }, _near = { x: 0, z: 0 };
