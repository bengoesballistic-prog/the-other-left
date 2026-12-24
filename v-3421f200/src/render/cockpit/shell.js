// The bare bodyshell seen from inside: pillars, roof lining, floor, tunnel, sills, rear quarters, tailgate, seals.
import { CABIN, screenPoint } from '../../core/layout.js';
import { S } from './palette.js';
import { box, tube, lathe, sheet, sweep, plate, rrect, hole, round, screw, place, shade } from './kit.js';
import { stick } from './atlas.js';
import { dymo, dymoLength } from './lettering.js';
import { drawWarning } from './prints.js';
import { LAYER } from './detail.js';

const { PI, sin, cos, abs, min, max } = Math;
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Edge of the glass on side s (-1 driver, +1 navigator), v 0 dash .. 1 roof. */
export const glassEdge = (s, v) => { const p = screenPoint(s < 0 ? 0 : 1, v); return [p.x, p.y, p.z]; };
/** Front edge of the door opening above the waistline, t 0 waist .. 1 roof. */
export const doorEdge = (s, t) => [s * (0.737 - 0.137 * t), 0.915 + 0.39 * t, -0.612 + 0.447 * t ** 1.25];
/** Roof rail over the doors: z along the car. */
export const railPoint = (s, z) => [s * (0.6 - 0.018 * smooth(0.5, 1.3, z)), 1.305 - 0.022 * smooth(0.6, 1.3, z), z];
/** Height of the roof lining. */
const roofY = (x, z) => { const c = x / 0.58; return 1.309 + 0.024 * (1 - c * c) - 0.016 * smooth(0.7, 1.3, z) - 0.013 * Math.exp(-(((x - 0.3) / 0.13) ** 2) - (((z + 0.02) / 0.12) ** 2)) - 0.005 * sin(x * 13 + z * 5) * (1 - c * c); };

