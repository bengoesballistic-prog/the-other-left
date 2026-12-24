// CLIFFHANGER: a southern coast on a summer afternoon. Hard white light from over the sea, limestone, tarmac, and a long way down.
import { BIT } from '../fx/sprites.js';
import { createSky } from '../look.js';
import { createProps } from '../props.js';
import { skinTexture } from './coast/build.js';
import { createGround } from './coast/ground.js';
import { leafTexture } from './coast/leaves.js';
import { shadeOf } from './coast/lit.js';
import { createLife } from './coast/life.js';
import { createMasonry } from './coast/masonry.js';
import { createPlants } from './coast/plants.js';
import { createRocks } from './coast/rocks.js';
import { createSea, seaRocks } from './coast/sea.js';
import { createThings } from './coast/things.js';
import { createVillage, plan } from './coast/village.js';

/** @returns {import('../../types').PlaceView} */
export default function coastView() {
  let rocks, ground, leaves, skins, houses;
  return {
    preparing: 'Ordering lunch', fxLabel: 'Sweeping up pebbles',
    look: {
      sun: [-0.40, 0.574, -0.715],
      sunColor: 0xfff0d8, sunIntensity: 4.6,
      skyColor: 0xa9cdf0, groundColor: 0x9a8a6c, hemiIntensity: 0.75,
      haze: 0xa9c6de, hazeDensity: 0.00085,
      zenith: 0x1f62b4, horizon: 0xb4d8f0,
      exposure: 0.92, worldEnv: 0.55, cabinEnv: 0.8,
      sky: /* glsl */ `
      float cloudHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.0); }
      float cloudNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), f.x), mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + 1.0), f.x), f.y); }
      vec3 skyColor(vec3 d) {
        float up = clamp(d.y, 0.0, 1.0);
        vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-4.2 * up)); c = mix(c, uZenith * 0.62, smoothstep(0.35, 1.0, up));
        float s = max(dot(d, uSun), 0.0);
        c += uSunColor * (0.10 * pow(s, 5.0) + 0.30 * pow(s, 40.0) + 0.6 * pow(s, 420.0) + uSunDisc * smoothstep(0.99985, 0.99993, s) * 30.0);
        // a few streaks the wind has combed out, high up
        if (d.y > 0.02) {
          vec2 q = d.xz / (d.y + 0.16) * vec2(1.1, 3.2); q.x += 0.5 * q.y;
          float f = 0.5 * cloudNoise(q) + 0.28 * cloudNoise(q * 2.3 + 7.0) + 0.15 * cloudNoise(q * 5.1) + 0.07 * cloudNoise(q * 11.0);
          c = mix(c, vec3(0.95, 0.97, 1.0) * (0.85 + 0.35 * pow(s, 8.0)), 0.55 * smoothstep(0.52, 0.80, f) * smoothstep(0.02, 0.16, d.y));
        }
        // under the horizon: the sea, for reflections
        return mix(c, vec3(0.03, 0.09, 0.15), smoothstep(0.0, -0.04, d.y));
      }`,
      around: /* glsl */ `
      vec3 around(vec3 d, vec3 c) {
        // the mountain is behind you, the sea in front
        float land = smoothstep(-0.15, 0.35, d.z) * smoothstep(0.55, 0.05, d.y);
        return mix(c, vec3(0.40, 0.34, 0.25), land * 0.85);
      }`,
      crowns: { 30: { foot: 0.03, wide: 0.75, top: 0.15, solid: 1.1 }, 31: { foot: 0.35, wide: 2.8, top: 2.0, solid: 0.5 }, 35: { foot: 0.8, wide: 2.6, top: 1.6, solid: 0.35 }, 36: { foot: 0.66, wide: 4.6, top: 3.0, solid: 0.7 }, 32: null, 33: null, 34: { foot: 0, wide: 1.2, top: 0.8, solid: 0.9 } },
      farSun: 1, farSky: 1, passing: 7,
      // tarmac: only what blows off the rocks, chalky
      grime: { much: 0.45, dust: [0.44, 0.39, 0.30], dark: [0.19, 0.155, 0.11], pale: [0.54, 0.48, 0.37] },
    },
    fx: {
      // hardly any dust on tarmac. The smoke when it slides is made in life.js
      dust: [0.55, 0.52, 0.46], earth: [0.52, 0.42, 0.29], mud: [0.50, 0.42, 0.30], bark: [0.55, 0.48, 0.38],
      dusty: 0.04, linger: 0.8, stony: 0.12, stone: [0.52, 0.46, 0.37], pebbles: [BIT.stone, BIT.chip],
      leafy: 0.12, leaves: [[0.75, 0.16, 0.30], [0.80, 0.40, 0.50], [0.36, 0.30, 0.12]], leaf: [BIT.leaf, BIT.leafOld], leafSize: 0.7,
      shower: 0.5, needles: [[0.10, 0.13, 0.06], [0.20, 0.22, 0.12]], motes: 0,
    },
    world: (ctx) => [
      ['Pouring the tarmac', async () => (ground = await createGround(ctx))],
      ['Hanging up the sky', () => createHeaven(ctx)],
      ['Stacking stones', () => { skins = skinTexture(ctx.renderer, ctx.quality.level === 'low' ? 128 : 256); const m = createMasonry(ctx, skins); rocks = [...seaRocks(ctx.stage), ...m.heap]; return m; }],
      ['Letting the sea in', () => createSea(ctx, rocks)],
      ['Rolling rocks into place', () => createRocks(ctx, rocks, ground.rock)],
      ['Waking the village', () => createVillage(ctx, skins, (houses = plan(ctx.stage)))],
      ['Painting leaves', () => { leaves = leafTexture(ctx.renderer, ctx.quality.level === 'low' ? 128 : 256); }],
      ['Watering the oleander', () => createPlants(ctx, leaves, climbers(houses))],
      ['Setting the tables', () => createThings(ctx, skins, houses)],
      ['Annoying the gulls', () => createLife(ctx, skins)],
      ['Closing the road, telling nobody', () => createProps(ctx)],
      // the two sheets everything is cut from outlive the things that use them by one step
      ['Folding the sheets', () => ({ update() {}, dispose() { leaves.dispose(); skins.dispose(); shadeOf(ctx.scene).uniforms.uSunMap.value.dispose(); } })],
    ],
  };
}

/** Bougainvillea, where there is a house to hold it up */
function climbers(houses) {
  const list = [];
  for (const h of houses) if (h.near && h.seed % 3 === 0) { const x = h.w * 0.36, c = Math.cos(h.yaw), s = Math.sin(h.yaw); for (const [up, big] of [[0.1, 1.9], [1.5, 2.1], [2.9, 1.7]]) list.push([h.x + c * x, h.y + up, h.z - s * x, big, h.seed % 6, (h.seed % 97) / 97]); }
  return list;
}

function createHeaven({ scene }) {
  const sky = createSky(); scene.add(sky);
  return { update() {}, dispose() { scene.remove(sky); sky.geometry.dispose(); sky.material.dispose(); } };
}
