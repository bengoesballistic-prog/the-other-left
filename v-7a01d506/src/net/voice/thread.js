// What the voice chat runs in the audio thread: a tap on your own microphone, and the player of your friend's voice.
//
// This file is loaded in two places. In the audio thread it registers the two processors. On the main thread it only
// provides `thread`, whose text can go into a blob where the file itself cannot be loaded (see ../voice.js).
import { createPlayer } from './player.js';
import { createResampler } from './resample.js';

/** @param {typeof createPlayer} player @param {typeof createResampler} resampler */
export function thread(player, resampler) {
  const scope = /** @type {any} */ (globalThis);

  /** Passes the microphone on, 20 ms at a time, one channel, 16 000 samples a second. */
  class Tap extends scope.AudioWorkletProcessor {
    constructor() {
      super();
      this.thin = resampler(scope.sampleRate, 16000);
      this.box = new Float32Array(320); this.n = 0;
      this.over = false;
      this.port.onmessage = () => { this.over = true; };
    }
    /** @param {Float32Array[][]} inputs */
    process(inputs) {
      const [a, b] = inputs[0];
      if (!a) return !this.over;
      for (const v of this.thin(b ? a.map((x, i) => (x + b[i]) / 2) : a)) {
        this.box[this.n++] = v;
        if (this.n < 320) continue;
        this.port.postMessage(this.box, [this.box.buffer]);
        this.box = new Float32Array(320); this.n = 0;
      }
      return !this.over;
    }
  }

  /** Takes { n, sound, first } for Player.push(), 'report' for a report, 'over' when it is no longer needed. */
  class Voice extends scope.AudioWorkletProcessor {
    constructor() {
      super();
      this.player = player(scope.sampleRate);
      this.over = false;
      this.port.onmessage = ({ data }) => {
        if (data === 'over') this.over = true;
        else if (data === 'report') this.port.postMessage(this.player.report());
        else this.player.push(data.n, data.sound, data.first);
      };
    }
    /** @param {any} _ @param {Float32Array[][]} outputs */
    process(_, outputs) { this.player.pull(outputs[0][0]); return !this.over; }
  }

  scope.registerProcessor('voice-tap', Tap);
  scope.registerProcessor('voice-player', Voice);
}

if (typeof (/** @type {any} */ (globalThis).registerProcessor) === 'function') thread(createPlayer, createResampler);
