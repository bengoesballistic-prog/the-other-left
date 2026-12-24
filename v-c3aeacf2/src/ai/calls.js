// The language of the game, for people who shout and people who tap keys.
//
//   corners   soft left < left < HARD left (or "left, left, LEFT!") < U-turn left, and the same to the right
//   also      straight, go / flat out, brake / slow down, jump, mud, keep left / keep right, zigzag, "…and it tightens"
//   "mud" is whatever is about to end up on the windscreen: snow, sand, water, gulls, straw. One call, many words
//   "go back", "wrong way", "turn around", "reverse": stop at once, this is not it. What the driver makes of that depends on where he is
//
// Turns key taps and speech-recognition text into Calls the AI driver understands.

/** @typedef {import('../types').Call} Call */
/** @typedef {'left'|'right'|'straight'|'brake'|'mud'|'jump'|'keepLeft'|'keepRight'|'dial1'|'dial2'|'dial3'|'dial4'|'dial5'|'dial6'|'dial7'|'dial8'|'dial9'} CallKey */

/** Taps closer together than this count as the same shout getting tighter. */
export const REPEAT_WINDOW = 0.6;

/** @returns {Call} */
function make(kind, dir, strength, t, hairpin = false) {
  return { kind, dir, strength: /** @type {1|2|3} */ (Math.max(1, Math.min(3, strength))), hairpin, t };
}
/** Corner by level: 1 soft, 2 normal, 3 hard, 4 U-turn. */
const corner = (dir, level, t) => make('turn', dir, level, t, level >= 4);

/**
 * Keys. A and D: tap once for soft, again for a proper corner, three times for HARD, four for a U-turn.
 * Or go straight there with the number row, laid out like a steering dial:
 * 1 U-turn left · 2 hard left · 3 left · 4 soft left · 5 straight · 6 soft right · 7 right · 8 hard right · 9 U-turn right.
 */
export class CallKeys {
  constructor() { this.reset(); }
  reset() { this.last = ''; this.lastT = -9; this.count = 0; }
  /**
   * @param {CallKey} key
   * @param {number} now seconds
   * @returns {Call}
   */
  tap(key, now) {
    this.count = key === this.last && now - this.lastT < REPEAT_WINDOW ? this.count + 1 : 1;
    this.last = key;
    this.lastT = now;
    const n = Math.min(4, this.count);
    if (key === 'left') return corner(1, n, now);
    if (key === 'right') return corner(-1, n, now);
    if (key === 'brake') return make('brake', 0, n, now);
    if (key === 'mud' || key === 'jump') return make(key, 0, 1, now);
    if (key === 'keepLeft') return make('keep', 1, 1, now);
    if (key === 'keepRight') return make('keep', -1, 1, now);
    if (key.startsWith('dial')) {
      const at = Number(key[4]);
      if (at < 5) return corner(1, 5 - at, now);
      if (at > 5) return corner(-1, at - 5, now);
    }
    return make(n > 1 ? 'go' : 'straight', 0, n, now);
  }
  /** Which voice clip goes with a call made by key. @param {Call} call @param {string} [glass] what lands on the windscreen in this country: Place.glass */
  static line(call, glass = 'mud') {
    const side = call.dir > 0 ? 'L' : 'R';
    if (call.kind === 'turn') return `you.${side}${call.hairpin ? 'H' : call.strength}`;
    if (call.kind === 'keep') return `you.keep.${side}`;
    if (call.kind === 'brake') return call.strength > 1 ? 'you.brake2' : 'you.brake';
    if (call.kind === 'mud' && DIRT[meant(call, glass)]) return `you.mud.${meant(call, glass)}`;
    return `you.${call.kind}`;
  }
  /** The call in words, for the screen. @param {Call} call @param {string} [glass] */
  static text(call, glass = 'mud') {
    const side = call.dir > 0 ? 'LEFT' : 'RIGHT';
    if (call.kind === 'turn') return call.hairpin ? `U-TURN ${side}!` : [`Soft ${side.toLowerCase()}`, `${side}`, `HARD ${side}!`][call.strength - 1];
    if (call.kind === 'keep') return `Keep ${side.toLowerCase()}`;
    if (call.kind === 'brake') return call.strength > 1 ? 'BRAKE! BRAKE!' : 'Brake!';
    return { straight: 'Straight', go: 'GO! GO! GO!', mud: DIRT[meant(call, glass)] || 'Mud!', jump: 'Jump!' }[call.kind];
  }
}

/** What the M key shouts where there is no mud. By what lands on the windscreen: Place.glass */
const DIRT = { snow: 'Snow!', dust: 'Sand!', rain: 'Water!', gulls: 'Seagulls!', husks: 'Straw!' };

