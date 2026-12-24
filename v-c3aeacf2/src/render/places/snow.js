// COLD SHOULDER: a clear winter morning. The sun is just above the trees, everything it does not reach is blue.
import { lerp } from '../../core/math.js';
import { within } from '../../core/places/land.js';
import { createProps } from '../props.js';
import { createBuried } from './snow/buried.js';
import { createRidges } from './snow/ice.js';
import { sunTint } from './snow/light.js';
import { createPowder } from './snow/powder.js';
import { createSnowProps } from './snow/props.js';
import { createTracks } from './snow/tracks.js';
import { createTrees } from './snow/trees.js';
import { wrapUp } from './snow/wardrobe.js';
import { createWorld } from './snow/world.js';

/** @returns {import('../../types').PlaceView} */
export default function snowView() {
  let ground;
  return {
    preparing: 'Waiting for the plough',
    look: {
      sun: [0.906, 0.25, 0.423], sunColor: 0xffcd84, sunIntensity: 8.6,
      skyColor: 0x9fbae2, groundColor: 0x98abc8, hemiIntensity: 0.88,
      haze: 0xb9cbe0, hazeDensity: 0.0026,
      zenith: 0x1d58b4, horizon: 0xa9c8ea, exposure: 0.92,
      worldEnv: 0.5, cabinEnv: 0.8,
      front: {
        haze: 0xd3dae3, thick: 0.056, above: 0xbcc6d3, bright: 0xe9edf2, dark: 0x9fb0c8, sunny: 0xffffff, reach: 300, high: 170, edge: 0.26, shadow: 190, gust: 0.42, wind: [-7, -1.6, 9], speck: 0.011,
        sunIn: 0.06, sunOut: 0.04, soft: 1.35, sky: 0xe4eaf2, soil: 0xc6d0de, dim: 0.95, env: 0.62,
      },
      sky: /* glsl */ `
      vec3 skyColor(vec3 d) {
        float up = clamp(d.y, 0.0, 1.0), s = max(dot(d, uSun), 0.0), toward = dot(normalize(d.xz + 1e-5), normalize(uSun.xz)) * 0.5 + 0.5;
        vec3 c = mix(uHorizon, uZenith, pow(up, 0.48));
        // gold low down where the sun is, a breath of pink on the other side
        c = mix(c, mix(vec3(0.86, 0.66, 0.66), vec3(1.10, 0.82, 0.52), smoothstep(0.15, 0.85, toward)), exp(-up * 9.0) * mix(0.42, 0.85, toward * toward));
        c += uSunColor * (0.16 * pow(s, 7.0) + 0.55 * pow(s, 60.0) + uSunDisc * smoothstep(0.9994, 0.9998, s) * 26.0);
        // below the horizon: snow, mostly in shade
        return mix(c, vec3(0.36, 0.46, 0.62), smoothstep(0.01, -0.10, d.y));
      }`,
      around: /* glsl */ `
      float h(float x){ return fract(sin(x * 91.7) * 4375.5); }
      vec3 around(vec3 d, vec3 c) {
        float a = atan(d.x, d.z) * 20.0, i = floor(a), f = fract(a);
        float top = 0.17 + 0.17 * mix(h(i), h(i + 1.0), f), tree = smoothstep(top + 0.03, top - 0.03, d.y) * smoothstep(-0.06, 0.0, d.y);
        // loaded trees: blue-white with dark gaps
        vec3 wood = mix(vec3(0.06, 0.085, 0.11), vec3(0.34, 0.43, 0.58), h(floor(a * 3.0) + floor(d.y * 34.0) * 7.0));
        return mix(c, wood, tree * 0.9);
      }`,
      crowns: {
        10: { foot: 0.04, wide: 1.95, top: 0.1, solid: 0.9 }, 11: { foot: 0.05, wide: 1.1, top: 0.1, solid: 0.9 }, 12: { foot: 0.28, wide: 1.7, top: 0.5, solid: 0.22 },
        13: { foot: 0, wide: 0.8, top: 0.3, solid: 1.2 }, 14: null, 15: null, 16: null, 17: null, 18: null, 19: null,
      },
      farSun: 0.32, farSky: 0.6, passing: (run) => lerp(5, 25, within(run.stage.parts.lake, run.s, 40)),
      // road salt and slush: a white film, grey where it is wet, and a crust of old snow along the sills
      grime: { much: 0.72, dust: [0.46, 0.48, 0.51], dark: [0.21, 0.215, 0.225], pale: [0.66, 0.70, 0.76] },
    },
    fx: {
      // bluer than snow is: under this sun that comes out as warm white, and in the shade as blue
      dust: [0.62, 0.80, 1.10], earth: [0.62, 0.80, 1.10], mud: [0.50, 0.63, 0.86], bark: [0.62, 0.80, 1.10],
      dusty: 1.1, linger: 1.4, stony: 0.6, stone: [0.62, 0.76, 0.98], leafy: 0, motes: 0,
      // out of a tree come crumbs of snow, and a few of the needles they lay on
      needles: [[0.55, 0.70, 0.92], [0.62, 0.78, 1.00], [0.07, 0.09, 0.05]], needleSize: 1.3,
    },
    world: (ctx) => [
      ['Ploughing the road', async () => (ground = await createWorld(ctx))],
      ['Loading the branches', () => createTrees(ctx, ground.snow)],
      ['Leaning on the ice', () => createRidges(ctx)],
      ['Following the hare', () => createTracks(ctx)],
      ['Lighting the fires', () => createSnowProps(ctx, ground, sunTint())],
      ['Waking the marshals', () => wrapUp(createProps(ctx))],
      ['Sieving the powder', () => createPowder(ctx)],
    ],
    cabin: (ctx) => [['Looking for the shovel', () => createBuried(ctx)]],
  };
}
