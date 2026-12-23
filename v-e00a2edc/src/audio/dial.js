// Little helpers for turning the knobs of the sound graph once a frame without clicks and without garbage.

export const db = (d) => Math.pow(10, d / 20);

/** One knob. Glides to each new setting and ignores changes nobody could hear. */
export class Dial {
  /**
   * @param {AudioParam} param
   * @param {number} value starting value
   * @param {number} glide seconds (time constant)
   * @param {number} [fine] smallest change worth sending, as a fraction of the current value
   */
  constructor(param, value, glide, fine = 0.01) {
    this.param = param; this.value = value; this.glide = glide; this.fine = fine;
    param.value = value;
  }
  /** @param {number} v @param {number} now context time @param {number} [glide] */
  to(v, now, glide = this.glide) {
    const change = v > this.value ? v - this.value : this.value - v;
    if (change === 0 || (v !== 0 && change < this.fine * (this.value < 0 ? -this.value : this.value) + 0.0004)) return;
    this.value = v;
    this.param.setTargetAtTime(v, now, glide);
  }
}

/** Straight lines between [x, y] points, ends held. Points must be in order. */
export function along(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    if (x <= b[0]) { const a = points[i - 1]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); }
  }
  return points[points.length - 1][1];
}

/** @param {BaseAudioContext} ctx */
export function gain(ctx, value = 1) {
  const n = ctx.createGain();
  n.gain.value = value;
  return n;
}

/** @param {BaseAudioContext} ctx @param {BiquadFilterType} type */
export function filter(ctx, type, frequency, q = 0.7, boost = 0) {
  const n = ctx.createBiquadFilter();
  n.type = type; n.frequency.value = frequency; n.Q.value = q; n.gain.value = boost;
  return n;
}

/** Connect nodes one after another. Returns the last one. @param {...AudioNode} nodes */
export function chain(...nodes) {
  for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]);
  return nodes[nodes.length - 1];
}
