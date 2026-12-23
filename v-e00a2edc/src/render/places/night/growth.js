// Things that grow, as meshes: tubes for wood, cards for leaves. A tree is made once per shape and then stands about many times.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, lerp, noise2, smoothstep } from '../../../core/math.js';
import { SPRAY } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Growth {
  constructor() { this.wood = { p: [], n: [], uv: [], i: [] }; this.leaf = { p: [], n: [], uv: [], i: [] }; }
  /**
   * A tube along points, uv in metres. lump: how the outline of a ring bulges, for roots and furrowed trunks.
   * @param {THREE.Vector3[]} pts @param {number[]} radii @param {number} sides @param {(ring: number, angle: number) => number} [lump]
   */
  tube(pts, radii, sides, lump) {
    const { p, n, uv, i } = this.wood, first = p.length / 3, dir = V(0, 0, 0), a = V(1, 0, 0), b = V(0, 0, 0), q = V(0, 0, 0); let along = 0;
    for (let r = 0; r < pts.length; r++) {
      dir.subVectors(pts[Math.min(pts.length - 1, r + 1)], pts[Math.max(0, r - 1)]).normalize();
      a.addScaledVector(dir, -a.dot(dir)).normalize(); b.crossVectors(dir, a); if (r) along += pts[r].distanceTo(pts[r - 1]);
      for (let k = 0; k <= sides; k++) {
        const g = (k / sides) * Math.PI * 2, R = radii[r] * (lump ? lump(r, g) : 1); q.copy(a).multiplyScalar(Math.cos(g)).addScaledVector(b, Math.sin(g));
        p.push(pts[r].x + q.x * R, pts[r].y + q.y * R, pts[r].z + q.z * R); n.push(q.x, q.y, q.z); uv.push((k / sides) * Math.max(1, Math.round(radii[0] * 6.28 / 0.75)), along / 1.1);
      }
    }
    for (let r = 0; r + 1 < pts.length; r++) for (let k = 0; k < sides; k++) { const o = first + r * (sides + 1) + k, u = o + sides + 1; i.push(o, o + 1, u, o + 1, u + 1, u); }
  }
  /** A picture from the sheet of sprays. at: where its stalk begins, up: which way and how far it goes, wide: half its width @param {THREE.Vector3} at @param {THREE.Vector3} up @param {THREE.Vector3} wide @param {number} cell @param {THREE.Vector3} [face] */
  card(at, up, wide, cell, face) {
    const { p, n, uv, i } = this.leaf, o = p.length / 3, f = face || V(0, 0, 0).crossVectors(wide, up).normalize(), u0 = (cell % 4) / 4 + 0.002, v0 = Math.floor(cell / 4) / 2 + 0.003, u1 = u0 + 0.246, v1 = v0 + 0.494;
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { p.push(at.x + wide.x * s + up.x * t, at.y + wide.y * s + up.y * t, at.z + wide.z * s + up.z * t); n.push(f.x, f.y, f.z); uv.push(s < 0 ? u0 : u1, t ? v0 : v1); }
    i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  /** @param {'wood' | 'leaf'} part */
  geometry(part) {
    const s = this[part], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(s.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2)); g.setIndex(s.i); g.computeBoundingSphere();
    return g;
  }
}

/**
 * A big old tree, 1 = as tall as `tall` m. It leans toward +X, where the light over the lane has been for two hundred years.
 * @param {{ seed: number, tall: number, r: number, fork: number, limbs: number, lean: number, spread: number, spray: number, leaves: number, ivy: number, rough: number, fine: boolean }} o
 */
