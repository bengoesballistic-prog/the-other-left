// Where the voice chat touches the sound graph: a tap for the microphone, a player for what arrives. Both live in the
// audio thread (thread.js), so a slow picture does not make anybody stutter. Where a page may not use that thread they
// run right here.
import { createPlayer } from './player.js';
import { createResampler } from './resample.js';
import { thread } from './thread.js';

/** From the microphone: samples a second, and samples in a piece of 20 ms. The tap in thread.js uses the same. */
export const RATE = 16000, PIECE = 320;

/** @type {WeakMap<BaseAudioContext, Promise<boolean>>} */
const loaded = new WeakMap();
/** Brings our two processors into this context, once. @param {BaseAudioContext} ctx @returns {Promise<boolean>} false: not here */
function hasThread(ctx) {
  let ready = loaded.get(ctx);
  if (!ready) {
    loaded.set(ctx, ready = (async () => {
      if (!ctx.audioWorklet) return false;
      try { await ctx.audioWorklet.addModule(new URL('./thread.js', import.meta.url).href); return true; } catch { /* packed into one file */ }
      const url = URL.createObjectURL(new Blob([`(${thread})(${createPlayer},${createResampler})`], { type: 'text/javascript' }));
      try { await ctx.audioWorklet.addModule(url); return true; } catch { return false; } finally { URL.revokeObjectURL(url); }
    })());
  }
  return ready;
}

/**
 * The microphone, 20 ms at a time.
 * @param {AudioContext} ctx @param {MediaStream} stream @param {(piece: Float32Array) => void} onPiece
 * @returns {Promise<() => void>} call it to pull the plug
 */
export async function openTap(ctx, stream, onPiece) {
  const source = ctx.createMediaStreamSource(stream), mute = ctx.createGain();
  mute.gain.value = 0;
  mute.connect(ctx.destination);              // browsers only run what leads to the speakers
  if (await hasThread(ctx)) {
    const node = new AudioWorkletNode(ctx, 'voice-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    node.port.onmessage = (e) => onPiece(e.data);
    source.connect(node); node.connect(mute);
    return () => { node.port.onmessage = null; node.port.postMessage('over'); source.disconnect(); node.disconnect(); };
  }
  const node = ctx.createScriptProcessor(512, 1, 1), thin = createResampler(ctx.sampleRate, RATE);
  let box = new Float32Array(PIECE), n = 0;
  node.onaudioprocess = (e) => {
    for (const v of thin(e.inputBuffer.getChannelData(0))) { box[n++] = v; if (n === PIECE) { onPiece(box); box = new Float32Array(PIECE); n = 0; } }
  };
  source.connect(node); node.connect(mute);
  return () => { node.onaudioprocess = null; source.disconnect(); node.disconnect(); };
}

/** See Player in player.js. Connect `node` to where the voice should come out. @param {BaseAudioContext} ctx */
export async function openPlayer(ctx) {
  if (await hasThread(ctx)) {
    const node = new AudioWorkletNode(ctx, 'voice-player', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
    return {
      node,
      push(/** @type {number} */ n, /** @type {Float32Array | null} */ sound, /** @type {boolean} */ first) { node.port.postMessage({ n, sound, first }, sound ? [sound.buffer] : []); },
      close() { node.port.postMessage('over'); node.disconnect(); },
    };
  }
  const node = ctx.createScriptProcessor(512, 0, 1), player = createPlayer(ctx.sampleRate);
  node.onaudioprocess = (e) => player.pull(e.outputBuffer.getChannelData(0));
  return { node, push: player.push, close() { node.onaudioprocess = null; node.disconnect(); } };
}
