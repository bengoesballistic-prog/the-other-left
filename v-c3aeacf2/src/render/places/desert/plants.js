// What grows here, and what has given up: saguaros, prickly pears, dry bushes, dead trees, driftwood, and grass the colour of straw.
// Every kind has a model for close up and a cheap one for far away. What can be hit comes from stage.trees; grass and small bushes are scattered here.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, lerp, noise2, smoothstep } from '../../../core/math.js';
import { edgeOf } from '../../lens.js';
import { LIGHT, depthMaterial, litMaterial, shadeOf } from './light.js';

const TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z);
const CELL = { plain: 0, twigs: 1, grass: 2, ball: 3 }, GRID = 2;
const uvOf = (k) => { const x = k % GRID, y = Math.floor(k / GRID), m = 0.006; return [x / GRID + m, 1 - (y + 1) / GRID + m, (x + 1) / GRID - m, 1 - y / GRID - m]; };

/** Four squares: solid stuff, a dry bush, a tuft of grass, a tumbleweed. The colour comes from the model, the picture only knows light and dark. */
export function twigTexture(renderer, cell = 256) {
  const size = cell * GRID, canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const c = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', { willReadFrequently: true })), rng = new Rng(606), r = (a, b) => rng.range(a, b), grey = (l) => `rgb(${l | 0},${l | 0},${l | 0})`;
  const square = (k, fn) => { c.save(); c.translate((k % GRID) * cell, Math.floor(k / GRID) * cell); c.beginPath(); c.rect(1, 1, cell - 2, cell - 2); c.clip(); c.scale(cell, cell); c.lineCap = 'round'; fn(); c.restore(); };
  const line = (x0, y0, x1, y1, x2, y2, w, l) => { c.strokeStyle = grey(l); c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x1, y1, x2, y2); c.stroke(); };
  square(CELL.plain, () => { c.fillStyle = grey(205); c.fillRect(0, 0, 1, 1); for (let k = 0; k < 900; k++) { const x = rng.next(), y = rng.next(); line(x, y, x, y + 0.03, x + r(-0.01, 0.01), y + r(0.02, 0.12), r(0.003, 0.01), r(140, 255)); } });
  square(CELL.twigs, () => {
    const grow = (x, y, a, l, w, deep) => { const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; line(x, y, x + Math.cos(a) * l * 0.5 + r(-0.02, 0.02), y + Math.sin(a) * l * 0.5, x2, y2, w, r(120, 215)); if (deep) for (let k = 0; k < 4; k++) { const t = r(0.35, 1); grow(lerp(x, x2, t), lerp(y, y2, t), a + r(-0.85, 0.85), l * r(0.4, 0.66), w * 0.62, deep - 1); } };
    for (let k = 0; k < 15; k++) grow(0.5 + r(-0.07, 0.07), 0.99, r(-2.75, -0.39), r(0.24, 0.42), 0.012, 3);
    for (let k = 0; k < 260; k++) { const a = r(-3.1, 0), d = r(0.25, 0.47); c.fillStyle = grey(r(150, 250)); c.beginPath(); c.ellipse(0.5 + Math.cos(a) * d, 0.95 + Math.sin(a) * d * 1.75, 0.008, 0.005, r(0, 3), 0, 7); c.fill(); }
  });
  square(CELL.grass, () => { for (let k = 0; k < 150; k++) { const x = 0.5 + r(-0.17, 0.17), a = r(-2.35, -0.79), l = r(0.3, 0.97); line(x, 1, x + Math.cos(a) * l * 0.2, 1 - l * 0.6, x + Math.cos(a) * l * 0.62, 1 + Math.sin(a) * l, r(0.004, 0.008), r(130, 255)); } });
  square(CELL.ball, () => { for (let k = 0; k < 62; k++) { const a = r(0, TAU), b = a + r(0.6, 2.4), d = 0.47 * Math.sqrt(r(0.2, 1)), q = 0.47 * Math.sqrt(r(0.2, 1)); line(0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, 0.5 + Math.cos((a + b) / 2) * 0.5, 0.5 + Math.sin((a + b) / 2) * 0.5, 0.5 + Math.cos(b) * q, 0.5 + Math.sin(b) * q, r(0.004, 0.009), r(95, 235)); } });
  const d = c.getImageData(0, 0, size, size).data, flip = new Uint8Array(d.length);
  // what is see-through still has a colour, or every twig gets a dark rim as soon as it is small
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 40) d[i] = d[i + 1] = d[i + 2] = 175;
  for (let y = 0; y < size; y++) flip.set(d.subarray(y * size * 4, (y + 1) * size * 4), (size - 1 - y) * size * 4);
  const t = new THREE.DataTexture(flip, size, size, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  return t;
}

