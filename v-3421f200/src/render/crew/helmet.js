// Full-face rally helmets: a shell melted together from a few rounded shapes, a dark visor over the opening, a peak,
// vents, pivots, a rubber rim, and paint that has met a few tree branches.
//
// Helmet frame: origin in the middle of the head, -Z forward, +Y up, +X the wearer's right.
import * as THREE from '../../../vendor/three.module.js';
import { MeshBuilder, limb, ellipsoid, melt } from './mesh.js';
import { Surface, patch, turned as turn } from './gear.js';
import { Sheet } from './sheet.js';
import { SUIT_PAGE } from './suit.js';

/** Helmet origin measured from the head joint. */
export const HELMET_AT = [0, 0.074, -0.006];

/** 1000 x 440 units: the shell unrolled front - over the top - back, everything else along the bottom. */
export const HELMET_PAGE = { w: 1000, h: 560 };
const C = {
  shell: [0, 0, 1000, 440],
  number: [4, 446, 110, 110], strip: [126, 446, 330, 40], peak: [126, 490, 330, 66], rubber: [460, 446, 60, 50], pivot: [460, 500, 56, 56], sticker: [524, 446, 150, 56], arrow: [524, 506, 150, 50], small: [680, 446, 110, 110],
};

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** With and without the small bumps: visor and peak are fitted to the smooth one. @type {import('./mesh.js').Sdf[]} */
const [shell, plain] = (() => {
  const crown = ellipsoid([0, 0.010, 0.012], [0.1265, 0.1330, 0.1580]), low = ellipsoid([0, -0.050, 0.004], [0.1190, 0.1050, 0.1420]);
  const jaw = [-1, 1].map((s) => limb([0.082 * s, -0.080, -0.046], [0.018 * s, -0.082, -0.133], 0.0420, 0.0370)), nape = ellipsoid([0, -0.085, 0.085], [0.0880, 0.0500, 0.0640]);
  const scoops = [-1, 1].map((s) => limb([0.040 * s, 0.107, -0.095], [0.047 * s, 0.130, -0.030], 0.0105, 0.0060)), brow = limb([-0.050, 0.070, -0.128], [0.050, 0.070, -0.128], 0.0120, 0.0120), spine = limb([0, 0.108, 0.105], [0, 0.030, 0.158], 0.0140, 0.0100);
  const smoothOne = (x, y, z) => {
    let d = melt(crown(x, y, z), low(x, y, z), 0.05);
    d = melt(d, Math.min(jaw[0](x, y, z), jaw[1](x, y, z)), 0.045);
    return melt(d, nape(x, y, z), 0.04);
  };
  return [(x, y, z) => {
    let d = smoothOne(x, y, z);
    d = melt(d, brow(x, y, z), 0.022); d = melt(d, spine(x, y, z), 0.02);
    return melt(d, Math.min(scoops[0](x, y, z), scoops[1](x, y, z)), 0.012);
  }, smoothOne];
})();
/** Walk out along a ray until it leaves the shell. */
function leave(o, d, solid = shell) {
  let t = 0.24;
  for (let i = 0; i < 40; i++) { const k = solid(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (Math.abs(k) < 2e-5) break; t -= k * 0.85; }
  return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
}
const RIM = -0.119;

/** Where a point of the shell lies on the page: u from the throat over the crown to the nape, v from ear to ear. */
const unroll = ([x, y, z]) => { const l = Math.hypot(x, y, z + 0.005) || 1, a = Math.atan2(y / l, -(z + 0.005) / l), side = Math.asin(Math.max(-1, Math.min(1, x / l))); let u = (a + Math.PI / 2) / (Math.PI * 2); if (u < 0) u += 1; return [u, 0.5 + side / Math.PI]; };
const on = (chart, u, v) => [(chart[0] + u * chart[2]) / HELMET_PAGE.w, 1 - (chart[1] + v * chart[3]) / HELMET_PAGE.h];
/** the generic helpers write suit-page coordinates; this chart makes them come out right on the helmet page */
const viaSuit = (c) => [(c[0] / HELMET_PAGE.w) * SUIT_PAGE.w, (c[1] / HELMET_PAGE.h) * SUIT_PAGE.h, (c[2] / HELMET_PAGE.w) * SUIT_PAGE.w, (c[3] / HELMET_PAGE.h) * SUIT_PAGE.h];

/** The visor surface: across a in -1..1, up b in 0..1, `lift` off the shell. */
function visorPoint(a, b, lift) {
  const psi = a * 1.36, k = Math.abs(a);
  // tall in front of the eyes, tapering to a tab at the pivots
  const end = Math.sqrt(Math.max(0, 1 - (Math.max(0, k - 0.90) / 0.10) ** 2)), half = lerp(0.0480, 0.0250, smooth(0.50, 0.92, k)) * lerp(0.0, 1, end);
  const mid = lerp(0.0065, 0.0040, k), dir = [Math.sin(psi), 0, -Math.cos(psi)];
  const lo = leave([0, mid - half, 0], dir, plain), hi = leave([0, mid + half, 0], dir, plain), c = leave([0, mid, 0], dir, plain);
  const r = (q) => Math.hypot(q[0], q[2]), top = Math.max(r(hi), r(c) - 0.002), bottom = Math.max(r(lo), r(c) - 0.002);
  const rad = lerp(bottom, top, b) + 0.0040 * 4 * b * (1 - b) * (1 - 0.6 * k) + lift;
  return [dir[0] * rad, lerp(mid - half, mid + half, b), dir[2] * rad];
}

/** @returns {{ shell: MeshBuilder, visor: MeshBuilder }} */
export function buildHelmet() {
  const m = new MeshBuilder(), A = 48, R = 22, rows = [], none = [0, 1];
  // --- shell: rings from the crown down to the rim
  const o = [0, -0.010, -0.002];
  // how far down each side goes before it reaches the rim
  const end = Array.from({ length: A }, (_, i) => { const th = (i / A) * Math.PI * 2; let lo = 0, hi = -1.45; for (let k = 0; k < 14; k++) { const e = (lo + hi) / 2, q = leave(o, [Math.sin(th) * Math.cos(e), Math.sin(e), -Math.cos(th) * Math.cos(e)]); if (q[1] > RIM + 0.010 * Math.max(0, Math.cos(th))) lo = e; else hi = e; } return lo; });
  for (let j = 0; j <= R; j++) rows.push(Array.from({ length: A }, (_, i) => {
    const th = (i / A) * Math.PI * 2, e = lerp(Math.PI / 2, end[i], (j / R) ** 0.92), q = j === 0 ? leave(o, [0, 1, 0]) : leave(o, [Math.sin(th) * Math.cos(e), Math.sin(e), -Math.cos(th) * Math.cos(e)]);
    return q;
  }));
  const pole = m.point(rows[0][0][0], rows[0][0][1], rows[0][0][2], none), ids = rows.map((l, j) => (j ? l.map((q) => m.point(q[0], q[1], q[2], none, lerp(1, 0.55, smooth(0.0, -0.12, q[1])))) : l.map(() => pole)));
  const cs = ids.map((l, j) => Array.from({ length: A + 1 }, (_, k) => m.corner(l[k % A], ...on(C.shell, ...unroll(rows[j][k % A])))));
  for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) {
    let q = [cs[j][i], cs[j][i + 1], cs[j + 1][i + 1], cs[j + 1][i]];
    // under the ears the page wraps from its end back to its start: give those few faces their own corners at the end
    const us = q.map((c) => m.cuv[c * 2]);
    if (Math.max(...us) - Math.min(...us) > 0.5) q = q.map((c, k) => (us[k] < 0.5 ? m.corner(m.cp[c], 0.999, m.cuv[c * 2 + 1]) : c));
    m.quad(q[0], q[1], q[2], q[3]);
  }
  // --- rubber bead round the bottom, turning in to dark lining
  {
    const last = rows[R], ring = (k, y) => last.map((q) => { const l = Math.hypot(q[0], q[2]) || 1; return m.point(q[0] + (q[0] / l) * k, q[1] + y, q[2] + (q[2] / l) * k, none, k > -0.01 ? 0.55 : 0.15); });
    const bead = [ring(0.0002, 0.005), ring(0.0034, 0.0035), ring(0.0038, -0.002), ring(-0.002, -0.0055), ring(-0.012, -0.003), ring(-0.030, 0.012), ring(-0.040, 0.050)].map((l, j) => Array.from({ length: A + 1 }, (_, k) => m.corner(l[k % A], ...on(C.rubber, k / A, 0.1 + j * 0.12))));
    for (let j = 0; j + 1 < bead.length; j++) for (let i = 0; i < A; i++) m.quad(bead[j][i], bead[j][i + 1], bead[j + 1][i + 1], bead[j + 1][i]);
  }
  const body = new Surface(m);
  // --- numbers on the sides, stickers
  for (const s of [-1, 1]) patch(m, body, { from: [0.4 * s, 0.040, 0.062], dir: [-s, 0, 0], up: [0, 1, 0.12], w: 0.068, h: 0.068, chart: viaSuit(C.number), nx: 8, ny: 8, lift: 0.0006, round: true });
  patch(m, body, { from: [-0.4, -0.066, 0.012], dir: [1, 0, 0], up: [0, 1, 0], w: 0.066, h: 0.025, chart: viaSuit(C.sticker), nx: 5, ny: 2, lift: 0.0005 });
  patch(m, body, { from: [0.4, -0.066, 0.012], dir: [-1, 0, 0], up: [0, 1, 0], w: 0.066, h: 0.025, chart: viaSuit(C.sticker), nx: 5, ny: 2, lift: 0.0005 });
  patch(m, body, { from: [0, 0.052, 0.5], dir: [0, 0, -1], up: [0, 1, 0], w: 0.108, h: 0.036, chart: viaSuit(C.arrow), nx: 8, ny: 3, lift: 0.0006 });
  // --- peak: a thin curved sheet held on by three poppers
  {
    const NX = 18, NY = 5, pt = (a, b, side) => {
      const psi = a * 1.10, root = leave([0, 0.064 + 0.014 * (1 - a * a), 0], [Math.sin(psi), 0, -Math.cos(psi)], plain), out = [Math.sin(psi * 0.80), 0, -Math.cos(psi * 0.80)];
      const reach = 0.070 * Math.max(0.03, 1 - a * a) ** 0.42 * b, arch = 0.011 * Math.sin(b * 1.9) * (1 - a * a * 0.5);
      return [root[0] * 1.004 + out[0] * reach, root[1] + 0.003 + arch - b * 0.012 - a ** 4 * 0.026 - side * 0.0034 * Math.min(1, b * 4 + 0.3), root[2] * 1.004 + out[2] * reach];
    };
    const face = (side) => { const g = []; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const q = pt(i / NX * 2 - 1, j / NY, side); g.push(m.corner(m.point(q[0], q[1], q[2], none, side ? 0.45 : 1), ...on(C.peak, i / NX, side ? 0.55 : 0.5 - 0.48 * (j / NY)))); } return g; };
    const top = face(0), bot = face(1), w = NX + 1;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * w + i; m.quad(top[a], top[a + 1], top[a + w + 1], top[a + w]); m.quad(bot[a], bot[a + w], bot[a + w + 1], bot[a + 1]); }
    // rolled front edge
    for (let i = 0; i < NX; i++) { const a = NY * w + i; m.quad(top[a], top[a + 1], bot[a + 1], bot[a]); }
    for (const [i, f] of [[0, 1], [NX, 0]]) for (let j = 0; j < NY; j++) { const a = j * w + i; if (f) m.quad(top[a], top[a + w], bot[a + w], bot[a]); else m.quad(top[a], bot[a], bot[a + w], top[a + w]); }
    for (const a of [-0.78, 0, 0.78]) { const q = pt(a, 0.10, 0), mt = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(q[0], q[1], q[2]); turn(m, mt, [[0.0072, -0.001], [0.0072, 0.0022], [0.0052, 0.0036], [0.0001, 0.0040]], 12, viaSuit(C.rubber), none); }
  }
  // --- pivots over the ends of the visor
  for (const s of [-1, 1]) {
    const q = visorPoint(0.93 * s, 0.5, 0.002), l = Math.hypot(q[0], q[2]), z = new THREE.Vector3(q[0] / l, 0.02, q[2] / l).normalize(), x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
    const mt = new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z).setPosition(q[0], q[1], q[2]);
    turn(m, mt, [[0.0215, -0.006], [0.0215, 0.0035], [0.0195, 0.0058], [0.0125, 0.0062], [0.0118, 0.0046], [0.0060, 0.0046], [0.0052, 0.0060], [0.0001, 0.0062]], 22, viaSuit(C.pivot), none);
  }
  // --- sun strip along the top of the visor
  { const NX = 24, g = []; for (let j = 0; j < 2; j++) for (let i = 0; i <= NX; i++) { const a = (i / NX * 2 - 1) * 0.80, q = visorPoint(a, j ? 0.985 : 0.79, 0.0052); g.push(m.corner(m.point(q[0], q[1], q[2], none), ...on(C.strip, 1 - i / NX, j ? 0 : 1))); } for (let i = 0; i < NX; i++) m.quad(g[i], g[i + NX + 1], g[i + NX + 2], g[i + 1]); }

  // --- the visor itself: its own mesh, because it is glass
  const v = new MeshBuilder(), NX = 34, NY = 8, front = [], back = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const a = i / NX * 2 - 1, b = j / NY, q = visorPoint(a, b, 0.0046), e = visorPoint(a, b, 0.0014);
    front.push(v.corner(v.point(q[0], q[1], q[2], none), i / NX, b)); back.push(v.corner(v.point(e[0], e[1], e[2], none, 0.6), i / NX, b));
  }
  const w = NX + 1;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * w + i; v.quad(front[a], front[a + w], front[a + w + 1], front[a + 1]); }
  for (let i = 0; i < NX; i++) { v.quad(back[i], front[i], front[i + 1], back[i + 1]); const a = NY * w + i; v.quad(front[a], back[a], back[a + 1], front[a + 1]); }
  return { shell: m, visor: v };
}

