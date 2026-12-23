// Talking to each other: your voice goes to your friend's computer, and theirs comes out of the other seat of your car.
//
//   const voice = createVoiceChat({ audio, link, crew });
//   button.onclick = () => voice.start();                            // asks for the microphone
//   every frame: voice.update(now, 'navigator', settings.volVoice);  // also in the menu. That is where your friend sits
//   voice.stop();                                                    // lets go of the microphone
//
// There are two ways to the other computer:
//   a line that carries sound (WebRTC)   the browsers do it all, we plug in the microphone at one end and the seat at the other
//   any other line                       microphone -> 20 ms at a time -> Opus -> packets.js, inside the ordinary packets,
//                                        each 0.3 s deep -> Opus -> player.js, which makes one voice of what gets through
//                                        -> the seat, src/audio/friend.js
//
// You hear your friend as soon as they talk, whether or not your own microphone is on. Nothing is recorded before
// start(), the microphone is let go in stop(), and nobody's words are kept: what has been heard is gone.
import { createTalking } from '../audio/talking.js';
import { canDecode, canEncode, openDecoder, openEncoder } from './voice/codec.js';
import { createPacker, createUnpacker } from './voice/packets.js';
import { openPlayer, openTap, RATE } from './voice/plumbing.js';
import { createResampler } from './voice/resample.js';

/** @typedef {import('./types').VoiceChat} VoiceChat */
/** @typedef {import('./types').VoiceState} VoiceState */

/**
 * Their game comes out of their loudspeakers, so the browser has to take it out of the microphone again. The recogniser
 * (../ui/ear.js) asks for exactly the same: two who want the same share one microphone without getting in each other's way.
 */
const WISHES = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
const BAD_NEWS_AFTER = 800;   // ms. In the hosted version saying yes reloads the page, and the request that asked still fails. Wait and see.
const DEAF = 'deaf';          // a letter: this browser cannot play a voice that comes in packets

/** 0..1, for the eye. */
const seen = (/** @type {number} */ db) => Math.min(1, Math.max(0, (db + 58) / 42));
/** Up at once, down slowly. */
const follow = (/** @type {number} */ was, /** @type {number} */ is) => (is > was ? is : was + (is - was) * 0.2);

// ---------------------------------------------------------------- your voice, on its way out
/** From pieces of microphone to packets. @param {() => void} onDead there will be no more packets */
function createMouth(onDead) {
  const packer = createPacker();
  let talking = createTalking(RATE), n = -1, heardAt = -Infinity, deaths = 0;
  /** @type {ReturnType<typeof openEncoder> | null} */
  let encoder = null;
  const hire = () => { encoder = openEncoder(packer.coded, () => { encoder = null; if (++deaths < 4) hire(); else onDead(); }); };
  return {
    /** @param {boolean} pack false: the line carries sound, and all we need to know is how loud it is */
    begin(pack) { talking = createTalking(RATE); deaths = 0; if (pack) hire(); },
    /** @param {Float32Array} piece */
    hear(piece) {
      const now = performance.now();
      // Numbered by the clock, also across a pause: at the far end the numbers tell how late a packet is
      n = now - heardAt > 1000 ? Math.max(n + 1, Math.floor(now / 20)) : n + 1;
      heardAt = now;
      talking.hear(piece);
      if (!encoder) return;
      packer.add(n, talking.maybe);
      encoder.push(n, piece);
    },
    out: () => (encoder ? packer.out() : undefined),
    level: () => (performance.now() - heardAt < 200 ? seen(talking.db) : 0),
    end() { encoder?.close(); encoder = null; packer.clear(); heardAt = -Infinity; },
  };
}

// ---------------------------------------------------------------- your friend's voice, coming in
/** From packets to the seat. @param {any} audio */
function createFarEnd(audio) {
  const unpacker = createUnpacker();
  /** @type {Awaited<ReturnType<typeof openPlayer>> | null} */
  let player = null;
  let asked = false, closed = false;
  /** Opus speaks at 48 000 samples a second. So does the game, nearly always @type {ReturnType<typeof createResampler> | null} */
  let fit = null;
  const decoder = openDecoder((tag, sound, rate) => {
    if (!player) return;
    const { sampleRate } = audio.friend.ctx;
    if (sound && rate !== sampleRate) sound = (fit ||= createResampler(rate, sampleRate))(sound);
    audio.friend.hear(sound);                                  // it will be heard in a moment: time to make room for it
    player.push(tag.n, sound, tag.first);
  });
  return {
    /** Gets ready before there is anything to hear, or the first word would be lost. */
    async prepare() {
      const { ctx, input } = audio.friend || {};
      if (asked || !input) return;
      asked = true;                                            // once. If it does not work now, it will not work later
      try {
        if (!(await canDecode())) return;
        const made = await openPlayer(ctx);
        if (closed) { made.close(); return; }
        made.node.connect(input);
        player = made;
      } catch (e) { console.warn('your friend cannot be heard here', e); }
    },
    /** @param {any} packet */
    in(packet) {
      const fresh = unpacker.read(packet);
      if (!player || audio.friend.ctx.state !== 'running') return;       // no sound yet. Late words are worse than none
      for (const { n, bytes, first } of fresh) decoder.push({ n, first }, bytes);
    },
    close() { closed = true; decoder.close(); player?.close(); player = null; },
  };
}