/** Tubes and cards glued together. Heights are shares of the plant's own height, so one model fits all sizes. */
export class Model {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  vertex(p, n, u, v, c, sway = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v); this.c.push(c[0], c[1], c[2], sway); return this.p.length / 3 - 1; }
  /** A tube along `path`, as thick as `rad(t)`, closed at its end. ribs: every other side stands out by this share, in colour `crest` */
  tube(path, rad, sides, colour, { ribs = 0, crest = colour, sway = 0 } = {}) {
    const [u0, v0, u1, v1] = uvOf(CELL.plain), curve = path.length > 2 ? new THREE.CatmullRomCurve3(path) : new THREE.LineCurve3(path[0], path[1]), rows = path.length > 2 ? path.length * (sides > 10 ? 3 : 2) : 1, first = this.p.length / 3;
    let side = V(1, 0, 0);
    for (let j = 0; j <= rows; j++) {
      const t = 1 - (1 - j / rows) ** 1.7, at = curve.getPoint(t), dir = curve.getTangent(t); side = side.addScaledVector(dir, -side.dot(dir)).normalize(); const up = V(0, 0, 0).crossVectors(dir, side), r = rad(t), slope = (rad(Math.max(0, t - 0.04)) - rad(Math.min(1, t + 0.04))) / (0.08 * curve.getLength());
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * TAU, out = ribs && i % 2 ? 1 : 0, n = V(0, 0, 0).addScaledVector(side, Math.cos(a)).addScaledVector(up, Math.sin(a)); this.vertex(at.clone().addScaledVector(n, r * (1 - ribs * (1 - out))), n.clone().addScaledVector(dir, slope).normalize(), lerp(u0, u1, i / sides), lerp(v0, v1, (t * 2) % 1), out ? crest : colour, sway * t);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) { const a = first + j * (sides + 1) + i, b = a + sides + 1; this.i.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  /** A flattened ball: a pad of a cactus. up: which way it grows, face: which way it looks */
  pad(foot, up, face, long, wide, thick, colour, round = 9) {
    const [u0, v0, u1, v1] = uvOf(CELL.plain), side = V(0, 0, 0).crossVectors(up, face).normalize(), mid = foot.clone().addScaledVector(up, long * 0.48), first = this.p.length / 3, rows = 5;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= round; i++) {
      const b = (j / rows) * Math.PI, a = (i / round) * TAU, y = -Math.cos(b), q = Math.sin(b), x = Math.cos(a) * q, z = Math.sin(a) * q, w = wide * (0.82 + 0.18 * y);
      this.vertex(mid.clone().addScaledVector(up, y * long * 0.5).addScaledVector(side, x * w * 0.5).addScaledVector(face, z * thick * 0.5), V(0, 0, 0).addScaledVector(up, y * 0.5).addScaledVector(side, x * 0.6).addScaledVector(face, z * 1.5).normalize(), lerp(u0, u1, i / round), lerp(v0, v1, j / rows), colour.map((k) => k * (0.72 + 0.28 * (y * 0.5 + 0.5))));
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < round; i++) { const a = first + j * (round + 1) + i, b = a + round + 1; this.i.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  card(foot, up, side, cell, colour, sway = 0.5) {
    const [u0, v0, u1, v1] = uvOf(cell), n = V(up.x * 0.4 + side.z * 0.3, 1, up.z * 0.4 - side.x * 0.3).normalize(), a = foot.clone().addScaledVector(side, -0.5), b = foot.clone().addScaledVector(side, 0.5), low = colour.map((k) => k * 0.6);
    const i = [this.vertex(a, n, u0, v0, low), this.vertex(b, n, u1, v0, low), this.vertex(b.clone().add(up), n, u1, v1, colour, sway), this.vertex(a.clone().add(up), n, u0, v1, colour, sway)]; this.i.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  geometry() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aDye', new THREE.Float32BufferAttribute(this.c, 4)); g.setIndex(this.i); return g;
  }
}

const FLESH = [0.105, 0.150, 0.062], SPINE = [0.40, 0.41, 0.235], PAD = [0.17, 0.235, 0.085], DEAD = [0.36, 0.315, 0.27], BLEACHED = [0.62, 0.55, 0.46], STRAW = [0.50, 0.335, 0.125], BUSH = [0.40, 0.335, 0.175];
/** round at the top, a little thinner at the foot */
const stem = (r) => (t) => r * Math.min(1, 0.80 + 0.8 * t) * Math.sqrt(Math.max(0.004, 1 - Math.max(0, (t - 0.9) / 0.1) ** 2));

/** arms: [where on the trunk 0..1, which way, how far out, how high] */
function saguaro(m, arms, near) {
  const sides = near ? 20 : 7, o = near ? { ribs: 0.17, crest: SPINE } : {}, body = near ? FLESH : FLESH.map((k, i) => (k + SPINE[i] * 0.7) / 1.8);
  m.tube([V(0, -0.02, 0), V(0.004, 0.35, 0), V(-0.004, 0.7, 0.003), V(0, 1, 0)], stem(0.0600), sides, body, o);
  for (const [at, a, out, high] of arms) { const x = Math.cos(a), z = Math.sin(a); m.tube([V(x * 0.03, at, z * 0.03), V(x * out * 0.75, at + 0.015, z * out * 0.75), V(x * out, at + 0.09, z * out), V(x * out, at + high * 0.6, z * out), V(x * out * 1.03, at + high, z * out * 1.03)], (t) => stem(0.043)(Math.max(0.3, t)), near ? 12 : 5, body, o); }
}
function pear(m, rng, many, round) {
  const pads = [];
  for (let k = 0; k < many; k++) {
    const under = k > 3 ? pads[rng.int(Math.min(pads.length, 8))] : null, a = rng.range(0, TAU), lean = under ? rng.range(0.15, 0.75) : rng.range(0.1, 0.55), up = V(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean)), b = rng.range(0, TAU), long = rng.range(0.3, 0.42);
    const foot = under ? under.top.clone() : V(Math.cos(k * 1.7) * 0.18, -0.08, Math.sin(k * 1.7) * 0.18); if (foot.y > 0.72) continue;
    const face = V(Math.cos(b), 0, Math.sin(b)); face.addScaledVector(up, -face.dot(up)).normalize(); const tint = PAD.map((q) => q * rng.range(0.8, 1.2)); if (rng.chance(0.2)) tint[0] *= 1.7;
    m.pad(foot, up, face, long, long * 0.8, 0.06, tint, round); const top = foot.clone().addScaledVector(up, long * 0.93); pads.push({ top });
    if (round > 6 && rng.chance(0.5)) for (let j = -1; j < 2; j++) { const s = V(0, 0, 0).crossVectors(up, face).normalize(); m.pad(top.clone().addScaledVector(s, j * long * 0.2), up.clone().addScaledVector(s, j * 0.5).normalize(), face, 0.085, 0.055, 0.055, [0.42, 0.045, 0.075], 5); }
  }
}
function bush(m, rng, cards, colour, h = 1) {
  for (let k = 0; k < cards; k++) { const a = (k / cards) * Math.PI + rng.range(-0.2, 0.2), lean = rng.range(-0.35, 0.35); m.card(V(-Math.sin(a) * lean * 0.3, -0.05, Math.cos(a) * lean * 0.3), V(-Math.sin(a) * lean, h * rng.range(0.85, 1.05), Math.cos(a) * lean), V(Math.cos(a) * 1.5, 0, Math.sin(a) * 1.5), CELL.twigs, colour.map((q) => q * rng.range(0.8, 1.15)), 0.4); }
}
function snag(m, rng, deep, sides) {
  const grow = (from, dir, l, r, left) => {
    const mid = from.clone().addScaledVector(dir, l * 0.5).add(V(rng.range(-0.04, 0.04), 0, rng.range(-0.04, 0.04))), to = from.clone().addScaledVector(dir, l); m.tube(left === deep ? [from, mid, to] : [from, to], (t) => lerp(r, r * 0.55, t), Math.max(3, sides - (deep - left)), DEAD.map((k) => k * rng.range(0.85, 1.15)));
    if (left) for (let k = 0; k < 3; k++) { const a = rng.range(0, TAU), q = dir.clone().add(V(Math.cos(a) * 0.8, rng.range(0.1, 0.5), Math.sin(a) * 0.8)).normalize(); grow(k ? from.clone().lerp(to, rng.range(0.55, 1)) : to, q, l * rng.range(0.5, 0.75), r * 0.5, left - 1); }
  };
  grow(V(0, -0.03, 0), V(0.12, 1, 0.05).normalize(), 0.42, 0.038, deep);
}

/** kind: [models close up (they take turns), model for far away, m up to which the first is used, m up to which there is anything] */
const MODELS = {
  21: [[[[0.42, 0.3, 0.17, 0.33], [0.5, 3.5, 0.16, 0.28]], [[0.36, 1.2, 0.18, 0.42], [0.55, 4.1, 0.15, 0.2], [0.47, 2.9, 0.17, 0.3]], [], [[0.45, 2.2, 0.16, 0.26]]].map((arms) => (m) => saguaro(m, arms, true)), (m) => saguaro(m, [[0.42, 0.3, 0.17, 0.33], [0.5, 3.5, 0.16, 0.28]], false), 34, 620],
  22: [[(m, rng) => bush(m, rng, 7, BUSH), (m, rng) => bush(m, rng, 7, [0.33, 0.33, 0.20])], (m, rng) => bush(m, rng, 3, BUSH), 40, 260],
  23: [[(m, rng) => pear(m, rng, 17, 8), (m, rng) => pear(m, rng, 12, 8)], (m, rng) => pear(m, rng, 8, 4), 24, 200],
  27: [[(m, rng) => snag(m, rng, 3, 7)], (m, rng) => snag(m, rng, 2, 4), 60, 420],
  28: [[(m, rng) => { m.tube([V(-2.1, 0.12, 0.2), V(-0.8, 0.42, -0.1), V(0.6, 0.5, 0.05), V(2.0, 0.85, -0.25)], (t) => lerp(0.30, 0.10, t), 9, BLEACHED); m.tube([V(0.3, 0.5, 0), V(0.9, 0.9, 0.6), V(1.2, 1.5, 0.9)], (t) => lerp(0.13, 0.03, t), 6, BLEACHED); m.tube([V(-1, 0.4, 0), V(-1.3, 0.8, -0.7), V(-1.1, 1.2, -1.3)], (t) => lerp(0.12, 0.03, t), 6, BLEACHED); }], (m) => m.tube([V(-2.1, 0.12, 0.2), V(2.0, 0.85, -0.25)], (t) => lerp(0.30, 0.10, t), 5, BLEACHED), 45, 220],
  // from here on: nothing you can hit
  40: [[(m, rng) => { for (let k = 0; k < 3; k++) { const a = k * 1.05 + rng.range(-0.2, 0.2); m.card(V(0, -0.04, 0), V(rng.range(-0.1, 0.1), 1, rng.range(-0.1, 0.1)), V(Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15), CELL.grass, STRAW, 0.8); } }], (m) => m.card(V(0, -0.04, 0), V(0, 1, 0), V(1.2, 0, 0.3), CELL.grass, STRAW, 0.8), 20, 85],
  41: [[(m, rng) => bush(m, rng, 4, [0.36, 0.35, 0.17])], (m, rng) => bush(m, rng, 2, [0.36, 0.35, 0.17]), 32, 170],
};

/** Small things without a collider: grass along the road and in the lee of everything, low bushes out on the plain. [x, y, z, height, turn, tone] per kind */
function scatter(stage, amount) {
  const v = stage.survey, rng = new Rng(stage.n + 31), list = { 40: [], 41: [] }, spot = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  const put = (kind, x, z, h) => list[kind].push([x, stage.heightAt(x, z) - 0.03, z, h, rng.range(0, TAU), rng.next()]);
  for (let s = 4; s < stage.length - 4; s += 0.75 / amount) {
    const i = Math.round(s), side = rng.chance(0.5) ? 1 : -1, e = 0.7 + 10 * rng.next() ** 1.7, lat = side * (stage.width[i] / 2 + e), x = stage.px[i] + Math.cos(stage.yaw[i]) * lat, z = stage.pz[i] - Math.sin(stage.yaw[i]) * lat, thick = 0.5 + 0.5 * noise2(x / 17, z / 17, 91);
    if (Number.isFinite(stage.walls.at[side > 0 ? 1 : 0][i]) || Math.abs(v.river(x, z)) < 24 || rng.next() > smoothstep(0.30, 0.72, thick)) continue;
    put(40, x, z, rng.range(0.14, 0.42) * lerp(0.8, 1.2, thick)); if (rng.chance(0.12) && e > 2) put(41, x + 0.4, z + 0.3, rng.range(0.35, 0.8));
  }
  const step = 9 / Math.sqrt(amount);
  for (let z = stage.minZ; z < stage.maxZ; z += step) for (let x = stage.minX; x < stage.maxX; x += step) {
    const jx = x + rng.range(0, step), jz = z + rng.range(0, step), roll = rng.next(), k = rng.next(); stage.locate(jx, jz, null, spot);
    if (spot.edge < 9 || spot.edge > 110 || roll > 0.45 * smoothstep(0.35, 0.65, 0.5 + 0.5 * noise2(jx / 41, jz / 41, 92)) || v.rock(jx, jz) > 0 || Math.abs(v.river(jx, jz)) < 25) continue;
    const m = v.mesa(jx, jz); if (m > 0 && m < 1) continue; put(k < 0.8 ? 41 : 40, jx, jz, rng.range(0.4, 0.95));
  }
  return list;
}

/** @param {import('../../../types').RenderCtx} ctx @param {any} twigs the picture from twigTexture() */
export function createPlants(ctx, twigs) {
  const { stage, scene, quality } = ctx, { trees } = stage, group = new THREE.Group(); group.name = 'plants';
  const lite = quality.level === 'low', all = scatter(stage, { low: 0.4, medium: 0.9, high: 1.3 }[quality.level]);
  for (let i = 0; i < trees.n; i++) { const k = trees.kind[i]; if (MODELS[k]) (all[k] ??= []).push([trees.x[i], trees.y[i] - 0.05, trees.z[i], trees.h[i], trees.rot[i], (trees.rot[i] * 7.7) % 1]); }

  const head = 'attribute vec4 aDye; attribute vec4 aPlace; attribute vec2 aTurn; varying vec2 vUv; varying vec3 vN; varying vec3 vTint; varying float vGone; uniform float uSwap;';
  const vertex = /* glsl */ `
    vec3 q = position * aPlace.w; q.xz = turn(q.xz, aTurn.x); worldNormal = normal; worldNormal.xz = turn(worldNormal.xz, aTurn.x);
    if (aDye.a > 0.0) { float gust = sin(uTime * 1.7 + aPlace.x * 0.13 + aPlace.z * 0.11) + 0.6 * sin(uTime * 4.7 + aPlace.x * 0.9); q.xz += uWind * gust * aDye.a * 0.05 * min(aPlace.w, 1.5); }
    worldPos = q + aPlace.xyz; vN = worldNormal; vUv = uv; vTint = aDye.rgb * mix(0.82, 1.16, aTurn.y); vGone = (distance(aPlace.xyz, uEye) - uSwap) / 8.0;`;
  const uMap = { value: twigs }, make = (far, swap) => litMaterial(shadeOf(scene), {
    vertexHead: head, vertex, side: THREE.DoubleSide, uniforms: { uMap, uSwap: { value: swap } },
    fragmentHead: `uniform sampler2D uMap; varying vec2 vUv; varying vec3 vN; varying vec3 vTint; varying float vGone;\n${LIGHT}`,
    fragment: /* glsl */ `
      if (${far ? 'speckle() > vGone' : 'speckle() < vGone'}) discard;
      vec4 t = texture2D(uMap, vUv);
      // twigs get thinner in every smaller copy of a picture. Far away anything that is left of one counts as a whole one
      vec2 w = fwidth(vUv) * float(textureSize(uMap, 0).x); float small = max(0.0, log2(max(w.x, w.y)));
      if (t.a * (1.0 + 0.55 * small) < 0.40) discard;
      vec3 n = normalize(vN); vec2 thin = vec2(1.0, 0.94);
      gl_FragColor = vec4(lit(t.rgb * vTint * 1.25, n, thin, 1.0), 1.0);`,
  });
  const shadow = depthMaterial(shadeOf(scene), { vertexHead: head, vertex, uniforms: { uMap, uSwap: { value: 0 } }, fragmentHead: 'uniform sampler2D uMap; varying vec2 vUv; varying vec3 vN; varying vec3 vTint; varying float vGone;', fragment: 'if (texture2D(uMap, vUv).a < 0.40) discard;' });

  /** @type {{ rows: number[][], near: any[], far: any, swap: number, reach: number }[]} */
  const kinds = [], materials = [shadow];
  for (const key of Object.keys(all)) {
    const rows = all[key], [close, away, swapAt, reach] = MODELS[key], k = Number(key), swap = swapAt * (lite ? 0.55 : 1); if (!rows.length) continue;
    const mesh = (fn, far, room, seed) => {
      const model = new Model(); fn(model, new Rng(seed)); const g = model.geometry();
      for (const [name, size] of /** @type {[string, number][]} */ ([['aPlace', 4], ['aTurn', 2]])) { const a = new THREE.InstancedBufferAttribute(new Float32Array(room * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); }
      g.instanceCount = 0; const mat = make(far, swap); materials.push(mat);
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = `plant ${key}${far ? ' far' : ''}`; m.receiveShadow = true; m.renderOrder = 8; m.castShadow = quality.shadows && !far && k !== 40; m.customDepthMaterial = shadow; group.add(m); return m;
    };
    kinds.push({ rows, near: close.map((fn, i) => mesh(fn, false, rows.length, k * 7 + i)), far: mesh(away, true, rows.length, k * 7), swap, reach: reach * (lite ? 0.6 : 1) });
  }
  scene.add(group);

  const eye = new THREE.Vector3(), was = new THREE.Vector3(1e9, 0, 0), dir = new THREE.Vector3(), old = new THREE.Vector3();
  const write = (m, n, r) => { const p = m.geometry.attributes.aPlace.array, t = m.geometry.attributes.aTurn.array; p[n * 4] = r[0]; p[n * 4 + 1] = r[1]; p[n * 4 + 2] = r[2]; p[n * 4 + 3] = r[3]; t[n * 2] = r[4]; t[n * 2 + 1] = r[5]; };
  const fill = (/** @type {number} */ edge) => {
    for (const { rows, near, far, swap, reach } of kinds) {
      const a = near.map(() => 0); let b = 0;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i], dx = r[0] - eye.x, dy = r[1] - eye.y, dz = r[2] - eye.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        // far off only what is in front: the mirror is too small to miss the rest
        if (d > reach || (d > 40 && dx * dir.x + dz * dir.z < d * edge)) continue;
        if (d < swap + 12) { const k = i % near.length; write(near[k], a[k]++, r); }
        if (d > swap - 4) write(far, b++, r);
      }
      [...near, far].forEach((m, i) => { const n = i < near.length ? a[i] : b; m.geometry.instanceCount = n; m.visible = n > 0; for (const at of ['aPlace', 'aTurn']) { const q = m.geometry.attributes[at]; q.clearUpdateRanges(); q.addUpdateRange(0, n * q.itemSize); q.needsUpdate = true; } });
    }
  };
  return {
    group,
    update(dt, run, view, camera) {
      eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
      if (eye.distanceToSquared(was) > 16 || dir.dot(old) < 0.96) { was.copy(eye); old.copy(dir); fill(edgeOf(camera, 0.43)); }
    },
    dispose() { scene.remove(group); for (const m of /** @type {any[]} */ (group.children)) m.geometry.dispose(); for (const m of materials) m.dispose(); },
  };
}
