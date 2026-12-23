// Lettering without fonts. A single-stroke alphabet drawn as paths gives embossed label tape, dial figures and
// marker pen the same look on every computer, whatever fonts it has. Plus a 14-segment display for the radio.
import { Rng } from '../../core/math.js';

/** Glyphs on a 100-high grid: [advance width, path]. */
const G = {
  A: [60, 'M0 100L30 0L60 100M11 66L49 66'], B: [58, 'M0 0L0 100L32 100Q58 100 58 74Q58 50 32 48L0 48M30 48Q52 46 52 24Q52 0 30 0L0 0'],
  C: [58, 'M58 22Q50 0 30 0Q0 0 0 50Q0 100 30 100Q50 100 58 78'], D: [58, 'M0 0L0 100L24 100Q58 100 58 50Q58 0 24 0Z'],
  E: [50, 'M50 0L0 0L0 100L50 100M0 48L42 48'], F: [50, 'M50 0L0 0L0 100M0 48L42 48'],
  G: [60, 'M58 22Q50 0 30 0Q0 0 0 50Q0 100 30 100Q60 100 60 72L60 54L36 54'], H: [56, 'M0 0L0 100M56 0L56 100M0 48L56 48'],
  I: [2, 'M1 0L1 100'], J: [40, 'M40 0L40 72Q40 100 20 100Q0 100 0 76'], K: [54, 'M0 0L0 100M52 0L0 60M17 42L54 100'],
  L: [48, 'M0 0L0 100L48 100'], M: [68, 'M0 100L0 0L34 62L68 0L68 100'], N: [56, 'M0 100L0 0L56 100L56 0'],
  O: [62, 'M31 0Q0 0 0 50Q0 100 31 100Q62 100 62 50Q62 0 31 0Z'], P: [54, 'M0 100L0 0L28 0Q54 0 54 28Q54 56 28 56L0 56'],
  Q: [62, 'M31 0Q0 0 0 50Q0 100 31 100Q62 100 62 50Q62 0 31 0ZM38 74L62 104'], R: [56, 'M0 100L0 0L28 0Q54 0 54 27Q54 54 28 54L0 54M28 54L56 100'],
  S: [54, 'M52 18Q46 0 27 0Q2 0 2 24Q2 44 27 48Q54 53 54 76Q54 100 27 100Q5 100 0 80'], T: [56, 'M0 0L56 0M28 0L28 100'],
  U: [56, 'M0 0L0 66Q0 100 28 100Q56 100 56 66L56 0'], V: [58, 'M0 0L29 100L58 0'], W: [78, 'M0 0L19 100L39 20L59 100L78 0'],
  X: [56, 'M0 0L56 100M56 0L0 100'], Y: [56, 'M0 0L28 48L56 0M28 48L28 100'], Z: [54, 'M0 0L54 0L0 100L54 100'],
  0: [54, 'M27 0Q0 0 0 50Q0 100 27 100Q54 100 54 50Q54 0 27 0Z'], 1: [30, 'M0 22L22 0L22 100'], 2: [52, 'M2 24Q2 0 27 0Q50 0 50 26Q50 46 26 66L0 100L52 100'],
  3: [52, 'M2 0L50 0L24 40Q52 40 52 70Q52 100 25 100Q4 100 0 82'], 4: [56, 'M42 100L42 0L0 70L56 70'], 5: [52, 'M48 0L6 0L3 46Q14 38 27 38Q52 38 52 69Q52 100 25 100Q4 100 0 84'],
  6: [54, 'M46 6Q36 0 28 0Q0 0 0 56Q0 100 28 100Q54 100 54 70Q54 42 28 42Q6 42 1 62'], 7: [50, 'M0 0L50 0L16 100'],
  8: [54, 'M27 46Q4 44 4 23Q4 0 27 0Q50 0 50 23Q50 44 27 46Q0 48 0 74Q0 100 27 100Q54 100 54 74Q54 48 27 46'], 9: [54, 'M8 94Q18 100 26 100Q54 100 54 44Q54 0 26 0Q0 0 0 30Q0 58 26 58Q48 58 53 38'],
  '.': [4, 'M2 96L2 100'], ',': [6, 'M5 94L1 114'], '!': [4, 'M2 0L2 68M2 96L2 100'], '?': [50, 'M0 22Q2 0 25 0Q50 0 50 25Q50 42 27 54L25 70M25 96L25 100'],
  "'": [4, 'M2 0L2 20'], '"': [20, 'M2 0L2 20M18 0L18 20'], '-': [40, 'M0 52L40 52'], '+': [48, 'M0 52L48 52M24 28L24 76'], '/': [44, 'M44 0L0 100'],
  ':': [4, 'M2 34L2 38M2 86L2 90'], '(': [18, 'M18 -6Q0 20 0 50Q0 80 18 106'], ')': [18, 'M0 -6Q18 20 18 50Q18 80 0 106'], '=': [44, 'M0 38L44 38M0 66L44 66'],
  '%': [70, 'M62 0L8 100M14 4Q0 4 0 22Q0 40 14 40Q28 40 28 22Q28 4 14 4M56 60Q42 60 42 78Q42 96 56 96Q70 96 70 78Q70 60 56 60'],
  '&': [62, 'M60 100L16 30Q8 0 28 0Q46 0 44 20Q42 36 18 48Q0 58 0 76Q0 100 24 100Q48 100 60 56'], '#': [56, 'M18 0L10 100M46 0L38 100M4 32L56 32M0 68L52 68'],
  '*': [40, 'M20 14L20 62M0 26L40 50M40 26L0 50'], '<': [84, 'M34 14L0 50L34 86M0 50L84 50'], '>': [84, 'M50 14L84 50L50 86M84 50L0 50'], '^': [60, 'M30 0L30 100M4 30L30 0L56 30'], '~': [50, 'M0 58Q12 40 25 52Q38 64 50 46'],
};
const paths = {};
const glyph = (ch) => { const g = G[ch] || G[ch.toUpperCase()]; if (!g) return null; return (paths[ch] ||= { w: g[0], p: new Path2D(g[1]) }); };

