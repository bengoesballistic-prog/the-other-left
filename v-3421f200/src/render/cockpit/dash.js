// The dashboard: flocked top pad, instrument binnacle, a home-made alloy switch panel with the wiper knob and the
// radio, and the passenger's side with its lidless glovebox.
import * as THREE from '../../../vendor/three.module.js';
import { CABIN } from '../../core/layout.js';
import { S } from './palette.js';
import { box, tube, lathe, sheet, plate, rrect, hole, round, screw, torus, ball, place, shade } from './kit.js';
import { stick } from './atlas.js';
import { dymo, dymoLength, write } from './lettering.js';
import { drawCluster, drawRadioFace, drawKnobPlate, DIALS } from './prints.js';

const { PI } = Math;

/** Cross-section of the padded top, from the glass to under its lip: [z, y]. */
const PAD = [[-0.835, 0.862], [-0.8, 0.873], [-0.72, 0.88], [-0.6, 0.882], [-0.53, 0.88], [-0.496, 0.877], [-0.479, 0.869], [-0.468, 0.855], [-0.465, 0.842], [-0.471, 0.829], [-0.484, 0.821], [-0.506, 0.819]];
const PAD_LEN = (() => { const l = [0]; for (let i = 1; i < PAD.length; i++) l.push(l[i - 1] + Math.hypot(PAD[i][0] - PAD[i - 1][0], PAD[i][1] - PAD[i - 1][1])); return l; })();

/** Point on the pad: x across the car, t 0 at the glass .. 1 under the lip, `lift` above the surface. */
export function padPoint(x, t, lift = 0) {
  const d = t * PAD_LEN[PAD_LEN.length - 1]; let i = 1; while (i < PAD.length - 1 && PAD_LEN[i] < d) i++;
  const k = (d - PAD_LEN[i - 1]) / (PAD_LEN[i] - PAD_LEN[i - 1]), a = PAD[i - 1], b = PAD[i];
  let z = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k;
  const nz = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nz, ny), c = x / 0.66;
  z += (nz / l) * lift; y += (ny / l) * lift;
  z += c * c * 0.07 * (1 - t);                                                     // front edge follows the curve of the glass
  y -= 0.012 * Math.max(0, Math.abs(x) - 0.5) / 0.2 + 0.0025 * Math.sin(x * 9 + 1) * (t < 0.7 ? 1 : 0.4);   // it has sagged a little
  return [x, y, z];
}

// --- binnacle -------------------------------------------------------------
const BX = CABIN.wheelCentre.x, B0 = 0.768, BW = 0.174;
const FACE = place(BX, 0.841, -0.514, -0.24);                                       // plane of the dials
/** Outer skin of the hood: a in 0..1 over the arch, q in 0..1 from the back to the lip, `off` inward. */
function hood(a, q, off = 0) {
  const ph = PI * (1 - a), c = Math.cos(ph), s = Math.sin(ph), top = 0.885 + 0.043 * Math.sin(Math.min(1, q * 1.25) * PI * 0.5) - 0.004 * q;
  const x = Math.sign(c) * Math.abs(c) ** 0.5 * (BW - off), y = B0 + s ** 0.5 * (top - B0 - off);
  return [BX + x, y, -0.66 + q * 0.222 + 0.012 * s * q];
}

