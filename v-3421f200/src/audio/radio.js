// The one song. Full range in the menu; in the car it comes out of a tired little speaker in the middle of the dash.
// Switching between the two only crossfades the sound, the song never restarts.
import { Dial, filter, gain, chain } from './dial.js';
import { decode, fetchBytes, fetchJson } from './bank.js';
import { PLACES, Spot } from './seat.js';
import { audible } from './voices.js';

const FADE = 0.16;                                  // time constant of the switch between hi-fi and dash speaker
/** The radio is there to be shouted over. */
const MENU_LEVEL = 0.5, RADIO_LEVEL = 0.22;

export class Radio {
  /** @param {() => number} clock */
  constructor(clock) {
    this.clock = clock;
    /** @type {{ title: string, artist: string, bpm: number, loopStart: number, loopEnd: number, introStart: number } | null} */
    this.info = null;
    /** @type {AudioBuffer | null} */
    this.song = null;
    /** @type {'menu'|'radio'|'off'} */
    this.mode = 'off';
    /** @type {BaseAudioContext | null} */
    this.ctx = null;
    /** @type {AudioBufferSourceNode | null} */
    this.src = null;
    this.level = 0; this.loudest = 0.05; this.levelAt = -1; this.modeSince = 0;
    this.wave = new Float32Array(1024);
  }

  /** @param {URL} base @param {(share:number)=>void} step */
  async load(base, step) {
    const [info, bytes] = await Promise.all([fetchJson(new URL('radio.json', base)), fetchBytes(new URL('radio.mp3', base))]);
    step(0.4);
    this.song = await decode(bytes);
    step(0.6);
    if (!this.song) return;
    const d = this.song.duration, i = info || {};
    const loopStart = i.loopStart >= 0 && i.loopStart < d ? i.loopStart : 0;
    const loopEnd = i.loopEnd > loopStart && i.loopEnd <= d ? i.loopEnd : d;
    this.info = { title: i.title || 'UNKNOWN TRACK', artist: i.artist || '', bpm: i.bpm || 155, loopStart, loopEnd, introStart: i.introStart || 0 };
    smoothSeam(this.song, loopStart, loopEnd);
  }

  /** @param {BaseAudioContext} ctx @param {import('./mixer.js').Mixer} mixer */
  attach(ctx, mixer) {
    this.ctx = ctx;
    this.input = gain(ctx);

    this.hifi = gain(ctx, 0);
    this.input.connect(this.hifi);
    this.hifi.connect(mixer.music);

    // one paper cone in a plastic box: no bass, no top, honks a bit, breaks up a bit
    const mono = gain(ctx, 1.5);
    mono.channelCount = 1; mono.channelCountMode = 'explicit';
    const drive = ctx.createWaveShaper(), curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = (i / 1024) * 2 - 1; curve[i] = (Math.tanh(2.1 * x + 0.16) - Math.tanh(0.16)) / 1.9; }
    drive.curve = curve; drive.oversample = '2x';
    this.dash = gain(ctx, 0);
    this.spot = new Spot(ctx, PLACES.radio, mixer.music, 0.55);
    chain(this.input, mono, filter(ctx, 'highpass', 250, 0.8), filter(ctx, 'highpass', 230, 0.7), filter(ctx, 'peaking', 820, 1.3, 5), filter(ctx, 'peaking', 2700, 1.6, 3.5),
      drive, filter(ctx, 'lowpass', 4500, 0.8), filter(ctx, 'lowpass', 4700, 0.6), this.dash, this.spot.input);
    const send = gain(ctx, 0.10);
    this.dash.connect(send); send.connect(mixer.cabinIn);

    this.dials = { hifi: new Dial(this.hifi.gain, 0, FADE, 0), dash: new Dial(this.dash.gain, 0, FADE, 0) };
    // what the display dances to: mostly kick and bass
    this.ears = ctx.createAnalyser();
    this.ears.fftSize = 1024;
    chain(this.input, filter(ctx, 'lowpass', 180, 0.7), this.ears);
    this._go();
  }

  /** @param {'menu'|'radio'|'off'} mode */
  play(mode) {
    if (mode === this.mode) return;
    this.mode = mode; this.modeSince = this.clock();
    this._go();
  }

  _go() {
    const { ctx, song, info } = this;
    if (!ctx || !song || !info) return;
    const now = ctx.currentTime;
    if (this.mode !== 'off' && !this.src) {
      const src = ctx.createBufferSource(), g = gain(ctx, 0);
      src.buffer = song; src.loop = true; src.loopStart = info.loopStart; src.loopEnd = info.loopEnd;
      src.connect(g); g.connect(this.input);
      g.gain.setTargetAtTime(1, now, 0.02);
      src.start(now, info.introStart);
      this.src = src; this.srcGain = g;
      // starting from silence: no need to creep in
      this.dials.hifi.to(this.mode === 'menu' ? MENU_LEVEL : 0, now, 0.005);
      this.dials.dash.to(this.mode === 'radio' ? RADIO_LEVEL : 0, now, 0.005);
      return;
    }
    if (this.mode === 'off' && this.src) {
      const src = this.src, g = this.srcGain;
      g.gain.setTargetAtTime(0, now, 0.09);
      src.stop(now + 0.7);
      src.onended = () => { src.disconnect(); g.disconnect(); };
      this.src = null;
    }
    this.dials.hifi.to(this.mode === 'menu' ? MENU_LEVEL : 0, now);
    this.dials.dash.to(this.mode === 'radio' ? RADIO_LEVEL : 0, now);
  }

  update(now) { this.spot?.update(now); }

  /** 0..1, jumps on the beat and falls between. */
  dance() {
    const t = this.clock();
    if (t - this.levelAt < 0.006) return this.level;
    const dt = Math.min(0.2, t - this.levelAt);
    this.levelAt = t;
    let want = 0;
    if (this.mode !== 'off') {
      if (this.src && audible(this.ctx)) {
        this.ears.getFloatTimeDomainData(this.wave);
        let e = 0;
        for (let i = 0; i < 1024; i++) e += this.wave[i] * this.wave[i];
        e = Math.sqrt(e / 1024);
        this.loudest = Math.max(e, this.loudest * Math.exp(-dt * 0.12), 0.02);
        want = Math.min(1, e / this.loudest);
        want *= want;
      } else if (this.info) {
        // no sound yet (the page has not been clicked): keep time anyway
        const beat = ((t - this.modeSince) * this.info.bpm) / 60;
        want = Math.exp(-(beat - Math.floor(beat)) * 3.2) * 0.9;
      }
    }
    this.level = want > this.level ? want : this.level + (want - this.level) * (1 - Math.exp(-dt * 11));
    return this.level;
  }

  title() {
    if (!this.info) return 'NO SIGNAL';
    return this.info.artist ? `${this.info.artist} - ${this.info.title}` : this.info.title;
  }
}

/** Blend the last few milliseconds before the loop's end into what comes before its start, so the jump cannot click. */
function smoothSeam(song, loopStart, loopEnd) {
  const fs = song.sampleRate, end = Math.min(song.length, Math.round(loopEnd * fs)), start = Math.round(loopStart * fs), n = Math.min(256, start);
  for (let c = 0; c < song.numberOfChannels; c++) {
    const x = song.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const w = (i + 1) / n;
      x[end - n + i] = x[end - n + i] * (1 - w) + x[start - n + i] * w;
    }
  }
}
