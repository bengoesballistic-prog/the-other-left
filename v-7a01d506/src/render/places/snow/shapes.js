// The shapes of a winter wood, as low meshes that are bent into a different tree for every place they stand in.
// Everything is one unit tall. Corners carry aPart = how snowy, what is underneath (see MAT), how open to the sky, own number;
// and uv, which is below zero on solid parts and points into the twig sheet on see-through ones.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, lerp, noise2, smoothstep, TAU } from '../../../core/math.js';

export const MAT = Object.freeze({ needles: 0, bark: 1, birch: 2, rock: 3 });
/** where things are on the twig sheet: [u0, u1] */
export const SHEET = Object.freeze({ sprays: [[0, 1 / 3], [1 / 3, 2 / 3]], twigs: [[2 / 3, 5 / 6], [5 / 6, 1]], width: 1536, height: 512 });

export class Clay {
  constructor() { this.p = []; this.uv = []; this.a = []; this.i = []; }
  /** @returns {number} */
  v(x, y, z, snow, mat, open, own, u = -1, w = -1) { this.p.push(x, y, z); this.uv.push(u, w); this.a.push(snow, mat, open, own); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** @param {number} [round] how much the normals lean outward from the trunk: 0 = as built. Makes a crown read as one body */
  geometry(round = 0) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setIndex(this.i); g.computeVertexNormals();
    const n = g.attributes.normal, p = this.p, v = new THREE.Vector3(), o = new THREE.Vector3();
    if (round) for (let i = 0; i < n.count; i++) {
      if (this.a[i * 4 + 1] !== MAT.needles) continue;
      const l = Math.hypot(p[i * 3], p[i * 3 + 2]) || 1; o.set(p[i * 3] / l, 0.55, p[i * 3 + 2] / l).normalize();
      v.fromBufferAttribute(n, i).lerp(o, round).normalize(); n.setXYZ(i, v.x, v.y, v.z);
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.a, 4));
    return g;
  }
}

/** profile of a bough from trunk to tip: how thick the snow lies */
const THICK = [0.45, 0.95, 1.1, 0.9, 0.2];
const along = (list, t) => { const f = clamp01(t) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(f)); return lerp(list[i], list[i + 1], f - i); };

/**
 * One bough: a sagging mitten with the picture of a loaded spray on it, and the same outline again in the dark underneath.
 * @param {Clay} c @param {Rng} rng @param {number} H height of the tree in m, everything else is in m too
 */
function bough(c, rng, H, { y0, turn, long, wide, droop, thick, steps, across, open }) {
  const cx = Math.cos(turn), cz = Math.sin(turn), own = rng.next(), seed = rng.int(1e5), k = 1 / H, bend = rng.range(-0.25, 0.25), [u0, u1] = SHEET.sprays[rng.int(2)], roll = rng.range(-0.18, 0.18);
  for (const top of [1, 0]) {
    const cols = top ? across : 2, rows = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, r = 0.05 + long * t * (1 - 0.13 * t * droop), y = y0 + long * (0.16 * t - droop * t * t * 0.86), s = bend * long * t * t * 0.5, h = thick * along(THICK, t), row = [];
      for (let j = 0; j <= cols; j++) {
        const f = (j / cols) * 2 - 1, lump = 1 + 0.4 * noise2(t * 3.1 + own * 50, f * 1.6, seed), side = s + wide * f, over = 1 - f * f;
        row.push(c.v((cx * r - cz * side) * k, (y + (top ? h * Math.sqrt(over) * lump : -0.05) - 0.42 * wide * f * f + roll * wide * f) * k, (cz * r + cx * side) * k, top, MAT.needles, open * (top ? lerp(0.74, 1, t) : 0.6), own, lerp(u0, u1, (f + 1) / 2), lerp(0.01, 0.99, t)));
      }
      rows.push(row);
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < cols; j++) { const q = [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]]; if (!top) q.reverse(); c.quad(q[0], q[1], q[2], q[3]); }
  }
}

