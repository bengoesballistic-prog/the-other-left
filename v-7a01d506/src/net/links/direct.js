// Two browsers connected straight to each other, with nobody in between (WebRTC). For any ordinary website.
//
//   const finder = createDirectFinder();
//   finder.onState = (state) => {};  finder.onLink = (link, first) => {};
//   finder.start({ seat });                  // join whoever the address points to (…/#K7QWX), or else wait for a friend
//   finder.start({ seat, code: 'K7QWX' });   // join this one
//
//   whoever comes in                         whoever was here first
//        hi                          ->      through every relay at once, see ../signal.js
//                                    <-      offer: "call me here". Back the way the hi came
//        answer: "and me here"       ->
//   and from here on directly:       <-      "sit"
//        "sat"                       ->
//
// Three things that shaped this file:
//  - Whoever was here first makes the call and gives away the seat. So when five friends click the same link at the same
//    moment they do not pair up among themselves, one of them gets the seat, and exactly one side is `first`.
//  - A browser needs six seconds to notice that a connection is dead, and does not say when a tab over there is closed.
//    The game gives a silent friend eight. So both ends say "still here" and "bye" themselves.
//  - Looking for a new way to each other (an ICE restart) does no harm if the old one turns out to be fine after all. So
//    we do it early.
import { createSignal, makeCode, readCode, relaysIn } from '../signal.js';

/** @typedef {import('../types').Link} Link */
/** @typedef {import('../types').Finder} Finder */
/** @typedef {import('../types').FinderState} FinderState */
/** @typedef {import('../signal.js').Note} Note */
/** @typedef {import('../signal.js').Door} Door */

// These tell a browser what its address looks like from outside. Two owners; more would only take longer. What we do not
// have is a server that carries everything for two networks that refuse to talk directly (TURN), because that costs money.
const STUN = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }];

// All in ms
const NO_NETWORK = 14000;    // not one relay in all that time
const KNOCK = [1500, 1500, 3000, 4000, 5000, 10000, 20000, 40000];     // from one knock to the next, and the last one for ever
const SAY_AGAIN = 2000;      // no reply to our offer: one of the two notes got lost
const ONCE_MORE = 8000;      // we know each other's addresses and do not get through: look for other ones
const NO_ANSWER = 12000;     // not a word from them, not even to that: they have gone again
const NO_WAY = 18000;        // they do answer, and we still do not get through. Less than the two above together, or it would never be said
const SELDOM = KNOCK.length; // not ms: from now on only every 40 s
const PING = 400;            // say "still here" if there was nothing else to say. In a hidden tab once a second is all we get
const FRESH = 700;           // heard nothing for this long: is their computer still there?
const QUIET = 1500;          // ... and it does not look like it: open the doors of the relays again, just in case
const BROKEN = 2200;         // ... and for this long: look for a new way
const HOPELESS = 30000;      // ... and for this long, with the browser agreeing: it is over

const now = () => performance.now();

// ---------------------------------------------------------------- the telephone line

/**
 * One RTCPeerConnection: two channels, a voice in each direction, and the notes it takes to set it up or to mend it.
 * @param {object} o
 * @param {any} o.RTC
 * @param {boolean} o.first  we are the one who calls
 * @param {number} o.number  which of the caller's calls this is
 * @param {(note: { k: string, [more: string]: any }, door?: Door) => void} o.say  passes a note to the other one
 */
