// What people have left in the field: machines, a cow or three, a privy, a sofa, and scarecrows in rally clothes.
// Everything stands where survey.things says, forward = -Z, and is as big as what you bump into.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, TAU } from '../../../core/math.js';
import { ball, block, boards, Kit, panel, plain, shiny, straw, tint, wheel } from './workshop.js';

const HAY = tint(0xc9a555), WOOD = tint(0x7a6248), BLACK = [0.03, 0.027, 0.025], STEEL = tint(0x84878a), CREAM = tint(0xd8cba8), GLASS = [0.045, 0.055, 0.06];
const dim = (c, k) => c.map((v) => v * k);

function tractor(seed) {
  const k = new Kit(), body = tint(seed % 2 ? 0xb5532a : 0x466f86), rim = CREAM;
  for (const s of [-1, 1]) { wheel(k, s * 0.78, 0.78, 0.62, 0.78, 0.40, rim, { tread: 22 }); wheel(k, s * 0.62, 0.42, -1.45, 0.42, 0.22, rim, { tread: 14 }); }
  block(k, -0.30, 0.62, -1.95, 0.30, 1.38, -0.35, shiny, body); block(k, -0.24, 0.55, -1.98, 0.24, 1.26, -1.955, plain, BLACK);       // bonnet, grille
  for (let i = 0; i < 6; i++) block(k, -0.21, 0.66 + i * 0.1, -2.0, 0.21, 0.69 + i * 0.1, -1.98, shiny, STEEL);
  for (const s of [-1, 1]) { ball(k, s * 0.2, 1.2, -1.99, 0.075, 0.075, 0.03, [0.55, 0.5, 0.38], shiny, 8, 4); for (let i = 0; i < 4; i++) block(k, s * 0.302 - 0.004, 0.8 + i * 0.12, -1.5, s * 0.302 + 0.004, 0.84 + i * 0.12, -0.9, plain, BLACK); }
  block(k, -0.22, 0.45, -1.7, 0.22, 0.75, 1.0, plain, dim(BLACK, 1.6)); k.bar([-0.62, 0.42, -1.45], [0.62, 0.42, -1.45], 0.05, 0.05, { colour: BLACK }); k.bar([-0.8, 0.78, 0.62], [0.8, 0.78, 0.62], 0.10, 0.10, { colour: dim(BLACK, 1.6) });
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const a = -0.5 + i * 0.36, b = a + 0.36, p = (t, x) => [s * x, 0.78 + Math.cos(t) * 0.93, 0.62 + Math.sin(t) * 0.93]; k.quad(p(a, 0.50), p(b, 0.50), p(b, 1.0), p(a, 1.0), shiny(), body); }
  block(k, -0.24, 1.10, 0.35, 0.24, 1.18, 0.78, plain, BLACK); block(k, -0.24, 1.18, 0.74, 0.24, 1.55, 0.82, plain, BLACK);                                               // seat
  k.bar([0, 1.25, -0.35], [0, 1.52, 0.02], 0.02, 0.02, { colour: BLACK }); k.at(0, 1.53, 0.03, () => { for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, b = ((i + 1) / 12) * TAU; k.bar([Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19], [Math.cos(b) * 0.19, 0, Math.sin(b) * 0.19], 0.016, 0.016, { sides: 5, colour: BLACK, caps: false }); } }, { pitch: -0.9 });
  k.bar([0.16, 1.36, -1.2], [0.16, 2.15, -1.2], 0.035, 0.035, { sides: 8, colour: tint(0x5a3626) });
  for (const x of [-0.55, 0.55]) k.bar([x, 1.2, 1.05], [x, 2.35, 1.0], 0.03, 0.03, { sides: 6, colour: BLACK }); k.bar([-0.55, 2.35, 1.0], [0.55, 2.35, 1.0], 0.03, 0.03, { sides: 6, colour: BLACK });
  return k;
}

