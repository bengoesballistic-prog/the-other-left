// The far end of the line: takes 20 ms pieces of speech whenever they happen to arrive and plays them as one voice, as
// soon after they were spoken as the connection allows. Runs in the audio thread (thread.js), or in node for the tests.
//
// There is only one trick in here, a cut: stop playing at one place of the tape, go on at another, blend the two for
// 5 ms. The other place is chosen so that the waves line up, one or more pitch periods away, and nobody hears it.
//   nothing left to play       -> back one period, and again, fading: the vowel simply lasts a little longer
//   further behind than needed -> leave a period out, or part of a pause, until we have caught up
//   too little in hand         -> play one twice
// Nothing that arrives late is thrown away, because it may be the word that counts. It is played, and then we hurry.
// How far behind we have to be is learned from how late the packets of the last few seconds were.
//
// The function below is also sent to the audio thread as text (see ../voice.js), so it must not use anything from
// outside itself.

/** @typedef {ReturnType<typeof createPlayer>} Player */

/** @param {number} rate samples a second, for the pieces that come in as well as for what goes out */
export function createPlayer(rate) {
  const ms = (/** @type {number} */ v) => Math.round((v * rate) / 1000);
  const FRAME = ms(20), BLEND = ms(5), FAR = ms(17), STEP = ms(2.5);
  const HOLD = ms(20), FADE = ms(80);          // a voice that is stretched stays loud this long, then takes this long to fade
  const SLACK = ms(9), HURRY = ms(60), HOPELESS = ms(400);
  const FIRST_GUESS = ms(45), KEEP = 128, WARM = 10;
  const SIZE = 1 << 17, MASK = SIZE - 1, ROUGH = Math.max(1, Math.round(rate / 12000));

  const tape = new Float32Array(SIZE);
  /** how much of the old place is left, sample by sample */
  const leaving = Float32Array.from({ length: BLEND }, (_, i) => 0.5 + 0.5 * Math.cos((Math.PI * (i + 1)) / (BLEND + 1)));
  /** Unbroken stretches of speech, the first one being played. spoken: when its first sample was said, on the friend's clock. over: they stopped, nothing is missing @type {{ start: number, spoken: number, over: boolean }[]} */
  let parts = [];
  let clock = 0;                               // samples played, silence included: this side's idea of time
  let end = 0;                                 // the tape is filled up to here
  let at = -1, from = -1, blended = BLEND;     // playing here, blending over from there. -1: silence
  let loud = 1, rest = 0;                      // rest: no more cuts before this time
  let dry = 0, edge = 0;                       // samples since the sound ran out, and where that was
  let peak = 0;                                // how loud the voice gets, to know what counts as a pause
  let lag = 0, alike = 0;                      // answers of match()
  /** how late the packets were: time here minus time there, so only differences mean anything @type {number[]} */
  let lates = [];
  let count = 0, guess = 0, wanted = 0;
  const told = { played: 0, dry: 0, runs: 0, left: 0, twice: 0 };

  const limit = () => (parts.length > 1 ? parts[1].start : end);
  const behind = () => clock - (parts[0].spoken + at - parts[0].start);

  function learn(late) {
    lates[count++ % KEEP] = late;
    const sorted = lates.slice().sort((a, b) => a - b);
    wanted = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.98))] + BLEND + ms(3);
    if (count < WARM) wanted = Math.max(wanted, guess);
  }
  function forget(late) { lates = []; count = 0; wanted = guess = late + FIRST_GUESS; }

  function write(samples) {
    let e = 0;
    for (let i = 0; i < FRAME; i++) { const v = samples[i] || 0; tape[(end + i) & MASK] = v; e += v * v; }
    end += FRAME;
    peak = Math.max(e / FRAME, peak * 0.99);
  }

  /** Looks for the place between `least` and `most` samples away from `p` where the wave looks the same as at `p`. */
  function match(p, way, least, most) {
    const score = (l, step) => {
      const q = p + way * l;
      let ab = 0, aa = 1e-9, bb = 1e-9;
      for (let k = -BLEND; k < BLEND; k += step) { const a = tape[(p + k) & MASK], b = tape[(q + k) & MASK]; ab += a * b; aa += a * a; bb += b * b; }
      return ab / Math.sqrt(aa * bb);
    };
    alike = -1; lag = least;
    for (let l = least; l <= most; l += ROUGH) { const s = score(l, ROUGH); if (s > alike) { alike = s; lag = l; } }
    const middle = lag;
    alike = -1;
    for (let l = Math.max(least, middle - ROUGH + 1); l <= Math.min(most, middle + ROUGH - 1); l++) { const s = score(l, 1); if (s > alike) { alike = s; lag = l; } }
  }
  function cut(to) { from = at; at = to; blended = 0; }

  /** How many samples from `p` on belong to a pause, at most `most`. */
  function pause(p, most) {
    let n = 0;
    for (; n + STEP <= most; n += STEP) {
      let e = 0;
      for (let k = 0; k < STEP; k += 2) { const v = tape[(p + n + k) & MASK]; e += v * v; }
      if (e > peak * 0.0008 * (STEP / 2)) break;             // 31 dB down: an "h" or an "f" is louder than that
    }
    return n;
  }

  /** In silence: is there something to say, and is it time? */
  function begin() {
    while (parts.length && limit() - parts[0].start <= 2 * BLEND && (parts.length > 1 || parts[0].over)) parts.shift();
    if (!parts.length || limit() - parts[0].start <= 2 * BLEND) return;
    const { start, spoken } = parts[0], late = clock - spoken - wanted;
    if (late < 0) return;
    dry = 0; loud = 1; rest = 0;
    // late from the start: the breath before the first word can go, the word cannot
    cut(start + Math.max(0, pause(start, Math.min(late, limit() - start - 2 * BLEND)) - BLEND));
  }

  /** The end of what we have. */
  function ranOut() {
    const part = parts[0], next = parts[1];
    if (part.over) { parts.shift(); cut(-1); return; }
    if (next && clock - next.spoken >= wanted) { parts.shift(); dry = 0; cut(next.start); return; }
    const most = Math.min(FAR, at - part.start);
    if (dry >= HOLD + FADE || most < BLEND) {     // faded away. Should the rest still come, we go on from here
      part.spoken += at - part.start; part.start = at;
      dry = 0; cut(-1);
      return;
    }
    if (!dry) { dry = 1; edge = limit(); told.runs++; }
    match(at, -1, BLEND, most);
    // hiss has no period. Repeating a short piece of it would hum, so take a long one, never the same
    if (alike < 0.25) lag = Math.max(BLEND, Math.round(most * (0.75 + 0.25 * Math.abs(Math.sin(clock)))));
    cut(at - lag);
  }

  /** Too far behind, or not far enough? Do something about it where it will not be heard. */
  function steer(room) {
    if (dry || clock < rest) return;
    const late = behind() - wanted;
    if (late > HOPELESS && room > late + BLEND) { cut(at + late); told.left += late; return; }
    if (late > SLACK) {
      const most = room - BLEND;
      if (most < BLEND) return;
      const still = pause(at - BLEND, Math.min(most, late * 2) + BLEND) - BLEND;
      if (still >= 2 * BLEND) {                   // never the whole pause: the stop before a "t" is part of the word
        const skip = Math.min(late, still >> 1);
        cut(at + skip); told.left += skip; rest = clock + skip;
        return;
      }
      match(at, 1, BLEND, Math.min(FAR, most));
      if (alike > (late > HURRY ? 0.6 : 0.85)) { cut(at + lag); told.left += lag; rest = clock + lag * (late > HURRY ? 2 : 4); } else rest = clock + STEP;
    } else if (late < -SLACK && at - parts[0].start > FAR + BLEND) {
      match(at, -1, BLEND, FAR);
      if (alike > 0.85) { cut(at - lag); told.twice += lag; rest = clock + lag * 5; } else rest = clock + STEP;
    }
  }

  return {
    /**
     * The next piece, in order. Pieces may be missing.
     * @param {number} n which 20 ms this is, counted on the friend's clock
     * @param {Float32Array | null} samples 20 ms, or null: they have stopped talking
     * @param {boolean} first the first new piece of its packet
     */
    push(n, samples, first) {
      const spoken = n * FRAME, last = parts[parts.length - 1], expected = last ? last.spoken + end - last.start : -1;
      if (!samples) { if (last && spoken >= expected) last.over = true; return; }
      const late = clock - spoken;
      // a different clock over there, or sound was off here for a while: what we learned is worth nothing
      if (!lates.length || late < Math.min(...lates) - ms(100) || late > wanted + ms(2000)) { if (!count || late < guess - FIRST_GUESS || Math.abs(late - wanted) > ms(2000)) forget(late); }
      if (last && !last.over && spoken === expected) { if (first) learn(late); } else {
        parts.push({ start: end, spoken, over: false });
        if (parts.length > 6) parts.splice(1, 1);
      }
      write(samples);
    },

    /** Fills `out` with what is to be heard next. @param {Float32Array} out */
    pull(out) {
      if (dry && limit() > edge) dry = 0;
      for (let i = 0; i < out.length;) {
        let n = out.length - i;
        if (blended >= BLEND) {
          if (at < 0) begin(); else { const room = limit() - BLEND - at; if (room > 0) steer(room); else ranOut(); }
        }
        if (blended < BLEND) n = Math.min(n, BLEND - blended); else if (at >= 0) n = Math.min(n, limit() - BLEND - at);
        const heard = at >= 0;
        for (const stop = i + n; i < stop; i++) {
          let v = at < 0 ? 0 : tape[at++ & MASK];
          if (blended < BLEND) { const w = leaving[blended++]; v = v * (1 - w) + (from < 0 ? 0 : tape[from++ & MASK]) * w; }
          loud = dry > HOLD ? Math.max(0, loud - 1 / FADE) : Math.min(1, loud + 1 / BLEND);
          if (dry) dry++;
          out[i] = v * loud;
        }
        clock += n;
        if (heard) { told.played += n; if (dry) told.dry += n; }
      }
    },

    /** For tests and the curious, in ms: how far behind the friend's mouth we are and want to be; and in all: sound played, made up, left out, played twice. */
    report() {
      const t = (v) => (v / rate) * 1000;
      return { behind: at < 0 || !parts.length ? NaN : t(behind()), wanted: t(wanted), clock: t(clock), played: t(told.played), dry: t(told.dry), runs: told.runs, left: t(told.left), twice: t(told.twice) };
    },
  };
}
