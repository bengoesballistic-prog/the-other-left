// What people have put into the snow: cabins with smoke over them, firewood, fires in oil drums, fishing huts on the ice
// and their owners. Everything stands where stage.props says.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, lerp, noise2, TAU } from '../../../core/math.js';
import { litMaterial, shadeOf } from '../../forest/shade.js';
import { Kit, tint } from '../../props/kit.js';
import { paintText } from '../../props/lettering.js';
import { SNOW_LIGHT } from './light.js';

/** What a surface is made of, told to the shader through uv.x: whole hundreds say what, the rest are metres */
const M = { paint: 0, boards: 100, snow: 200, glow: 300, end: 400, picture: 500, metal: 600 };
const RED = tint(0x7a1d17), DARK_RED = tint(0x571612), TRIM = tint(0xe9e4d8), WOOD = tint(0x6f5a45), OLD = tint(0x57493c), IRON = tint(0x2b2a2a), SNOW = [0.87, 0.89, 0.93];

/** @typedef {number[]} P */
/** A flat wall between four corners (counter-clockwise from bottom left), measured in metres so that boards stay as wide as boards */
function wall(/** @type {Kit} */ k, /** @type {P} */ a, /** @type {P} */ b, /** @type {P} */ c, /** @type {P} */ d, what = M.boards, colour = RED, low = 1) {
  const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  k.quad(a, b, c, d, [what + 1, 0, what + 1 + w, h], colour, [low, low, 1, 1]);
}
/** A box standing on y = 0, with the same measure */
function crate(k, w, h, d, what = M.boards, colour = WOOD, low = 1) {
  const x = w / 2, z = d / 2;
  wall(k, [-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], what, colour, low); wall(k, [x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z], what, colour, low);
  wall(k, [x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z], what, colour, low); wall(k, [-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z], what, colour, low);
  wall(k, [-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z], what, colour); wall(k, [-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], what, colour, low);
}
/**
 * Snow lying on something: a pillow over the slope from a (low edge, left) along b (low edge, right) up to the height of `top`, rounded at every edge.
 * at(u, v) says where the surface under it is, u and v 0..1.
 */
function pillow(k, at, thick, seed, nu = 12, nv = 7, soft = 0.16) {
  const first = k.p.length / 3, P = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    // the outermost rows hang over the edge and close the side
    const u = i === 0 || i === nu ? (i ? 1 : 0) : (i - 0.5) / (nu - 1), v = j === 0 || j === nv ? (j ? 1 : 0) : (j - 0.5) / (nv - 1), rim = i === 0 || i === nu || j === 0 || j === nv, p = at(u, v);
    const e = Math.min(u, 1 - u) / soft, f = Math.min(v, 1 - v) / soft, round = Math.sqrt(Math.min(1, 0.32 + e)) * Math.sqrt(Math.min(1, 0.32 + f));
    P.push([p[0], p[1] + (rim ? -0.05 : thick * round * (1 + 0.22 * noise2(p[0] * 0.9, p[2] * 0.9, seed) + 0.1 * noise2(p[0] * 2.7, p[2] * 2.7, seed + 1))), p[2]]);
  }
  const row = nu + 1, q = (i, j) => P[Math.min(nv, Math.max(0, j)) * row + Math.min(nu, Math.max(0, i))];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const a = q(i - 1, j), b = q(i + 1, j), c = q(i, j - 1), d = q(i, j + 1), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (n[1] < 0) n = n.map((x) => -x);
    const l = Math.hypot(...n) || 1, p = q(i, j); k.vertex(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, M.snow + 1 + p[0], p[2] + 40, SNOW);
  }
  const flip = (() => { const a = P[0], b = P[1], c = P[row], y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); return y > 0; })();
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = first + j * row + i, b = a + row; if (flip) k.i.push(a, a + 1, b, a + 1, b + 1, b); else k.i.push(a, b, a + 1, a + 1, b, b + 1); }
}
/** A window with somebody at home. On the +z side of where it is built */
function windowAt(k, x, y, z, w = 0.9, h = 0.95) {
  k.at(x, y, z, () => {
    k.quad([-w / 2, 0, 0.02], [w / 2, 0, 0.02], [w / 2, h, 0.02], [-w / 2, h, 0.02], [M.glow + 1, 0, M.glow + 2, 1], [1, 1, 1]);
    for (const [cx, cy, cw, ch] of [[0, -0.09, w + 0.26, 0.11], [0, h, w + 0.26, 0.11], [-w / 2 - 0.06, 0, 0.12, h], [w / 2 + 0.06, 0, 0.12, h], [0, 0, 0.045, h], [0, h * 0.52, w, 0.04]]) k.at(cx, cy, 0.03, () => crate(k, cw, ch, 0.06, M.paint, TRIM));
    pillow(k, (u, v) => [(u - 0.5) * (w + 0.24), 0.02, 0.02 + v * 0.13], 0.09, 3, 5, 3, 0.3);
  });
}
/** Snow along the top edge of a board across the road, y m up. It has slid off here and there */
function cap(k, p, y) {
  const wide = p.len + 0.3, rng = new Rng(p.seed);
  for (let x = -wide / 2; x < wide / 2 - 0.5;) { const long = Math.min(wide / 2 - x, rng.range(1.4, 3.6)); pillow(k, (u, v) => [lerp(x - 0.04, x + long, u), y, lerp(0.09, 0.31, v)], rng.range(0.13, 0.24), p.seed + Math.round(x * 9), Math.ceil(long * 4), 4, 0.12); x += long + rng.range(0.02, 0.45); }
}
/** Gable roof with its ridge along x: boards underneath, a winter's snow on top */
function roof(k, L, W, eave, ridge, over, thick, seed, colour = OLD) {
  const x = L / 2 + over, z = W / 2 + over, low = eave - over * (ridge - eave) / (W / 2);
  for (const s of [-1, 1]) {
    const a = [-s * x, low, s * z], b = [s * x, low, s * z], c = [s * x, ridge, 0], d = [-s * x, ridge, 0];
    wall(k, a, b, c, d, M.boards, colour); wall(k, b.map((v, i) => v - (i === 1 ? 0.08 : 0)), a.map((v, i) => v - (i === 1 ? 0.08 : 0)), d.map((v, i) => v - (i === 1 ? 0.08 : 0)), c.map((v, i) => v - (i === 1 ? 0.08 : 0)), M.boards, tint(0x3a2c24));
    // the boards along the gable
    for (const e of [-1, 1]) k.bar([e * x, low - 0.03, s * z], [e * x, ridge - 0.02, 0], 0.07, 0.07, { sides: 4, colour: TRIM });
  }
  // one blanket over both slopes, hanging over the eaves
  pillow(k, (u, v) => { const zz = lerp(-z - 0.12, z + 0.12, v), t = Math.abs(zz) / z; return [lerp(-x - 0.1, x + 0.1, u), lerp(ridge - 0.12 * Math.exp(-((t / 0.16) ** 2)), low, t), zz]; }, thick, seed, 16, 14, 0.10);
}
function icicles(k, L, y, z, seed) {
  const rng = new Rng(seed);
  for (let x = -L / 2; x < L / 2; x += rng.range(0.07, 0.34)) { const long = 0.06 + 0.42 * rng.next() ** 2.5; k.bar([x, y, z], [x + rng.gauss() * 0.01, y - long, z], 0.016 + long * 0.03, 0.002, { sides: 5, colour: [0.62, 0.74, 0.85], caps: false }); }
}

