// One-shot sounds, and which of them each thing that happens in the game sets off.
import { db, filter, gain } from './dial.js';
import { PLACES, nearness, panOf } from './seat.js';

const lerp = (a, b, t) => a + (b - a) * (t < 0 ? 0 : t > 1 ? 1 : t);
/** Too many knocks in the same instant only make mud: at most this many of a kind at once. */
const CROWD = 6;

export class Hits {
  /**
   * @param {BaseAudioContext} ctx
   * @param {import('./mixer.js').Mixer} mixer
   * @param {import('./bank.js').Bank} bank
   * @param {import('../core/math.js').Rng} rng
   * @param {() => boolean} awake is sound coming out? If not, knocks must not pile up and all go off together later
   */
  constructor(ctx, mixer, bank, rng, awake) {
    this.ctx = ctx; this.mixer = mixer; this.bank = bank; this.rng = rng; this.awake = awake;
    /** @type {import('./road.js').RoadSound | null} */
    this.road = null;
    /** @type {import('./engine.js').EngineSound | null} */
    this.engine = null;
    /** Shots of this map's own, which go before the forest's, and whether splashes are heard on the glass only. @type {Record<string, AudioBuffer[]>} */
    this.own = {};
    this.quiet = false;
    this.lastVariant = {};
    this.ending = {};
    this.since = { splash: -9, wash: -9, impact: -9, impactLevel: -99, wreck: -9, bang: -9 };
    this._openGates();
  }

  /** @param {import('./bank.js').Extra | null} extra @param {import('./places/country.js').Recipe | null} recipe null: the forest */
  wear(extra, recipe) {
    this.own = extra?.shots || {}; this.quiet = !!recipe?.quiet;
    this.lastVariant = {};
  }

  /** Everything passes through a gate of its own run. A restart shuts the old gates, and nothing is left over. */
  _openGates() {
    const { ctx, mixer } = this, to = (node) => { const g = gain(ctx); g.connect(node); return g; };
    this.gates = {
      car: to(mixer.car), room: to(mixer.cabinIn), unit: to(mixer.unit),
      after: to(mixer.carve),                          // past the cotton wool: after a wreck small sounds are all you do hear
    };
  }

