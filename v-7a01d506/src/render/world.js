// The ground, the road, the mud, the far forest and the sky.
import * as THREE from '../../vendor/three.module.js';
import { LOOK } from './look.js';
import { getCanopy } from './world/canopy.js';
import { createGroundTextures, paintAhead } from './world/textures.js';
import { createGroundMaterial } from './world/groundMaterial.js';
import { buildRoad } from './world/road.js';
import { buildTerrain } from './world/terrain.js';
import { createBackdrop } from './world/backdrop.js';
import { createMirrors, mudUniforms } from './world/mud.js';
import { createStones } from './world/stones.js';

/**
 * Optional. Paints the ground textures in the background; await it before createWorld and that call no longer
 * blocks the page for about a second. Without it everything still works.
 * @param {'low'|'medium'|'high'} level
 */
export const prepareWorld = (level) => paintAhead(level);

const FINE_ROAD = 70;      // metres: nearer pieces of road use every row
const AFTER_TREES = 20;    // draw order: ground hidden behind trunks and ferns is then never shaded

/**
 * @param {import('../types').RenderCtx} ctx
 * @returns {import('../types').RenderModule & { group: THREE.Group, stats: Record<string, number>, mirrors: any, useSunMap: (sunMap: any) => void }}
 */
export function createWorld(ctx) {
  const { stage, quality, renderer, scene } = ctx, stats = {};
  let t0 = performance.now();
  const lap = (name) => { const t = performance.now(); stats[name] = Math.round(t - t0); t0 = t; };

  const group = new THREE.Group(); group.name = 'world';
  if (!scene.fog) scene.fog = new THREE.FogExp2(LOOK.haze, LOOK.hazeDensity);
  const canopy = getCanopy(stage); lap('canopy');
  const maps = createGroundTextures(renderer, quality); lap('textures');
  const lite = quality.level === 'low', material = (part, extra) => createGroundMaterial(part, maps, canopy, { extra, lite });
  const mats = { core: material('core'), verge: material('verge'), terrain: material('terrain') };

  const add = (geometry, material, name) => {
    const m = new THREE.Mesh(geometry, material);
    m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = AFTER_TREES;
    group.add(m); return m;
  };
  const patches = [];
  const chunks = buildRoad(stage).map((c) => {
    const centre = c.core.boundingSphere.center;
    if (c.mud) {
      const uniforms = mudUniforms(c.mud, stage), mesh = add(c.core, material('mud', uniforms), 'mud');
      patches.push({ puddle: c.mud, mesh, uniforms });
      return { ...c, centre, meshes: [mesh] };
    }
    return { ...c, centre, meshes: [add(c.core, mats.core, 'road'), add(c.verge, mats.verge, 'verge')] };
  });
  lap('road');
  const tiles = buildTerrain(stage).map((g) => ({ mesh: add(g, mats.terrain, 'terrain'), centre: g.boundingSphere.center, r: g.boundingSphere.radius }));
  lap('terrain');
  const backdrop = createBackdrop(stage, maps.noise); group.add(backdrop.group); lap('backdrop');
  const stones = createStones(ctx, maps, canopy); group.add(stones.group); lap('stones');
  scene.add(group);

  /** Only the pieces near this point get drawn, and only the nearest at full detail. */
  const show = (from) => {
    for (const c of chunks) {
      const d = Math.max(0, c.centre.distanceTo(from) - (c.s1 - c.s0) / 2), seen = d < quality.drawDistance, near = d < FINE_ROAD;
      c.meshes.forEach((m, i) => {
        m.visible = seen;
        if (near) m.geometry.setDrawRange(0, c.fine[i]); else m.geometry.setDrawRange(c.fine[i], c.coarse[i]);
      });
    }
    for (const t of tiles) t.mesh.visible = t.centre.distanceTo(from) - t.r < quality.drawDistance;
  };
  const mirrors = createMirrors(ctx, patches, show, [stones.group]);

  const eye = new THREE.Vector3();
  return {
    group, stats, mirrors,
    /** Light the ground with the forest's own picture of where the sun gets through. Call once, after createForest. */
    useSunMap(sunMap) { if (sunMap?.read) canopy.adopt(sunMap); },
    update(dt, run, view, camera) {
      if (!camera) return;
      canopy.ensureSun();
      const time = view?.time ?? 0;
      eye.setFromMatrixPosition(camera.matrixWorld);
      mirrors.update(run.s);
      show(eye); stones.update(eye); backdrop.update(eye, time);
      for (const p of patches) p.uniforms.uTime.value = time % 1000;
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); /** @type {THREE.Material} */ (o.material).dispose(); } });
      backdrop.dispose(); mirrors.dispose(); stones.dispose();
      maps.colour.dispose(); maps.slopes.dispose(); maps.noise.dispose(); maps.bumps.dispose(); canopy.texture.dispose();
    },
  };
}
