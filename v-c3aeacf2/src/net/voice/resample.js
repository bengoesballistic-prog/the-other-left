// Changes the sample rate of a stream of sound, piece by piece and without seams. Microphones come at 44 100 or 48 000
// samples a second, Opus gets 16 000.
//
// The function below is also sent to the audio thread as text (see ../voice.js), so it must not use anything from
// outside itself.

/** @param {number} from @param {number} to @returns {(piece: Float32Array) => Float32Array} */
export function createResampler(from, to) {
  if (from === to) return (piece) => piece;
  // a windowed sinc, worked out beforehand for places between two samples
  const cut = Math.min(1, to / from) * 0.95, HALF = Math.ceil(10 / cut), SIZE = 2 * HALF, PLACES = 128;
  const table = new Float32Array((PLACES + 1) * SIZE);
  for (let p = 0; p <= PLACES; p++) {
    let sum = 0;
    for (let k = 0; k < SIZE; k++) {
      const x = k - HALF + 1 - p / PLACES, a = Math.PI * cut * x, w = Math.abs(x) < HALF ? 0.5 + 0.5 * Math.cos((Math.PI * x) / HALF) : 0;
      sum += table[p * SIZE + k] = (x ? Math.sin(a) / a : 1) * w;
    }
    for (let k = 0; k < SIZE; k++) table[p * SIZE + k] /= sum;
  }
  let tape = new Float32Array(SIZE);
  let at = 0, rest = 0;                        // the next sample lies at + rest / to. In whole numbers, so it never drifts
  return (piece) => {
    const all = new Float32Array(tape.length + piece.length), room = all.length - SIZE - at;
    all.set(tape); all.set(piece, tape.length);
    const out = new Float32Array(Math.max(0, Math.ceil((room * to - rest) / from)));
    for (let i = 0; i < out.length; i++) {
      const row = Math.round((rest / to) * PLACES) * SIZE;
      let v = 0;
      for (let k = 0; k < SIZE; k++) v += all[at + k] * table[row + k];
      out[i] = v;
      rest += from; at += Math.floor(rest / to); rest %= to;
    }
    const done = Math.min(at, all.length);
    tape = all.slice(done); at -= done;
    return out;
  };
}
