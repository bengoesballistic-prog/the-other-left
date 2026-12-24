// Both doors. The driver's never opens; the navigator's is its own moving part, hung on CABIN.doorHinge.
import { CABIN } from '../../core/layout.js';
import { S } from './palette.js';
import { box, tube, lathe, sheet, sweep, plate, rrect, hole, screw, ball, place, shade } from './kit.js';
import { stick } from './atlas.js';
import { dymo, dymoLength, write } from './lettering.js';
import { drawWarning, drawRoundel } from './prints.js';
import { doorEdge, railPoint } from './shell.js';

const { PI, sin, max, min } = Math;
const smooth = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const WAIST = 0.915, FRONT = -0.607, REAR = 0.472;

/** Outer skin: sideways position at height y and distance z. */
const skin = (y, z) => 0.803 + 0.012 * sin(smooth(0.3, 0.92, y) * PI) - 0.03 * smooth(0.84, 0.93, y) + 0.006 * smooth(0.72, 0.735, y) * smooth(0.75, 0.737, y) - 0.004 * smooth(0.2, 0.5, Math.abs(z));

/**
 * One door in closed position on the passenger's side (the driver's is mirrored by the caller).
 * @param {import('./kit.js').Batch} b @param {import('./kit.js').Batch} glass
 */
