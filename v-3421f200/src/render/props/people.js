// Spectators and marshals. One body made of rings, posed in the vertex shader by a handful of joint angles per
// person, so the whole crowd is a single draw call and still waves, films, claps and gets out of the way.
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp, clamp01, damp, lerp, wrapAngle } from '../../core/math.js';
import { litMaterial, depthMaterial } from '../forest/shade.js';
import { SURFACE_GLSL } from '../forest/trees.js';

// ------------------------------------------------------------------ the body, standing, facing -Z, arms hanging
const BONE = { torso: 0, head: 1, armR: 2, armL: 3, legR: 4, legL: 5 };
const ZONE = { top: 0, legs: 1, skin: 2, shoe: 3, hat: 4, dark: 5, tabard: 6, hair: 7, cloth: 8, steel: 9 };
/** things only some people have: 0 = everybody */
const GEAR = { all: 0, beanie: 1, cap: 2, longHair: 3, shortHair: 4, tabard: 5, phone: 6, camera: 7, cup: 8, flag: 9, bobble: 10, bucket: 11, backpack: 12, hood: 13 };

class Body {
  constructor() { this.p = []; this.n = []; this.part = []; this.i = []; }
  /**
   * Rings joined into a tube. Each ring: [x, y, z, rx, rz, bend] around the y axis (or the z axis if `lying`).
   * bend = how far this ring turns with the elbow or knee, 0..1
   */
  tube(rings, sides, bone, zone, gear = 0, { square = 2, lying = false, open = false, shape = null } = {}) {
    const first = this.p.length / 3, P = [];
    rings.forEach((r, k) => {
      const [x, y, z, rx, rz, bend = 0] = r;
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = square === 2 ? 1 : (Math.abs(c) ** square + Math.abs(s) ** square) ** (-1 / square);
        let px = x + c * q * rx, py = y, pz = z + s * q * rz;
        if (lying) { px = x + c * q * rx; py = y + s * q * rz; pz = z; }
        const v = [px, py, pz]; if (shape) shape(v, a, k);
        P.push(v); this.part.push(bone, bend, zone, gear);
      }
    });
    const row = sides + 1, at = (k, i) => P[clamp(k, 0, rings.length - 1) * row + ((i % sides) + sides) % sides];
    rings.forEach((_, k) => {
      for (let i = 0; i <= sides; i++) {
        const a = at(k, i + 1), b = at(k, i - 1), c = at(k + 1, i), d = at(k - 1, i), u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
        let n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
        const p = P[k * row + i], out = [p[0] - rings[k][0], p[1] - rings[k][1], p[2] - rings[k][2]];
        if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map((q) => -q);
        const l = Math.hypot(...n) || 1; this.p.push(...p); this.n.push(n[0] / l, n[1] / l, n[2] / l);
      }
    });
    // which way round do the triangles go? ask the first one
    const [p0, p1, p2] = [P[0], P[row], P[1]], e1 = p1.map((q, j) => q - p0[j]), e2 = p2.map((q, j) => q - p0[j]);
    const f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], m = first * 3, flip = f[0] * this.n[m] + f[1] * this.n[m + 1] + f[2] * this.n[m + 2] < 0;
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) { const a = first + k * row + i, b = a + row; if (flip) this.i.push(a, a + 1, b, a + 1, b + 1, b); else this.i.push(a, b, a + 1, a + 1, b, b + 1); }
    if (!open) for (const k of [0, rings.length - 1]) {
      const r = rings[k], mid = this.p.length / 3, o = rings[k ? rings.length - 2 : 1], ax = [r[0] - o[0], r[1] - o[1], r[2] - o[2]], l = Math.hypot(...ax) || 1;
      this.p.push(r[0], r[1], r[2]); this.n.push(ax[0] / l, ax[1] / l, ax[2] / l); this.part.push(bone, r[5] || 0, zone, gear);
      for (let i = 0; i < sides; i++) { const a = first + k * row + i; if ((k > 0) !== flip) this.i.push(mid, a + 1, a); else this.i.push(mid, a, a + 1); }
    }
  }
  box(x, y, z, w, h, d, bone, zone, gear, bend = 0) {
    for (const [ax, s] of /** @type {[number, number][]} */ ([[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]])) {
      const first = this.p.length / 3, n = [0, 0, 0]; n[ax] = s; const u = (ax + 1) % 3, v = (ax + 2) % 3, half = [w / 2, h / 2, d / 2];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0]; q[ax] = s * half[ax]; q[u] = a * half[u] * s; q[v] = b * half[v]; this.p.push(x + q[0], y + q[1], z + q[2]); this.n.push(...n); this.part.push(bone, bend, zone, gear); }
      this.i.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  geometry() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 4)); g.setIndex(this.i);
    return g;
  }
}

