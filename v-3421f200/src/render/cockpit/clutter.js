// Mirror, air freshener, map light, extinguisher, bottle, spare wheel, and what has collected on the floor.
import * as THREE from '../../../vendor/three.module.js';
import { CABIN } from '../../core/layout.js';
import { S } from './palette.js';
import { box, tube, lathe, sheet, sweep, plate, round, ball, place, shade, solid, stuff, torus } from './kit.js';
import { stick } from './atlas.js';
import { write, dymo, dymoLength } from './lettering.js';
import { drawNote, drawNotes, age } from './prints.js';

const { PI, sin, cos } = Math;

/** Rear view mirror frame: turned from straight back toward the driver's eye. */
export const MIRROR_FRAME = place(CABIN.mirror.x, CABIN.mirror.y, CABIN.mirror.z, 0.11, -0.302, 0.02);
export const MIRROR_SIZE = { w: 0.226, h: 0.058 };

/** A spruce, drawn by somebody who has hit a few. */
function treeShape(k = 1) {
  const sh = new THREE.Shape(), half = [[0.0, 0.043], [0.0085, 0.031], [0.0055, 0.031], [0.0155, 0.014], [0.0095, 0.0155], [0.0215, -0.006], [0.0125, -0.0035], [0.0265, -0.0265], [0.005, -0.022], [0.0055, -0.0355]];
  half.forEach(([x, y], i) => (i ? sh.lineTo(x * k, y * k) : sh.moveTo(x * k, y * k)));
  for (let i = half.length - 1; i > 0; i--) sh.lineTo((-half[i][0] - 0.0006 * (i % 3)) * k, (half[i][1] + 0.0007 * (i % 2)) * k);
  sh.closePath(); return sh;
}

