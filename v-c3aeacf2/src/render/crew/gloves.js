// What the gloves are made of: knit and suede panels, piped side seams, pleats over the joints, padded knuckles,
// an elastic wrist with a pull strap, and years of dirt.
import { Sheet } from './sheet.js';
import { GLOVE_CHARTS, GLOVE_SHEET, GLOVE_MARKS } from './hand.js';

/**
 * @typedef {object} GloveLook
 * @property {string} back    knitted back of the hand
 * @property {string} panel   suede pads on the fingers and knuckles
 * @property {string} palm
 * @property {string} trim    piping and cuff binding
 * @property {string} thread
 * @property {'labels'|'badge'} tape what is stuck on the back of each hand
 */
/** @type {Record<'driver'|'navigator', GloveLook>} */
export const GLOVE_LOOKS = {
  driver: { back: '#bdb196', panel: '#d0c5aa', palm: '#6b533f', trim: '#8f3022', thread: '#efe6d0', tape: 'badge' },
  navigator: { back: '#c9a468', panel: '#dab87c', palm: '#80613c', trim: '#2f4768', thread: '#e6d6ae', tape: 'labels' },
};

const rr = (x, y, w, h, r) => (g) => g.roundRect(x, y, w, h, r);
const across = (x0, x1, y, bow = 0) => (g) => { g.moveTo(x0, y); g.quadraticCurveTo((x0 + x1) / 2, y + bow, x1, y); };

