// The friend with the map. When you drive, this is who shouts the road at you.
//
// He has one mouth and two hands.
//   Mouth  one thing at a time, so the question is always: what is the most useful thing to say now,
//          and will it still be true when I have finished saying it?
//   Hands  the tablet needs them. Wipers, or a tablet on the floor, take the map away, and then he goes quiet
//          about the road. That silence is part of the game.
//
// Every tick he moves his hands and eyes. A dozen times a second he looks ahead (Foresight), watches what the
// driver is doing (_watch) and picks a line (_plan). Nothing here knows about sound: he keeps time by clip length.
import { clamp, clamp01, damp, wrapAngle, Rng } from '../core/math.js';
import { CABIN, doorPoint } from '../core/layout.js';
import { NAV, durationOf, exactly, isLocal, local, recorded } from './lines.js';
import { aTree, brakeDistance, cornerSpeed, forksOf, gripIn, visibleRoad } from './road.js';

/** @typedef {import('../types').Run} Run */
/** @typedef {import('../types').Corner} Corner */
/** @typedef {import('../types').Skill} Skill */
/** @typedef {import('../types').AiNavigator} Navigator */

/**
 * react   seconds to notice something in the cabin and start moving
 * hand    seconds for a hand to get from one thing to the next
 * find    seconds to find where we are on the map after picking it up
 * lead    seconds he likes to leave between his last word and the moment the driver has to act
 * wobble  how unevenly he times it
 * slips   share of corners he first reads the wrong way round
 * late    share of corners he calls late
 * learn   corners he learns by heart where the weather or the birds may take the map out of his hands any moment
 */
const SKILLS = Object.freeze({
  rookie: Object.freeze({ react: 0.62, hand: 0.32, find: 0.85, lead: 1.85, wobble: 0.4, slips: 1 / 9, late: 0.16, learn: 1 }),
  mate: Object.freeze({ react: 0.42, hand: 0.24, find: 0.5, lead: 2.05, wobble: 0.22, slips: 1 / 25, late: 0.04, learn: 2 }),
  works: Object.freeze({ react: 0.27, hand: 0.18, find: 0.28, lead: 2.2, wobble: 0.1, slips: 0, late: 0, learn: 3 }),
});

/** Who may talk over whom. A line is only ever cut by one with a higher number. All below 9: that is the game's own "new best!". */
export const PRIORITY = Object.freeze({ chat: 1, straight: 2, hint: 3, cabin: 4, turn: 5, now: 6, alarm: 7, panic: 8, wrong: 8.5, end: 8 });
const P = PRIORITY;

const PLAN = 1 / 12;          // seconds between decisions
const BREATH = 0.14;          // shortest pause between two lines
const CLOSE_GAP = 1.5;        // corners closer together than this (s) are read as one: "left, left... into right"
const WIPE_ABOVE = 0.3;       // mud on the driver's half that is worth letting go of the map for
const WIPE_UNTIL = 0.08;      // the blades get no more than this off
const WIPE_EARLY = 0.24;      // where it never stops raining: worth a quick wipe already, if the road leaves time for it
const WIPE_TURN = 3.4;        // s that takes, there and back
const BUSY = 3.8;             // roughly how long the wipers keep him from the map, s
const PAIR = 45;              // m of road between a soft bend and one the other way that are still read in one breath: "soft left... then right!"
const BIG = 2.5;              // m. A jump that deserves the word
const ASKEW = 0.7;            // rad. Whoever stands there like that needs to be told which way the road goes

/** kinds of line that tell the driver about a corner he has not been told about */
const CALLS = ['turn', 'slip', 'guess', 'late'];

const side = (dir) => (dir > 0 ? 'L' : 'R');
/** How long an item can wait without spoiling its timing, s. */
const waits = (item) => Math.min(item.until, item.ideal + 0.45);

/** base line -> the interchangeable variants that fit this country. Picked here, not with lines.js pick(), which shares its memory between everyone. */
function phrasebook(place) {
  const book = new Map();
  for (const id in NAV) {
    const base = baseOf(id);
    if (!book.has(base)) book.set(base, local(base, place));
  }
  return book;
}
/** The line without its letter, and without the name of a country. */
const baseOf = (id) => id.replace(isLocal(id) ? /\.[a-z]+\.[a-z]$/ : /\.[a-z]$/, '');

/** What the car has to have stopped at for a line to be true: a tree, the rock beside the road or something people have built, anything at all. @type {[string, (place: import('../types').Place, thing: number) => boolean][]} */
const NEEDS = [['nav.wreck.b', aTree], ['nav.wreck.e', aTree], ['nav.wreck.night.a', aTree], ['nav.wreck.coast.a', (_, thing) => thing === -1 || thing === 38], ['nav.wreck.desert.a', () => true]];

// ------------------------------------------------------------------------------------------------ looking ahead

const STEP = 0.1, STEPS = 90;
const HEED = 7;              // steps between a warning sinking in and the braking point

/** Curvature of the top of a crest, 1/m. The car leaves the ground when speed squared times this beats gravity. */
const sharpness = (crest) => (crest.height / 2) * ((2 * Math.PI) / crest.len) ** 2;

/** When will this driver, driving the way he is now, get to things? A quick mental run down the next nine seconds of road. */
class Foresight {
  /** @param {import('../types').Stage} stage */
  constructor(stage) {
    this.corners = stage.corners;
    /** what the road gives there: braking and pulling away take longer on ice, corners do anyway */
    this.grip = stage.corners.map((c) => gripIn(stage, c));
    this.gravity = stage.place.gravity ?? 9.81;
    this.at = new Float32Array(STEPS + 1);       // metres along the stage, every STEP seconds
    this.v = new Float32Array(STEPS + 1);
    this.speed = stage.corners.map((c) => cornerSpeed(c.minR, c.strength > 1 ? 0.6 : 0.72, gripIn(stage, c)));
    // Nobody brakes or steers with the wheels in the air. A hump right before a corner means being slow enough by the
    // hump; one further back only costs some braking distance.
    const humps = stage.corners.map((c) => stage.crests.find((k) => c.s0 - k.s > 0 && c.s0 - k.s < 75));
    /** where the car has to be down to corner speed */
    this.entry = stage.corners.map((c, i) => (humps[i] && c.s0 - humps[i].s < 30 ? humps[i].s - 4 : c.s0));
    /** how sharp a hump there is in the braking zone, 1/m, or 0 */
    this.hump = stage.corners.map((c, i) => (humps[i] && this.entry[i] === c.s0 ? sharpness(humps[i]) : 0));
    const n = stage.corners.length;
    /** seconds from now until the driver has to do something about corner i: brake, or turn in if no braking is needed */
    this.act = new Float32Array(n);
    this.turnIn = new Float32Array(n);
    this.out = new Float32Array(n);
  }

  /**
   * @param {number} s @param {number} v m/s
   * @param {number} pull 0..1, how hard he is on the throttle
   * @param {number} pace 0..1, how hard he usually is
   * @param {number} first index of the corner he is in or coming to
   */
  look(s, v, pull, pace, first) {
    const { corners, speed, grip, act, turnIn, out } = this, n = corners.length;
    act.fill(Infinity); turnIn.fill(Infinity); out.fill(Infinity);
    let j = first;
    // well into a straight people keep doing what they are doing; out of a corner they put their foot down
    const steady = !(first < n && s > corners[first].s0) && !(first > 0 && s < corners[first - 1].s1 + 12);
    v = Math.max(v, 0);
    const most = 7.2 * Math.min(1, 1.25 * (grip[Math.min(first, n - 1)] ?? 1));      // foot down: on ice the wheels only spin
    for (let k = 0; k <= STEPS; k++) {
      const t = k * STEP, last = Math.min(n, j + 4);
      this.at[k] = s; this.v[k] = v;
      // a driver who has been warned stops accelerating, so he gets there no faster than he was going a moment before
      const heeded = Math.min(v, this.v[Math.max(0, k - HEED)]);
      let limit = 42;
      for (let m = j; m < last; m++) {
        const c = corners[m], vc = speed[m], room = this.entry[m] - s;
        if (turnIn[m] === Infinity && s >= c.s0) turnIn[m] = t;
        if (act[m] === Infinity && room <= brakeDistance(heeded, vc, 5.2 * grip[m]) + (heeded * heeded * this.hump[m] > 0.87 * this.gravity ? heeded * 0.5 : 0)) act[m] = t;
        if (room > 0) limit = Math.min(limit, Math.sqrt(vc * vc + 10.4 * grip[m] * room));
        else if (s > c.s0 && s < c.s0 + 0.7 * (c.s1 - c.s0)) limit = Math.min(limit, Math.max(vc * 0.9, Math.min(vc, v + 0.2)));
      }
      if (j < n && s >= corners[j].s1) { out[j] = t; j++; }
      const engine = Math.max(0.4, most - 0.2 * v) * (steady && j === first ? pull : Math.max(pull, pace));      // foot down on gravel
      v = v > limit ? Math.max(limit, v - 6 * Math.min(1, grip[Math.min(j, n - 1)] ?? 1) * STEP) : Math.min(limit, v + engine * STEP);
      s += Math.max(v, 1.5) * STEP;
    }
  }

  /** Seconds until the car is `s` metres down the stage. Infinity if that is further than he is thinking. */
  when(s) {
    const { at } = this;
    if (s <= at[0]) return 0;
    if (s > at[STEPS]) return Infinity;
    let lo = 0, hi = STEPS;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (at[mid] < s) lo = mid; else hi = mid; }
    return (lo + (s - at[lo]) / Math.max(1e-6, at[hi] - at[lo])) * STEP;
  }
  speedAt(t) { return this.v[clamp(Math.round(t / STEP), 0, STEPS)]; }
}

