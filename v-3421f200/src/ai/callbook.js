// Keeps score of the human navigator's calls, using the AI driver's own opinion of each corner. What you see on
// the result screen is therefore exactly what he based his driving on.
import { gradeOf } from './road.js';

/** @returns {import('../ui/tally.js').CallReport} */
const blank = () => ({ good: 0, late: 0, off: 0, wrong: 0, missed: 0, trust: 0 });

export class CallBook {
  constructor() { this.reset(); }
  reset() { this.score = blank(); this.last = null; }

  /** @param {{ real: number, looks?: number, note: { level: number } | null, wrong: any, late: boolean }} b one corner, as he remembers it. real 1 soft .. 4 U-turn, looks: the same on dry gravel */
  _grade({ real, looks = real, note, wrong, late }) {
    const s = this.score;
    if (wrong) s.wrong++;
    else if (!real) return;
    else if (!note) { if (real >= 2) s.missed++; } else if (late) s.late++;
    else {
      const off = note.level - real;
      // One notch too careful is fine, and nobody splits hairs between HARD and U-turn. On snow you may call what the map shows, or allow for the ice
      if (off === 0 || off === 1 || (off === -1 && real === 4) || note.level === looks) s.good++; else s.off++;
    }
  }

  /** Every tick: picks up each corner once, when he has come out of it. @param {any} driver */
  watch(driver) {
    this.score.trust = driver.trust ?? 0;
    if (driver.lastBend && driver.lastBend !== this.last) { this.last = driver.lastBend; this._grade(driver.lastBend); }
  }

  /** The corner he did not come out of. @param {any} driver @param {import('../types').Run} run */
  crash(driver, run) {
    const corner = run.stage.corners.findLast((c) => c.s0 < run.s + 12 && c.s1 > run.s - 25);
    if (!corner) return;
    const b = (driver.bends || []).find((x) => x.dir === corner.dir) || { note: null, wrong: null, late: false };
    this._grade({ real: corner.hairpin ? 4 : corner.strength, looks: gradeOf(corner.minR, corner.angle), note: b.note, wrong: b.wrong, late: b.late });
  }
}
