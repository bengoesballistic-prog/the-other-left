// The sound engine: one object the game talks to (AudioSystem in types.d.ts).
//
//   const audio = createAudio();
//   await audio.load(p => bar(p));      // any time, no click needed
//   button.onclick = () => audio.unlock();
//   audio.music('menu');
//   each frame:  audio.onEvents(run.drainEvents(), run);  audio.update(dt, run, view);
//
// Nothing here ever throws because a file is missing or the browser keeps sound off: the game just gets quieter.
import { Rng } from '../core/math.js';
import { loadBank, loadPlace, RATE } from './bank.js';
import { EngineSound } from './engine.js';
import { Friend } from './friend.js';
import { Hits } from './hits.js';
import { BALANCED, Mixer } from './mixer.js';
import { RECIPES } from './places/index.js';
import { Radio } from './radio.js';
import { RoadSound } from './road.js';
import { sit } from './seat.js';
import { audible, Voices } from './voices.js';

const HOME = new URL('../../assets/audio/', import.meta.url);

/**
 * @param {{ context?: BaseAudioContext, clock?: () => number, out?: AudioNode, base?: URL, seed?: number }} [options]
 *   for tests: an OfflineAudioContext, its clock, and where to send the mix
 * @returns {import('../types').AudioSystem & { hasVoice(id: string): boolean, mixer: Mixer | null, bankReady: boolean, friend: Friend, parts: { engine: EngineSound | null, road: RoadSound | null, hits: Hits | null, voices: Voices, radio: Radio } }}
 *   the extras: is there a recorded clip for a line; the seat of a friend on another computer; and for the sound bench the desk, whether the effects were found,
 *   and the players themselves
 */
