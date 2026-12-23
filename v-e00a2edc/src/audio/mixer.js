// The mixing desk: who goes through which fader, who ducks for whom, and the safety net at the end.
//
//   car    -> ringing ears -> room for speech -> duck -> still alive? -> pause -> [game volume]  \
//             (between two walls of rock the car and the crew also come back from there: rock(), into the ringing ears)
//   unit (countdown and stings from the sat-nav) -> duck ----------------------> [game volume]   \
//   voice  -> intercom tone, levelling -> pause ------------------------------> [voice volume]    > glue -> limiter -> round-off -> out
//             (past the glue, straight into the limiter: glue would make a scream as loud as a mutter)
//   friend -> levelling, tone and volume of its own (friend.js) ------------------------------->  |
//   music  -> duck -> ringing ears -------------------------------------------> [music volume]   /
//   ui     -------------------------------------------------------------------> [menu volume]   /
import { atRate, makeBuffer } from './bank.js';
import { db, Dial, gain, filter, chain } from './dial.js';

/** What everything else does while somebody talks. The friend's voice IS the game, so nothing competes with it. */
const CLEAR = { car: db(-5), music: db(-14), carve: -7 };
/** The browser's own voice, standing in for a missing clip, is faint and out of our hands: get right out of its way. */
const FAINT = { car: db(-11), music: db(-26), carve: -12 };
// `carve`: on top of the duck, the car gives up some of the band that carries consonants
/** Where the two sides of the balance sit: the car as a whole, and speech after it has been levelled. */
const CAR_LEVEL = db(-2), VOICE_LEVEL = db(8);
/** What comes back from a canyon, against what went out. Of the voices far less: it must be there, never in the way */
const ECHO = db(-12), VOICE_ECHO = db(-11);
const DUCK_ATTACK = 0.018, DUCK_RELEASE = 0.24;
/** If nobody calls update() for this long (hidden tab, a crash in the game) the car fades out by itself. */
const DEAD_MAN = 1.6;

/** Slider positions at which the mix sounds the way it was balanced: the defaults in src/ui/settings.js. */
export const BALANCED = Object.freeze({ game: 0.8, music: 0.5, voice: 1, menu: 0.6 });
/** Sliders feel even when loudness, not amplitude, follows them. 1 = as balanced; above that the limiter takes care. */
export const fader = (v, balanced) => Math.pow(Math.min(1, Math.max(0, v)) / balanced, 1.7);

/** Straight through up to 0.8, then rounds off toward 0.98 and never gets there. */
function roundOff() {
  const n = 4097, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * 4, a = Math.abs(x);
    c[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18));
  }
  return c;
}