/** @param {import('./build.js').Kit} k */
export function buildClutter(k) {
  const { solid: b, print: p, atlas, rng } = k;
  const strip = (q, text, m, h = 0.0095, col = '#1c1c1e') => q.at(m, () => stick(q, atlas.add(dymoLength(text, h), h, (g, W, H) => dymo(g, text, W, H, col, text.length), 1.2), S.printTape));

  // ---- rear view mirror ----
  const { w, h } = MIRROR_SIZE;
  b.at(MIRROR_FRAME, () => {
    b.at(place(0, 0, -0.0135), () => box(b, w + 0.014, h + 0.014, 0.024, 0.0115, S.black, { seg: 2, cell: 1, skip: 'Z' }));
    sweep(b, [[-0.0035, -0.003], [-0.0045, 0.002], [0, 0.0042], [0.0045, 0.002], [0.004, -0.003]], [[-w / 2 - 0.002, -h / 2 - 0.002, 0], [w / 2 + 0.002, -h / 2 - 0.002, 0], [w / 2 + 0.002, h / 2 + 0.002, 0], [-w / 2 - 0.002, h / 2 + 0.002, 0]], S.black, { closed: true, bend: 0.018, up: [0, 0, 1], step: 0.05, crease: 1.4 });
    b.at(place(0.0, 0.012, -0.026), () => ball(b, 0.0125, S.black, { seg: 12, rings: 7 }));
  });
  tube(b, [[0.002, 1.243, -0.3255], [0.004, 1.272, -0.327], [0, 1.297, -0.292]], 0.0072, S.black, { radial: 10, bend: 0.03, step: 0.02 });
  b.at(place(0, 1.2985, -0.284, 0.6), () => box(b, 0.05, 0.008, 0.032, 0.0035, S.black, { seg: 2 }));
  strip(p, 'TREES IN MIRROR ARE CLOSER THAN YOU HOPE', new THREE.Matrix4().multiplyMatrices(MIRROR_FRAME, place(0, h / 2 + 0.0075, -0.0065, -0.85)), 0.0068);

  // ---- air freshener ----
  const freshener = k.part('freshener', place(-0.012, 1.1955, -0.2945, 0, -0.28), (s, q) => {
    tube(s, [[0, 0.004, 0], [0.0004, -0.022, 0], [0, -0.0445, 0]], 0.0007, shade(S.cream, 1), { radial: 4, step: 0.02, caps: false });
    s.at(place(0, -0.0905, 0), () => { const sh = treeShape(1.08); sh.holes.push(round(0.0016, 0, 0.0405)); const st = shade(S.wireGreen, 0.72, { rough: 0.95, layer: 14, dust: 0.3 }); s.at(place(0, 0, -0.0009), () => plate(s, sh, 0.0018, st, { bevel: 0.0003, crease: 0.4 })); });
    for (const f of [1, -1]) q.at(place(0, -0.0985, f * 0.0009, 0, f > 0 ? 0 : PI), () => stick(q, atlas.add(0.03, 0.026, (g, W, H) => { write(g, 'REAL', W / 2, H * 0.06, H * 0.2, { align: 0.5, color: '#e8e2c4', weight: 0.2 }); write(g, 'FOREST', W / 2, H * 0.36, H * 0.24, { align: 0.5, color: '#f3e36b', weight: 0.21 }); write(g, 'SMELL', W / 2, H * 0.7, H * 0.2, { align: 0.5, color: '#e8e2c4', weight: 0.2 }); }, 1.6), S.print));
  });

  // ---- map light on a bendy stalk ----
  tube(b, [[0.636, 0.93, -0.622], [0.61, 0.958, -0.56], [0.565, 0.965, -0.49], [0.533, 0.941, -0.445]], 0.0052, S.black, { radial: 8, bend: 0.05, step: 0.009, radiusAt: (t) => 0.0046 + 0.0007 * sin(t * 120) });
  b.at(place(0.52, 0.928, -0.428, 0.95, -0.5, 0), () => { b.at(place(0, 0, 0, PI / 2), () => lathe(b, [[0, -0.026], [0.008, -0.026], [0.0105, -0.021], [0.0115, -0.004], [0.0185, 0.012], [0.0195, 0.019], [0.018, 0.019], [0.0165, 0.013], [0, 0.009]], (i) => (i < 6 ? S.darkSteel : S.cream), { seg: 22 })); });
  b.at(place(0.64, 0.921, -0.628, 0, 0.6), () => box(b, 0.03, 0.022, 0.022, 0.004, S.black, {}));

  // ---- extinguisher, strapped to the tunnel between the seats ----
  b.at(place(0.012, 0.409, 0.44, PI / 2, 0, 0), () => {
    lathe(b, [[0, -0.15], [0.034, -0.148], [0.0415, -0.14], [0.0425, -0.13], [0.0425, 0.11], [0.0395, 0.13], [0.026, 0.147], [0.0145, 0.153], [0.0145, 0.168], [0, 0.168]], (i) => (i > 7 ? S.brass : S.red), { seg: 22, crease: 0.8 });
    for (const y of [-0.075, 0.062]) lathe(b, [[0.0432, y - 0.011], [0.0446, y - 0.0105], [0.0446, y + 0.0105], [0.0432, y + 0.011]], S.steel, { seg: 28 });
    b.at(place(0, 0.176, 0), () => { box(b, 0.03, 0.018, 0.026, 0.004, S.black, {}); b.at(place(0, 0.016, -0.02, 0.3), () => box(b, 0.017, 0.005, 0.075, 0.002, S.black, {})); b.at(place(0, -0.002, -0.026, 0.12), () => box(b, 0.017, 0.005, 0.07, 0.002, S.steel, {})); });
    tube(b, [[0.012, 0.172, 0.008], [0.042, 0.15, 0.022], [0.046, 0.06, 0.02], [0.044, -0.02, 0.018]], 0.0062, S.rubber, { radial: 8, bend: 0.03, step: 0.02 });
  });
  p.at(place(0.012, 0.409, 0.437, -PI / 2, 0, PI / 2), () => stick(p, atlas.add(0.09, 0.052, (g, W, H) => { g.fillStyle = '#e9e3d2'; g.fillRect(0, 0, W, H); write(g, 'FIRE', W / 2, H * 0.12, H * 0.3, { align: 0.5, color: '#a8281a', weight: 0.22 }); write(g, 'POINT AT FIRE', W / 2, H * 0.52, H * 0.11, { align: 0.5, color: '#2a2622', weight: 0.17 }); write(g, 'NOT AT DRIVER', W / 2, H * 0.72, H * 0.11, { align: 0.5, color: '#2a2622', weight: 0.17 }); age(g, W, H, 1, 4); }), S.printDirty, { ny: 8, lift: 0.0008, bow: (x, y) => Math.sqrt(Math.max(0, 0.0428 ** 2 - y * y)) }));

  // ---- bottle in a bent alloy ring, by the navigator's left knee ----
  b.at(place(0.172, 0.24, -0.3, 0.0, 0, 0.06), () => {
    lathe(b, [[0, -0.075], [0.03, -0.075], [0.0345, -0.07], [0.0352, -0.02], [0.0325, -0.008], [0.0325, 0.004], [0.0352, 0.015], [0.0352, 0.062], [0.031, 0.078], [0.021, 0.086]], shade(S.wireBlue, 1.5, { rough: 0.3, dust: 0.35 }), { seg: 26, crease: 1 });
    lathe(b, [[0.0225, 0.083], [0.0225, 0.102], [0.02, 0.106], [0.009, 0.108], [0.0082, 0.122], [0.0062, 0.126], [0, 0.126]], S.orange, { seg: 22, crease: 0.7 });
    for (const y of [-0.04, 0.036]) lathe(b, [[0.0365, y - 0.008], [0.0382, y - 0.0078], [0.0382, y + 0.0078], [0.0365, y + 0.008]], S.alloy, { seg: 26 });
    b.at(place(-0.04, 0, 0), () => box(b, 0.004, 0.13, 0.03, 0.001, S.alloy, {}));
  });
  strip(p, 'DRIVER JUICE', place(0.17, 0.262, -0.2645, 0, 0.05, 0.06), 0.0098, '#7d1d14');

  // ---- spare wheel, strapped down in the back ----
  b.at(place(0.03, 0.392, 1.27, 0.06, 0.4, 0), () => {
    lathe(b, [[0.18, -0.078], [0.215, -0.084], [0.262, -0.078], [0.284, -0.058], [0.292, -0.03], [0.292, 0.03], [0.284, 0.058], [0.262, 0.078], [0.215, 0.084], [0.18, 0.078]], shade(S.rubber, 1.15, { dust: 0.8 }), { seg: 30, crease: 0.9 });
    for (let i = 0; i < 11; i++) for (const f of [-1, 1]) { const a = ((i + (f > 0 ? 0.5 : 0)) / 11) * PI * 2; b.at(place(cos(a) * 0.292, f * 0.036, sin(a) * 0.292, 0, -a, f * 0.12), () => box(b, 0.02, 0.056, 0.1, 0.004, shade(S.rubber, 1.1, { dust: 0.9 }), { cell: 1, skip: 'x' })); }
    lathe(b, [[0.182, 0.076], [0.186, 0.084], [0.178, 0.088], [0.17, 0.076], [0.158, 0.05], [0.12, 0.03], [0.1, 0.045], [0.06, 0.05], [0.034, 0.046], [0.032, 0.02], [0, 0.018]], (i) => (i > 7 ? S.hollow : S.cream), { seg: 26, crease: 0.8 });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; b.at(place(cos(a) * 0.138, 0.0415, sin(a) * 0.138, 0, -a, -0.5), () => box(b, 0.022, 0.003, 0.036, 0.001, S.hollow, { cell: 1 })); }
  });
  sheet(b, 16, 2, (u, v) => { const x = -0.42 + u * 0.9, e = Math.abs(u * 2 - 1); return [x, 0.31 + 0.176 * (1 - e ** 5), 1.29 + v * 0.038 + 0.05 * u]; }, S.tapeYellow, { flip: true });
  // tool bag and jack against the side
  b.at(place(-0.52, 0.375, 0.82, 0, 0.25), () => { box(b, 0.24, 0.13, 0.15, 0.03, shade(S.cloth, 1.5), { seg: 2, cell: 1 }); tube(b, [[-0.07, 0.05, 0.05], [-0.06, 0.12, 0.02], [0.06, 0.12, 0.02], [0.07, 0.05, 0.05]], 0.0075, S.rubber, { bend: 0.04, radial: 8 }); });
  b.at(place(0.46, 0.35, 0.8, 0, -0.5), () => { box(b, 0.09, 0.09, 0.32, 0.01, shade(S.red, 0.7, { dust: 0.6 }), {}); tube(b, [[0, 0.03, 0.14], [0, 0.12, 0.3]], 0.012, S.steel, { radial: 10 }); });

  // ---- paper: a note on the fascia, pace notes on the floor, a time card under the clip ----
  p.at(place(-0.578, 0.62, -0.4884, 0, 0, 0.05), () => stick(p, atlas.add(0.062, 0.062, drawNote, 1.05), S.print, { ny: 6, bow: (x, y) => 0.0006 + 0.05 * Math.max(0, 0.012 - y) ** 1.4 }));
  p.at(place(0.47, 0.1495, -0.33, -PI / 2, 0, 0.5), () => stick(p, atlas.add(0.13, 0.18, drawNotes, 0.72), S.printDirty, { nx: 5, ny: 6, bow: (x, y) => 0.006 + 0.008 * sin(x * 40 + 1) * sin(y * 28) + 9 * Math.max(0, x + y - 0.08) ** 2 }));
  // crushed can
  b.at(place(0.29, 0.172, -0.51, 0.1, 0.7, 1.45), () => lathe(b, [[0, -0.05], [0.027, -0.05], [0.032, -0.044], [0.0325, -0.02], [0.026, -0.004], [0.031, 0.014], [0.0325, 0.04], [0.027, 0.05], [0.0255, 0.047], [0, 0.047]], (i) => (i < 1 || i > 6 ? S.alloy : shade(S.wireBlue, 1.1, { metal: 0.6, rough: 0.35 })), { seg: 18, crease: 0.5 }));
  // gravel that came in on boots
  for (let i = 0; i < 22; i++) {
    const s = rng.chance(0.5) ? 1 : -1, x = s * rng.range(0.15, 0.62), z = rng.chance(0.7) ? rng.range(-0.58, -0.06) : rng.range(-0.06, 0.55), r = 0.0025 + 0.0055 * rng.next() ** 2;
    b.at(place(x, 0.148 + r * 0.5 + (z < -0.55 ? 0.03 : 0), z, rng.range(0, 3), rng.range(0, 3), 0, r, r * 0.7, r * 1.2), () => solid(b, STONE, shade(S.primer, rng.range(0.9, 1.6), { layer: 0, dust: 0.4 }), { crease: 0.2 }));
  }
  // ---- the third crew member: a moose with a loose neck ----
  const M = [0.052, 0.8815, -0.665], fur = stuff(0x5f3f26, { rough: 0.95, layer: 2, dust: 0.22, fuzz: 1, wear: 0.1 }), horn = stuff(0xb8945c, { rough: 0.7, dust: 0.2 });
  b.at(place(M[0], M[1], M[2], 0, -0.1), () => {
    lathe(b, [[0.0175, 0], [0.0175, 0.002], [0.016, 0.0034], [0, 0.0034]], S.black, { seg: 18 });
    b.at(place(0, 0.0165, -0.002, -0.32), () => ball(b, 0.0125, fur, { seg: 12, rings: 8, sy: 1.15, sz: 1.2 }));
    for (const s of [-1, 1]) { tube(b, [[s * 0.0065, 0.018, 0.0085], [s * 0.0072, 0.0105, 0.0135], [s * 0.0068, 0.0045, 0.0125]], 0.0034, fur, { radial: 7, bend: 0.006, step: 0.02 }); b.at(place(s * 0.0098, 0.0072, 0.0075, 0, s * 0.35), () => ball(b, 0.0052, fur, { seg: 8, rings: 5, sz: 1.7 })); }
    b.at(place(0, 0.0275, 0.002, 0.15), () => torus2(b));                                                                        // scarf
  });
  const mascot = k.part('mascotHead', place(M[0], M[1] + 0.0285, M[2] + 0.0015, 0, -0.1), (s) => {
    s.at(place(0, 0.0095, 0.0015), () => { ball(s, 0.0092, fur, { seg: 12, rings: 8 }); s.at(place(0, -0.0022, 0.0102, 0.35), () => ball(s, 0.0068, shade(fur, 1.25), { seg: 12, rings: 7, sz: 1.35, sy: 0.92 }));
      for (const f of [-1, 1]) {
        s.at(place(f * 0.0044, 0.0032, 0.0078), () => { ball(s, 0.0021, S.cream, { seg: 8, rings: 5 }); s.at(place(f * 0.0002, 0, 0.0014), () => ball(s, 0.0012, S.black, { seg: 6, rings: 4 })); });
        s.at(place(f * 0.0024, -0.002, 0.0188), () => ball(s, 0.0011, S.hollow, { seg: 6, rings: 4 }));
        s.at(place(f * 0.0108, 0.0052, -0.0012, 0, 0, f * -1.1), () => ball(s, 0.0042, fur, { seg: 7, rings: 5, sx: 0.55, sz: 0.4 }));
        s.at(place(f * 0.0058, 0.0066, -0.0012, 0.12, f * -0.2, 0, f, 1, 1), () => { const a = new THREE.Shape(); [[0, 0], [0.0052, 0.0034], [0.0098, 0.0032], [0.0142, 0.0058], [0.0182, 0.0052], [0.0176, 0.0102], [0.0214, 0.0134], [0.0168, 0.0142], [0.0152, 0.0192], [0.0118, 0.0142], [0.0078, 0.0172], [0.0072, 0.0108], [0.0026, 0.0072]].forEach(([x, y], i) => (i ? a.lineTo(x, y) : a.moveTo(x, y))); a.closePath(); s.at(place(0, 0, -0.0009), () => plate(s, a, 0.0018, horn, { bevel: 0.0004, crease: 0.4 })); });
      } });
  });
  return { freshener, mascot };
}
const STONE = new THREE.IcosahedronGeometry(1, 0);
/** @param {import('./kit.js').Batch} b */
function torus2(b) { b.at(place(0, 0, 0, PI / 2), () => torus(b, 0.0062, 0.0028, S.beltRed, { segU: 14, segV: 6 })); }
