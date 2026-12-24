// What the LCD shows. Each page builds its own bits once and refreshes them when it comes up or a setting changes.
import { createTally } from './tally.js';
import { CONTROLS, DIRT, FINISH_LINES, MIC_LINES, OTHER_CALLS, SEATS, SKILLS, TALK_LINES } from './copy.js';
import { ON_OFF, button, choice, named, pickSetting, shareButton, slideSetting } from './controls.js';
import { arrow, clock, h, key, km } from './dom.js';
import { canFill, fill, isFull } from './fullscreen.js';
import { postcard } from './postcard.js';
import { routeMap, routePoints } from './route.js';
import { seatChoice } from './seats.js';

/** @typedef {import('./controls.js').Row} Row */
/** @typedef {import('../types').Role} Role */
/**
 * @typedef {object} Page
 * @property {string} title
 * @property {string} [note]                right-hand side of the title bar
 * @property {HTMLElement} el
 * @property {Row[]} rows                   top to bottom
 * @property {any[]} hints                  bottom line
 * @property {(data: any) => void} [enter]
 * @property {() => any} [sync]             something changed: the settings, the microphone, a friend. true: start at the top again
 * @property {() => any} back               may name a row to go to first, instead of leaving
 * @property {() => number} [first]         which row to start on. Left out: the top one
 * @property {boolean} [restarts]           R restarts from here
 */
/**
 * @typedef {object} Ctx
 * @property {import('./settings.js').SettingsStore} settings
 * @property {(event: string, data?: any) => void} emit
 * @property {(page: string) => void} go    to another page of the unit
 * @property {(page: string) => void} open  the same, but nothing starts over there: the FRIEND page keeps its friend
 * @property {(then: (id: string) => void) => void} pickStage  show the list of stages and come back with one
 * @property {() => void} refresh           draw the page again that is up now
 * @property {() => { state: string, text: string }} mic
 * @property {() => import('../net/types').FriendView | null} friend  the last thing the game said about them
 * @property {() => { weak: boolean, away: boolean } | null} mate     what is wrong with them right now
 */

const other = (/** @type {Role} */ role) => (role === 'driver' ? 'navigator' : 'driver');
const hint = (keys, text) => h('span', null, keys, ' ', text);
const MOVE = () => hint([key(arrow('up')), key(arrow('down'))], 'MOVE');
const TURN = (text) => hint([key(arrow('left')), key(arrow('right'))], text);
/** The keys for a seat, as the inside of a <dl>. @param {Role} role */
export const controlList = (role) => CONTROLS[role].flatMap(([keys, what]) => [h('dt', null, keys.map(key)), h('dd', null, what)]);
/** The navigator's less common calls, two to a line. */
/** @param {string} [glass] Place.glass */
export const otherCalls = (glass = 'mud') => h('p', { class: 'cross-keys' }, OTHER_CALLS.map(([keys, what]) => h('span', null, keys.map((k) => (k === '-' ? 'to' : key(k))), what.replace('MUD', DIRT[glass] || DIRT.mud))));
const any = (list) => list[Math.floor(Math.random() * list.length)];

/** What the unit looks for while it starts up: when it gets to it (0..1), what it finds, and what it says once the game is ready. */
const SELF_TEST = [
  [0, 'SATELLITES', 'NONE'],
  [0, 'FRIENDS ONLINE', 'NONE'],
  [0.15, 'LEFT', 'FOUND'],
  [0.3, 'OTHER LEFT', 'STILL LOOKING', 'FOUND'],
  [0.55, 'SPARE MAN', 'WAKING UP', 'IN THE CAR'],
];
/** With a friend he is not needed. Unless they get out: then he climbs into the empty seat. */
const IN_CASE = 'IN THE BOOT';

