// Water in the air. Rain can only be seen where light hits it, so every drop asks the headlights whether it is there at all.
// Splashes on the road, mist that lies in the hollows, and what the wheels throw up.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, noise2, smoothstep } from '../../../core/math.js';
import { CAR } from '../../../core/layout.js';
import { BEAM, WARM, uniforms } from './light.js';

const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
/** all light at a point in the air */
const AIR = /* glsl */ `${BEAM} ${WARM} uniform vec3 uFlash; uniform vec3 uTailAt; uniform vec3 uTailTo; uniform float uTail; uniform float uClock; uniform mat4 uCarInv;
  vec3 inAir(vec3 p) { vec3 b = p - uTailAt; return beam(p) + lamps(p) * 1.5 + uFlash * 0.16 + vec3(2.4, 0.10, 0.045) * uTail * smoothstep(0.0, 0.8, dot(b, uTailTo)) / (1.0 + dot(b, b) * 0.2) + vec3(0.010, 0.014, 0.024); }
  // 0 in the cabin, where it is dry
  float dry(vec3 p) { vec3 q = abs((uCarInv * vec4(p, 1.0)).xyz - vec3(0.0, 0.80, 0.30)) - vec3(${(CAR.width / 2).toFixed(2)}, 0.60, 1.25); return smoothstep(0.0, 0.25, max(q.x, max(q.y, q.z))); }`;
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