/** "Sand!" is sand, even where the gulls are the bigger problem. @type {[string, RegExp][]} */
const NAMED = [['mud', /^mud/], ['snow', /^(snow|ice|icy|slush)/], ['dust', /^(sand|dust)/], ['rain', /^(water|flood)/], ['gulls', /^(gull|seagull|seagal|birds)/], ['husks', /^(straw|husk|chaff)/]];
/** What is on its way to the windscreen: the thing that was shouted, or else what usually lands there. @param {Call & { what?: string }} call @param {string} glass */
const meant = (call, glass) => call.what || glass;
/**
 * For the M key, which cannot say what it means: the next thing ahead that ends up on the glass. Only a coast has two kinds of that.
 * @param {{ stage: import('../types').Stage, s: number }} run @returns {string} for line() and text()
 */
export function dirtAhead({ stage: { place, puddles, drops }, s }) {
  const next = (/** @type {{ s: number }[]} */ list) => list.find((x) => x.s > s - 5)?.s ?? Infinity;
  return place.glass === 'gulls' && next(puddles) < next(drops) ? 'dust' : place.glass;
}

// What people say, and what recognisers think they said.
const WORDS = [
  ['L', /^(left|lefts|lefty|lift|laughed|loved|leff?|lef|lept|theft)$/],
  ['R', /^(rights?|write|wright|rite|bright|ride|light|rye?t)$/],
  ['1', /^(soft|softly|softer|salt|easy|slight|slightly|gentle|gently|little|bit|kink|shallow|open)$/],
  ['2', /^(medium|normal|proper|regular)$/],
  ['3', /^(hard|harder|sharp|sharply|tight|big|heart|hart|card|severe|heavy|square|ninety)$/],
  ['P', /^(u-turn|hairpins?|airpin|hairpen|switchback)$/],
  ['T', /^(tightens?|tightening|tighter|closes|closing)$/],
  ['K', /^(keep|stay|hug|hold)$/],
  ['Z', /^(zigzag|chicane|esses|wiggles?)$/],
  ['S', /^(straight|strait|street|state|straighten|ahead|forward)$/],
  ['G', /^(go|goes|goal|gogo|flat|send|floor|fast|faster|gas|full|boot|finish)$/],
  ['B', /^(brake|break|breaks|brakes|braking|slow|slower|slowly|stop|careful|wait|danger|whoa|woah)$/],
  ['X', /^(reverse|reversing|backwards?)$/],
  ['M', /^(mud|muddy|puddles?|water|flood(?:s|ed|ing)?|snow|snowy|snowdrifts?|slush|ice|icy|sand|sandy|dust|dusty|gulls?|seagulls?|seagal|birds|straw|husks|chaff)$/],
  // Mud as well, but only by themselves. Next to a side they are something else: "hard corn(er) left", "drift right", "bird left" for "hard left"
  ['m', /^(corn|drifts?|bird|hay)$/],
  ['J', /^(jump|jumps|crest|bump|hump)$/],
  [',', /^(then|into|and|next|after)$/],
  ['N', /^(no|not|dont|don't|other)$/],
];
const symbol = (word) => {
  for (const [s, re] of WORDS) if (/** @type {RegExp} */ (re).test(word)) return /** @type {string} */ (s);
  return '';
};

/** Lower case, and things people say in two words as one: "You turn", "u turn", "180" -> "u-turn". */
export const normalise = (text) => text.toLowerCase().replace(/\u2019/g, "'")
  .replace(/\b(?:all|that'?s|you'?re|you are)[\s-]+right\b/g, 'alright')          // agreeing, not steering
  // "go back" is the opposite of "go"
  .replace(/\b(?:(?:go|get|come|turn|drive)[\s-]+back(?:[\s-]+(?:up|out))?|back[\s-]+(?:it[\s-]+)?(?:up|out)|turn[\s-]+(?:it[\s-]+|the[\s-]+car[\s-]+)?a?round|wrong[\s-]+(?:way|road|turn|turning|track|direction))\b/g, 'reverse')
  .replace(/\b(left|right)[\s-]*hand(?:er|ers)?\b/g, '$1')
  .replace(/\blight(?=[\s-]+(?:left|right)\b)/g, 'slight')
  .replace(/\b90\b/g, 'ninety')
  .replace(/\b(?:u|you|yew|ew)[\s-]*turns?\b|\b(?:180|one[\s-]*eighty)\b/g, 'u-turn')
  .replace(/\b(?:hair|air|her)[\s-]+pins?\b/g, 'hairpin')
  .replace(/\bzig[\s-]*zags?\b/g, 'zigzag')
  .replace(/\bflat[\s-]+out\b/g, 'flat')
  .replace(/\b(?:slow|snow)[\s-]+down\b/g, 'slow')
  .replace(/\bsand[\s-]+it\b/g, 'send it')
  .replace(/\bsnow[\s-]+(?=drifts?\b)/g, 'snow')
  .replace(/\bsea[\s-]+(?=gulls?\b)/g, 'sea');

/** The words that mean something, with what they mean: "hard left" -> [['3', 'hard'], ['L', 'left']] @param {string} text @returns {[string, string][]} */
const wordsOf = (text) => normalise(text).split(/[^a-z'-]+/).map((word) => /** @type {[string, string]} */ ([symbol(word), word])).filter(([s]) => s);
/** "Hard left, left!" -> ['3','L','L'] */
export const symbolsOf = (text) => wordsOf(text).map(([s]) => s);

/**
 * Reads a running transcript. Recognisers send growing, sometimes revised, guesses for the same phrase;
 * this only reacts to words it has not acted on yet, so "left… left left… left left left" gets tighter as you say it.
 */
export class CallListener {
  constructor() { this.reset(); }
  reset() { this.done = 0; this.was = ''; this.phrase = -1; this.run = { dir: 0, n: 0, t: -9 }; }
  /**
   * @param {string} text  transcript of one phrase so far
   * @param {number} phraseId  changes when the recogniser starts a new phrase
   * @param {number} now seconds
   * @returns {Call[]}
   */
  hear(text, phraseId, now) {
    if (phraseId !== this.phrase) { this.phrase = phraseId; this.done = 0; this.was = ''; }
    const words = wordsOf(text), sym = words.map(([s]) => s);
    // "go" has grown into "go back": not one word more, but quite another one
    const turned = sym.findIndex((s, i) => s === 'X' && i < this.done && this.was[i] !== 'X');
    if (turned >= 0) this.done = turned;
    this.was = sym.join('');
    if (sym.length <= this.done) return [];
    const from = this.done;
    this.done = sym.length;

    /** @type {Call[]} */
    const out = [];
    const { run } = this;
    // a word that colours the next direction may have arrived in the previous guess
    let before = from - 1;
    while (sym[before] === 'm') before--;
    let mod = before >= 0 && '123PKZ'.includes(sym[before]) ? sym[before] : '';
    let braking = null;                      // "U-turn!" with no side yet: at least slow down
    const lastTurn = () => { const c = out[out.length - 1]; return c && c.kind === 'turn' ? c : null; };
    const again = () => run.dir !== 0 && now - run.t < 1.3;

    for (let i = from; i < sym.length; i++) {
      const s = sym[i];
      if (s === ',') { run.n = 0; run.dir = 0; mod = ''; continue; }
      if (s === 'N') { run.n = 0; run.dir = 0; mod = ''; continue; }
      if ('123KZ'.includes(s)) { mod = s; continue; }
      if (s === 'm' && (mod || 'LRP'.includes(sym[i + 1] || '-') || 'LR'.includes(sym[i - 1] || '-'))) continue;
      if (s === 'T') {
        const c = lastTurn();
        if (c) c.strength = 3; else if (again()) out.push(corner(run.dir, 3, now));
        continue;
      }
      if (s === 'P') {
        const next = sym[i + 1], prev = sym[i - 1];
        if (next !== 'L' && next !== 'R' && (prev === 'L' || prev === 'R')) {
          // "left U-turn": the corner just called is tighter than it sounded
          const c = lastTurn();
          if (c) { c.strength = 3; c.hairpin = true; } else if (again()) out.push(corner(run.dir, 4, now));
        } else {
          mod = 'P';
          if (next !== 'L' && next !== 'R') out.push((braking = make('brake', 0, 2, now)));
        }
        continue;
      }
      if (s === 'L' || s === 'R') {
        const dir = s === 'L' ? 1 : -1;
        if (mod === 'K') { out.push(make('keep', dir, 1, now)); mod = ''; continue; }
        if (mod === 'Z') { out.push(corner(dir, 2, now), corner(-dir, 2, now)); run.n = 0; run.dir = 0; mod = ''; continue; }
        run.n = run.dir === dir && now - run.t < 1.6 ? run.n + 1 : 1;
        run.dir = dir;
        run.t = now;
        // plain "left" is a proper corner. Shouting it three times makes it a hard one.
        const level = mod === 'P' ? 4 : mod ? Number(mod) : run.n >= 3 ? 3 : 2;
        if (level >= 3) run.n = Math.max(run.n, 3);
        const prev = lastTurn(), c = corner(dir, level, now);
        // several of the same in one breath become one stronger call
        if (prev && prev.dir === dir && sym[i - 1] !== ',') out[out.length - 1] = corner(dir, Math.max(prev.hairpin ? 4 : prev.strength, level), now);
        else out.push(c);
        mod = '';
        continue;
      }
      run.n = 0; run.dir = 0;
      mod = '';
      const kind = { S: 'straight', G: 'go', B: 'brake', X: 'brake', M: 'mud', m: 'mud', J: 'jump' }[s], most = s === 'X' ? 3 : 1;
      const prev = out[out.length - 1], what = kind === 'mud' && NAMED.find(([, re]) => re.test(words[i][1]))?.[0];
      if (prev && prev.kind === kind) prev.strength = /** @type {1|2|3} */ (Math.min(3, prev.strength + most));
      else out.push(Object.assign(make(kind, 0, most, now), what ? { what } : {}));
    }
    return braking && out[out.length - 1] !== braking ? out.filter((c) => c !== braking) : out;
  }
}
