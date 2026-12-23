// Everything that moves out here: the cloud the car drags behind it, which is still there when the next one comes, the dust devils that wait
// for somebody to drive through them, tumbleweed, and the birds that expect all this to end badly.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp, clamp01, lerp, noise2, qrot, smoothstep } from '../../../core/math.js';
import { CAR } from '../../../core/layout.js';
import { getCanopy } from '../../world/canopy.js';
import { Pool, card } from '../../fx/pool.js';
import { bitMaterial, puffMaterial, sharedUniforms } from '../../fx/materials.js';
import { BIT, billows, scraps } from '../../fx/sprites.js';
import { LIGHT, litMaterial, shadeOf } from './light.js';
import { Model } from './plants.js';

const DUST = [0.66, 0.425, 0.25], TAU = Math.PI * 2, TALL = 17;

/** The bottom of the canyon lies in shade, and so does the dust in it. The map that says so for everything in the air knows only trees. */
function shadeSlot(stage, canopy) {
  canopy.ensureSun(); const { data, w, h, minX, minZ } = canopy, cell = (stage.maxX - minX) / w, v = stage.survey;
  for (let s = v.slot0; s < v.slot1; s += 0.35) {
    const i = Math.round(s), deep = v.rock(stage.px[i], stage.pz[i]), c = Math.cos(stage.yaw[i]), q = Math.sin(stage.yaw[i]);
    for (let lat = -6; lat <= 6; lat += 0.35) { const x = Math.round((stage.px[i] + c * lat - minX) / cell), z = Math.round((stage.pz[i] - q * lat - minZ) / cell), k = (z * w + x) * 2; if (x < 0 || z < 0 || x >= w || z >= h) continue; data[k] = Math.min(data[k], 255 * lerp(1, 0.16, deep)); data[k + 1] = Math.min(data[k + 1], 255 * lerp(1, 0.55, deep)); }
  }
  canopy.texture.needsUpdate = true;
}

