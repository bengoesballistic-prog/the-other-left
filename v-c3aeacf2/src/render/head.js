// The player's head: where it is, how it gets thrown about, and where it is looking.
import { clamp, damp, noise2, lerp } from '../core/math.js';
import { CABIN } from '../core/layout.js';

const YAW_LEFT = 2.0, YAW_RIGHT = 2.0, PITCH_UP = 0.75, PITCH_DOWN = 1.25;

/**
 * Where people look until they move the mouse, rad. Both have turned a little toward the middle of the car, which puts both door mirrors
 * in the picture, and the navigator starts with his nose in the map.
 * @type {Record<import('../types').Role, { yaw: number, pitch: number }>}
 */
export const REST = { driver: { yaw: -0.17, pitch: -0.1 }, navigator: { yaw: 0.17, pitch: -0.48 } };

export class Head {
  constructor() { this.reset('driver'); }

  /** @param {import('../types').Role} [role] before the first run nobody has one, and the graphics can be changed in the menu: then it stays as it was */
  reset(role = this.role) {
    this.role = role;
    this.rest();
    this.x = this.y = this.z = 0; this.vx = this.vy = this.vz = 0;
    this.roll = 0; this.nod = 0; this.vnod = 0;
    this.leanX = this.leanY = this.leanZ = 0;
    this.slump = 0; this.t = 0;
  }

  /** Back to where nobody has touched the mouse. */
  rest() { const { yaw, pitch } = REST[this.role]; this.yaw = yaw; this.pitch = pitch; }

  /** Which way the others see him look. The little turn at rest is only there for the picture: the man himself looks at the road. */
  get facing() { return this.yaw - REST[this.role].yaw; }

  /** Mouse or stick, radians. */
  look(dx, dy) {
    this.yaw = clamp(this.yaw - dx, -YAW_RIGHT, YAW_LEFT);
    this.pitch = clamp(this.pitch - dy, -PITCH_DOWN, PITCH_UP);
  }

  knock(speed, dir) {
    // a hit throws the head toward whatever was hit
    const k = Math.min(speed, 14) * 0.16;
    this.vx += dir.x * k; this.vz += dir.z * k; this.vy += 0.03 * speed; this.vnod -= speed * 0.28;
  }

  /**
   * @param {number} dt
   * @param {import('../types').Run} run
   * @param {number} motion 0..1 how much of all this the player wants
   */
  update(dt, run, motion) {
    const { car, cabin } = run;
    this.t += dt;
    const wrecked = run.phase === 'wrecked';
    this.slump = damp(this.slump, wrecked ? 1 : 0, wrecked ? 2.2 : 12, dt);
    // spring neck
    const ax = clamp(car.acc.x, -24, 24), ay = clamp(car.acc.y, -30, 30), az = clamp(car.acc.z, -24, 24);
    const k = 130, c = 15;
    this.vx += (-this.x * k - this.vx * c - ax * 0.5) * dt;
    this.vy += (-this.y * k * 1.4 - this.vy * c - ay * 0.32) * dt;
    this.vz += (-this.z * k - this.vz * c - az * 0.42) * dt;
    this.x = clamp(this.x + this.vx * dt, -0.1, 0.1);
    this.y = clamp(this.y + this.vy * dt, -0.07, 0.05);
    this.z = clamp(this.z + this.vz * dt, -0.3, 0.07);
    this.vnod += (-this.nod * 90 - this.vnod * 13 + az * 0.5) * dt;
    this.nod = clamp(this.nod + this.vnod * dt, -0.35, 0.2);
    this.roll = damp(this.roll, clamp(ax * 0.0045, -0.06, 0.06), 6, dt);
    // reaching for the tablet pulls you over
    let lx = 0, ly = 0, lz = 0;
    if (this.role === 'navigator' && cabin.tablet.reaching) {
      const w = Math.sin(Math.min(1, cabin.tablet.reach) * Math.PI) * 0.4, e = CABIN.navEye, t = cabin.tablet.pos;
      lx = (t.x - e.x) * w; ly = (t.y - e.y) * w * 0.55; lz = (t.z - e.z) * w;
    }
    this.leanX = damp(this.leanX, lx, 10, dt); this.leanY = damp(this.leanY, ly, 10, dt); this.leanZ = damp(this.leanZ, lz, 10, dt);

    const eye = this.role === 'driver' ? CABIN.driverEye : CABIN.navEye;
    const speed = Math.abs(car.speed), rough = car.airborne ? 0 : Math.min(1, speed / 26);
    const buzz = motion * rough * 0.0035, f = 9 + speed * 0.35;
    this.px = eye.x + this.x * motion + this.leanX + noise2(this.t * f, 1.5, 1) * buzz * 0.6;
    this.py = eye.y + this.y * motion + this.leanY + noise2(this.t * f, 4.5, 2) * buzz - this.slump * 0.13;
    this.pz = eye.z + this.z * lerp(motion, 1, this.slump) + this.leanZ - this.slump * 0.16;
    this.rx = this.pitch + this.nod * motion + noise2(this.t * f * 0.8, 8.5, 3) * buzz * 0.9 - this.slump * 0.5;
    this.ry = this.yaw;
    this.rz = this.roll * motion + this.slump * (this.role === 'driver' ? 0.24 : -0.24);
  }
}
