// Two tabs of one browser, for tests and for trying it alone:   ?link=tab
// or with a bad line between them:                               ?link=tab&lag=120&jitter=40&loss=0.1&twice=0.05
//
// It is a small copy of claude.ai's room, over a BroadcastChannel. So the tabs find each other and talk with the very same
// code as people do over there (links/claude.js), where nobody can rehearse.
import { onBeat } from '../crew.js';
import { createRoomFinder } from './claude.js';

/** @typedef {import('./claude.js').Room} Room */
/** @typedef {import('./claude.js').Peer} Peer */
/**
 * A line that is bad on purpose. Times in ms, one way; the others 0..1.
 * @typedef {{ lag?: number, jitter?: number, loss?: number, twice?: number }} BadLine
 */

const ALIVE = 1000;         // ms after which we say again that we are here, and what our note says
const SILENT = 6000;        // ms after which a tab that says nothing has been closed or has crashed
const FULL = 4096;          // bytes in a note. As strict as the real room, so that nothing gets a nasty surprise there

const name = () => Math.random().toString(36).slice(2, 14).padEnd(12, '0');
const utf8 = new TextEncoder();

/**
 * @param {object} [o]
 * @param {string} [o.channel]
 * @param {string} [o.peer]   what the others call this tab
 * @param {BadLine} [o.bad]
 * @returns {Required<Room>}
 */
export function createTabRoom({ channel = 'other-left', peer = name(), bad = {} } = {}) {
  const { lag = 0, jitter = 0, loss = 0, twice = 0 } = bad;
  const wire = new BroadcastChannel(channel);
  /** @type {any} */ (wire).unref?.();                  // in node: do not keep a finished test waiting
  /** @type {Map<string, { n: number, at: number, entry: Peer }>} */
  const others = new Map();
  /** @type {Set<(change: any) => void>} */
  const listeners = new Set();
  let note = {}, n = 0, saidAt = 0, open = true;
  /** @type {readonly Peer[] | null} */
  let list = null;

  const entry = (/** @type {string} */ id, /** @type {any} */ presence, sameTab = false) => Object.freeze({ peer: id, by: null, kind: 'viewer', isMe: true, sameTab, guest: false, presence, updatedAt: Date.now() });
  let self = entry(peer, note, true);

  const changed = () => { list = null; for (const fn of [...listeners]) fn({ peers: room.peers() }); };
  const post = (/** @type {any} */ message) => { if (open) wire.postMessage(message); };
  function say(more = {}) {
    saidAt = performance.now();
    const message = { from: peer, n: ++n, note, ...more };
    if (!lag && !jitter && !loss && !twice) { post(message); return; }
    for (let copies = Math.random() < twice ? 2 : 1; copies; copies--) if (Math.random() >= loss) setTimeout(post, Math.max(0, lag + (Math.random() * 2 - 1) * jitter), message);
  }

  /** Straight away: on the way out there is no time for a bad line. */
  const goodbye = () => post({ from: peer, n: ++n, note, bye: true });

  wire.onmessage = ({ data }) => {
    if (typeof data?.from !== 'string' || data.from === peer) return;
    const was = others.get(data.from);
    if (data.hello) say();                               // somebody new, who cannot see us yet
    if (was && was.n >= data.n) return;                  // overtaken, or a copy
    const same = was && JSON.stringify(was.entry.presence) === JSON.stringify(data.note);
    others.set(data.from, { n: data.n, at: performance.now(), entry: same ? was.entry : entry(data.from, Object.freeze(data.note || {})) });
    if (!same) changed();
    if (data.bye && others.delete(data.from)) changed();
  };

  const stop = onBeat(() => {
    const now = performance.now(), before = others.size;
    for (const [id, o] of others) if (now - o.at > SILENT) others.delete(id);
    if (others.size !== before) changed();
    if (now - saidAt >= ALIVE) say();
  });

  /** @type {Required<Room>} */
  const room = {
    peers: () => (list ||= Object.freeze([self, ...[...others.values()].map((o) => o.entry)])),
    connected: () => open,
    async presence(patch) {
      const next = { ...note, ...patch };
      for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
      if (utf8.encode(JSON.stringify(next)).length > FULL) throw { code: 'invalid_argument', message: 'presence is over 4 KiB' };
      note = next; self = entry(peer, Object.freeze({ ...note }), true); list = null;
      say();
    },
    onPeers(fn) {
      const mine = (/** @type {any} */ change) => fn(change);
      listeners.add(mine);
      queueMicrotask(() => { if (listeners.has(mine)) mine({ peers: room.peers() }); });
      return () => { listeners.delete(mine); };
    },
    join: async (den) => createTabRoom({ channel: `${channel}:${den}`, peer, bad }),
    async leave() {
      if (!open) return;
      goodbye();
      open = false;
      stop(); listeners.clear(); wire.close();
      globalThis.removeEventListener?.('pagehide', goodbye);
    },
  };
  // The page is closing. The door stays open: this is called before the crew has had a chance to say something
  globalThis.addEventListener?.('pagehide', goodbye);
  say({ hello: true });
  return room;
}

/** @param {BadLine} [bad] */
export const createTabFinder = (bad) => createRoomFinder({
  kind: 'tab',
  enter: async () => (typeof BroadcastChannel === 'function' ? createTabRoom({ bad }) : null),
  exit: (room) => { room.leave?.(); },
});