const BUILD = {
  /** Where somebody lives: dark red boards, white corners, light in the windows. The wall you see when you come up the road is +z */
  lodge(k, p, out) {
    const L = 7.5, W = 5.2, H = 2.6, x = L / 2, z = W / 2;
    k.at(0, -0.9, 0, () => crate(k, L + 0.1, 1.15, W + 0.1, M.metal, tint(0x6d6c69), 0.6));
    k.at(0, 0.2, 0, () => {
      wall(k, [-x, 0, z], [x, 0, z], [x, H, z], [-x, H, z]); wall(k, [x, 0, -z], [-x, 0, -z], [-x, H, -z], [x, H, -z]);
      for (const s of [-1, 1]) { wall(k, [s * x, 0, s * z], [s * x, 0, -s * z], [s * x, H, -s * z], [s * x, H, s * z]); wall(k, [s * x, H, s * z], [s * x, H, -s * z], [s * x, H + 1.95, -0.001 * s], [s * x, H + 1.95, 0.001 * s], M.boards, DARK_RED); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.at(sx * x, 0, sz * z, () => crate(k, 0.16, H, 0.16, M.paint, TRIM));
      windowAt(k, -2.4, 0.95, z); windowAt(k, 2.35, 0.95, z);
      for (const s of [-1, 1]) k.at(s * x, 0, 0, () => { windowAt(k, 0, 0.95, 0); windowAt(k, 0, H + 0.45, 0, 0.6, 0.6); }, { yaw: s * Math.PI / 2 });
      k.at(-0.1, 0, z + 0.03, () => { crate(k, 1.0, 2.02, 0.08, M.boards, tint(0x2f4a3c)); for (const [cx, w] of [[-0.56, 0.12], [0.56, 0.12]]) k.at(cx, 0, 0.02, () => crate(k, w, 2.1, 0.1, M.paint, TRIM)); k.at(0, 2.06, 0.02, () => crate(k, 1.24, 0.13, 0.1, M.paint, TRIM)); });
      // porch roof, a step that is swept, a pair of skis and a shovel
      k.at(-0.1, 2.3, z, () => { wall(k, [-1, 0, 1.25], [1, 0, 1.25], [1, 0.45, 0], [-1, 0.45, 0], M.boards, OLD); wall(k, [1, -0.06, 1.25], [-1, -0.06, 1.25], [-1, 0.39, 0], [1, 0.39, 0], M.boards, tint(0x3a2c24)); pillow(k, (u, v) => [lerp(-1.1, 1.1, u), lerp(0, 0.45, v), lerp(1.36, 0.02, v)], 0.34, p.seed + 5, 8, 6, 0.2); });
      for (const s of [-0.95, 0.75]) k.at(s, -0.2, z + 1.15, () => crate(k, 0.1, 2.5, 0.1, M.paint, TRIM));
      k.at(-0.1, -0.35, z + 0.75, () => crate(k, 1.7, 0.4, 1.4, M.boards, WOOD));
      for (const [q, c] of [[1.05, 0x2f5f8a], [1.17, 0x2f5f8a]]) k.bar([q, -0.2, z + 0.30], [q + 0.05, 1.75, z + 0.06], 0.035, 0.028, { sides: 4, colour: tint(c) });
      k.bar([1.42, -0.2, z + 0.34], [1.38, 1.05, z + 0.08], 0.018, 0.018, { sides: 5, colour: WOOD }); k.at(1.43, -0.25, z + 0.36, () => crate(k, 0.3, 0.36, 0.03, M.metal, tint(0x9aa0a4)));
      roof(k, L, W, H, H + 1.95, 0.55, 0.62, p.seed);
      icicles(k, L + 0.6, H - 0.42, z + 0.56, p.seed + 2);
      k.at(-1.7, H + 1.3, -0.7, () => { crate(k, 0.7, 1.55, 0.62, M.metal, tint(0x7c6a5c)); pillow(k, (u, v) => [(u - 0.5) * 0.8, 1.55, (v - 0.5) * 0.7], 0.12, p.seed + 7, 5, 5, 0.3); });
    });
    out.smoke(p, -1.7, 4.75, -0.7, 1);
  },
  /** A grey hay barn that has stood through more winters than anybody has counted */
  barn(k, p) {
    const L = 9, W = 6, H = 2.7, x = L / 2, z = W / 2, grey = tint(0x5d5147);
    k.at(0, -0.4, 0, () => {
      wall(k, [-x, 0, z], [x, 0, z], [x, H, z], [-x, H, z], M.boards, grey); wall(k, [x, 0, -z], [-x, 0, -z], [-x, H, -z], [x, H, -z], M.boards, grey);
      for (const s of [-1, 1]) { wall(k, [s * x, 0, s * z], [s * x, 0, -s * z], [s * x, H, -s * z], [s * x, H, s * z], M.boards, grey); wall(k, [s * x, H, s * z], [s * x, H, -s * z], [s * x, H + 2.1, -0.001 * s], [s * x, H + 2.1, 0.001 * s], M.boards, tint(0x4d433b)); }
      k.at(0.6, 0.3, z + 0.05, () => { crate(k, 2.4, 2.2, 0.08, M.boards, tint(0x463a31)); k.bar([-1.1, 0.2, 0.06], [1.1, 2.0, 0.06], 0.06, 0.06, { sides: 4, colour: OLD }); });
      roof(k, L, W, H, H + 2.1, 0.5, 0.75, p.seed); icicles(k, L, H - 0.42, z + 0.5, p.seed);
      // drifted up on the side the wind comes from
      pillow(k, (u, v) => [lerp(-x - 0.6, x + 0.9, u), lerp(1.05, 0.2, v), lerp(-z + 0.2, -z - 1.9, v)], 0.55, p.seed + 3, 12, 5, 0.3);
    });
  },
  /** A hut on runners, dragged out here in December and collected, usually, in March */
  hut(k, p, out) {
    const L = 2.3, W = 1.95, H = 2.0, x = L / 2, z = W / 2, colour = tint([0x2f6f8f, 0xc79a2a, 0x8d2a1e][p.paint || 0]);
    for (const s of [-1, 1]) k.at(0, 0, s * (z - 0.12), () => { crate(k, L + 0.7, 0.13, 0.11, M.boards, OLD); k.bar([x + 0.33, 0.06, 0], [x + 0.62, 0.30, 0], 0.055, 0.05, { sides: 5, colour: OLD }); });
    k.at(0, 0.14, 0, () => {
      wall(k, [-x, 0, z], [x, 0, z], [x, H, z], [-x, H, z], M.boards, colour); wall(k, [x, 0, -z], [-x, 0, -z], [-x, H + 0.32, -z], [x, H + 0.32, -z], M.boards, colour);
      for (const s of [-1, 1]) wall(k, [s * x, 0, s * z], [s * x, 0, -s * z], [s * x, H + (s > 0 ? 0.32 : 0), -s * z], [s * x, H + (s > 0 ? 0 : 0.32), s * z], M.boards, colour);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.at(sx * x, 0, sz * z, () => crate(k, 0.09, H + (sz < 0 ? 0.3 : 0), 0.09, M.paint, TRIM));
      windowAt(k, 0.45, 1.0, z, 0.5, 0.5); k.at(-0.55, 0.02, z + 0.02, () => crate(k, 0.68, 1.75, 0.05, M.boards, tint(0xd8d0bd))); k.at(x, 0, 0, () => windowAt(k, 0, 1.0, 0, 0.55, 0.5), { yaw: Math.PI / 2 });
      wall(k, [-x - 0.2, H - 0.02, z + 0.25], [x + 0.2, H - 0.02, z + 0.25], [x + 0.2, H + 0.38, -z - 0.2], [-x - 0.2, H + 0.38, -z - 0.2], M.metal, tint(0x6e7478));
      wall(k, [x + 0.2, H - 0.06, z + 0.25], [-x - 0.2, H - 0.06, z + 0.25], [-x - 0.2, H + 0.34, -z - 0.2], [x + 0.2, H + 0.34, -z - 0.2], M.boards, OLD);
      pillow(k, (u, v) => [lerp(-x - 0.25, x + 0.25, u), lerp(H, H + 0.4, v), lerp(z + 0.3, -z - 0.25, v)], 0.17, p.seed, 8, 7, 0.16);
      k.bar([-0.6, H, -0.4], [-0.6, H + 0.95, -0.4], 0.055, 0.055, { sides: 8, colour: IRON }); k.bar([-0.6, H + 1.0, -0.4], [-0.6, H + 1.08, -0.4], 0.12, 0.02, { sides: 8, colour: IRON });
    });
    // blown up against it
    pillow(k, (u, v) => [lerp(-x - 0.7, x + 0.2, u), lerp(0.02, 0.0, v), lerp(-z + 0.2, -z - 1.3, v)], 0.34, p.seed + 1, 8, 5, 0.4);
    out.smoke(p, -0.6, 3.25, -0.4, 0.55);
  },
  /** Somebody on a bucket next to a hole. Has not moved since we got here */
  angler(k, p) {
    const rng = new Rng(p.seed), coat = tint(rng.pick([0x2d4a35, 0x7a2f1c, 0x24395c, 0x4a4238])), pants = tint(0x24262c), hat = tint(rng.pick([0xb5371f, 0xd0a23a, 0x3c5f7a])), skin = tint(0xc98d6e);
    // hole, slush round it, a line down into the dark
    k.at(0, 0.012, -0.85, () => { k.turned([[0.03, 0.34, 0.34, SNOW], [0.045, 0.22, 0.22, [0.55, 0.66, 0.76]], [0.0, 0.125, 0.125, [0.01, 0.02, 0.03]]], 14, 'plain', true); });
    k.turned([[0, 0.15, 0.15, tint(0xd8d4c8)], [0.36, 0.18, 0.18, tint(0xd8d4c8)], [0.38, 0.17, 0.17, tint(0xd8d4c8)]], 12);
    k.at(0, 0.36, 0.02, () => {
      k.at(0, 0, 0, () => k.turned([[-0.02, 0.21, 0.19, coat], [0.1, 0.25, 0.21, coat], [0.3, 0.235, 0.18, coat], [0.5, 0.235, 0.165, coat], [0.62, 0.15, 0.125, coat], [0.66, 0.09, 0.09, coat]], 12), { pitch: -0.2 });
      k.at(0, 0.72, -0.17, () => { k.turned([[-0.09, 0.075, 0.08, skin], [0, 0.092, 0.105, skin], [0.08, 0.09, 0.105, skin]], 10); k.turned([[0.03, 0.105, 0.12, hat], [0.12, 0.10, 0.115, hat], [0.19, 0.06, 0.07, hat], [0.22, 0.03, 0.03, hat], [0.27, 0.035, 0.035, TRIM], [0.3, 0.01, 0.01, TRIM]], 10); }, { pitch: -0.32 });
      for (const s of [-1, 1]) {
        k.bar([s * 0.12, 0.02, -0.05], [s * 0.2, 0.09, -0.48], 0.095, 0.075, { sides: 8, colour: pants }); k.bar([s * 0.2, 0.09, -0.47], [s * 0.2, -0.27, -0.5], 0.075, 0.07, { sides: 8, colour: pants }); k.at(s * 0.2, -0.36, -0.56, () => crate(k, 0.12, 0.13, 0.31, M.paint, IRON));
        k.bar([s * 0.23, 0.5, -0.09], [s * 0.27, 0.24, -0.24], 0.065, 0.055, { sides: 7, colour: coat }); k.bar([s * 0.27, 0.24, -0.24], [s * 0.05, 0.22, -0.47], 0.055, 0.047, { sides: 7, colour: coat }); k.bar([s * 0.05, 0.22, -0.46], [0, 0.22, -0.54], 0.048, 0.04, { sides: 6, colour: IRON });
      }
      k.bar([0, 0.21, -0.5], [0, 0.30, -0.86], 0.011, 0.005, { sides: 5, colour: tint(0xc27a2a) }); k.bar([0, 0.30, -0.86], [0, -0.35, -0.86], 0.0022, 0.0022, { sides: 3, colour: IRON, caps: false });
    });
    // the drill, and what has been caught so far: one
    k.at(0.62, 0, -0.5, () => { k.bar([0, 0, 0], [0.05, 1.05, 0.05], 0.022, 0.022, { sides: 6, colour: tint(0xb5371f) }); k.bar([0.05, 1.05, 0.05], [0.24, 1.08, 0.05], 0.018, 0.018, { sides: 5, colour: IRON }); k.turned([[0, 0.06, 0.06, tint(0x8c9296)], [0.42, 0.06, 0.06, tint(0x8c9296)]], 8); });
    k.at(-0.55, 0.02, -0.6, () => k.turned([[0, 0.01, 0.03, tint(0x59685c)], [0.03, 0.05, 0.16, tint(0x59685c)], [0.055, 0.02, 0.12, tint(0x86917a)]], 8), { yaw: 0.6 });
  },
  /** An oil drum with holes in it and half a pallet burning inside */
  drum(k, p, out) {
    const rust = tint(0x5b3524), dark = tint(0x34221b);
    k.turned([[-0.05, 0.29, 0.29, dark], [0.28, 0.29, 0.29, rust], [0.30, 0.305, 0.305, rust], [0.32, 0.29, 0.29, rust], [0.58, 0.29, 0.29, rust], [0.60, 0.305, 0.305, rust], [0.62, 0.29, 0.29, dark], [0.88, 0.29, 0.29, dark], [0.90, 0.305, 0.305, dark], [0.89, 0.265, 0.265, dark], [0.66, 0.26, 0.26, [0.9, 0.35, 0.08]]], 14, 'plain', true);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + 0.2, y = 0.14 + 0.27 * (i % 3), c = Math.cos(a), s = Math.sin(a), r = 0.296, w = 0.032; k.quad([c * r - s * -w, y, s * r + c * -w], [c * r - s * w, y, s * r + c * w], [c * r - s * w, y + 0.075, s * r + c * w], [c * r - s * -w, y + 0.075, s * r + c * -w], [M.glow + 11, 0, M.glow + 12, 1], [1, 0.42, 0.1]); }
    const rng = new Rng(p.seed); for (let i = 0; i < 4; i++) { const a = rng.next() * TAU; k.bar([Math.cos(a) * 0.1, 0.6, Math.sin(a) * 0.1], [Math.cos(a) * 0.3, rng.range(1.0, 1.25), Math.sin(a) * 0.3], 0.028, 0.024, { sides: 4, colour: i & 1 ? tint(0x2a1d15) : WOOD }); }
    // trodden and thawed round it
    k.turned([[0.012, 1.25, 1.25, SNOW], [0.03, 0.85, 0.85, [0.60, 0.63, 0.68]], [0.034, 0.48, 0.48, [0.16, 0.15, 0.15]], [0.036, 0.2, 0.2, [0.05, 0.045, 0.04]]], 18, 'plain', false);
    out.fire(p, 0.86);
  },
  woodpile(k, p) {
    const rng = new Rng(p.seed), L = p.len;
    for (let r = 0; r < 8; r++) for (let x = -L / 2 + (r & 1) * 0.08; x < L / 2; x += 0.155) {
      const q = rng.range(0.058, 0.083), z = rng.range(-0.05, 0.05), c = tint(0x7f6448, rng.range(0.75, 1.2)); const first = k.p.length / 3;
      k.bar([x, 0.08 + r * 0.138, -0.27 + z], [x, 0.08 + r * 0.138, 0.27 + z], q, q, { sides: 6, colour: c });
      // the sawn ends are pale, and have rings
      for (let i = first + 14; i < k.p.length / 3; i++) { k.uv[i * 2] = M.end + 5 + (k.p[i * 3] - 0) % 1; k.c[i * 3] = 0.62; k.c[i * 3 + 1] = 0.44; k.c[i * 3 + 2] = 0.27; }
    }
    for (const s of [-1, 1]) for (const z of [-0.2, 0.2]) k.bar([s * (L / 2 + 0.06), -0.3, z], [s * (L / 2 + 0.09), 1.35, z], 0.035, 0.03, { sides: 5, colour: WOOD });
    pillow(k, (u, v) => [lerp(-L / 2 - 0.12, L / 2 + 0.12, u), 1.16, lerp(-0.4, 0.4, v)], 0.3, p.seed, 12, 5, 0.2);
  },
  /** Retired co-driver */
  snowman(k, p) {
    const ball = (y, r, s) => k.at(0, y, 0, () => { const rings = []; for (let i = 0; i <= 9; i++) { const a = -Math.PI / 2 + (i / 9) * Math.PI, n = 1 + 0.05 * noise2(i * 0.7, s, p.seed); rings.push([Math.sin(a) * r * 0.94, Math.cos(a) * r * n, Math.cos(a) * r * n, SNOW]); } const first = k.p.length / 3; k.turned(rings, 14, 'plain', false); for (let i = first; i < k.p.length / 3; i++) { k.uv[i * 2] = M.snow + 20 + k.p[i * 3]; k.uv[i * 2 + 1] = k.p[i * 3 + 1] + k.p[i * 3 + 2]; } });
    ball(0.38, 0.52, 1); ball(1.08, 0.37, 2); ball(1.6, 0.255, 3);
    // helmet, open face, a peak, and the number of a car that is not here any more
    k.at(0, 1.64, 0.015, () => { k.turned([[0.02, 0.285, 0.29, tint(0xb3271c)], [0.12, 0.285, 0.29, tint(0xb3271c)], [0.121, 0.286, 0.291, TRIM], [0.17, 0.27, 0.275, TRIM], [0.171, 0.27, 0.275, tint(0xb3271c)], [0.27, 0.17, 0.175, tint(0xb3271c)], [0.31, 0.03, 0.03, tint(0xb3271c)]], 16); k.at(0, 0.03, -0.30, () => crate(k, 0.36, 0.022, 0.16, M.paint, IRON), { pitch: 0.15 }); });
    k.bar([0, 1.57, -0.24], [0.01, 1.55, -0.52], 0.035, 0.004, { sides: 7, colour: tint(0xe0701c) });
    for (const [x, y] of [[-0.085, 1.645], [0.085, 1.645]]) k.bar([x, y, -0.225], [x, y, -0.255], 0.026, 0.024, { sides: 7, colour: IRON }); for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.32; k.bar([Math.sin(a) * 0.12, 1.485 + 0.028 * Math.abs(i - 2), -0.232], [Math.sin(a) * 0.12, 1.485 + 0.028 * Math.abs(i - 2), -0.25], 0.014, 0.012, { sides: 5, colour: IRON }); }
    for (let i = 0; i < 3; i++) k.bar([0, 0.92 + i * 0.16, -0.345], [0, 0.92 + i * 0.16, -0.385], 0.024, 0.022, { sides: 6, colour: IRON });
    // one arm points left. The other arm also points left
    const twig = (/** @type {P} */ a, /** @type {P} */ b) => { k.bar(a, b, 0.018, 0.01, { sides: 4, colour: OLD }); const d = b.map((v, i) => v - a[i]); for (const [t, up] of [[0.8, 0.13], [0.86, -0.1]]) k.bar([a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t], [a[0] + d[0] * (t + 0.16), a[1] + d[1] * (t + 0.16) + up, a[2] + d[2] * (t + 0.16)], 0.009, 0.005, { sides: 3, colour: OLD }); };
    twig([-0.3, 1.15, 0], [-1.0, 1.35, -0.12]); twig([0.05, 1.2, -0.33], [-0.72, 1.02, -0.62]);
  },
  /** Chevrons on the outside of a bend: len is which way it goes, 1 = left. They look back down the road, at whoever is coming */
  arrow(k, p) {
    for (let i = 0; i < 2; i++) k.at(0, 0, -i * 5.5, () => {
      for (const x of [-0.52, 0.52]) k.at(x, -0.5, -0.05, () => crate(k, 0.07, 1.95, 0.07, M.boards, WOOD));
      const flip = (p.len || 1) > 0; k.quad([-0.75, 0.85, 0], [0.75, 0.85, 0], [0.75, 1.42, 0], [-0.75, 1.42, 0], flip ? [M.picture + 1, 0, M.picture + 1.5, 0.5] : [M.picture + 1.5, 0, M.picture + 1, 0.5], [1, 1, 1]);
      k.quad([0.75, 0.85, -0.03], [-0.75, 0.85, -0.03], [-0.75, 1.42, -0.03], [0.75, 1.42, -0.03], [M.boards + 1, 0, M.boards + 2.5, 0.57], WOOD);
      pillow(k, (u, v) => [lerp(-0.79, 0.79, u), 1.42, lerp(-0.075, 0.055, v)], 0.13, p.seed + i, 8, 3, 0.35);
    });
  },
  // what lies on the boards of props/things.js: it has been snowing since they were put up
  start(k, p) { cap(k, p, 3.25); },
  finish(k, p) { cap(k, p, 3.45); },
  sign(k, p) {
    for (const x of [-0.6, 0.6]) k.at(x, -0.5, -0.05, () => crate(k, 0.08, 2.5, 0.08, M.boards, WOOD));
    k.quad([-0.92, 1.0, 0], [0.92, 1.0, 0], [0.92, 1.92, 0], [-0.92, 1.92, 0], [M.picture + 1.5, 0, M.picture + 2, 0.5], [1, 1, 1]); k.quad([0.92, 1.0, -0.03], [-0.92, 1.0, -0.03], [-0.92, 1.92, -0.03], [0.92, 1.92, -0.03], [M.boards + 1, 0, M.boards + 2.8, 0.9], WOOD);
    pillow(k, (u, v) => [lerp(-0.98, 0.98, u), 1.92, lerp(-0.09, 0.07, v)], 0.17, p.seed, 9, 3, 0.35);
  },
};

