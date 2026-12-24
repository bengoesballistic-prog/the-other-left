// Ground textures, painted at load: every stone, needle and leaf is laid down one at a time into a colour map
// and a height map, so relief, dirt in the gaps and colour always belong to the same object.
// No three.js in here: this file also runs in a worker (paintWorker.js).
import { Rng, clamp01, lerp, TAU } from '../../core/math.js';
import { addOctave, blur, fbm } from './noise.js';

/** Layer numbers and how many metres one repeat covers. Shared with the shader. */
export const LAYERS = Object.freeze({
  gravel: { i: 0, metres: 1.7 },
  dirt: { i: 1, metres: 2.6 },
  needles: { i: 2, metres: 2.3 },
  moss: { i: 3, metres: 1.9 },
  grass: { i: 4, metres: 2.1 },
  leaves: { i: 5, metres: 1.9 },
  mud: { i: 6, metres: 2.8 },
});

const rgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** One layer being painted: height in "about a stone's height" units, colour in sRGB 0..1. */
class Painting {
  constructor(size) {
    this.size = size;
    const n = size * size;
    this.h = new Float32Array(n); this.r = new Float32Array(n); this.g = new Float32Array(n); this.b = new Float32Array(n);
    this.rough = new Float32Array(n);
    // the same two noises serve every layer, slid to a different place each time
    this.cloud = fbm(size, 7, 5, 77);
    this.grain = new Float32Array(n);
    const rng = new Rng(78);
    for (const [div, amp] of [[2, 1], [4, 0.7], [8, 0.5]]) addOctave(this.grain, size, size / div, amp, rng);
  }

  begin(metres, seed) {
    this.metres = metres;
    this.px = this.size / metres;            // texels per metre
    this.rng = new Rng(seed);
    this.h.fill(0);
    return this;
  }

  /** Bare ground: two colours mixed by noise, plus grain. */
  ground(colA, colB, { grain = 0.05, relief = 0.2, rough = 0.95 }) {
    const { size, rng, cloud, grain: fine, r, g, b, h } = this, m = size - 1, ox = rng.int(size), oy = rng.int(size);
    for (let y = 0; y < size; y++) {
      const o = y * size, q = ((y + oy) & m) * size;
      for (let x = 0; x < size; x++) {
        const i = o + x, j = q + ((x + ox) & m), c = cloud[j], f = fine[j];
        const t = clamp01(0.5 + 0.5 * c), k = 1 + f * grain;
        r[i] = (colA[0] + (colB[0] - colA[0]) * t) * k; g[i] = (colA[1] + (colB[1] - colA[1]) * t) * k; b[i] = (colA[2] + (colB[2] - colA[2]) * t) * k;
        h[i] = (c * 0.6 + f * 0.4) * relief;
      }
    }
    this.rough.fill(rough);
    return this;
  }

