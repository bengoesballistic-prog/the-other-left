// Two bucket seats and their belts. The crew's bodies are somebody else's job; belts lie on the empty seat behind them.
import { CABIN } from '../../core/layout.js';
import { S } from './palette.js';
import { box, tube, lathe, sheet, sweep, plate, rrect, hole, screw, path, place, shade } from './kit.js';
import { stick } from './atlas.js';
import { dymo, dymoLength } from './lettering.js';

const { PI, cos, abs, max, min } = Math;
const smooth = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Centre line of the shell from the front of the cushion to the top of the headrest: [z, y, half width, side height]
const SPINE = [
  [-0.052, 0.372, 0.215, 0.012], [-0.05, 0.398, 0.222, 0.05], [-0.02, 0.41, 0.226, 0.085], [0.08, 0.398, 0.226, 0.1], [0.2, 0.386, 0.222, 0.104], [0.32, 0.388, 0.216, 0.104],
  [0.4, 0.415, 0.212, 0.108], [0.436, 0.48, 0.212, 0.118], [0.452, 0.58, 0.218, 0.128], [0.47, 0.7, 0.232, 0.122], [0.492, 0.82, 0.248, 0.112], [0.514, 0.92, 0.236, 0.108],
  [0.528, 0.99, 0.19, 0.092], [0.538, 1.05, 0.158, 0.088], [0.546, 1.11, 0.146, 0.08], [0.55, 1.158, 0.12, 0.052], [0.552, 1.176, 0.09, 0.02],
];
const at = (v) => { const f = v * (SPINE.length - 1), i = min(SPINE.length - 2, f | 0), t = f - i, a = SPINE[max(0, i - 1)], b = SPINE[i], c = SPINE[i + 1], d = SPINE[min(SPINE.length - 1, i + 2)]; return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)); };
/** Padded surface: u across 0..1, v along the spine 0..1. `out` pushes it back to make the shell. */
function surf(u, v, out = 0) {
  const [z, y, w, h] = at(v), e = at(min(1, v + 0.01)), q = at(max(0, v - 0.01));
  let ny = e[0] - q[0], nz = -(e[1] - q[1]); const l = Math.hypot(ny, nz) || 1; ny /= l; nz /= l;                  // out of the padding, toward the sitter
  const s = u * 2 - 1, a = abs(s), wall = smooth(0.56, 0.93, a), roll = smooth(0.93, 1, a);
  const x = Math.sign(s) * w * (a < 0.9 ? a * 0.97 : 0.873 + (a - 0.9) * 1.27) , rise = h * wall - 0.022 * roll + 0.006 * cos(s * PI * 2.6) * (1 - wall);
  return [x * (1 + out * 0.6), y + ny * (rise - out * 0.12), z + nz * (rise - out * 0.12)];
}

