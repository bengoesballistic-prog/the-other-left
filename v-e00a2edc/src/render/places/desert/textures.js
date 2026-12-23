// The pictures the desert is painted with, made at load: sandstone, and one sheet for everything flat.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, lerp, smoothstep } from '../../../core/math.js';
import { addOctave, fbm } from '../../world/noise.js';

const tiling = (data, size, renderer) => {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  return t;
};

/** How far every pixel is from the nearest border between scattered points: cracks, 0 = in the crack. Wraps. */
function cells(size, across, down, seed) {
  const rng = new Rng(seed), px = new Float32Array(across * down), py = new Float32Array(across * down), tone = new Float32Array(across * down);
  for (let i = 0; i < px.length; i++) { px[i] = rng.next(); py[i] = rng.next(); tone[i] = rng.next(); }
  const crack = new Float32Array(size * size), shade = new Float32Array(size * size), sx = across / size, sy = down / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = x * sx, fy = y * sy, ix = Math.floor(fx), iy = Math.floor(fy);
    let a = 9, b = 9, who = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = ((iy + j + down) % down) * across + ((ix + i + across) % across), d = Math.hypot(ix + i + px[c] - fx, iy + j + py[c] - fy);
      if (d < a) { b = a; a = d; who = c; } else if (d < b) b = d;
    }
    crack[y * size + x] = b - a; shade[y * size + x] = tone[who];
  }
  return { crack, shade };
}

/** Sandstone: thin beds, hard ones that stick out and soft ones the wind has eaten. RG: slopes, B: tone, A: how deep in a groove (0 = deep). Its v axis is up. */
export function rockTexture(renderer, size = 512) {
  const n = size * size, out = new Uint8Array(n * 4), m = size - 1, rng = new Rng(174);
  const joints = cells(size, 4, 7, 171), rough = fbm(size, 6, 7, 173, 0.62), warp = fbm(size, 3, 6, 175, 0.55), where = fbm(size, 3, 3, 176, 0.5);
  const beds = new Float32Array(n);
  addOctave(beds, size, 1, 0.6, rng, 11); addOctave(beds, size, 2, 0.6, rng, 26); addOctave(beds, size, 3, 0.45, rng, 61); addOctave(beds, size, 4, 0.22, rng, 128);
  const h = new Float32Array(n), dark = new Float32Array(n), tone = new Float32Array(n);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, u = (x + Math.round(warp[(i + 40503) % n] * 24)) & m, w = (y + Math.round(warp[i] * 9)) & m, j = w * size + u;
    const bed = beds[j], ledge = smoothstep(-0.25, 0.05, bed) + 0.8 * smoothstep(0.35, 0.5, bed), joint = smoothstep(0, 0.07, joints.crack[j]), some = smoothstep(0.0, 0.45, where[i]);
    h[i] = 0.85 * ledge + 0.28 * rough[i] + 0.35 * lerp(1, joint, some);
    dark[i] = lerp(1, joint, 0.7 * some) * (0.55 + 0.45 * smoothstep(-0.32, 0.0, bed)) * (0.82 + 0.18 * smoothstep(-0.6, 0.4, rough[i]));
    tone[i] = 0.46 + 0.20 * bed + 0.13 * rough[i] + 0.08 * (joints.shade[j] - 0.5);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = 1.9;
    const dx = (h[y * size + ((x + 1) & m)] - h[y * size + ((x - 1) & m)]) * k, dy = (h[((y + 1) & m) * size + x] - h[((y - 1) & m) * size + x]) * k;
    out[i * 4] = clamp01(0.5 - dx * 0.5) * 255; out[i * 4 + 1] = clamp01(0.5 - dy * 0.5) * 255; out[i * 4 + 2] = clamp01(tone[i]) * 255; out[i * 4 + 3] = clamp01(dark[i]) * 255;
  }
  return tiling(out, size, renderer);
}

/** For everything flat. R: grain, G: soft blotches, B: cracks in dried mud (0 = crack), A: pebbles, light and dark */
export function gritTexture(renderer, size = 512) {
  const n = size * size, out = new Uint8Array(n * 4), m = size - 1, grain = fbm(size, 70, 3, 181, 0.85), soft = fbm(size, 4, 6, 182, 0.55), net = cells(size, 7, 7, 183), warp = fbm(size, 10, 4, 184, 0.6), stones = cells(size, 34, 34, 185);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, wx = (x + Math.round(warp[i] * 22)) & m, wy = (y + Math.round(warp[(i + 7777) % n] * 22)) & m;
    out[i * 4] = clamp01(0.5 + 0.40 * grain[i]) * 255; out[i * 4 + 1] = clamp01(0.5 + 0.5 * soft[i]) * 255;
    out[i * 4 + 2] = smoothstep(0, 0.06, net.crack[wy * size + wx]) * 255;
    out[i * 4 + 3] = clamp01(0.5 + (stones.shade[i] - 0.5) * smoothstep(0.02, 0.22, stones.crack[i])) * 255;
  }
  return tiling(out, size, renderer);
}
