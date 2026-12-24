// The big shapes: buttes, mittens and table mountains, from a stone's throw away to the edge of the haze. For looking at only.
// All of them are one recipe: a skirt of rubble, a cliff with a ledge in it, a flat top.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp, lerp, noise2, smoothstep } from '../../../core/math.js';
import { getRoadField } from '../../world/field.js';
import { buried } from './ground.js';
import { LIGHT, ROCK, litMaterial, shadeOf } from './light.js';

const TAU = Math.PI * 2;
/** @typedef {{ x: number, z: number, wide: number, long: number, turn: number, h: number, seed: number, near: boolean, slim: number }} Butte  slim: how much of the foot is still there at the top */

/** Where they stand. Worked out before the ground is made, because they throw shadows on it. @param {import('../../../types').Stage} stage */
export function planButtes(stage) {
  const field = getRoadField(stage), v = stage.survey, rng = new Rng(4711), /** @type {Butte[]} */ list = [];
  const inside = (x, z) => x > field.minX && x < field.maxX && z > field.minZ && z < field.maxZ, away = (x, z) => (inside(x, z) ? field.at(x, z) : 150);
  const free = (x, z, r, gap) => list.every((b) => Math.hypot(b.x - x, b.z - z) > gap * (r + Math.max(b.wide, b.long)));
  const put = (x, z, wide, h, o = {}) => list.push({ x, z, wide, long: wide * rng.range(1, 1.9), turn: rng.range(0, TAU), h, seed: list.length * 7 + 3, near: false, slim: rng.range(0.42, 0.62), ...o });
  // what you drive towards on the long straights: [s, m ahead, m to the right, half width, height]
  for (const [s, ahead, right, wide, h] of [[40, 1250, -150, 120, 150], [40, 1500, 130, 85, 165], [40, 1900, 420, 260, 140], [620, 1100, -260, 150, 130], [620, 900, 210, 75, 120], [v.wash0 - 120, 1350, 120, 130, 170], [v.wash1 + 160, 1700, -330, 240, 190],
    [v.rim0, 1100, 60, 110, 170], [v.leap0 - 60, 900, -170, 105, 165], [v.leap0 - 60, 1250, 60, 80, 185], [v.leap0 - 60, 1700, 330, 300, 170], [v.leap1 + 60, 1200, -120, 120, 150], [stage.finishS - 120, 1100, 90, 100, 160], [stage.finishS - 120, 1500, -240, 200, 150]]) {
    const i = Math.round(s), c = Math.cos(stage.yaw[i]), q = Math.sin(stage.yaw[i]), x = stage.px[i] - q * ahead + c * right, z = stage.pz[i] - c * ahead - q * right;
    if (away(x, z) > 140 && free(x, z, wide, 0.7)) put(x, z, wide, h);
  }
  // beside the road, near enough to slide past
  for (let s = 90, side = 1; s < stage.length; s += rng.range(105, 165), side = rng.chance(0.75) ? -side : side) {
    const i = Math.round(s), wide = rng.range(9, 34), lat = side * (62 + wide * 1.5 + rng.range(0, 90)), x = stage.px[i] + Math.cos(stage.yaw[i]) * lat, z = stage.pz[i] - Math.sin(stage.yaw[i]) * lat;
    if (away(x, z) < 46 + wide * 1.6 || v.rock(x, z) > 0 || v.mesa(x, z) > 0 || Math.abs(v.river(x, z)) < 40 + wide * 1.5 || !free(x, z, wide, 1.1)) continue;
    put(x, z, wide, clamp(wide * rng.range(1.0, 1.9), 16, 48), { near: true, long: wide * rng.range(1, 1.5) });
  }
  // and all round, for ever
  const cx = (stage.minX + stage.maxX) / 2, cz = (stage.minZ + stage.maxZ) / 2;
  for (let k = 0; k < 120; k++) {
    const a = k * 2.39996 + rng.range(-0.3, 0.3), far = lerp(500, 4300, ((k + 0.5) / 120) ** 0.8), x = cx + Math.cos(a) * far * 1.15, z = cz + Math.sin(a) * far, wide = rng.range(50, 130) * (0.6 + far / 2600);
    if (away(x, z) < 149 || Math.hypot(x - cx, z - cz) < 300 || !free(x, z, wide, 0.9)) continue;
    let least = Infinity; for (let i = 0; i < stage.n; i += 40) least = Math.min(least, Math.hypot(stage.px[i] - x, stage.pz[i] - z)); if (least < 190 + wide * 1.7) continue;
    put(x, z, wide, rng.range(70, 150) * (0.7 + far / 5000), { slim: rng.range(0.5, 0.75) });
  }
  const close = list.filter((b) => b.near);
  return {
    list,
    /** height of the near ones above everything, for shadows on the ground */
    over(x, z) {
      let y = -999;
      for (const b of close) {
        const dx = x - b.x, dz = z - b.z, r = b.long * 1.35; if (dx > r || dx < -r || dz > r || dz < -r) continue;
        const c = Math.cos(b.turn), s = Math.sin(b.turn), d = Math.hypot((dx * c + dz * s) / b.long, (dz * c - dx * s) / b.wide); if (d < 1) y = Math.max(y, b.h * (d < b.slim ? 1 : 0.42 * (1 - d) / (1 - b.slim)));
      }
      return y;
    },
  };
}

/** Share of the foot's radius, share of the height, how much of it is cliff. The gap between `slim` and 1 is rubble */
const PROFILE = [[1.12, -0.06, 0], [0.98, 0.01, 0], [0.72, 0.13, 0], [0.42, 0.28, 0.1], [0.16, 0.385, 0.4], [0.05, 0.43, 1], [0.02, 0.56, 1], [-0.01, 0.63, 1], [-0.045, 0.645, 0.8], [-0.075, 0.67, 1], [-0.09, 0.82, 1], [-0.105, 0.955, 1], [-0.15, 0.99, 0.6], [-0.42, 1.0, 0], [-9, 1.0, 0]];

