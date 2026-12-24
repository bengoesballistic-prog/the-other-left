// Your friend, for real. When somebody on another computer has the other seat, their living voice comes out here:
//
//   src/net/voice.js -> input -> low cut -> evened out -> squeezed -> headset -> their seat -> how loud -> master
//                         '-> is that talking? (talking.js) -> the car and the radio make room
//
// The recorded lines were made equally loud and put through a helmet intercom long ago, at leisure. A friend whispers,
// shouts, leans back, and has a microphone nobody has ever heard before, so here all of that happens while they talk.
// The headset is the same one but newer: it has to be a headset, and it has to be your friend, every word.
import { chain, db, Dial, filter, gain } from './dial.js';
import { fader, makeUp } from './mixer.js';
import { PLACES, Spot } from './seat.js';
import { createTalking } from './talking.js';

/** How loud a voice should be when it leaves "evened out", in the units of talking.js, and how far we go for that, dB. */
const LEVEL = -24, UP = 28, DOWN = -14, USUAL = -30;
/** What is always there (a fan, their game) is never lifted above this, dB: under their words, and between them. */
const UNDER = -50, BETWEEN = -62;
/** Where speech sits in the mix. A little above the recorded lines (VOICE_LEVEL in mixer.js) */
const LOUD = db(13);
const HOLD = 0.35;                                   // seconds the others stay quiet after a sign of speech

export class Friend {
  constructor() {
    /** @type {BaseAudioContext | null} */
    this.ctx = null;
    /** Connect the voice to this. null until the game has sound. @type {GainNode | null} */
    this.input = null;
    /** 0..1, for the eye */
    this.level = 0;
    this.speaking = false; this.muted = false;
  }

  /** @param {BaseAudioContext} ctx @param {import('./mixer.js').Mixer} mixer */
  attach(ctx, mixer) {
    this.ctx = ctx; this.mixer = mixer;
    this.input = gain(ctx);
    this.input.channelCount = 1; this.input.channelCountMode = 'explicit';

    this.even = gain(ctx);
    // quick hands for whatever the slow ones miss: the first word of a shout after a minute of whispering
    const squeeze = ctx.createDynamicsCompressor();
    squeeze.threshold.value = -24; squeeze.knee.value = 8; squeeze.ratio.value = 4; squeeze.attack.value = 0.002; squeeze.release.value = 0.14;
    const crunch = ctx.createWaveShaper();
    crunch.curve = slightlyBroken();
    this.volume = gain(ctx);
    this.spot = new Spot(ctx, PLACES.navigator, this.volume, 0.34);
    const room = gain(ctx, 0.16);                    // a trace of the car around them, as for the recorded lines
    this.spot.panner.connect(room); room.connect(mixer.cabinIn);
    chain(this.input, filter(ctx, 'highpass', 170, 0.7), this.even, squeeze, gain(ctx, LOUD / makeUp(squeeze)), crunch,
      filter(ctx, 'highpass', 200, 0.6), filter(ctx, 'peaking', 2600, 0.8, 3), filter(ctx, 'lowpass', 6200, 0.7), this.spot.input);
    this.volume.connect(mixer.friend);
    this.dials = { even: new Dial(this.even.gain, 1, 0.05), volume: new Dial(this.volume.gain, 1, 0.04) };

    this.ears = ctx.createAnalyser();
    this.ears.fftSize = 8192;                        // enough for six frames a second
    this.input.connect(this.ears);
    this.wave = new Float32Array(this.ears.fftSize);
    this.still = new Float32Array(ctx.sampleRate / 10);
    this.talking = createTalking(ctx.sampleRate);
    this.heardAt = ctx.currentTime; this.toldAt = -9;
    this.duckedUntil = 0;
  }

  /**
   * For whoever knows what will come out of here in a moment: tell me now, and the others have made room by then.
   * Those who cannot (WebRTC) leave it, and we listen at the door.
   * @param {Float32Array | null} samples null: a pause
   */
  hear(samples) {
    if (!this.ctx) return;
    this.toldAt = this.ctx.currentTime;
    this.talking.hear(samples || this.still);
    this._react(this.toldAt);
  }

  /**
   * Once per frame.
   * @param {import('../types').Role} seat the one your friend sits in
   * @param {number} volume the voice slider, 0..1
   */
  update(seat, volume) {
    const { ctx, talking } = this;
    if (!ctx) return;
    const now = ctx.currentTime, told = now - this.toldAt < 1.5;
    const past = now - this.heardAt, fresh = Math.min(this.wave.length, Math.round(past * ctx.sampleRate));
    this.heardAt = now;
    if (!told && fresh > 0) {
      this.ears.getFloatTimeDomainData(this.wave);
      talking.hear(this.wave.subarray(this.wave.length - fresh));
    }
    this.spot.place = PLACES[seat] || PLACES.navigator;
    this.spot.update(now);
    this.dials.volume.to(fader(volume, 1), now);

    this.muted = volume <= 0;
    // after a shout the next word may be a quiet one. (After a whisper it will be a whisper.)
    if (!this.speaking && talking.loud > USUAL) talking.loud -= 6 * past;
    if (!told || now - this.toldAt < 0.3) this._react(now); else this.speaking = false;
    const seen = talking.maybe && !(told && now - this.toldAt > 0.1) ? Math.min(1, Math.max(0, (talking.db + 58) / 42)) : 0;
    this.level = seen > this.level ? seen : this.level + (seen - this.level) * 0.2;
  }

  _react(now) {
    const { talking } = this;
    this.speaking = talking.sure;
    const need = LEVEL - (talking.loud > -100 ? talking.loud : USUAL), may = (talking.maybe ? UNDER : BETWEEN) - talking.floor;
    this.dials.even.to(db(Math.max(DOWN, Math.min(UP, need, may))), now, talking.maybe ? 0.02 : 0.12);
    if (this.speaking && this.duckedUntil < now + HOLD / 2 && !this.muted) this.mixer.speech(this.duckedUntil = now + HOLD);
  }
}

/** A tired amplifier: bends the loudest part of the wave a little, and one side more than the other. */
function slightlyBroken() {
  const n = 2049, curve = new Float32Array(n), lean = 0.06;
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = (Math.tanh(1.3 * (x + lean)) - Math.tanh(1.3 * lean)) / 1.3; }
  return curve;
}
