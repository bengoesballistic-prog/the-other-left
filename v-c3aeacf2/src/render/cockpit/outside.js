// What you can see of the car's nose from the seats: bonnet, wings, scuttle, wipers, aerial.
import * as THREE from '../../../vendor/three.module.js';
import { S } from './palette.js';
import { Batch, box, tube, lathe, sheet, ball, place, shade } from './kit.js';
import { stick } from './atlas.js';
import { PIVOTS, BLADE_FROM, GLASS_N, wiperPoint, glassPoint } from './wipers.js';
import { Rng } from '../../core/math.js';

const { PI, sin, cos, abs, max, min } = Math;
const smooth = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const LINE = [[-0.895, 0.888], [-0.97, 0.9], [-1.1, 0.905], [-1.3, 0.904], [-1.5, 0.894], [-1.66, 0.876], [-1.78, 0.848], [-1.86, 0.805], [-1.9, 0.745]];
/** Height of the bonnet. */
export function bonnetY(x, z) {
  let i = 1; while (i < LINE.length - 1 && LINE[i][0] > z) i++;
  const a = LINE[max(0, i - 2)], b = LINE[i - 1], c = LINE[i], d = LINE[min(LINE.length - 1, i + 1)], t = max(0, min(1, (z - b[0]) / (c[0] - b[0])));
  const y = 0.5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t * t + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t * t * t), q = abs(x) / 0.7;
  const bulge = 0.02 * smooth(0.27, 0.17, abs(x)) * smooth(-0.98, -1.12, z) * smooth(-1.84, -1.6, z);
  const dents = -0.006 * Math.exp(-(((x - 0.44) / 0.09) ** 2) - (((z + 1.34) / 0.12) ** 2)) - 0.0045 * Math.exp(-(((x + 0.33) / 0.07) ** 2) - (((z + 1.6) / 0.07) ** 2));
  return y - 0.034 * q * q + 0.007 * smooth(0.52, 0.56, abs(x)) * smooth(0.7, 0.6, abs(x)) + bulge + dents;
}

/** A spray of dried mud as a print. */
const spatter = (seed, n) => (/** @type {CanvasRenderingContext2D} */ g, W, H) => {
  const r = new Rng(seed);
  for (let i = 0; i < n; i++) {
    const t = r.next() ** 1.6, x = W * (0.08 + 0.84 * r.next()), y = H * (0.94 - t * 0.86), q = (1 - t) * W * 0.05 * (0.25 + r.next()) + 0.8, k = r.range(0.7, 1.15);
    g.fillStyle = `rgba(${(104 * k) | 0},${(82 * k) | 0},${(56 * k) | 0},${0.55 + 0.45 * r.next()})`; g.beginPath(); g.ellipse(x, y, q, q * r.range(1, 2.6), r.range(-0.3, 0.3), 0, 7); g.fill();
  }
};