// ------------------------------------------------------------------------------------------------ the navigator

/** What he has said about one corner so far, and what he will get wrong about it. */
const freshCorner = () => ({
  called: false,
  /** the direction and hardness got through with time to use them */
  told: false,
  saidAt: -99, saidEnd: -99, recalls: 0,
  nudged: false, longSaid: false, exitSaid: false,
  brakes: 0, panics: 0, mores: 0, wrongs: 0,
  // decided before the start, so timing cannot change them
  muddle: 1, slipped: false, late: false, wobble: 0, wantsNudge: false, wantsLong: false, wantsZigzag: false, whim: 0,
});

/** Tightest curvature between two points of a corner, given as fractions of its length. */
function bendiest(stage, c, from, to) {
  let most = 0;
  for (let i = Math.round((c.s0 + from * (c.s1 - c.s0)) / stage.ds); i <= (c.s0 + to * (c.s1 - c.s0)) / stage.ds; i++) most = Math.max(most, Math.abs(stage.curv[i]));
  return most;
}

/** @implements {Navigator} */
export class AiNavigator {
  /**
   * @param {import('../types').Stage} stage
   * @param {{ skill?: Skill, seed?: number }} [options]
   */
  constructor(stage, { skill = 'mate', seed = 1 } = {}) {
    this.stage = stage;
    this.skill = SKILLS[skill] || SKILLS.mate;
    this.seed = seed;
    this.ahead = new Foresight(stage);
    this.corners = stage.corners;
    /** corners with a catch, where "left!" is not enough: they get tighter half way round, or just go on and on */
    this.tightens = stage.corners.map((c) => !c.hairpin && bendiest(stage, c, 0.5, 1) > 1.25 * bendiest(stage, c, 0, 0.45));
    this.long = stage.corners.map((c) => !c.hairpin && c.angle > 1.65);
    /** the first of three back to back, one way, the other way and back, none of them hard: read as one "zigzag" */
    this.zigzag = stage.corners.map((c, i, all) => {
      const [b, d] = [all[i + 1], all[i + 2]];
      return !!d && b.dir === -c.dir && d.dir === c.dir && b.s0 - c.s1 < 14 && d.s0 - b.s1 < 14 && Math.max(c.strength, b.strength, d.strength) < 3;
    });
    /** the glass does not stay clean here, whatever the driver does */
    this.weather = stage.place.weather > 0;
    /** what is worth a warning because it ends up on the glass: patches on the road and things from above, in order */
    this.dirt = [...stage.puddles.map((m) => m.s - m.len / 2), ...stage.drops.map((d) => d.s)].sort((a, b) => a - b);
    /** corners to have in his head beyond the next one. A forest road can be read as it comes */
    this.learn = this.weather || stage.drops.length ? this.skill.learn : 0;
    /** a soft bend with one the other way right behind it: whoever hears of the second while he turns into the first turns the wrong way */
    this.pair = stage.corners.map((c, i, all) => { const b = all[i + 1]; return !!b && c.strength === 1 && b.dir !== c.dir && b.s0 - c.s1 < PAIR && !this.zigzag[i]; });
    /** corners where something else goes straight on, or the other way: a crossing, as drawn on the map */
    const forks = forksOf(stage);
    this.crossing = stage.corners.map((c) => forks.some((f) => f.s > c.s0 - 16 && f.s < c.s1 + 8));
    this.book = phrasebook(stage.place);
    /** what he shouts when something is about to land on the windscreen that does not lie on the road. Not every country has a word for it */
    this.sky = this.book.get('nav.gulls').length ? 'nav.gulls' : 'nav.sky';
    this.attempt = 0;
    this.lakeRests = 0;                // attempts until the lake is worth a remark again
    this.lastEnd = '';                 // how the previous attempt ended
    this.lastId = '';
    /** base line -> variants used lately. Kept from one attempt to the next: nobody wants the same joke at every tree. */
    this.used = new Map();
    /** @type {import('../types').NavPose} */
    this.pose = { task: 'tablet', lookYaw: 0, lookPitch: -0.7, brace: 0 };
    this.input = { toggleTablet: false, holdKnob: false, doorTarget: /** @type {number|null} */ (null) };
    this._begin();
  }

  /** Call when a run starts or restarts. He remembers how the last one ended. @param {Run} [run] */
  reset(run) {
    this.attempt++;
    this._begin();
  }

  _begin() {
    const { skill } = this;
    this.rng = new Rng(this.seed * 7919 + this.attempt * 104729 + 17);
    this.t = 0;
    this.planIn = 0;
    this.phase = ''; this.phaseTime = 0;
    // mouth
    /** the last time round the road never left him time for a remark. Then he makes it before the start */
    this.unsaid = this.attempt > 1 && !this.chatted;
    this.chatted = false; this.lakeRests--;
    this.mouth = { until: -9, priority: 0, id: '', about: -1, kind: '' };
    this.phrases = new Map();
    this.load = 0;                     // share of recent time spent talking
    /** things from the cabin he would like to say, if nothing better comes up */
    this.wishes = [];
    this.saying = null;
    // reading the road
    this.here = 0;                     // the corner we are in or coming to
    this.known = 0;                    // the furthest corner he has in his head
    this.slipDebt = 0;                 // left/right mix-ups he is due to make by now
    this.streak = 0;                   // corners taken well since the last time something went wrong
    this.foundAt = 0;                  // when he knows where we are on the map again
    this.spotted = 0; this.sees = 0;   // the next bend he can see with his own eyes, and for how long, s
    this.nextGuess = 0;                // when he may admit again that he has no idea
    this.road = stateOfTheRoad();
    this.said = this.corners.map((c, i) => {
      const s = freshCorner(), { rng } = this;
      s.muddle = rng.next();
      s.late = rng.chance(skill.late);
      s.wobble = clamp(rng.gauss() * skill.wobble, -0.6, 0.6);
      s.wantsNudge = rng.chance(c.strength === 3 ? 0.9 : c.strength === 2 ? 0.55 : 0.08);
      s.wantsLong = this.tightens[i] ? rng.chance(0.85) : this.long[i] && rng.chance(0.55);
      s.wantsZigzag = this.zigzag[i] && rng.chance(0.8);
      s.whim = rng.next();
      return s;
    });
    this.puddlesSaid = this.stage.puddles.map(() => false);
    this.crestsSaid = this.stage.crests.map(() => false);
    this.dropsSaid = this.stage.drops.map(() => false);
    // the driver
    this.vWas = 0; this.accel = 0; this.pull = 0.8; this.pace = 0.85;
    this.trouble = { wrong: 0, rightAt: -99, off: 0, astray: 0, ledAt: -99, led: 0, leads: 0, sentBack: -99, wasOff: -99, back: 0, still: 0, air: 0, offSaid: -99, backSaid: -99, stillSaid: -99, doors: 0, wide: 0, charging: false, nags: 0, alarmEnd: -99, scareAt: -99, hitAt: -99, goodAt: -30, drama: -99 };
    // hands
    this.hands = { job: 'map', arrive: 0, time: 0, react: 0, wasHeld: true, mine: false, thrown: false, doorFor: 0, mudFor: 0, spare: 0, saidAt: -99, looseFor: 0, bother: 0, news: false, lost: false, wipedAt: -99 };
    this.glance = { until: 0, yaw: 0, pitch: 0 };
    this.braceFor = 0;
    this.pose.task = 'tablet'; this.pose.brace = 0;
    this.input.toggleTablet = false; this.input.holdKnob = false; this.input.doorTarget = null;
  }

  // ---------------------------------------------------------------------------------------------- the two calls the game makes

  /** @param {import('../types').GameEvent[]} events @param {Run} run */
  onEvents(events, run) {
    const { trouble, rng } = this;
    for (const e of events) {
      if (e.type === 'impact') {
        this.braceFor = Math.max(this.braceFor, 0.5);
        if (e.what === 'ground' || e.speed < 2.6 || run.phase !== 'running') continue;
        trouble.drama = this.t;
        if (this.t - trouble.hitAt > 4) { trouble.hitAt = this.t; this._wish('nav.hit', P.cabin, 0.2, 1.3, aTree(run.stage.place, e.thing) ? null : 'abd'); }
      } else if (e.type === 'doorOpen' && run.phase === 'running') {
        // news the first time, a running joke after that
        trouble.doors++;
        if (trouble.doors === 1 || rng.chance(0.5)) this._wish('nav.door', P.cabin, 0.25, 1.5, trouble.doors === 1 ? 'ab' : null);
      }
    }
  }

  /**
   * One simulation tick.
   * @param {number} dt @param {Run} run
   * @returns {{ input: import('../types').NavInput, say: import('../types').Utterance | null }}
   */
  update(dt, run) {
    this.t += dt;
    this.saying = null;
    if (run.phase !== this.phase) this._enter(run.phase);   // may speak
    this.phaseTime += dt;
    this._feel(dt, run);
    this._hands(dt, run);
    this.planIn -= dt;
    if (this.planIn <= 0) {
      this.planIn += PLAN;
      if (run.phase === 'running') this._plan(run); else this._smallTalk(run);
    }
    this._eyes(dt, run);
    return { input: this.input, say: this.saying };
  }

  // ---------------------------------------------------------------------------------------------- before, after and around the driving

