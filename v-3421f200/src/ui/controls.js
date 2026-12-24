// The three kinds of thing you can point at on the unit: a button, a choice between a few words, a slider.
// Each is a Row: up and down move between rows, left and right turn the one you are on.
import { h } from './dom.js';
import { CHOICES, RANGES } from './settings.js';

/**
 * @typedef {object} Row
 * @property {HTMLElement} el
 * @property {() => HTMLElement} target      what gets the keyboard focus
 * @property {(dir: 1 | -1) => void} [turn]  left (-1) and right (+1)
 * @property {() => void} [ok]               what OK does, if that is not a click on the target
 * @property {() => boolean} [undo]          BACK takes back one step here first. false: there was nothing to take back
 * @property {() => void} [sync]             redraw from the settings
 */

/** @param {any[] | string} label @param {() => void} onclick @param {Record<string, any>} [attrs] @returns {Row} */
export function button(label, onclick, attrs = {}) {
  const el = h('button', { type: 'button', ...attrs, onclick }, label);
  return { el, target: () => el };
}

/**
 * One of a few words, all visible at once.
 * @param {object} o
 * @param {string} o.label
 * @param {[any, any][]} o.options  value and what it says
 * @param {() => any} o.get
 * @param {(value: any) => void} o.set
 * @param {string} [o.className]
 * @returns {Row & { options: HTMLElement[] }}
 */
export function choice({ label, options, get, set, className = 'words' }) {
  const buttons = options.map(([value, text]) => h('button', {
    type: 'button', role: 'radio', onclick: () => { set(value); buttons[options.findIndex(([v]) => v === value)].focus(); },
  }, text));
  const el = h('div', { class: className, role: 'radiogroup', 'aria-label': label }, buttons);
  const index = () => Math.max(0, options.findIndex(([v]) => v === get()));
  const sync = () => buttons.forEach((b, i) => {
    const on = i === index();
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  sync();
  return {
    el, sync, options: buttons,
    target: () => buttons[index()],
    turn(dir) {
      const next = index() + dir;
      if (next < 0 || next >= options.length) return;
      set(options[next][0]);
      buttons[next].focus();
    },
  };
}

/** @param {string} label @param {Row} control @returns {Row} the same control with its name in front */
export function named(label, control) {
  return { ...control, el: h('div', { class: 'row' }, h('span', { class: 'name', 'aria-hidden': 'true' }, label), control.el) };
}

/** A setting with a few allowed values. @param {import('./settings.js').SettingsStore} settings @param {string} key @param {string} label @param {Record<string, string>} words */
export function pickSetting(settings, key, label, words) {
  const values = CHOICES[key] || [true, false];
  return named(label, choice({
    label, options: values.map((v) => [v, words[String(v)]]),
    get: () => settings.values[key], set: (v) => settings.set({ [key]: v }),
  }));
}
export const ON_OFF = { true: 'ON', false: 'OFF' };

/** A setting with a range. @param {import('./settings.js').SettingsStore} settings @param {string} key @param {string} label @param {(v: number) => string} show @returns {Row} */
export function slideSetting(settings, key, label, show) {
  const [lo, hi, step] = RANGES[key];
  const input = h('input', { type: 'range', min: lo, max: hi, step, 'aria-label': label, oninput: () => settings.set({ [key]: Number(input.value) }) });
  const out = h('output', { 'aria-hidden': 'true' });
  const sync = () => {
    const v = settings.values[key];
    input.value = String(v);
    input.setAttribute('aria-valuetext', show(v));
    input.style.setProperty('--fill', `${((v - lo) / (hi - lo)) * 100}%`);
    out.textContent = show(v);
  };
  sync();
  return {
    el: h('div', { class: 'row' }, h('span', { class: 'name', 'aria-hidden': 'true' }, label), h('div', { class: 'slide' }, input, out)),
    target: () => input,
    turn: (dir) => settings.set({ [key]: settings.values[key] + dir * step }),
    sync,
  };
}

/**
 * SHARE, on claude.ai: the platform's own tag around our button. The tag shows itself once the platform offers sharing to
 * whoever is looking, which can take a while, and opens the platform's own sheet. Everywhere else it stays hidden for good.
 * @param {string} label @param {Record<string, any>} attrs @param {() => void} changed it has appeared, gone or changed
 */
export function shareButton(label, attrs, changed) {
  const row = button(label, () => {}, attrs);
  const tag = h('claude-share', { hidden: true }, row.el);
  if (globalThis.MutationObserver) {
    new MutationObserver(() => {
      // some viewers may only copy the link
      row.el.textContent = tag.getAttribute('action') === 'copy' ? 'COPY LINK' : label;
      changed();
    }).observe(tag, { attributes: true, attributeFilter: ['hidden', 'action'] });
  }
  return {
    ...row, el: tag,
    get offered() { return !tag.hidden && tag.getAttribute('action') !== 'export'; },
    /** Whoever may share it is whoever does the inviting. */
    get owner() { return !tag.hidden && !['export', 'copy'].includes(tag.getAttribute('action') || ''); },
  };
}
