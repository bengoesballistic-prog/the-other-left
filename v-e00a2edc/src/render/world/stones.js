// Loose stones you can see the side of. From the driver's seat a flat gravel texture is squashed to nothing a few
// metres out; it is the stones standing up along the edges and the crown that say "gravel".
import * as THREE from '../../../vendor/three.module.js';
import { Rng, TAU, clamp01, lerp, smoothstep } from '../../core/math.js';
import { getMasks } from './masks.js';
import { bakedLight } from './groundMaterial.js';

const CHUNK = 16;

/** A bit of crushed rock: a five-sided block with a smaller, tilted top. 13 faces and no underside. */
function chip(seed) {
  const rng = new Rng(seed), foot = [], top = [], pos = [], lean = rng.next() * TAU, n = 5;
  for (let i = 0; i < n; i++) {
    const a = ((i + rng.range(-0.28, 0.28)) / n) * TAU, r = rng.range(0.82, 1.05), b = a + rng.range(-0.2, 0.2), q = r * rng.range(0.5, 0.8);
    foot.push([Math.cos(a) * r, -0.25, Math.sin(a) * r]);
    top.push([Math.cos(b) * q + 0.08, 0.6 + 0.17 * Math.cos(b - lean), Math.sin(b) * q - 0.05]);
  }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; pos.push(...foot[i], ...top[i], ...foot[j], ...foot[j], ...top[i], ...top[j]); if (i > 1) pos.push(...top[0], ...top[i], ...top[i - 1]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}

/** A proper stone: a ball cut flat in a few places. Widest part near the ground. */
function lump(seed) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, v = new THREE.Vector3();
  const rng = new Rng(seed), planes = Array.from({ length: 7 }, () => { const d = new THREE.Vector3(rng.gauss(), rng.gauss() * 0.8, rng.gauss()).normalize(); return { d, k: rng.range(0.62, 0.92) }; });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const { d, k } of planes) { const over = v.dot(d) - k; if (over > 0) v.addScaledVector(d, -over * 0.9); }
    p.setXYZ(i, v.x, v.y * 0.72 + 0.18, v.z);
  }
  g.computeVertexNormals(); g.deleteAttribute('uv');
  return g;
}