/** Width of a string at cap height h. */
export function measure(text, h, tracking = 0.24) {
  let x = 0; const k = h / 100;
  for (const ch of String(text)) { const g = glyph(ch); x += (g ? g.w * k : h * 0.36) + tracking * h; }
  return Math.max(0, x - tracking * h);
}

/**
 * Draws text with its cap-height box starting at (x, y) top left. `align` 0 left .. 0.5 centre .. 1 right.
 * `messy` above 0 makes it handwriting. @param {CanvasRenderingContext2D} g
 */
export function write(g, text, x, y, h, { color = '#fff', weight = 0.13, tracking = 0.24, align = 0, messy = 0, slant = 0, seed = 1, cap = 'round' } = {}) {
  const rng = new Rng(seed), k = h / 100, total = measure(text, h, tracking);
  g.save();
  g.strokeStyle = color; g.lineCap = /** @type {CanvasLineCap} */ (cap); g.lineJoin = 'round';
  let cx = x - total * align;
  for (const ch of String(text)) {
    const q = glyph(ch);
    if (q) {
      g.save();
      g.translate(cx, y + (messy ? rng.range(-0.09, 0.09) * h * messy : 0));
      if (messy) g.rotate(rng.range(-0.07, 0.07) * messy);
      g.transform(1, 0, -slant, 1, slant * h, 0);
      const s = messy ? 1 + rng.range(-0.1, 0.1) * messy : 1;
      g.scale(k * s, k * s); g.lineWidth = (weight * 100 * (messy ? rng.range(0.85, 1.2) : 1)) / s;
      g.stroke(q.p);
      g.restore();
      cx += q.w * k;
    } else cx += h * 0.36;
    cx += tracking * h;
  }
  g.restore();
  return total;
}

