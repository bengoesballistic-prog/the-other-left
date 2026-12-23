// Signwriting. A plain block alphabet kept as pen strokes, painted with a flat brush whose bristles each carry a
// slightly different amount of paint. No font files, so signs look the same everywhere.
import { Rng } from '../../core/math.js';

/** [width, strokes] on a grid where capitals are 100 high, y down. Q = curve through a control point. */
const GLYPHS = {
  A: [64, 'M2 100L32 0L62 100M14 66L50 66'], B: [58, 'M8 0L8 100M8 0L30 0Q54 2 54 25Q54 47 30 48L8 48M30 48Q58 50 58 74Q58 100 30 100L8 100'],
  C: [58, 'M56 20Q50 0 32 0Q4 0 4 50Q4 100 32 100Q50 100 57 79'], D: [60, 'M8 0L8 100M8 0L26 0Q58 2 58 50Q58 98 26 100L8 100'],
  E: [50, 'M8 0L8 100M8 0L50 0M8 48L44 48M8 100L50 100'], F: [48, 'M8 0L8 100M8 0L50 0M8 49L43 49'],
  G: [62, 'M57 20Q50 0 32 0Q4 0 4 50Q4 100 33 100Q57 100 57 70L57 55L36 55'], H: [60, 'M8 0L8 100M54 0L54 100M8 49L54 49'],
  I: [18, 'M9 0L9 100'], J: [44, 'M38 0L38 72Q38 100 20 100Q2 100 2 76'], K: [58, 'M8 0L8 100M54 0L10 58M24 42L57 100'],
  L: [48, 'M8 0L8 100L50 100'], M: [76, 'M8 100L8 0L38 64L68 0L68 100'], N: [62, 'M8 100L8 0L54 100L54 0'],
  O: [64, 'M32 0Q4 0 4 50Q4 100 32 100Q60 100 60 50Q60 0 32 0'], P: [54, 'M8 100L8 0L28 0Q54 1 54 28Q54 56 28 57L8 57'],
  Q: [64, 'M32 0Q4 0 4 50Q4 100 32 100Q60 100 60 50Q60 0 32 0M38 72L62 106'], R: [58, 'M8 100L8 0L28 0Q54 1 54 27Q54 53 28 54L8 54M30 54L58 100'],
  S: [54, 'M50 18Q45 0 28 0Q5 0 5 24Q5 44 28 48Q52 53 52 76Q52 100 27 100Q6 100 2 80'], T: [58, 'M2 0L56 0M29 0L29 100'],
  U: [60, 'M8 0L8 66Q8 100 31 100Q54 100 54 66L54 0'], V: [62, 'M2 0L31 100L60 0'], W: [86, 'M2 0L22 100L43 26L64 100L84 0'],
  X: [58, 'M4 0L54 100M54 0L4 100'], Y: [58, 'M2 0L29 50L56 0M29 50L29 100'], Z: [54, 'M4 0L52 0L4 100L54 100'],
  0: [56, 'M28 0Q4 0 4 50Q4 100 28 100Q52 100 52 50Q52 0 28 0'], 1: [32, 'M4 20L22 0L22 100'], 2: [54, 'M4 24Q4 0 28 0Q50 0 50 26Q50 46 28 64L4 100L54 100'],
  3: [54, 'M4 0L50 0L26 40Q52 40 52 70Q52 100 27 100Q6 100 2 82'], 4: [58, 'M42 100L42 0L2 72L58 72'], 5: [54, 'M50 0L10 0L7 46Q17 38 29 38Q52 38 52 69Q52 100 27 100Q6 100 2 84'],
  6: [56, 'M48 6Q38 0 30 0Q4 0 4 56Q4 100 30 100Q54 100 54 70Q54 42 30 42Q10 42 5 62'], 7: [52, 'M2 0L50 0L18 100'],
  8: [56, 'M28 46Q7 44 7 23Q7 0 28 0Q49 0 49 23Q49 44 28 46Q3 48 3 74Q3 100 28 100Q53 100 53 74Q53 48 28 46'], 9: [56, 'M10 94Q20 100 28 100Q54 100 54 44Q54 0 28 0Q3 0 3 30Q3 58 28 58Q48 58 53 38'],
  '&': [66, 'M62 100L18 30Q10 0 30 0Q48 0 46 20Q44 36 20 48Q3 58 3 76Q3 100 26 100Q50 100 62 56'], '!': [18, 'M9 0L9 66M9 92L9 100'], '?': [52, 'M3 22Q5 0 27 0Q50 0 50 25Q50 42 28 53L28 68M28 92L28 100'],
  "'": [14, 'M7 0L7 24'], '-': [40, 'M4 52L36 52'], '.': [16, 'M8 92L8 100'], ',': [16, 'M9 92L5 114'],
};

