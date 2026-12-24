// What grows here: cypresses, olives, stone pines, palms, agaves, oleander, and the scrub that hangs on to everything else.
// Every kind has a model for close up and a few cards for far away. Where they stand comes from stage.trees; the small stuff nobody
// can hit is scattered here.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, lerp, noise2, smoothstep } from '../../../core/math.js';
import { edgeOf } from '../../lens.js';
import { LEAF, leafUv } from './leaves.js';
import { LIGHT, depthMaterial, litMaterial, shadeOf } from './lit.js';

const TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Cards and tubes glued together. Heights are shares of the plant's own height, so one model fits all sizes. */
class Leafy {
  constructor() { this.p = []; this.n = []; this.uv = []; this.k = []; this.i = []; }
  vertex(p, n, u, v, shade, sway) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v); this.k.push(shade, sway); return this.p.length / 3 - 1; }
  /** A card standing on `foot`, reaching along `up`, as wide as `side`. Lit as if it were part of something round (`n`) */
  card(foot, up, side, n, cell, shade = 1, sway = 0.5) {
    const [u0, v0, u1, v1] = leafUv(cell), a = foot.clone().addScaledVector(side, -0.5), b = foot.clone().addScaledVector(side, 0.5), low = shade * 0.72;
    const i = [this.vertex(a, n, u0, v0, low, sway * 0.6), this.vertex(b, n, u1, v0, low, sway * 0.6), this.vertex(b.clone().add(up), n, u1, v1, shade, sway), this.vertex(a.clone().add(up), n, u0, v1, shade, sway)];
    this.i.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  /** Rings [y, radius, x, z] joined up */
  tube(rings, sides, cell, shade = 1, repeat = 1) {
    const [u0, v0, u1, v1] = leafUv(cell), first = this.p.length / 3;
    rings.forEach(([y, r, x = 0, z = 0], k) => { for (let i = 0; i <= sides; i++) { const a = (i / sides) * TAU, t = (k * repeat) % 1.0001; this.vertex(V(x + Math.cos(a) * r, y, z + Math.sin(a) * r), V(Math.cos(a), 0.15, Math.sin(a)).normalize(), lerp(u0, u1, i / sides), lerp(v0, v1, rings.length > 1 ? (repeat === 1 ? k / (rings.length - 1) : t) : 0), shade, 0); } });
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) { const a = first + k * (sides + 1) + i, b = a + sides + 1; this.i.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  /** Cards all over a flattened ball. from: lowest direction that gets any, -1..1 */
  ball(rng, { at, rx, ry, many, size, cell, from = -0.3, sway = 0.6 }) {
    const cells = Array.isArray(cell) ? cell : [cell];
    for (let k = 0; k < many; k++) {
      const y = lerp(from, 1, (k + 0.5) / many), a = k * 2.39996 + rng.range(-0.4, 0.4), q = Math.sqrt(Math.max(0, 1 - y * y)), n = V(Math.cos(a) * q, y, Math.sin(a) * q), s = size * rng.range(0.8, 1.2), deep = rng.range(0.62, 0.95);
      const out = V(n.x * rx, n.y * ry, n.z * rx).multiplyScalar(deep), up = V(n.x * 0.55 + rng.range(-0.3, 0.3), 0.75 + 0.3 * n.y, n.z * 0.55 + rng.range(-0.3, 0.3)).normalize(), side = V(rng.range(-1, 1), rng.range(-0.25, 0.25), rng.range(-1, 1)).cross(up).normalize();
      const foot = at.clone().add(out).addScaledVector(up, -s * 0.5);
      this.card(foot, up.multiplyScalar(s), side.multiplyScalar(s), V(n.x, n.y * 0.8 + 0.35, n.z).normalize(), rng.pick(cells), lerp(0.62, 1.08, (n.y + 1) / 2) * lerp(0.8, 1, deep), sway);
    }
  }
  geometry() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.k, 2));
    g.setIndex(this.i); return g;
  }
}

/** Two crossed pictures of the whole thing */
const crossed = (m, h, w, cell, planes = 2, shade = 1) => { for (let k = 0; k < planes; k++) { const a = (k / planes) * Math.PI + 0.3; m.card(V(0, 0, 0), V(0, h, 0), V(Math.cos(a) * w, 0, Math.sin(a) * w), V(-Math.sin(a) * 0.4, 0.75, Math.cos(a) * 0.4).normalize(), cell, shade, 0.35); } };

