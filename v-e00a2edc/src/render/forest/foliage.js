// Every leaf in the forest: branches, ferns, grass and weeds, drawn with a 2D canvas at load time into one
// texture array. Each picture grows upward from the middle of its bottom edge.
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp01, lerp, smoothstep } from '../../core/math.js';
import { textureBytes } from './bake.js';

export const LEAF = Object.freeze({
  spruce: 0, spruceOld: 1, pine: 2, birch: 3, twig: 4, twigLichen: 5,
  fern: 6, grass: 7, straw: 8, willowherb: 9, parsley: 10, bilberry: 11,
});
const LAYERS = 12;

const TAU = Math.PI * 2;
/** @typedef {[number, number, number]} Rgb */
/** @returns {Rgb} */
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
/** @returns {Rgb} */
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** A picture in metres: x to the right from the middle, y up from the bottom edge, transparent where there is no leaf. */
class Sprite {
  constructor(size, wide, tall, ground) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(size / wide, 0, 0, -size / tall, size / 2, size);
    g.lineCap = 'round'; g.lineJoin = 'round';
    this.size = size; this.g = g;
    /** the plant's average colour, put into the empty texels so that no dark or white fringe creeps in when it is scaled down */
    this.ground = ground;
  }
  paint(rgb) { this.g.strokeStyle = this.g.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`; }
  line(x0, y0, x1, y1, width) { const { g } = this; g.lineWidth = width; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  /** Tapering curve through points [x, y]. */
  stem(pts, w0, w1) {
    for (let i = 1; i < pts.length; i++) this.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], lerp(w0, w1, (i - 0.5) / (pts.length - 1)));
  }
  /** Pointed leaf from (x, y) along angle a (0 = right, counter-clockwise). `belly` 0..1 is where it is widest. */
  leaf(x, y, a, length, width, belly = 0.4) {
    const { g } = this, c = Math.cos(a), s = Math.sin(a), px = -s * width / 2, py = c * width / 2;
    const bx = x + c * length * belly, by = y + s * length * belly, tx = x + c * length, ty = y + s * length;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + c * length * belly * 0.35 + px, y + s * length * belly * 0.35 + py, bx + px, by + py);
    g.quadraticCurveTo(lerp(bx, tx, 0.55) + px * 0.7, lerp(by, ty, 0.55) + py * 0.7, tx, ty);
    g.quadraticCurveTo(lerp(bx, tx, 0.55) - px * 0.7, lerp(by, ty, 0.55) - py * 0.7, bx - px, by - py);
    g.quadraticCurveTo(x + c * length * belly * 0.35 - px, y + s * length * belly * 0.35 - py, x, y);
    g.fill();
  }
  dot(x, y, r) { const { g } = this; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
}

/** Points along a gently bending line. */
function bend(x, y, a, length, curl, n = 6) {
  const pts = [[x, y]], step = length / n;
  for (let i = 0; i < n; i++) { a += curl / n; x += Math.cos(a) * step; y += Math.sin(a) * step; pts.push([x, y]); }
  return pts;
}
const along = (pts, t) => {
  const f = Math.min(t, 0.9999) * (pts.length - 1), i = Math.floor(f), k = f - i;
  return { x: lerp(pts[i][0], pts[i + 1][0], k), y: lerp(pts[i][1], pts[i + 1][1], k), a: Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]) };
};

/** One spruce shoot: a brown twig furred with short needles, paler toward the tip. */
function shoot(sp, rng, pts, length, age, tones) {
  sp.paint(mix(tones.wood, [30, 24, 18], 0.3)); sp.stem(pts, 0.006, 0.003);
  const n = Math.round(length / 0.0052);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const t = (i + rng.next()) / n, p = along(pts, t), side = i & 1 ? 1 : -1;
      const young = clamp01(t * 0.9 - age + rng.range(-0.25, 0.25));
      sp.paint(mix(mix(tones.dark, tones.mid, pass * 0.55 + rng.next() * 0.45), tones.young, young * (0.35 + 0.65 * pass)));
      const a = p.a + side * rng.range(0.35, 1.2) * (1 - t * 0.4), l = rng.range(0.021, 0.034) * (1 - 0.35 * t);
      sp.line(p.x, p.y, p.x + Math.cos(a) * l, p.y + Math.sin(a) * l, pass ? 0.0036 : 0.0052);
    }
  }
}

function spruce(size, rng, old) {
  const tones = old
    ? { dark: hex(0x1f2a19), mid: hex(0x3a4a28), young: hex(0x5d6a38), wood: hex(0x5a4838) }
    : { dark: hex(0x243119), mid: hex(0x43562a), young: hex(0x7b8c44), wood: hex(0x67503b) };
  const sp = new Sprite(size, 0.95, 1.9, mix(tones.dark, tones.mid, 0.6));
  const axis = bend(0, 0, Math.PI / 2 + rng.range(-0.05, 0.05), 1.84, rng.range(-0.12, 0.12), 14);
  const count = old ? 27 : 33;
  for (let i = 0; i < count; i++) {
    const t = lerp(0.05, 0.965, (i + rng.range(-0.3, 0.3)) / count), p = along(axis, t), side = i & 1 ? 1 : -1;
    if (old && rng.chance(0.14)) continue;
    const reach = 0.52 * Math.pow(1 - t, 0.66) * (0.46 + 0.54 * smoothstep(0, 0.2, t)) * rng.range(0.74, 1.08) + 0.035;
    const a = p.a - side * lerp(1.02, 0.6, t) * rng.range(0.88, 1.12);
    const pts = bend(p.x, p.y, a, reach, side * rng.range(0.1, 0.5), 5);
    // twigs of the twig first, so the main ones lie on top
    const subs = Math.round(reach / 0.052);
    for (let j = 1; j < subs; j++) {
      const u = j / subs, q = along(pts, u), s2 = j & 1 ? 1 : -1, l2 = (reach * 0.42 * (1 - u) + 0.025) * rng.range(0.7, 1.15);
      if (old && rng.chance(0.25)) continue;
      shoot(sp, rng, bend(q.x, q.y, q.a + s2 * rng.range(0.6, 0.95), l2, -s2 * 0.3, 3), l2, old ? 0.45 : 0.15, tones);
    }
    shoot(sp, rng, pts, reach, old ? 0.4 : 0.1, tones);
  }
  shoot(sp, rng, axis.slice(2), 1.6, old ? 0.5 : 0.2, tones);
  sp.paint(tones.wood); sp.stem(axis.slice(0, 10), 0.016, 0.006);
  return sp;
}

/** A pine clump: a few short boughs, each ending in brushes of long needles with sky between them. */
function pine(size, rng) {
  const dark = hex(0x2a3824), mid = hex(0x4b603c), pale = hex(0x86965c), wood = hex(0x8d5a36);
  const sp = new Sprite(size, 1.15, 1.15, mix(dark, mid, 0.55));
  const tips = [], boughs = [];
  const main = bend(0, 0, Math.PI / 2 + rng.range(-0.15, 0.15), 0.78, rng.range(-0.4, 0.4), 6);
  boughs.push([main, 0.02]);
  for (let i = 0; i < 9; i++) {
    const t = lerp(0.12, 1, i / 8), p = along(main, t), side = i & 1 ? 1 : -1, l = rng.range(0.26, 0.42) * (1.12 - 0.4 * t);
    const pts = bend(p.x, p.y, p.a + side * rng.range(0.45, 1.2), l, -side * rng.range(0.2, 0.9), 5);
    boughs.push([pts, 0.010]); tips.push([pts, 1]);
    for (let k = 0; k < 3; k++) {
      const q = along(pts, rng.range(0.3, 0.8)), twigLine = bend(q.x, q.y, q.a + (k & 1 ? 1 : -1) * rng.range(0.4, 1.1), rng.range(0.08, 0.17), 0.2, 3);
      boughs.push([twigLine, 0.006]); tips.push([twigLine, 0.8]);
    }
  }
  sp.paint(mix(wood, dark, 0.2)); for (const [pts, w] of boughs) sp.stem(pts, w, w * 0.5);
  tips.sort((a, b) => a[0][a[0].length - 1][1] - b[0][b[0].length - 1][1]);
  for (let pass = 0; pass < 2; pass++) for (const [pts, big] of tips) {
    const tone = rng.next();
    for (let i = 0; i < 44; i++) {
      const t = 1 - rng.next() ** 1.4 * 0.5, p = along(pts, t), a = p.a + rng.range(-1.35, 1.35) * (1.2 - 0.45 * t), l = rng.range(0.05, 0.082) * big;
      sp.paint(mix(mix(dark, mid, rng.next() * 0.6 + tone * 0.4), pale, pass * rng.next() ** 2 * (0.5 + tone * 0.6)));
      sp.line(p.x, p.y, p.x + Math.cos(a) * l, p.y + Math.sin(a) * l, 0.0030);
    }
  }
  return sp;
}

function birch(size, rng) {
  const deep = hex(0x44562a), mid = hex(0x6a7d38), pale = hex(0x949f56), gold = hex(0xb79d4a), wood = hex(0x4a3228);
  const sp = new Sprite(size, 1.0, 1.6, mix(deep, mid, 0.6));
  const axis = bend(0, 0, Math.PI / 2, 1.5, rng.range(-0.35, 0.35), 10), twigs = [axis];
  for (let i = 0; i < 15; i++) {
    const t = lerp(0.1, 0.95, i / 14), p = along(axis, t), side = i & 1 ? 1 : -1;
    twigs.push(bend(p.x, p.y, p.a + side * rng.range(0.4, 0.8), lerp(0.55, 0.2, t) * rng.range(0.75, 1.15), side * rng.range(-0.2, 0.5), 6));
  }
  sp.paint(wood); for (const t of twigs) sp.stem(t, t === axis ? 0.011 : 0.006, 0.003);
  for (let pass = 0; pass < 3; pass++) for (const tw of twigs) {
    const n = tw === axis ? 12 : 9;
    for (let i = 0; i < n; i++) {
      const p = along(tw, rng.range(0.12, 1)), a = p.a + rng.range(-1.5, 1.5), stalk = rng.range(0.012, 0.03);
      const x = p.x + Math.cos(a) * stalk, y = p.y + Math.sin(a) * stalk, l = rng.range(0.036, 0.058);
      const c = rng.chance(0.045) ? gold : mix(pass ? mid : deep, pale, rng.next() ** 1.6 * (pass * 0.5));
      sp.paint(c); sp.leaf(x, y, a + rng.range(-0.5, 0.5), l, l * rng.range(0.6, 0.85), 0.32);
    }
  }
  return sp;
}

/** Dead spruce branch: grey, brittle, all fine side twigs, some with wisps of beard lichen. */
function twig(size, rng, lichen) {
  const wood = hex(0x5d534a), pale = hex(0x83786c), dark = hex(0x39312a), beard = hex(0x7e8773);
  const sp = new Sprite(size, 0.9, 1.5, mix(wood, dark, 0.3));
  const axis = bend(0, 0, Math.PI / 2 + rng.range(-0.1, 0.1), 1.42, rng.range(-0.4, 0.4), 9);
  const all = [];
  const grow = (pts, length, depth) => {
    all.push({ pts, depth });
    if (depth > 2 || length < 0.04) return;
    const n = depth === 0 ? 30 : Math.round(length / 0.042);
    for (let i = 0; i < n; i++) {
      const t = lerp(depth ? 0.1 : 0.05, 0.97, (i + rng.next() * 0.7) / n), p = along(pts, t), side = i & 1 ? 1 : -1;
      if (rng.chance(0.2)) continue;
      const l = (depth === 0 ? 0.47 * (1 - t * 0.72) : length * 0.45 * (1 - t * 0.6)) * rng.range(0.35, 1.1);
      grow(bend(p.x, p.y, p.a + side * rng.range(0.6, 1.15), l, rng.range(-0.6, 0.6), 4), l, depth + 1);
    }
  };
  grow(axis, 1.42, 0);
  for (const { pts, depth } of all.reverse()) {
    sp.paint(mix(mix(wood, dark, rng.next() * 0.7), pale, rng.next() * 0.6));
    sp.stem(pts, [0.017, 0.0076, 0.0046, 0.0038][depth], [0.007, 0.0044, 0.0036, 0.0034][depth]);
    if (!lichen || depth < 1 || rng.chance(0.55)) continue;
    // wisps hang off the twig in little strings
    for (let i = 0; i < 3; i++) {
      const p = along(pts, rng.next()); sp.paint(mix(beard, wood, rng.next() * 0.5));
      for (let k = 0; k < 3; k++) sp.stem(bend(p.x, p.y, rng.range(0, TAU), rng.range(0.012, 0.045), rng.range(-1.5, 1.5), 3), 0.0036, 0.003);
    }
  }
  return sp;
}

function fern(size, rng) {
  const deep = hex(0x3c5024), mid = hex(0x5f7634), pale = hex(0x8a9a4c), rust = hex(0x8a6a35);
  const sp = new Sprite(size, 0.4, 1.0, mix(deep, mid, 0.6));
  const axis = bend(0, 0, Math.PI / 2, 0.98, rng.range(-0.1, 0.1), 12), pairs = 21;
  for (let i = 0; i < pairs; i++) {
    const t = 0.10 + 0.89 * (i / pairs), p = along(axis, t);
    const reach = 0.185 * Math.pow(Math.sin(Math.PI * Math.pow(clamp01((t - 0.02) / 0.99), 0.72)), 0.8) * rng.range(0.80, 1.05) + 0.004;
    for (const side of [-1, 1]) {
      const a = p.a - side * lerp(1.32, 0.95, t), pts = bend(p.x, p.y, a, reach, side * 0.28, 5);
      const tone = rng.chance(0.05) ? rust : mix(deep, mid, 0.35 + rng.next() * 0.65);
      const n = Math.max(3, Math.round(reach / 0.0105));
      for (let j = 0; j <= n; j++) {
        const u = j / n, q = along(pts, u), l = (0.0205 * (1 - u * 0.78) + 0.0025) * (0.7 + 0.3 * reach / 0.18);
        sp.paint(mix(tone, pale, clamp01(u * 0.4 + rng.next() * 0.35)));
        for (const s2 of [-1, 1]) sp.leaf(q.x, q.y, q.a + s2 * 1.05, l, 0.0105, 0.45);
      }
      sp.paint(mix(tone, pale, 0.4)); sp.stem(pts, 0.004, 0.002);
    }
  }
  sp.paint(mix(rust, mid, 0.55)); sp.stem(axis, 0.010, 0.003);
  return sp;
}

/** A blade of grass: bends over under its own weight, thin at the tip. */
function blade(sp, rng, x, length, lean, width) {
  const pts = bend(x, -0.01, Math.PI / 2 - lean * 0.35, length, -lean * rng.range(0.7, 1.5), 7);
  sp.stem(pts, width, width * 0.22);
  return pts;
}

function grass(size, rng) {
  const deep = hex(0x3a4722), mid = hex(0x606d33), pale = hex(0x8d9250), dry = hex(0xa8945e);
  const sp = new Sprite(size, 0.62, 0.55, mix(deep, mid, 0.6));
  for (let i = 0; i < 92; i++) {
    const back = i / 92, lean = rng.gauss() * 0.55;
    const c = rng.chance(0.22) ? dry : mix(mix(deep, mid, back), pale, rng.next() * back * 0.8);
    sp.paint(c); blade(sp, rng, rng.gauss() * 0.055, rng.range(0.22, 0.56) * (1 - 0.18 * Math.abs(lean)), lean, rng.range(0.0045, 0.0085));
  }
  return sp;
}

/** Last year's grass: a crowd of hair-thin stalks with loose, drooping heads. */
function straw(size, rng) {
  const pale = hex(0xb3a069), sun = hex(0xc9b884), brown = hex(0x82693f), green = hex(0x6d7539);
  const sp = new Sprite(size, 0.7, 0.95, mix(pale, brown, 0.45));
  for (let i = 0; i < 74; i++) { sp.paint(mix(green, mix(brown, pale, rng.next()), rng.next())); blade(sp, rng, rng.gauss() * 0.06, rng.range(0.2, 0.52), rng.gauss() * 0.75, 0.0048); }
  for (let i = 0; i < 34; i++) {
    const c = mix(mix(brown, pale, rng.next()), sun, rng.next() * 0.6), lean = rng.gauss() * 0.42;
    sp.paint(c); const pts = blade(sp, rng, rng.gauss() * 0.055, rng.range(0.5, 0.93), lean, 0.0036), droop = Math.sign(lean) || 1;
    for (let k = 0; k < 16; k++) {
      const p = along(pts, rng.range(0.74, 1)), l = rng.range(0.012, 0.036);
      sp.paint(mix(c, brown, rng.next() * 0.6)); sp.line(p.x, p.y, p.x + droop * rng.range(0.2, 0.9) * l, p.y + rng.range(-0.7, 0.6) * l, 0.0032);
    }
  }
  return sp;
}

function willowherb(size, rng) {
  const leafy = hex(0x59702f), pale = hex(0x8a9a45), stem = hex(0x8a4a3c), pink = hex(0xb4568f), rose = hex(0xd486b4);
  const sp = new Sprite(size, 0.7, 1.35, mix(leafy, pale, 0.3));
  for (let s = 0; s < 5; s++) {
    const h = rng.range(0.85, 1.32), pts = bend((s - 2) * 0.045 + rng.range(-0.02, 0.02), 0, Math.PI / 2 - (s - 2) * 0.07, h, rng.range(-0.15, 0.15), 8);
    sp.paint(stem); sp.stem(pts, 0.009, 0.004);
    const n = Math.round(h * 34);
    for (let i = 0; i < n; i++) {
      const t = 0.06 + 0.62 * (i / n), p = along(pts, t), side = i & 1 ? 1 : -1, l = rng.range(0.09, 0.14) * (1 - t * 0.5);
      sp.paint(mix(leafy, rng.chance(0.08) ? hex(0xa8522f) : pale, rng.next() * 0.8)); sp.leaf(p.x, p.y, p.a - side * rng.range(0.7, 1.25), l, 0.018, 0.4);
    }
    for (let i = 0; i < 70; i++) {
      const t = 0.66 + 0.33 * (i / 70), p = along(pts, t), a = p.a + (i & 1 ? 1 : -1) * rng.range(0.7, 1.7), l = (0.034 * (1 - (t - 0.66) * 2.6) + 0.005) * Math.sqrt(rng.next());
      sp.paint(mix(pink, rose, rng.next())); sp.dot(p.x + Math.cos(a) * l, p.y + Math.sin(a) * l, 0.0105 * (1.3 - t * 0.7));
    }
  }
  return sp;
}

function parsley(size, rng) {
  const green = hex(0x5f7434), pale = hex(0x94a052), white = hex(0xe6e2cf), dry = hex(0x9a8350);
  const sp = new Sprite(size, 0.8, 1.1, mix(green, pale, 0.4));
  // feathery leaves low down
  for (let i = 0; i < 9; i++) {
    const pts = bend(rng.gauss() * 0.02, 0, Math.PI / 2 + rng.range(-1.1, 1.1), rng.range(0.28, 0.5), rng.range(-0.5, 0.5), 6);
    sp.paint(green); sp.stem(pts, 0.005, 0.003);
    for (let k = 0; k < 26; k++) { const p = along(pts, rng.range(0.3, 1)), s = k & 1 ? 1 : -1; sp.paint(mix(green, pale, rng.next())); sp.leaf(p.x, p.y, p.a + s * rng.range(0.5, 1.1), rng.range(0.03, 0.07), 0.014, 0.5); }
  }
  for (let i = 0; i < 6; i++) {
    const h = rng.range(0.7, 1.02), pts = bend(rng.gauss() * 0.03, 0, Math.PI / 2 + (i - 2.5) * 0.11, h, (i - 2.5) * -0.05, 6), top = along(pts, 1);
    const seed = rng.chance(0.4);
    sp.paint(seed ? dry : pale); sp.stem(pts, 0.007, 0.005);
    for (let k = 0; k < 15; k++) {
      const a = Math.PI / 2 + lerp(-1.25, 1.25, k / 14), l = rng.range(0.062, 0.078), x = top.x + Math.cos(a) * l * 1.35, y = top.y + Math.sin(a) * l * 0.62;
      sp.paint(seed ? dry : pale); sp.line(top.x, top.y, x, y, 0.0036);
      for (let d = 0; d < 7; d++) { sp.paint(seed ? mix(dry, hex(0x5d4a2c), rng.next()) : mix(white, pale, rng.next() * 0.35)); sp.dot(x + rng.gauss() * 0.011, y + rng.gauss() * 0.006, 0.0052); }
    }
  }
  return sp;
}

function bilberry(size, rng) {
  const deep = hex(0x38491e), mid = hex(0x5f7a30), pale = hex(0x92a24a), red = hex(0x94502d), wood = hex(0x6a6a35);
  const sp = new Sprite(size, 0.62, 0.46, mix(deep, mid, 0.55));
  const twigs = [];
  for (let i = 0; i < 15; i++) {
    const pts = bend(rng.gauss() * 0.06, -0.01, Math.PI / 2 + rng.range(-0.75, 0.75), rng.range(0.2, 0.42), rng.range(-0.5, 0.5), 5);
    twigs.push(pts);
    for (let k = 0; k < 3; k++) { const p = along(pts, rng.range(0.3, 0.8)); twigs.push(bend(p.x, p.y, p.a + rng.range(-0.9, 0.9), rng.range(0.07, 0.16), 0, 3)); }
  }
  sp.paint(wood); for (const t of twigs) sp.stem(t, 0.0045, 0.003);
  for (let pass = 0; pass < 2; pass++) for (const t of twigs) for (let i = 0; i < 9; i++) {
    const p = along(t, rng.range(0.15, 1)), l = rng.range(0.018, 0.029);
    sp.paint(rng.chance(0.05) ? red : mix(mix(deep, mid, rng.next() * 0.6 + pass * 0.4), pale, pass * rng.next() ** 2));
    sp.leaf(p.x, p.y, p.a + (i & 1 ? 1 : -1) * rng.range(0.4, 1.2), l, l * 0.62, 0.5);
  }
  return sp;
}

/**
 * Averaging makes thin needles fade out in the small copies of a picture. So every copy gets its outline
 * strengthened until it holds as much leaf as the original, and colour is averaged over leaf only.
 * @returns {Uint8Array[]} from half size down to a single pixel
 */
function smallCopies(big, size) {
  let solid = 0;
  for (let i = 3; i < big.length; i += 4) if (big[i] >= 128) solid++;
  const share = solid / (size * size), out = [];
  let from = big, thin = new Uint8Array(size * size);
  for (let i = 0; i < thin.length; i++) thin[i] = big[i * 4 + 3];
  for (let s = size >> 1; s >= 1; s >>= 1) {
    const to = new Uint8Array(s * s * 4), raw = new Uint8Array(s * s), count = new Uint32Array(256), w = s * 2;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const a = (y * 2 * w + x * 2), b = a + 1, c = a + w, d = c + 1, o = y * s + x;
      const ta = thin[a] + 1, tb = thin[b] + 1, tc = thin[c] + 1, td = thin[d] + 1, sum = ta + tb + tc + td;
      for (let k = 0; k < 3; k++) to[o * 4 + k] = (from[a * 4 + k] * ta + from[b * 4 + k] * tb + from[c * 4 + k] * tc + from[d * 4 + k] * td) / sum;
      count[raw[o] = (sum - 4) >> 2]++;
    }
    // the outline value above which this copy has the original's share of leaf
    let cut = 255, seen = 0;
    while (cut > 1 && (seen += count[cut]) < share * s * s) cut--;
    const gain = Math.min(6, 128 / cut);
    for (let i = 0; i < raw.length; i++) to[i * 4 + 3] = Math.min(255, raw[i] * gain);
    out.push(to); from = to; thin = raw;
  }
  return out;
}

/**
 * @param {any} renderer
 * @param {'low'|'medium'|'high'} level
 */
export function foliageTexture(renderer, level) {
  const size = level === 'low' ? 256 : 512;
  const data = new Uint8Array(size * size * 4 * LAYERS);
  /** @type {Uint8Array[][]} */
  const copies = [];
  const rng = new Rng(4711);
  const jobs = [
    () => spruce(size, rng, false), () => spruce(size, rng, true), () => pine(size, rng), () => birch(size, rng),
    () => twig(size, rng, false), () => twig(size, rng, true), () => fern(size, rng), () => grass(size, rng),
    () => straw(size, rng), () => willowherb(size, rng), () => parsley(size, rng), () => bilberry(size, rng),
  ];
  jobs.forEach((job, layer) => {
    const sp = job();
    const c = sp.g.getImageData(0, 0, size, size).data, [gr, gg, gb] = sp.ground;
    const row = size * 4, start = layer * size * row;
    // canvas rows run downward, texture rows upward
    for (let y = 0; y < size; y++) {
      let i = y * row, o = start + (size - 1 - y) * row;
      for (let x = 0; x < size; x++, i += 4, o += 4) {
        const a = c[i + 3];
        if (a > 6) { data[o] = c[i]; data[o + 1] = c[i + 1]; data[o + 2] = c[i + 2]; data[o + 3] = a; } else { data[o] = gr; data[o + 1] = gg; data[o + 2] = gb; }
      }
    }
    copies.push(smallCopies(data.subarray(start, start + size * row), size));
  });
  const texture = new THREE.DataArrayTexture(data, size, size, LAYERS);
  texture.format = THREE.RGBAFormat; texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = level === 'low' ? 1 : level === 'medium' ? 2 : 4;
  texture.needsUpdate = true;
  renderer.initTexture(texture);
  // three.js has just made plain averaged copies; put ours in their place
  const gl = renderer.getContext(), handle = renderer.properties.get(texture).__webglTexture;
  if (handle) {
    renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, handle);
    copies.forEach((list, layer) => list.forEach((px, i) => {
      const s = size >> (i + 1);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, i + 1, 0, 0, layer, s, s, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }));
    renderer.state.unbindTexture();
  }
  texture.image.data = /** @type {any} */ (null);          // the card has it now
  return { texture, size, bytes: textureBytes(size, size, LAYERS), dispose() { texture.dispose(); } };
}