/** @returns {number[][][]} strokes as dense point lists */
function strokesOf(ch) {
  const g = GLYPHS[ch]; if (!g) return [];
  const out = []; let line = [], x = 0, y = 0;
  for (const m of String(g[1]).matchAll(/([MLQ])([-\d. ]+)/g)) {
    const n = m[2].trim().split(/\s+/).map(Number);
    if (m[1] === 'M') { if (line.length > 1) out.push(line); [x, y] = n; line = [[x, y]]; } else if (m[1] === 'L') {
      const d = Math.max(1, Math.round(Math.hypot(n[0] - x, n[1] - y) / 8));
      for (let i = 1; i <= d; i++) line.push([x + (n[0] - x) * i / d, y + (n[1] - y) * i / d]);
      [x, y] = n;
    } else {
      for (let i = 1; i <= 9; i++) { const t = i / 9, u = 1 - t; line.push([u * u * x + 2 * u * t * n[0] + t * t * n[2], u * u * y + 2 * u * t * n[1] + t * t * n[3]]); }
      [x, y] = [n[2], n[3]];
    }
  }
  if (line.length > 1) out.push(line);
  return out;
}

export function textWidth(text, h, gap = 0.2) {
  let w = 0; for (const ch of text) w += (GLYPHS[ch] ? GLYPHS[ch][0] / 100 : 0.36) * h + gap * h;
  return Math.max(0, w - gap * h);
}

/**
 * Paint a line of capitals, middle at (x, y).
 * weight = brush width as a share of the height; fit = squeeze to at most this wide; dry = how starved the brush is, 0..1
 * @param {CanvasRenderingContext2D} g
 */
export function paintText(g, text, x, y, h, { colour = '#b3271c', weight = 0.2, gap = 0.2, seed = 1, wobble = 0.3, fit = Infinity, dry = 0.35, angle = 0 } = {}) {
  const rng = new Rng(seed), full = textWidth(text, h, gap), squeeze = Math.min(1, fit / full);
  g.save();
  g.translate(x, y); g.rotate(angle); g.scale(squeeze, 1);
  g.strokeStyle = colour; g.lineJoin = 'round';
  let cx = -full / 2;
  for (const ch of text) {
    const width = (GLYPHS[ch] ? GLYPHS[ch][0] / 100 : 0.36) * h;
    const lift = rng.gauss() * 0.018 * h * wobble, spin = rng.gauss() * 0.02 * wobble;
    for (const line of strokesOf(ch)) {
      const pts = line.map(([a, b]) => [cx + (a / 100) * h + (b / 100 - 0.5) * h * spin, (b / 100 - 0.5) * h + lift]);
      const n = 9, w = weight * h;
      // a solid under-stroke, then bristles that wander and run dry
      g.globalAlpha = 0.9; g.lineWidth = w * 0.86; g.lineCap = 'butt';
      g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke();
      for (let k = 0; k < n; k++) {
        const across = (k / (n - 1) - 0.5) * w * 0.92 + rng.gauss() * w * 0.02, stop = pts.length - Math.floor(rng.next() * dry * pts.length * 0.35), start = rng.chance(0.3) ? 1 : 0;
        g.globalAlpha = 0.55 + 0.45 * rng.next(); g.lineWidth = (w / n) * rng.range(1.0, 1.9);
        g.beginPath();
        for (let i = start; i < stop; i++) {
          const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          const a = pts[i][0] - ((q[1] - p[1]) / l) * across, b = pts[i][1] + ((q[0] - p[0]) / l) * across;
          if (i === start) g.moveTo(a, b); else g.lineTo(a, b);
        }
        g.stroke();
      }
    }
    cx += width + gap * h;
  }
  g.restore();
}
