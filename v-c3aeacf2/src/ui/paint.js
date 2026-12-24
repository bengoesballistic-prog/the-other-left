// Hand-painted lettering. The game title and the wreck screen should look like somebody did them with a wide
// brush and no patience, at any size, so they are painted here instead of shipped as pictures:
//   1. letters, brush strokes, drips and spatter are drawn as one flat white stencil;
//   2. bristle marks are dragged along whichever way each stroke runs (line integral convolution of noise);
//   3. paint thins out where the brush ran dry, ridges catch the light, and a sloppy pale undercoat
//      keeps the red readable on any piece of forest.
// A sign is a pile of such layers, first one at the bottom.
import { Rng, clamp, clamp01, noise2, smoothstep } from '../core/math.js';

/**
 * @typedef {object} Word
 * @property {string} text
 * @property {number} x      left end of the baseline, in sign units
 * @property {number} y
 * @property {number} size
 * @property {number} [rot]  radians, + = clockwise
 * @property {number} [wild] how uneven the letters are, 0..1
 * @property {number} [gap]  extra space between letters, in letter heights
 */
/**
 * @typedef {object} Stroke  one pull of a flat brush through these points
 * @property {number[][]} pts
 * @property {number} width
 * @property {number} [dry]  0..1, how soon the brush runs out
 */
/**
 * @typedef {object} Layer
 * @property {Word[]} [words]
 * @property {Stroke[]} [strokes]
 * @property {number} [drips]      how many runs of paint
 * @property {number} [dripLength]
 * @property {number} [spatter]    how many flecks, anywhere
 * @property {number} [splash]     how many flecks thrown up from the lower right corner
 * @property {number[]} [paint]    rgb 0..255
 * @property {number[] | null} [under]  undercoat rgb, null for none
 * @property {number} [underWidth] how far the undercoat sticks out, sign units
 * @property {number[]} [underShift]  the undercoat went on first, and not quite in the same place
 * @property {number} [dry]        0..1, how thin the paint gets
 */
/** @typedef {{ w: number, h: number, seed: number, layers: Layer[] }} Sign */

export const PAINT_FONT = 'Knewave';
export const RED = [205, 55, 24];
export const PRIMER = [232, 219, 188];
export const TAR = [38, 24, 15];

/** @param {CanvasRenderingContext2D} ctx @param {Word} word @param {Rng} rng */
function drawWord(ctx, word, rng) {
  const { text, x, y, size, rot = 0, wild = 0.5, gap = 0 } = word;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.font = `${size}px "${PAINT_FONT}"`;
  ctx.textBaseline = 'alphabetic';
  for (let i = 0; i < text.length; i++) {
    const wide = ctx.measureText(text[i]).width;
    // measuring the run up to each letter keeps the font's own kerning
    const left = ctx.measureText(text.slice(0, i + 1)).width - wide + i * gap * size;
    const grow = 1 + rng.gauss() * 0.045 * wild;
    ctx.save();
    ctx.translate(left + wide / 2, rng.gauss() * size * 0.022 * wild);
    ctx.rotate(rng.gauss() * 0.05 * wild);
    ctx.scale(grow, 1 + (grow - 1) * 1.6);
    ctx.fillText(text[i], -wide / 2, 0);
    ctx.restore();
  }
  ctx.restore();
}

