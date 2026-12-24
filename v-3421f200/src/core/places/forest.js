// Spruce forest: gravel, mud, and trunks right next to the road. The first place, and the example for the others.
// A place is what a kind of country does to the road, the land beside it, and the car. The contract is `Place` in types.d.ts.
import { clamp01, noise2, smoothstep, lerp } from '../math.js';

/** Kinds of things that stand in the forest, as [collision radius, height] of an ordinary one. */
const SPECS = [[0.24, 17], [0.23, 16], [0.15, 13], [0.17, 8], [0.62, 0.9], [0.27, 0.55]];

const hills = (x, z, seed) => 11 * noise2(x / 210 + 5.2, z / 210 + 1.7, seed) + 4.2 * noise2(x / 85, z / 85, seed + 1);

/** @type {import('../../types').Place} */
export default {
  id: 'forest',
  surfaces: {
    gravel: { grip: 1.0, drag: 0.02, rough: 0.012 },
    verge: { grip: 0.8, drag: 0.055, rough: 0.024 },
    forest: { grip: 0.62, drag: 0.12, rough: 0.05 },
    mud: { grip: 0.55, drag: 0.1, rough: 0.012 },
  },
  glass: 'mud',
  casts: { 0: 1.7, 1: 2.1, 2: 2.1, 3: 0 },
  margin: 80,

  hills,
  land: (x, z, seed) => hills(x, z, seed) + 1.5 * noise2(x / 31, z / 31, seed + 2) + 0.35 * noise2(x / 9, z / 9, seed + 3),
  beside(e, inside, road, natural) {
    const ditch = -0.16 * smoothstep(0, 0.7, e) * (1 - smoothstep(1.0, 2.6, e));
    // earth pushed up on the inside of corners: that is what hides the exit
    const mound = 1.25 * inside * smoothstep(1.2, 3.6, e) * (1 - smoothstep(6, 13, e));
    return lerp(road + ditch, natural, smoothstep(1.8, 13, e)) + mound;
  },

  plant({ rng, seed, startS, finishS, minX, minZ, maxX, maxZ, margin, locate, add }) {
    /** how far back the trees stand from the edge, per side: mostly right on top of you */
    const treeGap = (s, side) => {
      const open = Math.max(1 - smoothstep(startS + 10, startS + 40, s), smoothstep(finishS - 25, finishS + 5, s));
      return 0.95 + 1.0 * clamp01(0.5 + 0.9 * noise2(s / 23, side * 9.1, seed + 9)) + 4.5 * open;
    };
    const belts = [[-3, 14, 2.55, 0.66], [14, 40, 3.7, 0.6], [40, margin - 6, 5.2, 0.55]];
    const where = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
    for (const [from, to, cell, keep] of belts) {
      for (let z = minZ; z < maxZ; z += cell) {
        for (let x = minX; x < maxX; x += cell) {
          const jx = x + rng.range(0.1, 0.9) * cell, jz = z + rng.range(0.1, 0.9) * cell;
          const roll = rng.next(), k = rng.next(), big = rng.range(0.72, 1.25);
          locate(jx, jz, null, where);
          if (where.edge < from || where.edge >= to) continue;
          if (where.edge < treeGap(where.s, Math.sign(where.lat))) continue;
          const clump = 0.5 + 0.5 * noise2(jx / 17, jz / 17, seed + 4);
          if (roll > keep * (0.62 + 0.6 * clump)) continue;
          const birchy = noise2(jx / 60, jz / 60, seed + 6);
          let kind = 0;
          if (k < 0.16) kind = 1;
          else if (k < 0.24 + (birchy > 0.25 ? 0.4 : 0)) kind = 2;
          else if (k > 0.965) kind = 3;
          else if (k > 0.92 && where.edge < 25) kind = 4;
          else if (k > 0.895 && where.edge < 25) kind = 5;
          const scale = kind === 4 ? rng.range(0.5, 1.25) : big, [r, h] = SPECS[kind];
          add(jx, jz, { kind, r: r * scale, h: h * scale, edge: where.edge });
        }
      }
    }
  },

  furnish(kit) {
    const { rng, startS, corners, half, put, post } = kit;
    gates(kit);
    put('van', startS - 14, 9.5, 0.5);
    put('cabin', startS + 6, -13, 0.3);
    for (const c of corners) {
      const out = c.dir;               // outside of a left-hander is the right-hand side
      if (c.hairpin) {
        for (let k = 0; k < 7; k++) put('spectator', c.sApex + rng.range(-9, 9), out * (half(c.sApex) + rng.range(5, 8.5)), out * Math.PI / 2 + rng.range(-0.4, 0.4));
        put('tape', c.sApex - 9, out * (half(c.sApex) + 4.2), 0, { len: 18 });
        put('marshal', c.s0 - 4, -out * (half(c.s0) + 2.4), -out * Math.PI / 2);
      } else if (c.strength === 3 && rng.chance(0.6)) {
        for (let k = 0; k < 3; k++) {
          const at = c.sApex - 2 + k * 1.7, lat = out * (half(c.sApex) + 1.0);
          put('bale', at, lat, Math.PI / 2); post(at, lat, 0.5, 1);
        }
      }
      if (rng.chance(0.35)) put('logs', c.s0 - rng.range(8, 20), -out * (half(c.s0) + rng.range(3.5, 5)), rng.range(-0.2, 0.2));
    }
  },
};

/** The start and the finish, with their people. Every place needs them; not every place wants them to look like this. */
export function gates({ rng, startS, finishS, half: halfWidth, put, post }) {
  for (const [kind, s] of /** @type {[any, number][]} */ ([['start', startS], ['finish', finishS]])) {
    const half = halfWidth(s) + 0.75;
    put(kind, s, 0, 0, { len: half * 2 });
    post(s, -half, 0.1); post(s, half, 0.1);
    put('marshal', s + 2, half + 1.3, Math.PI / 2);
    put('marshal', s - 3, -half - 1.4, -Math.PI / 2);
    for (let k = 0; k < 9; k++) {
      const side = k % 2 ? 1 : -1;
      put('spectator', s - 14 + k * 3.4 + rng.range(-1, 1), side * (half + rng.range(2.2, 4.4)), side * Math.PI / 2 + rng.range(-0.5, 0.5));
    }
    for (const side of [-1, 1]) put('tape', s - 16, side * (half + 1.2), 0, { len: 34 });
    put('flag', s, -half - 0.6); put('flag', s, half + 0.6);
  }
}
