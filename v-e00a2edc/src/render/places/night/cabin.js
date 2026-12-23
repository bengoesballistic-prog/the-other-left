// The light inside the car. There is hardly any: the bulbs behind the dials, the tablet, what comes back from the trees
// through the windscreen, and for a blink now and then all the light in the world.
import * as THREE from '../../../../vendor/three.module.js';
import { damp } from '../../../core/math.js';
import { CABIN } from '../../../core/layout.js';
import { SUN_DIR } from '../../look.js';

/**
 * Where the light that falls into the car comes from, for whoever aims the cabin's own sun (it throws the shadows of pillars, wheel and hands).
 * @param {{ pos: any, quat: any }} car @param {{ power: number, dir: any }} storm
 */
export function turnTheMoon(car, storm) {
  if (storm.power > 0.03) SUN_DIR.copy(storm.dir); else SUN_DIR.set(0.10, 0.30, -1).applyQuaternion(car.quat).normalize();
}

/** @param {import('../../../types').RenderCtx} ctx @param {{ storm: any }} rig */
export function createCabinLamps(ctx, rig) {
  const { scene } = ctx, near = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), { storm } = rig;
  /** @type {any} */ let sun = null, bounce = 0.4;
  const lamp = (colour, power, reach) => { const l = new THREE.PointLight(colour, power, reach, 1.6); scene.add(l); return l; };
  const dials = lamp(0xffb070, 0.030, 0.9), radio = lamp(0xffa040, 0.012, 0.6), screen = lamp(0xbfd4ff, 0.10, 1.5);
  dials.position.set(CABIN.wheelCentre.x, CABIN.wheelCentre.y + 0.05, CABIN.dashBackZ + 0.10); radio.position.set(CABIN.radio.x + 0.05, CABIN.radio.y + 0.02, CABIN.radio.z + 0.12);
  return {
    update(dt, run, view) {
      if (!sun) scene.traverse((o) => { if (!sun && o.isDirectionalLight) sun = o; });
      const { car, cabin } = run, { tablet } = cabin, t = view.time;
      // trunks close ahead throw more back than an open bend does, so the light in here breathes as you drive
      v.set(0, 0, -9).applyQuaternion(car.quat); let much = 0;
      for (const i of run.stage.treesNear(car.pos.x + v.x, car.pos.z + v.z, 8, near)) if (run.stage.trees.r[i] > 0.2) much += run.stage.trees.r[i];
      bounce = damp(bounce, 0.35 + Math.min(1.1, much * 0.26), 7, dt);
      if (sun) {
        if (storm.power > 0.03) { sun.color.setRGB(0.46, 0.66, 1); sun.intensity = 6 * storm.power * storm.much; }
        else { sun.color.setRGB(1, 0.76, 0.48); sun.intensity = 0.62 * bounce; }
      }
      dials.intensity = 0.030 * (1 + 0.05 * Math.sin(t * 31)) * (car.rpm < 500 ? 0.75 : 1);
      // the tablet lights whatever it faces
      q.set(tablet.quat.x, tablet.quat.y, tablet.quat.z, tablet.quat.w); v.set(0, -0.19, 0.07).applyQuaternion(q);       // below its edge, or it would see itself in its own glass
      screen.position.set(tablet.pos.x + v.x, tablet.pos.y + v.y, tablet.pos.z + v.z); screen.intensity = tablet.lost ? 0 : view.tabletTheme === 'light' ? 0.20 : 0.10;
    },
    dispose() { scene.remove(dials, radio, screen); for (const l of [dials, radio, screen]) l.dispose(); },
  };
}
