// Four kinds of surface, painted once: fresh powder, snow that wheels have polished, what a plough leaves, and black ice.
// Red and green: slope. Blue: height. Alpha: something of its own per layer.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, smoothstep } from '../../../core/math.js';
import { addOctave, blur, fbm } from '../../world/noise.js';

export const LAYER = Object.freeze({ powder: 0, packed: 1, clods: 2, ice: 3 });
/** slope that red or green = 1 stands for: metres up per metre, at the size each layer is meant to be seen */
export const STEEP = 1.6;
/** how many metres one tile covers */
export const METRES = [3.2, 2.4, 1.7, 13];

/** @param {'low' | 'medium' | 'high'} level */
export function snowTextures(level) {
  const size = level === 'low' ? 256 : 512, n = size * size, m = size - 1, out = new Uint8Array(n * 4 * 4);
  /** @param {number} layer @param {Float32Array} h heights, m @param {(i: number) => number} extra */
  const write = (layer, h, extra) => {
    const k = size / METRES[layer] / 2 / STEEP;
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { if (h[i] < lo) lo = h[i]; if (h[i] > hi) hi = h[i]; }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, o = (layer * n + i) * 4;
      out[o] = clamp01(0.5 + 0.5 * k * (h[y * size + ((x + 1) & m)] - h[y * size + ((x - 1) & m)])) * 255;
      out[o + 1] = clamp01(0.5 + 0.5 * k * (h[((y + 1) & m) * size + x] - h[((y - 1) & m) * size + x])) * 255;
      out[o + 2] = ((h[i] - lo) / (hi - lo)) * 255; out[o + 3] = clamp01(extra(i)) * 255;
    }
  };
  const grain = (cells, seed) => addOctave(new Float32Array(n), size, cells, 1, new Rng(seed));

  // ---- powder: soft hollows, faint ripples, and a crust of single flakes
  {
    const soft = fbm(size, 3, 4, 41, 0.42), ripple = addOctave(new Float32Array(n), size, 5, 1, new Rng(42), 26), g = grain(size / 2, 43), f = grain(Math.round(size / 5), 44), h = new Float32Array(n);
    for (let i = 0; i < n; i++) h[i] = 0.035 * soft[i] + 0.006 * ripple[i] * smoothstep(-0.2, 0.7, soft[i]) + 0.0022 * g[i] + 0.003 * f[i];
    write(LAYER.powder, h, (i) => 0.5 + 0.3 * f[i] + 0.3 * g[i]);
  }
  // ---- packed: x across the road, y along it. Scraped by studs, stamped by treads, crumbs lying about
  {
    const low = fbm(size, 4, 4, 51, 0.5), streak = addOctave(addOctave(new Float32Array(n), size, 90, 0.6, new Rng(52), 3), size, 170, 0.5, new Rng(53), 7), g = grain(size / 2, 54), crumb = blur(grain(size / 4, 55), size, 1, 1), h = new Float32Array(n);
    const lumps = new Float32Array(n);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, u = x / size, v = y / size;
      // tread blocks, in bands that come and go
      const band = smoothstep(0.1, 0.6, Math.sin(u * Math.PI * 8 + low[i] * 1.2)), lug = Math.sign(Math.sin(v * Math.PI * 2 * 34 + 1.4 * Math.sin(u * Math.PI * 32))) * band * smoothstep(-0.3, 0.6, low[(i + 77 * size) % n]);
      lumps[i] = smoothstep(0.42, 0.75, crumb[i] + 0.25 * low[i]);
      h[i] = 0.010 * low[i] + 0.0035 * streak[i] + 0.0022 * lug + 0.0012 * g[i] + 0.011 * lumps[i];
    }
    write(LAYER.packed, blur(h, size, 1, 1), (i) => 0.55 * lumps[i] + 0.25 + 0.25 * low[i]);
  }
  // ---- clods: what a plough pushes aside is not snow but furniture
  {
    const rng = new Rng(61), h = new Float32Array(n).fill(-1), id = new Float32Array(n), warp = fbm(size, 8, 4, 62, 0.55), g = grain(size / 2, 63), f = fbm(size, 14, 3, 64, 0.5);
    for (let c = 0; c < 150; c++) {
      const cx = rng.next() * size, cy = rng.next() * size, r = size * (0.022 + 0.075 * rng.next() ** 2.2), tall = r * rng.range(0.55, 0.95), a = rng.next() * 6.28, sq = rng.range(0.65, 1), ca = Math.cos(a), sa = Math.sin(a), tone = rng.next(), R = Math.ceil(r * 1.5);
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
        const px = (Math.floor(cx) + x) & m, py = (Math.floor(cy) + y) & m, i = py * size + px, u = (x * ca + y * sa) / r, v = (-x * sa + y * ca) / (r * sq);
        const d = Math.pow(Math.abs(u) ** 2.6 + Math.abs(v) ** 2.6, 1 / 2.6) + 0.16 * warp[i], q = tall * Math.sqrt(Math.max(0, 1 - d * d)) - tall * 0.25;
        if (d < 1 && q > h[i]) { h[i] = q; id[i] = tone; }
      }
    }
    const k = METRES[LAYER.clods] / size, z = new Float32Array(n);
    for (let i = 0; i < n; i++) z[i] = Math.max(h[i] * k, 0) * 0.75 + 0.013 * f[i] + 0.0014 * g[i];
    write(LAYER.clods, blur(z, size, 1, 1), (i) => (h[i] < 0 ? 0.25 : 0.45 + 0.4 * id[i]));
  }
  // ---- ice: cracks run between cells, a few long and white, many thin; bubbles; a skin of frost. Height carries the cracks
  {
    const warp = fbm(size, 3, 4, 71, 0.5), warp2 = fbm(size, 4, 4, 72, 0.5), frost = fbm(size, 5, 6, 73, 0.62), g = grain(size / 2, 74), crack = new Float32Array(n);
    for (const [cells, width, strength, bend] of [[3, 0.012, 1, 0.09], [7, 0.02, 0.55, 0.06], [15, 0.022, 0.22, 0.05]]) {
      const rng = new Rng(75 + cells), px = [], py = [], keep = [];
      for (let i = 0; i < cells * cells; i++) { px.push(rng.next()); py.push(rng.next()); keep.push(rng.next()); }
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const i = y * size + x, u = (x / size + bend * warp[i]) * cells, v = (y / size + bend * warp2[i]) * cells, iu = Math.floor(u), iv = Math.floor(v);
        let a = 9, b = 9, ka = 0, kb = 0;
        for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
          const c = (((iv + q) % cells + cells) % cells) * cells + (((iu + p) % cells + cells) % cells), d = Math.hypot(iu + p + px[c] - u, iv + q + py[c] - v);
          if (d < a) { b = a; kb = ka; a = d; ka = keep[c]; } else if (d < b) { b = d; kb = keep[c]; }
        }
        const some = smoothstep(0.35, 0.7, Math.abs(ka - kb) + 0.25 * warp[i] + 0.3);         // not every seam has cracked
        crack[i] = Math.max(crack[i], strength * some * smoothstep(width * cells * 0.5, 0, b - a));
      }
    }
    const h = new Float32Array(n);
    for (let i = 0; i < n; i++) { h[i] = crack[i]; }
    write(LAYER.ice, h, (i) => 0.5 + 0.42 * frost[i] + 0.06 * g[i]);
    // its slopes are the gentle waviness of the ice itself, not the cracks
    const wave = fbm(size, 9, 4, 78, 0.5), k = size / METRES[LAYER.ice] / 2 / STEEP;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const o = (LAYER.ice * n + y * size + x) * 4;
      out[o] = clamp01(0.5 + 0.5 * k * 0.02 * (wave[y * size + ((x + 1) & m)] - wave[y * size + ((x - 1) & m)])) * 255;
      out[o + 1] = clamp01(0.5 + 0.5 * k * 0.02 * (wave[((y + 1) & m) * size + x] - wave[((y - 1) & m) * size + x])) * 255;
    }
  }
  const t = new THREE.DataArrayTexture(out, size, size, 4);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = level === 'low' ? 2 : 6; t.needsUpdate = true;
  return t;
}
