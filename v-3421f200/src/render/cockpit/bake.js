// How much daylight reaches every corner of the cabin.
//
// The solid parts are dropped into a coarse 3D grid, then light is swept through the grid from two dozen directions.
// Each vertex adds up what arrives over its own hemisphere, so footwells go dark, the dash top is bright, and the
// roof lining fades away from the windows. Costs about a tenth of a second and replaces a baked light map.

const H = 0.034;                                   // cell size, m
const X0 = -0.94, Y0 = 0.06, Z0 = -1.06, NX = 56, NY = 42, NZ = 88;
const SX = 1, SY = NX, SZ = NX * NY, N = NX * NY * NZ;
const RAYS = 24;

/** Brightness of the surroundings in a direction: sky, a band of forest, sunlit ground. */
const around = (y) => (y > 0.35 ? 1 : y > 0 ? 0.55 + 1.28 * y : 0.55 + 0.42 * Math.max(-1, y));

/** Triples run through a matrix; w = 1 for points, 0 for directions. */
function moved(a, matrix, w) {
  const e = matrix.elements, out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = e[k] * a[i] + e[4 + k] * a[i + 1] + e[8 + k] * a[i + 2] + e[12 + k] * w;
  return out;
}

export class Daylight {
  constructor() { this.solid = new Float32Array(N); this.glow = new Float32Array(N); this.total = 0; }

