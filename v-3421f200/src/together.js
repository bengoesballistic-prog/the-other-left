// Playing with a friend: finds them, keeps the crew together, and carries everything between their seat and the game.
//
//   const mate = new Together({ audio, stage, seat, options, view });
//   mate.open();                          // start looking. view(FriendView) tells the FRIEND page what is going on
//   mate.on('start', (order) => …);       // see CrewEvents in src/net/types.d.ts, plus 'shout' and 'voice'
//   every frame: mate.frame(now)
//
// In the driver's seat the game steps its own run, asks hands() what the friend is doing in the cabin and reports with
// report(). In the navigator's seat it draws mate.mirror.run and never steps anything.
import { chooseFinder } from './net/find.js';
import { createCrew } from './net/crew.js';
import { Mirror, pack } from './net/mirror.js';
import { packEvent, unpackEvent } from './net/wire.js';
import { createVoiceChat } from './net/voice.js';
import { LINES, durationOf } from './ai/lines.js';
import { clamp } from './core/math.js';
import { stageOf } from './core/stages/index.js';

const TASKS = ['tablet', 'reach', 'knob', 'door', 'brace', 'point'];
const num = (x, lo, hi, or = 0) => (typeof x === 'number' && Number.isFinite(x) ? clamp(x, lo, hi) : or);

export class Together {
  /**
   * @param {object} o
   * @param {any} o.audio
   * @param {import('./types').Stage} o.stage where this computer is right now
   * @param {import('./types').Role} o.seat the seat this player would like
   * @param {() => import('./types').RunOptions} o.options asked for a new run when this computer drives
   * @param {(view: import('./net/types').FriendView) => void} o.view
   */
  constructor({ audio, stage, seat, options, view }) {
    this.audio = audio; this.wish = seat; this.show = view;
    /** The road we are about to drive. Both can change it; what counts in the end is what the driver's computer says in the order to start. */
    this.stageId = stage.id;
    this.options = () => ({ ...options(), stage: this.stageId });
    this.arrive(stage);
    /** @type {import('./net/types').Crew | null} */ this.crew = null;
    /** @type {import('./net/types').Finder | null} */ this.finder = null;
    /** @type {import('./net/types').VoiceChat | null} */ this.voice = null;
    /** @type {Map<string, Set<Function>>} */ this.ears = new Map();
    this.shown = '';
    this.closed = false;
    this.met = false;
    this.nav = { toggleTablet: false, holdKnob: false, doorTarget: /** @type {number | null} */ (null) };
    this.navPose = { task: /** @type {any} */ ('tablet'), lookYaw: 0, lookPitch: -0.6, brace: 0 };
    this.driverPose = { lookYaw: 0, lookPitch: 0, panic: 0, handbrakeHand: false };
    this.forget();
  }

  /** This computer has built that stage and can show it. @param {import('./types').Stage} stage */
  arrive(stage) { this.mirror = new Mirror(stage); }
  /** Shall we go there? @param {string} id */
  suggest(id) { this.stageId = id; this.crew?.tell('stage', id); this._together(); }

  /** What was going on in the last run is over. */
  forget() {
    this.grabsWanted = 0; this.grabsDone = 0;       // the friend's tablet key: how often pressed, how often acted on
    this.grabs = 0;                                 // mine
    this.nav.toggleTablet = false; this.nav.holdKnob = false; this.nav.doorTarget = null;
  }

  get seat() { return this.crew ? this.crew.seat : this.wish; }
  /** Somebody is in the other seat. */
  get here() { return !!this.crew; }

  /** @param {string} event @param {Function} fn */
  on(event, fn) { if (!this.ears.has(event)) this.ears.set(event, new Set()); this.ears.get(event).add(fn); return this; }
  _tell(event, ...data) { for (const fn of this.ears.get(event) || []) fn(...data); }

  // ---------------------------------------------------------------- finding each other
  /** @param {string} [code] a friend's code. Without one: wait for whoever comes */
  async open(code) {
    this._view({ stage: 'connecting' });
    let finder = null;
    try { finder = await chooseFinder(); } catch (e) { console.warn('no way to reach anybody', e); }
    if (this.closed) return;
    this._look(finder, code);
  }

  /** @param {import('./net/types').Finder | null} finder @param {string} [code] */
  _look(finder, code) {
    this.finder?.stop();
    this.finder = finder;
    if (!finder) { this._view({ stage: 'failed', why: 'unavailable' }); return; }
    finder.onState = (state) => { if (!this.crew && !this.closed) this._view(state); };
    finder.onLink = (link, first) => this._meet(link, first);
    finder.start({ seat: this.wish, code });
  }
  /** Try this friend's code instead. */
  join(code) { if (this.finder && !this.crew) { this.finder.stop(); this._look(this.finder, code); } }