  /**
   * @param {string} name kind of sound, e.g. 'stone'; a variant is picked for you
   * @param {number} level dB
   * @param {{ rate?: number, pan?: number, place?: keyof typeof PLACES, delay?: number, room?: number, out?: 'car'|'exhaust'|'after'|'unit'|'ui', variant?: number, dull?: number }} [o]
   */
  play(name, level, o = {}) {
    const set = this.own[name] || this.bank.shots[name];
    if (!set || level < -48 || !this.awake()) return null;
    const { ctx, mixer } = this, now = ctx.currentTime;
    // on top of the duck: nobody should lose half a "LEFT!" to a branch
    if (now < mixer.quietUntil && !o.out) level -= 4.5;
    // crowd control: a list of when recent ones end
    const busy = (this.ending[name] ||= []);
    while (busy.length && busy[0] < now) busy.shift();
    if (busy.length >= CROWD) return null;

    let i = o.variant ?? this.rng.int(set.length);
    if (o.variant === undefined && set.length > 1 && i === this.lastVariant[name]) i = (i + 1) % set.length;
    this.lastVariant[name] = i;
    const src = ctx.createBufferSource(), g = gain(ctx, db(level)), rate = o.rate || 1;
    src.buffer = set[i % set.length];
    src.playbackRate.value = rate;
    src.connect(g);
    const when = now + (o.delay || 0);
    busy.push(when + src.buffer.duration / rate);

    let last = /** @type {AudioNode} */ (g);
    if (o.dull) { const f = filter(ctx, 'lowpass', o.dull, 0.5); last.connect(f); last = f; }
    const pan = o.place ? panOf(PLACES[o.place].x, PLACES[o.place].z) * 0.6 : o.pan || 0;
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.75, Math.min(0.75, pan)); last.connect(p); last = p; }
    const out = o.out === 'exhaust' ? mixer.exhaustIn : o.out === 'ui' ? mixer.ui : this.gates[o.out || 'car'];
    last.connect(out);
    if (o.room) { const send = gain(ctx, o.room); last.connect(send); send.connect(this.gates.room); }
    src.start(when);
    src.onended = () => { src.disconnect(); g.disconnect(); if (last !== g) last.disconnect(); };
    return src;
  }

  /** The same, at a point in the car (body frame, right and back). */
  at(name, level, x, z, o = {}) {
    return this.play(name, level + 20 * Math.log10(nearness(x, z)), { ...o, pan: panOf(x, z) * 0.62 });
  }

  /** @param {import('../types').GameEvent[]} events @param {import('../types').Run} run */
  onEvents(events, run) {
    const wrecked = events.some((e) => e.type === 'wreck');
    for (const e of events) this._one(e, run, wrecked);
  }

  /** @param {import('../types').GameEvent} e @param {import('../types').Run} run @param {boolean} wrecked */
  _one(e, run, wrecked) {
    const now = this.ctx.currentTime, r = this.rng, { cabin } = run;
    if (run.wet && (e.type === 'impact' || e.type === 'land')) return;     // the bottom of the sea is soft, and a long way from anybody's ears
    if (this.road?.country?.event(e, run)) return;
    switch (e.type) {
      case 'impact': {
        if (wrecked || now - this.since.wreck < 0.5) return;               // the wreck has its own noise
        if (run.phase === 'wrecked' && this.road?.fall && !this.road.fall.landed) { if (e.speed > 2) this.road.landed(); return; }
        const s = e.speed, level = e.what === 'ground' ? lerp(-13, 0, (s - 1.5) / 7) : lerp(-12, 1.5, Math.pow(Math.max(0, s) / 8.5, 0.65));
        // a scrape along a trunk or a tumble reports many contacts: only a clearly louder one may follow at once
        if (now - this.since.impact < 0.11 && level < this.since.impactLevel + 3) return;
        this.since.impact = now; this.since.impactLevel = level;
        const kind = e.what === 'rock' ? 'rock' : e.what === 'ground' ? 'ground' : s < 2.4 ? 'tree_small' : s < 5.2 ? 'tree_mid' : 'tree_big';
        const o = { rate: r.range(0.92, 1.08) * (e.what === 'tree' ? 1 : lerp(1.12, 0.92, s / 9)), room: 0.55 };
        // a tree hits one corner, the ground hits all of the car
        if (e.what === 'ground') this.play(kind, level, { ...o, pan: e.dir.x * 0.3 }); else this.at(kind, level, e.dir.x * 0.8, e.dir.z * 1.7, o);
        if (s > 2) this.play('shake', lerp(-20, -5, s / 9), { rate: r.range(0.9, 1.1), delay: 0.03, room: 0.4 });
        this.road?.knock(s * 0.16);
        if (s > 6.5) this.mixer.stun(0.5);
        break;
      }
      case 'wreck': this._wreck(e, run.wet); break;
      case 'water': this._sink(); break;
      case 'land': {
        const hard = Math.min(1, (e.speed - 1) / 7);
        this.play('land', lerp(-12, 0.5, hard), { rate: r.range(0.93, 1.07) * lerp(1.1, 0.96, hard), room: 0.45 });
        this.road?.knock(0.4 + hard);
        break;
      }
      case 'splash': {
        if (now - this.since.wash > 0.7 && !this.quiet) {
          this.play('wash', lerp(-13, -3, e.amount), { rate: r.range(0.9, 1.1), room: 0.4 });
          this.at('splat', lerp(-10, -1, e.amount), r.range(-0.4, 0.4), -0.6, { variant: r.int(2), delay: 0.025, rate: r.range(0.88, 1.1), room: 0.4 });
          this.since.splash = now;
        } else if (now - this.since.splash > 0.085) {
          this.at('splat', lerp(-15, -6, e.amount) + r.range(-3, 1), r.range(-0.6, 0.6), -0.6, { variant: 2 + r.int(3), rate: r.range(0.82, 1.3), room: 0.4 });
          this.since.splash = now;
        }
        this.since.wash = now;
        break;
      }
      case 'doorOpen': this.play('latch', -4.5, { place: 'door', room: 0.6 }); break;
      case 'doorShut': this.play('slam', lerp(-7, 0.5, (e.speed - 0.8) / 4), { place: 'door', rate: lerp(0.95, 1.05, r.next()), room: 0.6 }); this.road?.knock(0.3); break;
      case 'doorBang': {
        if (now - this.since.bang < 0.16) return;
        this.since.bang = now;
        const stop = cabin.door.angle > 0.6;                               // hit the end of its strap, not the frame
        this.play('bang', lerp(-15, -3, (e.speed - 0.6) / 4) - (stop ? 4 : 0), { place: 'door', rate: (stop ? 1.32 : 1) * r.range(0.94, 1.06), room: 0.55 });
        break;
      }
      case 'tabletDrop': this._tablet('tablet_drop', e.thrown ? -5 : -8, cabin); break;
      case 'tabletGrab': this._tablet('tablet_grab', -5, cabin); break;
      case 'tabletHit': this._tablet('tablet_hit', lerp(-11, 0, Math.pow((e.speed - 0.8) / 4.5, 0.7)), cabin); break;
      case 'tabletLost': this.play('tablet_lost', -3, { place: 'door' }); break;
      case 'wiperTurn': this.sweep(run); break;
      case 'gear': this.engine?.shifted(e.gear, run); break;
      case 'offRoad': this.play('brush', e.on ? -5 : -13, { rate: r.range(0.9, 1.1), pan: panOf(run.lat > 0 ? 0.8 : -0.8, 0) * 0.5, room: 0.3 }); break;
      case 'count': this.sting(e.n > 0 ? 'count' : 'go'); break;
      case 'finish': this.sting('finish', 0.12); break;
      default:
    }
  }

  _tablet(name, level, cabin) {
    const p = cabin.tablet.pos;
    this.at(name, level, p.x, p.z, { rate: this.rng.range(0.9, 1.12), room: 0.45 });
  }

  /** One pass of the blades has just begun. */
  sweep(run) {
    const { wiper, mud } = run.cabin;
    if (!run.cabin.knobHeld && wiper.phase === 0) return;                  // they have gone home
    const back = wiper.phase >= 0.5 ? 2 : 0, wet = Math.min(1, mud.cover * 1.6);
    this.play('wiper', lerp(-10.5, -15, wet), { place: 'wipers', variant: back + this.rng.int(2), rate: this.rng.range(0.94, 1.07) * lerp(1, 0.86, wet), room: 0.35 });
  }

  /** @param {any} e @param {boolean} [wet] it is in the sea already, and has said so */
  _wreck(e, wet) {
    const r = this.rng, after = /** @type {const} */ ('after');
    this.since.wreck = this.ctx.currentTime;
    const side = r.chance(0.5) ? 1 : -1;
    if (e.kind === 'tree') {
      this.play('wreck', 1.5, { room: 0.35 });
      this.mixer.stun(4, 0.5);
      this.engine?.stop(0.62);
      this.play('ringing', -31, { out: 'unit', delay: 0.5 });
      this.play('tinkle', -7, { out: after, delay: 1.0, room: 0.4 });
      this.play('hubcap', -8, { out: after, delay: 1.7, pan: 0.55 * side, dull: 5200 });
      this.sting('wreck', 1.5);
    } else if (e.kind === 'roll') {
      this.play('tumble', -4, { room: 0.5 });
      this.mixer.stun(2.4, 0.6);
      this.engine?.stop(0.3);
      this.play('tinkle', -9, { out: after, delay: 0.7, room: 0.4 });
      this.play('hubcap', -9, { out: after, delay: 1.1, pan: 0.5 * side, dull: 5200 });
      this.sting('wreck', 1.5);
    } else if (e.kind === 'fall') {
      this.since.wreck = -9;                                               // that is still to come
      if (!wet) this.road?.drop();
      return;
    } else {
      this.play('brush', -4, { room: 0.3 });
      this.play('ground', -12, { delay: 0.12, room: 0.4 });
      this.engine?.stop(0.35);
      this.sting('wreck', 1.4);
    }
    if (this.road && e.kind !== 'lost') this.road.steaming = true;
    if (this.road) this.road.shake = 1.6;
  }

  /** The sea takes the noise away first. */
  _sink() {
    const { road } = this;
    if (road) { road.fall = { time: 0, over: true, landed: true }; road.steaming = false; }
    this.since.wreck = this.ctx.currentTime;
    this.play(this.own.plunge ? 'plunge' : 'wash', 0, { out: 'after', room: 0.3 });
    this.mixer.stun(6, 0.3);
    this.engine?.stop(0);
    this.sting('wreck', 1.8);
  }

  /** Whatever was at the bottom. */
  theEnd() {
    const after = /** @type {const} */ ('after');
    this.since.wreck = this.ctx.currentTime;
    this.play('wreck', -3, { rate: 0.86, dull: 2600, room: 0.6 });
    this.mixer.stun(4.5, 0.4);
    this.engine?.stop(0);
    this.play('tinkle', -10, { out: after, delay: 1.2, room: 0.4 });
    this.play('hubcap', -9, { out: after, delay: 1.9, pan: 0.5, dull: 4200 });
    this.sting('wreck', 1.7);
    if (this.road) { this.road.shake = 1.6; this.road.steaming = true; }
  }

  /** The sat-nav's own noises. The same one asked for twice in a moment plays once. */
  sting(sound, delay = 0) {
    const now = this.ctx.currentTime, key = 'ui_' + sound, quiet = { count: 0.35, go: 0.6, finish: 2.5, wreck: 4 }[sound] || 0;
    if (quiet && now < (this.since[key] ?? -9) + quiet) return;
    this.since[key] = now + delay;
    if (sound === 'move' || sound === 'select' || sound === 'back') this.play(key, sound === 'move' ? -15 : -11, { out: 'ui' });
    else this.play(key, { count: -14, go: -14, finish: -12, wreck: -16 }[sound], { out: 'unit', delay });
  }

  /** Back on the start line: whatever was still crashing, rolling or about to beep is gone. */
  clear() {
    const now = this.ctx.currentTime, old = Object.values(this.gates);
    for (const g of old) g.gain.setTargetAtTime(0, now, 0.04);
    setTimeout(() => { for (const g of old) g.disconnect(); }, 600);
    this._openGates();
    this.since.wreck = -9;
    delete this.since.ui_wreck;
    this.ending = {};
  }
}