function createLine({ RTC, first, number, say }) {
  /** @type {RTCPeerConnection} */
  const pc = new RTC({ iceServers: STUN, bundlePolicy: 'max-bundle' });
  // Both ends know these two by number, so nobody has to announce them. `fast` may lose and shuffle, `sure` may not.
  const fast = pc.createDataChannel('packets', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
  const sure = pc.createDataChannel('words', { negotiated: true, id: 1 });
  // The voices are part of the very first handshake, silent. Later a microphone only has to be plugged in.
  let voice = first ? pc.addTransceiver('audio', { direction: 'sendrecv' }) : null;
  let round = 0;                             // 1: the first call. Every one after that mends it
  let agreed = 0;                            // the last round in which we got the other one's addresses
  let last = null, saidAt = -Infinity;       // what we said in this round, in case we have to repeat it
  const early = [], late = [];               // their addresses that overtook the note before them, ours that missed our note
  let jobs = Promise.resolve();
  const inTurn = (job) => { jobs = jobs.then(() => (gone() ? undefined : job())).catch((e) => { if (!gone()) console.warn('the call did not go through', e); }); };
  const gone = () => pc.signalingState === 'closed';                       // hung up in the middle of something. That is normal

  pc.addEventListener('icecandidate', ({ candidate }) => {
    if (!candidate?.candidate || last?.round !== round) return;            // still in time for the note itself
    const mine = round;
    if (late.push(candidate.candidate) === 1) setTimeout(() => say({ k: 'ice', round: mine, list: late.splice(0) }), 150);
  });
  async function tell(k, door) {
    await addresses(pc);
    if (gone()) return;
    last = { k, round, sdp: pc.localDescription.sdp };
    saidAt = now();
    say(last, door);
  }
  async function add(list) {
    for (const candidate of Array.isArray(list) ? list.slice(0, 30) : []) await pc.addIceCandidate({ candidate: String(candidate), sdpMLineIndex: 0 }).catch(() => {});
  }
  async function agree() {
    agreed = round;
    for (const n of early.splice(0)) if (n.round === agreed) await add(n.list);
  }

  const line = {
    pc, fast, sure, first, number,
    /** @type {any} */ patience: 0,
    /** when we last got a note about this call */
    heard: now(),
    get agreed() { return agreed > 0; },
    get round() { return round; },
    get mouth() { return voice?.sender; },
    get ear() { return voice?.receiver.track; },
    /** Make the call. Once more: mend it, with fresh addresses. @param {Door} [door] */
    call(door) { inTurn(async () => { round++; await pc.setLocalDescription(await pc.createOffer({ iceRestart: round > 1 })); await tell('offer', door); }); },
    /** Our note got lost, or the reply to it. Without a door: through all of them, but not twice in a breath. @param {Door} [door] */
    again(door) { if (last?.round === round && (door || now() - saidAt > 500)) { saidAt = now(); say(last, door); } },
    /** Has something got lost? The one who calls asks again and gets an answer every time. The other one only wonders after a while. */
    nudge() { if (first ? agreed < round && now() - saidAt > SAY_AGAIN : now() - Math.max(saidAt, line.heard) > 2 * SAY_AGAIN) line.again(); },
    /** @param {Note} note @param {Door} door */
    take(note, door) {
      inTurn(async () => {
        const { k, sdp, list, round: theirs } = note;
        if (!Number.isInteger(theirs)) return;
        if (k === 'ice') {
          if (theirs === agreed) await add(list); else if (theirs > agreed && early.length < 20) early.push(note);
        } else if (k === 'offer' && !first && typeof sdp === 'string') {
          if (theirs === round) line.again();                              // they have not heard our answer
          if (theirs <= round) return;
          await pc.setRemoteDescription({ type: 'offer', sdp });
          round = theirs;
          voice ??= pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio') ?? null;
          if (voice) voice.direction = 'sendrecv';
          await pc.setLocalDescription(await pc.createAnswer());
          await agree();
          await tell('answer', round > 1 ? undefined : door);              // to mend it through every door, there is no time to lose
        } else if (k === 'answer' && first && typeof sdp === 'string' && theirs === round && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription({ type: 'answer', sdp });
          await agree();
        }
      });
    },
    close() { clearInterval(line.patience); pc.close(); },
  };
  return line;
}

/** Waits until the browser knows its own addresses, or at least the one that counts. The rest is sent after it. @returns {Promise<void>} */
function addresses(pc) {
  return new Promise((done) => {
    // when we are mending, "complete" may still be the news from last time: then there is no address in here yet
    const all = () => { if (pc.iceGatheringState === 'complete' && /a=candidate/.test(pc.localDescription?.sdp ?? '')) done(); };
    pc.addEventListener('icegatheringstatechange', all);
    pc.addEventListener('icecandidate', ({ candidate }) => { if (/ typ srflx/.test(candidate?.candidate ?? '')) setTimeout(done, 100); });      // how we look from outside
    setTimeout(done, 600);                   // a STUN server that never answers, or no network at all
    all();
  });
}

// ---------------------------------------------------------------- what the game gets

/**
 * @param {object} o
 * @param {ReturnType<typeof createLine>} o.line
 * @param {ReturnType<typeof createSignal>} o.signal
 * @param {string} o.friend  their name at the meeting place
 * @param {() => void} o.done  we are not coming back to the meeting place
 */
function createLink({ line, signal, friend, done }) {
  const { pc, fast, sure, first } = line;
  let closed = false, held = null, heard = now(), spoke = 0, looked = now();
  let trouble = 0, woke = -Infinity, tried = -Infinity, tries = 0, called = -Infinity;     // when we last had any, and what we did about it
  let pulse = '', pulseAt = -Infinity, feeling = false;
  /** @type {MediaStream | null} */ let theirs = null;
  /** @type {Link['onVoice']} */ let onVoice = null;
  let mic = Promise.resolve();

  /**
   * A page that is building a map says nothing for seconds, but its browser goes on confirming what we send. So silence
   * with a pulse is not a bad line, and nobody has to do anything about it.
   */
  async function feelPulse() {
    if (feeling) return;
    feeling = true;
    try {
      let beat = '';
      (await pc.getStats()).forEach((x) => { if (x.type === 'candidate-pair') beat += `${x.bytesReceived} ${x.responsesReceived} ${x.requestsReceived};`; });
      if (pulse && beat !== pulse) pulseAt = now();
      pulse = beat;
    } catch { /* then we do not know */ }
    feeling = false;
  }

  /** @type {Link} */
  const link = {
    kind: 'direct', onPacket: null, onLost: null,
    get silence() { return now() - Math.max(heard, pulseAt); },
    get onVoice() { return onVoice; },
    set onVoice(fn) { onVoice = fn; if (theirs) fn?.(theirs); },            // they may have been talking for a while
    send(packet) {
      if (closed) return;
      // Something is still waiting to leave, so the line cannot take more. When it has gone, only the newest is worth sending:
      // on a line that loses one in ten, a queue of three would make every packet a quarter older
      if (fast.bufferedAmount) held = packet; else { held = null; shoot(packet); }
    },
    sendVoice(stream) {
      const track = stream?.getAudioTracks()[0] ?? null;
      mic = mic.then(async () => { if (closed) return; await line.mouth.replaceTrack(track); word(track ? 'mic on' : 'mic off'); }).catch((e) => console.warn('no voice', e));
    },
    close() { end(); },
  };
  function shoot(what) { try { fast.send(typeof what === 'string' ? what : JSON.stringify(what)); spoke = now(); } catch { /* not open. The next one will do */ } }
  function word(text) { try { sure.send(text); } catch { /* as above */ } }
  /** The long way round, by note. @param {string} k @param {Door} [door] */
  const say = (k, door) => signal.send({ k, to: friend, call: line.number }, door);

  fast.bufferedAmountLowThreshold = 0;
  fast.onbufferedamountlow = () => { if (held) link.send(held); };
  fast.onmessage = ({ data }) => {
    if (closed || typeof data !== 'string') return;
    heard = now();
    if (data === '.' || data.length > 20000) return;
    if (data === 'bye') { end('left'); return; }
    let packet; try { packet = JSON.parse(data); } catch { return; }
    if (packet && typeof packet === 'object' && !Array.isArray(packet)) link.onPacket?.(packet);
  };
  sure.onmessage = ({ data }) => {
    if (closed) return;
    heard = now();
    if (data === 'bye') end('left');
    else if (data === 'mic on' && !theirs && line.ear) { theirs = new MediaStream([line.ear]); onVoice?.(theirs); }
    else if (data === 'mic off' && theirs) { theirs = null; onVoice?.(null); }       // WebRTC would not tell us that a voice has stopped
  };
  sure.onclose = () => end('left');                     // their browser has hung up

  const watch = setInterval(look, 250);
  pc.addEventListener('iceconnectionstatechange', look);
  function look() {
    if (closed) return;
    const t = now(), dead = /disconnected|failed/.test(pc.iceConnectionState);
    if (t - looked > 1600) heard = t;                   // it was us who were not there
    looked = t;
    if (t - spoke > PING) shoot('.');
    if (t - heard > FRESH) feelPulse(); else pulse = '';
    const quiet = link.silence;
    if (quiet < QUIET && !dead) {
      if (trouble && t - trouble > 10000) { trouble = tries = 0; signal.settle(); }
      return;
    }
    trouble = t;
    if (t - woke > 3000) { woke = t; signal.wake(); }
    // As long as the browser thinks that all is well, their page may just be busy. Two tries are enough then.
    if ((dead || (quiet > BROKEN && tries < 2)) && t - tried > 3000) { tried = t; tries++; mend(); } else if (first) line.nudge();
    if (dead && quiet > HOPELESS) end('error');
  }
  /** Whoever made the call has to make it again. The other one can only ask for it. @param {Door} [door] */
  function mend(door) {
    if (!first) say('lost', door);
    else if (now() - called < 1500) line.again(door);     // we just have, but maybe they could not hear it yet
    else { called = now(); line.call(); }
  }

  /** why: what the game is told. Nothing, if it was us who left. */
  function end(why = null, unloading = false) {
    if (closed) return;
    closed = true;
    clearInterval(watch);
    globalThis.removeEventListener?.('pagehide', hidden);
    globalThis.removeEventListener?.('online', online);
    if (!why) { word('bye'); shoot('bye'); shoot('bye'); }
    if (why || unloading) line.close(); else setTimeout(line.close, 500);   // give the goodbye time to arrive
    if (!why && trouble) say('bye').then(done); else done();
    if (!why) return;
    if (theirs) { theirs = null; onVoice?.(null); }
    link.onLost?.(why);
  }
  const hidden = () => end(null, true);
  /** Back on the net, probably with another address. Whatever we said before is no use to anybody any more. */
  const online = () => { signal.wake(); called = -Infinity; trouble = tried = now(); mend(); };
  globalThis.addEventListener?.('pagehide', hidden);
  globalThis.addEventListener?.('online', online);

  return {
    link,
    /** A door to the meeting place has opened. If that is because we are in trouble, there is no time to lose. @param {Door} door */
    door(door) { if (trouble) mend(door); },
    /** @param {Note} note @param {Door} door */
    note(note, door) {
      if (note.call !== line.number) return;             // about an earlier call, and late
      if (note.k === 'bye') end('left'); else if (note.k === 'lost') mend(door); else line.take(note, door);
    },
  };
}

// ---------------------------------------------------------------- who meets whom

/**
 * The code that was made up in this tab. It stays the same for as long as the tab is there, so that the link you sent
 * keeps working when you start again, and when the page is reloaded.
 */
let ours = '';
const KEPT = 'other-left:code';
function ourCode() { try { ours ||= readCode(sessionStorage.getItem(KEPT)); } catch { /* not in this frame */ } return ours; }
function newCode() { ours = makeCode(); try { sessionStorage.setItem(KEPT, ours); } catch { /* then a reload makes another one */ } return ours; }

/**
 * "failed" is how things look at the moment. The finder keeps looking all the same: a seat becomes free, a network comes
 * back. Only stop() ends it, and a link that has been handed over goes on after that.
 * @param {object} [options]
 * @param {string[]} [options.relays]  instead of the ones in the address (?relay=...) or the public ones
 * @param {any} [options.RTC]          for tests
 * @returns {Finder}
 */
export function createDirectFinder({ relays, RTC = globalThis.RTCPeerConnection } = {}) {
  let visit = null;
  /** @type {Finder} */
  const finder = {
    kind: 'direct', onState: null, onLink: null,
    start({ code: given }) {
      finder.stop();
      finder.onState?.({ stage: 'connecting' });
      if (!RTC || !globalThis.WebSocket || !globalThis.crypto?.subtle) { finder.onState?.({ stage: 'failed', why: 'unavailable' }); return; }
      const { hash = '', search = '' } = globalThis.location ?? {};
      // Something that cannot be a code is treated like any other wrong one: nobody is there
      const code = given ? readCode(given) || String(given).trim().toUpperCase().slice(0, 12) : readCode(hash) || ourCode();
      const go = (/** @type {string} */ code, fresh = true) => { visit = meet({ code, fresh, relays: relays ?? relaysIn(search), RTC, finder, renew: () => { visit.leave(); go(newCode()); } }); };
      go(code || newCode(), !code);
    },
    stop() { visit?.leave(); visit = null; },
  };
  return finder;
}

/**
 * @param {object} o
 * @param {string} o.code
 * @param {boolean} o.fresh  nobody else can know the code yet
 * @param {string[]} o.relays
 * @param {any} o.RTC
 * @param {Finder} o.finder
 * @param {() => void} o.renew  start again with a new code
 */
function meet({ code, fresh, relays, RTC, finder, renew }) {
  /** @type {Map<string, ReturnType<typeof createLine>>} everybody we are shaking hands with */
  const lines = new Map();
  /** @type {Map<string, { times: number, at: number }>} */
  const knocks = new Map();
  /** @type {{ who: string, first: boolean, call: ReturnType<typeof createLink> } | null} */
  let taken = null;
  /** @type {'' | import('../types').WhyNot} why it does not work, until there is news */
  let problem = '';
  let home = code === ours;            // we were here first, so it is us who open when somebody knocks
  let over = false, shown = '{"stage":"connecting"}';
  let knocked = 0, unheard = 0, knockTimer = null, noNetwork = null;       // unheard: knocks since somebody last told us that the seat is taken
  let calls = 0;                       // they have numbers, so that nobody takes a new one for an echo of the last
  /** @type {{ line: ReturnType<typeof createLine>, at: number } | null} whom we have asked to sit down */
  let asked = null;
  const visited = new Set(), address = invitation(code);
  const signal = createSignal({ code, relays, fresh, onNote, onDoor });
  patience();

  function tell() {
    if (over || taken) return;
    /** @type {FinderState} */
    const state = problem ? { stage: 'failed', why: problem } : lines.size ? { stage: 'joining' } : home && signal.open ? { stage: 'waiting', code, ...(address && { address }) } : { stage: 'connecting' };
    const text = JSON.stringify(state);
    if (text === shown) return;
    shown = text;
    finder.onState?.(state);
  }
  function fail(why) { problem = why; tell(); }
  function patience() { clearTimeout(noNetwork); noNetwork = signal.open ? null : setTimeout(() => fail('network'), NO_NETWORK); }
  function drop(who) {
    const line = lines.get(who);
    lines.delete(who);
    line?.close();
    if (line && asked?.line === line) { asked = null; ask(); }
  }

  /** @param {Door | null} door */
  function onDoor(door) {
    if (over) return;
    if (taken) { if (door) taken.call.door(door); return; }
    patience();
    if (door) {
      if (problem === 'network') problem = '';
      if (!lines.size && (!fresh || visited.has(door))) knock(door);
      if (!fresh && !knockTimer) knockAgain();
      visited.add(door);
    }
    tell();
  }

  /** @param {Door} [door] */
  function knock(door) { signal.send({ k: 'hi', home }, door); }
  /** Again, because the first knock may have been lost, and because two may have come in at the same moment. */
  function knockAgain() {
    clearTimeout(knockTimer);
    knockTimer = setTimeout(() => {
      knocked++;
      if (problem === 'busy' && ++unheard > 2) problem = '';                       // nobody says so any more
      if (!lines.size) { home ||= knocked >= 2 && !problem; knock(); }             // nobody opens? Then it is us who were here first
      tell();
      knockAgain();
    }, KNOCK[Math.min(knocked, KNOCK.length - 1)]);
  }
  /** Whoever we were shaking hands with has gone, or has given up on us. Either way we start from the beginning. */
  function backToTheDoor() { knocked = 0; knock(); knockAgain(); }

  /** @param {Note} note @param {Door} door */
  function onNote(note, door) {
    if (over) return;
    const { from: who, k, call } = note;
    let line = lines.get(who);
    if (taken?.who === who) { taken.call.note(note, door); return; }
    if (k === 'hi' || (taken && (k === 'offer' || k === 'answer'))) hi(note, line, door);
    else if (taken) return;
    else if (k === 'version') fail('version');
    else if (k === 'busy') {
      drop(who);
      // If it was us who called, they have found somebody else, and we wait for the next one
      if (line?.first || lines.size) return tell();
      if (code === ours) return renew();                 // our friends have met without us, while we were away. Then we open another car
      unheard = 0; home = false; knocked = SELDOM; fail('busy');
    } else if (k === 'offer') {
      // We have called each other at the same moment? The smaller name goes through. Two calls of theirs? The later one does
      if (line && (line.first ? signal.me < who : call < line.number)) return;
      if (line && (line.first || call > line.number)) { drop(who); line = undefined; }
      line ??= pickUp(who, call);
      if (line) { line.heard = now(); line.take(note, door); }
    } else if (line?.number === call) {
      line.heard = now();
      if (k !== 'bye') line.take(note, door);
      else { drop(who); if (!line.first) backToTheDoor(); }
    } else if (k === 'answer') signal.send({ k: 'bye', to: who, call }, door);     // we have hung up in the meantime. Then they had better knock again
    tell();
  }

  /** @param {Note} note @param {ReturnType<typeof createLine> | undefined} line @param {Door} door */
  function hi({ from: who, home: theyOpen }, line, door) {
    const last = knocks.get(who) ?? { times: 0, at: -Infinity };
    if (now() - last.at < 700) return;                   // the same knock, through another door
    if (knocks.size > 200) knocks.clear();
    knocks.set(who, { times: last.times + 1, at: now() });
    const before = last.times > 0;
    // The first reply goes back the way they came. If they knock again it has not arrived, so then we use every door.
    if (taken) { if (taken.first || before) signal.send({ k: 'busy', to: who }, before ? undefined : door); }       // one of us two is enough
    else if (line) line.again();
    else if (home) { if (lines.size < 6) pickUp(who)?.call(door); }
    else if (theyOpen && !lines.size) signal.send({ k: 'hi', to: who }, door);     // they have only just come in, and it is their door
  }

  /** One at a time, and whoever has been asked by us or by somebody else says so. Otherwise two might sit down on one seat. */
  function ask() {
    const line = [...lines.values()].find((x) => x.first && x.sure.readyState === 'open');
    if (over || taken || asked || !line) return;
    asked = { line, at: now() };
    line.sure.send('sit');
  }
  /** What is said on the line itself before both sit. */
  function word(who, line, data) {
    if (over || taken || lines.get(who) !== line) return;
    if (data === 'sat' && asked?.line === line) sit(who, line);
    else if (data === 'no' && line.first) { drop(who); tell(); }
    else if (data === 'sit' && !line.first) { line.sure.send(asked ? 'no' : 'sat'); if (!asked) sit(who, line); }
  }

  /** Get a line to somebody. @param {string} who @param {number} [number] we answer this call of theirs. Without it, it is us who call */
  function pickUp(who, number) {
    /** @type {ReturnType<typeof createLine>} */
    let line;
    const first = !number, since = now(), mine = number || ++calls;
    try { line = createLine({ RTC, first, number: mine, say: (note, door) => { signal.send({ ...note, to: who, call: mine }, door); } }); } catch (e) { console.warn('no line', e); fail('unavailable'); return undefined; }
    lines.set(who, line);
    problem = '';
    line.patience = setInterval(() => {
      const t = now() - since, open = line.sure.readyState === 'open';
      // Asked, and not a word. A slow computer may need its time, unless there is a queue
      const tooSlow = asked?.line === line && now() - asked.at > SAY_AGAIN && [...lines.values()].some((x) => x !== line && x.first && x.sure.readyState === 'open');
      if (tooSlow || now() - line.heard > NO_ANSWER) {
        // They have gone again. If not, they will knock once more when they hear this
        signal.send({ k: 'bye', to: who, call: mine });
        drop(who);
        if (!first) backToTheDoor();
        tell();
      } else if (t > NO_WAY && !open) { drop(who); knocked = SELDOM; fail('wall'); }       // they are there and answer, but only by note
      else if (first && line.agreed && line.round === 1 && t > ONCE_MORE) line.call();
      else line.nudge();
    }, 500);
    line.sure.onopen = ask;
    line.sure.onmessage = ({ data }) => word(who, line, data);
    line.sure.onclose = () => {                          // they have hung up. Most likely a note is on its way that says why
      if (lines.get(who) !== line) return;
      if (first) { drop(who); tell(); } else line.heard = now() - NO_ANSWER + SAY_AGAIN;
    };
    return line;
  }

  function sit(who, line) {
    if (over || taken) return;
    clearInterval(line.patience); clearTimeout(knockTimer); clearTimeout(noNetwork);
    lines.delete(who);
    const call = createLink({ line, signal, friend: who, done: () => { over = true; signal.close(); } });
    taken = { who, first: line.first, call };
    const others = [...lines.keys()];
    others.forEach(drop);
    // only then close the doors that we do not need any more
    Promise.all(others.map((to) => signal.send({ k: 'busy', to }))).then(() => { if (!over) signal.settle(); });
    finder.onLink?.(call.link, line.first);
  }

  return {
    /** The player has changed their mind. */
    leave() {
      if (over || taken) return;
      over = true;
      clearTimeout(knockTimer); clearTimeout(noNetwork);
      Promise.all([...lines].map(([to, { number }]) => { drop(to); return signal.send({ k: 'bye', to, call: number }); })).then(signal.close);
    },
  };
}

/** What to send your friend: this page, with the code at the end. Not from a file on your disk, that would be no use to anybody. */
function invitation(code) {
  if (!/^https?:/.test(globalThis.location?.protocol ?? '')) return undefined;
  const url = new URL(location.href), relays = url.searchParams.getAll('relay');
  url.search = '';
  for (const relay of relays) url.searchParams.append('relay', relay);
  url.hash = code;
  return url.href;
}