/** @param {import('./build.js').Kit} k */
export function buildDash(k) {
  const { solid: b, print: p, glass, atlas, lamps, screens, rng } = k;
  const label = (text, x, y, z, { h = 0.0085, tape = '#1c1c1e', rz = 0, rx = 0, ry = 0, into = p } = {}) => {
    const len = dymoLength(text, h), pic = atlas.add(len, h, (g, W, H) => dymo(g, text, W, H, tape, text.length), 1.3);
    into.at(place(x, y, z, rx, ry, rz), () => stick(into, pic, S.printTape));
    return len;
  };

  // ---- top pad ----
  sheet(b, 36, 18, (u, v) => padPoint(-0.725 + u * 1.45, v), (u, v) => (v > 0.72 ? S.vinyl : S.flock), { flip: true, hole: (u, v) => Math.abs(-0.725 + u * 1.45 - BX) < 0.158 && v > 0.6 });
  // demister slots along the glass
  for (const x of [-0.36, 0.36]) {
    const y = 0.8755;
    b.at(place(x, y, -0.785 + (x / 0.66) ** 2 * 0.05, 0.1), () => {
      box(b, 0.4, 0.008, 0.03, 0.003, S.vinyl, { cell: 1 });
      box(b, 0.38, 0.0086, 0.018, 0, S.hollow, { cell: 0.4 });
      for (let i = 0; i < 17; i++) b.at(place(-0.18 + i * 0.0225, 0.0036, 0, 0, 0.5), () => box(b, 0.0014, 0.0026, 0.021, 0, S.black, { cell: 1 }));
    });
  }
  // the split in the pad, held together with tape
  const strip = (x0, x1, t0, t1, s, skew = 0) => sheet(b, 4, 14, (u, v) => padPoint(x0 + (x1 - x0) * u + skew * v, t0 + (t1 - t0) * v, 0.0009), s, { flip: true });
  strip(0.243, 0.291, 0.5, 0.985, S.tapeSilver, 0.012);
  strip(-0.122, -0.072, 0.62, 0.94, S.tapeBlack, -0.006);

  // paint pen on the front edge of the pad, for a navigator under pressure
  const onPad = (pic, x0, x1, t0, t1) => {
    const n = p.n, nx = 5, ny = 4;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = x0 + ((x1 - x0) * i) / nx, t = t1 + ((t0 - t1) * j) / ny, a = padPoint(x, t, 0.0006), c = padPoint(x, t, 0.01); pic.uses.push([p, p.v(a[0], a[1], a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2], 0, 0, { ...S.print, dust: 0.16, wear: 0.4 }), i / nx, j / ny]); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = n + j * (nx + 1) + i; p.quad(k, k + 1, k + nx + 2, k + nx + 1); }
  };
  const pen = (text, w, h) => atlas.add(w, h, (g, W, H) => write(g, text, W / 2, H * 0.2, H * 0.58, { align: 0.5, color: 'rgba(233,226,205,.9)', messy: 0.9, weight: 0.17, seed: text.length }), 1);
  onPad(pen('<< LEFT', 0.095, 0.024), 0.135, 0.23, 0.862, 0.921); onPad(pen('NOT LEFT >>', 0.135, 0.024), 0.5, 0.635, 0.862, 0.921);

  // ---- fascia behind everything ----
  const faceZ = -0.489;
  sheet(b, 20, 10, (u, v) => { const x = -0.725 + u * 0.6, q = v; return q < 0.8 ? [x, 0.83 - (q / 0.8) * 0.245, faceZ] : [x, 0.585 - Math.sin(((q - 0.8) / 0.2) * PI / 2) * 0.026, faceZ - (1 - Math.cos(((q - 0.8) / 0.2) * PI / 2)) * 0.03]; }, S.trim, { flip: true, hole: (u, v) => Math.abs(-0.725 + u * 0.6 - BX) < 0.162 && v < 0.2 });
  sheet(b, 24, 4, (u, v) => [-0.725 + u * 1.45, 0.559 + v * 0.012, -0.519 - v * 0.33], S.vinyl, { flip: true });

  // ---- binnacle ----
  sheet(b, 30, 9, (u, v) => hood(u, v), S.flock, { flip: true });
  { // rolled lip and the inside
    const lip = [[0, 1], [0.0035, 1.018], [0.0085, 1.02], [0.012, 1.005], [0.0135, 0.93], [0.0145, 0.66]];
    sheet(b, 30, lip.length - 1, (u, v) => { const [o, q] = lip[Math.round(v * (lip.length - 1))]; return hood(u, q, o); }, (u, v) => (v < 0.7 ? S.vinyl : S.black), { flip: true });
  }
  b.at(place(BX, B0 - 0.004, -0.474), () => box(b, BW * 2 + 0.004, 0.022, 0.075, 0.006, S.vinyl, { cell: 1 }));
  // silver tape over the crack in the hood
  sheet(b, 10, 8, (u, v) => hood(0.63 + u * 0.115 + v * 0.02, 0.42 + v * 0.6, -0.0009), S.tapeSilver, { flip: true });
  b.at(FACE, () => {
    b.at(place(0, 0, -0.006), () => box(b, 0.33, 0.15, 0.006, 0.001, S.black, { skip: 'z' }));
    for (const d of DIALS) b.at(place(d.x, d.y, 0, PI / 2), () => {
      lathe(b, [[d.r + 0.0042, -0.004], [d.r + 0.0042, 0.0045], [d.r + 0.0028, 0.0068], [d.r + 0.0008, 0.0068], [d.r - 0.0006, 0.0048], [d.r - 0.0008, -0.002]], d.r > 0.03 ? S.darkSteel : S.black, { seg: d.r > 0.03 ? 30 : 18 });
    });
    for (const [x, y] of [[-0.149, 0.055], [0.149, 0.055], [-0.149, -0.056], [0.149, -0.056]]) b.at(place(x, y, -0.003), () => screw(b, 0.0034, S.darkSteel));
    box(b, 0.0135, 0.098, 0.004, 0.0015, S.black);
  });
  p.at(FACE, () => stick(p, atlas.add(0.322, 0.136, drawCluster, 1.12), S.printLit, { lift: -0.0024 }));
  glass.at(FACE, () => { for (const d of DIALS) sheet(glass, 10, 4, (u, v) => { const a = u * PI * 2, r = v * (d.r + 0.0012); return [d.x + Math.cos(a) * r, d.y + Math.sin(a) * r, 0.0082 - (v * v) * 0.0022 * (d.r / 0.052)]; }, { ...S.black, dust: 0.05 }, {}); });
  // warning lamps in a column between the big dials
  const icons = ['HAND', 'DOOR', 'OIL', 'BATT', 'TREE'];
  icons.forEach((name, i) => lamps.add(name, new THREE.Matrix4().multiplyMatrices(FACE, place(0, 0.037 - i * 0.0185, 0.0024)), 0.0105, 0.0135, name === 'TREE' ? 0xffb02e : i === 1 ? 0xff7a1e : 0xff3018));
  label('ENGINE: ON (MOSTLY)', BX - 0.055, B0 - 0.0035, -0.4358, { h: 0.0078 });
  label('SLOW DOWN', BX + 0.105, B0 - 0.0035, -0.4358, { h: 0.0078, tape: '#7d1d14', rz: 0.03 });

  // ---- switch panel, cut from sheet alloy by hand ----
  const PZ = -0.4705;                                                                 // back of the panel
  b.at(place(0.04, 0.692, -0.4905), () => box(b, 0.352, 0.246, 0.04, 0.008, S.trim, { cell: 1, skip: 'z' }));
  {
    const sh = rrect(0.332, 0.226, 0.009, 0.04, 0.6925);
    sh.holes.push(hole(0.186, 0.055, 0.003, CABIN.radio.x, CABIN.radio.y));
    b.at(place(0, 0, PZ), () => plate(b, sh, 0.0024, S.alloy, { curve: 6 }));
  }
  const face = PZ + 0.0024;
  for (const [x, y] of [[-0.117, 0.796], [0.197, 0.796], [-0.117, 0.589], [0.197, 0.589], [0.052, 0.797], [0.128, 0.589]]) b.at(place(x, y, face), () => screw(b, 0.0037, S.steel, { washer: 0.0056 }));
  // spare holes nobody ever filled
  for (const [x, y, r] of [[0.1875, 0.688, 0.0042], [0.1905, 0.672, 0.0026]]) b.at(place(x, y, face + 0.0001), () => lathe(b, [[r, 0], [0, 0.0001]], S.hollow, { seg: 12 }));

  // toggles
  const toggles = [['IGN', 1], ['PUMP', 1], ['FAN', 0], ['LAMPS', 1], ['???', 0]];
  toggles.forEach(([name, on], i) => {
    const x = -0.103 + i * 0.0335, y = 0.7135;
    b.at(place(x, y, face), () => {
      b.at(place(0, 0, 0, PI / 2), () => { lathe(b, [[0.0082, 0], [0.0082, 0.0022], [0.0072, 0.0032], [0.0052, 0.0032]], S.steel, { seg: 6, crease: 0.3 }); lathe(b, [[0.0052, 0.003], [0.0052, 0.0075], [0.0044, 0.0082], [0.003, 0.0076]], S.chrome, { seg: 14 }); });
      b.at(place(0, 0, 0.006, on ? -0.48 : 0.48), () => tube(b, [[0, 0, 0], [0, 0, 0.0135], [0, 0, 0.0225]], 0.003, S.chrome, { radial: 8, step: 0.012, radiusAt: (t) => 0.0021 + 0.0017 * Math.min(1, t * 1.15) ** 2 - (t > 0.93 ? 0.0011 : 0) }));
      if (i === 1) { // guarded switch: red flip cover, standing open
        b.at(place(0, 0.0125, 0.007, -1.15), () => box(b, 0.0165, 0.004, 0.028, 0.0016, S.red, {}));
        for (const q of [-1, 1]) b.at(place(q * 0.0088, 0.007, 0.004), () => box(b, 0.0012, 0.014, 0.011, 0.0005, S.red, {}));
      }
    });
    label(String(name), x, 0.6925, face + 0.0004, { h: 0.0072 });
  });
  // starter button, pilot lights, fuse holders
  b.at(place(-0.0985, 0.7655, face, PI / 2), () => { lathe(b, [[0.0148, 0], [0.0148, 0.003], [0.0132, 0.0048], [0.0112, 0.0048], [0.0106, 0.002]], S.chrome, { seg: 26 }); lathe(b, [[0.0102, 0], [0.0102, 0.0062], [0.0092, 0.0074], [0, 0.0066]], S.black, { seg: 22 }); });
  p.at(place(-0.0985, 0.7655, face + 0.0071), () => stick(p, atlas.add(0.015, 0.006, (g, W, H) => write(g, 'START', W / 2, H * 0.1, H * 0.74, { align: 0.5, color: '#d9d2bd', weight: 0.16, tracking: 0.3 }), 2), S.print));
  for (let i = 0; i < 3; i++) {
    const x = -0.0585 + i * 0.0225, y = 0.7655;
    b.at(place(x, y, face, PI / 2), () => lathe(b, [[0.0068, 0], [0.0068, 0.0026], [0.0056, 0.0036], [0.0048, 0.003]], S.chrome, { seg: 16 }));
    lamps.add(['PILOT1', 'PILOT2', 'PILOT3'][i], place(x, y, face + 0.0034), 0.0092, 0.0092, [0x59d24a, 0xffa21f, 0xff3a22][i], true);
  }
  for (let i = 0; i < 4; i++) b.at(place(0.017 + (i % 2) * 0.0195, 0.7745 - (i >> 1) * 0.0185, face, PI / 2), () => lathe(b, [[0.0062, 0], [0.0062, 0.005], [0.0054, 0.0064], [0.0022, 0.0064], [0.0018, 0.005], [0, 0.005]], i === 3 ? S.red : S.black, { seg: 14 }));
  label('RUNS ON HOPE', -0.047, 0.7875, face + 0.0004, { h: 0.0078, rz: -0.012 });

  // ---- wiper knob surround ---- (the knob itself turns, see knob())
  const K = CABIN.knob;
  {
    const sh = new THREE.Shape(); sh.absarc(0, 0, 0.0465, 0, PI * 2, false);
    b.at(place(K.x, K.y, face), () => plate(b, sh, 0.0026, S.black, { curve: 24, bevel: 0.0008 }));
    p.at(place(K.x, K.y, face + 0.0026), () => stick(p, atlas.add(0.092, 0.092, drawKnobPlate, 1.35), { ...S.print, glow: 0.62, dust: 0.05 }));
    // a ring of yellow tape somebody added so that you find it in a hurry
    b.at(place(K.x, K.y, face), () => torus(b, 0.0482, 0.0016, S.tapeYellow, { segU: 36, segV: 4, squash: 0.8 }));
  }
  label('WIPERS: HOLD. WILL NOT STAY.', K.x - 0.006, K.y - 0.0575, face + 0.0004, { h: 0.0088, tape: '#8d1f14', rz: 0.014 });

  // ---- radio ----
  const R = CABIN.radio, RZ = R.z - 0.004;
  b.at(place(R.x, R.y, RZ - 0.02), () => box(b, 0.184, 0.053, 0.04, 0.0022, S.black, { skip: 'z', cell: 1 }));
  p.at(place(R.x, R.y, RZ), () => stick(p, atlas.add(0.18, 0.05, drawRadioFace, 1.3), S.print, { lift: 0.0003 }));
  b.at(place(R.x, R.y, RZ), () => {
    // display bezel
    for (const [x, y, w, h] of [[0.012, 0.0208, 0.094, 0.0022], [0.012, -0.0004, 0.094, 0.0022], [-0.0345, 0.0102, 0.0022, 0.023], [0.0585, 0.0102, 0.0022, 0.023]]) b.at(place(x, y, 0.0005), () => box(b, w, h, 0.0022, 0.0006, S.black, { cell: 1 }));
    // volume and tuning knobs
    for (const x of [-0.0755, 0.0765]) b.at(place(x, 0.004, 0, PI / 2), () => { lathe(b, [[0.0118, 0], [0.0118, 0.0022], [0.0098, 0.003], [0.0092, 0.0125], [0.0082, 0.0138], [0, 0.0132]], (i) => (i < 2 ? S.chrome : S.black), { seg: 24, crease: 0.5 }); });
    // six station buttons, one missing its cap
    for (let i = 0; i < 6; i++) if (i !== 4) b.at(place(-0.0276 + i * 0.0158, -0.0078, 0.0016), () => box(b, 0.0138, 0.0062, 0.005, 0.0011, S.cream, { cell: 1 })); else b.at(place(-0.0276 + i * 0.0158, -0.0078, 0), () => box(b, 0.006, 0.0028, 0.0034, 0.0004, S.hollow, { cell: 1 }));
    // cassette door, with the end of a tape showing
    b.at(place(0.012, -0.0186, 0.0002), () => { box(b, 0.1, 0.0098, 0.0012, 0.0004, S.hollow, { cell: 1 }); b.at(place(0, 0.0052, 0.0012), () => box(b, 0.1, 0.0012, 0.0026, 0.0004, S.black, { cell: 1 })); b.at(place(0.002, -0.0004, 0.0014), () => box(b, 0.088, 0.0066, 0.0046, 0.0008, S.cream, { cell: 1 })); });
  });
  p.at(place(R.x + 0.014, R.y - 0.019, RZ + 0.004), () => stick(p, atlas.add(0.07, 0.0052, (g, W, H) => { g.fillStyle = '#e9d9a8'; g.fillRect(0, 0, W, H); write(g, 'FAST MIX 3 (DO NOT EJECT)', W / 2, H * 0.17, H * 0.6, { align: 0.5, color: '#23324f', messy: 0.8, weight: 0.12 }); }, 2.2), S.print));
  screens.radio(place(R.x + 0.012, R.y + 0.0102, RZ + 0.0009), 0.091, 0.0198);
  label('LOUD = FAST', -0.0725, 0.589, face + 0.0004, { h: 0.0074, rz: 0.01 });

  // sockets to the right of the radio: helmets, and the lead for the tablet
  for (const [x, y] of [[0.131, 0.645], [0.158, 0.645]]) b.at(place(x, y, face, PI / 2), () => lathe(b, [[0.0082, 0], [0.0082, 0.0024], [0.007, 0.0034], [0.0038, 0.0034], [0.0034, -0.004], [0, -0.004]], (i) => (i > 2 ? S.hollow : S.chrome), { seg: 18 }));
  b.at(place(0.1455, 0.6135, face, PI / 2), () => lathe(b, [[0.0138, 0], [0.0138, 0.0036], [0.0122, 0.0052], [0.0102, 0.0052], [0.0098, -0.006], [0, -0.006]], (i) => (i > 2 ? S.hollow : S.black), { seg: 22 }));
  label('HELMETS', 0.1455, 0.659, face + 0.0004, { h: 0.0068 });

  // ---- passenger side ----
  {
    const sh = new THREE.Shape(); const L = 0.2165, Rr = 0.725; sh.moveTo(L, 0.585); sh.lineTo(Rr, 0.585); sh.lineTo(Rr, 0.83); sh.lineTo(L, 0.83); sh.closePath();
    sh.holes.push(hole(0.292, 0.13, 0.016, 0.41, 0.676));
    b.at(place(0, 0, faceZ - 0.006), () => plate(b, sh, 0.006, S.trim, { curve: 6, bevel: 0.001 }));
    sheet(b, 12, 5, (u, v) => [0.2165 + u * 0.51, 0.585 - Math.sin(v * PI / 2) * 0.026, faceZ - (1 - Math.cos(v * PI / 2)) * 0.03], S.trim, { flip: true });
    // rolled edge round the glovebox hole
    const gl = 0.41 - 0.146, gr = 0.41 + 0.146, gb = 0.611, gt = 0.741, z = faceZ + 0.001;
    tube(b, [[gl, gb, z], [gr, gb, z], [gr, gt, z], [gl, gt, z]], 0.0042, S.vinyl, { bend: 0.018, closed: true, radial: 6, step: 0.4 });
    // the box behind it
    const x0 = gl, x1 = gr, zb = -0.7, dark = shade(S.card, 0.55);
    sheet(b, 6, 4, (u, v) => [x0 + u * (x1 - x0), gb + v * (gt - gb), zb], dark, {});
    sheet(b, 6, 4, (u, v) => [x0 + u * (x1 - x0), gb, faceZ + v * (zb - faceZ)], dark, { flip: false });
    sheet(b, 6, 4, (u, v) => [x0 + u * (x1 - x0), gt, faceZ + v * (zb - faceZ)], dark, { flip: true });
    sheet(b, 4, 4, (u, v) => [x0, gb + u * (gt - gb), faceZ + v * (zb - faceZ)], dark, { flip: true });
    sheet(b, 4, 4, (u, v) => [x1, gb + u * (gt - gb), faceZ + v * (zb - faceZ)], dark, { flip: false });
    // hinge stubs where the lid was
    for (const x of [0.32, 0.5]) b.at(place(x, gb - 0.002, faceZ + 0.003), () => { box(b, 0.022, 0.012, 0.003, 0.001, S.darkSteel); b.at(place(0.005, -0.001, 0.0015), () => screw(b, 0.0024, S.steel)); });
    // things that live in there: a roll of tape, a torch, maps, a spanner
    b.at(place(0.475, gb + 0.026, -0.545, 0.15, 0.5, PI / 2 - 0.1), () => { lathe(b, [[0.026, -0.024], [0.046, -0.024], [0.046, 0.024], [0.026, 0.024], [0.026, -0.024]], (i) => (i === 1 ? S.tapeSilver : S.card), { seg: 26 }); });
    b.at(place(0.352, gb + 0.021, -0.56, 0, 1.15, 0), () => { b.at(place(0, 0, 0, 0, 0, PI / 2), () => lathe(b, [[0, -0.07], [0.0145, -0.07], [0.0152, -0.066], [0.0152, 0.03], [0.021, 0.048], [0.021, 0.066], [0.0188, 0.066], [0.0175, 0.06], [0, 0.056]], (i) => (i < 3 ? S.tapeYellow : i < 6 ? S.black : S.chrome), { seg: 18 })); });
    b.at(place(0.36, gb + 0.05, -0.6, -0.28, 0.2, 0.06), () => { box(b, 0.15, 0.007, 0.13, 0.001, S.paper, { cell: 1 }); b.at(place(0.01, 0.0075, 0.006, 0, 0.13), () => box(b, 0.14, 0.006, 0.12, 0.001, shade(S.paper, 0.8), { cell: 1 })); b.at(place(-0.012, 0.0145, -0.004, 0.03, -0.09), () => box(b, 0.11, 0.004, 0.13, 0.001, S.tapeYellow, { cell: 1 })); });
  }
  label('GLOVE BOX (NO LID) (NO GLOVES)', 0.41, 0.5965, faceZ + 0.0005, { h: 0.0082, rz: -0.006 });
  // grab handle
  const HY = 0.7885;
  tube(b, [[0.293, HY, faceZ], [0.296, HY, -0.447], [0.544, HY, -0.447], [0.547, HY, faceZ]], 0.0098, S.rubber, { bend: 0.026, radial: 12, step: 0.03, radiusAt: (t) => 0.0098 + (t > 0.2 && t < 0.8 ? 0.0018 + 0.0007 * Math.sin(t * 150) : 0) });
  for (const x of [0.293, 0.547]) b.at(place(x, HY, faceZ), () => { b.at(place(0, 0, 0, PI / 2), () => lathe(b, [[0.0185, 0], [0.0185, 0.0025], [0.0165, 0.004], [0.0098, 0.004]], S.darkSteel, { seg: 20 })); });
  label('PANIC HANDLE', 0.42, 0.7515, faceZ + 0.0005, { h: 0.0095, tape: '#1d3566', rz: 0.008 });

  // air vents at both ends
  for (const x of [-0.632, 0.632]) b.at(place(x, 0.776, faceZ), () => {
    b.at(place(0, 0, 0, PI / 2), () => lathe(b, [[0.041, 0], [0.041, 0.006], [0.0375, 0.0105], [0.0335, 0.0105], [0.032, 0.004], [0.031, -0.012], [0, -0.02]], (i) => (i > 3 ? S.hollow : S.vinyl), { seg: 28 }));
    b.at(place(0, 0, -0.001, x > 0 ? 0.35 : -0.2, x > 0 ? -0.3 : 0.25, x > 0 ? 0.5 : -0.12), () => {
      b.at(place(0, 0, 0, PI / 2), () => lathe(b, [[0.0305, -0.003], [0.0305, 0.004], [0.028, 0.0062], [0.0262, 0.004], [0.026, -0.004]], S.black, { seg: 24 }));
      for (let i = -2; i <= 2; i++) if (!(x < 0 && i === 1)) b.at(place(0, i * 0.0098, 0, 0.5), () => box(b, Math.sqrt(0.0262 ** 2 - (i * 0.0098) ** 2) * 2, 0.0016, 0.009, 0.0006, S.black, { cell: 1 }));
      b.at(place(0, 0, 0.004), () => ball(b, 0.0045, S.black, { seg: 8, rings: 5 }));
    });
  });
  // driver's side: lamps switch and dimmer
  for (const [x, y, r] of [[-0.648, 0.703, 0.0125], [-0.612, 0.703, 0.0095]]) b.at(place(x, y, faceZ, PI / 2), () => lathe(b, [[r * 1.35, 0], [r * 1.35, 0.002], [r, 0.0035], [r * 0.92, 0.0165], [r * 0.8, 0.018], [0, 0.0175]], S.black, { seg: 20, crease: 0.5 }));
  label('LIGHTS', -0.648, 0.682, faceZ + 0.0005, { h: 0.007 }); label('DIM', -0.612, 0.682, faceZ + 0.0005, { h: 0.007 });
  label('< THIS WAY IS LEFT', -0.628, 0.727, faceZ + 0.0005, { h: 0.0088, tape: '#1c5a34', rz: 0.012 });

  // trip meter on the navigator's side
  b.at(place(0.638, 0.683, faceZ + 0.016), () => {
    box(b, 0.128, 0.07, 0.034, 0.004, S.darkSteel, { cell: 1 });
    b.at(place(0, 0.0095, 0.0168), () => box(b, 0.104, 0.034, 0.003, 0.001, S.black, { cell: 1 }));
    for (let i = 0; i < 3; i++) b.at(place(-0.036 + i * 0.036, -0.0205, 0.017, PI / 2), () => lathe(b, [[0.0078, 0], [0.0078, 0.0016], [0.006, 0.0024], [0.0056, 0.0062], [0, 0.0066]], i === 2 ? S.red : S.cream, { seg: 16 }));
    for (const [x, y] of [[-0.058, 0.029], [0.058, 0.029], [-0.058, -0.029], [0.058, -0.029]]) b.at(place(x, y, 0.017), () => screw(b, 0.0024, S.steel));
  });
  screens.trip(place(0.638, 0.6925, faceZ + 0.0351), 0.092, 0.024);
  label('METRES WE HAVE SURVIVED', 0.638, 0.6385, faceZ + 0.0005, { h: 0.0076 });

  // ---- loom hanging out from underneath ----
  const wires = [S.wireRed, S.wireBlue, S.wireYellow, S.black, S.wireGreen, S.black, S.wireRed];
  wires.forEach((s, i) => {
    const x = -0.07 + i * 0.022, sag = rng.range(0.03, 0.1), x1 = -0.05 + i * 0.012 + rng.range(-0.02, 0.02);
    tube(b, [[x, 0.585, -0.55], [x + rng.range(-0.01, 0.01), 0.55 - sag * 0.4, -0.49 + rng.range(-0.02, 0.02)], [x1, 0.5 - sag, -0.52], [x1 + rng.range(-0.02, 0.02), 0.44 - sag * 0.4, -0.64]], i === 3 ? 0.0052 : 0.0019, s, { radial: 5, bend: 0.06, step: 0.09, caps: false });
  });
  return { faceMatrix: FACE, panelZ: face };
}