/** kind: [close up, far away, how far the first one is used (m)] */
const MODELS = {
  30: [(rng) => {
    const m = new Leafy(), rad = (t) => 0.098 * Math.sin(Math.PI * Math.min(1, (0.03 + t) ** 0.62)) ** 0.8;
    m.tube([[0, 0.012], [0.12, 0.01]], 5, LEAF.bark, 0.8);
    m.tube([0.03, 0.1, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9, 0.985].map((t) => [t, rad(t) * 0.8]), 8, LEAF.scrub, 0.34);
    for (let k = 0; k < 96; k++) { const t = 0.02 + 0.93 * (k / 96), a = k * 2.4, r = rad(t), n = V(Math.cos(a), 0.3, Math.sin(a)).normalize(), l = lerp(0.17, 0.12, t); m.card(V(Math.cos(a) * r * 0.72, t - l * 0.25, Math.sin(a) * r * 0.72), V(Math.cos(a) * 0.018, l, Math.sin(a) * 0.018), V(-Math.sin(a) * l * 0.62, 0, Math.cos(a) * l * 0.62), n, LEAF.cypress, rng.range(0.85, 1.15), 0.3 + t); }
    return m;
  }, () => { const m = new Leafy(); crossed(m, 1.02, 0.98, LEAF.silhouette, 3, 1.05); return m; }, 46],
  31: [(rng) => {
    const m = new Leafy(); m.tube([[0, 0.085], [0.1, 0.062, 0.01], [0.24, 0.055, 0.035, 0.02], [0.36, 0.045, 0.02, 0.05]], 7, LEAF.bark, 0.95);
    for (const [x, z] of [[0.2, 0.1], [-0.2, 0.12], [0.02, -0.2]]) m.tube([[0.3, 0.036, 0.02, 0.04], [0.48, 0.024, x * 0.6, z * 0.6], [0.66, 0.012, x, z]], 5, LEAF.bark, 0.9);
    for (const [x, y, z, q] of [[0.24, 0.66, 0.12, 0.26], [-0.25, 0.64, 0.14, 0.25], [0.02, 0.7, -0.24, 0.27], [0, 0.8, 0.03, 0.24]]) m.ball(rng, { at: V(x, y, z), rx: q, ry: q * 0.75, many: 15, size: 0.27, cell: LEAF.olive, from: -0.6 });
    return m;
  }, (rng) => { const m = new Leafy(); m.tube([[0, 0.07], [0.45, 0.04, 0.02, 0.04]], 4, LEAF.bark, 0.8); m.ball(rng, { at: V(0, 0.68, 0), rx: 0.36, ry: 0.25, many: 9, size: 0.48, cell: LEAF.olive, from: -0.5 }); return m; }, 42],
  33: [(rng) => agave(rng, 19, 4), (rng) => agave(rng, 9, 2), 30],
  34: [(rng) => { const m = new Leafy(); m.ball(rng, { at: V(0, 0.42, 0), rx: 0.42, ry: 0.5, many: 26, size: 0.44, cell: [LEAF.oleander, LEAF.oleander, LEAF.white], from: -0.75 }); return m; }, (rng) => { const m = new Leafy(); m.ball(rng, { at: V(0, 0.42, 0), rx: 0.32, ry: 0.35, many: 7, size: 0.66, cell: LEAF.oleander, from: -0.4 }); return m; }, 36],
  35: [(rng) => palm(rng, 26, 4, 9), (rng) => palm(rng, 13, 2, 5), 60],
  36: [(rng) => {
    const m = new Leafy(); m.tube([[0, 0.034], [0.3, 0.026, 0.015], [0.62, 0.021, 0.035, 0.01]], 7, LEAF.bark, 1);
    for (let k = 0; k < 6; k++) { const a = k * 1.05; m.tube([[0.56, 0.014, 0.034, 0.01], [0.72, 0.008, 0.034 + Math.cos(a) * 0.17, Math.sin(a) * 0.17]], 4, LEAF.bark, 0.85); }
    m.ball(rng, { at: V(0.03, 0.78, 0.01), rx: 0.4, ry: 0.17, many: 54, size: 0.25, cell: LEAF.pine, from: -0.35, sway: 0.4 }); return m;
  }, (rng) => { const m = new Leafy(); m.tube([[0, 0.03], [0.66, 0.02, 0.035, 0.01]], 4, LEAF.bark, 0.9); m.ball(rng, { at: V(0.03, 0.78, 0.01), rx: 0.33, ry: 0.13, many: 13, size: 0.42, cell: LEAF.pine, from: -0.25 }); return m; }, 60],
  // from here on: nothing you can hit
  40: [(rng) => { const m = new Leafy(); m.ball(rng, { at: V(0, 0.38, 0), rx: 0.55, ry: 0.42, many: 11, size: 0.78, cell: LEAF.scrub, from: -0.1 }); return m; }, (rng) => { const m = new Leafy(); m.ball(rng, { at: V(0, 0.36, 0), rx: 0.4, ry: 0.25, many: 4, size: 1.05, cell: LEAF.scrub, from: 0.05 }); return m; }, 34],
  41: [() => { const m = new Leafy(); crossed(m, 1, 1.1, LEAF.grass, 3, 1.05); return m; }, () => { const m = new Leafy(); crossed(m, 1, 1.1, LEAF.grass, 1); return m; }, 18],
  42: [(rng) => { const m = new Leafy(); m.ball(rng, { at: V(0, 0.38, 0), rx: 0.5, ry: 0.45, many: 10, size: 0.72, cell: LEAF.broom, from: -0.1 }); return m; }, (rng) => { const m = new Leafy(); m.ball(rng, { at: V(0, 0.36, 0), rx: 0.35, ry: 0.25, many: 4, size: 1, cell: LEAF.broom, from: 0.05 }); return m; }, 34],
  43: [(rng) => { const m = new Leafy(); m.ball(rng, { at: V(0, 0.45, 0), rx: 0.6, ry: 0.5, many: 14, size: 0.62, cell: LEAF.bougain, from: -0.8 }); return m; }, (rng) => { const m = new Leafy(); m.ball(rng, { at: V(0, 0.45, 0), rx: 0.4, ry: 0.35, many: 5, size: 0.9, cell: LEAF.bougain, from: -0.4 }); return m; }, 40],
  // somebody comes up here once a week and changes them
  44: [() => { const m = new Leafy(); crossed(m, 1, 1, LEAF.bunch, 3, 1.1); return m; }, () => { const m = new Leafy(); crossed(m, 1, 1, LEAF.bunch, 2, 1.1); return m; }, 25],
};
function agave(rng, many, bits) {
  const m = new Leafy(), [u0, v0, u1, v1] = leafUv(LEAF.agave);
  for (let k = 0; k < many; k++) {
    const a = k * 2.4, tip = lerp(1.35, 0.35, k / many) + rng.range(-0.1, 0.1), l = 0.95 * rng.range(0.85, 1.1), w = 0.085, sx = -Math.sin(a), sz = Math.cos(a); let prev = null, r = 0.03, y = 0.02;
    for (let j = 0; j <= bits; j++) {
      const t = j / bits, lean = tip * (0.55 + 0.7 * t), wide = w * (t < 0.3 ? lerp(0.75, 1, t / 0.3) : 1 - ((t - 0.3) / 0.7) ** 1.6) + 0.002; if (j) { r += (l / bits) * Math.sin(lean); y += (l / bits) * Math.cos(lean); }
      const n = V(-Math.cos(a) * Math.cos(lean), Math.sin(lean) + 0.2, -Math.sin(a) * Math.cos(lean)).normalize(), c = V(Math.cos(a) * r, y, Math.sin(a) * r), shade = lerp(0.6, 1.1, t);
      const p = [-1, 0, 1].map((e) => m.vertex(V(c.x + sx * wide * e, c.y + Math.abs(e) * wide * 0.5, c.z + sz * wide * e), V(n.x - sx * e * 0.5, n.y, n.z - sz * e * 0.5).normalize(), lerp(u0, u1, (e + 1) / 2), lerp(v0, v1, t), shade, 0));
      if (prev) for (const e of [0, 1]) m.i.push(prev[e], prev[e + 1], p[e], prev[e + 1], p[e + 1], p[e]);
      prev = p;
    }
  }
  return m;
}
function palm(rng, many, bits, sides) {
  const m = new Leafy(), [u0, v0, u1, v1] = leafUv(LEAF.palm), top = 0.8;
  m.tube([0, 0.06, 0.2, 0.35, 0.5, 0.65, 0.78, 0.81].map((y, i) => [y, i === 0 ? 0.042 : i > 5 ? 0.034 : 0.027, 0.02 * Math.sin(y * 3)]), sides, LEAF.palmBark, 0.95, 0.5);
  for (let k = 0; k < many; k++) {
    const a = k * 2.4 + rng.range(-0.2, 0.2), rise = lerp(1.25, -0.35, (k / many) ** 0.8), l = 0.36 * rng.range(0.9, 1.1), sx = -Math.sin(a), sz = Math.cos(a); let prev = null, r = 0.01, y = top;
    for (let j = 0; j <= bits; j++) {
      const t = j / bits, tilt = rise - t * 1.35; if (j) { r += (l / bits) * Math.cos(tilt); y += (l / bits) * Math.sin(tilt); }
      const c = V(0.012 + Math.cos(a) * r, y, Math.sin(a) * r), n = V(-Math.cos(a) * Math.sin(tilt), Math.cos(tilt) + 0.2, -Math.sin(a) * Math.sin(tilt)).normalize(), w = 0.085;
      const p = [-1, 0, 1].map((e) => m.vertex(V(c.x + sx * w * e, c.y - Math.abs(e) * w * 0.35, c.z + sz * w * e), n, lerp(u0, u1, (e + 1) / 2), lerp(v0, v1, t), lerp(0.75, 1.1, t) * (rise < 0 ? 0.8 : 1), 0.4 + t));
      if (prev) for (const e of [0, 1]) m.i.push(prev[e], prev[e + 1], p[e], prev[e + 1], p[e + 1], p[e]);
      prev = p;
    }
  }
  return m;
}

