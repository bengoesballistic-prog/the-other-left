// Tall red stakes that tell the plough where the road is. One short mesh, drawn a few hundred times, and never thinner than a pixel.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng } from '../../../core/math.js';
import { within } from '../../../core/places/land.js';
import { bankHeight } from '../../../core/places/snow.js';
import { litMaterial } from '../../forest/shade.js';
import { Kit, tint } from '../../props/kit.js';
import { SNOW_LIGHT } from './light.js';

const RED = tint(0xe0451a), EACH = 8;      // numbers per stake: foot x y z, length, lean of the top in m x z, two to spare

/** @param {import('../../../types').Stage} stage @param {any} shade from shadeOf(scene) */
export function createStakes(stage, shade) {
  const spots = [], rng = new Rng(404), at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 };
  for (let s = stage.startS + 24; s < stage.finishS - 10; s += 21) for (const side of [-1, 1]) {
    if (within(stage.parts.lake, s, 20) > 0.2 || rng.chance(0.06)) continue;
    stage.at(s + rng.range(-1.5, 1.5), at);
    const lat = side * (at.width / 2 + rng.range(1.0, 1.3)), x = at.x + Math.cos(at.yaw) * lat, z = at.z - Math.sin(at.yaw) * lat;
    // stuck into the top of the bank, which is not where the wheels find the ground
    spots.push(x, at.y + bankHeight(s, side) - 0.3, z, rng.range(1.75, 2.15), rng.gauss() * 0.06, rng.gauss() * 0.06, 0, 0);
  }
  const k = new Kit(); k.bar([0, 0, 0], [0, 1, 0], 1, 0.8, { sides: 6 });
  const src = k.geometry(), g = new THREE.InstancedBufferGeometry(), upright = new Float32Array(spots), now = upright.slice(), buffer = new THREE.InstancedInterleavedBuffer(now, EACH);
  g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal); g.setIndex(src.index); src.dispose();
  g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('iLean', new THREE.InterleavedBufferAttribute(buffer, 4, 4)); g.instanceCount = now.length / EACH;
  const material = litMaterial(shade, {
    vertexHead: 'attribute vec4 iPos; attribute vec4 iLean; varying vec3 vN; varying float vUp;',
    vertex: `float d = distance(uEye, iPos.xyz), r = max(0.021, d * 0.00085); worldPos = iPos.xyz + vec3(position.x * r + iLean.x * position.y, position.y * iPos.w, position.z * r + iLean.y * position.y); worldNormal = normal; vN = normal; vUp = position.y;`,
    fragmentHead: `${SNOW_LIGHT} varying vec3 vN; varying float vUp;`,
    fragment: `vec3 c = mix(vec3(${RED.map((v) => v.toFixed(3)).join(', ')}), vec3(0.85, 0.87, 0.90), step(0.70, vUp) * step(vUp, 0.79) + step(0.965, vUp) + step(vUp, 0.16)); vec2 near = nearSun(1.0); vec3 n = normalize(vN);
      gl_FragColor = vec4(c * (max(dot(n, uSun), 0.0) * mix(0.75, near.x, near.y) * sunColour() + softLight(n)), 1.0);`,
  });
  const mesh = new THREE.Mesh(g, material); mesh.name = 'stakes'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  return {
    mesh,
    /** A car has been here, going (vx, vz): whatever stood within `reach` m now lies in the snow */
    knock(x, z, vx, vz, reach) {
      const v = Math.hypot(vx, vz) || 1;
      for (let o = 0; o < now.length; o += EACH) {
        if (Math.abs(now[o] - x) > reach || Math.abs(now[o + 2] - z) > reach || now[o + 3] < 0.6) continue;
        now[o + 3] = 0.42; now[o + 4] = (vx / v) * upright[o + 3] * 0.95; now[o + 5] = (vz / v) * upright[o + 3] * 0.95;
        buffer.needsUpdate = true;
      }
    },
    reset() { now.set(upright); buffer.needsUpdate = true; },
    dispose() { g.dispose(); material.dispose(); },
  };
}
