// Everything the wind plays with: barrier tape, flags, banners tied between stakes, strings of pennants.
import * as THREE from '../../../vendor/three.module.js';
import { Rng } from '../../core/math.js';
import { litMaterial, depthMaterial } from '../forest/shade.js';
import { SURFACE_GLSL } from '../forest/trees.js';
import { uvOf } from './paint.js';

const TAPE = 0, FLAG = 1, BANNER = 2, PENNANT = 3;

const VERTEX = {
  head: /* glsl */ `
    attribute vec4 flap;      // distance across the cloth (m), how far along its free length 0..1, phase, kind
    varying vec2 vClothUv; varying vec3 vNormalW; varying float vThin; varying vec3 vDye;`,
  body: /* glsl */ `
    vec3 p = position, perp = normal, up = vec3(0.0, 1.0, 0.0); float kind = flap.w, t = flap.y, q = flap.z, w = 0.0;
    float gust = 0.75 + 0.35 * sin(uTime * 0.7 + dot(p.xz, vec2(0.13, 0.09))) + 0.15 * sin(uTime * 1.9 + q);
    vec3 n = perp;
    if (kind < 0.5) {
      // tape: a sagging ribbon that twists and buzzes between its stakes
      w = sin(t * PI);
      float a = q * 3.0 + w * (1.4 * sin(uTime * 3.1 + q * 9.0 + t * 7.0) * gust + 2.2 * sin(q * 5.0 + t * 4.0));
      p += perp * w * 0.10 * gust * sin(uTime * 5.3 + t * 11.0 + q * 7.0) + up * w * 0.045 * gust * sin(uTime * 4.1 + t * 8.0 + q * 3.0);
      p += (up * cos(a) + perp * sin(a)) * flap.x; n = perp * cos(a) - up * sin(a);
    } else if (kind < 1.5) {
      vec3 down = normalize(vec3(uWind.x, 0.0, uWind.y)), side = vec3(-down.z, 0.0, down.x); w = flap.x;
      float wave = sin(uTime * 5.2 * (0.8 + 0.2 * gust) - w * 7.5 + p.y * 1.3 + q), slope = -7.5 * cos(uTime * 5.2 * (0.8 + 0.2 * gust) - w * 7.5 + p.y * 1.3 + q) * 0.085 * gust * smoothstep(0.0, 0.5, w);
      p += down * w * (0.80 + 0.12 * gust) + side * wave * 0.085 * gust * smoothstep(0.0, 0.6, w); p.y -= w * w * 0.42 * (1.25 - gust * 0.6);
      n = normalize(side - down * slope);
    } else if (kind < 2.5) {
      w = sin(t * PI); p += perp * w * (0.05 * gust * sin(uTime * 2.3 + t * 5.0 + q) + 0.03 * sin(uTime * 6.0 + t * 14.0 + flap.x * 6.0));
      n = normalize(perp + up * 0.06 * sin(uTime * 3.0 + t * 12.0 + q));
    } else {
      float a = (0.55 * sin(uTime * 4.4 + q * 5.0) + 0.35 * gust) * step(0.001, flap.x);
      p += (-up * cos(a) + perp * sin(a)) * flap.x; n = normalize(perp * cos(a) + up * sin(a));
    }
    worldPos = p; worldNormal = n; vNormalW = n; vClothUv = uv; vDye = color; vThin = kind < 0.5 ? 0.55 : kind < 1.5 ? 0.6 : kind < 2.5 ? 0.25 : 0.6;`,
};
const SURFACE = /* glsl */ `
  uniform sampler2D uAtlas; varying vec2 vClothUv; varying vec3 vNormalW; varying float vThin; varying vec3 vDye;
  Surface clothSurface() { Surface s; s.colour = texture2D(uAtlas, vClothUv).rgb * vDye; s.normal = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0); s.shade = 1.0; s.glow = vThin; s.alpha = 1.0; return s; }`;

