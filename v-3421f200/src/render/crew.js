// The two people in the car: the player's friend in the other seat, and the player's own body.
//
//   const crew = createCrew(ctx);            // ctx.scene is the cabin scene (the car's body frame)
//   crew.setEye(x, y, z);                    // optional, before update: where the player's camera is this frame
//   crew.update(dt, run, view);              // every frame, after the cockpit (hands follow its moving parts)
//   crew.onEvents(events, run); crew.reset(run); crew.dispose();
//
// Everything is modelled, painted and moved in code: see crew/hand.js (gloves), body.js + suit.js (race suits),
// gear.js (belts, boots, badges), helmet.js, rig.js (bones and reaching), people.js (behaviour).
import * as THREE from '../../vendor/three.module.js';
import { MeshBuilder } from './crew/mesh.js';
import { buildHand, leftHandUv } from './crew/hand.js';
import { buildBody, fatten } from './crew/body.js';
import { suitFolds, paintSuit, SUIT_LOOKS } from './crew/suit.js';
import { paintGloves, GLOVE_LOOKS } from './crew/gloves.js';
import { buildHelmet, paintHelmet, HELMET_LOOKS, HELMET_AT } from './crew/helmet.js';
import { createRim } from './crew/rim.js';
import { intercom } from './crew/gear.js';
import { crewMaterial, visorMaterial, followCabinLight, tabletLight } from './crew/material.js';
import { restHand } from './crew/rig.js';
import { hand, HEAD } from './crew/skeleton.js';
import { Driver, Navigator } from './crew/people.js';

/** Texture widths by quality. */
const PAGES = { low: { suit: 1024, glove: 512, helmet: 768 }, medium: { suit: 2048, glove: 1024, helmet: 1024 }, high: { suit: 2048, glove: 1024, helmet: 1536 } };

/** Both gloves in one mesh, already standing at the ends of the arms. */
function buildGloves() {
  const one = buildHand().mesh, both = new MeshBuilder(), v = new THREE.Vector3();
  for (const side of [0, 1]) {
    const h = restHand(side);
    both.add(one, { mirror: !side, bone: (b) => hand(side, b), uv: side ? undefined : leftHandUv, move: (x, y, z) => v.set(x, y, z).applyQuaternion(h.q).add(h.p).toArray() });
  }
  return both;
}

/**
 * @param {import('../types').RenderCtx} ctx
 * @returns {import('../types').RenderModule & {
 *   group: any,
 *   stats: { triangles: number, drawCalls: number, buildMs: number },
 *   setEye(x: number, y: number, z: number): void,
 *   wear(head: import('./head.js').Head | null, camera: any, motion: number): void,
 *   headOf(seat: 'driver'|'navigator', out: any): any,
 * }}
 */
