// The sat-nav: a plastic case, four screws, an LCD, and rubber buttons that really work. It has no signal,
// which is why somebody has to shout.
import { arrow, h } from './dom.js';

/** @typedef {'left' | 'right' | 'up' | 'down' | 'back' | 'ok'} PadName */

/** @param {(name: PadName) => void} onPad */
export function createUnit(onPad) {
  const title = h('h2', { id: 'lcd-title' });
  const note = h('span', { class: 'note' });
  const body = h('div', { class: 'lcd-body' });
  const foot = h('footer', { class: 'lcd-foot', 'aria-hidden': 'true' });

  /** @type {Record<string, HTMLElement>} */
  const pads = {};
  // The buttons repeat what the keyboard does, so they stay out of the tab order and away from screen readers.
  const pad = (/** @type {PadName} */ name, face, tape = '') => {
    pads[name] = h('button', { type: 'button', class: `pad pad-${name}`, tabindex: -1, onmousedown: (e) => e.preventDefault(), onclick: () => onPad(name) }, face);
    return h('div', { class: 'pad-slot' }, pads[name], tape && h('span', { class: 'tape' }, tape));
  };

  const el = h('section', { class: 'unit', 'aria-labelledby': 'lcd-title' },
    h('i', { class: 'screw' }), h('i', { class: 'screw' }), h('i', { class: 'screw' }), h('i', { class: 'screw' }),
    h('div', { class: 'badge', 'aria-hidden': 'true' }, h('b', null, 'SINISTRA'), h('span', null, 'TR-2 TURN COMPUTER'), h('i', { class: 'led' })),
    h('div', { class: 'lcd' }, h('header', { class: 'lcd-bar' }, title, note), body, foot, h('i', { class: 'glass' })),
    h('div', { class: 'pads', 'aria-hidden': 'true' },
      pad('left', arrow('left'), 'LEFT'), pad('right', arrow('right'), 'OTHER LEFT'),
      pad('up', arrow('up')), pad('down', arrow('down')),
      h('i', { class: 'gap' }), pad('back', 'BACK'), pad('ok', 'OK')));

  return {
    el, body,
    /** @param {string} text @param {string} [right] */
    head(text, right = 'NO SIGNAL') { title.textContent = text; note.textContent = right; },
    /** @param {any[]} hints */
    hints(hints) { foot.replaceChildren(...hints); },
    /** The rubber button goes in when its key does. @param {PadName} name */
    press(name) {
      const b = pads[name];
      if (!b) return;
      b.classList.add('in');
      setTimeout(() => b.classList.remove('in'), 110);
    },
  };
}

/** The front half of the car from above, two seats, one of them yours. @param {(role: 'driver' | 'navigator') => void} [take] a seat was clicked */
export function carPlan(take = () => {}) {
  const seat = (role, x) => h('g', { class: `seat ${role}`, onclick: () => take(role) },
    h('rect', { x, y: 92, width: 27, height: 33 }), h('rect', { x: x + 6, y: 119, width: 15, height: 11 }),
    h('text', { x: x + 13.5, y: 112, 'text-anchor': 'middle' }));
  const driver = seat('driver', 29), navigator = seat('navigator', 64);
  const el = h('svg', { class: 'plan', viewBox: '0 6 120 127', 'aria-hidden': 'true' },
    h('path', { class: 'tyre', d: 'M9 24h8v23H9zM103 24h8v23h-8z' }),
    h('path', { class: 'body', d: 'M17 134V34q1-20 17-24 26-6 52 0 16 4 17 24v32m0 68V120' }),
    // the passenger door, as usual
    h('path', { class: 'body door', d: 'M103 66l15 51' }),
    h('path', { class: 'line', d: 'M27 58q33-9 66 0l-6 16q-27-6-54 0zM30 18q30-8 60 0M22 80h76' }),
    h('path', { class: 'line', d: 'M36 26h3M81 26h3' }),
    h('text', { class: 'number', x: 60, y: 43, 'text-anchor': 'middle' }, '02'),
    driver, navigator,
    h('ellipse', { class: 'line', cx: 42.5, cy: 86, rx: 9, ry: 4 }),
    h('path', { class: 'line map', d: 'M69 82l16-2 1 8-16 2z' }));
  return {
    el,
    /** @param {'driver' | 'navigator'} role yours @param {string} [other] what to write on the other seat, two letters at most. '?': still waiting for somebody */
    sync(role, other = 'AI') {
      for (const [name, g] of /** @type {[string, any][]} */ ([['driver', driver], ['navigator', navigator]])) {
        g.classList.toggle('you', name === role);
        g.classList.toggle('empty', name !== role && (other === '?' || !other));
        g.lastChild.textContent = name === role ? 'YOU' : other;
      }
    },
  };
}
