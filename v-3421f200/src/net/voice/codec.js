// Speech to Opus and back, 20 ms at a time, with the encoder that is already in the browser (WebCodecs).

/** Up to 8 kHz is more than the helmet intercom lets through, and fed with just that Opus spends all its bits on it. */
const SENT = {
  codec: 'opus', sampleRate: 16000, numberOfChannels: 1, bitrate: 18000,           // comes out at 16 kbit/s
  opus: { application: 'voip', signal: 'voice', frameDuration: 20000, complexity: 9 },
};
const HEARD = { codec: 'opus', sampleRate: 48000, numberOfChannels: 1 };
const AGAIN = 300;                         // ms before we try again with a decoder that choked on something

const scope = /** @type {any} */ (globalThis);
const able = async (/** @type {string} */ what, /** @type {any} */ config) => {
  try { return !!(await scope[what].isConfigSupported(config)).supported; } catch { return false; }
};
export const canEncode = () => able('AudioEncoder', SENT);
export const canDecode = () => able('AudioDecoder', HEARD);

/**
 * @param {(n: number, bytes: Uint8Array) => void} onFrame in the order they went in
 * @param {() => void} onDead it will not say anything any more
 */
export function openEncoder(onFrame, onDead) {
  /** which pieces are in there. One goes in, one comes out @type {number[]} */
  const inside = [];
  const encoder = new scope.AudioEncoder({
    output: (/** @type {any} */ chunk) => {
      const bytes = new Uint8Array(chunk.byteLength), n = inside.shift();
      chunk.copyTo(bytes);
      if (n !== undefined) onFrame(n, bytes);
    },
    error: onDead,
  });
  encoder.configure(SENT);
  let samples = 0;
  return {
    /** @param {number} n @param {Float32Array} piece 320 samples */
    push(n, piece) {
      if (encoder.state !== 'configured') return;
      const data = new scope.AudioData({ format: 'f32-planar', sampleRate: SENT.sampleRate, numberOfFrames: piece.length, numberOfChannels: 1, timestamp: Math.round((samples / SENT.sampleRate) * 1e6), data: piece });
      samples += piece.length;
      inside.push(n);
      encoder.encode(data);
      data.close();
    },
    close() { if (encoder.state !== 'closed') encoder.close(); },
  };
}

/** Never gives up: whatever somebody else's computer sends, the next good frame is heard. @param {(tag: any, sound: Float32Array | null, rate: number) => void} onSound for everything that went in, in order */
export function openDecoder(onSound) {
  /** @type {{ tag: any, sound: boolean }[]} */
  let inside = [];
  let decoder = /** @type {any} */ (null), diedAt = -Infinity, frames = 0;
  /** What needs no decoding waits for what does. */
  const marks = () => { while (inside.length && !inside[0].sound) onSound(inside.shift()?.tag, null, 0); };
  const died = () => { decoder = null; diedAt = performance.now(); inside = inside.filter((i) => !i.sound); marks(); };

  function open() {
    const mine = new scope.AudioDecoder({
      output: (/** @type {any} */ data) => {
        const sound = new Float32Array(data.numberOfFrames), rate = data.sampleRate;
        try { data.copyTo(sound, { planeIndex: 0, format: 'f32-planar' }); } catch { /* silence, then */ }
        data.close();
        if (mine !== decoder) return;
        onSound(inside.shift()?.tag, sound, rate);
        marks();
      },
      error: () => { if (mine === decoder) died(); },
    });
    mine.configure(HEARD);
    return mine;
  }

  return {
    /** @param {any} tag comes back with the sound @param {Uint8Array | null} bytes null: no sound, only the tag */
    push(tag, bytes) {
      if (!bytes) { inside.push({ tag, sound: false }); if (inside.length === 1) marks(); return; }
      if (!decoder && performance.now() - diedAt < AGAIN) return;
      try {
        decoder ||= open();
        const chunk = new scope.EncodedAudioChunk({ type: 'key', timestamp: frames++ * 20000, duration: 20000, data: bytes });
        inside.push({ tag, sound: true });
        decoder.decode(chunk);
      } catch { died(); }
    },
    close() { const d = decoder; decoder = null; inside = []; if (d && d.state !== 'closed') d.close(); },
  };
}
