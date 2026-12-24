// The crew talking. Clips come from assets/audio/voices; when they are missing the timing still works, so the AI
// and the subtitles never notice.
//
// Rules: one voice says one thing at a time. A more urgent line cuts the current one, anything else is dropped.
// The two crew members may talk over each other, and they do.
import { LINES, durationOf, setDurations, pick } from '../ai/lines.js';
import { db, gain } from './dial.js';
import { decode, fetchBytes, fetchJson, RATE } from './bank.js';
import { PLACES, Spot } from './seat.js';

const CUT = 0.025;                                  // seconds a cut line takes to fade
/** How loud a line goes into the desk, dBFS while the person is actually speaking, and how much more that is when they scream.
 *  The desk keeps about half of the difference: soft and HARD must not sound the same. */
const TARGET = -21, HEAT = 11;
const FROZEN = 1e-4;                                // playback speed that is as good as stopped (0 confuses some browsers)

/** @typedef {{ buffer: AudioBuffer, start: number, length: number, gain: number }} Clip */
/** @typedef {{ priority: number, ends: number, src: AudioBufferSourceNode | null, g: GainNode | null, level: number }} Talk */

export class Voices {
  /** @param {() => number} clock seconds, runs whether or not sound does @param {import('../core/math.js').Rng} rng */
  constructor(clock, rng) {
    this.clock = clock; this.rng = rng;
    /** @type {Record<string, Clip>} */
    this.clips = {};
    /** @type {{ nav: Talk | null, driver: Talk | null, you: Talk | null }} */
    this.talk = { nav: null, driver: null, you: null };
    this.pausedAt = -1;
    /** @type {BaseAudioContext | null} */
    this.ctx = null;
  }

  /** @param {URL} base @param {(share:number)=>void} step */
  async load(base, step) {
    const info = await fetchJson(new URL('voices.json', base));
    if (!info || !info.clips || !info.files) { step(1); return false; }
    const speakers = Object.keys(info.files);
    /** @type {Record<string, AudioBuffer | null>} */
    const tapes = {};
    await Promise.all(speakers.map(async (who) => {
      const bytes = await fetchBytes(new URL(info.files[who], base));
      step(0.5 / speakers.length);
      tapes[who] = await decode(bytes);
      step(0.5 / speakers.length);
    }));
    const lengths = {};
    for (const id in info.clips) {
      const [who, start, length] = info.clips[id], buffer = tapes[who];
      if (!(length > 0)) continue;
      lengths[id] = length;
      if (buffer) this.clips[id] = { buffer, start, length, gain: evenOut(buffer, start, length, LINES[id]?.[1] ?? 0.5) };
    }
    setDurations(lengths);
    return true;
  }

  /** @param {BaseAudioContext} ctx @param {import('./mixer.js').Mixer} mixer */
  attach(ctx, mixer) {
    this.ctx = ctx; this.mixer = mixer;
    const seat = (place) => {
      const s = new Spot(ctx, place, mixer.voice, 0.34);
      const send = gain(ctx, 0.16);                 // a trace of the car around them
      s.panner.connect(send); send.connect(mixer.cabinIn);
      return s;
    };
    this.spots = { nav: seat(PLACES.navigator), driver: seat(PLACES.driver) };
    this.own = gain(ctx);                           // your own voice has no direction
    this.own.connect(mixer.voice);
  }

  update(now) {
    if (this.spots) { this.spots.nav.update(now); this.spots.driver.update(now); }
  }

  /** @param {import('../types').Utterance} u */
  speak(u) {
    const cur = this.talk[u.who], t = this.clock();
    if (cur && t < cur.ends && u.priority <= cur.priority) return false;
    this._say(u.who, u.id, u.priority);
    return true;
  }

  /** @param {string} id a full line id, or one without its .a/.b letter */
  shout(id) {
    const line = LINES[id] ? id : pick(id, this.rng);
    if (line) this._say('you', line, 0);
  }

