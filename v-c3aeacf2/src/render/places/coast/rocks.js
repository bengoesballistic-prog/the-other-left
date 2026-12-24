// Loose rock: boulders on the slopes, and the ones in the sea that the surf breaks on. Six shapes, turned and stretched.
import * as THREE from '../../../../vendor/three.module.js';
import { noise2, smoothstep } from '../../../core/math.js';
import { LIGHT, litMaterial, shadeOf } from './lit.js';

function boulder(seed, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); n.copy(v);
    let r = 1 + 0.32 * noise2(n.x * 1.6 + seed * 3.1, n.z * 1.6 + n.y * 1.9, seed) + 0.13 * noise2(n.x * 4 + n.y * 3, n.z * 4 + seed, seed + 1);
    // a few flat faces, where it broke
    for (let k = 0; k < 5; k++) { const a = seed * 1.7 + k * 1.9, y = Math.sin(k * 2.3 + seed) * 0.7, q = Math.sqrt(1 - y * y), d = n.x * Math.cos(a) * q + n.y * y + n.z * Math.sin(a) * q; if (d * r > 0.72) r = 0.72 / d + (r - 0.72 / d) * 0.15; }
    p.setXYZ(i, n.x * r, n.y * r, n.z * r);
  }
  g.computeVertexNormals(); return g;
}

/** @param {import('../../../types').RenderCtx} ctx @param {{ x: number, z: number, r: number, h: number, yaw: number, seed: number }[]} wet @param {any} rock texture */
export function createRocks(ctx, wet, rock) {
  const { stage, scene, quality } = ctx, { trees, survey: v } = stage, rows = wet.map((q) => ({ ...q, y: v.sea - 0.35 * q.r * q.h, wide: q.r, tall: q.r * q.h }));
  for (let i = 0; i < trees.n; i++) if (trees.kind[i] === 32) rows.push({ x: trees.x[i], y: trees.y[i] + trees.h[i] * 0.2, z: trees.z[i], wide: trees.r[i] * 1.12, tall: trees.h[i] * 0.85, yaw: trees.rot[i], seed: i, r: 0, h: 0 });
  const material = litMaterial(shadeOf(scene), {
    vertexHead: 'varying vec3 vN; varying vec3 vLocal;', uniforms: { uRock: { value: rock }, uSea: { value: v.sea } },
    vertex: 'vec4 w = instanceMatrix * vec4(position, 1.0); worldPos = w.xyz; worldNormal = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)))); vN = worldNormal;',
    fragmentHead: `uniform sampler2D uRock; uniform float uSea; varying vec3 vN;\n${LIGHT}`,
    fragment: /* glsl */ `
      vec3 n = normalize(vN), w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
      vec4 a = texture2D(uRock, vWorld.zy * 0.23), b = texture2D(uRock, vWorld.xy * 0.23 + 0.4), d = texture2D(uRock, vWorld.xz * 0.23), r = a * w.x + b * w.z + d * w.y;
      vec3 c = mix(vec3(0.60, 0.54, 0.44), vec3(0.50, 0.36, 0.21), smoothstep(0.42, 0.62, r.b)) * (0.45 + r.b) * mix(0.35, 1.0, r.a);
      float wet = 1.0 - smoothstep(uSea + 0.35, uSea + 1.1 + r.b, vWorld.y); c *= 1.0 - 0.62 * wet;
      vec3 bumps = vec3(0.0); bumps.zy += (a.rg - 0.5) * w.x; bumps.xy += (b.rg - 0.5) * w.z; bumps.xz += (d.rg - 0.5) * w.y; n = normalize(n + bumps * 1.3);
      gl_FragColor = vec4(lit(c, n, 0.9, 1.0) + sunColour() * wet * 0.10 * gloss(n, 24.0), 1.0);`,
  });
  // The ones in the sea are always further away than they look: a simpler model, and no shadow. The others only while they are near
  const group = new THREE.Group(), o = new THREE.Object3D(), shapes = 5, sets = []; group.name = 'rocks';
  for (const [mine, detail, reach] of /** @type {[typeof rows, number, number][]} */ ([[rows.slice(0, wet.length), 1, 420], [rows.slice(wet.length), quality.level === 'low' ? 1 : 2, 110]])) for (let k = 0; k < shapes; k++) {
    const list = mine.filter((r) => r.seed % shapes === k), m = new THREE.InstancedMesh(boulder(k + 1, detail), material, Math.max(1, list.length)); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 9; m.castShadow = quality.shadows && detail > 1; m.name = 'rocks'; group.add(m);
    const ready = list.map((r) => { o.position.set(r.x, r.y, r.z); o.rotation.set(0.25 * Math.sin(r.seed), r.yaw, 0.25 * Math.cos(r.seed)); o.scale.set(r.wide, r.tall, r.wide * (0.85 + 0.3 * smoothstep(-1, 1, Math.sin(r.seed * 3)))); o.updateMatrix(); return { at: o.position.clone(), m: o.matrix.clone() }; });
    sets.push({ m, ready, reach: quality.level === 'low' ? reach * 0.7 : reach });
  }
  scene.add(group);
  const eye = new THREE.Vector3(), was = new THREE.Vector3(1e9, 0, 0);
  return {
    group,
    update(dt, run, view, camera) {
      eye.setFromMatrixPosition(camera.matrixWorld); if (eye.distanceToSquared(was) < 36) return; was.copy(eye);
      for (const { m, ready, reach } of sets) { let n = 0; for (const r of ready) if (r.at.distanceTo(eye) < reach) m.setMatrixAt(n++, r.m); m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
    },
    dispose() { scene.remove(group); for (const { m } of sets) { m.geometry.dispose(); m.dispose(); } material.dispose(); },
  };
}