/** @param {Ctx} ctx */
export function loadingPage({ settings }) {
  const label = h('p'), percent = h('b'), bar = h('i');
  const track = h('div', { class: 'track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-labelledby': 'lcd-title' }, bar);
  const tests = SELF_TEST.map(([, what, finds]) => h('p', { class: 'test' }, h('span', null, what), h('i'), h('span', null, finds)));
  const el = h('div', { class: 'page loading' }, h('div', null, tests), h('div', null, h('div', { class: 'now' }, label, percent), track));
  return {
    title: 'NO! THE OTHER LEFT!', note: 'ROM 1.02', rows: [], hints: [], back() {}, el,
    /** @param {number} fraction 0..1, or below 0 if it is not going to work @param {string} text what is happening, or what went wrong */
    set(fraction, text) {
      el.classList.toggle('broken', fraction < 0);
      percent.hidden = track.hidden = fraction < 0;
      if (fraction < 0) {
        label.textContent = text;
        tests.forEach((t) => { t.hidden = false; });
        tests[tests.length - 1].lastChild.textContent = 'WENT HOME';
        return;
      }
      const f = Math.min(1, Math.max(0, fraction || 0)), p = Math.round(f * 100);
      label.textContent = text || '';
      percent.textContent = `${p}%`;
      bar.style.width = `${p}%`;
      track.setAttribute('aria-valuenow', String(p));
      SELF_TEST.forEach(([from, , finds, finally_], i) => {
        tests[i].hidden = f < /** @type {number} */ (from);
        tests[i].lastChild.textContent = f > 0.9 && finally_ ? (finally_ === 'IN THE CAR' && settings.values.mate === 'friend' ? IN_CASE : finally_) : finds;
      });
    },
  };
}

/** @param {Ctx} ctx @returns {Page} */
export function menuPage({ settings, go, mic, refresh }) {
  const role = () => settings.values.role;
  const take = (/** @type {Role} */ r) => settings.set({ role: r });
  const sideways = (dir) => take(dir < 0 ? 'driver' : 'navigator'); // the seats are where they are in the car

  const start = { ...button([arrow('right'), 'START'], () => go(settings.values.mate === 'friend' ? 'friend' : 'stages'), { class: 'start' }), turn: sideways };

  const seats = seatChoice(role, take);
  const deal = h('p', { class: 'deal' });
  const mate = pickSetting(settings, 'mate', 'NEXT TO YOU', { ai: 'AI', friend: 'A FRIEND' });

  const skillName = h('span', { class: 'name' });
  const skillLine = h('p', { class: 'dim' });
  const skill = choice({ label: 'How good the AI is', options: [['rookie', 'ROOKIE'], ['mate', 'MATE'], ['works', 'WORKS']], get: () => settings.values.skill, set: (v) => settings.set({ skill: v }) });
  const skillBox = h('div', { class: 'box skill' }, h('div', { class: 'row' }, skillName, skill.el), skillLine);

  const shout = pickSetting(settings, 'mic', 'MICROPHONE', ON_OFF);
  const shoutLine = h('p', { class: 'dim' });
  const voice = h('div', { class: 'voice' }, shout.el, shoutLine);
  const listen = h('p', { class: 'dim' });

  const options = { ...button('SETTINGS', () => go('settings'), { class: 'plain' }), turn: sideways };
  const share = shareButton('SHARE', { class: 'plain' }, () => refresh());

  const page = {
    title: 'MAIN MENU', rows: [], back() {},
    hints: [TURN('SEAT'), MOVE(), hint(key('ENTER'), 'OK')],
    el: h('div', { class: 'page menu' },
      start.el,
      h('div', { class: 'box crew' }, h('h3', null, 'CREW'), seats.el, deal, mate.el),
      skillBox,
      h('div', { class: 'box ears' }, voice, listen),
      h('div', { class: 'foot' }, options.el, share.el)),
    sync() {
      const r = role(), ai = other(r), { mic: micOn, mate: next } = settings.values, { state, text } = mic(), alone = next === 'ai';
      seats.sync(next); mate.sync(); skill.sync(); shout.sync();
      deal.textContent = SEATS[r].you[next];
      skillBox.hidden = !alone;
      skillName.textContent = `AI ${SEATS[ai].name}`;
      skillLine.textContent = SKILLS[ai][settings.values.skill];
      voice.hidden = !alone || r !== 'navigator';       // with a friend that is sorted out on the FRIEND page
      listen.hidden = !voice.hidden;
      listen.textContent = TALK_LINES[next];
      if (!micOn && state !== 'unsupported') shoutLine.textContent = MIC_LINES.off;
      else if (state === 'blocked' && text) shoutLine.textContent = `${text} The keys still work.`;
      else if (state === 'heard') shoutLine.textContent = `Heard: ${text.toUpperCase()}`;
      else shoutLine.textContent = MIC_LINES[state === 'off' ? 'waiting' : state];
      page.rows = [start, seats, mate, ...(alone ? [skill] : []), ...(voice.hidden ? [] : [shout]), options, ...(share.offered ? [share] : [])];
    },
  };
  return page;
}