export function oldTree({ seed, tall, r, fork, limbs, lean, spread, spray, leaves, ivy, rough, fine }) {
  const rng = new Rng(seed), g = new Growth(), up = V(0, 1, 0), sides = fine ? 11 : 6;
  // the trunk: straight where the car can hit it, leaning above, with roots that hold on to the bank
  const lobes = rng.int(3) + 4, phase = rng.range(0, 6), heights = fine ? [-0.7, -0.05, 0.16, 0.42, 0.9, 1.7, 2.7, fork * 0.75, fork] : [-0.6, 0.2, 1.4, fork * 0.6, fork];
  const bend = (y) => V(lean * Math.max(0, y - 0.8) ** 1.45 * 0.12, y, 0.16 * Math.sin(y * 0.8 + phase));
  const flare = (y) => (y < 0 ? 1.75 : 1 + 0.95 * Math.exp(-y * 2.9)) * lerp(1, 0.74, clamp01(y / fork));
  g.tube(heights.map(bend), heights.map((y) => r * flare(y)), sides, (k, a) => { const y = heights[k]; return 1 + (0.34 * Math.exp(-Math.max(0, y) * 2.4)) * Math.sin(a * lobes + phase) + rough * 0.10 * noise2(Math.cos(a) * 1.7 + y * 0.6, Math.sin(a) * 1.7 + seed, 3); });
  if (fine) for (let k = 0; k < lobes; k++) {   // roots, running down the bank
    const a = -phase / lobes + (Math.PI / 2 + k * Math.PI * 2) / lobes, len = rng.range(0.9, 1.9), w = r * rng.range(0.26, 0.42), pts = [];
    for (let t = 0; t <= 4; t++) { const d = r * 0.8 + (len * t) / 4, b = a + 0.25 * Math.sin(t * 1.7 + k); pts.push(V(Math.cos(b) * d, 0.24 - 0.13 * t - (Math.cos(b) > 0.3 ? 0.10 * t : 0), -Math.sin(b) * d)); }
    g.tube(pts, [w, w * 0.8, w * 0.6, w * 0.42, w * 0.2], 5);
  }
  const tips = [];
  /** one branch, crooked, giving off others */
  const grow = (from, dir, long, w, deep) => {
    const n = fine ? (deep ? 5 : 3) : deep > 1 ? 3 : 2, pts = [from.clone()], d = dir.clone().normalize(), at = from.clone(), ws = [w];
    for (let k = 1; k <= n; k++) { d.x += rng.range(-0.26, 0.26); d.y += rng.range(-0.2, 0.26); d.z += rng.range(-0.26, 0.26); d.normalize(); at.addScaledVector(d, long / n); pts.push(at.clone()); ws.push(lerp(w, w * 0.34, k / n)); }
    if (deep > 0 || fine) g.tube(pts, ws, deep > 1 ? (fine ? 7 : 4) : fine && deep ? 4 : 3);
    if (deep > 0) { const more = deep > 1 ? 4 : 3; for (let q = 0; q < more; q++) { const k = 1 + Math.min(n - 1, Math.floor(rng.range(0.25, 1) * n)), side = V(rng.range(-1, 1), rng.range(-0.25, 0.75), rng.range(-1, 1)).normalize(); grow(pts[k], d.clone().multiplyScalar(0.75).add(side), long * rng.range(0.42, 0.66), ws[k] * 0.62, deep - 1); } }
    if (deep < 2) tips.push([pts[n - 1], pts[n], d.clone(), deep]);
  };
  const top = bend(fork), wtop = r * 0.74;
  for (let k = 0; k < limbs; k++) {
    // the first two reach over the lane, the others go wherever there is room
    const a = k === 0 ? rng.range(-0.35, 0.35) : k === 1 ? rng.range(0.5, 0.95) : (k / limbs) * 6.28 + rng.range(-0.3, 0.3), rise = k === 0 ? 0.34 : rng.range(0.5, 1.3), low = k < 2 ? rng.range(-1.1, -0.2) : 0;
    grow(bend(fork + low), V(Math.cos(a), rise, -Math.sin(a)), (tall - fork) * spread * (k === 0 ? 0.62 : rng.range(0.5, 0.72)), wtop * rng.range(0.46, 0.62), 2);
  }
  grow(top, V(lean * 0.3, 1, 0), (tall - fork) * 0.6, wtop * 0.66, 2);
  // leaves on the outer half: a spray here and there, not a ball
  for (let k = 0; k < leaves; k++) {
    const [a, b, d] = tips[k % tips.length], at = a.clone().lerp(b, rng.range(0, 1)), size = rng.range(1.15, 2.1) * (fine ? 1 : 1.35), out = d.clone().multiplyScalar(0.8).add(V(rng.range(-1, 1), rng.range(-0.85, 0.35), rng.range(-1, 1))).normalize(), side = V(rng.range(-1, 1), rng.range(-0.4, 0.4), rng.range(-1, 1)).cross(out).normalize();
    g.card(at, out.multiplyScalar(size), side.multiplyScalar(size * 0.5), rng.chance(0.13) ? SPRAY.twigs : spray);
  }
  // ivy climbs the side away from the wind
  for (let k = 0; k < ivy; k++) { const a = rng.range(0, 6.28), y = rng.range(-0.1, 1) * fork * 0.62, R = r * flare(y) * 1.10 + 0.03, c = bend(y), f = V(Math.cos(a), 0, -Math.sin(a)), h = rng.range(0.9, 1.7); g.card(V(c.x + f.x * R, y, c.z + f.z * R), V(bend(y + h).x - c.x - f.x * r * 0.08, h, 0), V(-f.z, 0, f.x).multiplyScalar(h * 0.34), SPRAY.ivy, f.clone().addScaledVector(up, 0.25).normalize()); }
  return g;
}

