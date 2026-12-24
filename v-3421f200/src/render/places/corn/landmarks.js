// What stands above the corn: the barn, and far away a water tower, a wind pump, a church, pylons. The only things to steer by.
import * as THREE from '../../../../vendor/three.module.js';
import { noise2, Rng, TAU } from '../../../core/math.js';
import { LOOK } from '../../look.js';
import { Kit, block, boards, panel, plain, shiny, tin, tint } from './workshop.js';

const RED = tint(0x9a2f20), TRIM = tint(0xd9cfb8), DARK = [0.018, 0.013, 0.010], STEEL = tint(0x8b8f90), ROOFING = tint(0x8d8a84);
/** The farmer's grid of 44 m, counted from the start: east, north. */
const at = (x, y) => ({ x: x * 44, z: -(30 + y * 44) });

/** A gambrel barn: long axis along z, w and l are half sizes. */
function barn(w, l) {
  const k = new Kit(), wall = 3.7, knee = [w * 0.66, 6.1], top = 7.5, eave = 0.45;
  for (const s of [-1, 1]) {
    panel(k, [s * w, 0, s * l], [s * w, 0, -s * l], [s * w, wall, -s * l], [s * w, wall, s * l], boards, RED);
    // the roof, in two slopes, hanging over all round
    const a = [s * (w + eave), wall - 0.35], b = [s * knee[0], knee[1]], c = [0, top], z = l + eave;
    panel(k, [a[0], a[1], s * z], [a[0], a[1], -s * z], [b[0], b[1], -s * z], [b[0], b[1], s * z], tin, ROOFING); panel(k, [b[0], b[1], s * z], [b[0], b[1], -s * z], [c[0], c[1], -s * z], [c[0], c[1], s * z], tin, ROOFING);
    k.bar([a[0], a[1], -z], [a[0], a[1], z], 0.07, 0.07, { sides: 4, colour: TRIM });
    // a gable: wall, then the two steps of the roof
    const g = s * l, q = (x, y) => [s * x, y, g];
    panel(k, q(-w, 0), q(w, 0), q(w, wall), q(-w, wall), boards, RED);
    k.quad(q(-w, wall), q(w, wall), q(knee[0], knee[1]), q(-knee[0], knee[1]), boards(w * 2, 2.4, 0, wall), RED);
    k.quad(q(-knee[0], knee[1]), q(knee[0], knee[1]), q(0.01, top), q(-0.01, top), boards(knee[0] * 2, 1.4, 0, knee[1]), RED);
    // big doors with a cross on each, and a hatch for the hay
    const f = (x0, y0, x1, y1, o, skin, c0) => { const e = g + s * o; k.quad([s * x0, y0, e], [s * x1, y0, e], [s * x1, y1, e], [s * x0, y1, e], skin(x1 - x0, y1 - y0, x0, y0), c0); };
    f(-1.75, 0, 1.75, 3.1, 0.03, boards, [RED[0] * 0.8, RED[1] * 0.8, RED[2] * 0.8]);
    const plank = (x0, y0, x1, y1, r = 0.075) => k.bar([s * x0, y0, g + s * 0.05], [s * x1, y1, g + s * 0.05], r, r, { sides: 4, colour: TRIM });
    for (const d of [-1, 1]) { plank(d * 0.04, 0.05, d * 0.04, 3.1, 0.05); plank(d * 1.75, 0.05, d * 1.75, 3.1); plank(d * 0.1, 0.12, d * 1.7, 1.52, 0.055); plank(d * 1.7, 0.12, d * 0.1, 1.52, 0.055); plank(d * 0.1, 1.62, d * 1.7, 3.0, 0.055); plank(d * 1.7, 1.62, d * 0.1, 3.0, 0.055); }
    plank(-1.8, 3.12, 1.8, 3.12); plank(-1.75, 1.57, 1.75, 1.57, 0.055); f(-0.75, 4.4, 0.75, 5.7, 0.03, boards, DARK); plank(-0.8, 4.4, 0.8, 4.4); plank(-0.8, 5.7, 0.8, 5.7); plank(-0.8, 4.4, -0.8, 5.7); plank(0.8, 4.4, 0.8, 5.7);
    for (const e of [-1, 1]) { plank(e * (w - 0.03), 0, e * (w - 0.03), wall, 0.09); k.bar([e * (w + eave), wall - 0.35, g + s * eave], [e * knee[0], knee[1], g + s * eave], 0.08, 0.08, { sides: 4, colour: TRIM }); k.bar([e * knee[0], knee[1], g + s * eave], [0, top, g + s * eave], 0.08, 0.08, { sides: 4, colour: TRIM }); }
    // small windows along the sides, one broken
    for (let i = -1; i <= 1; i++) { const z0 = i * l * 0.58, e = s * (w + 0.03); k.quad([e, 1.5, z0 + s * 0.45], [e, 1.5, z0 - s * 0.45], [e, 2.4, z0 - s * 0.45], [e, 2.4, z0 + s * 0.45], shiny(), [0.05, 0.055, 0.06]); for (const y of [1.5, 1.95, 2.4]) k.bar([e, y, z0 - 0.48], [e, y, z0 + 0.48], 0.035, 0.035, { sides: 4, colour: TRIM }); for (const d of [-0.45, 0, 0.45]) k.bar([e, 1.5, z0 + d], [e, 2.4, z0 + d], 0.035, 0.035, { sides: 4, colour: TRIM }); }
  }
  // a weather vane that has an opinion: it points left
  k.bar([0, top, 0], [0, top + 1.5, 0], 0.03, 0.02, { sides: 5, colour: DARK }); k.bar([-0.7, top + 1.2, 0], [0.6, top + 1.2, 0], 0.025, 0.025, { sides: 4, colour: DARK });
  k.quad([-1.0, top + 1.2, 0.01], [-0.65, top + 1.02, 0.01], [-0.65, top + 1.38, 0.01], [-1.0, top + 1.2, 0.01], plain(), DARK); k.quad([0.35, top + 1.2, 0.01], [0.7, top + 1.02, 0.01], [0.7, top + 1.4, 0.01], [0.35, top + 1.3, 0.01], plain(), DARK);
  return k;
}

