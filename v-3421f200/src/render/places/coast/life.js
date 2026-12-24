// Everything that moves by itself: gulls, boats, sails, the ferry. And what the car does to this place and this place to the car:
// tyre smoke, pebbles over the edge, waves over the harbour wall, and one very large splash.
import * as THREE from '../../../../vendor/three.module.js';
import { CAR } from '../../../core/layout.js';
import { Rng, clamp, clamp01, qrot, smoothstep } from '../../../core/math.js';
import { Pool, card } from '../../fx/pool.js';
import { bitMaterial, puffMaterial, sharedUniforms } from '../../fx/materials.js';
import { BIT, billows, scraps } from '../../fx/sprites.js';
import { getCanopy } from '../../world/canopy.js';
import { Build, SKIN, dye, skinUv } from './build.js';
import { solidMaterial } from './lit.js';

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ gulls
/** 1.3 m from tip to tip, flying along -z. The sway column says how far out on the wing a point is, and which side: 0 = body */
function gullShape() {
  const b = new Build(), white = dye(0xffffff), grey = dye(0xdfe5e8), tip = dye(0x1d1f22), beak = dye(0xf0a81e);
  b.at(0, 0, 0, 0, () => b.at(0, 0, 0.3, 0, () => b.turned([[0, 0.0, white], [0.06, 0.05, white, 0.03], [0.2, 0.075, white, 0.065], [0.38, 0.08, white, 0.075], [0.52, 0.05, white, 0.05], [0.6, 0.045, white, 0.047], [0.65, 0.02, beak, 0.02], [0.71, 0.004, beak, 0.004]], 7), -Math.PI / 2));
  for (const s of [-1, 1]) {
    const row = [[0.05, -0.12, 0.17], [0.3, -0.19, 0.1], [0.52, -0.11, 0.11], [0.7, 0.03, 0.13]].map(([x, f, e], k) => { b.sway = s * k; const c = k === 3 ? tip : grey; return [b.vertex(s * x, 0.03, f, 0, 1, 0, 0.12, 0.88, c), b.vertex(s * x, 0.03, e, 0, 1, 0, 0.12, 0.88, k === 3 ? tip : k === 2 ? grey : white)]; });
    for (let k = 0; k < 3; k++) { const [a, c] = row[k], [d, e] = row[k + 1]; b.i.push(a, c, d, c, e, d); }
  }
  b.sway = 0; b.tri([-0.09, 0.02, 0.44], [0.09, 0.02, 0.44], [0, 0.02, 0.24], white);
  return b.geometry();
}
function createGulls(ctx, skins) {
  const { stage, scene, quality } = ctx, v = stage.survey, rng = new Rng(3131), many = quality.level === 'low' ? 16 : 34, one = stage.drops.length ? 1 : 0;
  const material = solidMaterial(scene, { map: skins, side: THREE.DoubleSide, instanced: true, glsl: 'c = vDye * 1.15;' });
  // the wings: up and down from the shoulder, the tips a little late
  material.vertexShader = material.vertexShader.replace('attribute float aSway;', 'attribute float aSway; attribute vec2 aFlap;')
    .replace('worldPos = (m * vec4(position, 1.0)).xyz;', 'float out_ = abs(aSway), beat = aFlap.y * sin(aFlap.x - out_ * 0.55) + 0.22; vec3 q = position; q.y += out_ * out_ * 0.035 * beat + out_ * 0.10 * beat; q.x *= 1.0 - 0.05 * out_ * abs(beat); worldPos = (m * vec4(q, 1.0)).xyz;')
    .replace(/if \(aSway > 0\.0\) \{.*?\n/, '\n');
  const g = gullShape(), flap = new THREE.InstancedBufferAttribute(new Float32Array((many + one) * 2), 2); flap.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFlap', flap);
  const mesh = new THREE.InstancedMesh(g, material, many + one); mesh.frustumCulled = false; mesh.name = 'gulls'; mesh.renderOrder = 23; scene.add(mesh);
  // each has a circle of its own: over the cliff, round the lighthouse, over the harbour
  const birds = Array.from({ length: many }, (_, k) => {
    const s = k % 4 === 0 ? v.wallTo + rng.range(0, 90) : rng.range(50, v.wallTo), i = Math.round(s), side = k % 4 === 0 ? 1 : v.tilt[0][i] < v.tilt[1][i] ? -1 : 1, [x, z] = v.off(i, side * rng.range(8, 34));
    return { x, z, y: Math.max(v.sea + 5, stage.py[i] + rng.range(-9, 15)), r: rng.range(7, 26), w: rng.range(0.22, 0.42) * (rng.chance(0.5) ? 1 : -1), a: rng.range(0, TAU), size: rng.range(1.3, 1.9), beat: rng.range(6.5, 9), lazy: rng.range(0, 10) };
  });
  const o = new THREE.Object3D(); o.rotation.order = 'YXZ';
  const pass = { k: -1, after: 0 };
  return {
    mesh,
    /** t: s */
    update(dt, run, t) {
      birds.forEach((b, i) => {
        const a = b.a + b.w * t, sink = Math.sin(t * 0.21 + b.lazy);
        o.position.set(b.x + Math.cos(a) * b.r, b.y + 2.2 * sink, b.z + Math.sin(a) * b.r); o.rotation.set(0.06 * Math.cos(t * 0.21 + b.lazy), Math.atan2(Math.sin(a) * Math.sign(b.w), -Math.cos(a) * Math.sign(b.w)), -0.42 * Math.sign(b.w) * -1); o.scale.setScalar(b.size); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
        flap.setXY(i, t * b.beat + b.a, smoothstep(0.1, 0.8, Math.sin(t * 0.33 + b.lazy * 3)) * 1.0 + 0.06);
      });
      if (one) swoop(dt, run, t);
      flap.needsUpdate = true; mesh.instanceMatrix.needsUpdate = true;
    },
    reset() { pass.k = -1; },
    dispose() { scene.remove(mesh); g.dispose(); material.dispose(); mesh.dispose(); },
  };
  /** The one that means it: comes at you down the road, is over the car exactly where stage.drops says, and leaves in a hurry. */
  function swoop(dt, run, t) {
    const next = stage.drops.findIndex((d) => d.s > run.s - 0.01), d = stage.drops[next], v0 = Math.max(7, run.car.speed);
    let tau = d ? (d.s - run.s) / v0 : 9;
    if (tau < 2.4) { pass.k = next; pass.after = 0; } else if (pass.k >= 0 && pass.after < 3) { pass.after += dt; tau = -pass.after; } else { o.position.set(0, -999, 0); o.updateMatrix(); mesh.setMatrixAt(many, o.matrix); return; }
    const at = stage.drops[pass.k].s, i = clamp(Math.round(at), 0, stage.n - 1), yaw = stage.yaw[i], ahead = tau > 0 ? tau * 9 : tau * 13, open = v.tilt[0][i] < v.tilt[1][i] ? -1 : 1, lat = open * (0.25 + 2.2 * tau * tau), up = 1.75 + (tau > 0 ? 2.0 * tau : 3.4 * Math.abs(tau) ** 1.4);
    o.position.set(stage.px[i] - Math.sin(yaw) * ahead + Math.cos(yaw) * lat, run.car.pos.y + up, stage.pz[i] - Math.cos(yaw) * ahead - Math.sin(yaw) * lat);
    o.rotation.set(tau > 0 ? -0.12 * tau : 0.35, yaw + Math.PI + open * 0.35 * tau, open * 0.45 * Math.cos(tau * 3.1)); o.scale.setScalar(1.7); o.updateMatrix(); mesh.setMatrixAt(many, o.matrix); flap.setXY(many, t * (tau > 0 ? 8 : 13), tau > 0.9 ? 0.9 : tau > 0.2 ? 0.45 : 1.35);
  }
}

// ------------------------------------------------------------------ on the water
/** A hull from sections: [z, half width, height of the side, depth of the keel] */
function hull(b, rows, paint, stripe, inside) {
  const at = rows.map(([z, w, top, keel]) => [[0, keel, z], [w * 0.72, keel * 0.45, z], [w * 0.97, top * 0.62, z], [w, top, z], [w * 0.86, top, z], [w * 0.8, top * 0.45, z], [0, top * 0.45, z]]), cols = [paint, paint, stripe, dye(0xe9dfc8), inside, inside];
  for (let r = 0; r + 1 < at.length; r++) for (let k = 0; k < 6; k++) for (const s of [1, -1]) {
    const q = [at[r][k], at[r + 1][k], at[r + 1][k + 1], at[r][k + 1]].map(([x, y, z]) => [x * s, y, z]); if (s > 0) q.reverse(); b.quad(q[0], q[1], q[2], q[3], cols[k]);
  }
}
const GOZZO = [[-2.7, 0.02, 0.95, 0.5], [-2.2, 0.5, 0.8, -0.05], [-1.2, 0.88, 0.62, -0.3], [0.2, 0.96, 0.56, -0.35], [1.5, 0.84, 0.6, -0.3], [2.3, 0.55, 0.72, -0.1], [2.65, 0.05, 0.84, 0.3]];
function boats(skins, scene) {
  const material = solidMaterial(scene, { map: skins, instanced: true, side: THREE.DoubleSide }), wood = dye(0xb58a58), shapes = [];
  for (const [paint, stripe, cabin] of /** @type {[number, number, boolean][]} */ ([[0x2f78a8, 0xf4efe2, false], [0xf4efe2, 0xc33a2c, true], [0xd9a52c, 0x2c5f7c, false], [0x3f8a6a, 0xf4efe2, true]])) {
    const b = new Build(); hull(b, GOZZO, dye(paint), dye(stripe), wood); for (const z of [-0.9, 0.5, 1.5]) b.at(0, 0.42, z, 0, () => b.box(1.5, 0.05, 0.26, wood));
    if (cabin) b.at(0, 0.3, 0.7, 0, () => { b.box(1.0, 1.25, 1.2, dye(0xf4efe2)); b.at(0, 1.25, 0, 0, () => b.box(1.2, 0.07, 1.45, dye(paint))); b.quad([0.42, 0.7, -0.61], [-0.42, 0.7, -0.61], [-0.42, 1.12, -0.61], [0.42, 1.12, -0.61], dye(0x25333b)); }); else b.bar([0.5, 0.6, -1.4], [0.62, 0.68, 1.9], 0.025, wood, 5);
    b.at(0, 0.5, -2.3, 0, () => b.turned([[0, 0.1], [0.1, 0.12], [0.22, 0]], 7, dye(0xe07a2a))); shapes.push(b.geometry());
  }
  return { material, shapes };
}
function yacht() {
  const b = new Build(), white = dye(0xf8f6ee); hull(b, [[-5, 0.03, 1.15, 0.7], [-3.5, 0.9, 1.0, 0], [-0.5, 1.6, 0.9, -0.3], [2.5, 1.5, 0.9, -0.2], [4.4, 1.1, 0.95, 0.2]], white, dye(0x2a4d78), dye(0xc9a878)); b.at(0, 0.8, 0.3, 0, () => b.box(1.7, 0.6, 3.4, white)); b.bar([0, 0.8, -0.8], [0, 13, -0.8], 0.07, dye(0xd8dada), 5);
  const uv = skinUv(SKIN.cloth); b.tri([0, 2.0, 4.2], [0, 1.9, -0.7], [0.3, 12.6, -0.75], white, uv); b.tri([0.35, 1.5, -1.0], [0, 1.2, -4.8], [0.1, 11.2, -0.95], white, uv); return b.geometry();
}
function ferry() {
  const b = new Build(), white = dye(0xf6f5ef), navy = dye(0x23486e), dark = dye(0x27323b), L = 58;
  hull(b, [[-L, 0.1, 10, 3], [-L * 0.8, 6, 8.6, -1], [-L * 0.45, 9, 8, -2], [L * 0.8, 9, 8, -2], [L, 8, 8, -1]], navy, white, dye(0xc9c4b6)); b.box(17.5, 8, L * 1.75, navy);
  for (const [w, y, l, z] of [[17, 8, 86, 5], [16, 11, 78, 7], [15, 14, 62, 8], [13, 17, 24, -14]]) b.at(0, y, z, 0, () => { b.box(w, 3, l, white); for (const s of [-1, 1]) b.quad([s * (w / 2 + 0.05), 1.1, s * l * 0.46], [s * (w / 2 + 0.05), 1.1, -s * l * 0.46], [s * (w / 2 + 0.05), 2.1, -s * l * 0.46], [s * (w / 2 + 0.05), 2.1, s * l * 0.46], dark); });
  b.at(0, 17, 26, 0, () => { b.turned([[0, 4, dye(0xd23f31), 5.5], [6, 3.4, dye(0xd23f31), 4.8], [6, 3.45, white, 4.85], [8, 3.2, white, 4.6], [8, 3.2, dark, 4.6], [9, 3, dark, 4.4], [9, 0, dark]], 12); });
  // what it leaves behind on the water
  const foam = dye(0xcfe2ea); b.quad([-9, 0.25, L * 0.9], [9, 0.25, L * 0.9], [20, 0.25, L + 230], [-20, 0.25, L + 230], foam); for (const s of [-1, 1]) b.quad([s * 2, 0.25, -L], [s * 9.4, 0.25, -L * 0.4], [s * 30, 0.25, L * 0.6], [s * 24, 0.25, L * 0.6], foam);
  return b.geometry();
}
function createFleet(ctx, skins) {
  const { stage, scene } = ctx, v = stage.survey, rng = new Rng(2718), group = new THREE.Group(); group.name = 'fleet'; const { material, shapes } = boats(skins, scene), all = [], o = new THREE.Object3D(); o.rotation.order = 'YXZ';
  // along the quay with their noses to it, and a few out in the middle on a rope
  const berths = []; for (let s = v.wallTo + 7; s < v.quayTo - 4; s += rng.range(3.6, 6.2)) { const i = Math.round(s), [x, z] = v.off(s, stage.width[i] / 2 + rng.range(5.2, 5.9)); berths.push([x, z, stage.yaw[i] + Math.PI / 2 + rng.range(-0.15, 0.15)]); }
  for (let k = 0; k < 9; k++) { const s = v.wallTo + rng.range(10, 80), [x, z] = v.off(s, rng.range(19, 58)); if (v.inland(x, z) < -7) berths.push([x, z, rng.range(-0.4, 0.4) + 1.1]); }
  shapes.forEach((g, k) => { const mine = berths.filter((_, i) => i % shapes.length === k), m = new THREE.InstancedMesh(g, material, mine.length); m.castShadow = ctx.quality.shadows && ctx.quality.level !== 'low'; m.receiveShadow = true; m.frustumCulled = false; group.add(m); mine.forEach(([x, z, yaw], i) => all.push({ m, i, x, z, yaw, big: rng.range(0.9, 1.2), t: rng.range(0, 9), rock: 1 })); });
  const sail = new THREE.InstancedMesh(yacht(), material, 11); sail.frustumCulled = false; group.add(sail);
  for (let i = 0; i < 11; i++) { const a = rng.range(-1.15, 1.2), r = rng.range(260, 1050); all.push({ m: sail, i, x: -90 + Math.sin(a) * r - 60, z: -330 - Math.cos(a) * r, yaw: rng.pick([1.2, 1.5, -1.9, -1.4]) + rng.range(-0.3, 0.3), big: rng.range(0.9, 1.5), t: rng.range(0, 9), rock: 0.35, go: rng.range(1.2, 2.6) }); }
  const ship = new THREE.Mesh(ferry(), solidMaterial(scene, { map: skins, side: THREE.DoubleSide })); ship.frustumCulled = false; group.add(ship); scene.add(group);
  return {
    update(t) {
      for (const b of all) { const w = t + b.t, far = b.go ? b.go * (t % 400) : 0; o.position.set(b.x - Math.sin(b.yaw) * far, v.sea - 0.12 + 0.09 * Math.sin(w * 1.1), b.z - Math.cos(b.yaw) * far); o.rotation.set(0.03 * b.rock * Math.sin(w * 1.3), b.yaw + 0.04 * Math.sin(w * 0.3), b.go ? 0.16 : 0.07 * b.rock * Math.sin(w * 0.9)); o.scale.setScalar(b.big); o.updateMatrix(); b.m.setMatrixAt(b.i, o.matrix); }
      for (const m of [...group.children]) if (/** @type {any} */ (m).isInstancedMesh) /** @type {any} */ (m).instanceMatrix.needsUpdate = true;
      ship.position.set(330 - ((t * 7 + 420) % 1500), v.sea, -900 - 0.12 * ((t * 7) % 1500)); ship.rotation.y = Math.PI / 2 - 0.12;
    },
    dispose() { scene.remove(group); for (const m of /** @type {any[]} */ (group.children)) { m.geometry.dispose(); m.dispose?.(); } material.dispose(); ship.material.dispose(); },
  };
}

// ------------------------------------------------------------------ in the air
const SMOKE = [0.60, 0.65, 0.74], SPRAY = [0.93, 0.96, 0.98], STONE = [0.52, 0.45, 0.35], WATER = [0.70, 0.85, 0.88];

/** @param {import('../../../types').RenderCtx} ctx */
export function createLife(ctx, skins) {
  const { stage, scene, quality } = ctx, v = stage.survey, rng = new Rng(55), r = (a, b) => rng.range(a, b), rich = { low: 0.4, medium: 0.8, high: 1 }[quality.level];
  const gulls = createGulls(ctx, skins), fleet = createFleet(ctx, skins);
  const canopy = getCanopy(stage), shared = sharedUniforms(canopy), billow = billows(), scrap = scraps(), square = card();
  shared.uAir.value.setRGB(0.42, 0.52, 0.64);
  const puffs = new Pool({ low: 130, medium: 260, high: 380 }[quality.level], square, puffMaterial(shared, billow)), bits = new Pool({ low: 120, medium: 300, high: 420 }[quality.level], square, bitMaterial(shared, scrap));
  puffs.mesh.renderOrder = 30; scene.add(puffs.mesh, bits.mesh);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), at = { x: 0, y: 0, z: 0 }, owed = [0, 0, 0, 0], loose = [0, 0, 0, 0];
  let now = 1, wet = false, wave = 2, under = false, air = null;
  const puff = (x, y, z, vx, vy, vz, life, s0, s1, c, k, ground, g = -0.10, drag = 1.5) => puffs.add(now, x, y, z, vx, vy, vz, life, s0, s1, 0, rng.next(), c[0], c[1], c[2], k, ground, g, drag);
  const bit = (kind, x, y, z, vx, vy, vz, size, c, ground, wetness = 0) => { const h = (vy + Math.sqrt(Math.max(0, vy * vy + 19.6 * Math.max(0, y - ground)))) / 9.81; bits.add(now, x, y, z, vx, vy, vz, h + 0.6, size, size, kind, rng.next(), c[0], c[1], c[2], wetness, ground, 9.81, 0.05, 0.6); };

  function tyres(dt, run) {
    const { car } = run, speed = Math.hypot(car.vel.x, car.vel.z), i = clamp(Math.round(run.s), 0, stage.n - 1);
    for (let k = 0; k < 4; k++) {
      const w = car.wheels[k], side = k % 2 ? 1 : -1, front = k < 2; if (!w.contact) continue;
      at.x = side * CAR.track / 2; at.y = 0.03; at.z = front ? CAR.frontAxleZ : CAR.rearAxleZ; qrot(at, car.quat, at); const x = car.pos.x + at.x, y = car.pos.y + at.y, z = car.pos.z + at.z;
      if (w.surface === 'gravel') {
        const hot = smoothstep(0.28, 0.8, w.slip) * Math.min(1, (speed + Math.abs(w.spinRate) * 0.1) / 7);
        for (owed[k] += dt * rich * hot * (front ? 14 : 30); owed[k] >= 1; owed[k]--) { const b = rng.next() * dt; puff(x - car.vel.x * b + r(-0.12, 0.12), y + r(0.03, 0.15), z - car.vel.z * b + r(-0.12, 0.12), car.vel.x * r(0.12, 0.34) + r(-0.4, 0.4), r(0.35, 1.1), car.vel.z * r(0.12, 0.34) + r(-0.4, 0.4), r(1.2, 2.9), r(0.2, 0.34), r(1.1, 2.4), SMOKE, clamp01(0.25 + 0.6 * hot), y - 0.05); }
      }
      // a wheel at the edge sends some of the edge ahead
      const half = stage.width[i] / 2, out = Math.sign(run.lat) || 1, wheel = Math.abs(run.lat) + (side * out > 0 ? CAR.track / 2 : -CAR.track / 2) - half;
      if (wheel > -0.35 && v.tilt[out > 0 ? 1 : 0][i] < -0.12 && speed > 2) for (loose[k] += dt * rich * (18 + 30 * smoothstep(-0.2, 0.7, wheel)) * Math.min(1, speed / 9); loose[k] >= 1; loose[k]--) {
        const rx = Math.cos(stage.yaw[i]) * out, rz = -Math.sin(stage.yaw[i]) * out, push = r(1.2, 4.2), gx = x + rx * 5, gz = z + rz * 5;
        bit(rng.chance(0.5) ? BIT.stone : BIT.chip, x + rx * r(0, 0.4), y + 0.04, z + rz * r(0, 0.4), rx * push + car.vel.x * r(0.1, 0.6), r(0.4, 2.2), rz * push + car.vel.z * r(0.1, 0.6), r(0.015, 0.05), STONE, Math.min(y, stage.heightAt(gx, gz)));
      }
    }
  }
  /** The sea against the harbour wall: every few seconds one that comes over the top, and that is where the pebbles on the road are from */
  function surf(dt, eye) {
    wave -= dt; if (wave > 0) return; wave = r(1.6, 4.2);
    const s = r(v.quayFrom - 4, v.wallTo + 3), i = Math.round(s), [x, z] = v.off(s, stage.width[i] / 2 + 2.6), y = stage.py[i]; if (Math.hypot(x - eye.x, z - eye.z) > 170) return;
    const inX = -Math.cos(stage.yaw[i]), inZ = Math.sin(stage.yaw[i]), big = r(0.6, 1.25);
    for (let k = 0; k < 20 * rich; k++) { const a = r(-3, 3), fx = -Math.sin(stage.yaw[i]) * a, fz = -Math.cos(stage.yaw[i]) * a; puff(x + fx, y + r(-0.6, 0.6), z + fz, inX * r(0.2, 1.9), r(3.5, 7.5) * big, inZ * r(0.2, 1.9), r(0.9, 1.7), r(0.2, 0.4), r(0.9, 1.9) * big, SPRAY, r(0.35, 0.8), y - 2, 8.5, 0.7); if (k % 2) bit(BIT.drop, x + fx, y + 0.8, z + fz, inX * r(0.6, 3), r(3, 6.5) * big, inZ * r(0.6, 3), r(0.012, 0.04), WATER, y, 0.9); }
  }
  /** Man, or two of them, overboard */
  function splash(car) {
    const { x, z } = car.pos, y = v.sea, hard = clamp(Math.hypot(car.vel.x, car.vel.y, car.vel.z) / 18, 0.5, 1.5);
    for (let k = 0; k < 85 * rich; k++) { const a = r(0, TAU), q = r(0.3, 2.4), c = Math.cos(a), s = Math.sin(a); puff(x + c * q, y + 0.1, z + s * q, c * r(0.5, 4.5) + car.vel.x * 0.2, r(3, 12) * hard, s * r(0.5, 4.5) + car.vel.z * 0.2, r(1.1, 2.6), r(0.3, 0.6), r(1.4, 3.2), SPRAY, r(0.5, 0.95), y - 1, 8.5, 0.55); }
    for (let k = 0; k < 140 * rich; k++) { const a = r(0, TAU), c = Math.cos(a), s = Math.sin(a); bit(BIT.drop, x + c * r(0.5, 2), y + 0.2, z + s * r(0.5, 2), c * r(1, 7), r(4, 12) * hard, s * r(1, 7), r(0.015, 0.06), WATER, y, 0.9); }
  }

  const eye = new THREE.Vector3();
  return {
    update(dt, run, view, camera) {
      const t = view?.time ?? now, { car } = run; now += dt; eye.setFromMatrixPosition(camera.matrixWorld);
      if (now > 5000) { now = 1; puffs.clear(); bits.clear(); }
      shared.uNow.value = now; shared.uCarInv.value.copy(m4.compose(p3.copy(/** @type {any} */ (car.pos)), q4.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w), one)).invert();
      gulls.update(dt, run, t); fleet.update(t);
      if (dt > 0) {
        const step = Math.min(dt, 0.1); if (run.phase !== 'ready' && run.phase !== 'countdown') tyres(step, run); surf(step, eye);
        if (car.pos.y < v.sea && !wet) { wet = true; splash(car); } else if (car.pos.y > v.sea + 1) wet = false;
      }
      puffs.flush(now); bits.flush(now);
      // down there everything is green
      const deep = eye.y < v.sea;
      if (deep !== under && scene.fog) { under = deep; if (deep) { air = [scene.fog.color.getHex(), scene.fog.density]; scene.fog.color.setRGB(0.01, 0.13, 0.15); scene.fog.density = 0.13; } else { scene.fog.color.setHex(air[0]); scene.fog.density = air[1]; } }
    },
    reset() { puffs.clear(); bits.clear(); owed.fill(0); loose.fill(0); wet = false; gulls.reset(); },
    dispose() { gulls.dispose(); fleet.dispose(); scene.remove(puffs.mesh, bits.mesh); puffs.dispose(); bits.dispose(); billow.dispose(); scrap.dispose(); square.dispose(); },
  };
}
