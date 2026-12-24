// KERNEL PANIC: quiet country, if you stay on the track. A great deal of noise if you do not.
import { clamp01, smoothstep } from '../../core/math.js';
import { db } from '../dial.js';
import { fading, Now } from './country.js';

/** @type {import('./country.js').Recipe} */
export default {
  quiet: true,
  level: { slow: db(-8), fast: db(-10), slide: db(-7), verge: db(-10), mud: db(-7), stones: db(-19) },
  tyres: { slow: [0.72, 0.04], fast: [0.74, 0.0145], pelt: 0.35, thud: 0 },
  scene(c) {
    const { hits, mixer, rng } = c;
    const choir = c.bed('crickets', c.outside, 0.5), leaves = c.bed('around', c.outside, 0.4), field = c.pan(0), machine = c.bed('harvester', field.node, 0.25);
    const crop = c.bed('crop', mixer.car, 0.05);
    crop.node.connect(mixer.cabinIn);
    const crows = new Now(rng, 6, 9, 28);
    let nextStalk = 0;

    return {
      update(dt, run, now, glide, v, open) {
        const { stage, car } = run, deep = (c.wheels(0).country + c.wheels(1).country) / 2, thick = smoothstep(0, 0.5, deep), pace = smoothstep(1, 20, v);
        // crickets shut up when something large falls into the field, and pretend nothing happened
        choir.dial.to(db(-12 - 7 * smoothstep(8, 26, v) + 4 * open) * (1 - 0.8 * thick) * choir.trim, now);
        leaves.dial.to(db(-13 + 3 * open) * leaves.trim, now);
        leaves.rate.to(0.95 + v * 0.006, now, 0.3);
        crop.dial.to(thick * db(-20 + 18 * Math.sqrt(pace)) * (pace > 0 ? 1 : 0) * crop.trim, now, 0.05);
        crop.rate.to(0.72 + v * 0.019, now);
        mixer.pipe.to(1 - 0.2 * thick, now);
        nextStalk -= dt * thick * v * 0.42;
        if (nextStalk <= 0 && thick > 0.2 && v > 2) {
          nextStalk = rng.range(0.3, 1.7);
          hits.at('stalk', -17 + 9 * pace * rng.range(0.5, 1), rng.range(-0.8, 0.8), rng.range(-1.6, 0.2), { rate: rng.range(0.85, 1.2), room: 0.45 });
        }

        const at = stage?.survey?.combine || stage?.props?.find((p) => /harvester|combine/.test(p.kind));
        if (at) {
          const dx = at.x - car.pos.x, dz = at.z - car.pos.z, far = Math.hypot(dx, dz);
          machine.dial.to(far < 260 ? db(1 + fading(far, 6, 6)) * clamp01((260 - far) / 60) * machine.trim : 0, now);
          field.dial.to((0.7 * (dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw))) / Math.max(4, far), now);
        }
        if (crows.next(dt)) {
          const pan = rng.range(-0.7, 0.7), rate = rng.range(0.92, 1.08), far = rng.range(0.3, 0.8);
          for (let i = 0, n = 2 + rng.int(3); i < n; i++) c.cry('crow', -17 - 6 * far, { pan, rate, far, delay: i * rng.range(0.55, 0.7) });
        }
      },
      event(e) {
        // into the crop: that is not a bush, that is a wall of it
        if (e.type === 'offRoad' && e.on) { for (let i = 0; i < 3; i++) hits.play('stalk', -7 - 2 * i, { delay: i * 0.045, rate: rng.range(0.8, 1.1), pan: rng.range(-0.4, 0.4), room: 0.45 }); return true; }
      },
      reset() { crows.reset(); nextStalk = 0; },
    };
  },
};