function silo() {
  const k = new Kit(), rings = [], c = tint(0xb9b5a8);
  for (let i = 0; i <= 12; i++) { const y = i * 0.8, s = i % 2 ? 1 : 0.84; rings.push([y, 2.2, 2.2, c.map((q) => q * s)], [y + 0.72, 2.2, 2.2, c.map((q) => q * s)], [y + 0.74, 2.26, 2.26, c.map((q) => q * 0.6)], [y + 0.79, 2.26, 2.26, c.map((q) => q * 0.6)]); }
  for (const [y, r] of [[10.5, 2.3], [11.2, 2.0], [11.8, 1.4], [12.15, 0.6]]) rings.push([y, r, r, ROOFING]);
  k.turned(rings, 24);
  for (const x of [-0.2, 0.2]) k.bar([x, 0.3, 2.34], [x, 10.6, 2.34], 0.02, 0.02, { sides: 4, colour: STEEL });
  for (let y = 0.5; y < 10.5; y += 0.4) k.bar([-0.2, y, 2.34], [0.2, y, 2.34], 0.014, 0.014, { sides: 3, colour: STEEL });
  return k;
}

/** Four legs that lean together, tied with crosses. */
function lattice(k, foot, top, high, steps, r, colour, sides = 4) {
  const p = (c, t) => { const h = foot + (top - foot) * t; return [(c === 0 || c === 3 ? -1 : 1) * h, high * t, (c < 2 ? -1 : 1) * h]; };
  for (let c = 0; c < 4; c++) {
    k.bar(p(c, 0), p(c, 1), r, r * 0.8, { sides, colour });
    for (let i = 0; i < steps; i++) { const a = 1 - (1 - i / steps) ** 1.25, b = 1 - (1 - (i + 1) / steps) ** 1.25; k.bar(p(c, a), p((c + 1) % 4, b), r * 0.55, r * 0.55, { sides: 3, colour, caps: false }); k.bar(p((c + 1) % 4, a), p(c, b), r * 0.55, r * 0.55, { sides: 3, colour, caps: false }); k.bar(p(c, b), p((c + 1) % 4, b), r * 0.55, r * 0.55, { sides: 3, colour, caps: false }); }
  }
}
function waterTower() {
  const k = new Kit(), c = tint(0xc9d2c8), rust = tint(0x8a5a3c);
  lattice(k, 4.2, 2.8, 19, 4, 0.22, STEEL); k.bar([0, 0, 0], [0, 19, 0], 0.45, 0.45, { sides: 10, colour: STEEL });
  k.turned([[17.6, 0.5, 0.5, rust], [18.6, 2.6, 2.6, c], [19.4, 3.9, 3.9, c], [19.5, 4.3, 4.3, rust], [19.7, 4.3, 4.3, rust], [19.75, 3.9, 3.9, c], [24.0, 3.9, 3.9, c], [25.6, 2.0, 2.0, c], [26.2, 0.3, 0.3, rust]], 20);
  k.bar([0, 26, 0], [0, 28.5, 0], 0.06, 0.03, { sides: 4, colour: STEEL });
  return k;
}
function windPump() { const k = new Kit(); lattice(k, 1.35, 0.2, 10.6, 5, 0.06, STEEL); k.at(0, 10.7, 0, () => { k.box(0.35, 0.35, 0.8, { colour: STEEL }); panel(k, [0, 0.1, 0.5], [0, -0.35, 2.4], [0, 0.95, 2.4], [0, 0.35, 0.5], plain, tint(0xb14a30)); }); return k; }
function fan() {
  const k = new Kit(), n = 16; k.bar([0, 0, -0.08], [0, 0, 0.08], 0.16, 0.16, { sides: 8, colour: STEEL });
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, d = 0.105, p = (r, b, z) => [Math.cos(a + b) * r, Math.sin(a + b) * r, z]; k.quad(p(0.45, -d * 1.4, 0.07), p(0.45, d * 1.4, -0.07), p(1.62, d, -0.1), p(1.62, -d, 0.1), tin(), ROOFING); }
  for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, b = ((i + 1) / 24) * TAU; k.bar([Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0], [Math.cos(b) * 1.2, Math.sin(b) * 1.2, 0], 0.02, 0.02, { sides: 3, colour: STEEL, caps: false }); }
  return k;
}
function pylon() {
  const k = new Kit(), c = tint(0x7d8182);
  lattice(k, 3.1, 0.75, 22, 6, 0.15, c, 3); k.at(0, 22, 0, () => lattice(k, 0.75, 0.3, 10, 4, 0.12, c, 3));
  for (const [y, w] of ARMS) for (const s of [-1, 1]) { k.bar([0, y, 0], [s * w, y - 0.1, 0], 0.13, 0.07, { sides: 3, colour: c }); k.bar([0, y + 1.6, 0], [s * w, y, 0], 0.09, 0.06, { sides: 3, colour: c }); k.bar([s * w, y - 0.1, 0], [s * w, y - 1.3, 0], 0.09, 0.09, { sides: 5, colour: tint(0x5a3a2c) }); }
  return k;
}
/** m up, m out to each side */
const ARMS = [[21.5, 5.2], [25.5, 6.6], [29.5, 4.4]];
/** The village the crew comes from, or one just like it. */
function village(rng) {
  const k = new Kit(), wall = tint(0xcfc4ac), tile = tint(0x8c4a34), slate = tint(0x5c5a5c);
  const house = (x, z, w, l, h, roof, yaw) => k.at(x, 0, z, () => { block(k, -w, 0, -l, w, h, l, plain, wall); for (const s of [-1, 1]) { k.quad([s * (w + 0.4), h - 0.2, s * (l + 0.3)], [s * (w + 0.4), h - 0.2, -s * (l + 0.3)], [0, h + w * 0.95, -s * (l + 0.3)], [0, h + w * 0.95, s * (l + 0.3)], plain(), roof); k.quad([-s * w, h, s * l], [s * w, h, s * l], [0, h + w * 0.95, s * l], [0, h + w * 0.95, s * l], plain(), wall); } }, { yaw });
  for (let i = 0; i < 9; i++) house((i - 4) * 15 + rng.range(-3, 3), rng.range(-14, 14), rng.range(3.4, 4.8), rng.range(5, 7.5), rng.range(3.6, 5.6), i % 3 ? tile : slate, rng.range(-0.5, 0.5) + (i % 2) * 1.57);
  house(8, -20, 4.6, 10, 8, slate, 0.2); block(k, 3.6, 0, -9, 8.6, 18, -4, plain, wall);
  const tip = [6.1, 33, -6.5], c = [[3.3, -3.7], [8.9, -3.7], [8.9, -9.3], [3.3, -9.3]]; c.forEach(([x, z], i) => { const [x1, z1] = c[(i + 1) % 4]; k.quad([x, 18, z], [x1, 18, z1], tip, tip, plain(), slate); });
  return k;
}
/** Rows of poplars and round trees between far fields, as one jagged band. */
function treeLine(rng, cx, cz) {
  const k = new Kit();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU + rng.range(-0.06, 0.06), r = rng.range(430, 640), x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, many = rng.int(5) + 4, poplar = rng.chance(0.3), turn = a + rng.range(-0.5, 0.5);
    for (let j = 0; j < many; j++) { const d = (j - many / 2) * (poplar ? 7 : 11), w = poplar ? 2.2 : rng.range(4.5, 7.5), h = poplar ? rng.range(15, 20) : rng.range(8, 13), px = x + Math.cos(turn) * d, pz = z - Math.sin(turn) * d, g = 0.7 + 0.5 * rng.next(); k.at(px, 0, pz, () => k.turned([[0.5, w * 0.7, w * 0.7, [0.05 * g, 0.06 * g, 0.022 * g]], [h * 0.35, w, w, [0.09 * g, 0.10 * g, 0.03 * g]], [h * 0.7, w * 0.85, w * 0.85, [0.13 * g, 0.13 * g, 0.04 * g]], [h, w * 0.15, w * 0.15, [0.16 * g, 0.15 * g, 0.05 * g]]], 7)); }
  }
  return k;
}

