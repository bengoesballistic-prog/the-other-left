// What you see while driving, which is as close to nothing as possible: who is shouting what, a hint, a dot,
// and whether the microphone is awake. Plus the controls card and the 3-2-1 before the start.
import { CORNERS, DIRT, MATE_LINES, SEATS, VOICE_LINES } from './copy.js';
import { bend, h, key, micIcon } from './dom.js';
import { controlList, otherCalls } from './pages.js';

const TAGS = { nav: 'NAV', driver: 'DRIVER', you: 'YOU' };
const NEWS = 8000;       // ms for which it says that your friend is gone

/** @param {import('./pages.js').Ctx & { sign: (name: any) => HTMLCanvasElement }} ctx */
export function createHud({ settings, emit, sign, friend }) {
  const theirs = h('div', { class: 'slot' }), yours = h('div', { class: 'slot' });
  const prompt = h('p', { class: 'prompt', hidden: true });
  const cross = h('i', { class: 'cross', 'aria-hidden': 'true' });
  const micWords = h('span'), micLevel = h('i', { class: 'level', 'aria-hidden': 'true' }, h('b'));
  const mic = h('div', { class: 'mic', hidden: true, role: 'status' }, micIcon(), micLevel, micWords);
  // the same thing again on the card before the start, where there is time to try it
  const checkWords = h('span', { role: 'status' }), checkLevel = h('i', { class: 'level', 'aria-hidden': 'true' }, h('b'));
  // a click, or T: by now the mouse usually belongs to the car
  const micButton = h('button', { type: 'button', class: 'line', tabindex: -1, onclick: () => { if (talks()) emit('friend', { action: 'voice' }); else settings.set({ mic: true }); } });
  const offer = (/** @type {string} */ words) => { micButton.hidden = !words; micButton.replaceChildren(key('T'), words); };
  const check = h('div', { class: 'check' }, micIcon(), checkLevel, checkWords, micButton);
  let micState = 'off', heardText = '';
  /** Who has pressed R, when there are two of you. @type {{ me: boolean, mate: boolean } | null} */
  let both = null;
  /** With a friend the microphone is a voice line first. Where there cannot be one it goes back to listening for calls. */
  const talks = () => { const f = friend(); return both && f?.stage === 'together' && f.voice !== 'unsupported' ? VOICE_LINES[f.voice] || VOICE_LINES.off : null; };
  function drawCheck() {
    const line = talks();
    if (line) {
      const voice = /** @type {any} */ (friend()).voice;
      check.dataset.state = voice === 'on' ? 'heard' : voice;
      checkLevel.hidden = voice !== 'on';
      checkWords.textContent = line.short;
      offer(voice === 'off' ? line.press : '');
      return;
    }
    const on = settings.values.mic;
    check.dataset.state = on ? micState : 'off';
    offer(on ? '' : 'TURN ON THE MICROPHONE');
    checkLevel.hidden = !on;
    checkWords.textContent = !on ? '' : {
      off: 'Press any key to switch it on', asking: 'The browser is asking. Say yes', loading: 'Getting ready to listen',
      listening: heardText || 'Say HARD LEFT', heard: heardText, blocked: 'No microphone. Use the keys', unsupported: 'No microphone. Use the keys',
    }[micState] || '';
  }
  const card = h('div', { class: 'ready', hidden: true });
  const count = h('div', { class: 'count', role: 'timer', 'aria-live': 'assertive' });
  const mateLine = h('p', { class: 'mate', hidden: true, role: 'status' });
  /** What is wrong with them right now, and the news that they are gone: that has to be read once, whatever else is going on. */
  let trouble = null, gone = false, told = 0;
  function drawMate() {
    if (gone && !told && !el.hidden) { told = /** @type {any} */ (setTimeout(() => { gone = false; told = 0; drawMate(); }, NEWS)); /** @type {any} */ (told).unref?.(); }
    const line = gone ? MATE_LINES.gone : trouble?.busy ? MATE_LINES.busy : trouble?.weak ? MATE_LINES.weak : trouble?.away ? MATE_LINES.away : null;
    mateLine.hidden = !line;
    if (line) mateLine.replaceChildren(...line[settings.values.role].map((words, i) => h(i ? 'span' : 'b', null, words)));
  }
  const el = h('section', { class: 'hud', 'aria-label': 'In the car' }, cross, count, card, mateLine, h('div', { class: 'talk' }, theirs, h('div', { class: 'mine' }, yours, mic)), prompt);

  // ---- subtitles: one line for the friend, one for you. A new line replaces the old one, like shouting does.
  /** @type {Map<HTMLElement, any>} */
  const timers = new Map();
  function subtitle(who, text, heat, seconds) {
    if (!settings.values.subtitles || !text) return;
    const slot = who === 'you' ? yours : theirs;
    const line = h('p', { class: `sub ${who}${heat > 0.6 ? ' hot' : ''}` }, h('b', null, TAGS[who]), h('span', null, text));
    line.style.setProperty('--heat', String(Math.min(1, Math.max(0, heat || 0))));
    slot.replaceChildren(line);
    clearTimeout(timers.get(slot));
    timers.set(slot, setTimeout(() => slot.replaceChildren(), Math.max(0.6, seconds || 1.5) * 1000));
  }

  /** "E  grab the tablet" draws a key cap and words. Several pairs may share a line: "S  reverse   R  restart". */
  let shown = null;
  function setPrompt(text) {
    if (text === shown) return;
    shown = text;
    prompt.hidden = !text;
    if (!text) return;
    const parts = text.trim().split(/\s{2,}/);
    prompt.replaceChildren(...(parts.length < 2 ? parts : parts.map((p, i) => (i % 2 ? h('span', null, p) : key(p)))));
  }

  // ---- the controls card. With a friend it waits for both of you, and the game says so again whenever one is ready
  const lamp = (who) => { const lit = h('b'); return { el: h('span', null, who, lit), set(on) { lit.textContent = on ? 'READY' : 'NOT YET'; lit.className = on ? 'on' : ''; } }; };
  const lamps = [lamp('YOU'), lamp('YOUR FRIEND')], crew = h('p', { class: 'lamps', role: 'status' }, lamps.map((l) => l.el));
  const goButton = h('button', { type: 'button', class: 'go', tabindex: -1, onclick: () => { if (!both?.me) emit('ready'); } });
  let dealt = '', glass = 'mud';
  /** @param {import('../types').Role | null} role @param {{ me: boolean, mate: boolean }} [together] */
  function readyCard(role, together) {
    both = (role && together) || null;
    const what = role ? `${role} ${both ? 'friend' : 'ai'}` : '';
    if (what !== dealt) { dealt = what; card.hidden = !role; card.replaceChildren(); if (role) deal(role); }
    if (!role) return;
    crew.hidden = !both;
    lamps[0].set(both?.me); lamps[1].set(both?.mate);
    goButton.classList.toggle('waits', !!both?.me);
    const words = both?.me ? [both.mate ? 'OFF YOU GO' : 'WAITING FOR YOUR FRIEND'] : both?.mate ? ['PRESS ', key('R'), ' THEY ARE WAITING'] : ['PRESS ', key('R'), ' WHEN READY'];
    goButton.replaceChildren(...words);
    drawCheck();
  }
  function deal(role) {
    const seat = SEATS[role], nav = role === 'navigator';
    // the whole language of the game, softest corner first
    const corners = CORNERS.map(([words, means], i) => h('div', { class: 'say' },
      bend(/** @type {any} */ (i + 1)),
      nav && h('span', { class: 'taps' }, Array.from({ length: i + 1 }, () => key('A'))),
      h('span', null, words), h('span', { class: 'means' }, means)));
    card.append(
      h('div', { class: `card ${role}`, role: 'region', 'aria-label': `Controls for the ${seat.name.toLowerCase()}` },
        h('header', null, h('h2', null, seat.name), h('span', null, seat.job)),
        h('dl', { class: 'keys' }, controlList(role)),
        h('div', { class: 'language' },
          h('h3', null, nav ? (both ? 'SHOUT IT. OR TAP IT, AND A VOICE SHOUTS IT' : 'SHOUT IT, OR TAP IT') : both ? 'AGREE ON THESE BEFORE YOU GO' : 'WHAT HE MEANS'),
          corners,
          nav ? otherCalls(glass)
            : h('p', { class: 'dim' }, both ? 'Your friend has the same list. "Left! Left! LEFT!" is hard too.' : '"Left! Left! LEFT!" is hard too. He also shouts MUD, jump, zigzag and "it tightens".'.replace('MUD', DIRT[glass] || DIRT.mud)),
          (nav || both) && check),
        crew, goButton));
  }
  settings.onChange(() => { if (!card.hidden) drawCheck(); });

  return {
    el, subtitle, readyCard,
    /** @param {string} what lies on the road here: Place.glass */
    place(what) { glass = what; dealt = ''; },
    prompt: setPrompt,
    /** The card is up: R belongs to it. */
    get waiting() { return !card.hidden; },
    /** ...and has been pressed already. */
    get ready() { return !!both?.me; },
    /** T, while the card is up. */
    talk() { if (!micButton.hidden && micButton.isConnected) micButton.click(); },
    /** Something about the friend has changed. */
    friend() { if (!card.hidden) drawCheck(); },
    /** @param {{ weak: boolean, away: boolean } | null} state */
    mate(state) { trouble = state; drawMate(); },
    /** They have vanished in the middle of it all. If this is not on the screen now, it says so when it is. */
    lost() { gone = true; drawMate(); },
    /** The player is in the car again. */
    arrive: drawMate,
    /** That car is history, and so is whoever was in it. */
    leave() { trouble = null; gone = false; clearTimeout(told); told = 0; drawMate(); },
    /** @param {number | null} n 3, 2, 1, 0 for GO, null for nothing */
    count(n) {
      count.className = 'count';
      count.replaceChildren();
      if (n === null || n === undefined) return;
      count.append(h('span', { class: 'sr' }, n === 0 ? 'Go!' : String(n)), sign(n));
      void count.offsetWidth; // so the slam plays again for every number
      count.className = n === 0 ? 'count slam gone' : 'count slam';
    },
    /** @param {'off' | 'dot' | 'grab'} mode */
    crosshair(mode) { if (cross.dataset.mode !== mode) cross.dataset.mode = mode; },
    /** @param {string} state @param {string} text */
    mic(state, text) {
      clearTimeout(timers.get(mic));
      mic.dataset.state = micState = state;
      mic.hidden = state === 'off';
      if (state === 'heard') heardText = `I heard: ${text.toUpperCase()}`;
      if (!card.hidden) drawCheck();
      micWords.textContent = { asking: 'MICROPHONE?', loading: 'ONE MOMENT', heard: text.toUpperCase(), blocked: 'NO MICROPHONE. USE THE KEYS', unsupported: 'NO MICROPHONE. USE THE KEYS' }[state] || '';
      // say it once, then stop nagging: the keys work either way
      if (state !== 'listening' && state !== 'heard') timers.set(mic, setTimeout(() => { mic.hidden = true; }, 6000));
    },
    /** How loud you are right now, so you can see that it hears you. @param {number} level 0..1 */
    micLevel(level) {
      const scale = `scaleX(${Math.min(1, Math.max(0, level)).toFixed(2)})`;
      micLevel.firstElementChild.style.transform = checkLevel.firstElementChild.style.transform = scale;
    },
    /** A clean windscreen for the next run. */
    clear() {
      for (const slot of [theirs, yours]) { clearTimeout(timers.get(slot)); slot.replaceChildren(); }
      setPrompt(null);
      this.crosshair('off');
      this.count(null);
      readyCard(null);
    },
  };
}
