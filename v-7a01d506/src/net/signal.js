// How two browsers find each other when there is no server of ours. Both know the same short code. They meet at public
// relays, tell each other where to call (WebRTC's offer and answer), and from then on talk directly (links/direct.js).
//
//   const signal = createSignal({ code, onNote: (note, door) => {}, onDoor: (door) => {} });
//   signal.send({ k: 'hi' });                      // to everybody with the same code, through every open door
//   signal.send({ k: 'offer', to: id, ... }, door) // to one of them, back through the door they came in by
//
// A "door" is the connection to one relay. All of them are tried at once and whichever is quickest wins, so one that is
// down, slow or in a bad mood does not matter.
//
// Which relays, and why these (tried from real browsers in December 2026, each of them alone as well):
//  - Nostr relays pass on "ephemeral" events (NIP-01, kinds 20000 to 29999) to whoever is listening and need not store
//    them. Many are open to everybody. These three have different owners, took every note of ours, and brought two people
//    together within 1.8 to 2.2 s. Any one of them is enough. Somebody else tests hundreds of relays with such events
//    every day (permissionlesstech/georelays on GitHub): these passed on 56, 56 and 54 of the last 60 days, and there was
//    no day on which all three failed. Next in line if one has to go: relay.ditto.pub, relay.angor.io, relay.mostro.network.
//  - Not PeerJS Cloud. It passes on genuine WebRTC offers and hangs up on everything else, so also on one in an envelope.
//    But a PeerServer of your own (npx peerjs --port 9000) does fine, see ?relay= below.
//  - Not the public MQTT brokers of HiveMQ, EMQX and Mosquitto: their owners want them used for trying things out only.
// They are guest rooms. A visit is one or two short notes, nothing stays behind, and most doors are closed after it.

/** @typedef {{ from: string, k: string, [more: string]: any }} Note  k: what kind of note */
/** @typedef {{ url: string, open: boolean, [inner: string]: any }} Door */

export const RELAYS = [
  'wss://relay.primal.net',
  'wss://nostr.data.haus',
  'wss://nostr.sathoarder.com',
];
/**
 * ?relay=ws://127.0.0.1:8787 in the address, once or several times, is used instead of the public ones (see tools/relay.mjs).
 * One that ends in /peerjs is spoken to like a PeerServer, any other like a Nostr relay.
 */
export function relaysIn(search) {
  const own = new URLSearchParams(search).getAll('relay').filter((url) => /^wss?:\/\//.test(url));
  return own.length ? own : RELAYS;
}

// ---------------------------------------------------------------- the code

// No vowels, and no 3 or 4 that could stand in for one, so that nobody is sent a code that reads as a word. Of letters
// that look alike only one is in here, and the others are understood to mean it.
const LETTERS = '256789CFHJKMNPQRTVWX';
const LOOKS_LIKE = { S: '5', Z: '2', B: '8', G: '6', O: 'Q', 0: 'Q', U: 'V' };
const RUDE = /FV?CK|FKN|CV?NT|WTF|PRN|PRCK/;     // some people manage without vowels

export function makeCode() {
  let code = '';
  while (code.length < 5) {
    const [r] = random(1), letter = LETTERS[r % 20];
    if (r < 240 && letter !== code.at(-1)) code += letter;     // 240: all equally likely. Never "double K", that gets lost on the phone
  }
  return RUDE.test(code) ? makeCode() : code;
}

/** The code in whatever somebody typed or pasted: "k7 qwx", or the whole address. '' if there is none in it. */
export function readCode(text) {
  const code = String(text ?? '').split('#').pop().toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[SZBGO0U]/g, (c) => LOOKS_LIKE[c]);
  return /^[256789CFHJKMNPQRTVWX]{5}$/.test(code) && !/(.)\1/.test(code) ? code : '';
}

// ---------------------------------------------------------------- envelopes