function buildBody() {
  const b = new Body(), Z = ZONE, B = BONE, G = GEAR;
  // jacket: hem, waist, chest, shoulders, collar
  b.tube([[0, 0.758, -0.006, 0.176, 0.142], [0, 0.775, -0.006, 0.190, 0.155], [0, 0.84, -0.005, 0.189, 0.151], [0, 0.95, 0, 0.177, 0.134], [0, 1.06, -0.004, 0.171, 0.126], [0, 1.18, -0.010, 0.182, 0.136], [0, 1.29, -0.010, 0.194, 0.140], [0, 1.365, 0.0, 0.198, 0.128], [0, 1.412, 0.006, 0.184, 0.110], [0, 1.450, 0.008, 0.132, 0.091], [0, 1.488, 0.006, 0.077, 0.076], [0, 1.525, 0.0, 0.072, 0.074]], 14, B.torso, Z.top, 0, { square: 2.5, open: true });
  // hips under the hem, so nobody is hollow
  b.tube([[0, 0.715, 0.0, 0.020, 0.055], [0, 0.745, 0.0, 0.060, 0.088], [0, 0.79, 0, 0.128, 0.108], [0, 0.84, 0, 0.158, 0.116], [0, 0.90, 0, 0.160, 0.116]], 12, B.torso, Z.legs, 0, { square: 2.2 });
  b.tube([[0, 0.85, 0, 0.196, 0.149], [0, 1.06, -0.004, 0.186, 0.142], [0, 1.19, -0.008, 0.197, 0.150], [0, 1.30, -0.008, 0.206, 0.152], [0, 1.385, 0.0, 0.200, 0.140], [0, 1.44, 0.006, 0.168, 0.112], [0, 1.468, 0.008, 0.104, 0.092]], 14, B.torso, Z.tabard, G.tabard, { square: 2.7, open: true });
  b.tube([[0, 0.98, 0.185, 0.125, 0.07], [0, 1.02, 0.195, 0.14, 0.085], [0, 1.2, 0.195, 0.14, 0.085], [0, 1.34, 0.175, 0.12, 0.066], [0, 1.38, 0.16, 0.07, 0.04]], 10, B.torso, Z.cloth, G.backpack, { square: 3 });
  b.tube([[0, 1.395, 0.105, 0.050, 0.020], [0, 1.415, 0.108, 0.094, 0.040], [0, 1.455, 0.098, 0.104, 0.050], [0, 1.495, 0.084, 0.092, 0.044], [0, 1.520, 0.076, 0.064, 0.026]], 10, B.torso, Z.top, G.hood, { square: 2.3 });
  // head: neck, jaw, cheeks, brow, crown
  const head = [[0, 1.47, 0.006, 0.054, 0.056], [0, 1.535, 0.0, 0.052, 0.056], [0, 1.548, -0.014, 0.043, 0.060], [0, 1.566, -0.016, 0.054, 0.070], [0, 1.592, -0.010, 0.063, 0.082], [0, 1.625, -0.004, 0.071, 0.091], [0, 1.660, 0.0, 0.075, 0.096], [0, 1.695, 0.002, 0.076, 0.097], [0, 1.728, 0.005, 0.071, 0.092], [0, 1.756, 0.006, 0.056, 0.073], [0, 1.774, 0.006, 0.028, 0.038]];
  b.tube(head, 14, B.head, Z.skin, 0, { square: 2.15 });
  b.tube([[0, 1.606, -0.090, 0.0145, 0.012], [0, 1.614, -0.100, 0.0135, 0.016], [0, 1.640, -0.096, 0.009, 0.010], [0, 1.668, -0.090, 0.006, 0.006]], 6, B.head, Z.skin);
  for (const s of [-1, 1]) b.tube([[s * 0.074, 1.622, 0.010, 0.008, 0.012], [s * 0.081, 1.640, 0.012, 0.010, 0.019], [s * 0.081, 1.662, 0.014, 0.009, 0.020], [s * 0.076, 1.676, 0.012, 0.006, 0.012]], 6, B.head, Z.skin);
  // hair is a shell that dips inside the head where the face is
  const shell = (rows, low, grow, zone, gear, face = 1.712) => b.tube(rows.map(([y, rx, rz, z]) => [0, y, z ?? 0.004, rx + grow, rz + grow]), 14, B.head, zone, gear, { square: 2.15, open: true, shape: (v) => { const front = v[2] < -0.028 && v[1] < face; if (front || v[1] < low) { v[0] *= 0.82; v[2] *= 0.82; } } });
  shell([[1.60, 0.066, 0.086], [1.64, 0.073, 0.094], [1.68, 0.076, 0.097], [1.715, 0.074, 0.095], [1.745, 0.063, 0.082], [1.768, 0.04, 0.052], [1.779, 0.012, 0.016]], 1.60, 0.010, Z.hair, G.shortHair);
  shell([[1.40, 0.092, 0.070, 0.045], [1.46, 0.094, 0.074, 0.036], [1.54, 0.082, 0.086, 0.018], [1.62, 0.078, 0.095], [1.68, 0.078, 0.099], [1.72, 0.074, 0.096], [1.75, 0.062, 0.081], [1.772, 0.04, 0.052], [1.783, 0.012, 0.016]], 1.2, 0.012, Z.hair, G.longHair);
  b.tube([[0, 1.672, 0.004, 0.086, 0.106], [0, 1.690, 0.004, 0.091, 0.111], [0, 1.712, 0.004, 0.090, 0.110], [0, 1.716, 0.004, 0.084, 0.104], [0, 1.752, 0.006, 0.079, 0.097], [0, 1.785, 0.010, 0.058, 0.072], [0, 1.803, 0.012, 0.022, 0.028]], 14, B.head, Z.hat, G.beanie);
  b.tube([[0, 1.798, 0.012, 0.020, 0.020], [0, 1.815, 0.012, 0.034, 0.034], [0, 1.835, 0.012, 0.034, 0.034], [0, 1.850, 0.012, 0.016, 0.016]], 8, B.head, Z.hat, G.bobble);
  b.tube([[0, 1.688, 0.004, 0.082, 0.102], [0, 1.722, 0.004, 0.082, 0.102], [0, 1.756, 0.006, 0.074, 0.091], [0, 1.780, 0.008, 0.050, 0.062], [0, 1.789, 0.008, 0.014, 0.018]], 14, B.head, Z.hat, G.cap);
  b.tube([[0, 1.697, -0.085, 0.072, 0.045], [0, 1.690, -0.115, 0.066, 0.052], [0, 1.686, -0.120, 0.064, 0.050]], 12, B.head, Z.hat, G.cap);
  b.tube([[0, 1.668, 0.0, 0.130, 0.150], [0, 1.676, 0.0, 0.132, 0.152], [0, 1.702, 0.002, 0.088, 0.108], [0, 1.756, 0.006, 0.080, 0.098], [0, 1.783, 0.006, 0.062, 0.076], [0, 1.788, 0.006, 0.02, 0.026]], 14, B.head, Z.hat, G.bucket);
  for (const s of [1, -1]) {
    const arm = s > 0 ? B.armR : B.armL, leg = s > 0 ? B.legR : B.legL;
    b.tube([[s * 0.138, 1.436, 0.004, 0.018, 0.026], [s * 0.156, 1.428, 0.004, 0.036, 0.046], [s * 0.174, 1.410, 0.003, 0.049, 0.060], [s * 0.189, 1.380, 0.002, 0.055, 0.067], [s * 0.201, 1.330, 0, 0.054, 0.066], [s * 0.207, 1.24, 0, 0.051, 0.060], [s * 0.208, 1.16, 0.002, 0.049, 0.056, 0.22], [s * 0.208, 1.125, 0.002, 0.050, 0.056, 0.5], [s * 0.208, 1.09, 0.0, 0.048, 0.054, 0.78], [s * 0.208, 1.0, 0, 0.045, 0.050, 1], [s * 0.208, 0.885, 0, 0.043, 0.047, 1], [s * 0.208, 0.872, 0, 0.038, 0.041, 1]], 9, arm, Z.top, 0, {});
    b.tube([[s * 0.208, 0.885, 0, 0.026, 0.031, 1], [s * 0.208, 0.852, -0.002, 0.021, 0.040, 1], [s * 0.207, 0.812, -0.006, 0.020, 0.043, 1], [s * 0.203, 0.772, -0.008, 0.017, 0.037, 1], [s * 0.198, 0.742, -0.008, 0.011, 0.024, 1]], 7, arm, Z.skin, 0, {});
    b.tube([[s * 0.205, 0.848, -0.034, 0.011, 0.012, 1], [s * 0.198, 0.820, -0.054, 0.010, 0.011, 1], [s * 0.194, 0.798, -0.058, 0.006, 0.007, 1]], 5, arm, Z.skin, 0, {});
    b.tube([[s * 0.080, 0.90, 0, 0.080, 0.104], [s * 0.081, 0.80, 0, 0.084, 0.101], [s * 0.084, 0.72, 0, 0.079, 0.091], [s * 0.088, 0.62, 0, 0.068, 0.078], [s * 0.092, 0.54, 0, 0.061, 0.068, 0.2], [s * 0.093, 0.49, -0.002, 0.060, 0.066, 0.5], [s * 0.093, 0.44, 0, 0.057, 0.064, 0.8], [s * 0.095, 0.30, 0.006, 0.054, 0.063, 1], [s * 0.096, 0.15, 0.006, 0.053, 0.060, 1], [s * 0.096, 0.085, 0.004, 0.058, 0.068, 1]], 9, leg, Z.legs, 0, { open: true });
    b.tube([[s * 0.096, 0.050, 0.092, 0.034, 0.044, 1], [s * 0.096, 0.058, 0.068, 0.043, 0.058, 1], [s * 0.097, 0.060, 0.0, 0.044, 0.060, 1], [s * 0.101, 0.046, -0.075, 0.048, 0.046, 1], [s * 0.103, 0.036, -0.145, 0.043, 0.036, 1], [s * 0.103, 0.030, -0.178, 0.022, 0.022, 1]], 8, leg, Z.shoe, 0, { square: 2.6, lying: true });
  }
  // in the right hand. The forearm is usually raised, so "up" here is the far side of the fist
  b.box(0.13, 0.765, 0.012, 0.155, 0.076, 0.010, B.armR, Z.dark, G.phone, 1);
  b.box(0.12, 0.765, 0.030, 0.145, 0.095, 0.060, B.armR, Z.dark, G.camera, 1);
  b.tube([[0.12, 0.765, 0.058, 0.040, 0.040, 1], [0.12, 0.765, 0.12, 0.042, 0.042, 1], [0.12, 0.765, 0.17, 0.046, 0.046, 1]], 9, B.armR, Z.dark, G.camera, { lying: true });
  b.tube([[0.200, 0.800, 0.030, 0.030, 0.030, 1], [0.200, 0.800, -0.065, 0.040, 0.040, 1]], 9, B.armR, Z.cloth, G.cup, { lying: true });
  b.tube([[0.205, 0.805, 0.30, 0.011, 0.011, 1], [0.205, 0.805, -0.95, 0.009, 0.009, 1]], 6, B.armR, Z.steel, G.flag, { lying: true });
  // a small flag, a grid so it can flap
  { const first = b.p.length / 3; for (let j = 0; j <= 5; j++) for (let i = 0; i <= 3; i++) { b.p.push(0.205, 0.805 + j * 0.082, -0.95 + i * 0.135); b.n.push(1, 0, 0); b.part.push(B.armR, 1, Z.cloth, G.flag); } for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) { const a = first + j * 4 + i; b.i.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); } }
  return b.geometry();
}