/** @param {import('./build.js').Kit} k */
export function buildOutside(k) {
  const { body: b, print: p, atlas } = k;
  const X = 0.7;
  sheet(b, 32, 20, (u, v) => { const x = -X + u * 2 * X, z = -0.895 - v * 1.005; return [x, bonnetY(x, z), z - 0.03 * (x / X) ** 2 * smooth(0.5, 1, v) * -1]; }, S.body, { flip: false });
  // rolled edges with the dark gap beside them
  for (const s of [-1, 1]) {
    sheet(b, 2, 20, (u, v) => { const z = -0.895 - v * 0.97; return [s * (X + u * 0.001), bonnetY(X, z) - u * 0.02, z]; }, S.body, { flip: s < 0 });
    sheet(b, 1, 10, (u, v) => { const z = -0.88 - v * 0.98; return [s * (X + 0.0005 + u * 0.007), bonnetY(X, z) - 0.012, z]; }, S.hollow, { flip: s < 0 });
    // wing: flat top, shoulder, flank with its arch
    const shoulder = [[0.7055, 0.0], [0.72, 0.0035], [0.752, 0.001], [0.782, -0.012], [0.803, -0.036], [0.812, -0.075], [0.814, -0.2], [0.812, -0.36], [0.806, -0.56]];
    sheet(b, 8, 26, (u, v) => {
      const z = -0.612 - v * 1.27, q = shoulder[Math.round(u * 8)], crown = z > -0.895 ? 0.857 + 0.02 * smooth(-0.61, -0.86, z) : bonnetY(X, max(z, -1.8)) + 0.001, arch = 0.02 * Math.exp(-(((z + 1.24) / 0.3) ** 2)) * smooth(0.75, 0.8, q[0]);
      let y = crown + q[1]; const cut = 0.36 ** 2 - (z + 1.22) ** 2; if (cut > 0) y = max(y, 0.3 + Math.sqrt(cut));
      return [s * (q[0] + arch - 0.05 * smooth(-1.6, -1.88, z)), y, z];
    }, S.body, { flip: s < 0 });
    // side repeater
    b.at(place(s * 0.7925, 0.905 - 0.07, -1.0), () => {});
  }
  // stripe: one fat band and a pin line, off centre because it always was
  const band = (x0, x1, st) => sheet(b, 4, 26, (u, v) => { const x = x0 + (x1 - x0) * u, z = -0.9 - v * 0.985; return [x, bonnetY(x, z) + 0.0007, z]; }, st);
  band(0.045, 0.158, { ...S.body, color: [0.052, 0.028, 0.017], wear: 0.92 }); band(0.172, 0.186, { ...S.body, color: [0.5, 0.45, 0.34], wear: 0.92 });
  // washer jets, bonnet pins with lanyards
  for (const x of [-0.22, 0.22]) b.at(place(x, bonnetY(x, -1.0) + 0.001, -1.0), () => { box(b, 0.022, 0.012, 0.03, 0.005, S.black, { seg: 2 }); });
  for (const s of [-1, 1]) {
    const x = s * 0.49, z = -1.645, y = bonnetY(x, z);
    b.at(place(x, y, z, -0.1), () => {
      lathe(b, [[0.027, 0], [0.027, 0.002], [0.022, 0.0036], [0.008, 0.0036]], S.steel, { seg: 24 }); lathe(b, [[0.0062, 0], [0.0062, 0.036], [0.0045, 0.041], [0, 0.0415]], S.steel, { seg: 12 });
      tube(b, [[-0.022, 0.022, 0], [0.03, 0.022, 0.002], [0.043, 0.029, 0.002], [0.03, 0.037, 0.0], [0.002, 0.031, 0.007], [-0.012, 0.03, 0.008]], 0.0021, S.chrome, { radial: 6, bend: 0.012, step: 0.01 });
      tube(b, [[0.043, 0.029, 0.002], [0.07, 0.006, 0.02], [0.085, 0.001, 0.055], [0.06, 0.0015, 0.09]], 0.0015, S.wireRed, { radial: 5, bend: 0.04, step: 0.012 });
    });
  }
  // scuttle panel with its slots, below the glass
  sheet(b, 24, 4, (u, v) => { const x = -0.7 + u * 1.4, a = glassPoint(max(-0.655, min(0.655, x)), -0.035, 0.0), z1 = -0.905; return [x, (a[1] - 0.006) * (1 - v) + (bonnetY(x, z1) - 0.014) * v - 0.008 * sin(v * PI), a[2] * (1 - v) + z1 * v]; }, S.black, { flip: false });
  for (let i = 0; i < 22; i++) { const x = -0.32 + i * 0.03; if (abs(x + 0.02) < 0.02) continue; const a = glassPoint(x, -0.035); b.at(place(x, (a[1] + bonnetY(x, -0.905)) / 2 - 0.011, (a[2] - 0.905) / 2, 0.12), () => box(b, 0.019, 0.004, 0.032, 0.0015, S.hollow, { cell: 1 })); }
  // mud thrown over the nose and the wings
  const mud = [spatter(3, 90), spatter(8, 60), spatter(15, 120)].map((f, i) => atlas.add(0.34, 0.2, f, i === 2 ? 0.45 : 0.4));
  const lay = (pic, x, z, w, h, ry) => p.at(place(x, bonnetY(x, z) + 0.0012, z, -PI / 2, 0, ry), () => stick(p, pic, { ...S.printDirty, wear: 0 }, { w, h, nx: 6, ny: 5, lift: 0, bow: (a, c) => { const px = x + a * cos(ry) - c * sin(ry), pz = z - (a * sin(ry) + c * cos(ry)); return bonnetY(px, pz) - bonnetY(x, z) + 0.0012; } }));
  lay(mud[0], -0.42, -1.6, 0.5, 0.4, PI + 0.3); lay(mud[2], 0.4, -1.56, 0.54, 0.46, PI - 0.25); lay(mud[1], 0.02, -1.66, 0.6, 0.3, PI); lay(mud[1], -0.5, -1.18, 0.32, 0.26, PI + 0.9); lay(mud[0], 0.52, -1.12, 0.3, 0.24, PI - 1.0);

  // whip aerial with a tennis ball on it, on the navigator's wing
  const aerial = k.part('aerial', place(0.757, 0.872, -1.12, 0.12, 0, -0.03), (s) => {
    lathe(s, [[0.014, -0.004], [0.014, 0.004], [0.009, 0.012], [0.005, 0.03], [0.0035, 0.032]], S.black, { seg: 16 });
    tube(s, [[0, 0.02, 0], [0, 0.4, 0], [0, 0.78, 0]], 0.0016, S.black, { radial: 6, step: 0.07, radiusAt: (t) => 0.0021 - 0.0012 * t });
    s.at(place(0, 0.76, 0), () => ball(s, 0.021, shade(S.orange, 0.9, { fuzz: 0.8, rough: 1 }), { seg: 10, rings: 6 }));
  });
  return { aerial };
}

