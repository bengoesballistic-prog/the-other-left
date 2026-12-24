// Whoever was here before the rally: a hare across the fields, somebody on skis, and the plough driver's dog.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, noise2 } from '../../../core/math.js';
import { litMaterial, shadeOf } from '../../forest/shade.js';
import { SNOW_LIGHT } from './light.js';
import { landOf } from './land.js';

/** @param {import('../../../types').RenderCtx} ctx @returns {import('../../../types').RenderModule} */
export function createTracks(ctx) {
  const { stage, scene } = ctx, land = landOf(stage), rng = new Rng(3003), P = [], U = [], I = [], pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, near = [], at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 };
  const free = (x, z) => { stage.locate(x, z, null, pos); return pos.edge > 4.6 && pos.edge < 60 && !stage.treesNear(x, z, 0.9, near).length && stage.survey.lakeAt(x, z) < -2; };
  /** one dent: a card lying on the snow, w wide and l long, pointing along a. shape goes to the shader */
  const dent = (x, z, a, w, l, shape) => {
    const c = Math.cos(a), s = Math.sin(a), first = P.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const px = x + c * u * w - s * v * l, pz = z - s * u * w - c * v * l; P.push(px, land.height(px, pz) + 0.022, pz); U.push(u, v, shape, a); }
    I.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const walk = (x, z, a, hops, step, mark, wander) => {
    let still = 0;
    for (let i = 0; i < hops; i++) {
      a += wander * noise2(i / 5, x * 0.1, 88) + rng.gauss() * wander * 0.25;
      const nx = x - Math.sin(a) * step, nz = z - Math.cos(a) * step;
      if (!free(nx, nz)) { a += 0.9; if (++still > 9) return; continue; }
      still = 0; x = nx; z = nz; mark(x, z, a);
    }
  };
  for (let n = 0, tries = 0; n < 15 && tries < 400; tries++) {
    const s = rng.range(stage.startS + 30, stage.finishS - 40), side = rng.chance(0.62) ? 1 : -1; stage.at(s, at);
    const lat = side * (at.width / 2 + rng.range(6, 16)), x = at.x + Math.cos(at.yaw) * lat, z = at.z - Math.sin(at.yaw) * lat;
    stage.locate(x, z, null, pos); if (!free(x, z) || !free(x + 9 * Math.cos(at.yaw) * side, z - 9 * Math.sin(at.yaw) * side)) continue;
    n++;
    const a = at.yaw + side * rng.range(-0.9, 0.3);
    if (n % 5 === 0) walk(x, z, a, 110, 0.62, (px, pz, b) => { const c = Math.cos(b), q = Math.sin(b); for (const e of [-0.13, 0.13]) dent(px + c * e, pz - q * e, b, 0.05, 0.33, 1); }, 0.02);
    // a hare lands on its front feet, one behind the other, and puts its long back feet down in front of them, side by side
    else walk(x, z, a, 60, rng.range(1.1, 1.9), (px, pz, b) => { const c = Math.cos(b), q = Math.sin(b), put = (right, ahead, w, l) => dent(px + c * right - q * ahead, pz - q * right - c * ahead, b + rng.gauss() * 0.08, w, l, 0); put(-0.10, 0.22, 0.065, 0.13); put(0.10, 0.25, 0.065, 0.13); put(0.01, -0.10, 0.05, 0.065); put(-0.02, -0.36, 0.05, 0.065); }, 0.22);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aDent', new THREE.Float32BufferAttribute(U, 4)); g.setIndex(I);
  const m = new THREE.Mesh(g, litMaterial(shadeOf(scene), {
    vertexHead: 'attribute vec4 aDent; varying vec4 vDent;', vertex: 'worldPos = position; worldNormal = vec3(0.0, 1.0, 0.0); vDent = aDent;', fragmentHead: `${SNOW_LIGHT} varying vec4 vDent;`,
    fragment: /* glsl */ `
      float far = distance(uEye, vWorld), r = vDent.z > 0.5 ? abs(vDent.x) : length(vDent.xy), a = smoothstep(1.0, 0.72, r) * smoothstep(75.0, 30.0, far); if (a < 0.02) discard;
      // a hole with walls: the one that faces the sun is lit, the floor is in shade
      vec2 q = vDent.z > 0.5 ? vec2(vDent.x, 0.0) : vDent.xy; vec2 w = vec2(cos(vDent.w) * q.x - sin(vDent.w) * q.y, -sin(vDent.w) * q.x - cos(vDent.w) * q.y);
      vec3 n = normalize(vec3(-w.x * 1.6 * r, 1.0, -w.y * 1.6 * r)); vec2 near = nearSun(1.0);
      gl_FragColor = vec4(snowShine(vec3(0.70, 0.76, 0.86), n, mix(0.8, near.x, near.y) * smoothstep(0.15, 0.8, r), 0.7, 0.72), a);`,
  }));
  const material = /** @type {any} */ (m.material); material.transparent = true; material.depthWrite = false; material.polygonOffset = true; material.polygonOffsetFactor = -2; material.polygonOffsetUnits = -4;
  m.name = 'tracks'; m.renderOrder = 5; m.matrixAutoUpdate = false; m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
  return { update() {}, dispose() { scene.remove(m); g.dispose(); material.dispose(); } };
}