  /** @param {'nav'|'driver'|'you'} who */
  _say(who, id, priority) {
    const t = this.clock(), clip = this.clips[id], length = clip ? clip.length : durationOf(id);
    this._cut(who);
    /** @type {Talk} */
    const talk = { priority, ends: t + length, src: null, g: null, level: clip ? clip.gain : 0 };
    this.talk[who] = talk;
    const { ctx } = this;
    if (!ctx || !audible(ctx) || this.pausedAt >= 0) return;
    const now = ctx.currentTime;
    // also without a clip: the browser's own voice may be reading it out. It starts late and takes its time
    this.mixer.speech(now + length + (clip ? -0.05 : 0.6), !clip);
    if (!clip) return;
    const src = ctx.createBufferSource(), g = gain(ctx, 0);
    src.buffer = clip.buffer;
    src.connect(g);
    g.connect(who === 'you' ? this.own : this.spots[who].input);
    // a few milliseconds of ramp at both ends, in case a neighbouring clip leaks in
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(clip.gain, now + 0.006);
    g.gain.setValueAtTime(clip.gain, now + Math.max(0.01, length - 0.012));
    g.gain.linearRampToValueAtTime(0, now + length);
    src.start(now, clip.start, length + 0.02);
    src.onended = () => { src.disconnect(); g.disconnect(); };
    talk.src = src; talk.g = g;
  }

  _cut(who) {
    const cur = this.talk[who];
    if (!cur) return;
    this.talk[who] = null;
    if (!cur.src || this.clock() >= cur.ends) return;
    const now = this.ctx.currentTime;
    cur.g.gain.cancelScheduledValues(now);
    cur.g.gain.setTargetAtTime(0, now, CUT / 3.5);
    try { cur.src.stop(now + CUT * 1.6); } catch { /* already over */ }
  }

  has(id) { return !!this.clips[id]; }

  /** @param {'nav'|'driver'} who */
  speaking(who) {
    const cur = this.talk[who];
    if (!cur) return false;
    return (this.pausedAt >= 0 ? this.pausedAt : this.clock()) < cur.ends;
  }

  stop() {
    this._cut('nav'); this._cut('driver'); this._cut('you');
    this.mixer?.speechOver();
  }

  /** Paused in the middle of a word, they finish it when you come back. */
  setPaused(paused) {
    const t = this.clock();
    if (paused === (this.pausedAt >= 0)) return;
    if (paused) this.pausedAt = t;
    const away = paused ? 0 : t - this.pausedAt;
    if (!paused) this.pausedAt = -1;
    for (const who of /** @type {('nav'|'driver'|'you')[]} */ (['nav', 'driver', 'you'])) {
      const cur = this.talk[who];
      if (!cur) continue;
      if (!paused) cur.ends += Math.max(0, away - 0.09);
      if (!cur.src || !this.ctx) continue;
      const now = this.ctx.currentTime, p = cur.src.playbackRate;
      if (paused) {
        p.setValueAtTime(FROZEN, now + 0.09);
        cur.g.gain.cancelScheduledValues(now + 0.001);
      } else {
        const left = cur.ends - t;
        if (left <= 0) continue;
        p.cancelScheduledValues(now); p.setValueAtTime(1, now);
        cur.g.gain.setValueAtTime(cur.level, now + Math.max(0.001, left - 0.012));
        cur.g.gain.linearRampToValueAtTime(0, now + left);
        this.mixer.speech(now + left - 0.05);
      }
    }
  }
}

/** Is sound coming out? (An offline context, as used in tests, always counts.) */
export const audible = (ctx) => ctx.state === 'running' || (typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext);

/** Gain that brings a clip to the same loudness as all the others, plus a bit for shouting. */
function evenOut(buffer, start, length, heat) {
  const x = buffer.getChannelData(0), a = Math.round(start * RATE), b = Math.min(x.length, a + Math.round(length * RATE));
  const frame = 960, levels = [];
  let peak = 1e-6;
  for (let i = a; i + frame <= b; i += frame) {
    let e = 0;
    for (let j = i; j < i + frame; j += 3) { const v = x[j]; e += v * v; if (v > peak) peak = v; else if (-v > peak) peak = -v; }
    levels.push(e / (frame / 3));
  }
  if (!levels.length) return 1;
  const top = Math.max(...levels), loud = levels.filter((e) => e > top * 0.05);      // within 13 dB of the loudest: really speaking
  const active = Math.sqrt(loud.reduce((s, e) => s + e, 0) / loud.length) || 1e-3;
  return Math.min(db(TARGET + HEAT * heat) / active, db(18), 1.6 / peak);
}
