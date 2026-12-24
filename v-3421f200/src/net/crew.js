// Two people, one session: who sits where, who says what happens next, and small messages that have to arrive exactly
// once over a line that promises nothing. The contract is in types.d.ts, the idea in docs/TWO_PLAYERS.md.
//
//   const crew = createCrew(link, { seat: 'driver', first, options: () => ({ mud, door, seed }) });
//   crew.on('start', ({ run, fresh, options }) => …);
//   crew.car(pack(run)); crew.update(now);          // every frame, in every state, in this order
//
// Three rules do all the work:
//  - A packet is the whole truth about its sender. One that has been overtaken by a newer one is thrown away.
//  - A letter has a number and goes into every packet until the other side says that it has read that number.
//  - Only the driver's computer gives orders. An order has a number too, and says how things are from now on rather
//    than what to change. The navigator's computer sends a wish and the number of the newest order it knew. If there
//    has been another one since, the wish was meant for a picture that is gone, and it is dropped.
import { CABIN } from '../core/layout.js';

/** @typedef {import('../types').Role} Role */
/** @typedef {import('../types').RunOptions} RunOptions */
/** @typedef {import('./types').Crew} Crew */
/** @typedef {import('./types').Link} Link */
/** @typedef {import('./types').Packet} Packet */
/** @typedef {import('./types').Letter} Letter */
/** @typedef {'start' | 'again' | 'swap' | 'pause' | 'resume' | 'lobby'} Order */

/** Goes up when an old page and a new one would misunderstand each other. */
export const PROTOCOL = 2;

const GAP = 1000 / 30;      // ms between two packets
const LIMIT = 3600;         // bytes of JSON in a packet
const LETTER = 3200;        // bytes in a single letter
const WEAK = 1500;          // ms of silence before we say so
const GONE = 8000;          // ms of silence before the friend counts as gone
const HUNG = 60000;         // ... if their computer is still there and only the page is busy. A slow laptop builds a map in one go
const BRIEF = 700;          // ms. Nobody has to be told about something that is over by then
const BLINK = 300;          // ms. Nobody reacts to a new picture any faster, so a press this soon was meant for the old one

// ---------------------------------------------------------------- a heartbeat that does not doze off with the tab
const BEAT = 250;           // ms
/** @type {Set<() => void>} */
const hearts = new Set();
let stopHeart = () => {};

/**
 * Calls fn about four times a second, in a hidden tab as well. Browsers slow the timers of a hidden page down to one a
 * second and after five minutes to one a minute, which is just when you are in another window telling your friend to
 * hurry up. The timers of a worker they leave alone.
 * @param {() => void} fn @returns {() => void} call it to stop
 */
export function onBeat(fn) {
  const mine = () => fn();
  hearts.add(mine);
  if (hearts.size === 1) stopHeart = startHeart();
  return () => { if (hearts.delete(mine) && !hearts.size) stopHeart(); };
}