export function createCrew(ctx) {
  const started = performance.now(), page = PAGES[ctx.quality?.level] || PAGES.high;
  const group = new THREE.Group(); group.name = 'crew';
  const trash = [], keep = (x) => { trash.push(x); return x; };
  let triangles = 0;

  // --- shapes both of them share
  const folds = suitFolds(), body = buildBody(folds), gloves = keep(buildGloves().build()), hat = buildHelmet(), shell = keep(hat.shell.build()), glass = keep(hat.visor.build());
  const visor = keep(visorMaterial());
  /** draws nothing but still throws a shadow: the player's own head on the dash */
  const ghost = keep(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  // both suits are cut from one pattern, so the relief is worked out once
  let suitRelief = null, gloveRelief = null, helmetRelief = null;

  const outfit = (/** @type {'driver'|'navigator'} */ seat) => {
    const { own } = body, driving = seat === 'driver';
    // one body, tailored: the navigator is the one who brings the sandwiches
    const mesh = new MeshBuilder().add(driving ? body.mesh : fatten(body.mesh, 0.030, 0.008)); intercom(mesh, driving ? 1 : -1);
    const cloth = keep(mesh.build()), whole = cloth.index.count;
    const st = paintSuit(SUIT_LOOKS[seat], page.suit, folds).finish({ grain: 0.10, shrink: 2, relief: suitRelief }), gt = paintGloves(GLOVE_LOOKS[seat], page.glove).finish({ relief: gloveRelief }), ht = paintHelmet(HELMET_LOOKS[seat], page.helmet).finish({ relief: helmetRelief });
    suitRelief = st.relief; gloveRelief = gt.relief; helmetRelief = ht.relief;
    for (const t of [st, gt, ht]) { keep(t.map); keep(t.relief); }
    const suitMat = keep(crewMaterial({ ...st, weave: 40, fuzz: 0.55, dust: 0.38 })), gloveMat = keep(crewMaterial({ ...gt, fuzz: 0.25, dust: 0.10 })), hatMat = keep(crewMaterial({ ...ht, fuzz: 0, dust: 0.30, gloss: 1 }));
    const who = driving ? new Driver(ctx.scene) : new Navigator(ctx.scene);

    const add = (m, name) => { m.name = name; m.castShadow = m.receiveShadow = true; group.add(m); triangles += m.geometry.index.count / 3; return m; };
    const skinned = (geometry, material, name) => {
      const m = new THREE.SkinnedMesh(geometry, material);
      m.bindMode = THREE.DetachedBindMode; m.bind(who.rig.skeleton, new THREE.Matrix4());
      // one generous sphere round the seat, so that nobody has to measure ten thousand moving points
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(who.rig.origin.x, 0.72, -0.05), 1.2);
      return add(m, name);
    };
    const fixed = (geometry, material, name) => { const m = new THREE.Mesh(geometry, material); m.matrixAutoUpdate = false; return add(m, name); };
    skinned(cloth, suitMat, seat + 'Suit'); skinned(gloves, gloveMat, seat + 'Gloves');
    const helmet = fixed(shell, hatMat, seat + 'Helmet'), pane = fixed(glass, visor, seat + 'Visor');
    let seen = null;
    return {
      who, helmet, pane,
      /** The player must not look through his own helmet, collar and neck. */
      dressFor(role) {
        const mine = role === seat; if (mine === seen) return; seen = mine;
        pane.visible = !mine; helmet.material = mine ? ghost : hatMat; helmet.receiveShadow = !mine;
        cloth.setDrawRange(0, mine ? own : whole);
      },
    };
  };
  const crew = { driver: outfit('driver'), navigator: outfit('navigator') }, both = [crew.driver, crew.navigator], rim = createRim(ctx.scene);
  ctx.scene.add(group);

  const hatAt = new THREE.Matrix4().makeTranslation(HELMET_AT[0], HELMET_AT[1], HELMET_AT[2]);
  const eye = new THREE.Vector3(), turnTo = new THREE.Quaternion(); let eyeSet = false;

  return {
    group,
    stats: { triangles: Math.round(triangles), drawCalls: 8, buildMs: Math.round(performance.now() - started) },

    /** Where the player's camera is, body frame. Call before update; without it the body guesses (see head.js). */
    setEye(x, y, z) { eye.set(x, y, z); eyeSet = true; },
    /** The rim of the player's own helmet, round whatever he sees. head: null takes it off. Until this is called there is none. */
    wear: rim.wear,

    /** Head joint of either person right now, body frame. For a camera that wants to ride along, or a voice in the right place. */
    headOf(seat, out) { return out.copy(crew[seat].who.rig.p[HEAD]); },

    update(dt, run, view) {
      dt = Math.min(Math.max(dt, 0), 0.1);
      followCabinLight();
      const t = run.cabin.tablet, light = view.tabletTheme === 'light' ? 1 : 0.42;
      turnTo.set(t.quat.x, t.quat.y, t.quat.z, t.quat.w); tabletLight.uTabletN.value.set(0, 0, 1).applyQuaternion(turnTo);
      tabletLight.uTabletAt.value.set(t.pos.x, t.pos.y, t.pos.z).addScaledVector(tabletLight.uTabletN.value, 0.009);
      tabletLight.uTabletGlow.value.setRGB(0.50, 0.46, 0.34).multiplyScalar(t.lost ? 0 : light);
      for (const c of both) {
        const { who } = c;
        c.dressFor(view.role);
        if (eyeSet && (who.seat === 'driver') === (view.role === 'driver')) { who.eyeAt.set(eye.x - who.eye.x, eye.y - who.eye.y, eye.z - who.eye.z); who.eyeKnown = 0.25; }
        who.update(dt, run, view);
        c.helmet.matrix.multiplyMatrices(who.rig.bones[HEAD].matrixWorld, hatAt); c.helmet.matrixWorldNeedsUpdate = true;
        c.pane.matrix.copy(c.helmet.matrix); c.pane.matrixWorldNeedsUpdate = true;
      }
      eyeSet = false;
    },

    onEvents(events) { for (const e of events) { crew.driver.who.event(e); crew.navigator.who.event(e); } },

    reset() { for (const c of both) c.who.reset(); },

    dispose() { rim.dispose(); ctx.scene.remove(group); for (const x of new Set(trash)) x.dispose(); for (const c of both) c.who.rig.skeleton.dispose(); },
  };
}
