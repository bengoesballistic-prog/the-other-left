// Roll cage: white tube, home welding, foam where helmets and knees go.
import * as THREE from '../../../vendor/three.module.js';
import { S } from './palette.js';
import { box, tube, plate, round, screw, torus, place, frame, path } from './kit.js';
import { stick } from './atlas.js';
import { dymo, dymoLength } from './lettering.js';
import { doorEdge, glassEdge, railPoint } from './shell.js';

const R = 0.0195;

/** @param {import('./build.js').Kit} k */
export function buildCage(k) {
  const { solid: b, print: p, atlas, rng } = k;
  const bar = (pts, bend = 0.07, r = R, radial = 8) => tube(b, pts, r, S.cage, { radial, bend, step: 0.19, caps: false });
  /** Rough bead round a joint. */
  const weld = (at, dir, r = R) => {
    const d = new THREE.Vector3(...dir).normalize(), m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d)).setPosition(at[0], at[1], at[2]);
    b.at(m, () => torus(b, r + 0.0008, 0.0031, S.weld, { segU: 16, segV: 4, radiusAt: (a) => 0.0027 + 0.0011 * Math.sin(a * 8) }));
  };
  /** Foam sleeve on a stretch of tube, split along its length, held on with tape and cable ties. */
  const foam = (pts, bend, from, to, { r = 0.0295, ties = 3, tape = -1 } = {}) => {
    const line = path(pts, bend, 0.05), cut = line.slice(Math.floor(line.length * from), Math.ceil(line.length * to)), seed = rng.range(0, 9);
    tube(b, cut, r, S.foam, { radial: 12, step: 0.2, radiusAt: (t, l) => r * (1 + 0.025 * Math.sin(l * 31 + seed) + 0.016 * Math.sin(l * 73)) - (t < 0.012 || t > 0.988 ? 0.004 : 0) });
    for (let i = 0; i < ties; i++) {
      const q = Math.floor((cut.length - 2) * ((i + 0.6) / (ties + 0.2))), a = cut[q], c = cut[q + 1]; if (!c) continue;
      const wide = i === tape; tube(b, [a, a.clone().lerp(c, wide ? 0.95 : 0.07)], r * (wide ? 1.045 : 1.03), wide ? S.tapeSilver : S.black, { radial: 14, step: 0.2, caps: false });
      if (!wide) { const d = c.clone().sub(a).normalize(), side = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.3, 1), rng.range(-1, 1)); side.addScaledVector(d, -side.dot(d)).normalize(); b.at(frame(a.clone().addScaledVector(side, r * 1.05).toArray(), d.toArray(), side.toArray()), () => { box(b, 0.006, 0.006, 0.006, 0.001, S.black, {}); b.at(place(0, 0.01, 0, 0.3), () => box(b, 0.0024, 0.022, 0.001, 0, S.black, {})); }); }
    }
  };

  const HOOP = 0.655;
  // legs up the windscreen pillars, then back along the roof
  const leg = (s) => {
    const on = (v, inn, back) => { const a = glassEdge(s, v), d = doorEdge(s, v); return [(a[0] * 0.45 + d[0] * 0.55) - s * inn, a[1] * 0.5 + d[1] * 0.5, a[2] * 0.45 + d[2] * 0.55 + back]; };
    const top = railPoint(s, -0.12);
    return [[s * 0.672, 0.15, -0.6], [s * 0.683, 0.55, -0.635], [on(0.03, 0.036, 0.012)[0], 0.93, -0.622], on(0.5, 0.036, 0.018), on(0.86, 0.034, 0.03), [top[0] - s * 0.046, 1.279, -0.1], [s * 0.53, 1.281, 0.2], [s * 0.525, 1.274, HOOP - 0.02]];
  };
  for (const s of [-1, 1]) {
    const L = leg(s); bar(L, 0.12, R, 14);
    // foam only where a helmet can reach, so the pillars stay slim to look past
    foam(L, 0.12, 0.6, 0.76, { ties: 3, tape: s < 0 ? 1 : -1 });
    foam(L, 0.12, 0.8, 0.96, { ties: 3, tape: s < 0 ? -1 : 1 });
    // a loom taped to the leg
    const run = path(L, 0.12, 0.04), wire = run.slice(Math.floor(run.length * 0.2), Math.floor(run.length * 0.62)).map((q, i) => [q.x - s * (0.0215 + 0.0015 * Math.sin(i * 0.9)), q.y, q.z + 0.0085]);
    tube(b, wire, 0.0034, S.black, { radial: 6, step: 0.2, caps: false });
    for (const f of [0.3, 0.44, 0.56]) { const i = Math.floor(run.length * f); tube(b, [run[i], run[i].clone().lerp(run[i + 1], 0.5)], R + 0.0055, f === 0.44 ? S.tapeBlack : S.tapeSilver, { radial: 14, step: 0.2, caps: false }); }
    // foot plates
    b.at(place(s * 0.668, 0.149, -0.6), () => { box(b, 0.1, 0.006, 0.12, 0.002, S.cage); for (const [x, z] of [[-0.036, -0.045], [0.036, -0.045], [-0.036, 0.045], [0.036, 0.045]]) b.at(place(x, 0.003, z, -Math.PI / 2), () => screw(b, 0.0065, S.steel, { hex: true, washer: 0.0095 })); });
    weld([s * 0.672, 0.156, -0.6], [0, 1, 0]);
    // gusset between roof bar and hoop, with a lightening hole
    b.at(place(s * 0.525, 1.255, HOOP - 0.02, 0, Math.PI / 2), () => { const sh = new THREE.Shape(); sh.moveTo(0, 0.012); sh.lineTo(0.11, 0.012); sh.quadraticCurveTo(0.03, -0.03, 0, -0.1); sh.closePath(); sh.holes.push(round(0.011, 0.03, -0.018)); plate(b, sh, 0.003, S.cage, { curve: 6 }); });
    // stays down to the back of the car
    bar([[s * 0.52, 1.262, HOOP + 0.01], [s * 0.56, 0.62, 1.52]], 0);
    
  }
  // hoop behind the seats
  bar([[-0.68, 0.15, HOOP], [-0.672, 0.9, HOOP], [-0.525, 1.272, HOOP], [0.525, 1.272, HOOP], [0.672, 0.9, HOOP], [0.68, 0.15, HOOP]], 0.1, R, 10);
  foam([[-0.675, 0.7, HOOP], [-0.672, 0.9, HOOP], [-0.525, 1.272, HOOP], [0.1, 1.272, HOOP]], 0.1, 0.42, 0.98, { ties: 3, tape: 0 });
  bar([[-0.655, 0.42, HOOP], [0.5, 1.255, HOOP + 0.004]], 0, 0.0175);
  bar([[-0.665, 0.8, HOOP + 0.003], [0.665, 0.8, HOOP + 0.003]], 0, 0.0175);
  for (const s of [-1, 1]) weld([s * 0.655, 0.8, HOOP + 0.003], [1, 0, 0], 0.0175);
  // across the top of the windscreen
  const hx = 0.5, header = [[-hx, 1.2775, -0.146], [-0.2, 1.2795, -0.182], [0.2, 1.2795, -0.182], [hx, 1.2775, -0.146]];
  bar(header, 0.25, R, 16);
  for (const s of [-1, 1]) weld([s * (hx - 0.008), 1.2777, -0.147], [1, 0, -0.1 * s]);
  // dash bar, mostly hidden
  bar([[-0.67, 0.64, -0.63], [0.67, 0.64, -0.63]], 0);
  // driver's door: a crossed pair
  bar([[-0.676, 0.7, -0.6], [-0.69, 0.5, 0], [-0.676, 0.31, HOOP]], 0.3, 0.0175); bar([[-0.676, 0.31, -0.58], [-0.69, 0.5, 0], [-0.676, 0.72, HOOP]], 0.3, 0.0175);
  weld([-0.689, 0.503, 0], [0, 0.1, 1], 0.0185);
  // passenger's side: sawn off
  for (const [at, to] of /** @type {[number[], number[]][]} */ ([[[0.679, 0.42, -0.6], [0.688, 0.41, -0.545]], [[0.676, 0.42, HOOP], [0.684, 0.415, HOOP - 0.06]]])) {
    tube(b, [at, to], 0.0175, S.cage, { radial: 16, step: 0.02, caps: false }); const d = new THREE.Vector3(to[0] - at[0], to[1] - at[1], to[2] - at[2]).normalize();
    tube(b, [to, [to[0] + d.x * 0.0012, to[1] + d.y * 0.0012, to[2] + d.z * 0.0012]], 0.0172, S.steel, { radial: 16 }); weld(at, d.toArray(), 0.0175);
  }
  const text = 'DOOR BAR REMOVED (WEIGHT)', len = dymoLength(text, 0.0088);
  p.at(place(0.6655, 0.6, -0.6385, 0, -1.25, Math.PI / 2 - 0.08), () => stick(p, atlas.add(len, 0.0088, (g, W, H) => dymo(g, text, W, H, '#1c1c1e', 5), 1.2), S.printTape, { ny: 4, bow: (x, y) => -y * y * 26 + 0.001 }));
}