export class Mixer {
  /**
   * @param {BaseAudioContext} ctx
   * @param {import('./bank.js').Bank | null} bank
   * @param {AudioNode} [out] where to send the result; the speakers unless a test says otherwise
   */
  constructor(ctx, bank, out = ctx.destination) {
    this.ctx = ctx;

    // --- master
    this.master = gain(ctx, 1);
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -16; glue.knee.value = 14; glue.ratio.value = 2.2; glue.attack.value = 0.015; glue.release.value = 0.28;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4; limiter.knee.value = 2; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.09;
    const safety = ctx.createWaveShaper();
    safety.curve = roundOff();
    // Browsers add make-up gain to a compressor. Take it out again, so a quiet signal passes at exactly its own level.
    this.end = gain(ctx, 1);
    this.late = gain(ctx, 1);
    this.late.connect(limiter);
    chain(this.master, glue, gain(ctx, 1 / makeUp(glue)), limiter, gain(ctx, 1 / makeUp(limiter) / 4), safety, this.end, out);

    // --- volume faders
    this.vol = { game: gain(ctx), music: gain(ctx), voice: gain(ctx), menu: gain(ctx) };
    for (const v of Object.values(this.vol)) v.connect(v === this.vol.voice ? this.late : this.master);
    this.volDial = Object.fromEntries(Object.entries(this.vol).map(([k, n]) => [k, new Dial(n.gain, 1, 0.04)]));

    // --- car
    this.car = gain(ctx, CAR_LEVEL);
    this.dullCar = filter(ctx, 'lowpass', 20000, 0.5);
    this.carve = filter(ctx, 'peaking', 1300, 0.45, 0);
    this.carDuck = gain(ctx);
    this.alive = gain(ctx, 0);
    this.carPause = gain(ctx);
    chain(this.car, this.dullCar, this.carve, this.carDuck, this.alive, this.carPause, this.vol.game);
    this.unit = gain(ctx);
    this.unitDuck = gain(ctx);
    chain(this.unit, this.unitDuck, this.vol.game);

    // the two impulse responses, and which ear is which
    this.cabinIn = gain(ctx);
    this.exhaustIn = gain(ctx);
    const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
    this.straight = [gain(ctx), gain(ctx)];
    this.crossed = [gain(ctx, 0), gain(ctx, 0)];
    for (const side of [0, 1]) {
      split.connect(this.straight[side], side); this.straight[side].connect(merge, 0, side);
      split.connect(this.crossed[side], side); this.crossed[side].connect(merge, 0, 1 - side);
    }
    merge.connect(this.car);
    if (bank) {
      for (const [input, ir] of /** @type {[GainNode, AudioBuffer][]} */ ([[this.cabinIn, bank.cabin], [this.exhaustIn, bank.exhaust]])) {
        const c = ctx.createConvolver();
        c.normalize = false;                          // levels are set where the responses are made
        c.buffer = atRate(ir, ctx.sampleRate);
        input.connect(c); c.connect(split);
      }
    }

    /** how much of the engine gets through to you: deep sand and deep snow swallow some of it */
    this.pipe = new Dial(this.exhaustIn.gain, 1, 0.12);

    // --- voices
    this.voice = gain(ctx);
    const level = ctx.createDynamicsCompressor();
    level.threshold.value = -26; level.knee.value = 10; level.ratio.value = 2; level.attack.value = 0.003; level.release.value = 0.12;
    this.voicePause = gain(ctx);
    chain(this.voice, filter(ctx, 'highpass', 150, 0.6), level, gain(ctx, VOICE_LEVEL / makeUp(level)), filter(ctx, 'peaking', 2600, 0.8, 2.5), this.voicePause, this.vol.voice);

    // --- a friend's real voice, levelled in friend.js. Past the pause: people go on talking while the game waits
    this.friend = gain(ctx);
    this.friend.connect(this.master);

    // --- music
    this.music = gain(ctx);
    this.musicDuck = gain(ctx);
    this.dullMusic = filter(ctx, 'lowpass', 20000, 0.5);
    this.musicDip = gain(ctx);
    chain(this.music, this.musicDuck, this.dullMusic, this.musicDip, this.vol.music);

    // --- menu clicks
    this.ui = gain(ctx);
    this.ui.connect(this.vol.menu);

    /** @type {{ from: GainNode, words: GainNode, room: ConvolverNode, out: GainNode, dial: Dial, on: boolean, offAt: number } | null} */
    this.canyon = null;

    this.quietUntil = 0;
    this.nextBeat = 0;
    this.role = '';
  }

  setVolumes(v) {
    const now = this.ctx.currentTime;
    for (const k of /** @type {('game'|'music'|'voice'|'menu')[]} */ (['game', 'music', 'voice', 'menu'])) if (typeof v[k] === 'number') this.volDial[k].to(fader(v[k], BALANCED[k]), now);
  }

  /** The responses were made for the left-hand seat. In the other seat the ears swap over. */
  setRole(role) {
    if (role === this.role) return;
    this.role = role;
    const now = this.ctx.currentTime, right = role === 'navigator' ? 1 : 0;
    for (const n of this.straight) n.gain.setTargetAtTime(1 - right, now, 0.03);
    for (const n of this.crossed) n.gain.setTargetAtTime(right, now, 0.03);
  }

  /** Is there rock to throw the noise back at you on this map? @param {AudioBuffer[] | null} ears what it does to a click, left and right */
  setRock(ears) {
    const { ctx } = this;
    if (this.canyon) { const { from, words, out } = this.canyon; this._listen(false); from.disconnect(); words.disconnect(); out.disconnect(); this.canyon = null; }
    if (!ears) return;
    const from = gain(ctx, 0), words = gain(ctx, VOICE_ECHO), room = ctx.createConvolver(), out = gain(ctx);
    const n = Math.min(ears[0].length, ears[1].length);
    const both = makeBuffer(ears.slice(0, 2).map((b) => b.getChannelData(0).subarray(0, n)));
    let energy = 0;
    for (const v of both.getChannelData(0)) energy += v * v;
    out.gain.value = ECHO / Math.sqrt(energy);
    room.normalize = false; room.buffer = atRate(both, ctx.sampleRate);
    words.connect(from); chain(from, room, out, this.dullCar);
    this.canyon = { from, words, room, out, dial: new Dial(from.gain, 0, 0.35), on: false, offAt: 0 };
  }
  /** How deep between the walls the car is, 0..1. Outside, nothing is worked out at all. @param {number} amount @param {number} now */
  rock(amount, now) {
    const c = this.canyon;
    if (!c) return;
    if (amount > 0.01) { this._listen(true); c.offAt = now + 3; } else if (c.on && now > c.offAt) this._listen(false);
    c.dial.to(amount > 0.01 ? amount : 0, now);
  }
  _listen(on) {
    const c = this.canyon;
    if (c.on === on) return;
    c.on = on;
    if (on) { this.car.connect(c.from); this.voicePause.connect(c.words); } else { this.car.disconnect(c.from); this.voicePause.disconnect(c.words); }
  }

