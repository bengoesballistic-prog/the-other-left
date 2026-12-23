// The ground, the road, the lake, what closes the view, and the sky.
import * as THREE from '../../../../vendor/three.module.js';
import { shadeOf } from '../../forest/shade.js';
import { getCanopy } from '../../world/canopy.js';
import { createNoiseTextures } from '../../world/textures.js';
import { snowTextures } from './textures.js';
import { groundMaterial } from './ground.js';
import { SLIDE, createRubble, stuckFor } from './buried.js';
import { breakBank, buildRoad, bury, mendBanks, snowAt } from './road.js';
import { createStakes } from './stakes.js';
import { buildTerrain } from './terrain.js';
import { createBackdrop } from './backdrop.js';

/** m: nearer pieces of road use every row, and nearer ones still throw the shadow of their banks across themselves */
const FINE_ROAD = { low: 32, medium: 48, high: 90 }, BANK_SHADOW = { low: 24, medium: 34, high: 46 };
/** s after getting stuck in a bank: for this long the snow closes in on a car that is still on its way, and for this long the second load comes down */
const CLOSING = 0.7, SLIDING = 0.4;
const AFTER_TREES = 20;    // draw order: ground hidden behind trees is then never shaded

/** Lets the loading screen draw itself in between */
const breathe = () => new Promise((done) => setTimeout(done, 0));

/** @param {import('../../../types').RenderCtx} ctx @returns {Promise<import('../../../types').RenderModule & { group: any, noise: any, snow: any }>} */
export async function createWorld(ctx) {
  const { stage, quality, renderer, scene } = ctx, group = new THREE.Group(); group.name = 'world';
  const shade = shadeOf(scene), canopy = getCanopy(stage); await breathe();
  const [noise, bumps] = createNoiseTextures(); bumps.dispose();
  const snow = snowTextures(quality.level), maps = { snow, noise }, rich = quality.level !== 'low'; await breathe();
  const roadMaterial = groundMaterial(shade, maps, canopy, true, rich), landMaterial = groundMaterial(shade, maps, canopy, false, rich);
  const add = (geometry, material, name) => { const m = new THREE.Mesh(geometry, material); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = AFTER_TREES; group.add(m); return m; };
  const chunks = buildRoad(stage).map((c) => ({ ...c, mesh: add(c.geometry, roadMaterial, 'road'), centre: c.geometry.boundingSphere.center }));
  // the banks throw shadows across the road: with the sun this low that is half of what you see of them
  for (const c of chunks) c.mesh.castShadow = quality.shadows;
  await breathe();
  const tiles = buildTerrain(stage, quality.level).map((g) => { const { center: centre, radius: r } = g.boundingSphere; return { mesh: add(g, landMaterial, 'terrain'), centre, r, wet: stage.survey.lakeAt(centre.x, centre.z) > -r }; });
  await breathe();
  const backdrop = createBackdrop(stage, noise); group.add(backdrop.group);
  const stakes = createStakes(stage, shade), rubble = createRubble(ctx, snow); group.add(stakes.mesh, rubble.mesh);
  scene.add(group);

  const pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  let broken = false, stuckBefore = -1;
  /** Somebody has hit the bank: a dent, or a hole with their name on it. If the bank keeps them there is no hole, because they are in it */
  const smash = (/** @type {import('../../../types').Run} */ { car }, dir, into) => {
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw), x = car.pos.x + (dir.x * c + dir.z * s) * 1.7, z = car.pos.z + (-dir.x * s + dir.z * c) * 1.7;
    stage.locate(x, z, null, pos);
    const side = Math.sign(pos.lat) || 1, ahead = -car.vel.x * Math.sin(pos.yaw) - car.vel.z * Math.cos(pos.yaw), out = Math.abs(car.vel.x * Math.cos(pos.yaw) - car.vel.z * Math.sin(pos.yaw)), gone = into > (stage.walls?.holds ?? Infinity);
    if (!gone || !stage.walls?.keeps) breakBank(chunks, pos.s, side, gone ? Math.max(-1.5, Math.min(1.5, ahead / Math.max(1, out))) : 0, gone ? 1 : Math.min(0.6, 0.12 + into * 0.055));
    if (gone) stakes.knock(x, z, car.vel.x, car.vel.z, 1.9);
    broken = true;
  };

  const eye = new THREE.Vector3(), far = quality.level === 'low' ? 240 : 320;
  return {
    group, noise, snow,
    update(dt, run, view, camera) {
      if (!camera) return;
      canopy.ensureSun(); shade.measure(renderer, scene);
      eye.setFromMatrixPosition(camera.matrixWorld);
      shade.uniforms.uEye.value.copy(eye); shade.uniforms.uTime.value = view?.time ?? 0;
      for (const c of chunks) {
        const d = Math.max(0, c.centre.distanceTo(eye) - (c.s1 - c.s0) / 2), near = d < FINE_ROAD[quality.level];
        c.mesh.visible = d < far;
        c.geometry.setDrawRange(near ? 0 : c.fine, near ? c.fine : c.coarse);
        c.mesh.castShadow = quality.shadows && d < BANK_SHADOW[quality.level];
      }
      // the lake is seen from shore to shore, the woods are not
      for (const t of tiles) t.mesh.visible = t.centre.distanceTo(eye) - t.r < (t.wet ? 900 : far);
      backdrop.update(eye, view?.time ?? 0);
      const stuck = stuckFor(run);
      if (stuck >= 0 && (stuckBefore < CLOSING || (stuck > SLIDE && stuckBefore < SLIDE + SLIDING))) {
        const { x, z } = run.car.pos, { yaw } = run.car;
        stage.locate(x - Math.sin(yaw) * 1.6, z - Math.cos(yaw) * 1.6, null, pos);
        bury(chunks, { x, z, yaw, s: pos.s }, Math.sign(pos.lat) || 1, Math.min(1, Math.max(0, (stuck - SLIDE) / SLIDING))); broken = true;
        if (stuck > 0.25) rubble.strew({ x, z, yaw }, (px, pz) => { stage.locate(px, pz, null, pos); return snowAt(chunks, pos.s, pos.lat); });
      }
      stuckBefore = stuck;
      if (run.offRoad > 0.4) { broken = true; stakes.knock(run.car.pos.x, run.car.pos.z, run.car.vel.x, run.car.vel.z, 1.1); }
    },
    // the event tells how hard the car felt it, which is not all of the speed it had: see _hitWalls in vehicle.js
    onEvents(events, run) { for (const e of events) if (e.type === 'impact' && e.thing === -1 && e.speed > 1.3) smash(run, e.dir, e.speed / 0.55); },
    reset() { if (broken) { mendBanks(chunks); stakes.reset(); rubble.reset(); broken = false; } stuckBefore = -1; },
    dispose() {
      scene.remove(group);
      for (const c of chunks) c.geometry.dispose();
      for (const t of tiles) t.mesh.geometry.dispose();
      roadMaterial.dispose(); landMaterial.dispose(); backdrop.dispose(); stakes.dispose(); rubble.dispose(); snow.dispose(); noise.dispose(); canopy.texture.dispose();
    },
  };
}
