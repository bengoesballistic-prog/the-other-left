// Everything the car throws up and everything that hangs in the air: dust, gravel, mud, leaves, bark, steam.
// The camera sits INSIDE the car, so most of this is seen past the bonnet, through the side windows, in the mirror
// or after a crash. Nothing here may ever show up inside the cabin: see `outside` in fx/materials.js.
import * as THREE from '../../vendor/three.module.js';
import { Rng, clamp, clamp01, lerp, qrot, smoothstep } from '../core/math.js';
import { CAR } from '../core/layout.js';
import { fromTheRoad } from '../core/glass.js';
import { getCanopy } from './world/canopy.js';
import { Pool, card } from './fx/pool.js';
import { bitMaterial, puffMaterial, sharedUniforms } from './fx/materials.js';
import { BIT, billows, scraps } from './fx/sprites.js';
import { createAir } from './fx/air.js';

const STEAM = [0.78, 0.80, 0.82], ROCK_DUST = [0.42, 0.40, 0.37];
/** The forest's own: gravel, mud, dead leaves. Other places say what is different in PlaceView.fx. Colours are linear. @type {import('../types').FxLook} */
export const FOREST_FX = {
  dust: [0.40, 0.32, 0.225], earth: [0.17, 0.115, 0.075], mud: [0.105, 0.064, 0.036], bark: [0.30, 0.20, 0.12],
  dusty: 1, linger: 1,
  stony: 1, stone: [0.33, 0.29, 0.23], pebbles: [BIT.stone, BIT.chip],
  leafy: 1, leaves: [[0.34, 0.20, 0.055], [0.23, 0.115, 0.04], [0.40, 0.27, 0.07], [0.15, 0.09, 0.045], [0.19, 0.20, 0.05]], leaf: [BIT.leaf, BIT.leafOld], leafSize: 1,
  shower: 1, needles: [[0.10, 0.12, 0.035], [0.07, 0.095, 0.03], [0.16, 0.10, 0.04]], needle: BIT.needle, needleSize: 1,
  motes: 1,
};

/**
 * @param {import('../types').RenderCtx} ctx
 * @returns {import('../types').RenderModule & { group: THREE.Group, burst: (kind: 'mud' | 'tree' | 'dust', run: import('../types').Run, strength?: number) => void }}
 */