  _enter(phase) {
    this.phase = phase; this.phaseTime = 0;
    if (phase === 'running') { this.wishes.length = 0; this._say(this._phrase('nav.go'), P.cabin, -1, 'go'); }
    if (phase === 'wrecked') { this.wishes.length = 0; this.lastEnd = 'wrecked'; this.braceFor = 1.2; this.mouth.until = Math.min(this.mouth.until, this.t); }
    if (phase === 'finished') { this.wishes.length = 0; this.lastEnd = 'finished'; }
    this.oneLiner = false;
  }

  /** The one thing worth saying in each phase that is not driving. @param {Run} run */
  _smallTalk(run) {
    if (this.oneLiner || this.t < this.mouth.until + BREATH) return;
    const { phaseTime, rng } = this;
    const again = this.lastEnd === 'wrecked';
    if (this.phase === 'ready' && phaseTime > (this.lastEnd ? 0.1 : 0.8)) {       // after the first time the countdown starts almost at once
      this.oneLiner = true;
      const joke = this.lastEnd && this.unsaid && rng.chance(0.5) ? this._phrase('nav.chat') : null;
      const line = joke || (again ? this._phrase('nav.again') : this.lastEnd ? null : this._phrase('nav.hello'));
      if (this._say(line, P.chat, -1, 'hello')) this._look(1.1, -0.05, 1.6);
    } else if (this.phase === 'wrecked' && phaseTime > 1) {
      this.oneLiner = true;
      const i = this.wreckCorner(run);
      const { wreck, wreckThing: thing } = run, told = i >= 0 && wreck !== 'lost' && this.said[i].told && rng.chance(0.65);
      const base = { fall: 'nav.fall', lost: thing === -4 ? 'nav.wedged' : 'nav.nowhere' }[wreck] || 'nav.wreck';
      // no jokes about trees if there was no tree
      const not = NEEDS.filter(([, fits]) => wreck !== 'tree' || !fits(this.stage.place, thing)).map(([id]) => id);
      this._say(told ? `nav.told.${side(this.corners[i].dir)}` : this._phrase(base, 9, null, not) || this._phrase('nav.wreck', 9, null, not), P.end, i, 'wreck');
      this._look(1.15, -0.05, 3);
    } else if (this.phase === 'finished' && phaseTime > 0.3) {
      this.oneLiner = true;
      this._say(this._phrase('nav.finish'), P.end, -1, 'finish');
      this._look(1.0, 0.05, 2.5);
    }
  }

  /** The corner a wreck belongs to: the one being driven, or just missed. -1 if it was none. @param {Run} run */
  wreckCorner(run) {
    for (let i = this.corners.length - 1; i >= 0; i--) {
      const c = this.corners[i];
      if (run.s < c.s0 - 6) continue;
      return run.s < c.s1 + 18 ? i : -1;
    }
    return -1;
  }

  // ---------------------------------------------------------------------------------------------- mouth

  /** Something about the cabin he would like to get off his chest. Dropped if it does not fit in time. */
  _wish(base, priority, wait, forSeconds, only = null) {
    this._forget(base);
    this.wishes.push({ base, priority, from: this.t + wait, until: this.t + wait + forSeconds, only });
  }
  _forget(base) { const i = this.wishes.findIndex((w) => w.base === base); if (i >= 0) this.wishes.splice(i, 1); }

  /**
   * Which clip to use. Never the one he has just said, and not a variant of this line he has used lately.
   * @param {string} base @param {number} [max] prefer clips no longer than this @param {string|null} [only] letters to choose from
   * @param {string[]} [not] lines that would not be true
   * @returns {string|null}
   */
  _phrase(base, max = 9, only = null, not = []) {
    if (!this.book.has(base)) return null;
    const all = recorded(this.book.get(base));
    const allowed = all.filter((id) => id !== this.lastId && (!only || only.includes(id.slice(-1)) || isLocal(id)) && !not.includes(id));
    const used = this.used.get(base) || [], fresh = allowed.filter((id) => !used.includes(id));
    const ok = fresh.length ? fresh : allowed, quick = ok.filter((id) => durationOf(id) <= max);
    const from = quick.length ? quick : ok;
    if (!from.length) return null;
    // what can only be said here is worth more than what he says everywhere
    const own = from.filter(isLocal);
    if (own.length && own.length < from.length && this.rng.chance(0.6)) return this.rng.pick(own);
    // saying it once, twice or three times IS the language, so the plain versions come up most
    if (from[0].endsWith('.a') && base.startsWith('nav.turn') && this.rng.chance(0.45)) return from[0];
    return this.rng.pick(from);
  }

  /** Same, but he makes up his mind once: `key` keeps its phrase until it has been said. */
  _words(key, base, max = 9, only = null) {
    const kept = this.phrases.get(key);
    if (kept && kept.base === base && kept.id !== this.lastId && durationOf(kept.id) <= max && (!only || only.includes(kept.id.slice(-1)))) return kept.id;
    const id = this._phrase(base, max, only);
    if (id) this.phrases.set(key, { base, id });
    return id;
  }

  /** @returns {boolean} whether it was said */
  _say(id, priority, about = -1, kind = '') {
    if (!id || id === this.lastId) return false;
    const { mouth, t } = this;
    if (t < mouth.until && (priority <= mouth.priority || mouth.until - t < 0.25)) return false;
    const u = exactly(id, priority);
    if (!u) return false;
    // a call that gets talked over has not been heard: it has to be said again, and he cannot claim that he said it
    if (t < mouth.until && mouth.about !== about && CALLS.includes(mouth.kind)) {
      for (const c of mouth.id.includes('zigzag') ? this.said.slice(mouth.about, mouth.about + 3) : [this.said[mouth.about]]) c.called = c.told = false;
    }
    this.saying = u;
    Object.assign(mouth, { until: t + u.duration, priority, id, about, kind });
    this.lastId = id;
    const base = baseOf(id), used = this.used.get(base) || [];
    used.push(id);
    if (used.length > Math.floor((this.book.get(base) || []).length / 2)) used.shift();
    this.used.set(base, used);
    for (const [key, p] of this.phrases) if (p.id === id) this.phrases.delete(key);
    return true;
  }

  // ---------------------------------------------------------------------------------------------- what he can feel from his seat

  /** @param {number} dt @param {Run} run */
  _feel(dt, run) {
    const v = run.car.speed;
    this.accel = damp(this.accel, clamp((v - this.vWas) / dt, -14, 14), 5, dt);
    this.vWas = v;
    this.pull = damp(this.pull, clamp01(run.car.throttle * 1.4 - 0.4), 2.5, dt);
    if (run.phase === 'running' && run.car.brake < 0.1) this.pace = damp(this.pace, clamp(run.car.throttle, 0.1, 1), 0.15, dt);
    this.load = damp(this.load, this.t < this.mouth.until ? 1 : 0, 1 / 6, dt);
    this.braceFor -= dt;
  }

  /** He has the map up, knows where we are, and is looking at it. @param {Run} run */
  canRead(run) { return run.cabin.tablet.held && this.hands.job !== 'wipe' && this.t >= this.foundAt; }

  // ---------------------------------------------------------------------------------------------- what to say while driving

  /** @param {Run} run */
  _plan(run) {
    const { car, s } = run, { corners, ahead } = this;
    while (this.here < corners.length && corners[this.here].s1 <= s) {
      const c = this.said[this.here++];
      this.slipDebt += this.skill.slips;
      if (c.panics || c.mores || c.wrongs || this.t - this.trouble.offSaid < 5 || this.t - this.trouble.hitAt < 5) this.streak = 0;
      else if (!c.brakes) this.streak++;
    }
    // spun round or shoved back up the road: the last corner is ahead of us again
    while (this.here > 0 && corners[this.here - 1].s1 > s + 3) { this.here--; this._again(this.here); }
    ahead.look(s, car.speed, this.pull, this.pace, this.here);
    this._watchRoad(run);
    if (this.canRead(run)) {
      // the next corner, and the one straight after it if they are read as a pair
      let k = this.here;
      while (k + 1 < corners.length && (ahead.act[k] < 0.4 || corners[k + 1].s0 - corners[k].s1 < 14 || this.pair[k])) k++;
      this.known = Math.max(this.known, Math.min(k, this.here + 2), Math.min(corners.length - 1, this.here + this.learn));
    }

    this.hands.spare = this._spare(run);
    if (this._watch(run)) return;                     // the driver needs shouting at
    this._agenda(run);
  }

  /** The driver has to be told about corner i again. */
  _again(i) { const c = this.said[i]; if (c) { c.called = false; c.nudged = false; c.brakes = c.panics = 0; } }

  /**
   * Everything worth saying in the next few seconds is on the table with three times (seconds from now):
   * when it first makes sense to start, when he would like to start, and when it is too late to start.
   * He says the most important thing that is due, unless
   *   - something lesser runs out of time first and there is room for both, or
   *   - it would still be coming out of his mouth when something more important has to be said.
   * @param {Run} run
   */
  _agenda(run) {
    const items = this._gather(run), { t, mouth } = this;
    for (const a of items) for (const b of items) {
      // two things wanted at the same moment: the lesser one goes first and early, if it may
      if (a.priority >= b.priority || a.ideal <= 0 || b.ideal <= 0 || b.until < 0) continue;
      const long = durationOf(a.id) + BREATH;
      if (a.ideal + long > b.ideal && a.ideal < b.ideal + durationOf(b.id) + BREATH) a.ideal = Math.max(a.from, b.ideal - long);
    }
    let best = null;
    for (const a of items) if (a.ideal <= 0 && a.until >= 0 && (!best || a.priority > best.priority || (a.priority === best.priority && a.until < best.until))) best = a;
    if (!best) return;
    for (const a of items) {
      if (a !== best && a.ideal <= 0 && a.until >= 0 && a.until < best.until && a.priority >= P.hint && durationOf(a.id) + BREATH <= best.until) { best = a; break; }
    }
    for (const b of items) {
      if (b.priority <= best.priority || b.until < 0 || durationOf(best.id) + BREATH <= Math.max(waits(b), b.ideal <= 0 ? b.until : 0)) continue;
      // The important thing first and this after it, if that works. Otherwise this goes unsaid.
      best = b.from <= 0 && best.until > durationOf(b.id) + BREATH ? b : null;
      if (!best) return;
    }
    if (t < mouth.until + BREATH) {
      // Mid-sentence. Finish it if the new thing can wait that long; talk over chatter if it cannot.
      const left = mouth.until + BREATH - t;
      if ((best.until >= left && !best.blurt) || left < 0.3 || best.priority < P.turn || mouth.priority > P.cabin) return;
    }
    if (this._say(best.id, best.priority, best.about, best.kind)) best.done();
  }

