// Everything on the glass between the player and the game: the sat-nav with its menus, the painted title and
// wreck screen, and the little there is to see while driving.
//
//   const ui = createUi(document.getElementById('ui'), settings);
//   ui.show('menu', { stages: [{ id, name, about, length, route: [[x, z], …] }, …], stage: 'id of the one outside' });
//   ui.on('start', ({ stage, role }) => …);
//   ui.loading(0.4, 'Planting trees');   ui.loading(-1, 'What went wrong');
//
// Finding your way between menu, stages and settings is handled in here. The game only hears about it when
// something has to happen: start, ready, restart, resume, swap, menu.
//
// With a friend in the other seat START leads to the FRIEND page. What it asks for arrives as 'friend' (see friend.js):
//   ui.on('friend', ({ action, code }) => …);
//   ui.friend(view);                                // a FriendView, whenever something changes, in the car as well
//   ui.show('friend');                              // when the game goes there by itself: a friend's link, or back from the road
//   ui.readyCard(role, { me: false, mate: true });  // who has pressed R
//   ui.mate({ weak, away });                        // what is wrong right now, or null
import { friendPage } from './friend.js';
import { fullscreenKey, isTyping } from './fullscreen.js';
import { createHud } from './hud.js';
import { h } from './dom.js';
import { PAD, axis, buttonDown, firstPad } from './pads.js';
import { finishedPage, loadingPage, menuPage, pausedPage, settingsPage, stagesPage } from './pages.js';
import { createPaintShop } from './paintshop.js';
import { createUnit } from './unit.js';
import { createVerdict } from './verdict.js';

/** @typedef {import('./controls.js').Row} Row */
/** @typedef {import('../types').Screen} Screen */

const DIRECTIONS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', // your hand is there already
};

/**
 * @param {HTMLElement} root
 * @param {import('./settings.js').SettingsStore} settings
 * @returns {import('../types').Ui}
 */