/** Points along a smooth (Catmull-Rom) curve through `pts`, about `step` apart. */
function smoothPath(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    const along = (a, t) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t
      + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t);
    for (let j = 0; j < n; j++) out.push([along(0, j / n), along(1, j / n)]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Many bristles side by side, each lifting off and running dry in its own time. */
function drawStroke(ctx, stroke, rng) {
  const { pts, width, dry = 0.5 } = stroke;
  const path = smoothPath(pts, 3);
  const n = Math.max(6, Math.round(width / 2.2));
  const seed = rng.int(9999);
  const normals = path.map((_, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let b = 0; b < n; b++) {
    const side = (b / (n - 1) - 0.5) * 2;
    const across = side * width / 2 + rng.gauss() * 0.6;
    const first = Math.floor(rng.next() * width * 0.12);
    const last = path.length - Math.floor((rng.next() * 0.3 + Math.abs(side) * 0.12) * dry * path.length * 0.5);
    ctx.lineWidth = rng.range(2.2, 3.8);
    ctx.beginPath();
    let down = false;
    for (let i = first; i < last; i++) {
      // each bristle skips more and more as the paint runs out
      if (noise2(b * 0.6, i * 0.035, seed) * 0.5 + 0.5 < smoothstep(0.35, 1.05, i / path.length) * dry * 0.72) { down = false; continue; }
      const x = path[i][0] + normals[i][0] * across, y = path[i][1] + normals[i][1] * across;
      if (down) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      down = true;
    }
    ctx.stroke();
  }
}

/** Runs of wet paint, starting from the underside of whatever is already on the stencil. */
function drawDrips(ctx, layer, k, rng) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const data = ctx.getImageData(0, 0, W, H).data;
  const solid = (x, y) => data[(y * W + x) * 4 + 3] > 200;
  for (let made = 0, tries = 0; tries < 600 && made < layer.drips; tries++) {
    const x = Math.floor(rng.range(0.03, 0.97) * W);
    // walk up from a random empty spot until we meet paint: that is an underside
    let y = Math.floor(rng.range(0.2, 1) * (H - 1));
    if (solid(x, y)) continue;
    while (y > 0 && !solid(x, y)) y--;
    if (y < H * 0.08 || !solid(x, Math.max(0, y - Math.round(12 * k)))) continue;
    const width = rng.range(6, 11), length = (layer.dripLength || 60) * (0.3 + rng.next() ** 2);
    const px = x / k, py = y / k - 3;
    ctx.beginPath();
    ctx.moveTo(px - width * 1.6, py);
    ctx.quadraticCurveTo(px - width * 0.45, py + width, px - width * 0.4, py + length * 0.35);
    ctx.lineTo(px - width * 0.42, py + length);
    ctx.arc(px, py + length, width * 0.58, Math.PI, 0, true);
    ctx.lineTo(px + width * 0.4, py + length * 0.35);
    ctx.quadraticCurveTo(px + width * 0.45, py + width, px + width * 1.6, py);
    ctx.fill();
    made++;
  }
}

function drawSpatter(ctx, sign, layer, rng) {
  for (let i = 0; i < layer.spatter; i++) {
    const r = 0.8 + 5.5 * rng.next() ** 5;
    ctx.beginPath();
    ctx.ellipse(rng.range(0.02, 0.98) * sign.w, rng.range(0.03, 0.97) * sign.h, r * rng.range(1, 1.8), r, rng.range(-0.5, 0.5), 0, 7);
    ctx.fill();
  }
}

/** Small and dense near the corner, further apart and stretched the further they flew. */
function drawSplash(ctx, sign, layer, rng) {
  for (let i = 0; i < layer.splash; i++) {
    const angle = rng.range(3.2, 4.65), far = rng.next() ** 1.7;
    const r = (1 + 9 * rng.next() ** 6) * (1.15 - far * 0.7);
    ctx.beginPath();
    ctx.ellipse(sign.w + Math.cos(angle) * far * sign.w, sign.h + Math.sin(angle) * far * sign.h, r * rng.range(1, 1 + far * 2.4), r, angle, 0, 7);
    ctx.fill();
  }
}

/** Box blur, a few times over: close enough to a soft bell shape. Works in place. */
function blur(a, w, h, radius, passes = 2) {
  const r = Math.max(1, Math.round(radius));
  const line = new Float32Array(Math.max(w, h));
  const pass = (n, count, start, stride) => {
    for (let c = 0; c < count; c++) {
      const o = c * start;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += a[o + clamp(i, 0, n - 1) * stride];
      for (let i = 0; i < n; i++) {
        line[i] = sum / (2 * r + 1);
        sum += a[o + Math.min(n - 1, i + r + 1) * stride] - a[o + Math.max(0, i - r) * stride];
      }
      for (let i = 0; i < n; i++) a[o + i * stride] = line[i];
    }
  };
  for (let p = 0; p < passes; p++) { pass(w, h, w, 1); pass(h, w, 1, w); }
  return a;
}

/** Bristle marks, 0..1: noise smeared along the direction each stroke runs. */
function bristles(cover, w, h, reach) {
  const rng = new Rng(1); // its own, because it uses one number per pixel and the signs must not change with their size
  const n = w * h, soft = blur(Float32Array.from(cover), w, h, 1);
  const xx = new Float32Array(n), xy = new Float32Array(n), yy = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = soft[i + 1] - soft[i - 1], gy = soft[i + w] - soft[i - w];
      xx[i] = gx * gx; xy[i] = gx * gy; yy[i] = gy * gy;
    }
  }
  // Both edges of a stroke point across it. Averaged over about a stroke's width, that tells the inside of the
  // letter which way the brush went.
  blur(xx, w, h, reach, 3); blur(xy, w, h, reach, 3); blur(yy, w, h, reach, 3);
  const tx = new Float32Array(n), ty = new Float32Array(n), grain = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // Deep inside a fat stroke there is no edge to go by: lean with the letters, which slant to the right.
    const across = 0.5 * Math.atan2(2 * (xy[i] + 0.00012), xx[i] - yy[i] + 0.00045);
    tx[i] = -Math.sin(across); ty[i] = Math.cos(across);
    grain[i] = rng.next();
  }
  const out = new Float32Array(n).fill(0.5);
  let sum = 0, sum2 = 0, count = 0;
  const wet = [];
  for (let i = 0; i < n; i++) {
    if (cover[i] < 0.02) continue;
    let v = grain[i];
    for (let side = -1; side <= 1; side += 2) {
      let x = i % w, y = (i / w) | 0, dx = tx[i] * side, dy = ty[i] * side;
      for (let s = 0; s < 15; s++) {
        x += dx; y += dy;
        const j = clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1);
        v += grain[j];
        const keep = tx[j] * dx + ty[j] * dy < 0 ? -1 : 1; // the field has no arrows, only lines
        dx = tx[j] * keep; dy = ty[j] * keep;
      }
    }
    out[i] = v;
    wet.push(i);
    sum += v; sum2 += v * v; count++;
  }
  const mean = sum / Math.max(1, count), spread = Math.sqrt(Math.max(1e-6, sum2 / Math.max(1, count) - mean * mean));
  for (const i of wet) out[i] = clamp01(0.5 + (out[i] - mean) / spread * 0.24);
  return out;
}

