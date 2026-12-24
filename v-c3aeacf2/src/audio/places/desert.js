// DUST TO DUST: a road that hammers, sand that takes hold, and rock that answers back.
import { clamp01, smoothstep } from '../../core/math.js';
import { db } from '../dial.js';
import { inside, Now } from './country.js';

/** @type {import('./country.js').Recipe} */
export default {
  level: { slow: db(-6), fast: db(-7.5), slide: db(-6.5), verge: db(-7.5), mud: db(-4), stones: db(-13), rattle: db(1) },
  tyres: { fast: [0.62, 0.021], verge: [0.8, 0.014], mud: [0.72, 0.022], melt: [5, 15], pelt: 0.8, thud: 1 },
  scene(c) {
    const { hits, mixer, rng, extra } = c;
    const wind = c.bed('around', c.outside, 0.5), song = c.pan(0.5), cicada = c.bed('cicada', song.node, 0.6), turning = c.pan(0), devil = c.bed('devil', turning.node, 0.12);
    mixer.setRock(extra.shots.canyon || null);
    const bird = new Now(rng, 9, 16, 45), start = new Now(rng, 2, 5, 14);
    let singing = 1, spin = 0;

    return {
      update(dt, run, now, glide, v, open) {
        const { stage, s } = run, walls = inside(stage?.survey?.canyon, s, 14);
        const deep = (c.wheels(0).wet + c.wheels(1).wet) / 2, soft = (c.wheels(0).country + c.wheels(1).country) / 2;
        mixer.rock(walls, now);
        // deep sand gets into the exhaust note, and then the exhaust note is gone
        mixer.pipe.to(1 - clamp01(0.5 * deep + 0.18 * soft), now);
        wind.dial.to(db(-13) * (1 - 0.55 * walls) * (1 + 2.2 * (stage?.front?.(s) ?? 0)) * wind.trim, now);

        // it stops when a car comes by, waits, and starts again further on
        if (start.next(dt)) { singing = singing ? 0 : 1; if (singing) song.dial.to(rng.range(-0.7, 0.7), now); }
        cicada.dial.to(singing * (1 - walls) * db(-23 - 9 * smoothstep(6, 26, v) + 5 * open) * cicada.trim, now);
        if (bird.next(dt, run.phase === 'running' ? 1 : 0.3)) c.cry('vulture', -19, { far: 0.55 });

        // a whirl of dust crosses the road where something is due to land on the glass
        let near = 0, side = 0;
        for (const d of stage?.drops || []) {
          const togo = d.s - s, here = 1 - smoothstep(4, 60, Math.abs(togo));
          if (here > near) { near = here; side = (Math.round(d.s) % 2 ? 1 : -1) * (togo > 0 ? 1 : -1) * Math.min(1, Math.abs(togo) / 14); }
        }
        spin += dt * 11;
        devil.dial.to(near * near * db(-4) * devil.trim, now, 0.06);
        devil.rate.to(0.8 + 0.35 * near, now);
        turning.dial.to(near > 0.05 ? clamp01(Math.abs(side)) * 0.7 * Math.sign(side) + 0.35 * near * Math.sin(spin) : 0, now, 0.05);
      },
      event(e) {
        // the ground is hard, and there is a lot of air before it
        if (e.type === 'offRoad') { hits.play('wash', e.on ? -10 : -18, { rate: rng.range(1, 1.2), room: 0.3 }); return true; }
        if (e.type === 'land' && e.speed > 3.2) hits.play('bottom', Math.min(-1, -13 + 1.6 * e.speed), { rate: rng.range(0.92, 1.08), room: 0.4 });
      },
      reset() { bird.reset(); start.reset(); singing = 1; },
    };
  },
};
