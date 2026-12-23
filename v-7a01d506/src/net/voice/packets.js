// What the voice looks like on the wire: { n, f }. f holds the last 0.3 s of speech, one string for every 20 ms: an Opus
// frame in base64, or '' where nobody said anything. n is the number of the first one, counted on the sender's clock.
//
// The same frame goes out in about nine packets in a row. So a lost packet costs a moment, never a word.

const LONGEST = 900;                       // characters a packet may take, all in all
const DEEP = 15;                           // frames. Older than 0.3 s is no use to anybody
const RUN_UP = 3;                          // frames before the one where speech was noticed: words start softly
const LONGEST_FRAME = 400;                 // characters. At our bitrate they have about 55

/** Collects frames and says what goes into the next packet. */
export function createPacker() {
  /** @type {{ n: number, said: boolean, code: string | null }[]} */
  let slots = [];
  return {
    /** Another 20 ms has been recorded. @param {number} n @param {boolean} said is somebody talking? */
    add(n, said) {
      slots.push({ n, said, code: null });
      if (slots.length > DEEP) slots.shift();
      if (said) for (const s of slots.slice(-1 - RUN_UP)) s.said = true;
    },
    /** The encoder is done with it. @param {number} n @param {Uint8Array} bytes */
    coded(n, bytes) {
      const s = slots.find((x) => x.n === n);
      if (s) s.code = btoa(String.fromCharCode(...bytes)).replace(/=+$/, '');
    },
    clear() { slots = []; },
    /** @returns {import('../types').VoicePacket | undefined} undefined: nothing was said */
    out() {
      let i = slots.length, room = LONGEST - 24, n = 0;
      while (i && slots[i - 1].code === null) i--;               // not ready yet
      const f = [];
      while (i--) {
        const text = (slots[i].said && slots[i].code) || '';
        if ((room -= text.length + 3) < 0) break;
        f.unshift(text); n = slots[i].n;
      }
      while (f.length && !f[0]) { f.shift(); n++; }
      while (f.length > 1 && !f[f.length - 1] && !f[f.length - 2]) f.pop();
      return f.length ? { n, f } : undefined;
    },
  };
}

/** Picks out what is new. Whatever comes in was written by somebody else's computer: believe nothing. */
export function createUnpacker() {
  let last = -1;
  return {
    /**
     * @param {any} p a VoicePacket, hopefully
     * @returns {{ n: number, bytes: Uint8Array | null, first: boolean }[]} new frames in order. bytes null: silence from
     *   here on. first: the first new one of this packet
     */
    read(p) {
      /** @type {{ n: number, bytes: Uint8Array | null, first: boolean }[]} */
      const fresh = [];
      if (!p || !Number.isSafeInteger(p.n) || p.n < 0 || p.n > 1e12 || !Array.isArray(p.f) || p.f.length > 2 * DEEP) return fresh;
      if (p.n + p.f.length < last - 250) last = -1;              // seconds back in time: they started counting anew
      p.f.forEach((/** @type {any} */ text, /** @type {number} */ i) => {
        const n = p.n + i;
        if (n <= last || typeof text !== 'string' || text.length > LONGEST_FRAME) return;
        let bytes = null;
        if (text) {
          try { bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0)); } catch { return; }
          if (!bytes.length) return;
        }
        last = n;
        fresh.push({ n, bytes, first: !fresh.length });
      });
      return fresh;
    },
  };
}
