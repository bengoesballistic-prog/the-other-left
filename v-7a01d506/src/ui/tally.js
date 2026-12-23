// How good were your calls? Shown after a run in the navigator's seat, because that is why he drove the way he did.
import { h } from './dom.js';

/**
 * @typedef {object} CallReport
 * @property {number} good    right side, right hardness, in time
 * @property {number} late    right, but he was already in it
 * @property {number} off     right side, wrong hardness: "soft" for a hard corner or the other way round
 * @property {number} wrong   the other left
 * @property {number} missed  corners that needed a word and got none
 * @property {number} trust   0..1, how much he believed you by the end. It sets how fast he dares to go
 */

const WORDS = /** @type {[keyof CallReport, string, string][]} */ ([
  ['good', 'good', 'good'], ['late', 'late', 'late'], ['off', 'misjudged', 'off'], ['wrong', 'the other left', 'wrong'], ['missed', 'never mentioned', 'missed'],
]);
const TRUST = [[0.8, 'He would follow you anywhere.'], [0.6, 'He trusts you. Mostly.'], [0.4, 'He checks twice.'], [0.2, 'He stopped believing you a while ago.'], [0, 'He would rather ask the tree.']];

/** @returns {{ el: HTMLElement, set(report: CallReport | null | undefined): void }} */
export function createTally() {
  const list = h('dl', { class: 'counts' }), bar = h('b'), verdict = h('span');
  const el = h('div', { class: 'tally', hidden: true },
    h('h3', null, 'YOUR CALLS'), list,
    h('p', { class: 'trust' }, h('span', null, 'TRUST'), h('i', { class: 'level', 'aria-hidden': 'true' }, bar), verdict));
  return {
    el,
    set(r) {
      el.hidden = !r || !WORDS.some(([k]) => r[k] > 0);
      if (el.hidden || !r) return;
      list.replaceChildren(...WORDS.filter(([k]) => r[k] > 0 || k === 'good').map(([k, long]) => h('div', null, h('dt', { class: k }, String(r[k])), h('dd', null, long))));
      const trust = Math.min(1, Math.max(0, r.trust || 0));
      bar.style.transform = `scaleX(${trust.toFixed(2)})`;
      verdict.textContent = String(TRUST.find(([from]) => trust >= /** @type {number} */ (from))?.[1] || '');
    },
  };
}