function pictures() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  // lower left quarter: chevrons pointing left. Lower right: what the council thinks of the ice
  g.fillStyle = '#e3dccb'; g.fillRect(0, 256, 512, 256); g.fillStyle = '#a92318';
  for (let i = 0; i < 4; i++) { const x = 20 + i * 126; g.beginPath(); g.moveTo(x, 384); g.lineTo(x + 66, 262); g.lineTo(x + 130, 262); g.lineTo(x + 64, 384); g.lineTo(x + 130, 506); g.lineTo(x + 66, 506); g.fill(); }
  g.fillStyle = '#d9b23a'; g.fillRect(512, 256, 512, 256); g.strokeStyle = '#1c1a17'; g.lineWidth = 9; g.strokeRect(524, 268, 488, 232);
  paintText(g, 'ICE', 768, 322, 74, { colour: '#1c1a17', weight: 0.22, seed: 3, wobble: 0.5 });
  paintText(g, 'PROBABLY FINE', 768, 400, 44, { colour: '#1c1a17', weight: 0.19, seed: 4, wobble: 0.5, fit: 440 });
  paintText(g, 'NO STOPPING', 768, 460, 34, { colour: '#a92318', weight: 0.19, seed: 5, wobble: 0.5, fit: 400 });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const SURFACE = /* glsl */ `
  uniform mediump sampler2DArray tSnow; uniform sampler2D uSigns; varying vec2 vUv; varying vec3 vN; varying vec3 vDye;
`;
const SHADED = /* glsl */ `
  float what = floor(vUv.x / 100.0); vec2 q = vec2(vUv.x - what * 100.0, vUv.y);
  vec3 n = normalize(vN), toEye = uEye - vWorld; float far = length(toEye); toEye /= far; vec3 c = vDye; float gloss = 0.0, hollow = 1.0; vec3 glow = vec3(0.0);
  vec4 grain = texture(tSnow, vec3(q * vec2(0.9, 0.13), 0.0));
  if (what == 1.0) {
    // boards on end, every one weathered by itself
    float b = q.x / 0.155, one = floor(b), f = fract(b), tone = hash1(one * 7.7 + 3.0), seam = smoothstep(0.0, 0.05, f) * smoothstep(1.0, 0.95, f);
    vec4 wood = texture(tSnow, vec3(vec2(q.x * 2.6 + one * 0.31, q.y * 0.17 + tone), 0.0));
    c *= (0.72 + 0.36 * tone) * (0.80 + 0.40 * wood.z) * mix(mix(1.0, 0.35, smoothstep(40.0, 10.0, far)), 1.0, seam);
    // rime in the grain, low down where snow has blown against it
    c = mix(c, vec3(0.80, 0.84, 0.90), smoothstep(0.55, 0.9, wood.a + 0.5 * smoothstep(0.7, 0.0, q.y) - 0.18) * 0.8);
  } else if (what == 2.0) {
    vec4 a = texture(tSnow, vec3(vWorld.xz / 1.6 + vWorld.y * 0.3, 0.0)), b = texture(tSnow, vec3(vWorld.zx / 4.0, 0.0));
    n = normalize(n - vec3(a.x * 2.0 - 1.0, 0.0, a.y * 2.0 - 1.0) * 0.55 - vec3(b.x * 2.0 - 1.0, 0.0, b.y * 2.0 - 1.0) * 0.6); hollow = 0.85 + 0.22 * a.z;
    glow += sunColour() * flakes(vWorld, n, toEye, far) * nearSun(1.0).x * 1.8;
  } else if (what == 3.0) {
    // somebody has a lamp on, and curtains
    vec2 w = vec2(fract(q.x), q.y);
    if (q.x > 10.0) glow = c * 5.0; else { vec3 room = mix(vec3(1.0, 0.52, 0.17), vec3(1.0, 0.78, 0.42), smoothstep(0.75, 0.1, distance(w, vec2(0.6, 0.62)))); float curtain = smoothstep(0.30, 0.24, w.x) + smoothstep(0.72, 0.78, w.x); glow = room * mix(1.15, 0.45 + 0.12 * sin(w.x * 90.0), min(1.0, curtain)); gloss = 0.8; }
    c = vec3(0.03);
  } else if (what == 4.0) c *= 0.8 + 0.4 * grain.z;
  else if (what == 5.0) { c = texture2D(uSigns, q - vec2(1.0, 0.0)).rgb * (0.8 + 0.3 * grain.z); }
  else if (what == 6.0) c *= 0.7 + 0.5 * texture(tSnow, vec3(q * 0.9, 2.0)).z;
  vec2 near = nearSun(2.0); float sun = mix(1.0, near.x, near.y);
  if (what == 2.0) gl_FragColor = vec4(snowShine(c, n, sun, 0.95, hollow), 1.0);
  else gl_FragColor = vec4(c * (max(dot(n, uSun), 0.0) * sun * sunColour() + softLight(n) * 0.9 * hollow), 1.0);
  if (gloss > 0.0) { vec3 r = reflect(-toEye, n); float e = pow(1.0 - max(dot(toEye, n), 0.0), 3.0); glow = mix(glow, vec3(0.45, 0.58, 0.78), 0.12 + 0.6 * e) + sunColour() * sun * pow(max(dot(r, uSun), 0.0), 200.0) * 3.0; }
  gl_FragColor.rgb += glow;`;

