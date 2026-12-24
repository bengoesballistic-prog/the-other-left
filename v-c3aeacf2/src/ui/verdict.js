// The wreck screen: one enormous painted word, one dry line, and the way back.
import { WRECK_LINES } from './copy.js';
import { button } from './controls.js';
import { h, key, km } from './dom.js';
import { sideBySide } from './pages.js';
import { VERDICT_WORDS } from './signs.js';
import { createTally } from './tally.js';

/** @param {{ emit: (event: string, data?: any) => void, sign: (name: any) => HTMLCanvasElement }} ctx */
export function createVerdict({ emit, sign }) {
  const word = h('div', { class: 'word' }), spoken = h('h2', { class: 'sr', id: 'verdict-word' });
  const line = h('p', { class: 'epitaph', id: 'verdict-line' });
  const reached = h('b'), of = h('span'), done = h('i'), track = h('div', { class: 'reach', 'aria-hidden': 'true' }, done);
  const far = h('div', { class: 'far' }, reached, track, of);
  const tally = createTally();
  const again = button([key('R'), 'RESTART'], () => emit('restart'), { class: 'act' });
  const swap = button('SWAP SEATS', () => emit('swap'), { class: 'act' });       // with a friend: your turn, then
  const menu = button([key('ESC'), 'MENU'], () => emit('menu'), { class: 'act' });
  const el = h('section', { class: 'verdict', role: 'alertdialog', 'aria-labelledby': 'verdict-word', 'aria-describedby': 'verdict-line', hidden: true },
    spoken, word, h('div', { class: 'after' }, line, far, tally.el, h('div', { class: 'acts' }, again.el, swap.el, menu.el)));

  let last = '';
  /** Two of the lines accuse the navigator. Not without evidence. @type {Record<string, (calls: import('./tally.js').CallReport) => boolean>} */
  const evidence = { 'You could have said something.': (c) => c.missed > 0, 'He went exactly where you said.': (c) => c.wrong + c.off > 0 };
  function pick(kind, role, mate, calls) {
    const lines = WRECK_LINES[kind], pool = [...lines.any, ...(lines[role]?.[mate] || [])].filter((l) => l !== last && !(calls && evidence[l] && !evidence[l](calls)));
    return (last = pool[Math.floor(Math.random() * pool.length)]);
  }

  const page = {
    title: '', hints: [], el, rows: [again, menu], restarts: true,
    back: () => emit('menu'),
    /** word: instead of TREE'D., because it was not a tree. about: which lines to choose from, if not those of its kind
     *  @param {{ kind?: import('../types').WreckKind, word?: string, about?: 'sea' | 'stuck', line?: string, distance?: number, total?: number, role?: import('../types').Role, calls?: import('./tally.js').CallReport | null, together?: boolean }} data together: with a friend */
    enter({ kind = 'tree', word: other = '', about, line: given = '', distance = 0, total = 0, role = 'driver', calls = null, together = false } = {}) {
      tally.set(role === 'navigator' && !together ? calls : null);
      swap.el.hidden = !together;
      page.rows = together ? [again, swap, menu] : [again, menu];
      sideBySide(page.rows);
      if (!(kind in VERDICT_WORDS)) kind = 'tree';
      spoken.textContent = other || VERDICT_WORDS[kind];
      word.replaceChildren(sign(other || kind));
      line.textContent = given || pick(about || (other && kind === 'tree' ? 'thing' : kind), role, together ? 'friend' : 'ai', together ? null : calls);
      reached.textContent = `${km(distance)} KM`;
      of.textContent = total ? `OF ${km(total)} KM` : '';
      track.hidden = !total;
      done.style.width = `${Math.min(100, Math.max(0, total ? (distance / total) * 100 : 0))}%`;
    },
  };
  return page;
}