/** From a WebRTC stream to the seat. @param {any} audio */
function createSocket(audio) {
  /** @type {MediaStream | null} */
  let stream = null;
  /** @type {null | (() => void)} */
  let unplug = null;
  return {
    /** @param {MediaStream | null} next */
    take(next) { unplug?.(); unplug = null; stream = next; },
    /** Plugs it in as soon as there is something in it, and somewhere to plug it. */
    prepare() {
      const { ctx, input } = audio.friend || {};
      if (!stream || unplug || !input || !stream.getAudioTracks().length) return;
      const player = new Audio();
      let source = /** @type {MediaStreamAudioSourceNode | null} */ (null);
      unplug = () => { source?.disconnect(); player.pause(); player.srcObject = null; };
      // Chrome sends nothing into the sound graph unless the stream is playing somewhere else as well. Silently, then
      player.muted = true; player.srcObject = stream;
      player.play().catch(() => {});
      try { source = ctx.createMediaStreamSource(stream); source?.connect(input); } catch (e) {
        console.warn('your friend is not in their seat, but can be heard', e);       // Firefox, when the sound card has another rate than the game
        player.muted = false;
      }
    },
  };
}

// ---------------------------------------------------------------- the two of you
/**
 * @param {object} o
 * @param {any} o.audio what createAudio() returned
 * @param {import('./types').Link} o.link
 * @param {import('./types').Crew} o.crew
 * @param {Pick<MediaDevices, 'getUserMedia'>} [o.media] for tests
 * @returns {VoiceChat}
 */
export function createVoiceChat({ audio, link, crew, media = globalThis.navigator?.mediaDevices }) {
  const Ctx = globalThis.AudioContext || /** @type {any} */ (globalThis).webkitAudioContext;
  const carries = typeof link.sendVoice === 'function';
  const mouth = createMouth(() => { hush(); set('unsupported'); });
  const far = carries ? null : createFarEnd(audio), socket = carries ? createSocket(audio) : null;
  let turn = 0;                                // changes with every start and stop, so late answers can be told apart
  let friendIsDeaf = false;
  let opening = Promise.resolve();
  /** @type {null | (() => void)} */
  let letGo = null;

  /** @param {VoiceState} state */
  function set(state) { if (api.state === state) return; api.state = state; api.onState?.(state); }

  /** The microphone is off after this, whatever it was doing. */
  function hush() {
    turn++;
    if (carries && letGo) { try { link.sendVoice?.(null); } catch { /* the line is down already */ } }
    letGo?.(); letGo = null;
    mouth.end();
    api.level = 0;
  }

  async function open(/** @type {number} */ mine) {
    if (!media?.getUserMedia || !Ctx || friendIsDeaf) { set('unsupported'); return; }
    set('asking');
    /** @type {AudioContext} */
    const ctx = new Ctx({ latencyHint: 'interactive' });                       // made right here, while the click still counts
    /** @type {MediaStream | null} */
    let stream = null;
    let unplug = () => {};
    const leave = () => { unplug(); stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); ctx.close().catch(() => {}); };
    /** @param {VoiceState} why */
    const give = (why) => { leave(); if (mine === turn) { hush(); set(why); } };

    if (!carries && !(await canEncode())) { give('unsupported'); return; }
    try { stream = await media.getUserMedia({ audio: WISHES }); } catch {
      ctx.close().catch(() => {});
      await new Promise((r) => setTimeout(r, BAD_NEWS_AFTER));
      if (mine === turn) set('blocked');
      return;
    }
    if (mine !== turn) { leave(); return; }
    letGo = leave;
    for (const t of stream.getTracks()) t.onended = () => give('blocked');     // unplugged, or permission taken back
    try {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      mouth.begin(!carries);
      unplug = await openTap(ctx, stream, mouth.hear);
    } catch (e) {
      console.warn('the microphone stays silent', e);
      if (!carries) { give('unsupported'); return; }                           // else all we miss is the little bar that shows how loud you are
    }
    if (mine !== turn) { leave(); return; }
    link.sendVoice?.(stream);
    set('on');
  }

  /** @type {VoiceChat} */
  const api = {
    state: 'off', onState: null, level: 0, mateLevel: 0,

    start() {
      if (api.state === 'asking' || api.state === 'on') return opening;
      audio.unlock?.()?.catch?.(() => {});
      opening = open(++turn).catch((e) => { console.warn('no voice chat', e); hush(); set('unsupported'); });
      return opening;
    },

    stop() { hush(); set('off'); },

    update(now, mateSeat, volume) {
      (far || socket)?.prepare();
      audio.friend?.update(mateSeat, volume);
      api.mateLevel = audio.friend?.level || 0;
      api.level = follow(api.level, mouth.level());
    },
  };

  if (carries) link.onVoice = (stream) => socket?.take(stream);
  else {
    crew.voice = { out: mouth.out, in: (p) => far?.in(p) };
    // Speaking to somebody who cannot hear it would be worse than not speaking: the recorded voice can step in then
    canDecode().then((yes) => { if (!yes) crew.tell(DEAF); });
    crew.on('letter', (kind) => { if (kind !== DEAF) return; friendIsDeaf = true; if (api.state === 'asking' || api.state === 'on') { hush(); set('unsupported'); } });
  }
  crew.on('gone', () => {
    api.stop();
    if (carries) link.onVoice = null; else crew.voice = null;
    far?.close(); socket?.take(null);
  });
  return api;
}
