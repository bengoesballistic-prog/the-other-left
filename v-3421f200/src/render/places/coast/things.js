// People having lunch and what they left lying about: tables, parasols, a scooter, a cat, nets, washing.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp, lerp } from '../../../core/math.js';
import { Build, SKIN, dye, skinUv } from './build.js';
import { solidMaterial } from './lit.js';

const SKINS = [0xd9a27c, 0xc98d66, 0xe6b591, 0x9c6a49], SHIRTS = [0xf4efe2, 0x3d79a6, 0xd9533b, 0xe8b93c, 0x6b9a6e, 0xe9e4d6, 0x23374d, 0xd98aa0], TROUSERS = [0x2d3f58, 0xb8a681, 0x5a5348, 0xe4ddcb], IRON = 0x34383a;

/** Somebody sitting at height `seat`, looking along +z, with something to eat or drink */
function sitter(b, rng, seat = 0.45) {
  const skin = dye(rng.pick(SKINS)), shirt = dye(rng.pick(SHIRTS)), legs = dye(rng.pick(TROUSERS)), lean = rng.range(-0.05, 0.16), hat = rng.next(), bare = rng.chance(0.5);
  for (const s of [-1, 1]) {
    b.bar([s * 0.1, seat + 0.08, 0], [s * 0.13, seat + 0.1, 0.42], 0.08, legs, 7, 0.062); b.bar([s * 0.13, seat + 0.1, 0.42], [s * 0.14, 0.08 + Math.max(0, seat - 0.45), 0.46 + rng.range(-0.06, 0.08)], 0.06, bare ? skin : legs, 7, 0.045); b.at(s * 0.14, 0.02 + Math.max(0, seat - 0.45), 0.5, 0, () => b.box(0.09, 0.07, 0.24, dye(0x3b2f26)));
  }
  b.at(0, seat, 0, 0, () => {
    b.turned([[0, 0.15, legs, 0.12], [0.1, 0.17, shirt, 0.125], [0.32, 0.165, shirt, 0.115], [0.48, 0.19, shirt, 0.115], [0.54, 0.12, shirt, 0.09], [0.57, 0.055, skin, 0.055], [0.62, 0.05, skin, 0.05]], 10);
    b.at(0, 0.73, 0.02, rng.range(-0.7, 0.7), () => {
      b.turned([[-0.12, 0.03, skin], [-0.09, 0.075, skin], [0, 0.092, skin, 0.105], [0.06, 0.09, skin, 0.1], [0.1, 0.07, skin], [0.13, 0.001, skin]], 9);
      if (hat < 0.45) { const c = dye(rng.pick([0xe8d7a8, 0xf0e6cc, 0xd9b978])); b.turned([[0.055, 0.21, c], [0.07, 0.2, c], [0.075, 0.1, c], [0.16, 0.085, c], [0.17, 0, c]], 12); } else { const c = dye(rng.pick([0x2b1d14, 0x4a3322, 0xb9b2a6, 0x15110e])); b.at(0, 0, -0.018, 0, () => b.turned([[-0.05, 0.085, c], [0.03, 0.102, c], [0.09, 0.09, c], [0.14, 0.03, c], [0.145, 0, c]], 9)); }
    });
    for (const s of [-1, 1]) { const up = rng.chance(0.4), hand = up ? [s * 0.08, 0.55, 0.24] : [s * 0.14, 0.22, 0.34], elbow = [s * 0.26, 0.25, 0.1]; b.bar([s * 0.19, 0.49, 0], elbow, 0.045, shirt, 6, 0.04); b.bar(elbow, hand, 0.036, skin, 6, 0.028); if (up) b.at(hand[0], hand[1] - 0.03, hand[2], 0, () => (s > 0 ? b.turned([[0, 0.025], [0.12, 0.032], [0.12, 0]], 7, dye(0x9c1f2e)) : b.box(0.13, 0.05, 0.06, dye(0xd9a860)))); }
  }, lean);
}
function parasol(b, rng, r = 1.5, h = 2.35) {
  const two = rng.pick([[0xf4efe0, 0xd23f31], [0xf4efe0, 0x2f7fa8], [0xf4efe0, 0xe8b02c], [0xe9dfc6, 0xe9dfc6]]).map((c) => dye(c)), many = 8;
  b.bar([0, 0, 0], [0, h + 0.42, 0], 0.025, dye(0xd8cfbb), 6);
  for (let k = 0; k < many; k++) { const a = (k / many) * Math.PI * 2, c = ((k + 1) / many) * Math.PI * 2, A = [Math.cos(a) * r, h, Math.sin(a) * r], C = [Math.cos(c) * r, h, Math.sin(c) * r], col = two[k % 2]; b.tri(C, A, [0, h + 0.4, 0], col); b.sway = 0.012; b.quad([A[0], h - 0.16, A[2]], [C[0], h - 0.16, C[2]], C, A, col); b.sway = 0; }
}
function table(b, rng) {
  b.turned([[0, 0.26], [0.04, 0.24], [0.05, 0.03], [0.7, 0.03]], 10, dye(IRON)); b.at(0, 0.7, 0, 0, () => b.turned([[-0.16, 0.56], [0, 0.55], [0.02, 0.55], [0.02, 0]], 14, dye(0xf4ede0)));
  b.at(0.1, 0.72, 0.1, 0, () => b.turned([[0, 0.04], [0.16, 0.04], [0.24, 0.015], [0.31, 0.015], [0.31, 0]], 7, dye(0x274a2c)));
  for (const [x, z] of [[0.3, -0.12], [-0.28, 0.14], [-0.05, -0.3]]) b.at(x, 0.725, z, 0, () => { b.turned([[0, 0.11], [0.015, 0.13], [0.015, 0]], 10, dye(0xfaf8f2)); b.at(0, 0.015, 0, 0, () => b.turned([[0, 0.07], [0.04, 0.03], [0.045, 0]], 7, dye(rng.pick([0xd9482f, 0xe0b04a, 0x7fa04c])))); });
  const chairs = rng.int(2) + 3;
  for (let k = 0; k < chairs; k++) { const a = (k / chairs) * Math.PI * 2 + rng.range(-0.2, 0.2); b.at(Math.sin(a) * 0.92, 0, Math.cos(a) * 0.92, a + Math.PI, () => {
    const c = dye(rng.pick([0x3f7fa8, 0xe9e2d2, 0x3f7fa8])); for (const x of [-0.19, 0.19]) { b.bar([x, 0, 0.18], [x, 0.44, 0.18], 0.016, c, 4); b.bar([x, 0, -0.18], [x, 0.9, -0.22], 0.016, c, 4); } b.at(0, 0.42, 0, 0, () => b.box(0.42, 0.035, 0.4, c)); for (const y of [0.6, 0.72, 0.84]) b.at(0, y, -0.21, 0, () => b.box(0.4, 0.07, 0.02, c));
    if (rng.chance(0.78)) sitter(b, rng, 0.46);
  }); }
  b.at(0.62, 0, -0.62, 0, () => { b.turned([[0, 0.24], [0.1, 0.22], [0.1, 0]], 10, dye(0xbdb6a6)); parasol(b, rng, 1.65, 2.3); });
}
function scooter(b) {
  const paint = dye(0x7fb7a6), black = dye(0x1a1a1b), steel = dye(0xc9cdcd);
  for (const z of [-0.62, 0.62]) b.at(0, 0.21, z, 0, () => b.turned([[-0.05, 0.13], [-0.05, 0.2], [0.05, 0.2], [0.05, 0.13]], 14, black), 0, Math.PI / 2);
  b.at(0, 0.25, 0.05, 0, () => b.box(0.34, 0.07, 0.7, paint)); b.at(0, 0.28, -0.52, 0, () => b.turned([[0, 0.24, paint, 0.42], [0.2, 0.25, paint, 0.44], [0.4, 0.17, paint, 0.38], [0.46, 0.05, paint, 0.2]], 12)); b.at(0, 0.72, -0.42, 0, () => b.box(0.28, 0.1, 0.72, black));
  b.at(0, 0.3, 0.46, 0, () => b.box(0.42, 0.62, 0.05, paint), -0.18); b.bar([0, 0.3, 0.64], [0, 1.0, 0.4], 0.035, paint, 7); b.bar([-0.33, 1.02, 0.36], [0.33, 1.02, 0.36], 0.02, steel, 6); b.at(0, 0.98, 0.44, 0, () => b.turned([[-0.08, 0.02], [-0.06, 0.08], [0.06, 0.08], [0.08, 0]], 9, steel)); b.at(0, 0.3, 0.62, 0, () => b.turned([[0, 0.1, paint, 0.2], [0.13, 0.08, paint, 0.16], [0.16, 0, paint]], 9));
}
/** She has been here longer than the road */
function cat(b) {
  const fur = dye(0xd98a3a), white = dye(0xf3e9d8);
  b.turned([[0, 0.1, fur, 0.13], [0.1, 0.11, fur, 0.13], [0.24, 0.075, fur, 0.085], [0.31, 0.05, fur, 0.055]], 10); b.at(0, 0.36, 0.035, 0.3, () => { b.turned([[-0.055, 0.03, white], [-0.02, 0.06, fur], [0.02, 0.062, fur], [0.05, 0.035, fur], [0.055, 0, fur]], 9); for (const s of [-1, 1]) b.tri([s * 0.045 - 0.02, 0.035, 0], [s * 0.045 + 0.02, 0.035, 0], [s * 0.05, 0.095, 0], fur); });
  b.bar([0.02, 0.03, -0.12], [0.2, 0.03, -0.02], 0.022, fur, 6); b.bar([0.2, 0.03, -0.02], [0.19, 0.03, 0.13], 0.022, fur, 6, 0.014); for (const s of [-1, 1]) b.bar([s * 0.035, 0, 0.13], [s * 0.035, 0.2, 0.07], 0.022, white, 6);
}
function nets(b, rng) {
  const c = dye(0x2f6f73), d = dye(0xb9683a);
  b.turned([[0, 0.85, c, 0.55], [0.12, 0.8, c, 0.5], [0.26, 0.5, c, 0.34], [0.34, 0.2, c, 0.16], [0.35, 0, c]], 11); for (let k = 0; k < 9; k++) { const a = rng.range(0, 6.28), r = rng.range(0.2, 0.75); b.at(Math.cos(a) * r, 0.36 - r * 0.32, Math.sin(a) * r * 0.65, 0, () => b.turned([[-0.05, 0.01], [-0.03, 0.05], [0.03, 0.05], [0.05, 0]], 7, d)); }
  b.at(1.2, 0, 0.2, 0.3, () => { b.box(0.62, 0.3, 0.42, dye(0xd8c49c), SKIN.wood); b.at(0.05, 0.3, 0.02, 0.2, () => b.box(0.62, 0.3, 0.42, dye(0x86a9b5), SKIN.wood)); });
}
/** From one house to the one opposite, with the week's shirts on it */
function washing(b, rng, A, B) {
  const n = Math.max(4, Math.round(Math.hypot(B[0] - A[0], B[2] - A[2]) / 0.75)), P = (t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t) - 0.55 * 4 * t * (1 - t), lerp(A[2], B[2], t)], dx = (B[0] - A[0]), dz = (B[2] - A[2]), l = Math.hypot(dx, dz);
  for (let k = 0; k < n; k++) b.bar(P(k / n), P((k + 1) / n), 0.008, dye(0x8a8578), 3);
  for (let k = 1; k < n - 1; k++) {
    if (rng.chance(0.14)) continue;
    const c = dye(rng.pick([0xffffff, 0xf7f4ea, 0xf7f4ea, 0x5f9ac2, 0xd9604a, 0xecc858, 0x9ac0a2, 0xe7a7b4])), w = rng.range(0.34, 0.62), h = rng.range(0.45, 1.1), p = P((k + 0.5) / n), ux = (dx / l) * w / 2, uz = (dz / l) * w / 2, first = b.p.length / 3, nx = -dz / l, nz = dx / l;
    [[-1, 0, 0], [1, 0, 0], [1, -0.5, 0.05], [-1, -0.5, 0.05], [1, -1, 0.1], [-1, -1, 0.1]].forEach(([s, y, sw]) => { b.sway = sw * h; const uv = skinUv(SKIN.cloth); b.vertex(p[0] + ux * s, p[1] + y * h, p[2] + uz * s, nx, 0.1, nz, s < 0 ? uv[0] : uv[2], lerp(uv[3], uv[1], -y), c); }); b.sway = 0;
    b.i.push(first, first + 1, first + 2, first, first + 2, first + 3, first + 3, first + 2, first + 4, first + 3, first + 4, first + 5);
  }
}