  /** Someone talks from now until `end` (context time): make room for them. @param {number} end @param {boolean} [faint] it is not one of our clips */
  speech(end, faint = false) {
    const now = this.ctx.currentTime;
    if (now < this.quietUntil) end = Math.max(end, this.quietUntil);
    this.quietUntil = end;
    this._duck(now, end, faint ? FAINT : CLEAR);
  }
  /** Everyone stopped early. */
  speechOver() {
    const now = this.ctx.currentTime;
    if (this.quietUntil <= now) return;
    this.quietUntil = now;
    this._duck(now, now, CLEAR);
  }
  _duck(now, end, to) {
    for (const [param, down, up] of /** @type {[AudioParam, number, number][]} */ ([[this.carDuck.gain, to.car, 1], [this.musicDuck.gain, to.music, 1], [this.unitDuck.gain, to.music, 1], [this.carve.gain, to.carve, 0]])) {
      param.cancelScheduledValues(now);
      if (end > now) param.setTargetAtTime(down, now, DUCK_ATTACK);
      param.setTargetAtTime(up, end, DUCK_RELEASE);
    }
  }

  setPaused(paused) {
    const now = this.ctx.currentTime, to = paused ? 0 : 1;
    this.carPause.gain.setTargetAtTime(to, now, paused ? 0.03 : 0.06);
    this.voicePause.gain.setTargetAtTime(to, now, paused ? 0.02 : 0.03);
  }

  /** Called from update(): the game is running. When these calls stop, the car goes quiet on its own. */
  heartbeat(now) {
    if (now < this.nextBeat) return;
    this.nextBeat = now + 0.3;
    const p = this.alive.gain;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(1, now, 0.04);
    p.setTargetAtTime(0, now + DEAD_MAN, 0.2);
  }
  sleep(now) {
    this.nextBeat = 0;
    this.alive.gain.cancelScheduledValues(now);
    this.alive.gain.setTargetAtTime(0, now, 0.08);
  }

  /**
   * A very loud bang: for a moment you hear everything through cotton wool, and the radio is somewhere far away.
   * @param {number} seconds roughly how long until your ears are back
   * @param {number} [radio] how loud the radio comes back, 1 = as before
   */
  stun(seconds, radio = 1) {
    const now = this.ctx.currentTime, open = now + seconds * 0.6;
    for (const f of [this.dullCar.frequency, this.dullMusic.frequency]) {
      f.cancelScheduledValues(now);
      f.setTargetAtTime(f === this.dullCar.frequency ? 1100 : 420, now + Math.min(0.9, seconds * 0.25), 0.22);
      f.setTargetAtTime(20000, open, seconds * 0.45);
    }
    const g = this.musicDip.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0.07, now, 0.02);
    g.setTargetAtTime(radio, open, seconds * 0.5);
  }
  /** Ears back to normal at once (restart). */
  clear() {
    const now = this.ctx.currentTime;
    for (const [p, v] of /** @type {[AudioParam, number][]} */ ([[this.dullCar.frequency, 20000], [this.dullMusic.frequency, 20000], [this.musicDip.gain, 1]])) {
      p.cancelScheduledValues(now);
      p.setTargetAtTime(v, now, 0.05);
    }
  }
}

/**
 * The gain a browser quietly adds after a DynamicsCompressorNode (Web Audio spec, "makeup gain"):
 * (1 / what the compressor would do to a full-scale signal) ^ 0.6. We want it gone, so we have to know it.
 * @param {DynamicsCompressorNode} c
 */
export function makeUp(c) {
  const T = c.threshold.value, K = c.knee.value, R = c.ratio.value, lin = db(T);
  // the spec's soft knee is an exponential whose steepness is found by bisection so that its slope reaches 1/R at the knee's end
  const knee = (x, k) => (x < lin ? x : lin + (1 - Math.exp(-k * (x - lin))) / k);
  const slope = (x, k) => {
    if (x < lin) return 1;
    const x2 = x * 1.001, d = (v) => 20 * Math.log10(v);
    return (d(knee(x2, k)) - d(knee(x, k))) / (d(x2) - d(x));
  };
  let k = 5;
  if (K > 0) {
    let lo = 0.1, hi = 10000;
    const end = db(T + K);
    for (let i = 0; i < 15; i++) { if (slope(end, k) < 1 / R) hi = k; else lo = k; k = Math.sqrt(lo * hi); }
  }
  const kneeEnd = T + K;
  const full = kneeEnd >= 0 ? knee(1, k) : db(20 * Math.log10(knee(db(kneeEnd), k)) + (0 - kneeEnd) / R);
  return Math.pow(1 / full, 0.6);
}