  /** @param {Run} run */
  _gather(run) {
    const { ahead, corners, said, t, stage } = this, { s, car } = run, items = [];
    const add = (kind, about, id, priority, from, ideal, until, done) => { if (id) items.push({ kind, about, id, priority, from, ideal, until, done }); };
    const reading = this.canRead(run), quiet = t - this.mouth.until;
    const j = this.here;
    if (this.road.lost) { this._offerWishes(run, 9, quiet, items, add); return items; }     // backwards, stopped or in the trees: the map can wait

    // --- the next corner nobody has told him about
    let i = j;
    while (i < corners.length && (said[i].called || corners[i].s0 < s - 2)) i++;
    if (i < corners.length && i <= this.known) this._offerCorner(run, i, add);

    // --- no map, or no hands for it: he can still look out of the window, late and not very sure of himself
    else if (i < corners.length && !reading) this._offerGuess(run, i, add);

    // --- a nudge at turn-in for the corner he has already been told about
    let n = j;
    if (n + 1 < corners.length && s > corners[n].s0 + 0.6 * (corners[n].s1 - corners[n].s0)) n++;
    if (n < corners.length && said[n].called && s < corners[n].s0) {
      const c = corners[n], mine = said[n];
      // told a long time ago and still not there: he slowed right down, or stopped
      if (n === j && t - mine.saidEnd > 7 && ahead.act[n] > 1.2 && mine.recalls < 2 && (reading || n <= this.known)) { mine.recalls++; this._again(n); }
      // "...then right!" was the last thing he heard, and here it goes left
      const mixed = this.pair[n] && said[n + 1].called;
      const needsIt = mixed || run.cabin.mud.driverCover > 0.35 || c.seenFrom < 25 || (c.strength > 1 && t + ahead.turnIn[n] - mine.saidEnd > 4);
      const catchy = mine.wantsLong && this.tightens[n];              // gets "left, and it tightens!" instead
      if (!mine.nudged && !catchy && (mine.wantsNudge || needsIt) && !(n === j && this.trouble.charging)) {
        const id = this._words(`now${n}`, `nav.now.${side(c.dir)}`), d = durationOf(id || '');
        const start = ahead.turnIn[n] - 0.4 - d;
        if (t + start > mine.saidEnd + 0.75) add('now', n, id, P.now, start - 0.35, start, start + 0.4, () => { mine.nudged = true; });
      }
    }
    // --- a corner with a catch, said as he turns in: early enough to matter, late enough to be about this one
    if (n < corners.length && said[n].called && said[n].wantsLong && !said[n].longSaid && quiet > 0.3 && (reading || n <= this.known)) {
      const c = corners[n], mine = said[n], into = (s - c.s0) / (c.s1 - c.s0), turnIn = ahead.turnIn[n], off = () => { mine.longSaid = mine.nudged = true; };
      if (this.tightens[n]) { if (into < 0.3 && t + turnIn - 0.6 > mine.saidEnd + 0.6) add('long', n, `nav.tight.${side(c.dir)}`, P.now, turnIn - 1, turnIn - 0.6, turnIn + 0.6, off); }
      else if (into > 0.02 && into < 0.4) add('long', n, `nav.long.${side(c.dir)}`, P.now, 0, into > 0.08 ? 0 : 0.1, 0.8, off);
    }

    if (reading) {
      // --- on the way out of a corner: is there room to let it run?
      const nearly = j < corners.length && s > corners[j].s1 - 7, done = nearly ? j : j - 1, next = done + 1;
      if (done >= 0 && next < corners.length && !said[done].exitSaid && !said[next].called && s < corners[done].s1 + car.speed * 0.8 && s > corners[done].s1 - 7) {
        const exit = said[done], off = () => { exit.exitSaid = true; }, length = ahead.turnIn[next] - Math.max(0, ahead.when(corners[done].s1));
        // "Go, go, go!" and "U-turn left! Brake!" do not belong in one breath
        if (length > 4 && ahead.act[next] > (corners[next].strength > 2 ? 5 : 3.4) && this._mudAhead(run) > 5) add('straight', -1, this._words(`exit${done}`, 'nav.straight', 9, 'abc'), P.straight, 0, 0, 0.7, off);
        else if (length > 2.4 && ahead.act[next] > 2.8 && exit.whim < 0.3) add('straight', -1, this._words(`exit${done}`, 'nav.straight', 9, 'd'), P.straight, 0, 0, 0.5, off);
      }
    }
    // --- the finish, which anyone can see
    const line = ahead.when(stage.finishS), home = said[corners.length - 1];
    if (j >= corners.length && !home.exitSaid && line > 1.6 && (reading || visibleRoad(run, 'nav') > stage.finishS - s)) {
      add('near', -1, this._words('near', 'nav.near'), P.hint, 0, 0, Math.min(line, 6) - 1.5, () => { home.exitSaid = true; });
    }
    // --- the last corner deserves saying so
    const end = corners.length - 1;
    if (reading && j === end && s > corners[end].s0 + 4 && !said[end].longSaid) add('last', -1, 'nav.last', P.hint, 0, 0, 1, () => { said[end].longSaid = true; });

    /** Seconds until something more important than that has to be said. */
    const roomFor = (priority) => { let room = 9; for (const b of items) if (b.priority > priority && b.until >= 0) room = Math.min(room, Math.max(waits(b), b.ideal <= 0 ? b.until : 0) - BREATH); return room; };
    const busy = items.reduce((end, b) => (b.priority > P.hint && b.until >= 0 && b.ideal < 9 ? Math.max(end, Math.max(b.ideal, 0) + durationOf(b.id) + BREATH) : end), 0);
    this._offerPatches(run, reading, roomFor(P.hint), busy, add);

    // --- the cabin, in as many words as there is time for
    const room = roomFor(P.cabin);
    this._offerWishes(run, room, quiet, items, add);

    // --- nothing to go on
    if (run.cabin.tablet.lost && t > this.nextGuess && this.sees === 0 && quiet > 1.5) add('cabin', -1, this._words('guess', 'nav.guess', room), P.chat, 0, 0, 1, () => { this.nextGuess = t + this.rng.range(13, 22); });

    // --- a kind word, now and then, or whatever goes through his head
    this._maybePraise(run, add, quiet, roomFor(P.chat));
    this._maybeChat(run, add, quiet);
    return items;
  }

