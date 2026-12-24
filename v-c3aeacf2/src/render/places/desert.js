// DUST TO DUST: noon. The sun is nearly overhead, the sky is so blue that it is almost black, and you can see for ever.
import { lerp } from '../../core/math.js';
import { within } from '../../core/places/land.js';
import { createSky } from '../look.js';
import { shadeOf } from '../forest/shade.js';
import { createProps } from '../props.js';
import { createCanyon, createSlotShade } from './desert/canyon.js';
import { createDust } from './desert/dust.js';
import { createGround } from './desert/ground.js';
import { createMesas, planButtes } from './desert/mesas.js';
import { createPlants, twigTexture } from './desert/plants.js';
import { createRocks } from './desert/rocks.js';
import { createThings } from './desert/things.js';
import { skinTexture } from './desert/workshop.js';

/** @returns {import('../../types').PlaceView} */
export default function desertView() {
  let ground, buttes, twigs, skins, canyon;
  return {
    preparing: 'Checking the water',
    look: {
      sun: [-0.30, 0.76, 0.55], sunColor: 0xfff0d6, sunIntensity: 5.4,
      skyColor: 0x86b2e6, groundColor: 0xb06a3c, hemiIntensity: 0.62,
      haze: 0xe0c5a4, hazeDensity: 0.00034,
      zenith: 0x0f4796, horizon: 0xd8c4a8, exposure: 0.80,
      worldEnv: 0.55, cabinEnv: 0.8,
      front: {
        haze: 0x84481f, thick: 0.062, above: 0x4a200c, bright: 0xb87038, dark: 0x54270f, sunny: 0xe6a566, reach: 430, high: 500, edge: 0.07, shadow: 30, gust: 0.6, wind: [15, -0.6, 7], speck: 0.007,
        sunIn: 0.07, sunOut: 0.05, soft: 1.0, sky: 0xc4703a, soil: 0x5e2c12, dim: 0.62, env: 0.36,
      },
      sky: /* glsl */ `
      float cloudHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.0); }
      float cloudNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), f.x), mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + 1.0), f.x), f.y); }
      float cloudHeap(vec2 p) { return 0.5 * cloudNoise(p) + 0.27 * cloudNoise(p * 2.1 + 5.0) + 0.14 * cloudNoise(p * 4.3 + 9.0) + 0.09 * cloudNoise(p * 9.1); }
      vec3 skyColor(vec3 d) {
        float up = clamp(d.y, 0.0, 1.0), s = max(dot(d, uSun), 0.0);
        vec3 c = mix(uHorizon, vec3(0.20, 0.42, 0.74), 1.0 - exp(-7.5 * up)); c = mix(c, uZenith, 1.0 - exp(-2.7 * up)); c = mix(c, uZenith * 0.45, smoothstep(0.45, 1.0, up));
        c += uSunColor * (0.05 * pow(s, 6.0) + 0.22 * pow(s, 60.0) + 0.5 * pow(s, 500.0) + uSunDisc * smoothstep(0.99985, 0.99993, s) * 30.0);
        // a few towers far away, each with a flat foot
        if (d.y > 0.0 && d.y < 0.42) {
          float a = atan(d.x, -d.z);
          for (float k = 0.0; k < 5.0; k++) {
            float at = -2.6 + 1.27 * k + 0.4 * sin(k * 7.1), wide = 0.16 + 0.10 * sin(k * 4.7 + 1.0), foot = 0.045 + 0.018 * sin(k * 3.1), high = 0.13 + 0.09 * sin(k * 5.3 + 2.0);
            float x = a - at; x -= 6.28318 * floor(x / 6.28318 + 0.5); x /= wide; float y = (d.y - foot) / high; if (abs(x) > 1.5 || y < -0.1 || y > 1.4) continue;
            vec2 p = vec2(a * 9.0 + k * 13.0, d.y * 12.0); float heap = cloudHeap(p), body = 1.0 - x * x * 0.9 - y * (0.75 + 0.5 * x * x) + (heap - 0.5) * 1.25, solid = smoothstep(0.10, 0.34, body) * smoothstep(-0.03, 0.05, y + 0.04 * heap);
            if (solid <= 0.0) continue;
            float lee = cloudHeap(p + vec2(0.42 * sign(uSun.x * cos(at) + uSun.z * sin(at)), -0.45)), shade = clamp(0.62 + (heap - lee) * 2.3 + 0.35 * y, 0.0, 1.0);
            c = mix(c, mix(vec3(0.50, 0.50, 0.58), vec3(1.05, 0.99, 0.93), shade), solid * 0.94 * smoothstep(0.02, 0.13, d.y));
          }
        }
        return mix(c, vec3(0.42, 0.24, 0.13), smoothstep(0.0, -0.05, d.y));
      }`,
      around: /* glsl */ `
      float h(float x){ return fract(sin(x * 91.7) * 4375.5); }
      vec3 around(vec3 d, vec3 c) {
        // buttes, here and there
        float a = atan(d.x, d.z) * 5.0, i = floor(a), top = 0.10 * step(0.5, h(i)) * h(i + 3.0) + 0.015;
        return mix(c, vec3(0.42, 0.19, 0.09), smoothstep(top + 0.01, top, d.y) * smoothstep(-0.03, 0.0, d.y));
      }`,
      crowns: { 20: null, 21: { foot: 0, wide: 0.4, top: 0.3, solid: 0.9 }, 22: { foot: 0, wide: 0.7, top: 0.4, solid: 0.5 }, 23: { foot: 0, wide: 0.7, top: 0.5, solid: 0.8 }, 24: null, 27: { foot: 0.3, wide: 0.7, top: 0.6, solid: 0.2 }, 28: null, 29: null },
      farSun: 1, farSky: 1, passing: (run) => lerp(12, 4, within(run.stage.parts.canyon, run.s, 25)),
      grime: { much: 1.3, dust: [0.50, 0.29, 0.155], dark: [0.30, 0.16, 0.08], pale: [0.58, 0.37, 0.21] },
    },
    fx: {
      dust: [1.0, 0.58, 0.33], earth: [0.70, 0.38, 0.20], mud: [0.72, 0.50, 0.31], bark: [0.55, 0.28, 0.14],
      dusty: 0.5, linger: 1.3, stony: 0.8, stone: [0.52, 0.30, 0.17], leafy: 0, shower: 0, motes: 0,
    },
    world: (ctx) => [
      ['Raking the sand', async () => (ground = await createGround(ctx, (buttes = planButtes(ctx.stage))))],
      ['Turning up the sun', () => createHeaven(ctx)],
      ['Waiting for the wind to carve this', () => (canyon = createCanyon(ctx, ground))],
      ['Moving mountains', () => createMesas(ctx, buttes, ground)],
      ['Rolling stones', () => createRocks(ctx, ground)],
      ['Drying the grass', () => { twigs = twigTexture(ctx.renderer, ctx.quality.level === 'low' ? 128 : 256); }],
      ['Counting thorns', () => createPlants(ctx, twigs)],
      ['Closing the filling station', () => { skins = skinTexture(ctx.renderer, ctx.quality.level === 'low' ? 128 : 256); return createThings(ctx, skins); }],
      ['Unfolding the deck chairs', () => createProps(ctx)],
      ['Feeding the vultures', () => createDust(ctx, twigs)],
      // the two sheets everything is cut from outlive the things that use them by one step, and so does the single white pixel that stands for a sun map
      ['Folding the sheets', () => ({ update() {}, dispose() { twigs.dispose(); skins.dispose(); shadeOf(ctx.scene).uniforms.uSunMap.value.dispose(); } })],
    ],
    cabin: (ctx) => [['Pulling down the sun visor', () => createSlotShade(ctx, canyon)]],
  };
}

function createHeaven({ scene }) {
  const sky = createSky(); scene.add(sky);
  return { update() {}, dispose() { scene.remove(sky); sky.geometry.dispose(); sky.material.dispose(); } };
}
