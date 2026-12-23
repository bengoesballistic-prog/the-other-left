// The forest: 11,700 trees where the stage says they are, and everything growing, lying and glowing between them.
import * as THREE from '../../vendor/three.module.js';
import { shadeOf } from './forest/shade.js';
import { barkTextures } from './forest/bark.js';
import { foliageTexture } from './forest/foliage.js';
import { createTrees, treeRecords } from './forest/trees.js';
import { photographTrees } from './forest/impostors.js';
import { bakeSunMap } from './forest/sunmap.js';
import { createUndergrowth } from './forest/undergrowth.js';
import { createLitter } from './forest/litter.js';
import { createShafts } from './forest/shafts.js';

/** three.js calls update(camera) on this once for every view it is about to draw: the windscreen, then the mirror. */
class Grove extends THREE.LOD {
  constructor(onView) { super(); this.onView = onView; this.matrixAutoUpdate = false; }
  update(camera) { this.onView(camera); }
}

/**
 * @param {import('../types').RenderCtx} ctx
 * @returns {import('../types').RenderModule & { group: any, sunMap: any, parts: any, stats: () => any }}
 */
export function createForest(ctx) {
  const { renderer, scene, quality, stage } = ctx, level = quality.level;
  const began = performance.now(), laps = {};
  let last = began;
  /** @template T @param {string} name @param {T} made @returns {T} */
  const lap = (name, made) => { const t = performance.now(); laps[name] = Math.round(t - last); last = t; return made; };
  const shade = shadeOf(scene);
  // soft leaf edges need multisampling; without it they would only look fat
  const soft = !!renderer.getContext().getContextAttributes()?.antialias;
  const bark = lap('bark', barkTextures(renderer, level));
  const leaf = lap('leaves', foliageTexture(renderer, level));
  const pictures = lap('photos', photographTrees(renderer, shade, bark, leaf, level));
  const sunMap = lap('sunMap', bakeSunMap(renderer, shade, stage, treeRecords(stage), leaf, level));
  const trees = lap('trees', createTrees(ctx, shade, bark, leaf, pictures, soft));
  const plants = lap('plants', createUndergrowth(ctx, shade, leaf, soft));
  const litter = lap('litter', createLitter(ctx, shade, bark, leaf, soft));
  const shafts = lap('shafts', level === 'low' ? null : createShafts(ctx, shade, sunMap));
  shade.measure(renderer, scene);

  let mainCamera = null, sunLight = null, looked = false;
  const box = { x: 0, y: 0, z: 0, extent: 45 };
  const grove = new Grove((camera) => {
    if (!looked) { looked = true; scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) sunLight = o; }); }
    const main = !mainCamera || camera === mainCamera;
    shade.uniforms.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    let shadowBox = null;
    if (main && sunLight) {
      const e = sunLight.target.matrixWorld.elements;
      box.x = e[12]; box.y = e[13]; box.z = e[14]; box.extent = sunLight.shadow.camera.right;
      shadowBox = box;
    }
    // mirrors are a few hundred pixels wide: a third of the detail is plenty
    trees.select(camera, shadowBox, main ? 1 : 0.36);
    plants.select(trees.eye, trees.frustum.planes, !!shadowBox, main ? 1 : 0.4);
    litter.select(trees.eye, trees.frustum.planes, main ? 1 : 0.5);
    if (shafts) { if (main) shafts.select(trees.eye, trees.frustum.planes); else shafts.mesh.visible = false; }
  });
  grove.name = 'forest';
  grove.add(trees.group, plants.group, litter.group);
  if (shafts) grove.add(shafts.mesh);
  scene.add(grove);

  const built = performance.now() - began, close = [];
  return {
    group: grove, sunMap,
    /** the pieces, for tuning and tests */
    parts: { trees, plants, litter, shafts, shade },
    update(dt, run, view, camera) {
      mainCamera = camera || null;
      shade.uniforms.uTime.value = view ? view.time : shade.uniforms.uTime.value + dt;
      shade.measure(renderer, scene);
    },
    /** A knock on a trunk goes all the way up to the crown. */
    onEvents(events, run) {
      for (const e of events) {
        if (e.type !== 'impact' || e.what !== 'tree' || e.speed < 1.5) continue;
        const { pos, yaw } = run.car, c = Math.cos(yaw), s = Math.sin(yaw), dx = e.dir.x * c + e.dir.z * s, dz = -e.dir.x * s + e.dir.z * c;
        // the event says which side of the car; the tree is the nearest one over there
        let best = -1, least = 9;
        for (const i of stage.treesNear(pos.x + dx * 1.6, pos.z + dz * 1.6, 1.8, close)) {
          const d = Math.hypot(stage.trees.x[i] - pos.x - dx * 1.6, stage.trees.z[i] - pos.z - dz * 1.6);
          if (stage.trees.kind[i] < 4 && d < least) { least = d; best = i; }
        }
        if (best < 0) continue;
        const u = shade.uniforms;
        u.uHit.value.set(stage.trees.x[best], stage.trees.z[best], u.uTime.value, Math.min(1, e.speed / 12)); u.uHitDir.value.set(dx, dz);
      }
    },
    reset() { shade.uniforms.uHit.value.set(0, 0, -99, 0); },
    stats: () => ({
      builtMs: Math.round(built), laps,
      textureMB: +((bark.bytes + leaf.bytes + pictures.bytes + sunMap.bytes) / 1e6).toFixed(1),
      plants: plants.count, litter: litter.count, shafts: shafts ? [shafts.count, shafts.mesh.geometry.instanceCount] : 0, lists: [...trees.batches, ...plants.batches, ...litter.batches].map((b) => [b.count, b.geometry.index.count / 3]),
    }),
    dispose() {
      scene.remove(grove);
      shade.clearSunMap(); trees.dispose(); plants.dispose(); litter.dispose(); shafts?.dispose(); pictures.dispose(); sunMap.dispose(); leaf.dispose(); bark.dispose();
    },
  };
}