/** A column of dust that turns: cards on a spiral, all of it worked out by the graphics card. */
function createDevil(count, shared, billow) {
  const g = new THREE.InstancedBufferGeometry(), sq = card(), seat = new Float32Array(count * 4), rng = new Rng(313); for (let i = 0; i < count; i++) { seat[i * 4] = (i + rng.next()) / count; for (let k = 1; k < 4; k++) seat[i * 4 + k] = rng.next(); }
  g.setAttribute('position', sq.attributes.position); g.setIndex(sq.index); g.setAttribute('aSeat', new THREE.InstancedBufferAttribute(seat, 4)); g.instanceCount = count;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...shared, map: { value: billow }, uTime: { value: 0 }, uFoot: { value: new THREE.Vector3() }, uMuch: { value: 1 }, uDust: { value: new THREE.Vector3(...DUST) } },
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 aSeat; uniform float uTime; uniform vec3 uFoot; uniform float uMuch; uniform mat4 uCarInv; varying vec2 vUv; varying vec3 vSide; varying float vA; varying float vFar;
      void main() {
        // everything climbs, and what has got to the top starts again at the bottom
        float t = fract(aSeat.x + uTime * (0.10 + 0.05 * aSeat.y)), y = t * t * ${TALL.toFixed(1)}, turn = aSeat.z * 6.2832 + uTime * mix(7.5, 2.6, t) , r = 0.35 + 1.9 * pow(t, 0.8) + 1.6 * smoothstep(0.14, 0.0, t) + 0.5 * aSeat.w;
        vec3 bend = vec3(sin(t * 4.0 + uTime * 0.7), 0.0, cos(t * 3.3 + uTime * 0.6)) * 1.5 * t, p = uFoot + bend + vec3(cos(turn) * r, y + 0.15, sin(turn) * r);
        float size = (0.55 + 1.75 * t + 0.9 * smoothstep(0.12, 0.0, t)) * (0.75 + 0.6 * aSeat.y);
        vec3 q = abs((uCarInv * vec4(p, 1.0)).xyz - vec3(0.0, 0.82, 0.32)) - vec3(0.8, 0.6, 1.12); float away = length(max(q, 0.0));      // never inside the car
        vec4 mv = viewMatrix * vec4(p, 1.0); vA = uMuch * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.55, 1.0, t)) * smoothstep(0.1, 0.5 * size + 0.3, away) * smoothstep(0.4, 2.0, -mv.z) * 0.62;
        if (vA < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float a = turn * 0.6 + aSeat.w * 6.0, c = cos(a), s = sin(a); mv.xy += mat2(c, s, -s, c) * position.xy * size; vFar = -mv.z; vSide = vec3(cos(turn), 0.35, sin(turn));
        float cell = floor(aSeat.w * 3.99); vUv = (position.xy * 0.48 + 0.5 + vec2(mod(cell, 2.0), floor(cell / 2.0))) * 0.5; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec3 uSunColor; uniform vec3 uAir; uniform vec3 uSun; uniform vec3 uDust; uniform vec3 fogColor; uniform float fogDensity; varying vec2 vUv; varying vec3 vSide; varying float vA; varying float vFar;
      void main() {
        float a = texture2D(map, vUv).r * vA; if (a < 0.004) discard;
        float lit = dot(normalize(vSide), uSun) * 0.5 + 0.5; gl_FragColor = vec4(uDust * (uSunColor * lit * lit * 1.1 + uAir * 0.9), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(mix(gl_FragColor.rgb, linearToOutputTexel(vec4(fogColor, 1.0)).rgb, 1.0 - exp(-fogDensity * fogDensity * vFar * vFar)) * a, a);
      }`,
  }));
  m.name = 'dust devil'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 12; m.visible = false; return m;
}

/** @param {import('../../../types').RenderCtx} ctx @param {any} twigs */
export function createDust(ctx, twigs) {
  const { stage, scene, quality } = ctx, rng = new Rng(8181), rich = { low: 0.4, medium: 0.8, high: 1 }[quality.level], canopy = getCanopy(stage), shared = sharedUniforms(canopy), r = (a, b) => rng.range(a, b);
  shadeSlot(stage, canopy); shared.uAir.value.setRGB(0.95, 0.78, 0.62);
  const billow = billows(), scrap = scraps(), square = card(), group = new THREE.Group(); group.name = 'desert air';
  const clouds = new Pool({ low: 130, medium: 380, high: 560 }[quality.level], square, puffMaterial(shared, billow)), lumps = new Pool({ low: 120, medium: 300, high: 500 }[quality.level], square, bitMaterial(shared, scrap));
  clouds.mesh.renderOrder = 11; clouds.mesh.name = 'plume'; lumps.mesh.name = 'lumps';
  const devil = createDevil({ low: 46, medium: 110, high: 170 }[quality.level], shared, billow), whirl = /** @type {any} */ (devil.material).uniforms;

  // tumbleweed: three discs of twigs through each other, and one more for the shape of it from above
  const ball = new Model(); for (const [ax, ay, az, bx, by, bz] of [[1, 0, 0, 0, 1, 0], [0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, 1], [0.7, 0, 0.7, 0, 1, 0]]) { const U = new THREE.Vector3(ax, ay, az), W = new THREE.Vector3(bx, by, bz); ball.card(W.clone().multiplyScalar(-1), W.clone().multiplyScalar(2), U.clone().multiplyScalar(2), 3, [0.36, 0.25, 0.115], 0); }
  const weedMaterial = litMaterial(shadeOf(scene), {
    side: THREE.DoubleSide, uniforms: { uMap: { value: twigs } }, vertexHead: 'attribute vec4 aDye; varying vec2 vUv; varying vec3 vN; varying vec3 vTint;',
    vertex: 'mat4 m = instanceMatrix; worldPos = (m * vec4(position, 1.0)).xyz; worldNormal = normalize(mat3(m) * position + vec3(0.0, 0.5, 0.0)); vN = worldNormal; vUv = uv; vTint = aDye.rgb;',
    fragmentHead: `uniform sampler2D uMap; varying vec2 vUv; varying vec3 vN; varying vec3 vTint;\n${LIGHT}`, fragment: 'vec4 t = texture2D(uMap, vUv); if (t.a < 0.35) discard; gl_FragColor = vec4(lit(t.rgb * vTint * 1.4, normalize(vN), vec2(1.0), 1.0), 1.0);',
  });
  const wg = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(ball.geometry().attributes)) wg.setAttribute(k, a); wg.setIndex(ball.i);
  const WEEDS = 5, weeds = new THREE.InstancedMesh(wg, weedMaterial, WEEDS); weeds.frustumCulled = false; weeds.name = 'tumbleweed'; weeds.count = 0; weeds.renderOrder = 8;
  /** where one starts to roll as you come near: [s, from which side, m/s, size] */
  const rolls = []; { const q = new Rng(99), v = stage.survey; for (let s = 130; s < stage.finishS; s += q.range(150, 290)) if (s < v.slot0 - 40 || s > v.slot1 + 60) for (let k = q.int(2); k >= 0; k--) rolls.push([s + k * 7, q.chance(0.6) ? -1 : 1, q.range(3.2, 5.5), q.range(0.26, 0.48)]); }
  let rolling = [], nextRoll = 0;

  // vultures: a body, two wings that hardly ever move
  const bird = new THREE.BufferGeometry(); bird.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.55, 0.16, 0, 0.1, -0.16, 0, 0.1, 0, 0, 0.75, 0.75, 0.10, -0.16, 0.78, 0.10, 0.34, -0.75, 0.10, -0.16, -0.78, 0.10, 0.34, 1.65, 0.34, 0.02, 1.55, 0.34, 0.42, -1.65, 0.34, 0.02, -1.55, 0.34, 0.42, 0.24, 0, 0.72, -0.24, 0, 0.72], 3));
  bird.setIndex([0, 1, 2, 2, 1, 3, 0, 4, 1, 4, 5, 1, 4, 8, 5, 8, 9, 5, 0, 2, 6, 6, 2, 7, 6, 7, 10, 10, 7, 11, 1, 12, 3, 2, 3, 13]);
  const birds = new THREE.InstancedMesh(bird, new THREE.MeshBasicMaterial({ color: 0x1d1512, side: THREE.DoubleSide }), 7); birds.frustumCulled = false; birds.name = 'vultures'; birds.renderOrder = 6;
  const nest = new THREE.Vector3(stage.px[60], stage.py[60] + 70, stage.pz[60]), want = nest.clone();

  group.add(lumps.mesh, clouds.mesh, devil, weeds, birds); scene.add(group);
  let now = 1, owed = 0, deep = false, dance = 0;
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3(), o = new THREE.Object3D(), at = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 };
  const cloud = (x, y, z, vx, vy, vz, life, from, to, strength, ground, gravity = -0.05, drag = 1.2) => { const k = r(0.92, 1.08); clouds.add(now, x, y, z, vx, vy, vz, life, from, to, 0, rng.next(), DUST[0] * k, DUST[1] * k, DUST[2] * k, strength, ground, gravity, drag); };
  const clod = (x, y, z, vx, vy, vz, size) => { const g = 9.81, here = stage.heightAt(x, z), hit = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, y - here)))) / g, stay = r(0.5, 2), k = r(0.8, 1.1); lumps.add(now, x, y, z, vx, vy, vz, hit + stay, size, size, BIT.clod, rng.next(), 0.62 * k, 0.40 * k, 0.24 * k, 0, stage.heightAt(x + vx * hit * 0.8, z + vz * hit * 0.8) + size * 0.4, g, 0.25, stay); };
  const _w = { x: 0, y: 0, z: 0 }, world = (car, x, y, z) => { _w.x = x; _w.y = y; _w.z = z; qrot(_w, car.quat, _w); _w.x += car.pos.x; _w.y += car.pos.y; _w.z += car.pos.z; return _w; };

  /** What hangs behind the car: a bit of it for a moment, most of it for as long as you care to look in the mirror */
  function plume(dt, run) {
    const { car } = run, v = car.vel, speed = Math.hypot(v.x, v.z), sliding = clamp01(Math.abs(car.slipAngle) * 2.2 + Math.max(...car.wheels.map((w) => w.slip)) * 0.4); if (car.airborne) return;
    owed += dt * rich * (smoothstep(4, 24, speed) * 32 + sliding * smoothstep(3, 12, speed) * 24 + (deep ? 22 : 0) * clamp01(speed / 12));
    for (; owed >= 1; owed--) {
      const back = rng.next() * dt, side = r(-0.95, 0.95), p = world(car, side, 0.15, r(1.6, 2.2)), k = r(0.1, 0.42), big = 0.85 + 0.6 * sliding + 0.4 * clamp01(speed / 30), gy = stage.heightAt(p.x, p.z);
      cloud(p.x - v.x * back, gy + r(0.15, 0.5), p.z - v.z * back, v.x * k + r(-1.6, 1.6), r(0.9, 3.4) * big, v.z * k + r(-1.6, 1.6), r(6, 14), r(0.4, 0.75), r(3.0, 6.2) * big, r(0.38, 0.68) * (0.7 + 0.4 * big), gy);
    }
  }
  /** Into the deep sand, or down out of the sky onto the road */
  function burst(run, k) {
    const { car } = run, v = car.vel, c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    for (let i = 0; i < Math.round(34 * k * rich); i++) { const p = world(car, r(-1.2, 1.2), r(0.05, 0.4), r(-2.2, 1.8)), side = r(-1, 1), ahead = r(0.2, 0.85); cloud(p.x, p.y, p.z, v.x * ahead + c * side * 5, r(1.0, 4.2) * (0.6 + 0.5 * k), v.z * ahead - s * side * 5, r(1.4, 5.5), r(0.3, 0.6), r(1.5, 3.4), r(0.4, 0.8), stage.heightAt(p.x, p.z), r(0.2, 1.6), 1.5); }
    for (let i = 0; i < Math.round(46 * k * rich); i++) { const p = world(car, r(-1.1, 1.1), 0.2, r(-2.2, 1.4)); clod(p.x, p.y, p.z, v.x * r(0.5, 1.1) + r(-4, 4), r(1.2, 5), v.z * r(0.5, 1.1) + r(-4, 4), r(0.012, 0.05)); }
  }
  /** The next one waits beside the road, and steps out when the car is nearly there */
  function devils(dt, run) {
    const { drops } = stage; let d = null; for (const q of drops) if (q.s > run.s - 70) { d = q; break; }
    devil.visible = !!d && d.s - run.s < 420; if (!devil.visible || !d) return;
    const togo = d.s - run.s, side = Math.round(d.s) % 2 ? 1 : -1; stage.at(d.s + 2, at); dance += dt;
    const lat = side * (togo > 0 ? 30 * smoothstep(4, 95, togo) + 14 * smoothstep(90, 380, togo) : -26 * smoothstep(0, 70, -togo)) + 1.6 * Math.sin(dance * 0.9) * smoothstep(6, 60, Math.abs(togo)), along = 5 * Math.sin(dance * 0.53) * smoothstep(10, 80, Math.abs(togo));
    const x = at.x + Math.cos(at.yaw) * lat - Math.sin(at.yaw) * along, z = at.z - Math.sin(at.yaw) * lat - Math.cos(at.yaw) * along; whirl.uFoot.value.set(x, stage.heightAt(x, z), z); whirl.uTime.value = dance; whirl.uMuch.value = (0.55 + 0.45 * clamp01(d.amount)) * (togo > 0 ? smoothstep(420, 330, togo) : smoothstep(-70, -35, togo));
  }
  function roll(dt, run) {
    while (nextRoll < rolls.length && rolls[nextRoll][0] < run.s - 20) nextRoll++;
    // the wind comes up when there is somebody to see it
    if (nextRoll < rolls.length && run.s > rolls[nextRoll][0] - 40 - run.car.speed * 1.9 && rolling.length < WEEDS) { const [s, side, fast, size] = rolls[nextRoll++], i = Math.round(s), lat = -side * 13; rolling.push({ x: stage.px[i] + Math.cos(stage.yaw[i]) * lat, z: stage.pz[i] - Math.sin(stage.yaw[i]) * lat, vx: Math.cos(stage.yaw[i]) * side * fast, vz: -Math.sin(stage.yaw[i]) * side * fast, size, t: 0, up: 0, vy: 0, turn: 0, s }); }
    weeds.count = 0;
    for (const w of rolling) {
      const gust = 1 + 0.5 * Math.sin(w.t * 1.7 + w.s), dx = w.vx * gust * dt, dz = w.vz * gust * dt; w.t += dt; w.x += dx; w.z += dz; w.up += w.vy * dt; w.vy -= 6 * dt; if (w.up < 0) { w.up = 0; w.vy = 0.6 + 1.6 * Math.abs(noise2(w.t * 1.3, w.s, 5)); }
      const far = Math.hypot(w.x - run.car.pos.x, w.z - run.car.pos.z); if (far < 1.5) { w.vx += run.car.vel.x * 0.09; w.vz += run.car.vel.z * 0.09; w.vy = 3.5; }        // it does not hurt either of you
      w.turn += Math.hypot(dx, dz) / w.size; axis.set(w.vz, 0, -w.vx).normalize(); o.position.set(w.x, stage.heightAt(w.x, w.z) + w.size * 0.9 + w.up, w.z); o.quaternion.setFromAxisAngle(axis, w.turn); o.scale.setScalar(w.size * smoothstep(0, 1.2, w.t)); o.updateMatrix(); weeds.setMatrixAt(weeds.count++, o.matrix);
    }
    rolling = rolling.filter((w) => w.t < 24 && Math.hypot(w.x - run.car.pos.x, w.z - run.car.pos.z) < 170); weeds.instanceMatrix.needsUpdate = true; weeds.visible = weeds.count > 0;
  }
  function circle(dt, run, time) {
    // over whatever lies ahead. They are in no hurry
    const i = clamp(Math.round(run.s + 150), 0, stage.n - 1); want.set(stage.px[i] + 40, stage.py[i] + 62, stage.pz[i] - 20); nest.lerp(want, 1 - Math.exp(-dt * 0.12));
    for (let k = 0; k < birds.count; k++) {
      const a = time * (0.16 + 0.02 * (k % 3)) + k * 2.4, wide = 26 + 9 * (k % 4), flap = Math.max(0, Math.sin(time * 0.31 + k * 1.9) - 0.86) * 7 * Math.sin(time * 9 + k); o.position.set(nest.x + Math.cos(a) * wide, nest.y + 5 * k - 12 + 3 * Math.sin(time * 0.2 + k), nest.z + Math.sin(a) * wide); o.rotation.set(0, -a + Math.PI, 0.32, 'YXZ'); o.scale.set(1.05, 1 + flap * 1.8, 1.05); o.updateMatrix(); birds.setMatrixAt(k, o.matrix);
    }
    birds.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    update(dt, run, view) {
      const { car } = run; now += dt; if (now > 5000) { now = 1; clouds.clear(); lumps.clear(); }
      shared.uNow.value = now; p3.set(car.pos.x, car.pos.y, car.pos.z); q4.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w); shared.uCarInv.value.copy(m4.compose(p3, q4, one)).invert();
      const step = Math.min(dt, 0.1);
      if (dt > 0 && run.phase !== 'ready' && run.phase !== 'countdown') {
        const in_ = car.wheels[0].surface === 'mud' || car.wheels[1].surface === 'mud', speed = Math.hypot(car.vel.x, car.vel.z); if (in_ && !deep && speed > 4) burst(run, clamp01(speed / 20)); deep = in_; plume(step, run);
      }
      devils(step, run); roll(step, run); circle(step, run, now); clouds.flush(now); lumps.flush(now);
    },
    onEvents(events, run) { for (const e of events) { if (e.type === 'land') burst(run, 0.3 + 0.9 * clamp01(e.speed / 9)); else if (e.type === 'impact' && e.speed > 1.5) burst(run, clamp01(e.speed / 14)); } },
    reset() { clouds.clear(); lumps.clear(); rolling = []; nextRoll = 0; owed = 0; deep = false; },
    dispose() { scene.remove(group); clouds.dispose(); lumps.dispose(); devil.geometry.dispose(); /** @type {any} */ (devil.material).dispose(); weeds.geometry.dispose(); weeds.dispose(); weedMaterial.dispose(); birds.geometry.dispose(); /** @type {any} */ (birds.material).dispose(); birds.dispose(); billow.dispose(); scrap.dispose(); canopy.texture.dispose(); },
  };
}
