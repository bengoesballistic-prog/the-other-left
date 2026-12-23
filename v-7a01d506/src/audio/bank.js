// Fetches the sound files made by tools/sfx/build.py and cuts them into buffers.
//
// MP3 decoders add an unknown bit of silence at the front, so each file starts with a click at a known sample and
// everything is measured from there. Loops are stored with a run-up and run-out; cutting exactly one period and
// blending the run-out into its first few milliseconds makes a loop without a seam.

/** Everything is made and decoded at this rate, whatever the sound card runs at. */
export const RATE = 48000;

/** @typedef {{ buffer: AudioBuffer, gain: number, rpm?: number, hz?: number }} Loop */
/** What one map has of its own. A name the forest knows as well stands in for the forest's. @typedef {{ loops: Record<string, Loop>, shots: Record<string, AudioBuffer[]> }} Extra */
/** @typedef {Extra & { cabin: AudioBuffer, exhaust: AudioBuffer, info: any }} Bank */

/** @returns {Promise<ArrayBuffer | null>} null when the file is missing: the game must run without it */
export async function fetchBytes(url) {
  try {
    const r = await fetch(url);
    return r.ok ? await r.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export async function fetchJson(url) {
  try {
    const r = await fetch(url);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

/**
 * Decoding needs no click from the player: an offline context may work before the page is allowed to make noise.
 * @param {ArrayBuffer | null} bytes
 * @returns {Promise<AudioBuffer | null>}
 */
export async function decode(bytes) {
  if (!bytes || typeof OfflineAudioContext === 'undefined') return null;
  try {
    return await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes);
  } catch {
    return null;
  }
}

export function makeBuffer(channels) {
  const b = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate: RATE });
  channels.forEach((c, i) => b.copyToChannel(c, i));
  return b;
}

/**
 * An impulse response must have exactly the sample rate of the context it is used in. Normally it already does
 * (we ask for 48 kHz); for the odd browser that insists on its own rate, stretch it.
 * @param {AudioBuffer} buffer @param {number} rate
 */
export function atRate(buffer, rate) {
  if (buffer.sampleRate === rate) return buffer;
  const step = buffer.sampleRate / rate, n = Math.floor((buffer.length - 1) / step);
  const out = new AudioBuffer({ numberOfChannels: buffer.numberOfChannels, length: n, sampleRate: rate });
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const x = buffer.getChannelData(c), y = out.getChannelData(c);
    // fewer samples a second must each count for more
    for (let i = 0; i < n; i++) { const p = i * step, k = Math.floor(p); y[i] = (x[k] + (x[k + 1] - x[k]) * (p - k)) * step; }
  }
  return out;
}

/** How many samples later than written the decoder delivers everything. */
function decoderShift(x, click) {
  let at = 0, top = 0;
  for (let i = 0; i < click * 2; i++) {
    const a = Math.abs(x[i]);
    if (a > top) { top = a; at = i; }
  }
  return at - click;
}

function cutLoop(x, start, length, seam) {
  const out = x.slice(start, start + length);
  for (let i = 0; i < seam; i++) {
    const w = 0.5 - 0.5 * Math.cos((Math.PI * i) / seam);
    out[i] = out[i] * w + x[start + length + i] * (1 - w);
  }
  return out;
}

/** @typedef {{ x: Float32Array, shift: number }} Tape */
/** @param {AudioBuffer} buffer @param {any} info @returns {Tape} */
function tapeOf(buffer, info) { const x = buffer.getChannelData(0); return { x, shift: decoderShift(x, info.click) }; }

/** @param {any} list @param {(entry: any) => Tape} tapeFor @param {number} seam @returns {Record<string, Loop>} */
function cutLoops(list, tapeFor, seam) {
  const loops = {};
  for (const name in list) {
    const { start, length, gain, rpm, hz } = list[name], t = tapeFor(list[name]);
    loops[name] = { buffer: makeBuffer([cutLoop(t.x, start + t.shift, length, seam)]), gain, rpm, hz };
  }
  return loops;
}
/** @param {any} list @param {Tape} t @returns {Record<string, AudioBuffer[]>} */
function cutShots(list, t) {
  const shots = {};
  for (const name in list) {
    const [start, length] = list[name];
    (shots[name.replace(/\d+$/, '')] ||= []).push(makeBuffer([t.x.slice(start + t.shift, start + t.shift + length)]));
  }
  return shots;
}

/**
 * @param {URL} base folder with sfx.json
 * @param {(share: number) => void} step called with the share of the work just finished; adds up to 1
 * @returns {Promise<Bank | null>}
 */
export async function loadBank(base, step) {
  const info = await fetchJson(new URL('sfx.json', base));
  if (!info) { step(1); return null; }
  step(0.04);
  const names = Object.keys(info.files);
  /** @type {Record<string, Tape>} */
  const tape = {};
  const get = async (file) => {
    const bytes = await fetchBytes(new URL(file, base));
    step(0.5 * 0.96 / (names.length + 1));
    const buffer = await decode(bytes);
    step(0.5 * 0.96 / (names.length + 1));
    return buffer;
  };
  const [rooms] = await Promise.all([
    get(info.rooms.file),
    ...names.map(async (name) => {
      const buffer = await get(info.files[name]);
      if (buffer) tape[name] = tapeOf(buffer, info);
    }),
  ]);
  if (!rooms || names.some((n) => !tape[n])) return null;

  // rooms.wav: cabin left, right, exhaust left, right
  const scaled = (c) => rooms.getChannelData(c).map((v) => v * info.rooms.gain);
  return {
    loops: cutLoops(info.loops, (l) => tape[l.file], info.seam), shots: cutShots(info.shots, tape.shots),
    cabin: makeBuffer([scaled(0), scaled(1)]), exhaust: makeBuffer([scaled(2), scaled(3)]), info,
  };
}

/**
 * The one file a map has of its own.
 * @param {URL} base @param {any} info sfx.json @param {string} id of the place
 * @returns {Promise<Extra | null>} null: nothing special there, or it did not arrive
 */
export async function loadPlace(base, info, id) {
  const own = info.places?.[id];
  const buffer = own ? await decode(await fetchBytes(new URL(own.file, base))) : null;
  if (!buffer) return null;
  const tape = tapeOf(buffer, info);
  return { loops: cutLoops(own.loops, () => tape, info.seam), shots: cutShots(own.shots, tape) };
}

/** A few seconds of slow random wander in -1..1 that loops. Used to keep anything mechanical from being too regular. */
export function wanderBuffer(rng, seconds, hz) {
  const n = Math.round(seconds * RATE), knots = Math.max(4, Math.round(seconds * hz));
  const v = Array.from({ length: knots }, () => rng.range(-1, 1));
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i / n) * knots, k = Math.floor(p), f = p - k, u = f * f * (3 - 2 * f);
    x[i] = v[k % knots] * (1 - u) + v[(k + 1) % knots] * u;
  }
  return makeBuffer([x]);
}