const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const bytes = (text) => new TextEncoder().encode(text);
const hex = (data) => [...new Uint8Array(data)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (text) => Uint8Array.from(text.match(/../g), (h) => parseInt(h, 16));
const base64 = (data) => btoa([...data].map((b) => String.fromCharCode(b)).join(''));
const unbase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const join = (...parts) => { const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all; };
const hkdf = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: bytes(info) });
const AES = { name: 'AES-GCM', length: 256 }, CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const LONGEST = 16000;       // characters. The longest honest note is an offer, about 3000

/** @type {Map<string, ReturnType<typeof derive>>} */
const derived = new Map();
const fromCode = (code) => { if (!derived.has(code)) derived.set(code, derive(code)); return derived.get(code); };
/**
 * Everything that follows from the code: the name of the meeting place and the key for the envelopes. Slow on purpose,
 * about a tenth of a second: there are only a few million codes, and trying them all should at least take a while.
 */
async function derive(code) {
  const { subtle } = crypto;
  const slow = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('other-left'), iterations: 600000 }, await subtle.importKey('raw', bytes(code), 'PBKDF2', false, ['deriveBits']), 256);
  const root = await subtle.importKey('raw', slow, 'HKDF', false, ['deriveKey', 'deriveBits']);
  return { topic: hex(await subtle.deriveBits(hkdf('topic'), root, 128)), key: await subtle.deriveKey(hkdf('notes'), root, AES, false, ['encrypt', 'decrypt']) };
}
async function seal(key, thing) {
  const iv = random(12);
  return base64(join(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes(JSON.stringify(thing))))));
}
/** null for anything that was not sealed with this key */
async function unseal(key, text) {
  try {
    const data = unbase64(text), thing = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) }, key, data.subarray(12))));
    return thing && typeof thing === 'object' ? thing : null;
  } catch { return null; }
}

// ---------------------------------------------------------------- signing, for Nostr
// Relays only take signed events. The signature (BIP-340) is over a curve that browsers do not offer, so here is the
// smallest version of it. The key is made up for the occasion and thrown away: it proves nothing about anybody.

const P = 2n ** 256n - 2n ** 32n - 977n, N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;
const mod = (a, m = P) => { const r = a % m; return r < 0n ? r + m : r; };
const number = (data) => BigInt('0x' + hex(data));
const bytes32 = (n) => unhex(n.toString(16).padStart(64, '0'));
const sha256 = async (data) => new Uint8Array(await crypto.subtle.digest('SHA-256', data));
const tagged = async (tag, ...parts) => { const t = await sha256(bytes(tag)); return sha256(join(t, t, ...parts)); };

/** k times the generator point: [x, y]. A third coordinate (Jacobian) saves dividing until the very end. */
function times(k) {
  let x = 0n, y = 1n, z = 0n;                                    // z = 0: nothing yet
  for (const bit of k.toString(2)) {
    const a = x * x % P, b = y * y % P, c = b * b % P, d = 2n * ((x + b) ** 2n - a - c) % P, e = 3n * a % P;      // double it
    x = mod(e * e - 2n * d); z = 2n * y * z % P; y = mod(e * (d - x) - 8n * c);
    if (bit === '0') continue;
    if (!z) { x = GX; y = GY; z = 1n; continue; }
    const zz = z * z % P, h = mod(GX * zz - x), r = mod(GY * zz % P * z - y), hh = h * h % P, hhh = h * hh % P, v = x * hh % P;   // and add one
    x = mod(r * r - hhh - 2n * v); y = mod(r * (v - x) - y * hhh); z = z * h % P;
  }
  let inv = 1n, base = z;                                        // 1/z = z^(P-2)
  for (let left = P - 2n; left; left >>= 1n) { if (left & 1n) inv = inv * base % P; base = base * base % P; }
  return [x * inv % P * inv % P, y * inv % P * inv % P * inv % P];
}
/** BIP-340. aux: 32 random bytes; only the tests pass their own. */
export async function sign(message, secret, aux = random(32)) {
  const d0 = number(secret), [px, py] = times(d0), d = py & 1n ? N - d0 : d0, pub = bytes32(px);
  const mask = await tagged('BIP0340/aux', aux), hidden = bytes32(d).map((b, i) => b ^ mask[i]);
  const k0 = mod(number(await tagged('BIP0340/nonce', hidden, pub, message)), N), [rx, ry] = times(k0), k = ry & 1n ? N - k0 : k0;
  const e = mod(number(await tagged('BIP0340/challenge', bytes32(rx), pub, message)), N);
  return { pub: hex(pub), sig: hex(join(bytes32(rx), bytes32(mod(k + e * d, N)))) };
}

