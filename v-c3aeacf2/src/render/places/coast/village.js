// The harbour village, the chapel on its ledge and the lighthouse at the top.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp, lerp } from '../../../core/math.js';
import { Build, SKIN, dye, skinUv } from './build.js';
import { heightOf } from './ground.js';
import { solidMaterial } from './lit.js';

const WALLS = [0xf4eee0, 0xf6f1e6, 0xefe4cc, 0xe9cf9c, 0xe3b877, 0xd99f6c, 0xe8c4a4, 0xf2e2bd, 0xd98d6f], TILES = [0xffffff, 0xf0dccb, 0xe2c4ac, 0xffe9d2];
const SHUTTERS = [SKIN.blue, SKIN.green, SKIN.brown];

/** A house, its front (+z) at z = 0, standing on y = 0 with cellars below it in case the ground falls away. */
function house(b, rng, { w, d, h, near = false, bar = false, flat = rng.chance(0.18) }) {
  const wall = dye(rng.pick(WALLS)), floors = Math.max(1, Math.round(h / 3)), high = h / floors, shut = rng.pick(SHUTTERS), foot = dye(0xb8a88c);
  const face = (width, place, front) => {
    const bays = Math.max(1, Math.round(width / 2.9)), one = width / bays, door = front ? rng.int(bays) : -1;
    for (let f = 0; f < floors; f++) for (let k = 0; k < bays; k++) {
      const skin = f === 0 && k === door ? (bar ? SKIN.arch : SKIN.door) : !front && rng.chance(0.55) ? (rng.chance(0.4) ? SKIN.small : SKIN.plain) : rng.chance(0.1) ? SKIN.small : shut, x0 = -width / 2 + k * one;
      b.quad(place(x0, f * high), place(x0 + one, f * high), place(x0 + one, (f + 1) * high), place(x0, (f + 1) * high), wall, skinUv(skin), f ? 1 : 0.86);
      if (front && near && f > 0 && skin === shut && rng.chance(0.3)) {
        // a balcony, and what grows on it
        const x = x0 + one / 2; b.at(x, f * high + 0.55, 0.35, 0, () => { b.box(1.5, 0.08, 0.7, dye(0xcfc4ae)); for (let q = -0.7; q <= 0.71; q += 0.2) b.bar([q, 0.08, 0.32], [q, 0.85, 0.32], 0.012, dye(0x2a2c2c), 4); b.bar([-0.72, 0.86, 0.32], [0.72, 0.86, 0.32], 0.018, dye(0x2a2c2c), 4); for (const q of [-0.5, 0, 0.45]) b.at(q, 0.08, 0.15, 0, () => b.turned([[0, 0.09], [0.22, 0.13], [0.22, 0.02]], 7, dye(0xb5623a))); });
      }
    }
    if (front && bar) b.at(-width / 2 + (door + 0.5) * one, high * 0.93, 0.06, 0, () => b.quad([-1.1, 0, 0], [1.1, 0, 0], [1.1, 0.95, 0], [-1.1, 0.95, 0], undefined, skinUv(SKIN.bar)));
    b.quad(place(-width / 2, -4), place(width / 2, -4), place(width / 2, 0), place(-width / 2, 0), foot, skinUv(SKIN.stone, 0, 0, Math.min(1, width / 6), 1));
  };
  face(w, (x, y) => [x, y, 0], true); face(w, (x, y) => [-x, y, -d], false); face(d, (x, y) => [w / 2, y, -d / 2 - x], false); face(d, (x, y) => [-w / 2, y, -d / 2 + x], false);
  if (flat) {
    b.at(0, h, -d / 2, 0, () => { for (const [x, z, ww, dd] of [[0, d / 2 - 0.1, w, 0.2], [0, -d / 2 + 0.1, w, 0.2], [w / 2 - 0.1, 0, 0.2, d - 0.4], [-w / 2 + 0.1, 0, 0.2, d - 0.4]]) b.at(x, 0, z, 0, () => b.box(ww, 0.7, dd, wall, SKIN.plain, 1)); b.quad([-w / 2, 0.05, d / 2], [w / 2, 0.05, d / 2], [w / 2, 0.05, -d / 2], [-w / 2, 0.05, -d / 2], dye(0xc98a62)); });
  } else {
    const hip = rng.chance(0.35), rise = Math.min(w, d) * 0.21, tile = dye(rng.pick(TILES)), turn = !hip && w < d * 0.8;
    b.at(0, 0, -d / 2, turn ? Math.PI / 2 : 0, () => {
      const [ww, dd] = turn ? [d, w] : [w, d]; b.roof(ww, dd, h, rise, 0.35, tile, hip);
      if (!hip) for (const s of [-1, 1]) { const p = [s * ww / 2, h, s * dd / 2], q = [s * ww / 2, h, -s * dd / 2]; b.tri(p, q, [s * ww / 2, h + rise, 0], wall); }
    });
    if (rng.chance(0.7)) b.at(rng.range(-0.3, 0.3) * w, h + rise * 0.3, -d * 0.3, 0, () => { b.box(0.5, 1.3, 0.5, wall); b.at(0, 1.3, 0, 0, () => b.box(0.62, 0.12, 0.62, dye(0xb5623a))); });
  }
}