/** Embossed label tape, filling the box. Letters turn white where the tape was punched. */
export function dymo(g, text, w, h, tape = '#1c1c1e', seed = 1) {
  const rng = new Rng(seed);
  g.fillStyle = tape; g.fillRect(0, 0, w, h);
  const sheen = g.createLinearGradient(0, 0, 0, h);
  sheen.addColorStop(0, 'rgba(255,255,255,.20)'); sheen.addColorStop(0.16, 'rgba(255,255,255,.03)'); sheen.addColorStop(0.85, 'rgba(0,0,0,.05)'); sheen.addColorStop(1, 'rgba(0,0,0,.4)');
  g.fillStyle = sheen; g.fillRect(0, 0, w, h);
  let cap = h * 0.5; const room = w - h * 0.7, len = measure(text, cap, 0.42); if (len > room) cap *= room / len;
  const y = (h - cap) / 2;
  write(g, text, w / 2, y + cap * 0.09, cap, { color: 'rgba(0,0,0,.5)', weight: 0.24, tracking: 0.42, align: 0.5 });
  write(g, text, w / 2, y, cap, { color: 'rgba(255,255,255,.35)', weight: 0.25, tracking: 0.42, align: 0.5 });
  write(g, text, w / 2, y, cap, { color: '#e9e6dc', weight: 0.14, tracking: 0.42, align: 0.5 });
  for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(120,104,78,${rng.range(0.05, 0.2)})`; g.beginPath(); g.ellipse(rng.range(0, w), rng.range(0, h), rng.range(2, h), rng.range(1, h * 0.3), rng.range(-0.3, 0.3), 0, 7); g.fill(); }
}
/** Natural length in metres of a tape label of the given height. */
export const dymoLength = (text, h) => measure(text, h * 0.5, 0.42) + h * 0.8;

// ---------------------------------------------------------------- 14-segment display
//   -A-        H I J = upper diagonals and centre bar,  K L M = the lower ones
//  F HIJ B     1 2 = left and right half of the middle bar
//   1 2
//  E KLM C
//   -D-
const SEG = {
  A: 'ABCEF12', B: 'ABCD2IL', C: 'ADEF', D: 'ABCDIL', E: 'ADEF1', F: 'AEF1', G: 'ACDEF2', H: 'BCEF12', I: 'ADIL', J: 'BCDE', K: 'EF1JM', L: 'DEF', M: 'BCEFHJ',
  N: 'BCEFHM', O: 'ABCDEF', P: 'ABEF12', Q: 'ABCDEFM', R: 'ABEF12M', S: 'ACDF12', T: 'AIL', U: 'BCDEF', V: 'EFJK', W: 'BCEFKM', X: 'HJKM', Y: 'HJL', Z: 'ADJK',
  0: 'ABCDEFJK', 1: 'BCJ', 2: 'ABDE12', 3: 'ABCD2', 4: 'BCF12', 5: 'ACDF12', 6: 'ACDEF12', 7: 'ABC', 8: 'ABCDEF12', 9: 'ABCDF12',
  '-': '12', '+': '12IL', '/': 'JK', '*': '12HIJKLM', "'": 'I', '!': 'BP', '.': 'P', ':': 'IL', '&': 'ADEHJ1M', '(': 'JM', ')': 'HK', '>': 'HK', '<': 'JM',
};
function segPaths(w, h) {
  const t = h * 0.045, q = w * 0.5, m = h * 0.5, i = t * 1.15, P = {};
  const bar = (x0, y0, x1, y1) => { const p = new Path2D(); p.moveTo(x0, y0); p.lineTo(x1, y1); return p; };
  P.A = bar(i, 0, w - i, 0); P.D = bar(i, h, w - i, h); P.F = bar(0, i, 0, m - i); P.E = bar(0, m + i, 0, h - i); P.B = bar(w, i, w, m - i); P.C = bar(w, m + i, w, h - i);
  P[1] = bar(i, m, q - i * 0.6, m); P[2] = bar(q + i * 0.6, m, w - i, m); P.I = bar(q, i * 1.5, q, m - i * 1.5); P.L = bar(q, m + i * 1.5, q, h - i * 1.5);
  P.H = bar(i * 1.6, i * 2, q - i * 1.3, m - i * 2); P.J = bar(w - i * 1.6, i * 2, q + i * 1.3, m - i * 2); P.K = bar(i * 1.6, h - i * 2, q - i * 1.3, m + i * 2); P.M = bar(w - i * 1.6, h - i * 2, q + i * 1.3, m + i * 2);
  P.P = bar(w + t * 2.6, h, w + t * 2.7, h);
  return { P, t };
}
/** Draws a string of display characters; unlit segments stay faintly visible. @param {CanvasRenderingContext2D} g */
export function segments(g, text, x, y, w, h, pitch, lit, ghost) {
  const { P, t } = segPaths(w, h), all = Object.keys(P);
  g.save(); g.lineCap = 'butt'; g.lineWidth = t * 2;
  for (let i = 0; i < text.length; i++) {
    const on = SEG[text[i].toUpperCase()] || '';
    g.save(); g.translate(x + i * pitch, y); g.transform(1, 0, -0.09, 1, h * 0.09, 0);
    for (const s of all) { const yes = on.includes(s); if (!yes && (s === 'P' || !ghost)) continue; g.strokeStyle = yes ? lit : ghost; g.stroke(P[s]); }
    g.restore();
  }
  g.restore();
}
