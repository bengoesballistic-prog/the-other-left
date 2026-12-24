// DEAD OF NIGHT: two headlights, heavy rain, and a wood that is older than the road.
import { createProps } from '../props.js';
import { createCabinLamps } from './night/cabin.js';
import { createEyes } from './night/eyes.js';
import { createGround } from './night/ground.js';
import { createRig, intoTheDark } from './night/light.js';
import { createRain } from './night/rain.js';
import { createNightSky } from './night/sky.js';
import { leafCarpet, sprays, stuffTexture } from './night/textures.js';
import { createThings } from './night/things.js';
import { createTrees } from './night/trees.js';
import { createUndergrowth } from './night/undergrowth.js';
import { createWalls } from './night/walls.js';

/** @returns {import('../../types').PlaceView} */
export default function nightView() {
  let rig; const maps = /** @type {any} */ ({});
  return {
    preparing: 'Waiting for the rain to stop',
    fxLabel: 'Filling the puddles',
    look: {
      // a faint moon behind the clouds. It shows where up is, and that is all
      sun: [-0.42, 0.72, -0.5], sunColor: 0x9db6e6, sunIntensity: 0.02, sunShadow: false,
      skyColor: 0x3a4a6a, groundColor: 0x0c0a08, hemiIntensity: 0.05,
      haze: 0x03050a, hazeDensity: 0.011,
      zenith: 0x0c172c, horizon: 0x16233f, exposure: 1.0,
      worldEnv: 0.5, cabinEnv: 0.5,
      sky: /* glsl */ `
      float skyHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float skyNoise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(skyHash(i), skyHash(i + vec2(1, 0)), f.x), mix(skyHash(i + vec2(0, 1)), skyHash(i + 1.0), f.x), f.y); }
      vec3 skyColor(vec3 d) {
        float up = clamp(d.y, 0.0, 1.0); vec2 q = d.xz / (0.22 + up) * 1.6;
        float cloud = 0.55 * skyNoise(q) + 0.3 * skyNoise(q * 2.3 + 7.0) + 0.15 * skyNoise(q * 5.1 + 3.0), moon = max(dot(d, uSun), 0.0);
        vec3 c = mix(uHorizon, uZenith, pow(up, 0.6)) * (0.55 + 0.9 * cloud);
        c += vec3(0.020, 0.027, 0.045) * pow(moon, 9.0) * smoothstep(0.75, 0.25, cloud) + vec3(0.05, 0.06, 0.08) * uSunDisc * pow(moon, 160.0) * smoothstep(0.7, 0.3, cloud);
        return mix(c, vec3(0.0012, 0.0012, 0.0014), smoothstep(0.01, -0.08, d.y));
      }`,
      around: /* glsl */ `
      float h(float x){ return fract(sin(x * 91.7) * 4375.5); }
      vec3 around(vec3 d, vec3 c) {
        float a = atan(d.x, d.z) * 16.0, i = floor(a), f = fract(a), top = 0.42 + 0.35 * mix(h(i), h(i + 1.0), f);
        return mix(c, vec3(0.0012, 0.0013, 0.0014), smoothstep(top + 0.05, top - 0.05, d.y));
      }`,
      crowns: { 40: null, 41: null },
      farSun: 0, farSky: 0.3, passing: 4,
      air: [0.012, 0.016, 0.026],
      grime: { much: 0.5, dust: [0.05, 0.045, 0.04], dark: [0.02, 0.016, 0.012], pale: [0.05, 0.04, 0.03] },
    },
    fx: {
      dust: [0.012, 0.013, 0.014], earth: [0.012, 0.010, 0.008], mud: [0.014, 0.014, 0.014], bark: [0.02, 0.016, 0.012],
      dusty: 0.12, linger: 0.5, stony: 0.1, stone: [0.02, 0.02, 0.02], leafy: 0, motes: 0,      // the water off the wheels is in night/rain.js
      shower: 0.8, needles: [[0.11, 0.035, 0.007], [0.15, 0.075, 0.012], [0.055, 0.025, 0.010]], needle: 4, needleSize: 3.6,
    },
    world: (ctx) => [
      ['Lighting two candles', () => (rig = createRig(ctx))],
      ['Dropping leaves', () => { const most = ctx.renderer.capabilities.getMaxAnisotropy(), { level } = ctx.quality; maps.leaves = leafCarpet(level, most); maps.stuff = stuffTexture(level); return { update() {}, dispose() { for (const k of Object.keys(maps)) maps[k].dispose(); } }; }],
      ['Pressing flowers', () => { maps.sprays = sprays(ctx.quality.level, ctx.renderer.capabilities.getMaxAnisotropy()); }],
      ['Wetting the road', () => createGround(ctx, maps)],
      ['Planting oaks, two hundred years ago', () => createTrees(ctx, maps)],
      ['Letting things grow', () => createUndergrowth(ctx, maps)],
      ['Piling up stones', () => createWalls(ctx, maps)],
      ['Opening the pub', () => createThings(ctx, maps, rig)],
      ['Hiding the moon', () => createNightSky(ctx, rig.storm)],
      ['Waking the marshals', () => { const props = createProps(ctx); intoTheDark(props.group, ctx.scene); return props; }],
      ['Asking the owl', () => createEyes(ctx)],
      ['Turning on the rain', () => createRain(ctx)],
    ],
    cabin: (ctx) => [['Finding the light switch', () => createCabinLamps(ctx, rig)]],
  };
}