/** Where every house stands. The first ones make up the street, the rest climb the hill behind it. */
export function plan(stage) {
  const v = stage.survey, rng = new Rng(4711), height = heightOf(stage), list = [], pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  const facing = (s) => stage.yaw[clamp(Math.round(s), 0, stage.n - 1)];
  for (const row of v.street) {
    for (let s = row.from; s < row.to - 3.5;) {
      const w = Math.min(rng.range(5.6, 8.6), row.to - s), at = s + w / 2; if (at > stage.length - 3) break;
      const half = stage.width[Math.round(at)] / 2, [x, z] = v.off(at, row.side * (half + row.back + 0.02)), deep = row.side > 0 ? 6 : rng.range(7, 9);
      list.push({ x, z, y: height(x, z), yaw: facing(at) - row.side * Math.PI / 2, w: w - 0.02, d: deep, h: rng.pick([6, 6.4, 8.8, 9.2, 9.6]), near: true, bar: row.back > 5 && row.side < 0 && Math.abs(at - v.finishS - 8) < 4.5, seed: rng.int(1e6) });
      s += w;
    }
  }
  // the hill: rows that look out over the ones below, with alleys between
  const end = Math.round(v.finishS), yaw = facing(end), fx = -Math.sin(yaw), fz = -Math.cos(yaw), ux = -Math.cos(yaw), uz = Math.sin(yaw), [ox, oz] = [stage.px[end], stage.pz[end]];
  for (let row = 0; row < 9; row++) for (let u = -96 + (row % 2) * 6; u < 100; u += rng.range(9.5, 14)) {
    const far = 27 + row * 14.5 + rng.range(-2, 2), x = ox + fx * u + ux * far, z = oz + fz * u + uz * far, keep = rng.next(), w = rng.range(6, 10), d = rng.range(6.5, 9), h = rng.pick([3.4, 5.8, 6.2, 6.4, 9]), turn = rng.range(-0.22, 0.22), seed = rng.int(1e6);
    if (keep > 0.86 - row * 0.05 || v.gentle(x) < 0.75 || v.inland(x, z) < 12) continue;
    stage.locate(x, z, null, pos); if (pos.edge < 17) continue;
    const y = Math.min(height(x + 3, z + 3), height(x - 3, z - 3), height(x + 3, z - 3), height(x - 3, z + 3));
    list.push({ x, z, y: y + 0.6, yaw: yaw - Math.PI / 2 + turn, w, d, h, near: false, bar: false, seed });
  }
  // the ones that have their feet nearly in the water, across the harbour from the road
  return list;
}

