// Pictures for everything people brought into the forest: painted boards, planks, straw, banners, a sausage van.
// Two canvases: `boards` holds the big START and FINISH signs (and what is written on their backs), `atlas` everything else.
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp, lerp } from '../../core/math.js';
import { paintText } from './lettering.js';

const TAU = Math.PI * 2;

/** Pieces of the atlas in pixels of a 1024 sheet: x, y, w, h (y down, as on the canvas). */
export const PIECE = Object.freeze({
  planks: [0, 0, 512, 128],       // grey weathered boards, running sideways
  cream: [0, 128, 512, 128],      // the same, painted cream long ago
  straw: [512, 0, 256, 256],
  roof: [768, 0, 256, 256],
  logs: [0, 256, 256, 256],       // cabin wall
  van: [256, 256, 512, 256],      // side of the sausage van
  bannerA: [0, 512, 512, 96], bannerB: [0, 608, 512, 96], bannerC: [0, 704, 512, 96], bannerD: [0, 800, 512, 96],
  flagA: [512, 512, 128, 384], flagB: [640, 512, 128, 384],
  window: [768, 256, 128, 128], door: [896, 256, 128, 256], metal: [768, 384, 64, 64], rubber: [832, 384, 64, 64],
  plain: [768, 448, 64, 64], glass: [832, 448, 64, 64], awning: [768, 512, 256, 64], checks: [768, 576, 256, 64],
  tape: [0, 896, 512, 32], menu: [768, 768, 128, 128], back: [896, 768, 128, 128], tyre: [0, 928, 96, 96], end: [96, 928, 96, 96],
});
/** Corners of a piece as texture coordinates: [u0, v0, u1, v1], v up. */
export const uvOf = (name) => { const [x, y, w, h] = PIECE[name], e = 1.2; return [(x + e) / 1024, 1 - (y + h - e) / 1024, (x + w - e) / 1024, 1 - (y + e) / 1024]; };

/** Invented, all of them. */
export const SPONSORS = ['DENT & SONS PANEL WORKS', 'GRUMBLE GRAVEL CO.', 'MOOSE JUICE', "OLAF'S NEARLY NEW TYRES"];

