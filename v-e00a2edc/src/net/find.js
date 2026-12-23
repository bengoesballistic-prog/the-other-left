// Which way to a friend works on this page?
//
//   const finder = await chooseFinder();
//   finder.onState = (state) => …; finder.onLink = (link, first) => …;
//   finder.start({ seat: 'driver' });
//
//   claude.ai               the room everybody is in who has this page open
//   any other website       from browser to browser, by a short code
//   ?link=tab               two tabs of this browser. With &lag=120&jitter=40&loss=0.1 on a bad line, see links/tab.js
//   ?link=direct            browser to browser, whatever the page is
//
// "failed" is what things look like at the moment. Unless the reason is that this page cannot do it at all, the finder
// keeps looking, and may well say "joining" a minute later. Only stop() ends it.

/** @typedef {import('./types').Finder} Finder */

/** The ways are loaded when they are needed. Most people play on their own. */
const ways = {
  claude: async () => (await import('./links/claude.js')).createClaudeFinder(),
  direct: async () => (await import('./links/direct.js')).createDirectFinder(),
  tab: async (/** @type {URLSearchParams} */ q) => {
    const number = (key, most) => Math.min(most, Math.max(0, Number(q.get(key)) || 0));
    return (await import('./links/tab.js')).createTabFinder({ lag: number('lag', 5000), jitter: number('jitter', 5000), loss: number('loss', 1), twice: number('twice', 1) });
  },
};

/** For a page that cannot reach anybody. It says so when it is asked, like the others do. @returns {Finder} */
const nowhere = (/** @type {import('./types').LinkKind} */ kind) => ({
  kind, onState: null, onLink: null,
  start() { queueMicrotask(() => this.onState?.({ stage: 'failed', why: 'unavailable' })); },
  stop() {},
});

/**
 * @param {object} [o] for tests
 * @param {string} [o.query]
 * @param {boolean} [o.hosted] on claude.ai
 * @param {Record<string, (q: URLSearchParams) => Promise<Finder>>} [o.load]
 * @returns {Promise<Finder | null>}
 */
export async function chooseFinder({ query = globalThis.location?.search || '', hosted = !!(/** @type {any} */ (globalThis)).claude, load = ways } = {}) {
  const q = new URLSearchParams(query), asked = q.get('link');
  const kind = asked === 'tab' || asked === 'direct' ? asked : hosted ? 'claude' : 'direct';
  try { return await load[kind](q); } catch (e) {
    console.warn(`two players: no "${kind}" link on this page`, e);
    return nowhere(kind);
  }
}