/** Church at the end of the road, so the finish has something to be in front of */
function church(b) {
  const wall = dye(0xf6efdf), trim = dye(0xe2c48e), tile = dye(0xf2d8c0);
  b.at(0, 0, -7, 0, () => { b.box(9, 7.5, 14, wall); b.roof(9, 14, 7.5, 0.1, 0.1, tile); });
  b.at(0, 0, -7, Math.PI / 2, () => { b.roof(14, 9, 7.5, 2.4, 0.25, tile); for (const s of [-1, 1]) b.tri([s * 7, 7.5, s * 4.5], [s * 7, 7.5, -s * 4.5], [s * 7, 9.9, 0], wall); });
  b.quad([-1.5, 0, 0.03], [1.5, 0, 0.03], [1.5, 3.6, 0.03], [-1.5, 3.6, 0.03], wall, skinUv(SKIN.arch)); b.quad([-0.9, 5, 0.03], [0.9, 5, 0.03], [0.9, 6.8, 0.03], [-0.9, 6.8, 0.03], wall, skinUv(SKIN.small));
  for (const x of [-4.35, 4.35]) b.at(x, 0, 0.05, 0, () => b.box(0.5, 7.5, 0.3, trim));
  b.at(6.6, 0, -3, 0, () => {
    b.box(3.8, 15, 3.8, wall); for (const y of [7.4, 11, 15]) b.at(0, y, 0, 0, () => b.box(4.15, 0.28, 4.15, trim));
    b.quad([-1.2, 8.1, 1.93], [1.2, 8.1, 1.93], [1.2, 10.5, 1.93], [-1.2, 10.5, 1.93], undefined, skinUv(SKIN.clock));
    for (const a of [0, 1, 2, 3]) b.at(0, 0, 0, a * Math.PI / 2, () => b.quad([-1.2, 11.5, 1.92], [1.2, 11.5, 1.92], [1.2, 14.8, 1.92], [-1.2, 14.8, 1.92], wall, skinUv(SKIN.arch, 0.14, 0, 0.86, 0.92)));
    b.at(0, 15.28, 0, 0, () => b.turned([[0, 1.95], [0.6, 1.9], [1.5, 1.4], [2.1, 0.7], [2.4, 0.12], [3.4, 0.05], [3.5, 0]], 14, dye(0x3d6f94)));
  });
}

function chapel(b) {
  const wall = dye(0xfaf6ec), blue = dye(0x2f6fa6);
  b.at(0, -0.4, 0, 0, () => b.box(7.5, 0.6, 9.5, dye(0xc9bda4), SKIN.stone));
  b.at(0, 0.2, 0, Math.PI / 2, () => { b.box(6.4, 3.1, 4.6, wall); b.roof(6.4, 4.6, 3.1, 1.2, 0.18, dye(0xffe2c8)); for (const s of [-1, 1]) b.tri([s * 3.2, 3.1, s * 2.3], [s * 3.2, 3.1, -s * 2.3], [s * 3.2, 4.3, 0], wall); });
  b.quad([-0.75, 0.2, 3.23], [0.75, 0.2, 3.23], [0.75, 2.6, 3.23], [-0.75, 2.6, 3.23], wall, skinUv(SKIN.door));
  // the bell hangs in a hole in the gable
  b.at(0, 4.1, 3.05, 0, () => { for (const x of [-0.6, 0.6]) b.at(x, 0, 0, 0, () => b.box(0.32, 1.5, 0.4, wall)); b.at(0, 1.5, 0, 0, () => { b.box(1.6, 0.3, 0.46, wall); b.at(0, 0.3, 0, 0, () => { b.box(0.09, 0.9, 0.09, dye(0x33322e)); b.at(0, 0.5, 0, 0, () => b.box(0.5, 0.09, 0.09, dye(0x33322e))); }); }); b.at(0, 0.62, 0, 0, () => b.turned([[0, 0.3], [0.1, 0.24], [0.45, 0.17], [0.55, 0]], 10, dye(0x7d6228))); });
  b.at(0, 0.2, -3.2, 0, () => b.turned([[0, 2.0, wall], [2.4, 2.0, wall], [2.45, 2.1, blue], [3.2, 1.75, blue], [3.9, 1.0, blue], [4.15, 0, blue]], 16));
  b.at(2.9, 0.2, 3.9, 0, () => { b.box(0.4, 0.45, 1.8, wall); });
}

