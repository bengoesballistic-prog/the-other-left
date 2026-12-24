// Where sounds sit around your head. Fixed places in the car, turned into left/right as you look about.
import { CABIN, CAR } from '../core/layout.js';
import { Dial, gain } from './dial.js';

const p = (x, z) => ({ x, z });
/** Places sounds come from (right, back), body frame. */
export const PLACES = Object.freeze({
  radio: p(CABIN.radio.x, CABIN.radio.z),
  wipers: p(0.05, CABIN.screenBaseZ),
  glass: p(0, -0.6),
  door: p(CABIN.doorHinge.x, CABIN.doorHinge.z + CABIN.doorLength * 0.6),
  gearbox: p(CABIN.handbrake.x, 0.1),
  dash: p(0.1, CABIN.dashBackZ),
  leftWheels: p(-CAR.track / 2, 0.1),
  rightWheels: p(CAR.track / 2, 0.1),
  driver: p(CABIN.driverEye.x, CABIN.driverEye.z - 0.12),
  navigator: p(CABIN.navEye.x, CABIN.navEye.z - 0.12),
});

/** Your own head. */
export const listener = { x: CABIN.driverEye.x, z: CABIN.driverEye.z, sin: 0, cos: 1 };

export function sit(role, lookYaw) {
  const eye = role === 'navigator' ? CABIN.navEye : CABIN.driverEye;
  listener.x = eye.x; listener.z = eye.z;
  listener.sin = Math.sin(lookYaw); listener.cos = Math.cos(lookYaw);
}

/** -1 left .. 1 right for a point in the car, for a head turned by lookYaw (positive = left). */
export function panOf(x, z) {
  const dx = x - listener.x, dz = z - listener.z;
  const side = dx * listener.cos - dz * listener.sin;
  return side / Math.max(0.3, Math.hypot(dx, dz));
}

/** Nearer is louder, gently: this is a very small room. 1 at 0.8 m. */
export function nearness(x, z) {
  const d = Math.hypot(x - listener.x, z - listener.z);
  return Math.pow(0.8 / Math.max(0.35, d), 0.5);
}

/** A fixed place with its own pan knob. Connect sounds to `input`. */
export class Spot {
  /**
   * @param {BaseAudioContext} ctx
   * @param {{x:number,z:number}} place
   * @param {AudioNode} out
   * @param {number} width how far this may pan, 0..1
   */
  constructor(ctx, place, out, width = 0.6) {
    this.place = place; this.width = width;
    this.input = gain(ctx);
    this.panner = ctx.createStereoPanner();
    this.input.connect(this.panner);
    this.panner.connect(out);
    this.dial = new Dial(this.panner.pan, 0, 0.05, 0);
  }
  update(now) {
    const want = panOf(this.place.x, this.place.z) * this.width;
    if (Math.abs(want - this.dial.value) > 0.01) this.dial.to(want, now);
  }
}
