// One big sheet holding everything that is printed, stamped or stuck on: dials, legends, label tape, stickers, notes.
import * as THREE from '../../../vendor/three.module.js';

/**
 * Something printed. Size in metres; its place on the sheet is only known after finish().
 * @typedef {{ w:number, h:number, sharp:number, draw:(g:CanvasRenderingContext2D, W:number, H:number)=>void, uses:[import('./kit.js').Batch, number, number, number][] }} Printed
 */

export class Atlas {
  /** @param {number} size pixels @param {number} scale pixels per metre to aim for; lowered if things do not fit */
  constructor(size = 2048, scale = 3700) { this.size = size; this.scale = scale * (size / 2048); this.items = []; this.canvas = null; }

  /**
   * Order a print `w` by `h` metres. draw(g, W, H) works in pixels from its top left and is clipped to its own box.
   * `sharp` above 1 gives small print more pixels.
   * @returns {Printed}
   */
  add(w, h, draw, sharp = 1) { const p = { w, h, sharp, draw, uses: [] }; this.items.push(p); return p; }

  /** Lays everything out, tallest first, draws it, and fills in the texture coordinates of whatever was stuck on. */
  finish() {
    const N = this.size, pad = 3, live = this.items.filter((p) => p.uses.length).sort((a, b) => b.h * b.sharp - a.h * a.sharp);
    let k = this.scale, spots;
    for (;; k *= 0.96) {
      spots = []; let x = 0, y = 0, row = 0;
      for (const p of live) {
        const W = Math.max(4, Math.round(p.w * k * p.sharp)), H = Math.max(4, Math.round(p.h * k * p.sharp));
        if (x + W + pad * 2 > N) { x = 0; y += row; row = 0; }
        spots.push([x + pad, y + pad, W, H]); x += W + pad * 2; row = Math.max(row, H + pad * 2);
      }
      if (y + row <= N && live.every((p) => p.w * k * p.sharp < N - 8)) break;
    }
    this.used = k;
    const c = (this.canvas = document.createElement('canvas')); c.width = c.height = N;
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    live.forEach((p, i) => {
      const [x, y, W, H] = spots[i];
      g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip(); g.translate(x, y); p.draw(g, W, H); g.restore();
      for (const [b, v, fu, fv] of p.uses) { b.uv[v * 2] = (x + W * fu) / N; b.uv[v * 2 + 1] = 1 - (y + H * (1 - fv)) / N; }
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    return t;
  }
}

/**
 * Sticks a print on a surface: a quad in the local XY plane facing +Z, centred, lifted a hair off it.
 * `bow(x, y)` can return a z offset so it follows a curved surface.
 * @param {import('./kit.js').Batch} b @param {Printed} p @param {import('./kit.js').Stuff} s
 */
export function stick(b, p, s, { w = p.w, h = p.h, lift = 0.0004, nx = 1, ny = 1, bow = null, flipX = false } = {}) {
  const base = b.n;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = (i / nx - 0.5) * w, y = (j / ny - 0.5) * h, u = flipX ? 1 - i / nx : i / nx; let z = lift, ax = 0, ay = 0;
    if (bow) { z += bow(x, y); ax = -(bow(x + 1e-3, y) - bow(x - 1e-3, y)) / 2e-3; ay = -(bow(x, y + 1e-3) - bow(x, y - 1e-3)) / 2e-3; }
    p.uses.push([b, b.v(x, y, z, ax, ay, 1, 0, 0, s), u, j / ny]);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = base + j * (nx + 1) + i; b.quad(k, k + 1, k + 2 + nx, k + 1 + nx); }
}