/**
 * A list of places to go. Whichever one the cursor is on shows itself above the list.
 * @param {Ctx} ctx @returns {Page & { choose(then: (id: string) => void): void }}
 */
export function stagesPage({ settings, emit, go, open }) {
  const card = postcard(), map = h('div', { class: 'map' }), about = h('p', { class: 'about' }), whose = h('p', { class: 'dim whose' });
  const list = h('div', { class: 'stage-list' });
  /** @type {any[]} */
  let stages = [], here = '';
  /** somebody else asked for a stage: where the answer goes instead of the start line @type {((id: string) => void) | null} */
  let answer = null;
  const leave = () => { if (answer) { answer = null; open('friend'); } else go('menu'); };
  const back = button('BACK', leave, { class: 'plain' });
  const show = (stage) => {
    card.el.hidden = !card.show(stage.id);
    map.replaceChildren(routeMap(routePoints(stage.route || stage.points || stage), card.el.hidden ? {} : { w: 250, h: 236, pad: 24 }));
    about.textContent = stage.about || '';
  };
  const page = {
    title: 'PICK A STAGE', note: '', rows: [back],
    hints: [MOVE(), hint(key('ENTER'), 'GO'), hint(key('ESC'), 'BACK')],
    el: h('div', { class: 'page stages' }, h('div', { class: 'brochure' }, card.el, map), about, list, h('div', { class: 'last' }, back.el, whose)),
    back: leave,
    choose(then) { answer = then; },
    /** The cursor starts on the stage that is waiting outside. */
    first: () => Math.max(0, stages.findIndex((s) => s.id === here)),
    enter(data) {
      if (data?.stages) stages = data.stages;
      if (data?.stage) here = data.stage;
      page.note = `${stages.length} FOUND`;
    },
    sync() {
      const { role } = settings.values, seat = answer ? 'friend' : role;
      whose.textContent = answer ? 'Best times: you two together.' : `Best times: you as ${SEATS[role].name.toLowerCase()}.`;
      const cards = stages.map((stage, i) => {
        const time = settings.best(stage.id, seat);
        return button([
          h('span', { class: 'num' }, String(i + 1).padStart(2, '0')), h('b', null, stage.name),
          h('span', { class: 'length' }, `${km(stage.length)} KM`), h('span', { class: 'best' }, time ? clock(time) : '-:--.--'),
        ], () => { if (answer) { const say = answer; answer = null; open('friend'); say(stage.id); } else emit('start', { stage: stage.id, role }); }, { class: 'stage-row' });
      });
      list.replaceChildren(...cards.map((c) => c.el));
      page.rows = [...cards, back];
      if (stages.length) show(stages[page.first()]);
    },
    on(row) { const i = page.rows.indexOf(row); if (stages[i]) show(stages[i]); },
  };
  return page;
}

