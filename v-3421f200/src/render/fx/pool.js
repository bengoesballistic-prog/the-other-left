// A ring of particles that live on the graphics card. The CPU writes 20 numbers once, when a particle is born;
// from then on the vertex shader works out where it is from its age. No per-frame updates, one draw call per pool.
import * as THREE from '../../../vendor/three.module.js';

const STRIDE = 20;

/** Where a particle is, `age` seconds after it was born. Drag pulls it toward the wind; heavy bits bounce once and lie still. */
export const MOTION_GLSL = /* glsl */ `
  attribute vec4 aFrom;      // x, y, z, time of birth
  attribute vec4 aPush;      // velocity, life in seconds
  attribute vec4 aForm;      // size at birth, size at death, kind, random 0..1
  attribute vec4 aTint;      // r, g, b, strength
  attribute vec4 aWorld;     // ground height where it will come down, gravity, drag, time it stays on the ground
  uniform float uNow; uniform vec3 uWind;

  vec3 fly(float age, out vec3 vel, out float landed) {
    float g = aWorld.y, k = max(aWorld.z, 0.01), e = exp(-k * age);
    vec3 drift = uWind + vec3(0.0, -g / k, 0.0);          // where drag and gravity settle
    vec3 p = aFrom.xyz + drift * age + (aPush.xyz - drift) * (1.0 - e) / k;
    vel = drift + (aPush.xyz - drift) * e; landed = 0.0;
    return p;
  }
  // throwable things: plain ballistics, one bounce, then rest
  vec3 toss(float age, out vec3 vel, out float landed) {
    float g = aWorld.y, y0 = aFrom.y - aWorld.x, vy = aPush.y, hit = (vy + sqrt(max(0.0, vy * vy + 2.0 * g * max(y0, 0.0)))) / g;
    float slow = 1.0 / (1.0 + aWorld.z * min(age, hit));
    landed = 0.0;
    if (age < hit) {
      vel = vec3(aPush.x * slow, vy - g * age, aPush.z * slow);
      return vec3(aFrom.x + aPush.x * age * slow, aFrom.y + vy * age - 0.5 * g * age * age, aFrom.z + aPush.z * age * slow);
    }
    vec2 at = aFrom.xz + aPush.xz * hit * slow, along = aPush.xz * slow * 0.35;
    float up = (g * hit - vy) * 0.28, t = age - hit, stop = 2.0 * up / g;
    landed = smoothstep(stop * 0.5, stop + 0.05, t);
    float q = min(t, stop);
    vel = vec3(along.x, up - g * q, along.y) * (1.0 - landed);
    return vec3(at.x + along.x * q, aWorld.x + max(0.0, up * q - 0.5 * g * q * q), at.y + along.y * q);
  }
`;

export class Pool {
  /**
   * @param {number} count most particles alive at once
   * @param {THREE.BufferGeometry} shape drawn once per particle
   * @param {THREE.Material} material
   */
  constructor(count, shape, material) {
    this.count = count; this.next = 0; this.first = -1; this.wrote = 0;
    this.data = new Float32Array(count * STRIDE);
    for (let i = 0; i < count; i++) this.data[i * STRIDE + 3] = -1e6;        // long dead
    const buffer = (this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE));
    buffer.setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', shape.attributes.position); g.setIndex(shape.index);
    ['aFrom', 'aPush', 'aForm', 'aTint', 'aWorld'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    g.instanceCount = count;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    this.last = -1e6;            // when the youngest particle dies: lets an idle pool skip its draw call
  }

  /** All positions are world space, times in seconds on the pool's own clock. */
  add(now, x, y, z, vx, vy, vz, life, size0, size1, kind, random, r, g, b, strength, ground, gravity, drag, stay = 0) {
    const i = this.next, o = i * STRIDE, d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = now;
    d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life;
    d[o + 8] = size0; d[o + 9] = size1; d[o + 10] = kind; d[o + 11] = random;
    d[o + 12] = r; d[o + 13] = g; d[o + 14] = b; d[o + 15] = strength;
    d[o + 16] = ground; d[o + 17] = gravity; d[o + 18] = drag; d[o + 19] = stay;
    if (this.first < 0) this.first = i;
    this.next = (i + 1) % this.count; this.wrote++;
    this.last = Math.max(this.last, now + life);
  }

  /** Send the new ones to the graphics card. Ranges pile up until three.js has really uploaded them, then it clears the list. */
  flush(now) {
    this.mesh.visible = now < this.last;
    if (!this.wrote) return;
    const b = this.buffer;
    if (this.wrote >= this.count || b.updateRanges.length > 40) { b.clearUpdateRanges(); b.addUpdateRange(0, this.data.length); }
    else if (this.first + this.wrote <= this.count) b.addUpdateRange(this.first * STRIDE, this.wrote * STRIDE);
    else { b.addUpdateRange(this.first * STRIDE, (this.count - this.first) * STRIDE); b.addUpdateRange(0, this.next * STRIDE); }
    b.needsUpdate = true; this.first = -1; this.wrote = 0;
  }

  clear() {
    for (let i = 0; i < this.count; i++) this.data[i * STRIDE + 3] = -1e6;
    this.first = 0; this.wrote = this.count; this.last = -1e6;
  }
  dispose() { this.mesh.geometry.dispose(); /** @type {THREE.Material} */ (this.mesh.material).dispose(); }
}

/** A square from -1 to 1. */
export function card() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