  /**
   * A crushed stone: a lump cut by a few random planes, half sunk in the ground.
   * @param {number} r radius in texels @param {number} lift how far it stands proud, in height units
   */
  stone(x, y, r, lift, col, rough = 0.85) {
    const { size, rng, h } = this, m = size - 1;
    const turn = rng.next() * TAU, ca = Math.cos(turn), sa = Math.sin(turn), flat = rng.range(0.6, 1);
    const tx = rng.range(-0.35, 0.35), ty = rng.range(-0.35, 0.35), n = 5 + rng.int(3);
    for (let i = 0; i < n; i++) { const a = ((i + rng.range(-0.3, 0.3)) / n) * TAU; _c[i] = Math.cos(a); _s[i] = Math.sin(a); _d[i] = rng.range(0.72, 1); _k[i] = rng.range(1.1, 3.2); }
    const x0 = Math.floor(x - r), x1 = Math.ceil(x + r), y0 = Math.floor(y - r), y1 = Math.ceil(y + r), inv = 1 / r, invF = inv / flat;
    for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) {
      const dx = ix - x, dy = iy - y, u = (dx * ca + dy * sa) * inv, v = (dy * ca - dx * sa) * invF;
      let top = 0.72 + tx * u + ty * v, face = 1.03;
      for (let i = 0; i < n; i++) {
        const p = (_d[i] - u * _c[i] - v * _s[i]) * _k[i];
        if (p < top) { top = p; face = 0.9 + 0.035 * i; if (p <= 0) break; }
      }
      if (top <= 0) continue;
      const g = (iy & m) * size + (ix & m), z = top * lift;
      if (z <= h[g]) continue;
      h[g] = z;
      const speck = face * (0.94 + 0.12 * _table[(ix * 31 + iy * 57) & 4095]);
      this.r[g] = col[0] * speck; this.g[g] = col[1] * speck; this.b[g] = col[2] * speck; this.rough[g] = rough;
    }
  }

  /** A needle, twig or blade of grass: a tapering stroke that may curve and climb. Sizes in texels. */
  stroke(x, y, ang, len, wid, bend, h0, h1, col, { taper = 0.6, round = 0.1, rough = 0.9, dark = 0 } = {}) {
    const { size, h } = this, m = size - 1, step = 0.8, n = Math.max(1, Math.round(len / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = ang + bend * t, c = Math.cos(a), s = Math.sin(a);
      x += c * step; y += s * step;
      const w = wid * (1 - taper * t), reach = Math.ceil(w), z0 = h0 + (h1 - h0) * t, tone = 1 - dark * (1 - t);
      for (let k = -reach; k <= reach; k++) {
        const cover = Math.min(1, w + 0.5 - Math.abs(k));
        if (cover <= 0.05) continue;
        const g = (Math.round(y + c * k) & m) * size + (Math.round(x - s * k) & m);
        const z = z0 + round * (1 - (k * k) / (w * w + 0.3));
        if (z < h[g] - 0.02) continue;
        h[g] += (z - h[g]) * cover;
        this.r[g] += (col[0] * tone - this.r[g]) * cover; this.g[g] += (col[1] * tone - this.g[g]) * cover; this.b[g] += (col[2] * tone - this.b[g]) * cover;
        this.rough[g] += (rough - this.rough[g]) * cover;
      }
    }
  }

  /** A fallen leaf: pointed oval, curled up a little at the rim, with a pale midrib. */
  leaf(x, y, r, lift, col, rough = 0.75) {
    const { size, rng, h } = this, m = size - 1, turn = rng.next() * TAU, ca = Math.cos(turn), sa = Math.sin(turn);
    const wide = rng.range(0.5, 0.75), curl = rng.range(-0.1, 0.5), tilt = rng.range(-0.3, 0.3), wave = rng.range(2, 5);
    for (let iy = Math.floor(y - r); iy <= y + r; iy++) for (let ix = Math.floor(x - r); ix <= x + r; ix++) {
      const u = ((ix - x) * ca + (iy - y) * sa) / r, v = ((iy - y) * ca - (ix - x) * sa) / r;
      if (u < -1 || u > 1) continue;
      const edge = wide * (1 - u * u) * (1 - 0.35 * u) * (1 + 0.08 * Math.sin(u * 17)), a = Math.abs(v);
      if (a > edge) continue;
      const q = a / edge, z = lift * (0.55 + curl * q * q + tilt * u + 0.08 * Math.sin(u * wave + v * 4));
      const g = (iy & m) * size + (ix & m);
      if (z <= h[g]) continue;
      h[g] = z;
      const vein = a < 0.05 ? 1.22 : 1 - 0.1 * Math.max(0, Math.sin((u - a) * 22)), tone = vein * (0.9 + 0.16 * _table[(ix * 13 + iy * 71) & 4095]) * (1 - 0.2 * q * q);
      this.r[g] = col[0] * tone; this.g[g] = col[1] * tone; this.b[g] = col[2] * tone; this.rough[g] = rough;
    }
  }

  /** A soft cushion (moss). */
  cushion(x, y, r, lift, col) {
    const { size, h } = this, m = size - 1, spokes = 5 + this.rng.int(4), turn = this.rng.next() * TAU;
    for (let iy = Math.floor(y - r); iy <= y + r; iy++) for (let ix = Math.floor(x - r); ix <= x + r; ix++) {
      const dx = (ix - x) / r, dy = (iy - y) / r, d = dx * dx + dy * dy;
      if (d > 1) continue;
      const g = (iy & m) * size + (ix & m);
      if (lift * (1 - d) <= h[g]) continue;                  // hidden whatever its shape: skip the slow part
      const star = 0.8 + 0.2 * Math.cos(Math.atan2(dy, dx) * spokes + turn), z = lift * (1 - d) * star;
      if (z <= h[g]) continue;
      h[g] = z;
      const tone = (0.55 + 0.6 * (1 - d) * star) * (0.9 + 0.2 * _table[(ix * 41 + iy * 23) & 4095]);
      this.r[g] = col[0] * tone; this.g[g] = col[1] * tone; this.b[g] = col[2] * tone; this.rough[g] = 0.98;
    }
  }

  /** Scatter helper: calls fn(x, y) n times, spread evenly enough that no bald spot repeats across the forest. */
  scatter(n, fn) {
    const side = Math.ceil(Math.sqrt(n)), cell = this.size / side, { rng } = this;
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) fn((i + rng.next()) * cell, (j + rng.next()) * cell);
  }

  /**
   * Turns the painting into texels: dirt collects in the gaps, slopes become a normal map, and the average
   * colour is pulled to the agreed one so the far, blurred version of the layer is the right colour.
   */
  store(layer, colour, slopes, { mean, unit, crevice = 0.5, reach = 5, slope = 1 }) {
    const { size, h, r, g, b, rough } = this, n = size * size, m = size - 1, base = layer * n * 4;
    const soft = blur(h, size, Math.max(1, Math.round(reach * size / 1024)), 1), wide = blur(soft, size, Math.max(2, Math.round(reach * 3 * size / 1024)), 1);
    let lo = Infinity, hi = -Infinity, sr = 0, sg = 0, sb = 0;
    const shade = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (h[i] < lo) lo = h[i]; if (h[i] > hi) hi = h[i];
      const deep = (soft[i] - h[i]) * 0.6 + (wide[i] - h[i]) * 0.4;
      shade[i] = clamp01(1 - crevice * Math.max(0, deep) * 2.4 + crevice * 0.25 * Math.max(0, -deep));
    }
    for (let i = 0; i < n; i += 61) { const s = 0.45 + 0.55 * shade[i]; sr += toLinear(clamp01(r[i] * s)); sg += toLinear(clamp01(g[i] * s)); sb += toLinear(clamp01(b[i] * s)); }
    const want = rgb(mean), k = 61 / n;
    const kr = (toLinear(want[0]) / (sr * k)) ** (1 / 2.2), kg = (toLinear(want[1]) / (sg * k)) ** (1 / 2.2), kb = (toLinear(want[2]) / (sb * k)) ** (1 / 2.2);
    const range = 1 / (hi - lo || 1), steep = (unit * this.px * slope) / 2;           // unit = metres per height unit
    for (let y = 0; y < size; y++) {
      const o = y * size, up = ((y - 1) & m) * size, dn = ((y + 1) & m) * size;
      for (let x = 0; x < size; x++) {
        const i = o + x, q = base + i * 4, s = (0.45 + 0.55 * shade[i]) * 255;
        colour[q] = r[i] * s * kr; colour[q + 1] = g[i] * s * kg; colour[q + 2] = b[i] * s * kb;
        colour[q + 3] = (h[i] - lo) * range * 255;
        const dx = (h[o + ((x - 1) & m)] - h[o + ((x + 1) & m)]) * steep, dy = (h[up + x] - h[dn + x]) * steep;
        const l = 127.5 / Math.sqrt(1 + dx * dx + dy * dy);
        slopes[q] = 127.5 + dx * l; slopes[q + 1] = 127.5 + dy * l;
        slopes[q + 2] = shade[i] * 255; slopes[q + 3] = rough[i] * 255;
      }
    }
  }
}
const _c = new Float32Array(9), _s = new Float32Array(9), _d = new Float32Array(9), _k = new Float32Array(9);
const _table = (() => { const r = new Rng(99), t = new Float32Array(4096); for (let i = 0; i < t.length; i++) t[i] = r.next(); return t; })();