/** @param {Ctx} ctx @returns {Page} */
export function settingsPage({ settings, go, friend }) {
  const percent = (v) => (v ? String(Math.round(v * 100)) : 'OFF');
  const slide = (k, label, show, help) => ({ ...slideSetting(settings, k, label, show), help });
  const pick = (k, label, words, help) => ({ ...pickSetting(settings, k, label, words), help });
  const groups = [
    ['SOUND', [
      slide('volGame', 'GAME', percent, 'Engine, gravel, door, regret.'),
      slide('volMusic', 'MUSIC', percent, 'Eurobeat. Obviously.'),
      slide('volVoice', 'VOICES', percent, 'Turning this down is how trees happen.'),
      slide('volMenu', 'MENU', percent, 'Bleeps.'),
      pick('mic', 'MICROPHONE', ON_OFF, 'As navigator: shout your calls. Keys still work.'),
    ]],
    ['LOOKING', [
      slide('sensitivity', 'LOOK SPEED', (v) => v.toFixed(1), 'How fast your head turns.'),
      pick('invertY', 'INVERT UP / DOWN', ON_OFF, 'For pilots.'),
      slide('fov', 'FIELD OF VIEW', String, 'More view, or more windscreen.'),
      slide('headMotion', 'HEAD MOTION', percent, 'Turn it down if the road makes you queasy.'),
      pick('blur', 'SPEED BLUR', ON_OFF, 'Trees go soft at the edges when you go fast. Never with LOW graphics.'),
      pick('helmet', 'HELMET', ON_OFF, 'The rim of your own. Off: you still wear one.'),
    ]],
    ['PICTURE', [
      // not a saved setting: the browser forgets it with the page
      ...(canFill() ? [{ ...named('FULL SCREEN', choice({ label: 'FULL SCREEN', options: [[true, 'ON'], [false, 'OFF']], get: isFull, set: fill })), help: 'Or press F, any time.' }] : []),
      pick('quality', 'QUALITY', { auto: 'AUTO', low: 'LOW', medium: 'MID', high: 'HIGH' }, () => (friend?.()?.stage === 'together' ? 'Lower it if the picture stutters. With a friend: from the next map on.' : 'Lower it if the picture stutters.')),
      pick('fpsCap', 'FPS CAP', { 0: 'OFF', 30: '30', 60: '60', 120: '120' }, 'For quiet laptops.'),
      pick('subtitles', 'SUBTITLES', ON_OFF, 'Read the shouting.'),
    ]],
    ['THE CAR', [
      pick('mud', 'MUD', ON_OFF, 'Or snow, dust, gulls. Off: a clean screen and a boring road.'),
      pick('door', 'DOOR', ON_OFF, 'Off: it stays shut. Nobody will know.'),
      pick('tabletTheme', 'TABLET', { dark: 'DARK', light: 'LIGHT' }, 'What colour the map is.'),
    ]],
  ];
  globalThis.document?.addEventListener?.('fullscreenchange', () => page.sync());
  const back = { ...button('BACK', () => page.back(), { class: 'plain' }), help: 'Saved already.' };
  const help = h('p', { class: 'dim' });
  const page = {
    title: 'SETTINGS', note: '',
    rows: [...groups.flatMap(([, rows]) => /** @type {any[]} */ (rows)), back],
    hints: [MOVE(), TURN('CHANGE'), hint(key('ESC'), 'BACK')],
    el: h('div', { class: 'page settings' },
      h('div', { class: 'groups' }, groups.map(([name, rows]) => h('div', { class: 'group' }, h('h3', null, name), /** @type {any[]} */ (rows).map((r) => r.el)))),
      h('div', { class: 'last' }, back.el, help)),
    back: () => go('menu'),
    sync() { for (const r of page.rows) r.sync?.(); },
    /** @param {any} row the one the player is on */
    on(row) { help.textContent = (typeof row?.help === 'function' ? row.help() : row?.help) || ''; },
  };
  return page;
}