/** Small things without a collider: [x, y, z, height, turn, tone] per kind */
function scatter(stage, amount, extra) {
  const v = stage.survey, rng = new Rng(stage.n + 31), list = { 40: [], 41: [], 42: [], 43: [...extra] }, spot = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  const put = (kind, x, y, z, h) => list[kind].push([x, y, z, h, rng.range(0, TAU), rng.next()]);
  // bushes and grass on the rock beside the road: in the cracks of the faces, along the top, hanging over the edge
  for (let s = 6; s < Math.min(stage.length, v.quayFrom - 14); s += 1.15 / amount) for (const side of [-1, 1]) {
    const at = Math.round(s), half = stage.width[at] / 2, dot = (e) => { const [x, z] = v.off(s, side * (half + e)); return [x, stage.heightAt(x, z), z]; }, top = dot(3), low = dot(0.8), rise = top[1] - low[1], roll = rng.next();
    if (rise > 1.6) {
      if (roll < 0.34) { const e = rng.range(2.4, 4.6), [x, y, z] = dot(e); put(rng.chance(0.2) ? 42 : 40, x, y - 0.15, z, rng.range(0.6, 1.5)); }
      else if (roll < 0.50) { const t = rng.range(0.25, 0.85), e = lerp(1.0, 1.9, t), [x, , z] = dot(e); put(rng.chance(0.75) ? 40 : 41, x, low[1] + rise * t - 0.2, z, rng.range(0.35, 0.8)); }
      else if (roll < 0.66) { const [x, y, z] = dot(rng.range(0.55, 0.85)); put(41, x, y - 0.05, z, rng.range(0.2, 0.45)); }
    } else {
      for (let q = rng.int(3); q > 0; q--) { const [x, y, z] = dot(rng.range(0.3, 1.0)); put(41, x, y - 0.06, z, rng.range(0.15, 0.55)); }
      if (rise < -1.5 && roll > 0.5) { const t = rng.range(0.15, 0.6), [x, , z] = dot(lerp(1.1, 1.9, t)); put(rng.chance(0.25) ? 42 : 40, x, low[1] + rise * t - 0.2, z, rng.range(0.5, 1.1)); }
      if (rise > -1.5 && roll < 0.3) { const [x, y, z] = dot(rng.range(1.5, 6)); put(41, x, y - 0.05, z, rng.range(0.35, 0.7)); }
    }
  }
  // the scrub on the slopes
  const cell = 5.2 / Math.sqrt(amount);
  for (let z = stage.minZ; z < stage.maxZ; z += cell) for (let x = stage.minX; x < stage.maxX; x += cell) {
    const jx = x + rng.range(0, cell), jz = z + rng.range(0, cell), roll = rng.next(), k = rng.next(), big = rng.range(0.7, 1.7), d = v.inland(jx, jz);
    if (d < 5) continue;
    stage.locate(jx, jz, null, spot);
    if (spot.edge < 4.5 || spot.edge > 95 || (spot.s > v.quayFrom - 12 && spot.edge < 14) || v.pads.slice(0, 2).some((p) => Math.hypot(jx - p.x, jz - p.z) < p.r)) continue;
    const thick = 0.5 + 0.5 * noise2(jx / 23, jz / 23, 61), town = v.gentle(jx);
    if (roll > (0.25 + 0.75 * smoothstep(0.35, 0.7, thick)) * (1 - 0.7 * town)) continue;
    if (k > 0.7) for (let q = 0; q < 2; q++) { const gx = jx + rng.range(-1.6, 1.6), gz = jz + rng.range(-1.6, 1.6); put(41, gx, stage.heightAt(gx, gz) - 0.05, gz, big * rng.range(0.3, 0.7)); }
    put(k < 0.13 ? 42 : k < 0.7 ? 40 : 41, jx, stage.heightAt(jx, jz) - 0.2, jz, k < 0.7 ? big * lerp(0.8, 1.35, thick) : big * 0.6);
  }
  return list;
}