const vary = (rng, col, by = 0.12) => { const k = 1 + rng.range(-by, by); return [col[0] * k, col[1] * k * (1 + rng.range(-0.02, 0.02)), col[2] * k * (1 + rng.range(-0.04, 0.04))]; };

const STONE_COLOURS = [[0.62, 0.6, 0.55], [0.56, 0.54, 0.5], [0.68, 0.64, 0.56], [0.6, 0.53, 0.44], [0.5, 0.45, 0.39], [0.72, 0.7, 0.65], [0.62, 0.53, 0.46], [0.42, 0.4, 0.37]];
const stoneColour = (rng) => vary(rng, STONE_COLOURS[Math.min(7, Math.floor(rng.next() ** 1.3 * 8))], 0.16);

// ------------------------------------------------------------------ the layers

/** Loose crushed rock over tan dust. */
function gravel(p) {
  const { rng, size } = p, k = size / 1024;
  p.ground([0.56, 0.5, 0.4], [0.64, 0.58, 0.48], { grain: 0.09, relief: 0.1 });
  for (const [n, a, b, up] of [[26000, 1.5, 2.8, 0.26], [9000, 2.6, 5, 0.42], [1500, 5, 9, 0.66], [130, 9, 15, 1]]) {
    p.scatter(n * k * k, (x, y) => { const r = rng.range(a, b) * k; if (r > 1) p.stone(x, y, r, up * rng.range(0.6, 1.05), stoneColour(rng)); });
  }
}

