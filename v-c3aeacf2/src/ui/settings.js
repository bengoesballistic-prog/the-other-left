// The player's settings and best times. Everything that is saved goes through here.
//
//   const settings = createSettings();
//   settings.values.role                      // always complete and valid, never mutated in place
//   settings.set({ role: 'navigator' });      // checks, saves at once, then tells the listeners
//   settings.onChange((values, changed) => {});

import { STAGES } from '../core/stages/index.js';

/** @typedef {import('../types').Settings} Settings */
/** @typedef {import('../types').Role} Role */
/** @typedef {ReturnType<typeof createSettings>} SettingsStore */

const KEY = 'other-left';
/** Goes up when the balance of the sound changes: a saved music or voice slider then no longer means what it meant. */
const MIX = 2;
/** Goes up when the view out of the car changes. Saves from before hold the field of view everybody had, whether they had chosen it or not. */
const VIEW = 2, OLD_FOV = 64;

/** @type {Readonly<Settings>} */
export const DEFAULTS = Object.freeze({
  stage: STAGES[0].id,
  role: 'driver',
  skill: 'mate',
  mate: 'ai',
  volGame: 0.8,
  volMusic: 0.5,
  volVoice: 1,
  volMenu: 0.6,
  mud: true,
  door: true,
  tabletTheme: 'dark',
  quality: 'auto',
  fpsCap: 0,
  sensitivity: 1,
  invertY: false,
  fov: 74,
  headMotion: 0.7,
  blur: true,
  helmet: true,
  subtitles: true,
  mic: true, // only ever used in the navigator's seat, and the browser asks first
});

/** Allowed values. A list means one of these, a pair with `step` means a range. */
export const CHOICES = Object.freeze({
  stage: STAGES.map((s) => s.id),
  role: ['driver', 'navigator'],
  skill: ['rookie', 'mate', 'works'],
  mate: ['ai', 'friend'],
  tabletTheme: ['dark', 'light'],
  quality: ['auto', 'low', 'medium', 'high'],
  fpsCap: [0, 30, 60, 120],
});
export const RANGES = Object.freeze({
  volGame: [0, 1, 0.1],
  volMusic: [0, 1, 0.1],
  volVoice: [0, 1, 0.1],
  volMenu: [0, 1, 0.1],
  sensitivity: [0.2, 3, 0.1],
  fov: [50, 80, 1],
  headMotion: [0, 1, 0.1],
});

/** A complete, valid Settings from anything at all: old saves, hand-edited saves, null. @returns {Settings} */
export function clean(raw, base = DEFAULTS) {
  const out = /** @type {any} */ ({ ...base });
  if (!raw || typeof raw !== 'object') return out;
  for (const key of Object.keys(DEFAULTS)) {
    const v = raw[key];
    if (key in CHOICES) {
      if (CHOICES[key].includes(v)) out[key] = v;
    } else if (key in RANGES) {
      const [lo, hi, step] = RANGES[key];
      // snapped to the slider's steps, without 0.30000000000000004
      if (Number.isFinite(v)) out[key] = Number((Math.round(Math.min(hi, Math.max(lo, v)) / step) * step).toFixed(3));
    } else if (typeof v === 'boolean') out[key] = v;
  }
  return out;
}

/**
 * localStorage throws in some sandboxed frames. The page's own history entry survives a reload there, which is
 * all the microphone needs (see speech.js).
 */
function openStorage() {
  try {
    const s = globalThis.localStorage;
    s.setItem(KEY + ':test', '1');
    s.removeItem(KEY + ':test');
    return { read: () => s.getItem(KEY), write: (text) => s.setItem(KEY, text) };
  } catch {
    return {
      read: () => globalThis.history?.state?.[KEY] ?? null,
      write: (text) => globalThis.history?.replaceState({ ...globalThis.history.state, [KEY]: text }, ''),
    };
  }
}

/** @param {{ read(): string | null, write(text: string): void }} [storage] */
export function createSettings(storage = openStorage()) {
  let saved = {};
  try { saved = JSON.parse(storage.read() || '{}') || {}; } catch { /* unreadable save: start fresh */ }

  const base = { ...DEFAULTS };
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { base.headMotion = 0.2; base.blur = false; }

  const old = { ...saved.settings };
  if (saved.mix !== MIX) { delete old.volMusic; delete old.volVoice; }
  if (saved.view !== VIEW && old.fov === OLD_FOV) delete old.fov;          // never touched. Whoever has moved the slider keeps what they chose
  /** @type {Readonly<Settings>} */
  let values = Object.freeze(clean(old, base));
  /** what AUTO graphics settled on, by place, once this computer has shown what it can do there: a cornfield asks more of it than a desert @type {Record<string, 'low' | 'medium' | 'high'>} */
  const auto = {};
  // an old save knew one level for everything, and everything was forest
  for (const [place, level] of Object.entries(typeof saved.auto === 'string' ? { forest: saved.auto } : saved.auto || {})) if (['low', 'medium', 'high'].includes(level)) auto[place] = level;
  /** @type {Record<string, number>} best times in seconds, by "stage/role" */
  const best = {};
  for (const [k, t] of Object.entries(saved.best || {})) if (Number.isFinite(t) && /** @type {number} */ (t) > 0) best[k] = /** @type {number} */ (t);

  /** @type {Set<(values: Readonly<Settings>, changed: Partial<Settings>) => void>} */
  const listeners = new Set();
  const save = () => {
    try { storage.write(JSON.stringify({ settings: values, best, auto, mix: MIX, view: VIEW })); } catch { /* full or forbidden: play on without */ }
  };

  return {
    /** Current settings. A new frozen object after every change. */
    get values() { return values; },

    /** Bad values are ignored. Saved before anyone is told, because turning the microphone on can reload the page. @param {Partial<Settings>} patch */
    set(patch) {
      const next = clean({ ...values, ...patch }, values);
      /** @type {Partial<Settings>} */
      const changed = {};
      for (const k of Object.keys(next)) if (next[k] !== values[k]) changed[k] = next[k];
      if (!Object.keys(changed).length) return;
      values = Object.freeze(next);
      save();
      for (const fn of [...listeners]) fn(values, changed);
    },

    /** @param {(values: Readonly<Settings>, changed: Partial<Settings>) => void} fn @returns {() => void} call it to stop listening */
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** The graphics level AUTO means on this computer, or null while nobody knows. @param {string} place Place.id */
    autoIn(place) { return auto[place] ?? null; },
    /** @param {'low' | 'medium' | 'high'} level @param {string} place */
    learn(level, place) { if (level !== auto[place]) { auto[place] = level; save(); } },

    /** Everything back to factory, except who you are, who sits next to you and your best times. */
    reset() { this.set({ ...base, stage: values.stage, role: values.role, skill: values.skill, mate: values.mate }); },

    /** Best time in seconds, or null. Together with a friend counts as a seat of its own. @param {string} stageId @param {Role | 'friend'} role */
    best(stageId, role) { return best[`${stageId}/${role}`] ?? null; },

    /** A finished run. Keeps the time if it is the best one. @param {string} stageId @param {Role | 'friend'} role @param {number} time seconds */
    record(stageId, role, time) {
      const key = `${stageId}/${role}`, previous = best[key] ?? null;
      const isNew = Number.isFinite(time) && time > 0 && (previous === null || time < previous);
      if (isNew) { best[key] = time; save(); }
      return { time, best: isNew ? time : previous, previous, isNew };
    },
  };
}
