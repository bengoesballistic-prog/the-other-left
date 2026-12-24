// Everything loose, dirty or broken inside the car: the tablet, the passenger door, mud (or snow, dust, rain ...) on the
// glass and the wipers. All positions are in the car's body frame; the car's acceleration is what throws things about.
import {
  clamp, clamp01, damp, smoothstep, Rng, v3, vset, vcopy, vaddS, vcross, vdot, vlen, vdist,
  quat, qcopy, qeuler, qmul, qconj, qrot, qintegrate, qrotInv,
} from './math.js';
import { CABIN, WIPERS, WIPER_SWEEP } from './layout.js';
import { GLASS, NU, NV, ASPECT, RINGS, thrown, dropped, under, left, kept, smeared } from './glass.js';

const WIPE_KEEP = 0.5;          // share of the mud a blade leaves behind per pass
const WIPE_CYCLE = 1.0;         // seconds, over and back
const SPREAD = 0.9;             // how much of what smears gets from one band of the blade to the next
const DOOR_STRAIN = 5.0;        // m/s^2 of sideways shove the latch can live with

const HALF = [CABIN.tabletSize.x / 2, CABIN.tabletSize.y / 2, CABIN.tabletSize.z / 2];

// solid boxes the loose tablet can land on: [x0,x1,y0,y1,z0,z1, friction]
const BOXES = [
  [-0.12, 0.12, 0, CABIN.tunnelTopY, -0.7, 0.56, 0.4],                      // tunnel
  [0.13, 0.63, 0, CABIN.cushionTopY, CABIN.cushionFrontZ, CABIN.cushionBackZ, 0.6],     // navigator's seat
  [-0.63, -0.13, 0, CABIN.cushionTopY, CABIN.cushionFrontZ, CABIN.cushionBackZ, 0.6],   // driver's seat
  [0.19, 0.51, 0.3, 0.55, -0.2, 0.3, 0.75],                                 // navigator's lap
  [-0.52, -0.18, 0.3, 0.55, -0.2, 0.3, 0.75],                               // driver's lap
  [-0.72, 0.72, CABIN.dashBottomY, CABIN.dashTopY, -0.9, CABIN.dashBackZ, 0.55],        // dashboard
];

export class Cabin {
  /** how the stuff on the glass behaves in this country. null: mud, which has its own rules below. @type {import('./glass.js').GlassRules | null} */
  #rules = null;
  /** s until everything on the glass moves a little by itself */
  #idle = 0;
  /** what each band of each blade carries, 0..1 */
  #load = WIPERS.map(() => new Float32Array(RINGS));