function doorBody(b, glass, passenger) {
  const CARD = 0.7225;
  // outer skin and lower return
  sheet(b, 10, 12, (u, v) => { const z = FRONT - 0.006 + u * (REAR - FRONT + 0.012), y = 0.288 + v * (WAIST - 0.288); return [skin(y, z), y, z]; }, S.body, { flip: true });
  // edges: front, rear, bottom
  sheet(b, 4, 10, (u, v) => { const y = 0.288 + v * (WAIST - 0.288); return [CARD + u * (skin(y, FRONT) - CARD), y, FRONT - 0.006 * u]; }, S.body, { flip: true });
  sheet(b, 4, 10, (u, v) => { const y = 0.288 + v * (WAIST - 0.288); return [CARD + u * (skin(y, REAR) - CARD), y, REAR + 0.006 * u]; }, S.body, { flip: false });
  sheet(b, 4, 12, (u, v) => { const z = FRONT + v * (REAR - FRONT); return [CARD + u * (skin(0.288, z) - CARD), 0.288, z]; }, S.bodyInner);
  // inner pressing with the pull pocket cut out of it
  const hz = CABIN.doorHinge.z + CABIN.doorHandle.x, hy = CABIN.doorHandle.y;
  const panel = rrect(REAR - FRONT, WAIST - 0.288 - 0.012, 0.02, (REAR + FRONT) / 2, (WAIST + 0.288 - 0.012) / 2);
  if (passenger) panel.holes.push(hole(0.235, 0.118, 0.03, hz, hy));
  b.at(place(CARD + 0.004, 0, 0, 0, -PI / 2), () => plate(b, panel, 0.004, S.body, { curve: 5 }));
  // waist: rolled top with a scraper seal, and the slot the glass drops into
  sweep(b, [[-0.045, -0.028], [-0.048, -0.008], [-0.04, 0.002], [-0.02, 0.006], [0.012, 0.004], [0.03, -0.004], [0.034, -0.02]], [[0.7555, WAIST, FRONT - 0.002], [0.7555, WAIST, REAR + 0.002]], S.body, { step: 0.09, crease: 1.2 });
  sweep(b, [[-0.021, 0.004], [-0.0195, 0.013], [-0.0145, 0.0125], [-0.013, 0.004]], [[0.7555, WAIST, FRONT + 0.03], [0.7555, WAIST, REAR - 0.02]], S.rubber, { step: 0.12, crease: 1.3 });
  // window frame: follows the pillar, runs back under the roof rail, down the centre post
  const fr = [[0.746, 0.905, FRONT + 0.012]];
  for (let i = 1; i <= 9; i++) { const d = doorEdge(1, i / 9); fr.push([d[0] + 0.0085, d[1] - 0.012, d[2] + 0.019]); }
  for (let i = 1; i <= 5; i++) { const r = railPoint(1, -0.14 + (i / 5) * 0.585); fr.push([r[0] + 0.0085, r[1] - 0.012, r[2]]); }
  fr.push([0.746, 0.905, REAR - 0.022]);
  const outward = () => [0.94, 0.34, 0];
  sweep(b, [[-0.013, -0.012], [-0.013, 0.009], [-0.009, 0.013], [0.009, 0.013], [0.013, 0.009], [0.013, -0.012]], fr, S.body, { bend: 0.03, step: 0.2, upAt: outward, crease: 0.9, loop: true });
  sweep(b, [[-0.0085, -0.014], [-0.0085, -0.0095], [0.0085, -0.0095], [0.0085, -0.014]], fr.map((q) => [q[0] - 0.003, q[1] - 0.0145 * smooth(1.2, 1.28, q[1]), q[2] + (q[2] > 0.3 ? -0.0145 : 0.0145 * smooth(1.29, 1.2, q[1]))]), S.rubber, { bend: 0.03, step: 0.2, upAt: outward, inside: true });
  // drop glass with a sliding panel let into it
  const g0 = (y, z) => [0.7525 - 0.372 * (y - WAIST), y, z];
  const edgeZ = (y) => { const t = max(0, min(1, (y - 0.915) / 0.39)); return -0.612 + 0.447 * t ** 1.25 + 0.02; };
  sheet(glass, 9, 7, (u, v) => { const y = 0.915 + v * 0.378, z0 = edgeZ(y), z1 = REAR - 0.025; return g0(y, z0 + u * (z1 - z0)); }, (u, v) => ({ ...S.black, dust: 0.62 * smooth(0.22, 0, v) + 0.35 * smooth(0.08, 0, u) + 0.35 * smooth(0.93, 1, u) + 0.2 * smooth(0.9, 1, v) }), { flip: false });
  // --- fittings ---
  // hand-cut trim panel, screwed on
  const card = rrect(0.86, 0.372, 0.022, 0.0, 0.0); // centred at z -0.09, y 0.63
  const cz = -0.075, cy = 0.632;
  if (passenger) card.holes.push(hole(0.215, 0.1, 0.026, hz - cz, hy - cy));
  b.at(place(CARD - 0.0002, cy, cz, 0, -PI / 2), () => {
    plate(b, card, 0.0034, S.alloy, { curve: 4, bevel: 0.0008 });
    for (const [x, y] of [[-0.41, 0.166], [-0.14, 0.168], [0.14, 0.168], [0.41, 0.166], [-0.41, -0.166], [0.41, -0.166], [-0.412, 0], [0.412, 0]]) b.at(place(x, y, 0.0034), () => screw(b, 0.0042, S.steel, { washer: 0.0068 }));
    // window winder
    b.at(place(-0.255, 0.028, 0.0034), () => {
      b.at(place(0, 0, 0, PI / 2), () => lathe(b, [[0.026, 0], [0.025, 0.004], [0.014, 0.007], [0.0105, 0.02], [0.0085, 0.022], [0, 0.0225]], S.chrome, { seg: 18 }));
      b.at(place(0, 0, 0.0165, 0, 0, passenger ? -0.9 : 2.2), () => { b.at(place(0.042, 0, 0.002, 0, -0.07), () => box(b, 0.092, 0.0135, 0.0058, 0.0024, S.chrome, { cell: 1 })); b.at(place(0.087, 0, 0.006, PI / 2), () => lathe(b, [[0.0072, 0], [0.0092, 0.004], [0.0112, 0.018], [0.0098, 0.027], [0.0055, 0.0305], [0, 0.031]], S.black, { seg: 12, crease: 1 })); });
    });
    // map pocket: bent sheet with a rolled edge
    b.at(place(0.03, -0.128, 0.0034), () => {
      const ends = (u) => { const c = -Math.cos(u * PI); return [c, Math.sqrt(1 - Math.abs(c) ** 12)]; };         // squared-off ends, points bunched where it curves
      sheet(b, 14, 4, (u, v) => { const [c, e] = ends(u); return [c * 0.31, -0.052 + v * 0.1, (0.012 + 0.044 * v ** 0.75) * e]; }, S.vinyl, {});
      sheet(b, 14, 3, (u, v) => { const [c, e] = ends(u); return [c * 0.304, -0.046 + v * 0.092, (0.007 + 0.043 * v ** 0.75) * e]; }, S.hollow, { flip: true });
      tube(b, [[-0.308, 0.047, 0.004], [-0.296, 0.047, 0.053], [0.296, 0.047, 0.053], [0.308, 0.047, 0.004]], 0.0036, S.vinyl, { radial: 6, bend: 0.02, step: 0.3 });
      // junk in the pocket
      b.at(place(-0.16, 0.052, 0.026, 0.12, 0, 0.07), () => box(b, 0.15, 0.1, 0.003, 0.0006, S.paper, { cell: 1 }));
      b.at(place(-0.13, 0.045, 0.031, 0.18, 0, -0.05), () => box(b, 0.13, 0.095, 0.006, 0.001, S.tapeYellow, { cell: 1 }));
      b.at(place(0.2, 0.066, 0.027, 0.1, 0, -0.35), () => { box(b, 0.009, 0.115, 0.004, 0.0015, S.chrome, { cell: 1 }); b.at(place(0, 0.052, 0), () => { for (const q of [-1, 1]) b.at(place(q * 0.0095, 0.008, 0, 0, 0, q * 0.12), () => box(b, 0.0075, 0.03, 0.006, 0.0018, S.chrome, { cell: 1 })); box(b, 0.026, 0.012, 0.006, 0.002, S.chrome, { cell: 1 }); }); });
      if (!passenger) b.at(place(0.03, 0.05, 0.024, 0.2, 0.2, 0.3), () => ball(b, 0.031, shade(S.beltRed, 0.8), { seg: 12, rings: 7, sy: 0.7, sz: 0.6 }));             // an old rag
    });
  });
  // release lever
  b.at(place(CARD - 0.0036, 0.772, -0.33, 0, -PI / 2), () => { b.at(place(0, 0, 0.0), () => box(b, 0.082, 0.034, 0.005, 0.0024, S.black, { cell: 1 })); b.at(place(0.008, 0, 0.0085, 0, 0.16), () => box(b, 0.056, 0.0135, 0.0045, 0.002, S.chrome, { cell: 1 })); });
  return { hz, hy, CARD, cz, cy };
}