  /** Marks the cells a batch passes through. @param {import('./kit.js').Batch} b @param {any} [matrix] where it stands, if not in the body frame */
  block(b, matrix) {
    const { idx } = b, S = this.solid, step = H * 0.62, pos = matrix ? moved(b.pos, matrix, 1) : b.pos;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, p = idx[t + 1] * 3, q = idx[t + 2] * 3, ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
      const ux = pos[p] - ax, uy = pos[p + 1] - ay, uz = pos[p + 2] - az, vx = pos[q] - ax, vy = pos[q + 1] - ay, vz = pos[q + 2] - az;
      const nu = Math.max(1, Math.ceil(Math.sqrt(ux * ux + uy * uy + uz * uz) / step)), nv = Math.max(1, Math.ceil(Math.sqrt(vx * vx + vy * vy + vz * vz) / step));
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz), w = (area / (H * H)) * 1.3 / (nu * nv * 0.5 + 0.5);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const s = (i + 0.33) / nu, r = (j + 0.33) / nv; if (s + r > 1) continue;
        const x = ((ax + ux * s + vx * r - X0) / H) | 0, y = ((ay + uy * s + vy * r - Y0) / H) | 0, z = ((az + uz * s + vz * r - Z0) / H) | 0;
        if (x < 0 || y < 0 || z < 0 || x >= NX || y >= NY || z >= NZ) continue;
        const k = x + y * SY + z * SZ; S[k] = Math.min(1, S[k] + w);
      }
    }
  }

  /** Lights the given batches in place (first number of their `fx`). @param {{ batch: import('./kit.js').Batch, matrix?: any }[]} list */
  light(list) {
    const items = list.map(({ batch, matrix }) => {
      const P = matrix ? moved(batch.pos, matrix, 1) : batch.pos, Q = matrix ? moved(batch.nor, matrix, 0) : batch.nor;
      return { batch, P, Q, sum: new Float32Array(batch.n), all: new Float32Array(batch.n) };
    });
    const T = new Float32Array(N), Q = new Float32Array(N), glow = this.glow.fill(0); let total = 0;
    for (let r = 0; r < RAYS; r++) {
      const y = 1 - (2 * (r + 0.5)) / RAYS, a = r * 2.399963, c = Math.sqrt(1 - y * y), dir = [Math.cos(a) * c, y, Math.sin(a) * c], L = around(y);
      this._sweep(dir, T, Q);
      for (let i = 0; i < N; i++) glow[i] += T[i] * L;
      total += L;
      for (const it of items) this._gather(it, dir, L, T);
    }
    for (const it of items) {
      const fx = it.batch.fx, { P, Q: D } = it;
      for (let i = 0; i < it.batch.n; i++) {
        // light that has already bounced once is the average of what is around the point, a hand's width away from the wall
        const near = this._sample(glow, P[i * 3] + D[i * 3] * 0.09, P[i * 3 + 1] + D[i * 3 + 1] * 0.09, P[i * 3 + 2] + D[i * 3 + 2] * 0.09, total) / total;
        const direct = it.all[i] > 0 ? it.sum[i] / it.all[i] : 0;
        fx[i * 4] = Math.min(1, (direct * 0.9 + near * 0.26 + 0.016) ** 0.56);        // eased the way a camera lifts shadows
      }
    }
  }

  /** Transmittance toward `dir` for every cell, slice by slice from the side the light comes in. */
  _sweep(dir, T, Q) {
    const solid = this.solid, ab = dir.map(Math.abs), A = ab[0] > ab[1] && ab[0] > ab[2] ? 0 : ab[1] > ab[2] ? 1 : 2, B = (A + 1) % 3, C = (A + 2) % 3;
    const size = [NX, NY, NZ], stride = [SX, SY, SZ], up = dir[A] > 0 ? 1 : -1, ob = dir[B] / ab[A], oc = dir[C] / ab[A];
    const nA = size[A], nB = size[B], nC = size[C], sA = stride[A], sB = stride[B], sC = stride[C];
    const ib = Math.floor(ob), fb = ob - ib, ic = Math.floor(oc), fc = oc - ic, w00 = (1 - fb) * (1 - fc), w10 = fb * (1 - fc), w01 = (1 - fb) * fc, w11 = fb * fc;
    for (let s = 0; s < nA; s++) {
      const a = up > 0 ? nA - 1 - s : s, prev = (a + up) * sA, here = a * sA;
      for (let c = 0; c < nC; c++) {
        const c0 = c + ic, c1 = c0 + 1, inC0 = c0 >= 0 && c0 < nC, inC1 = c1 >= 0 && c1 < nC;
        for (let b = 0; b < nB; b++) {
          let t = 1;
          if (s) {
            const b0 = b + ib, b1 = b0 + 1, inB0 = b0 >= 0 && b0 < nB, inB1 = b1 >= 0 && b1 < nB;
            t = w00 * (inC0 && inB0 ? Q[prev + b0 * sB + c0 * sC] : 1) + w10 * (inC0 && inB1 ? Q[prev + b1 * sB + c0 * sC] : 1)
              + w01 * (inC1 && inB0 ? Q[prev + b0 * sB + c1 * sC] : 1) + w11 * (inC1 && inB1 ? Q[prev + b1 * sB + c1 * sC] : 1);
          }
          const k = here + b * sB + c * sC; T[k] = t; Q[k] = t * (1 - solid[k]);
        }
      }
    }
  }

  _gather(it, d, L, T) {
    const { P, Q, sum, all } = it, n = sum.length, o = H * 1.15, s = H * 0.45;
    for (let i = 0; i < n; i++) {
      const j = i * 3, w = Q[j] * d[0] + Q[j + 1] * d[1] + Q[j + 2] * d[2];
      if (w <= 0.02) continue;
      all[i] += w * L;
      sum[i] += w * L * this._sample(T, P[j] + Q[j] * o + d[0] * s, P[j + 1] + Q[j + 1] * o + d[1] * s, P[j + 2] + Q[j + 2] * o + d[2] * s, 1);
    }
  }

  /** Trilinear read; outside the grid is open air (`open`). */
  _sample(F, x, y, z, open) {
    x = (x - X0) / H - 0.5; y = (y - Y0) / H - 0.5; z = (z - Z0) / H - 0.5;
    if (x < 0 || y < 0 || z < 0 || x >= NX - 1 || y >= NY - 1 || z >= NZ - 1) return open;
    const i = x | 0, j = y | 0, k = z | 0, a = x - i, b = y - j, c = z - k, o = i + j * SY + k * SZ;
    const p = F[o] * (1 - a) + F[o + 1] * a, q = F[o + SY] * (1 - a) + F[o + SY + 1] * a, r = F[o + SZ] * (1 - a) + F[o + SZ + 1] * a, t = F[o + SY + SZ] * (1 - a) + F[o + SY + SZ + 1] * a;
    return (p * (1 - b) + q * b) * (1 - c) + (r * (1 - b) + t * b) * c;
  }
}
