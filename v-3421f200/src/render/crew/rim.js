// The edge of the helmet you are wearing yourself: the chin bar along the bottom of the picture, the peak along the top.
//
// It is a hand's breadth from the eye and the road is not, so it is never in focus: a soft edge, soft paint, no detail. And it is laid out
// in the picture, not in the car: so much of its height below, so much above, whatever the window and the field of view. That way
// it can never cover more than it is allowed to. Light, dust and the glow of the tablet are those of the rest of the crew (material.js).
import * as THREE from '../../../vendor/three.module.js';
import { DEG, clamp, lerp } from '../../core/math.js';
import { HELMET_LOOKS } from './helmet.js';
import { crewMaterial } from './material.js';
import { Sheet } from './sheet.js';

/** Everything below is measured in halves of the picture's height, as seen with this lens. Another lens stretches it. */
const LENS = Math.tan(37 * DEG), WIDE = 16 / 9;
/** m ahead of the eye: just outside the helmet that throws the player's shadow, or it would stand in the shade of itself */
const AHEAD = 0.18;
/** half as wide as the blur of its edge: what a pupil of 3 mm does at that distance */
const SOFT = 0.026;
/**
 * How far from the middle of the picture it begins: [in the middle, where it leaves the picture at the side, how round]. Nearest in the
 * middle, as the edge of a round opening is. The driver has only his knees down there, the navigator his map, and the road close to the top.
 * @type {Record<'driver' | 'navigator', Record<'chin' | 'peak', [number, number, number]>>}
 */
const ROOM = { driver: { chin: [0.8, 1.32, 2.2], peak: [0.895, 1.5, 2.3] }, navigator: { chin: [0.862, 1.24, 2.2], peak: [0.918, 1.4, 2.3] } };
const REACH = 1.7, COLUMNS = 40;
/** Where it begins at x, in halves of the picture's height from its middle. @param {'driver' | 'navigator'} seat @param {'chin' | 'peak'} part */
export const rimAt = (seat, part, x) => { const [least, gone, round] = ROOM[seat][part]; return least + (1 - least) * (Math.abs(x) / gone) ** round; };
/** Wide windows get a wider one, but not all of the way: it is still a head. @param {number} aspect of the window */
export const stretch = (aspect) => lerp(1, aspect / WIDE, 0.6);

/**
 * What you would meet on the way from the edge into the helmet: [how far in, which way it faces, how much daylight gets there].
 * It faces up and away from you (0) at its edge, straight up at 90 minus the angle you look down at it, and at you after that. Degrees.
 * More light than there is (1): paint in the shade has to be told from the shade.
 */
const CHIN = [[-SOFT * 1.1, 0, 1.7], [0, 0, 1.7], [0.034, 24, 1.7], [0.074, 40, 1.6], [0.1, 46, 1.1],               // paint, and the groove beside the rubber
  [0.112, 6, 0.9], [0.128, 30, 1.3], [0.146, 62, 1.2], [0.165, 96, 0.8], [0.182, 112, 0.3], [0.21, 118, 0.08], [0.5, 118, 0.03]];      // the lip, the lining
const PEAK = [[-SOFT * 1.1, 0, 1.6], [0, 0, 1.6], [0.012, 26, 1.6], [0.024, 58, 1.4], [0.036, 74, 1.1], [0.08, 78, 0.8], [0.45, 80, 0.3]];      // its rolled edge, and its underside

/** Units on the painted page: the chin above, the peak below it. As much of either as anybody can see. */
const PAGE = { w: 512, h: 160 }, CHARTS = { chin: [0, 0, 512, 96], peak: [0, 102, 512, 56] }, DEEP = { chin: 0.23, peak: 0.13 };