/** A flat trailer with bales to sit on. With `pulled`, a tractor in front of it. */
function trailer(seed, pulled) {
  const k = new Kit(), rng = new Rng(seed);
  block(k, -1.1, 0.82, -3.5, 1.1, 0.95, 3.5, boards, WOOD); for (const x of [-0.5, 0.5]) block(k, x - 0.06, 0.62, -3.5, x + 0.06, 0.82, 3.5, plain, tint(0x8a3a28));
  for (const s of [-1, 1]) for (const z of [-2.1, 2.1]) wheel(k, s * 0.85, 0.38, z, 0.38, 0.22, tint(0x8a3a28)); for (const z of [-2.1, 2.1]) k.bar([-0.85, 0.38, z], [0.85, 0.38, z], 0.05, 0.05, { colour: BLACK });
  k.bar([0, 0.55, -3.5], [0, 0.55, -4.9], 0.05, 0.05, { colour: tint(0x8a3a28) });
  for (const x of [-1.07, 1.07]) for (let i = 0; i < 5; i++) k.bar([x, 0.95, -3.4 + i * 1.7], [x, 1.5, -3.4 + i * 1.7], 0.03, 0.03, { sides: 5, colour: WOOD });
  for (const z of [-3.44, 3.44]) { block(k, -1.1, 0.95, z - 0.04, 1.1, 1.75, z + 0.04, boards, WOOD); }
  for (let i = 0; i < 5; i++) if (pulled || rng.chance(0.7)) bale(k, rng.range(-0.05, 0.05), 0.95, -2.6 + i * 1.25, rng.range(-0.08, 0.08), rng);
  if (pulled) k.at(0, 0, -6.35, () => { const t = tractor(seed); append(k, t); });
  return k;
}
/** One kit into another, where it stands now. */
function append(k, other) { const n = k.p.length / 3; for (let i = 0; i < other.p.length / 3; i++) k.vertex(...slice(other.p, i, 3), ...slice(other.n, i, 3), ...slice(other.uv, i, 2), slice(other.c, i, 3)); for (const i of other.i) k.i.push(n + i); }
const slice = (a, i, n) => a.slice(i * n, i * n + n);

function bale(k, x, y, z, yaw, rng) { const g = 0.9 + 0.25 * rng.next(); k.at(x, y, z, () => { block(k, -0.95, 0, -0.24, 0.95, 0.46, 0.24, straw, dim(HAY, g)); for (const s of [-0.45, 0.45]) for (const q of [-0.245, 0.245]) k.bar([s, 0, q], [s, 0.465, q], 0.008, 0.008, { sides: 3, colour: tint(0x9a4a2a), caps: false }); }, { yaw }); }