export function createUi(root, settings) {
  /** @type {Map<string, Set<(data?: any) => void>>} */
  const listeners = new Map();
  const emit = (event, data) => { for (const fn of [...(listeners.get(event) || [])]) fn(data); };

  const shop = createPaintShop();
  const micNow = { state: 'off', text: '' };
  /** @type {import('../net/types').FriendView | null} */
  let friendNow = null;
  /** @type {{ weak: boolean, away: boolean } | null} */
  let mateNow = null;
  const ctx = { settings, emit, go, open: (name) => open(name, undefined), pickStage, refresh, mic: () => micNow, friend: () => friendNow, mate: () => mateNow, sign: shop.sign };

  const unit = createUnit(press);
  const loading = loadingPage(ctx), friend = friendPage(ctx);
  /** @type {Record<string, any>} */
  const pages = { loading, menu: menuPage(ctx), stages: stagesPage(ctx), friend, settings: settingsPage(ctx), paused: pausedPage(ctx), finished: finishedPage(ctx) };
  const verdict = createVerdict(ctx);
  const hud = createHud(ctx);
  const title = h('div', { class: 'title' }, h('h1', { class: 'sr' }, 'No! The other left!'));
  const stamp = h('div', { class: 'stamp', hidden: true });

  for (const page of Object.values(pages)) { page.el.hidden = true; unit.body.append(page.el); }
  unit.el.append(stamp);
  root.classList.add('ui');
  root.replaceChildren(
    h('div', { class: 'shade' }), title, unit.el, verdict.el, hud.el,
    h('p', { class: 'keyboard' }, 'You need a keyboard for this. Open the same link on a computer.'));

  shop.font.then(() => {
    title.append(shop.sign('title'));
    title.classList.add('painted');
    unit.el.append(h('div', { class: 'dirt' }, shop.sign('dirt')));
  });
  shop.stock();

  // ---------------------------------------------------------------- which screen
  /** @type {Screen} */
  let screen = 'loading';
  let inCar = false;             // the unit sits to one side in the menus and in the middle once there is a run behind it
  /** @type {any} the page or verdict that has the keyboard, if any */
  let page = null;
  /** @type {Row | null} */
  let row = null;
  /** @type {Record<string, number>} where the cursor was on each page */
  const lastRow = {};

  /** Between pages of the unit. Going back to a page puts you where you were on it, going on to one starts at the top. */
  function go(/** @type {string} */ name) {
    if (name === 'stages' || name === 'settings' || name === 'friend') lastRow[name] = 0;
    if (name === 'stages') pages.stages.choose(null);      // whoever asked for one before has gone somewhere else since
    open(/** @type {Screen} */ (name), undefined);
    if (name === 'friend') friend.open();
  }

  /** The FRIEND page wants to know where to go. @param {(id: string) => void} then */
  function pickStage(then) { pages.stages.choose(then); lastRow.stages = 0; open(/** @type {Screen} */ ('stages'), undefined); }

  /** @param {Screen} name @param {any} data */
  function open(name, data) {
    if (row) row.el.classList.remove('at');
    if (page) page.el.hidden = true;
    row = null;
    screen = name;
    root.dataset.screen = name;
    root.dataset.place = inCar ? 'middle' : 'side';
    root.dataset.role = settings.values.role;

    const onUnit = name in pages;
    unit.el.hidden = !onUnit;
    title.hidden = !(onUnit && !inCar);
    hud.el.hidden = name !== 'drive';
    page = onUnit ? pages[name] : name === 'wrecked' ? verdict : null;
    stamp.hidden = true;
    if (name === 'drive') hud.arrive();
    if (!page) return;

    if (name === 'settings') page.back = () => go(inCar ? 'paused' : 'menu');
    page.enter?.(data);
    page.sync?.();
    if (name === 'finished' && data?.isNew && data.previous !== null) { stamp.replaceChildren(shop.sign('best')); stamp.hidden = false; }
    if (onUnit) { unit.head(page.title, page.note); unit.hints(page.hints); }
    page.el.hidden = false;
    unit.body.scrollTop = 0;
    moveTo(lastRow[name] || page.first?.() || 0, false);
  }

  /** Something the page shows has changed while it is up. Rows may have come or gone under the cursor. */
  function refresh() {
    if (!page) return;
    const at = row ? page.rows.indexOf(row) : 0, top = page.sync?.();
    if (page.title) { unit.head(page.title, page.note); unit.hints(page.hints); }
    if (!top && (!row || page.rows.includes(row))) return;
    row?.el.classList.remove('at');
    row = null;
    moveTo(top ? 0 : at, false);
  }

  // ---------------------------------------------------------------- the cursor
  /** @param {number} i @param {boolean} [aloud] */
  function moveTo(i, aloud = true) {
    const rows = page?.rows || [];
    if (!rows.length) return;
    const next = rows[(i + rows.length) % rows.length];
    if (row !== next) row?.el.classList.remove('at');
    const moved = row !== next;
    row = next;
    lastRow[screen] = rows.indexOf(next);
    next.el.classList.add('at');
    takeFocus();
    page.on?.(next, aloud);
    if (moved && aloud) emit('hover');
  }
  /** The keyboard focus follows the cursor. An embedded page may not grab it before the player has clicked, so .at does the showing. */
  function takeFocus() {
    if (row && document.hasFocus() && !row.el.contains(document.activeElement)) row.target().focus();
  }
  window.addEventListener('focus', takeFocus);
  const rowOf = (/** @type {EventTarget | null} */ target) => (page?.rows || []).findIndex((r) => r.el.contains(/** @type {Node} */ (target)));

  /** One step of the cursor, a turn of whatever it is on, back, or OK. From a key, a rubber button or a gamepad. */
  function press(/** @type {string} */ what) {
    if (!page) return;
    unit.press(/** @type {any} */ (what));
    if (what === 'up' || what === 'down') moveTo((row ? page.rows.indexOf(row) : -1) + (what === 'up' ? -1 : 1));
    else if (what === 'left' || what === 'right') {
      const before = settings.values;
      row?.turn?.(what === 'left' ? -1 : 1);
      if (settings.values !== before) emit('hover'); // no noise for pushing against the end
    } else if (what === 'back') {
      if (screen === 'menu' || screen === 'loading') return;
      emit('click', 'back');
      if (row?.undo?.()) return;
      const first = page.back();
      if (first) moveTo(page.rows.indexOf(first), false);
    } else if (row?.ok) row.ok(); else row?.target().click();
  }

  fullscreenKey();
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (screen === 'drive') {
      if (!hud.waiting || e.repeat) return;
      if (e.code === 'KeyR') { e.preventDefault(); if (!hud.ready) emit('ready'); } else if (e.code === 'KeyT') { e.preventDefault(); hud.talk(); }
      return;
    }
    if (!page) return;
    if (isTyping(e)) {
      // letters are letters in here, WASD, Backspace and the arrows along the line included
      const enter = e.code === 'Enter' || e.code === 'NumpadEnter', way = { ArrowUp: 'up', ArrowDown: 'down', Escape: 'back' }[e.code];
      if (enter || way) e.preventDefault();
      if (e.repeat) return;
      if (way) press(way);
      if (enter) { unit.press('ok'); emit('click', 'select'); page.typed(); }
      return;
    }
    const dir = DIRECTIONS[e.code];
    if (dir) {
      e.preventDefault();
      if (!e.repeat || dir === 'left' || dir === 'right' || page.rows.length > 5) press(dir);
    } else if (e.code === 'Escape' || e.code === 'Backspace') {
      e.preventDefault();
      if (!e.repeat) press('back');
    } else if (e.code === 'KeyR' && page.restarts) {
      e.preventDefault();
      if (!e.repeat) { emit('click', 'select'); emit('restart'); }
    } else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') {
      if (e.repeat) e.preventDefault();
      else if (row && !row.el.contains(document.activeElement)) { e.preventDefault(); if (row.ok) row.target().focus(); else press('ok'); } else unit.press('ok'); // the browser presses the focused button itself
    }
  }, true);

  // the mouse and the keyboard move the same cursor
  root.addEventListener('pointermove', (e) => {
    if (!e.movementX && !e.movementY) return; // the page moved, not the mouse
    const i = rowOf(e.target);
    if (i >= 0 && page.rows[i] !== row) moveTo(i);
  });
  root.addEventListener('focusin', (e) => {
    const i = rowOf(e.target);
    if (i >= 0 && page.rows[i] !== row) moveTo(i);
  });
  root.addEventListener('input', () => emit('hover')); // sliders tick
  root.addEventListener('click', (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest('button:not(.pad), .seat')) emit('click', 'select');
  }, true);

  // ---------------------------------------------------------------- gamepad
  let padDown = new Set(), padAgain = 0;
  (function pollPad() {
    requestAnimationFrame(pollPad);
    const pad = page ? firstPad() : null;
    if (!pad) { padDown.clear(); return; }
    const now = new Set();
    const x = axis(pad, 0, 0.5), y = axis(pad, 1, 0.5);
    if (buttonDown(pad, PAD.UP) || y < 0) now.add('up');
    if (buttonDown(pad, PAD.DOWN) || y > 0) now.add('down');
    if (buttonDown(pad, PAD.LEFT) || x < 0) now.add('left');
    if (buttonDown(pad, PAD.RIGHT) || x > 0) now.add('right');
    if (buttonDown(pad, PAD.A)) now.add('ok');
    if (buttonDown(pad, PAD.B)) now.add('back');
    const t = performance.now();
    for (const what of now) {
      const fresh = !padDown.has(what);
      if (!fresh && (t < padAgain || what === 'ok' || what === 'back')) continue;
      padAgain = t + (fresh ? 380 : 110);
      press(what);
    }
    padDown = now;
  })();

  // ---------------------------------------------------------------- keeping up with the settings
  settings.onChange((values, changed) => {
    root.dataset.role = values.role;
    refresh();
    emit('settings', changed);
  });

  loading.set(0, 'Waking up');
  open('loading', undefined);

  return {
    get screen() { return screen; },
    show(name, data) {
      if (name === 'menu' || name === 'friend' || name === 'loading') inCar = false;
      if (name === 'drive' || name === 'paused' || name === 'wrecked' || name === 'finished') inCar = true;
      if (name === 'menu') { pages.stages.enter(data); friend.course(data?.stages, data?.stage); }
      if (name === 'menu' || name === 'friend') hud.leave();
      if (name === 'drive' && screen !== 'paused') hud.clear();
      if (!(name === 'settings')) lastRow[name] = 0;
      open(name, data);
    },
    loading(fraction, label) { loading.set(fraction, label); },
    prompt: hud.prompt,
    subtitle: hud.subtitle,
    readyCard: hud.readyCard,
    place(glass) { hud.place(glass); pages.paused.place(glass); },
    count: hud.count,
    crosshair: hud.crosshair,
    friend(view) {
      const was = friendNow?.stage, is = view?.stage;
      if (is === 'gone' && was === 'together' && inCar) hud.lost();
      // a bleep, because you are not looking: you are telling them where to click
      if (screen === 'friend' && is !== was && (is === 'together' || is === 'gone')) emit('click', is === 'gone' ? 'back' : 'select');
      friendNow = view;
      friend.show(view);
      hud.friend();
      if (screen === 'friend' || screen === 'paused') refresh();
    },
    mate(state) {
      mateNow = state;
      hud.mate(state);
      if (screen === 'paused') refresh();
    },
    micLevel(level, theirs) {
      hud.micLevel(level);
      if (screen === 'friend') friend.level(level, theirs);
    },
    mic(state, text) {
      micNow.state = state;
      if (text !== undefined || state !== 'heard') micNow.text = text || '';
      hud.mic(state, micNow.text);
      if (screen === 'menu') refresh();
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
    },
  };
}