/** A tube of rings [x, y, z, radius] */
function tube(c, rings, sides, mat, snow, open, H) {
  const k = 1 / H, first = c.p.length / 3;
  rings.forEach(([x, y, z, r], q) => { for (let i = 0; i <= sides; i++) { const a = (i / sides) * TAU; c.v((x + Math.cos(a) * r) * k, y * k, (z + Math.sin(a) * r) * k, typeof snow === 'function' ? snow(a, q / (rings.length - 1)) : snow, mat, open, i / sides); } });
  for (let q = 0; q + 1 < rings.length; q++) for (let i = 0; i < sides; i++) { const a = first + q * (sides + 1) + i, b = a + sides + 1; c.quad(a, b, b + 1, a + 1); }
}

const FORMS = {
  spruce: { H: 13, long: (y) => 2.0 * (1 - y) ** 0.72 + 0.34, wide: 0.66, droop: [0.80, 0.42], thick: 0.20, foot: 0.045 },
  candle: { H: 11.5, long: (y) => 1.05 * (1 - y) ** 0.55 + 0.26, wide: 0.46, droop: [1.3, 0.9], thick: 0.16, foot: 0.05 },
};
/** A spruce with a winter's load. lod: 0 near, 1 middle distance */
export function loadedSpruce(which, lod, seed, level) {
  const { H, long, wide, droop, thick, foot } = FORMS[which], rng = new Rng(seed), c = new Clay(), near = lod === 0, slim = which === 'candle';
  const tiers = near ? (level === 'low' ? 10 : 15) : 9, grow = near ? 1 : 1.35;
  for (let k = 0; k < tiers; k++) {
    const y = lerp(foot, 0.945, (k + rng.range(-0.18, 0.18)) / (tiers - 1) * 0.98 + 0.01), L = long(clamp01(y)), n = Math.max(near ? 5 : 4, Math.round((slim ? 6 : 8.6) * (0.42 + 0.62 * L / long(0)) / (near ? 1 : 1.35))), first = rng.next() * TAU;
    for (let i = 0; i < n; i++) bough(c, rng, H, {
      y0: y * H + rng.range(-0.3, 0.3), turn: first + ((i + rng.range(-0.2, 0.2)) / n) * TAU, long: L * rng.range(0.62, 1.16), wide: wide * grow * rng.range(0.8, 1.2) * (0.55 + 0.5 * L / long(0)), droop: lerp(droop[0], droop[1], y) * rng.range(0.85, 1.2),
      thick: thick * rng.range(0.7, 1.35) * (near ? 1 : 1.1), steps: near ? 4 : 2, across: near && level !== 'low' ? 4 : 2, open: lerp(0.62, 1, smoothstep(0, 0.7, y)),
    });
  }
  // the dark in the middle, and the tip with its cap
  tube(c, [[0, foot * H, 0, long(0) * 0.42], [0, H * 0.45, 0, long(0.45) * 0.42], [0, H * 0.95, 0, 0.05]], near ? 7 : 5, MAT.needles, (a, t) => 0.42 + 0.5 * t, 0.62, H);
  tube(c, [[0, -0.6, 0, 0.27], [0, 0.3, 0, 0.22], [0, H * 0.2, 0, 0.17]], near ? 8 : 5, MAT.bark, (a) => 0.2 + 0.5 * smoothstep(0.2, 0.9, Math.cos(a - 3.6)), 0.6, H);
  tube(c, [[0, H * 0.90, 0, 0.16], [0.02, H * 0.945, 0.02, 0.13], [0, H * 0.975, 0, 0.085], [0.01, H, 0, 0.015]], near ? 6 : 4, MAT.needles, 0.95, 1, H);
  return c.geometry(near ? 0.24 : 0.34);
}
/** The same tree as its shadow knows it: ragged cones */
export function spruceShadow(which, seed) {
  const { H, long, foot } = FORMS[which], rng = new Rng(seed), c = new Clay(), tiers = 11;
  for (let k = 0; k < tiers; k++) {
    const y = lerp(foot, 0.86, k / (tiers - 1)), L = long(y) * rng.range(0.8, 1.1), n = 13, tip = c.v(0, Math.min(1, y + 0.13), 0, 0, 0, 1, 0), first = c.p.length / 3;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + k, r = L * rng.range(0.55, 1.08) / H; c.v(Math.cos(a) * r, y - (L * rng.range(0.25, 0.55)) / H, Math.sin(a) * r, 0, 0, 1, 0); }
    for (let i = 0; i < n; i++) c.i.push(tip, first + ((i + 1) % n), first + i);
  }
  tube(c, [[0, -0.6, 0, 0.25], [0, H * 0.3, 0, 0.15]], 5, MAT.bark, 0, 1, H);
  return c.geometry();
}

