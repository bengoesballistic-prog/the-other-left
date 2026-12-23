// Turns the painted ground layers into GPU textures. All layers live in two array textures (colour + height,
// slope + shade + roughness): two texture units for the whole forest floor instead of fourteen.
import * as THREE from '../../../vendor/three.module.js';
import { clamp01 } from '../../core/math.js';
import { fbm } from './noise.js';
import { COUNT, paintGround } from './paint.js';

const texels = (level) => (level === 'low' ? 512 : 1024);
/** Layers painted ahead of time, waiting to be picked up. */
let ready = null;

/**
 * Paints the layers in two workers, so the page stays alive. Optional: without it they are painted on the spot.
 * @param {'low'|'medium'|'high'} level
 */
export async function paintAhead(level) {
  const size = texels(level), bytes = size * size * 4, colour = new Uint8Array(bytes * COUNT), slopes = new Uint8Array(bytes * COUNT);
  const share = [[0, 2, 5, 6], [1, 3, 4]];          // about the same amount of work each
  try {
    await Promise.all(share.map((which) => /** @type {Promise<void>} */ (new Promise((done, fail) => {
      const w = new Worker(new URL('./paintWorker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { which.forEach((layer, k) => { colour.set(e.data.colour.subarray(k * bytes, (k + 1) * bytes), layer * bytes); slopes.set(e.data.slopes.subarray(k * bytes, (k + 1) * bytes), layer * bytes); }); w.terminate(); done(); };
      w.onerror = (e) => { w.terminate(); fail(e); };
      setTimeout(() => { w.terminate(); fail(new Error('painting took too long')); }, 9000);        // blocked without saying so
      w.postMessage({ size, which });
    }))));
    ready = { size, colour, slopes };
  } catch { ready = null; }                         // no workers here: createGroundTextures does it itself
}

/** @param {{level: string}} quality */
export function createGroundTextures(renderer, quality) {
  const size = texels(quality.level), { colour, slopes } = ready?.size === size ? ready : paintGround(size);
  ready = null;
  const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), { low: 4, medium: 8, high: 16 }[quality.level] || 8);
  const make = (data, srgb, sharp) => {
    const t = new THREE.DataArrayTexture(data, size, size, COUNT);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = sharp;
    t.needsUpdate = true;
    return t;
  };
  const [noise, bumps] = createNoiseTextures();
  // relief may blur sooner than colour: it is cheaper, and calmer in the distance
  return { colour: make(colour, true, aniso), slopes: make(slopes, false, Math.max(1, aniso / 4)), noise, bumps };
}

/**
 * Two small smooth textures for masks and colour drift at any scale.
 *   noise : four unrelated fields
 *   bumps : field, its slope across, its slope along, another field. Slopes are per tile width, 0.5 = flat.
 */
export function createNoiseTextures(size = 256) {
  const noise = new Uint8Array(size * size * 4), bumps = new Uint8Array(size * size * 4), m = size - 1;
  for (let c = 0; c < 4; c++) {
    const f = fbm(size, 4, 6, 900 + c, 0.6);
    for (let i = 0; i < f.length; i++) noise[i * 4 + c] = clamp01(0.5 + 0.42 * f[i]) * 255;
  }
  const f = fbm(size, 4, 5, 950, 0.5), g = fbm(size, 6, 5, 951, 0.55);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = (size / 2) * 0.42 / BUMP_SLOPE;
    bumps[i * 4] = clamp01(0.5 + 0.42 * f[i]) * 255; bumps[i * 4 + 3] = clamp01(0.5 + 0.42 * g[i]) * 255;
    bumps[i * 4 + 1] = clamp01(0.5 + 0.5 * k * (f[y * size + ((x + 1) & m)] - f[y * size + ((x - 1) & m)])) * 255;
    bumps[i * 4 + 2] = clamp01(0.5 + 0.5 * k * (f[((y + 1) & m) * size + x] - f[((y - 1) & m) * size + x])) * 255;
  }
  return [noise, bumps].map((data) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  });
}
/** Steepest slope the bumps texture can hold: rise of the whole field per tile width. */
export const BUMP_SLOPE = 14;