/** @param {GloveLook} c @param {number} px */
export function paintGloves(c, px) {
  const s = new Sheet(px, GLOVE_SHEET);
  const suede = { grain: 0.9, rough: 0.93 }, knit = { grain: 0.75, rough: 0.96, knit: 1 };

  /** folds of leather that open and close over a joint */
  const pleats = (x0, x1, y, n, gap, bow) => {
    s.fill(rr(x0 - 0.5, y - (n * gap) / 2 - 1.2, x1 - x0 + 1, n * gap + 2.4, 2.4), { color: c.back, ...suede });
    for (let i = 0; i < n; i++) {
      const yy = y + (i - (n - 1) / 2) * gap, b = bow * (i - (n - 1) / 2);
      s.ridge(across(x0, x1, yy, b), 0.95, gap * 0.34, gap * 0.22);
      s.ridge(across(x0, x1, yy + gap / 2, b), -0.9, gap * 0.16, gap * 0.16);
      s.line(across(x0, x1, yy + gap / 2, b), '#1a120a', gap * 0.22, { alpha: 0.42 });
    }
  };
  const fingerLike = (w, h, joints, isThumb) => {
    const l = w * 0.255, r = w * 0.745, mid = w / 2;
    s.fill((g) => g.rect(0, 0, w, h), { color: c.palm, ...suede });
    s.fill((g) => g.rect(l, 0, r - l, h), { color: c.back, ...knit });
    // padded panel on the back of the first bone, a shorter one on the second
    const pads = isThumb ? [[joints[0] + 4, joints[1] - 4.5]] : [[4.5, joints[0] - 6.8], [joints[0] + 6.6, joints[1] - 4.6]];
    for (const [a, b] of pads) if (b - a > 4) {
      s.fill(rr(l + 3.2, a, r - l - 6.4, b - a, 3.2), { color: c.panel, ...suede, raise: 0.75, soft: 1.5 });
      s.stitches(rr(l + 4.9, a + 1.7, r - l - 9.8, b - a - 3.4, 2.2), c.thread, 0.62);
    }
    if (isThumb) { pleats(l + 2.5, r - 2.5, joints[1], 3, 2.5, 1.2); }
    else { pleats(l + 2, r - 2, joints[0], 5, 2.55, 1.0); pleats(l + 3, r - 3, joints[1], 3, 2.3, 0.8); }
    // nail end: a cap sewn over the tip
    const cap = joints[1] + (isThumb ? 9 : 8);
    s.fill((g) => { g.moveTo(l, h); g.lineTo(l, cap + 2); g.quadraticCurveTo(mid, cap - 3, r, cap + 2); g.lineTo(r, h); g.closePath(); }, { color: c.panel, ...suede });
    s.seam((g) => { g.moveTo(l, cap + 2); g.quadraticCurveTo(mid, cap - 3, r, cap + 2); }, { thread: c.thread, width: 0.8, stitch: 0.6, depth: 0.6 });
    // side seams stand proud on race gloves, so that nothing presses on the fingers
    if (isThumb) {
      // round the root of the thumb the suede of the back runs right through to the web
      s.fill((g) => { g.moveTo(0, 0); g.lineTo(0, 13); g.bezierCurveTo(l * 0.5, 14, l, 18, l, 30); g.lineTo(r, 30); g.lineTo(r, 0); g.closePath(); }, { color: c.panel, ...suede });
      s.fill((g) => { g.moveTo(w, 0); g.lineTo(w, 13); g.lineTo(w * 0.93, 10); g.lineTo(w * 0.93, 0); g.closePath(); }, { color: c.panel, ...suede });
      s.seam((g) => { g.moveTo(0, 13); g.bezierCurveTo(l * 0.5, 14, l, 18, l, 30); g.lineTo(l, h); }, { piping: c.trim, width: 1.05 });
      s.seam((g) => { g.moveTo(r, 0); g.lineTo(r, h); }, { piping: c.trim, width: 1.05 });
      s.stitches(rr(l + 5, 21, r - l - 10, joints[0] - 24, 3), c.thread, 0.62);
    } else for (const x of [l, r]) s.seam((g) => { g.moveTo(x, 0); g.lineTo(x, h); }, { piping: c.trim, width: 1.05 });
    // palm side: rubber dots on the pads, rubbed shiny
    for (const [a, b] of isThumb ? [[joints[1] + 3, h - 6]] : [[6, joints[0] - 5], [joints[1] + 3, h - 6]]) for (let y = a; y < b; y += 3.1) for (let i = -2; i <= 2; i++) {
      const x = i * 3.3 + ((Math.round((y - a) / 3.1) & 1) ? 1.65 : 0);
      for (const q of [x, w + x]) s.fill((g) => g.arc(q, y, 0.95, 0, 7), { color: '#241a12', grain: 0.05, rough: 0.5, raise: 0.55, soft: 0.25 });
    }
    s.smudge(0, h - 9, 13, '#1d130a', 0.42); s.smudge(w, h - 9, 13, '#1d130a', 0.42);
    s.smudge(mid, h - 3, 15, '#2c2012', 0.5);
    for (const y of joints) s.smudge(mid, y, 13, '#33240f', 0.30, 0.45);
    for (const x of [l, r]) s.smudge(x, h * 0.55, 6, '#2a1c0e', 0.35, 5);
  };

  GLOVE_CHARTS.finger.forEach((chart, f) => { const m = GLOVE_MARKS.finger[f]; s.at(chart, (w, h) => fingerLike(w, h, [m.pip, m.dip], false)); });
  s.at(GLOVE_CHARTS.thumb, (w, h) => fingerLike(w, h, [GLOVE_MARKS.thumb.mcp, GLOVE_MARKS.thumb.ip], true));

  // the palm chart unrolls the hand: little finger edge, back, thumb side, palm, little finger edge again
  s.at(GLOVE_CHARTS.palm, (w, h) => {
    const col = (j) => (j / 40) * w, K = GLOVE_MARKS.palm.knuckles, ky = (K[0] + K[1]) / 2 + 2;
    s.fill((g) => g.rect(0, 0, w, h), { color: c.palm, ...suede });
    s.fill((g) => g.rect(col(1), 0, col(18) - col(1), h), { color: c.back, ...knit });
    // thumb side of the back is one suede piece running round into the ball of the thumb
    s.fill((g) => { g.moveTo(col(15.6), 0); g.bezierCurveTo(col(15.2), h * 0.4, col(17.4), h * 0.62, col(18.6), h * 0.80); g.lineTo(col(22), h); g.lineTo(col(22), 0); g.closePath(); }, { color: c.panel, ...suede });
    s.seam((g) => { g.moveTo(col(15.6), 0); g.bezierCurveTo(col(15.2), h * 0.4, col(17.4), h * 0.62, col(18.6), h * 0.80); }, { thread: c.thread, width: 0.95, stitch: 0.75 });
    // a padded bar over the knuckles, one bump each
    const arch = (x) => ky + ((x - col(10)) / (col(8))) ** 2 * 6;
    s.fill((g) => { g.moveTo(col(1.5), arch(col(1.5)) - 9.5); g.quadraticCurveTo(col(10), ky - 13.5, col(18), arch(col(18)) - 9.5); g.lineTo(col(18), arch(col(18)) + 7.5); g.quadraticCurveTo(col(10), ky + 4.5, col(1.5), arch(col(1.5)) + 7.5); g.closePath(); }, { color: c.panel, ...suede, raise: 0.5, soft: 1.2 });
    s.stitches((g) => { g.moveTo(col(1.5), arch(col(1.5)) - 7.6); g.quadraticCurveTo(col(10), ky - 11.6, col(18), arch(col(18)) - 7.6); }, c.thread, 0.7);
    for (let f = 0; f < 4; f++) {
      const x = col(4 + f * 4), y = arch(x) - 1.6;
      const guard = (d) => (g) => { g.moveTo(x - 6.6 - d, y - 5.4 - d); g.quadraticCurveTo(x, y - 7.6 - d, x + 6.6 + d, y - 5.4 - d); g.quadraticCurveTo(x + 7.6 + d, y, x + 4.6 + d, y + 6.4 + d); g.quadraticCurveTo(x, y + 7.8 + d, x - 4.6 - d, y + 6.4 + d); g.quadraticCurveTo(x - 7.6 - d, y, x - 6.6 - d, y - 5.4 - d); };
      s.fill(guard(0), { color: c.trim, grain: 0.7, rough: 0.8, raise: 0.95, soft: 1.3 });
      for (let i = -1; i <= 1; i++) { const q = 5.2 - Math.max(0, i) * 1.4; s.ridge(across(x - q, x + q, y + i * 3.1, 0.9), -0.8, 0.6, 0.5); s.line(across(x - q, x + q, y + i * 3.1, 0.9), '#0c0704', 0.7, { alpha: 0.42 }); }
      s.stitches(guard(0.7), c.thread, 0.5);
    }
    // darts running down from between the fingers
    for (let f = 1; f < 4; f++) { const x = col(2 + f * 4); s.seam((g) => { g.moveTo(x, h); g.quadraticCurveTo(x, h * 0.92, x + (x - col(10)) * -0.03, arch(x) + 6); }, { thread: c.thread, width: 0.7, stitch: 0.5, depth: 0.5 }); }
    // edge of the hand
    s.seam((g) => { g.moveTo(col(1), 0); g.lineTo(col(1), h); }, { piping: c.trim, width: 0.95 });
    // palm: a second layer sewn on where the wheel rubs, with rubber chevrons
    const P0 = col(24.4), P1 = col(37.4);
    s.fill((g) => { g.moveTo(P0, h * 0.98); g.lineTo(P0 + 2, h * 0.66); g.bezierCurveTo(P0 + 16, h * 0.62, P0 + 26, h * 0.42, P0 + 27, h * 0.10); g.lineTo(P1, h * 0.10); g.lineTo(P1, h * 0.98); g.closePath(); }, { color: c.palm, ...suede, raise: 0.6, soft: 0.8 });
    s.stitches((g) => { g.moveTo(P0 + 1.8, h * 0.95); g.lineTo(P0 + 3.6, h * 0.69); g.bezierCurveTo(P0 + 18, h * 0.65, P0 + 28, h * 0.44, P0 + 29, h * 0.13); g.lineTo(P1 - 1.8, h * 0.13); }, c.thread, 0.75);
    for (let y = h * 0.2; y < h * 0.95; y += 5.4) for (let x = P0 + 6; x < P1 - 4; x += 8.6) {
      if (y < h * 0.66 && x < P0 + 31 - (y / h - 0.1) * 30) continue;
      s.fill((g) => { g.moveTo(x, y + 1.6); g.lineTo(x + 3, y); g.lineTo(x + 6, y + 1.6); g.lineTo(x + 6, y + 2.8); g.lineTo(x + 3, y + 1.2); g.lineTo(x, y + 2.8); g.closePath(); }, { color: '#221911', grain: 0.05, rough: 0.48, raise: 0.5, soft: 0.2 });
    }
    s.smudge(col(30), h * 0.75, 34, '#1a1008', 0.4, 0.7);
  });

  s.at(GLOVE_CHARTS.palm, (w, h) => {
    // grey along the thumb, over the knuckles and at the edge of the hand
    const col = (j) => (j / 40) * w;
    s.smudge(col(17), h * 0.55, 22, '#33240f', 0.34, 1.5); s.smudge(col(3), h * 0.5, 12, '#33240f', 0.36, 3.4);
    for (let f = 0; f < 4; f++) s.smudge(col(4 + f * 4), h * 0.86, 12, '#2f210f', 0.30, 0.6);
  });

  // cuff: y runs from the wrist out to the hem
  s.at(GLOVE_CHARTS.cuff, (w, h) => {
    const col = (j) => (j / 40) * w;
    s.fill((g) => g.rect(0, 0, w, h), { color: c.back, ...suede });
    s.fill((g) => g.rect(col(20), 0, col(19), h), { color: c.panel, ...suede });
    // gathered elastic
    for (let i = 0; i < 74; i++) { const x = (i + 0.5) * (w / 74); s.ridge((g) => { g.moveTo(x, 1); g.lineTo(x + Math.sin(i * 7) * 0.7, 13); }, 0.75, 0.9, 0.5); s.line((g) => { g.moveTo(x + 1.25, 1); g.lineTo(x + 1.25, 12); }, '#160e07', 0.8, { alpha: 0.32 }); }
    for (const y of [4.2, 9]) s.stitches((g) => { g.moveTo(0, y); g.lineTo(w, y); }, c.thread, 0.62);
    // pull strap over the back of the wrist
    s.fill(rr(col(2.4), 15.5, col(15.5), 17.5, 3.5), { color: c.trim, ...suede, raise: 1.15, soft: 0.6 });
    s.stitches(rr(col(2.4) + 1.7, 17.2, col(15.5) - 3.4, 14.1, 2.4), c.thread, 0.72);
    s.fill(rr(col(13.6), 14.4, col(5.2), 19.7, 4), { color: '#1b1a1a', grain: 0.6, rough: 0.7, raise: 0.9, soft: 0.5 });
    for (let i = 0; i < 5; i++) s.ridge((g) => { g.moveTo(col(14.2) + i * 4.2, 17); g.lineTo(col(14.2) + i * 4.2, 31.6); }, 0.8, 1.6, 0.5);
    // long seam under the wrist and the bound hem
    s.seam((g) => { g.moveTo(col(30), 0); g.lineTo(col(30), h); }, { thread: c.thread, width: 0.9, stitch: 0.7 });
    s.fill((g) => g.rect(0, h * 0.86, w, h * 0.2), { color: c.trim, ...suede, raise: 0.9, soft: 0.6 });
    s.stitches((g) => { g.moveTo(0, h * 0.845); g.lineTo(w, h * 0.845); }, c.thread, 0.8);
    s.fill((g) => g.rect(0, h * 0.962, w, h * 0.1), { color: '#2b2119', grain: 0.7, rough: 0.97, knit: 1 });      // lining
  });

  // everything has been worn for years
  s.at([0, 0, GLOVE_SHEET, GLOVE_SHEET], () => {
    s.grime('soft', [58, 42, 26], 0.30, { lo: 0.35, hi: 0.85 });
    s.grime('patchy', [44, 31, 19], 0.20, { lo: 0.45, hi: 0.85, scale: 0.55, shift: 90 });
    s.grime('grit', [50, 38, 24], 0.22, { lo: 0.45, hi: 0.95 });
    s.grime('grit', [236, 222, 190], 0.12, { lo: 0.55, hi: 0.95, shift: 77 });
  });

  // stuck on the back of the hands
  GLOVE_CHARTS.tape.forEach((chart, hand) => s.at(chart, (w, h) => (c.tape === 'labels' ? masking(s, w, h, hand) : badge(s, w, h, c))));
  return s;
}

