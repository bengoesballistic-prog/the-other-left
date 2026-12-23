// DEAD OF NIGHT: water on the roof, water on the floor, and a storm that comes nearer the further you get.
import { db } from '../dial.js';
import { fading, Now } from './country.js';

/** @type {import('./country.js').Recipe} */
export default {
  level: { slow: db(-9), fast: db(-10), slide: db(-7), verge: db(-8), mud: db(-3), stones: db(-13), wind: db(-3) },
  tyres: { slow: [0.8, 0.03], fast: [0.78, 0.0135], slide: [0.85, 0.01], stones: [0.8, 0.013], melt: [2, 11], pelt: 0.1, thud: -1 },
  scene(c) {
    const { hits, mixer, rng } = c;
    // the roof is right above your heads: rain is the one thing out there that is really in here
    const over = [c.pan(-0.55, mixer.car), c.pan(0.55, mixer.car)], roof = over.map((p) => c.bed('rain', p.node, 0.25));
    const trees = c.bed('around', c.outside, 0.5);
    const owl = new Now(rng, 12, 25, 60);
    let clock = 0;

    return {
      update(dt, run, now, glide, v, open) {
        // the faster you go, the more of it you meet
        const hard = db(-5.5 + Math.min(3, v * 0.1)) * (run.phase === 'wrecked' ? 0.8 : 1);
        for (let i = 0; i < 2; i++) { roof[i].dial.to(hard * roof[i].trim, now); roof[i].rate.to(0.98 + 0.05 * i + v * 0.002, now, 0.3); }
        trees.dial.to(db(-9 + 4 * open) * trees.trim, now);
        if (owl.next(dt, run.phase === 'countdown' ? 0 : 1)) c.cry('owl', -17, { far: 0.45, rate: rng.range(0.95, 1.04) });

        for (const { at, far } of run.stage?.place?.storm || []) {
          const heard = at + far / 340;
          if (!(heard > clock && heard <= run.time)) continue;
          const level = fading(far, 260, 4), pan = rng.range(-0.35, 0.35);
          if (far < 450) hits.play('thunder_near', -1 + level, { pan, rate: rng.range(0.95, 1.03), room: 0.3 });
          else hits.play('thunder_far', 0.5 + level, { pan, rate: rng.range(0.9, 1.1) * (far < 1000 ? 1.12 : 0.92), dull: 5200 * Math.min(1, 700 / far) });
        }
        clock = run.time;
      },
      reset() { owl.reset(); clock = 0; },
    };
  },
};
