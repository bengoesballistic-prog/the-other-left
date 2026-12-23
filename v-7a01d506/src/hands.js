// The human navigator's hands: turns E, the left mouse button and where you are looking into cabin actions.
import { CABIN, doorPoint } from './core/layout.js';
import { clamp } from './core/math.js';

const HOLD = 0.2;          // a press longer than this is "hold E", shorter is "tap E"
const REACH_CONE = 0.62;   // rad, how closely you must look at the door to grab it

export class Hands {
  constructor() { this.nav = { toggleTablet: false, holdKnob: false, doorTarget: null }; this.reset(); }
  reset() {
    this.onDoor = false; this.doorFrom = 0; this.yawFrom = 0; this.pulled = 0; this.dropped = false;
    /** a tap waits here until a simulation tick has used it: fast screens draw frames with no tick in them */
    this.pending = false;
    this.eTime = 0;
    this.nav.toggleTablet = false; this.nav.holdKnob = false; this.nav.doorTarget = null;
  }

  /** @param {{x:number,y:number,z:number}} p body-frame point @returns angle between the gaze and that point */
  static gazeAngle(p, head) {
    const dx = p.x - head.px, dy = p.y - head.py, dz = p.z - head.pz, l = Math.hypot(dx, dy, dz) || 1;
    const cp = Math.cos(head.pitch);
    const fx = -Math.sin(head.yaw) * cp, fy = Math.sin(head.pitch), fz = -Math.cos(head.yaw) * cp;
    return Math.acos(clamp((dx * fx + dy * fy + dz * fz) / l, -1, 1));
  }

  /**
   * Once per frame. The result is fed to every simulation tick of the frame; call used() after the first.
   * @param {any} inp result of input.read()
   * @param {import('./types').Run} run
   * @param {import('./render/head.js').Head} head
   */
  read(inp, run, head, dt) {
    const { nav } = this, { tablet, door } = run.cabin;
    if (inp.eDown) this.eTime = 0;
    if (inp.eHeld > 0) this.eTime = inp.eHeld;           // how long the press lasted, still known when it ends
    if (inp.eDown) { this.dropped = tablet.held; if (tablet.held) this.pending = true; }
    // tap: pick it up. (The press that dropped it does not pick it up again.)
    if (inp.eUp && !this.dropped && this.eTime < HOLD && !tablet.held && !tablet.reaching && !tablet.lost) this.pending = true;
    nav.toggleTablet = this.pending;
    nav.holdKnob = inp.eHeld > HOLD && !tablet.held && !tablet.reaching;

    const handle = doorPoint(door.angle, CABIN.doorHandle.x, CABIN.doorHandle.y, _p);
    this.aim = !door.latched && Hands.gazeAngle(handle, head) < REACH_CONE;
    if (!this.onDoor && inp.lmb && this.aim) { this.onDoor = true; this.doorFrom = door.angle; this.yawFrom = head.yaw; this.pulled = 0; }
    if (this.onDoor && (!inp.lmb || door.latched)) this.onDoor = false;
    if (this.onDoor) {
      // swing your view back toward the road to swing the door shut; just holding on also pulls it in, slowly
      this.pulled += dt * 0.9;
      nav.doorTarget = clamp(this.doorFrom - Math.max(0, head.yaw - this.yawFrom) * 2.2 - this.pulled, -0.05, CABIN.doorMaxAngle);
    } else nav.doorTarget = null;
    return nav;
  }
  used() { this.pending = false; this.nav.toggleTablet = false; }
}
const _p = { x: 0, y: 0, z: 0 };