/** A birch white with frost: a bent stem, a few limbs, and clouds of twigs */
export function frostedBirch(lod, seed, level) {
  const H = 11, rng = new Rng(seed), c = new Clay(), near = lod === 0, stem = [], bow = rng.next() * TAU, n = near ? 8 : 4;
  const axis = (t) => { const b = 0.75 * t * t; return [Math.cos(bow) * b + 0.08 * Math.sin(t * 9), H * t, Math.sin(bow) * b + 0.08 * Math.cos(t * 7), 0.135 * (1 - t) ** 0.8 + 0.012]; };
  stem.push([0, -0.6, 0, 0.17]); for (let i = 0; i < n; i++) stem.push(/** @type {any} */ (axis(i / (n - 1) * 0.97 + 0.012)));
  tube(c, stem, near ? 8 : 5, MAT.birch, (a, t) => 0.12 + 0.55 * smoothstep(0.3, 1, Math.cos(a - 3.6)) * (1 - t * 0.5), 1, H);
  const limbs = near ? (level === 'low' ? 7 : 11) : 5, cards = lod === 2 ? 14 : near ? (level === 'low' ? 20 : 40) : level === 'low' ? 10 : 18, tips = [];
  for (let i = 0; i < limbs; i++) {
    const t = lerp(0.28, 0.9, (i + rng.next() * 0.7) / limbs), a = rng.next() * TAU, [x, y, z, r] = axis(t), L = lerp(2.3, 0.8, t) * rng.range(0.8, 1.15), up = rng.range(0.75, 1.15);
    const p1 = [x + Math.cos(a) * L * 0.5, y + L * 0.5 * up, z + Math.sin(a) * L * 0.5, r * 0.32], p2 = [x + Math.cos(a) * L, y + L * 0.72 * up, z + Math.sin(a) * L, 0.012];
    if (lod < 2) tube(c, [[x, y, z, r * 0.5], p1, p2], near ? 4 : 3, MAT.birch, 0.5, 1, H);
    tips.push([p1, p2]);
  }
  for (let i = 0; i < cards; i++) {
    const [p1, p2] = tips[i % tips.length], t = rng.range(-0.3, 1.15), up = i < 4 ? H * rng.range(0.86, 0.95) : 0, base = up ? [axis(up / H)[0], up, axis(up / H)[2]] : [lerp(p1[0], p2[0], t), lerp(p1[1], p2[1], t), lerp(p1[2], p2[2], t)];
    // hang from the limb, fan out from the stem
    const a = Math.atan2(base[2], base[0]) + rng.range(-0.9, 0.9), size = rng.range(0.85, 1.35) * (near ? 1 : lod === 2 ? 1.5 : 1.4), w = size * 0.52, tall = size * 1.05, lean = rng.range(0.1, 0.5), cell = SHEET.twigs[i & 1], own = rng.next();
    const cx = Math.cos(a), cz = Math.sin(a), tx = -cz, tz = cx, k = 1 / H, y1 = base[1] + 0.32 * tall, y0 = y1 - tall;
    const q = [[-w, 1], [w, 1], [w, 0], [-w, 0]].map(([s, v], j) => c.v((base[0] + tx * s + cx * lean * (1 - v)) * k, (v ? y1 : y0) * k, (base[2] + tz * s + cz * lean * (1 - v)) * k, 0.9, MAT.birch, 0.95, own, j === 0 || j === 3 ? cell[0] + 0.004 : cell[1] - 0.004, v ? 0.995 : 0.005));
    c.quad(q[0], q[1], q[2], q[3]);
  }
  return c.geometry();
}

