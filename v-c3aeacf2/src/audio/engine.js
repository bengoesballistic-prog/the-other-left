// The engine and gearbox.
//
// Sixteen loops of the same engine at different speeds, foot down and foot off, all started on the same cycle and all
// driven by ONE speed signal. Because every loop turns at exactly the same number of cycles a second, their pulses
// stay on top of each other and two neighbours can be mixed without beating, however the revs move.
// The silencer, tailpipe and cabin are an impulse response after the mix, so they stay put while the revs climb.
import { CAR } from '../core/layout.js';
import { along, db, Dial, filter, gain, chain } from './dial.js';
import { wanderBuffer } from './bank.js';

const IDLE = 900, CUT = 7060;                    // rpm: slowest it can turn, where the rev limiter bites
/** [rpm, dB] how loud it is. */
const ON_LEVEL = [[900, -10], [1800, -6.5], [3000, -3], [4500, 0], [6000, 2], [7300, 3.2]];
const OFF_LEVEL = [[900, -12], [1500, -13.5], [3000, -11.5], [5000, -8.5], [7300, -5.5]];

/** Teeth on the output gear of each pair (index = gear), and the axle ratio between gearbox and wheels. */
const TEETH = [0, 38, 34, 30, 27, 24], REVERSE_TEETH = 36, FINAL = 4.55;

export class EngineSound {
  /**
   * @param {BaseAudioContext} ctx
   * @param {import('./mixer.js').Mixer} mixer
   * @param {import('./bank.js').Bank} bank
   * @param {import('./hits.js').Hits} hits
   * @param {import('../core/math.js').Rng} rng
   */
  constructor(ctx, mixer, bank, hits, rng) {
    this.ctx = ctx; this.hits = hits; this.rng = rng;

    // One signal in rpm. Everything that turns with the engine listens to it.
    this.revs = ctx.createConstantSource();
    this.revs.offset.value = IDLE;
    this.rpm = new Dial(this.revs.offset, IDLE, 0.03, 0);
    const shaft = gain(ctx);
    this.revs.connect(shaft);
    // no engine holds a perfectly steady speed
    const wander = ctx.createBufferSource();
    wander.buffer = wanderBuffer(rng, 7.7, 3.2); wander.loop = true;
    const wanderGain = gain(ctx, 0);
    this.wander = new Dial(wanderGain.gain, 0, 0.2);
    wander.connect(wanderGain); wanderGain.connect(shaft);

    this.fire = gain(ctx, 0);                                   // 0 = dead, 1 = running
    this.tone = filter(ctx, 'lowpass', 2500, 0.6);
    this.toneDial = new Dial(this.tone.frequency, 2500, 0.05, 0.03);
    chain(this.tone, this.fire, mixer.exhaustIn);

    const start = ctx.currentTime + 0.05;
    const turn = (loop) => {
      const src = ctx.createBufferSource();
      src.buffer = loop.buffer; src.loop = true;
      src.playbackRate.value = 0;                               // the shaft supplies all of it
      const ratio = gain(ctx, 1 / loop.rpm);
      shaft.connect(ratio); ratio.connect(src.playbackRate);
      const g = gain(ctx, 0);
      src.connect(g);
      src.start(start);
      return { g, dial: new Dial(g.gain, 0, 0.03, 0.02), trim: loop.gain, log: Math.log(loop.rpm) };
    };
    const bankOf = (prefix) => Object.keys(bank.loops).filter((k) => new RegExp(`^${prefix}\\d+$`).test(k)).map((k) => bank.loops[k]).sort((a, b) => a.rpm - b.rpm).map(turn);
    this.on = bankOf('on');
    this.off = bankOf('off');
    this.limiter = turn(bank.loops.limiter);
    for (const v of [...this.on, ...this.off, this.limiter]) v.g.connect(this.tone);

    // a loose piece of dash trim that sings along near 3600 rpm
    this.trim = turn(bank.loops.trim_buzz);
    this.trim.g.connect(mixer.car);
    this.trim.g.connect(mixer.cabinIn);

    // gear whine turns with the road, not with the engine
    const whine = bank.loops.gear_whine;
    this.whineSrc = ctx.createBufferSource();
    this.whineSrc.buffer = whine.buffer; this.whineSrc.loop = true;
    this.whineHz = whine.hz;
    this.whineRate = new Dial(this.whineSrc.playbackRate, 0.2, 0.03, 0.001);
    const whineGain = gain(ctx, 0);
    this.whine = new Dial(whineGain.gain, 0, 0.05, 0.02);
    this.whineTrim = whine.gain;
    const whineTone = filter(ctx, 'lowpass', 4200, 0.6);
    chain(this.whineSrc, whineGain, whineTone, mixer.car);
    whineTone.connect(mixer.cabinIn);

    this.revs.start(); wander.start(); this.whineSrc.start();
    this.load = 0; this.lift = 0; this.running = false; this.gear = 0; this.quiet = 0;
  }