/** @param {import('./build.js').Kit} k */
export function buildDoors(k) {
  const { solid: b, print: p, atlas } = k;
  const strip = (q, text, m, o = {}) => q.at(m, () => stick(q, atlas.add(dymoLength(text, o.h || 0.0095), o.h || 0.0095, (g, W, H) => dymo(g, text, W, H, o.tape || '#1c1c1e', text.length), 1.2), S.printTape));

  // ---- driver's door, part of the fixed car ----
  b.at(place(0, 0, 0, 0, 0, 0, -1, 1, 1), () => k.glass.at(place(0, 0, 0, 0, 0, 0, -1, 1, 1), () => {
    const d = doorBody(b, k.glass, false);
    // plain webbing pull and an elbow pad
    sheet(b, 14, 2, (u, v) => { const z = d.hz - 0.13 + u * 0.24, bow = sin(u * PI) ** 0.6 * 0.034; return [d.CARD - 0.0045 - bow, d.hy + 0.023 + v * 0.026, z]; }, S.beltRed, { uvAt: (u, v) => [v * 0.05, u * 0.3] });
    for (const q of [-0.13, 0.11]) b.at(place(d.CARD - 0.0048, d.hy + 0.036, d.hz + q, 0, -PI / 2), () => screw(b, 0.006, S.steel, { washer: 0.0125, hex: true }));
  }));
  p.at(place(-0.7175, 0.756, -0.13, 0, PI / 2), () => stick(p, atlas.add(0.1, 0.1, drawRoundel, 0.9), S.printDirty));
  strip(p, 'THIS ONE STAYS SHUT', place(-0.7177, 0.69, -0.31, 0, PI / 2, 0.02), { h: 0.0105 });

  // ---- navigator's door ----
  const H = CABIN.doorHinge, out = { value: 0 };
  const door = k.part('passengerDoor', place(H.x, H.y, H.z), (s, q, g, m) => {
    const back = place(-H.x, -H.y, -H.z);
    s.at(back, () => g.at(back, () => q.at(back, () => {
      const d = doorBody(s, g, true);
      // pull pocket behind the grip
      sheet(s, 6, 4, (u, v) => [0.79, d.hy - 0.06 + v * 0.12, d.hz - 0.12 + u * 0.24], S.hollow);
      for (const f of [-1, 1]) sheet(s, 5, 3, (u, v) => [0.724 + v * 0.066, d.hy + f * 0.056, d.hz - 0.12 + u * 0.24], S.bodyInner, { flip: f > 0 });
      for (const f of [-1, 1]) sheet(s, 3, 3, (u, v) => [0.724 + v * 0.066, d.hy - 0.056 + u * 0.112, d.hz + f * 0.116], S.bodyInner, { flip: f < 0 });
      // THE handle: fat, red, taped, bolted across the pocket
      const hx = H.x - CABIN.doorHandle.z - 0.006;
      tube(s, [[hx + 0.016, d.hy, d.hz - 0.128], [hx - 0.004, d.hy, d.hz - 0.1], [hx - 0.004, d.hy, d.hz + 0.1], [hx + 0.016, d.hy, d.hz + 0.128]], 0.0135, S.red, { radial: 14, bend: 0.03, step: 0.05, radiusAt: (t) => 0.0125 + (t > 0.18 && t < 0.82 ? 0.003 : 0) });
      for (const f of [-1, 1]) { tube(s, [[hx - 0.0035, d.hy, d.hz + f * 0.079 - 0.012], [hx - 0.0035, d.hy, d.hz + f * 0.079 + 0.012]], 0.0163, S.tapeYellow, { radial: 14, step: 0.1 }); s.at(place(0.7195, d.hy, d.hz + f * 0.1285, 0, -PI / 2), () => { const sh = rrect(0.03, 0.052, 0.008); plate(s, sh, 0.004, S.steel, {}); for (const y of [-0.017, 0.017]) s.at(place(0, y, 0.004), () => screw(s, 0.0044, S.steel, { hex: true })); }); }
      q.at(place(0.7187, d.hy + 0.082, d.hz - 0.01, 0, -PI / 2, 0.02), () => stick(q, atlas.add(0.2, 0.036, drawWarning(['HOLD ME IN LEFTS'], '#d8a51e'), 1), S.printDirty));
      q.at(place(0.7187, 0.765, -0.075, 0, -PI / 2, -0.03), () => stick(q, atlas.add(0.115, 0.05, drawWarning(['THIS IS A DOOR', 'NOT AN EXIT'], '#b8301e', '#f0e8d0'), 1), S.printDirty));
      // the score so far, in paint pen
      q.at(place(0.7187, 0.706, -0.345, 0, -PI / 2, 0.03), () => stick(q, atlas.add(0.2, 0.1, (c, W, h) => {
        const ink = 'rgba(232,226,208,.86)'; write(c, 'TREES', W * 0.03, h * 0.06, h * 0.2, { color: ink, messy: 1, weight: 0.13, seed: 4 });
        c.strokeStyle = ink; c.lineCap = 'round'; c.lineWidth = h * 0.026; let x = W * 0.05, y = h * 0.4;
        for (let i = 0; i < 6; i++) { const n = i === 5 ? 3 : 4; for (let j = 0; j < n; j++) { c.beginPath(); c.moveTo(x + j * W * 0.034 + (j % 2) * 2, y + (j % 3) * 2); c.lineTo(x + j * W * 0.034 - 2 + (i % 2) * 3, y + h * 0.2); c.stroke(); } if (n === 4) { c.beginPath(); c.moveTo(x - W * 0.018, y + h * 0.17); c.lineTo(x + W * 0.128, y + h * 0.03); c.stroke(); } x += W * 0.185; if (i === 4) { x = W * 0.05; y += h * 0.3; } }
        write(c, 'US  1', W * 0.5, h * 0.72, h * 0.18, { color: 'rgba(214,92,62,.9)', messy: 1, weight: 0.14, seed: 7 });
      }, 0.8), { ...S.printDirty, wear: 0.2 }));
      strip(q, 'SLAM IT', place(0.7185, 0.8, -0.33, 0, -PI / 2, -0.02), { h: 0.011 });
      // latch on the rear edge
      s.at(place(0.766, 0.64, REAR + 0.0055), () => { box(s, 0.04, 0.09, 0.004, 0.0015, S.steel); s.at(place(0, 0, 0.003), () => box(s, 0.016, 0.022, 0.006, 0.002, S.darkSteel)); for (const y of [-0.034, 0.034]) s.at(place(0, y, 0.002), () => screw(s, 0.0044, S.steel)); });
      // number on the outside, back to front from in here but right way round for the mirror
      q.at(place(0.8172, 0.6, -0.06, 0, PI / 2), () => stick(q, atlas.add(0.36, 0.36, (c, W, h) => { c.fillStyle = '#e2dac2'; c.beginPath(); c.arc(W / 2, h / 2, W * 0.49, 0, 7); c.fill(); write(c, '02', W / 2, h * 0.3, h * 0.4, { align: 0.5, color: '#1a1917', weight: 0.24 }); }, 0.3), S.printDirty, { lift: 0.0025 }));
      // door mirror, cracked and taped
      mirror(s, m, 1);
    })));
  }, { daylight: out });
  // check strap: joins the door to the post
  mirror(b, k.mirrors, -1);
  return { door, daylight: out };
}