  constructor(seed = 1) {
    this.rng = new Rng(seed);
    this.tablet = { held: true, lost: false, pos: v3(), quat: quat(), vel: v3(), angVel: v3(), grip: 1, reach: 0, reaching: false };
    this.door = { angle: 0, vel: 0, latched: true, grabbed: false };
    this.wiper = { phase: 0, angle: 0, running: false };
    this.mud = { nu: NU, nv: NV, grid: new Float32Array(NU * NV), cover: 0, driverCover: 0, navCover: 0, wipeable: 0 };
    this.dangle = { x: 0, z: 0, vx: 0, vz: 0 };
    this.crack = 0;
    this.knobHeld = false;
    /** @type {import('../types').GameEvent[]} */
    this.events = [];
    // where each grid cell sits as seen from each wiper pivot
    this.polar = WIPERS.map((w) => {
      const ang = new Float32Array(NU * NV), ok = new Uint8Array(NU * NV), ring = new Uint8Array(NU * NV), reach = w.length / 1.24;      // the glass is about 1.24 m wide
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const du = (i + 0.5) / NU - w.u, dv = ((j + 0.5) / NV - w.v) * ASPECT;
        ang[j * NU + i] = Math.atan2(dv, du);
        ok[j * NU + i] = Math.hypot(du, dv) < reach ? 1 : 0;
        ring[j * NU + i] = Math.min(255, Math.floor((Math.hypot(du, dv) / reach) * RINGS));      // RINGS = just off the tip
      }
      return { ang, ok, ring };
    });
    this.reset();
  }

  reset() {
    const t = this.tablet;
    t.held = true; t.lost = false; t.grip = 1; t.reach = 0; t.reaching = false;
    vcopy(t.pos, CABIN.tabletHold); qeuler(t.quat, CABIN.tabletHoldYaw, CABIN.tabletHoldPitch, 0);
    vset(t.vel, 0, 0, 0); vset(t.angVel, 0, 0, 0);
    Object.assign(this.door, { angle: 0, vel: 0, latched: true, grabbed: false });
    this.doorStrain = this.doorSince = 0; this.doorLimit = this.rng.range(0.5, 0.9); this.doorPops = 0; this.doorHold = 0; this.doorRest = 0;
    Object.assign(this.wiper, { phase: 0, angle: 0, running: false });
    this.mud.grid.fill(0); this.mud.cover = this.mud.driverCover = this.mud.navCover = this.mud.wipeable = 0;
    Object.assign(this.dangle, { x: 0, z: 0, vx: 0, vz: 0 });
    this.crack = 0; this.knobHeld = false; this.reachTime = 0; this.reachFrom = v3();
    this.splashWait = 0; this.#idle = 0;
    for (const l of this.#load) l.fill(0);
    this.events.length = 0;
  }

  /**
   * @param {number} dt
   * @param {import('./vehicle.js').Vehicle} car already stepped this tick, its events not yet cleared
   * @param {import('../types').NavInput} nav
   * @param {{mud:boolean, door:boolean}} options
   */
  step(dt, car, nav, options) {
    // gravity plus the shove from the car, as felt inside
    const pull = car.gravity ?? 9.81;
    vset(_g, 0, -pull, 0); qrotInv(_g, car.quat, _g);
    vset(_felt, _g.x - car.acc.x, _g.y - car.acc.y, _g.z - car.acc.z);
    let knock = 0;
    for (const e of car.events) {
      if (e.type === 'impact') {
        knock = Math.max(knock, e.speed);
        if (e.what !== 'ground' && e.speed > 2.5) this.crack = clamp01(this.crack + (e.speed - 2) * 0.06 * (e.dir.z < -0.3 ? 1 : 0.35));
        if (options.door && this.door.latched && e.speed > 3 && this.rng.chance(e.dir.x > 0.3 ? 0.6 : 0.25)) this._popDoor(2 + e.speed * 0.4);
      } else if (e.type === 'land') knock = Math.max(knock, e.speed * 0.55);
    }
    this._tablet(dt, car, nav, knock);
    this._door(dt, car, nav, options.door);
    this.#rules = GLASS[car.stage?.place?.glass] || null;
    this._splash(dt, car, options.mud);
    this._settle(dt, car.speed);
    this._wipers(dt, nav);
    this._dangle(dt, car);
  }

  // ---------------------------------------------------------------- tablet
  _tablet(dt, car, nav, knock) {
    const t = this.tablet;
    if (t.lost) return;
    if (nav.toggleTablet) {
      if (t.held) { this._letGo(false); } else if (!t.reaching) {
        t.reaching = true; t.reach = 0;
        this.reachTime = clamp(0.2 + 0.55 * vdist(t.pos, CABIN.tabletHold), 0.25, 0.95);
      }
    }
    if (t.reaching) {
      t.reach = Math.min(1, t.reach + dt / this.reachTime);
      if (t.reach >= 1) {
        t.reaching = false; t.reach = 0; t.held = true; t.grip = 0.75;
        this.events.push({ type: 'tabletGrab' });
      }
    }
    if (t.held) {
      const shove = Math.hypot(car.acc.x, car.acc.y * 0.5, car.acc.z);
      // on tarmac a corner pushes harder, all the time. Arms get used to that
      const firm = 6 * Math.max(1, car.stage?.place?.surfaces?.gravel?.grip ?? 1);
      t.grip += (shove > firm ? -(shove - firm) * 0.17 : 0.4) * dt;
      if (knock > 2.4) t.grip -= (knock - 1.4) * 0.19;
      t.grip = Math.min(1, t.grip);
      if (this.door.grabbed && knock > 2) t.grip -= 0.25;       // only one hand on it
      if (t.grip <= 0) { t.grip = 0; this._letGo(true); } else {
        // arms are springs
        const k = 170, c = 21;
        for (const a of /** @type {('x'|'y'|'z')[]} */ (['x', 'y', 'z'])) {
          t.vel[a] += ((CABIN.tabletHold[a] - t.pos[a]) * k - t.vel[a] * c - car.acc[a] * 0.55) * dt;
          t.pos[a] += t.vel[a] * dt;
        }
        qeuler(_q1, CABIN.tabletHoldYaw + t.vel.x * 0.08, CABIN.tabletHoldPitch + t.vel.y * 0.12, -t.vel.x * 0.1);
        qconj(_q2, t.quat); qmul(_q2, _q1, _q2);                 // rotation still to go
        const s = _q2.w < 0 ? -1 : 1;
        t.angVel.x += (_q2.x * s * 2 * 260 - t.angVel.x * 26) * dt;
        t.angVel.y += (_q2.y * s * 2 * 260 - t.angVel.y * 26) * dt;
        t.angVel.z += (_q2.z * s * 2 * 260 - t.angVel.z * 26) * dt;
        qintegrate(t.quat, t.angVel, dt);
        return;
      }
    }
    for (let i = 0; i < 2; i++) this._loose(dt / 2);
  }

  _letGo(thrown) {
    const t = this.tablet, r = this.rng;
    t.held = false; t.reaching = false; t.reach = 0;
    if (thrown) {
      vaddS(t.vel, t.vel, _felt, 0.05);
      t.vel.x += r.range(-0.6, 0.6); t.vel.y += r.range(0.3, 1.1); t.vel.z += r.range(-0.7, 0.2);
      vset(t.angVel, r.range(-9, 9), r.range(-6, 6), r.range(-9, 9));
    } else { t.vel.y -= 0.2; vset(t.angVel, r.range(-0.6, 0.2), 0, r.range(-0.5, 0.5)); }
    this.events.push({ type: 'tabletDrop', thrown });
  }

  /** One small step of a brick sliding about in a box. Eight corners, simple impulses. */
  _loose(dt) {
    const t = this.tablet;
    vaddS(t.vel, t.vel, _felt, dt);
    const sp = vlen(t.vel); if (sp > 9) { t.vel.x *= 9 / sp; t.vel.y *= 9 / sp; t.vel.z *= 9 / sp; }
    vaddS(t.pos, t.pos, t.vel, dt);
    qintegrate(t.quat, t.angVel, dt);
    const doorway = this.door.angle > 0.22 && this.doorSince > 4;         // not before anybody has had the time to shut it
    let hit = 0;
    for (let c = 0; c < 8; c++) {
      vset(_a, (c & 1 ? 1 : -1) * HALF[0], (c & 2 ? 1 : -1) * HALF[1], (c & 4 ? 1 : -1) * HALF[2]);
      qrot(_a, t.quat, _a);
      const x = t.pos.x + _a.x, y = t.pos.y + _a.y, z = t.pos.z + _a.z;
      const open = doorway && y > 0.3 && z > CABIN.doorHinge.z + 0.1 && z < 0.45;
      // room walls
      if (y < CABIN.floorY) hit = Math.max(hit, this._bump(0, 1, 0, CABIN.floorY - y, 0.5));
      if (y > 1.29) hit = Math.max(hit, this._bump(0, -1, 0, y - 1.29, 0.3));
      if (x < -CABIN.wallX) hit = Math.max(hit, this._bump(1, 0, 0, -CABIN.wallX - x, 0.35));
      if (x > CABIN.wallX && !open) hit = Math.max(hit, this._bump(-1, 0, 0, x - CABIN.wallX, 0.35));
      if (z < CABIN.firewallZ) hit = Math.max(hit, this._bump(0, 0, 1, CABIN.firewallZ - z, 0.35));
      if (z > CABIN.backZ) hit = Math.max(hit, this._bump(0, 0, -1, z - CABIN.backZ, 0.35));
      // sloping toe board at the front of the footwell: without it the tablet slides out of sight under the dash
      const behindToe = (y - 0.16) * TOE.y + (z + 0.573) * TOE.z;
      if (y < 0.45 && behindToe < 0) hit = Math.max(hit, this._bump(0, TOE.y, TOE.z, -behindToe, 0.4));
      // sloping windscreen
      const inGlass = (y - CABIN.screenBaseY) * SLOPE.z + (CABIN.screenBaseZ - z) * SLOPE.y;
      if (y > CABIN.screenBaseY && inGlass > 0) hit = Math.max(hit, this._bump(0, -SLOPE.z, SLOPE.y, inGlass, 0.25));
      for (const b of BOXES) {
        if (x <= b[0] || x >= b[1] || y <= b[2] || y >= b[3] || z <= b[4] || z >= b[5]) continue;
        // leave through the nearest face, favouring the top because that is where things land
        const dx0 = x - b[0], dx1 = b[1] - x, dy1 = (b[3] - y) * 0.6, dy0 = y - b[2] + 0.02, dz0 = z - b[4], dz1 = b[5] - z;
        const m = Math.min(dx0, dx1, dy1, dy0, dz0, dz1);
        if (m === dy1) hit = Math.max(hit, this._bump(0, 1, 0, b[3] - y, b[6]));
        else if (m === dx0) hit = Math.max(hit, this._bump(-1, 0, 0, dx0, b[6]));
        else if (m === dx1) hit = Math.max(hit, this._bump(1, 0, 0, dx1, b[6]));
        else if (m === dz0) hit = Math.max(hit, this._bump(0, 0, -1, dz0, b[6]));
        else if (m === dz1) hit = Math.max(hit, this._bump(0, 0, 1, dz1, b[6]));
        else hit = Math.max(hit, this._bump(0, -1, 0, dy0 - 0.02, b[6]));
      }
    }
    const calm = Math.exp(-0.6 * dt); t.angVel.x *= calm; t.angVel.y *= calm; t.angVel.z *= calm;
    if (hit > 0.9 && !(this.hitQuiet > 0)) { this.events.push({ type: 'tabletHit', speed: hit }); this.hitQuiet = 0.12; }
    this.hitQuiet = (this.hitQuiet || 0) - dt;
    if (t.pos.x > 0.98 || t.pos.x < -1.4 || t.pos.y < -0.4) {
      t.lost = true; t.reaching = false;
      this.events.push({ type: 'tabletLost' });
    }
  }
  /** Contact at arm _a with inward normal n. Returns how hard it hit. */
  _bump(nx, ny, nz, depth, friction) {
    const t = this.tablet;
    t.pos.x += nx * depth * 0.35; t.pos.y += ny * depth * 0.35; t.pos.z += nz * depth * 0.35;
    vcross(_c, t.angVel, _a); _c.x += t.vel.x; _c.y += t.vel.y; _c.z += t.vel.z;
    const into = -(_c.x * nx + _c.y * ny + _c.z * nz);
    if (into <= 0) return 0;
    vset(_n, nx, ny, nz);
    const bounce = into > 0.6 ? 1.28 : 1;
    this._kick(_n, into * bounce);
    vaddS(_c, _c, _n, into); const s = vlen(_c);
    if (s > 1e-4) { _c.x /= -s; _c.y /= -s; _c.z /= -s; this._kick(_c, Math.min(s, into * bounce * friction + 0.004)); }
    return into;
  }
  _kick(d, dv) {
    const t = this.tablet, I = 0.006;          // radius of gyration squared, one number is plenty
    vcross(_x, _a, d);
    const j = dv / (1 + vdot(_x, _x) / I) ;
    vaddS(t.vel, t.vel, d, j); vaddS(t.angVel, t.angVel, _x, j / I);
  }

  // ---------------------------------------------------------------- door
  _popDoor(speed) {
    const d = this.door;
    d.latched = false; d.vel = speed; d.angle = 0.03; this.doorSince = 0;
    this.doorStrain = 0; this.doorPops++;
    this.doorLimit = this.rng.range(0.9, 1.6);
    this.doorRest = this.rng.range(15, 28);       // it behaves for a while after being slammed: a joke needs time to be forgotten
    this.events.push({ type: 'doorOpen' });
  }
  _door(dt, car, nav, enabled) {
    const d = this.door;
    d.grabbed = false;
    if (d.latched) {
      this.doorHold = 0;
      if (!enabled) return;
      this.doorRest -= dt;
      if (this.doorRest > 0) return;
      const shove = -car.acc.x;                 // turning left throws the door (on the right) outward
      const twist = clamp(car.angVel.y / 0.5, 0, 1.4) ** 2;      // tight corners flex the shell: it picks the hardest lefts
      this.doorStrain = Math.max(0, this.doorStrain + (shove > DOOR_STRAIN ? (shove - DOOR_STRAIN) * twist * dt : -0.5 * dt));
      if (this.doorStrain > this.doorLimit) this._popDoor(2.6);
      return;
    }
    this.doorSince += dt;
    const L = CABIN.doorLength, v = Math.max(0, car.speed);
    let acc = (1.5 / L) * (-car.acc.x * Math.cos(d.angle) + car.acc.z * Math.sin(d.angle));
    acc -= 7.5 * (v / 20) ** 2 * Math.sin(d.angle * 1.2 + 0.05);     // the wind wants it shut, but never quite manages
    acc -= d.vel * 1.4;
    if (nav.doorTarget !== null && !this.tablet.reaching && !this.knobHeld) {
      d.grabbed = true;
      acc += (Math.max(-0.05, nav.doorTarget) - d.angle) * 95 - d.vel * 9;
    }
    d.vel = clamp(d.vel + acc * dt, -9, 9);
    d.angle += d.vel * dt;
    if (d.angle > CABIN.doorMaxAngle) { if (d.vel > 1.5) this.events.push({ type: 'doorBang', speed: d.vel }); d.angle = CABIN.doorMaxAngle; d.vel *= -0.35; }
    if (d.angle < 0) {
      const slam = -d.vel;
      if (d.grabbed && (slam > 1.1 || (this.doorHold += dt) > 0.12)) {
        d.latched = true; d.angle = 0; d.vel = 0; this.doorStrain = 0;
        this.events.push({ type: 'doorShut', speed: Math.max(slam, 1.5) });
      } else {
        if (slam > 0.8) this.events.push({ type: 'doorBang', speed: slam });
        d.angle = 0; d.vel = d.grabbed ? 0 : slam * 0.45;
      }
    }
  }

  // ---------------------------------------------------------------- mud, or whatever this country throws at the glass
  _splash(dt, car, enabled) {
    this.splashWait -= dt;
    if (!enabled || this.splashWait > 0) return;
    const l = car.wheels[0], r = car.wheels[1];
    // some places are filthy off the road as well
    const also = car.stage?.place?.dirty, dirt = (w) => (!w.contact ? 0 : w.surface === 'mud' ? 1 : also?.[w.surface] ?? 0);
    const inL = dirt(l), inR = dirt(r), filth = Math.max(inL, inR);
    const v = Math.hypot(car.vel.x, car.vel.z);
    if (!filth || v < 4) return;
    this.splashWait = 0.07 / filth;
    const amount = smoothstep(3, 17, v) * (inL && inR ? 1 : 0.6) * filth;
    if (this.#rules) { this._stick(thrown(this.#rules, this.rng, amount, inL ? 0 : 0.35, inR ? 1 : 0.65), amount); return; }
    const splats = [], rng = this.rng, count = 2 + Math.round(amount * 7);
    for (let i = 0; i < count; i++) {
      const side = inL && inR ? rng.next() : inL ? rng.next() * 0.65 : 0.35 + rng.next() * 0.65;
      const big = rng.chance(0.45);
      splats.push({ u: clamp01(side), v: clamp01(0.08 + rng.next() * 0.95), r: (big ? rng.range(0.07, 0.14) : rng.range(0.015, 0.05)) * (0.6 + 0.5 * amount), a: rng.range(0.75, 1), seed: rng.int(65536) });
    }
    this._stick(splats, amount);
  }
  _stick(splats, amount) {
    const rules = this.#rules, { grid } = this.mud;
    if (rules) {
      const veil = rules.veil * amount;
      for (let g = 0; veil && g < grid.length; g++) if (grid[g] < rules.full) grid[g] += veil * (rules.full - grid[g]);
    }
    for (const s of splats) {
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
        const du = (i + 0.5) / NU - s.u, dv = ((j + 0.5) / NV - s.v) * ASPECT;
        const g = j * NU + i, k = rules ? under(rules, s.r, Math.hypot(du, dv)) : 1 - smoothstep(s.r * 0.6, s.r * 1.15, Math.hypot(du, dv));
        // clouds of dust add up, lumps lie on top of each other
        if (k > 0) grid[g] = rules?.splash.soft === 1 ? Math.max(grid[g], grid[g] + k * s.a * (rules.full - grid[g])) : Math.max(grid[g], k * s.a);
      }
    }
    this._measure();
    this.events.push({ type: 'splash', amount, splats });
  }
  /** Something from above: few, big, and well aimed. amount 0..1 */
  hit(amount) {
    const rules = this.#rules;
    if (rules) { this._stick(rules.drop ? dropped(rules, this.rng, amount) : thrown(rules, this.rng, amount, 0.05, 0.95), amount); return; }
    const splats = [], { rng } = this, first = rng.chance(0.6) ? 0.26 : 0.72;      // right in front of one of you
    for (let i = 0, n = 1 + Math.round(amount * 3); i < n; i++) {
      const u = i ? rng.range(0.1, 0.9) : first + rng.range(-0.05, 0.05);
      splats.push({ u, v: rng.range(0.38, 0.8), r: rng.range(0.09, 0.17) * (0.6 + 0.6 * amount) * (i ? 0.7 : 1), a: 1, seed: rng.int(65536) });
      for (let k = 0; k < 3; k++) splats.push({ u: clamp01(u + rng.range(-0.16, 0.16)), v: clamp01(rng.range(0.15, 0.95)), r: rng.range(0.012, 0.035), a: 0.9, seed: rng.int(65536) });
    }
    this._stick(splats, amount);
  }
  /** Rain, snow, dust in the air: it settles everywhere, a little at a time, and there are no splashes to tell anybody about. rate: share of a clean screen covered in a second */
  weather(dt, rate) {
    this.settling = (this.settling || 0) + dt;
    if (this.settling < 0.1) return;
    const add = rate * this.settling, { grid } = this.mud, { rng } = this, rules = this.#rules, full = rules?.full ?? 0.92;
    this.settling = 0;
    for (let g = 0; g < grid.length; g++) if (!rules || grid[g] < full) grid[g] = Math.min(full, grid[g] + add * (1 - grid[g]) * rng.range(0.2, 1.8));
    this._measure();
  }
  /** Snow melts, water runs, leaves blow away: ten times a second is plenty. Mud stays where it is. */
  _settle(dt, speed) {
    const rules = this.#rules;
    if (!rules || (this.#idle += dt) < 0.1) return;
    if (this.mud.cover > 0 && left(rules, this.mud.grid, this.#idle, speed, this.rng)) this._measure();
    this.#idle = 0;
  }
  _measure() {
    const m = this.mud, [pa, pb] = this.polar; let all = 0, dr = 0, drW = 0, nv = 0, nvW = 0, can = 0, canW = 0;
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const u = (i + 0.5) / NU, v = (j + 0.5) / NV, x = m.grid[j * NU + i];
      all += x;
      // people look through the middle of their own half, a bit below the centre
      const wd = Math.exp(-(((u - 0.26) / 0.17) ** 2) - ((v - 0.42) / 0.3) ** 2), wn = Math.exp(-(((u - 0.74) / 0.17) ** 2) - ((v - 0.42) / 0.3) ** 2);
      dr += x * wd; drW += wd; nv += x * wn; nvW += wn;
      const g = j * NU + i;
      if ((pa.ok[g] && pa.ang[g] >= 0 && pa.ang[g] < WIPER_SWEEP) || (pb.ok[g] && pb.ang[g] >= 0 && pb.ang[g] < WIPER_SWEEP)) { can += x; canW++; }
    }
    m.cover = all / (NU * NV); m.driverCover = dr / drW; m.navCover = nv / nvW; m.wipeable = can / canW;
  }

  _wipers(dt, nav) {
    const w = this.wiper;
    this.knobHeld = nav.holdKnob && !this.tablet.held && !this.tablet.reaching;
    // let go half way and the blades stop where they are, unless the glass is already clean: then they go home
    w.running = this.knobHeld || (w.phase > 0 && this.mud.wipeable < 0.08);
    if (!w.running) return;
    const before = w.phase;
    w.phase += dt / WIPE_CYCLE;
    if (before < 0.5 && w.phase >= 0.5) this.events.push({ type: 'wiperTurn' });
    if (w.phase >= 1) { this.events.push({ type: 'wiperTurn' }); w.phase = this.knobHeld ? w.phase - 1 : 0; }
    const a0 = w.angle;
    w.angle = (0.5 - 0.5 * Math.cos(w.phase * Math.PI * 2)) * WIPER_SWEEP;
    const lo = Math.min(a0, w.angle), hi = Math.max(a0, w.angle);
    if (hi - lo < 1e-5) return;
    let changed = false;
    if (this.#rules) {
      for (let i = 0; i < WIPERS.length; i++) if (this._stroke(this.#rules, this.polar[i], this.#load[i], lo, hi)) changed = true;
      if ((before < 0.5 && w.phase >= 0.5) || w.phase < before) for (let i = 0; i < WIPERS.length; i++) this._turn(this.#rules, this.polar[i], this.#load[i], w.phase >= 0.5);
      if (changed) this._measure();
      return;
    }
    for (const p of this.polar) for (let g = 0; g < p.ang.length; g++) {
      if (p.ok[g] && p.ang[g] >= lo && p.ang[g] < hi && this.mud.grid[g] > 0) { this.mud.grid[g] *= WIPE_KEEP; if (this.mud.grid[g] < 0.03) this.mud.grid[g] = 0; changed = true; }
    }
    if (changed) this._measure();
  }

  /** One blade goes from angle lo to hi, or back. It takes, it carries, and with some kinds it gives back. */
  _stroke(rules, { ang, ok, ring }, load, lo, hi) {
    const { grid } = this.mud;
    let changed = false;
    if (rules.smear[1]) {                                // it creeps along the rubber, and clean glass wipes that in its turn
      for (let r = 1; r < RINGS; r++) load[r] = Math.max(load[r], load[r - 1] * SPREAD);
      for (let r = RINGS - 1; r--;) load[r] = Math.max(load[r], load[r + 1] * SPREAD);
      for (let r = 0; r < RINGS; r++) load[r] *= Math.exp(-0.1 * (hi - lo));
    }
    for (let g = 0; g < ang.length; g++) {
      if (ang[g] < lo || ang[g] >= hi || ring[g] > RINGS) continue;
      const r = Math.min(ring[g], RINGS - 1), x = grid[g];
      let y;
      if (!ok[g]) y = Math.max(x, load[r] * rules.heap * 0.6);                     // squeezed off the tip
      else {
        load[r] = Math.max(load[r], x);
        y = Math.max(kept(rules, x), smeared(rules, load[r]));
      }
      if (y !== x) { grid[g] = y; changed = true; }
    }
    return changed;
  }
  /** The blade turns back and leaves lying what it was pushing. At the bottom that is off the glass. */
  _turn(rules, { ang, ok, ring }, load, top) {
    const { grid } = this.mud;
    for (let g = 0; top && rules.heap && g < ang.length; g++) {
      const over = ang[g] - WIPER_SWEEP;
      if (over >= 0 && over < 0.3 && ok[g]) grid[g] = Math.max(grid[g], load[ring[g]] * rules.heap * (1 - 0.5 * (over / 0.3)));
    }
    for (let r = 0; r < RINGS; r++) load[r] *= rules.smear[1] ? 0.5 : 0;       // half of what smears stays on the rubber
  }

  _dangle(dt, car) {
    const d = this.dangle, L = 0.12, pull = car.gravity ?? 9.81;
    d.vx += ((-pull * Math.sin(d.x) + car.acc.z) / L - d.vx * 1.6) * dt;
    d.vz += ((-pull * Math.sin(d.z) - car.acc.x) / L - d.vz * 1.6) * dt;
    d.vx = clamp(d.vx, -25, 25); d.vz = clamp(d.vz, -25, 25);
    d.x = clamp(d.x + d.vx * dt, -1.3, 1.3); d.z = clamp(d.z + d.vz * dt, -1.3, 1.3);
  }
}

// which way the toe board faces: up and back
const TOE = { y: 0.698, z: 0.716 };
// unit vector running up the glass, in the y-z plane
const SLOPE = (() => { const y = CABIN.screenTopY - CABIN.screenBaseY, z = CABIN.screenTopZ - CABIN.screenBaseZ, l = Math.hypot(y, z); return { y: y / l, z: z / l }; })();
const _g = v3(), _felt = v3(), _a = v3(), _c = v3(), _n = v3(), _x = v3(), _q1 = quat(), _q2 = quat();