  /**
   * What lies on the road, what comes down on it, and where it drops away. In a few words if there is time for them, in one if there is not.
   * @param {Run} run @param {boolean} reading @param {number} room s until something more important has to be said @param {number} busy s until all of that has been said
   */
  _offerPatches(run, reading, room, busy, add) {
    const { ahead, corners, stage } = this, { s, car } = run, next = corners[this.here];
    // in front of his eyes, or in his head: with the corners he has learned by heart comes everything that lies between them
    const knows = (at) => reading || (this.learn > 0 && (this.known >= corners.length - 1 || at < corners[this.known + 1].s0));
    /** When the car is out of the last bend before `at`, s. 0 = there is none to come out of. */
    const outOf = (at) => { let t = 0; for (const x of corners) if (x.s0 < at && x.s1 > s && x.s0 < s + 60) t = ahead.when(Math.min(at, x.s1 - 3)); return t; };

    const k = stage.puddles.findIndex((m, q) => !this.puddlesSaid[q] && m.s - m.len / 2 >= s), m = stage.puddles[k];
    if (m && run.options.mud && knows(m.s - m.len / 2)) {
      const when = ahead.when(m.s - m.len / 2), done = () => { this.puddlesSaid[k] = true; };
      // A patch on one half of the road can be missed, if he is told in time which side is dry. In the middle of a bend, though,
      // "keep left" sounds like more of that bend: it waits for the way out, or it is just "Mud!"
      const dry = m.lat > 0 ? 1 : -1, out = outOf(m.s - m.len / 2), long = durationOf(`nav.keep.${side(dry)}`);
      const half = Math.abs(m.lat) > 0.4 && m.wid < 0.75 * stage.width[Math.round(m.s / stage.ds)] && !(next && next.dir !== dry && ahead.turnIn[this.here] - when < 0.6) && out < when - 0.9 - long;
      const id = this._words(`mud${k}`, half ? `nav.keep.${side(dry)}` : 'nav.mud'), d = durationOf(id || ''), early = half ? 0.4 : 0;
      const one = this._words(`splash${k}`, 'nav.splash'), d1 = durationOf(one || ''), from = when - 5;
      if (when < Infinity) {
        // No room for a sentence before the next corner has to be called, and none after it? One word: "Water!" And if it is that or nothing, never mind the small talk
        const last = when - 0.3 - d1;
        if (one && (when - 0.5 - early - d < 0 || (room < d && busy + d > when - 0.5 - early))) add('mud', -1, one, last < 1.2 ? P.turn : P.hint, from, from, last, done);
        else add('mud', -1, id, P.hint, half ? Math.max(from, out) : from, Math.max(when - 1.4 - early - d, half ? out : 0), when - 0.5 - early - d, done);
      }
    }
    // --- whatever lives up there
    const q = stage.drops.findIndex((x, i) => !this.dropsSaid[i] && x.s > s);
    if (q >= 0 && run.options.mud && knows(stage.drops[q].s)) {
      const when = ahead.when(stage.drops[q].s), id = this._words(`drop${q}`, this.sky, room), d = durationOf(id || '');
      if (when < Infinity) add('mud', -1, id, P.hint, when - 4.4 - d, when - 1.2 - d, when - 0.2 - d, () => { this.dropsSaid[q] = true; });
    }
    // --- jumps
    const n = stage.crests.findIndex((x, i) => !this.crestsSaid[i] && x.s >= s), c = stage.crests[n];
    if (!c || !knows(c.s)) return;
    // "keep it straight" is bad advice with a corner on the far side, and there he has to know about the hump as well
    const after = corners.find((x) => x.s0 > c.s), gap = after ? after.s0 - c.s : 999, trap = gap < 30;
    // and nobody can keep it straight who is still in a bend
    const when = ahead.when(c.s), free = gap > 45 && outOf(c.s) <= Math.max(0, when - 4.4), big = free && c.height > BIG;
    const only = `bcd${free ? 'a' : ''}${this.crestsSaid.includes(true) ? 'e' : ''}`;
    const id = (big && this._words(`big${n}`, 'nav.jump', 9, 'f')) || this._words(`jump${n}`, 'nav.jump', room, big ? 'a' : only), d = durationOf(id || '');
    const lift = Math.max(ahead.speedAt(when), car.speed) ** 2 * sharpness(c), early = trap ? 1.6 : big ? 1.9 : 1.1;
    if (when < Infinity && lift > (trap ? 0.61 : 0.765) * ahead.gravity) add('jump', -1, id, P.hint, when - early - 1.8 - d, when - early - d, when - 0.35 - d, () => { this.crestsSaid[n] = true; });
  }

  /** Things from the cabin, in words that fit into `room` seconds. @param {Run} run */
  _offerWishes(run, room, quiet, items, add) {
    const { t, here } = this;
    for (let k = this.wishes.length - 1; k >= 0; k--) {
      const w = this.wishes[k];
      if (t > w.until) { this.wishes.splice(k, 1); continue; }
      // small talk waits until the car is through the next turn-in
      if (t < w.from || (w.priority === P.chat && (this.load > 0.6 || quiet < 0.3 || (here < this.corners.length && run.s < this.corners[here].s0 && this.ahead.turnIn[here] < 1.3)))) continue;
      if (w.base === 'nav.seek' && this.hands.job !== 'fetch') continue;             // not looking for it yet
      // no "keep it straight" into a bend, and no "I can't read and wipe" without anything to read
      if (w.base === 'nav.wipe') w.only = `ad${here < this.corners.length && this.ahead.turnIn[here] < 3 ? '' : 'b'}${run.cabin.tablet.lost ? '' : 'c'}`;
      add('cabin', -1, this._words(w.base, w.base, room, w.only), w.priority, 0, 0, w.until - t, () => { this._forget(w.base); });
      if (w.base === 'nav.drop' && items.length) items[items.length - 1].blurt = true;            // breaks off whatever else he was saying
    }
  }

  /** The early warning for corner i, in whatever words suit how much time there is. @param {Run} run */
  _offerCorner(run, i, add) {
    const { ahead, corners, said, skill, t } = this, c = corners[i], mine = said[i], { s } = run;
    const act = ahead.act[i], turnIn = ahead.turnIn[i], hard = c.hairpin ? 'H' : c.strength;
    if (act === Infinity && turnIn === Infinity) return;
    // Still busy with the last corner? "Into right!" is clear, "Right!" would be an instruction for now.
    // So plain calls wait for the way out, unless waiting would make them late.
    const zigzag = mine.wantsZigzag && !said[i + 1].called;
    const before = i > 0 ? corners[i - 1] : null, way = before ? before.s0 + (c.hairpin || zigzag ? 0.6 : 0.85) * (before.s1 - before.s0) : 0;
    const inside = before && s < way, exit = inside ? ahead.when(way) : 0;
    // A soft bend, and this one the other way right behind it: "Soft left... then right!" in one breath, before the first of them
    const second = i > 0 && this.pair[i - 1] && said[i - 1].called;
    const joined = inside && !zigzag && (second || turnIn - ahead.out[i - 1] < CLOSE_GAP || act - exit < (c.hairpin ? 2.9 : 1.9));
    let wait = inside && !joined && act - exit > (c.hairpin || zigzag ? 2.9 : 1.9) ? exit : 0;
    const base = zigzag ? `nav.zigzag.${side(c.dir)}` : joined ? `nav.then.${side(c.dir)}${hard}` : `nav.turn.${side(c.dir)}${hard}`;
    const done = (kind) => () => {
      const about = zigzag && kind === 'turn' ? [mine, said[i + 1], said[i + 2]] : [mine];
      for (const m of about) { m.called = true; m.saidAt = t; m.saidEnd = this.mouth.until; m.told = this.mouth.until - t < act - 0.8; }
    };

    // Hard corners are approached fast and driven slowly: a warning that comes too early there only makes people brake too
    // early. Hairpins are the exception, nobody wants to hear about those late, so he saves being late for the others.
    let lead = skill.lead + mine.wobble;
    if (c.hairpin) lead -= mine.late ? 0.4 : 0;
    else lead -= (c.strength === 3 ? 0.35 : 0) + (mine.late && !this.pair[i] ? 0.9 : 0);
    if (this.hands.job === 'door') lead -= 0.45;                   // one eye on the door
    lead = clamp(lead, 0.55, 2.9) + (this.pair[i] ? 0.9 : 0);      // the other one has to go in there as well

    // He reads it the wrong way round and has to correct himself. Only where there is time to be wrong, never on a
    // hairpin or behind a hump, never twice running. Most corners do not leave that time, so the risk adds up until one does.
    if (mine.muddle < Math.min(0.5, this.slipDebt) && !joined && !zigzag && !c.hairpin && ahead.entry[i] === c.s0 && i > 0 && !said[i - 1].slipped) {
      const id = this._words(`slip${i}`, `nav.slip.${side(c.dir)}`), d = durationOf(id || ''), start = act - d - Math.max(1.6, lead);
      if (id && Math.min(act, turnIn) - d > 1.5) {
        add('slip', i, id, P.turn, Math.max(wait, start - 1), Math.max(wait, start), act - d - 1.5, () => {
          done('slip')(); mine.told = false; mine.slipped = true; this.slipDebt -= 1;
          if (c.strength === 3) this._wish(`nav.turn.${side(c.dir)}3`, P.turn, d + 0.2, 0.6, 'ab');       // the correction does not say how hard it is
        });
        return;
      }
    }

    // no need to tell someone to brake who is slow enough already
    const id = this._words(`turn${i}`, base, 9, !joined && !zigzag && c.strength === 3 && !c.hairpin && turnIn - act < 0.25 ? 'ab' : null);
    if (!id) return;
    const d = durationOf(id);
    if (/Brake/.test(NAV[id][0]) && !c.hairpin) lead = Math.min(lead, 1.6);  // he will do as he is told the moment he hears it
    let ideal = act - lead - d, from = act - 3.3 - d, until = act - 1.4 - d;
    // A splash means wipers, and wipers mean no map. A corner that would come up while he is wiping has to be out before
    // the mud, even if that is early.
    const wet = this._mudAhead(run);
    if (wet < act + 0.5 && ideal + d > wet - 0.15 && ideal < wet + BUSY) { ideal = Math.min(ideal, wet - 0.15 - d); from = Math.min(from, act - BUSY - 2 - d); until = Math.min(until, wet - d + 0.2); }
    // "...into left!" must not be the last thing he hears before he has to turn right: say it well before that, or once he is turning
    const entry = before && before.dir !== c.dir && s < before.s0 + 1 && said[i - 1].called ? ahead.turnIn[i - 1] : 0;
    if (entry > 0) {
      // the last good start before it, and the first one after it: after a soft one he waits until the driver is well into it
      const early = entry - 0.8 - d, after = Math.max(entry + 0.15, second ? Math.min(ahead.when(before.s0 + 0.4 * (before.s1 - before.s0)), act - d - 1) : 0);
      if (second && early >= 0) { ideal = from = 0; until = early; } else if (early < 0 || (ideal > early && ideal < after && act - after - d > 1)) { wait = Math.max(wait, after); until = Math.max(until, wait + 0.1); }
      else if (ideal > early && ideal < after) { ideal = early; from = Math.min(from, early); }
    }
    if (until >= 0 || act - d > 0.15) { add('turn', i, id, P.turn, Math.max(from, wait), Math.max(ideal, wait), Math.max(until, 0), done('turn')); return; }

    // too late for a warning. Only words that end before the corner starts are any use now.
    if (inside && !joined) return;
    const now = joined ? id : this._words(`now${i}`, `nav.now.${side(c.dir)}`), dn = durationOf(now || '');
    if (turnIn - dn > 0.05) {
      const rushing = !joined && c.strength > 1 && run.car.speed > ahead.speed[i] + 3 && run.car.brake < 0.3;
      const loud = rushing ? this._words(`panic${i}`, `nav.panic.${side(c.dir)}`) : now;
      const id2 = loud && turnIn - durationOf(loud) > 0.05 ? loud : now;
      add('late', i, id2, rushing ? P.alarm : P.now, 0, 0, 0.2, () => { done('late')(); mine.told = false; mine.nudged = true; });
    }
  }

