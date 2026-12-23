// Built things: gantries, bales, a cabin, a sausage van, cones. Each function adds to a Kit whose origin is the
// prop itself: -Z is the way the road runs, +X its right-hand side, y = 0 the ground.
import { Rng, noise2 } from '../../core/math.js';
import { BOARD, uvOf } from './paint.js';
import { tint } from './kit.js';

const POLE = tint(0xc2a67c), OLD_POLE = tint(0x9c8764), STEEL = tint(0x8a8c8a), DARK = tint(0x26241f);

/**
 * Homemade arch of peeled poles with the big board. The posts stand where the stage has its colliders (radius 0.1 m).
 * START hangs low (2 m) because the crew has to read it from the grid, five metres back, under the edge of their own roof.
 * @param {import('./kit.js').Kit} k poles and ropes @param {import('./kit.js').Kit} sign the board itself, which has a picture sheet of its own
 * @param {number} span between the posts @param {'start' | 'finish'} which @param {number[]} drop ground height at the left and right post
 */
export function gantry(k, sign, span, which, drop) {
  const half = span / 2, low = which === 'start' ? 2.0 : 2.2, tall = 1.25, top = low + tall;
  for (const [i, s] of [[0, -1], [1, 1]]) {
    const y = drop[i], x = s * half;
    k.bar([x, y - 0.4, 0], [x * 1.004, top + 0.55, 0], 0.1, 0.082, { sides: 10, skin: 'cream', capSkin: 'end', colour: POLE });
    // stays, outside the posts
    k.bar([x + s * 1.25, y - 0.2, 0.05], [x, 2.35, 0], 0.05, 0.045, { sides: 7, colour: OLD_POLE });
    k.bar([x + s * 0.1, y - 0.2, 1.5], [x, 2.1, 0.03], 0.05, 0.045, { sides: 7, colour: OLD_POLE });
    k.bar([x + s * 0.1, y - 0.2, -1.5], [x, 2.1, -0.03], 0.05, 0.045, { sides: 7, colour: OLD_POLE });
    for (const h of [low + 0.12, top - 0.1]) k.turnedAt(x, h, 0, 0.112, 0.07, DARK);     // rope lashings
  }
  k.bar([-half - 0.35, low + 0.1, 0.13], [half + 0.35, low + 0.12, 0.13], 0.055, 0.05, { sides: 7, colour: POLE });
  k.bar([-half - 0.45, top - 0.08, 0.13], [half + 0.4, top - 0.1, 0.13], 0.055, 0.05, { sides: 7, colour: POLE });
  const wide = span + 0.3, b = which === 'start' ? [BOARD.start, BOARD.startBack] : [BOARD.finish, BOARD.finishBack];
  const edge = [b[0][0], b[0][1], b[0][0] + 0.004, b[0][3]];
  sign.at(0, low, 0.2, () => sign.box(wide, tall, 0.035, { front: b[0], back: b[1], side: edge }), { roll: 0.004 });
}