/** Both strips in one flat sheet in front of the eye. That it is round only its normals say. @param {'driver' | 'navigator'} seat */
function strips(seat) {
  const pos = [], nor = [], uv = [], shade = [], inside = [], idx = [];
  for (const [name, rows, way] of /** @type {['chin' | 'peak', number[][], number][]} */ ([['chin', CHIN, -1], ['peak', PEAK, 1]])) {
    const [cx, cy, cw, ch] = CHARTS[name], at = (x) => rimAt(seat, name, x), from = pos.length / 3;
    for (const [deep, turn, open] of rows) for (let i = 0; i <= COLUMNS; i++) {
      const x = (i / COLUMNS * 2 - 1) * REACH, y = at(x) + deep, side = Math.atan(x * LENS), level = Math.atan(at(x) * LENS * Math.cos(side));
      // at its edge a round thing is seen exactly from the side
      const a = Math.PI / 2 - level + turn * DEG;
      pos.push(x * LENS * AHEAD, way * y * LENS * AHEAD, -AHEAD); nor.push(Math.cos(a) * Math.sin(side), -way * Math.sin(a), -Math.cos(a) * Math.cos(side));
      const v = clamp((deep + SOFT * 1.1) / (DEEP[name] + SOFT * 1.1), 0.01, 0.99);
      uv.push((cx + cw * i / COLUMNS) / PAGE.w, 1 - (cy + ch * v) / PAGE.h); shade.push(open); inside.push(deep);
    }
    const w = COLUMNS + 1;
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < COLUMNS; i++) { const a = from + j * w + i, b = a + w; if (way < 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, n] of /** @type {[string, number[], number][]} */ ([['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['shade', shade, 1], ['inside', inside, 1]])) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
  g.setIndex(idx);
  return g;
}

/** Paint that has met gloves, gravel and a few branches, in the colours the others see on you. @param {import('./helmet.js').HelmetLook} c */
function paintRim(c) {
  const s = new Sheet(PAGE.w, PAGE.w, PAGE.h); let r = 9; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  /** a band along the edge from a to b (0..1 of the way in), with soft borders */
  const band = (h, a, b, color, alpha, soft = 0.05) => { const g = s.color, f = g.createLinearGradient(0, 0, 0, h), clear = color + '00'; f.addColorStop(clamp(a - soft, 0, 1), clear); f.addColorStop(clamp(a + soft, 0, 1), color); f.addColorStop(clamp(b - soft, 0, 1), color); f.addColorStop(clamp(b + soft, 0, 1), clear); g.save(); g.globalAlpha = alpha; g.fillStyle = f; g.fillRect(0, 0, PAGE.w, h); g.restore(); };
  const flat = (w, a, b, rough) => s.fill((g) => g.rect(-1, a, w + 2, b - a), { color: null, grain: 0.02, rough });
  s.at(CHARTS.chin, (w, h) => {
    const at = (deep) => (deep + SOFT * 1.1) / (DEEP.chin + SOFT * 1.1), lip = at(0.104), lining = at(0.178);
    s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: c.stripe, grain: 0.02, rough: 0.5 });
    // where hands take hold of it the lacquer has gone dull and pale, and here and there it is gone
    for (let i = 0; i < 46; i++) s.smudge(rnd() * w, at(0.004 + 0.06 * rnd()) * h, 7 + 26 * rnd(), '#d9b9a4', 0.10 + 0.13 * rnd(), 0.22);
    for (let i = 0; i < 15; i++) s.smudge(rnd() * w, at(0.004 + 0.06 * rnd() ** 1.6) * h, 5 + 13 * rnd() ** 2, rnd() < 0.55 ? '#2a1d18' : '#cbbfa8', 0.3 + 0.3 * rnd(), 0.35 + 0.3 * rnd());
    band(h, at(0.07), at(0.08), c.edge, 0.9, 0.016);
    s.grime('soft', [88, 66, 38], 0.34, { lo: 0.45, hi: 0.85, scale: 1.1 });
    band(h, lip - 0.09, lip, '#6b5334', 0.6, 0.05);                 // dust in the groove
    band(h, lip, 1, '#1b1a19', 1, 0.022); flat(w, h * lip, h * lining, 0.62);
    for (let i = 0; i < 22; i++) s.smudge(rnd() * w, at(0.13 + 0.025 * rnd()) * h, 8 + 22 * rnd(), '#4c463d', 0.3 + 0.3 * rnd(), 0.3);
    band(h, lining, 1.2, '#0a0909', 1, 0.05); flat(w, h * lining, h + 1, 0.95);
  });
  s.at(CHARTS.peak, (w, h) => {
    const at = (deep) => (deep + SOFT * 1.1) / (DEEP.peak + SOFT * 1.1);
    s.fill((g) => g.rect(-1, -1, w + 2, h + 2), { color: c.stripe, grain: 0.05, rough: 0.5 });
    for (let i = 0; i < 26; i++) s.smudge(rnd() * w, at(0.002 + 0.02 * rnd()) * h, 3 + 12 * rnd(), rnd() < 0.5 ? '#15130f' : '#b7a68c', 0.35 + 0.4 * rnd(), 0.4);
    band(h, at(0.026), 1.2, '#' + new THREE.Color(c.peak).offsetHSL(0, 0, 0.13).getHexString(), 1, 0.05); flat(w, h * at(0.026), h + 1, 0.7);
    s.grime('soft', [120, 102, 74], 0.25, { lo: 0.45, hi: 0.85 });
  });
  return s;
}

/**
 * @param {any} scene the cabin scene
 * @returns {{ wear(head: import('../head.js').Head | null, camera: any, motion: number): void, dispose(): void }}
 */
export function createRim(scene) {
  const group = new THREE.Group(), /** @type {{ dispose(): void }[]} */ trash = [], thrown = new THREE.Matrix4(), turn = new THREE.Matrix4();
  group.name = 'rim'; group.matrixAutoUpdate = false; group.visible = false;
  let relief = null;
  const seats = /** @type {const} */ (['driver', 'navigator']).map((seat) => {
    const geometry = strips(seat), t = paintRim(HELMET_LOOKS[seat]).finish({ grain: 0, relief }); relief = t.relief;
    const material = crewMaterial({ ...t, fuzz: 0, dust: 0.12 }), dress = material.onBeforeCompile;
    // over everything else, for nothing is nearer
    material.transparent = true; material.depthTest = material.depthWrite = false;
    material.onBeforeCompile = (sh, renderer) => {
      dress(sh, renderer);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float inside; varying float vInside;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvInside = inside;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vInside;')
        // The lacquer is dull. Seen this flat a shiny one throws a low sun back at you: a white stripe below the road, and no red in it
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.15;')
        .replace('#include <opaque_fragment>', `diffuseColor.a = smoothstep(${(-SOFT).toFixed(4)}, ${SOFT.toFixed(4)}, vInside);\n#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => 'crew-rim';
    trash.push(geometry, t.map, t.relief, material);
    const mesh = new THREE.Mesh(geometry, material); mesh.name = seat + 'Rim'; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = 100; group.add(mesh);
    return { seat, mesh };
  });
  scene.add(group);
  return {
    /** Once a frame, when the head and the camera are where they will be. @param {import('../head.js').Head | null} head null: nothing on it */
    wear(head, camera, motion) {
      group.visible = !!head;
      if (!head) return;
      for (const { seat, mesh } of seats) mesh.visible = head.role === seat;
      // it sits on padding: whatever throws the head throws the helmet a hair further
      const k = motion * LENS * AHEAD, x = head.x * 0.3 * k, y = clamp(head.y * 0.5 + head.nod * 0.11, -0.05, 0.035) * k;
      const lens = Math.tan(camera.fov * DEG / 2) / LENS;
      thrown.makeTranslation(x, y, 0).multiply(turn.makeRotationZ(head.roll * 0.25 * motion));
      group.matrix.makeScale(lens * stretch(camera.aspect), lens, 1).multiply(thrown).premultiply(camera.matrixWorld);
      group.matrixWorldNeedsUpdate = true;
    },
    dispose() { scene.remove(group); for (const t of new Set(trash)) t.dispose(); },
  };
}