  /** A corner he has not read, but can see coming. @param {Run} run */
  _offerGuess(run, i, add) {
    const { said, ahead, skill, t, corners } = this, c = corners[i], mine = said[i], lost = run.cabin.tablet.lost;
    if (i !== this.spotted || this.sees < (lost ? skill.react * 0.8 : 0.3)) return;
    if (!lost && ahead.act[i] > 0.9) return;                       // hands full: only if it is about to matter
    const before = i > 0 ? corners[i - 1] : null, way = before ? (run.s - before.s0) / (before.s1 - before.s0) : 1;
    if (way < 0.6) return;                                         // one bend at a time
    const d = side(c.dir), soon = ahead.turnIn[i] < 1.4;
    // he cannot tell how hard it is, and "now" only means now
    let id = c.strength < 2 ? this._words(`guess${i}`, `nav.turn.${d}1`) : `nav.blind.${d}`;
    if (c.strength > 1 && (mine.whim > 0.65 || id === this.lastId)) {
      if (way < 0.85) id = `nav.then.${d}2`;
      else id = this._words(`guess${i}`, soon ? `nav.now.${d}` : `nav.turn.${d}2`, 9, soon ? null : 'b');
    }
    if (!id || ahead.turnIn[i] < durationOf(id) + 0.1) return;
    add('guess', i, id, P.turn, 0, 0, 0.5, () => { mine.called = true; mine.nudged = soon; mine.saidAt = t; mine.saidEnd = this.mouth.until; });
  }

  /** Does the next corner have to be called within so many seconds? */
  _callDue(within) {
    let i = this.here;
    while (i < this.corners.length && this.said[i].called) i++;
    return i <= this.known && i < this.corners.length && this.corners[i].strength > 1 && this.ahead.act[i] - 2.4 < within;
  }

  /** Seconds until the car goes through mud, or something comes down on it. Infinity if there is nothing coming. @param {Run} run */
  _mudAhead(run) {
    if (!run.options.mud) return Infinity;
    for (const at of this.dirt) if (at >= run.s) return this.ahead.when(at);
    return Infinity;
  }

  /** Seconds he can do without the map: until he has to say something about a corner that he does not have in his head. */
  _spare(run) {
    let i = this.known + 1;
    while (i < this.corners.length && this.corners[i].s0 < run.s) i++;
    // the first few nobody has seen on the map yet. He knows roughly how fast corners come here
    return i < this.corners.length ? Math.min(this.ahead.act[i], this.ahead.when(this.corners[i].s0)) - 3 : 9;
  }

  /** After a few corners taken well, where the road leaves time for it. Not too often, or it means nothing. @param {Run} run @param {number} room s until he has to say something useful */
  _maybePraise(run, add, quiet, room) {
    const { trouble, corners, t } = this, j = this.here - 1;
    if (this.streak < 2 || j < 0 || run.s > corners[j].s1 + 25 || run.car.speed < 9 || quiet < 0.3) return;
    if (t - trouble.drama < 5 || t - trouble.goodAt < 22 || this.said[j].whim > 0.8) return;
    const id = this._words('good', 'nav.good', room);
    if (durationOf(id || '') < room) add('good', -1, id, P.chat, 0, 0, 0.6, () => { this.streak = 0; trouble.goodAt = t; this._look(1.05, -0.03, 0.7); });
  }

  /** On a long quiet stretch people say things. Once a run, never what he said the last time, and never when there is something to do. @param {Run} run */
  _maybeChat(run, add, quiet) {
    const { t, stage, ahead, trouble } = this, lake = this.lakeRests < 1 && this.onLake(run), base = lake ? 'nav.lake' : 'nav.chat';
    if (this.chatted || quiet < (lake ? 1.2 : 2.5) || run.car.speed < 9 || t - trouble.drama < 4 || this.wishes.length) return;
    if (!lake && (run.time < 14 || this.load > 0.4)) return;
    const id = this._words(base, base), room = durationOf(id || '') + 1.6;
    // nothing to say about the road until this is out, and no puddle, no birds, no finish either
    let i = this.here;
    while (i < this.corners.length && this.said[i].called) i++;
    const next = i < this.corners.length ? ahead.act[i] - this.skill.lead - 1 : ahead.when(stage.finishS) - 6;
    if (next < room || this._mudAhead(run) < room + 1.5 || (i > this.here && ahead.turnIn[this.here] < room)) return;
    add('cabin', -1, id, P.chat, 0, 0, 0.4, () => { this.chatted = true; if (lake) this.lakeRests = 4; this._look(1.05, -0.03, 1.2); });
  }
  /** @param {Run} run */
  onLake({ s }) { return (this.stage.parts.lake || []).some(([a, b]) => s > a + 10 && s < b); }

  // ---------------------------------------------------------------------------------------------- watching the driver

  /** Where the car is really going: out of the windscreen, not off the map. @param {Run} run */
  _watchRoad(run) {
    const { car, s } = run, { stage, road } = this;
    const v = Math.hypot(car.vel.x, car.vel.z);
    road.v = v;
    road.heading = v > 2 ? Math.atan2(-car.vel.x, -car.vel.z) : car.yaw;
    const turn = clamp(car.angVel.y, -1, 1);
    const place = (time, out) => {
      const h = road.heading + turn * time * 0.5;
      road.x = car.pos.x - Math.sin(h) * v * time; road.z = car.pos.z - Math.cos(h) * v * time;
      return stage.locate(road.x, road.z, s + v * time, out);
    };
    place(0.45, road.soon);
    place(0.85, road.later);
    stage.at(s, road.here);
    road.askew = wrapAngle(car.yaw - road.here.yaw);
    // where the road goes on, from where the driver sits, and whether he is on his way there: closer to it, or coming round
    const on = stage.at(s + 12, _at), way = wrapAngle(Math.atan2(-(on.x - car.pos.x), -(on.z - car.pos.z)) - car.yaw);
    road.better = damp(road.better, (road.off - run.offRoad + 3 * (Math.abs(road.way) - Math.abs(way))) / PLAN, 5, PLAN);
    road.way = way; road.off = run.offRoad;
    const t = this.trouble;
    t.astray = run.offRoad > 1.2 || (v < 2.5 && Math.abs(way) > ASKEW && run.time > 2) ? t.astray + PLAN : 0;
    t.off = run.offRoad > 0.4 ? t.off + PLAN : 0;
    // pointing the wrong way, or reversing down the road for no reason he can see
    const reversing = car.speed < -2 && run.offRoad < 0.3 && this.t - t.hitAt > 6 && this.t - t.stillSaid > 6;
    t.back = (Math.abs(road.askew) > 2 && v > 1.2) || reversing ? t.back + PLAN : 0;
    t.still = Math.abs(car.speed) < 0.7 && run.time > 2 ? t.still + PLAN : 0;
    if (road.soon.edge > 1.2 && v > 7) this.braceFor = Math.max(this.braceFor, 0.3);        // this is going to hurt
    // surviving a trip over the grass, and big slides, and long jumps
    if (t.off > 0.5) t.wasOff = this.t;
    else if (run.offRoad < 0.1 && this.t - t.wasOff < 0.6 && v > 6 && this.t - t.hitAt > 3) { t.wasOff = -99; this._wish('nav.scare', P.chat, 0.3, 1, 'd'); }
    if (v > 9 && Math.abs(car.slipAngle) > 0.75 && this.t - t.scareAt > 12) { t.scareAt = this.t; this._wish('nav.scare', P.cabin, 0, 0.5, 'a'); }
    t.air = car.airborne ? t.air + PLAN : 0;
    if (t.air > 0.2 && t.air < 0.3 && this.rng.chance(0.3)) this._wish('nav.air', P.chat, 0, 0.3);
    if (t.off > 0 || v < 3) t.drama = this.t;
    road.lost = run.offRoad > 2.5 || t.back > 0.4 || t.still > 1 || car.speed < 1.5;
    // the next bend he could point at through the windscreen
    let i = this.here;
    while (i < this.corners.length && this.corners[i].s0 < s) i++;
    const inView = i < this.corners.length && this.corners[i].s0 + 6 < s + visibleRoad(run, 'nav');
    this.sees = inView && i === this.spotted ? this.sees + PLAN : 0;
    this.spotted = i;
  }

  /** An alarm. Alarms are not planned, they just come out. */
  _shout(base, priority, about, kind, only = null) {
    const ok = this._say(this._phrase(base, 9, only), priority, about, kind);
    if (ok) this.trouble.alarmEnd = this.mouth.until;
    return ok;
  }

  /** Shouts about what the driver is doing. Returns true if it is no time for anything else. @param {Run} run */
  _watch(run) {
    this.trouble.charging = false;
    if (this._watchLost(run)) return true;
    return this.road.v > 4 && this.here < this.corners.length && this._watchCorner(run);
  }

