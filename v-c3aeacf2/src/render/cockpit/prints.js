// Pictures that go on the atlas: dial faces, legends, stickers, scribbled notes. Pure canvas drawing, all our own.
import { write, measure } from './lettering.js';
import { Rng } from '../../core/math.js';

const { PI } = Math;

/** Dials in the instrument plane: centre, radius, sweep. `a0`/`a1` are needle angles (0 = straight up, + = anticlockwise). */
export const DIALS = [
  { name: 'speed', x: -0.0625, y: 0.0015, r: 0.0525, a0: 2.36, a1: -2.36 },
  { name: 'rpm', x: 0.0625, y: 0.0015, r: 0.0525, a0: 2.36, a1: -2.36 },
  { name: 'temp', x: -0.1385, y: -0.0285, r: 0.0178, a0: 0.95, a1: -0.95 },
  { name: 'fuel', x: 0.1385, y: -0.0285, r: 0.0178, a0: 0.95, a1: -0.95 },
];

/** @typedef {CanvasRenderingContext2D} G2 */

/** Old age: brown blotches, specks and a few hairlines over a print. @param {G2} g */
export function age(g, W, H, amount = 1, seed = 1) {
  const r = new Rng(seed), d = Math.max(W, H);
  for (let i = 0; i < 9 * amount; i++) {
    const x = r.range(0, W), y = r.range(0, H), q = r.range(0.08, 0.35) * d, b = g.createRadialGradient(x, y, 0, x, y, q);
    b.addColorStop(0, `rgba(96,72,40,${r.range(0.05, 0.16)})`); b.addColorStop(1, 'rgba(96,72,40,0)'); g.fillStyle = b; g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  for (let i = 0; i < 60 * amount; i++) { g.fillStyle = `rgba(60,46,30,${r.range(0.08, 0.35)})`; const q = r.range(0.4, 1.7); g.fillRect(r.range(0, W), r.range(0, H), q, q); }
  g.lineWidth = 0.8;
  for (let i = 0; i < 7 * amount; i++) { const x = r.range(0, W), y = r.range(0, H), a = r.range(0, 7), l = r.range(0.05, 0.3) * d; g.strokeStyle = `rgba(255,250,235,${r.range(0.06, 0.2)})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
}

/** @param {G2} g */
export function drawCluster(g, W, H) {
  const k = W / 0.322, X = (x) => W / 2 + x * k, Y = (y) => H / 2 - y * k;
  g.fillStyle = '#0e0d0c'; g.fillRect(0, 0, W, H);
  const cream = '#efe6c9', dim = '#a59c84';
  // tick at dial angle a (0 up, + anticlockwise), radii as fractions
  const tick = (d, a, r0, r1, w, c) => { const s = -Math.sin(a), q = Math.cos(a); g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); g.moveTo(X(d.x + s * d.r * r0), Y(d.y + q * d.r * r0)); g.lineTo(X(d.x + s * d.r * r1), Y(d.y + q * d.r * r1)); g.stroke(); };
  const arc = (d, a0, a1, r, w, c) => { g.strokeStyle = c; g.lineWidth = w * k; g.beginPath(); g.arc(X(d.x), Y(d.y), d.r * r * k, -PI / 2 - a0, -PI / 2 - a1, false); g.stroke(); };
  g.lineCap = 'butt';
  for (const d of DIALS) {
    const f = g.createRadialGradient(X(d.x), Y(d.y + d.r * 0.4), 0, X(d.x), Y(d.y), d.r * k * 1.05);
    f.addColorStop(0, '#23211d'); f.addColorStop(0.75, '#171513'); f.addColorStop(1, '#0a0908');
    g.fillStyle = f; g.beginPath(); g.arc(X(d.x), Y(d.y), d.r * k * 1.06, 0, 7); g.fill();
  }
  const [sp, rp, te, fu] = DIALS, at = (d, t) => d.a0 + (d.a1 - d.a0) * t;
  const num = (d, a, r, text, h, c = cream, weight = 0.15) => write(g, text, X(d.x - Math.sin(a) * d.r * r), Y(d.y + Math.cos(a) * d.r * r) - (h * k) / 2, h * k, { align: 0.5, color: c, weight, tracking: 0.2 });
  // speed, km/h to 200
  for (let v = 0; v <= 200; v += 5) { const a = at(sp, v / 200), big = v % 20 === 0, mid = v % 10 === 0; tick(sp, a, big ? 0.8 : mid ? 0.85 : 0.89, 0.95, big ? 0.0013 : 0.0007, big ? cream : dim); if (big) num(sp, a, 0.63, String(v), v >= 100 ? 0.0056 : 0.0062); }
  write(g, 'KM/H', X(sp.x), Y(sp.y - 0.0135), 0.0036 * k, { align: 0.5, color: dim, weight: 0.12, tracking: 0.35 });
  { // odometer
    const w = 0.0205 * k, h = 0.0056 * k, x = X(sp.x) - w / 2, y = Y(sp.y - 0.0262); g.fillStyle = '#050505'; g.fillRect(x - 2, y - 2, w + 4, h + 4);
    '387412'.split('').forEach((c, i) => { g.fillStyle = i === 5 ? '#d8cfb4' : '#15130f'; g.fillRect(x + (i * w) / 6 + 0.5, y, w / 6 - 1, h); write(g, c, x + ((i + 0.5) * w) / 6, y + h * 0.2 + (i === 5 ? h * 0.12 : 0), h * 0.6, { align: 0.5, color: i === 5 ? '#a02a1c' : cream, weight: 0.15 }); });
  }
  // revs to 8000
  arc(rp, at(rp, 0.8125), at(rp, 1), 0.905, 0.0044, '#c0301c'); arc(rp, at(rp, 0.75), at(rp, 0.8125), 0.905, 0.0044, '#c98a1e');
  for (let v = 0; v <= 80; v += 2) { const a = at(rp, v / 80), big = v % 10 === 0; if (!big && v % 5 && v % 2) continue; tick(rp, a, big ? 0.79 : 0.87, 0.95, big ? 0.0015 : 0.0007, big ? cream : dim); if (big) num(rp, a, 0.62, String(v / 10), 0.0082, v >= 70 ? '#e2553c' : cream, 0.16); }
  write(g, 'X1000 R/MIN', X(rp.x), Y(rp.y - 0.0135), 0.0033 * k, { align: 0.5, color: dim, weight: 0.12, tracking: 0.35 });
  write(g, 'QUARTZISH', X(rp.x), Y(rp.y - 0.0265), 0.003 * k, { align: 0.5, color: '#6f6856', weight: 0.12, tracking: 0.5 });
  // somebody marked the change-up point with a paint pen
  { const a = at(rp, 0.84); g.save(); g.translate(X(rp.x - Math.sin(a) * rp.r * 0.985), Y(rp.y + Math.cos(a) * rp.r * 0.985)); g.rotate(-a); g.fillStyle = '#f2efe4'; g.beginPath(); g.moveTo(-0.0024 * k, -0.0012 * k); g.lineTo(0.0026 * k, -0.0014 * k); g.lineTo(0.0003 * k, 0.0046 * k); g.fill(); g.restore(); }
  // temperature and fuel
  for (const [d, lo, hi, red] of /** @type {[any, string, string, number][]} */ ([[te, 'C', 'H', 1], [fu, 'E', 'F', 0]])) {
    arc(d, at(d, 0), at(d, 1), 0.8, 0.0006, dim); arc(d, at(d, red ? 0.8 : 0), at(d, red ? 1 : 0.16), 0.8, 0.0022, '#c0301c');
    for (let i = 0; i <= 4; i++) tick(d, at(d, i / 4), 0.68, 0.92, i % 2 ? 0.0005 : 0.001, cream);
    write(g, lo, X(d.x - 0.0118), Y(d.y - 0.0005), 0.0036 * k, { align: 0.5, color: cream, weight: 0.15 }); write(g, hi, X(d.x + 0.0118), Y(d.y - 0.0005), 0.0036 * k, { align: 0.5, color: cream, weight: 0.15 });
    write(g, red ? 'TEMP' : 'FUEL', X(d.x), Y(d.y - 0.0082), 0.0029 * k, { align: 0.5, color: dim, weight: 0.13, tracking: 0.3 });
  }
  write(g, 'OPTIMISTIC', X(fu.x), Y(fu.y - 0.0202), 0.0027 * k, { align: 0.5, color: '#ddd6c0', messy: 1, weight: 0.12, slant: 0.1 });
  age(g, W, H, 0.7, 5);
}

/** The legend round the wiper knob: lit from behind, so it is the brightest lettering on the dash. @param {G2} g */
export function drawKnobPlate(g, W, H) {
  const k = W / 0.092, c = W / 2, amber = '#ffbe55', soft = '#d08a2c';
  const f = g.createRadialGradient(c, c, 0.026 * k, c, c, 0.046 * k); f.addColorStop(0, '#0b0907'); f.addColorStop(1, '#1c150c'); g.fillStyle = f; g.beginPath(); g.arc(c, c, 0.0455 * k, 0, 7); g.fill();
  g.strokeStyle = soft; g.lineWidth = 0.0007 * k; g.beginPath(); g.arc(c, c, 0.0443 * k, 0, 7); g.stroke();
  const round = (text, mid, r, h, color, flip = false) => {
    const track = 0.34, total = measure(text, h * k, track); let s = -total / 2;
    for (const ch of text) { const w = measure(ch, h * k, 0), a = mid + ((s + w / 2) / (r * k)) * (flip ? -1 : 1); g.save(); g.translate(c + Math.sin(a) * r * k, c - Math.cos(a) * r * k); g.rotate(flip ? a + PI : a); write(g, ch, 0, -(h * k) / 2, h * k, { align: 0.5, color, weight: 0.19 }); g.restore(); s += (ch === ' ' ? h * k * 0.36 : w) + track * h * k; }
  };
  round('WIPERS', 0, 0.0378, 0.0072, amber);
  round('HOLD', PI, 0.0378, 0.0066, amber, true);
  // the arrow that shows which way it turns
  g.strokeStyle = amber; g.lineWidth = 0.0018 * k; g.lineCap = 'round';
  g.beginPath(); g.arc(c, c, 0.0378 * k, -PI / 2 + 1.12, -PI / 2 + 2.05, false); g.stroke();
  { const a = 2.05; g.save(); g.translate(c + Math.sin(a) * 0.0378 * k, c - Math.cos(a) * 0.0378 * k); g.rotate(a); g.fillStyle = amber; g.beginPath(); g.moveTo(0.0062 * k, 0); g.lineTo(-0.001 * k, -0.0036 * k); g.lineTo(-0.001 * k, 0.0036 * k); g.fill(); g.restore(); }
  { // a little wiper fan where the arrow comes from
    const x = c - 0.0376 * k, y = c + 0.0062 * k; g.lineWidth = 0.0012 * k;
    g.beginPath(); g.arc(x + 0.0012 * k, y, 0.0092 * k, -PI * 0.86, -PI * 0.2, false); g.stroke(); g.beginPath(); g.arc(x + 0.0012 * k, y, 0.0042 * k, -PI * 0.86, -PI * 0.2, false); g.stroke();
    g.beginPath(); g.moveTo(x + 0.0012 * k, y); g.lineTo(x - 0.0044 * k, y - 0.0086 * k); g.stroke();
  }
}

/** @param {G2} g */
export function drawRadioFace(g, W, H) {
  const k = W / 0.18, X = (x) => W / 2 + x * k, Y = (y) => H / 2 - y * k, c = '#cfc6ae';
  g.strokeStyle = 'rgba(207,198,174,.35)'; g.lineWidth = 0.0004 * k; g.strokeRect(X(-0.0885), Y(0.0235), 0.177 * k, 0.047 * k);
  write(g, 'BLARE', X(-0.0865), Y(0.0212), 0.0052 * k, { color: '#e4c36a', weight: 0.2, tracking: 0.3, slant: 0.14 });
  write(g, 'VOL', X(-0.0755), Y(-0.0118), 0.0028 * k, { align: 0.5, color: c }); write(g, 'TUNE', X(0.0765), Y(-0.0118), 0.0028 * k, { align: 0.5, color: c });
  write(g, 'STEREO CASSETTE', X(0.0885), Y(0.0212), 0.0026 * k, { align: 1, color: c, tracking: 0.3 });
  for (let i = 0; i < 6; i++) write(g, String(i + 1), X(-0.0212 + i * 0.0158), Y(-0.0112), 0.0022 * k, { color: c });
  write(g, 'EJECT', X(-0.052), Y(-0.018), 0.0024 * k, { align: 0.5, color: c }); write(g, 'MONO/LOUD', X(0.0765), Y(-0.0192), 0.0022 * k, { align: 0.5, color: c });
  for (let i = 0; i <= 10; i++) { const a = -2.3 + i * 0.46, s = Math.sin(a), q = Math.cos(a); g.strokeStyle = c; g.lineWidth = 0.0005 * k; g.beginPath(); g.moveTo(X(-0.0755 + s * 0.0133), Y(0.004 + q * 0.0133)); g.lineTo(X(-0.0755 + s * 0.0152), Y(0.004 + q * 0.0152)); g.stroke(); }
}

/** Small lamp windows. @param {string} name */
export function drawLamp(name) {
  return (/** @type {G2} */ g, W, H) => {
    const text = { HAND: '(P)', DOOR: 'DOOR', OIL: 'OIL', BATT: '- +', TREE: 'TREE' }[name];
    g.fillStyle = '#fff'; g.globalAlpha = 0.9; g.beginPath(); g.roundRect(W * 0.05, H * 0.08, W * 0.9, H * 0.84, H * 0.16); g.fill(); g.globalAlpha = 1;
    const f = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(1, 'rgba(120,120,120,.6)'); g.fillStyle = f; g.fillRect(W * 0.08, H * 0.12, W * 0.84, H * 0.76);
    if (text) { const h = H * (text.length > 3 ? 0.24 : 0.32); write(g, text, W / 2, (H - h) / 2, h, { align: 0.5, color: '#1a0c06', weight: 0.2, tracking: 0.22 }); }
  };
}
/** @param {G2} g */
export function drawPilot(g, W, H) {
  const f = g.createRadialGradient(W * 0.42, H * 0.4, 0, W / 2, H / 2, W * 0.48); f.addColorStop(0, '#fff'); f.addColorStop(0.5, '#d8d8d8'); f.addColorStop(1, '#5a5a5a');
  g.fillStyle = f; g.beginPath(); g.arc(W / 2, H / 2, W * 0.46, 0, 7); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = W * 0.03; for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(W * 0.1, (H * i) / 5); g.lineTo(W * 0.9, (H * i) / 5); g.stroke(); }
}

// ---------------------------------------------------------------- stickers and notes

/** Torn or cut paper with a soft edge shadow. @param {G2} g */
function paper(g, W, H, color, seed = 1) {
  g.fillStyle = color; g.fillRect(0, 0, W, H); age(g, W, H, 0.8, seed);
}
/** Yellow sticky note. @param {G2} g */
export function drawNote(g, W, H) {
  paper(g, W, H, '#e6cf5d', 9); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, 0, W, H * 0.14);
  const o = { color: '#1d2a52', messy: 1, weight: 0.115, align: 0.5 };
  write(g, 'LEFT', W * 0.5, H * 0.2, H * 0.15, { ...o, seed: 3 }); write(g, '=', W * 0.5, H * 0.4, H * 0.08, { ...o, seed: 4 });
  write(g, 'HAND WITH', W * 0.5, H * 0.53, H * 0.095, { ...o, seed: 5 }); write(g, 'THE WATCH', W * 0.5, H * 0.67, H * 0.095, { ...o, seed: 6 });
  g.strokeStyle = '#a3261a'; g.lineWidth = H * 0.018; g.lineCap = 'round'; g.beginPath(); g.moveTo(W * 0.12, H * 0.83); g.quadraticCurveTo(W * 0.5, H * 0.88, W * 0.9, H * 0.81); g.stroke();
}
/** Scrutineering ticket. @param {G2} g */
export function drawTicket(g, W, H) {
  paper(g, W, H, '#dcd8ca', 12); g.fillStyle = '#25613a'; g.fillRect(0, 0, W, H * 0.26);
  write(g, 'SCRUTINEERED', W / 2, H * 0.075, H * 0.11, { align: 0.5, color: '#f0ead6', weight: 0.17 });
  write(g, '02', W * 0.28, H * 0.35, H * 0.36, { align: 0.5, color: '#1b1a18', weight: 0.22 });
  write(g, 'PASSED', W * 0.71, H * 0.38, H * 0.1, { align: 0.5, color: '#1b1a18', weight: 0.17 }); write(g, '(JUST)', W * 0.71, H * 0.55, H * 0.1, { align: 0.5, color: '#a3261a', messy: 1, weight: 0.14 });
  write(g, 'LIGHTS  Y   BRAKES  Y   DOOR  N', W / 2, H * 0.83, H * 0.055, { align: 0.5, color: '#3a372f', weight: 0.14 });
  g.save(); g.translate(W * 0.72, H * 0.6); g.rotate(-0.25); g.strokeStyle = 'rgba(163,38,26,.55)'; g.lineWidth = H * 0.018; g.strokeRect(-W * 0.2, -H * 0.12, W * 0.4, H * 0.22); g.restore();
}
/** Round crew sticker. @param {G2} g */
export function drawRoundel(g, W, H) {
  const c = W / 2; g.fillStyle = '#e9e3d0'; g.beginPath(); g.arc(c, H / 2, c * 0.97, 0, 7); g.fill(); g.strokeStyle = '#a8321f'; g.lineWidth = W * 0.05; g.beginPath(); g.arc(c, H / 2, c * 0.87, 0, 7); g.stroke();
  write(g, 'NO!', c, H * 0.19, H * 0.17, { align: 0.5, color: '#a8321f', weight: 0.24 }); write(g, 'THE OTHER', c, H * 0.43, H * 0.085, { align: 0.5, color: '#1d1b19', weight: 0.18 }); write(g, '< LEFT', c, H * 0.59, H * 0.15, { align: 0.5, color: '#1d1b19', weight: 0.21 });
  age(g, W, H, 1, 21); g.globalCompositeOperation = 'destination-in'; g.fillStyle = '#000'; g.beginPath(); g.arc(c, H / 2, c * 0.97, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over';
}
/** Warning plate. @param {string[]} lines */
export function drawWarning(lines, back = '#d8a51e', ink = '#17130c') {
  return (/** @type {G2} */ g, W, H) => {
    paper(g, W, H, back, lines.length + 3); g.strokeStyle = ink; g.lineWidth = H * 0.03; g.strokeRect(H * 0.05, H * 0.05, W - H * 0.1, H - H * 0.1);
    const n = lines.length, step = (H * 0.8) / n; lines.forEach((t, i) => { let h = step * 0.6; const m = measure(t, h, 0.26); if (m > W * 0.84) h *= (W * 0.84) / m; write(g, t, W / 2, H * 0.1 + step * (i + 0.5) - h / 2, h, { align: 0.5, color: ink, weight: 0.18, tracking: 0.26 }); });
  };
}
/** Pace notes page: what the crew thinks of the road. @param {G2} g */
export function drawNotes(g, W, H) {
  paper(g, W, H, '#e8e2d0', 31); g.strokeStyle = 'rgba(60,90,140,.25)'; g.lineWidth = 1; for (let y = H * 0.14; y < H; y += H * 0.075) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  const L = ['STAGE 01', 'LEFT', 'LEFT LEFT', 'NOT THAT LEFT', 'MUD (WIPE!)', 'RIGHT I THINK', 'TREE', 'TREE', 'BIG TREE', 'LEFT LEFT LEFT', 'CLOSE THE DOOR'];
  L.forEach((t, i) => write(g, t, W * (0.09 + (i % 3) * 0.02), H * (0.055 + i * 0.0855), H * 0.045, { color: i === 8 ? '#a3261a' : '#1f2b50', messy: 1, weight: 0.115, seed: i + 2 }));
  g.strokeStyle = '#a3261a'; g.lineWidth = H * 0.008; g.beginPath(); g.ellipse(W * 0.4, H * 0.763, W * 0.36, H * 0.045, -0.03, 0, 7); g.stroke();
}