/** He wrote them down so he would stop getting them mixed up. He got them mixed up. */
function masking(s, w, h, hand) {
  s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#d9cba4', grain: 0.35, rough: 0.75 });
  for (let i = 0; i < 17; i++) s.ridge((g) => { g.moveTo(-1, i * 3.3); g.lineTo(w + 1, i * 3.3 + Math.sin(i * 5) * 1.5); }, 0.16, 0.5, 0.5);
  s.grime('soft', [120, 92, 54], 0.45, { lo: 0.4, hi: 0.75, shift: hand * 60 });
  const ink = '#1c2140', wrong = hand === 0 ? 'R' : 'L', right = hand === 0 ? 'L' : 'R', font = '700 Xpx "Comic Sans MS", "Segoe Print", "Marker Felt", Arial, sans-serif';
  s.text(wrong, w * 0.32, h * 0.33, 19, ink, { font, raise: 0, turn: -0.1, alpha: 0.75 });
  for (const [x0, y0, x1, y1] of [[2.6, 9, 16.5, 27], [15.5, 8, 3.2, 28.6], [2, 15, 17, 21]]) s.line((g) => { g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + 1, (y0 + y1) / 2 - 1, x1, y1); }, '#8e2318', 1.35, { alpha: 0.92 });
  s.text(right, w * 0.60, h * 0.70, 27, ink, { font, raise: 0, turn: 0.07 });
  s.line((g) => { g.moveTo(w * 0.28, h * 0.955); g.quadraticCurveTo(w * 0.6, h * 0.925, w * 0.92, h * 0.945); }, ink, 1.2, { alpha: 0.85 });
}

function badge(s, w, h, c) {
  s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: c.trim, grain: 0.8, rough: 0.95, knit: 0.7 });
  s.line((g) => g.rect(1.5, 1.5, w - 3, h - 3), '#e2d3ab', 1.5); s.ridge((g) => g.rect(1.5, 1.5, w - 3, h - 3), 0.7, 1.4, 0.4);
  s.text('02', w / 2, h * 0.40, 21, '#e8dcbc', { raise: 0.6 });
  s.text('HOLD', w / 2, h * 0.70, 7.4, '#e8dcbc', { raise: 0.5, spacing: 0.4 }); s.text('TIGHT', w / 2, h * 0.84, 7.4, '#e8dcbc', { raise: 0.5, spacing: 0.4 });
  s.grime('soft', [40, 26, 16], 0.5, { lo: 0.42, hi: 0.78 });
}