  _meet(link, first) {
    if (this.closed || this.crew) { link.close(); return; }
    const crew = createCrew(link, { seat: this.wish, first, options: this.options, clock: () => performance.now() });
    this.crew = crew;
    this.voice = createVoiceChat({ audio: this.audio, link, crew });
    this.voice.onState = () => { this._together(); this._tell('voice', this.voice?.state); };
    crew.onCar = (p, at) => { this.mirror.take(p, num(p.at, 0, 1e12, at), performance.now()); const look = Array.isArray(p.look) ? p.look : []; this.driverPose.lookYaw = num(look[0], -2.6, 2.6); this.driverPose.lookPitch = num(look[1], -1.4, 1.4); };
    crew.onNav = (p) => this._hands(p);
    crew.on('letter', (kind, data) => this._letter(kind, data));
    crew.on('gone', (why) => { if (this.closed) return; /* it was me */ this._part(); this._view({ stage: 'gone', why }); this._tell('gone', why); });
    crew.on('start', (order) => { this.forget(); if (order.options.stage) this.stageId = order.options.stage; this._tell('start', order); });
    crew.on('seats', (seat) => {
      // the first time: hands shaken. Two people have two favourite roads, so one of them has to go first
      if (!this.met && first) crew.tell('stage', this.stageId);
      this.met = true; this._together(); this._tell('seats', seat);
    });
    crew.on('mate', () => { this._together(); this._tell('mate', crew.mate); });
    for (const event of /** @type {const} */ (['go', 'pause', 'resume', 'lobby'])) crew.on(event, (/** @type {any} */ x) => this._tell(event, x));
    this._view({ stage: 'joining' });
  }

  /** Back on the FRIEND page: say again how things stand. */
  again() { this.shown = ''; this._together(); }

  _together() {
    const { crew } = this;
    if (crew && this.met) this._view({ stage: 'together', seat: crew.seat, lag: Math.round(crew.mate.lag / 10) * 10, weak: crew.mate.weak, voice: this.voice?.state || 'off', stageId: this.stageId });
  }
  /** @param {import('./net/types').FriendView} view */
  _view(view) {
    const text = JSON.stringify(view);
    if (text === this.shown) return;
    this.shown = text;
    this.show(view);
  }

  _part() { this.voice?.stop(); this.voice = null; this.crew = null; this.met = false; }
  /** Done with friends. */
  close() {
    if (this.closed) return;
    this.closed = true;
    this.finder?.stop();
    const { crew } = this;
    this._part();
    crew?.leave();
  }

  /** Once per frame, in every state of the game. @param {number} now ms @param {number} volume how loud your friend is, 0..1 */
  frame(now, volume) {
    const { crew } = this;
    if (!crew) return;
    crew.update(now);
    this.voice?.update(now, crew.seat === 'driver' ? 'navigator' : 'driver', volume);
  }

  // ---------------------------------------------------------------- in the driver's seat
  /** @param {import('./net/types').NavPacket} p */
  _hands(p) {
    const { crew, nav, navPose } = this;
    if (!crew || !p || p.r !== crew.run) return;
    const n = num(p.grabs, 0, 1e6);
    if (n > this.grabsWanted) this.grabsWanted = n;
    nav.holdKnob = p.knob === 1;
    nav.doorTarget = typeof p.door === 'number' ? num(p.door, -0.1, 1.5) : null;
    const look = Array.isArray(p.look) ? p.look : [];
    navPose.lookYaw = num(look[0], -2.6, 2.6); navPose.lookPitch = num(look[1], -1.4, 1.4);
    navPose.task = /** @type {any} */ (TASKS.includes(p.task) ? p.task : 'brace'); navPose.brace = num(p.brace, 0, 1);
  }
  /** What the friend's hands do in this simulation tick. */
  hands() {
    // Two presses that arrive together were meant one after the other, and cancel out. One act per tick is plenty.
    this.nav.toggleTablet = this.grabsDone < this.grabsWanted;
    if (this.nav.toggleTablet) this.grabsDone++;
    return this.nav;
  }
  /** Something happened in this tick. @param {import('./types').GameEvent[]} events @param {number} at this computer's clock, ms */
  happened(events, at) {
    for (const e of events) this.crew?.tell('event', [Math.round(at), packEvent(e)]);
  }
  /** After the last tick of a frame. @param {import('./types').Run} run @param {import('./types').ViewState} view @param {number} at the moment this is true for, ms */
  report(run, view, at) {
    const { crew } = this;
    if (!crew) return;
    crew.nav(null);
    crew.car({ ...pack(run, crew.run, [view.lookYaw, view.lookPitch]), at: Math.round(at * 10) / 10 });
  }

  // ---------------------------------------------------------------- in the navigator's seat
  /** What I am doing over here. @param {import('./types').NavInput} hands @param {import('./types').NavPose} pose */
  act(hands, pose) {
    const { crew } = this;
    if (!crew) return;
    if (hands.toggleTablet) this.grabs++;
    crew.car(null);
    crew.nav({ r: crew.run, grabs: this.grabs, knob: hands.holdKnob ? 1 : 0, door: hands.doorTarget === null ? null : Math.round(hands.doorTarget * 100) / 100, look: [Math.round(pose.lookYaw * 100) / 100, Math.round(pose.lookPitch * 100) / 100], task: pose.task, brace: Math.round(pose.brace * 10) / 10 });
  }
  /** A call for the driver. @param {string} id one of the 'you.*' lines @param {boolean} aloud the recorded voice says it over there: nobody hears the real one */
  shout(id, aloud) { this.crew?.tell('shout', [id, aloud ? 1 : 0]); }

  // ----------------------------------------------------------------
  /** Whatever comes from the other computer is checked before it is believed. */
  _letter(kind, data) {
    if (kind === 'stage' && stageOf(data)?.id === data) { this.stageId = data; this._together(); }
    if (!Array.isArray(data)) return;
    if (kind === 'event') {
      const e = unpackEvent(data[1]);
      if (e && Number.isFinite(data[0])) this.mirror.event(e, data[0]);
    } else if (kind === 'shout') {
      const id = String(data[0]), line = id.startsWith('you.') ? LINES[id] : null;
      if (line) this._tell('shout', { id, who: 'nav', text: line[0], heat: line[1], priority: 5, duration: durationOf(id) }, data[1] === 1);
    }
  }
}