/** Something round that the snow has buried or put a cap on. what: a young spruce that has given up, a boulder, a stump */
export function lump(what, seed, level) {
  const c = new Clay(), sides = level === 'low' ? 9 : 14, rings = level === 'low' ? 7 : 12, first = 0;
  for (let q = 0; q <= rings; q++) for (let i = 0; i <= sides; i++) {
    const t = q / rings, a = (i / sides) * TAU, ax = Math.cos(a), az = Math.sin(a), n = noise2(ax * 1.9 + 9, az * 1.9 + t * 4, seed), n2 = noise2(ax * 4 + 3, az * 4 + t * 9, seed + 1);
    let r, y = t, snow = 1, mat = /** @type {number} */ (MAT.needles);
    if (what === 'ghost') {
      // three or four shapeless storeys, each sagging over the one below, bowing to one side
      const storey = 1 - Math.abs(((t * 3.6 + 0.3 * n) % 1) - 0.42) * 0.75; r = (0.33 * Math.sqrt(Math.max(0, 1 - t ** 2.2)) * (0.70 + 0.44 * storey) * (1 - 0.45 * t)) * (1 + 0.28 * n);
      snow = 0.98 - 0.62 * smoothstep(0.55, 0.95, ((t * 3.6 + 0.3 * n) % 1)) * smoothstep(0.0, 0.5, n2) * (1 - t);
      y = t - 0.05; c.v(ax * r + 0.16 * t * t * t, y, az * r + 0.05 * t * t, snow, mat, 0.75 + 0.25 * t, 0.5);
      continue;
    }
    if (what === 'boulder') {
      mat = MAT.rock; r = 0.78 * Math.sqrt(Math.max(0, 1 - (t * 0.96) ** 2.6)) * (1 + 0.16 * n + 0.05 * n2); y = t * 1.02 - 0.12 + 0.05 * n; snow = smoothstep(0.30, 0.62, t + 0.18 * n + 0.1 * n2) * 1.2;
      if (t > 0.45) r *= 1.05;
    } else {
      mat = MAT.bark; const wood = 0.40 + 0.05 * n2; r = t < 0.52 ? wood * (1 + 0.5 * (1 - t / 0.52) ** 3) : 0.52 * Math.sqrt(Math.max(0, 1 - ((t - 0.52) / 0.48) ** 2.4)) * (1 + 0.07 * n); y = t * 1.55 - 0.2; snow = t < 0.5 ? 0.12 + 0.3 * smoothstep(0.1, 0.6, n) : 1.2;
    }
    c.v(ax * r, y, az * r, snow, mat, 0.7 + 0.3 * t, 0.5);
  }
  for (let q = 0; q < rings; q++) for (let i = 0; i < sides; i++) { const a = first + q * (sides + 1) + i, b = a + sides + 1; c.quad(a, b, b + 1, a + 1); }
  const g = c.geometry(), n = g.attributes.normal;
  for (let q = 0; q <= rings; q++) {                 // the seam
    const a = q * (sides + 1), b = a + sides, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/** What is not worth a mesh: sprays of spruce under their load, seen from above, and birch twigs white with frost */
export function twigSheet(level) {
  const { width: W, height: H } = SHEET, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }), rng = new Rng(907);
  g.lineCap = 'round';
  // sprays: the stem runs up the picture, side twigs lean forward. First all the needles, then snow in cushions, thickest along the middle
  for (let cell = 0; cell < 2; cell++) {
    g.save(); g.beginPath(); g.rect(cell * 512 + 2, 0, 508, H); g.clip(); g.translate(cell * 512 + 256, H);
    const limbs = [[0, 0, 0, -494, 1]];
    for (let i = 0; i < 21; i++) { const t = (i + 0.4) / 21, side = i & 1 ? 1 : -1, long = 232 * Math.sin(0.42 + t * 2.35) ** 0.85 * rng.range(0.78, 1.06), a = lerp(0.62, 1.02, t) * rng.range(0.9, 1.1); limbs.push([0, -t * 470, side * Math.cos(a) * long, -t * 470 - Math.sin(a) * long * 0.92, 0.8]); }
    const point = (/** @type {number[]} */ [x0, y0, x1, y1], t) => [lerp(x0, x1, t), lerp(y0, y1, t) + 14 * t * t];
    for (const l of limbs) {
      const a = Math.atan2(l[3] - l[1], l[2] - l[0]), n = Math.round(Math.hypot(l[2] - l[0], l[3] - l[1]) / 3.4);
      for (let q = 0; q <= n; q++) for (const s of [-1, 1]) {
        const [x, y] = point(l, q / n), b = a + s * rng.range(0.45, 0.85), m = rng.range(17, 30) * (1 - 0.35 * q / n), k = rng.range(0.65, 1.25), frost = rng.chance(0.22);
        g.strokeStyle = frost ? `rgb(${128 * k | 0},${146 * k | 0},${152 * k | 0})` : `rgb(${36 * k | 0},${54 * k | 0},${44 * k | 0})`; g.lineWidth = rng.range(3, 5);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * m, y + Math.sin(b) * m); g.stroke();
      }
    }
    const cushions = [];
    for (const l of limbs) { const n = Math.round(Math.hypot(l[2] - l[0], l[3] - l[1]) / 15); for (let q = 0; q <= n; q++) { if (rng.chance(0.07)) continue; const t = q / n, [x, y] = point(l, t); cushions.push([x + rng.range(-5, 5), y + rng.range(-5, 5), rng.range(14, 25) * l[4] * (1.12 - 0.5 * t)]); } }
    cushions.sort((p, q) => q[1] - p[1]);
    for (const [x, y, r] of cushions) {
      const s = g.createRadialGradient(x - r * 0.1, y - r * 0.15, r * 0.1, x, y, r); s.addColorStop(0, 'rgb(250,251,254)'); s.addColorStop(0.55, 'rgb(233,238,247)'); s.addColorStop(1, 'rgb(186,198,217)');
      g.fillStyle = s; g.beginPath(); for (let q = 0; q < 9; q++) { const a = (q / 9) * TAU, m = r * rng.range(0.86, 1.08); g.lineTo(x + Math.cos(a) * m, y + Math.sin(a) * m); } g.closePath(); g.fill();
    }
    g.restore();
  }
  // frost: every twig carries a crust thicker than itself
  for (let cell = 0; cell < 2; cell++) {
    const x0 = 1024 + cell * 256;
    g.save(); g.beginPath(); g.rect(x0 + 2, 0, 252, H); g.clip();
    const twig = (x, y, a, len, w, deep) => {
      if (deep < 0 || len < 7) return;
      const n = 6; let px = x, py = y;
      for (let q = 0; q < n; q++) {
        a += rng.range(-0.16, 0.16) + (Math.PI / 2 - a) * 0.05; const nx = px + Math.cos(a) * len / n, ny = py + Math.sin(a) * len / n, k = rng.range(0.86, 1.04);
        g.strokeStyle = `rgb(${212 * k | 0},${219 * k | 0},${230 * k | 0})`; g.lineWidth = w * 0.8 + 1.5; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
        if (deep > 1) { g.strokeStyle = 'rgb(96,88,92)'; g.lineWidth = w * 0.5; g.beginPath(); g.moveTo(px, py + 1.5); g.lineTo(nx, ny + 1.5); g.stroke(); }
        if (q && rng.chance(0.95)) twig(nx, ny, a + (rng.chance(0.5) ? 1 : -1) * rng.range(0.35, 0.8), len * rng.range(0.42, 0.66), w * 0.62, deep - 1);
        px = nx; py = ny;
      }
    };
    for (let i = 0; i < 5; i++) twig(x0 + 128 + rng.range(-26, 26), 6 + i * 12, Math.PI / 2 + (i - 2) * 0.36 + rng.range(-0.1, 0.1), rng.range(290, 430), 4.2, 3);
    g.restore();
  }
  const px = g.getImageData(0, 0, W, H).data, k = level === 'low' ? 2 : 1, w = W / k, h = H / k, out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = ((h - 1 - y) * w + x) * 4, i = (y * k * W + x * k) * 4, a = px[i + 3], twigs = x * k >= 1024;
    // empty places get the colour of what grows there, or small pictures would fade to black at the edges
    out[o] = a > 20 ? px[i] : twigs ? 205 : 96; out[o + 1] = a > 20 ? px[i + 1] : twigs ? 216 : 112; out[o + 2] = a > 20 ? px[i + 2] : twigs ? 232 : 120; out[o + 3] = a;
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