function lighthouse(b) {
  const white = dye(0xf7f3ea), red = dye(0xc23327), iron = dye(0x2b2d2f), tall = 17, rad = (t) => lerp(2.45, 1.55, t ** 0.85), rings = [[0, 2.9, dye(0xcfc4ae)], [0.9, 2.8, dye(0xcfc4ae)], [0.9, 2.45, white]];
  for (let k = 0; k < 7; k++) { const c = k % 2 ? red : white; rings.push([0.9 + (k / 7) * (tall - 0.9) + 0.005, rad(k / 7), c], [0.9 + ((k + 1) / 7) * (tall - 0.9), rad((k + 1) / 7), c]); }
  b.turned(rings, 28);
  b.at(0, tall, 0, 0, () => {
    b.turned([[-0.5, 1.55, white], [-0.1, 2.25, white], [0.12, 2.25, white], [0.12, 1.2, white], [0.8, 1.2, white]], 24);
    for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; b.bar([Math.cos(a) * 2.1, 0.1, Math.sin(a) * 2.1], [Math.cos(a) * 2.1, 1.05, Math.sin(a) * 2.1], 0.025, iron, 4); }
    for (const y of [0.6, 1.05]) b.at(0, y, 0, 0, () => b.turned([[0, 2.13, iron], [0.05, 2.15, iron], [0.05, 2.07, iron]], 24));
    b.turned([[0.8, 1.1, dye(0x9fc4d4)], [2.3, 1.1, dye(0xc9e2ea)]], 12); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; b.bar([Math.cos(a) * 1.13, 0.8, Math.sin(a) * 1.13], [Math.cos(a) * 1.13, 2.3, Math.sin(a) * 1.13], 0.03, iron, 4); }
    b.turned([[2.3, 1.45, red], [2.42, 1.42, red], [2.9, 0.95, red], [3.25, 0.25, red], [3.5, 0.16, iron], [4.3, 0.03, iron]], 20);
  });
  for (const [a, y] of [[0.7, 3], [0.7, 8], [2.6, 5.5], [-0.8, 5.5], [2.6, 11]]) { const r = rad(y / tall) + 0.01; b.at(Math.sin(a) * r, y, Math.cos(a) * r, a, () => b.at(0, 0, 0.0, 0, () => b.box(0.5, 0.9, 0.12, dye(0x23292e))), 0, 0); }
  // the keeper's house. Nobody keeps it any more
  b.at(0.6, 0, 5.0, 0, () => { const rng = new Rng(8); b.at(0, 0, 1.5, 0, () => house(b, rng, { w: 5.6, d: 4, h: 3.1, near: true, flat: false })); });
}

/** @param {import('../../../types').RenderCtx} ctx */
export function createVillage(ctx, skins, houses) {
  const { stage, scene, quality } = ctx, v = stage.survey, group = new THREE.Group(); group.name = 'village';
  const material = solidMaterial(scene, { map: skins }), meshes = [];
  const add = (b, name) => { const m = new THREE.Mesh(b.geometry(), material); m.name = name; m.matrixAutoUpdate = false; m.castShadow = quality.shadows; m.receiveShadow = true; m.renderOrder = 10; group.add(m); meshes.push(m); };
  const parts = [new Build(), new Build(), new Build(), new Build()];
  for (const h of houses) { const b = parts[h.near ? 0 : h.z > -110 ? 1 : h.x > -285 ? 2 : 3]; b.at(h.x, h.y, h.z, h.yaw, () => house(b, new Rng(h.seed), h)); }
  const end = stage.n - 1, a = stage.yaw[end], [cx, cz] = [stage.px[end] - Math.sin(a) * 9, stage.pz[end] - Math.cos(a) * 9]; parts[0].at(cx, stage.py[end], cz, a, () => church(parts[0]));
  parts.forEach((b, i) => b.i.length && add(b, `houses ${i}`));
  const [light, small] = v.pads, top = new Build(); top.at(light.x, light.y - 0.15, light.z, -0.5, () => lighthouse(top)); add(top, 'lighthouse');
  const ledge = new Build(); ledge.at(small.x, small.y, small.z, -Math.PI / 2 + 0.05, () => chapel(ledge)); add(ledge, 'chapel');
  scene.add(group);
  return { group, material, update() {}, dispose() { scene.remove(group); for (const m of meshes) m.geometry.dispose(); material.dispose(); } };
}