/** @param {import('../../../types').RenderCtx} ctx */
export function createRain(ctx) {
  const { scene, stage, quality } = ctx, low = quality.level === 'low', rng = new Rng(404), group = new THREE.Group(); group.name = 'rain';
  const own = { uCarInv: { value: new THREE.Matrix4() }, uFrom: { value: new THREE.Vector3() }, uFlow: { value: new THREE.Vector3(0, -9, 0) }, uCarry: { value: new THREE.Vector3() }, uPixel: { value: 0.001 } }, shared = { ...uniforms, ...own };
  const add = (geometry, o, order) => { const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...shared, ...o.uniforms }, vertexShader: AIR + o.vertex, fragmentShader: o.fragment })); m.frustumCulled = false; m.renderOrder = order; group.add(m); return m; };

  // ---- the rain: a box of drops that travels with you and wraps round at its sides
  const BOX = [22, 9, 24], n = low ? 900 : quality.level === 'high' ? 3600 : 2400, drops = quad();
  drops.setAttribute('aDrop', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => rng.next()), 4)); drops.instanceCount = n;
  add(drops, {
    vertex: /* glsl */ `
      attribute vec4 aDrop; uniform vec3 uFrom; uniform vec3 uFlow; uniform vec3 uCarry; uniform float uPixel; varying vec3 vC; varying float vX;
      const vec3 BOX = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
      void main() {
        vec3 v = uFlow * (0.85 + 0.3 * aDrop.w), p = aDrop.xyz * BOX + uCarry * (0.85 + 0.3 * aDrop.w); p = mod(p - uFrom, BOX) + uFrom;
        vec3 c = inAir(p) * dry(p); vX = position.x; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vC = vec3(0.0);
        // the shutter is open long enough to turn a drop into a line, and the car drives toward it
        vec3 to = p - cameraPosition; float d = length(to); if (d < 0.9 || max(c.r, max(c.g, c.b)) < 0.012) return;
        vec3 way = v * 0.021, side = normalize(cross(way, to)); float w = max(0.0022, d * uPixel * 0.62);
        vec3 q = p + way * position.y * 0.5 + side * position.x * w;
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
        vC = min(c, vec3(9.0)) * 0.10 * (0.0022 / w) * smoothstep(0.9, 2.2, d) * (0.5 + aDrop.w) * smoothstep(20.0, 12.0, d);
      }`,
    fragment: `varying vec3 vC; varying float vX; void main() { gl_FragColor = vec4(vC * (1.0 - vX * vX), 1.0); ${OUT} gl_FragColor.a = 0.0; }`,
  }, 40);

  // ---- where it lands: a small crown and it is over
  const SPLASH = low ? 90 : 240, land = quad(), at = new THREE.InstancedBufferAttribute(new Float32Array(SPLASH * 4), 4).setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < SPLASH; i++) at.setXYZW(i, 0, -99, 0, -9); land.setAttribute('aAt', at); land.instanceCount = SPLASH;
  add(land, {
    vertex: /* glsl */ `
      attribute vec4 aAt; varying vec3 vC; varying vec2 vQ; varying float vT;
      void main() { float t = (uClock - aAt.w) / 0.17; vQ = position.xy; vT = t; vC = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (t < 0.0 || t > 1.0) return;
        float rnd = fract(aAt.w * 37.7 + aAt.x), size = (0.020 + 0.032 * rnd) * (0.5 + 0.7 * t); vC = inAir(aAt.xyz + vec3(0.0, 0.05, 0.0)) * 0.040;
        vec4 mv = viewMatrix * vec4(aAt.xyz + vec3(0.0, size * 0.9, 0.0), 1.0); mv.xy += position.xy * size * vec2(1.25, 1.0); gl_Position = projectionMatrix * mv; }`,
    fragment: `varying vec3 vC; varying vec2 vQ; varying float vT; void main() {
      float x = abs(vQ.x), y = vQ.y * 0.5 + 0.5, rim = 0.25 + 0.75 * x * x, crown = smoothstep(0.24, 0.0, abs(y - rim * (0.35 + 0.6 * vT))) * (0.4 + 0.6 * sin(vQ.x * 19.0 + vC.r * 90.0)), drop = smoothstep(0.16, 0.05, length(vec2(vQ.x, y - 0.2 - 0.7 * vT)));
      gl_FragColor = vec4(vC * (crown * smoothstep(1.0, 0.7, x) + drop) * (1.0 - vT), 1.0); ${OUT} gl_FragColor.a = 0.0; }`,
  }, 39);

  // ---- mist: flat banks of it, in the hollows, over the water and among the graves
  const banks = [], here = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }, { yard } = stage.survey;
  const bank = (x, z, w, h, much) => banks.push({ x, y: stage.heightAt(x, z), z, w, h, much, seed: rng.next(), d: 0 });
  for (let s = 20; s < stage.length - 10; s += 4.5) {
    const wet = Math.max(0, ...stage.puddles.map((p) => 1 - Math.abs(p.s - s) / 16)), thick = Math.max(wet, smoothstep(0.12, 0.6, noise2(s / 33, 4.4, 71)));
    if (thick < 0.15) continue; stage.at(s, here); const lat = rng.range(-5, 5); bank(here.x + Math.cos(here.yaw) * lat, here.z - Math.sin(here.yaw) * lat, rng.range(3, 5.5), rng.range(0.55, 1.15), 0.35 + 0.65 * thick);
  }
  for (let k = 0; k < 14; k++) { const u = rng.range(-11, 11), v = rng.range(3, 21); bank(yard.x + yard.ux * u + yard.vx * v, yard.z + yard.uz * u + yard.vz * v, rng.range(3, 5), rng.range(0.5, 0.9), 0.9); }
  const MIST = low ? 7 : 16, fog = quad(), mA = new THREE.InstancedBufferAttribute(new Float32Array(MIST * 4), 4).setUsage(THREE.DynamicDrawUsage), mB = new THREE.InstancedBufferAttribute(new Float32Array(MIST * 4), 4).setUsage(THREE.DynamicDrawUsage); fog.setAttribute('aAt', mA); fog.setAttribute('aForm', mB); fog.instanceCount = 0;
  const cloud = (() => { const size = 128, px = new Uint8Array(size * size * 4); for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const f = (o) => { let v = 0, a = 0.5; for (let k = 0; k < 4; k++) { const c = 4 << k, x = (i / size) * c, y = (j / size) * c; const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy), h = (p, q) => new Rng(((p % c) + (q % c) * 57 + o + k * 991) * 7919 + 13).next(); v += a * ((h(ix, iy) * (1 - u) + h(ix + 1, iy) * u) * (1 - w) + (h(ix, iy + 1) * (1 - u) + h(ix + 1, iy + 1) * u) * w); a *= 0.5; } return v / 0.94; }; const o = (j * size + i) * 4; px[o] = f(1) * 255; px[o + 1] = px[o + 2] = px[o]; px[o + 3] = 255; } const t = new THREE.DataTexture(px, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; })();
  const mist = add(fog, {
    uniforms: { uCloud: { value: cloud } },
    vertex: /* glsl */ `
      attribute vec4 aAt; attribute vec4 aForm; varying vec3 vP; varying vec2 vQ; varying vec3 vForm; varying float vD;
      void main() { vec3 right = normalize(vec3(viewMatrix[0].x, 0.0, viewMatrix[2].x)); vP = aAt.xyz + right * position.x * aForm.x + vec3(0.0, (position.y + 0.72) * aForm.y, 0.0); vQ = position.xy; vForm = vec3(aForm.z, aAt.w, aForm.x); vec4 mv = viewMatrix * vec4(vP, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragment: AIR + /* glsl */ `uniform sampler2D uCloud; varying vec3 vP; varying vec2 vQ; varying vec3 vForm; varying float vD;
      void main() {
        float a = (1.0 - smoothstep(0.35, 1.0, abs(vQ.x))) * smoothstep(-1.0, -0.55, vQ.y) * (1.0 - smoothstep(-0.2, 1.0, vQ.y)) * smoothstep(3.0, 8.0, vD) * vForm.x; if (a < 0.004) discard;
        vec2 q = vec2(vQ.x * vForm.z * 0.10 + vForm.y * 9.0, vQ.y * 0.16 + vForm.y * 5.0); float c = texture2D(uCloud, q + vec2(uClock * 0.012, 0.0)).r * 0.6 + texture2D(uCloud, q * 2.3 - vec2(uClock * 0.019, uClock * 0.004)).r * 0.4;
        a *= smoothstep(0.30, 0.72, c);
        vec3 lit = inAir(vP); gl_FragColor = vec4(lit / (1.0 + lit.g * 0.16) * vec3(0.95, 0.97, 1.0) * 0.046, 1.0);           // it glows, but you can still see the road through it ${OUT} gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.35);
      }`,
  }, 38);

  // ---- what the wheels throw: water in sheets and drops, and leaves that did not want to go
  const MANY = low ? 160 : 420, puff = quad(), born = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4).setUsage(THREE.DynamicDrawUsage), push = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4).setUsage(THREE.DynamicDrawUsage), form = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < MANY; i++) born.setXYZW(i, 0, -99, 0, -99); puff.setAttribute('aBorn', born); puff.setAttribute('aPush', push); puff.setAttribute('aForm', form); puff.instanceCount = MANY;
  add(puff, {
    uniforms: { uCloud: { value: cloud } },
    vertex: /* glsl */ `
      attribute vec4 aBorn; attribute vec4 aPush; attribute vec4 aForm;          // where and when | which way, how long | size, how much, leaf, chance
      varying vec3 vC; varying vec2 vQ; varying vec4 vForm;
      void main() { float age = uClock - aBorn.w, t = age / aPush.w; vC = vec3(0.0); vQ = position.xy; vForm = vec4(aForm.yzw, t); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (t < 0.0 || t > 1.0) return;
        bool leaf = aForm.z > 0.5; float slow = leaf ? 2.2 : 1.1; vec3 p = aBorn.xyz + aPush.xyz * (1.0 - exp(-slow * age)) / slow; p.y -= (leaf ? 1.3 : 3.6) * age * age; if (p.y < aBorn.y - 0.35) return;
        float k = dry(p); if (k < 0.5) return; float size = aForm.x * (leaf ? 1.0 : 0.45 + 1.6 * t);
        vec4 mv = viewMatrix * vec4(p, 1.0); vec2 v = (viewMatrix * vec4(aPush.xyz * exp(-slow * age) - vec3(0.0, 7.2 * age, 0.0), 0.0)).xy; float l = length(v); vec2 d = l > 0.4 && !leaf ? v / l : vec2(cos(aForm.w * 40.0 + age * 9.0), sin(aForm.w * 40.0 + age * 9.0));
        vec2 q = vec2(position.x * (leaf ? 0.6 * cos(age * 11.0 + aForm.w * 9.0) : 1.0), position.y * (leaf ? 1.0 : 1.0 + min(l * 0.10, 1.2))); mv.xy += (vec2(d.y, -d.x) * q.x + d * q.y) * size; if (-mv.z < 0.5) return; gl_Position = projectionMatrix * mv; vC = inAir(p); }`,
    fragment: /* glsl */ `uniform sampler2D uCloud; varying vec3 vC; varying vec2 vQ; varying vec4 vForm;
      void main() {
        if (vForm.y > 0.5) { float r = abs(vQ.x) / max(0.05, 0.75 * (1.0 - vQ.y * vQ.y)); if (r > 1.0) discard; gl_FragColor = vec4(vC * 0.3183 * mix(vec3(0.30, 0.10, 0.02), vec3(0.52, 0.30, 0.05), vForm.z), 1.0); ${OUT} gl_FragColor.a = 1.0; return; }
        float r = dot(vQ, vQ); if (r > 1.0) discard; vec4 n = texture2D(uCloud, vQ * 0.19 + vForm.z * 7.0), m = texture2D(uCloud, vQ * 0.8 + vForm.z * 3.0);
        // sheets first, then strings, then single drops
        float a = (1.0 - r) * smoothstep(0.32 + 0.30 * vForm.w, 0.62 + 0.22 * vForm.w, n.r * 0.55 + m.r * 0.6) * vForm.x * (1.0 - vForm.w * vForm.w);
        gl_FragColor = vec4(vC / (1.0 + vC.g * 0.14) * 0.10, 1.0); ${OUT} gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.5);
      }`,
  }, 41);
  scene.add(group);

  let next = 0, slot = 0, owed = 0, owedSplash = 0, bankAt = 1e9; const v = new THREE.Vector3(), w = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3(), M = new THREE.Matrix4(), turned = new THREE.Quaternion(), size = new THREE.Vector2();
  /** throw something from wheel k @param {number} side m/s to the right, in the car's axes */
  const toss = (run, k, side, up, back, size, much, life, leaf, carry = 0.55) => {
    const { car } = run, front = k < 2; v.set((k % 2 ? 1 : -1) * CAR.track / 2 + rng.range(-0.08, 0.08), 0.06, front ? CAR.frontAxleZ : CAR.rearAxleZ).applyQuaternion(car.quat).add(car.pos);
    w.set(side, up, back).applyQuaternion(car.quat); born.setXYZW(next, v.x, v.y, v.z, uniforms.uClock.value); push.setXYZW(next, w.x + car.vel.x * carry, w.y, w.z + car.vel.z * carry, life); form.setXYZW(next, size, much, leaf ? 1 : 0, rng.next());
    for (const a of [born, push, form]) a.needsUpdate = true; next = (next + 1) % MANY;
  };
  return {
    group,
    update(dt, run, view, camera) {
      if (!camera) return; const { car } = run;
      eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(look); look.y *= 0.3; look.normalize();
      // no line thinner than a pixel, only fainter
      own.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * ctx.renderer.getDrawingBufferSize(size).y);
      own.uCarInv.value.copy(M.compose(v.copy(car.pos), turned.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w), w.set(1, 1, 1))).invert();
      // drops fall straight, near enough; it is you who runs into them
      own.uCarry.value.set((own.uCarry.value.x + 0.9 * dt) % (BOX[0] * 20), (own.uCarry.value.y - 9.5 * dt) % (BOX[1] * 20), (own.uCarry.value.z + 0.4 * dt) % (BOX[2] * 20));
      own.uFlow.value.set(0.9 - car.vel.x * 0.75, -9.5 - car.vel.y, 0.4 - car.vel.z * 0.75);
      own.uFrom.value.set(eye.x + look.x * 9.5 - BOX[0] / 2, eye.y - 2.6, eye.z + look.z * 9.5 - BOX[2] / 2);
      const now = uniforms.uClock.value;
      owedSplash = Math.min(SPLASH, owedSplash + dt * SPLASH / 0.19);
      while (owedSplash >= 1) { owedSplash--; const far = 2.5 + 15 * rng.next() ** 1.4, a = rng.range(-0.62, 0.62), dx = look.x * Math.cos(a) - look.z * Math.sin(a), dz = look.z * Math.cos(a) + look.x * Math.sin(a), x = eye.x + dx * far, z = eye.z + dz * far; at.setXYZW(slot, x, stage.heightAt(x, z), z, now - rng.range(0, 0.02)); slot = (slot + 1) % SPLASH; }
      at.needsUpdate = true;
      // the nearest banks of mist, far ones first
      if (Math.abs(run.s - bankAt) > 2 || fog.instanceCount === 0) {
        bankAt = run.s; for (const b of banks) b.d = Math.hypot(b.x - eye.x, b.z - eye.z) + ((b.x - eye.x) * look.x + (b.z - eye.z) * look.z < 0 ? 99 : 0);
        const list = banks.filter((b) => b.d < 40).sort((a, b) => a.d - b.d).slice(0, MIST).reverse(); list.forEach((b, i) => { mA.setXYZW(i, b.x, b.y, b.z, b.seed); mB.setXYZW(i, b.w, b.h, b.much * clamp01((40 - b.d) / 10), 0); }); fog.instanceCount = list.length; mA.needsUpdate = mB.needsUpdate = true;
      }
      mist.visible = fog.instanceCount > 0;
      const speed = Math.hypot(car.vel.x, car.vel.z); if (speed < 3 || dt <= 0) return;
      const wild = clamp01(speed / 24); owed += dt * (low ? 40 : 95) * wild;
      const deep = car.wheels.some((q) => q.contact && q.surface === 'mud'); if (deep) owed += dt * (low ? 90 : 240) * wild;
      while (owed >= 1) {
        owed--; const k = rng.int(4), q = car.wheels[k]; if (!q.contact) continue; const out = k % 2 ? 1 : -1;
        // the front wheels push theirs ahead of them, into the beams: that is the wall you drive through
        if (q.surface === 'mud' && k < 2) toss(run, k, out * rng.range(0.8, 4.2) * (0.5 + wild), rng.range(2.4, 5) * (0.45 + 0.7 * wild), rng.range(-5.5, -1.5), rng.range(0.22, 0.5), 1, rng.range(0.5, 0.9), false, 1.05);
        else if (q.surface === 'mud') toss(run, k, out * rng.range(2.2, 5.2) * (0.5 + wild), rng.range(2.6, 5.4) * (0.45 + 0.7 * wild), rng.range(-1.5, 2.5), rng.range(0.22, 0.5), 1.0, rng.range(0.5, 0.95), false);
        else if (rng.chance(q.surface === 'gravel' ? 0.05 : 0.45)) toss(run, k, out * rng.range(0.2, 2), rng.range(1, 3.4), rng.range(1, 4), rng.range(0.05, 0.08), 1, rng.range(0.7, 1.3), true);
        else toss(run, k, out * rng.range(0.1, 1.6), rng.range(0.6, 2.3) * (0.6 + wild), rng.range(1.5, 5) * wild, rng.range(0.12, 0.26), 0.55 * wild + 0.25 * q.slip, rng.range(0.3, 0.6), false);
      }
    },
    reset() { bankAt = 1e9; for (let i = 0; i < MANY; i++) born.setW(i, -99); born.needsUpdate = true; },
    dispose() { scene.remove(group); cloud.dispose(); for (const m of group.children) { /** @type {any} */ (m).geometry.dispose(); /** @type {any} */ (m).material.dispose(); } },
  };
}