function stoneMaterial(maps, canopy, reach) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const light = bakedLight(canopy);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, light.uniforms, { uReach: { value: reach }, tNoise: { value: maps.noise } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 iSpot; attribute vec4 iForm;      // x, y, z, size | turn, flatness, tone, moss
        uniform float uReach; varying vec3 vWorld; varying vec4 vStone;
        mat2 spin(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        float turn = iForm.x * 6.2831853, flat1 = mix(0.55, 1.0, iForm.y);
        vec3 objectNormal = normalize(normal / vec3(1.0, flat1, mix(0.7, 1.0, iForm.y)));
        objectNormal.xz = spin(turn) * objectNormal.xz;`)
      .replace('#include <begin_vertex>', /* glsl */ `
        float away = distance(iSpot.xyz, cameraPosition);
        float size = iSpot.w * smoothstep(1.0, 0.8, away / (uReach * (0.55 + min(0.45, iSpot.w * 6.0))));
        vec3 transformed = position * vec3(1.0, flat1, mix(0.7, 1.0, iForm.y));
        transformed.xz = spin(turn) * transformed.xz;
        vStone = vec4(iForm.zw, position.y, 0.0);
        transformed = transformed * size + iSpot.xyz; vWorld = transformed;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWorld; varying vec4 vStone; uniform sampler2D tNoise;\n${light.pars}`)
      .replace('#include <map_fragment>', /* glsl */ `
        readLight(vWorld);
        vec3 n4 = texture(tNoise, vWorld.xz * 2.7 + vWorld.y * 3.1).rgb;
        vec3 grey = mix(vec3(0.165, 0.155, 0.138), vec3(0.38, 0.35, 0.295), vStone.x * vStone.x), tan1 = mix(vec3(0.17, 0.13, 0.088), vec3(0.35, 0.28, 0.195), vStone.x);
        diffuseColor.rgb = mix(grey, tan1, fract(vStone.x * 7.3)) * (0.72 + 0.56 * n4.x);
        // moss on the backs of the old ones that nobody has moved
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.105, 0.028) * (0.6 + n4.y), vStone.y * smoothstep(0.25, 0.7, vStone.z + (n4.z - 0.5) * 0.9));
        gShade = mix(0.42, 1.0, smoothstep(-0.05, 0.42, vStone.z));`)
      .replace('#include <lights_fragment_begin>', light.begin).replace('#include <aomap_fragment>', light.end);
  };
  mat.customProgramCacheKey = () => 'loose-stones';
  return mat;
}

/** @param {import('../../types').RenderCtx} ctx */
export function createStones(ctx, maps, canopy) {
  const { stage, quality } = ctx, masks = getMasks(stage), rng = new Rng(stage.n * 7 + 3);
  const reach = { low: 24, medium: 36, high: 46 }[quality.level], dense = quality.grass;
  const mat = stoneMaterial(maps, canopy, reach), shapes = [chip(5), lump(9)];
  const group = new THREE.Group(); group.name = 'stones';
  const at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }, chunks = [];
  let total = 0;
  for (let s0 = 4; s0 < stage.length - 4; s0 += CHUNK) {
    /** @type {number[][]} */ const small = [], large = [];
    const put = (s, lat, size, moss, sink) => {
      if (s < 4 || s > stage.length - 4) return;
      for (const p of stage.puddles) if (((s - p.s) / (p.len / 2 + 0.6)) ** 2 + ((lat - p.lat) / (p.wid / 2 + 0.3)) ** 2 < 1) return;       // swallowed
      stage.at(s, at);
      const x = at.x + Math.cos(at.yaw) * lat, z = at.z - Math.sin(at.yaw) * lat;
      (size > 0.075 ? large : small).push([x, stage.heightAt(x, z) - size * sink, z, size, rng.next(), rng.next(), rng.next(), moss]);
    };
    for (let s = s0; s < s0 + CHUNK; s += 1) {
      stage.at(s, at); const half = at.width / 2;
      const inMud = stage.puddles.some((p) => Math.abs(s - p.s) < p.len / 2 + 0.5);
      for (const side of [-1, 1]) {
        // windrows of gravel thrown to the edges: patchy, heavier on the outside of bends
        const heap = clamp01(0.5 + 0.9 * masks.mid.at(s / 6, side * 5.3) + side * at.curv * 9);
        let n = dense * lerp(7, 36, heap) + rng.next();
        for (; n >= 1; n--) put(s + rng.next(), side * (half + 0.05 + rng.gauss() * 0.26), rng.range(0.013, 0.026) + 0.045 * rng.next() ** 3, 0, 0.15);
        for (n = dense * 5 + rng.next(); n >= 1; n--) put(s + rng.next(), side * (half - rng.range(0.2, 1.3)), rng.range(0.010, 0.019) + 0.024 * rng.next() ** 5, 0, 0.15);
        for (n = dense * 2.2 + rng.next(); n >= 1; n--) put(s + rng.next(), side * (half + rng.range(0.2, 1.8)), rng.range(0.018, 0.055), rng.next() * 0.8, 0.45);
        if (rng.chance(0.13)) put(s + rng.next(), side * (half + rng.range(0.75, 2.8)), rng.range(0.09, 0.24), rng.range(0.4, 1), 0.45);
      }
      // the ridge between the tracks
      const crown = inMud ? 0 : smoothstep(-0.2, 0.7, masks.big.at(s / 19, 7.7) + 0.4 * masks.mid.at(s / 5, 1.1));
      for (let n = dense * 16 * crown + rng.next(); n >= 1; n--) put(s + rng.next(), rng.gauss() * 0.2, rng.range(0.008, 0.016) + 0.02 * rng.next() ** 5, 0, 0.2);
    }
    [small, large].forEach((list, k) => {
      if (!list.length) return;
      const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(list.length * 4), b = new Uint8Array(list.length * 4);
      list.forEach((q, i) => { a.set(q.slice(0, 4), i * 4); for (let j = 0; j < 4; j++) b[i * 4 + j] = q[4 + j] * 255; });
      g.setAttribute('position', shapes[k].attributes.position); g.setAttribute('normal', shapes[k].attributes.normal);
      g.setAttribute('iSpot', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iForm', new THREE.InstancedBufferAttribute(b, 4, true));
      g.instanceCount = list.length; total += list.length;
      stage.at(s0 + CHUNK / 2, at);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(at.x, at.y, at.z), CHUNK / 2 + 7);
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'loose stones'; m.visible = false; m.renderOrder = 18;
      group.add(m); chunks.push(m);
    });
  }
  return {
    group, total,
    update(eye) { for (const m of chunks) m.visible = m.geometry.boundingSphere.center.distanceTo(eye) < reach + CHUNK / 2; },
    dispose() { mat.dispose(); for (const m of chunks) m.geometry.dispose(); },
  };
}
