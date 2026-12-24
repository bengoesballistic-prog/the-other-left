// What people have left in the desert: a filling station without petrol, a tower without water, half a car, wires that nobody has rung in years,
// and the ones who have come to watch, sitting down.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, lerp } from '../../../core/math.js';
import { KIND } from '../../../core/places/desert.js';
import { solidMaterial } from './light.js';
import { Build, SKIN, dye, skinUv } from './workshop.js';

const WOOD = dye(0x7d6650), GREY = dye(0x9a8a78), RUST = dye(0x8a4a2a), IRON = dye(0x4a4038), TAU = Math.PI * 2;

/** x: away from the road, z: back the way you came. The solid spots in furnish() are given in the same axes */
function station(b) {
  const wall = dye(0xdfc3a2), roof = dye(0xb06a48);
  b.at(5.5, 0, 0, -Math.PI / 2, () => {                       // its front looks at the road
    b.at(0, -0.3, 0, 0, () => b.box(12.4, 0.42, 4.6, dye(0x9c8a74)));
    b.at(0, 0.1, 0, 0, () => b.box(11.6, 3.5, 4, wall, SKIN.wall)); b.at(0, 3.55, 1.85, 0, () => b.box(12, 0.95, 0.3, wall, SKIN.wall)); b.at(0, 3.4, 0, 0, () => b.box(12, 0.14, 4.4, roof));
    const front = (x, y, w, h, skin) => b.quad([x - w / 2, y, 2.03], [x + w / 2, y, 2.03], [x + w / 2, y + h, 2.03], [x - w / 2, y + h, 2.03], [1, 1, 1], skinUv(skin));
    front(-3.8, 1.0, 2.7, 1.6, SKIN.window); front(-0.9, 0.12, 1.15, 2.3, SKIN.door); front(2.6, 0.12, 3.0, 2.7, SKIN.iron);
    b.at(-3.2, 3.62, 2.02, 0, () => b.box(4.6, 0.95, 0.06, [1, 1, 1], SKIN.last), 0, 0.055); b.at(-0.9, 1.3, 2.08, 0, () => b.box(0.7, 0.42, 0.02, [1, 1, 1], SKIN.closed), 0, -0.14);
    // a bench, and tyres nobody has bought
    b.at(-2.2, 0.12, 2.55, 0, () => { b.box(1.7, 0.42, 0.4, WOOD, SKIN.planks); }); for (const [x, y, q] of [[4.9, 0.12, 0], [4.92, 0.34, 0.1], [4.86, 0.56, 0.2], [5.6, 0.12, 0]]) b.at(x, y, 2.6, q, () => b.turned([[0, 0.2], [0, 0.34], [0.2, 0.34], [0.2, 0.2], [0.02, 0.19]], 12, dye(0x24211f)));
  });
  // the canopy has started to lie down
  for (const z of [-4.2, 4.2]) b.bar([-1.6, 0, z], [-1.6, z < 0 ? 3.7 : 4.0, z], 0.09, RUST, 7, SKIN.rust);
  b.at(0.7, 3.85, 0, 0, () => b.box(6.2, 0.13, 10.2, dye(0xc9b192), SKIN.iron), -0.035); for (const x of [-2.45, 3.8]) b.at(x, 3.66, 0, 0, () => b.box(0.1, 0.34, 10.2, dye(0xb5402c)), -0.035);
  b.at(-1.7, -0.1, 0, 0, () => b.box(1.2, 0.24, 5, dye(0xa09078)));
  for (const [z, lean] of [[-1.3, 0], [1.3, 0.13]]) b.at(-1.7, 0.14, z, -Math.PI / 2, () => { b.box(0.72, 1.55, 0.46, [1, 1, 1], SKIN.rust, SKIN.pump); b.at(0, 1.55, 0, 0, () => b.turned([[0, 0.12], [0.08, 0.26], [0.3, 0.3], [0.5, 0.2], [0.55, 0]], 10, dye(0xe6d9bd))); b.bar([0.4, 1.2, 0], [0.62, 0.5, 0.2], 0.022, dye(0x1b1a19), 5); b.bar([0.62, 0.5, 0.2], [0.42, 0.9, 0.12], 0.022, dye(0x1b1a19), 5); }, 0, lean);
}
function gasSign(b) {
  b.bar([0, 0, 0], [0.35, 6.6, 0], 0.11, RUST, 8, SKIN.rust); b.at(0.32, 4.6, 0, 0.12, () => { b.box(2.9, 2.1, 0.16, [1, 1, 1], SKIN.gas); b.at(-0.3, -0.62, 0, 0, () => b.box(1.9, 0.5, 0.05, [1, 1, 1], SKIN.closed), 0, 0.3); }, 0, -0.17);
}
function tower(b) {
  const legs = [[-1.7, -1.7], [1.7, -1.7], [1.7, 1.7], [-1.7, 1.7]], top = 7.4, P = (/** @type {number[]} */ [x, z], t) => [x * lerp(1.15, 0.8, t), top * t, z * lerp(1.15, 0.8, t)];
  legs.forEach((l, i) => { const n = legs[(i + 1) % 4]; b.bar(P(l, 0), P(l, 1), 0.1, WOOD, 6); for (const t of [0.06, 0.52]) { b.bar(P(l, t), P(n, t + 0.44), 0.035, WOOD, 4); b.bar(P(n, t), P(l, t + 0.44), 0.035, WOOD, 4); b.bar(P(l, t + 0.44), P(n, t + 0.44), 0.05, WOOD, 4); } });
  b.at(0, top, 0, 0, () => { b.turned([[0, 2.0], [0.12, 2.0], [0.12, 0]], 14, WOOD); b.turned([[0.12, 1.72], [2.9, 1.62]], 20, dye(0xb08a64), SKIN.tank); b.turned([[2.85, 1.9], [3.9, 0.08], [3.92, 0]], 14, dye(0xa8603c), SKIN.iron); });
  for (const x of [-0.2, 0.2]) b.bar([x, 0, 2.15], [x, top + 3, 1.75], 0.025, IRON, 4); for (let y = 0.4; y < top + 2.8; y += 0.42) b.bar([-0.2, y, 2.15 - y * 0.038], [0.2, y, 2.15 - y * 0.038], 0.016, IRON, 3);
}
/** Half a sedan. The desert has the other half */
function rust(b) {
  const paint = dye(0x6f8f86), old = dye(0x9a5a38), glass = dye(0x17140f);
  // [along, half width, sill, belt, roof, half width of the roof]
  const cuts = [[-2.35, 0.62, 0.42, 0.72, 0.74, 0.55], [-2.2, 0.80, 0.32, 0.86, 0.90, 0.66], [-1.2, 0.86, 0.26, 0.95, 1.02, 0.70], [-0.75, 0.87, 0.26, 0.98, 1.06, 0.70], [-0.15, 0.87, 0.26, 1.0, 1.50, 0.56], [0.55, 0.87, 0.26, 1.0, 1.55, 0.57], [1.15, 0.87, 0.26, 0.99, 1.42, 0.55], [1.6, 0.86, 0.28, 0.97, 1.02, 0.66], [2.3, 0.80, 0.34, 0.90, 0.93, 0.62], [2.45, 0.64, 0.45, 0.76, 0.78, 0.5]];
  const ring = (/** @type {number[]} */ [z, w, lo, belt, top, r]) => [[-w * 0.9, lo, z], [-w, (lo + belt) / 2, z], [-w * 0.97, belt, z], [-r, top, z], [r, top, z], [w * 0.97, belt, z], [w, (lo + belt) / 2, z], [w * 0.9, lo, z]];
  b.at(0, -0.42, 0, 0, () => {
    for (let k = 0; k < cuts.length - 1; k++) { const A = ring(cuts[k]), B = ring(cuts[k + 1]), cabin = k > 2 && k < 7; for (let j = 0; j < 7; j++) b.quad(A[j], B[j], B[j + 1], A[j + 1], cabin && (j === 2 || j === 4) || ((k === 3 || k === 6) && j === 3) ? glass : j === 3 || k === 0 ? old : paint, skinUv(SKIN.rust, (k * 0.31 + j * 0.17) % 0.5, (j * 0.23) % 0.5, (k * 0.31 + j * 0.17) % 0.5 + 0.5, (j * 0.23) % 0.5 + 0.5)); }
    for (const z of [-1.55, 1.5]) for (const x of [-0.8, 0.8]) b.at(x, 0.36, z, 0, () => b.turned([[-0.09, 0.2], [-0.09, 0.33], [0.09, 0.33], [0.09, 0.2], [0.05, 0.05]], 12, dye(0x2b2622)), 0, Math.PI / 2);
    for (const x of [-0.55, 0.55]) b.at(x, 0.66, -2.38, 0, () => b.turned([[0, 0.13], [0.03, 0.1], [0.03, 0]], 10, dye(0xd8cdb4)), -Math.PI / 2); b.bar([-0.8, 0.4, -2.42], [0.8, 0.44, -2.42], 0.055, dye(0xb9a890), 6, SKIN.rust);
    // the bonnet stands open: somebody has had a look, and walked
    b.at(0, 1.0, -1.05, 0, () => b.box(1.45, 0.03, 1.2, old, SKIN.rust), 1.15);
  }, 0.10, 0.13);
}
function bones(b, rng) {
  const c = dye(0xe9dcc2), rib = (z, r) => { for (const s of [-1, 1]) [[0, 0.42], [0.75, 0.43], [1.12, 0.24], [0.95, -0.04]].forEach(([x, y], k, all) => { if (k) b.bar([s * r * all[k - 1][0], all[k - 1][1], z + 0.03 * k], [s * r * x, y, z + 0.03 * k + 0.03], 0.024 - 0.004 * k, c, 5, SKIN.bone); }); };
  b.bar([0, 0.40, -0.8], [0, 0.44, 0.5], 0.045, c, 6, SKIN.bone); b.bar([0, 0.44, 0.5], [0.1, 0.1, 1.2], 0.045, c, 6, SKIN.bone, 0.02); for (let k = 0; k < 6; k++) rib(-0.7 + k * 0.21, 0.24 + 0.09 * Math.sin((k / 5) * Math.PI));
  // the skull has come to rest a little further on
  b.at(0.35, 0.02, -1.6, rng.range(-0.8, 0.8), () => {
    b.at(0, 0.17, 0, 0, () => b.turned([[-0.42, 0.055], [-0.2, 0.09], [0, 0.15], [0.12, 0.15], [0.19, 0]], 8, c, SKIN.bone), -Math.PI / 2 + 0.25);
    for (const s of [-1, 1]) { b.bar([s * 0.1, 0.22, 0.1], [s * 0.38, 0.30, 0.12], 0.04, c, 6, SKIN.bone, 0.03); b.bar([s * 0.38, 0.30, 0.12], [s * 0.5, 0.52, 0.0], 0.03, c, 6, SKIN.bone, 0.006); b.at(s * 0.09, 0.27, -0.05, 0, () => b.turned([[0, 0.035], [0.02, 0.03], [0.02, 0]], 6, dye(0x1c1510))); }
  });
}
function umbrella(b, rng) {
  const [one, two] = rng.pick([[0xf2ead6, 0xc1442e], [0xf2ead6, 0x2f7a86], [0xf2ead6, 0xdba12e]]).map((c) => dye(c)), many = 10, r = 1.45, h = 2.2;
  b.at(0, 0, 0, rng.range(0, 6), () => {
    b.bar([0, -0.1, 0], [0, h + 0.42, 0], 0.026, dye(0xd8cfbb), 6);
    for (let k = 0; k < many; k++) { const a = (k / many) * TAU, c = ((k + 1) / many) * TAU, A = [Math.cos(a) * r, h, Math.sin(a) * r], C = [Math.cos(c) * r, h, Math.sin(c) * r], col = k % 2 ? one : two, D = [A[0] * 1.005, h - 0.16, A[2] * 1.005], E = [C[0] * 1.005, h - 0.16, C[2] * 1.005], top = [0, h + 0.42, 0]; b.quad(C, A, top, top, col); b.sway = 0.02; b.quad(E, D, A, C, col); b.sway = 0; }
  }, 0.10, 0.06);
  // a box of something cold
  b.at(0.9, 0, 0.6, 0.4, () => { b.box(0.55, 0.34, 0.36, dye(0x3f7fa0)); b.at(0, 0.34, 0, 0, () => b.box(0.58, 0.07, 0.39, dye(0xeee6d6))); });
}
/** A deck chair, and somebody in it who has seen faster cars. The front looks along +z */
function chair(b, rng) {
  const wood = dye(0xb08a5a), cloth = dye(rng.pick([0xc1442e, 0x2f7a86, 0xdba12e, 0x4e7d4a, 0xd8d0ba])), skin = dye(rng.pick([0xc98f6b, 0x8c5a3c, 0xb9774f, 0x6b4330])), shirt = dye(rng.pick([0xf0e8d8, 0xb5452f, 0x3f6f8f, 0xe0b040, 0x5f7f55, 0x8a4a6a])), jeans = dye(rng.pick([0x3b4d66, 0x8a7a5c, 0x5a5f58])), hat = dye(rng.pick([0xe8dcb8, 0xf4efe2, 0xb5452f, 0xc9a868]));
  for (const x of [-0.28, 0.28]) { b.bar([x, 0, 0.42], [x, 0.86, -0.52], 0.02, wood, 4); b.bar([x, 0, -0.42], [x, 0.42, 0.44], 0.02, wood, 4); }
  const sag = [[0.40, 0.42], [0.28, 0.12], [0.34, -0.14], [0.60, -0.36], [0.86, -0.52]]; for (let k = 0; k < 4; k++) b.quad([-0.26, sag[k][0], sag[k][1]], [0.26, sag[k][0], sag[k][1]], [0.26, sag[k + 1][0], sag[k + 1][1]], [-0.26, sag[k + 1][0], sag[k + 1][1]], cloth, skinUv(SKIN.cloth));
  if (rng.chance(0.15)) return;                                 // gone for a drink
  b.bar([0, 0.36, 0.0], [0, 0.86, -0.30], 0.15, shirt, 8, SKIN.plain, 0.17); b.at(0, 0.88, -0.31, 0, () => b.turned([[0, 0.05], [0.06, 0.05], [0.10, 0.09], [0.2, 0.105], [0.29, 0.08], [0.32, 0]], 9, skin));
  b.at(0, 1.13, -0.31, 0, () => b.turned([[0, 0.25], [0.02, 0.12], [0.12, 0.10], [0.13, 0]], 10, hat), 0.12);
  for (const s of [-1, 1]) {
    b.bar([s * 0.10, 0.40, 0.02], [s * 0.13, 0.50, 0.46], 0.075, jeans, 7, SKIN.plain, 0.06); b.bar([s * 0.13, 0.50, 0.46], [s * 0.15, 0.05, 0.72], 0.058, jeans, 7, SKIN.plain, 0.045); b.at(s * 0.15, 0, 0.78, 0, () => b.box(0.09, 0.09, 0.25, dye(0x4a3426)));
    const up = rng.chance(0.3), elbow = [s * 0.32, 0.62, -0.06], hand = up ? [s * 0.22, 1.12, 0.1] : [s * 0.16, 0.52, 0.22]; b.bar([s * 0.19, 0.82, -0.27], elbow, 0.05, shirt, 6, SKIN.plain, 0.042); b.bar(elbow, hand, 0.036, skin, 6, SKIN.plain, 0.03); if (up || (s > 0 && rng.chance(0.5))) b.at(...hand, 0, () => b.turned([[-0.04, 0.032], [0.1, 0.032], [0.1, 0]], 7, dye(rng.pick([0xc1442e, 0xe8d8a8, 0x2f5a3a]))));
  }
}
function arrow(b, turn) {
  for (const x of [-0.7, 0.7]) b.bar([x, -0.2, 0], [x, 1.35, 0], 0.045, WOOD, 5); const [u0, v0, u1, v1] = skinUv(SKIN.arrow), left = turn > 0, y = 0.55, h = 0.75, w = 0.95;
  b.quad([-w, y, 0.05], [w, y, 0.05], [w, y + h, 0.05], [-w, y + h, 0.05], [1, 1, 1], left ? [u0, v0, u1, v1] : [u1, v0, u0, v1]); b.quad([w, y, 0.02], [-w, y, 0.02], [-w, y + h, 0.02], [w, y + h, 0.02], GREY, skinUv(SKIN.planks));
}
function pole(b, h, seed) {
  b.bar([0, -0.4, 0], [0, h, 0], 0.15, WOOD, 7, SKIN.planks, 0.10); for (const [y, w] of [[h - 0.35, 1.05], [h - 1.05, 0.8]]) { b.at(0, y, 0.1, 0, () => b.box(w * 2, 0.11, 0.09, GREY, SKIN.planks), 0, 0.03 * Math.sin(seed)); for (const x of [-w + 0.1, -w * 0.4, w * 0.4, w - 0.1]) b.at(x, y + 0.11, 0.1, 0, () => b.turned([[0, 0.02], [0.05, 0.045], [0.13, 0.04], [0.16, 0]], 6, dye(0x6f9a8a))); }
  b.bar([-0.7, h - 0.38, 0.1], [0, h - 1.35, 0.1], 0.02, IRON, 4); b.bar([0.7, h - 0.38, 0.1], [0, h - 1.35, 0.1], 0.02, IRON, 4);
}

