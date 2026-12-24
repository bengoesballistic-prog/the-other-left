// CLIFFHANGER: tarmac, so for once the tyres do the talking. Under it all the sea, further down than you would like.
import { clamp01, smoothstep } from '../../core/math.js';
import { fromTheRoad } from '../../core/glass.js';
import { db } from '../dial.js';
import { fading, Now } from './country.js';

/** @type {import('./country.js').Recipe} */
export default {
  quiet: true,
  level: { slow: db(-14), fast: db(-13), slide: 0, verge: db(-7), mud: db(-9), stones: db(-27) },
  tyres: { slow: [0.8, 0.03], fast: [0.7, 0.0165], verge: [0.8, 0.018], melt: [2, 11], pelt: 0.12, thud: -1 },
  scene(c) {
    // what the forest keeps for an open door blows here all day
    const { hits, rng } = c, surf = c.bed('surf', c.outside, 0.3), breeze = c.bed('door_wind', c.outside, 0.6);
    // both ends of a tyre in trouble: it chirps first, then it howls. Each side of the car has a voice of its own
    const tyres = [0, 1].map((k) => ({ chirp: c.bed('slide', c.floor(k), 0.03), howl: c.bed('howl', c.floor(k), 0.045), pitch: 1 }));
    const gulls = new Now(rng, 3, 5, 15);
    /** which of stage.drops we have been warned about */
    let warned = -1;

    return {
      update(dt, run, now, glide, v, open) {
        const { stage, car, s } = run, still = run.phase === 'ready' || run.phase === 'countdown', sea = stage?.survey;
        for (let k = 0; k < 2; k++) {
          const w = c.wheels(k), t = tyres[k];
          // only rubber on tarmac sings. More weight on it: lower, louder. Further over the limit: rougher
          const dry = clamp01(w.road * 1.15 - 0.15) * w.touch, load = Math.min(2, w.weight / 4700), rub = still ? 0 : smoothstep(1.5, 9, Math.max(v, w.slide * 9));
          const chirp = smoothstep(0.2, 0.42, w.slip) * (1 - 0.65 * smoothstep(0.55, 0.9, w.slip)), howl = smoothstep(0.42, 0.88, w.slip);
          const hard = dry * rub * w.near * (0.55 + 0.45 * load);
          t.chirp.dial.to(hard * chirp * db(-10) * t.chirp.trim, now, 0.03);
          t.howl.dial.to(hard * howl * db(-1.5) * t.howl.trim, now, 0.045);
          const pitch = 0.93 + 0.1 * smoothstep(3, 24, v) + 0.16 * w.slip - 0.09 * load + (k ? 0.03 : 0);
          t.chirp.rate.to(pitch, now, 0.06); t.howl.rate.to(pitch, now, 0.09);
        }

        // how far it is to the water, straight across and straight down
        const out = sea?.inland ? Math.max(0, sea.inland(car.pos.x, car.pos.z)) : 60, down = sea?.sea === undefined ? 40 : Math.max(0, car.pos.y - sea.sea);
        surf.dial.to(db(-3 + fading(Math.hypot(out, down), 9, 4.6)) * surf.trim, now);
        breeze.dial.to(db(-23 + 7 * smoothstep(8, 70, down) + 4 * open) * breeze.trim, now);

        if (gulls.next(dt)) {
          const many = 1 + rng.int(3), pan = rng.range(-0.7, 0.7), far = rng.range(0.15, 0.7);
          for (let i = 0; i < many; i++) c.cry('gull', -15 - 8 * far - 2 * i, { far, pan: pan + rng.range(-0.25, 0.25), delay: i * rng.range(0.3, 1.1), rate: rng.range(0.9, 1.12) });
        }
        const next = (stage?.drops || []).findIndex((d) => d.s > s);
        if (next >= 0 && next !== warned && run.phase === 'running' && stage.drops[next].s - s < v * 0.95) {
          warned = next;
          hits.play('scream', -5, { rate: rng.range(0.95, 1.08), pan: rng.range(-0.3, 0.3), dull: 7000, room: 0.2 });
        }
      },
      event(e, run) {
        if (e.type !== 'splash' || fromTheRoad(run)) return false;
        hits.at('splat', -2.5 + 2.5 * e.amount, (e.splats[0]?.u ?? 0.5) - 0.5, -0.6, { variant: rng.int(2), rate: rng.range(0.92, 1.06), room: 0.45 });
        return true;
      },
      reset() { gulls.reset(); warned = -1; },
    };
  },
};