/** @param {Ctx} ctx @returns {Page} */
export function pausedPage({ settings, emit, go, friend, mate }) {
  const words = ['RESUME', 'RESTART', 'SETTINGS', 'SWAP SEATS', 'BACK TO MENU'];
  const act = [() => emit('resume'), () => emit('restart'), () => go('settings'), () => emit('swap'), () => emit('menu')];
  const small = words.map(() => h('small'));
  const rows = words.map((word, i) => button([arrow('right'), word, small[i]], act[i], { class: 'big' }));
  // this is where people come to look up the keys
  const keys = h('dl', { class: 'keys' }), more = h('div', null, otherCalls());
  /** by: who stopped the car. together: a friend is in it @type {{ by?: 'me' | 'mate', together?: boolean }} */
  let now = {};
  const page = {
    title: 'PAUSED', note: '', rows, restarts: true,
    hints: [hint(key('ESC'), 'BACK TO THE ROAD'), hint(key('R'), 'RESTART')],
    el: h('div', { class: 'page paused' }, h('div', { class: 'list' }, rows.map((r) => r.el)), h('div', { class: 'lookup' }, keys, more)),
    back: () => emit('resume'),
    /** @param {string} glass what lies on the road here: Place.glass */
    place(glass) { more.replaceChildren(otherCalls(glass)); },
    /** Coming back from the settings, or from new graphics, it is still the same pause. */
    enter(data) { if (data && 'together' in data) now = data; },
    sync() {
      const { role } = settings.values, drives = role === 'driver', gone = friend()?.stage === 'gone', both = now.together && !gone;
      page.note = both ? (now.by === 'mate' ? 'BY YOUR FRIEND' : 'BY YOU') : now.together ? 'YOUR FRIEND IS GONE' : 'ENGINE STILL HOT';
      const swap = drives ? (both ? 'you read, they drive' : 'you read, he drives') : both ? 'you drive, they read' : 'you drive, he reads';
      // whatever you press here happens to two people, and either of you may press it
      const notes = both ? [mate()?.away ? 'they are in another window' : 'for both of you', 'for both of you', 'only yours', swap, 'both of you'] : [now.together ? 'with the AI' : '', '', '', swap, ''];
      small.forEach((el, i) => { el.textContent = notes[i]; });
      keys.replaceChildren(...controlList(role), ...(drives ? [] : [h('dt', null, key('A')), h('dd', null, 'soft left. Tap: left, HARD, U-turn')]));
      more.hidden = drives;
    },
  };
  return page;
}

/** Rows that stand next to each other, so left and right work as well as up and down. @param {Row[]} rows */
export const sideBySide = (rows) => rows.forEach((r, i) => { r.turn = (dir) => rows[i + dir]?.target().focus(); });

/** @param {Ctx} ctx @returns {Page} */
export function finishedPage({ settings, emit }) {
  const tally = createTally();
  const time = h('p', { class: 'time' }), against = h('p', { class: 'against' }), remark = h('p', { class: 'dim' });
  const crew = h('dl', { class: 'crew-list' });
  let next = '';
  const again = button([key('R'), 'RESTART'], () => emit('restart'), { class: 'act' }), onward = button('NEXT STAGE', () => emit('start', { stage: next, role: settings.values.role }), { class: 'act' });
  const swap = button('SWAP SEATS', () => emit('swap'), { class: 'act' }), menu = button([key('ESC'), 'MENU'], () => emit('menu'), { class: 'act' });
  const page = {
    title: 'FINISHED', note: 'ALL WHEELS PRESENT', rows: [again], restarts: true, hints: [TURN('MOVE'), hint(key('ENTER'), 'OK')],
    el: h('div', { class: 'page finished' }, h('div', null, time, against, remark), crew, tally.el, h('div', { class: 'acts' }, [again, onward, swap, menu].map((r) => r.el))),
    back: () => emit('menu'),
    /** next: id of the stage after this one, if there is any */
    enter(data = {}) {
      next = data.next || '';
      onward.el.hidden = !next;
      page.rows = next ? [again, onward, swap, menu] : [again, swap, menu];
      sideBySide(page.rows);
      const { time: t, best = t, previous = null, isNew = false, role = settings.values.role, crew: names = {}, calls = null, together = false } = data;
      const who = (r) => (names[r] || (r === role ? 'you' : together ? 'friend' : 'AI')).toUpperCase();
      tally.set(who('driver') === 'AI' ? calls : null);
      const gap = previous === null ? null : t - previous;
      time.textContent = clock(t);
      against.replaceChildren(...(previous === null ? ['FIRST TIME DOWN'] : [
        isNew ? 'WAS ' : 'BEST ', clock(isNew ? previous : best), h('b', { class: gap < 0 ? 'won' : null }, `${gap < 0 ? '-' : '+'}${Math.abs(gap).toFixed(2)}`)]));
      remark.textContent = previous === null ? FINISH_LINES.first : any([...(isNew ? FINISH_LINES.best : FINISH_LINES.slower), ...(together ? FINISH_LINES.friend : [])]);
      const NAMES = { AI: `AI, ${settings.values.skill.toUpperCase()}`, FRIEND: 'YOUR FRIEND' };
      crew.replaceChildren(...['driver', 'navigator'].flatMap((r) => [
        h('dt', null, SEATS[r].name),
        h('dd', { class: r === role ? 'me' : null }, NAMES[who(r)] || who(r))]));
    },
  };
  return page;
}
