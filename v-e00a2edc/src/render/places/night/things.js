// What people have left standing out here: a pub with its lights on, a graveyard with a gate, a chapel without a roof,
// bulbs on the arches, and the marshals under their umbrellas.
import * as THREE from '../../../../vendor/three.module.js';
import { hash2 } from '../../../core/math.js';
import { KIND, PUB, YARD } from '../../../core/places/night.js';
import { paintText } from '../../props/lettering.js';
import { Mason, OF, Rng, builtMaterial, stand, tint } from './build.js';
import { nightMaterial } from './light.js';

const WARM_GLASS = [1.35, 0.60, 0.15], BULB = [3.0, 1.45, 0.38], IRON = tint(0x15161a), OAK = tint(0x4a3a2a), SLATE = tint(0x4b5058, 0.7);

/** Painted boards, all on one sheet: the pub sign, the notice on the gate, two epitaphs. Each as [x, y, w, h] in shares of it */
const SHEET = { fox: [0, 0, 0.5, 1], notice: [0.5, 0, 0.5, 0.36], his: [0.5, 0.38, 0.25, 0.62], hers: [0.75, 0.38, 0.25, 0.62] };
function paintSheet() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#1c2b26'; g.fillRect(0, 0, 512, 512); g.strokeStyle = '#c9a24a'; g.lineWidth = 12; g.strokeRect(16, 16, 480, 480);
  // the fox, under the only dry spot for miles
  g.fillStyle = '#7d2320'; g.beginPath(); g.moveTo(96, 210); g.quadraticCurveTo(256, 20, 416, 210); g.quadraticCurveTo(376, 180, 336, 210); g.quadraticCurveTo(296, 180, 256, 210); g.quadraticCurveTo(216, 180, 176, 210); g.quadraticCurveTo(136, 180, 96, 210); g.fill();
  g.strokeStyle = '#d8cfae'; g.lineWidth = 7; g.beginPath(); g.moveTo(256, 190); g.lineTo(256, 330); g.stroke();
  g.fillStyle = '#c4641c'; g.beginPath(); g.moveTo(180, 214); g.lineTo(206, 268); g.lineTo(306, 268); g.lineTo(332, 214); g.lineTo(326, 300); g.lineTo(256, 366); g.lineTo(186, 300); g.closePath(); g.fill();
  g.fillStyle = '#e8dcc0'; g.beginPath(); g.moveTo(196, 306); g.lineTo(240, 312); g.lineTo(256, 366); g.closePath(); g.moveTo(316, 306); g.lineTo(272, 312); g.lineTo(256, 366); g.closePath(); g.fill();
  g.fillStyle = '#0c0c0c'; for (const x of [226, 286]) { g.beginPath(); g.ellipse(x, 292, 8, 5, 0, 0, 7); g.fill(); } g.beginPath(); g.arc(256, 362, 8, 0, 7); g.fill();
  paintText(g, 'THE DRY FOX', 256, 438, 54, { colour: '#e2c878', weight: 0.17, fit: 430, dry: 0.1 });
  g.fillStyle = '#d9d4c4'; g.fillRect(512, 0, 512, 184); g.strokeStyle = '#23201c'; g.lineWidth = 8; g.strokeRect(524, 12, 488, 160); paintText(g, 'NO THROUGH', 768, 60, 52, { colour: '#23201c', weight: 0.2, fit: 440 }); paintText(g, 'ROAD', 768, 126, 52, { colour: '#23201c', weight: 0.2, fit: 440 });
  [['THE DRIVER', 'IT WAS', 'LEFT'], ['THE NAVIGATOR', 'THE OTHER', 'LEFT']].forEach((t, k) => { const x = 512 + k * 256; g.fillStyle = '#8d8a80'; g.fillRect(x, 194, 256, 318); paintText(g, 'HERE LIES', x + 128, 236, 24, { colour: '#1e1d1a', weight: 0.15, fit: 200 }); t.forEach((s, i) => paintText(g, s, x + 128, 290 + i * 62, i ? 40 : 28, { colour: '#1e1d1a', weight: 0.16, fit: 214 })); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** @param {import('../../../types').RenderCtx} ctx @param {{ stuff: any }} maps @param {any} rig */
export function createThings(ctx, maps, rig) {
  const { scene, stage, quality } = ctx, { trees, survey } = stage, group = new THREE.Group(); group.name = 'things';
  const material = builtMaterial(scene, maps.stuff), sheet = paintSheet(), rng = new Rng(1913), meshes = [];
  const boards = nightMaterial(scene, { side: THREE.DoubleSide, uniforms: { uMap: { value: sheet } }, vertexHead: 'varying vec3 vN; varying vec2 vUv;', vertex: 'worldPos = (modelMatrix * vec4(position, 1.0)).xyz; worldNormal = normalize(mat3(modelMatrix) * normal); vN = worldNormal; vUv = uv;', fragmentHead: 'uniform sampler2D uMap; varying vec3 vN; varying vec2 vUv;', fragment: 'vec3 n = normalize(vN), view = normalize(vWorld - uEye); if (dot(n, view) > 0.0) n = -n; vec3 c = texture2D(uMap, vUv).rgb; gl_FragColor = vec4(night(vWorld, n, c, 0.0, 2.0) * 0.7 + glint(vWorld, n, view, 30.0) * 0.03, 1.0);' });
  const plate = (name, w, h) => { const [x, y, a, b] = SHEET[name], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, x + a * uv.getX(i), 1 - y - b * (1 - uv.getY(i))); const m = new THREE.Mesh(g, boards); m.name = name; m.receiveShadow = true; m.renderOrder = 5; group.add(m); meshes.push(m); return m; };
  const add = (kit, name) => { const m = stand(group, kit, material, name); meshes.push(m); return m; };
  const local = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  /** a point in the frame of a prop, in the world */
  const spot = (p, x, y, z) => local.set(x, y, z).applyAxisAngle(Y, p.yaw).add(new THREE.Vector3(p.x, p.y, p.z)).clone();
  const lamp = (p, x, y, z, colour, o) => { const q = spot(p, x, y, z); rig.lamp(q.x, q.y, q.z, colour, o); return q; };
  /** round spots of light in the wet air: x, y, z, size */
  const halos = []; const halo = (q, size, c = [1, 0.62, 0.26]) => halos.push([q.x, q.y, q.z, size, ...c]);

  /** a lantern hanging from (or standing on) y = 0 */
  const lantern = (k, y) => k.at(0, y, 0, () => { k.block(0.17, 0.03, 0.17, OF.iron, IRON); k.at(0, 0.03, 0, () => { for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.rod([x * 0.07, 0, z * 0.07], [x * 0.085, 0.24, z * 0.085], 0.008, IRON, OF.iron, 4); k.block(0.115, 0.2, 0.115, OF.glow, [4.2, 2.1, 0.62]); }); k.at(0, 0.27, 0, () => k.spun([[0, 0.15], [0.09, 0.05], [0.12, 0.02]], 4, OF.iron, IRON)); });

  let sign = null, signAt = null;
  for (const p of stage.props) {
    const kit = new Mason(), here = (fn) => kit.at(p.x, p.y, p.z, fn, { yaw: p.yaw });
    if (p.kind === 'pub') {
      const { w, d } = PUB, eaves = 2.55, ridge = 5.6;
      /** windows and the door, from the left end of the wall as you look at it: x, y, width, height */
      const holes = [[1.0, 0.85, 1.25, 1.05], [2.95, 0.85, 1.25, 1.05], [7.6, 0.85, 1.35, 1.05]], door = [5.35, 0, 1.0, 2.05];
      const inside = (list, m = 0.02) => (a, b, y0, y1) => list.some(([x, y, l, h]) => b > x + m && a < x + l - m && y1 > y + m && y0 < y + h - m);
      here(() => {
        // front: toward the road, that is -X
        kit.at(-d / 2, -0.3, -w / 2, () => {
          kit.at(0, 0.3, 0, () => {
            kit.face(rng, w, eaves, { course: 0.27, long: [0.25, 0.62], open: inside([...holes, door]) });
            kit.quad([0, -0.3, -0.03], [w, -0.3, -0.03], [w, eaves, -0.03], [0, eaves, -0.03], [1, 1, 1, 1], tint(0x3a352c, 0.4));
            for (const [x, y, l, h] of holes) {
              kit.quad([x, y, 0.0], [x + l, y, 0.0], [x + l, y + h, 0.0], [x, y + h, 0.0], [5, 5, 5, 5], WARM_GLASS, [0.75, 0.75, 1.1, 1.1]);
              for (const t of [0.0, 0.5, 1.0]) kit.at(x + l * t, y, 0.03, () => kit.block(0.06, h, 0.05, OF.wood, tint(0xb8b09a, 0.5)));
              for (const t of [0.0, 0.36, 1.0]) kit.at(x + l / 2, y + h * t - 0.025, 0.03, () => kit.block(l, 0.05, 0.05, OF.wood, tint(0xb8b09a, 0.5)));
              kit.at(x + l / 2, y - 0.12, 0.09, () => kit.block(l + 0.3, 0.1, 0.24, OF.stone, tint(0x9a917c, 0.7))); kit.at(x + l / 2, y + h, 0.04, () => kit.block(l + 0.36, 0.2, 0.14, OF.stone, tint(0x8d8778, 0.7)));
              // curtains, not quite drawn
              for (const s of [0, 1]) kit.quad([x + (s ? l - 0.22 : 0), y, 0.012], [x + (s ? l : 0.22), y, 0.012], [x + (s ? l : 0.3), y + h, 0.012], [x + (s ? l - 0.3 : 0), y + h, 0.012], [5, 5, 5, 5], [0.62, 0.10, 0.035]);
            }
            const [dx, , dw, dh] = door; kit.at(dx + dw / 2, 0, 0.0, () => { kit.block(dw, dh, 0.06, OF.wood, tint(0x5c1f18, 0.8)); kit.quad([-0.22, 1.35, 0.035], [0.22, 1.35, 0.035], [0.22, 1.8, 0.035], [-0.22, 1.8, 0.035], [5, 5, 5, 5], WARM_GLASS); for (const s of [-1, 1]) kit.at(s * (dw / 2 + 0.06), 0, 0.05, () => kit.block(0.14, dh, 0.16, OF.wood, OAK)); kit.at(0, dh, 0.05, () => kit.block(dw + 0.4, 0.2, 0.2, OF.wood, OAK)); kit.at(0, -0.02, 0.4, () => kit.block(1.3, 0.14, 0.7, OF.stone, tint(0x9a917c, 0.7))); });
            kit.at(dx + dw + 0.5, 1.75, 0.26, () => { kit.rod([0, 0.42, -0.28], [0, 0.42, 0], 0.015, IRON); lantern(kit, 0); });
            // barrels, and a bench nobody sits on tonight
            for (const [x, z] of [[4.55, 0.5], [0.4, 0.45]]) kit.at(x, 0, z, () => { kit.spun([[0, 0.24], [0.2, 0.30], [0.45, 0.32], [0.7, 0.30], [0.9, 0.24]], 10, OF.wood, OAK); for (const y of [0.17, 0.70]) kit.spun([[y, 0.298], [y + 0.05, 0.306]], 10, OF.iron, IRON); });
            kit.at(8.9, 0, 0.5, () => { kit.at(0, 0.42, 0, () => kit.block(1.5, 0.05, 0.34, OF.wood, OAK)); for (const s of [-0.6, 0.6]) kit.at(s, 0, 0, () => kit.block(0.08, 0.42, 0.3, OF.wood, OAK)); });
          });
        }, { yaw: -Math.PI / 2 });
        // the two ends, up to the ridge
        for (const e of [-1, 1]) kit.at(e < 0 ? d / 2 : -d / 2, 0, (e * w) / 2, () => {
          const slope = (x) => eaves + (ridge - eaves) * (1 - Math.abs(x - d / 2) / (d / 2)), top = [d / 2 - 0.4, 2.5, 0.8, 0.95];
          kit.face(rng, d, ridge, { course: 0.27, long: [0.25, 0.62], open: (a, b, y0, y1) => (y0 + y1) / 2 > slope((a + b) / 2) - 0.02 || inside([top])(a, b, y0, y1) });
          kit.quad([0, -0.3, -0.03], [d, -0.3, -0.03], [d, eaves, -0.03], [0, eaves, -0.03], [1, 1, 1, 1], tint(0x3a352c, 0.4)); kit.quad([0, eaves, -0.03], [d, eaves, -0.03], [d / 2, ridge, -0.03], [d / 2, ridge, -0.03], [1, 1, 1, 1], tint(0x3a352c, 0.4));
          kit.quad([top[0], top[1], 0.0], [top[0] + top[2], top[1], 0.0], [top[0] + top[2], top[1] + top[3], 0.0], [top[0], top[1] + top[3], 0.0], [5, 5, 5, 5], e < 0 ? [0.02, 0.02, 0.02] : WARM_GLASS); for (const t of [0, 0.5, 1]) kit.at(top[0] + top[2] * t, top[1], 0.03, () => kit.block(0.05, top[3], 0.05, OF.wood, tint(0xb8b09a, 0.5)));
        }, { yaw: e < 0 ? Math.PI : 0 });
        // slates, a sagging ridge, two chimneys
        for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const z0 = -w / 2 - 0.25 + (i * (w + 0.5)) / 8, z1 = z0 + (w + 0.5) / 8, sag = (z) => ridge + 0.12 - 0.16 * Math.cos((z / w) * Math.PI), a = [s * (d / 2 + 0.32), eaves - 0.12, z0], b = [s * (d / 2 + 0.32), eaves - 0.12, z1]; const q = [a, b, [0, sag(z1), z1], [0, sag(z0), z0]]; if (s > 0) q.reverse(); kit.quad(q[0], q[1], q[2], q[3], [3, 3, 3, 3], SLATE); }
        for (const z of [-w / 2 + 0.5, w / 2 - 0.5]) kit.at(0, ridge - 0.5, z, () => { kit.block(0.85, 1.6, 0.6, OF.stone, tint(0x7b776c, 0.62)); for (const x of [-0.2, 0.2]) kit.at(x, 1.6, 0, () => kit.spun([[0, 0.12], [0.35, 0.09], [0.37, 0.11]], 8, OF.stone, tint(0x9a5a3a, 0.6))); });
      });
      add(kit, 'pub');
      const f = -d / 2 - 0.9;
      lamp(p, f, 1.3, -2.9, [7, 3.6, 1.15], { reach: 2.6 }); lamp(p, f, 1.3, 3.2, [6, 3.1, 1.0], { reach: 2.4 }); const q = lamp(p, -d / 2 - 0.55, 1.9, 1.85, [6, 3.0, 0.9], { reach: 2.0, flicker: 0.15 }); halo(q, 0.9);
      for (const z of [-3.35, -1.4, 3.3]) halo(spot(p, -d / 2 - 0.15, 1.4, z), 1.5, [0.42, 0.22, 0.07]);
    } else if (p.kind === 'pubsign') {
      here(() => { kit.at(0, -0.4, 0, () => kit.block(0.15, 3.9, 0.15, OF.wood, OAK)); kit.rod([0, 3.25, 0], [-1.15, 3.25, 0], 0.03, IRON); kit.rod([0, 2.7, 0], [-0.55, 3.24, 0], 0.018, IRON); kit.at(-0.62, 3.30, 0, () => kit.block(0.6, 0.06, 0.26, OF.iron, IRON)); });
      add(kit, 'sign post'); sign = plate('fox', 0.95, 0.95); signAt = p;
      lamp(p, -0.62, 3.0, 0.75, [5.0, 2.9, 1.1], { reach: 1.7 }); halo(spot(p, -0.62, 3.24, 0.1), 0.8);
    } else if (p.kind === 'gate') {
      const half = YARD.gate, tall = 1.75;
      here(() => {
        for (const s of [-1, 1]) kit.at(0.24, -0.3, s * (half + 0.29), () => {   // pillars
          for (const [yaw, x, z] of [[0, 0, 0.28], [Math.PI, 0, -0.28], [Math.PI / 2, 0.28, 0], [-Math.PI / 2, -0.28, 0]]) kit.at(x, 0, z, () => kit.at(-0.28, 0, 0, () => kit.face(rng, 0.56, 2.25, { course: 0.17, long: [0.13, 0.34], deep: 0.025 })), { yaw });
          kit.at(0, 2.25, 0, () => { kit.block(0.76, 0.13, 0.76, OF.stone, tint(0x9a917c, 0.7)); lantern(kit, 0.13); });
        });
        // two leaves of iron, shut
        for (const s of [-1, 1]) {
          const n = 10; for (let i = 0; i <= n; i++) { const z = s * (0.04 + ((half - 0.06) * i) / n), y = tall + 0.42 * Math.cos((z / half) * Math.PI * 0.5); kit.rod([0.24, 0.10, z], [0.24, y, z], i === 0 || i === n ? 0.022 : 0.012, IRON); kit.at(0.24, y, z, () => kit.spun([[0, 0.012], [0.03, 0.034], [0.14, 0.002]], 4, OF.iron, IRON)); }
          for (const y of [0.18, 0.95, 1.55]) kit.rod([0.24, y, s * 0.04], [0.24, y, s * (half - 0.02)], 0.018, IRON);
          for (let k = 0; k < 3; k++) { const c = s * (0.32 + 0.42 * k), r = 0.17; let a = null; for (let t = 0; t <= 12; t++) { const g = (t / 12) * 6.28, b = [0.24, 1.25 + Math.sin(g) * r, c + Math.cos(g) * r]; if (a) kit.rod(a, b, 0.010, IRON, OF.iron, 4); a = b; } }
        }
        // an arch over it, with a cross on top
        let a = null; for (let t = 0; t <= 14; t++) { const g = (t / 14) * Math.PI, b = [0.24, 2.05 + Math.sin(g) * 0.95, Math.cos(g) * (half + 0.2)]; if (a) { kit.rod(a, b, 0.022, IRON); kit.rod([a[0], a[1] + 0.16, a[2]], [b[0], b[1] + 0.16, b[2]], 0.014, IRON); } if (t % 2) kit.rod(b, [b[0], b[1] + 0.16, b[2]], 0.010, IRON); a = b; }
        kit.rod([0.24, 3.1, 0], [0.24, 3.75, 0], 0.024, IRON); kit.rod([0.24, 3.5, -0.2], [0.24, 3.5, 0.2], 0.022, IRON);
      });
      add(kit, 'gate');
      for (const s of [-1, 1]) { lamp(p, 0.1, 2.35, s * (half + 0.29), [6, 2.8, 0.85], { reach: 2.4, flicker: 0.45 }); halo(spot(p, 0.24, 2.27, s * (half + 0.29)), 1.0); }
      const n = plate('notice', 0.8, 0.29), at = spot(p, 0.20, 0.72, -0.72); n.position.copy(at); n.rotation.y = p.yaw - Math.PI / 2;
    } else if (p.kind === 'chapel') {
      // one gable is left, with a window that has seen better centuries. The altar candle is somebody's idea of a joke
      const w = 6.4, h = 8.2;
      here(() => {
        const eye = (x, y) => { const u = Math.abs(x - w / 2) / 1.05; return y > 2.3 && y < 4.7 ? u < 1 : y >= 4.7 && (u + 0.95) ** 2 + ((y - 4.7) / 1.05) ** 2 < 3.8; };
        const gone = (a, b, y0, y1) => { const x = (a + b) / 2, y = (y0 + y1) / 2; return y > 4.6 + 3.6 * (1 - Math.abs(x - w / 2) / (w / 2)) - 0.9 * hash2(Math.floor(x * 1.2), 3, 5) || eye(x, y) || (y < 2 && Math.abs(x - w / 2) < 0.55); };
        for (const [z, yaw] of [[w / 2, -Math.PI / 2], [-w / 2, Math.PI / 2]]) kit.at(yaw < 0 ? 0 : 0.5, 0, z * (yaw < 0 ? -1 : -1) * 1, () => kit.face(rng, w, h, { course: 0.3, long: [0.28, 0.7], deep: 0.07, open: gone }), { yaw });
        // what is left of the side walls
        for (const s of [-1, 1]) for (const f of [0, Math.PI]) kit.at(f ? 4.2 : 0, 0, s * (w / 2) + (f ? -0.22 : 0.22), () => kit.face(rng, 4.2, 3.4, { course: 0.3, long: [0.28, 0.7], deep: 0.07, open: (a, b, y0) => { const x = (a + b) / 2, r = f ? 4.2 - x : x; return y0 > 3.3 - r * 0.72 - 0.7 * hash2(Math.floor(r * 1.5), s, 8); } }), { yaw: f });
        // tracery: two lancets and a circle, half broken
        for (const z of [0]) kit.rod([0.25, 2.3, z], [0.25, 4.9, z], 0.07, tint(0x9a917c, 0.6), OF.stone, 6);
        let a = null; for (let t = 0; t <= 9; t++) { const g = (t / 12) * 6.28, b = [0.25, 5.35 + Math.sin(g) * 0.45, Math.cos(g) * 0.45]; if (a) kit.rod(a, b, 0.06, tint(0x9a917c, 0.6), OF.stone, 5); a = b; }
        kit.at(2.6, 0, 0, () => { kit.block(0.7, 1.0, 1.5, OF.stone, tint(0x9a917c, 0.6)); for (const z of [-0.45, 0.1, 0.5]) kit.at(0, 1.0, z, () => { kit.spun([[0, 0.035], [0.16, 0.03]], 6, OF.plain, tint(0xcfc4a4)); kit.at(0, 0.16, 0, () => kit.spun([[0, 0.012], [0.03, 0.018], [0.08, 0.002]], 5, OF.glow, [7, 3.6, 0.9])); }); });
      });
      add(kit, 'chapel'); lamp(p, 2.2, 1.6, 0, [7, 3.2, 0.9], { reach: 2.6, flicker: 0.6 }); halo(spot(p, 2.3, 1.2, 0), 1.6, [0.5, 0.25, 0.08]);
    } else if (p.kind === 'start' || p.kind === 'finish') {
      const half = (p.len || 7) / 2, top = (p.kind === 'start' ? 3.25 : 3.45) + 0.22;
      here(() => { let a = null; const n = 22; for (let i = 0; i <= n; i++) { const x = -half + (2 * half * i) / n, b = [x, top - 0.10 * Math.sin(((i % 5.5) / 5.5) * Math.PI), 0.2]; if (a) kit.rod(a, b, 0.006, IRON, OF.iron, 3); kit.at(b[0], b[1] - 0.09, b[2], () => kit.spun([[0, 0.006], [0.03, 0.034], [0.06, 0.032], [0.09, 0.012]], 6, OF.glow, i % 4 === 2 ? [2.6, 0.30, 0.09] : BULB)); if (i % 2) halo(spot(p, b[0], b[1] - 0.05, b[2]), 0.42, i % 4 === 2 ? [0.8, 0.16, 0.06] : [0.75, 0.45, 0.17]); a = b; }
        for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { kit.at(s * (half + 0.12), 0.6 + k * 0.55, 0.12, () => kit.spun([[0, 0.006], [0.03, 0.034], [0.06, 0.032], [0.09, 0.012]], 6, OF.glow, k % 2 ? [2.6, 0.30, 0.09] : BULB)); if (k % 2 === 0) halo(spot(p, s * (half + 0.12), 0.65 + k * 0.55, 0.14), 0.4, [0.75, 0.45, 0.17]); } });
      add(kit, 'bulbs'); for (const s of [-1, 1]) lamp(p, s * half * 0.55, top - 0.5, 0.7, [2.6, 1.45, 0.5], { reach: 2.4 });
    } else if (p.kind === 'marshal' || p.kind === 'spectator') {
      const marshal = p.kind === 'marshal', r = hash2(p.seed, 5, 1), brolly = marshal ? r < 0.5 : r < 0.62; if (!brolly && !marshal) continue;
      here(() => {
        if (brolly) {   // the hand is somewhere under it, that is enough at night
          const c = tint([0x8c1d1a, 0x16181c, 0x1f3350, 0xb8860f, 0x20402c, 0x6a2350][Math.floor(hash2(p.seed, 9, 2) * 6)]), x = 0.16, z = -0.10, lean = (hash2(p.seed, 3, 7) - 0.5) * 0.3;
          kit.at(x, 1.12, z, () => { kit.rod([0, 0, 0], [0, 1.08, 0], 0.011, IRON); kit.at(0, 0.80, 0, () => { const rings = [[0, 0.60], [0.12, 0.47], [0.21, 0.28], [0.255, 0.10], [0.27, 0.01]]; for (let k = 0; k < 8; k++) { const a0 = (k / 8) * 6.283, a1 = ((k + 1) / 8) * 6.283, tone = k % 2 ? 1 : 0.72; for (let i = 0; i + 1 < rings.length; i++) { const [y0, r0] = rings[i], [y1, r1] = rings[i + 1], q = (a, rr, y) => [Math.cos(a) * rr, y, -Math.sin(a) * rr]; kit.quad(q(a0, r0, y0), q(a1, r0, y0), q(a1, r1, y1), q(a0, r1, y1), [0, 0, 0, 0], c.map((v) => v * tone)); } } }); }, { roll: lean, pitch: lean * 0.6 });
        }
        if (marshal) { kit.at(-0.23, 1.02, -0.36, () => { kit.rod([0, 0, 0.12], [0, 0, -0.06], 0.022, IRON); kit.at(0, 0, -0.065, () => kit.spun([[-0.02, 0.012], [0, 0.03], [0.02, 0.012]], 6, OF.glow, [9, 8, 6])); }); }
      });
      add(kit, 'under an umbrella');
      if (marshal) { lamp(p, -0.23, 0.95, -0.95, [4.2, 3.7, 2.7], { reach: 1.5 }); halo(spot(p, -0.23, 1.02, -0.46), 0.75, [0.8, 0.72, 0.52]); }
    }
  }
  if (sign) { sign.position.copy(spot(signAt, -0.62, 2.68, 0)); sign.rotation.y = signAt.yaw; }

  // the stones over the dead: slabs with round heads, crosses, some that gave up long ago
  { const kit = new Mason(), { yard } = survey, sized = []; let near = [];
    for (let i = 0; i < trees.n; i++) if (trees.kind[i] === KIND.grave) sized.push(i);
    near = [...sized].sort((a, b) => Math.hypot(trees.x[a] - yard.x, trees.z[a] - yard.z) - Math.hypot(trees.x[b] - yard.x, trees.z[b] - yard.z)).slice(0, 2);
    for (const i of sized) {
      const h = trees.h[i], kind = hash2(i, 1, 4), c = [0x8b897f, 0x76766f, 0x9b9584, 0x6a6c68].map((v) => tint(v, 0.75))[i % 4], first = near.indexOf(i), w = first >= 0 ? 0.66 : 0.42 + 0.26 * hash2(i, 2, 4), t = 0.12, lean = first >= 0 ? 0.04 : (hash2(i, 3, 4) - 0.5) * 0.42, tip = first >= 0 ? -0.05 : (hash2(i, 4, 4) - 0.5) * 0.34, tall = first >= 0 ? 1.05 : h;
      kit.at(trees.x[i], trees.y[i] - 0.12, trees.z[i], () => {
        if (kind < 0.2 && first < 0) { kit.block(0.16, tall + 0.3, 0.13, OF.stone, c); kit.at(0, tall * 0.68, 0, () => kit.block(0.62, 0.15, 0.13, OF.stone, c)); kit.block(0.5, 0.2, 0.36, OF.stone, c); }
        else { const n = 7, pts = [[-w / 2, 0], [w / 2, 0], [w / 2, tall - w * 0.4]]; for (let k = 1; k < n; k++) { const a = (k / n) * Math.PI, sharp = kind > 0.72 ? 0.62 : 0.4; pts.push([Math.cos(a) * w / 2, tall - w * 0.4 + Math.sin(a) ** (kind > 0.72 ? 1.4 : 0.8) * w * sharp]); } pts.push([-w / 2, tall - w * 0.4]);
          for (const z of [t / 2, -t / 2]) for (let k = 1; k + 1 < pts.length; k++) { const q = [pts[0], pts[k], pts[k + 1]].map(([x, y]) => [x, y, z]); if (z < 0) q.reverse(); kit.quad(q[0], q[1], q[2], q[2], [1, 1, 1, 1], c); }
          for (let k = 1; k < pts.length; k++) { const a = pts[k], b = pts[(k + 1) % pts.length]; kit.quad([a[0], a[1], t / 2], [a[0], a[1], -t / 2], [b[0], b[1], -t / 2], [b[0], b[1], t / 2], [1, 1, 1, 1], c); }
          kit.at(0, -0.02, 0, () => kit.block(w + 0.2, 0.16, 0.34, OF.stone, c)); }
      }, { yaw: trees.rot[i] + Math.PI, roll: lean, pitch: tip });
      if (first >= 0) { const m = plate(first ? 'hers' : 'his', 0.52, 0.62), yaw = trees.rot[i] + Math.PI; m.rotation.set(tip, yaw, lean, 'YXZ'); m.position.set(0, 0.60, t / 2 + 0.012).applyEuler(m.rotation).add(new THREE.Vector3(trees.x[i], trees.y[i] - 0.12, trees.z[i])); }
    }
    if (!kit.empty) add(kit, 'graves');
  }

  // every lamp has a soft round light about it, because the air is half water
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(Float32Array.from(halos.flatMap((q) => q.slice(0, 4))), 4)); g.setAttribute('aColor', new THREE.InstancedBufferAttribute(Float32Array.from(halos.flatMap((q) => q.slice(4))), 3)); g.instanceCount = halos.length;
  const glow = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec4 aAt; attribute vec3 aColor; varying vec2 vQ; varying vec3 vC; void main() { vQ = position.xy; vec4 mv = viewMatrix * vec4(aAt.xyz, 1.0); float d = -mv.z; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (d < 0.6 || d > 130.0) return; vC = aColor * smoothstep(130.0, 70.0, d) * smoothstep(0.6, 3.0, d); mv.xyz *= 1.0 - 0.25 / d; mv.xy += position.xy * aAt.w * (0.7 + d * 0.012); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main() { float r = length(vQ); if (r > 1.0) discard; float a = pow(1.0 - r, 2.4) * 0.34 + pow(max(0.0, 1.0 - r * 5.0), 2.0) * 0.6; gl_FragColor = vec4(vC * a, 1.0);\n#include <colorspace_fragment>\n}',
  });
  const halosMesh = new THREE.Mesh(g, glow); halosMesh.frustumCulled = false; halosMesh.renderOrder = 42; halosMesh.name = 'halos'; group.add(halosMesh);
  scene.add(group); const eye = new THREE.Vector3(), at = new THREE.Vector3(), near = quality.level === 'low' ? 70 : 120;
  return {
    group,
    update(dt, run, view, camera) {
      if (sign) sign.rotation.set(0.10 * Math.sin((view?.time ?? 0) * 1.7) + 0.04 * Math.sin((view?.time ?? 0) * 3.9), signAt.yaw, 0, 'YXZ');
      if (!camera) return; eye.setFromMatrixPosition(camera.matrixWorld);
      for (const m of meshes) { const b = m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere); m.visible = at.copy(b.center).add(m.position).distanceTo(eye) - b.radius < (m.material === boards ? 45 : near); }
    },
    dispose() { scene.remove(group); for (const m of meshes) m.geometry.dispose(); g.dispose(); for (const m of [material, boards, glow]) m.dispose(); sheet.dispose(); },
  };
}
