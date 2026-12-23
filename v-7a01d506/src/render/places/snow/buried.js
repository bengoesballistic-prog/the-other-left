// SNOWED IN: the car has gone nose first into a bank and stays there. The snow that closes over it is in road.js (bury), what flies is in
// powder.js. Here are the lumps the bank has broken into, and what the two inside see of it all: a heap on the bonnet, up against the
// glass, and one outside each door.
import * as THREE from '../../../../vendor/three.module.js';
import { CABIN, CAR } from '../../../core/layout.js';
import { Rng, TAU, lerp, noise2, smoothstep } from '../../../core/math.js';
import { litMaterial, shadeOf } from '../../forest/shade.js';
import { fbm } from '../../world/noise.js';
import { SNOW_LIGHT } from './light.js';

/** s since the car got stuck in a bank, or -1. SLIDE seconds later the rest of the bank comes down on it as well @param {import('../../../types').Run} run */
export const stuckFor = (run) => (run.phase === 'wrecked' && run.wreckThing === -1 ? run.phaseTime : -1);
export const SLIDE = 1.35;

/** Lumps of packed snow with broken edges. Nothing is drawn until strew() has been called @param {import('../../../types').RenderCtx} ctx @param {any} snow from snowTextures() */
export function createRubble(ctx, snow) {
  const count = { low: 18, medium: 46, high: 70 }[ctx.quality.level], g = new THREE.InstancedBufferGeometry(), stone = new THREE.IcosahedronGeometry(1, 1), p = stone.attributes.position;
  // the same corner has to move the same way in every triangle it belongs to
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.86 + 0.26 * noise2(x * 1.7 + 5, z * 1.7 + y * 2.3, 71); p.setXYZ(i, x * k, y * k, z * k); }
  stone.computeVertexNormals(); g.setAttribute('position', p); g.setAttribute('normal', stone.attributes.normal);
  const data = new Float32Array(count * 8), buffer = new THREE.InstancedInterleavedBuffer(data, 8);
  g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(buffer, 4, 0)); g.setAttribute('iTurn', new THREE.InterleavedBufferAttribute(buffer, 4, 4)); g.instanceCount = 0;
  const material = litMaterial(shadeOf(ctx.scene), {
    vertexHead: 'attribute vec4 iPos; attribute vec4 iTurn; varying vec3 vN; varying vec3 vOwn;',
    vertex: 'vec3 p = position * iPos.w, n = normal; p.y *= iTurn.z; p.xy = turn(p.xy, iTurn.y); n.xy = turn(n.xy, iTurn.y); p.xz = turn(p.xz, iTurn.x); n.xz = turn(n.xz, iTurn.x); worldPos = iPos.xyz + p; worldNormal = n; vN = n; vOwn = position * iPos.w + iTurn.w;',
    fragmentHead: `${SNOW_LIGHT} uniform mediump sampler2DArray tSnow; varying vec3 vN; varying vec3 vOwn;`,
    fragment: `vec4 a = texture(tSnow, vec3(vOwn.xz * 1.1 + vOwn.y, 2.0)); vec3 n = normalize(normalize(vN) + vec3(a.x - 0.5, 0.3 * (a.z - 0.5), a.y - 0.5) * 1.3); vec2 near = nearSun(1.0);
      gl_FragColor = vec4(snowShine(vec3(0.84, 0.87, 0.915), n, mix(1.0, near.x, near.y), 0.95, 0.72 + 0.4 * a.z), 1.0);`,
    uniforms: { tSnow: { value: snow } },
  });
  const mesh = new THREE.Mesh(g, material); mesh.name = 'lumps of bank'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.visible = false;
  return {
    mesh,
    /** Round a car that stands in a bank at (x, z), pointing along yaw. ground(x, z): how high the snow lies there. The same lumps every time, so it may be called while the car still moves */
    strew({ x: cx, z: cz, yaw }, ground) {
      const rng = new Rng(6006), c = Math.cos(yaw), s = Math.sin(yaw), wide = CAR.width / 2, side = () => (rng.chance(0.5) ? 1 : -1);
      for (let i = 0, o = 0; i < count; i++, o += 8) {
        const where = rng.next(), size = 0.035 + 0.17 * rng.next() ** 2.4;
        // along the flanks, on top of the heap in front, and some have rolled back onto the road
        const [right, ahead] = where < 0.45 ? [side() * (wide + 0.12 + 0.6 * rng.next() ** 1.5), rng.range(-1.2, 1.8)] : where < 0.72 ? [rng.range(-1.3, 1.3), rng.range(1.2, 2.9)] : [rng.range(-2.4, 2.4), rng.range(-3.4, -2.05)];
        const x = cx + c * right - s * ahead, z = cz - s * right - c * ahead;
        data.set([x, ground(x, z) + size * 0.3, z, size, rng.next() * TAU, rng.range(-0.7, 0.7), rng.range(0.55, 0.95), rng.next() * 9], o);
      }
      buffer.needsUpdate = true; g.instanceCount = count; mesh.visible = true;
    },
    reset() { mesh.visible = false; },
    dispose() { g.dispose(); stone.dispose(); material.dispose(); },
  };
}