// ------------------------------------------------------------------ shader
const VERTEX = {
  head: /* glsl */ `
    attribute vec4 part;                       // bone, how far it follows the elbow or knee, colour zone, gear
    attribute vec4 iPos; attribute vec4 iArmR; attribute vec4 iArmL;   // arms: forward, out to the side, elbow, turned in
    attribute vec4 iBody;                      // lean forward, lean sideways, head turn, head nod
    attribute vec4 iLegs;                      // crouch, stride, height off the ground, size
    attribute vec4 iPaint;                     // jacket, trousers, hat, skin: packed colours
    attribute vec4 iGear;                      // hat, thing in hand, tabard or backpack, seed + hair tone
    varying vec3 vRest; varying vec3 vNormalW; varying vec3 vColour; varying vec4 vWear; varying vec3 vSecond;
    vec3 unpack3(float f) { return pow(vec3(floor(f / 65536.0), floor(mod(f, 65536.0) / 256.0), mod(f, 256.0)) / 255.0, vec3(2.2)); }
    void swing(inout vec3 p, inout vec3 n, vec3 at, float a) { float c = cos(a), s = sin(a); p -= at; p.yz = vec2(c * p.y - s * p.z, s * p.y + c * p.z); n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z); p += at; }
    void lift(inout vec3 p, inout vec3 n, vec3 at, float a) { float c = cos(a), s = sin(a); p -= at; p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y); n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y); p += at; }
    void twist(inout vec3 p, inout vec3 n, vec3 at, float a) { float c = cos(a), s = sin(a); p -= at; p.xz = vec2(c * p.x + s * p.z, c * p.z - s * p.x); n.xz = vec2(c * n.x + s * n.z, c * n.z - s * n.x); p += at; }`,
  body: /* glsl */ `
    float bone = part.x, follow = part.y, zone = part.z, gear = part.w, seed = fract(iGear.w);
    vec3 p = position, n = normal;
    bool worn = gear < 0.5 || abs(gear - iGear.x) < 0.5 || abs(gear - iGear.y) < 0.5 || abs(gear - iGear.z) < 0.5 || (gear == ${GEAR.bobble}.0 && iGear.x == ${GEAR.beanie}.0 && seed > 0.45);
    if (gear == ${GEAR.shortHair}.0) worn = iGear.x != ${GEAR.longHair}.0;
    if (gear == ${GEAR.shortHair}.0 && iGear.x != ${GEAR.shortHair}.0 && p.y > 1.665) p.xz *= 0.86;      // flattened under a hat
    if (gear == ${GEAR.hood}.0) worn = fract(seed * 5.0) > 0.4 && iGear.z != ${GEAR.tabard}.0;
    if (gear == ${GEAR.longHair}.0) worn = iGear.x == ${GEAR.longHair}.0;
    if (gear == ${GEAR.flag}.0 && zone == ${ZONE.cloth}.0) { float k = (p.y - 0.805) * 2.4; p.x += k * 0.10 * sin(k * 6.5 - uTime * 6.0 + seed * 9.0 + p.z * 4.0); p.z += k * k * 0.10; }
    float drop = 0.0;
    if (bone > 1.5 && bone < 3.5) {
      float s = bone < 2.5 ? 1.0 : -1.0; vec4 arm = bone < 2.5 ? iArmR : iArmL; vec3 shoulder = vec3(s * 0.185, 1.405, 0.0), elbow = vec3(s * 0.208, 1.125, 0.0);
      swing(p, n, elbow, arm.z * follow); twist(p, n, shoulder, arm.w * s); swing(p, n, shoulder, arm.x); lift(p, n, shoulder, arm.y * s);
    } else if (bone > 3.5) {
      // crouching: thigh forward, shin back, foot flat; striding: one leg each way
      // and most people rest on one leg, the other knee a little loose
      float s = bone < 4.5 ? 1.0 : -1.0, loose = sin(seed * 80.0) * s > 0.0 ? 0.15 : 0.0, k = iLegs.x + max(0.0, iLegs.y * s) * 0.6 + loose, a = k + iLegs.y * s;
      vec3 hip = vec3(s * 0.085, 0.90, 0.0), knee = vec3(s * 0.093, 0.49, 0.0);
      swing(p, n, knee, -2.0 * k * follow); swing(p, n, hip, a); lift(p, n, hip, s * (0.03 + 0.05 * seed) + 0.03 * sin(seed * 80.0)); if (loose > 0.0) p.y += 0.012;
    } else {
      if (bone > 0.5) { p = (p - vec3(0.0, 1.50, 0.0)) * 1.07 + vec3(0.0, 1.50, 0.0); lift(p, n, vec3(0.0, 1.52, 0.0), iBody.y * 2.2 + 0.10 * sin(seed * 60.0)); swing(p, n, vec3(0.0, 1.52, 0.0), -iBody.w); twist(p, n, vec3(0.0, 1.52, 0.0), iBody.z); }
    }
    drop = 0.82 * (1.0 - cos(iLegs.x));
    if (bone < 3.5) { swing(p, n, vec3(0.0, 0.90, 0.0), -iBody.x); lift(p, n, vec3(0.0, 0.90, 0.0), iBody.y - 0.035 * sign(sin(seed * 80.0))); twist(p, n, vec3(0.0), 0.12 * sin(seed * 33.0)); }
    p.y -= drop;
    p *= iLegs.w; p.y += iLegs.z;
    if (!worn) p = vec3(0.0, 1.0, 0.0);
    float c = cos(iPos.w), s2 = sin(iPos.w);
    worldPos = iPos.xyz + vec3(c * p.x + s2 * p.z, p.y, c * p.z - s2 * p.x);
    worldNormal = normalize(vec3(c * n.x + s2 * n.z, n.y, c * n.z - s2 * n.x));
    vNormalW = worldNormal; vRest = position; vWear = vec4(zone + (bone > 1.5 && bone < 3.5 ? 0.3 : 0.0), seed, gear, floor(iGear.w));
    vec3 top = unpack3(iPaint.x), hat = unpack3(iPaint.z), skin = unpack3(iPaint.w);
    vSecond = fract(seed * 11.0) > 0.55 ? hat : top * 0.42;
    vColour = zone == 0.0 ? top : zone == 1.0 ? unpack3(iPaint.y) : zone == 2.0 ? skin : zone == 3.0 ? vec3(0.030, 0.024, 0.020) : zone == 4.0 ? hat : zone == 5.0 ? vec3(0.012) : zone == 6.0 ? vec3(0.93, 0.235, 0.025) : zone == 8.0 ? (gear == ${GEAR.flag}.0 ? vec3(0.80, 0.55, 0.03) : hat * 0.8) : vec3(0.35);
    if (zone == 7.0) { float h = floor(iGear.w); vColour = h < 1.0 ? vec3(0.045, 0.030, 0.020) : h < 2.0 ? vec3(0.17, 0.095, 0.045) : h < 3.0 ? vec3(0.42, 0.29, 0.13) : vec3(0.36, 0.35, 0.33); }`,
};
const SURFACE = /* glsl */ `
  varying vec3 vRest; varying vec3 vNormalW; varying vec3 vColour; varying vec4 vWear; varying vec3 vSecond;
  float blob(vec2 p, vec2 at, vec2 r, float soft) { return smoothstep(1.0 + soft, 1.0 - soft, length((p - at) / r)); }
  Surface personSurface() {
    float zone = floor(vWear.x + 0.1), sleeve = step(0.2, vWear.x - zone), seed = vWear.y; vec3 q = vRest, n = normalize(vNormalW);
    Surface s; s.alpha = 1.0; s.glow = 0.0; s.colour = vColour; s.shade = 1.0;
    float px = max(fwidth(q.y), 0.0006);        // details fade before they alias
    if (zone < 1.5) {
      // folds gather where cloth bends: elbows, waist, knees
      float gather = zone < 0.5 ? 0.35 + 0.65 * max(smoothstep(0.16, 0.0, abs(q.y - 1.12)), smoothstep(0.12, 0.0, abs(q.y - 0.88))) : 0.3 + 0.7 * max(smoothstep(0.14, 0.0, abs(q.y - 0.49)), smoothstep(0.16, 0.0, q.y - 0.05));
      float slant = q.x * 14.0 + q.z * 9.0 + seed * 40.0, f = (sin(q.y * 74.0 + 2.6 * sin(slant) + 1.9 * sin(slant * 2.3 + q.y * 21.0)) * 0.6 + 0.4 * sin(q.y * 39.0 - 3.1 * sin(slant * 0.7 + 2.0))) * gather * gather * smoothstep(0.02, 0.004, px);
      n = normalize(n + vec3(0.0, f * 0.24, 0.0)); s.colour *= 1.0 + 0.07 * f; s.colour *= 0.92 + 0.16 * fract(sin(dot(floor(q * 260.0), vec3(12.99, 78.23, 37.7))) * 43758.5) * smoothstep(0.012, 0.003, px);
      if (zone < 0.5) {
        // jackets come in two colours often enough: shoulders and sleeve tops, or just the cuffs and hem
        float yoke = smoothstep(1.285 - px, 1.285 + px, q.y - 0.10 * abs(q.x)) * step(0.45, fract(seed * 3.0)), cuff = smoothstep(px, -px, q.y - mix(0.782, 0.905, sleeve));
        s.colour = mix(s.colour, vSecond, max(yoke, cuff * 0.8));
        s.shade *= 1.0 - 0.30 * smoothstep(0.008 + px, 0.0, abs(abs(q.x) - 0.166)) * step(1.24, q.y) * (1.0 - sleeve);      // sleeve seam
      }
      if (zone < 0.5 && sleeve < 0.5) {
        float front = step(q.z, -0.03);
        s.colour *= 1.0 - 0.55 * front * smoothstep(0.004 + px, 0.002, abs(q.x));                                                     // zip
        s.colour *= 1.0 - 0.35 * front * smoothstep(0.004 + px, 0.001, abs(q.y - 0.98 - 0.25 * (abs(q.x) - 0.1))) * step(0.06, abs(q.x));   // pockets
        if (seed > 0.6) s.colour = mix(s.colour, vec3(0.55, 0.5, 0.42), smoothstep(0.004 + px, 0.0, abs(q.y - 1.23) - 0.022) * 0.85);     // a stripe across the chest
      }
      s.shade *= zone > 0.5 ? mix(0.55, 1.0, smoothstep(0.80, 0.68, q.y)) : 1.0;
    } else if (zone < 2.5 && q.y > 1.5) {
      vec2 f = vec2(abs(q.x), q.y); float front = smoothstep(-0.02, -0.055, q.z);
      vec3 hair = vWear.w < 1.0 ? vec3(0.045, 0.030, 0.020) : vWear.w < 2.0 ? vec3(0.17, 0.095, 0.045) : vWear.w < 3.0 ? vec3(0.42, 0.29, 0.13) : vec3(0.36, 0.35, 0.33);
      s.colour = mix(s.colour, s.colour * vec3(1.05, 0.66, 0.58), 0.45 * blob(f, vec2(0.042, 1.612), vec2(0.022, 0.018), 0.6) * front);
      s.shade *= 1.0 - 0.45 * blob(f, vec2(0.030, 1.658), vec2(0.021, 0.013), 0.5) * front;                                              // sockets
      if (fract(seed * 7.0) > 0.72) s.colour = mix(s.colour, vec3(0.02), front * max(blob(f, vec2(0.031, 1.655), vec2(0.023, 0.016), 0.12), smoothstep(0.003 + px, 0.0, abs(q.y - 1.662) - 0.002)));   // sunglasses
      else {
        s.colour = mix(s.colour, vec3(0.55, 0.52, 0.48), 0.8 * blob(f, vec2(0.030, 1.656), vec2(0.0125, 0.0058), 0.25) * front);
        s.colour = mix(s.colour, vec3(0.02, 0.018, 0.015), blob(f, vec2(0.030, 1.656), vec2(0.0056, 0.0058), 0.3) * front);
        s.colour = mix(s.colour, hair, 0.85 * blob(f, vec2(0.031, 1.678), vec2(0.019, 0.0045), 0.4) * front);
      }
      s.colour = mix(s.colour, vec3(0.22, 0.06, 0.05), 0.75 * blob(f, vec2(0.0, 1.583), vec2(0.022, 0.0042), 0.4) * front);
      if (fract(seed * 13.0) > 0.66) s.colour = mix(s.colour, hair, 0.9 * front * smoothstep(1.612, 1.598, q.y + 0.25 * max(0.0, 0.035 - abs(q.x)) * step(1.583, q.y)) * step(1.53, q.y) * (1.0 - blob(f, vec2(0.0, 1.583), vec2(0.024, 0.006), 0.3)));   // beard
      s.shade *= mix(0.45, 1.0, smoothstep(1.52, 1.575, q.y - q.z * 0.1));
    } else if (zone == 6.0) {
      float band = max(smoothstep(0.024 + px, 0.022, abs(q.y - 1.02)), smoothstep(0.020 + px, 0.018, abs(abs(q.x) - 0.115)) * step(1.02, q.y));
      s.colour = mix(s.colour, vec3(0.62, 0.62, 0.58), band * 0.9);
      s.colour *= 1.0 - 0.4 * smoothstep(0.004 + px, 0.0, abs(q.x)) * step(q.z, 0.0);
      n = normalize(n + vec3(0.12 * sin(q.y * 40.0 + q.x * 30.0), 0.0, 0.0));
    } else if (zone == 4.0 && q.y > 1.66) { float rib = sin(atan(q.x, q.z) * 46.0) * smoothstep(0.006, 0.002, px); s.colour *= 0.9 + 0.12 * rib; }
    s.normal = n;
    return s;
  }`;

