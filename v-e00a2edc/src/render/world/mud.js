// Standing water needs something to reflect. As soon as one mud patch is behind you, the scene is photographed from the
// middle of the next one, one side of a cube at a time, and its water shows that picture: the real trunks and sky.
// One small cube is reused for every patch. The first picture is taken while you wait at the start, which also gets
// the shaders for off-screen drawing compiled before they could cause a hitch at speed.
import * as THREE from '../../../vendor/three.module.js';

const FACES = [0, 1, 2, 4, 5];    // never the one looking down
const REST = 8;                   // frames between two sides: spread out, nobody notices the extra work

/**
 * @param {import('../../types').RenderCtx} ctx
 * @param {{ puddle: import('../../types').Puddle, mesh: THREE.Mesh, uniforms: Record<string, {value: any}> }[]} patches
 * @param {(from: THREE.Vector3) => void} show makes the ground around a point visible
 * @param {THREE.Object3D[]} skip things not worth having in the picture
 */
export function createMirrors(ctx, patches, show, skip) {
  const { renderer, scene, stage, quality } = ctx;
  // on low the shader guesses instead: see guess() in groundMaterial.js
  if (quality.level === 'low' || !patches.length) return { update() {}, finish() {}, dispose() {} };
  const target = new THREE.WebGLCubeRenderTarget(quality.level === 'high' ? 384 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cube = new THREE.CubeCamera(0.4, 220, target);
  cube.coordinateSystem = renderer.coordinateSystem; cube.updateCoordinateSystem();
  let current = -1, step = 0, wait = 0;

  /** Drawing before the first shadow map exists is an error: wait until every shadow-casting light has one. */
  const lightsReady = () => { let ok = true; scene.traverse((o) => { if (o.isLight && o.castShadow && !o.shadow.map) ok = false; }); return ok; };

  const shoot = (face) => {
    const auto = renderer.shadowMap.autoUpdate, old = renderer.getRenderTarget(), clear = renderer.autoClear;
    renderer.shadowMap.autoUpdate = false; renderer.autoClear = true;
    show(cube.position);
    // no mud in the picture (it would be reading the picture being taken), and no dust
    const hidden = [...patches.map((p) => p.mesh), ...skip, scene.getObjectByName('fx')].filter((o) => o?.visible);
    for (const o of hidden) o.visible = false;
    target.texture.generateMipmaps = face === FACES[FACES.length - 1];
    renderer.setRenderTarget(target, face);
    renderer.render(scene, /** @type {THREE.Camera} */ (cube.children[face]));
    renderer.setRenderTarget(old);
    for (const o of hidden) o.visible = true;
    renderer.shadowMap.autoUpdate = auto; renderer.autoClear = clear;
  };

  return {
    /** Call before setting what the player can see: taking a picture changes it. @param {number} s metres along the stage */
    update(s, hurry = false) {
      const i = patches.findIndex((p) => p.puddle.s + p.puddle.len > s - 4);
      if (i < 0) return;
      if (i !== current) {
        if (current >= 0) patches[current].uniforms.uMirrorOn.value = 0;
        current = i; step = 0; wait = REST * 2;
        const p = patches[i].puddle;
        cube.position.set(p.x, stage.heightAt(p.x, p.z) + 0.6, p.z); cube.updateMatrixWorld(true);
        const u = patches[i].uniforms; u.uMirrorAt.value.copy(cube.position); u.tMirror.value = target.texture;
      }
      if (step >= FACES.length || (wait-- > 0 && !hurry) || !lightsReady()) return;
      shoot(FACES[step++]); wait = REST;
      if (step === FACES.length) patches[i].uniforms.uMirrorOn.value = 1;
    },
    /** take the whole picture at once (previews) */
    finish(s) { for (let k = 0; k < FACES.length; k++) this.update(s, true); },
    dispose() { target.dispose(); },
  };
}

/** Uniforms one mud patch needs on top of the ordinary ground. */
export function mudUniforms(puddle, stage) {
  const i = Math.round(puddle.s / stage.ds);
  return {
    uTime: { value: 0 }, tMirror: { value: null }, uMirrorOn: { value: 0 },
    uMirrorAt: { value: new THREE.Vector3(puddle.x, 0, puddle.z) }, uWallAt: { value: stage.width[i] / 2 + 2.2 },
  };
}