/** Both wiper arms in one mesh. Rebuilt on the glass whenever the angle changes, so the rubber always touches. */
export class WiperMesh {
  constructor(material) {
    const b = new Batch(); this.which = [];
    for (let i = 0; i < 2; i++) {
      const L = PIVOTS[i].r, mid = (BLADE_FROM + L) / 2, from = b.n;
      // here x = out along the arm, y = across, z = up off the glass
      const seg = (r0, r1, w0, w1, h0, h1, t, s, n = 4) => { for (const f of [1, -1]) sheet(b, n, 1, (u, v) => [r0 + (r1 - r0) * u, (v - 0.5) * (w0 + (w1 - w0) * u), h0 + (h1 - h0) * u + (f > 0 ? t : 0)], s, { flip: f < 0 }); for (const f of [1, -1]) sheet(b, n, 1, (u, v) => [r0 + (r1 - r0) * u, (f * (w0 + (w1 - w0) * u)) / 2, h0 + (h1 - h0) * u + v * t], s, { flip: f > 0 }); };
      seg(BLADE_FROM, L, 0.0032, 0.0032, 0.0002, 0.0002, 0.0085, S.rubber, 10);                                    // rubber
      seg(BLADE_FROM + 0.004, L - 0.004, 0.0072, 0.0072, 0.0082, 0.0082, 0.0026, S.black, 10);                      // spine
      for (const q of [-0.36, 0.36]) seg(mid + (q - 0.13) * (L - BLADE_FROM), mid + (q + 0.13) * (L - BLADE_FROM), 0.0062, 0.0062, 0.0128, 0.0128, 0.0032, S.darkSteel, 4);   // yokes
      seg(mid - 0.4 * (L - BLADE_FROM), mid, 0.0082, 0.0098, 0.0145, 0.0222, 0.0042, S.darkSteel, 5); seg(mid, mid + 0.4 * (L - BLADE_FROM), 0.0098, 0.0082, 0.0222, 0.0145, 0.0042, S.darkSteel, 5);
      seg(0.03, mid - 0.02, 0.0165, 0.0095, 0.0225, 0.0285, 0.0046, S.black, 8); seg(mid - 0.022, mid + 0.012, 0.0095, 0.0095, 0.0265, 0.0235, 0.0046, S.black, 2);          // arm
      seg(-0.012, 0.05, 0.022, 0.018, 0.018, 0.0215, 0.0085, S.black, 3);                                                                                                       // knuckle
      b.at(place(0, 0, 0, PI / 2), () => lathe(b, [[0.013, 0.0], [0.013, 0.027], [0.0105, 0.031], [0, 0.0315]], S.darkSteel, { seg: 14 }));
      if (i === 0) seg(mid + 0.05, mid + 0.09, 0.012, 0.012, 0.0085, 0.0085, 0.0052, S.tapeSilver, 2);              // a repair
      for (let q = from; q < b.n; q++) this.which.push(i);
    }
    for (let q = 0; q < b.idx.length; q += 3) { const t = b.idx[q]; b.idx[q] = b.idx[q + 1]; b.idx[q + 1] = t; }       // (along, across, off the glass) is a left-handed frame
    this.base = Float32Array.from(b.pos); this.baseN = Float32Array.from(b.nor);
    for (let q = 0; q < b.n; q++) b.fx[q * 4 + 1] = 0.25;
    this.mesh = new THREE.Mesh(b.geometry(), material); this.mesh.name = 'wipers'; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.angle = NaN; this.set(0);
  }
  set(a) {
    if (Math.abs(a - this.angle) < 1e-5) return; this.angle = a;
    const g = this.mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, B = this.base, M = this.baseN, o = [0, 0, 0], c = cos(a), s = sin(a), uy = -GLASS_N[2], uz = GLASS_N[1];
    for (let i = 0, n = this.which.length; i < n; i++) {
      const j = i * 3; wiperPoint(this.which[i], a, B[j], B[j + 1], B[j + 2], o); P[j] = o[0]; P[j + 1] = o[1]; P[j + 2] = o[2];
      const x = c * M[j] - s * M[j + 1], y = s * M[j] + c * M[j + 1], h = M[j + 2]; N[j] = x; N[j + 1] = uy * y + GLASS_N[1] * h; N[j + 2] = uz * y + GLASS_N[2] * h;
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  }
}