function combine() {
  const k = new Kit(), paint = tint(0x3f7a5c), trim = CREAM;
  for (const s of [-1, 1]) { wheel(k, s * 1.22, 0.95, -1.7, 0.95, 0.62, trim, { tread: 24 }); wheel(k, s * 1.0, 0.55, 2.3, 0.55, 0.36, trim, { tread: 16 }); }
  k.bar([-1.2, 0.95, -1.7], [1.2, 0.95, -1.7], 0.16, 0.16, { colour: BLACK }); k.bar([-1.0, 0.55, 2.3], [1.0, 0.55, 2.3], 0.10, 0.10, { colour: BLACK });
  block(k, -1.3, 1.0, -1.5, 1.3, 2.7, 2.6, shiny, paint); block(k, -1.32, 1.75, -1.4, 1.32, 1.95, 2.5, shiny, trim); block(k, -1.1, 0.7, -0.6, 1.1, 1.0, 2.2, plain, dim(paint, 0.5));
  // the tank, heaped with maize, and the spout that folds back
  for (const s of [-1, 1]) { panel(k, [s * 1.2, 2.7, 0.2], [s * 1.2, 2.7, 2.2], [s * 1.55, 3.35, 2.4], [s * 1.55, 3.35, 0.0], plain, paint); }
  panel(k, [-1.2, 2.7, 0.2], [1.2, 2.7, 0.2], [1.55, 3.35, 0.0], [-1.55, 3.35, 0.0], plain, paint); panel(k, [-1.2, 2.7, 2.2], [1.2, 2.7, 2.2], [1.55, 3.35, 2.4], [-1.55, 3.35, 2.4], plain, paint);
  ball(k, 0, 3.15, 1.2, 1.45, 0.55, 1.1, tint(0xd99a2a), straw, 14, 6); k.bar([1.45, 2.95, -0.2], [1.5, 3.3, 3.9], 0.17, 0.17, { sides: 10, colour: paint });
  // the cab, all glass, and nobody in it
  for (const x of [-0.8, 0.8]) for (const z of [-2.35, -1.0]) k.bar([x, 2.0, z], [x * 0.94, 3.55, z + 0.05], 0.05, 0.05, { sides: 5, colour: BLACK });
  block(k, -0.78, 2.05, -2.33, 0.78, 3.5, -1.02, shiny, GLASS); block(k, -0.95, 3.52, -2.55, 0.95, 3.72, -0.9, shiny, trim); block(k, -0.86, 1.55, -2.38, 0.86, 2.05, -0.98, shiny, paint);
  for (const s of [-1, 1]) { ball(k, s * 0.6, 3.48, -2.52, 0.10, 0.08, 0.05, [1.6, 1.25, 0.75], () => [700.5, 0, 700.5, 0], 8, 4); k.bar([s * 0.95, 1.9, -2.2], [s * 1.35, 2.5, -2.3], 0.025, 0.025, { sides: 4, colour: BLACK }); block(k, s * 1.35 - 0.1, 2.35, -2.34, s * 1.35 + 0.1, 2.75, -2.29, shiny, GLASS); }
  for (let i = 0; i < 6; i++) k.bar([1.32, 0.5 + i * 0.28, -0.95], [1.62, 0.5 + i * 0.28, -0.95], 0.02, 0.02, { sides: 4, colour: STEEL }); for (const x of [1.32, 1.62]) k.bar([x, 0.4, -0.95], [x, 2.3, -0.95], 0.02, 0.02, { sides: 4, colour: STEEL });
  // the neck and the head for maize: snouts that part the rows
  k.at(0, 0.95, -2.3, () => block(k, -0.55, -0.2, -1.6, 0.55, 0.45, 0.6, plain, dim(paint, 0.7)), { pitch: -0.28 });
  block(k, -3.1, 0.35, -4.15, 3.1, 1.25, -3.75, shiny, paint); k.bar([-3.05, 0.62, -4.3], [3.05, 0.62, -4.3], 0.16, 0.16, { sides: 8, colour: STEEL });
  for (let i = 0; i <= 8; i++) { const x = -3.1 + i * 0.775, w = 0.19; k.quad([x - w, 0.30, -4.1], [x, 0.16, -5.5], [x, 0.16, -5.5], [x, 0.80, -4.1], shiny(), trim); k.quad([x + w, 0.30, -4.1], [x, 0.80, -4.1], [x, 0.16, -5.5], [x, 0.16, -5.5], shiny(), trim); }
  k.bar([0.75, 2.7, 2.4], [0.75, 3.5, 2.5], 0.08, 0.08, { sides: 8, colour: tint(0x4a2f22) });
  block(k, -0.95, 1.35, 2.6, 0.95, 2.2, 3.05, plain, dim(paint, 0.55)); for (const s of [-1, 1]) ball(k, s * 1.15, 2.45, 2.62, 0.09, 0.09, 0.03, [1.3, 0.22, 0.04], () => [700.5, 0, 700.5, 0], 8, 4);
  return k;
}

function cow(seed) {
  const k = new Kit(), dye = [(seed * 0.37) % 1, 0.5, (seed * 0.61) % 1], skin = () => [600.5, 0, 600.5, 0], pink = tint(0xc9988a);
  ball(k, 0, 1.02, 0.05, 0.34, 0.37, 0.80, dye, skin, 14, 9); ball(k, 0, 1.12, -0.62, 0.23, 0.30, 0.34, dye, skin, 12, 7); ball(k, 0, 1.08, 0.62, 0.30, 0.32, 0.28, dye, skin, 12, 7);
  k.at(0, 1.22, -0.92, () => { ball(k, 0, 0.02, 0, 0.15, 0.18, 0.30, dye, skin, 10, 7); ball(k, 0, 0.0, -0.30, 0.125, 0.145, 0.25, dye, skin, 10, 7); ball(k, 0, -0.06, -0.50, 0.11, 0.10, 0.08, pink, plain, 10, 5);
    for (const s of [-1, 1]) { ball(k, s * 0.22, 0.08, -0.10, 0.12, 0.05, 0.07, dye, skin, 8, 5); ball(k, s * 0.115, 0.05, -0.28, 0.02, 0.026, 0.026, [0.01, 0.01, 0.01], shiny, 6, 4); k.bar([s * 0.08, 0.13, -0.12], [s * 0.15, 0.28, -0.14], 0.022, 0.006, { sides: 6, colour: CREAM }); } }, { pitch: -0.42, yaw: 0.5 });
  for (const [x, z] of [[-0.2, -0.55], [0.2, -0.62], [-0.2, 0.66], [0.2, 0.58]]) { k.bar([x, 0.95, z], [x * 0.95, 0.45, z + 0.03], 0.105, 0.06, { sides: 8, skin: 'plain', colour: tint(0xcfc4b2) }); k.bar([x * 0.95, 0.45, z + 0.03], [x * 0.95, 0.09, z], 0.055, 0.05, { sides: 8, colour: tint(0xcfc4b2) }); k.bar([x * 0.95, 0.1, z], [x * 0.95, 0, z - 0.02], 0.06, 0.07, { sides: 8, colour: BLACK }); }
  ball(k, 0, 0.72, 0.42, 0.16, 0.14, 0.17, pink, plain, 10, 6); k.bar([0, 1.25, 0.86], [0.05, 0.62, 0.98], 0.025, 0.015, { sides: 5, colour: tint(0xcfc4b2) }); ball(k, 0.05, 0.56, 0.98, 0.04, 0.10, 0.04, BLACK, plain, 6, 5);
  return k;
}

