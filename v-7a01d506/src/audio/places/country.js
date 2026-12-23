// What there is to hear on one map and nowhere else: extra loops under the wheels, the air outside, animals, a lake, a storm.
// A recipe (snow.js, desert.js, ...) says what; this is the workshop it gets, and everything it makes here is gone when the map changes.
import { Dial, filter } from '../dial.js';
import { Bed } from './bed.js';

/**
 * @typedef {object} Recipe
 * @property {Partial<typeof import('../road.js').LEVEL>} [level] linear, instead of the forest's
 * @property {Partial<import('../road.js').Tyres>} [tyres]
 * @property {boolean} [quiet] what lands on the glass makes no noise under the floor
 * @property {(c: Country) => Scene} scene called when the sounds have arrived
 */
/**
 * @typedef {object} Scene
 * @property {(dt: number, run: import('../../types').Run, now: number, glide: number, v: number, open: number) => void} update once a frame. v: m/s, open: the door, 0..1
 * @property {(e: import('../../types').GameEvent, run: import('../../types').Run) => boolean | void} [event] true: that was mine, nobody else needs to make a noise about it
 * @property {() => void} [reset] a new run
 */

/** Hz: how much of the outside gets through the tin, and through an open door */
const TIN = 3600, DOOR = 9000;

export class Country {
  /** @param {import('../road.js').RoadSound} road @param {import('../bank.js').Extra} extra @param {Recipe} recipe */
  constructor(road, extra, recipe) {
    const { ctx, mixer, hits, rng } = road;
    this.ctx = ctx; this.road = road; this.mixer = mixer; this.hits = hits; this.rng = rng; this.extra = extra;
    /** @type {Bed[]} */
    this.beds = [];
    /** @type {{ node: StereoPannerNode, dial: Dial }[]} */
    this.pans = [];
    this.outside = filter(ctx, 'lowpass', TIN, 0.5);
    this.outside.connect(mixer.car);
    this.tin = new Dial(this.outside.frequency, TIN, 0.06, 0.03);
    this.scene = recipe.scene(this);
  }

  /** @param {string} name one of the map's own loops, or one of the forest's @param {AudioNode} out @param {number} [glide] */
  bed(name, out, glide = 0.08) {
    const b = new Bed(this.ctx, name, out, glide, (this.beds.length * 0.618) % 1);
    b.play(this.extra.loops[name] || this.road.bank.loops[name]);
    this.beds.push(b);
    return b;
  }
  /** A place of its own outside the car. Turn it with .dial, -1 left .. 1 right */
  pan(value = 0, out = /** @type {AudioNode} */ (this.outside)) {
    const node = this.ctx.createStereoPanner(), p = { node, dial: new Dial(node.pan, value, 0.12, 0) };
    node.connect(out);
    this.pans.push(p);
    return p;
  }
  /** Under the floor of one side of the car, through the same tin as the tyres. @param {number} k 0 = left */
  floor(k) { return this.road.sides[k].tin; }
  /** The two wheels of one side. @param {number} k @returns {import('../road.js').Side} */
  wheels(k) { return this.road.sides[k].feel; }

  /** Something outside, once. far: 0 beside the car .. 1 over there. @param {string} name @param {number} level dB @param {{ pan?: number, far?: number, rate?: number, delay?: number }} [o] */
  cry(name, level, { pan = this.rng.range(-0.7, 0.7), far = 0.6, rate = this.rng.range(0.94, 1.06), delay = 0 } = {}) {
    return this.hits.play(name, level, { pan, rate, delay, dull: 6500 - 4600 * far, room: 0.15 });
  }

  update(dt, run, now, glide, v, open) {
    this.tin.to(TIN + DOOR * open, now);
    this.scene.update(dt, run, now, glide, v, open);
  }
  event(e, run) { return !!this.scene.event?.(e, run); }
  reset() { this.scene.reset?.(); }

  /** Off to another map. */
  leave() {
    for (const b of this.beds) b.end();
    const { outside, pans, mixer, ctx } = this;
    mixer.pipe.to(1, ctx.currentTime);
    mixer.setRock(null);
    setTimeout(() => { outside.disconnect(); for (const p of pans) p.node.disconnect(); }, 900);
  }
}

/** Something that happens every now and then: next() is true when it is time again. */
export class Now {
  /** @param {import('../../core/math.js').Rng} rng @param {number} first s @param {number} from @param {number} to s between one and the next */
  constructor(rng, first, from, to) { this.rng = rng; this.first = first; this.from = from; this.to = to; this.reset(); }
  reset() { this.wait = this.first * this.rng.range(0.6, 1.4); }
  /** @param {number} dt @param {number} [often] 0 = never, 1 = as usual */
  next(dt, often = 1) {
    this.wait -= dt * often;
    if (this.wait > 0) return false;
    this.wait = this.rng.range(this.from, this.to);
    return true;
  }
}

/** How far into a named stretch of road we are, 0..1, with soft ends. @param {[number, number][] | undefined} spans @param {number} s @param {number} soft m */
export function inside(spans, s, soft) {
  let best = 0;
  for (const [a, b] of spans || []) best = Math.max(best, Math.min(1, Math.min(s - a, b - s) / soft + 1));
  return best < 0 ? 0 : best;
}

/** How hard the side of the car is rubbing along a wall, -1 (left) .. 1 (right), or 0. The simulation knows, but a friend's computer only sees where the car is. @param {import('../../types').Run} run */
export function rubbing(run) {
  const { stage, car, s, lat } = run;
  if (!stage?.walls || car.airborne) return 0;
  const i = Math.max(0, Math.min(stage.n - 1, Math.round(s / stage.ds))), side = lat > 0 ? 1 : 0, askew = car.yaw - stage.yaw[i];
  const flank = Math.abs(lat) + 0.86 * Math.abs(Math.cos(askew)) + 1.7 * Math.abs(Math.sin(askew)) - stage.width[i] / 2 - stage.walls.at[side][i];
  if (!(flank > -0.05) || flank > 1.2) return 0;
  return (side ? 1 : -1) * Math.min(1, 0.45 + 4 * (flank + 0.05));
}

/** Metres between two points as a level in dB: 0 at `near` and closer. */
export const fading = (metres, near, perDoubling = 6) => -perDoubling * Math.max(0, Math.log2(metres / near));