// ---------------------------------------------------------------- two languages that relays speak
// Each one says where to connect, what to say first, how to ask "are you still there?", what a message from the relay
// means and how to wrap a note. read() answers { ready }, { text, from }, { next } (hang up and try again), { no } (it does
// not want us) or {} for everything that does not matter here.

const KIND = 26102;          // ours; nobody has registered it. 02 is the number on the car

/** Nostr: everybody listens for one tag and sends signed throwaway events that carry it. */
function nostr(url, topic) {
  const secret = random(32), pubkey = hex(bytes32(times(number(secret))[0]));
  const listen = ['REQ', 'car', { kinds: [KIND], '#x': [topic], limit: 1 }];
  let live = false;
  return {
    url: () => { live = false; return url; },
    first: [listen], still: [listen],                            // asking again is allowed, and always gets an answer
    read(m) {
      const [what, , x, reason] = Array.isArray(m) ? m : [];
      if (what === 'EOSE') { live = true; return { ready: true }; }
      if (what === 'EVENT') return live ? { text: x?.content } : {};     // before EOSE come old ones that were still lying around
      const excuse = what === 'CLOSED' ? x : what === 'OK' && x === false && !/^(duplicate|mute)/.test(reason) ? reason : null;
      return excuse === null ? {} : /^(error|rate-limited)/.test(excuse) ? { next: true } : { no: true };
    },
    async wrap(text) {
      const created_at = Math.floor(Date.now() / 1000), tags = [['x', topic]];
      const id = await sha256(bytes(JSON.stringify([0, pubkey, created_at, KIND, tags, text])));
      return [['EVENT', { id: hex(id), pubkey, created_at, kind: KIND, tags, content: text, sig: (await sign(id, secret)).sig }]];
    },
  };
}

/**
 * PeerJS: no tags, only names, and a name belongs to one browser at a time. So everybody with the same code knows the
 * same four names, takes the first one that is free and calls out to the other three. Whoever made up the code is surely
 * the first to come; everybody else tries that name last. It keeps a letter for five seconds if nobody has the name.
 */
function peerjs(url, topic, fresh) {
  const names = [...'abcd'].map((x) => topic + x);
  let me = '', tried = 0;
  return {
    url() {
      me = tried < 4 ? names[(tried + (fresh ? 0 : 1)) % 4] : topic + hex(random(4));     // a fifth person can still knock
      return `${url}?key=peerjs&id=${me}&token=${hex(random(8))}`;
    },
    first: [], get still() { return [{ type: 'HEARTBEAT' }, { type: 'CANDIDATE', dst: me, payload: '' }]; },     // heartbeats get no answer, but a letter to myself comes back
    read(m) {
      if (m?.type === 'OPEN') { tried = 0; return { ready: true }; }
      if (m?.type === 'ID-TAKEN') { tried++; return { next: true, now: true }; }
      if (m?.type === 'OFFER') return { text: m.payload, from: m.src };
      return m?.type === 'ERROR' || m?.type === 'INVALID-KEY' ? { no: true } : {};
    },
    wrap: async (text, to) => (to ? [to] : names.filter((name) => name !== me)).map((dst) => ({ type: 'OFFER', dst, payload: text })),
  };
}

// ---------------------------------------------------------------- the meeting place

const VERSION = 1;           // of the notes. Goes up when an old page would misunderstand a new one
const OPEN_WITHIN = 7000;    // ms. A door that takes longer is stuck
const STILL_THERE = 40000;   // ms between two "are you still there?". PeerJS forgets us after 90 s, others after 100
const HURRY = 1000;          // ms to answer that question when the connection is in trouble