/** @param {import('./kit.js').Kit} k @param {number} seed */
export function bale(k, seed) {
  const rng = new Rng(seed), L = 1.24, H = 0.46, W = 0.48, uv = uvOf('straw'), nx = 7, ny = 3;
  // six soft sides: a grid pushed about, bulging between two strings
  const side = (map, n, us, vs, k0) => {
    const first = k.p.length / 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny, p = map(u, v), wob = noise2(p[0] * 5 + seed, p[1] * 6 + p[2] * 5, seed % 97) * 0.022;
      const tie = Math.min(Math.abs(p[0] - 0.33), Math.abs(p[0] + 0.33)), pinch = -0.022 * Math.exp(-((tie / 0.05) ** 2)), corner = 0.88 + 0.12 * Math.min(1, 5 * Math.min(u, 1 - u) + 0.3) * Math.min(1, 5 * Math.min(v, 1 - v) + 0.3);
      const q = [p[0] * (0.97 + 0.03 * corner), H / 2 + (p[1] - H / 2) * corner, p[2] * corner].map((c, a) => c + n[a] * (wob + pinch));
      const dark = (0.55 + 0.45 * Math.min(1, q[1] / 0.2)) * (tie < 0.03 ? 0.6 : 1) * rng.range(0.92, 1.06);
      k.vertex(q[0], Math.max(-0.05, q[1]), q[2], n[0] + (u - 0.5) * us[0] * 0.7, n[1] + (v - 0.5) * vs[1] * 0.7 + 0.1, n[2] + (v - 0.5) * vs[2] * 0.7, uv[0] + (uv[2] - uv[0]) * u * k0, uv[1] + (uv[3] - uv[1]) * v * 0.6, [dark, dark, dark]);
    }
    const row = nx + 1;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = first + j * row + i, b = a + row; k.i.push(a, a + 1, b, a + 1, b + 1, b); }
  };
  const X = L / 2, Z = W / 2;
  side((u, v) => [(u - 0.5) * L, v * H, Z], [0, 0, 1], [1, 0, 0], [0, 1, 0], 1);
  side((u, v) => [(0.5 - u) * L, v * H, -Z], [0, 0, -1], [-1, 0, 0], [0, 1, 0], 1);
  side((u, v) => [(u - 0.5) * L, H, Z - v * W], [0, 1, 0], [1, 0, 0], [0, 0, -1], 1);
  side((u, v) => [X, v * H, Z - u * W], [1, 0, 0], [0, 0, 0], [0, 1, 0], 0.4);
  side((u, v) => [-X, v * H, u * W - Z], [-1, 0, 0], [0, 0, 0], [0, 1, 0], 0.4);
  // what fell off
  for (let i = 0; i < 34; i++) {
    const a = rng.next() * 6.283, d = 0.35 + 0.75 * rng.next() ** 0.6, x = Math.cos(a) * (d + 0.3), z = Math.sin(a) * d, t = rng.next() * 6.283, l = rng.range(0.05, 0.13), c = Math.cos(t) * l, s = Math.sin(t) * l, w = 0.006, y = 0.02 + rng.next() * 0.02, col = tint(0xc9a960, rng.range(0.6, 1.1));
    k.quad([x - c + s * w / l, y, z - s - c * w / l], [x - c - s * w / l, y, z - s + c * w / l], [x + c - s * w / l, y + 0.015, z + s + c * w / l], [x + c + s * w / l, y + 0.015, z + s - c * w / l], uvOf('plain'), col);
  }
}

export function cone(k) {
  const o = tint(0xd9541c), w = tint(0xe8e4da);
  k.at(0, 0, 0, () => k.box(0.32, 0.03, 0.32, { colour: tint(0x2a2a2a) }));
  k.turned([[0.03, 0.125, 0.125, o], [0.17, 0.095, 0.095, o], [0.171, 0.095, 0.095, w], [0.29, 0.069, 0.069, w], [0.291, 0.069, 0.069, o], [0.46, 0.032, 0.032, o], [0.47, 0.024, 0.024, o]], 14);
}