const MAKE = { station, gasSign, tower, rust, bones, umbrella, chair, arrow: (b, rng, p) => arrow(b, p.len || 1) };

/** @param {import('../../../types').RenderCtx} ctx @param {any} skins */
export function createThings(ctx, skins) {
  const { stage, scene, quality } = ctx, { trees } = stage, group = new THREE.Group(), lite = quality.level === 'low'; group.name = 'things';
  const material = solidMaterial(scene, { map: skins, side: THREE.DoubleSide }), rng = new Rng(1212);
  /** one mesh per stretch of road, so that only what is near gets drawn */
  const spots = new Map(), at = (s) => { const k = Math.floor(s / 110); if (!spots.has(k)) spots.set(k, new Build()); return spots.get(k); };
  for (const p of stage.props) if (MAKE[p.kind]) { const b = at(p.s); b.at(p.x, p.y, p.z, p.yaw, () => MAKE[p.kind](b, rng, p)); }

  // the telegraph line, and four wires that have been getting longer every summer
  const poles = []; for (let i = 0; i < trees.n; i++) if (trees.kind[i] === KIND.pole) poles.push(i);
  const pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, black = dye(0x2a2420);
  poles.forEach((i, k) => {
    const j = poles[k + 1], yaw = trees.rot[i], h = trees.h[i], end = (q, x, y) => [trees.x[q] + Math.cos(trees.rot[q]) * x + Math.sin(trees.rot[q]) * 0.1, trees.y[q] + trees.h[q] + y, trees.z[q] - Math.sin(trees.rot[q]) * x + Math.cos(trees.rot[q]) * 0.1];
    stage.locate(trees.x[i], trees.z[i], null, pos); const b = at(pos.s); b.at(trees.x[i], trees.y[i], trees.z[i], yaw, () => pole(b, h, k), 0.02 * Math.sin(k * 2.1), 0.035 * Math.sin(k * 1.3));
    if (j === undefined) return;
    for (const [x, y] of lite ? [[-0.95, -0.1], [0.95, -0.1]] : [[-0.95, -0.1], [0.95, -0.1], [-0.7, -0.8], [0.7, -0.8]]) {
      if (k % 7 === 4 && x > 0 && y < -0.5) { const A = end(i, x, y); b.bar(A, [A[0] + 0.5, trees.y[i] + 0.1, A[2] - 3], 0.012, black, 3); continue; }        // this one is down
      const A = end(i, x, y), B = end(j, x, y), sag = 0.75 + 0.35 * Math.sin(k * 3.7 + x * 5), P = (t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t) - sag * 4 * t * (1 - t), lerp(A[2], B[2], t)], n = lite ? 5 : 9; for (let q = 0; q < n; q++) b.bar(P(q / n), P((q + 1) / n), 0.014, black, 3);
    }
  });
  const meshes = [];
  for (const b of spots.values()) { if (!b.i.length) continue; const m = new THREE.Mesh(b.geometry(), material); m.name = 'things'; m.matrixAutoUpdate = false; m.castShadow = quality.shadows; m.receiveShadow = true; m.renderOrder = 7; group.add(m); meshes.push(m); }
  scene.add(group);
  const eye = new THREE.Vector3(), reach = lite ? 260 : 650;
  return {
    group,
    update(dt, run, view, camera) { eye.setFromMatrixPosition(camera.matrixWorld); for (const m of meshes) m.visible = m.geometry.boundingSphere.center.distanceTo(eye) - m.geometry.boundingSphere.radius < reach; },
    dispose() { scene.remove(group); for (const m of meshes) m.geometry.dispose(); material.dispose(); },
  };
}
