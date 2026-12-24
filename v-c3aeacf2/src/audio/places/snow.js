// COLD SHOULDER: everything is soft and close, until there is a lake under you.
import { clamp01, smoothstep } from '../../core/math.js';
import { db } from '../dial.js';
import { Now, rubbing } from './country.js';

/** @type {import('./country.js').Recipe} */
export default {
  level: { slow: db(-9), fast: db(-13), slide: db(-7.5), verge: db(-10), mud: db(-6), stones: db(-25), wind: db(-5) },
  tyres: {
    slow: [0.78, 0.034], fast: [0.72, 0.0135], slide: [0.8, 0.013], stones: [0.6, 0.032],
    melt: [3, 14], shell: 3300, pelt: 0, thud: -4,
  },
  scene(c) {
    const { hits, mixer, rng } = c;
    const air = c.bed('around', c.outside, 0.4);
    // the lake is a drum, and the car is standing on it: as much of it comes through the cabin as through the floor
    const drum = c.bed('ice', mixer.car, 0.15);
    drum.node.connect(mixer.cabinIn);
    const flank = c.pan(0, mixer.car), scrape = c.bed('scrape', flank.node, 0.05);
    const crack = new Now(rng, 1.4, 2.6, 6.5), far = new Now(rng, 5, 9, 22);
    /** 0 on land .. 1 on the ice, and how near its shore */
    let ice = 0;

    return {
      update(dt, run, now, glide, v, open) {
        const lake = run.stage?.survey?.lakeAt?.(run.car.pos.x, run.car.pos.z) ?? -99, side = rubbing(run);
        ice += ((run.car.airborne ? 0 : smoothstep(-3, 6, lake)) - ice) * (1 - Math.exp(-dt * 6));
        const sunk = (c.wheels(0).country + c.wheels(1).country + c.wheels(0).wet + c.wheels(1).wet) / 2;
        // snow up to the sills keeps the engine to itself
        mixer.pipe.to(0.86 - 0.3 * clamp01(sunk), now);
        air.dial.to(db(-13) * (1 + 1.4 * ice + 1.8 * (run.stage?.front?.(run.s) ?? 0)) * air.trim, now);
        drum.dial.to(ice * db(-22 + 15 * smoothstep(1, 24, v)) * drum.trim, now, glide);
        drum.rate.to(0.86 + v * 0.007, now, 0.2);
        scrape.dial.to(Math.abs(side) * smoothstep(1, 12, v) * db(-5) * scrape.trim, now, 0.05);
        scrape.rate.to(0.8 + v * 0.014, now);
        if (side) flank.dial.to(0.6 * Math.sign(side), now);
        // it carries you. It does not say that it likes it
        if (ice > 0.6 && crack.next(dt, 0.4 + v / 25)) {
          const near = rng.next();
          if (near > 0.45) hits.play('ice_boom', -11 + 8 * near, { rate: rng.range(0.8, 1.15), pan: rng.range(-0.5, 0.5), room: 0.35 }); else c.cry('ice_sing', -8, { far: 0.2, rate: rng.range(0.85, 1.2) });
        }
        if (lake > -140 && ice < 0.6 && far.next(dt)) c.cry('ice_sing', -14 - Math.max(0, -lake) / 14, { far: 0.6, rate: rng.range(0.7, 1) });
        if (open > 0.5) air.rate.to(1.1, now); else air.rate.to(1, now);
      },
      event(e) {
        // there are no bushes here, only depth
        if (e.type === 'offRoad') { hits.play('wash', e.on ? -8 : -17, { rate: rng.range(0.95, 1.15), room: 0.3 }); return true; }
        // nose first into the bank. No glass, no metal: a very large pillow, and then nearly nothing
        if (e.type === 'wreck' && e.kind === 'tree' && e.thing === -1) {
          hits.since.wreck = hits.ctx.currentTime;
          hits.play('ground', 4, { rate: 0.6, room: 0.25 }); hits.play('ground', -2, { rate: 0.95, room: 0.2, delay: 0.03 });
          hits.play('wash', 2, { rate: 0.62, room: 0.2, delay: 0.04 }); hits.play('shake', -8, { rate: 0.8, delay: 0.06, room: 0.3 });
          // what was in the air comes down on the roof, and what was leaning on the bank slides after it
          for (let i = 0; i < 7; i++) hits.play('splat', -7 - i * 1.3, { variant: i < 2 ? i : 2 + (i % 3), delay: 0.32 + i * 0.13 + rng.next() * 0.07, rate: rng.range(0.55, 0.85), pan: rng.range(-0.6, 0.6), room: 0.35 });
          hits.play('wash', -11, { out: 'after', delay: 1.5, rate: 0.5, room: 0.2 });
          mixer.stun(5, 0.35); hits.engine?.stop(0.4); hits.sting('wreck', 1.9);
          if (hits.road) { hits.road.steaming = true; hits.road.shake = 0.5; }
          return true;
        }
      },
      reset() { ice = 0; crack.reset(); far.reset(); },
    };
  },
};