/** The thing you grab. Local axis +Z, pointing out of the panel. */
export function buildKnob(b, p, atlas) {
  // skirt, fluted grip, dished cap
  b.at(place(0, 0, 0, PI / 2), () => lathe(b, [[0.0315, -0.0165], [0.0315, -0.0135], [0.029, -0.0115], [0.0262, -0.0112]], S.black, { seg: 28 }));
  const N = 14, grip = (u) => { const a = u * PI * 2; return 0.0262 - 0.0024 * Math.max(0, Math.cos(a * N)) ** 2; };
  sheet(b, N * 4, 5, (u, v) => { const a = u * PI * 2, z = [-0.0115, -0.004, 0.006, 0.0115, 0.0142, 0.0152][Math.round(v * 5)], r = grip(u) * [1, 0.985, 0.965, 0.95, 0.915, 0.84][Math.round(v * 5)]; return [Math.cos(a) * r, Math.sin(a) * r, z]; }, S.red, { closeU: true });
  b.at(place(0, 0, 0, PI / 2), () => lathe(b, [[0.0222, 0.0152], [0.0196, 0.0148], [0.012, 0.0136], [0, 0.0134]], S.red, { seg: 28, crease: 1 }));
  // the bar you actually twist
  b.at(place(0, 0, 0.0175), () => box(b, 0.0092, 0.0425, 0.0115, 0.0038, S.red, { seg: 2, cell: 0.02 }));
  p.at(place(0, 0.0118, 0.0233), () => stick(p, atlas.add(0.0034, 0.0165, (g, W, H) => { g.fillStyle = '#f7ecd0'; g.fillRect(0, 0, W, H); }, 1), { ...S.print, glow: 0.7 }));
}