/** Forest workers' hut: round logs, mossy roof, light in the window. The road is on its +X side. */
export function cabin(k, seed) {
  const rng = new Rng(seed), W = 3.5, D = 4.3, H = 2.2, x = W / 2, z = D / 2, log = tint(0x8a6a4a), wall = uvOf('logs');
  const part = (u0, u1) => [wall[0] + (wall[2] - wall[0]) * u0, wall[1], wall[0] + (wall[2] - wall[0]) * u1, wall[3]];
  k.at(0, -0.55, 0, () => k.box(W + 0.12, 0.62, D + 0.12, { skin: 'metal', colour: tint(0x7d7a70), low: 0.6 }));
  k.quad([x, 0, z], [x, 0, -z], [x, H, -z], [x, H, z], part(0, 1)); k.quad([-x, 0, -z], [-x, 0, z], [-x, H, z], [-x, H, -z], part(0, 1));
  k.quad([-x, 0, z], [x, 0, z], [x, H, z], [-x, H, z], part(0, 0.85)); k.quad([x, 0, -z], [-x, 0, -z], [-x, H, -z], [x, H, -z], part(0, 0.85));
  // log ends crossing at the corners
  for (let r = 0; r < 7; r++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const y = (r + 0.5) * H / 7, q = H / 14;
    k.bar([sx * (x - 0.05), y, sz * z], [sx * (x + 0.2 + rng.next() * 0.06), y, sz * z], q, q * 0.96, { sides: 8, colour: log, capSkin: 'end' });
    k.bar([sx * x, y + q * 0.5, sz * (z - 0.05)], [sx * x, y + q * 0.5, sz * (z + 0.2 + rng.next() * 0.06)], q, q * 0.96, { sides: 8, colour: log, capSkin: 'end' });
  }
  // gable roof, ridge along z, overhanging a porch on the road side
  const ridge = H + 1.25, eave = H - 0.12, ox = x + 0.45, oz = z + 0.45, roof = uvOf('roof'), gable = tint(0x8d7657);
  k.quad([ox, eave, oz], [ox, eave, -oz], [0, ridge, -oz], [0, ridge, oz], roof); k.quad([-ox, eave, -oz], [-ox, eave, oz], [0, ridge, oz], [0, ridge, -oz], roof);
  k.quad([ox, eave - 0.05, -oz], [ox, eave - 0.05, oz], [0, ridge - 0.06, oz], [0, ridge - 0.06, -oz], uvOf('planks'), [0.4, 0.4, 0.4]); k.quad([-ox, eave - 0.05, oz], [-ox, eave - 0.05, -oz], [0, ridge - 0.06, -oz], [0, ridge - 0.06, oz], uvOf('planks'), [0.4, 0.4, 0.4]);
  for (const s of [-1, 1]) {
    k.quad(s > 0 ? [-x, H, z] : [x, H, -z], s > 0 ? [x, H, z] : [-x, H, -z], [0.001 * s, ridge - 0.1, s * z], [-0.001 * s, ridge - 0.1, s * z], uvOf('planks'), gable);
    for (const e of [-1, 1]) k.bar([e * ox, eave - 0.03, s * oz], [0, ridge + 0.02, s * oz], 0.05, 0.05, { sides: 4, colour: tint(0xb3a07c) });
  }
  k.bar([0.6, H + 0.4, -1.0], [0.6, ridge + 0.6, -1.0], 0.09, 0.09, { sides: 9, skin: 'metal', colour: tint(0x55504a) }); k.bar([0.6, ridge + 0.68, -1.0], [0.6, ridge + 0.72, -1.0], 0.16, 0.03, { sides: 9, colour: DARK });
  const frame = tint(0xcfc2a0);
  k.at(x + 0.03, 0, 0.75, () => { k.box(0.92, 1.92, 0.06, { front: 'door', skin: 'planks' }); }, { yaw: Math.PI / 2 });
  k.at(x + 0.03, 0.85, -0.95, () => { k.box(0.95, 0.85, 0.08, { front: 'window', skin: 'cream', colour: frame }); }, { yaw: Math.PI / 2 });
  k.at(0, 0.9, z + 0.03, () => { k.box(0.95, 0.85, 0.08, { front: 'window', skin: 'cream', colour: frame }); });
  // a bench, and firewood stacked against the wall
  k.at(x + 0.42, 0, -1.0, () => { k.at(0, 0.4, 0, () => k.box(0.34, 0.05, 1.5, { skin: 'planks' })); for (const e of [-0.6, 0.6]) k.at(0, 0, e, () => k.box(0.26, 0.4, 0.07, { skin: 'planks', low: 0.5 })); });
  for (let r = 0; r < 6; r++) for (let i = 0; i < 9 - (r >> 1); i++) { const q = rng.range(0.055, 0.08); k.bar([-1.15 + i * 0.165 + (r & 1) * 0.08, 0.09 + r * 0.14, z + 0.10], [-1.15 + i * 0.165 + (r & 1) * 0.08, 0.09 + r * 0.14, z + 0.10 + rng.range(0.34, 0.42)], q, q, { sides: 6, colour: tint(0x7a6248, rng.range(0.8, 1.2)), capSkin: 'end' }); }
}

/**
 * Bork's van, parked with the hatch toward the road (its -X side) and the nose along -Z.
 * @param {import('./kit.js').Kit} k dull parts @param {import('./kit.js').Kit} s shiny parts
 */