/** Door mirror on side f. Fixed for the driver, moves with the door for the navigator. */
function mirror(b, faces, f) {
  const { x, y, z } = CABIN.doorMirror;
  // everything from here on is measured from the top of the door, below the foot of the arm
  b.at(place(f * 0.8, 0.955, z), () => {
    tube(b, [[f * -0.03, -0.034, -0.026], [f * 0.03, -0.022, -0.024], [f * (x - 0.833), y - 0.979, -0.016]], 0.0115, S.black, { radial: 8, bend: 0.03, step: 0.1 });
    b.at(place(f * (x - 0.8), y - 0.955, 0.0, -0.02, f * 0.28 * -1), () => {
      // shell: a rounded box with its face hollowed
      box(b, 0.168, 0.106, 0.062, 0.024, S.black, { seg: 2, cell: 1, skip: 'Z' });
      sweep(b, [[-0.004, -0.004], [-0.0035, 0.003], [0.0035, 0.0045], [0.007, 0]], [[-0.078, -0.046, 0.03], [0.078, -0.046, 0.03], [0.078, 0.046, 0.03], [-0.078, 0.046, 0.03]], S.black, { closed: true, bend: 0.02, up: [0, 0, 1], step: 0.3, crease: 1.2 });
      b.at(place(0, 0, 0.0275), () => { faces.push({ matrix: b.m.clone(), w: 0.154, h: 0.092, side: f }); if (f > 0) b.at(place(0.03, 0.01, 0.0008, 0, 0, 0.7), () => box(b, 0.1, 0.018, 0.0006, 0, S.tapeSilver, { cell: 1 })); });
    });
  });
}