/** @param {import('../../../types').RenderCtx} ctx @param {ReturnType<typeof planButtes>} plan @param {any} ground */
export function createMesas(ctx, plan, ground) {
  const { scene, quality } = ctx, group = new THREE.Group(), lite = quality.level === 'low'; group.name = 'mesas';
  const material = litMaterial(shadeOf(scene), {
    vertexHead: 'attribute vec4 aSelf; varying vec4 vSelf; varying vec3 vN;', vertex: 'worldPos = position; worldNormal = normal; vN = normal; vSelf = aSelf;',
    uniforms: { uRock: { value: ground.rock }, uGrit: { value: ground.grit } },
    fragmentHead: `varying vec4 vSelf; varying vec3 vN;\n${ROCK}\n${LIGHT}`,
    fragment: /* glsl */ `
      // every one of them is painted as if it were 45 m high: from far away only the big bands count
      vec3 n = normalize(vN), p = vec3(vWorld.x * vSelf.x, vSelf.y, vWorld.z * vSelf.x), m = n; vec4 r = rockAt(p, m, 0.052, 1.3);
      float rubble = smoothstep(0.42, 0.72, n.y + 0.5 * (texture2D(uGrit, p.xz * 0.05).g - 0.5)) * (1.0 - vSelf.z); vec4 g = texture2D(uGrit, p.xz * 0.11);
      vec3 scree = mix(vec3(0.40, 0.165, 0.074), vec3(0.56, 0.285, 0.14), g.g) * (0.72 + 0.56 * g.a) * mix(vec3(1.0), r.rgb * 1.9, 0.25);
      vec3 c = mix(r.rgb * 1.08, scree, rubble); n = normalize(mix(m, normalize(n + vec3(g.a - 0.5, 0.0, g.r - 0.5) * 0.5), rubble));
      gl_FragColor = vec4(lit(c, n, vec2(1.0, mix(r.a, 1.0, rubble)), 1.0), 1.0);`,
  });
  // sorted into boxes by direction and distance, so that what is behind you is not drawn
  const heaps = new Map();
  for (const b of plan.list) { const key = b.near ? `n${Math.round(b.x / 260)},${Math.round(b.z / 260)}` : `f${Math.round(b.x / 1300)},${Math.round(b.z / 1300)}`; if (!heaps.has(key)) heaps.set(key, []); heaps.get(key).push(b); }
  for (const heap of heaps.values()) {
    const P = [], S = [], I = [];
    for (const b of heap) model(b, ground.land, lite ? (b.near ? 36 : 24) : b.near ? 72 : b.h > 110 && Math.hypot(b.x - ctx.stage.px[ctx.stage.n >> 1], b.z - ctx.stage.pz[ctx.stage.n >> 1]) > 2200 ? 36 : 56, P, S, I);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aSelf', new THREE.Float32BufferAttribute(S, 4)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.matrixAutoUpdate = false; m.renderOrder = 22; m.name = 'buttes'; group.add(m);
  }
  scene.add(group);
  return { group, update(dt, run) { group.visible = !buried(ctx.stage, run.s); }, dispose() { scene.remove(group); for (const m of /** @type {any[]} */ (group.children)) m.geometry.dispose(); material.dispose(); } };
}

function model(b, land, round, P, S, I) {
  const first = P.length / 3, c = Math.cos(b.turn), s = Math.sin(b.turn), k = 45 / b.h, rows = PROFILE.length, foot = land(b.x, b.z);
  // a top with a notch in it here and there, and shoulders that have come down
  const tall = (a) => 1 - 0.16 * smoothstep(0.25, 0.4, noise2(Math.cos(a) * 1.4 + b.seed, Math.sin(a) * 1.4, 61)) - 0.05 * Math.max(0, noise2(Math.cos(a) * 5 + b.seed, Math.sin(a) * 5, 62));
  PROFILE.forEach(([out, up, cliff], j) => {
    for (let i = 0; i <= round; i++) {
      const a = ((i % round) / round) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const lobes = 1 + 0.26 * noise2(ca * 1.1 + b.seed * 3.1, sa * 1.1, 63) + 0.13 * noise2(ca * 3 + b.seed, sa * 3, 64), flute = 0.07 * noise2(ca * 8 + b.seed, sa * 8, 65) + 0.05 * noise2(ca * 19 + b.seed, sa * 19 + up * 2, 66);
      const r = Math.max(0, (out >= 0 ? b.slim + out * (1 - b.slim) : b.slim * Math.max(0, 1 + out * (1 + 0.6 * noise2(ca * 4 + b.seed, sa * 4 + up * 5, 67))))) * lobes * (1 + (flute + 0.05 * noise2(ca * 6 + b.seed, up * 9, 68)) * (0.35 + cliff));
      const x = r * b.long * ca, z = r * b.wide * sa, X = b.x + x * c - z * s, Z = b.z + x * s + z * c, y = up * b.h * (up > 0.5 ? tall(a) : 1), ground = up < 0.2 ? land(X, Z) : foot;
      P.push(X, lerp(ground, foot, smoothstep(0, 0.2, up)) + y, Z); S.push(k, y * k + b.seed * 1.7, cliff > 0.9 ? 1 : 0, 0);
    }
  });
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < round; i++) { const q = first + j * (round + 1) + i, w = q + round + 1; I.push(q, w, q + 1, q + 1, w, w + 1); }
}