export class Cloth {
  constructor() { this.p = []; this.n = []; this.uv = []; this.f = []; this.c = []; this.i = []; }
  _v(p, n, u, v, f, c = [1, 1, 1]) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(u, v); this.f.push(f[0], f[1], f[2], f[3]); this.c.push(c[0], c[1], c[2]); return this.p.length / 3 - 1; }
  _grid(first, cols, rows) { for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = first + j * (cols + 1) + i, b = a + cols + 1; this.i.push(a, a + 1, b, a + 1, b + 1, b); } }
  static side(a, b) { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [-(b[2] - a[2]) / l, 0, (b[0] - a[0]) / l]; }

  /** One span of tape from knot a to knot b. */
  tape(a, b, seed) {
    const rng = new Rng(seed), N = 14, first = this.p.length / 3, n = Cloth.side(a, b), uv = uvOf('tape'), sag = rng.range(0.03, 0.13), q = rng.next() * 2 - 1, len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (const s of [-1, 1]) for (let i = 0; i <= N; i++) { const t = i / N; this._v([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t], n, uv[0] + (uv[2] - uv[0]) * Math.min(1, (t * len) / 3.6), s > 0 ? uv[3] : uv[1], [s * 0.037, t, q, TAPE]); }
    this._grid(first, N, 1);
    // a loose end by the knot
    const tail = this.p.length / 3; for (const s of [-1, 1]) for (let i = 0; i <= 3; i++) this._v([b[0] + n[0] * 0.03, b[1] - i * 0.10, b[2] + n[2] * 0.03 + i * 0.012], [s * 0.4 + n[0], 0, n[2]], uv[0] + i * 0.02, s > 0 ? uv[3] : uv[1], [s * 0.5 * 0.037 + i * 0.025, 0.5, q, PENNANT]);
    this._grid(tail, 3, 1);
  }
  /** Tall banner on a pole at (x, z), cloth between heights y0 and y1. */
  flag(x, z, y0, y1, wide, skin, seed) {
    const uv = uvOf(skin), first = this.p.length / 3, cols = 7, rows = 8;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const u = i / cols, v = j / rows; this._v([x, y0 + (y1 - y0) * v, z], [0, 0, 1], uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v, [u * wide * (1 - 0.25 * Math.max(0, v - 0.75) * 4 * u), v, (seed % 63) * 0.1, FLAG]); }
    this._grid(first, cols, rows);
  }
  /** Printed sheet between two stakes; `low` and `tall` in metres. Readable from the side `n` points to. */
  banner(a, b, low, tall, skin, seed) {
    const uv = uvOf(skin), n = Cloth.side(a, b), cols = 10, dye = [1, 1, 1];
    for (const face of [1, -1]) {
      const first = this.p.length / 3;
      for (const v of [0, 1]) for (let i = 0; i <= cols; i++) { const t = i / cols, u = face > 0 ? t : 1 - t; this._v([a[0] + (b[0] - a[0]) * t + n[0] * 0.003 * face, a[1] + (b[1] - a[1]) * t + low + tall * v - 0.03 * Math.sin(Math.PI * t) * v, a[2] + (b[2] - a[2]) * t + n[2] * 0.003 * face], n, uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v, [v, t, (seed % 63) * 0.1, BANNER], dye); }
      this._grid(first, cols, 1);
    }
  }
  /** Pennants on a string from a to b, sagging. */
  bunting(a, b, sag, dyes, seed) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), N = Math.max(4, Math.round(len / 0.30)), n = Cloth.side(a, b), uv = uvOf('plain'), u = (uv[0] + uv[2]) / 2, v = (uv[1] + uv[3]) / 2, rng = new Rng(seed);
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < N; i++) {
      const p = at((i + 0.12) / N), q = at((i + 0.88) / N), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], c = dyes[i % dyes.length], k = rng.next() * 6;
      const i0 = this._v(p, n, u, v, [0, 0, k, PENNANT], c), i1 = this._v(m, n, u, v, [0.26, 0, k, PENNANT], c), i2 = this._v(q, n, u, v, [0, 0, k, PENNANT], c);
      this.i.push(i0, i1, i2);
    }
    const first = this.p.length / 3; for (const s of [0, 1]) for (let i = 0; i <= 12; i++) { const p = at(i / 12); p[1] += s * 0.012; this._v(p, n, u, v, [0, 0, 0, PENNANT], [0.12, 0.11, 0.1]); } this._grid(first, 12, 1);
  }
  get empty() { return !this.i.length; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('flap', new THREE.Float32BufferAttribute(this.f, 4)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i);
    g.computeBoundingSphere(); g.boundingSphere.radius += 1.5;
    return g;
  }
}

export function clothMaterials(shade, atlas) {
  const vertexHead = `attribute vec3 color;\n${VERTEX.head}`;
  return {
    lit: litMaterial(shade, { vertexHead, vertex: VERTEX.body, fragmentHead: SURFACE_GLSL + SURFACE, fragment: 'Surface s = clothSurface(); gl_FragColor = vec4(shine(s, 1.0, 1.0, 1.0), 1.0);', uniforms: { uAtlas: { value: atlas } }, side: THREE.DoubleSide }),
    depth: depthMaterial(shade, { vertexHead, vertex: VERTEX.body }),
  };
}