/**
 * @param {import('../../../types').RenderCtx} ctx @param {any} leaves the picture from leaves.js @param {number[][]} climbers things that grow up walls: [x, y, z, height, turn, tone]
 */
export function createPlants(ctx, leaves, climbers = []) {
  const { stage, scene, quality } = ctx, { trees } = stage, group = new THREE.Group(); group.name = 'plants';
  const lite = quality.level === 'low', all = scatter(stage, { low: 0.4, medium: 0.85, high: 1.2 }[quality.level], climbers);
  for (let i = 0; i < trees.n; i++) { const k = trees.kind[i]; if (k !== 32 && MODELS[k]) (all[k] ??= []).push([trees.x[i], trees.y[i] - 0.08, trees.z[i], trees.h[i], trees.rot[i], (trees.rot[i] * 7.7) % 1]); }

  all[44] = []; for (const p of stage.props) if (p.kind === 'flowers') for (let k = 0; k < 4; k++) all[44].push([p.x + 0.24 * Math.cos(k * 1.7), p.y - 0.04, p.z + 0.24 * Math.sin(k * 1.7), 0.36 + 0.05 * k, k * 2.1, 0.5]);

  const head = 'attribute vec2 aLeaf; attribute vec4 aPlace; attribute vec2 aTurn; uniform float uSwap; varying vec2 vUv; varying vec3 vN; varying vec3 vTint; varying float vGone;';
  const vertex = /* glsl */ `
    vec3 q = position * aPlace.w; q.xz = turn(q.xz, aTurn.x); worldNormal = normal; worldNormal.xz = turn(worldNormal.xz, aTurn.x);
    float gust = sin(uTime * 1.3 + aPlace.x * 0.13 + aPlace.z * 0.11) + 0.5 * sin(uTime * 3.1 + aPlace.x * 0.7 + position.y * 4.0);
    q.xz += uWind * gust * aLeaf.y * 0.012 * min(aPlace.w, 5.0) * smoothstep(0.0, 0.4, position.y);
    worldPos = q + aPlace.xyz; vN = worldNormal; vUv = uv; vGone = (distance(aPlace.xyz, uEye) - uSwap) / 9.0;
    vTint = aLeaf.x * mix(vec3(0.80, 0.86, 0.80), vec3(1.18, 1.10, 0.92), aTurn.y);`;
  const uMap = { value: leaves }, make = (far, swap) => litMaterial(shadeOf(scene), {
    vertexHead: head, vertex, side: THREE.DoubleSide, uniforms: { uMap, uSwap: { value: swap } },
    fragmentHead: `uniform sampler2D uMap; varying vec2 vUv; varying vec3 vN; varying vec3 vTint; varying float vGone;\n${LIGHT}`,
    fragment: /* glsl */ `
      vec4 t = texture2D(uMap, vUv);
      // leaves get thinner in every smaller copy of a picture. Far away anything that is left of one counts as a whole one
      vec2 dx = dFdx(vUv) * float(textureSize(uMap, 0).x), dy = dFdy(vUv) * float(textureSize(uMap, 0).x); float small = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
      if (t.a * (1.0 + 0.42 * small) < 0.42) discard;
      if (${far ? 'speckle() > vGone' : 'speckle() < vGone'}) discard;
      vec3 c = t.rgb * vTint, n = normalize(vN); vec3 v = normalize(uEye - vWorld);
      // leaves let some of the light through when the sun is behind them
      float through = pow(max(dot(-v, uSun), 0.0), 3.0) * 0.55 + 0.16;
      gl_FragColor = vec4(lit(c, n, 0.80, 1.0) + c * c * 1.6 * sunColour() * through * sunReaches(99.0, 1.0), 1.0);`,
  });
  const shadow = depthMaterial(shadeOf(scene), { vertexHead: head, vertex, uniforms: { uMap, uSwap: { value: 0 } }, fragmentHead: 'uniform sampler2D uMap; varying vec2 vUv; varying vec3 vN; varying vec3 vTint; varying float vGone;', fragment: 'if (texture2D(uMap, vUv).a < 0.42) discard;' });

  /** @type {{ rows: number[][], near: any, far: any, swap: number, reach: number }[]} */
  const kinds = [], materials = [shadow];
  for (const key of Object.keys(all)) {
    const rows = all[key], [close, away, swapAt] = MODELS[key], k = Number(key), small = k >= 40 && k < 43, swap = swapAt * (lite ? 0.55 : 1); if (!rows.length) continue;
    const mesh = (fn, far) => {
      const g = fn(new Rng(k * 7 + 3)).geometry(), place = new THREE.InstancedBufferAttribute(new Float32Array(rows.length * 4), 4), turn = new THREE.InstancedBufferAttribute(new Float32Array(rows.length * 2), 2);
      place.setUsage(THREE.DynamicDrawUsage); turn.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aPlace', place); g.setAttribute('aTurn', turn); g.instanceCount = 0;
      const mat = make(far, swap); materials.push(mat);
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = `plant ${key}${far ? ' far' : ''}`; m.receiveShadow = true; m.renderOrder = 8; m.castShadow = quality.shadows && !far && k !== 41; m.customDepthMaterial = shadow; group.add(m); return m;
    };
    kinds.push({ rows, near: mesh(close, false), far: mesh(away, true), swap, reach: (small ? (k === 41 ? 55 : 150) : 420) * (lite ? 0.6 : 1) });
  }
  scene.add(group);

  const eye = new THREE.Vector3(), was = new THREE.Vector3(1e9, 0, 0), dir = new THREE.Vector3(), old = new THREE.Vector3();
  const fill = (/** @type {number} */ edge) => {
    for (const { rows, near, far, swap, reach } of kinds) {
      let a = 0, b = 0; const np = near.geometry.attributes.aPlace.array, nt = near.geometry.attributes.aTurn.array, fp = far.geometry.attributes.aPlace.array, ft = far.geometry.attributes.aTurn.array;
      for (const r of rows) {
        const dx = r[0] - eye.x, dy = r[1] - eye.y, dz = r[2] - eye.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        // far off only what is in front: the mirror is too small to miss the rest
        if (d > reach || (d > 45 && dx * dir.x + dz * dir.z < d * edge)) continue;
        if (d < swap + 16) { np.set([r[0], r[1], r[2], r[3]], a * 4); nt[a * 2] = r[4]; nt[a * 2 + 1] = r[5]; a++; }
        if (d > swap - 7) { fp.set([r[0], r[1], r[2], r[3]], b * 4); ft[b * 2] = r[4]; ft[b * 2 + 1] = r[5]; b++; }
      }
      for (const [m, n] of [[near, a], [far, b]]) { m.geometry.instanceCount = n; m.visible = n > 0; for (const at of ['aPlace', 'aTurn']) { const q = m.geometry.attributes[at]; q.clearUpdateRanges(); q.addUpdateRange(0, n * q.itemSize); q.needsUpdate = true; } }
    }
  };
  return {
    group,
    update(dt, run, view, camera) {
      eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
      if (eye.distanceToSquared(was) > 25 || dir.dot(old) < 0.96) { was.copy(eye); old.copy(dir); fill(edgeOf(camera, 0.48)); }
    },
    dispose() { scene.remove(group); for (const m of /** @type {any[]} */ (group.children)) m.geometry.dispose(); for (const m of materials) m.dispose(); },
  };
}
