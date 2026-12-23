// Drawing into textures once, at load time: bark, impostors, the map of where sunlight gets through.
// Everything here leaves the renderer exactly as it found it.
import * as THREE from '../../../vendor/three.module.js';

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const stage = new THREE.Scene();
stage.add(quad);
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Runs `draw` with shadows, automatic clearing and the current target set aside, then puts them back. */
export function offscreen(renderer, draw) {
  const target = renderer.getRenderTarget(), auto = renderer.autoClear, shadows = renderer.shadowMap.autoUpdate;
  const needs = renderer.shadowMap.needsUpdate;
  const colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
  renderer.autoClear = false;
  try { return draw(); } finally {
    renderer.setRenderTarget(target);
    renderer.autoClear = auto;
    renderer.shadowMap.autoUpdate = shadows; renderer.shadowMap.needsUpdate = needs;
    renderer.setClearColor(colour, alpha);
  }
}

/** One full-screen pass of a fragment shader into a target (or one layer of an array target). */
export function paint(renderer, material, target, layer = 0) {
  quad.material = material;
  renderer.setRenderTarget(target, layer);
  renderer.render(stage, flat);
}

/** A fragment shader that gets `vUv` 0..1 and writes gl_FragColor. Linear colour in, the target encodes. */
export function painter(fragmentShader, uniforms = {}) {
  return new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader,
  });
}

/** Bytes a texture takes with its mip chain, for the report. */
export const textureBytes = (w, h, layers = 1, bytesPerTexel = 4, mips = true) => Math.round(w * h * layers * bytesPerTexel * (mips ? 4 / 3 : 1));