/** @param {import('./build.js').Kit} k */
export function buildSeats(k) {
  const { solid: b, print: p, atlas } = k;
  for (const side of [-1, 1]) {
    const seat = side < 0 ? CABIN.driverSeat : CABIN.navSeat, belt = side < 0 ? S.beltBlue : S.beltRed, dz = seat.z - CABIN.driverSeat.z;
    b.at(place(seat.x, 0, dz), () => {
      sheet(b, 18, 22, (u, v) => surf(u, v), (u) => (abs(u - 0.5) < 0.235 ? S.plaid : S.cloth), { flip: true, tint: (u, v) => 1 + 0.5 * smooth(0.42, 0.5, abs(u - 0.5)) * smooth(0.1, 0.3, v) });
      sheet(b, 14, 18, (u, v) => surf(u, v, 0.13), S.black);
      for (const e of [0, 1]) sheet(b, 1, 18, (u, v) => surf(e, v, 0.13 * u), S.black, { flip: e > 0 });            // edge of the shell
      // piping along both edges, worn through where people climb in
      for (const e of [0, 1]) { const line = []; for (let i = 0; i <= 20; i++) { const q = surf(e, 0.02 + (i / 20) * 0.96); line.push([q[0] * 1.012, q[1], q[2]]); } tube(b, line, 0.0062, shade(S.cloth, 2.1), { radial: 6, step: 0.2 }); }
      { const line = []; for (let i = 0; i <= 12; i++) { const q = surf(i / 12, 1); line.push([q[0], q[1] + 0.002, q[2] + 0.004]); } tube(b, line, 0.0075, shade(S.cloth, 1.6), { radial: 6, step: 0.2 }); }
      { const line = []; for (let i = 0; i <= 12; i++) { const q = surf(i / 12, 0); line.push([q[0], q[1], q[2]]); } tube(b, line, 0.0085, shade(S.cloth, 1.4), { radial: 6, step: 0.2 }); }
      // seams across the padding
      for (const v of [0.23, 0.33, 0.53, 0.62, 0.72]) { const line = []; for (let i = 0; i <= 10; i++) { const q = surf(0.265 + (i / 10) * 0.47, v, -0.004); line.push(q); } tube(b, line, 0.0026, S.black, { radial: 5, step: 0.2, caps: false }); }
      // belt slots with plastic frames
      for (const s of [-1, 1]) { const q = surf(0.5 + s * 0.17, 0.725), r = surf(0.5 + s * 0.17, 0.745), tilt = Math.atan2(r[2] - q[2], r[1] - q[1]); b.at(place(q[0], q[1], q[2] - 0.003, tilt), () => { b.at(place(0, 0, -0.004), () => { const sh = rrect(0.088, 0.05, 0.014); sh.holes.push(hole(0.066, 0.028, 0.008, 0, 0)); b.at(place(0, 0, 0, 0, PI), () => plate(b, sh, 0.007, S.black, { curve: 2, bevel: 0.002 })); }); b.at(place(0, 0, -0.0015, 0, PI), () => box(b, 0.068, 0.03, 0.001, 0, S.hollow, { cell: 1 })); }); }
      // side mounts, slotted
      const box2 = (x) => b.at(place(x, 0.01, 0), () => box(b, 0.05, 0.016, 0.0046, 0, S.hollow, { cell: 1, skip: 'xXyY' }));
      for (const s of [-1, 1]) b.at(place(s * 0.236, 0.27, 0.2, 0, PI / 2), () => { box(b, 0.42, 0.13, 0.004, 0.001, S.darkSteel, { cell: 1 }); for (let i = -2; i <= 2; i++) box2(i * 0.075); for (const x of [-0.17, 0.17]) b.at(place(x, 0.035, s * 0.002, 0, s > 0 ? 0 : PI), () => screw(b, 0.008, S.steel, { hex: true, washer: 0.0115 })); });
      // --- belts
      const web = (pts, bend = 0.05) => {
        const line = path(pts, bend, 0.07);
        sweep(b, [[-0.0245, -0.0012], [-0.0245, 0.0012], [0.0245, 0.0012], [0.0245, -0.0012]], line, belt, { up: [0, 0.4, -1], step: 1, loop: true, crease: 0.3 });
      };
      for (const s of [-1, 1]) {
        const x = s * 0.085, a = surf(0.5 + s * 0.17, 0.735), m = surf(0.5 + s * 0.15, 0.6), c = surf(0.5 + s * 0.09, 0.47), e = surf(0.5 + s * 0.05, 0.3);
        web([[x * 1.15, 0.8 + 0.024, 0.652 - dz], [x * 1.1, a[1] + 0.012, a[2] + 0.03], [a[0], a[1], a[2] - 0.008], [m[0], m[1], m[2] - 0.012], [c[0], c[1] + 0.004, c[2] - 0.012], [e[0] * 1.2, e[1] + 0.012, e[2]]], 0.04);
        // adjuster and tail
        b.at(place(m[0], m[1], m[2] - 0.016, -0.12), () => { b.at(place(0, 0, -0.004, 0, PI), () => { const sh = rrect(0.066, 0.042, 0.006); sh.holes.push(hole(0.052, 0.009, 0.001, 0, 0.009)); sh.holes.push(hole(0.052, 0.009, 0.001, 0, -0.009)); plate(b, sh, 0.004, S.steel, { curve: 1 }); }); });
        // lap strap from the mount over the bolster
        const l0 = surf(0.5 + s * 0.44, 0.42), l1 = surf(0.5 + s * 0.3, 0.34);
        sweep(b, [[-0.0225, -0.0012], [-0.0225, 0.0012], [0.0225, 0.0012], [0.0225, -0.0012]], path([[s * 0.236, 0.31, 0.36], [l0[0] * 1.06, l0[1] + 0.012, l0[2]], [l1[0], l1[1] + 0.012, l1[2] - 0.02], [s * 0.03, 0.414, 0.215]], 0.05, 0.06), belt, { up: [0, 1, 0.2], step: 1, loop: true, crease: 0.3 });
      }
      // round quick-release buckle resting on the cushion
      b.at(place(0, 0.408, 0.21, 0.08, 0.3, 0.05), () => { lathe(b, [[0.034, 0], [0.034, 0.008], [0.031, 0.013], [0.024, 0.0145], [0.0235, 0.0175], [0.012, 0.0195], [0, 0.0195]], (i) => (i < 3 ? S.steel : S.red), { seg: 28 }); });
    });
    // harness bar wraps
    for (const s of [-1, 1]) tube(b, [[seat.x + s * 0.098 - 0.026, 0.8, 0.658], [seat.x + s * 0.098 + 0.026, 0.8, 0.658]], 0.0212, belt, { radial: 14, step: 0.03 });
    // name tapes on the headrests
    const name = side < 0 ? 'DRIVER (SHOUT)' : 'NAVIGATOR (SORRY)', h = 0.012, len = dymoLength(name, h), q = surf(0.5, 0.9);
    p.at(place(seat.x, q[1], q[2] + dz - 0.0075, 0.12, PI), () => stick(p, atlas.add(len, h, (g, W, H) => dymo(g, name, W, H, '#1c1c1e', 3), 1), S.printTape));
  }
}