/** Fines pressed hard by a hundred cars, small stones ironed in flush. */
function dirt(p) {
  const { rng, size } = p, k = size / 1024;
  p.ground([0.515, 0.465, 0.38], [0.55, 0.50, 0.41], { grain: 0.1, relief: 0.34, rough: 0.92 });
  for (const [n, a, b] of [[9000, 1.2, 2.4], [2600, 2.2, 4.2], [240, 4, 8]]) {
    p.scatter(n * k * k, (x, y) => { const r = rng.range(a, b) * k; if (r > 0.9) p.stone(x, y, r, rng.range(0.16, 0.42), vary(rng, stoneColour(rng), 0.05), 0.85); });
  }
}

const NEEDLE_COLOURS = [[0.55, 0.36, 0.2], [0.47, 0.32, 0.19], [0.6, 0.44, 0.27], [0.37, 0.27, 0.18], [0.5, 0.42, 0.32]];
function needleLitter(p, n, h0, h1, tint = 1) {
  const { rng } = p, k = p.px / 445;
  p.scatter(n, (x, y) => {
    const c = vary(rng, NEEDLE_COLOURS[rng.int(5)], 0.2), z = rng.range(h0, h1);
    p.stroke(x, y, rng.next() * TAU, rng.range(5, 9) * k, 0.62 * k + 0.2, rng.range(-0.3, 0.3), z, z + rng.range(-0.05, 0.12), [c[0] * tint, c[1] * tint, c[2] * tint], { taper: 0.2, round: 0.05 });
  });
}
function twigs(p, n, h0, h1) {
  const { rng } = p, k = p.px / 445;
  p.scatter(n, (x, y) => {
    const c = vary(rng, rng.chance(0.4) ? [0.5, 0.47, 0.42] : [0.36, 0.27, 0.2], 0.2), a = rng.next() * TAU, len = rng.range(28, 110) * k;
    p.stroke(x, y, a, len, rng.range(0.9, 2.1) * k, rng.range(-0.5, 0.5), h0, h1, c, { taper: 0.5, round: 0.35 });
    if (rng.chance(0.6)) p.stroke(x + Math.cos(a) * len * 0.4, y + Math.sin(a) * len * 0.4, a + rng.range(0.4, 0.9) * (rng.chance(0.5) ? 1 : -1), len * 0.4, 0.8 * k, 0.2, h0, h1, c, { round: 0.25 });
  });
}

/** Under spruces: a brown mat of needles, twigs, the odd cone. */
function needles(p) {
  const { rng, size } = p, k = size / 1024;
  p.ground([0.27, 0.2, 0.14], [0.37, 0.27, 0.18], { grain: 0.14, relief: 0.4 });
  needleLitter(p, 15000 * k * k, 0.1, 0.42);
  p.scatter(130 * k, (x, y) => p.leaf(x, y, rng.range(7, 13) * k, rng.range(0.4, 0.8), vary(rng, [0.55, 0.42, 0.24], 0.25)));
  twigs(p, 46 * k, 0.4, 0.8);
  // cones: a fat stroke with rows of scales
  p.scatter(11 * k, (x, y) => {
    const a = rng.next() * TAU, c = Math.cos(a), s = Math.sin(a), len = rng.range(20, 34) * k, w = 6 * k, col = vary(rng, [0.45, 0.31, 0.19]);
    for (let i = 0; i < 9; i++) for (let j = -1; j <= 1; j++) {
      const t = i / 8, fat = Math.sin(0.35 + t * 2.4) * w * 0.55, off = (j + (i & 1) * 0.5 - 0.25) * fat;
      p.cushion(x + c * len * t - s * off, y + s * len * t + c * off, 3.1 * k, 0.75 + 0.25 * (1 - Math.abs(j)), col);
    }
  });
  needleLitter(p, 2600 * k * k, 0.42, 0.62, 1.1);
}

