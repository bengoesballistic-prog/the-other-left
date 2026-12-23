// The microphone. Two listeners share it: a small one that runs on this computer (ear.js: quick, works offline and
// where the browser has no recogniser) and the browser's own (speech.js: slower, knows more English).
// Either one is enough. Together they are quick and right. merge.js decides which of their calls are news.
//
//   const hearing = createHearing({ onCall: (call, words) => {}, onState: (state, text) => {}, onLevel: (l) => {} });
//   hearing.follow(settings);          // on while the microphone setting is on and you are the navigator
//   hearing.hush(1.2, ['L', 'R']);     // the AI driver is about to say these words out loud: not you
import { CallMerger } from '../ai/merge.js';
import { createSpeech } from './speech.js';

/** @typedef {'off'|'asking'|'loading'|'listening'|'heard'|'blocked'|'unsupported'} HearState */

/** The most useful thing to tell the player when the two disagree. */
const BEST_FIRST = /** @type {HearState[]} */ (['listening', 'asking', 'loading', 'off', 'blocked', 'unsupported']);

/**
 * @param {object} options
 * @param {(call: import('../types').Call, words: string) => void} options.onCall
 * @param {(state: HearState, text?: string) => void} [options.onState]
 * @param {(level: number) => void} [options.onLevel]
 * @param {() => Promise<any>} [options.loadEar] for tests
 */
export function createHearing({ onCall, onState = () => {}, onLevel = () => {}, loadEar = () => import('./ear.js') }) {
  const merger = new CallMerger();
  const now = () => performance.now() / 1000;
  /** @type {Record<'ear' | 'browser', HearState>} */
  const states = { ear: 'off', browser: 'off' };
  let ear = null, wanted = false, told = '';
  let disarm = () => {};

  const heard = (/** @type {'ear' | 'browser'} */ from) => (call, words) => { if (merger.isNews(from, call, now())) onCall(call, words); };

  /** @param {'ear' | 'browser'} from @param {HearState} state */
  function changed(from, state, text = '') {
    states[from] = state === 'heard' ? 'listening' : state;
    if (state === 'heard') { told = 'heard'; onState('heard', text); return; }
    const best = BEST_FIRST.find((s) => states.ear === s || states.browser === s) || 'off';
    if (best === told && best !== 'blocked') return;
    told = best;
    onState(best, best === state ? text : '');
  }

  const browser = createSpeech({ onCall: heard('browser'), onState: (s, text) => changed('browser', s, text) });

  async function startEar() {
    if (!ear) {
      changed('ear', 'loading');
      try {
        const { createEar } = await loadEar();
        ear ||= createEar({ onCall: heard('ear'), onState: (s, text) => changed('ear', s, text), onLevel });
      } catch (e) {
        console.warn('playing without the on-device recogniser', e);
        changed('ear', 'unsupported');
        return;
      }
    }
    if (wanted) ear.start();
  }

  const api = {
    get state() { return told || 'off'; },
    /** From a click or key press. Safe to call again and again. */
    start() {
      disarm();
      if (wanted) return;
      wanted = true;
      merger.reset();
      browser.start();
      startEar();
    },
    stop() {
      disarm();
      wanted = false;
      browser.stop();
      ear?.stop();
      states.ear = states.browser = 'off';
      told = '';
      onLevel(0);
      onState('off');
    },
    /** Someone else is about to say these call words out loud. @param {number} seconds @param {string[]} words symbols, see calls.js */
    hush(seconds, words) { ear?.hush?.(now() + seconds, words); },
    /** Start with the player's next click or key press: browsers do not open microphones by themselves. */
    arm() {
      disarm();
      const go = (e) => { if (e.isTrusted !== false && e.code !== 'Escape') api.start(); };
      disarm = () => { window.removeEventListener('click', go, true); window.removeEventListener('keydown', go, true); disarm = () => {}; };
      window.addEventListener('click', go, true);
      window.addEventListener('keydown', go, true);
    },
    /** @param {import('./settings.js').SettingsStore} settings */
    follow(settings) {
      const should = (v) => v.mic && v.role === 'navigator';
      settings.onChange((values, changes) => {
        if (!('mic' in changes || 'role' in changes)) return;
        if (should(values)) api.start(); else api.stop();
      });
      if (should(settings.values)) api.arm();
    },
  };
  return api;
}