export function createAudio(options = {}) {
  const clock = options.clock || (() => performance.now() / 1000);
  const base = options.base || HOME;
  const rng = new Rng(options.seed ?? (Date.now() & 0xffffff));
  const voices = new Voices(clock, rng), radio = new Radio(clock), friend = new Friend();
  /** @type {BaseAudioContext | null} */
  let ctx = options.context || null;
  /** @type {import('./bank.js').Bank | null} */
  let bank = null;
  /** @type {Mixer | null} */
  let mixer = null;
  /** @type {Hits | null} */ let hits = null;
  /** @type {EngineSound | null} */ let engine = null;
  /** @type {RoadSound | null} */ let road = null;
  /** @type {Promise<void> | null} */
  let loading = null;
  let loaded = false, paused = false, volumes = { ...BALANCED };
  /** @type {import('../types').Run | null} */
  let lastRun = null;
  /** when unlock() was last called: sounds asked for in the same click may wait for the browser to open up */
  let asked = -9;
  /** the map we are on, and its own sounds once they have arrived */
  let where = 'forest', extra = /** @type {import('./bank.js').Extra | null} */ (null);
  let lastPhase = '', role = /** @type {import('../types').Role} */ ('driver');

  /** Build the graph once there is both something to play and something to play it with. */
  function build() {
    if (mixer || !ctx || !loaded) return;
    mixer = new Mixer(ctx, bank, options.out);
    mixer.setVolumes(volumes);
    mixer.setRole(role);
    if (bank) {
      hits = new Hits(ctx, mixer, bank, rng, () => audible(ctx) || clock() - asked < 1);
      engine = new EngineSound(ctx, mixer, bank, hits, rng);
      road = new RoadSound(ctx, mixer, bank, hits, rng);
      hits.engine = engine; hits.road = road;
      wear();
    }
    voices.attach(ctx, mixer);
    radio.attach(ctx, mixer);
    friend.attach(ctx, mixer);
    if (paused) mixer.setPaused(true);
    api.mixer = mixer;
    Object.assign(api.parts, { engine, road, hits });
  }

  /** Sound like the map we are on, or like the forest as long as its own sounds are not here. */
  function wear() {
    if (!road || !hits) return;
    const recipe = extra ? RECIPES[where] : null;
    hits.wear(extra, recipe); road.wear(extra, recipe);
  }

  async function fetchPlace() {
    const id = where;
    if (!bank || extra || id === 'forest') return;                         // without a bank: load() comes back to this
    const found = await loadPlace(new URL('sfx/', base), bank.info, id);
    if (where !== id || !found) return;                                    // somebody has changed their mind meanwhile
    extra = found;
    wear();
  }

  const api = {
    mixer, bankReady: false, friend, parts: { engine, road, hits, voices, radio },

    async unlock() {
      asked = clock();
      if (!ctx) {
        const Ctx = globalThis.AudioContext || /** @type {any} */ (globalThis).webkitAudioContext;
        if (!Ctx) return;
        try { ctx = new Ctx({ latencyHint: 'interactive', sampleRate: RATE }); } catch {
          try { ctx = new Ctx(); } catch { return; }
        }
        // phones and some laptops take the sound away (calls, sleep); ask for it back when we can
        ctx.onstatechange = () => { if (/** @type {string} */ (ctx.state) === 'interrupted') /** @type {AudioContext} */ (ctx).resume().catch(() => {}); };
        build();
      }
      if (ctx.state === 'suspended' && 'resume' in ctx) {
        // the promise stays open until the browser is satisfied, so never make the caller wait for it
        const resumed = /** @type {AudioContext} */ (ctx).resume().catch(() => {});
        await Promise.race([resumed, new Promise((r) => setTimeout(r, 400))]);
      }
    },

    load(onProgress) {
      if (loading) return loading;
      let done = 0;
      const part = (weight) => (share) => { done += share * weight; onProgress?.(Math.min(1, done)); };
      loading = Promise.all([
        loadBank(new URL('sfx/', base), part(0.45)).then((b) => { bank = b; }),
        voices.load(new URL('voices/', base), part(0.35)),
        radio.load(base, part(0.2)),
      ]).then(() => {
        loaded = true;
        api.bankReady = !!bank;
        build();
        fetchPlace();
        onProgress?.(1);
      });
      return loading;
    },

    /** Resolves when it sounds like that place, or when it is clear that it does not yet. */
    setPlace(place) {
      const id = RECIPES[place?.id] ? place.id : 'forest';
      if (id !== where) { where = id; extra = null; wear(); }
      return fetchPlace();
    },

    setVolumes(v) { volumes = { ...volumes, ...v }; mixer?.setVolumes(volumes); },

    speak: (u) => voices.speak(u),
    shout: (id) => voices.shout(id),
    speaking: (who) => voices.speaking(who),
    hasVoice: (id) => voices.has(id),
    stopVoices: () => voices.stop(),

    update(dt, run, view) {
      if (!mixer || !ctx) return;
      const now = ctx.currentTime;
      if (view) {
        sit(view.role, view.lookYaw);
        if (view.role !== role) { role = view.role; mixer.setRole(role); }
      }
      voices.update(now); radio.update(now);
      if (paused || !engine || !road || !hits) return;
      if (!run) {
        if (lastRun) { lastRun = null; lastPhase = ''; mixer.sleep(now); mixer.clear(); hits.clear(); road.reset(); engine.stop(0); }
        return;
      }
      mixer.heartbeat(now);
      if (run !== lastRun || run.phase !== lastPhase) this._phase(run);
      // Glide for about as long as a frame lasts, so slow machines get slopes instead of steps.
      const step = Math.min(0.25, Math.max(0, dt)), glide = Math.min(0.12, Math.max(0.016, step * 0.9));
      engine.update(step, road.freewheel(run), now, glide);
      road.update(step, run, now, glide);
    },

    /** @private the run moved on, or is a different run altogether */
    _phase(run) {
      const fresh = run !== lastRun, again = lastPhase !== '' && !fresh, from = lastPhase;
      lastRun = run; lastPhase = run.phase;
      if (run.phase === 'ready' && (fresh || from !== 'ready')) {
        hits.clear(); mixer.clear(); road.reset();
        engine.gear = 0;
        if (fresh || from === 'wrecked' || !engine.running) engine.start(); else engine.resume();
      } else if (fresh && run.phase !== 'wrecked') engine.resume();
      else if (run.phase === 'wrecked' && again && engine.running && run.wreck !== 'fall') engine.stop(0.4);
    },

    onEvents(events, run) {
      if (!hits || !events.length || !ctx) return;
      if (run !== lastRun || run.phase !== lastPhase) { if (mixer) this._phase(run); }
      hits.onEvents(events, run);
    },

    /** In the menu the ears have recovered, whatever happened on the road */
    music: (mode) => { if (mode === 'menu') mixer?.clear(); return radio.play(mode); },
    musicLevel: () => radio.dance(),
    musicTitle: () => radio.title(),

    ui(sound) { hits?.sting(sound); },

    setPaused(p) {
      if (p === paused) return;
      paused = p;
      mixer?.setPaused(p);
      voices.setPaused(p);
    },
  };
  return api;
}