const JACKETS = [0x2f3f55, 0x4d5a38, 0xb8892f, 0x8c3a2c, 0x5b5f62, 0x2d5f61, 0x9a8a6c, 0x26282b, 0xc7b53a, 0x6a3a4a, 0x3d6a8c, 0x7a5a3c, 0xb0a894];
const TROUSERS = [0x2c3442, 0x3a3630, 0x5a5444, 0x23252a, 0x4a5262, 0x6b5f48];
const HATS = [0xa83a2a, 0x3a4a5e, 0xc79a3a, 0x4d5a3a, 0x2a2a2c, 0xc46a86, 0xd8d0bc, 0x356468];
const SKINS = [0xd9a58a, 0xc98f70, 0xe0b498, 0x9a6648, 0x6e4630, 0xcf9a7c];
const FLOATS = 28;

/**
 * @typedef {object} Person
 * @property {number} x @property {number} y @property {number} z where they stand when nothing is happening
 * @property {number} yaw @property {string} kind @property {number} seed @property {string} act what they do with their arms
 * @property {number} side which side of the road: 1 right, -1 left
 * @property {number} calm how slowly they sway
 * @property {number} ex @property {number} ez how far they have stepped away
 * @property {number} hop height off the ground @property {number} hopT seconds since the last jump
 * @property {number} look @property {number} turn head and body following the car
 * @property {number} mood 0..1 excitement @property {number} fear 0..1
 * @property {number[]} arms @property {number[]} legs @property {number[]} lean the pose being shown
 */