export function van(k, s) {
  const W = 1.76, L = 4.5, x = W / 2, z = L / 2, floor = 0.36, belt = 1.18, roof = 2.08, cream = tint(0xd9ceb0), red = tint(0x9c2f22), nose = -z, side = uvOf('van');
  const cut = (u0, u1, v0, v1) => [side[0] + (side[2] - side[0]) * u0, side[1] + (side[3] - side[1]) * v0, side[0] + (side[2] - side[0]) * u1, side[1] + (side[3] - side[1]) * v1];
  // the box behind the cab: painted sides, both reading left to right
  const cab = nose + 1.35;
  s.quad([-x, floor, cab], [-x, floor, z], [-x, roof, z], [-x, roof, cab], cut(0, 1, 0, 1)); s.quad([x, floor, z], [x, floor, cab], [x, roof, cab], [x, roof, z], cut(0, 1, 0, 1));
  s.quad([-x, floor, nose + 0.12], [-x, floor, cab], [-x, belt, cab], [-x, belt, nose + 0.05], uvOf('plain'), red); s.quad([x, floor, cab], [x, floor, nose + 0.12], [x, belt, nose + 0.05], [x, belt, cab], uvOf('plain'), red);
  s.quad([-x, belt, nose + 0.05], [-x, belt, cab], [-x + 0.06, roof, cab], [-x + 0.06, roof, nose + 0.62], uvOf('plain'), cream); s.quad([x, belt, cab], [x, belt, nose + 0.05], [x - 0.06, roof, nose + 0.62], [x - 0.06, roof, cab], uvOf('plain'), cream);
  for (const e of [-1, 1]) { const g = x + 0.012, a = [e * g, belt + 0.06, nose + 0.24], b = [e * g, belt + 0.06, cab - 0.12], c = [e * (g - 0.05), roof - 0.2, cab - 0.12], d = [e * (g - 0.05), roof - 0.2, nose + 0.66]; if (e < 0) s.quad(a, b, c, d, uvOf('glass')); else s.quad(b, a, d, c, uvOf('glass')); }
  // face
  s.quad([x, floor, nose + 0.12], [-x, floor, nose + 0.12], [-x, belt, nose + 0.05], [x, belt, nose + 0.05], uvOf('plain'), red);
  s.quad([x, belt, nose + 0.05], [-x, belt, nose + 0.05], [-x + 0.06, roof, nose + 0.62], [x - 0.06, roof, nose + 0.62], uvOf('plain'), cream);
  s.quad([x - 0.12, belt + 0.07, nose + 0.075], [-x + 0.12, belt + 0.07, nose + 0.075], [-x + 0.16, roof - 0.16, nose + 0.50], [x - 0.16, roof - 0.16, nose + 0.50], uvOf('glass'));
  for (const e of [-1, 1]) { k.bar([e * 0.62, 0.80, nose + 0.10], [e * 0.62, 0.80, nose + 0.03], 0.115, 0.115, { sides: 12, colour: tint(0xe8e4d4) }); k.bar([e * 0.62, 0.80, nose + 0.12], [e * 0.62, 0.80, nose + 0.045], 0.135, 0.135, { sides: 12, colour: STEEL, caps: false }); }
  // grille, plate, indicators, wipers, mirrors, handles: the small things that make it a van and not a loaf
  for (let i = 0; i < 5; i++) k.at(0, 0.70 + i * 0.05, nose + 0.075 - i * 0.004, () => k.box(0.82, 0.022, 0.03, { colour: DARK }));
  k.at(0, 0.475, nose - 0.10, () => k.box(0.52, 0.11, 0.015, { colour: tint(0xe6e2d2) })); for (let i = 0; i < 6; i++) k.at(-0.19 + i * 0.075, 0.50, nose - 0.115, () => k.box(0.045, 0.06, 0.004, { colour: DARK }));
  for (const e of [-1, 1]) {
    k.at(e * 0.76, 0.98, nose + 0.06, () => k.box(0.15, 0.07, 0.03, { colour: tint(0xe08a22) }));
    k.bar([e * 0.34 - 0.18, belt + 0.075, nose + 0.055], [e * 0.34 + 0.22, belt + 0.33, nose + 0.205], 0.008, 0.006, { sides: 4, colour: DARK });
    k.bar([e * x, belt + 0.12, nose + 0.30], [e * (x + 0.17), belt + 0.20, nose + 0.24], 0.010, 0.010, { sides: 5, colour: DARK }); k.at(e * (x + 0.19), belt + 0.10, nose + 0.24, () => k.box(0.11, 0.22, 0.045, { colour: DARK }));
    k.at(e * (x + 0.012), belt - 0.12, cab - 0.24, () => k.box(0.02, 0.028, 0.12, { colour: STEEL }));
    for (const zz of [nose + 0.28, cab - 0.05]) k.quad([e * (x + 0.004), floor + 0.1, zz - e * 0.006], [e * (x + 0.004), floor + 0.1, zz + e * 0.006], [e * (x + 0.004), belt, zz + e * 0.006], [e * (x + 0.004), belt, zz - e * 0.006], uvOf('rubber'), DARK);
    k.at(e * (x - 0.12), 0.86, z + 0.005, () => k.box(0.12, 0.24, 0.02, { colour: tint(0xa8261a) }));
  }
  // and on the roof, the reason anybody stops
  const meat = tint(0xa4482a), bun = tint(0xc98f4c), curve = (t) => [Math.sin(t * 2.6) * 0.06, roof + 0.47 - 0.10 * t * t * 2.2, 0.35 + t * 0.98];
  for (const e of [-0.6, 0.6]) k.bar([0, roof, 0.35 + e], [0, roof + 0.34, 0.35 + e], 0.03, 0.03, { sides: 6, colour: STEEL });
  for (const e of [-1, 1]) for (let i = 0; i < 8; i++) { const t0 = -0.86 + i * 0.215, t1 = t0 + 0.215, w = (t) => 0.07 + 0.13 * Math.sqrt(Math.max(0, 1 - (t / 0.9) ** 4)), a = curve(t0), b = curve(t1); k.bar([a[0] + e * 0.13, a[1] - 0.10, a[2]], [b[0] + e * 0.13, b[1] - 0.10, b[2]], w(t0), w(t1), { sides: 9, colour: bun, caps: i === 0 || i === 7 }); }
  for (let i = 0; i < 10; i++) { const t0 = -1.05 + i * 0.21, t1 = t0 + 0.21, w = (t) => 0.02 + 0.115 * Math.sqrt(Math.max(0, 1 - (t / 1.06) ** 6)), a = curve(t0), b = curve(t1); s.bar(a, b, w(t0), w(t1), { sides: 10, colour: meat, caps: i === 0 || i === 9 }); }
  for (let i = 0; i < 22; i++) { const t0 = -0.88 + i * 0.08, t1 = t0 + 0.08, a = curve(t0), b = curve(t1); s.bar([a[0] + 0.055 * Math.sin(i * 1.9), a[1] + 0.128, a[2]], [b[0] + 0.055 * Math.sin((i + 1) * 1.9), b[1] + 0.128, b[2]], 0.017, 0.017, { sides: 5, colour: tint(0xe0b020) }); }
  // tail, roof, underside
  s.quad([-x, floor, z], [x, floor, z], [x, roof, z], [-x, roof, z], uvOf('back'), cream);
  s.quad([-x + 0.06, roof, z], [x - 0.06, roof, z], [x - 0.06, roof + 0.07, nose + 0.8], [-x + 0.06, roof + 0.07, nose + 0.8], uvOf('plain'), cream); s.quad([-x + 0.06, roof + 0.07, nose + 0.8], [x - 0.06, roof + 0.07, nose + 0.8], [x - 0.06, roof, nose + 0.62], [-x + 0.06, roof, nose + 0.62], uvOf('plain'), cream);
  k.quad([-x, floor, nose + 0.12], [x, floor, nose + 0.12], [x, floor, z], [-x, floor, z], uvOf('rubber'), DARK);
  for (const zz of [nose - 0.03, z - 0.05]) k.at(0, 0.36, zz, () => k.box(W + 0.04, 0.15, 0.12, { skin: 'metal', colour: STEEL }));
  for (const e of [-1, 1]) for (const zz of [nose + 0.78, z - 0.95]) { k.bar([e * (x - 0.24), 0.31, zz], [e * (x + 0.015), 0.31, zz], 0.31, 0.31, { sides: 16, skin: 'rubber', capSkin: 'tyre' }); }
  // open hatch: a dark hole, a counter, an awning, and the price list
  const a = -0.35, b = 1.45, lo = 1.12, hi = 1.88;
  k.quad([-x - 0.012, lo, a], [-x - 0.012, lo, b], [-x - 0.012, hi, b], [-x - 0.012, hi, a], uvOf('glass'), [0.10, 0.085, 0.06]);
  k.at(-x - 0.16, lo - 0.05, (a + b) / 2, () => k.box(0.34, 0.045, b - a + 0.1, { skin: 'planks' }));
  const cloth = uvOf('awning'); k.quad([-x - 0.95, hi - 0.16, a - 0.1], [-x - 0.95, hi - 0.16, b + 0.1], [-x, hi + 0.12, b + 0.1], [-x, hi + 0.12, a - 0.1], cloth); k.quad([-x - 0.95, hi - 0.17, b + 0.1], [-x - 0.95, hi - 0.17, a - 0.1], [-x, hi + 0.11, a - 0.1], [-x, hi + 0.11, b + 0.1], cloth, [0.5, 0.5, 0.5]);
  k.quad([-x - 0.95, hi - 0.34, a - 0.1], [-x - 0.95, hi - 0.34, b + 0.1], [-x - 0.95, hi - 0.16, b + 0.1], [-x - 0.95, hi - 0.16, a - 0.1], cloth); k.quad([-x - 0.952, hi - 0.34, b + 0.1], [-x - 0.952, hi - 0.34, a - 0.1], [-x - 0.952, hi - 0.16, a - 0.1], [-x - 0.952, hi - 0.16, b + 0.1], cloth);
  for (const e of [a - 0.06, b + 0.06]) k.bar([-x - 0.93, hi - 0.18, e], [-x, hi - 0.42, e], 0.012, 0.012, { sides: 5, colour: STEEL });
  k.at(-x - 0.03, 1.22, a - 0.36, () => k.box(0.42, 0.52, 0.02, { front: 'menu', skin: 'planks' }), { yaw: -Math.PI / 2 });
  // sauce, mustard, paper cups
  for (const [i, c] of [[0, 0xb02a1c], [1, 0xd0a21c]]) k.at(-x - 0.24, lo, 0.2 + i * 0.1, () => k.turned([[0, 0.026, 0.026, tint(c)], [0.13, 0.026, 0.026, tint(c)], [0.17, 0.008, 0.008, tint(c)]], 8));
}

