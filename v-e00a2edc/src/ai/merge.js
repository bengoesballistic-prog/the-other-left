// Two recognisers listen to the same microphone: a quick one on this computer and the browser's own, which is
// slower but knows more English. This decides which of their calls are news.
//
//   heard by one                       -> goes through at once, that is the point of having a quick one
//   the other hears the same           -> dropped, it is an echo
//   the other heard it as harder       -> goes through: "left" was really "HARD left"
//   the slow one hears the other side  -> goes through as a correction, it is the better listener

/** @typedef {import('../types').Call} Call */
/** @typedef {'ear' | 'browser'} Source */

const TWIN = 1.8;      // s: how far apart the two may be on the same word
const CLASH = 1.0;     // s: opposite sides this close together are one shout heard two ways

export const levelOf = (call) => (call.hairpin ? 4 : call.strength);

export class CallMerger {
  constructor() { this.reset(); }
  reset() { /** @type {{ from: Source, call: Call, level: number, t: number, paired: boolean }[]} */ this.log = []; }

  /**
   * @param {Source} from
   * @param {Call} call
   * @param {number} now seconds
   * @returns {boolean} true if the driver should hear it
   */
  isNews(from, call, now) {
    this.log = this.log.filter((r) => now - r.t < 4);
    const level = levelOf(call);
    const mine = { from, call, level, t: now, paired: false };
    const others = this.log.filter((r) => r.from !== from && now - r.t < TWIN);
    const same = (r) => r.call.kind === call.kind && r.call.dir === call.dir;
    // "left left LEFT" may be cut into more pieces by one listener than by the other: still one shout
    const own = this.log.findLast((r) => r.from === from);
    const goingOn = own && same(own) && now - own.t < 1.2;
    // the oldest unclaimed twin, so "left… right… left" pairs up in order
    const twin = others.find((r) => !r.paired && same(r)) || (goingOn ? others.findLast((r) => same(r) && r.level >= level) : undefined);
    this.log.push(mine);
    if (twin) {
      twin.paired = mine.paired = true;
      return call.kind === 'turn' && level > twin.level;
    }
    if (call.kind === 'turn' || call.kind === 'keep') {
      const clash = others.find((r) => !r.paired && r.call.kind === call.kind && r.call.dir === -call.dir && now - r.t < CLASH);
      if (clash) { clash.paired = mine.paired = true; return from === 'browser'; }
    }
    return true;
  }
}
