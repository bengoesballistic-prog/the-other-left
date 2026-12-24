// The race suits: where every piece of cloth sits on the texture page, how it creases, and what is sewn on it.
import { Sheet } from './sheet.js';
import { Folds } from './folds.js';

/** The page is laid out on 1024 x 640 units; the big charts also know their real size in millimetres. */
export const SUIT_PAGE = { w: 1024, h: 640 };
export const SUIT_CHARTS = {
  sleeve: [0, 0, 300, 512], sleeveReal: [350, 612],
  torso: [302, 0, 500, 312], torsoReal: [1060, 560],
  leg: [804, 0, 220, 330], legReal: [520, 880],
  collar: [302, 314, 250, 40], collarReal: [470, 80],
  neck: [554, 314, 60, 40], neckReal: [360, 130],
  belt: [302, 358, 720, 62], beltReal: [900, 72],
  name: [304, 424, 184, 60], team: [492, 424, 176, 80], arm: [672, 424, 88, 88],
  tab: [888, 424, 134, 50], buckle: [888, 478, 60, 34], red: [952, 478, 34, 34], cord: [764, 424, 120, 26],
  boot: [0, 514, 330, 126], bootReal: [330, 300],
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const near = (x, at, wide) => { const t = (x - at) / wide; return t > -1 && t < 1 ? (1 - t * t) ** 2 : 0; };

/** How the cloth of a sitting, belted-in person hangs. Shared by both suits. */
export function suitFolds() {
  const [sw, sh] = SUIT_CHARTS.sleeveReal, [tw, th] = SUIT_CHARTS.torsoReal, [lw, lh] = SUIT_CHARTS.legReal;
  const sleeve = new Folds(sw, sh), torso = new Folds(tw, th), legs = new Folds(lw, lh);

  // --- sleeve: x 0 = point of the elbow, a quarter = outside, half = crook of the arm. Elbow is 345 mm down.
  const crook = sw / 2, out = sw / 4, el = 345;
  sleeve.lumps(3.4, 1);
  for (const [dy, len, wid, h, bow] of [[-58, 130, 15, 3.0, 14], [-31, 160, 12, 2.8, 9], [-4, 178, 11, 2.6, 2], [23, 168, 12, 2.8, -7], [50, 140, 15, 3.0, -14]]) sleeve.crease(crook + dy * 0.1, el + dy, dy * 0.12, len, wid, h, bow);
  sleeve.bunch((x, y) => near(y, el, 95) * smooth(60, 130, Math.abs(((x + sw / 2) % sw) - sw / 2)), 0, 27, 2.4, 0.9, 3);
  // cloth drags from the top of the shoulder down to the inside of the arm
  sleeve.crease(out + 22, 118, 38, 190, 17, 4.6, 10); sleeve.crease(out + 58, 176, 47, 200, 15, 4.2, -8); sleeve.crease(out - 22, 196, 33, 170, 16, 3.6, 8); sleeve.crease(sw * 0.86, 150, -36, 170, 16, 4.6, 6); sleeve.crease(crook + 30, 232, 58, 150, 14, 3.4, 4);
  // forearm: folds wind round it as the hand turns
  sleeve.crease(out + 30, 425, -30, 190, 15, 4.4, 8); sleeve.crease(out - 10, 470, -24, 200, 13, 4.2, -6); sleeve.crease(sw * 0.72, 440, -34, 180, 14, 4.4, 7); sleeve.crease(sw * 0.95, 480, -28, 170, 13, 3.8, 5); sleeve.crease(crook + 12, 505, -18, 190, 12, 3.8, -5);
  // piled up against the glove
  sleeve.bunch((x, y) => smooth(455, 500, y) * smooth(544, 530, y), 0, 17, 5.6, 0.75, 5);
  sleeve.bunch((x, y) => smooth(60, 20, y) * 0.8, 0, 26, 2.2, 1.2, 8);
  sleeve.press((x, y) => smooth(538, 548, y));

  // --- torso: x 0 = back, a quarter = right side, half = front. 0 mm = neck, 340 = waist
  const mid = tw / 2;
  torso.lumps(4.6, 2);
  for (const s of [-1, 1]) {
    // from the armpits in toward the belts, and down the ribs
    torso.crease(mid + s * 205, 92, s * 38, 190, 15, 5.4, 9 * s); torso.crease(mid + s * 190, 128, s * 27, 190, 16, 5.2, -6 * s); torso.crease(mid + s * 214, 60, s * 52, 150, 13, 4.8, 6);
    torso.crease(mid + s * 160, 182, s * 16, 200, 17, 4.6, 8); torso.crease(mid + s * 235, 214, s * -14, 230, 19, 5.0, 10); torso.crease(mid + s * 240, 262, s * 8, 240, 17, 5.6, -8); torso.crease(mid + s * 250, 305, s * -6, 240, 16, 5.8, 6);
    torso.crease(mid + s * 62, 74, s * 74, 130, 12, 3.4, 5);
    torso.crease(mid + s * 120, 420, s * -34, 200, 18, 6.2, 12); torso.crease(mid + s * 95, 455, s * -48, 170, 16, 5.6, 8); torso.crease(mid + s * 200, 400, s * -18, 220, 18, 5.2, 6);
  }
  // sitting folds the stomach
  torso.crease(mid + 14, 262, 3, 300, 15, 6.4, -14); torso.crease(mid - 20, 292, -4, 330, 14, 7.6, -10); torso.crease(mid + 8, 321, 2, 340, 14, 7.0, -12); torso.crease(mid - 6, 232, -2, 240, 15, 4.4, -12);
  torso.bunch((x, y) => near(y, 345, 90) * 0.7, 0, 30, 3.0, 1.2, 4);
  torso.press((x, y) => smooth(24, 4, y));

  // --- trouser leg: x 0 = underneath, a quarter = outside, half = on top. Knee is 480 mm down
  const top = lw / 2, kn = 480;
  legs.lumps(4.6, 3);
  for (const [x, y, a, l, w, h, b] of [[top - 40, 96, 34, 240, 18, 6.6, 12], [top - 62, 148, 27, 260, 18, 6.0, 9], [top + 60, 118, -30, 230, 18, 5.6, -9], [top - 20, 206, 16, 260, 20, 4.8, 8], [top + 90, 250, -22, 230, 18, 4.6, 8], [top - 100, 300, 24, 230, 17, 4.6, -8], [top + 34, 330, -12, 220, 18, 3.6, 6]]) legs.crease(x, y, a, l, w, h, b);
  // behind the knee, and drawn tight over the top of it
  for (const [dy, l, h] of [[-46, 190, 5.4], [-18, 230, 7.6], [8, 240, 8.0], [36, 210, 6.4], [64, 170, 4.6]]) legs.crease(0, kn + dy, dy * 0.08, l, 12, h, dy * 0.16);
  legs.crease(top - 58, kn - 66, 40, 150, 14, 4.2, 6); legs.crease(top + 58, kn - 66, -40, 150, 14, 4.2, -6); legs.crease(top - 50, kn + 82, -28, 170, 15, 4.6, 7); legs.crease(top + 52, kn + 94, 26, 170, 15, 4.6, -7);
  for (const [x, y, a] of [[top, 640, 14], [top + 100, 690, -18], [top - 110, 665, 20], [top + 20, 735, -10]]) legs.crease(x, y, a, 230, 16, 5.0, 8);
  legs.bunch((x, y) => smooth(735, 800, y) * smooth(880, 858, y), 0, 24, 7.2, 0.8, 6);
  return { sleeve, torso, leg: legs, collar: new Folds(470, 80) };
}

/**
 * @typedef {object} SuitLook
 * @property {string} cloth @property {string} light  yoke, waistband, pads @property {string} stripe @property {string} edge @property {string} thread
 * @property {string} belt @property {string} beltEdge @property {string} beltText @property {string} name @property {string} blood @property {string} ink
 */
/** @type {Record<'driver'|'navigator', SuitLook>} */
export const SUIT_LOOKS = {
  driver: { cloth: '#9c3c2d', light: '#a94f3c', stripe: '#dccfab', edge: '#323d54', thread: '#6b2413', belt: '#2c4a72', beltEdge: '#a39878', beltText: '#d8c998', name: 'GARY', blood: 'A POS / MOSTLY', ink: '#7c2416' },
  navigator: { cloth: '#46678f', light: '#567aa2', stripe: '#e2d6b2', edge: '#a8412f', thread: '#263d5a', belt: '#a23526', beltEdge: '#cdbb8f', beltText: '#e2d3a6', name: 'NIGEL', blood: 'O NO / NEG', ink: '#21375a' },
};

/** @param {SuitLook} c @param {number} px page width in pixels @param {ReturnType<typeof suitFolds>} folds */
export function paintSuit(c, px, folds) {
  const s = new Sheet(px, SUIT_PAGE.w, SUIT_PAGE.h);
  const cloth = { grain: 0.32, rough: 0.97 };
  s.at([0, 0, SUIT_PAGE.w, SUIT_PAGE.h], () => s.fill((g) => g.rect(0, 0, SUIT_PAGE.w, SUIT_PAGE.h), { color: c.cloth, ...cloth }));
  const seam = (path, o = {}) => s.seam(path, { thread: c.thread, width: 2.2, depth: 0.9, stitch: 0, dark: 0.5, ...o });
  /** a seam sewn flat: groove with a row of stitches each side */
  const flat = (x0, y0, x1, y1, off = 4.5) => { const l = Math.hypot(x1 - x0, y1 - y0), nx = (-(y1 - y0) / l) * off, ny = ((x1 - x0) / l) * off; seam((g) => { g.moveTo(x0, y0); g.lineTo(x1, y1); }); for (const q of [-1, 1]) s.stitches((g) => { g.moveTo(x0 + nx * q, y0 + ny * q); g.lineTo(x1 + nx * q, y1 + ny * q); }, c.thread, 1.5); };
  const stripes = (x, y0, y1) => {
    s.fill((g) => g.rect(x - 15, y0, 30, y1 - y0), { color: c.stripe, ...cloth, raise: 0.4 });
    for (const q of [-1, 1]) { s.fill((g) => g.rect(x + q * 21 - 3, y0, 6, y1 - y0), { color: c.edge, ...cloth, raise: 0.4 }); s.stitches((g) => { g.moveTo(x + q * 12.5, y0); g.lineTo(x + q * 12.5, y1); }, '#a89a78', 1.3); }
  };
  /** quilted pad where a knee or an elbow rubs */
  const pad = (x, y, w, h) => {
    const p = (g) => g.roundRect(x - w / 2, y - h / 2, w, h, w * 0.34);
    s.fill(p, { color: c.light, grain: 0.4, rough: 0.95, raise: 0.9, soft: 3 });
    for (const g of [s.color, s.height]) { g.save(); g.beginPath(); p(g); g.clip(); }
    for (let i = -8; i < 9; i++) for (const q of [-1, 1]) { const f = (g) => { g.moveTo(x + i * 17 - q * h, y - h); g.lineTo(x + i * 17 + q * h, y + h); }; s.ridge(f, -1.15, 1.6, 2.6); s.line(f, '#0e0a08', 1.2, { alpha: 0.28 }); }
    for (const g of [s.color, s.height]) g.restore();
    s.stitches((g) => g.roundRect(x - w / 2 + 4, y - h / 2 + 4, w - 8, h - 8, w * 0.3), c.thread, 1.6); seam(p, { width: 1.6 });
  };

  s.at(SUIT_CHARTS.sleeve, (w, h) => {
    const out = w / 4;
    stripes(out, 8, h);
    pad(0, 345, 92, 124); pad(w, 345, 92, 124);
    flat(0, 0, 0, 280); flat(w, 0, w, 280); flat(0, 410, 0, h); flat(w, 410, w, h);
    seam((g) => { g.moveTo(0, 26); g.lineTo(w, 26); }, { width: 3 }); s.stitches((g) => { g.moveTo(0, 33); g.lineTo(w, 33); }, c.thread, 1.6);
    flat(w * 0.42, 40, w * 0.40, 300);
    // cuff band
    s.fill((g) => g.rect(0, 560, w, 60), { color: c.edge, grain: 0.6, rough: 0.97, knit: 1 });
    wear(s, w, h, c, [[out, 345, 60], [0, 345, 70], [w, 345, 70], [w / 2, 520, 120]]);
  }, SUIT_CHARTS.sleeveReal);

  s.at(SUIT_CHARTS.torso, (w, h) => {
    const mid = w / 2;
    // lighter yoke over the shoulders, front and back
    s.fill((g) => { g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, 88); g.lineTo(mid + 170, 96); g.quadraticCurveTo(mid, 66, mid - 170, 96); g.lineTo(0, 88); g.closePath(); }, { color: c.light, ...cloth });
    for (const o of [0, 5]) (o ? s.stitches : (p) => seam(p)).call(s, (g) => { g.moveTo(0, 88 + o); g.lineTo(mid - 170, 96 + o); g.quadraticCurveTo(mid, 66 + o, mid + 170, 96 + o); g.lineTo(w, 88 + o); }, c.thread, 1.6);
    // side seams with stretch panels
    for (const x of [w * 0.25, w * 0.75]) {
      s.fill((g) => g.rect(x - 32, 110, 64, 250), { color: c.edge, grain: 0.5, rough: 0.97, knit: 1 });
      for (let y = 114; y < 356; y += 7) { s.ridge((g) => { g.moveTo(x - 31, y); g.lineTo(x + 31, y); }, 1.2, 3.4, 1.6); s.line((g) => { g.moveTo(x - 31, y + 3.4); g.lineTo(x + 31, y + 3.4); }, '#050404', 1.4, { alpha: 0.35 }); }
      flat(x - 32, 108, x - 32, 362); flat(x + 32, 108, x + 32, 362); flat(x, 362, x, h);
    }
    // the zip, under a flap
    s.fill((g) => g.rect(mid - 4, 0, 30, h), { color: c.cloth, ...cloth, raise: 0.9, soft: 1.5 });
    s.line((g) => { g.moveTo(mid - 5, 0); g.lineTo(mid - 5, h); }, '#0c0806', 3, { alpha: 0.5 });
    s.fill((g) => g.rect(mid - 13, 0, 7, h), { color: '#2b2a29', grain: 0.1, rough: 0.5, raise: 0.4 });
    for (let y = 0; y < h; y += 4) s.fill((g) => g.rect(mid - 11.5 + ((y / 4) & 1) * 1.6, y, 2.6, 2.4), { color: '#9b9688', grain: 0, rough: 0.35, raise: 0.6 });
    s.stitches((g) => { g.moveTo(mid + 20, 0); g.lineTo(mid + 20, h); }, c.thread, 1.6);
    // waistband
    s.fill((g) => g.rect(0, 332, w, 38), { color: c.light, ...cloth, raise: 0.9, soft: 1.2 });
    for (const y of [336, 366]) s.stitches((g) => { g.moveTo(0, y); g.lineTo(w, y); }, c.thread, 1.6);
    seam((g) => { g.moveTo(0, 331); g.lineTo(w, 331); }); seam((g) => { g.moveTo(0, 371); g.lineTo(w, 371); });
    // chest pockets with a pen flap
    for (const q of [-1, 1]) { const x = mid + q * 118; s.fill((g) => g.roundRect(x - 44, 122, 88, 22, 3), { color: c.cloth, ...cloth, raise: 0.9, soft: 1 }); s.stitches((g) => g.roundRect(x - 41, 125, 82, 16, 2), c.thread, 1.4); seam((g) => g.roundRect(x - 42, 138, 84, 92, 5), { width: 1.4, depth: 0.6 }); }
    wear(s, w, h, c, [[mid, 380, 200], [mid - 200, 40, 90], [mid + 200, 40, 90], [mid, 250, 90]]);
  }, SUIT_CHARTS.torsoReal);

  s.at(SUIT_CHARTS.leg, (w, h) => {
    const out = w / 4, top = w / 2;
    stripes(out, 60, h);
    pad(top, 486, 132, 190);
    flat(0, 0, 0, h); flat(w, 0, w, h); flat(w * 0.76, 0, w * 0.76, h);
    s.fill((g) => g.rect(0, 852, w, 30), { color: c.edge, grain: 0.6, rough: 0.97, knit: 1 });
    wear(s, w, h, c, [[top, 486, 95], [top, 200, 150], [0, 760, 160], [w, 760, 160], [top, 800, 170]]);
    // gravel dust climbs up from the floor
    const g = s.color, d = g.createLinearGradient(0, 560, 0, h); d.addColorStop(0, 'rgba(140,122,94,0)'); d.addColorStop(1, 'rgba(140,122,94,0.55)'); g.fillStyle = d; g.fillRect(0, 560, w, h - 560);
    s.grime('patchy', [66, 48, 31], 0.5, { lo: 0.5, hi: 0.68, scale: 0.6, path: (p) => p.rect(0, 640, w, h - 640) });
  }, SUIT_CHARTS.legReal);

  s.at(SUIT_CHARTS.collar, (w, h) => {
    s.fill((g) => g.rect(0, 0, w, h), { color: c.edge, ...cloth });
    s.fill((g) => g.rect(0, 50, w, 30), { color: '#23201d', grain: 0.6, rough: 0.98, knit: 1 });
    for (const y of [9, 42]) s.stitches((g) => { g.moveTo(0, y); g.lineTo(w, y); }, c.stripe, 1.5);
    s.fill((g) => g.roundRect(w / 2 - 34, 12, 72, 27, 5), { color: c.cloth, ...cloth, raise: 1.4, soft: 0.8 }); s.stitches((g) => g.roundRect(w / 2 - 30, 15.5, 64, 20, 3), c.thread, 1.4);
    s.grime('soft', [30, 22, 16], 0.35);
  }, SUIT_CHARTS.collarReal);
  s.at(SUIT_CHARTS.neck, (w, h) => { s.fill((g) => g.rect(0, 0, w, h), { color: '#2a2826', grain: 0.8, rough: 0.98, knit: 1 }); }, SUIT_CHARTS.neckReal);

  paintGear(s, c);

  /** Adds one garment piece's folds to the page. The page holds the pieces smaller than life, hence the different strengths. */
  const lay = (chart, real, map, much) => (f, w, h, k) => {
    const x0 = Math.ceil(chart[0] * k), x1 = Math.min(w, Math.floor((chart[0] + chart[2]) * k)), y0 = Math.ceil(chart[1] * k), y1 = Math.min(h, Math.floor((chart[1] + chart[3]) * k)), sx = real[0] / (chart[2] * k), sy = real[1] / (chart[3] * k);
    for (let y = y0; y < y1; y++) map.row(f, y * w + x0, x1 - x0, (y - y0) * sy, sx, much);
  };
  s.extra = [lay(SUIT_CHARTS.sleeve, SUIT_CHARTS.sleeveReal, folds.sleeve, 0.62), lay(SUIT_CHARTS.torso, SUIT_CHARTS.torsoReal, folds.torso, 0.40), lay(SUIT_CHARTS.leg, SUIT_CHARTS.legReal, folds.leg, 0.36)];
  return s;
}

