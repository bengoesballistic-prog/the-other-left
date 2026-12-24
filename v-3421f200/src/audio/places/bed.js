import { Dial, gain } from '../dial.js';

/** s, for one map's sounds to turn into another's */
const SWAP = 0.06;

/** One loop, its volume and its speed. What it plays may change while it plays. */
export class Bed {
  /** @param {BaseAudioContext} ctx @param {string} name @param {AudioNode} out @param {number} glide @param {number} from where in the loop to start, 0..1 */
  constructor(ctx, name, out, glide, from) {
    this.ctx = ctx; this.name = name; this.from = from;
    this.node = gain(ctx, 0);
    this.node.connect(out);
    this.dial = new Dial(this.node.gain, 0, glide, 0.02);
    this.trim = 1;
    /** @type {import('../bank.js').Loop | null} */ this.loop = null;
    /** @type {AudioBufferSourceNode | null} */ this.src = null;
    /** @type {Dial | null} */ this.rate = null;
  }
  /** @param {import('../bank.js').Loop} loop */
  play(loop) {
    const { ctx, src: old } = this, src = ctx.createBufferSource(), now = ctx.currentTime;
    src.buffer = loop.buffer; src.loop = true;
    this.rate = new Dial(src.playbackRate, this.rate ? this.rate.value : 1, 0.08, 0.01);
    this.loop = loop; this.src = src; this.trim = loop.gain;
    let into = /** @type {AudioNode} */ (this.node);
    if (old) {                                                             // out with the old one, in with the new one
      const out = gain(ctx), inn = gain(ctx, 0);
      old.disconnect(); old.connect(out); out.connect(this.node); inn.connect(this.node);
      out.gain.setTargetAtTime(0, now, SWAP); inn.gain.setTargetAtTime(1, now, SWAP);
      old.stop(now + SWAP * 9); old.onended = () => { old.disconnect(); out.disconnect(); };
      into = inn;
    }
    src.connect(into);
    src.start(0, loop.buffer.duration * this.from);
  }
  /** Fade away and go. */
  end() {
    const now = this.ctx.currentTime, { src, node } = this;
    node.gain.cancelScheduledValues(now); node.gain.setTargetAtTime(0, now, SWAP);
    src.stop(now + SWAP * 9); src.onended = () => { src.disconnect(); node.disconnect(); };
  }
}