/** Boards nailed side by side with grain, knots and nail stains. `tone` base rgb, `paint` 0..1 how much of it is left. */
function planks(g, x, y, w, h, rows, rng, tone, paint = null, left = 0.8) {
  const each = h / rows;
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  for (let r = 0; r < rows; r++) {
    const k = rng.range(0.82, 1.12), base = tone.map((c) => clamp(c * k, 0, 255) | 0), y0 = y + r * each;
    g.fillStyle = `rgb(${base})`; g.fillRect(x, y0, w, each);
    for (let i = 0; i < each * 1.4; i++) {
      const yy = y0 + rng.next() * each, dark = rng.chance(0.6);
      g.strokeStyle = dark ? `rgba(38,30,22,${rng.range(0.05, 0.22)})` : `rgba(235,225,205,${rng.range(0.04, 0.14)})`; g.lineWidth = rng.range(0.4, 1.5);
      g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + w * 0.3, yy + rng.gauss() * 2.5, x + w * 0.65, yy + rng.gauss() * 2.5, x + w, yy + rng.gauss() * 2); g.stroke();
    }
    for (let i = 0; i < 2; i++) if (rng.chance(0.6)) { const kx = x + rng.next() * w, ky = y0 + rng.range(0.25, 0.75) * each; for (let q = 4; q > 0; q--) { g.strokeStyle = `rgba(40,28,18,${0.2 + 0.12 * (4 - q)})`; g.lineWidth = 1; g.beginPath(); g.ellipse(kx, ky, q * 2.4, q * 1.3, 0, 0, TAU); g.stroke(); } }
    if (paint) {
      const coat = rng.range(0.93, 1.04);
      g.fillStyle = `rgba(${paint.map((c) => clamp(c * coat, 0, 255) | 0)},0.93)`; g.fillRect(x, y0 + 1, w, each - 2);
      // paint gone where the weather got at it
      for (let i = 0; i < w * each * 0.0025 * (1.4 - left); i++) {
        const px = x + rng.next() * w, py = y0 + (rng.chance(0.5) ? rng.next() ** 3 : 1 - rng.next() ** 3) * each, l = 3 + 26 * rng.next() ** 3;
        g.fillStyle = `rgba(${base.map((c) => c * 0.8 | 0)},${rng.range(0.3, 0.9)})`; g.beginPath(); g.ellipse(px, py, l, rng.range(0.5, 1.8), rng.gauss() * 0.03, 0, TAU); g.fill();
      }
      for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(90,70,45,${rng.range(0.02, 0.07)})`; const px = x + rng.next() * w; g.fillRect(px, y0, rng.range(2, 14), each); }
    }
    g.fillStyle = 'rgba(12,9,6,0.85)'; g.fillRect(x, y0 + each - 1.6, w, 1.9); g.fillStyle = 'rgba(255,248,230,0.16)'; g.fillRect(x, y0, w, 1.2);
    for (const nx of [0.02, 0.98]) for (const ny of [0.25, 0.75]) { g.fillStyle = 'rgba(30,20,14,0.9)'; g.beginPath(); g.arc(x + w * nx, y0 + each * ny, 1.5, 0, TAU); g.fill(); g.fillStyle = 'rgba(110,60,30,0.25)'; g.fillRect(x + w * nx - 1, y0 + each * ny, 2, rng.range(4, 14)); }
  }
  g.restore();
}

function grime(g, x, y, w, h, n, rng, rgb = '40,32,22') {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  for (let i = 0; i < n; i++) { const r = 2 + 38 * rng.next() ** 3; g.fillStyle = `rgba(${rgb},${rng.range(0.015, 0.07)})`; g.beginPath(); g.ellipse(x + rng.next() * w, y + h * (1 - rng.next() ** 2), r * rng.range(0.6, 1.6), r, 0, 0, TAU); g.fill(); }
  g.restore();
}
/** Mud thrown up from below. */
function splashes(g, x, y, w, h, n, rng) {
  for (let i = 0; i < n; i++) { const up = rng.next() ** 2.4; g.fillStyle = `rgba(84,62,40,${rng.range(0.35, 0.9)})`; g.beginPath(); g.ellipse(x + rng.next() * w, y + h - up * h * 0.6, rng.range(0.5, 2.6) * (1.2 - up), rng.range(0.5, 2.2), 0, 0, TAU); g.fill(); }
}

/** Parts of the boards sheet, in the same units as uvOf: [u0, v0, u1, v1]. A board is 6.2 times as long as it is tall. */
const strip = (y, h) => [0.0008, 1 - (y + h - 1.5) / 1024, 0.9992, 1 - (y + 1.5) / 1024];
export const BOARD = Object.freeze({ start: strip(0, 330), finish: strip(330, 330), startBack: strip(660, 182), finishBack: strip(842, 182) });

/** @param {string} stage what the start board says above START */
function paintBoards(level, stage) {
  const W = level === 'low' ? 1024 : 2048, c = document.createElement('canvas'); c.width = W; c.height = W / 2;
  const g = c.getContext('2d'), rng = new Rng(71); g.scale(W / 2048, W / 2048);
  const checker = (x, y, w, h, n, m) => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if ((i + j) & 1) { g.globalAlpha = rng.range(0.82, 0.96); g.fillRect(x + (i * w) / n, y + (j * h) / m, w / n + 0.5, h / m + 0.5); } g.globalAlpha = 1; };
  // START keeps its letters low: from the grid, five metres back, the roof of the car hides everything higher
  planks(g, 0, 0, 2048, 330, 4, rng, [150, 134, 112], [231, 221, 195], 0.72);
  g.globalAlpha = 0.92; g.fillStyle = '#23201c'; g.fillRect(0, 2, 2048, 72); g.globalAlpha = 1;
  paintText(g, 'DENT & SONS PANEL WORKS', 430, 39, 36, { colour: '#e8dcc0', weight: 0.17, seed: 9, wobble: 0.4, fit: 760 });
  paintText(g, 'MOOSE JUICE', 1090, 39, 42, { colour: '#e0a63a', weight: 0.2, seed: 10, wobble: 0.6 });
  paintText(g, 'GRUMBLE GRAVEL CO.', 1670, 39, 36, { colour: '#e8dcc0', weight: 0.17, seed: 11, wobble: 0.4, fit: 640 });
  paintText(g, stage, 1024, 109, 44, { colour: '#23201c', weight: 0.18, seed: 13, wobble: 0.7, fit: 1080 });
  paintText(g, 'START', 1024, 236, 164, { colour: '#a32417', weight: 0.24, gap: 0.34, seed: 5, wobble: 0.9, dry: 0.5 });
  g.fillStyle = '#1d1a17'; checker(24, 92, 420, 224, 11, 6); checker(1604, 92, 420, 224, 11, 6);
  splashes(g, 0, 0, 2048, 330, 200, rng);

  planks(g, 0, 330, 2048, 330, 4, rng, [150, 134, 112], [236, 229, 208], 0.8);
  g.fillStyle = '#171513'; checker(0, 334, 2048, 50, 64, 2); checker(0, 606, 2048, 50, 64, 2);
  paintText(g, 'FINISH', 1024, 496, 192, { colour: '#171513', weight: 0.24, gap: 0.27, seed: 15, wobble: 0.8, dry: 0.5 });
  paintText(g, 'WELL', 200, 462, 56, { colour: '#a32417', weight: 0.18, seed: 21, wobble: 1.4, angle: -0.08 }); paintText(g, 'DONE', 206, 538, 56, { colour: '#a32417', weight: 0.18, seed: 22, wobble: 1.4, angle: -0.05 });
  paintText(g, 'BOTH', 1842, 462, 56, { colour: '#a32417', weight: 0.18, seed: 23, wobble: 1.4, angle: 0.06 }); paintText(g, 'OF YOU', 1846, 538, 50, { colour: '#a32417', weight: 0.18, seed: 24, wobble: 1.4, angle: 0.03 });
  splashes(g, 0, 330, 2048, 330, 160, rng);

  planks(g, 0, 660, 2048, 182, 3, rng, [128, 112, 92]); paintText(g, 'BACK ALREADY?', 1024, 751, 92, { colour: '#d9ccab', weight: 0.2, seed: 41, wobble: 1 });
  planks(g, 0, 842, 2048, 182, 3, rng, [128, 112, 92]); paintText(g, 'NO! THE OTHER WAY!', 1024, 933, 92, { colour: '#d9ccab', weight: 0.2, seed: 42, wobble: 1 });
  return c;
}

function paintAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'), rng = new Rng(33);
  g.fillStyle = '#777'; g.fillRect(0, 0, 1024, 1024);
  const box = (name) => /** @type {[number, number, number, number]} */ ([...PIECE[name]]);
  const fill = (name, colour) => { g.fillStyle = colour; g.fillRect(...box(name)); };
  planks(g, ...box('planks'), 3, rng, [142, 128, 110]);
  planks(g, ...box('cream'), 3, rng, [140, 124, 104], [221, 208, 176], 0.5);
  { // straw: thousands of stalks, mostly lying lengthwise, bound by two strings
    const [x, y, w, h] = box('straw'); fill('straw', '#8d713c'); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    for (let i = 0; i < 5200; i++) { const t = i / 5200, a = rng.gauss() * 0.33 + (rng.chance(0.16) ? 1.2 : 0), l = rng.range(7, 30), px = x + rng.next() * w, py = y + rng.next() * h, b = lerp(0.55, 1.12, t) * rng.range(0.8, 1.15); g.strokeStyle = `rgb(${clamp(201 * b, 0, 255) | 0},${clamp(168 * b, 0, 255) | 0},${clamp(98 * b, 0, 255) | 0})`; g.lineWidth = rng.range(0.7, 1.7); g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); g.stroke(); }
    g.restore();
  }
  { // mossy shingles
    const [x, y, w, h] = box('roof'); fill('roof', '#3c352c');
    for (let r = 0; r < 11; r++) for (let i = -1; i < 9; i++) { const k = rng.range(0.7, 1.15), px = x + i * 30 + (r & 1) * 15, py = y + r * 24; g.fillStyle = `rgb(${88 * k | 0},${76 * k | 0},${60 * k | 0})`; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillRect(px, py, 28.5, 26); g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(px, py + 21, 28.5, 3); g.restore(); }
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); for (let i = 0; i < 520; i++) { const r = 1 + 15 * rng.next() ** 3; g.fillStyle = `rgba(${rng.range(78, 112) | 0},${rng.range(88, 120) | 0},${rng.range(38, 58) | 0},${rng.range(0.15, 0.6)})`; g.beginPath(); g.ellipse(x + rng.next() * w, y + rng.next() ** 0.7 * h, r * 1.3, r, 0, 0, TAU); g.fill(); } g.restore();
  }
  { // round logs, one above the other, chinked with moss
    const [x, y, w, h] = box('logs'), rows = 7, e = h / rows;
    for (let r = 0; r < rows; r++) {
      const gr = g.createLinearGradient(0, y + r * e, 0, y + (r + 1) * e), k = rng.range(0.85, 1.1);
      gr.addColorStop(0, `rgb(${50 * k | 0},${40 * k | 0},${30 * k | 0})`); gr.addColorStop(0.3, `rgb(${146 * k | 0},${116 * k | 0},${82 * k | 0})`); gr.addColorStop(0.75, `rgb(${98 * k | 0},${74 * k | 0},${52 * k | 0})`); gr.addColorStop(1, 'rgb(26,20,15)');
      g.fillStyle = gr; g.fillRect(x, y + r * e, w, e);
      for (let i = 0; i < 46; i++) { const yy = y + (r + rng.range(0.1, 0.9)) * e; g.strokeStyle = `rgba(30,22,15,${rng.range(0.08, 0.3)})`; g.lineWidth = rng.range(0.5, 1.6); const x0 = x + rng.next() * w * 0.7; g.beginPath(); g.moveTo(x0, yy); g.lineTo(Math.min(x + w, x0 + rng.range(30, 160)), yy + rng.gauss()); g.stroke(); }
    }
  }
  { // the van: cream over red, a serving hatch, and a name nobody forgets
    const [x, y, w, h] = box('van'); fill('van', '#d9ceb0'); g.fillStyle = '#9c2f22'; g.fillRect(x, y + h * 0.60, w, h * 0.4); g.fillStyle = '#e9dfc6'; g.fillRect(x, y + h * 0.585, w, 5);
    paintText(g, "BORK'S", x + w * 0.5, y + h * 0.16, 44, { colour: '#9c2f22', weight: 0.21, seed: 31, wobble: 0.5 });
    paintText(g, 'SAUSAGES', x + w * 0.5, y + h * 0.42, 62, { colour: '#1f2a26', weight: 0.21, seed: 32, wobble: 0.5, fit: w * 0.86 });
    paintText(g, 'HOT  -  MOSTLY', x + w * 0.5, y + h * 0.72, 24, { colour: '#efe3c6', weight: 0.17, seed: 33, wobble: 0.5 });
    g.strokeStyle = 'rgba(40,30,20,0.35)'; g.lineWidth = 1.5; g.strokeRect(x + 6, y + 6, w - 12, h - 12);
    grime(g, x, y, w, h, 160, rng); splashes(g, x, y, w, h, 260, rng);
  }
  const banner = (name, ground, ink, text, o = {}) => {
    const [x, y, w, h] = box(name); fill(name, ground);
    paintText(g, text, x + w / 2, y + h * 0.5, h * 0.5, { colour: ink, weight: 0.19, fit: w * 0.9, seed: name.charCodeAt(6), wobble: 0.35, dry: 0.15, ...o });
    grime(g, x, y, w, h, 60, rng); splashes(g, x, y, w, h, 90, rng);
    g.fillStyle = 'rgba(20,16,12,0.75)'; for (let i = 0; i < 6; i++) for (const e of [7, h - 7]) { g.beginPath(); g.arc(x + 10 + (i / 5) * (w - 20), y + e, 2.6, 0, TAU); g.fill(); }
  };
  banner('bannerA', '#cfa22e', '#1b1916', SPONSORS[0]); banner('bannerB', '#dcd6c4', '#285048', SPONSORS[1]);
  banner('bannerC', '#7f2a1f', '#ecdcb4', SPONSORS[2], { weight: 0.23 }); banner('bannerD', '#24456a', '#e6dfcb', SPONSORS[3]);
  const flag = (name, top, bottom, ink, text) => {
    const [x, y, w, h] = box(name), gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, top); gr.addColorStop(0.72, top); gr.addColorStop(0.73, bottom); gr.addColorStop(1, bottom); g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.save(); g.translate(x + w * 0.5, y + h * 0.37); g.rotate(Math.PI / 2); paintText(g, text, 0, 0, w * 0.5, { colour: ink, weight: 0.2, fit: h * 0.64, seed: 5, wobble: 0.3, dry: 0.15 }); g.restore();
  };
  flag('flagA', '#c8641e', '#efe6d0', '#f4ead2', 'MOOSE JUICE'); flag('flagB', '#e2dac6', '#8f2b20', '#23201c', 'MAYBE BRAKES');
  { const [x, y, w, h] = box('window'); fill('window', '#d8c9a4'); g.fillStyle = '#23211c'; g.fillRect(x + 12, y + 12, w - 24, h - 24); const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#e6b45e'); gr.addColorStop(0.6, '#a86a2c'); gr.addColorStop(1, '#4a3520'); g.fillStyle = gr; g.fillRect(x + 14, y + 14, w - 28, h - 28); g.fillStyle = '#d8c9a4'; g.fillRect(x + w / 2 - 4, y + 12, 8, h - 24); g.fillRect(x + 12, y + h / 2 - 4, w - 24, 8); }
  planks(g, ...box('door'), 1, rng, [120, 60, 40]); { const [x, y, w, h] = box('door'); g.fillStyle = 'rgba(0,0,0,0.45)'; for (let i = 1; i < 5; i++) g.fillRect(x + (i * w) / 5, y, 2, h); g.fillStyle = '#c9b27a'; g.beginPath(); g.arc(x + w * 0.86, y + h * 0.52, 5, 0, TAU); g.fill(); }
  fill('metal', '#9a9a94'); grime(g, ...box('metal'), 40, rng); fill('rubber', '#1c1b1a'); fill('plain', '#ffffff');
  { const [x, y, w, h] = box('glass'), gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#6f828a'); gr.addColorStop(1, '#1c2326'); g.fillStyle = gr; g.fillRect(x, y, w, h); }
  { const [x, y, w, h] = box('awning'); for (let i = 0; i < 12; i++) { g.fillStyle = i & 1 ? '#b23a28' : '#e6dcc2'; g.fillRect(x + (i * w) / 12, y, w / 12 + 1, h); } grime(g, x, y, w, h, 40, rng); }
  { const [x, y, w, h] = box('checks'); fill('checks', '#e8e0cc'); g.fillStyle = '#191715'; for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) if ((i + j) & 1) g.fillRect(x + (i * w) / 16, y + (j * h) / 4, w / 16, h / 4); }
  { const [x, y, w, h] = box('tape'); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); for (let i = -2; i < 34; i++) { g.fillStyle = i & 1 ? '#d8d2c6' : '#c02a1e'; g.beginPath(); g.moveTo(x + i * 16, y); g.lineTo(x + i * 16 + 16, y); g.lineTo(x + i * 16 + 32, y + h); g.lineTo(x + i * 16 + 16, y + h); g.fill(); } g.restore(); }
  { const [x, y, w] = box('menu'); fill('menu', '#20241f'); ['SAUSAGE 4', 'BIG ONE 6', 'BUN 1', 'NO FISH'].forEach((t, i) => paintText(g, t, x + w / 2, y + 22 + i * 28, 15, { colour: '#e9e4d2', weight: 0.14, fit: w * 0.86, seed: i, wobble: 1 })); }
  { const [x, y, w, h] = box('back'); fill('back', '#8d8d86'); g.fillStyle = '#23262a'; g.fillRect(x + 12, y + 10, w - 24, h * 0.36); g.strokeStyle = '#4c4c48'; g.lineWidth = 2; g.strokeRect(x + 8, y + 6, w - 16, h - 12); g.beginPath(); g.moveTo(x + w / 2, y + 6); g.lineTo(x + w / 2, y + h - 6); g.stroke(); splashes(g, x, y, w, h, 160, rng); }
  { const [x, y, w] = box('tyre'), r = w / 2; fill('tyre', '#191817'); g.translate(x + r, y + r); g.fillStyle = '#8f8c82'; g.beginPath(); g.arc(0, 0, r * 0.56, 0, TAU); g.fill(); g.fillStyle = '#4a4843'; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(Math.cos(i * TAU / 8) * r * 0.4, Math.sin(i * TAU / 8) * r * 0.4, r * 0.06, 0, TAU); g.fill(); } g.fillStyle = '#c4bfb0'; g.beginPath(); g.arc(0, 0, r * 0.2, 0, TAU); g.fill(); g.setTransform(1, 0, 0, 1, 0, 0); }
  { const [x, y, w] = box('end'), r = w / 2; fill('end', '#5e4a34'); for (let i = 9; i > 0; i--) { g.fillStyle = i & 1 ? '#c9a77a' : '#a98455'; g.beginPath(); g.ellipse(x + r, y + r, (r - 5) * i / 9, (r - 5) * i / 9, 0, 0, TAU); g.fill(); } }
  return c;
}

/** @param {any} renderer @param {'low'|'medium'|'high'} level @param {string} stage what the start board says above START */
export function propTextures(renderer, level, stage) {
  const wrap = (canvas) => {
    const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = level === 'low' ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  const boards = paintBoards(level, stage), atlas = paintAtlas();
  return { boards: wrap(boards), atlas: wrap(atlas), bytes: Math.round((boards.width * boards.height + 1024 * 1024) * 4 * 4 / 3) };
}