function startHeart() {
  let last = -Infinity, url = '';
  /** @type {Worker | null} */
  let worker = null;
  const beat = () => {
    const now = performance.now();
    if (now - last < BEAT / 2) return;                 // both timers are running, and either may be late
    last = now;
    for (const fn of [...hearts]) safely(fn);
  };
  const timer = /** @type {any} */ (setInterval(beat, BEAT));
  timer.unref?.();                                     // in node: do not keep a finished test waiting
  try {
    url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${BEAT})`], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = beat;
  } catch { /* no workers here. The page's own timer has to do */ }
  return () => { clearInterval(timer); worker?.terminate(); URL.revokeObjectURL(url); };
}

// ---------------------------------------------------------------- small things
/** Somebody else's code. Whatever goes wrong in there must not stop the game. */
export function safely(fn) { try { return fn(); } catch (e) { console.error('two players:', e); return undefined; } }

const utf8 = new TextEncoder();
/** Bytes on the way. A link may have to put it in a string, where a backslash and an apostrophe weigh double (see links/claude.js). */
const size = (value) => { const text = JSON.stringify(value) ?? ''; return utf8.encode(text).length + (text.match(/['\\]/g)?.length ?? 0); };

const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
const isCount = (x) => Number.isSafeInteger(x) && x >= 0;
const within = (x, lo, hi) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : 0);
/** @returns {[number, number]} */
const gaze = (look) => [within(look?.[0], -Math.PI, Math.PI), within(look?.[1], -Math.PI / 2, Math.PI / 2)];

/** @returns {RunOptions} */
const cleanOptions = (o) => ({
  mud: o?.mud !== false, door: o?.door !== false, seed: Math.trunc(within(o?.seed, 0, 2 ** 31)) || 1,
  ...(typeof o?.stage === 'string' && /^\w{1,24}$/.test(o.stage) ? { stage: o.stage } : {}),
});
const TASKS = ['tablet', 'reach', 'knob', 'door', 'brace', 'point'];
/** These numbers move a hand in the driver's car, so they had better be numbers. @returns {import('./types').NavPacket} */
const cleanNav = (p) => ({
  r: p.r, grabs: p.grabs, knob: p.knob === 1 ? 1 : 0, door: Number.isFinite(p.door) ? within(p.door, -0.05, CABIN.doorMaxAngle) : null,
  look: gaze(p.look), task: TASKS.includes(p.task) ? p.task : 'brace', brace: within(p.brace, 0, 1),
});

/** Orders that undo or repeat each other. Two of a family in a blink are two people with the same idea. */
const family = (/** @type {string} */ what) => (what === 'pause' || what === 'resume' ? 'pause' : what === 'lobby' ? 'lobby' : 'run');

// ---------------------------------------------------------------- the crew
/**
 * @param {Link} link
 * @param {object} o
 * @param {Role} o.seat                  the one this player would like
 * @param {boolean} o.first              from Finder.onLink. Decides when both would like the same one
 * @param {() => RunOptions} [o.options] mud, door and seed of the next run. Asked on the computer that gives the order
 * @param {() => number} [o.clock]       ms, the same clock as the `now` of update()
 * @param {typeof onBeat} [o.beat]       for tests
 * @param {any} [o.page]                 for tests
 * @returns {Crew}
 */
export function createCrew(link, { seat, first, options = () => ({ mud: true, door: true, seed: Math.random() * 1e9 }), clock = () => performance.now(), beat = onBeat, page = globalThis }) {
  // 'me' and 'mate' mean something else on each computer. An order has to read the same on both.
  const ME = first ? 1 : 2, MATE = 3 - ME;
  const mate = { ready: false, away: false, busy: false, lag: 0, weak: false };
  let together = false, over = false;
  let building = false;                    // from an order until the next frame: this page may have to build another place first
  let theirs = { busy: false, since: 0 };  // the same over there, as far as we have been told

  // ---------------------------------------------------------------- events
  /** @type {Record<string, Set<any>>} */
  const ears = {};
  /** @type {[string, any[]][]} */
  const bells = [];
  let ringing = false;
  /** Whoever is told about one thing may press the button for the next. That one waits its turn. */
  function emit(/** @type {string} */ event, /** @type {any[]} */ ...args) {
    if (over && event !== 'gone') return;  // one of them has just left
    bells.push([event, args]);
    if (ringing) return;
    ringing = true;
    for (let b = bells.shift(); b; b = bells.shift()) for (const fn of [...(ears[b[0]] || [])]) safely(() => fn(.../** @type {any} */ (b)[1]));
    ringing = false;
  }

  // ---------------------------------------------------------------- what happens, and who says so
  let run = 0, runs = 0;                   // the current one, and how many there have been
  let ready = false, went = false, paused = false;
  let orders = 0;                          // number of the newest order
  let last = { family: '', at: -Infinity };

  /** What can be asked for at the moment. No prototype: the names come from the other computer. */
  const possible = /** @type {Record<string, () => boolean>} */ ({
    __proto__: null,
    start: () => run === 0, again: () => run > 0, lobby: () => run > 0,
    pause: () => run > 0 && !paused, resume: () => paused,
    swap: () => true,
  });

  /** One of my own buttons. */
  function wish(/** @type {Order} */ what) {
    if (over || !together || !possible[what]()) return;
    // "Pause!", and both of you hit the key. The second press must not take the pause off again.
    if (family(what) === last.family && clock() - last.at < BLINK) return;
    if (seat === 'driver') order(what, ME); else post('?' + what, orders);
  }

  /** Only ever in the driver's seat. by: whose idea it was */
  function order(/** @type {string} */ what, /** @type {number} */ by) {
    if (!possible[what]()) return;
    const anew = what === 'start' || what === 'again' || (what === 'swap' && run > 0);
    /** @type {any} */
    const o = { o: orders + 1, by, driver: what === 'swap' ? MATE : ME, run: what === 'lobby' ? 0 : anew ? runs + 1 : run };
    if (anew) o.options = cleanOptions(safely(options));
    post('!' + what, o);
    if (anew) send(clock());               // at once: what follows may keep this computer busy for seconds, building another place
    obey(what, o);
  }

  /** An order takes effect. The same few lines on both computers, so the same things happen on both. */
  function obey(/** @type {string} */ what, /** @type {any} */ o) {
    const before = seat, anew = family(what) === 'run' && o.run > 0;
    orders = o.o;
    last = { family: family(what), at: clock() };
    seat = o.driver === ME ? 'driver' : 'navigator';
    if (anew || what === 'lobby') {
      run = o.run; runs = Math.max(runs, run);
      ready = went = paused = mate.ready = false;
      carNow = navNow = null;              // news of the run before
      if (anew) { building = true; theirs = { busy: true, since: clock() }; }        // both of us, until we hear otherwise
    } else if (what !== 'swap') paused = what === 'pause';
    if (seat !== before) emit('seats', seat);
    if (anew) emit('start', { run, fresh: what !== 'again', options: { ...o.options } });
    else if (what === 'pause') emit('pause', o.by === ME ? 'me' : 'mate');
    else if (what === 'resume' || what === 'lobby') emit(what);
    go();
  }

  /** Both have pressed R. */
  function go() {
    if (seat !== 'driver' || !run || !ready || !mate.ready || paused || went) return;
    went = true;
    emit('go');
  }

  // ---------------------------------------------------------------- letters
  /** @type {{ letter: Letter, bytes: number }[]} written and not confirmed yet, oldest first */
  let mail = [];
  let written = 0, read = 0;               // my newest letter, and the newest of theirs that I have read

  function post(/** @type {string} */ kind, /** @type {any} */ data = undefined) {
    // a copy: it may have to be sent many times, and whoever wrote it may go on using the object
    /** @type {Letter | undefined} */
    const letter = safely(() => JSON.parse(JSON.stringify(data === undefined ? [written + 1, kind] : [written + 1, kind, data])));
    if (!letter || size(letter) > LETTER) { console.warn(`two players: "${kind}" is too big for a letter`); return; }
    mail.push({ letter, bytes: size(letter) + 1 });
    written++;
    if (asleep()) send(clock());           // there is no frame coming along to do it
  }

  function open(/** @type {string} */ kind, /** @type {any} */ data) {
    const what = kind.slice(1);
    if (kind === '!bye') end('left');
    else if (kind[0] === '?') { if (what in possible && data === orders && seat === 'driver') order(what, MATE); }
    else if (kind[0] !== '!') emit('letter', kind, data);
    else if (what in possible && isObject(data) && isCount(data.o) && data.o > orders && isCount(data.run) && (data.driver === 1 || data.driver === 2)) {
      obey(what, { o: data.o, by: data.by, driver: data.driver, run: data.run, options: cleanOptions(data.options) });
    }
  }

  // ---------------------------------------------------------------- packets
  /** @type {import('./types').CarPacket | null} */
  let carNow = null;
  /** @type {import('./types').NavPacket | null} */
  let navNow = null;
  let sent = 0, sentAt = -Infinity, stamp = 0, due = -Infinity;
  /** @type {{ n: number, t: number, at: number } | null} the newest packet from the other side, and when it came */
  let heard = null;
  let silence = 0, checked = clock();      // ms, and the last time somebody looked
  let idle = 0;                            // heartbeats since the last frame

  const hidden = () => page.document?.hidden === true;
  /** Nobody is drawing this page. */
  const asleep = () => hidden() || idle >= 2;

  /** @returns {Packet} */
  function pack() {
    /** @type {any} */
    const p = {
      v: PROTOCOL, n: ++sent, t: stamp, e: heard && [heard.t, Math.max(0, Math.round(clock() - heard.at))], a: read, m: [],
      // no frames for three seconds is as good as gone from the room, whatever the browser says about the tab
      c: { seat, run, ready, paused, away: hidden() || idle >= 12, ...((building || (!hidden() && idle >= 4)) && { busy: true }) },
    };
    let room = LIMIT - size(p);
    const enclose = (/** @type {number} */ upTo) => {
      for (const m of mail.slice(p.m.length, upTo)) { if (m.bytes > room) return; p.m.push(m.letter); room -= m.bytes; }
    };
    const add = (/** @type {string} */ key, /** @type {any} */ value) => {
      if (!value) return;
      const bytes = safely(() => size(value)) + key.length + 4;
      if (bytes <= room) { p[key] = value; room -= bytes; }
    };
    enclose(1);                            // first of all the oldest letter, or an order could be stuck behind the mud for ever
    if (run && seat === 'driver') add('car', carNow);
    if (run && seat === 'navigator') add('nav', navNow);
    if (together && !over) add('w', safely(() => crew.voice?.out()));
    enclose(Infinity);
    return p;
  }

  function send(/** @type {number} */ at) {
    stamp = Math.max(stamp, Math.round(at));
    sentAt = clock();
    safely(() => link.send(pack()));
  }

  /** @param {Packet} p whatever the other side has sent. Anybody can send anything */
  function receive(p) {
    if (over || !isObject(p) || !isCount(p.n) || !Number.isFinite(p.v)) return;
    if (p.v !== PROTOCOL) { end('version'); return; }
    if (heard && p.n <= heard.n) return;                             // overtaken, or here for the second time
    if (!Number.isFinite(p.t) || !isObject(p.c) || (p.c.seat !== 'driver' && p.c.seat !== 'navigator')) return;
    const at = clock();
    heard = { n: p.n, t: p.t, at };
    checked = at; silence = 0;
    if (Array.isArray(p.e)) measure(at - p.e[0] - p.e[1]);
    if (isCount(p.a)) mail = mail.filter((m) => m.letter[0] > p.a);

    if (!together) {
      if (first && !Array.isArray(p.e)) return;                      // they have not heard us yet, so there is nothing to agree on
      together = true;
      if (!first) seat = p.c.seat === 'driver' ? 'navigator' : 'driver';       // the first one chooses. Often enough that is no loss
      emit('seats', seat);
    }
    for (const letter of Array.isArray(p.m) ? p.m : []) {
      if (!Array.isArray(letter) || letter[0] !== read + 1) continue;
      read++;
      if (typeof letter[1] === 'string') open(letter[1], letter[2]);
      if (over) return;
    }
    mate.away = p.c.away === true;
    mate.ready = p.c.ready === true && run > 0 && p.c.run === run;
    if (p.c.run === run && theirs.busy !== (p.c.busy === true)) theirs = { busy: !theirs.busy, since: at };
    news();
    go();
    if (over) return;
    const { car, nav, w } = p;
    if (run && seat === 'navigator' && isObject(car) && car.r === run) safely(() => crew.onCar?.({ ...car, look: gaze(car.look) }, p.t));
    if (run && seat === 'driver' && isObject(nav) && nav.r === run && isCount(nav.grabs)) safely(() => crew.onNav?.(cleanNav(nav)));
    if (isObject(w) && isCount(w.n) && Array.isArray(w.f)) safely(() => crew.voice?.in(w));
    // Nobody slows down the arrival of messages, not even in a hidden tab. If our own clock hardly ticks, use theirs:
    // now and then to say that we are still here, and as fast as ever while there is a letter to be delivered.
    if (!over && asleep() && at - sentAt >= (mail.length ? GAP : 200)) send(at);
  }

  /** Half the way there and back. */
  function measure(/** @type {number} */ trip) {
    if (!Number.isFinite(trip)) return;
    const lag = within(trip / 2, 0, 9999);
    mate.lag = mate.lag ? mate.lag + (lag - mate.lag) * 0.08 : lag;
  }

  // ---------------------------------------------------------------- silence
  /** Only time that this computer was awake for counts, or opening the laptop again would end the session. */
  function listen() {
    const at = clock();
    silence += within(at - checked, 0, 1000);
    checked = at;
    if (silence > (hung(GONE) ? HUNG : GONE)) end('lost'); else news();
  }
  /** They say nothing. Is it only their page? Some links can tell (see Link.silence), with the others their last word counts. */
  const hung = (/** @type {number} */ within) => (link.silence === undefined ? theirs.busy : link.silence < within);

  let told = 'false false false false', toldLag = 0, toldAt = -Infinity;
  function news() {
    mate.weak = silence > WEAK;
    mate.busy = mate.weak ? hung(WEAK) : theirs.busy && clock() - theirs.since > BRIEF;
    if (!together) return;
    const text = `${mate.ready} ${mate.away} ${mate.weak} ${mate.busy}`;
    const drift = Math.abs(mate.lag - toldLag) > Math.max(10, toldLag * 0.2) && clock() - toldAt > 1000;
    if (text === told && !drift) return;
    told = text; toldLag = mate.lag; toldAt = clock();
    emit('mate');
  }

  function tick() {
    idle++;
    listen();
    if (!over && asleep() && clock() - sentAt >= 200) send(clock());
  }

  // ---------------------------------------------------------------- the end
  function end(/** @type {'left' | 'lost' | 'version'} */ why) {
    if (over) return;
    over = true;
    stopBeat();
    page.document?.removeEventListener?.('visibilitychange', wake);
    page.removeEventListener?.('pagehide', crew.leave);
    if (why === 'version') tellThem(); else safely(() => link.close());
    emit('gone', why);
  }

  /** Their page may not have heard from ours yet. Without our number they would sit there until they give up. */
  function tellThem() {
    let times = 8;
    const stop = beat(() => { if (times-- > 0) send(clock()); else { stop(); safely(() => link.close()); } });
    send(clock());
  }

  const wake = () => { if (!over) send(clock()); };     // the tab was hidden or is back: say so at once

  /** @type {Crew} */
  const crew = {
    get seat() { return seat; },
    get run() { return run; },
    get ready() { return ready; },
    mate,
    on(event, fn) { (ears[event] ||= new Set()).add(fn); return () => { ears[event].delete(fn); }; },
    update(now) {
      if (over) return;
      idle = 0; building = false;
      listen();
      const at = Math.abs(now - clock()) < 1000 ? now : clock();     // the time of this frame, unless it is on some other clock
      if (over || at + 2 < due) return;
      due = Math.max(due + GAP, at + GAP / 2);                       // 30 a second on any screen, and no rush to catch up
      send(at);
    },
    start: () => wish('start'),
    again: () => wish('again'),
    swap: () => wish('swap'),
    pause: () => wish('pause'),
    resume: () => wish('resume'),
    lobby: () => wish('lobby'),
    leave() {
      if (over) return;
      post('!bye');
      send(clock());
      end('left');
    },
    setReady() {
      if (over || !run || ready) return;
      ready = true;
      go();
    },
    car(p) { carNow = p; },
    nav(p) { navNow = p; },
    onCar: null,
    onNav: null,
    tell(kind, data) {
      if (over) return;
      if (typeof kind === 'string' && !/^[!?]/.test(kind)) post(kind, data);
      else console.warn(`two players: a letter cannot be called "${kind}"`);
    },
    voice: null,
  };

  const stopBeat = beat(tick);
  page.document?.addEventListener?.('visibilitychange', wake);
  page.addEventListener?.('pagehide', crew.leave);
  link.onPacket = receive;
  link.onLost = (why) => end(why === 'left' ? 'left' : 'lost');
  return crew;
}