  /** Off the road, backwards, or not going anywhere. @param {Run} run */
  _watchLost(run) {
    const { trouble, road, t, stage } = this, { car } = run, atDriver = () => this._look(1.1, -0.03, 1.3);
    if (this._leadBack(run)) return true;
    // whoever backs out because he was told to is not going the wrong way
    if (trouble.back > 1.1 && !(car.speed < -0.5 && t - trouble.sentBack < 10)) {
      if (t - trouble.backSaid > 5 && this._shout('nav.wrongway', P.alarm, -1, 'driver')) { trouble.backSaid = t; atDriver(); }
      return true;
    }
    if (trouble.still > 2) {
      // Wedged against something, or just parked? Ask less and less often: he may have gone to make tea.
      const wedged = run.offRoad > 0.3 || t - trouble.hitAt < 8, again = trouble.nags > 0;
      if (t - trouble.stillSaid > Math.min(40, (wedged ? 4 : 6) * 1.6 ** trouble.nags)) {
        // backwards does not work either? Then the other way
        const only = !wedged ? 'b' : car.gear < 0 && car.brake > 0.3 ? 'c' : 'a', line = !wedged && again && this.lastId === 'nav.stuck.b' ? 'nav.go' : 'nav.stuck';
        if (this._shout(line, P.cabin, -1, 'driver', line === 'nav.stuck' ? only : null)) { trouble.stillSaid = t; trouble.nags++; if (only === 'a') trouble.sentBack = t; atDriver(); }
      }
      return true;
    }
    if (road.v > 4) trouble.nags = 0;
    const cooled = t > trouble.alarmEnd + 0.4;
    if (road.v > 5 && run.offRoad > 0.2 && cooled && t - trouble.scareAt > 5 && stage.treesNear(road.x, road.z, 1.5, _trees).some((i) => !stage.trees.soft[i] && aTree(stage.place, stage.trees.kind[i]))) {
      if (this._shout('nav.scare', P.panic, -1, 'driver', 'bc')) { trouble.scareAt = t; this.braceFor = 0.8; return true; }
    }
    // rock, or nothing at all, where the road is going to be missed in half a second
    const missing = road.v > 7 && road.soon.edge > 0.6 && cooled && t - trouble.scareAt > 5 ? this._besideRoad(road.soon) : '';
    if (missing && this._shout(missing, P.panic, -1, 'driver')) { trouble.scareAt = t; this.braceFor = 0.8; return true; }
    // "go back!" is no help to somebody who is on his way there already
    if (trouble.off > 0.5 && cooled && t - trouble.offSaid > 8 && road.better < 1) {
      const woods = run.offRoad > 3.5 && this.book.get('nav.off').includes('nav.off.c') && stage.treesNear(car.pos.x, car.pos.z, 9, _trees).length;
      if (this._shout('nav.off', P.alarm, -1, 'driver', woods ? 'c' : 'ab')) { trouble.offSaid = trouble.sentBack = t; return true; }
    }
    return car.speed < -1.5;                                   // backing up: no use reading him the road
  }

  /**
   * Off the road, or standing across it: which way is it? Seen from where the driver sits, whatever he has to do to get there,
   * and again and again until he is on his way. Needs the map, or a road that is near enough to see. @param {Run} run
   */
  _leadBack(run) {
    const { trouble, road, t } = this, { offRoad } = run;
    if (!trouble.astray) { trouble.leads = 0; return false; }
    if (trouble.astray < 1.5 || road.better > 1 || t < trouble.alarmEnd + 0.5 || t - trouble.ledAt < Math.min(6, 2.8 * 1.25 ** trouble.leads) || !(this.canRead(run) || offRoad < 10)) return false;
    const off = Math.abs(road.way), leading = t - trouble.ledAt < 9;
    // straight behind him left is as good as right: then he sticks to what he said before
    const dir = off > 2.5 && leading && trouble.led ? trouble.led : Math.sign(road.way);
    let line = '';
    if (off > (offRoad > 1.2 ? 0.35 : ASKEW)) line = road.v > 7 ? `nav.panic.${side(dir)}` : offRoad > 1.2 && this._phrase(`nav.road.${side(dir)}`) ? `nav.road.${side(dir)}` : `nav.now.${side(dir)}`;
    else if (leading && trouble.led && offRoad > 5) line = 'nav.road.on';         // he has found it
    if (!line || !this._shout(line, P.alarm, -1, 'driver')) return false;
    trouble.ledAt = t; trouble.led = line === 'nav.road.on' ? 0 : dir; trouble.leads++;
    return true;
  }

  /** What he is about to shout about instead of the road. @param {import('../types').RoadPos} p @returns {string} a line, or nothing */
  _besideRoad(p) {
    const { walls, place, py, ds } = this.stage, i = Math.round(p.s / ds), right = p.lat > 0 ? 1 : 0;
    if (walls && walls.at[right][i] < 2.5) return walls.hard[right][i] ? 'nav.wall' : '';
    return place.fall && this.stage.heightAt(this.road.x, this.road.z) < py[i] - 0.4 * place.fall ? 'nav.edge' : '';
  }

  /** The corner in front of us, or the one we are in: from "brake" to "no, the OTHER left". @param {Run} run */
  _watchCorner(run) {
    const { trouble, road, t, corners, said } = this, { car, s } = run;
    const j = this.here, c = corners[j], mine = said[j], dir = c.dir, name = side(dir), room = c.s0 - s, left = (c.s1 - s) / (c.s1 - c.s0);
    // he can only shout about a corner he has read, or can see
    if (!(j <= this.known || room < 0 || (j === this.spotted && this.sees > 0.35))) return false;
    const turning = car.angVel.y * dir, wheel = car.steerAngle * dir;                     // both + when he is doing the right thing
    const leaving = road.later.edge > 0.5 && road.later.lat * dir > 0;                    // off the outside in under a second
    const cooled = t > trouble.alarmEnd + 0.55;
    const done = (count) => { mine[count]++; mine.called = mine.nudged = true; mine.saidEnd = Math.max(mine.saidEnd, this.mouth.until); trouble.drama = t; return true; };

    // Turning the wrong way. That happens at turn-in: further round it is someone catching a slide or straightening up.
    // shouting "right" is no help if the road goes left by the time it is out
    const next = corners[j + 1], lasts = !next || next.dir === dir || (next.s0 - s) / road.v > durationOf(`nav.wrong.${name}.a`) + 0.8;
    const contrary = room < road.v * 0.25 && left > 0.7 && wheel < -0.05 && turning < -0.08 && car.slipAngle * dir < 0.12;
    // Nobody deserves that who is only steering away from the inside of the bend, or catching a slide after he had it right. At a crossing
    // it is another matter: a touch of the wheel the right way and then off down the other road, that happens
    if (wheel > 0.08 && room < road.v) trouble.rightAt = t;
    const honest = run.lat * dir < -0.2 || (!this.crossing[j] && t - trouble.rightAt < 1.2);
    trouble.wrong = contrary && !honest && road.later.lat * dir > 1.2 ? trouble.wrong + PLAN : 0;
    // (on ice a car points everywhere for a moment, and he would never stop shouting)
    if (trouble.wrong > 0.14 + 0.6 * Math.max(0, 0.9 - this.ahead.grip[j]) && lasts && mine.wrongs < 2 && this._shout(`nav.wrong.${name}`, P.wrong, j, 'wrong')) { this._look(1.1, -0.03, 0.8); return done('wrongs'); }

    // Coming in too fast and not doing anything about it. Plenty of people brake late and get away with it, so he only
    // shouts at a foot that is still on the throttle, or when it is getting silly. If that does not help he gets louder.
    const grip = this.ahead.grip[j], can = cornerSpeed(c.minR, 0.72, grip), slowing = car.brake > 0.3 || this.accel < -3 * Math.min(1, grip);
    const goal = s < this.ahead.entry[j] + 4 ? this.ahead.entry[j] : c.s0;                 // once over the hump, what is left is the road up to the corner
    const need = room > -6 && road.v > can * 1.08 ? (road.v ** 2 - can ** 2) / (2 * Math.max(goal + 4 - s, 6) * grip) : 0;
    const speaking = this.mouth.about === j && t < this.mouth.until + 0.3, heard = t > mine.saidEnd + 0.45 && !speaking;
    // a soft one needs no brakes at all, except on ice: there even a little too fast is too fast
    trouble.charging = !slowing && need > (c.strength === 1 ? 3 : (car.throttle > 0.4 ? 6.4 : 8.6) + (c.strength > 2 ? 0 : 1));
    if (trouble.charging && mine.called && heard) {
      if (mine.brakes === 0 && cooled) {
        const time = (this.ahead.entry[j] - s) / road.v, only = room < 4 ? 'c' : need > 9 ? 'b' : time > 2.4 ? 'ad' : 'ab';      // the long version only while there is time for it
        if (this._shout('nav.brake', P.alarm, j, 'brake', only)) { mine.brakes++; trouble.drama = t; return true; }
      } else if (mine.brakes > 0 && mine.panics < 1 && t > trouble.alarmEnd + 0.3 && need > 8 && room < road.v * 1.5) {
        if (this._shout(`nav.panic.${name}`, P.panic, j, 'panic')) { this.braceFor = 0.9; return done('panics'); }
      }
    }
    // straight on where the road is not
    if (room < -1 && left > 0.3 && lasts && leaving && turning < 0.1 && !contrary && wheel < 0.04 && mine.panics < 2 && cooled && !speaking) {
      if (this._shout(`nav.panic.${name}`, P.panic, j, 'panic')) { this.braceFor = 0.9; return done('panics'); }
    }
    // Turning, but not enough of it. Keys are on or off, so a car always wanders a little: only shout if it lasts.
    const wide = leaving && turning > 0.08, early = turning < 0.06 && road.later.lat * dir > 0.4 && Math.abs(road.here.curv) > 0.018 && left > 0.35;
    trouble.wide = c.strength > 1 && room < -3 && left > 0.25 && road.v > 6 && (wide || early) ? trouble.wide + PLAN : 0;
    const nextIsDue = t < this.mouth.until + 0.1 && this.mouth.kind === 'turn' && this.mouth.about !== j;     // the next corner matters more than this one
    if (trouble.wide > (road.soon.edge > 0.3 ? 0.1 : 0.3) && mine.mores < 2 && cooled && !nextIsDue && !(this._callDue(1.2) && road.soon.edge < 0.3)) {
      if (this._shout('nav.more', P.alarm, j, 'more')) { mine.mores++; trouble.drama = t; return true; }
    }
    return false;
  }