  /** Starter motor, then it catches. */
  start() {
    const now = this.ctx.currentTime;
    this.hits.play('starter', -18, { room: 0.5 });
    const f = this.fire.gain;
    f.cancelScheduledValues(now);
    f.setTargetAtTime(0, now, 0.01);
    f.setTargetAtTime(1, now + 0.86, 0.09);
    this.running = true;
  }
  /** Already warm: no starter, just there. */
  resume() {
    const now = this.ctx.currentTime;
    this.fire.gain.cancelScheduledValues(now);
    this.fire.gain.setTargetAtTime(1, now, 0.12);
    this.running = true;
  }
  stop(cough) {
    if (!this.running) return;
    const now = this.ctx.currentTime;
    this.running = false;
    this.fire.gain.cancelScheduledValues(now);
    this.fire.gain.setTargetAtTime(0, now, cough ? 0.05 : 0.15);
    if (cough) this.hits.play('stall', -11, { delay: cough, room: 0.4 });
  }

  /** Blend of neighbouring speeds. `level` is the total, linear. */
  _mix(voices, log, level, now, glide) {
    const last = voices.length - 1;
    for (let i = 0; i <= last; i++) {
      const v = voices[i];
      let w = 1;
      if (log < v.log) w = i === 0 ? 1 : (log - voices[i - 1].log) / (v.log - voices[i - 1].log);
      else if (log > v.log) w = i === last ? 1 : (voices[i + 1].log - log) / (voices[i + 1].log - v.log);
      v.dial.to(w > 0 ? w * level * v.trim : 0, now, glide);
    }
  }

  /** @param {number} dt @param {import('../types').Run} run @param {number} now @param {number} glide */
  update(dt, run, now, glide) {
    const car = run.car;
    const rpm = car.rpm < IDLE ? IDLE : car.rpm > 7450 ? 7450 : car.rpm;
    const asked = car.engineLoad < 0 ? 0 : car.engineLoad > 1 ? 1 : car.engineLoad;
    this.load += (asked - this.load) * (1 - Math.exp(-dt * 28));
    const load = this.load, log = Math.log(rpm);

    this.rpm.to(rpm, now, glide);
    this.wander.to(rpm * (0.0035 + 0.022 * Math.max(0, 1 - rpm / 1500)), now);

    const cutting = rpm > CUT && load > 0.35 ? 1 : 0;
    const on = db(along(ON_LEVEL, rpm)) * Math.pow(load, 0.75), off = db(along(OFF_LEVEL, rpm)) * (1 - load);
    this._mix(this.on, log, on * (1 - cutting), now, glide);
    this._mix(this.off, log, off, now, glide);
    this.limiter.dial.to(cutting * on * 1.15 * this.limiter.trim, now, 0.012);
    this.toneDial.to(1900 + 9000 * load * load + rpm * 0.35, now, glide);

    const buzz = Math.exp(-(((rpm - 3600) / 270) ** 2)) * (0.25 + 0.75 * load) + (car.damage || 0) * 0.35;
    this.trim.dial.to(this.running ? buzz * db(-22) * this.trim.trim : 0, now, 0.05);

    // --- gears
    let turning = 0;
    for (let i = 0; i < 4; i++) turning += Math.abs(car.wheels[i].spinRate);
    turning = Math.min(Math.max(turning / 4, 0), 160);
    const teeth = car.gear < 0 ? REVERSE_TEETH : TEETH[car.gear] || 0;
    const mesh = (turning / (2 * Math.PI)) * FINAL * teeth;
    if (mesh > 40) this.whineRate.to(mesh / this.whineHz, now, glide);
    const v = turning * CAR.wheelRadius;
    const pull = teeth ? Math.min(1, Math.max(0, (v - 1.5) / 14)) * (car.gear < 0 ? 1.6 : 1) : 0;
    this.whine.to(pull * (0.42 + 0.58 * load) * db(-27) * this.whineTrim, now, 0.04);

    // --- lifting off at speed: unburnt fuel lights up in the pipe
    if (asked > 0.6) this.lift = Math.max(0, (rpm - 2900) / 4000);
    else if (this.running && this.lift > 0.02 && load < 0.35) {
      this.quiet -= dt;
      if (this.quiet <= 0 && this.rng.next() < dt * 15 * this.lift) {
        this._pop(-18 + 11 * this.lift + this.rng.range(-5, 1));
        this.quiet = this.rng.range(0.045, 0.16);
      }
      this.lift *= Math.exp(-dt * 1.5);
    }
  }

  _pop(level) {
    this.hits.play('pop', level, { rate: this.rng.range(0.82, 1.22), out: 'exhaust' });
  }

  /** @param {number} gear @param {import('../types').Run} run */
  shifted(gear, run) {
    const up = gear > this.gear && this.gear > 0;
    this.gear = gear;
    this.hits.play('gear', gear < 0 ? -9 : -11.5, { place: 'gearbox', rate: this.rng.range(0.94, 1.07), room: 0.7 });
    // snatched upshift at high revs: one good crack out of the back
    if (up && run.car.rpm > 5000 && this.running) this.hits.play('pop', -5.5, { delay: 0.035, rate: this.rng.range(0.72, 0.9), out: 'exhaust' });
  }
}