/** Harness webbing, badges, epaulettes, boots. */
function paintGear(s, c) {
  const C = SUIT_CHARTS;
  s.at(C.belt, (w, h) => {
    s.fill((g) => g.rect(0, 0, w, h), { color: c.belt, grain: 0.5, rough: 0.86 });
    // woven ribs along the strap, a heavier edge
    for (let i = 0; i < 24; i++) { const y = (i + 0.5) * (h / 24); s.ridge((g) => { g.moveTo(0, y); g.lineTo(w, y); }, 0.55, 1.5, 0.5); s.line((g) => { g.moveTo(0, y + 1.5); g.lineTo(w, y + 1.5); }, '#070605', 0.7, { alpha: 0.35 }); }
    for (const y of [4, h - 4]) s.line((g) => { g.moveTo(0, y); g.lineTo(w, y); }, c.beltEdge, 2.4, { alpha: 0.8 });
    // printed pads over the collar bones, box stitching where the straps are doubled
    s.fill((g) => g.roundRect(250, 3, 150, h - 6, 6), { color: '#1c1b1b', grain: 0.45, rough: 0.92, raise: 1.4, soft: 1.5 });
    s.stitches((g) => g.roundRect(256, 8, 138, h - 16, 4), '#8d8676', 1.8);
    s.text('STILL', 290, h / 2, 21, c.beltText, { raise: 0.4, turn: Math.PI / 2 }); s.text('SIT', 342, h / 2, 26, c.beltText, { raise: 0.4, turn: Math.PI / 2 });
    for (const x of [30, 545, 860]) for (const q of [0, 1]) s.stitches((g) => { g.moveTo(x, 8); g.lineTo(x + 30, h - 8); g.moveTo(x + 30, 8); g.lineTo(x, h - 8); g.rect(x, 8, 30, h - 16); }, q ? '#a59c84' : '#a59c84', 1.6);
    s.grime('soft', [150, 128, 96], 0.35, { lo: 0.45, hi: 0.8 }); s.grime('patchy', [20, 15, 11], 0.35, { lo: 0.5, hi: 0.8, shift: 40 });
    s.smudge(180, h / 2, 80, '#0c0907', 0.25);
  }, C.beltReal);

  const badge = (chart, back, edge, fn) => s.at(chart, (w, h) => {
    s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: back, grain: 0.7, rough: 0.93, knit: 0.5 });
    s.line((g) => g.rect(2.5, 2.5, w - 5, h - 5), edge, 4.5); s.ridge((g) => g.rect(2.5, 2.5, w - 5, h - 5), 0.8, 4, 1);
    for (let i = 0; i < (w + h) / 1.6; i++) { const d = i * 3.2, x = d < w ? d : d < w + h ? w - 2.5 : 0, y = d < w ? 2.5 : d - w; if (d < w + h) s.line((g) => { g.moveTo(x - (d < w ? 0 : 2.6), y - (d < w ? 2.6 : 0)); g.lineTo(x + (d < w ? 0 : 2.6), y + (d < w ? 2.6 : 0)); }, '#000', 0.7, { alpha: 0.22 }); }
    fn(w, h);
    s.grime('soft', [60, 44, 28], 0.4, { lo: 0.42, hi: 0.8 });
  });
  const face = '800 Xpx "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  badge(C.name, c.stripe, c.edge, (w, h) => { s.text(c.name, w * 0.42, h * 0.42, 34, c.ink, { raise: 0.6, font: face, spacing: 1 }); s.text(c.blood, w * 0.42, h * 0.78, 12.5, c.ink, { raise: 0.4, font: face, spacing: 0.6 }); s.text('02', w * 0.86, h * 0.52, 29, c.edge, { raise: 0.6, font: face }); });
  badge(C.team, '#c18f2b', '#1f1a14', (w, h) => { s.text('OTHER LEFT', w / 2, h * 0.36, 25, '#1f1a14', { raise: 0.6, font: face, spacing: 0.4 }); s.text('RALLY TEAM', w / 2, h * 0.66, 19, '#8c2a1b', { raise: 0.5, font: face, spacing: 1 }); s.line((g) => { g.moveTo(20, h * 0.86); g.lineTo(w - 20, h * 0.86); g.moveTo(32, h * 0.86 - 6); g.lineTo(20, h * 0.86); g.lineTo(32, h * 0.86 + 6); }, '#1f1a14', 3); });
  s.at(C.arm, (w, h) => {
    s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#c18f2b', grain: 0.7, rough: 0.93, knit: 0.5 });
    s.fill((g) => g.arc(w / 2, h / 2, w * 0.45, 0, 7), { color: '#2b4234', grain: 0.7, rough: 0.93, knit: 0.5, raise: 0.4, soft: 1 });
    s.line((g) => g.arc(w / 2, h / 2, w * 0.41, 0, 7), c.stripe, 2.4);
    for (const [x, k] of [[0.32, 0.72], [0.5, 0.98], [0.69, 0.66]]) s.fill((g) => { const cx = w * x, b = h * 0.67; for (let i = 0; i < 3; i++) { const y = b - i * 13 * k, r = (15 - i * 3.6) * k; g.moveTo(cx - r, y); g.lineTo(cx, y - 23 * k); g.lineTo(cx + r, y); g.closePath(); } }, { color: c.stripe, grain: 0.6, rough: 0.92, raise: 0.4 });
    s.text('MIND THE', w / 2, h * 0.205, 11, c.stripe, { font: face, raise: 0.3 }); s.text('TREES', w / 2, h * 0.79, 14.5, c.stripe, { font: face, raise: 0.3 });
  });
  s.at(C.tab, (w, h) => { s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: c.light, grain: 0.32, rough: 0.97 }); s.stitches((g) => g.roundRect(4, 4, w - 8, h - 8, 4), c.thread, 1.7); s.fill((g) => g.arc(w - 17, h / 2, 7, 0, 7), { color: '#3a342c', grain: 0.1, rough: 0.4, raise: 1, soft: 1 }); s.grime('soft', [222, 198, 160], 0.3, { lo: 0.42, hi: 0.8 }); });
  // roughness under 0.2 means bare metal
  s.at(C.buckle, (w, h) => { s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#8f8b84', grain: 0.2, rough: 0.12 }); s.fill((g) => g.rect(0, h * 0.62, w, h * 0.4), { color: '#2b2926', grain: 0.2, rough: 0.5 }); s.grime('patchy', [40, 32, 24], 0.5, { lo: 0.45, hi: 0.8 }); });
  s.at(C.red, (w, h) => { s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#a02a1c', grain: 0.1, rough: 0.4 }); s.text('PULL', w / 2, h / 2, 9, '#e8dcbc', { raise: 0.3, font: face }); });
  s.at(C.cord, (w, h) => {
    s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#191817', grain: 0.1, rough: 0.5 });
    // wound like a telephone lead
    for (let x = w * 0.1; x < w + h; x += 3.1) { const f = (g) => { g.moveTo(x, 0); g.lineTo(x - 2.6, h); }; s.line(f, '#4a463f', 1.3); s.ridge(f, 1.6, 1.3, 0.8); }
  });

  s.at(C.boot, (w, h) => {
    // y runs round the boot: 0 = laces, half = heel and sole
    s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#2a2622', grain: 0.8, rough: 0.8 });
    for (const y of [h * 0.20, h * 0.80]) { s.fill((g) => g.rect(0, y - 11, w * 0.72, 22), { color: c.edge, grain: 0.7, rough: 0.9 }); s.stitches((g) => { g.moveTo(0, y - 13); g.lineTo(w * 0.72, y - 13); g.moveTo(0, y + 13); g.lineTo(w * 0.72, y + 13); }, '#8b8371', 1.5); }
    // laces across the front
    for (let x = 8; x < w * 0.66; x += 17) for (const y0 of [0, h]) for (const q of [-1, 1]) { const f = (g) => { g.moveTo(x, y0 - q * 22); g.lineTo(x + 12, y0 + q * 22); }; s.line(f, '#b3a98f', 5.2); s.ridge(f, 1.6, 4.4, 1.4); }
    // sole: a paler rubber edge
    s.fill((g) => g.rect(w * 0.42, h * 0.40, w * 0.6, h * 0.20), { color: '#4b4338', grain: 0.4, rough: 0.9 });
    for (const y of [h * 0.40, h * 0.60]) { s.line((g) => { g.moveTo(w * 0.40, y); g.lineTo(w, y); }, '#8d8168', 5); s.ridge((g) => { g.moveTo(w * 0.40, y); g.lineTo(w, y); }, 1.4, 5, 1.5); }
    s.grime('soft', [140, 120, 90], 0.75, { lo: 0.38, hi: 0.72 }); s.grime('patchy', [92, 68, 44], 0.8, { lo: 0.5, hi: 0.66, scale: 0.7, shift: 60 });
  }, C.bootReal);
}

/** Washed out by the sun, ground in with dust: the same treatment for every panel. */
function wear(s, w, h, c, rubbed) {
  s.grime('soft', [222, 198, 160], 0.20, { lo: 0.42, hi: 0.8, scale: 1.3 });
  s.grime('soft', [34, 24, 18], 0.26, { lo: 0.45, hi: 0.85, scale: 0.9, shift: 130 });
  s.grime('patchy', [120, 100, 74], 0.20, { lo: 0.52, hi: 0.85, scale: 0.8, shift: 50 });
  for (const [x, y, r] of rubbed) { s.smudge(x, y, r, '#cbb189', 0.24); s.smudge(x + r * 0.2, y + r * 0.1, r * 0.6, '#5a4630', 0.16); }
}
