// Snow in the air: the cloud the car drags along and leaves hanging in the sun, what flies when it goes through a drift or
// leans on a bank, what comes down from a tree, and the glitter of a cold morning. Stones and small stuff are the ordinary fx.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, qrot, smoothstep } from '../../../core/math.js';
import { CAR } from '../../../core/layout.js';
import { within } from '../../../core/places/land.js';
import { bankHeight } from '../../../core/places/snow.js';
import { getCanopy } from '../../world/canopy.js';
import { Pool, card } from '../../fx/pool.js';
import { bitMaterial, puffMaterial, sharedUniforms } from '../../fx/materials.js';
import { BIT, billows, scraps } from '../../fx/sprites.js';
import { SLIDE, stuckFor } from './buried.js';

/** Bluer than snow is: under this sun that comes out as warm white, and in the shade as blue */
const WHITE = [0.66, 0.82, 1.06];

/** Diamond dust: a box of specks that travels with the eye. Each one flashes when it happens to be turned the right way. */
function createGlitter(count, shared) {
  const g = new THREE.InstancedBufferGeometry(), sq = card(), seat = new Float32Array(count * 4), rng = new Rng(661);
  for (let i = 0; i < seat.length; i++) seat[i] = rng.next();
  g.setAttribute('position', sq.attributes.position); g.setIndex(sq.index); g.setAttribute('aSeat', new THREE.InstancedBufferAttribute(seat, 4)); g.instanceCount = count;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...shared, uTime: { value: 0 }, uFloor: { value: 0 }, uMuch: { value: 0.5 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: /* glsl */ `
      attribute vec4 aSeat; uniform float uTime; uniform float uFloor; uniform float uMuch; uniform vec3 uSun; uniform sampler2D tCanopy; uniform vec4 uCanopy; uniform mat4 uCarInv; varying vec2 vUv; varying vec4 vGlow;
      void main() {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (aSeat.w > uMuch) return;
        const vec3 box = vec3(26.0, 7.0, 26.0); vec3 drift = vec3(0.55, -0.16, 0.32) * uTime + vec3(sin(uTime * 0.7 + aSeat.x * 60.0), sin(uTime * 0.5 + aSeat.y * 70.0), cos(uTime * 0.6 + aSeat.z * 90.0)) * 0.3, centre = vec3(cameraPosition.x, uFloor + 3.0, cameraPosition.z);
        vec3 p = centre + (fract(aSeat.xyz + (drift - centre) / box) - 0.5) * box; float d = distance(p, cameraPosition), up = max(0.0, p.y - uFloor) / uSun.y;
        float lit = textureLod(tCanopy, (p.xz - uSun.xz * up) * uCanopy.xy + uCanopy.zw, 0.0).r;
        vec3 q = abs((uCarInv * vec4(p, 1.0)).xyz - vec3(0.0, 0.8, 0.3)) - vec3(0.9, 0.7, 1.35); if (max(q.x, max(q.y, q.z)) < 0.0) return;      // none inside the car
        float toward = max(0.0, dot(normalize(p - cameraPosition), uSun)), turnRate = 2.0 + 5.0 * aSeat.z, flash = pow(max(0.0, sin(uTime * turnRate + aSeat.x * 80.0)), 14.0);
        float glow = smoothstep(0.3, 0.8, lit) * (0.10 + 0.55 * pow(toward, 4.0) + flash * (0.5 + 1.6 * toward)) + 0.03; glow *= smoothstep(1.2, 2.4, d) * smoothstep(13.0, 8.0, d); if (glow < 0.02) return;
        vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += position.xy * (0.0035 + 0.0045 * aSeat.y) * (1.0 + 0.9 * flash); vUv = position.xy; vGlow = vec4(mix(vec3(0.55, 0.72, 1.0), vec3(1.0, 0.86, 0.62), clamp(lit, 0.0, 1.0)), glow); gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec2 vUv; varying vec4 vGlow; void main() { float a = max(0.0, 1.0 - dot(vUv, vUv)); gl_FragColor = vec4(vGlow.rgb * a * vGlow.a, 1.0); }',
  }));
  m.name = 'glitter'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 7; m.visible = count > 0;
  return m;
}

/** @param {import('../../../types').RenderCtx} ctx @returns {import('../../../types').RenderModule} */
export function createPowder(ctx) {
  const { stage, scene, quality } = ctx, rng = new Rng(8080), rich = { low: 0.4, medium: 0.8, high: 1 }[quality.level], canopy = getCanopy(stage), shared = sharedUniforms(canopy);
  shared.uAir.value.setRGB(0.40, 0.52, 0.72);
  const billow = billows(), scrap = scraps(), square = card(), group = new THREE.Group(); group.name = 'powder';
  const clouds = new Pool({ low: 110, medium: 260, high: 400 }[quality.level], square, puffMaterial(shared, billow)), lumps = new Pool({ low: 160, medium: 420, high: 700 }[quality.level], square, bitMaterial(shared, scrap));
  clouds.mesh.renderOrder = 11; clouds.mesh.name = 'clouds'; lumps.mesh.name = 'lumps';
  const glitter = createGlitter({ low: 0, medium: 900, high: 1600 }[quality.level], shared), glow = /** @type {any} */ (glitter.material).uniforms;
  group.add(lumps.mesh, clouds.mesh, glitter); scene.add(group);

  let now = 1, owed = 0, scrape = 0, next = 0, deep = false, fountain = 0, slid = false;
  /** snow still on its way down: from a tree that has been hit, or a branch that has had enough */
  let falls = [];
  const r = (a, b) => rng.range(a, b), eye = new THREE.Vector3(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const cloud = (x, y, z, vx, vy, vz, life, from, to, strength, ground, gravity = -0.06, drag = 1.3) => { const k = r(0.92, 1.08); clouds.add(now, x, y, z, vx, vy, vz, life, from, to, 0, rng.next(), WHITE[0] * k, WHITE[1] * k, WHITE[2] * k, strength, ground, gravity, drag); };
  const at = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  /** Where something that falls comes to lie. On the bank that is higher than what a wheel finds there: see bankAt() in core/places/snow.js */
  const snowAt = (x, z) => { const y = stage.heightAt(x, z); stage.locate(x, z, null, at); const i = Math.round(at.s / stage.ds), side = at.lat > 0 ? 1 : 0; return at.edge > 0.6 && at.edge < 2.4 && stage.walls && stage.walls.at[side][i] < 9 ? Math.max(y, stage.py[i] + bankHeight(at.s, side ? 1 : -1)) : y; };
  const clod = (x, y, z, vx, vy, vz, size, stay = r(0.6, 2.4)) => {
    const g = 9.81, here = snowAt(x, z), hit = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, y - here)))) / g, ground = snowAt(x + vx * hit * 0.8, z + vz * hit * 0.8) + size * 0.4, k = r(0.85, 1.05);
    lumps.add(now, x, y, z, vx, vy, vz, hit + stay, size, size, BIT.clod, rng.next(), 0.66 * k, 0.80 * k, 1.0 * k, 0, ground, g, 0.25, stay);
  };
  const _w = { x: 0, y: 0, z: 0 }, world = (car, x, y, z) => { _w.x = x; _w.y = y; _w.z = z; qrot(_w, car.quat, _w); _w.x += car.pos.x; _w.y += car.pos.y; _w.z += car.pos.z; return _w; };

  /** What hangs behind the car */
  function wake(dt, run) {
    const { car } = run, v = car.vel, speed = Math.hypot(v.x, v.z), sliding = clamp01(Math.abs(car.slipAngle) * 2.2 + Math.max(...car.wheels.map((w) => w.slip)) * 0.5), off = clamp01(run.offRoad / 1.5), lake = within(stage.parts.lake, run.s, 20);
    if (car.airborne) return;
    owed += dt * rich * (smoothstep(5, 24, speed) * 34 + sliding * smoothstep(3, 12, speed) * 30 + off * smoothstep(2, 10, speed) * 30) * (1 - 0.6 * lake * (1 - off));
    for (; owed >= 1; owed--) {
      const back = rng.next() * dt, side = r(-0.95, 0.95), p = world(car, side, 0.15, r(1.5, 2.1)), k = r(0.25, 0.62), big = 0.8 + 0.8 * sliding + 0.7 * off, gy = stage.heightAt(p.x, p.z);
      cloud(p.x - v.x * back, gy + r(0.1, 0.35), p.z - v.z * back, v.x * k + r(-1.2, 1.2), r(0.5, 1.7) * (0.7 + 0.6 * big), v.z * k + r(-1.2, 1.2), r(3.2, 6.8), r(0.3, 0.6), r(2.1, 3.9) * big, r(0.36, 0.64) * (0.6 + 0.5 * big), gy);
    }
  }
  /** Through a drift: for a moment there is nothing else */
  function explode(run, k) {
    const { car } = run, v = car.vel;
    for (let i = 0; i < Math.round(46 * k * rich); i++) {
      const p = world(car, r(-1.3, 1.3), r(0.1, 0.5), -r(1.2, 2.5)), side = r(-1, 1), c = Math.cos(car.yaw), s = Math.sin(car.yaw), ahead = r(0.35, 1.0);
      cloud(p.x, p.y, p.z, v.x * ahead + c * side * 5, r(1.4, 5.2) * (0.6 + 0.5 * k), v.z * ahead - s * side * 5, r(0.9, 3.8), r(0.25, 0.55), r(1.3, 3.0), r(0.45, 0.9), stage.heightAt(p.x, p.z), r(0.3, 2.2), 1.5);
    }
    for (let i = 0; i < Math.round(60 * k * rich); i++) { const p = world(car, r(-1.1, 1.1), 0.25, -r(1.4, 2.2)); clod(p.x, p.y, p.z, v.x * r(0.6, 1.15) + r(-4, 4), r(1.5, 5.5), v.z * r(0.6, 1.15) + r(-4, 4), r(0.012, 0.06)); }
  }
  /** Out of the bank: dir points at it, in the car's own axes */
  function burst(run, dir, k) {
    const { car } = run, v = car.vel, l = Math.max(Math.abs(dir.x) / (CAR.width / 2), Math.abs(dir.z) / (CAR.length / 2)) || 1, p = { ...world(car, dir.x / l, 0.35, dir.z / l) }, n = { x: dir.x, y: 0, z: dir.z }; qrot(n, car.quat, n);
    const gy = stage.heightAt(car.pos.x, car.pos.z);
    for (let i = 0; i < Math.round((8 + 30 * k) * rich); i++) cloud(p.x + r(-0.5, 0.5), p.y + r(-0.1, 0.6), p.z + r(-0.5, 0.5), v.x * r(0.2, 0.7) - n.x * r(-1, 2.4), r(0.8, 4.2) * (0.5 + 0.7 * k), v.z * r(0.2, 0.7) - n.z * r(-1, 2.4), r(1.4, 4.0), r(0.2, 0.45), r(1.0, 2.5), r(0.35, 0.8) * (0.5 + 0.5 * k), gy, 0.5, 1.4);
    for (let i = 0; i < Math.round((12 + 60 * k) * rich); i++) clod(p.x + r(-0.5, 0.5), p.y + r(0, 0.6), p.z + r(-0.5, 0.5), v.x * r(0.3, 0.9) - n.x * r(0, 4), r(0.8, 4.6), v.z * r(0.3, 0.9) - n.z * r(0, 4), 0.012 + 0.05 * rng.next() ** 2, r(2, 7));
  }
  /** Nose first into the bank, and no way out: everything goes up at once, a good deal of it stays in the air, and then the rest of the bank comes down as well */
  function snowIn(dt, run) {
    const t = stuckFor(run), { car } = run, c = Math.cos(car.yaw), s = Math.sin(car.yaw);
    if (t < 0) return;
    /** beside and in front of the nose, seen from the car */
    const about = (x, y, z) => world(car, x, y, z), gy = stage.py[Math.round(run.s / stage.ds)] + 0.3;
    for (fountain += dt * rich * 260 * smoothstep(0.55, 0.05, t); fountain >= 1; fountain--) {
      const side = r(-1, 1), p = about(side * 1.1, r(0.3, 1.0), -r(0.7, 2.4)), out = side * r(0.5, 5.5), ahead = r(-2.6, 3.2), slow = rng.chance(0.3);
      // most of it is thrown, some just hangs there for as long as anybody is looking
      cloud(p.x, p.y, p.z, c * out - s * ahead, r(1.8, 7.0), -s * out - c * ahead, slow ? r(4.5, 8) : r(1.4, 3.4), r(0.3, 0.7), r(1.6, slow ? 4.2 : 3.2), slow ? r(0.35, 0.6) : r(0.5, 0.95), gy, slow ? 0.05 : r(0.6, 2.6), slow ? 1.9 : 1.2);
      if (rng.chance(0.75)) { const q = about(side * 1.2, r(0.5, 1.1), -r(1.0, 2.5)); clod(q.x, q.y, q.z, c * out * 1.2 - s * ahead, r(1.5, 6.5), -s * out * 1.2 - c * ahead, 0.012 + 0.05 * rng.next() ** 2, r(5, 12)); }
    }
    if (t > SLIDE - 0.1 && !slid) {
      slid = true;
      for (let i = 0; i < Math.round(34 * rich); i++) { const p = about(r(-1.5, 1.5), r(1.1, 1.8), r(-2.3, 0.4)); cloud(p.x, p.y, p.z, r(-0.7, 0.7), r(-0.6, 0.5), r(-0.7, 0.7), r(1.6, 4.2), r(0.25, 0.5), r(1.0, 2.1), r(0.35, 0.7), gy, r(0.3, 1.4), 1.6); }
      for (let i = 0; i < Math.round(46 * rich); i++) { const p = about(r(-1.7, 1.7), r(1.2, 2.0), r(-2.4, 0.5)); clod(p.x, p.y, p.z, r(-0.8, 0.8), r(-0.5, 0.6), r(-0.8, 0.8), 0.015 + 0.05 * rng.next() ** 1.8, r(6, 14)); }
    }
  }
  function fall(dt) {
    for (const f of falls) {
      f.wait -= dt; if (f.wait > 0) continue;
      f.age += dt; f.owed += dt * f.rate * rich;
      for (; f.owed >= 1; f.owed--) {
        const a = rng.next() * 6.283, d = Math.sqrt(rng.next()) * f.wide, x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d, y = f.y + r(0.35, 1) * f.high;
        if (rng.chance(0.55)) cloud(x, y, z, r(-0.5, 0.5), r(-2.5, 0), r(-0.5, 0.5), r(1.2, 3.4), r(0.3, 0.6), r(1.2, 2.6), r(0.3, 0.75), f.y, r(1.2, 5), 0.9); else clod(x, y, z, r(-0.6, 0.6), r(-1, 0), r(-0.6, 0.6), 0.02 + 0.06 * rng.next() ** 2, r(3, 9));
      }
    }
    falls = falls.filter((f) => f.age < f.long);
  }

  return {
    update(dt, run, view, camera) {
      const { car } = run; now += dt; canopy.ensureSun();
      if (now > 5000) { now = 1; clouds.clear(); lumps.clear(); }
      shared.uNow.value = now; p3.set(car.pos.x, car.pos.y, car.pos.z); q4.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w); shared.uCarInv.value.copy(m4.compose(p3, q4, one)).invert();
      if (dt > 0 && run.phase !== 'ready' && run.phase !== 'countdown') {
        const step = Math.min(dt, 0.1), v = car.vel, speed = Math.hypot(v.x, v.z), in_ = car.wheels[0].surface === 'mud' || car.wheels[1].surface === 'mud';
        wake(step, run); fall(step); snowIn(step, run);
        if (in_ && !deep && speed > 4) explode(run, clamp01(speed / 20)); else if (in_) owed += step * 30 * rich * clamp01(speed / 15);
        deep = in_;
        // a flank along the bank planes it off
        const i = Math.round(run.s / stage.ds), side = run.lat > 0 ? 1 : 0, gap = stage.walls.at[side][i] + stage.width[i] / 2 - Math.abs(run.lat) - CAR.width / 2;
        if (gap < 0.12 && speed > 5) for (scrape += step * rich * speed * 2.2; scrape >= 1; scrape--) {
          const p = world(car, (side ? 1 : -1) * CAR.width / 2, r(0.2, 0.7), r(-1.5, 1.7)), gy = stage.py[i];
          if (rng.chance(0.4)) cloud(p.x, p.y, p.z, v.x * r(0.3, 0.75) + r(-1, 1), r(0.6, 2.8), v.z * r(0.3, 0.75) + r(-1, 1), r(1.2, 3), 0.25, r(0.8, 1.7), r(0.3, 0.6), gy, 0.4); else clod(p.x, p.y, p.z, v.x * r(0.5, 0.95) + r(-1.5, 1.5), r(0.4, 3), v.z * r(0.5, 0.95) + r(-1.5, 1.5), r(0.01, 0.055));
        }
        // a branch over the road lets go just before we get there
        const { drops } = stage; while (next < drops.length && drops[next].s < run.s - 5) next++;
        if (next < drops.length && run.s > drops[next].s - 6 - speed * 0.9) { const k = Math.round(drops[next].s / stage.ds); falls.push({ x: stage.px[k], z: stage.pz[k], y: stage.py[k], high: 7, wide: 1.9, wait: 0, age: 0, long: 0.7, rate: 90, owed: 0 }); next++; }
      }
      clouds.flush(now); lumps.flush(now);
      if (camera) { eye.setFromMatrixPosition(camera.matrixWorld); glow.uTime.value = now % 3600; glow.uFloor.value = stage.heightAt(eye.x, eye.z); glow.uMuch.value = 0.42 + 0.58 * within(stage.parts.lake, run.s, 40); }
    },
    onEvents(events, run) {
      for (const e of events) {
        if (e.type === 'impact' && e.speed > 0.8) {
          burst(run, e.dir, clamp01(e.speed / (e.what === 'ground' ? 5 : 12)));
          if (e.what === 'tree') { const { pos, yaw } = run.car, c = Math.cos(yaw), s = Math.sin(yaw), x = pos.x + (e.dir.x * c + e.dir.z * s) * 2.2, z = pos.z + (-e.dir.x * s + e.dir.z * c) * 2.2, k = clamp01(e.speed / 11); falls.push({ x, z, y: stage.heightAt(x, z), high: 11, wide: 2.3, wait: 0.12, age: 0, long: 0.5 + 1.9 * k, rate: 50 + 110 * k, owed: 0 }); }
        } else if (e.type === 'land') explode(run, 0.25 + 0.4 * clamp01(e.speed / 6));
      }
    },
    reset() { clouds.clear(); lumps.clear(); falls = []; next = 0; owed = scrape = fountain = 0; deep = slid = false; },
    dispose() { scene.remove(group); clouds.dispose(); lumps.dispose(); glitter.geometry.dispose(); /** @type {any} */ (glitter.material).dispose(); billow.dispose(); scrap.dispose(); },
  };
}
