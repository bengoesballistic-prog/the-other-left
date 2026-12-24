// The FRIEND page: gets two people who have never done this into one car. It shows the FriendView the game sends
// (src/net/types.d.ts) and has no idea how computers find each other. The words are in copy.js.
//
// What the game hears from here, always as 'friend':
//   { action: 'open', code? }             start looking. With a code: call the friend who has it
//   { action: 'join', code }              a friend's code was typed in: call them instead of waiting
//   { action: 'swap' | 'go' | 'voice' }   pressed. What comes of it arrives as the next view, or as a run
//   { action: 'stage', stage }            the id of another stage was picked, for both. Comes back in the next view
//   { action: 'close' }                   back to the menu, or on with the AI
import { MEETING, SEATS, SECOND_CHOICE, SIGNAL, VOICE_LINES, WEAK_SIGNAL } from './copy.js';
import { button, shareButton } from './controls.js';
import { arrow, clock, h, key, km } from './dom.js';
import { seatChoice } from './seats.js';
import { carPlan } from './unit.js';

/** @typedef {import('../net/types').FriendView} FriendView */
/** @typedef {import('../net/types').LinkKind} LinkKind */

// What a code looks like is decided in src/net/signal.js, and a test makes sure that these two stay the same.
export const CODE_LENGTH = 5;
const LETTERS = '256789CFHJKMNPQRTVWX';
const LOOKS_LIKE = { S: '5', Z: '2', B: '8', G: '6', O: 'Q', 0: 'Q', U: 'V' };
const STAGES = ['connecting', 'waiting', 'joining', 'together', 'failed', 'gone'];
/** Seconds after which waiting stops being normal and starts needing advice. */
const LATE = { connecting: 12, joining: 12, calling: 12, waiting: 40 };
/** Seconds until a page that has lost its friend looks for them again. Theirs does the same, so a reload over there mends itself. */
const AGAIN = { left: 6, lost: 3 };
const SETTLING = 1500;                     // ms in which two computers that have just met agree on who sits where