/** @param {import('../../../types').RenderCtx} ctx @param {any} shop createWorkshop() @param {any} field @param {any} roof the material of the crop from above */
export function createLandmarks(ctx, shop, field, roof) {
  const { stage, scene } = ctx, { survey } = stage, group = new THREE.Group(), rng = new Rng(12); group.name = 'landmarks'; group.matrixAutoUpdate = false;
  const on = (p) => ({ yaw: 0, ...p, y: field.ground(p.x, p.z) }), add = (m) => { group.add(m); return m; };
  if (survey.barn) { add(shop.stand(barn(survey.barn.half[0], survey.barn.half[1]), 'barn', on(survey.barn))); add(shop.stand(silo(), 'silo', on(survey.silo))); }
  const pump = on({ ...at(2.05, 0.72), yaw: -1.1 });
  add(shop.stand(windPump(), 'wind pump', pump));
  const wheel = add(shop.stand(fan(), 'fan', { ...pump, y: pump.y + 10.85 }, false)); wheel.position.x -= Math.sin(pump.yaw) * 0.6; wheel.position.z -= Math.cos(pump.yaw) * 0.6;
  add(shop.stand(waterTower(), 'water tower', { ...at(0.45, 8.3), y: 0, yaw: 0.4 }, false));
  add(shop.stand(village(rng), 'village', { ...at(5.2, -9.5), y: 0, yaw: 0.15 }, false));
  add(shop.stand(treeLine(rng, (stage.minX + stage.maxX) / 2, (stage.minZ + stage.maxZ) / 2), 'far trees', { x: 0, y: 0, z: 0 }, false));

  // pylons, marching north past the end of every road that runs east
  const steel = pylon().geometry(), feet = []; let first = true;
  for (let y = -11; y <= 16; y += 2.6) { const p = { ...at(9.4 + 0.02 * y, y), y: 0, yaw: 0.02 }; feet.push(p); const m = add(shop.stand(first ? steel : steel.clone(), 'pylon', p, false)); first = false; m.frustumCulled = true; }
  const wires = [];
  for (let i = 0; i + 1 < feet.length; i++) for (const [h, out] of [...ARMS, [32, 0]]) for (const s of out ? [-1, 1] : [0]) {
    const a = feet[i], b = feet[i + 1], y = h - (out ? 1.4 : 0), pt = (t) => [a.x + (b.x - a.x) * t + s * out, y - 3.4 * 4 * t * (1 - t), a.z + (b.z - a.z) * t];
    for (let q = 0; q < 10; q++) wires.push(...pt(q / 10), ...pt((q + 1) / 10));
  }
  const wireShape = new THREE.BufferGeometry(); wireShape.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  const wire = new THREE.LineSegments(wireShape, new THREE.LineBasicMaterial({ color: new THREE.Color(LOOK.haze).multiplyScalar(0.42), transparent: true, opacity: 0.55, fog: false })); wire.name = 'wires'; wire.matrixAutoUpdate = false; add(wire);

  // the fields go on to the horizon, and nobody will ever get there
  const far = 1500, land = [], I = [], xs = [stage.minX - far, stage.minX, stage.maxX, stage.maxX + far], zs = [stage.minZ - far, stage.minZ, stage.maxZ, stage.maxZ + far], P = [], U = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (i !== 1 || j !== 1) land.push([xs[i], zs[j], xs[i + 1], zs[j + 1]]);
  for (const [x0, z0, x1, z1] of land) { const n = P.length / 3; for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { P.push(x, 2.1 + field.ground(x, z), z); U.push(0.5 + 0.5 * noise2(x / 90, z / 90, 4), 0); } I.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  const plains = new THREE.Mesh(g, roof); plains.name = 'far fields'; plains.renderOrder = 6; plains.matrixAutoUpdate = false; add(plains);
  scene.add(group);
  return {
    group,
    update(time) { wheel.rotation.set(0, pump.yaw, 0); wheel.rotateZ(time * 1.3); wheel.updateMatrix(); wheel.updateMatrixWorld(true); },
    dispose() { scene.remove(group); g.dispose(); wireShape.dispose(); wire.material.dispose(); },
  };
}
