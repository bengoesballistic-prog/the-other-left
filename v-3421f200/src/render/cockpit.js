// The inside of the car, seen from both seats for the whole game.
//
// Everything is built in code at load time (see cockpit/*) and merged so that the fixed parts are a handful of draw
// calls. Coordinates are the car's body frame; positions come from src/core/layout.js.
import * as THREE from '../../vendor/three.module.js';
import { CABIN, screenPoint } from '../core/layout.js';
import { Rng, clamp, clamp01, damp, smoothstep, lerp } from '../core/math.js';
import { Batch, place, frame, rrect, box, lathe } from './cockpit/kit.js';
import { Atlas, stick } from './cockpit/atlas.js';
import { Lamps, Screens } from './cockpit/build.js';
import { cabinMaterial, glassMaterial, light } from './cockpit/material.js';
import { Daylight } from './cockpit/bake.js';
import { S } from './cockpit/palette.js';
import { DIALS, drawTicket } from './cockpit/prints.js';
import { buildDash, buildKnob } from './cockpit/dash.js';
import { buildControls, GATES } from './cockpit/controls.js';
import { buildShell } from './cockpit/shell.js';
import { buildCage } from './cockpit/cage.js';
import { buildSeats } from './cockpit/seats.js';
import { buildDoors } from './cockpit/doors.js';
import { buildOutside, WiperMesh } from './cockpit/outside.js';
import { buildClutter, MIRROR_FRAME, MIRROR_SIZE } from './cockpit/clutter.js';
import { drawRearView, drawSunStrip } from './cockpit/backdrops.js';