/**
 * @param {object} o
 * @param {string} o.code
 * @param {string[]} [o.relays]
 * @param {boolean} [o.fresh]  the code has only just been made up, so nobody else can be there yet
 * @param {(note: Note, door: Door) => void} o.onNote  a note from somebody with the same code, to me or to everybody. Each one only once
 * @param {(door: Door | null) => void} o.onDoor  this door has just opened; null: one has closed. How many are open: signal.open
 */
export function createSignal({ code, relays = RELAYS, fresh = false, onNote, onDoor }) {
  const me = hex(random(8));
  const heard = new Set();                            // notes seen so far: the same one comes in through every door
  /** @type {Map<string, Promise<CryptoKey | null>>} the key that only the two of us have */
  const friends = new Map();
  /** @type {Door[]} */
  let doors = [];
  let closed = false, hurry = false, count = 0, tick = 0, check = 0;
  /** @type {CryptoKey} */ let key;
  /** @type {CryptoKeyPair} */ let mine;
  let half = '';                                      // the half of `mine` that goes out with every note
  let queue = Promise.resolve();                      // notes are opened one by one, in the order they came in

  (async () => {
    const [meeting, pair] = await Promise.all([fromCode(code), crypto.subtle.generateKey(CURVE, false, ['deriveBits'])]);
    key = meeting.key; mine = /** @type {CryptoKeyPair} */ (pair);
    half = base64(new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey)));
    if (closed) return;
    doors = relays.map((url) => ({ url, talk: (/\/peerjs\/?$/.test(url) ? peerjs : nostr)(url, meeting.topic, fresh), wanted: true, open: false, ws: null, since: 0, wait: 0, timer: 0, asked: false, where: new Map() }));
    doors.forEach(enter);
    tick = /** @type {any} */ (setInterval(ask, STILL_THERE));
    globalThis.addEventListener?.('online', online);
  })().catch((e) => console.warn('no meeting place', e));
  /** The network is back. No need to sit out the pause. */
  function online() { for (const d of doors) if (d.wanted && !d.ws) leave(d, true); }

  /**
   * The code is short enough to be found out one day from a recording of these notes, and an offer contains your address
   * on the internet. So whatever goes to one person is sealed a second time, with a key made from two halves (ECDH). The
   * secret halves never leave the browsers and are gone when the page is.
   */
  async function keyWith(theirHalf) {
    const { subtle } = crypto;
    const shared = await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('raw', unbase64(theirHalf), CURVE, false, []) }, mine.privateKey, 256);
    return subtle.deriveKey(hkdf('us'), await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']), AES, false, ['encrypt', 'decrypt']);
  }

  /** @param {Door} door */
  function enter(door) {
    clearTimeout(door.timer);
    if (closed || !door.wanted || door.ws) return;
    let ws;
    try { ws = new WebSocket(door.talk.url()); } catch { door.wanted = false; return; }     // this page may not go there
    door.ws = ws;
    door.timer = setTimeout(() => leave(door), OPEN_WITHIN);
    const current = (fn) => (e) => { if (door.ws === ws) fn(e); };                           // an old connection may still have something to say
    ws.onopen = current(() => put(door, door.talk.first));
    ws.onclose = ws.onerror = current(() => leave(door));
    ws.onmessage = current((e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      door.asked = false;
      const { ready, text, from, next, now, no } = door.talk.read(m);
      if (no) door.wanted = false;
      if (no || next) leave(door, now);
      else if (ready && !door.open) { clearTimeout(door.timer); door.open = true; door.since = Date.now(); onDoor(door); }
      else if (typeof text === 'string' && text && text.length < LONGEST) queue = queue.then(() => receive(door, text, from)).catch((e) => console.warn('a strange note', e));
    });
  }
  /** Out, and in again after a while if we still want to. @param {Door} door */
  function leave(door, now = false) {
    const { ws, open } = door;
    clearTimeout(door.timer);
    if (open && Date.now() - door.since > 20000) door.wait = 0;      // it had worked. One that lets us in and throws us out again has not
    door.ws = null; door.open = door.asked = false;
    try { ws?.close(); } catch { /* it had never opened */ }
    if (closed) return;
    if (door.wanted) {
      if (!now) door.wait = Math.min(hurry ? 3000 : 30000, door.wait * 2 || (hurry ? 250 : 1000));
      door.timer = setTimeout(() => enter(door), now ? 0 : door.wait);
    }
    if (open) onDoor(null);
  }
  function put(door, messages) {
    for (const m of messages) try { door.ws.send(JSON.stringify(m)); } catch { /* it is just closing, and onclose will say so */ }
  }
  /** Is everybody still there? A connection can be dead for minutes before the browser notices. */
  function ask() {
    for (const door of doors) if (door.open) { if (door.asked) leave(door, true); else { door.asked = true; put(door, door.talk.still); } }
  }

  async function receive(door, text, from) {
    const note = await unseal(key, text);
    if (closed || !note || typeof note.from !== 'string' || note.from === me || (note.to && note.to !== me)) return;
    const name = note.from + ' ' + note.n;
    if (heard.has(name)) return;
    if (heard.size > 5000) heard.clear();
    heard.add(name);
    if (from) door.where.set(note.from, from);
    if (note.v !== VERSION) { onNote({ k: 'version', from: note.from }, door); return; }
    if (!friends.has(note.from)) {
      if (friends.size > 100) friends.delete(friends.keys().next().value);
      friends.set(note.from, keyWith(note.half).catch(() => null));
    }
    // Anybody with the code can say hi. Everything else has to come out of an envelope that only the two of us can seal,
    // or a third person could say goodbye in your friend's name.
    const ours = note.to && await friends.get(note.from), inside = note.to ? ours && await unseal(ours, note.box) : { k: note.k === 'hi' ? 'hi' : null, home: note.home === true };
    if (!closed && typeof inside?.k === 'string') onNote({ ...inside, from: note.from }, door);
  }

  return {
    me,
    /** how many doors are open right now */
    get open() { return doors.filter((d) => d.open).length; },
    /** @param {{ k: string, to?: string, [more: string]: any }} note @param {Door} [door] only through this one, if it is still open */
    async send({ to, ...inside }, door) {
      try {
        const ours = to && await friends.get(to), n = ++count;
        if (to && !ours) return;                      // we have never heard from them
        const text = await seal(key, { v: VERSION, from: me, n, half, ...(to ? { to, box: await seal(ours, inside) } : inside) });
        for (const d of door?.open ? [door] : doors) if (d.open) put(d, await d.talk.wrap(text, d.where.get(to)));
      } catch (e) { console.warn('could not send a note', e); }
    },
    /** The two have met. Two doors stay open, in case somebody else knocks or the connection breaks; we leave the others. */
    settle() {
      hurry = false; clearTimeout(check);
      for (const d of doors.filter((x) => x.wanted).sort((a, b) => +b.open - +a.open).slice(2)) { d.wanted = false; leave(d); }
    },
    /** The connection is in trouble, and the network probably too: we need every door, and quickly. May be said again and again. */
    wake() {
      if (closed) return;
      for (const d of doors) {
        d.wanted = true; d.asked = false;
        d.where.clear();                              // your friend may have had to come in again, under another name
        if (!hurry && !d.open) { d.wait = 0; leave(d, true); }      // after that they are tried again and again, but not in a storm
      }
      hurry = true;
      ask();
      clearTimeout(check);
      check = /** @type {any} */ (setTimeout(() => { for (const d of doors) if (d.open && d.asked) leave(d, true); }, HURRY));
    },
    close() {
      if (closed) return;
      closed = true;
      clearInterval(tick); clearTimeout(check);
      globalThis.removeEventListener?.('online', online);
      doors.forEach((d) => leave(d));
    },
  };
}