/** Points across the road for a line thrown down in lime: a ribbon that follows the camber. uv = metres, colour green = across the line. */
export function limeLine(k, stage, s, checkered) {
  const at = stage.at(s, { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }), half = at.width / 2 - 0.12, deep = checkered ? 0.6 : 0.26, n = 30, rows = checkered ? 3 : 1, up = { x: 0, y: 1, z: 0 }, first = k.p.length / 3;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
    const lat = -half + (2 * half * i) / n, d = (j / rows - 0.5) * deep, x = at.x + Math.cos(at.yaw) * lat - Math.sin(at.yaw) * d, z = at.z - Math.sin(at.yaw) * lat - Math.cos(at.yaw) * d;
    stage.normalAt(x, z, up);
    k.vertex(x, stage.heightAt(x, z) + 0.022, z, up.x, up.y, up.z, lat, d, [1, j / rows, checkered ? 1 : 0]);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = first + j * (n + 1) + i, b = a + n + 1; k.i.push(a, a + 1, b, a + 1, b + 1, b); }
}

/** Wooden stake. */
export function stake(k, x, y, z, tall, seed) { const r = new Rng(seed); k.bar([x, y - 0.25, z], [x + r.gauss() * 0.03, y + tall, z + r.gauss() * 0.03], 0.02, 0.018, { sides: 5, skin: 'planks', colour: POLE }); }
