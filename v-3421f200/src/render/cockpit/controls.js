// Things the driver holds or stamps on.
import * as THREE from '../../../vendor/three.module.js';
import { CABIN } from '../../core/layout.js';
import { S } from './palette.js';
import { box, tube, lathe, sheet, plate, round, screw, torus, place, shade } from './kit.js';
import { stick } from './atlas.js';
import { dymo, dymoLength, write } from './lettering.js';

const { PI } = Math, TAU = PI * 2;
const W = CABIN.wheelCentre;
/** Wheel frame: origin at the middle of the rim, +Z along the column toward the driver. */
export const WHEEL_FRAME = place(W.x, W.y, W.z, -CABIN.wheelTilt);

const tape = (k, text, h, color, seed = 1) => k.atlas.add(dymoLength(text, h), h, (g, w, q) => dymo(g, text, w, q, color, seed), 1.3);

/** @param {import('./build.js').Kit} k */
export function buildControls(k) {
  const { solid: b, print: p } = k;

  // ================================================================ steering wheel
  const R = CABIN.wheelRadius, HUB = -0.034;
  const wheel = k.part('steeringWheel', WHEEL_FRAME, (s, q) => {
    // rim: thicker where thumbs sit, a flat worn into the top left
    const bulge = (a) => 0.0142 + 0.0021 * (Math.exp(-(((a - 0.62) / 0.2) ** 2)) + Math.exp(-(((a - 2.52) / 0.2) ** 2)));
    torus(s, R, 0.0142, S.grip, { segU: 72, segV: 12, radiusAt: (a) => bulge(a) * (1 + 0.01 * Math.sin(a * 23)) });
    // yellow marker at the top, tape repair lower left
    const wrapOn = (a0, a1, st, lift, n = 8) => sheet(s, n, 12, (u, v) => { const a = a0 + (a1 - a0) * u, t = v * TAU, r = bulge(a) + lift, d = R + Math.cos(t) * r; return [Math.cos(a) * d, Math.sin(a) * d, Math.sin(t) * r]; }, st);
    wrapOn(PI / 2 - 0.075, PI / 2 + 0.075, S.tapeYellow, 0.0008);
    wrapOn(3.62, 4.12, S.tapeSilver, 0.0009, 12); wrapOn(3.98, 4.2, S.tapeSilver, 0.0017, 6);
    // stitching round the inside of the rim
    const st = shade(S.cream, 0.7, { dust: 0.1 });
    for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU; if (a > 3.6 && a < 4.22) continue; const r = R - bulge(a) * 0.93; s.at(place(Math.cos(a) * r, Math.sin(a) * r, 0.0052, 0, 0, a + 0.5), () => box(s, 0.0011, 0.0056, 0.0011, 0, st, { cell: 1, skip: 'zyY' })); }
    // three slotted alloy spokes, dished
    for (const a of [0, PI, PI * 1.5]) s.at(place(0, 0, 0, 0, 0, a), () => {
      const L = R - 0.012 - 0.034, dip = Math.atan2(-HUB - 0.001, L);
      s.at(place(0.034, 0, HUB, 0, -dip, 0), () => {
        const len = L / Math.cos(dip), sh = new THREE.Shape(); sh.moveTo(-0.004, -0.0215); sh.quadraticCurveTo(len * 0.4, -0.0125, len, -0.0165); sh.lineTo(len, 0.0165); sh.quadraticCurveTo(len * 0.4, 0.0125, -0.004, 0.0215); sh.closePath();
        [[0.036, 0.0078], [0.062, 0.0066], [0.086, 0.0056]].forEach(([x, r]) => sh.holes.push(round(r, x, 0)));
        s.at(place(0, 0, -0.0022), () => plate(s, sh, 0.0042, S.alloy, { curve: 5, bevel: 0.0008 }));
      });
      s.at(place(R - 0.0135, 0, 0.0006, 0, 0, 0), () => box(s, 0.014, 0.036, 0.0145, 0.004, S.grip, { cell: 1 }));
    });
    // boss, bolts, horn push
    s.at(place(0, 0, 0, PI / 2), () => {
      lathe(s, [[0.0375, HUB - 0.052], [0.043, HUB - 0.03], [0.0445, HUB - 0.006], [0.0445, HUB + 0.002], [0.0425, HUB + 0.004], [0.0285, HUB + 0.004]], S.black, { seg: 40 });
      lathe(s, [[0.0288, HUB + 0.004], [0.0288, HUB + 0.0105], [0.0268, HUB + 0.0135], [0.0225, HUB + 0.0148]], S.chrome, { seg: 36 });
      lathe(s, [[0.0224, HUB + 0.0125], [0.0222, HUB + 0.0145], [0.015, HUB + 0.017], [0, HUB + 0.0182]], S.black, { seg: 30, crease: 1 });
    });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.52; s.at(place(Math.cos(a) * 0.0362, Math.sin(a) * 0.0362, HUB + 0.0042), () => screw(s, 0.0031, i === 4 ? S.brass : S.steel, { hex: true })); }
    q.at(place(0, 0, HUB + 0.0128), () => stick(q, k.atlas.add(0.041, 0.041, (g, w, h) => {
      g.fillStyle = '#b3301e'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.49, 0, 7); g.fill(); g.strokeStyle = '#efe6c9'; g.lineWidth = w * 0.025; g.beginPath(); g.arc(w / 2, h / 2, w * 0.42, 0, 7); g.stroke();
      write(g, '<', w * 0.43, h * 0.28, h * 0.3, { align: 0.5, color: '#efe6c9', weight: 0.24 }); write(g, '?', w * 0.76, h * 0.33, h * 0.2, { align: 0.5, color: '#efe6c9', weight: 0.24 }); write(g, 'HORN', w * 0.5, h * 0.67, h * 0.09, { align: 0.5, color: '#efe6c9', weight: 0.2 });
    }, 1.6), S.print, { nx: 10, ny: 10, bow: (x, y) => 0.0057 * (1 - (x * x + y * y) / 0.00044) }));
  });

  // ================================================================ column and stalks (do not turn)
  b.at(WHEEL_FRAME, () => {
    b.at(place(0, 0, -0.105, PI / 2), () => lathe(b, [[0.025, -0.3], [0.026, -0.12], [0.036, -0.1], [0.04, -0.06], [0.0405, -0.005], [0.039, 0.012], [0.034, 0.018]], S.trim, { seg: 26, crease: 0.8 }));
    b.at(place(0, -0.026, -0.155), () => box(b, 0.076, 0.052, 0.112, 0.012, S.trim, { seg: 2, cell: 1 }));
    b.at(place(0, 0.004, -0.1602), () => box(b, 0.0835, 0.0016, 0.1, 0, S.hollow, { cell: 1 }));                       // split line of the cowl
    // indicators on the left
    b.at(place(-0.036, 0.008, -0.118, 0.05, 0, 0.06), () => { tube(b, [[0, 0, 0], [-0.055, 0.0, 0.006], [-0.105, 0.004, 0.02], [-0.148, 0.007, 0.028]], 0.0052, S.black, { radial: 10, bend: 0.06, step: 0.015, radiusAt: (t) => 0.0046 + 0.0032 * t * t }); });
    // the wiper stalk on the right snapped off long ago
    b.at(place(0.036, 0.006, -0.12, 0.05, 0, -0.05), () => { tube(b, [[0, 0, 0], [0.042, 0, 0.004]], 0.0055, S.black, { radial: 10, step: 0.01 }); tube(b, [[0.016, 0, 0.0014], [0.04, 0, 0.0038]], 0.0074, S.tapeSilver, { radial: 12, step: 0.008, radiusAt: (t) => 0.0071 + 0.0006 * Math.sin(t * 20) }); b.at(place(0.0425, 0.001, 0.004, 0, 0, 0.5), () => lathe(b, [[0.0042, 0], [0.0026, 0.004], [0, 0.0072]], S.darkSteel, { seg: 5, crease: 0.1 })); });
    // ignition with a fob
    b.at(place(0.041, -0.03, -0.142, 0, PI / 2), () => { b.at(place(0, 0, 0, PI / 2), () => lathe(b, [[0.0125, -0.004], [0.0125, 0.006], [0.0105, 0.008], [0, 0.008]], S.steel, { seg: 20 })); b.at(place(0, 0, 0.019, 0, 0, 0.4), () => box(b, 0.0225, 0.0032, 0.021, 0.0012, S.black, {})); });
    tube(b, [[0.062, -0.036, -0.14], [0.067, -0.056, -0.138], [0.0655, -0.074, -0.137]], 0.0009, S.steel, { radial: 5, bend: 0.02, step: 0.006 });
    b.at(place(0.0655, -0.0925, -0.137, 0.1, 0.5, 0.14), () => box(b, 0.024, 0.037, 0.0032, 0.0012, S.orange, {}));
  });
  p.at(WHEEL_FRAME, () => {
    p.at(place(0, 0.0408, -0.147, -PI / 2, 0, 0), () => stick(p, tape(k, 'WIPERS MOVED >', 0.0088, '#8d1f14'), S.printTape, { ny: 4, bow: (x, y) => -y * y * 12 }));
    p.at(place(0.0655, -0.0925, -0.1353, 0.1, 0.5, 0.14), () => stick(p, k.atlas.add(0.02, 0.031, (g, w, h) => { write(g, 'NOT', w / 2, h * 0.16, h * 0.15, { align: 0.5, color: '#1c130c', weight: 0.2 }); write(g, 'YOUR', w / 2, h * 0.42, h * 0.15, { align: 0.5, color: '#1c130c', weight: 0.2 }); write(g, 'CAR', w / 2, h * 0.68, h * 0.15, { align: 0.5, color: '#1c130c', weight: 0.2 }); }, 1.4), S.print));
  });

  // ================================================================ pedals: hang from a cross tube, swing at the top
  tube(b, [[-0.6, 0.44, -0.745], [-0.14, 0.44, -0.745]], 0.011, S.darkSteel, { radial: 10 });
  const pedal = (name, x, w, h, y0) => k.part(name, place(x, 0.44, -0.745), (s) => {
    tube(s, [[0, 0, 0], [0, -0.1, -0.006], [0, y0 - 0.44, 0.062]], 0.0072, S.darkSteel, { radial: 7, bend: 0.06, step: 0.09 });
    s.at(place(0, y0 - 0.44, 0.066, -0.42), () => {
      box(s, w, h, 0.0048, 0.001, S.alloy, { cell: 1 });
      for (const i of [-1, 0, 1]) for (const j of h > 0.08 ? [-1.5, -0.5, 0.5, 1.5] : [-0.75, 0.75]) s.at(place((i * w) / 3.6, j * h * (h > 0.08 ? 0.23 : 0.3), 0.0025, PI / 2), () => lathe(s, [[0.005, 0], [0, 0.0001]], S.hollow, { seg: 8 }));
    });
  });
  const pedals = { clutch: pedal('clutch', -0.47, 0.058, 0.064, 0.262), brake: pedal('brake', -0.365, 0.07, 0.066, 0.262), throttle: pedal('throttle', -0.262, 0.05, 0.118, 0.235) };
  // footrest
  b.at(place(-0.605, 0.225, -0.655, -0.62), () => { box(b, 0.085, 0.2, 0.004, 0.001, S.tread, { cell: 0.06 }); });

  // ================================================================ gear lever
  const GB = [0.0, CABIN.tunnelTopY + 0.012, -0.3];
  b.at(place(GB[0], GB[1] - 0.012, GB[2]), () => { box(b, 0.12, 0.012, 0.15, 0.004, S.black, {}); for (const [x, z] of [[-0.05, -0.064], [0.05, -0.064], [-0.05, 0.064], [0.05, 0.064]]) b.at(place(x, 0.006, z, -PI / 2), () => screw(b, 0.0034, S.steel)); });
  const lever = k.part('gearLever', place(GB[0], GB[1], GB[2]), (s, q) => {
    s.at(place(0, 0, 0, 0.05), () => lathe(s, [[0.047, 0.002], [0.044, 0.012], [0.038, 0.015], [0.0395, 0.022], [0.032, 0.027], [0.0332, 0.034], [0.026, 0.039], [0.0268, 0.046], [0.019, 0.052], [0.0185, 0.06], [0.011, 0.066], [0.0095, 0.078], [0.0065, 0.08]], S.rubber, { seg: 26, crease: 1.1 }));
    tube(s, [[0, 0.05, 0], [-0.002, 0.13, 0.004], [-0.012, 0.215, 0.034]], 0.0056, S.steel, { radial: 10, bend: 0.1, step: 0.02 });
    tube(s, [[-0.003, 0.142, 0.007], [-0.0072, 0.178, 0.0205]], 0.0072, S.tapeBlack, { radial: 10, step: 0.01, radiusAt: (t) => 0.0069 + 0.0004 * Math.sin(t * 40) });
    s.at(place(-0.0128, 0.229, 0.0385, 0.33), () => { lathe(s, [[0.0085, -0.019], [0.0135, -0.0165], [0.0215, -0.006], [0.0232, 0.004], [0.0205, 0.0135], [0.0125, 0.0195], [0, 0.0212]], S.cream, { seg: 26, crease: 1.2 }); });
    q.at(place(-0.0128, 0.229, 0.0385, 0.33 - PI / 2), () => stick(q, k.atlas.add(0.026, 0.026, (g, w, h) => {
      g.strokeStyle = '#26211c'; g.lineWidth = w * 0.035; g.lineCap = 'round'; for (const x of [0.28, 0.5, 0.72]) { g.beginPath(); g.moveTo(w * x, h * 0.3); g.lineTo(w * x, h * 0.7); g.stroke(); } g.beginPath(); g.moveTo(w * 0.28, h * 0.5); g.lineTo(w * 0.72, h * 0.5); g.stroke();
      [['1', 0.28, 0.12], ['3', 0.5, 0.1], ['5', 0.72, 0.12], ['2', 0.28, 0.77], ['4', 0.5, 0.79], ['R', 0.72, 0.77]].forEach(([t, x, y]) => write(g, String(t), w * Number(x), h * Number(y), h * 0.12, { align: 0.5, color: t === 'R' ? '#a3261a' : '#26211c', weight: 0.18 }));
    }, 2), S.print, { nx: 6, ny: 6, lift: 0.0006, bow: (x, y) => 0.0212 - (x * x + y * y) * 21 }));
  });

  // ================================================================ handbrake
  const H = CABIN.handbrake, HP = [H.x, 0.384, 0.236];
  b.at(place(HP[0], CABIN.tunnelTopY + 0.004, HP[2] - 0.01), () => { box(b, 0.074, 0.008, 0.13, 0.002, S.darkSteel, {}); for (const x of [-0.02, 0.02]) b.at(place(x, 0.024, 0.012), () => box(b, 0.004, 0.05, 0.06, 0.0015, S.darkSteel, {})); });
  const handbrake = k.part('handbrake', place(HP[0], HP[1], HP[2]), (s, q) => {
    const dy = H.y - HP[1], dz = H.z - HP[2], l = Math.hypot(dy, dz), up = Math.atan2(dy, -dz);
    s.at(place(0, 0, 0, up), () => {                                   // local -Z now runs up the lever
      s.at(place(0, 0, -0.07), () => box(s, 0.012, 0.022, 0.18, 0.003, S.darkSteel, { cell: 0.05 }));
      tube(s, [[0, 0, -0.14], [0, 0, -(l + 0.062)]], 0.0105, S.alloy, { radial: 14, step: 0.03 });
      tube(s, [[0, 0, -(l - 0.062)], [0, 0, -(l + 0.055)]], 0.0165, S.rubber, { radial: 12, step: 0.0056, radiusAt: (t) => 0.0158 + 0.0011 * Math.sin(t * 62) * (t > 0.04 && t < 0.96 ? 1 : 0) });
      s.at(place(0, 0, -(l + 0.062), -PI / 2), () => lathe(s, [[0.0062, 0], [0.0062, 0.008], [0.0045, 0.011], [0, 0.0116]], S.red, { seg: 14 }));
      s.at(place(0, 0, 0, 0, PI / 2), () => screw(s, 0.008, S.steel, { hex: true }));
    });
    q.at(place(0, 0, 0, up), () => q.at(place(0.0064, 0, -0.085, 0, PI / 2, 0), () => stick(q, tape(k, 'EMERGENCY LEFT', 0.0105, '#1d3566'), S.printTape)));
  });
  tube(b, [[H.x + 0.012, 0.392, 0.2], [0.03, 0.385, 0.12], [0.045, 0.372, -0.05], [0.035, 0.37, -0.2]], 0.0036, S.black, { radial: 7, bend: 0.08, step: 0.03 });   // brake hose

  return { wheel, pedals, lever, handbrake };
}

/** Where the stick goes for each gear: [sideways, fore-aft] tilt in radians. */
export const GATES = { '-1': [-0.15, 0.15], 0: [0, 0], 1: [0.15, -0.15], 2: [0.15, 0.15], 3: [0, -0.16], 4: [0, 0.16], 5: [-0.15, -0.15] };