/** The part of the stencil that has anything on it, grown by `pad` and snapped to even pixels. */
function boundsOf(ctx, pad) {
  const W = ctx.canvas.width, H = ctx.canvas.height, data = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      if (!data[(y * W + x) * 4 + 3]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  if (x1 < x0) return null;
  const even = (v) => Math.round(v / 2) * 2;
  x0 = even(Math.max(0, x0 - pad)); y0 = even(Math.max(0, y0 - pad));
  return { x: x0, y: y0, w: even(Math.min(W, x1 + pad)) - x0, h: even(Math.min(H, y1 + pad)) - y0 };
}

/** Paint one layer onto the sign. @param {CanvasRenderingContext2D} target @param {Sign} sign @param {Layer} layer @param {number} k pixels per sign unit @param {Rng} rng */
function paintLayer(target, sign, layer, k, rng) {
  const canvas = document.createElement('canvas');
  canvas.width = target.canvas.width; canvas.height = target.canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  for (const word of layer.words || []) drawWord(ctx, word, rng);
  for (const stroke of layer.strokes || []) drawStroke(ctx, stroke, rng);
  if (layer.drips) drawDrips(ctx, layer, k, rng);
  if (layer.spatter) drawSpatter(ctx, sign, layer, rng);
  if (layer.splash) drawSplash(ctx, sign, layer, rng);

  const box = boundsOf(ctx, 26 * k);
  if (!box) return;
  const W = box.w, H = box.h;
  const image = ctx.getImageData(box.x, box.y, W, H), px = image.data;
  // the slow part runs at half size, nobody can tell
  const w = W / 2, h = H / 2;
  const cover = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * 2 * W + x * 2) * 4 + 3;
      cover[y * w + x] = (px[i] + px[i + 4] + px[i + W * 4] + px[i + W * 4 + 4]) / 1020;
    }
  }
  // about a quarter of a stroke, so both edges have a say in the middle of it
  const reach = Math.max(12, ...(layer.words || []).map((word) => word.size * 0.05));
  const marks = bristles(cover, w, h, reach * k / 2);
  const edge = blur(Float32Array.from(cover), w, h, 1.6 * k / 2);
  const under = layer.under === undefined ? PRIMER : layer.under;
  const halo = under ? blur(Float32Array.from(cover), w, h, (layer.underWidth ?? 4) * k / 2) : null;
  const [shiftX, shiftY] = (layer.underShift || [5, 6]).map((v) => v * k);
  const paint = layer.paint || RED, dryness = layer.dry ?? 0.6, seed = rng.int(9999);

  // slow, soft variation: how the undercoat wandered, and where the brush was nearly empty. Half size will do.
  const sway = new Float32Array(w * h), patches = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      sway[y * w + x] = noise2(x / (30 * k), y / (30 * k), seed + 3) * 5 * k;
      patches[y * w + x] = noise2(x / (52 * k), y / (35 * k), seed + 7) * 0.5 + 0.5;
    }
  }
  const sample = (a, x, y) => {
    const fx = clamp(x / 2 - 0.25, 0, w - 1.001), fy = clamp(y / 2 - 0.25, 0, h - 1.001);
    const ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy, i = iy * w + ix;
    return (a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (a[i + w] * (1 - u) + a[i + w + 1] * u) * v;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      let near = 0;
      if (halo) {
        const s = sway[(y >> 1) * w + (x >> 1)];
        near = sample(halo, x - shiftX + s, y - shiftY - s * 0.6);
      }
      const here = sample(edge, x, y);
      if (near < 0.1 && here < 0.02) { px[o + 3] = 0; continue; }
      const mark = sample(marks, x, y);
      const rough = noise2(x / (3.1 * k), y / (3.1 * k), seed);
      const patch = sample(patches, x, y);
      // the edge of the paint breaks up along the bristle marks
      const body = smoothstep(0.4, 0.62, here + (mark - 0.5) * 0.26 + rough * 0.08);
      const thin = smoothstep(0.42, 0.95, patch) * dryness * 0.8;
      const a = body * smoothstep(thin - 0.14, thin + 0.1, mark);
      // ridges and rims, lit from the upper left like everything else in the game
      const d = 1.6 * k;
      const ridge = sample(marks, x + d, y + d) - sample(marks, x - d, y - d);
      const rim = sample(edge, x + d, y + d) - sample(edge, x - d, y - d);
      const shade = 0.93 + (mark - 0.5) * 0.24 + ridge * 0.22 + rim * 0.3 + (patch - 0.5) * 0.12;
      const base = under ? smoothstep(0.14, 0.175, near + rough * 0.008) * (1 - a) : 0;
      const primer = 0.94 + rough * 0.04 + (mark - 0.5) * 0.14;
      const alpha = a + base;
      if (alpha <= 0) { px[o + 3] = 0; continue; }
      for (let c = 0; c < 3; c++) px[o + c] = (paint[c] * shade * a + (under ? under[c] * primer * base : 0)) / alpha;
      px[o + 3] = alpha * 255;
    }
  }
  ctx.putImageData(image, box.x, box.y);
  target.drawImage(canvas, box.x, box.y, W, H, box.x, box.y, W, H);
}

/** The paint font has to be loaded first. @param {Sign} sign @param {number} width in device pixels @returns {HTMLCanvasElement} */
export function paintSign(sign, width) {
  const k = width / sign.w;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sign.w * k / 2) * 2;
  canvas.height = Math.round(sign.h * k / 2) * 2;
  const ctx = canvas.getContext('2d');
  sign.layers.forEach((layer, i) => paintLayer(ctx, sign, layer, k, new Rng(sign.seed * 97 + i)));
  return canvas;
}
