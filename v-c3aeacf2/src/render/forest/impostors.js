// Photographs of the near tree models, taken once at load time: one sheet with colour and outline, one with
// surface direction, shade and leafiness, so the far trees can still be lit by the same sun.
import * as THREE from '../../../vendor/three.module.js';
import { offscreen, textureBytes } from './bake.js';
import { COMMON } from './shade.js';
import { PHOTO, treeModels } from './trees.js';
import { FLAT, KIND } from './shape.js';
import { STRIDE } from './cells.js';

/** kind, height, radius, how many different ones, half width as a share of the height */
const SITTERS = [
  { kind: KIND.spruce, h: 17, r: 0.24, n: 6, half: 0.155 },
  { kind: KIND.pine, h: 16, r: 0.23, n: 4, half: 0.17 },
  { kind: KIND.birch, h: 13, r: 0.15, n: 4, half: 0.17 },
  { kind: KIND.dead, h: 8, r: 0.17, n: 2, half: 0.14 },
];
const ACROSS = 16;

/**
 * @param {any} renderer
 * @param {any} shade
 * @param {any} bark
 * @param {any} leaf
 * @param {'low'|'medium'|'high'} level
 */
export function photographTrees(renderer, shade, bark, leaf, level) {
  const cw = level === 'high' ? 128 : 64, ch = level === 'high' ? 512 : 256, width = cw * ACROSS, height = ch;
  const make = (colorSpace) => {
    const t = new THREE.WebGLRenderTarget(width, height, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace });
    t.texture.anisotropy = 2;
    return t;
  };
  const colour = make(THREE.SRGBColorSpace), light = make(THREE.NoColorSpace);
  const models = treeModels('high').near, scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, 0, 0.1, 60);
  const range = { value: new THREE.Vector4(-2, -1, 1e6, 2e6) };
  const wind = shade.uniforms.uWind.value.clone(); shade.uniforms.uWind.value.set(0, 0);

  const pass = { value: 0 };
  const material = (vertexHead, vertex, surfaceCode, call, uniforms, defines = {}) => new THREE.ShaderMaterial({
    uniforms: { ...shade.uniforms, ...uniforms, uRange: range, uPass: pass }, defines, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: `#include <common>\n varying vec3 vWorld;\n ${COMMON}\n${vertexHead}\nvoid main() { vec3 worldPos; vec3 worldNormal;\n${vertex}\n vNormalW = worldNormal; vWorld = worldPos; gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0); }`,
    fragmentShader: `#include <common>\n varying vec3 vWorld;\n ${COMMON}
      float sunReaches(float a, float b) { return 1.0; } vec3 sunColour() { return vec3(1.0); } vec3 softLight(vec3 n) { return vec3(1.0); }
      ${PHOTO.SURFACE_GLSL}\n${surfaceCode}\nuniform float uPass;
      void main() { Surface s = ${call}();
        s.colour /= max(treeTint(vTree.z, step(0.001, s.glow)), vec3(0.05));      // the tint is put back per tree
        gl_FragColor = uPass < 0.5 ? vec4(s.colour, 1.0) : vec4(s.normal.xy * 0.5 + 0.5, s.shade, s.glow); }`,
  });
  const trunkMat = material(PHOTO.TRUNK_VERTEX.head, PHOTO.TRUNK_VERTEX.body, PHOTO.TRUNK_SURFACE, 'trunkSurface', { uBark: { value: bark.colour }, uRelief: { value: bark.relief } });
  const cardUniforms = { uLeaf: { value: leaf.texture } };
  const cardMat = (part) => material(PHOTO.CARD_VERTEX.head, PHOTO.CARD_VERTEX.body, PHOTO.CARD_SURFACE, 'cardSurface', cardUniforms, { PART: PHOTO.PART[part] });

  const data = new Float32Array(STRIDE), buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
  const mesh = (geometry, mat) => {
    geometry.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
    geometry.setAttribute('iDim', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
    geometry.instanceCount = 1;
    const m = new THREE.Mesh(geometry, mat); m.frustumCulled = false; scene.add(m);
    return m;
  };
  const trunk = mesh(models.trunk(), trunkMat), twigs = mesh(models.twigs(), cardMat('twigs'));
  const crowns = [mesh(models.spruce(), cardMat('spruce')), mesh(models.pine(), cardMat('pine')), mesh(models.birch(), cardMat('birch'))];

  const sheet = [];
  offscreen(renderer, () => {
    for (const target of [colour, light]) {
      pass.value = target === colour ? 0 : 1;
      renderer.setRenderTarget(target);
      // empty space gets the colour of dark needles, so small mip levels do not fade to black
      renderer.setClearColor(pass.value ? 0x8080c0 : 0x2c3520, 0);
      renderer.clear(true, true, true);
      target.texture.generateMipmaps = false;
      let cell = 0;
      const total = SITTERS.reduce((t, s) => t + s.n, 0);
      for (const s of SITTERS) {
        if (!pass.value) sheet.push(new THREE.Vector4(cell, s.n, s.half, ACROSS));
        for (let i = 0; i < s.n; i++, cell++) {
          // the first half stand by the road with low branches, the rest deep in the forest
          const open = i < s.n / 2 ? 0.92 : 0.05, seed = (0.137 + i * 0.6180339) % 1;
          data.set([0, 0, 0, FLAT, s.h, s.r, s.kind + open * 0.99, seed]);
          buffer.needsUpdate = true;
          twigs.visible = true;
          crowns.forEach((c, k) => { c.visible = k === s.kind; });
          camera.left = -s.half * s.h; camera.right = s.half * s.h; camera.bottom = -0.02 * s.h; camera.top = 1.01 * s.h;
          camera.position.set(0, 0, 30); camera.updateProjectionMatrix();
          target.viewport.set(cell * cw, 0, cw, ch); target.scissor.set(cell * cw, 0, cw, ch); target.scissorTest = true;
          if (cell === total - 1) target.texture.generateMipmaps = true;
          renderer.setRenderTarget(target);
          renderer.render(scene, camera);
        }
      }
      target.scissorTest = false; target.viewport.set(0, 0, width, height); target.scissor.set(0, 0, width, height);
    }
  });
  shade.uniforms.uWind.value.copy(wind);
  scene.traverse((/** @type {any} */ o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return {
    colour: colour.texture, light: light.texture, sheet, width, height,
    bytes: textureBytes(width, height) * 2,
    dispose() { colour.dispose(); light.dispose(); },
  };
}
