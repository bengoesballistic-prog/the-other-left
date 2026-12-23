// The pictures the coast is painted with, made at load: rock, tarmac, and a sheet of leaves, walls and windows.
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
function cells(size, across, seed, stretch = 1) {
  const rng = new Rng(seed), down = Math.round(across * stretch), px = new Float32Array(across * down), py = new Float32Array(across * down), tone = new Float32Array(across * down);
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

/** Limestone: beds of different hardness, broken along joints. RG: slopes, B: tone, A: how deep in a crack (0 = deep). Its v axis is up. */
export function rockTexture(renderer, size = 512) {
  const n = size * size, out = new Uint8Array(n * 4), m = size - 1, rng = new Rng(74);
  const joints = cells(size, 5, 71, 1.2), chips = cells(size, 17, 72, 1.5), rough = fbm(size, 6, 7, 73, 0.66), warp = fbm(size, 5, 6, 75, 0.62), where = fbm(size, 3, 3, 76, 0.5);
  const beds = new Float32Array(n); addOctave(beds, size, 2, 1, rng, 13); addOctave(beds, size, 3, 0.7, rng, 29); addOctave(beds, size, 5, 0.4, rng, 67);
  const h = new Float32Array(n), dark = new Float32Array(n), tone = new Float32Array(n);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // everything is looked up a little to one side, so no line in it is straight
    const i = y * size + x, u = (x + Math.round(warp[i] * 34)) & m, w = (y + Math.round(warp[(i * 3 + 9001) % n] * 13)) & m, j = w * size + u;
    const bed = beds[j], ledge = smoothstep(-0.12, 0.1, bed) + smoothstep(0.45, 0.6, bed) * 0.6, ridge = 1 - Math.abs(rough[i]);
    const joint = smoothstep(0, 0.085, joints.crack[j]), some = smoothstep(-0.35, 0.25, where[i]), chip = smoothstep(0, 0.16, chips.crack[j]);
    h[i] = 0.55 * ledge + 0.42 * ridge + 0.3 * joints.shade[j] + 0.3 * lerp(1, joint, some) + 0.12 * chip + 0.13 * chips.shade[j];
    dark[i] = lerp(1, joint, 0.75 * some) * (0.72 + 0.28 * chip) * (0.62 + 0.38 * smoothstep(0.1, 0.75, ridge)) * (0.8 + 0.2 * smoothstep(-0.12, 0.06, Math.abs(bed) - 0.02));
    tone[i] = 0.40 + 0.13 * joints.shade[j] + 0.07 * chips.shade[j] + 0.17 * rough[i] + 0.10 * bed;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = 2.4;
    const dx = (h[y * size + ((x + 1) & m)] - h[y * size + ((x - 1) & m)]) * k, dy = (h[((y + 1) & m) * size + x] - h[((y - 1) & m) * size + x]) * k;
    out[i * 4] = clamp01(0.5 - dx * 0.5) * 255; out[i * 4 + 1] = clamp01(0.5 - dy * 0.5) * 255; out[i * 4 + 2] = clamp01(tone[i]) * 255; out[i * 4 + 3] = clamp01(dark[i]) * 255;
  }
  return tiling(out, size, renderer);
}

/** For everything flat. R: grain, G: soft blotches, B: thin cracks (0 = crack), A: tufts */
export function gritTexture(renderer, size = 512) {
  const n = size * size, out = new Uint8Array(n * 4), grain = fbm(size, 90, 3, 81, 0.8), soft = fbm(size, 4, 5, 82, 0.55), net = cells(size, 7, 83), warp = fbm(size, 12, 4, 84, 0.6), tuft = fbm(size, 26, 4, 85, 0.75), m = size - 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    // cracks that have been pushed about, or they look like honeycomb
    const wx = (x + Math.round(warp[i] * 26)) & m, wy = (y + Math.round(warp[(i + 7777) % n] * 26)) & m;
    out[i * 4] = clamp01(0.5 + 0.42 * grain[i]) * 255; out[i * 4 + 1] = clamp01(0.5 + 0.5 * soft[i]) * 255;
    out[i * 4 + 2] = smoothstep(0, 0.05, net.crack[wy * size + wx]) * 255; out[i * 4 + 3] = clamp01(0.5 + 0.5 * tuft[i]) * 255;
  }
  return tiling(out, size, renderer);
}