/**
 * @typedef {object} HelmetLook
 * @property {string} base @property {string} stripe @property {string} edge @property {string} peak @property {string} strip @property {string} stripInk
 * @property {string} words @property {string} sticker @property {string} back
 */
/** @type {Record<'driver'|'navigator', HelmetLook>} */
export const HELMET_LOOKS = {
  driver: { base: '#d8ccb0', stripe: '#93301f', edge: '#c0912f', peak: '#1c1b1a', strip: '#93301f', stripInk: '#eadfc2', words: 'FLAT OUT-ISH', sticker: 'STILL HERE', back: 'IF YOU CAN READ THIS, WE ARE LOST' },
  navigator: { base: '#cfd0c8', stripe: '#2f4f7a', edge: '#c0912f', peak: '#26364f', strip: '#26364f', stripInk: '#eadfc2', words: 'NO, THE OTHER LEFT', sticker: 'I SAID LEFT', back: 'LEFT  <     >  ALSO LEFT' },
};

/** @param {HelmetLook} c @param {number} px */
export function paintHelmet(c, px) {
  const s = new Sheet(px, HELMET_PAGE.w, HELMET_PAGE.h), face = '800 Xpx "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  const gloss = { grain: 0.02, rough: 0.30 };
  s.at([0, 0, HELMET_PAGE.w, HELMET_PAGE.h], (w, h) => s.fill((g) => g.rect(0, 0, w, h), { color: '#1b1a19', grain: 0.1, rough: 0.6 }));
  s.at(C.shell, (w, h) => {
    const mid = h / 2;
    s.fill((g) => g.rect(0, 0, w, h), { color: c.base, ...gloss });
    // a broad stripe over the top with two thin ones beside it, and a band swept back from the jaw
    s.fill((g) => g.rect(0, mid - 40, w, 80), { color: c.stripe, ...gloss });
    for (const q of [-1, 1]) {
      s.fill((g) => g.rect(0, mid + q * 53 - 5, w, 10), { color: c.edge, ...gloss });
      s.fill((g) => { g.moveTo(110, mid + q * 220); g.bezierCurveTo(140, mid + q * 150, 175, mid + q * 120, 215, mid + q * 92); g.lineTo(248, mid + q * 92); g.bezierCurveTo(214, mid + q * 130, 190, mid + q * 170, 180, mid + q * 220); g.closePath(); }, { color: c.stripe, ...gloss });
      s.fill((g) => { g.moveTo(760, mid + q * 60); g.bezierCurveTo(800, mid + q * 120, 840, mid + q * 160, 900, mid + q * 190); g.lineTo(940, mid + q * 190); g.bezierCurveTo(870, mid + q * 150, 830, mid + q * 110, 806, mid + q * 60); g.closePath(); }, { color: c.stripe, ...gloss });
    }
    // chin vents: three slots with a mesh behind
    for (const [y, l] of [[-34, 26], [0, 34], [34, 26]]) { s.fill((g) => g.roundRect(188 - l / 2, mid + y - 12, l, 24, 5), { color: '#0a0909', grain: 0.6, rough: 0.9, raise: -1.5, soft: 0.8 }); s.line((g) => g.roundRect(188 - l / 2 - 2, mid + y - 14, l + 4, 28, 6), '#3a3630', 1.6); }
    // mouths of the scoops on top
    for (const q of [-1, 1]) s.fill((g) => g.roundRect(372, mid + q * 62 - 13, 15, 26, 5), { color: '#0b0a0a', grain: 0.5, rough: 0.9, raise: -1.4, soft: 0.8 });
    // rubber round the eye opening, mostly hidden by the visor
    s.fill((g) => g.roundRect(232, 0, 74, h, 10), { color: '#161514', grain: 0.2, rough: 0.75 });
    // lacquer has yellowed, dust has settled, branches have been met
    s.grime('soft', [96, 74, 40], 0.20, { lo: 0.42, hi: 0.85, scale: 1.6 }); s.grime('patchy', [52, 40, 26], 0.22, { lo: 0.55, hi: 0.85, scale: 0.8, shift: 70 });
    let r = 5; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 46; i++) { const x = 330 + rnd() * 620, y = rnd() * h, a = rnd() * 0.9 - 0.45, l = 8 + rnd() ** 3 * 90, f = (g) => { g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y + Math.sin(a) * l / 2 + 2, x + Math.cos(a) * l, y + Math.sin(a) * l); }; s.line(f, rnd() < 0.55 ? '#efe6d2' : '#4a4034', 0.5 + rnd() * 0.8, { alpha: 0.35 + rnd() * 0.4 }); s.ridge(f, -0.12, 0.8); }
    for (let i = 0; i < 26; i++) { const x = 330 + rnd() * 600, y = rnd() * h, k = 1 + rnd() ** 2 * 4.5; s.fill((g) => { g.moveTo(x, y - k); g.lineTo(x + k * 1.2, y - k * 0.2); g.lineTo(x + k * 0.5, y + k); g.lineTo(x - k, y + k * 0.4); g.closePath(); }, { color: '#4b453b', grain: 0.3, rough: 0.8, raise: -0.35 }); }
    // scuffs dull the shine
    for (let i = 0; i < 12; i++) { const x = 330 + rnd() * 600, y = rnd() * h, g = s.stuff; g.save(); g.translate(x, y); g.rotate(rnd() * 3); g.fillStyle = 'rgba(40,170,0,0.5)'; g.beginPath(); g.ellipse(0, 0, 8 + rnd() * 34, 3 + rnd() * 8, 0, 0, 7); g.fill(); g.restore(); }
    for (const x of [120, 930]) s.smudge(x, mid, 130, '#4a3a26', 0.32, 2);
    // the page is pinched together at the ears: keep that part plain or the dirt turns into a star
    for (const q of [0, 1]) { const g = s.color, y0 = q ? h : 0, y1 = q ? h - 88 : 88, f = g.createLinearGradient(0, y0, 0, y1); f.addColorStop(0, c.base); f.addColorStop(0.45, c.base); f.addColorStop(1, c.base + '00'); g.fillStyle = f; g.fillRect(0, Math.min(y0, y1), w, 88); }
  });
  s.at(C.number, (w, h) => { s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: c.base, ...gloss }); s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#191817', ...gloss }); s.fill((g) => g.arc(w / 2, h / 2, h * 0.445, 0, 7), { color: '#e6dcc2', ...gloss }); s.text('02', w / 2, h * 0.535, 66, '#191817', { raise: 0, font: face }); s.grime('soft', [70, 52, 32], 0.3, { lo: 0.45, hi: 0.8 }); });
  s.at(C.strip, (w, h) => { s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: c.strip, grain: 0.02, rough: 0.35 }); s.text(c.words, w / 2, h * 0.54, 25, c.stripInk, { raise: 0, font: face, spacing: 1.6 }); });
  s.at(C.peak, (w, h) => { s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: c.peak, grain: 0.35, rough: 0.55 }); s.line((g) => { g.moveTo(0, 6); g.lineTo(w, 6); }, c.edge, 3.4); s.grime('soft', [150, 130, 100], 0.45, { lo: 0.42, hi: 0.8 }); });
  s.at(C.rubber, (w, h) => s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#191817', grain: 0.3, rough: 0.72 }));
  s.at(C.pivot, (w, h) => { s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#24221f', grain: 0.15, rough: 0.5 }); s.fill((g) => g.rect(0, h * 0.62, w, h), { color: '#a09b90', grain: 0.1, rough: 0.12 }); });
  s.at(C.sticker, (w, h) => { s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: c.edge, ...gloss }); s.line((g) => g.rect(4, 4, w - 8, h - 8), '#1b1a19', 2); s.text(c.sticker, w / 2, h * 0.54, 21, '#1b1a19', { raise: 0, font: face }); s.grime('patchy', [230, 220, 196], 0.55, { lo: 0.6, hi: 0.68, scale: 0.6 }); });
  s.at(C.arrow, (w, h) => { s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: '#e3d8ba', ...gloss }); s.text(c.back.length > 26 ? c.back.slice(0, 21) : c.back, w / 2, h * (c.back.length > 26 ? 0.34 : 0.54), 12, '#1b1a19', { raise: 0, font: face }); if (c.back.length > 26) s.text(c.back.slice(21).trim(), w / 2, h * 0.70, 12, '#1b1a19', { raise: 0, font: face }); });
  return s;
}