/** Feathery cushions with needles dropped on top. */
function moss(p) {
  const { rng, size } = p, k = size / 1024;
  p.ground([0.24, 0.2, 0.12], [0.3, 0.29, 0.14], { grain: 0.12, relief: 0.25 });
  const swell = fbm(size, 6, 3, 4711);
  for (const [n, a, b] of [[5200, 7, 13], [13000, 3.2, 7]]) {
    p.scatter(n * k * k, (x, y) => {
      const s = swell[(Math.floor(y) & (size - 1)) * size + (Math.floor(x) & (size - 1))];
      if (s < -0.75) return;
      const col = rng.chance(0.25) ? [0.5, 0.52, 0.24] : rng.chance(0.4) ? [0.33, 0.4, 0.2] : [0.41, 0.46, 0.22];
      p.cushion(x, y, rng.range(a, b) * k, 0.45 + 0.4 * s + rng.range(0, 0.25), vary(rng, col, 0.16));
    });
  }
  needleLitter(p, 1900 * k * k, 0.55, 0.95, 1.05);
  twigs(p, 12 * k, 0.8, 1);
}

/** Verge: short scruffy grass, half of it dead and flattened. */
function grass(p) {
  const { rng, size } = p, k = size / 1024;
  p.ground([0.3, 0.24, 0.16], [0.38, 0.31, 0.2], { grain: 0.12, relief: 0.25 });
  const comb = fbm(size, 4, 2, 812);                        // neighbouring blades lie the same way
  const cols = [[0.62, 0.56, 0.36], [0.55, 0.5, 0.3], [0.44, 0.45, 0.22], [0.36, 0.41, 0.18], [0.48, 0.39, 0.24], [0.66, 0.61, 0.43]];
  p.scatter(7600 * k * k, (x, y) => {
    const a = comb[(Math.floor(y) & (size - 1)) * size + (Math.floor(x) & (size - 1))] * 3.4 + rng.range(-0.9, 0.9), z = rng.range(0.1, 0.45);
    p.stroke(x, y, a, rng.range(18, 46) * k, rng.range(0.7, 1.5) * k, rng.range(-0.7, 0.7), z, z + rng.range(0.1, 0.5), vary(rng, cols[rng.int(6)], 0.18), { taper: 0.75, round: 0.12, dark: 0.45 });
  });
  p.scatter(70 * k, (x, y) => p.leaf(x, y, rng.range(7, 12) * k, rng.range(0.7, 1.1), vary(rng, [0.58, 0.44, 0.24], 0.25)));
  needleLitter(p, 500 * k * k, 0.4, 0.8);
}

/** Under birches: a carpet of last autumn's leaves. */
function leaves(p) {
  const { rng, size } = p, k = size / 1024;
  p.ground([0.27, 0.2, 0.13], [0.36, 0.26, 0.16], { grain: 0.14, relief: 0.3 });
  needleLitter(p, 4500 * k * k, 0.05, 0.3);
  const cols = [[0.66, 0.49, 0.24], [0.56, 0.38, 0.2], [0.48, 0.34, 0.2], [0.7, 0.56, 0.3], [0.52, 0.3, 0.15], [0.42, 0.33, 0.24]];
  for (let pass = 0; pass < 4; pass++) p.scatter(700 * k * k, (x, y) => p.leaf(x + rng.gauss() * 26 * k, y + rng.gauss() * 26 * k, rng.range(8, 18) * k, 0.35 + pass * 0.22 + rng.range(0, 0.2), vary(rng, cols[rng.int(6)], 0.22)));
  twigs(p, 14 * k, 0.8, 1);
}