/**
 * Smoke and fire. Every puff is a card that lives on the graphics card, going round and round by itself.
 * @param {{ p: P, size: number, fire: boolean }[]} sources
 */
function createSmoke(sources, noise, sunTint) {
  const EACH = 22, seat = [], g = new THREE.InstancedBufferGeometry();
  for (const s of sources) for (let i = 0; i < EACH; i++) seat.push(...s.p, s.size, i / EACH, s.fire && i < 9 ? 1 : 0, s.fire ? 1 : 0, (i * 0.618 + s.p[0]) % 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(seat), 8); g.setAttribute('aFrom', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('aWay', new THREE.InterleavedBufferAttribute(buffer, 4, 4)); g.instanceCount = seat.length / 8;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: { value: 0 }, tNoise: { value: noise }, uSunTint: { value: sunTint } },
    vertexShader: /* glsl */ `
      attribute vec4 aFrom; attribute vec4 aWay; uniform float uTime; varying vec2 vUv; varying vec4 vHow;
      void main() {
        bool flame = aWay.y > 0.5; float life = flame ? 0.55 + 0.35 * aWay.w : 12.0 + 8.0 * aFrom.w, t = fract(uTime / life + aWay.x), size = aFrom.w;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (distance(cameraPosition, aFrom.xyz) > 260.0) return;
        vec3 p = aFrom.xyz; float grow;
        if (flame) { p += vec3(sin(aWay.w * 40.0 + uTime * 5.0) * 0.07, t * 0.75, cos(aWay.w * 30.0 + uTime * 4.0) * 0.07); grow = 0.30 * (1.0 - 0.72 * t); }
        // no wind to speak of: it goes straight up, thinks about it, then lies down in a layer
        else { float up = 1.0 - exp(-t * 2.4); p += vec3(0.86, 0.0, 0.5) * (t * t * 7.0) * (0.3 + size) + vec3(0.0, up * 14.0 * (0.12 + 0.88 * size), 0.0) + vec3(sin(t * 7.0 + aWay.w * 6.0), 0.0, cos(t * 6.0 + aWay.w * 9.0)) * 0.3 * t * size; grow = (0.17 + 1.7 * t) * (0.3 + 0.7 * size); }
        vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += position.xy * grow * (flame ? vec2(0.7, 1.25) : vec2(1.0)); gl_Position = projectionMatrix * mv;
        vUv = position.xy; vHow = vec4(t, flame ? 1.0 : 0.0, aWay.w, aWay.z);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec4 vHow; uniform sampler2D tNoise; uniform float uTime; uniform vec3 uSunTint;
      void main() {
        float r = length(vUv), n = texture2D(tNoise, vUv * 0.16 + vec2(vHow.z * 7.0, vHow.z * 3.0 - uTime * (vHow.y > 0.5 ? 0.35 : 0.01))).r, n2 = texture2D(tNoise, vUv * 0.42 + vHow.z * 5.0).g, t = vHow.x;
        if (vHow.y > 0.5) {
          float a = smoothstep(0.95, 0.25, r + 0.9 * (n - 0.45)) * (1.0 - t); if (a < 0.01) discard;
          vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.72, 0.24), smoothstep(0.2, 0.8, a)) * 2.6 * a; gl_FragColor = vec4(c, a * 0.35);
        } else {
          float a = smoothstep(1.0, 0.1, r + 0.95 * (n - 0.5) + 0.3 * (n2 - 0.5)) * smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.2) * mix(0.62, 0.34, vHow.w); if (a < 0.004) discard;
          vec3 c = vec3(0.36, 0.46, 0.62) + uSunTint * (0.20 + 0.20 * smoothstep(-0.4, 0.8, vUv.x * 0.6 + vUv.y + n - 0.5)); c *= mix(1.0, 0.62, vHow.w); gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a); return;
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.name = 'smoke'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 9;
  return m;
}

/** @param {import('../../../types').RenderCtx} ctx @param {any} maps { snow, noise } @param {THREE.Color} sunTint @returns {import('../../../types').RenderModule} */
export function createSnowProps(ctx, maps, sunTint) {
  const { scene, stage, quality } = ctx, shade = shadeOf(scene), group = new THREE.Group(), signs = pictures(); group.name = 'snow props';
  const material = litMaterial(shade, {
    vertexHead: 'attribute vec3 color; varying vec2 vUv; varying vec3 vN; varying vec3 vDye;', vertex: 'worldPos = position; worldNormal = normal; vN = normal; vUv = uv; vDye = color;',
    fragmentHead: SNOW_LIGHT + SURFACE, fragment: SHADED, uniforms: { tSnow: { value: maps.snow }, uSigns: { value: signs } },
  });
  /** @type {any[]} */ const sources = [], still = [], mine = stage.props.filter((p) => p.kind in BUILD).sort((a, b) => a.s - b.s);
  // what stands together becomes one mesh
  let kit = new Kit(), from = -1e9;
  const close = () => { if (kit.empty) return; const m = new THREE.Mesh(kit.geometry(), material); m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = quality.shadows; m.name = 'camp'; group.add(m); still.push(m); kit = new Kit(); };
  for (const p of mine) {
    if (p.s - from > 40) { close(); from = p.s; }
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), spot = (x, y, z) => [p.x + c * x + s * z, p.y + y, p.z - s * x + c * z];
    kit.at(p.x, p.y, p.z, () => BUILD[p.kind](kit, p, { smoke: (_, x, y, z, size) => sources.push({ p: spot(x, y, z), size, fire: false }), fire: (_, y) => sources.push({ p: spot(0, y, 0), size: 0.35, fire: true }) }), { yaw: p.yaw });
  }
  close();
  const smoke = createSmoke(sources, maps.noise, sunTint);
  group.add(smoke); scene.add(group);
  const eye = new THREE.Vector3();
  return {
    update(dt, run, view, camera) {
      if (!camera) return;
      eye.setFromMatrixPosition(camera.matrixWorld);
      /** @type {any} */ (smoke.material).uniforms.uTime.value = (view?.time ?? 0) % 3600;
      for (const m of still) m.visible = m.geometry.boundingSphere.center.distanceTo(eye) - m.geometry.boundingSphere.radius < 460;
    },
    dispose() {
      scene.remove(group); for (const m of still) m.geometry.dispose();
      smoke.geometry.dispose(); /** @type {any} */ (smoke.material).dispose(); material.dispose(); signs.dispose();
    },
  };
}