/** Thin stems out of one stool, half bare: hazel, ash, whatever the deer left. */
export function youngTree(seed, tall, r, fine) {
  const rng = new Rng(seed), g = new Growth(), stems = 3;
  for (let k = 0; k < stems; k++) {
    const a = (k / stems) * 6.28 + rng.range(-0.4, 0.4), h = tall * (k ? rng.range(0.55, 0.85) : 1), out = k ? 0.17 : 0.05, pts = [], w = r * (k ? 0.6 : 1);
    for (let t = 0; t <= (fine ? 6 : 3); t++) { const y = (h * t) / (fine ? 6 : 3); pts.push(V(Math.cos(a) * y * out + 0.1 * Math.sin(y * 1.1 + k * 2) + 0.03 * y ** 1.3, y - 0.2, Math.sin(a) * y * out + 0.1 * Math.cos(y * 0.9 + k))); }
    g.tube(pts, pts.map((_, i) => w * lerp(1, 0.2, i / (pts.length - 1))), fine ? 6 : 4);
    for (let q = 0; q < (fine ? 8 : 5); q++) { const t = rng.range(0.35, 1) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(t)), at = pts[i].clone().lerp(pts[i + 1], t - i), b = rng.range(0, 6.28), s = rng.range(0.8, 1.4), o = V(Math.cos(b), rng.range(0.1, 0.8), Math.sin(b)).normalize(); g.card(at, o.clone().multiplyScalar(s), V(-o.z, rng.range(-0.3, 0.3), o.x).normalize().multiplyScalar(s * 0.5), rng.chance(0.45) ? SPRAY.twigs : SPRAY.beech); }
  }
  return g;
}

/** A dark evergreen lump: holly, and the yews among the graves. */
export function evergreen(seed, tall, wide, cards) {
  const rng = new Rng(seed), g = new Growth();
  g.tube([V(0, -0.2, 0), V(0.05, tall * 0.3, 0), V(0, tall * 0.8, 0.05)], [0.13, 0.09, 0.03], 5);
  for (let k = 0; k < cards; k++) { const t = (k + 0.5) / cards, a = k * 2.399, y = tall * lerp(0.05, 0.78, t), R = wide * Math.sin(Math.PI * lerp(0.28, 0.98, t)) ** 0.8, s = rng.range(0.8, 1.2) * wide * 0.85, f = V(Math.cos(a), 0.55 * smoothstep(0.3, 1, t) + 0.1, Math.sin(a)).normalize(); g.card(V(f.x * R * 0.5, y, f.z * R * 0.5), V(f.x * 0.75, rng.range(0.15, 0.7), f.z * 0.75).multiplyScalar(s), V(-f.z, rng.range(-0.25, 0.25), f.x).multiplyScalar(s * 0.62), SPRAY.holly, f); }
  return g;
}

/** A boulder that has not moved since the ice did, 1 = its radius. */
export function boulder(seed) {
  const g = new Growth(), at = [[-0.5, 0.95], [0, 1.02], [0.35, 1.0], [0.75, 0.84], [1.08, 0.52], [1.26, 0.16], [1.28, 0.001]];
  g.tube(at.map(([y], i) => V(0.05 * i, y, 0.04 * i)), at.map(([, r]) => r), 10, (k, a) => 1 + 0.34 * noise2(Math.cos(a) * 1.3 + k * 0.7, Math.sin(a) * 1.3 + seed, 4));
  return g;
}
/** What is left of one that fell. 1 = its radius, 1 m tall */
export function stump(seed) {
  const g = new Growth(); g.tube([V(0, -0.5, 0), V(0, 0, 0), V(0, 0.25, 0), V(0.02, 0.98, 0)], [1.7, 1.45, 1.08, 1], 11, (k, a) => 1 + (k < 2 ? 0.2 : 0.06) * Math.sin(a * 5 + seed)); g.tube([V(0.02, 0.98, 0), V(0.02, 1.0, 0), V(0.02, 0.96, 0)], [1, 0.9, 0.001], 11); return g;
}