/** Churned mud. Painted with the direction of travel up the image so the treads run the right way. */
function mud(p) {
  const { rng, size, h, r, g, b, rough } = p, k = size / 1024, m = size - 1;
  p.ground([0.26, 0.185, 0.125], [0.33, 0.24, 0.16], { grain: 0.05, relief: 0.1, rough: 0.5 });
  const lumps = fbm(size, 7, 5, 31, 0.55), bend = fbm(size, 5, 3, 32), pull = new Float32Array(size * size);
  addOctave(pull, size, 38, 0.6, rng, 5); addOctave(pull, size, 90, 0.4, rng, 9);      // streaks dragged along by tyres
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, w = Math.round(bend[i] * 26 * k), j = ((y + w) & m) * size + ((x + w * 2) & m);
    const ridge = 1 - Math.abs(lumps[j]);                     // sharp crests, round hollows: wet earth
    h[i] = ridge * 0.75 + pull[i] * 0.35 + h[i];
    const wet = clamp01(1.25 - h[i]);
    r[i] *= 1.15 - 0.4 * wet; g[i] *= 1.15 - 0.4 * wet; b[i] *= 1.15 - 0.38 * wet; rough[i] = lerp(0.62, 0.3, wet);
  }
  // tyre treads pressed into it
  for (let t = 0; t < 5; t++) {
    const x0 = rng.next() * size, half = rng.range(24, 32) * k, pitch = 15 * k, wob = rng.range(6, 20) * k, ph = rng.next() * TAU;
    for (let y = 0; y < size; y++) {
      const fade = clamp01(0.6 + Math.sin((y / size) * TAU * 2 + ph) * 0.9), cx = x0 + Math.sin((y / size) * TAU + ph) * wob;
      if (fade <= 0) continue;
      for (let q = -Math.ceil(half); q <= half; q++) {
        const i = y * size + (Math.round(cx + q) & m), v = ((y + Math.abs(q) * 0.7) / pitch) % 1, block = v < 0.55 && Math.abs(q) > 2.5 * k ? 0 : 1;
        h[i] += (h[i] * 0.35 + block * 0.3 - h[i]) * fade * 0.7;
      }
    }
  }
  p.scatter(420 * k * k, (x, y) => p.stone(x, y, rng.range(2, 6) * k, rng.range(0.8, 1.3), vary(rng, [0.3, 0.24, 0.18], 0.2), 0.4));
}

// unit: metres one height step stands for. It sets how hard the low sun rakes across the layer.
// mean: the layer's average colour, LOOK.gravel and friends from look.js.
const JOBS = [
  [gravel, LAYERS.gravel, { mean: 0x9b917f, unit: 0.013, crevice: 0.75, reach: 4 }],
  [dirt, LAYERS.dirt, { mean: 0x8d826e, unit: 0.006, crevice: 0.5, reach: 4 }],
  [needles, LAYERS.needles, { mean: 0x63523d, unit: 0.012, crevice: 0.9, reach: 4 }],
  [moss, LAYERS.moss, { mean: 0x5b6238, unit: 0.022, crevice: 0.7, reach: 6 }],
  [grass, LAYERS.grass, { mean: 0x7a7349, unit: 0.02, crevice: 0.9, reach: 5 }],
  [leaves, LAYERS.leaves, { mean: 0x745a38, unit: 0.013, crevice: 0.9, reach: 5 }],
  [mud, LAYERS.mud, { mean: 0x4a3524, unit: 0.05, crevice: 0.5, reach: 9 }],
];
export const COUNT = JOBS.length;

/**
 * Paints some or all layers.
 * @param {number} size texels per side, a power of two
 * @param {number[]} [which] layer numbers. Each lands in its own size*size*4 slice, in the order asked for.
 * @returns {{colour: Uint8Array, slopes: Uint8Array}}
 */
export function paintGround(size, which = JOBS.map((_, i) => i)) {
  const n = size * size * 4 * which.length, colour = new Uint8ClampedArray(n), slopes = new Uint8ClampedArray(n), p = new Painting(size);
  which.forEach((layer, slot) => {
    const [paint, { metres }, how] = /** @type {[any, any, any]} */ (JOBS[layer]);
    p.begin(metres, 100 + layer * 17);
    paint(p);
    p.store(slot, colour, slopes, how);
  });
  // same bytes, plain view: WebGL will not take the clamped kind
  return { colour: new Uint8Array(colour.buffer), slopes: new Uint8Array(slopes.buffer) };
}