/**
 * @param {import('../../types').RenderCtx} ctx
 * @param {any} shade
 */
export function createPeople(ctx, shade) {
  const { stage } = ctx, list = stage.props.filter((p) => p.kind === 'marshal' || p.kind === 'spectator'), n = list.length;
  const geometry = buildBody(), data = new Float32Array(Math.max(1, n) * FLOATS), buffer = new THREE.InstancedInterleavedBuffer(data, FLOATS);
  buffer.setUsage(THREE.DynamicDrawUsage);
  ['iPos', 'iArmR', 'iArmL', 'iBody', 'iLegs', 'iPaint', 'iGear'].forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
  geometry.instanceCount = 0;
  const material = litMaterial(shade, { vertexHead: VERTEX.head, vertex: VERTEX.body, fragmentHead: SURFACE_GLSL + SURFACE, fragment: 'Surface s = personSurface(); gl_FragColor = vec4(shine(s, 0.8, 0.95, 1.0), 1.0);', side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.castShadow = ctx.quality.shadows; mesh.name = 'people';
  mesh.customDepthMaterial = depthMaterial(shade, { vertexHead: VERTEX.head, vertex: VERTEX.body });

  const pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, near = [];
  /** @type {Person[]} */
  const people = list.map((p) => {
    const rng = new Rng(p.seed + 11), marshal = p.kind === 'marshal';
    stage.locate(p.x, p.z, p.s, pos);
    // nobody stands inside a tree
    let { x, z } = p;
    for (let k = 0; k < 6 && stage.treesNear(x, z, 0.3, near).length; k++) { const a = pos.yaw + (rng.chance(0.5) ? 0 : Math.PI); x = p.x - Math.sin(a) * 0.35 * (k + 1); z = p.z - Math.cos(a) * 0.35 * (k + 1); }
    const act = marshal ? 'marshal' : rng.pick(['pockets', 'pockets', 'film', 'crossed', 'cup', 'wave', 'clap', 'film', 'idle', 'point']);
    return { x, y: stage.heightAt(x, z), z, yaw: p.yaw, kind: p.kind, seed: p.seed, act, side: Math.sign(pos.lat) || 1, calm: rng.range(0.6, 1.4), ex: 0, ez: 0, hop: 0, hopT: 9, look: 0, turn: 0, mood: 0, fear: 0, arms: [0, 0, 0, 0, 0, 0, 0, 0], legs: [0, 0], lean: [0, 0] };
  });
  const gearOf = people.map((p) => {
    const rng = new Rng(p.seed * 3 + 5), marshal = p.kind === 'marshal';
    const hat = marshal ? GEAR.cap : rng.pick([GEAR.beanie, GEAR.beanie, GEAR.cap, GEAR.cap, GEAR.longHair, GEAR.longHair, GEAR.shortHair, GEAR.shortHair, GEAR.bucket]);
    const hand = marshal ? GEAR.flag : p.act === 'film' ? (rng.chance(0.3) ? GEAR.camera : GEAR.phone) : p.act === 'cup' ? GEAR.cup : 0;
    return { top: marshal ? 0x2a2e33 : rng.pick(JACKETS), legs: marshal ? 0x25272b : rng.pick(TROUSERS), hat: marshal ? 0xc8641e : rng.pick(HATS), skin: rng.pick(SKINS), gear: [hat, hand, marshal ? GEAR.tabard : rng.chance(0.25) ? GEAR.backpack : 0, rng.int(4) + rng.next() * 0.99], size: rng.range(0.93, 1.05) * (hat === GEAR.longHair ? 0.95 : 1) };
  });

  /** arms [R forward, side, elbow, in, L ...], legs [crouch, stride], lean [forward, side] */
  const pose = (p, t, near01) => {
    const k = p.seed * 0.37, slow = Math.sin(t * 0.7 * p.calm + k), beat = t * 7 + k;
    let a;
    switch (p.act) {
      case 'film': a = [1.12, 0.04, 1.62, 0.34, 1.06, 0.04, 1.66, 0.42]; break;
      case 'crossed': a = [0.62, -0.02, 1.72, 1.12, 0.50, 0.0, 1.80, 1.18]; break;
      case 'cup': a = [0.42, 0.12, 1.55 + 0.25 * Math.max(0, Math.sin(t * 0.33 + k) - 0.7) * 3, 0.25, -0.12, 0.22, 0.8, 0.55]; break;
      case 'wave': a = [2.75, 0.30, 0.45 + 0.42 * Math.sin(beat), 0.2, -0.1, 0.16, 0.35, 0.1]; break;
      case 'clap': a = [0.72, 0.06, 1.35, 0.62 + 0.20 * Math.sin(beat * 1.6), 0.72, 0.06, 1.35, 0.62 + 0.20 * Math.sin(beat * 1.6)]; break;
      case 'point': a = [1.42 + 0.05 * slow, 0.12, 0.10, 0, -0.12, 0.2, 0.75, 0.5]; break;
      case 'marshal': a = near01 > 0.15 ? [1.55 + 0.35 * Math.sin(beat * 0.8), 0.42, 0.25, 0.1, 0.35, 0.2, 1.3, 0.6] : [0.30, 0.12, 0.85, 0.2, -0.05, 0.14, 0.3, 0.1]; break;
      case 'idle': a = [0.06 + 0.05 * slow, 0.09, 0.34, 0.35, -0.04 - 0.05 * slow, 0.10, 0.42, 0.45]; break;
      default: a = [-0.34, 0.20, 1.02, 0.72, -0.30, 0.22, 0.98, 0.70];
    }
    // the car is here: about half of them lose their composure
    if (near01 > 0 && p.act !== 'film' && p.act !== 'marshal' && p.act !== 'cup' && p.seed % 5 < 3) {
      const jig = Math.sin(beat * 1.3), c = [2.72, 0.36, 0.35 + 0.3 * jig, 0.1, 2.66, 0.36, 0.35 - 0.3 * jig, 0.1];
      a = a.map((v, i) => lerp(v, p.seed % 2 && i > 3 ? v : c[i], near01));
    }
    return a;
  };
  const SCARED = [1.25, 0.75, 0.9, 0.1, 1.15, 0.8, 1.0, 0.1];
  let clock = 0;

  /** @param {number} dt @param {import('../../types').Run} run @param {any} eye */
  function update(dt, run, eye) {
    clock += dt;
    const car = run.car, speed = Math.hypot(car.vel.x, car.vel.z), hx = speed > 0.5 ? car.vel.x / speed : -Math.sin(car.yaw), hz = speed > 0.5 ? car.vel.z / speed : -Math.cos(car.yaw);
    let count = 0;
    for (let i = 0; i < n; i++) {
      const p = people[i], px = p.x + p.ex, pz = p.z + p.ez, dx = px - car.pos.x, dz = pz - car.pos.z, d = Math.hypot(dx, dz);
      if ((px - eye.x) ** 2 + (pz - eye.z) ** 2 > 130 * 130) { p.ex = p.ez = p.hop = 0; continue; }
      // where will the car pass? ahead = metres along its path, off = metres to the side of it
      const ahead = dx * hx + dz * hz, off = dx * -hz + dz * hx, side = Math.sign(off) || p.side;
      const close = clamp01(1 - (d - 6) / 34) * clamp01(speed / 7);
      const soon = speed > 5 && ahead > -2.5 && ahead < 3 + speed * 0.75;
      let tx = 0, tz = 0, pace = 1.1;
      if (soon && Math.abs(off) < 3.4) {
        // step back, or dive if it is really coming this way. "Away" is off the car's path, never across it
        const urgent = Math.abs(off) < 1.9, clear = (urgent ? 2.6 : 3.9) - Math.abs(off) + 0.2;
        tx = p.ex + -hz * side * clear; tz = p.ez + hx * side * clear; pace = urgent ? 6.5 : 3.6;
        if (p.hopT > 1.2) { p.hopT = 0; p.fear = 1; }
      } else if (speed > 8 && ahead > -1.5 && ahead < 4 + speed * 0.95 && Math.abs(off) < 7.4 && p.seed % 10 < 7) {
        // not in the way, but that was close: a hop backward, away from the road
        tx = Math.sin(p.yaw) * 0.85; tz = Math.cos(p.yaw) * 0.85; pace = 2.6;
        if (p.hopT > 2.5) { p.hopT = 0; p.fear = 0.85; }
      } else if (p.fear > 0.35) { tx = p.ex; tz = p.ez; }        // stay there and stare for a moment
      const gx = tx - p.ex, gz = tz - p.ez, g = Math.hypot(gx, gz), step = Math.min(g, pace * dt);
      if (g > 1e-4) { p.ex += (gx / g) * step; p.ez += (gz / g) * step; }
      const moving = dt > 0 ? step / dt : 0;
      p.hopT += dt; p.fear = Math.max(0, p.fear - dt * 0.45);
      p.hop = p.hopT < 0.42 ? Math.sin((p.hopT / 0.42) * Math.PI) * 0.24 : 0;
      p.y = stage.heightAt(p.x + p.ex, p.z + p.ez);
      p.mood = damp(p.mood, close, 5, dt);
      // follow the car: eyes first, then the whole body
      const facing = p.yaw + p.turn, want = d < 95 && (speed > 1 || run.phase !== 'running') ? wrapAngle(Math.atan2(dx, dz) - facing) : 0;
      if (Math.abs(want) > 0.75 && d < 60) p.turn = wrapAngle(p.turn + clamp(want, -1, 1) * 3.4 * dt); else if (d > 70) p.turn = damp(p.turn, 0, 1, dt);
      p.look = damp(p.look, clamp(want, -1.15, 1.15), 7, dt);
      const arms = pose(p, clock, p.mood), scared = clamp01(p.fear * 1.6 - 0.35), walk = clamp01(moving / 2);
      for (let k = 0; k < 8; k++) p.arms[k] = damp(p.arms[k], lerp(arms[k], SCARED[k], scared), 12, dt || 1);
      p.legs[0] = damp(p.legs[0], p.hopT < 0.12 ? 0.5 : p.hopT < 0.42 ? 0.15 : p.hopT < 0.62 ? 0.42 : 0.03 + 0.05 * p.mood, 18, dt || 1);
      p.legs[1] = Math.sin(clock * (moving > 2.5 ? 15 : 9) + i) * 0.55 * walk;
      p.lean[0] = damp(p.lean[0], p.act === 'film' ? 0.05 : 0.02 + 0.05 * Math.sin(clock * 0.5 + p.seed) - 0.28 * scared + 0.10 * p.mood * (1 - scared), 8, dt || 1);
      p.lean[1] = 0.03 * Math.sin(clock * 0.41 * p.calm + p.seed);

      const o = count++ * FLOATS, q = gearOf[i], a = p.arms;
      data[o] = p.x + p.ex; data[o + 1] = p.y; data[o + 2] = p.z + p.ez; data[o + 3] = facing;
      for (let k = 0; k < 8; k++) data[o + 4 + k] = a[k];
      data[o + 12] = p.lean[0]; data[o + 13] = p.lean[1]; data[o + 14] = p.look; data[o + 15] = -0.04 + 0.04 * Math.sin(clock * 0.9 + p.seed) + (p.act === 'film' ? -0.05 : 0);
      data[o + 16] = p.legs[0]; data[o + 17] = p.legs[1]; data[o + 18] = p.hop; data[o + 19] = q.size;
      data[o + 20] = q.top; data[o + 21] = q.legs; data[o + 22] = q.hat; data[o + 23] = q.skin;
      data[o + 24] = q.gear[0]; data[o + 25] = q.gear[1]; data[o + 26] = q.gear[2]; data[o + 27] = q.gear[3];
    }
    geometry.instanceCount = count; mesh.visible = count > 0;
    if (count) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, count * FLOATS); buffer.needsUpdate = true; }
  }
  return {
    mesh, people, update,
    reset() { for (const p of people) { p.ex = p.ez = p.turn = p.fear = p.hop = p.mood = 0; p.hopT = 9; } },
    dispose() { geometry.dispose(); material.dispose(); mesh.customDepthMaterial.dispose(); },
  };
}