/** On a pole, arms out, straw coming out of the sleeves. as: 'marshal' orange vest and a red flag, 'helmet' race suit and a crash helmet, 'codriver' blue suit, headphones and a map. */
function scarecrow(as, seed) {
  const k = new Kit(), rng = new Rng(seed), suit = as === 'marshal' ? tint(0xd9691e) : as === 'helmet' ? tint(0xa83a2a) : tint(0x3d5a80), legs = as === 'marshal' ? tint(0x4a4436) : suit, sack = tint(0xc2a578);
  k.bar([0, -0.3, 0.05], [0, 1.95, 0.05], 0.035, 0.03, { sides: 6, colour: WOOD }); k.bar([-0.85, 1.42, 0.05], [0.85, 1.46, 0.05], 0.028, 0.024, { sides: 6, colour: WOOD });
  const tuft = (x, y, z, dx, dy, dz, n) => { for (let i = 0; i < n; i++) { const a = rng.range(-1, 1) * 0.10, b = rng.range(-1, 1) * 0.10, l = rng.range(0.12, 0.26), w = 0.006, p = [x + a * 0.3, y + b * 0.3, z], q = [p[0] + dx * l + a, p[1] + dy * l + b * 0.8, p[2] + dz * l + b * 0.6]; k.quad([p[0], p[1] - w, p[2]], [q[0], q[1] - w, q[2]], [q[0], q[1] + w, q[2]], [p[0], p[1] + w, p[2]], plain(), dim(HAY, 0.7 + 0.5 * rng.next())); } };
  k.at(0, 0.82, 0.02, () => k.turned([[0, 0.19, 0.13, suit], [0.12, 0.17, 0.12, suit], [0.40, 0.235, 0.15, suit], [0.60, 0.25, 0.14, suit], [0.70, 0.09, 0.08, suit]], 12));
  for (const s of [-1, 1]) {
    k.bar([s * 0.18, 1.42, 0.02], [s * 0.72, 1.40 + s * 0.02, 0.03], 0.085, 0.065, { sides: 9, colour: suit }); tuft(s * 0.72, 1.41, 0.03, s, -0.35, 0, 14);
    const kick = rng.range(-0.06, 0.06); k.bar([s * 0.09, 0.86, 0.02], [s * 0.13, 0.26, 0.04 + kick], 0.095, 0.075, { sides: 9, colour: legs }); tuft(s * 0.13, 0.27, 0.04 + kick, 0.1 * s, -1, 0, 12);
  }
  if (as === 'marshal') for (const y of [1.05, 1.25]) k.at(0, y, 0.02, () => k.turned([[0, 0.222, 0.146, tint(0xe8e4c8)], [0.05, 0.232, 0.15, tint(0xe8e4c8)]], 12, 'plain', false));
  else { k.at(0, 0, 0, () => k.quad([-0.15, 1.1, -0.135], [0.15, 1.1, -0.135], [0.15, 1.33, -0.145], [-0.15, 1.33, -0.145], plain(), CREAM)); for (const [x, y, w, h] of [[0.065, 1.215, 0.026, 0.16], [0.088, 1.275, 0.04, 0.026], [-0.055, 1.283, 0.11, 0.026], [-0.095, 1.21, 0.026, 0.14]]) block(k, x - w / 2, y - h / 2, -0.150, x + w / 2, y + h / 2, -0.143, plain, BLACK); }
  // the head: a sack with a face, tilted, because nothing holds it
  k.at(0, 1.70, 0.0, () => {
    ball(k, 0, 0, 0, 0.135, 0.165, 0.135, sack, plain, 12, 8); k.bar([0, -0.15, 0], [0, -0.22, 0], 0.07, 0.10, { sides: 9, colour: sack });
    for (const s of [-1, 1]) for (const r of [-1, 1]) k.bar([s * 0.055 - 0.02, 0.035 - r * 0.02, -0.131], [s * 0.055 + 0.02, 0.035 + r * 0.02, -0.131], 0.006, 0.006, { sides: 4, colour: BLACK });
    for (let i = 0; i < 5; i++) { const x = -0.06 + i * 0.03, y = -0.065 + 0.012 * Math.abs(i - 2); k.bar([x, y - 0.014, -0.124], [x, y + 0.014, -0.126], 0.004, 0.004, { sides: 3, colour: BLACK }); if (i < 4) k.bar([x, y, -0.127], [x + 0.03, -0.065 + 0.012 * Math.abs(i - 1), -0.127], 0.004, 0.004, { sides: 3, colour: BLACK }); }
    if (as === 'helmet') {
      const white = tint(0xe2ddd0); ball(k, 0, 0.035, 0.02, 0.185, 0.19, 0.20, white, shiny, 18, 11); ball(k, 0, 0.025, -0.045, 0.158, 0.062, 0.150, [0.015, 0.015, 0.02], shiny, 16, 8);
      for (let i = 0; i < 9; i++) { const p = (q) => { const a = -0.62 + q * 0.2; return [0, 0.035 + Math.cos(a) * 0.192, 0.02 + Math.sin(a) * 0.202]; }; k.bar(p(i), p(i + 1), 0.022, 0.022, { sides: 5, colour: tint(0xb3271c), caps: false }); }
    }
    else if (as === 'marshal') { k.turned([[0.075, 0.30, 0.29, dim(HAY, 0.7)], [0.085, 0.29, 0.28, HAY], [0.10, 0.155, 0.155, HAY], [0.21, 0.14, 0.14, HAY], [0.255, 0.10, 0.10, dim(HAY, 0.9)]], 16); tuft(0, 0.02, 0.08, 0, -0.6, 1, 10); }
    else { for (const s of [-1, 1]) ball(k, s * 0.14, 0.0, 0, 0.035, 0.065, 0.055, BLACK, shiny, 8, 5); for (let i = 0; i < 8; i++) { const a = -1.4 + i * 0.35, p = (t) => [Math.sin(t) * 0.155, 0.02 + Math.cos(t) * 0.16, 0]; k.bar(p(a), p(a + 0.35), 0.013, 0.013, { sides: 5, colour: BLACK, caps: false }); } k.bar([0.13, -0.04, -0.03], [0.04, -0.09, -0.16], 0.008, 0.008, { sides: 4, colour: BLACK }); ball(k, 0.03, -0.09, -0.165, 0.02, 0.018, 0.018, BLACK, plain, 6, 4); }
  }, { roll: 0.16, pitch: 0.06 });
  if (as === 'marshal') {
    k.bar([-0.78, 0.75, 0.0], [-0.80, 2.35, -0.05], 0.014, 0.012, { sides: 5, colour: WOOD });
    const N = 9; for (let i = 0; i < N; i++) { const a = (i / N) * 0.85, b = ((i + 1) / N) * 0.85; k.quad([-0.80 - a, 1.78, -0.05], [-0.80 - b, 1.78, -0.05], [-0.80 - b, 2.32, -0.05], [-0.80 - a, 2.32, -0.05], [500.5 + a, 0, 500.5 + b, 1], tint(0xc22a1c)); }
  } else if (as === 'codriver') k.at(0.62, 1.30, -0.12, () => { k.quad([-0.26, -0.16, 0], [0, -0.18, 0.03], [0, 0.18, 0.03], [-0.26, 0.2, 0], plain(), tint(0xe6dcc2)); k.quad([0, -0.18, 0.03], [0.26, -0.16, 0], [0.26, 0.2, 0], [0, 0.18, 0.03], plain(), tint(0xd8ceb0)); k.bar([-0.2, -0.08, -0.012], [-0.04, 0.1, 0.02], 0.007, 0.007, { sides: 3, colour: tint(0xb3271c) }); k.bar([-0.04, 0.1, 0.018], [0.18, 0.04, -0.012], 0.007, 0.007, { sides: 3, colour: tint(0xb3271c) }); }, { pitch: 0.3 });
  return k;
}