export function createFx(ctx) {
  const { stage, scene, quality } = ctx, rng = new Rng(20), rich = { low: 0.45, medium: 0.8, high: 1 }[quality.level];
  const look = { ...FOREST_FX, ...ctx.view?.fx }, { dust: DUST, earth: EARTH, mud: MUD, bark: BARK_DUST, leaves: LEAVES, needles: NEEDLES } = look;
  const MIST = [MUD[0] * 1.7, MUD[1] * 1.75, MUD[2] * 1.9];         // mud in the air is thinner, and paler
  const canopy = getCanopy(stage), shared = sharedUniforms(canopy);
  const group = new THREE.Group(); group.name = 'fx';
  const billow = billows(), scrap = scraps(), square = card();
  const puffs = new Pool({ low: 160, medium: 300, high: 420 }[quality.level], square, puffMaterial(shared, billow));
  const bits = new Pool({ low: 420, medium: 900, high: 1300 }[quality.level], square, bitMaterial(shared, scrap));
  puffs.mesh.renderOrder = 10; puffs.mesh.name = 'puffs'; bits.mesh.name = 'bits';
  const air = look.motes ? createAir(ctx, shared) : null;
  group.add(bits.mesh, puffs.mesh); if (air) group.add(air.mesh);
  scene.add(group);

  let now = 1;
  const owed = { dust: [0, 0, 0, 0], stones: [0, 0, 0, 0], mud: [0, 0, 0, 0], leaves: [0, 0, 0, 0], steam: 0, trail: 0 };
  const wasMud = [false, false, false, false];
  /** needles and twigs still on their way down after a hit */
  let showers = [];
  let steam = 0, steamAge = 0;
  const eye = new THREE.Vector3(), carM = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), q3 = new THREE.Quaternion(), p3 = new THREE.Vector3();
  const r = (a, b) => rng.range(a, b);

  const puff = (x, y, z, vx, vy, vz, life, s0, s1, c, strength, ground, { gravity = -0.12, drag = 1.6 } = {}) => {
    const k = r(0.88, 1.1);
    puffs.add(now, x, y, z, vx, vy, vz, life, s0, s1, 0, rng.next(), c[0] * k, c[1] * k, c[2] * k, strength, ground, gravity, drag);
  };
  /** thrown thing: looks up where it will land so it does not sink into a slope */
  const bit = (kind, x, y, z, vx, vy, vz, size, c, { stay = 1.5, wet = 0, drag = 0.12 } = {}) => {
    const g = 9.81, here = stage.heightAt(x, z), hit = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, y - here)))) / g;
    const ground = stage.heightAt(x + vx * hit * 0.8, z + vz * hit * 0.8) + size * 0.4, k = r(0.75, 1.25);
    bits.add(now, x, y, z, vx, vy, vz, hit + stay, size, size, kind, rng.next(), c[0] * k, c[1] * k, c[2] * k, wet, ground, g, drag, stay);
  };
  /** floating thing: leaves, needles */
  const flutter = (kind, x, y, z, vx, vy, vz, size, c, life, fall = 1.3) => {
    const k = r(0.7, 1.3), drag = 2.4;
    bits.add(now, x, y, z, vx, vy, vz, life, size, size, kind, rng.next(), c[0] * k, c[1] * k, c[2] * k, 0, stage.heightAt(x + vx / drag, z + vz / drag), fall * drag, drag);
  };

  const _w = { x: 0, y: 0, z: 0 }, _f = { x: 0, y: 0, z: 0 }, _r = { x: 0, y: 0, z: 0 };
  /** body frame point to world */
  const world = (car, x, y, z, out = _w) => { out.x = x; out.y = y; out.z = z; qrot(out, car.quat, out); out.x += car.pos.x; out.y += car.pos.y; out.z += car.pos.z; return out; };

  function wheels(dt, run) {
    const { car } = run, v = car.vel, speed = Math.hypot(v.x, v.z);
    _f.x = 0; _f.y = 0; _f.z = -1; qrot(_f, car.quat, _f); _r.x = 1; _r.y = 0; _r.z = 0; qrot(_r, car.quat, _r);
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i], front = i < 2, side = i % 2 ? 1 : -1;
      if (!w.contact) { wasMud[i] = false; continue; }
      const at = world(car, side * CAR.track / 2, 0.02, front ? CAR.frontAxleZ : CAR.rearAxleZ), gy = stage.heightAt(at.x, at.z);
      const wheelV = w.spinRate * CAR.wheelRadius, spinning = Math.max(0, Math.abs(wheelV) - Math.abs(car.speed)) * Math.sign(wheelV || 1);
      const locked = Math.max(0, Math.abs(car.speed) - Math.abs(wheelV)) / (Math.abs(car.speed) + 1);
      // how fast the tyre is being dragged sideways over the ground
      const lx = v.x - _f.x * car.speed, lz = v.z - _f.z * car.speed;
      const work = clamp01(w.slip) * Math.min(1, (speed + Math.abs(spinning)) / 5), hard = clamp01(work * 1.1 + locked * 0.5);
      const back = () => rng.next() * dt;       // somewhere along the way since the last frame

      if (w.surface === 'mud') {
        if (speed > 1.5 || Math.abs(spinning) > 3) mudSpray(car, i, at, gy, speed, dt, !wasMud[i]);
        wasMud[i] = true; continue;
      }
      wasMud[i] = false;

      // ---- dust
      const dry = (w.surface === 'gravel' ? 1 : w.surface === 'verge' ? 0.55 : 0.28) * look.dusty;
      owed.dust[i] += dt * rich * dry * (front ? 0.55 : 1) * (clamp(speed / 9, 0, 1.8) * 6 + hard * 14);
      while (owed.dust[i] >= 1) {
        owed.dust[i]--;
        const b = back(), k = front ? 0.35 : r(0.12, 0.34), out = side * r(0.1, 0.9) * (0.4 + speed * 0.04), big = lerp(0.8, 1.5, hard) * (front ? 0.55 : 1);
        puff(at.x - v.x * b + r(-0.15, 0.15), gy + r(0.05, 0.22), at.z - v.z * b + r(-0.15, 0.15),
          v.x * k - _f.x * spinning * 0.12 + _r.x * out + lx * 0.25, r(0.35, 1.1) + hard * 0.7, v.z * k - _f.z * spinning * 0.12 + _r.z * out + lz * 0.25,
          r(1.5, 3.4) * look.linger * (front ? 0.55 : 1), r(0.16, 0.3) * big, r(0.95, 1.9) * big, w.surface === 'gravel' ? DUST : EARTH, Math.min(1, dry) * clamp01(0.30 + speed * 0.014 + hard * 0.45), gy);
      }

      // ---- loose stones, and earth off the verge
      owed.stones[i] += dt * rich * (smoothstep(4, 22, speed) * 7 + smoothstep(0.22, 0.9, hard) * 70) * (w.surface === 'forest' ? 0.4 : 1) * look.stony;
      while (owed.stones[i] >= 1) {
        owed.stones[i]--;
        const b = back(), push = r(0.35, 1.05), roll = r(0.1, 0.55), soft = w.surface !== 'gravel' && rng.chance(0.65);
        // ploughed along sideways, flung backwards by a spinning wheel, thrown ahead by a locked one
        bit(soft ? BIT.clod : rng.chance(0.5) ? look.pebbles[0] : look.pebbles[1], at.x - v.x * b + _r.x * side * 0.08, gy + 0.05, at.z - v.z * b + _r.z * side * 0.08,
          lx * push + _f.x * (car.speed * roll - spinning * r(0.15, 0.5)) + _r.x * side * r(0.2, 1.7), r(0.7, 2.6) * (0.55 + hard * 0.8), lz * push + _f.z * (car.speed * roll - spinning * r(0.15, 0.5)) + _r.z * side * r(0.2, 1.7),
          soft ? r(0.018, 0.045) : r(0.008, 0.024), soft ? EARTH : look.stone, { stay: r(0.5, 2) });
      }

      // ---- leaves
      const leafy = w.surface === 'gravel' ? 0.05 + 0.25 * smoothstep(1.2, 2.2, Math.abs(run.lat)) : 1;
      owed.leaves[i] += dt * rich * leafy * look.leafy * smoothstep(2, 14, speed) * 17;
      while (owed.leaves[i] >= 1) {
        owed.leaves[i]--;
        const b = back();
        flutter(rng.chance(0.6) ? look.leaf[0] : look.leaf[1], at.x - v.x * b + r(-0.3, 0.3), gy + 0.06, at.z - v.z * b + r(-0.3, 0.3), v.x * r(0.1, 0.6) + r(-1.4, 1.4) + _r.x * side * r(0, 2.4), r(1.2, 4.2), v.z * r(0.1, 0.6) + r(-1.4, 1.4) + _r.z * side * r(0, 2.4), r(0.018, 0.034) * look.leafSize, rng.pick(LEAVES), r(1.6, 3.6));
      }
    }
  }

  /** Brown water and clods. The front wheels part it like a bow wave; you drive through what comes down. */
  function mudSpray(car, i, at, gy, speed, dt, first) {
    const v = car.vel, side = i % 2 ? 1 : -1, front = i < 2, k = clamp01(speed / 17);
    const ax = _f.x, az = _f.z, bx = _r.x * side, bz = _r.z * side;
    owed.mud[i] += rich * k * ((first ? 40 : 0) + dt * (front ? 230 : 90));
    for (; owed.mud[i] >= 1; owed.mud[i]--) {
      const b = rng.next() * dt, wide = rng.next(), up = r(1.2, 3.3) * (0.55 + k), out = (0.6 + 3.4 * wide) * (0.5 + 0.7 * k), ahead = r(0.72, 1.12);
      const drop = rng.chance(0.62), x = at.x - v.x * b + ax * 0.2, z = at.z - v.z * b + az * 0.2;
      bit(drop ? BIT.drop : BIT.clod, x + bx * r(-0.1, 0.15), gy + r(0.02, 0.15), z + bz * r(-0.1, 0.15), v.x * ahead + bx * out, up, v.z * ahead + bz * out,
        drop ? 0.008 + 0.024 * rng.next() ** 2 : 0.014 + 0.05 * rng.next() ** 3, MUD, { wet: drop ? 0.9 : 0.35, stay: r(0.2, 1), drag: 0.3 });
    }
    let m = (first ? 7 * k : 0) + dt * (front ? 60 : 26) * k * rich + rng.next();
    for (; m >= 1; m--) {
      const out = r(0.5, 3.0);
      puff(at.x + ax * 0.25, gy + 0.15, at.z + az * 0.25, v.x * r(0.6, 0.95) + bx * out, r(1.2, 3.4) * (0.5 + k), v.z * r(0.6, 0.95) + bz * out, r(0.4, 0.85), r(0.12, 0.24), r(0.55, 1.2), MIST, r(0.55, 0.95), gy, { gravity: 5, drag: 0.9 });
    }
  }

  function dustRing(car, strength, colour = DUST) {
    for (let i = 0; i < Math.round(18 * strength * rich); i++) {
      const a = rng.next() * 6.283, x = car.pos.x + Math.cos(a) * r(0.8, 2.2), z = car.pos.z + Math.sin(a) * r(0.8, 2.2), gy = stage.heightAt(x, z);
      puff(x, gy + 0.15, z, car.vel.x * 0.5 + Math.cos(a) * r(0.8, 3.2), r(0.3, 1.3), car.vel.z * 0.5 + Math.sin(a) * r(0.8, 3.2), r(1.2, 2.8), 0.3, r(1.1, 2), colour, r(0.4, 0.8) * strength, gy);
    }
  }

  /** Bodywork meets trunk. `dir` points at the trunk in the body frame. */
  function hitTree(run, speed, dir, what) {
    const { car } = run, k = clamp01(speed / 13), l = Math.max(Math.abs(dir.x) / (CAR.width / 2), Math.abs(dir.z) / (CAR.length / 2)) || 1;
    const p = { ...world(car, (dir.x / l) * 0.98, 0.65, (dir.z / l) * 1.0) }, n = { x: dir.x, y: 0, z: dir.z }; qrot(n, car.quat, n);
    const gy = stage.heightAt(p.x, p.z), rock = what === 'rock';
    for (let i = 0; i < Math.round((10 + 60 * k) * rich); i++) {
      // most of it comes back at you, some sprays round the trunk
      const back = r(-1.2, 3.8) * (0.5 + k), across = r(-3.4, 3.4) * (0.4 + k);
      bit(rock ? BIT.chip : rng.chance(0.75) ? BIT.splinter : BIT.clod, p.x + r(-0.2, 0.2), p.y + r(-0.3, 0.6), p.z + r(-0.2, 0.2), -n.x * back - n.z * across + car.vel.x * 0.2, r(0.8, 4.6) * (0.5 + 0.6 * k), -n.z * back + n.x * across + car.vel.z * 0.2, rock ? r(0.008, 0.024) : r(0.018, 0.07), rock ? [0.3, 0.29, 0.27] : rng.chance(0.5) ? [0.36, 0.22, 0.12] : [0.16, 0.10, 0.065], { stay: r(2, 9), drag: 0.35 });
    }
    for (let i = 0; i < Math.round((4 + 12 * k) * rich); i++) puff(p.x + r(-0.4, 0.4), p.y + r(-0.4, 0.5), p.z + r(-0.4, 0.4), -n.x * r(0, 1.8) + r(-1, 1), r(0.2, 1.5), -n.z * r(0, 1.8) + r(-1, 1), r(0.9, 2.4), 0.15, r(0.6, 1.4), rock ? ROCK_DUST : BARK_DUST, r(0.4, 0.85) * (0.4 + 0.6 * k), gy);
    if (rock || speed < 1.5) return;
    // the tree shivers, and a moment later everything loose in it arrives
    showers.push({ x: p.x + n.x * 0.3, z: p.z + n.z * 0.3, y: gy, wait: 0.12, left: Math.round((40 + 230 * k) * rich * look.shower), rate: 60 + 90 * k });
  }

  function rainDown(dt) {
    for (const s of showers) {
      s.wait -= dt; if (s.wait > 0) continue;
      s.owed = (s.owed || 0) + s.rate * dt; s.rate *= Math.exp(-0.55 * dt);
      for (; s.owed >= 1 && s.left > 0; s.owed--, s.left--) {
        const a = rng.next() * 6.283, d = Math.sqrt(rng.next()) * 3.1, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, y = s.y + r(2.6, 6.5), twig = rng.chance(0.05);
        if (twig) bit(BIT.splinter, x, y, z, r(-0.4, 0.4), 0, r(-0.4, 0.4), r(0.03, 0.08), [0.12, 0.085, 0.06], { stay: 5 });
        else flutter(rng.chance(0.85) ? look.needle : look.leaf[1], x, y, z, r(-0.3, 0.3), r(-0.8, 0), r(-0.3, 0.3), r(0.009, 0.016) * look.needleSize, rng.pick(NEEDLES), r(4, 8), r(0.9, 1.9));
      }
    }
    showers = showers.filter((s) => s.left > 0 && s.rate > 2);
  }

  function boil(dt, car) {
    if (!steam) return;
    steamAge += dt;
    owed.steam += dt * rich * steam * (4 + 15 * Math.exp(-steamAge / 4));
    for (; owed.steam >= 1; owed.steam--) {
      const p = world(car, r(-0.5, 0.5), 0.72 + r(0, 0.12), -r(1.25, 1.9)), gy = stage.heightAt(p.x, p.z);
      // hisses out sideways, then climbs past the windscreen
      puff(p.x, p.y, p.z, car.vel.x * 0.6 + r(-0.5, 0.5), r(0.7, 1.7), car.vel.z * 0.6 + r(-0.5, 0.5), r(1.6, 3.2), r(0.07, 0.14), r(0.55, 1.15), STEAM, r(0.22, 0.5) * lerp(1, 0.55, clamp01(steamAge / 8)), gy - 3, { gravity: -1.0, drag: 1.3 });
    }
  }

  /** Leaves and dust sucked along behind the car even when nothing is sliding. */
  function wake(dt, run) {
    const { car } = run, speed = Math.hypot(car.vel.x, car.vel.z);
    owed.trail += dt * rich * look.leafy * smoothstep(9, 26, speed) * 5;
    for (; owed.trail >= 1; owed.trail--) {
      const p = world(car, r(-1.6, 1.6), 0.05, r(1.2, 2.4)), gy = stage.heightAt(p.x, p.z);
      flutter(rng.chance(0.5) ? look.leaf[0] : look.leaf[1], p.x, gy + 0.05, p.z, car.vel.x * r(0.2, 0.6) + r(-1, 1), r(0.8, 2.8), car.vel.z * r(0.2, 0.6) + r(-1, 1), r(0.016, 0.03) * look.leafSize, rng.pick(LEAVES), r(1.5, 3));
    }
  }

  return {
    group,
    update(dt, run, view, camera) {
      const { car } = run;
      now += dt;
      canopy.ensureSun();
      if (now > 5000) { now = 1; puffs.clear(); bits.clear(); }       // keep the clock small enough for the GPU's floats
      shared.uNow.value = now;
      p3.set(car.pos.x, car.pos.y, car.pos.z); q3.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w);
      shared.uCarInv.value.copy(carM.compose(p3, q3, one)).invert();
      if (scene.fog) { shared.fogColor.value.copy(scene.fog.color); shared.fogDensity.value = scene.fog.density ?? shared.fogDensity.value; }
      if (dt > 0) {
        const step = Math.min(dt, 0.1);
        if (run.phase !== 'ready' && run.phase !== 'countdown') { wheels(step, run); wake(step, run); } else if (car.throttle > 0.3) idleRev(step, car);
        rainDown(step); boil(step, car);
      }
      puffs.flush(now); bits.flush(now);
      if (camera) { eye.setFromMatrixPosition(camera.matrixWorld); air?.update(now, stage.heightAt(eye.x, eye.z)); }
    },
    onEvents(events, run) {
      const { car } = run;
      for (const e of events) {
        if (e.type === 'impact') { if (e.what === 'ground') dustRing(car, clamp01(e.speed / 8), EARTH); else hitTree(run, e.speed, e.dir, e.what); }
        else if (e.type === 'land') dustRing(car, clamp01(0.25 + e.speed / 7));
        else if (e.type === 'splash') { if (fromTheRoad(run)) bowWave(car, e.amount); }
        else if (e.type === 'wreck') { steam = e.kind === 'lost' ? 0 : 1; steamAge = 0; }
        else if (e.type === 'phase' && e.phase === 'running') launch(car);
      }
    },
    reset() {
      puffs.clear(); bits.clear(); showers = []; steam = 0; owed.steam = owed.trail = 0;
      for (const k of ['dust', 'stones', 'mud', 'leaves']) owed[k].fill(0);
      wasMud.fill(false);
    },
    burst(kind, run, strength = 1) {
      if (kind === 'tree') { hitTree(run, 12 * strength, { x: 0, y: 0, z: -1 }, 'tree'); steam = 1; steamAge = 0; } else if (kind === 'mud') bowWave(run.car, strength); else dustRing(run.car, strength);
    },
    dispose() { scene.remove(group); puffs.dispose(); bits.dispose(); air?.dispose(); billow.dispose(); scrap.dispose(); },
  };

  /** The sheet of muck that is about to land on the windscreen. */
  function bowWave(car, amount) {
    _f.x = 0; _f.y = 0; _f.z = -1; qrot(_f, car.quat, _f); _r.x = 1; _r.y = 0; _r.z = 0; qrot(_r, car.quat, _r);
    for (let i = 0; i < Math.round(34 * amount * rich); i++) {
      const p = world(car, r(-0.85, 0.85), r(0.25, 0.6), -r(1.75, 2.15)), gy = p.y, side = r(-1.6, 1.6), drop = rng.chance(0.7);
      bit(drop ? BIT.drop : BIT.clod, p.x, gy, p.z, car.vel.x * r(0.75, 1.02) + _r.x * side, r(2.2, 5.2) * (0.6 + 0.4 * amount), car.vel.z * r(0.75, 1.02) + _r.z * side, drop ? 0.008 + 0.022 * rng.next() ** 2 : 0.012 + 0.036 * rng.next() ** 2, MUD, { wet: drop ? 1 : 0.4, stay: 0.3, drag: 0.25 });
    }
    for (let i = 0; i < Math.round(5 * amount * rich); i++) {
      const p = world(car, r(-0.8, 0.8), 0.35, -r(1.8, 2.2));
      puff(p.x, p.y, p.z, car.vel.x * r(0.8, 1), r(1.6, 3.4), car.vel.z * r(0.8, 1), r(0.3, 0.6), 0.16, r(0.5, 1), MIST, r(0.45, 0.85), p.y - 0.4, { gravity: 5, drag: 0.8 });
    }
  }
  function launch(car) {
    for (let i = 0; i < Math.round(16 * rich); i++) {
      const p = world(car, (rng.chance(0.5) ? 1 : -1) * CAR.track / 2 + r(-0.1, 0.1), 0.08, CAR.rearAxleZ + 0.2), gy = stage.heightAt(p.x, p.z);
      puff(p.x, gy + 0.1, p.z, r(-0.7, 0.7) + Math.sin(car.yaw) * r(1, 5), r(0.3, 1.2), r(-0.7, 0.7) + Math.cos(car.yaw) * r(1, 5), r(1.5, 3), 0.2, r(1, 1.9), DUST, r(0.45, 0.85) * Math.min(1, look.dusty), gy);
    }
  }
  /** Revving on the line: the exhaust stirs the dust behind the car. */
  function idleRev(dt, car) {
    owed.steam += dt * 6 * car.throttle * rich;
    for (; owed.steam >= 1; owed.steam--) { const p = world(car, 0.45, 0.22, 2.0), gy = stage.heightAt(p.x, p.z); puff(p.x, p.y, p.z, Math.sin(car.yaw) * r(1, 2.4), r(0.1, 0.5), Math.cos(car.yaw) * r(1, 2.4), r(0.8, 1.8), 0.08, r(0.4, 0.9), [0.42, 0.42, 0.43], r(0.15, 0.35), gy); }
  }
}