/** Turns the needles by rewriting their few vertices, so four dials cost one draw call. */
class Needles {
  constructor(faceMatrix, material) {
    const b = new Batch(); this.which = []; this.face = faceMatrix;
    DIALS.forEach((d, i) => {
      const from = b.n, big = d.r > 0.03, L = d.r * (big ? 0.86 : 0.8), w = big ? 0.0021 : 0.0012, st = { ...S.orange, glow: 0.55, dust: 0, wear: 0 };
      b.at(place(0, L * 0.5 - (big ? 0.006 : 0.002), 0.0036), () => box(b, w, L + (big ? 0.012 : 0.004), 0.0009, 0.0004, st, { cell: 1 }));
      b.at(place(0, 0, 0.001, Math.PI / 2), () => lathe(b, [[big ? 0.0068 : 0.0036, 0], [big ? 0.0068 : 0.0036, 0.0036], [big ? 0.0054 : 0.0028, 0.0048], [0, 0.005]], S.black, { seg: 18 }));
      for (let q = from; q < b.n; q++) this.which.push(i);
    });
    this.batch = b; this.base = Float32Array.from(b.pos); this.baseN = Float32Array.from(b.nor); this.material = material; this.at = DIALS.map((d) => d.a0); this.mesh = null;
  }
  build() { this.mesh = new THREE.Mesh(this.batch.geometry(), this.material); this.mesh.name = 'needles'; this.mesh.frustumCulled = false; this.write(); return this.mesh; }
  write() {
    const g = this.mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, B = this.base, M = this.baseN, e = this.face.elements;
    for (let i = 0; i < this.which.length; i++) {
      const k = this.which[i], d = DIALS[k], c = Math.cos(this.at[k]), s = Math.sin(this.at[k]), j = i * 3;
      const x = d.x + c * B[j] - s * B[j + 1], y = d.y + s * B[j] + c * B[j + 1], z = B[j + 2], u = c * M[j] - s * M[j + 1], v = s * M[j] + c * M[j + 1], w = M[j + 2];
      for (let q = 0; q < 3; q++) { P[j + q] = e[q] * x + e[4 + q] * y + e[8 + q] * z + e[12 + q]; N[j + q] = e[q] * u + e[4 + q] * v + e[8 + q] * w; }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  }
}

/**
 * @param {import('../types').RenderCtx} ctx  scene must be the CABIN scene (body frame, never moves)
 * @returns {import('../types').RenderModule & { group: any, parts: Record<string, any>, stats: any, tuneSun(sun: any): void }}
 */
export function createCockpit(ctx) {
  const t0 = performance.now();
  const root = new THREE.Group(); root.name = 'cockpit';
  const atlas = new Atlas(ctx.quality && ctx.quality.level === 'low' ? 1024 : 2048);
  const solid = new Batch(), print = new Batch(), glass = new Batch(), body = new Batch(), moving = [];
  /** @type {import('./cockpit/build.js').Kit} */
  const kit = {
    solid, print, glass, body, atlas, lamps: new Lamps(atlas), screens: new Screens(), rng: new Rng(86), mirrors: [],
    part(name, at, fill, o = {}) {
      const p = { name, at, solid: new Batch(), print: new Batch(), glass: new Batch(), turn: new THREE.Group(), daylight: o.daylight, mirrors: [] };
      fill(p.solid, p.print, p.glass, p.mirrors); p.turn.name = name; moving.push(p);
      return p.turn;
    },
  };

  // --- build ---
  const count = {}, tally = (name, fn) => { const n = solid.triangles, t = performance.now(), r = fn(); count[name] = [solid.triangles - n, Math.round(performance.now() - t)]; return r; };
  tally('shell', () => buildShell(kit));
  const dash = tally('dash', () => buildDash(kit));
  const controls = tally('controls', () => buildControls(kit));
  tally('cage', () => buildCage(kit));
  tally('seats', () => buildSeats(kit));
  const doors = tally('doors', () => buildDoors(kit));
  const outside = tally('outside', () => buildOutside(kit));
  const clutter = tally('clutter', () => buildClutter(kit));
  const K = CABIN.knob;
  const knob = kit.part('wiperKnob', place(K.x, K.y, K.z), (s, p) => buildKnob(s, p, atlas));
  { // the scrutineer's ticket, stuck inside the glass on the navigator's side
    const pic = atlas.add(0.084, 0.056, drawTicket, 1.1), q = screenPoint(0.905, 0.115);
    print.at(frame([q.x, q.y - 0.002, q.z + 0.0025], [1, 0, -0.16], [0, 0.61, 0.793]), () => stick(print, pic, { ...S.print, dust: 0.05 }));
  }
  const t1 = performance.now();

  // --- light it ---
  const sky = new Daylight();
  sky.block(solid);
  for (const p of moving) if (p.name === 'passengerDoor') sky.block(p.solid, p.at);
  const list = [{ batch: solid }, { batch: print }, { batch: glass }, { batch: body }, { batch: kit.lamps.batch }];
  for (const p of moving) for (const b of [p.solid, p.print, p.glass]) if (b.n) list.push({ batch: b, matrix: p.at });
  const needles = new Needles(dash.faceMatrix, null); list.push({ batch: needles.batch, matrix: new THREE.Matrix4().multiplyMatrices(dash.faceMatrix, place(0, 0, 0.004)) });
  sky.light(list);
  const t2 = performance.now();

  // --- meshes ---
  const tex = atlas.finish(), mat = cabinMaterial(), decal = cabinMaterial({ atlas: tex }), pane = glassMaterial({ film: 0.13 }), textures = [tex];
  let triangles = 0;
  const mesh = (b, m, name, { cast = false, order = 0, parent = root } = {}) => {
    if (!b.n) return null;
    const o = new THREE.Mesh(b.geometry(), m); o.name = name; o.castShadow = cast; o.receiveShadow = true; o.renderOrder = order; parent.add(o); triangles += b.triangles; return o;
  };
  mesh(solid, mat, 'interior', { cast: true }); mesh(body, mat, 'bodywork', { cast: true });
  mesh(print, decal, 'lettering', { order: 1 }); mesh(glass, pane, 'sideGlass', { order: 6 });
  for (const p of moving) {
    const holder = new THREE.Group(); p.at.decompose(holder.position, holder.quaternion, holder.scale); holder.add(p.turn); root.add(holder);
    const own = p.daylight, m = own ? cabinMaterial({ daylight: own }) : mat, d = own ? cabinMaterial({ atlas: tex, daylight: own }) : decal, g = own ? glassMaterial({ film: 0.13, daylight: own }) : pane;
    mesh(p.solid, m, p.name + 'Body', { cast: true, parent: p.turn }); mesh(p.print, d, p.name + 'Lettering', { order: 1, parent: p.turn }); mesh(p.glass, g, p.name + 'Glass', { order: 6, parent: p.turn });
  }
  needles.material = mat; root.add(needles.build()); triangles += needles.batch.triangles;
  const wipers = new WiperMesh(mat); root.add(wipers.mesh); triangles += wipers.mesh.geometry.index.count / 3;
  const lampMesh = kit.lamps.build(tex); lampMesh.renderOrder = 2; root.add(lampMesh); root.add(kit.screens.build());

  // Mirror glass. Texture coordinates are plain (0,0 bottom left as you look at it), so a camera looking back has to be
  // flipped left to right by whoever renders it. Give this mesh a new material and the door mirrors pick it up too.
  const mirrorTex = drawRearView(); textures.push(mirrorTex);
  const mg = new THREE.ShapeGeometry(rrect(MIRROR_SIZE.w, MIRROR_SIZE.h, 0.017), 8);
  { const P = mg.attributes.position, U = mg.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, 0.5 + P.getX(i) / MIRROR_SIZE.w, 0.5 + P.getY(i) / MIRROR_SIZE.h); }
  const mirror = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ map: mirrorTex, color: 0xd8d8d8 })); mirror.name = 'mirrorGlass';
  const mirrorHold = new THREE.Group(); MIRROR_FRAME.decompose(mirrorHold.position, mirrorHold.quaternion, mirrorHold.scale); mirrorHold.translateZ(0.0012); mirrorHold.add(mirror); root.add(mirrorHold);

  // the door mirrors show the outer slices of the same picture
  const doorMirrors = [];
  for (const p of moving) for (const q of p.mirrors || []) doorMirror(q, p.turn);
  for (const q of kit.mirrors) doorMirror(q, root);
  function doorMirror({ matrix, w, h, side }, parent) {
    const g = new THREE.ShapeGeometry(rrect(w, h, 0.014), 6), P = g.attributes.position, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) U.setXY(i, 0.5 + side * 0.3 + (P.getX(i) / w) * 0.36, 0.52 + (P.getY(i) / h) * 0.8);
    const m = new THREE.Mesh(g, mirror.material); m.name = 'doorMirrorGlass'; matrix.decompose(m.position, m.quaternion, m.scale); parent.add(m); doorMirrors.push(m);
  }

  // sun strip across the top of the glass, lettered for people outside
  const stripTex = drawSunStrip(); textures.push(stripTex);
  { const g = new THREE.PlaneGeometry(1, 1, 24, 2), P = g.attributes.position, U = g.attributes.uv, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) { const u = U.getX(i), v = 0.905 + U.getY(i) * 0.1, q = screenPoint(u, v); P.setXYZ(i, q.x, q.y - 0.0016, q.z + 0.0012); N.setXYZ(i, 0, -0.793, 0.61); U.setX(i, 1 - u); }
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: stripTex, transparent: true, roughness: 0.55, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 0.25 })); m.name = 'sunStrip'; m.renderOrder = 7; m.receiveShadow = true; root.add(m); }
  ctx.scene.add(root);

  // --- live state ---
  const st = { speed: 0, rpm: 0, temp: 0.1, gear: 0, shift: 1, from: [0, 0], to: [0, 0], hand: 0, brake: 0, gas: 0, clutch: 0, knob: 0, spin: 0, spinV: 0, swayX: 0, swayZ: 0, svx: 0, svz: 0, nodX: 0, nodZ: 0, nvx: 0, nvz: 0, blink: 0, first: true };
  let sun = null; const dir = new THREE.Vector3();
  const findSun = () => { ctx.scene.traverse((o) => { if (!sun && o.isDirectionalLight) sun = o; }); if (sun) api.tuneSun(sun); };

  /** Sunlight through each window, bounced off a dusty interior. */
  function fill() {
    if (!sun) findSun(); if (!sun) return;
    dir.copy(sun.position).sub(sun.target.position).normalize();
    const front = 0.8 * Math.max(0, dir.y * 0.793 - dir.z * 0.61), side = 0.62 * Math.max(0, Math.abs(dir.x) * 0.93 + dir.y * 0.37 * 0.6), back = 0.5 * Math.max(0, dir.y * 0.75 + dir.z * 0.66);
    const E = sun.intensity * (front + side + back);
    light.uFill.value.copy(sun.color).multiplyScalar(0.02 + E * 0.055);
    light.uRoom.value.setRGB(0.02 + E * 0.011, 0.017 + E * 0.0085, 0.013 + E * 0.0055);
  }

  const stats = { triangles: Math.round(triangles), count, byPart: Object.fromEntries([['interior', solid.triangles], ['body', body.triangles], ['print', print.triangles], ...moving.map((p) => [p.name, p.solid.triangles + p.print.triangles])]), build: { model: t1 - t0, light: t2 - t1, total: 0 }, atlasPxPerMetre: Math.round(atlas.used) };
  /** @type {any} */
  const api = {
    group: root, stats,
    /** moving parts by name: steeringWheel, gearLever, handbrake, wiperKnob, passengerDoor, freshener, aerial, brake, throttle, clutch */
    parts: Object.fromEntries(moving.map((p) => [p.name, p.turn])),
    /**
     * createLights() is tuned for a landscape: its bias would let sunlight leak in behind every switch and tube. Five
     * millimetres is enough in here, whatever depth range the light covers. Called by itself on the first update.
     */
    tuneSun(s) { const c = s.shadow.camera; s.shadow.bias = -0.005 / (c.far - c.near); s.shadow.normalBias = 0.0035; s.shadow.radius = 1.6; },

    /** @param {number} dt @param {import('../types').Run} run @param {import('../types').ViewState} view */
    update(dt, run, view) {
      dt = Math.min(dt, 0.1); const { car, cabin } = run, t = view.time, moving1 = clamp01(Math.abs(car.speed) / 12), snap = st.first; st.first = false;
      const to = (a, b, r) => (snap ? b : damp(a, b, r, dt));
      controls.wheel.rotation.z = car.steerAngle * 7;
      // dials: heavy needles, a little drunk
      st.speed = to(st.speed, Math.abs(car.speed) * 3.6, 7); st.rpm = to(st.rpm, car.rpm, 16); st.temp = to(st.temp, 0.56 + car.damage * 0.4, snap ? 1 : 0.03);
      const shake = Math.sin(t * 91) * 0.006 + Math.sin(t * 37) * 0.004 * moving1, val = [st.speed / 200, st.rpm / 8000, st.temp, 0.34 + 0.02 * Math.sin(t * 0.7) - 0.012 * car.acc.x * 0.2];
      DIALS.forEach((d, i) => { needles.at[i] = d.a0 + (d.a1 - d.a0) * clamp(val[i], -0.01, 1.03) + shake * (i < 2 ? 1.6 : 1); });
      needles.write();
      // lamps
      st.blink = (st.blink + dt * 3.2) % 1; const L = kit.lamps, open = !cabin.door.latched;
      L.set('HAND', car.handbrake || run.phase === 'ready' ? 1 : 0); L.set('DOOR', open && st.blink < 0.55 ? 1 : 0); L.set('OIL', car.rpm < 500 ? 1 : 0); L.set('BATT', 0.32); L.set('TREE', run.phase === 'wrecked' || cabin.crack > 0.55 ? 1 : 0);
      L.set('PILOT1', 1); L.set('PILOT2', cabin.wiper.running ? 1 : 0.0); L.set('PILOT3', open ? 1 : 0);
      kit.screens.update(dt, view.radioTitle, view.radioLevel, run.s - run.stage.startS);
      // wiper knob and wipers
      st.knob = to(st.knob, cabin.knobHeld ? 1 : 0, 16); knob.rotation.z = lerp(0.72, -0.95, st.knob) + (cabin.knobHeld ? Math.sin(t * 60) * 0.012 : 0);
      wipers.set(cabin.wiper.angle);
      // gear lever goes through neutral on its way
      if (car.gear !== st.gear) { st.from = [controls.lever.rotation.z, controls.lever.rotation.x]; st.to = GATES[car.gear] || GATES[0]; st.gear = car.gear; st.shift = snap ? 1 : 0; }
      st.shift = Math.min(1, st.shift + dt / 0.2);
      { const a = smoothstep(0, 0.45, st.shift), b = smoothstep(0.55, 1, st.shift), buzz = Math.sin(t * 73) * 0.004 * (0.4 + car.rpm / 6000);
        controls.lever.rotation.x = st.from[1] * (1 - a) + st.to[1] * b + buzz; controls.lever.rotation.z = lerp(st.from[0], st.to[0], smoothstep(0.35, 0.65, st.shift)) + buzz * 0.6; }
      st.hand = to(st.hand, car.handbrake ? 1 : 0, 18); controls.handbrake.rotation.x = st.hand * 0.46;
      st.brake = to(st.brake, car.brake, 20); st.gas = to(st.gas, car.throttle, 20); st.clutch = to(st.clutch, st.shift < 0.8 ? 1 : 0, 24);
      controls.pedals.brake.rotation.x = st.brake * 0.2; controls.pedals.throttle.rotation.x = st.gas * 0.24; controls.pedals.clutch.rotation.x = st.clutch * 0.3;
      // door
      doors.door.rotation.y = cabin.door.angle; doors.daylight.value = smoothstep(0.05, 0.7, cabin.door.angle) * 0.85;
      // things on strings and springs
      const d = cabin.dangle; st.spinV += (-st.spin * 14 - st.spinV * 0.9 + (d.vx * 1.4 - d.vz) * 1.2) * dt; st.spin += st.spinV * dt;
      // the moose nods harder than the mirror toy swings
      st.nvx += (-st.nodX * 190 - st.nvx * 4 + (car.acc.z + 2.2 * moving1 * Math.sin(t * 27)) * 9) * dt; st.nvz += (-st.nodZ * 190 - st.nvz * 4 + (car.acc.x + 1.6 * moving1 * Math.sin(t * 21 + 2)) * 9) * dt;
      st.nodX = clamp(st.nodX + st.nvx * dt, -0.6, 0.6); st.nodZ = clamp(st.nodZ + st.nvz * dt, -0.6, 0.6); clutter.mascot.rotation.set(st.nodX * -1, 0.05 * Math.sin(t * 1.3), st.nodZ);
      clutter.freshener.rotation.set(d.x, st.spin * 0.8 + 0.12 * Math.sin(t * 0.9), d.z, 'XZY');
      const k = 210, c = 3.2; st.svx += (-st.swayX * k - st.svx * c + (car.acc.z + 1.4 * moving1 * Math.sin(t * 23)) * 4 + car.speed * 0.9) * dt; st.svz += (-st.swayZ * k - st.svz * c - (car.acc.x + 1.4 * moving1 * Math.sin(t * 19 + 1)) * 4) * dt;
      st.swayX = clamp(st.swayX + st.svx * dt, -0.5, 0.5); st.swayZ = clamp(st.swayZ + st.svz * dt, -0.5, 0.5); outside.aerial.rotation.set(st.swayX, 0, st.swayZ);
      for (const m of doorMirrors) if (m.material !== mirror.material) m.material = mirror.material;
      const rough = 0.0016 * (0.3 + moving1); mirror.rotation.set(Math.sin(t * 83) * rough, Math.sin(t * 61 + 2) * rough, 0);
      fill();
    },
    reset() { st.first = true; st.spin = st.spinV = st.swayX = st.swayZ = st.svx = st.svz = st.nodX = st.nodZ = st.nvx = st.nvz = 0; },
    dispose() { ctx.scene.remove(root); root.traverse((/** @type {any} */ o) => { if (o.isMesh) o.geometry.dispose(); }); for (const x of textures) x.dispose(); if (kit.screens.tex) kit.screens.tex.dispose(); },
  };
  stats.build.total = performance.now() - t0;
  return api;
}