function privy(seed) {
  const k = new Kit(), shell = tint(seed % 2 ? 0x2f6f8c : 0x4f7f52), white = tint(0xd8d8d0);
  block(k, -0.56, 0.08, -0.56, 0.56, 2.15, 0.56, shiny, shell); block(k, -0.6, 0, -0.6, 0.6, 0.12, 0.6, plain, dim(shell, 0.45));
  for (const x of [-0.54, 0.54]) for (const z of [-0.54, 0.54]) block(k, x - 0.05, 0.1, z - 0.05, x + 0.05, 2.18, z + 0.05, shiny, dim(shell, 0.7));
  k.at(0, 2.15, 0, () => k.turned([[0, 0.62 * 1.3, 0.62 * 1.3, white], [0.1, 0.55 * 1.3, 0.55 * 1.3, white], [0.17, 0.2, 0.2, white]], 4), { yaw: Math.PI / 4 }); k.bar([0.36, 2.1, 0.4], [0.36, 2.55, 0.4], 0.05, 0.05, { sides: 8, colour: white });
  block(k, -0.42, 0.18, -0.585, 0.42, 1.98, -0.56, shiny, dim(shell, 1.25)); block(k, 0.24, 1.02, -0.61, 0.36, 1.12, -0.58, shiny, white); for (let i = 0; i < 4; i++) block(k, -0.3, 1.70 + i * 0.05, -0.59, 0.3, 1.72 + i * 0.05, -0.583, plain, BLACK);
  k.quad([0.12, 1.3, -0.59], [-0.12, 1.3, -0.59], [-0.12, 1.54, -0.59], [0.12, 1.54, -0.59], plain(), white);
  for (const [x, w] of [[-0.05, 0.05], [0.05, 0.05]]) { block(k, x - w / 2, 1.34, -0.6, x + w / 2, 1.45, -0.592, plain, BLACK); ball(k, x, 1.485, -0.597, 0.02, 0.02, 0.006, BLACK, plain, 8, 4); }
  return k;
}
function sofa() {
  const k = new Kit(), c = tint(0x7d6a3a), d = dim(c, 0.72);
  block(k, -0.95, 0.12, -0.42, 0.95, 0.36, 0.40, plain, d); for (const s of [-1, 1]) { ball(k, s * 0.41, 0.42, -0.06, 0.42, 0.12, 0.40, c, plain, 14, 6); ball(k, s * 0.41, 0.68, 0.30, 0.42, 0.28, 0.14, c, plain, 14, 7); k.bar([s * 0.92, 0.56, -0.44], [s * 0.92, 0.56, 0.42], 0.13, 0.13, { sides: 10, colour: c }); block(k, s * 0.92 - 0.11, 0.12, -0.42, s * 0.92 + 0.11, 0.56, 0.42, plain, c); for (const z of [-0.34, 0.34]) k.bar([s * 0.85, 0, z], [s * 0.85, 0.13, z], 0.025, 0.035, { sides: 6, colour: WOOD }); }
  block(k, -0.95, 0.36, 0.32, 0.95, 0.90, 0.44, plain, c); k.at(0.3, 0.55, -0.05, () => ball(k, 0, 0, 0, 0.20, 0.20, 0.07, tint(0xa83a2a), plain, 10, 6), { roll: 0.6, pitch: 0.7 });
  // springs, out for some air
  k.bar([-0.5, 0.5, -0.1], [-0.52, 0.72, -0.12], 0.028, 0.02, { sides: 5, colour: STEEL });
  return k;
}
function bath() {
  const k = new Kit(), w = tint(0xe0dccf);
  k.at(0, 0.10, 0, () => { k.turned([[0, 0.20, 0.45, w], [0.10, 0.30, 0.68, w], [0.42, 0.37, 0.80, w], [0.50, 0.42, 0.86, w], [0.52, 0.36, 0.80, w], [0.40, 0.33, 0.76, dim(w, 0.8)]], 20, 'plain', false); k.at(0, 0.38, 0, () => k.turned([[0, 0.33, 0.75, [0.03, 0.045, 0.02]], [0.003, 0.05, 0.05, [0.03, 0.045, 0.02]]], 20)); });
  for (const x of [-0.24, 0.24]) for (const z of [-0.5, 0.5]) ball(k, x, 0.07, z, 0.05, 0.08, 0.05, tint(0x9a8a5a), shiny, 7, 5);
  k.bar([0, 0.5, -0.86], [0, 0.78, -0.86], 0.02, 0.02, { sides: 6, colour: STEEL }); k.bar([0, 0.77, -0.86], [0, 0.72, -0.68], 0.02, 0.02, { sides: 6, colour: STEEL }); ball(k, 0.1, 0.56, 0.25, 0.055, 0.045, 0.08, tint(0xe8b21e), plain, 8, 6); ball(k, 0.1, 0.63, 0.20, 0.035, 0.035, 0.035, tint(0xe8b21e), plain, 8, 5); k.bar([0.1, 0.62, 0.165], [0.1, 0.615, 0.13], 0.016, 0.006, { sides: 5, colour: tint(0xd96a1e) });
  return k;
}

