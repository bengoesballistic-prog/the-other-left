// Meeting a friend on claude.ai. There is no server of ours, and the page may not call anybody else's. What there is: the
// artifact's "room", everybody who has this page open right now. Each of them can hang up one small note that all the
// others see, their presence. The newest one wins, about 30 times a second, up to 4 kB. That is enough for two seats.
//
// Our note has two fields:
//   crew   a card that says whether I am looking for somebody, and whom I mean. This is how two people find each other
//   p      the newest packet for my friend, as text. It hangs in the lobby until both of us are in a room of our own.
//          If that never works out it simply stays there
//
// How two people agree, with nothing but cards. One of them was here first.
//   the later one    to: first   step 0    "Shall we?"
//   the first one    to: later   step 1    "Yes."
//   the later one    to: first   step 2    "Off we go."
//   the first one    to: later   step 2    and hands over the link. The later one sees that and does the same
// You only ever ask somebody who came before you, so nobody waits in a circle. And if there is somebody else to turn to,
// nobody waits longer than a few seconds: a tab can close in the middle of a word, and the room may take its time to notice.
import { PROTOCOL, onBeat, safely } from '../crew.js';

/** @typedef {import('../../types').Role} Role */
/** @typedef {import('../types').Link} Link */
/** @typedef {import('../types').Finder} Finder */
/** @typedef {import('../types').FinderState} FinderState */
/** @typedef {import('../types').LinkKind} LinkKind */
/** @typedef {{ peer: string, kind: string, sameTab: boolean, presence: Readonly<Record<string, any>> }} Peer */
/**
 * The part of the room that is used here. What `await claude.use('room')` gives, and join() inside it.
 * @typedef {object} Room
 * @property {(patch: Record<string, any>) => Promise<void>} presence
 * @property {() => readonly Peer[]} peers
 * @property {(fn: (change?: any) => void, onError?: (e: { code: string }) => void) => () => void} onPeers
 * @property {() => boolean} connected
 * @property {(name: string) => Promise<Room>} [join]
 * @property {() => Promise<void>} [leave]
 */
/**
 * step -1: not looking for anybody any more. k counts the changes, t is when they came. den: the name of the room of our
 * own, and first: who has thought of it. They are the first of the two, whatever happens on the way.
 * @typedef {{ v: number, k: number, t: number, seat: Role, to: string | null, step: number, den: string | null, first: string | null }} Card
 */

const SLOW = 12000;         // ms until we say that the room does not turn up. It still may
const SETTLE = 1500;        // ms it takes the room to say who is in it
const PATIENCE = 4000;      // ms for an answer, if there is somebody else to turn to
const SULK = 10000;         // ms in which somebody who did not answer is not asked again
const BLINK = 2000;         // ms. The connection comes and goes. Shorter than this is nothing
const MISSING = 5000;       // ms after which a friend who has vanished from the room has closed the page

const within = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// ---------------------------------------------------------------- notes
/** Ask the room for something. It may say no for all sorts of reasons, and none of them may reach the game. */
function please(/** @type {() => any} */ ask) {
  const grumble = (e) => { if (e?.code === 'invalid_argument') console.warn('two players: the room will not take this', e.message); };
  try { Promise.resolve(ask()).catch(grumble); } catch (e) { grumble(e); }
}
/** Hang up a note. If this one is not taken, there will be another in a moment. */
const hang = (/** @type {Room} */ room, /** @type {Record<string, any>} */ patch) => please(() => room.presence(patch));
/** @param {Room | null} room a room of our own */
const leave = (room) => please(() => room?.leave?.());