  // ---------------------------------------------------------------------------------------------- hands

  /**
   * One job at a time, most urgent first: a door that could swallow the map, a windscreen nobody can see through,
   * a tablet that is not in his hands, and only then the map.
   * @param {number} dt @param {Run} run
   */
  _hands(dt, run) {
    const { tablet, door, mud } = run.cabin, { hands, input, skill, rng } = this;
    input.toggleTablet = false; input.holdKnob = false; input.doorTarget = null;
    if (run.phase === 'wrecked') { hands.job = 'map'; return; }

    if (hands.wasHeld && !tablet.held && !hands.mine) this._dropped(run);
    if (!hands.wasHeld && tablet.held) this._gotIt();
    if (tablet.lost && !hands.lost) {
      hands.lost = true;
      this.wishes.length = 0;
      this._wish('nav.lost', P.now, 0.2, 3);
      this.nextGuess = this.t + 6;
    }
    hands.wasHeld = tablet.held;

    // noticing takes a moment
    // Where it settles all by itself he does not wait until nobody can see: a quick wipe whenever the road leaves time for it.
    const early = this.weather && hands.spare > WIPE_TURN && this.t > this.mouth.until - 0.3;
    const dirty = mud.wipeable > 0.12 && mud.driverCover > (!tablet.held ? 0.14 : early ? WIPE_EARLY : WIPE_ABOVE);
    hands.doorFor = door.latched ? 0 : hands.doorFor + dt;
    hands.mudFor = dirty ? hands.mudFor + dt : 0;
    hands.looseFor = tablet.held || tablet.lost ? 0 : hands.looseFor + dt;
    const bother = (hands.doorFor > 0 ? 1 : 0) + (hands.mudFor > 0 ? 2 : 0) + (hands.looseFor > 0 && hands.thrown ? 4 : 0);
    if (bother & ~hands.bother) hands.react = skill.react * rng.range(0.8, 1.2);          // something new
    hands.bother = bother;

    let job = hands.job;
    // and goes back to the map in time, even if it could be cleaner
    const enough = this.weather && hands.time > 1.2 && mud.driverCover < 0.2 && hands.spare < 1.5;
    const cleaning = hands.job === 'wipe' && mud.wipeable > WIPE_UNTIL && hands.time < 5 && !enough;
    if (tablet.reaching) job = 'fetch';
    else if (hands.doorFor > 0 && (hands.job === 'door' || hands.doorFor > hands.react * (hands.job === 'wipe' ? 0.6 : 1))) job = 'door';      // and stay on it until it is shut
    else if (cleaning || hands.mudFor > hands.react) job = 'wipe';
    else if (!tablet.held && !tablet.lost && (hands.job === 'wipe' || hands.job === 'door' || hands.looseFor > hands.react)) job = 'fetch';
    else if (tablet.held || tablet.lost) job = 'map';
    if (job !== hands.job) this._switch(job, run);
    hands.time += dt;
    hands.arrive -= dt;
    if (hands.arrive > 0) return;

    if (hands.job === 'door') input.doorTarget = 0;
    else if (hands.job === 'wipe') input.holdKnob = !tablet.held;
    else if (hands.job === 'fetch' && !tablet.held && !tablet.reaching) {
      // no use grabbing at it while it is still flying about
      const flying = Math.hypot(tablet.vel.x, tablet.vel.y, tablet.vel.z) > 2;
      if (!flying || hands.time > 1.2) { input.toggleTablet = true; hands.arrive = 0.3; this._forget('nav.drop'); }
    }
  }

  /** @param {Run} run */
  _switch(job, run) {
    const { hands, skill, rng } = this, was = hands.job, { tablet, mud } = run.cabin;
    hands.job = job; hands.time = 0;
    hands.arrive = skill.hand * rng.range(0.85, 1.2);
    if (job === 'wipe') {
      if (tablet.held) { this.input.toggleTablet = true; hands.mine = true; hands.thrown = false; }
      // not again if the door only interrupted him, and in the rain nobody announces every single time
      hands.news = this.t - hands.wipedAt > 6 && this.t - hands.saidAt > (this.weather ? 24 : 0);
      if (hands.news) { hands.saidAt = this.t; this._wish('nav.wipe', P.cabin, 0, 0.9); }
      hands.wipedAt = this.t;
    } else if (job === 'fetch' && was === 'wipe') {
      if (run.phase === 'running' && (hands.news || !this.weather)) this._wish('nav.wiped', P.chat, 0, 0.6);
    } else if (job === 'fetch' && hands.thrown) hands.arrive += skill.hand * rng.range(0.3, 1.6);       // where did it go?
    if (was === 'wipe' && tablet.lost && (hands.news || !this.weather) && run.phase === 'running' && mud.wipeable < 0.1) this._wish('nav.wiped', P.chat, 0, 0.6, 'a');       // the others are about the map
    if (was === 'door') this._forget('nav.door');
    if (was === 'door' && run.cabin.door.latched && run.phase === 'running' && rng.chance(0.5)) this._wish('nav.shut', P.chat, 0.1, 0.8);
  }

  _dropped(run) {
    const { hands } = this;
    hands.thrown = true;
    if (run.phase !== 'running') return;
    this._wish('nav.drop', P.turn, 0.15, 1.5);        // as urgent as a corner, and true until he has a hand on it again
    this._wish('nav.seek', P.chat, 1.6, 1.2);
  }

  _gotIt() {
    const { hands, skill, rng } = this;
    this.foundAt = this.t + skill.find * rng.range(0.75, 1.3);
    this._forget('nav.seek'); this._forget('nav.drop'); this._forget('nav.wiped');
    if (hands.thrown && this.phase === 'running') {
      // "Right. Where are we?" is a terrible thing to say in front of a left-hander
      const next = this.corners[this.here];
      this._wish('nav.grab', P.chat, 0, 0.6, next && next.dir > 0 ? 'ab' : null);
    }
    hands.mine = false; hands.thrown = false;
  }

  // ---------------------------------------------------------------------------------------------- eyes and body, for the renderer

  /** Look somewhere for a moment. yaw + is left, toward the driver. */
  _look(yaw, pitch, seconds) { this.glance.until = this.t + seconds; this.glance.yaw = yaw; this.glance.pitch = pitch; }

  /** @param {number} dt @param {Run} run */
  _eyes(dt, run) {
    const { pose, hands, mouth, t } = this, { tablet, door } = run.cabin;
    let target = CABIN.tabletHold, yaw = 0, pitch = 0;
    if (hands.job === 'wipe') target = hands.time < 0.35 ? CABIN.knob : ROAD;
    else if (hands.job === 'door') target = hands.time < 0.6 ? doorPoint(door.angle, CABIN.doorHandle.x, CABIN.doorHandle.y, _v) : ROAD;
    else if (!tablet.held && !tablet.lost) target = tablet.pos;
    else if (tablet.lost) target = ROAD;
    const shouting = t < mouth.until && mouth.priority >= P.turn;
    if (shouting && hands.job === 'map') target = ROAD;               // looks up to check the corner is really there
    aim(target, _aim); yaw = _aim.yaw; pitch = _aim.pitch;
    if (t < this.glance.until && hands.job !== 'fetch') { yaw = this.glance.yaw; pitch = this.glance.pitch; }
    pose.lookYaw = damp(pose.lookYaw, yaw, 10, dt);
    pose.lookPitch = damp(pose.lookPitch, pitch, 10, dt);
    const scared = this.braceFor > 0 ? 1 : run.car.airborne ? 0.45 : 0;
    pose.brace = damp(pose.brace, scared, scared > pose.brace ? 14 : 3, dt);
    if (hands.job === 'fetch') pose.task = 'reach';
    else if (hands.job === 'wipe') pose.task = 'knob';
    else if (hands.job === 'door') pose.task = 'door';
    else if (pose.brace > 0.7) pose.task = 'brace';
    else if (shouting && (mouth.kind === 'wrong' || tablet.lost)) pose.task = 'point';
    else pose.task = tablet.lost ? 'brace' : 'tablet';
  }
}

const stateOfTheRoad = () => ({
  v: 0, heading: 0, askew: 0, lost: false, x: 0, z: 0, way: 0, off: 0, better: 0,
  here: { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 },
  soon: { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 },
  later: { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 },
});

/** Through the windscreen, at the road. */
const ROAD = { x: 0.25, y: 1.0, z: -4 };
/** Where the navigator's head points to look at a spot in the cabin. */
function aim(p, out) {
  const dx = p.x - CABIN.navEye.x, dy = p.y - CABIN.navEye.y, dz = p.z - CABIN.navEye.z;
  out.yaw = clamp(Math.atan2(-dx, -dz), -1.5, 1.4);
  out.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -1.1, 0.4);
  return out;
}
const _aim = { yaw: 0, pitch: 0 }, _v = { x: 0, y: 0, z: 0 }, _at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }, _trees = [];