/** A sheet of lumpy snow: at(u, v) says where, u and v 0..1 */
function sheet(nu, nv, at) {
  const P = [], U = [], I = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = at(i / nu, j / nv); P.push(...q); U.push(q[0] * 1.7 + q[1], q[2] * 1.7 - q[1]); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
const lumps = (x, z, seed) => 0.6 * noise2(x / 0.28, z / 0.28, seed) + 0.3 * noise2(x / 0.1, z / 0.1, seed + 1) + 0.12 * noise2(x / 0.045, z / 0.045, seed + 2);

/** @param {import('../../../types').RenderCtx} ctx the cabin's scene: the car's own axes @returns {import('../../../types').RenderModule} */
export function createBuried(ctx) {
  const { scene, quality } = ctx, fine = quality.level === 'low' ? 1 : 2, group = new THREE.Group(), SIZE = 128, grain = fbm(SIZE, 5, 5, 6100, 0.62), bytes = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < grain.length; i++) bytes.fill(Math.max(0, Math.min(255, 128 + 105 * grain[i])), i * 4, i * 4 + 4);
  const bumps = new THREE.DataTexture(bytes, SIZE, SIZE); bumps.wrapS = bumps.wrapT = THREE.RepeatWrapping; bumps.magFilter = THREE.LinearFilter; bumps.minFilter = THREE.LinearMipmapLinearFilter; bumps.generateMipmaps = true; bumps.needsUpdate = true;
  const material = new THREE.MeshStandardMaterial({ color: 0xeef2f8, roughness: 1, metalness: 0, side: THREE.DoubleSide, bumpMap: bumps, bumpScale: 5 });
  const { screenBaseY: y0, screenBaseZ: z0 } = CABIN, nose = -CAR.length / 2 - 0.35, half = CAR.width / 2;
  // from the glass forward over the bonnet. It stands up in front of the glass like a wall
  const bonnet = sheet(20 * fine, 14 * fine, (u, v) => {
    const x = lerp(-half - 0.25, half + 0.25, u), z = lerp(z0 - 0.05, nose, v), aside = Math.abs(x) / half;
    return [x, y0 - 0.12 + (0.30 + 0.07 * v) * (1 - 0.55 * smoothstep(0.7, 1.25, aside)) * smoothstep(-0.12, 0.10, v + 0.03 * lumps(x, 7, 5)) + 0.075 * lumps(x, z, 11), z];
  });
  // against the doors, higher toward the front
  const doors = [-1, 1].map((s) => sheet(12 * fine, 6 * fine, (u, v) => {
    const z = lerp(-0.95, 0.75, u), x = s * lerp(half + 0.015, half + 0.75, v);
    return [x, lerp(1.03, 0.62, smoothstep(0, 1, u)) + 0.10 * v * (1 - u) + 0.07 * lumps(z, x, 21 + s), z];
  }));
  const parts = [bonnet, ...doors].map((g) => { const m = new THREE.Mesh(g, material); m.name = 'snowed in'; m.receiveShadow = quality.shadows; m.frustumCulled = false; group.add(m); return m; });
  group.visible = false; scene.add(group);
  return {
    update(dt, run) {
      const t = stuckFor(run); group.visible = t > 0.06;
      if (!group.visible) return;
      const up = smoothstep(0.06, 0.5, t), more = smoothstep(SLIDE, SLIDE + 0.35, t);
      parts.forEach((m, i) => { m.position.y = lerp(i ? -0.55 : -0.42, 0, up) + 0.055 * more; });
      // the passenger's door does what it wants, and it wants to be open
      parts[2].visible = run.cabin.door.angle < 0.12;
    },
    dispose() { scene.remove(group); for (const m of parts) m.geometry.dispose(); material.dispose(); bumps.dispose(); },
  };
}
