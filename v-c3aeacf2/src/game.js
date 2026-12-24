// The game itself: who sits where, what state we are in, and passing messages between the parts.
import { createStage, outline } from './core/stage.js';
import { RunSim, TICK } from './core/run.js';
import { Rng, qcopy, qslerp, vcopy, vlerp, v3, quat, clamp } from './core/math.js';
import { STAGES, stageOf } from './core/stages/index.js';
import { AiNavigator } from './ai/navigator.js';
import { AiDriver } from './ai/driver.js';
import { CallKeys, dirtAhead, symbolsOf } from './ai/calls.js';
import { say, pick } from './ai/lines.js';
import { CallBook } from './ai/callbook.js';
import { Renderer } from './render/renderer.js';
import { viewOf } from './render/places/index.js';
import { createAudio } from './audio/audio.js';
import { createRobot } from './audio/robot.js';
import { createUi } from './ui/ui.js';
import { createInput } from './ui/input.js';
import { createHearing } from './ui/hearing.js';
import { createSettings } from './ui/settings.js';
import { Hands } from './hands.js';

const NO_HANDS = { toggleTablet: false, holdKnob: false, doorTarget: null };
const AFTER_WRECK = 1.15, AFTER_FINISH = 1.6;     // seconds before the result screen lands

export class Game {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.settings = createSettings();
    this.ui = createUi(uiRoot, this.settings);
    this.input = createInput(canvas, this.settings);
    /** @type {'boot'|'menu'|'drive'|'paused'} */
    this.state = 'boot';
    this.clock = 0;
    this.rng = new Rng((Date.now() & 0xffffff) | 1);
    this.keys = new CallKeys();
    this.hands = new Hands();
    this.book = new CallBook();        // how good the human navigator's calls are
    this.robot = createRobot();        // only speaks when a recorded clip is missing
    this.prev = { pos: v3(), quat: quat() };
    this.pose = { pos: v3(), quat: quat() };
    this.left = 0;
    this.resultAt = 0;
    this.due = 0;             // ms, when the next picture is wanted if there is a cap
    this.demo = false;        // both seats driven by the AI, for the test tools
    /** @type {import('./together.js').Together | null} the line to a friend, from the FRIEND page on */
    this.mate = null;
    /** @type {import('./together.js').Together | null} the same, while they sit in the car. null: the AI does */
    this.friend = null;
    /** the last order to start that has not been carried out yet @type {{ fresh: boolean, options: import('./types').RunOptions } | null} */
    this.order = null;
    this.now = 0;
    /** for coming back after a reload: the code we used, and whether the voice line was wanted */
    this.friendCode = /** @type {string | undefined} */ (undefined); this.wantMic = false;
    this.hint = { key: '', t: 0 };
    /** @type {string | null} your next shout, by voice clip, when calling with keys */
    this.shout = null; this.shoutAt = 0;
    this.echo = { words: /** @type {string[]} */ ([]), until: 0 };
    /** @type {import('./types').ViewState} */
    this.view = {
      role: 'driver', time: 0, lookYaw: 0, lookPitch: 0,
      navPose: { task: 'tablet', lookYaw: 0, lookPitch: -0.6, brace: 0 },
      driverPose: { lookYaw: 0, lookPitch: 0, panic: 0, handbrakeHand: false },
      radioLevel: 0, radioTitle: '', tabletTheme: 'dark',
    };
    this.humanNavPose = { task: /** @type {any} */ ('tablet'), lookYaw: 0, lookPitch: 0, brace: 0 };
    this.humanDriverPose = { lookYaw: 0, lookPitch: 0, panic: 0, handbrakeHand: false };
  }

  get set() { return this.settings.values; }

  async boot() {
    this.ui.show('loading');
    this.ui.loading(0.02, 'Unfolding the map');
    await new Promise((r) => setTimeout(r, 30));
    this.renderer = new Renderer(this.canvas);
    // ?stage=<id>: for whoever is building one that is not in the menu yet
    const first = new URLSearchParams(location.search).get('stage') || this.set.stage, home = STAGES[0].id;
    const onStep = (/** @type {number} */ f, /** @type {string} */ label) => this.ui.loading(0.04 + f * 0.64, label);
    try { await this._visit(first, onStep); } catch (e) {
      // one map that is out of order must not take the others with it
      if (stageOf(first).id === home) throw e;
      console.error('no way to', first, e);
      this.settings.set({ stage: home });
      await this._visit(home, onStep);
    }
    this.audio = createAudio();
    this.audio.setPlace?.(this.stage.place);
    await this.audio.load((f) => this.ui.loading(0.7 + f * 0.22, 'Tuning the radio')).catch((e) => console.warn('sound unavailable', e));
    this.ui.loading(0.94, 'Warming the engine');
    await this.renderer.warmUp();
    this.hearing = createHearing({ onCall: (c) => this._heard(c), onState: (s, text) => this.ui.mic(s, text), onLevel: (l) => this.ui.micLevel(l) });
    this._wire();
    this._applySettings();
    this._snap();
    this.toMenu();
    this._invited();
    addEventListener('resize', () => { this.renderer.resize(); this.renderer.setFov(this.set.fov); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this._askPause(); });
    this.last = performance.now();
    const loop = (now) => { this._raf = requestAnimationFrame(loop); this.frame(now); };
    requestAnimationFrame(loop);
  }

  /**
   * Go to another stage: its road, its country, its picture, all built from scratch.
   * @param {string} id @param {(f: number, label: string) => void} onStep
   */
  async _visit(id, onStep) {
    const def = stageOf(id);
    onStep(0, 'Reading the map');
    const view = viewOf(def.place.id);
    await new Promise((r) => setTimeout(r, 30));
    this.stage = createStage(def);
    /** the run this computer steps by itself. `run` is this one, or a friend's as we see it (see together.js) */
    this.own = this.run = new RunSim(this.stage, this._options());
    this.aiNav = this.aiDrv = null;              // they know the other road
    this.ui.place(this.stage.place.glass);
    this.audio?.setPlace?.(this.stage.place);
    await this.renderer.load(this.stage, await view, this._level(), (f, label) => onStep(0.06 + f * 0.94, label));
    this.renderer.setFov(this.set.fov);
  }

  _level() {
    const { settings } = this, place = this.stage.place.id;
    return this.set.quality === 'auto' ? settings.autoIn(place) ?? settings.autoIn('forest') ?? guessQuality() : this.set.quality;
  }

  /**
   * AUTO graphics: down a step when even a blurry picture is too slow, up a step (once) when the graphics card is
   * half asleep. Only remembered here. The change itself waits for the menu, never for a run.
   */
  _tune() {
    const r = this.renderer, level = r.quality.level, { settings } = this, place = this.stage.place.id;
    if (r.strain > 4 && level !== 'low') settings.learn(level === 'high' ? 'medium' : 'low', place);
    else if (level === 'high' && r.scale < r.finest * 0.7) settings.learn('medium', place);
    else if (level === 'medium' && settings.autoIn(place) === null && this.state === 'drive' && this.run.time > 20 && r.scale >= Math.min(1.5, r.finest) - 0.01 && r.gpuMs > 0 && r.gpuMs < 4.5) settings.learn('high', place);
  }

  /**
   * Seconds of work in which there is nothing to see, behind the loading screen. If it goes wrong there is no picture left to go back to.
   * @param {string} label @param {(onStep: (f: number, label: string) => void) => Promise<void>} work
   */
  async _behindCurtain(label, work) {
    this.state = 'boot';
    this.ui.show('loading');
    this.ui.loading(0.02, label);
    await new Promise((r) => setTimeout(r, 60));
    try { await work((f, text) => this.ui.loading(0.04 + f * 0.9, text)); await this.renderer.warmUp(); } catch (e) { console.error('no picture', e); location.reload(); return new Promise(() => {}); }
    this.renderer.sharpen();
    this.renderer.setFov(this.set.fov);
    this.last = performance.now();
  }

  /** A different level of detail was asked for, or AUTO gave up on this one. */
  async _rebuild(level) {
    const back = this.state;
    await this._behindCurtain(level === 'low' ? 'Felling some trees' : 'Planting more trees', (onStep) => this.renderer.load(this.stage, this.renderer.view, level, onStep));
    this.renderer.reset(this.run, this.role);
    if (back === 'paused') { this.state = 'paused'; this.ui.show('paused', { role: this.role }); } else this.toMenu();
  }

  /** Somebody has picked a stage. @param {string} [id] */
  async _start(id = this.stage.id) {
    if (id !== this.stage.id) await this._travel(id);
    this.startRun(true);
  }
  /** All the way over there. @param {string} id */
  async _travel(id) {
    await this._behindCurtain('Loading the trailer', (onStep) => this._visit(id, onStep));
    this.settings.set({ stage: id });          // not before: if that map does not load, the next visit has to begin on this one
    this._snap();
  }

  _options() { return { mud: this.set.mud, door: this.set.door, seed: (this.rng.next() * 1e9) | 0 }; }

  _wire() {
    const { ui } = this;
    ui.on('start', (what) => { this.audio.unlock(); if (this.friend?.crew) { this.friend.suggest(what.stage); this.friend.crew.again(); } else this._start(what?.stage); });
    ui.on('ready', () => this._ready());
    // with a friend every order concerns two computers: ask, and act when it comes back (see _seek)
    const both = (/** @type {(crew: import('./net/types').Crew) => void} */ ask, /** @type {() => void} */ alone) => () => { this.audio.unlock(); if (this.friend?.crew) ask(this.friend.crew); else alone(); };
    ui.on('restart', both(() => this._again(), () => this.restart()));
    ui.on('resume', both((c) => c.resume(), () => this.resume()));
    ui.on('menu', both((c) => c.lobby(), () => this.toMenu()));
    ui.on('swap', both((c) => c.swap(), () => { this.settings.set({ role: this.set.role === 'driver' ? 'navigator' : 'driver' }); this.startRun(true); }));
    ui.on(/** @type {any} */ ('friend'), (what) => this._friendPage(what || {}));
    ui.on('settings', () => this._applySettings());
    ui.on('click', (what) => { this.audio.unlock(); this.audio.ui(what === 'back' ? 'back' : 'select'); });
    ui.on('hover', () => this.audio.ui('move'));
    this.hearing.follow(this.settings);     // listens whenever the microphone is on and you are the navigator
    // the first key or click anywhere may start the sound
    const wake = () => { this.audio.unlock(); if (this.state === 'menu') this.audio.music('menu'); };
    addEventListener('pointerdown', wake); addEventListener('keydown', wake);
  }

  _applySettings() {
    const s = this.set;
    this.audio.setVolumes({ game: s.volGame, music: s.volMusic, voice: s.volVoice, menu: s.volMenu });
    this.renderer.setFov(s.fov);
    this.view.tabletTheme = s.tabletTheme; this.view.helmet = s.helmet; this.view.blur = s.blur;
    if (this.run) { this.run.options.mud = s.mud; this.run.options.door = s.door; }
  }

  // ---------------------------------------------------------------- states
  toMenu() {
    this._standDown();
    this._leaveFriend();
    this.ui.show('menu', { stages: outlines(), stage: this.stage.id });
  }
  /** Out of the car, back to the picture behind the menus. */
  _standDown() {
    this.state = 'menu';
    this.friend = null;
    this.run = this.own;
    this.input.release();
    this.run.restart(); this._snap();
    this.robot.stop(); this.audio.stopVoices(); this.audio.setPaused(true); this.audio.music('menu');
    this.ui.crosshair('off'); this.ui.prompt(null);
  }

  /**
   * @param {boolean} fresh true: show the controls card and wait for R. false: straight into the countdown.
   * @param {{ options: import('./types').RunOptions } | null} [order] a friend is in the other seat, and both computers got this
   */
  startRun(fresh, order = null) {
    const s = this.set, friend = (this.friend = order ? this.mate : null);
    this.role = friend ? friend.seat : s.role;
    this.view.role = this.role;
    const options = order ? order.options : this._options();
    if (friend && this.role === 'navigator') { friend.mirror.reset(options); this.run = friend.mirror.run; } else {
      this.run = this.own;
      this.run.options = options;
      this.run.cabin.rng = new Rng(options.seed);
      this.run.restart();
    }
    if (fresh || !this.aiNav || this.aiSkill !== s.skill) {
      this.aiSkill = s.skill;
      this.aiNav = new AiNavigator(this.stage, { skill: s.skill, seed: this.rng.int(1e9) });
      this.aiDrv = new AiDriver(this.stage, { skill: s.skill, seed: this.rng.int(1e9) });
    }
    this.aiNav.reset(this.run); this.aiDrv.reset(this.run);
    this.hands.reset(); this.keys.reset(); this.book.reset(); this.robot.stop();
    this.renderer.reset(this.run, this.role);
    this.audio.stopVoices(); this.audio.setPaused(false); this.audio.music('radio');
    this.state = 'drive';
    this.resultAt = 0; this.left = 0; this.autoReady = fresh ? 0 : 0.7; this.stuck = 0;
    this._snap();
    this.ui.show('drive');
    this._card(fresh);
    this._mateLine();
    this.ui.count(null);
    this.input.capture();
  }
  restart() { this.audio.unlock(); this.startRun(false); }
  /** The same with a friend. Here, whatever either of us was about to choose. */
  _again() { this.friend?.suggest(this.stage.id); this.friend?.crew?.again(); }

  /** The controls card, for as long as somebody has not pressed R. */
  _card(show = this.run.phase === 'ready' && !this.autoReady) {
    const crew = this.friend?.crew;
    /** @type {any} */ (this.ui).readyCard(show ? this.role : null, crew ? { me: crew.ready, mate: crew.mate.ready } : undefined);
  }
  _ready() {
    if (this.state !== 'drive' || this.run.phase !== 'ready' || this.autoReady) return;
    this.input.capture();                  // the browser only hands the mouse over right after a key or a click, and this is one
    if (this.friend?.crew) { this.friend.crew.setReady(); this._card(); } else this._lightsOut();
  }
  _lightsOut() { if (this.run === this.own && this.run.phase === 'ready') { this.ui.readyCard(null); this.run.ready(); } }

  // ---------------------------------------------------------------- a friend in the other seat
  /** Opened with a friend's link: straight to where the crew meets. */
  _invited() {
    // Saying yes to the microphone can make the page reload. Whoever was with a friend a moment ago goes straight back
    addEventListener('pagehide', () => note.write(this.mate ? { at: Date.now(), code: this.friendCode, mic: this.wantMic } : null));
    // A slow computer needs its time for that
    const was = note.read(), back = was && Date.now() - was.at < 180000 ? was : null, code = back?.code || location.hash.slice(1);
    note.write(null);
    // The game was open already, and the link is pasted into this very tab: only the end of the address changes, and nothing is loaded
    addEventListener('hashchange', () => { if (/^#[A-Z0-9]{5}$/i.test(location.hash) && this.state === 'menu') this._follow(location.hash.slice(1)); });
    if (!back && !/^([A-Z0-9]{5}|friend)$/i.test(code)) return;
    // Links are tapped on a phone first. Without a keyboard they would only take the seat away from themselves
    if (!back && matchMedia('(hover: none) and (pointer: coarse)').matches) return;
    this.wantMic = !!back?.mic;
    this._follow(code);
  }
  /** @param {string} code a friend's, or none */
  _follow(code) {
    this.settings.set(/** @type {any} */ ({ mate: 'friend' }));
    this.ui.show(/** @type {any} */ ('friend'));
    this._friendPage({ action: 'open', code: code.length === 5 ? code.toUpperCase() : undefined });
  }

  /** Something was pressed on the FRIEND page. @param {{ action?: string, code?: string, stage?: string }} what */
  _friendPage({ action, code, stage }) {
    this.audio.unlock();
    const { mate } = this;
    if (action === 'open' || action === 'join') this.friendCode = code;
    if (action === 'open') { this._leaveFriend(); this._seek(code); } else if (action === 'close') this._leaveFriend();
    else if (action === 'join' && code) mate?.join(code);
    else if (action === 'stage') mate?.suggest(stage);
    else if (action === 'swap') mate?.crew?.swap();
    else if (action === 'go') mate?.crew?.start();
    else if (action === 'voice' && mate?.voice) { this.wantMic = mate.voice.state !== 'on'; if (this.wantMic) mate.voice.start(); else mate.voice.stop(); }
  }

  async _seek(code) {
    const page = (view) => /** @type {any} */ (this.ui).friend?.(view);
    page({ stage: 'connecting' });
    let kit;
    try { kit = await import('./together.js'); } catch (e) { console.warn('no two-player parts', e); page({ stage: 'failed', why: 'unavailable' }); return; }
    if (this.mate) return;                                  // pressed twice
    const mate = (this.mate = new kit.Together({ audio: this.audio, stage: this.stage, seat: this.set.role, options: () => this._options(), view: (v) => { if (this.mate === mate) page(v); } }));
    mate.on('seats', (seat) => { this.settings.set({ role: seat }); if (this.wantMic && mate.voice?.state === 'off') mate.voice.start(); });
    mate.on('start', (order) => this._depart(order));
    mate.on('go', () => this._lightsOut());
    mate.on('mate', () => { if (this.friend === mate) { this._mateLine(); if (this.state === 'drive') this._card(); } });
    mate.on('pause', (by) => this.pause(by));
    mate.on('resume', () => this.resume());
    mate.on('lobby', () => { this.order = null; if (this.state !== 'boot') this._lobby(); });
    mate.on('shout', (u, aloud) => { if (this.friend !== mate || this.role !== 'driver') return; if (aloud) this.audio.speak(u); this.ui.subtitle('nav', u.text, u.heat, u.duration + 0.8); });
    mate.on('gone', () => this._takeOver());
    mate.open(code);
  }
  /** What is the matter with the friend right now, if anything. They may still be building the road when we are there. */
  _mateLine() { const m = this.friend?.crew?.mate; /** @type {any} */ (this.ui).mate?.(m && (m.weak || m.away || m.busy) ? { weak: m.weak, away: m.away, busy: m.busy } : null); }
  _lobby() { this._standDown(); this.ui.show(/** @type {any} */ ('friend')); this.mate?.again(); }

  /**
   * A run for two, maybe somewhere else: then both computers build that place first, each at its own speed. Nobody drives off
   * without the other, because it takes two to press R. While we build, everything may change: the last order counts.
   * @param {{ fresh: boolean, options: import('./types').RunOptions }} order
   */
  async _depart(order) {
    this.order = order;
    if (this.state === 'boot') return;                      // on the way already. Whoever is driving there looks again on arrival
    const from = this.stage;
    for (let to = order.options.stage; to && to !== this.stage.id && stageOf(to).id === to; to = this.order?.options.stage) { await this._travel(to); this.mate?.arrive(this.stage); }
    const last = this.order;
    this.order = null;
    // somewhere new both have to press R first, or whoever has the faster computer would be gone
    if (last && this.mate?.crew) this.startRun(last.fresh || this.stage !== from, last); else this._lobby();
  }
  _leaveFriend() { const { mate } = this; this.mate = null; mate?.close(); /** @type {any} */ (this.ui).mate?.(null); }

  /** The friend is gone in the middle of a run. The AI climbs into the empty seat and the car keeps rolling. */
  _takeOver() {
    const { friend } = this;
    this.order = null;
    if (!friend) return;                                    // still on the FRIEND page, which says so itself
    if (this.state === 'boot') { this.friend = null; this._leaveFriend(); return; }      // _depart() brings us home, on the road that is being built
    this.friend = null;
    if (this.role === 'navigator') this.own = this.run = friend.mirror.release();
    this._leaveFriend();
    this.aiNav.reset(this.run); this.aiDrv.reset(this.run);
    this.left = 0; this._snap();
    if (this.state === 'drive') this._card();
  }

  /** Is there a result on the screen, or on its way there? Nothing to pause, and a pause would take it away. */
  get _over() { return this.run.phase === 'wrecked' || this.run.phase === 'finished'; }
  _askPause() { if (this.state !== 'drive' || this._over) return; if (this.friend?.crew) this.friend.crew.pause(); else this.pause(); }
  _askResume() { if (this.friend?.crew) this.friend.crew.resume(); else this.resume(); }
  /** @param {'me' | 'mate'} [by] */
  pause(by = 'me') {
    if (this.state !== 'drive') return;
    this.robot.stop();
    this.state = 'paused';
    this.input.release();
    this.audio.setPaused(true);
    this.ui.show('paused', { role: this.role, by, together: !!this.friend });
  }
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'drive';
    this.audio.setPaused(false);
    this.ui.show('drive');
    this._card();
    if (this._over && !this.resultAt) this._result(); else this.input.capture();
  }

  // ---------------------------------------------------------------- calls from the human navigator
  _call(call, line) {
    if (this.state !== 'drive' || this.role !== 'navigator') return;
    const { friend } = this;
    if (!friend) this.aiDrv.hear(call, this.run);
    // Shouted into the microphone: your friend hears you, if the voice line is open. If not, the recorded voice says it over there
    else if (!line) friend.shout(pick(CallKeys.line(call, dirtAhead(this.run)), this.rng), friend.voice?.state !== 'on');
    // Tapping goes soft, left, HARD, U-turn. He reacts to every tap at once, but your voice waits a blink to see
    // where you are heading, so you do not hear yourself stammer through all four.
    if (line) { this.shout = line; this.shoutAt = this.clock + (call.kind === 'turn' && !call.hairpin ? 0.16 : 0); }
    this.ui.subtitle('you', CallKeys.text(call, dirtAhead(this.run)), call.hairpin ? 1 : (call.strength - 1) / 2, 1.2);
  }
  _heard(call) {
    // Without headphones the microphone also hears the driver. His own "Left or right?" must not steer him.
    const s = { straight: 'S', go: 'G', brake: 'B', mud: 'M', jump: 'J' }[call.kind] || (call.dir > 0 ? 'L' : 'R');
    if (this.clock < this.echo.until && this.echo.words.includes(s)) return;
    this._call(call, null);
  }

  // ---------------------------------------------------------------- frame
  _snap() {
    vcopy(this.prev.pos, this.run.car.pos); qcopy(this.prev.quat, this.run.car.quat);
    vcopy(this.pose.pos, this.run.car.pos); qcopy(this.pose.quat, this.run.car.quat);
  }

  frame(now) {
    const cap = this.set.fpsCap;
    // by appointment, not by the time since the last one: 60 on a 144 Hz screen is every second or third picture
    if (cap) { if (this.due > now + 100) this.due = now; if (now < this.due - 1) return; this.due = Math.max(this.due + 1000 / cap, now); }
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    // The simulation advances by this clock, so whatever is sent to a friend has to be stamped with it as well. The time at
    // which this code happens to run can be 30 ms later on a busy computer, and that is half a metre of road.
    this.now = now;
    this.clock += dt;
    const inp = this.input.read(dt);
    if (this.state === 'boot') return;
    if (this.state === 'drive') this._drive(dt, inp);
    else if (this.state === 'paused' && inp.escape) this._askResume();
    this.mate?.frame(this.now, this.set.volVoice);

    const v = this.view;
    v.time = this.clock;
    v.radioLevel = this.audio.musicLevel(); v.radioTitle = this.audio.musicTitle();
    this.audio.update(this.state === 'drive' ? dt : 0, this.state === 'drive' ? this.run : null, v);
    this.renderer.adapt(dt, cap);
    if (this.set.quality === 'auto') this._tune();
    // Building another picture takes seconds in which this page neither moves nor answers. Never with a friend on the line
    const wanted = this._level(), idle = this.state === 'menu' || (this.state === 'paused' && this.set.quality !== 'auto');
    if (idle && !this.mate && this.ui.screen !== 'settings' && this.ui.screen !== 'stages' && this.renderer.quality.level !== wanted) { this._rebuild(wanted); return; }
    this.renderer.render(this.state === 'paused' ? 0 : dt, this.run, v, this.pose, { outside: this.state === 'menu', t: this.clock, headMotion: this.set.headMotion });
  }

  _drive(dt, inp) {
    const { run, role, renderer } = this;
    const crew = this.friend?.crew;
    if (inp.escape) { if (run.phase === 'wrecked' || run.phase === 'finished') { if (crew) crew.lobby(); else this.toMenu(); } else this._askPause(); return; }
    if (inp.restart) { if (run.phase === 'ready' && !this.autoReady) this._ready(); else if (run.phase !== 'ready' && run.phase !== 'countdown') { if (crew) this._again(); else this.restart(); return; } }
    if (this.autoReady > 0) { this.autoReady -= dt; if (this.autoReady <= 0) { this.autoReady = 0; this._lightsOut(); } }

    const head = renderer.head;
    head.look(inp.look.dx, inp.look.dy);
    const view = this.view;
    view.lookYaw = head.facing; view.lookPitch = head.pitch;

    const human = role === 'driver' ? null : this.hands.read(inp, run, head, dt);
    if (role === 'navigator') {
      for (const k of inp.calls) { const c = this.keys.tap(k, this.clock); this._call(c, pick(CallKeys.line(c, dirtAhead(this.run)), this.rng)); }
    }

    if (run === this.own) this._simulate(dt, inp, human); else this._ride(dt, human);

    if (this.shout && this.clock >= this.shoutAt) { this.audio.shout(this.shout); this.friend?.shout(this.shout, true); this.shout = null; }
    this._poses(inp, dt);
    this._prompts(inp, dt);
    if (this.resultAt && this.clock >= this.resultAt) this._result();
  }

  /** This computer runs the car. The other seat belongs to the AI or to a friend. */
  _simulate(dt, inp, human) {
    const { run, role, friend, demo } = this;
    this.left = Math.min(this.left + dt, 0.12);
    while (this.left >= TICK) {
      this.left -= TICK;
      vcopy(this.prev.pos, run.car.pos); qcopy(this.prev.quat, run.car.quat);
      let drv = inp.driver, nav = NO_HANDS;
      if (friend) nav = friend.hands();
      else if (role === 'driver' || demo) { const a = this.aiNav.update(TICK, run); nav = a.input; if (a.say) this._speak(a.say); }
      if (role === 'navigator' || demo) { const a = this.aiDrv.update(TICK, run); drv = a.input; if (a.say) this._speak(a.say); }
      if (role === 'navigator' && !demo) nav = human;
      run.step(TICK, drv, nav);
      this.hands.used();
      if (role === 'navigator') this.book.watch(this.aiDrv);
      const events = run.drainEvents();
      if (events.length) { friend?.happened(events, this.now - this.left * 1000); this._events(events); }
    }
    const a = this.left / TICK;
    vlerp(this.pose.pos, this.prev.pos, run.car.pos, a); qslerp(this.pose.quat, this.prev.quat, run.car.quat, a);
    friend?.report(run, this.view, this.now - this.left * 1000);
  }

  /** The friend's computer runs the car. We say what our hands do and show what comes back, a moment behind. */
  _ride(dt, human) {
    const { run, friend } = this;
    if (!friend) return;
    friend.act(human, this.humanNavPose);
    this.hands.used();
    const events = friend.mirror.update(this.now, dt);
    if (events.length) this._events(events);
    vcopy(this.pose.pos, run.car.pos); qcopy(this.pose.quat, run.car.quat);
  }

  _speak(u) {
    if (this.demo && u.who === (this.role === 'driver' ? 'driver' : 'nav')) return;
    if (!this.audio.speak(u)) return;
    if (!this.audio.hasVoice(u.id)) this.robot.speak(u, this.set.volVoice);
    this.ui.subtitle(u.who, u.text, u.heat, u.duration + 0.5);
    if (u.who === 'driver') { this.echo.words = symbolsOf(u.text); this.echo.until = this.clock + u.duration + 0.7; this.hearing.hush(u.duration + 0.4, this.echo.words); }
  }

  _events(events) {
    const { run, ui, audio } = this;
    const { friend } = this;
    if (!friend && (this.role === 'driver' || this.demo)) this.aiNav.onEvents(events, run);
    if (!friend && (this.role === 'navigator' || this.demo)) this.aiDrv.onEvents(events, run);
    audio.onEvents(events, run);
    this.renderer.onEvents(events, run);
    for (const e of events) {
      if (e.type === 'phase' && e.phase === 'countdown') ui.readyCard(null);
      if (e.type === 'count') { ui.count(e.n); audio.ui(e.n > 0 ? 'count' : 'go'); if (e.n === 0) this.countOff = this.clock + 0.8; } else if (e.type === 'wreck') { this.resultAt = this.clock + AFTER_WRECK; audio.stopVoices(); this.robot.stop(); /* the crash gets the last word */ if (this.role === 'navigator' && !friend) this.book.crash(this.aiDrv, run); }
      else if (e.type === 'finish') {
        this.resultAt = this.clock + AFTER_FINISH;
        this.result = this.settings.record(this.stage.id, /** @type {any} */ (friend ? 'friend' : this.role), e.time);
        const beaten = this.result.isNew && this.result.previous !== null;
        audio.ui('finish');
        const who = friend ? '' : this.role === 'driver' ? 'nav' : 'drv';
        if (who === 'drv') this._speak(say(beaten ? 'drv.best' : 'drv.finish', 9, this.rng));
        else if (who && beaten) this._speak(say('nav.best', 9, this.rng));
      }
    }
  }

  _result() {
    this.resultAt = 0;
    const { run, ui, stage } = this;
    this.input.release();                  // give the mouse back: there are buttons now
    ui.prompt(null); ui.crosshair('off');
    const other = this.friend ? 'friend' : 'AI', crew = { driver: this.role === 'driver' ? 'you' : other, navigator: this.role === 'navigator' ? 'you' : other };
    const calls = this.friend ? null : this.book.score, together = !!this.friend;
    if (run.phase === 'finished') ui.show('finished', { ...this.result, role: this.role, crew, calls, together, next: nextStage(stage.id) });
    else if (run.phase === 'wrecked') ui.show('wrecked', { kind: run.wreck, word: wreckWord(run), about: { [-3]: 'sea', [-4]: 'stuck' }[run.wreckThing], distance: Math.max(0, run.best - stage.startS), total: stage.finishS - stage.startS, time: run.time, role: this.role, crew, calls, together });
  }

  /** Body language for whichever seat the human is in, so their own hands and the friend's eyes make sense. */
  _poses(inp, dt) {
    const { run, view } = this, { tablet, door, mud } = run.cabin;
    if (this.countOff && this.clock > this.countOff) { this.ui.count(null); this.countOff = 0; }
    const { friend } = this;
    if (friend) friend.driverPose.handbrakeHand = run.car.handbrake;
    view.driverPose = this.role === 'navigator' || this.demo ? (friend ? friend.driverPose : this.aiDrv.pose) : this.humanDriverPose;
    view.navPose = this.role === 'driver' || this.demo ? (friend ? friend.navPose : this.aiNav.pose) : this.humanNavPose;
    const d = this.humanDriverPose; d.lookYaw = view.lookYaw; d.lookPitch = view.lookPitch; d.handbrakeHand = run.car.handbrake; d.panic = clamp(run.offRoad / 4, 0, 1);
    const n = this.humanNavPose; n.lookYaw = view.lookYaw; n.lookPitch = view.lookPitch;
    n.task = run.cabin.knobHeld ? 'knob' : tablet.reaching ? 'reach' : door.grabbed && !tablet.held ? 'door' : tablet.held ? 'tablet' : inp.eHeld > 0.12 ? 'knob' : 'brace';
    n.brace = mud.navCover > 0.9 ? 0.2 : 0;
  }

  /** Quiet help, only when you look like you need it. */
  _prompts(inp, dt) {
    const { run, ui, hint } = this, { tablet, door, mud } = run.cabin;
    let key = '', text = '', wait = 0.9;
    if (run.phase === 'running') {
      if (this.role === 'navigator') {
        if (!door.latched && this.hands.aim) { key = 'pull'; text = 'LEFT MOUSE  hold and pull it shut'; wait = 0; } else if (mud.wipeable > 0.25) { key = tablet.held ? 'wipe1' : 'wipe2'; text = tablet.held ? 'E  hold: let go of the tablet, work the wipers' : 'E  hold: wipers'; wait = 0.4; } else if (!tablet.held && !tablet.lost && !tablet.reaching && !(inp.eHeld > 0)) { key = 'grab'; text = 'E  grab the tablet'; wait = 0.35; } else if (!door.latched) { key = 'door'; text = "Your door's open. Look right"; } else if (Math.abs(run.car.speed) < 0.7 && run.time > 3) { key = 'stuck'; text = 'R  restart'; wait = 5; }
        ui.crosshair(this.hands.onDoor || (this.hands.aim && !door.latched) ? 'grab' : !door.latched ? 'dot' : 'off');
      } else if (Math.abs(run.car.speed) < 0.7 && run.time > 3) { key = 'stuck'; text = 'S  reverse  R  restart'; wait = 2.2; }
    }
    // after Esc the browser will not hand the mouse back until you click
    if (!key && !this._over && this.input.pointer === 'free' && !this.input.lockRefused) { key = 'click'; text = 'CLICK  look around'; wait = 1.5; }
    if (key !== hint.key) { hint.key = key; hint.t = 0; } else hint.t += dt;
    ui.prompt(key && hint.t >= wait ? text : null);
  }
}

/** Not everything that stops a car is a tree. @param {import('./types').Run} run @returns {string | undefined} */
function wreckWord({ wreck, wreckThing: thing, stage: { place } }) {
  if (wreck === 'fall' && thing === -3) return place.wrecked?.[-3] || 'SPLASH.';
  if (wreck === 'lost' && thing === -4) return 'STUCK.';
  if (wreck !== 'tree') return undefined;
  // 255 is what the organisers have put up: the arch over the start, and the one over the finish
  return place.wrecked?.[thing] || (thing === 255 ? 'GATECRASHED.' : thing === -1 || place.rocks?.includes(thing) ? "ROCK'D." : undefined);
}

/** @param {string} id @returns {string | null} the one after it in the menu, round and round */
function nextStage(id) {
  const i = STAGES.findIndex((s) => s.id === id);
  return i < 0 || STAGES.length < 2 ? null : STAGES[(i + 1) % STAGES.length].id;
}

/** What the menu says about every stage. */
let drawn = null;
const outlines = () => (drawn ??= STAGES.map(outline));

/** A note to ourselves that survives a reload of this tab, where the browser lets us keep one. */
const note = {
  read() { try { return JSON.parse(sessionStorage.getItem('other-left:friend') || 'null'); } catch { return null; } },
  write(x) { try { if (x) sessionStorage.setItem('other-left:friend', JSON.stringify(x)); else sessionStorage.removeItem('other-left:friend'); } catch { /* then not */ } },
};

function guessQuality() {
  const cores = navigator.hardwareConcurrency || 4;
  const small = Math.min(innerWidth, innerHeight) < 500;
  if (small || cores <= 4) return 'low';
  return 'medium';
}
