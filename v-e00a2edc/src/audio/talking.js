// Is somebody talking? Not: is there a sound. Engines, music, keys and breathing are sounds too.
//
// Three things tell a voice from everything else in a rally game, 100 times a second:
//   a voice hums        the wave repeats itself 80 to 500 times a second. Gravel, engine and wind drown each other's hum
//   a voice stands out  it is well above what has been there all along
//   a voice is restless even a whisper, which does not hum, goes up and down several times a second. A breath only
//                       swells, and a key is over before it has begun
// Used on your own microphone, to know when there is something to send, and on your friend's voice, to know when the
// rest of the game has to make room.

const RATE = 8000, HOP = 80;                                 // everything a voice is known by lives below 4 kHz
const WINDOW = 240, SHORT = 16, LONG = 100;                  // samples: what is compared, and how far apart (500 .. 80 Hz)
const HUM = 0.65;                                            // likeness, 0..1
const CLEAR = 14, SOME = 8, BARELY = 4, FAINT = -62;         // dB above the background; dB below which we do not listen
const MEMORY = 50;                                           // hops: half a second
const NEVER = -120;

/** @typedef {ReturnType<typeof createTalking>} Talking */

/** @param {number} rate sample rate of what it will hear */
export function createTalking(rate) {
  const y = new Float32Array(512), step = RATE / rate;
  let n = 0, part = 0, sum = 0, last = 0, energy = 0;
  // the background: the quietest moment of the last two seconds, kept in four pieces
  const lows = [0, 0, 0, 0];
  let low = 0, piece = 0, smooth = 0;
  // the last half second, hop by hop
  const level = new Float32Array(MEMORY).fill(NEVER), strong = new Uint8Array(MEMORY);
  let hop = 0, hums = 0, murmurs = 0, run = 0, before = NEVER, sudden = false, sinceSure = 999, sinceMaybe = 999;

  function humming() {
    let best = 0;
    for (let lag = SHORT; lag <= LONG; lag++) {
      let ab = 0, aa = 1e-7, bb = 1e-7;
      for (let i = n - WINDOW; i < n; i += 2) { const a = y[i & 511], b = y[(i - lag) & 511]; ab += a * b; aa += a * a; bb += b * b; }
      if (ab > 0) best = Math.max(best, (ab * ab) / (aa * bb));
    }
    return Math.sqrt(best);
  }

  /** Whispering: there for a good part of half a second, not in short ticks, and going down as well as up. */
  function restless() {
    let count = 0, up = 0, down = 0, stretch = 0, longest = 0;
    for (let k = MEMORY - 6; k >= 0; k--) {
      const i = (hop - k + MEMORY) % MEMORY, change = level[i] - level[(i + MEMORY - 5) % MEMORY];
      if (!strong[i]) { stretch = 0; continue; }
      count++; longest = Math.max(longest, ++stretch);
      if (change > 0) up += Math.min(15, change); else down += Math.min(15, -change);
    }
    return count >= 16 && longest >= 7 && Math.min(up, down) > count * 2;
  }

  function judge() {
    const db = 10 * Math.log10(energy / HOP + 1e-12);
    energy = 0;
    smooth = hop ? smooth + (db - smooth) * 0.35 : db;
    lows[low] = Math.min(lows[low], smooth);
    if (++piece >= MEMORY) { piece = 0; low = (low + 1) % 4; lows[low] = smooth; }
    const floor = Math.max(-75, Math.min(...lows)), now = hop % MEMORY, above = db > FAINT ? db - floor : 0;
    strong[now] = above > CLEAR ? 1 : 0;
    level[now] = db;
    // hiss that begins as suddenly as an "s" does, and stays
    if (above > SOME) { if (++run <= 5) sudden = sudden || db > before + 10; } else { run = 0; sudden = false; before = db; }

    const hum = above > BARELY && humming() > HUM;
    murmurs = Math.max(0, Math.min(4, murmurs + (hum ? 1 : -0.3)));
    hums = Math.max(0, Math.min(8, hums + (hum && strong[now] ? 1 : -0.3)));
    const voice = (hum && hums >= 3) || (strong[now] && hums < 1 && restless());
    sinceSure = voice ? 0 : sinceSure + 1;
    sinceMaybe = voice || (hum && murmurs >= 2) || (sudden && run >= 5 && run < 60) ? 0 : sinceMaybe + 1;
    api.sure = sinceSure < 30;
    api.maybe = sinceMaybe < 25;
    api.db = db; api.floor = floor;
    if (voice) api.loud = api.loud <= NEVER ? db : api.loud + (db - api.loud) * (db > api.loud ? 0.15 : 0.05);
    if (++hop >= 1e9) hop = MEMORY;
  }

  const api = {
    /** certainly speech, or it was a moment ago: gaps between words count */
    sure: false,
    /** worth sending: quicker to say yes, and more often wrong */
    maybe: false,
    /** level right now, and of the background, dB. Highs lifted the way ears do */
    db: NEVER, floor: NEVER,
    /** how loud this voice is while it speaks, dB */
    loud: NEVER,
    /** @param {Float32Array} samples any number, one after the other */
    hear(samples) {
      for (let i = 0; i < samples.length; i++) {
        sum += samples[i]; part += step;
        if (part < 1) continue;
        part -= 1;
        const v = sum * step, w = v - 0.9 * last;            // the average, near enough, and its highs
        sum = 0; last = v;
        y[n++ & 511] = w; energy += w * w;
        if (n % HOP === 0) judge();
      }
      if (n > 1e9) n = (n % HOP) + 512 * HOP;
    },
  };
  return api;
}
