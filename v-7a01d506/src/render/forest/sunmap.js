// A picture of the whole forest taken from the sun: how much light gets through at every spot, for everything
// beyond the car's own shadow box. Without it the distance would be lit as if nobody had planted any trees.
// It is drawn with the very models that throw the real shadows, so the light does not change as you arrive.
//
// World code can use it too: uv = (matrix * vec4(worldPosition, 1)).xy, red channel = share of sunlight reaching the ground.
import * as THREE from '../../../vendor/three.module.js';
import { offscreen, paint, painter, textureBytes } from './bake.js';
import { STRIDE } from './cells.js';
import { COMMON } from './shade.js';
import { PHOTO, treeModels } from './trees.js';
import { KIND } from './shape.js';

/**
 * @param {any} renderer
 * @param {any} shade
 * @param {import('../../types').Stage} stage
 * @param {Float32Array} records every tree, see trees.js
 * @param {{ texture: any }} leaf
 * @param {'low'|'medium'|'high'} level
 */
export function bakeSunMap(renderer, shade, stage, records, leaf, level) {
  const sun = shade.uniforms.uSun.value;
  // look down the sunbeams; fit the picture round the stage
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
  const middle = new THREE.Vector3((stage.minX + stage.maxX) / 2, 0, (stage.minZ + stage.maxZ) / 2);
  camera.position.copy(middle).addScaledVector(sun, 2000); camera.lookAt(middle); camera.updateMatrixWorld();
  const p = new THREE.Vector3(); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const x of [stage.minX, stage.maxX]) for (const z of [stage.minZ, stage.maxZ]) for (const y of [-14, 34]) {
    p.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  camera.left = x0; camera.right = x1; camera.bottom = y0; camera.top = y1; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const metres = level === 'low' ? 0.8 : 0.5;
  const width = Math.min(4096, Math.ceil((x1 - x0) / metres / 4) * 4), height = Math.min(4096, Math.ceil((y1 - y0) / metres / 4) * 4);

  const scene = new THREE.Scene(), models = treeModels(level).shadow, range = { value: new THREE.Vector4(-2, -1, 1e6, 2e6) };
  const wind = shade.uniforms.uWind.value.clone(); shade.uniforms.uWind.value.set(0, 0);
  const add = (geometry, wanted, shape, part) => {
    const list = [];
    for (let i = 0; i < records.length / STRIDE; i++) if (wanted(Math.floor(records[i * STRIDE + 6]))) for (let k = 0; k < STRIDE; k++) list.push(records[i * STRIDE + k]);
    const buffer = new THREE.InstancedInterleavedBuffer(Float32Array.from(list), STRIDE);
    geometry.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); geometry.setAttribute('iDim', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
    geometry.instanceCount = list.length / STRIDE;
    // black wherever something stands in the light; multisampling turns edges into halves and quarters
    const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { ...shade.uniforms, uRange: range, uLeaf: { value: leaf.texture } }, defines: part === undefined ? {} : { PART: part }, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: `#include <common>\n ${COMMON}\n${shape.head}\nvoid main() { vec3 worldPos; vec3 worldNormal;\n${shape.body}\n gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0); }`,
      fragmentShader: part === undefined ? 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }' : 'uniform sampler2DArray uLeaf; varying vec3 vLeafUv; void main() { if (textureLod(uLeaf, vLeafUv, 3.4).a < 0.5) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }',
    }));
    m.frustumCulled = false; scene.add(m);
  };
  add(models.trunkFar(), (k) => k <= KIND.dead, PHOTO.TRUNK_VERTEX);
  add(models.spruce(), (k) => k === KIND.spruce, PHOTO.CARD_VERTEX, PHOTO.PART.spruce);
  add(models.pine(), (k) => k === KIND.pine, PHOTO.CARD_VERTEX, PHOTO.PART.pine);
  add(models.birch(), (k) => k === KIND.birch, PHOTO.CARD_VERTEX, PHOTO.PART.birch);
  const target = new THREE.WebGLRenderTarget(width, height, { format: THREE.RedFormat, samples: 4, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  offscreen(renderer, () => {
    renderer.setRenderTarget(target); renderer.setClearColor(0xffffff, 1); renderer.clear(true, false, false);
    renderer.render(scene, camera);
  });
  shade.uniforms.uWind.value.copy(wind);
  scene.children.forEach((/** @type {any} */ m) => { m.geometry.dispose(); m.material.dispose(); });

  const matrix = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
  /** @type {Uint8Array | null} */
  let pixels = null;
  shade.uniforms.uSunMap.value = target.texture; shade.uniforms.uSunMapMatrix.value.copy(matrix);
  return {
    texture: target.texture, target, matrix, width, height, bytes: textureBytes(width, height, 1, 1),
    /**
     * The share of sunlight reaching a list of points [x, y, z, x, y, z, ...]. Slow (it reads the picture back): for load time only.
     * @param {Float32Array} points
     * @returns {Float32Array} 0..1 each
     */
    read(points) {
      if (!pixels) {
        // single-channel pictures cannot be read back everywhere, four-channel ones can
        const copy = new THREE.WebGLRenderTarget(width, height, { depthBuffer: false }), pass = painter('varying vec2 vUv; uniform sampler2D t; void main() { gl_FragColor = vec4(textureLod(t, vUv, 0.0).rrr, 1.0); }', { t: { value: target.texture } });
        const four = new Uint8Array(width * height * 4);
        offscreen(renderer, () => { paint(renderer, pass, copy); renderer.readRenderTargetPixels(copy, 0, 0, width, height, four); });
        copy.dispose(); pass.dispose();
        pixels = new Uint8Array(width * height);
        for (let i = 0; i < pixels.length; i++) pixels[i] = four[i * 4];
      }
      const e = matrix.elements, out = new Float32Array(points.length / 3);
      for (let i = 0, o = 0; o < out.length; i += 3, o++) {
        const x = points[i], y = points[i + 1], z = points[i + 2];
        const fx = (e[0] * x + e[4] * y + e[8] * z + e[12]) * width - 0.5, fy = (e[1] * x + e[5] * y + e[9] * z + e[13]) * height - 0.5;
        const ix = Math.min(width - 2, Math.max(0, Math.floor(fx))), iy = Math.min(height - 2, Math.max(0, Math.floor(fy)));
        const tx = Math.min(1, Math.max(0, fx - ix)), ty = Math.min(1, Math.max(0, fy - iy)), g = iy * width + ix;
        out[o] = ((pixels[g] * (1 - tx) + pixels[g + 1] * tx) * (1 - ty) + (pixels[g + width] * (1 - tx) + pixels[g + width + 1] * tx) * ty) / 255;
      }
      return out;
    },
    /** Drop the copy read() works from. */
    forget() { pixels = null; },
    dispose() { target.dispose(); },
  };
}