/** A packet is full of quotes, and inside a string every one of them costs two bytes. Apostrophes cost one. Works both ways. */
const swapQuotes = (/** @type {string} */ s) => s.replace(/["']/g, (c) => (c === '"' ? "'" : '"'));
/** As text, because nobody says how deep an object may be. */
const fold = (packet) => swapQuotes(JSON.stringify(packet));
const unfold = (text) => { try { return JSON.parse(swapQuotes(text)); } catch { return null; } };

/** Somebody's card, if that is what it is. Anybody can hang up anything. @returns {Card | null} */
function readCard(c) {
  if (typeof c !== 'object' || c === null || !Number.isFinite(c.v)) return null;
  if (c.v === PROTOCOL && (!Number.isFinite(c.t) || ![-1, 0, 1, 2].includes(c.step))) return null;
  return {
    v: c.v, k: c.k, t: c.t, step: c.step, seat: c.seat === 'navigator' ? 'navigator' : 'driver',
    to: typeof c.to === 'string' ? c.to : null, first: typeof c.first === 'string' ? c.first : null,
    den: typeof c.den === 'string' && /^[a-z0-9][a-z0-9_.-]{0,47}$/.test(c.den) ? c.den : null,
  };
}

// ---------------------------------------------------------------- finding each other
/**
 * What my card should say next. No clock and no room in here, so that everything can happen to it in every order.
 * @param {Card & { peer: string }} me
 * @param {(Card & { peer: string, shy?: boolean })[]} others  everybody else's. shy: did not answer, and has said nothing since
 * @param {boolean} tired  I have waited long enough
 * @param {() => string} den  a name for a room of our own, never the same twice
 * @returns {{ to: string | null, step: number, den: string | null, first: string | null } | 'agreed' | null}  null: leave it as it is
 */
export function answer(me, others, tired, den) {
  const before = (a, b) => a.t < b.t || (a.t === b.t && a.peer < b.peer);
  const x = others.find((o) => o.peer === me.to), mutual = x?.to === me.peer;
  const yes = (o) => ({ to: o.peer, step: 1, den: den(), first: me.peer }), offWeGo = (o) => ({ to: o.peer, step: 2, den: o.den, first: o.first });

  if (me.step === 0) {
    // Even one we had given up on, if it is news: they mean us, and are waiting. An old yes may hang there from a closed tab
    const theyWill = others.find((o) => o.to === me.peer && o.step === 1 && !o.shy);
    if (theyWill) return offWeGo(theyWill);
    if (mutual && x.step === 0 && before(me, x)) return yes(x);               // both asked. The first one says yes
    if (x?.step === 0 && before(x, me) && !tired) return null;                // give them a moment
  } else if (!x) {
    if (!tired) return null;                                                  // gone, or just a blink?
  } else if (mutual) {
    // The name of the room tells which yes is meant: cards take their time, and this may be the answer to an earlier one
    if (x.step === 2 && x.den === me.den) return 'agreed';
    if (x.step === 1 && x.den !== me.den && (me.step === 2 || before(x, me))) return offWeGo(x);
    if (x.step >= me.step - 1 && !tired) return null;                         // our answer is still on its way
  }

  // Nobody yet, or not any more. If you can choose, take somebody who wants the other seat, then whoever came first.
  const best = (list) => list.sort((a, b) => Number(a.seat === me.seat) - Number(b.seat === me.seat) || (before(a, b) ? -1 : 1))[0];
  const free = others.filter((o) => o.step === 0 && !o.shy);
  const asker = best(free.filter((o) => o.to === me.peer));
  if (asker) return yes(asker);
  const host = best(free.filter((o) => o.to === null && before(o, me)));
  if (host) return { to: host.peer, step: 0, den: null, first: null };
  return me.to === null ? null : { to: null, step: 0, den: null, first: null };
}

/**
 * Finds a friend in a room and hands over a link to them.
 * @param {object} o
 * @param {LinkKind} o.kind
 * @param {() => Promise<Room | null>} o.enter  null: there is no room here, and there never will be
 * @param {(room: Room) => void} [o.exit]       when neither the search nor a link needs it any more
 * @param {() => number} [o.clock]
 * @param {() => number} [o.today]              the time on the wall, which is roughly the same for everybody
 * @param {typeof onBeat} [o.beat]              for tests
 * @returns {Finder}
 */
export function createRoomFinder({ kind, enter, exit = () => {}, clock = () => performance.now(), today = () => Date.now(), beat = onBeat }) {
  /** @type {Room | null} */
  let room = null;
  /** @type {Card | null} mine, for as long as I am looking */
  let card = null;
  /** @type {Link | null} */
  let link = null;
  let search = 0;                                      // goes up with every start and stop: late answers to an old question do not count
  let begun = 0, checked = 0, offline = 0, settled = 0, waited = 0;       // ms
  let told = '';
  /** @type {Map<string, { k: number, until: number }>} who did not answer, and what their card said at the time */
  let shy = new Map();
  /** @type {(() => void)[]} */
  let undo = [];

  /** @param {FinderState} state */
  function tell(state) {
    const text = JSON.stringify(state);
    if (text === told) return;
    told = text;
    safely(() => finder.onState?.(state));
  }

  function write(/** @type {Partial<Card>} */ news) {
    card = { ...card, ...news, k: card.k + 1 };
    waited = 0;
    hang(room, { crew: card, p: null });
  }

  /** Whenever a card has changed, and with every heartbeat: some rooms say nothing in a hidden tab, but they can be asked. */
  function look() {
    const at = clock(), dt = within(at - checked, 0, 1000);
    checked = at;
    if (!room || !card) { if (at - begun > SLOW) tell({ stage: 'failed', why: 'unavailable' }); return; }

    const peers = room.peers(), self = peers.find((p) => p.sameTab);
    if (!self || !room.connected()) {
      offline += dt;                                   // nobody can answer, so nobody is late
      if (offline > SLOW) tell({ stage: 'failed', why: 'network' }); else if (offline > BLINK) tell({ stage: 'connecting' });
      return;
    }
    offline = 0; settled += dt; waited += dt;

    const all = peers.flatMap((p) => {                 // people. Claude itself may be in the room as well, and does not drive
      const c = p.kind === 'viewer' && !p.sameTab ? readCard(p.presence?.crew) : null, s = shy.get(p.peer);
      return c ? [{ ...c, peer: p.peer, shy: !!s && s.k === c.k && at < s.until }] : [];
    });
    const others = all.filter((o) => o.v === PROTOCOL);
    // Whoever has not answered yet may be slow. But if there is somebody else to turn to, or if they had said yes already…
    const mine = others.find((o) => o.peer === card.to), rival = others.some((o) => o !== mine && o.step === 0 && !o.shy);
    const tired = waited > (rival || !mine ? PATIENCE : card.step ? 3 * PATIENCE : Infinity);
    if (tired && mine) { mine.shy = true; shy.set(mine.peer, { k: mine.k, until: mine.step ? Infinity : at + SULK }); }

    const next = answer({ ...card, peer: self.peer }, others, tired, () => `crew-${Math.random().toString(36).slice(2, 14)}`);
    if (next === 'agreed') { meet(self.peer); return; }
    if (next) write(next);

    if (card.to) tell({ stage: 'joining' });
    else if (others.some((o) => o.step === 0)) tell({ stage: 'waiting' });
    else if (settled < SETTLE) return;                 // it is too early to say that nobody is here
    else if (others.some((o) => o.step > 0)) tell({ stage: 'failed', why: 'busy' });
    else if (all.some((o) => o.v !== PROTOCOL)) tell({ stage: 'failed', why: 'version' });
    else tell({ stage: 'waiting' });
  }

  /** Both have said so. The card stays up, so that everybody can see who is taken. */
  function meet(/** @type {string} */ me) {
    const { to, den, first, step } = card, lobby = room;
    if (step < 2) write({ step: 2 });
    rest();
    link = createRoomLink({ kind, room: lobby, exit, me, mate: to, name: den, clock, beat });
    const handed = link;
    safely(() => finder.onLink?.(handed, first === me));
  }

  /** Stop looking. What hangs in the room is up to the caller. */
  function rest() {
    search++;
    for (const f of undo.splice(0)) f();
    room = card = null;
  }

  /** @type {Finder} */
  const finder = {
    kind,
    onState: null,
    onLink: null,
    start({ seat }) {
      finder.stop();
      if (link) {                                      // looking for somebody else means leaving this one
        const { onLost } = link;
        link.close(); link = null;
        safely(() => onLost?.('left'));
      }
      const mine = ++search;
      begun = checked = clock();
      offline = settled = waited = 0;
      told = ''; shy = new Map();
      undo.push(beat(look));
      const never = () => { if (mine === search) { rest(); tell({ stage: 'failed', why: 'unavailable' }); } };
      Promise.resolve().then(enter).then((r) => {
        if (mine !== search) { if (r) exit(r); return; }
        if (!r) { never(); return; }
        undo.push(r.onPeers(look, never));
        room = r;
        checked = clock();
        card = { v: PROTOCOL, k: 0, t: today(), seat, to: null, step: 0, den: null, first: null };
        write({});
        look();
      }).catch((e) => { console.warn('two players: no room here', e); never(); });
      tell({ stage: 'connecting' });
    },
    stop() {
      if (room) { hang(room, { crew: null, p: null }); exit(room); }
      rest();
    },
  };
  return finder;
}

// ---------------------------------------------------------------- talking
/**
 * @param {{ kind: LinkKind, room: Room, exit: (room: Room) => void, me: string, mate: string, name: string | null, clock: () => number, beat: typeof onBeat }} o
 * @returns {Link}
 */
function createRoomLink({ kind, room, exit, me, mate, name, clock, beat }) {
  /** @type {Room | null} the room of our own. Whatever goes wrong with it: there is always the lobby */
  let den = null;
  let open = true, inLobby = false;                    // inLobby: my packets hang where everybody has to listen
  let checked = clock(), missing = 0;
  let moving = false, tries = 0, nextTry = name && room.join ? 0 : Infinity;
  /** @type {WeakMap<Room, string>} the last thing I read there */
  const seen = new WeakMap();
  /** @type {(() => void)[]} */
  const undo = [];

  const mateIn = (/** @type {Room} */ r) => r.peers().find((p) => p.peer === mate);

  function read(/** @type {Room} */ r) {
    const p = mateIn(r), text = p?.presence?.p;
    if (typeof text === 'string' && text !== seen.get(r) && link.onPacket) {
      seen.set(r, text);
      const packet = unfold(text);
      if (packet) safely(() => link.onPacket?.(packet));
    }
    return p;
  }

  function look() {
    if (!open) return;
    const at = clock(), dt = within(at - checked, 0, 1000);
    checked = at;
    const here = read(room), there = den && read(den);
    if (!open) return;                                 // that packet was the last one
    const card = readCard(here?.presence?.crew);
    if (card && (card.to !== me || card.step < 0)) { lose('left'); return; }
    // no card, or nobody: a blink, or a closed tab. Nothing can be said while we are the ones who are cut off
    missing = card || there || !room.connected() ? 0 : missing + dt;
    if (missing > MISSING) { lose('left'); return; }
    if (!den && !moving && at >= nextTry) moveIn();
  }

  async function moveIn() {
    moving = true;
    nextTry = clock() + 5000 * 2 ** Math.min(tries++, 5);
    const never = (e) => { if (e?.code === 'not_permitted') nextTry = Infinity; };
    try {
      const r = await room.join(name);
      if (!open) { leave(r); return; }
      den = r;
      undo.push(r.onPeers(look, (e) => { if (den === r) den = null; never(e); }));
      look();
    } catch (e) { never(e); } finally { moving = false; }
  }

  function shut() {
    if (!open) return;
    open = false;
    for (const f of undo.splice(0)) f();
    leave(den);
    hang(room, { crew: { v: PROTOCOL, k: 0, t: 0, to: null, step: -1 }, p: null });
    exit(room);
  }

  function lose(/** @type {'left' | 'error'} */ why) {
    if (!link.onLost) return;                          // nobody is listening yet. It will still be true in a moment
    shut();
    safely(() => link.onLost?.(why));
  }

  /** @type {Link} */
  const link = {
    kind,
    onPacket: null,
    onLost: null,
    send(packet) {
      if (!open) return;
      const p = fold(packet);
      if (den && mateIn(den)) {                        // they are in there too, so that is where they are looking
        hang(den, { p });
        if (inLobby) { inLobby = false; hang(room, { p: null }); }
      } else {
        inLobby = true;
        hang(room, { p });
      }
    },
    close: shut,
  };

  undo.push(beat(look), room.onPeers(look, () => lose('error')));
  look();
  return link;
}

// ---------------------------------------------------------------- on claude.ai
/**
 * @param {object} [o]
 * @param {(name: string) => Promise<any>} [o.use]  for tests
 * @param {() => number} [o.clock]
 * @param {() => number} [o.today]
 * @param {typeof onBeat} [o.beat]
 */
export function createClaudeFinder({ use = (name) => /** @type {any} */ (globalThis).claude.use(name), ...rest } = {}) {
  return createRoomFinder({ kind: 'claude', enter: () => use('room'), ...rest });
}