/** @param {import('./build.js').Kit} k */
export function buildShell(k) {
  const { solid: b, print: p, glass, atlas } = k;
  const label = (text, m, { h = 0.0095, tape = '#1c1c1e' } = {}) => p.at(m, () => stick(p, atlas.add(dymoLength(text, h), h, (g, W, H) => dymo(g, text, W, H, tape, text.length), 1.2), S.printTape));

  for (const s of [-1, 1]) {
    // ---- windscreen pillar, a little way under the seal of the door, or daylight shines through between them ----
    sheet(b, 6, 18, (u, v) => { const a = glassEdge(s, v), d = doorEdge(s, v), q = lerp3(a, d, u * 1.05), h = sin(u * PI) ** 0.7 * 0.013; return [q[0] - s * h * 0.8, q[1] - h * 0.2, q[2] + h * 0.6]; }, S.body, { flip: s < 0 });
    // ---- side of the footwell and the hinge post ----
    sheet(b, 4, 9, (u, v) => { const y = 0.14 + v * 0.775; return [s * (0.733 - 0.012 * (1 - v)), y, -0.85 + u * 0.238]; }, S.bodyInner, { flip: s < 0 });
    // ---- waist rail behind the dash end, closing the pillar foot ----
    sheet(b, 3, 3, (u, v) => { const a = glassEdge(s, 0), d = doorEdge(s, 0); const q = lerp3(a, d, u); return [q[0], q[1] - 0.06 * v, q[2]]; }, S.body, { flip: s > 0 });
    // ---- sill: inner wall, top, outer wall ----
    const sill = [[0.652, 0.14], [0.658, 0.262], [0.668, 0.288], [0.684, 0.298], [0.768, 0.298], [0.79, 0.288], [0.803, 0.262], [0.806, 0.15]];
    sheet(b, sill.length - 1, 12, (u, v) => { const q = sill[Math.round(u * 7)]; return [s * q[0], q[1], -0.7 + v * 1.32]; }, S.bodyInner, { flip: s > 0 });
    // ---- centre post, slim above the waist ----
    sheet(b, 6, 14, (u, v) => {
      const y = 0.29 + v * 1.015, w = smooth(0.86, 0.96, y), x = y < 0.915 ? 0.742 : 0.742 - 0.142 * ((y - 0.915) / 0.39), z0 = 0.484, z1 = 0.62 - 0.062 * w, e = abs(u * 2 - 1) ** 3;
      return [s * (x - 0.02 * (1 - e)), y, z0 + u * (z1 - z0)];
    }, S.body, { flip: s < 0 });
    // ---- rear quarter: inner skin with a waist roll ----
    sheet(b, 12, 9, (u, v) => { const z = 0.6 + u * 1.16, y = 0.3 + v * 0.625, r = smooth(0.9, 1, v); return [s * (0.742 - 0.035 * r - 0.11 * smooth(1.35, 1.8, z)), y, z]; }, S.bodyInner, { flip: s < 0, tint: (u, v) => 0.92 + 0.08 * sin(u * 9 + v * 4) });
    // ---- roof rail, windscreen to tailgate ----
    sheet(b, 5, 16, (u, v) => { const z = -0.17 + v * 1.43, q = railPoint(s, z), a = u * PI * 0.62; return [q[0] - s * (sin(a) * 0.03), q[1] - 0.012 + (1 - cos(a)) * 0.022, q[2]]; }, S.body, { flip: s > 0 });
    // ---- rear side window frame and the sloping rear pillar ----
    sheet(b, 4, 8, (u, v) => { const y = 0.92 + v * 0.37, x = 0.735 - 0.15 * v, z0 = 1.31 - 0.1 * v, z1 = 1.74 - 0.47 * v; return [s * (x - 0.1 * u * (1 - v * 0.4)), y, z0 + (z1 - z0) * u]; }, S.body, { flip: s < 0 });
    // ---- rear wheel arch ----
    sheet(b, 14, 3, (u, v) => { const a = PI * (1 - u) , r = 0.345; return [s * (0.735 - v * 0.255), 0.3 + sin(a) * r * 1.02, 1.22 + cos(a) * r]; }, S.bodyInner, { flip: s > 0 });
    sheet(b, 14, 3, (u, v) => { const a = PI * (1 - u), r = 0.345 * v; return [s * 0.48, 0.3 + sin(a) * r * 1.02, 1.22 + cos(a) * r]; }, S.bodyInner, { flip: s < 0 });
  }

  // ---- rail under the glass, closing the gap in front of the dash ----
  sheet(b, 22, 1, (u, v) => { const x = -0.665 + u * 1.33, c = x / 0.66; return [x, 0.846 + v * 0.054, -0.829 + c * c * 0.07 + v * 0.006]; }, S.black, {});

  // ---- windscreen header, blending into the roof lining ----
  sheet(b, 22, 4, (u, v) => { const x0 = -0.56 + u * 1.12, c = x0 / 0.56, z = -0.3 + c * c * 0.07; const t = v; return [x0 * (1 + 0.04 * t), 1.3 + 0.012 * sin(t * PI * 0.7) + (roofY(x0, -0.17) - 1.3) * t, z + (-0.165 - z) * t]; }, S.body);

  // ---- roof lining: original vinyl, stained, coming unstuck ----
  sheet(b, 16, 24, (u, v) => { const x = -0.582 + u * 1.164, z = -0.178 + v * 1.42; return [x, roofY(x, z), z]; }, S.headlining, {
    tint: (u, v) => 1 - 0.34 * Math.exp(-(((u - 0.22) / 0.16) ** 2) - (((v - 0.3) / 0.12) ** 2)) - 0.22 * Math.exp(-(((u - 0.8) / 0.12) ** 2) - (((v - 0.12) / 0.07) ** 2)),
  });
  // tape where it sags, a listing bar under it
  sheet(b, 6, 3, (u, v) => { const x = 0.235 + u * 0.14, z = 0.0 + v * 0.048 + u * 0.025; return [x, roofY(x, z) - 0.0012, z]; }, S.tapeSilver);
  sheet(b, 6, 3, (u, v) => { const x = 0.262 + v * 0.048, z = -0.045 + u * 0.14; return [x, roofY(x, z) - 0.0018, z]; }, S.tapeSilver, { flip: true });
  // interior lamp with no bulb
  b.at(place(0.0, roofY(0, 0.2) - 0.006, 0.2), () => { box(b, 0.1, 0.014, 0.05, 0.005, S.cream, {}); box(b, 0.076, 0.0165, 0.034, 0.003, S.hollow, {}); });
  // read this one when it is too late
  p.at(place(-0.2, roofY(-0.2, 0.02) - 0.0016, 0.03, PI / 2, 0, PI - 0.05), () => stick(p, atlas.add(0.15, 0.05, drawWarning(['IF YOU CAN READ THIS', 'WE ARE UPSIDE DOWN'], '#d9d3c1', '#a3261a')), S.printDirty, { nx: 4, bow: (x) => x * x * 0.4 }));

  // ---- sun visors, folded up ----
  for (const s of [-1, 1]) {
    const st = s < 0 ? S.vinyl : shade(S.headlining, 0.72, { layer: LAYER.GRAIN });
    b.at(place(s * 0.3, 1.2935, -0.142 + 0.02, s < 0 ? 0.16 : 0.1, -s * 0.05, s * 0.012), () => {
      box(b, 0.36, 0.017, 0.125, 0.007, st, { cell: 1 });
      for (const x of [-0.06, 0.1]) b.at(place(x, 0, 0), () => box(b, 0.013, 0.0195, 0.129, 0.004, S.black, { cell: 1 }));         // elastic bands
    });
    tube(b, [[s * 0.115, 1.304, -0.165], [s * 0.14, 1.294, -0.176], [s * 0.47, 1.291, -0.156], [s * 0.505, 1.304, -0.146]], 0.0042, S.chrome, { radial: 6, bend: 0.02, step: 0.4 });
  }
  b.at(place(-0.27, 1.2828, -0.13, 0.16, 0.1, 0), () => box(b, 0.1, 0.0022, 0.09, 0.0005, S.paper, { cell: 0.05 }));                    // papers under the band
  p.at(place(0.33, 1.2835, -0.121, PI / 2 + 0.1, 0, 0.04), () => stick(p, atlas.add(0.125, 0.036, drawWarning(['LEFT = LEFT', 'RIGHT = THE OTHER LEFT'], '#e2dcc8', '#1f2b50')), S.printDirty));

  // ---- floor ----
  for (const s of [-1, 1]) {
    sheet(b, 7, 16, (u, v) => { const x = s * (0.115 + u * 0.54), z = -0.64 + v * 1.25, rib = 0.007 * smooth(0.6, 0.9, sin(u * PI * 5) * 0.5 + 0.5) * smooth(0.05, 0.12, v) * smooth(0.98, 0.9, v); return [x, CABIN.floorY - 0.004 + rib, z]; }, S.floor, { flip: s > 0 });
    // toe board and bulkhead
    sheet(b, 8, 8, (u, v) => { const x = s * (0.1 + u * 0.64), q = [[0.136, -0.64], [0.17, -0.675], [0.27, -0.745], [0.36, -0.79], [0.42, -0.815], [0.5, -0.83], [0.62, -0.835], [0.74, -0.84], [0.88, -0.845]][Math.round(v * 8)]; return [x, q[0], q[1]]; }, S.bodyInner, { flip: s < 0, tint: (u, v) => 0.75 + 0.25 * v });
    // rubber mat, curling at one corner
    sheet(b, 10, 12, (u, v) => { const x = s * (0.16 + u * 0.44), z = -0.6 + v * 0.56, curl = 0.03 * smooth(0.75, 1, u) * smooth(0.8, 1, v) * (s > 0 ? 1 : 0.3); return [x + (s > 0 ? 0.01 : -0.012), 0.1445 + curl + 0.035 * smooth(0.12, 0, v), z - 0.015 * smooth(0.12, 0, v)]; }, S.mat, { flip: s > 0 });
  }
  // tunnel with its hump
  { const sec = [[-0.128, 0.13], [-0.121, 0.25], [-0.115, 0.325], [-0.1, 0.35], [-0.075, 0.36], [0, 0.3625], [0.075, 0.36], [0.1, 0.35], [0.115, 0.325], [0.121, 0.25], [0.128, 0.13]];
    sheet(b, 10, 16, (u, v) => { const q = sec[Math.round(u * 10)], z = -0.8 + v * 1.44, lift = 0.07 * smooth(-0.5, -0.8, z); return [q[0] * (1 + 0.35 * smooth(-0.55, -0.8, z)), q[1] + (q[1] > 0.2 ? lift : 0), z]; }, S.floor, { flip: true }); }
  // navigator's alloy footplate, and a small mat by the tunnel
  b.at(place(0.385, 0.293, -0.738, -0.55), () => { const sh = rrect(0.4, 0.23, 0.012); for (const x of [-0.12, 0, 0.12]) sh.holes.push(round(0.021, x, 0.062)); plate(b, sh, 0.0036, S.tread, { curve: 5, bevel: 0.0008 }); for (const [x, y] of [[-0.18, 0.1], [0.18, 0.1], [-0.18, -0.1], [0.18, -0.1]]) b.at(place(x, y, 0.0036), () => screw(b, 0.005, S.steel, { hex: true })); });
  // rear floor, step, and seat cross member
  sheet(b, 12, 12, (u, v) => { const x = -0.735 + u * 1.47, z = 0.615 + v * 1.16, rib = 0.008 * smooth(0.55, 0.85, sin(u * PI * 9) * 0.5 + 0.5); return [x, 0.3 + rib, z]; }, S.floor, { flip: true });
  sheet(b, 10, 3, (u, v) => [-0.7 + u * 1.4, 0.13 + v * 0.172, 0.612 + v * 0.004], S.floor, { flip: true });
  for (const s of [-1, 1]) for (const z of [0.03, 0.4]) b.at(place(s * 0.36, 0.166, z), () => box(b, 0.44, 0.045, 0.045, 0.006, S.bodyInner, { cell: 1 }));

  // ---- tail panel and hatch frame ----
  sheet(b, 12, 6, (u, v) => { const x = -0.64 + u * 1.28; return [x, 0.3 + v * 0.62, 1.775 - 0.02 * sin(v * PI)]; }, S.bodyInner, { flip: true });
  { const sh = rrect(1.24, 0.66, 0.03); sh.holes.push(hole(1.03, 0.46, 0.05, 0, 0.02)); b.at(place(0, 1.085, 1.52, -0.94), () => b.at(place(0, 0, 0, 0, PI), () => plate(b, sh, 0.02, S.body, { curve: 3 }))); }

  // ---- rubber seals: windscreen, door openings ----
  const ring = [], R = 0.055;
  { // a rounded rectangle walked round in glass coordinates
    const L = 0.656, corner = (u, v, a0) => { for (let i = 0; i <= 4; i++) { const a = a0 + (i / 4) * PI / 2; ring.push([u + (cos(a) * R) / 1.24, v + (sin(a) * R) / L]); } };
    const mu = R / 1.24, mv = R / L; corner(1 - mu, 1 - mv, 0); corner(mu, 1 - mv, PI / 2); corner(mu, mv, PI); corner(1 - mu, mv, PI * 1.5);
    const path = []; for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length], n = Math.hypot((c[0] - a[0]) * 1.24, (c[1] - a[1]) * L) > 0.1 ? 7 : 1; for (let j = 0; j < n; j++) { const t = j / n, q = screenPoint(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t); path.push([q.x, q.y - 0.004, q.z + 0.003]); } }
    sweep(b, [[-0.011, -0.006], [-0.0125, 0.0035], [-0.008, 0.0075], [0.002, 0.0085], [0.0105, 0.004], [0.0125, -0.001], [0.012, -0.006]], path, S.rubber, { closed: true, up: [0, -0.793, 0.61], step: 0.3, crease: 1.2 });
  }
  { // passenger door opening: the bulb seal you see when the door is open
    const s = 1, pts = [[s * 0.715, 0.315, 0.47], [s * 0.715, 0.315, -0.6], [s * 0.722, 0.6, -0.606], [s * 0.727, 0.9, -0.606]];
    for (let i = 1; i <= 8; i++) { const d = doorEdge(s, i / 8); pts.push([d[0] - s * 0.008, d[1] - 0.004, d[2] + 0.004]); }
    for (let i = 1; i <= 4; i++) { const r = railPoint(s, -0.165 + (i / 4) * 0.63); pts.push([r[0] - s * 0.004, r[1] - 0.012, r[2]]); }
    pts.push([s * 0.735, 0.9, 0.476], [s * 0.737, 0.6, 0.476]);
    tube(b, pts, 0.0072, S.rubber, { closed: true, bend: 0.035, radial: 6, step: 0.2 });
  }
  // face of the hinge post and the centre post, seen past the open door
  sheet(b, 3, 8, (u, v) => [0.727 + u * 0.066, 0.3 + v * 0.615, -0.614], S.body, { flip: false });
  sheet(b, 3, 8, (u, v) => [0.737 + u * 0.05 * (1 - 0.3 * v), 0.3 + v * 0.62, 0.4865], S.body, { flip: true });
  for (const y of [0.45, 0.78]) { b.at(place(0.768, y, -0.613), () => { box(b, 0.036, 0.062, 0.012, 0.003, S.bodyInner); b.at(place(0.0, 0, 0.014, 0, 0, 0), () => tube(b, [[0.006, -0.028, 0], [0.006, 0.028, 0]], 0.0072, S.darkSteel, { radial: 10 })); for (const q of [-0.018, 0.018]) b.at(place(-0.008, q, 0.006), () => screw(b, 0.0045, S.steel, { hex: true })); }); }
  b.at(place(0.762, 0.64, 0.483, 0, PI), () => { box(b, 0.034, 0.075, 0.007, 0.002, S.steel); b.at(place(0, 0, 0.004, PI / 2), () => lathe(b, [[0.009, 0], [0.007, 0.004], [0.007, 0.018], [0.0095, 0.02], [0.0085, 0.023], [0, 0.0235]], S.steel, { seg: 16 })); });   // striker pin, polished by use
  // worn alloy tread along the sill you climb over
  b.at(place(0.727, 0.2995, -0.06, -PI / 2), () => { const sh = rrect(0.07, 1.02, 0.006); plate(b, sh, 0.0022, S.tread, {}); for (const y of [-0.48, 0, 0.48]) for (const x of [-0.026, 0.026]) b.at(place(x, y, 0.0022), () => screw(b, 0.0038, S.steel)); });

  // ---- fixed glass: rear sides and tailgate ----
  for (const s of [-1, 1]) sheet(glass, 6, 5, (u, v) => { const y = 0.925 + v * 0.355; return [s * (0.738 - 0.148 * v), y, 0.56 + u * (0.76 - 0.1 * v)]; }, { ...S.black, dust: 0.3 }, { flip: s < 0 });
  sheet(glass, 8, 5, (u, v) => [-0.515 + u * 1.03, 0.92 + v * 0.36, 1.725 - v * 0.42], { ...S.black, dust: 0.34 }, {});

  label('OTHER LEFT >', place(0.708, 0.935, -0.622, 0, -1), { h: 0.0105, tape: '#1d3566' });
}