const MAKE = {
  tractor, combine, cow, privy, sofa, bath, trailer: (s) => trailer(s, false), crowd: (s) => trailer(s, true),
  marshal: (s) => scarecrow('marshal', s), helmet: (s) => scarecrow('helmet', s), codriver: (s) => scarecrow('codriver', s),
};

/** @param {import('../../../types').RenderCtx} ctx @param {any} shop createWorkshop() @param {any} field */
export function createThings(ctx, shop, field) {
  const { stage, scene, quality } = ctx, { survey } = stage, group = new THREE.Group(); group.name = 'things'; group.matrixAutoUpdate = false;
  const all = [];
  survey.things.forEach((t, i) => {
    if (!MAKE[t.what]) return;
    const m = shop.stand(MAKE[t.what](i + 3), t.what, { x: t.x, y: field.ground(t.x, t.z), z: t.z, yaw: t.yaw }); group.add(m);
    all.push({ m, s: stage.locate(t.x, t.z, null, { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }).s, big: t.what === 'combine' });
  });
  // posts, with a wire that would not stop anybody
  const posts = new Kit(), rng = new Rng(5);
  for (const row of survey.fences) row.forEach(([x, z], i) => {
    const y = field.ground(x, z), g = 0.75 + 0.4 * rng.next(), tip = [x + rng.range(-0.04, 0.04), y + 1.15, z + rng.range(-0.04, 0.04)]; posts.bar([x, y - 0.2, z], tip, 0.06, 0.05, { sides: 6, colour: dim(WOOD, g) });
    const n = row[i + 1]; if (n && Math.hypot(n[0] - x, n[1] - z) < 5) for (const h of [0.55, 0.95]) posts.bar([x, y + h, z], [n[0], field.ground(n[0], n[1]) + h, n[1]], 0.007, 0.007, { sides: 3, colour: STEEL, caps: false });
  });
  const start = Math.round(stage.startS), finish = Math.round(stage.finishS);
  for (const [s, side] of [[start, 1], [finish, -1]]) for (let i = 0; i < 9; i++) { const at = Math.min(stage.n - 1, s - 12 + i * 2.7 | 0), lat = -side * (stage.width[at] / 2 + 2.05 + 0.5 * (i % 2)), x = stage.px[at] + Math.cos(stage.yaw[at]) * lat, z = stage.pz[at] - Math.sin(stage.yaw[at]) * lat; if (i % 3 !== 1) { bale(posts, x, field.ground(x, z), z, stage.yaw[at] + Math.PI / 2 + rng.range(-0.12, 0.12), rng); if (i % 3 === 0) bale(posts, x, field.ground(x, z) + 0.46, z, stage.yaw[at] + Math.PI / 2 + rng.range(-0.2, 0.2), rng); } }
  group.add(shop.stand(posts, 'posts', { x: 0, y: 0, z: 0 })); scene.add(group);
  return {
    group,
    /** a thing is seen from its own bit of road, and from nowhere else */
    update(run, eye) { for (const { m, s } of all) { const d = Math.hypot(m.position.x - eye.x, m.position.z - eye.z); m.visible = d < 60 || (Math.abs(s - run.s) < 190 && d < quality.drawDistance); } },
    dispose() { scene.remove(group); },
  };
}