/** As much of a code as there is in what was typed or pasted: "k7q", "K7-QWX", or the whole link. */
export function codeFrom(text) {
  const all = typeof text === 'string' ? text : '', at = all.lastIndexOf('#');
  if (at < 0 && all.includes('/')) return '';                 // a link, but without a code in it
  return [...all.slice(at + 1).toUpperCase()].map((c) => LOOKS_LIKE[c] || c).filter((c) => LETTERS.includes(c)).join('').slice(0, CODE_LENGTH);
}
/** The code in this page's own address, if a friend's link opened it. */
const addressed = () => { const code = /^#(\w{5})$/.exec(globalThis.location?.hash || '')?.[1]; return code && codeFrom(code).length === CODE_LENGTH ? codeFrom(code) : ''; };
/** On claude.ai. There the platform hands out the link and nobody needs a code. */
const hosted = () => !!(/** @type {any} */ (globalThis)).claude;

/** What this view is about, for the words and for telling one page from the next. @param {FriendView} view @param {string} calling */
const topic = (view, calling) => ('why' in view ? view.why : calling && view.stage !== 'together' ? 'calling' : view.stage);

/**
 * The headline, and what to do about it.
 * @param {FriendView} view
 * @param {{ kind?: LinkKind | 'http', late?: boolean, calling?: string, owner?: boolean }} [how] owner: this is your page, you do the inviting
 * @returns {{ head: string, line: string }}
 */
export function meetingWords(view, { kind = 'direct', late = false, calling = '', owner = false } = {}) {
  const what = topic(view, calling), m = Object.hasOwn(MEETING, what) ? MEETING[what] : MEETING.network;
  const by = (/** @type {any} */ x) => (typeof x === 'object' ? (owner && x.owner) || (x[kind] ?? x.any) : x) || '';
  return { head: what === 'calling' ? `${m.head} ${calling}` : m.head, line: (late && by(m.late)) || by(m.line) };
}

/** @param {{ lag: number, weak: boolean }} view @returns {[number, number, string, string]} see SIGNAL */
export const signalOf = ({ lag, weak }) => (weak ? WEAK_SIGNAL : SIGNAL.find(([upTo]) => (lag > 0 ? lag : 0) <= upTo) || WEAK_SIGNAL);

/** @param {import('./pages.js').Ctx} ctx */
export function friendPage({ settings, emit, go, pickStage, refresh }) {
  /** @type {FriendView} */
  let view = { stage: 'connecting' };
  let calling = '';                                   // the friend's code, if we are the one who calls
  let wanted = settings.values.role;                  // the seat you asked for...
  let met = -Infinity, second = false;                // ...and whether they were quicker
  let kind = /** @type {LinkKind} */ ('direct');
  let about = '', late = false, timer;                // what the page is about, and whether that has gone on for too long
  let here = null, byHand = false;                    // where the cursor is, and whether the player put it there

  const tell = (/** @type {string} */ action, more = {}) => emit('friend', { action, ...more });

  // ---------------------------------------------------------------- together: the crew box of the menu again
  const course = h('small');
  /** @type {{ id: string, name: string, length: number }[]} */
  let stages = [];
  let on = '';                                        // where GO goes
  const start = button([arrow('right'), 'GO', course], () => tell('go'), { class: 'start' });
  const other = button('ANOTHER STAGE', () => pickStage((stage) => tell('stage', { stage })), { class: 'plain' });
  const swapSeats = () => { met = -Infinity; tell('swap'); };               // from now on another seat is no surprise
  const seat = () => (view.stage === 'together' ? view.seat : wanted);
  const seats = seatChoice(seat, (r) => { if (view.stage === 'together' && r !== view.seat) swapSeats(); });
  const swap = button('SWAP SEATS', swapSeats, { class: 'plain' });
  const both = h('div', { class: 'pair' }, swap.el, other.el);
  for (const [row, dir, next] of /** @type {[any, number, any][]} */ ([[swap, 1, other], [other, -1, swap]])) row.turn = (way) => { if (way === dir) next.el.focus(); };
  const deal = h('p', { class: 'deal' });
  const crew = h('div', { class: 'box crew' }, h('h3', null, 'CREW'), seats.el, deal, both);

  const micWord = h('span'), micLine = h('p', { class: 'dim' });
  const mic = button(micWord, () => { if (view.stage === 'together' && view.voice !== 'asking') tell('voice'); }, { class: 'plain' });
  const meter = () => h('i', { class: 'level', 'aria-hidden': 'true' }, h('b'));
  const you = meter(), them = meter();
  const levels = h('div', { class: 'levels' }, h('span', null, 'YOU', you), h('span', { hidden: true }, 'THEM', them));
  const bars = h('i', { class: 'bars', 'aria-hidden': 'true' }, Array.from({ length: 5 }, () => h('b')));
  const signal = h('span'), signalLine = h('p', { class: 'dim' });
  const talk = h('div', { class: 'box talking' },
    h('div', { class: 'row' }, h('span', { class: 'name' }, 'MICROPHONE'), h('div', { class: 'side' }, mic.el, levels)), micLine,
    h('div', { class: 'row' }, h('span', { class: 'name' }, 'SIGNAL'), h('div', { class: 'side' }, bars, signal)), signalLine);

  // ---------------------------------------------------------------- not yet: a car with an empty seat, and what is going on
  const plan = carPlan();
  const head = h('p', { class: 'head' }), line = h('p');
  const status = h('div', { class: 'box status', role: 'status' }, plan.el, h('div', null, head, line, h('i', { class: 'dots', 'aria-hidden': 'true' }, h('b'), h('b'), h('b'))));

  // how to get the other one here, by kind of link
  const steps = (/** @type {any[][]} */ ...items) => h('ol', { class: 'steps' }, items.map((x) => h('li', null, h('div', null, x))));
  const theySay = 'They open it, pick A FRIEND and press START.';
  const share = shareButton('SHARE', { class: 'act' }, () => refresh());
  const shareLine = h('p');
  const byName = steps([shareLine, h('p', { class: 'dim' }, 'A public link only shows them the game. It cannot connect you two.'), share.el], [theySay]);

  const copyWord = h('span', null, 'COPY LINK'), link = h('p', { class: 'address' });
  const copyRow = button(copyWord, copy, { class: 'act' });
  const byLink = steps([h('p', null, 'Send your friend this link.'), h('div', { class: 'send' }, copyRow.el, link)], ['They open it on a computer. That is all.']);
  const plate = h('b', { class: 'plate' });
  const plateLine = h('p'), byCode = h('div', { class: 'spell' }, plateLine, plate);
  const byTab = steps(['This copy of the game only reaches other tabs of this browser. Open it in a second one.'], ['Pick A FRIEND over there too, and press START.']);
  const invite = h('div', { class: 'box invite' }, h('h3', null, 'GET THEM IN HERE'), byName, byLink, byCode, byTab);

  // the other way round: they are waiting, and you have their code
  const askLine = h('p', { class: 'dim', role: 'status' });
  const ask = (text = 'Type it in. A pasted link works too.') => { askLine.textContent = text; };
  const field = h('input', { type: 'text', class: 'plate', size: CODE_LENGTH, placeholder: '?'.repeat(CODE_LENGTH), 'aria-label': "Your friend's code", autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', oninput: tidy, onfocus: () => field.select() });     // typing over an old code replaces it
  /** Capitals only, and nothing that cannot be in a code. */
  function tidy() {
    const text = field.value, code = codeFrom(text), at = Math.min(field.selectionStart ?? code.length, code.length);
    if (code !== text) { field.value = code; field.setSelectionRange(at, at); }
    ask(/^\w*$/.test(text) && code.length < Math.min(CODE_LENGTH, text.length) ? 'That letter is never in a code. Ask again.' : undefined);
  }
  const joinRow = button('JOIN', join, { class: 'act' });
  joinRow.turn = (dir) => { if (dir < 0) field.focus(); };
  // Letters are typed. From a gamepad or with the rubber buttons, left and right roll the last one, OK goes on to the next
  // and BACK takes it away, like initials on an arcade machine. The letter that rolls is simply the selected one.
  const codeRow = {
    el: field, target: () => field,
    turn(/** @type {1 | -1} */ dir) {
      const text = field.value, rolls = field.selectionStart < field.selectionEnd || text.length === CODE_LENGTH;
      const stem = rolls ? text.slice(0, -1) : text, n = LETTERS.length;
      const next = rolls ? LETTERS.indexOf(text.slice(-1)) + dir : dir > 0 ? 0 : n - 1;
      field.value = stem + LETTERS[(next + n) % n];
      field.setSelectionRange(stem.length, stem.length + 1);
      ask();
    },
    ok() {
      const { length } = field.value;
      if (length === CODE_LENGTH) { join(); return; }
      field.setSelectionRange(length, length);
      codeRow.turn(1);
    },
    undo() {
      if (field.selectionStart === field.selectionEnd) return false;         // nothing rolls: it was typed, or there is none
      field.value = field.value.slice(0, -1);
      field.setSelectionRange(Math.max(0, field.value.length - 1), field.value.length);
      return true;
    },
  };
  const typing = h('div', { class: 'box typing' }, h('h3', null, 'THEY HAVE A CODE FOR YOU?'), h('div', { class: 'enter' }, field, joinRow.el, askLine));

  // ---------------------------------------------------------------- ways out
  const againWord = h('span');
  const again = button([arrow('right'), againWord], () => { if (about === 'version') location.reload(); else open(calling); }, { class: 'big' });
  const own = button([arrow('right'), 'START MY OWN CAR'], () => { forgetCode(); open(''); }, { class: 'big' });
  const ai = button([arrow('right'), 'TAKE THE AI', h('small', null, 'on your own, right now')], () => { quit(); forgetCode(); settings.set({ mate: 'ai' }); go('stages'); }, { class: 'big' });
  const ways = h('div', { class: 'list ways' }, again.el, own.el, ai.el);
  const outWord = h('span'), outLine = h('p', { class: 'dim' });
  const out = button(outWord, leave, { class: 'plain' });

  /** Start looking, from the beginning. @param {string} code the friend's, if we know it */
  function open(code) {
    calling = code;
    view = { stage: 'connecting' };
    about = '';
    refresh();
    tell('open', code ? { code } : {});
  }
  function join() {
    const code = field.value;
    if (code.length < CODE_LENGTH) { ask(`There are ${CODE_LENGTH} letters and digits in a code.`); field.focus(); return; }
    if (view.stage === 'waiting' && code === view.code) { ask('That is your own code. You need theirs.'); field.focus(); return; }
    calling = code;
    view = { stage: 'connecting' };
    refresh();
    tell('join', { code });
  }
  function quit() { clearTimeout(timer); view = { stage: 'connecting' }; address(''); tell('close'); }
  function leave() { quit(); go('menu'); }

  /** They are here, and you are probably still in the tab where you sent them the link. */
  const title = document.title;
  function knock() {
    if (!document.hidden) return;
    document.title = 'Your friend is here!';
    document.addEventListener('visibilitychange', () => { document.title = title; }, { once: true });
  }

  // ---------------------------------------------------------------- the address of this page
  /**
   * On claude.ai the link that Share hands out ends the way this page's address does. Ending in #friend it brings the
   * other one straight here (see _invited in game.js). So does a reload, which is what saying yes to the microphone causes.
   * @param {'#friend' | ''} hash
   */
  function address(hash) {
    const now = globalThis.location?.hash;
    if (now === hash || (!hash && now !== '#friend')) return;
    try {
      const { state } = history;                               // some frames keep the settings in there, see settings.js
      location.replace(hash || '#');
      history.replaceState(state, '');
    } catch { /* not in this frame. They press START like everybody else */ }
  }
  /** A friend's link opened this page, but we are not going there any more. */
  function forgetCode() {
    if (addressed()) try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* then it stays */ }
    calling = '';
  }

  // ---------------------------------------------------------------- COPY LINK
  let copied;
  async function copy() {
    let done = false;
    try { await navigator.clipboard.writeText(link.textContent); done = true; } catch {
      // Not allowed here. Select it, try the old way, and failing that it is one key press for the player.
      try {
        const range = document.createRange(), picked = getSelection();
        range.selectNodeContents(link);
        picked.removeAllRanges(); picked.addRange(range);
        done = document.execCommand('copy');
      } catch { /* off the screen, by hand */ }
    }
    copyWord.textContent = done ? 'COPIED' : /mac/i.test(navigator.platform || '') ? 'NOW PRESS CMD+C' : 'NOW PRESS CTRL+C';
    copyRow.el.classList.add('done');
    clearTimeout(copied);
    copied = setTimeout(() => { copyWord.textContent = 'COPY LINK'; copyRow.el.classList.remove('done'); }, done ? 2500 : 9000);
  }

  // ---------------------------------------------------------------- drawing it
  /** @param {Extract<FriendView, { stage: 'together' }>} v */
  function drawTogether(v) {
    seats.sync('friend');
    for (const b of seats.options) b.tabIndex = -1;            // for the keyboard there is SWAP SEATS
    if (v.stageId) page.course(stages, v.stageId);
    other.el.hidden = stages.length < 2;
    deal.textContent = second ? SECOND_CHOICE[wanted] : SEATS[v.seat].you.friend;
    const voice = VOICE_LINES[v.voice] || VOICE_LINES.off, [, n, word, means] = signalOf(v);
    micWord.textContent = voice.press;
    mic.el.hidden = !voice.press;
    micLine.textContent = (hosted() && voice.claude) || voice.line;
    levels.hidden = v.voice !== 'on';
    bars.dataset.n = String(n);
    signal.textContent = word;
    signalLine.textContent = means;
  }
  function drawMeeting() {
    const words = meetingWords(view, { kind: kind === 'direct' && globalThis.isSecureContext === false ? 'http' : kind, late, calling, owner: share.owner }), failed = 'why' in view;
    head.textContent = words.head;
    line.textContent = words.line;
    status.classList.toggle('bad', failed);
    plan.sync(wanted, failed ? '' : '?');

    const text = (x) => (typeof x === 'string' ? x : '');
    const code = view.stage === 'waiting' ? text(view.code).slice(0, 12) : '', to = view.stage === 'waiting' ? text(view.address) : '';
    byName.hidden = kind !== 'claude';
    shareLine.textContent = share.offered ? 'Invite your friend by name. They have to sign in.' : 'Whoever made this page presses Share, top right, and invites the other one by name. Both of you sign in.';
    byLink.hidden = kind !== 'direct' || !to;
    if (link.textContent !== to) link.textContent = to;        // the same one again would lose a selection
    byCode.hidden = kind !== 'direct' || !code;
    plateLine.textContent = to ? 'On the page already? Read them this code instead.' : 'Read your friend this code. They pick A FRIEND, press START and type it in.';
    plate.textContent = code;
    byTab.hidden = kind !== 'tab';

    againWord.textContent = about === 'version' ? 'RELOAD' : about === 'left' ? 'WAIT FOR THEM' : 'TRY AGAIN';
    own.el.hidden = !calling;
    ai.el.hidden = !failed;
  }

  /** @returns {boolean} true: for the player this is another page now, so the cursor goes back to the top */
  function sync() {
    const { stage } = view, together = stage === 'together', failed = 'why' in view, waits = stage === 'waiting' && !calling;
    if (hosted()) kind = 'claude'; else if (view.stage === 'waiting' && !calling) kind = view.code || view.address ? 'direct' : 'tab';

    const was = about;
    about = topic(view, calling);
    if (about !== was) {
      late = byHand = false;
      clearTimeout(timer);
      const seconds = AGAIN[about] || LATE[about];
      if (seconds) { timer = setTimeout(() => { if (page.el.hidden) return; if (AGAIN[about]) open(calling); else { late = true; refresh(); } }, seconds * 1000); timer.unref?.(); }
    }

    if (view.stage === 'together') drawTogether(view); else drawMeeting();
    const stuck = failed || (late && about === 'calling');
    start.el.hidden = crew.hidden = talk.hidden = !together;
    status.hidden = together;
    invite.hidden = !(waits || (kind === 'claude' && stage === 'connecting'));
    typing.hidden = kind !== 'direct' || !(waits || about === 'busy' || stuck && about === 'calling');
    ways.hidden = !stuck;
    outWord.textContent = together ? 'LEAVE' : 'BACK';

    page.el.dataset.stage = stage;
    page.note = `FRIENDS ONLINE: ${together ? 1 : 0}`;
    page.hints = [h('span', null, key(arrow('up')), key(arrow('down')), ' MOVE'), h('span', null, key('ENTER'), ' OK'), h('span', null, key('ESC'), together ? ' LEAVE' : ' BACK')];
    const rows = /** @type {[any, boolean][]} */ ([
      [start, together], [swap, together], [other, together && !other.el.hidden], [mic, together && !mic.el.hidden],
      [share, !invite.hidden && kind === 'claude' && share.offered], [copyRow, !invite.hidden && !byLink.hidden], [codeRow, !typing.hidden], [joinRow, !typing.hidden],
      [again, stuck], [own, stuck && !!calling], [ai, failed], [out, true]]);
    page.rows = rows.filter(([, on]) => on).map(([row]) => row);
    return about !== was || !page.rows.includes(here) || (!byHand && here !== page.rows[0]);
  }

  const page = {
    title: 'A FRIEND', note: '', rows: [out], hints: [], sync, typed: join, open: () => open(addressed()),
    el: h('div', { class: 'page friend' }, start.el, crew, talk, status, invite, typing, ways, h('div', { class: 'last' }, out.el, outLine)),
    /** From the menu, by a friend's link, or back from the road with everybody still here. @param {{ code?: string }} [data] whom the game is calling, if that is not in the address */
    enter(data) {
      if (view.stage !== 'together') calling = codeFrom(data?.code) || addressed();
      wanted = settings.values.role;
      second = false;
      about = field.value = '';
      ask();
      page.course();                                           // you may have been quick just now
      if (hosted()) address('#friend');
    },
    /** One Esc does not leave a friend standing there: the first only goes to LEAVE. @returns {any} a row to go to instead of leaving */
    back() { if (view.stage === 'together' && here !== out) return out; leave(); return null; },
    /** @param {any} row the one the cursor is on @param {boolean} moved the player put it there */
    on(row, moved) { here = row; byHand ||= moved; outLine.textContent = view.stage === 'together' && row === out ? 'Your friend stays behind.' : ''; },
    /** @param {any} next a FriendView. Whatever arrives is shown as something */
    show(next) {
      const was = view, now = performance.now();
      view = STAGES.includes(next?.stage) ? next : { stage: 'connecting' };
      if (view.stage !== 'together') return;
      if (view.seat !== 'navigator') view = { ...view, seat: 'driver' };
      if (was.stage !== 'together') { met = now; second = view.seat !== wanted; knock(); } else if (view.seat !== was.seat) second = view.seat !== wanted && now - met < SETTLING;
    },
    /** How loud you both are, 0..1. @param {number} mine @param {number} [theirs] if anybody knows */
    level(mine, theirs) {
      for (const [el, v] of /** @type {[HTMLElement, number][]} */ ([[you, mine], [them, theirs]])) /** @type {HTMLElement} */ (el.firstElementChild).style.transform = `scaleX(${Math.min(1, Math.max(0, v || 0)).toFixed(2)})`;
      them.parentElement.hidden = theirs === undefined;
    },
    /** Which stage the two of you are about to drive, and how fast you have been. @param {typeof stages} [all] @param {string} [id] */
    course(all = stages, id = on) {
      stages = all; on = id;
      const stage = stages.find((s) => s.id === id) || stages[0];
      if (!stage) return;
      const best = settings.best(stage.id, 'friend');
      course.replaceChildren(h('span', null, stage.name), h('span', null, best ? `BEST TOGETHER ${clock(best)}` : `${km(stage.length)} KM`));
    },
  };
  return page;
}