/** @param {import('../../../types').RenderCtx} ctx */
export function createThings(ctx, skins, houses) {
  const { stage, scene, quality } = ctx, v = stage.survey, group = new THREE.Group(); group.name = 'things';
  const material = solidMaterial(scene, { map: skins, side: THREE.DoubleSide }), meshes = [], rng = new Rng(1212);
  /** one mesh per stretch of road, so that only what is near gets drawn */
  const spots = new Map(), at = (p) => { const k = Math.floor(p.s / 90); if (!spots.has(k)) spots.set(k, new Build()); return spots.get(k); };
  for (const p of stage.props) {
    const b = at(p), r = new Rng(p.seed), here = (fn, y = p.y, turn = 0) => b.at(p.x, y, p.z, p.yaw + turn, () => fn(b, r));
    if (p.kind === 'table') here(table);
    else if (p.kind === 'luncher') { here(() => sitter(b, r, 0.52), p.y, 0); if (r.chance(0.6)) b.at(p.x, p.y, p.z, p.yaw, () => b.at(0.55, 0.3, -0.1, 0, () => parasol(b, r, 1.0, 1.35))); }
    else if (p.kind === 'scooter') here(scooter); else if (p.kind === 'cat') here(cat); else if (p.kind === 'nets') here(nets);
  }
  // lamps
  for (let i = 0; i < stage.trees.n; i++) if (stage.trees.kind[i] === 37) {
    const { x, y, z, h } = stage.trees, iron = dye(IRON), b = at({ s: v.wallTo + 10 });
    b.at(x[i], y[i] - 0.05, z[i], 0, () => { const t = h[i]; b.turned([[0, 0.16], [0.3, 0.13], [0.36, 0.07], [t - 0.5, 0.05], [t - 0.5, 0.0]], 9, iron); b.at(0, t - 0.5, 0, 0, () => { b.turned([[0, 0.05, iron], [0.06, 0.14, iron], [0.08, 0.13, dye(0xf4ecd2)], [0.4, 0.19, dye(0xf4ecd2)], [0.41, 0.23, iron], [0.55, 0.07, iron], [0.65, 0.02, iron]], 6); }); });
  }
  // washing between houses that look each other in the eye
  const left = houses.filter((h) => h.near), lines = [];
  for (const a of left) for (const c of left) { if (a === c || a.seed % 2) continue; const dx = c.x - a.x, dz = c.z - a.z, far = Math.hypot(dx, dz); if (far > 13 || far < 8 || dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw) < far * 0.96) continue; if (!lines.some((l) => Math.hypot(l[0].x - a.x, l[0].z - a.z) < 9)) lines.push([a, c]); }
  for (const [a, c] of lines) washing(at({ s: v.finishS }), rng, [a.x, a.y + Math.min(a.h - 0.7, 5.6), a.z], [c.x, c.y + Math.min(c.h - 0.7, 5.6), c.z]);
  for (const h of houses) if (!h.near && h.seed % 4 === 0) { const b = at({ s: v.finishS + (h.x > -285 ? 100 : 200) }), q = Math.cos(h.yaw) * h.w * 0.5, w = -Math.sin(h.yaw) * h.w * 0.5, f = 0.5, ox = h.x + Math.sin(h.yaw) * f, oz = h.z + Math.cos(h.yaw) * f; washing(b, rng, [ox - q, h.y + 2.7, oz - w], [ox + q, h.y + 2.7, oz + w]); }

  for (const b of spots.values()) if (b.i.length) { const m = new THREE.Mesh(b.geometry(), material); m.matrixAutoUpdate = false; m.castShadow = quality.shadows; m.receiveShadow = true; m.renderOrder = 6; meshes.push(m); group.add(m); }
  scene.add(group);
  const eye = new THREE.Vector3(), reach = quality.level === 'low' ? 130 : 260;
  return {
    group,
    update(dt, run, view, camera) { eye.setFromMatrixPosition(camera.matrixWorld); for (const m of meshes) { const s = m.geometry.boundingSphere; m.visible = clamp(s.center.distanceTo(eye) - s.radius, 0, 1e4) < reach; } },
    dispose() { scene.remove(group); for (const m of meshes) m.geometry.dispose(); material.dispose(); },
  };
}
