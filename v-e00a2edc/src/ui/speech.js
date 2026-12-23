// Shouting at the driver: wraps the browser's speech recognition and turns what it hears into Calls.
//
//   const speech = createSpeech({ onCall: (call, words) => {}, onState: (state, text) => ui.mic(state, text) });
//   speech.follow(settings);   // on and off with the microphone setting, for the navigator only
//
// Three things about recognisers that shaped this file:
//  - They keep re-sending longer and longer guesses for the same phrase, so a call goes out on the first guess
//    that contains it. Waiting for the final version would cost a second, which is a tree.
//  - They stop by themselves after a pause or a minute. That is normal and we start again. Real errors
//    (no permission, no microphone, no service) are final: we say so once and the keys keep working.
//  - In the hosted version the first start() makes the page ask for the microphone and then RELOAD, and the
//    recogniser that asked ends with 'not-allowed'. So an error never touches the saved setting, and after a
//    reload we listen again from the next click.
import { CallListener, normalise, symbolsOf } from '../ai/calls.js';

/** @typedef {import('../types').Call} Call */
/** @typedef {'off' | 'asking' | 'listening' | 'heard' | 'blocked' | 'unsupported'} MicState */

/** Why it will not work, in words for the player. Anything not listed here is worth another try. */
const FATAL = {
  'not-allowed': 'The browser said no.',
  'service-not-allowed': 'The browser said no.',
  'audio-capture': 'No microphone found.',
  network: 'No answer from the speech service.',
  'language-not-supported': 'It does not speak English.',
};
/** A recogniser that keeps quitting straight away is not going to change its mind. */
const MAX_QUICK_EXITS = 4;
const HEARD_FOR = 900; // ms before 'heard' turns back into 'listening'
const BAD_NEWS_AFTER = 800; // ms. If the page is about to reload with permission, "the browser said no" was never true.

/** The text without its first `n` call words: those were acted on already. */
function skipCalls(text, n) {
  if (n <= 0) return text;
  const words = normalise(text).trim().split(/\s+/);
  let i = 0;
  while (i < words.length && n > 0) n -= symbolsOf(words[i++]).length;
  return words.slice(i).join(' ');
}

/**
 * @param {object} options
 * @param {(call: Call, words: string) => void} options.onCall  straight away, for every call heard
 * @param {(state: MicState, text?: string) => void} [options.onState]
 * @param {() => number} [options.now]  clock for Call.t, in seconds
 * @param {any} [options.Recognition]   for tests
 */
export function createSpeech({
  onCall, onState = () => {}, now = () => performance.now() / 1000,
  Recognition = /** @type {any} */ (globalThis).SpeechRecognition || /** @type {any} */ (globalThis).webkitSpeechRecognition,
}) {
  const listener = new CallListener();
  /** @type {MicState} */
  let state = 'off';
  let wanted = false;      // the player wants the microphone on
  let hopeless = false;    // it has been refused, do not ask again until it is switched off and on
  let recogniser = null;
  let quickExits = 0;
  let retry = 0, calm = 0; // timers
  let disarm = () => {};

  // One phrase = everything from the first unfinished result to the end of the list.
  let phrase = 0;          // id of the open phrase, never reused
  let open = 0;            // index of its first result
  let acted = 0;           // how many call words of it we have acted on
  let skip = 0;            // how many at its start were acted on as part of the phrase before

  const setState = (next, text = '') => { state = next; onState(next, text); };

  function hear(text) {
    const count = symbolsOf(text).length;
    const calls = listener.hear(skipCalls(text, skip), phrase, now());
    acted = Math.max(acted, count);
    for (const call of calls) onCall(call, text.trim());
  }

  function onResult(event) {
    const results = event.results;
    const join = (from, to) => { let s = ''; for (let i = from; i < to; i++) s += ' ' + results[i][0].transcript; return s; };
    let end = open;
    while (end < results.length && results[end].isFinal) end++;
    if (end > open) {
      const text = join(open, end);
      hear(text);
      // the recogniser may close the phrase early and leave its last words, already acted on, in the next one
      const left = symbolsOf(join(end, results.length)).length;
      skip = Math.min(left, Math.max(0, acted - symbolsOf(text).length));
      acted = 0;
      phrase++;
      open = end;
    }
    if (open < results.length) hear(join(open, results.length));

    const words = join(Math.max(0, results.length - 2), results.length).trim().split(/\s+/).slice(-5).join(' ');
    if (!words) return;
    quickExits = 0;
    setState('heard', words);
    clearTimeout(calm);
    calm = setTimeout(() => { if (state === 'heard') setState('listening'); }, HEARD_FOR);
  }

  function giveUp(text) {
    wanted = false;
    hopeless = true;
    clearTimeout(retry);
    clearTimeout(calm);
    retry = setTimeout(() => setState('blocked', text), state === 'asking' ? BAD_NEWS_AFTER : 0);
  }

  function begin() {
    if (!wanted || recogniser) return;
    const r = new Recognition();
    r.continuous = true;
    r.interimResults = true;
    r.lang = 'en-US';
    const born = now();
    phrase++;
    open = acted = skip = 0;
    r.onstart = () => { if (recogniser === r && state !== 'heard') setState('listening'); };
    r.onresult = (e) => { if (recogniser === r) onResult(e); };
    r.onerror = (e) => { if (recogniser === r && FATAL[e.error]) giveUp(FATAL[e.error]); };
    r.onend = () => {
      if (recogniser !== r) return;
      recogniser = null;
      if (!wanted) return;
      quickExits = now() - born < 1.5 ? quickExits + 1 : 0;
      if (quickExits >= MAX_QUICK_EXITS) giveUp('It keeps hanging up.');
      else retry = setTimeout(begin, 120 * 2 ** quickExits);
    };
    recogniser = r;
    try {
      r.start();
    } catch {
      recogniser = null;
      giveUp('The browser said no.');
    }
  }

  const api = {
    /** @returns {MicState} */
    get state() { return state; },

    /** Call it from a click or a key press, as often as you like. After a refusal it does nothing until stop(), so nobody gets asked twice. */
    start() {
      disarm();
      if (!Recognition) { if (state !== 'unsupported') setState('unsupported'); return; }
      if (wanted || hopeless) return;
      wanted = true;
      quickExits = 0;
      listener.reset();
      setState('asking');
      begin();
    },

    stop() {
      disarm();
      clearTimeout(retry);
      clearTimeout(calm);
      wanted = hopeless = false;
      const r = recogniser;
      recogniser = null;
      try { r?.abort(); } catch { /* it had stopped already */ }
      if (state !== 'off') setState('off');
    },

    /** Start on the player's next click or key press, anywhere. */
    arm() {
      disarm();
      if (!Recognition) { if (state !== 'unsupported') setState('unsupported'); return; }
      const go = (e) => { if (e.isTrusted !== false && e.code !== 'Escape') api.start(); };
      disarm = () => {
        window.removeEventListener('click', go, true);
        window.removeEventListener('keydown', go, true);
        disarm = () => {};
      };
      window.addEventListener('click', go, true);
      window.addEventListener('keydown', go, true);
    },

    /** Keep up with the settings: listen while the microphone is on and the player is the one doing the shouting. @param {import('./settings.js').SettingsStore} settings */
    follow(settings) {
      const should = (v) => v.mic && v.role === 'navigator';
      settings.onChange((values, changed) => {
        if (!('mic' in changed || 'role' in changed)) return;
        if (should(values)) api.start(); else api.stop();
      });
      if (should(settings.values)) api.arm();
    },
  };
  return api;
}
