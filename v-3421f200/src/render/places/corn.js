// KERNEL PANIC: a golden evening in a field of maize, somewhere at the end of summer. There is only corn, so the corn had better be good.
import * as THREE from '../../../vendor/three.module.js';
import { createProps } from '../props.js';
import { createLight } from './corn/light.js';
import { createGround } from './corn/ground.js';
import { createCrop } from './corn/crop.js';
import { createWorkshop } from './corn/workshop.js';
import { createLandmarks } from './corn/landmarks.js';
import { createThings } from './corn/things.js';
import { createGrass } from './corn/grass.js';
import { createAir } from './corn/air.js';
import { createEveningSky, EVENING, HEDGE } from './corn/sky.js';

/** @returns {import('../../types').PlaceView} */
export default function cornView() {
  const eye = new THREE.Vector3();
  let light, crop;
  return {
    look: {
      sun: [-0.883, 0.364, 0.469],
      sunColor: 0xffc27a, sunIntensity: 6.4,
      skyColor: 0xb4b2b4, groundColor: 0x7a5c2a, hemiIntensity: 0.7,
      haze: 0xcfae7c, glow: 0xffa94e, hazeDensity: 0.0024,
      zenith: 0x4f78ac, horizon: 0xf0cf98,
      exposure: 1.08, worldEnv: 0.62, cabinEnv: 0.75,
      sky: EVENING, around: HEDGE,
      crowns: {}, farSun: 1, farSky: 1, passing: 3.5,
      grime: { much: 0.9, dust: [0.50, 0.41, 0.27], dark: [0.17, 0.12, 0.07], pale: [0.58, 0.48, 0.32] },      // chaff and field dust
    },
    preparing: 'Counting kernels', fxLabel: 'Loosening husks',
    fx: {
      dust: [0.52, 0.41, 0.26], earth: [0.24, 0.165, 0.09], mud: [0.55, 0.40, 0.17], bark: [0.42, 0.33, 0.17],
      dusty: 1.35, linger: 1.3, stony: 0.35, stone: [0.42, 0.36, 0.27],
      leafy: 1.7, leafSize: 1.5, leaves: [[0.52, 0.38, 0.14], [0.40, 0.28, 0.10], [0.60, 0.47, 0.22], [0.20, 0.23, 0.05], [0.30, 0.27, 0.08]],
      shower: 0.3, needles: [[0.50, 0.37, 0.14], [0.36, 0.30, 0.10], [0.20, 0.22, 0.05]], needleSize: 2.2, motes: 1,
    },
    world: (ctx) => [
      ['Drawing straight lines with a tractor', () => {
        light = createLight(ctx);
        const ground = createGround(ctx, light), l = light;
        return {
          update(dt, run, view, camera) { eye.setFromMatrixPosition(camera.matrixWorld); l.update(dt, run, view, eye); ground.update(eye); },
          dispose() { ground.dispose(); l.dispose(); },
        };
      }],
      ['Hanging up the sky', () => { const sky = createEveningSky(ctx); return { update() {}, dispose: () => sky.dispose() }; }],
      ['Sowing maize', () => {
        const c = crop = createCrop(ctx, light);
        return { crop: c, update(dt, run, view, camera) { c.update(run, camera, eye); }, reset: () => c.reset(), dispose: () => c.dispose() };
      }],
      ['Not mowing', () => { const grass = createGrass(ctx, light, crop.field); return { update(dt, run, view, camera) { grass.update(run.s, camera); }, dispose: () => grass.dispose() }; }],
      ['Raising a barn', () => {
        const shop = createWorkshop(light, ctx.quality.shadows), marks = createLandmarks(ctx, shop, crop.field, crop.roof), things = createThings(ctx, shop, crop.field);
        return { update(dt, run, view) { marks.update(view.time); things.update(run, eye); }, dispose() { marks.dispose(); things.dispose(); shop.dispose(); } };
      }],
      ['Waking the crows', () => {
        const air = createAir(ctx, light, crop);
        return { update(dt, run) { air.update(dt, run, eye); }, reset: () => air.reset(), dispose: () => air.dispose() };
      }],
      ['Inviting the village', () => {
        const props = createProps(ctx), seats = ctx.stage.props.filter((p) => p.kind === 'marshal' || p.kind === 'spectator');
        // people are put on the ground, and out of the way of anything solid. Those on the trailer are where they want to be
        seats.forEach((p, i) => { if (p.y > ctx.stage.heightAt(p.x, p.z) + 0.5) Object.assign(props.people.people[i], { x: p.x, y: p.y, z: p.z }); });
        return props;
      }],
    ],
  };
}
