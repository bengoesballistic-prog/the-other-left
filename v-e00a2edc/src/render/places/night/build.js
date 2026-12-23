// Things people have built: a kit that lays stones, and the one material all of it is made of.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng } from '../../../core/math.js';
import { Kit, tint } from '../../props/kit.js';
import { nightMaterial } from './light.js';
import { STUFF } from './textures.js';

/** What a face is made of, carried in both numbers of its uv. */
export const OF = Object.freeze({ plain: 0, stone: 1, wood: 2, slate: 3, iron: 4, glow: 5 });
/** uv rectangle for one of them @param {number} m */
export const as = (m) => [m, m, m, m];
const STONES = [0x8d8778, 0x7b776c, 0x9a917c, 0x6c6a63, 0x857a66, 0xa29a86].map((c) => tint(c, 0.40));

export class Mason extends Kit {
  /** One stone in the plane z = 0, facing +z, its corners knocked off. @param {Rng} rng */
  stone(rng, x0, x1, y0, y1, deep = 0.05, colour = rng.pick(STONES)) {
    const z = deep * rng.range(0.55, 1.25), e = Math.min(x1 - x0, y1 - y0) * rng.range(0.13, 0.24), k = rng.range(0.72, 1.18), c = [colour[0] * k, colour[1] * k, colour[2] * k], j = () => rng.range(-0.35, 0.35) * e, s = as(OF.stone);
    const f = [[x0 + e + j(), y0 + e + j(), z + j() * 0.4], [x1 - e + j(), y0 + e + j(), z + j() * 0.4], [x1 - e + j(), y1 - e + j(), z + j() * 0.4], [x0 + e + j(), y1 - e + j(), z + j() * 0.4]], b = [[x0, y0, -0.02], [x1, y0, -0.02], [x1, y1, -0.02], [x0, y1, -0.02]];
    this.quad(f[0], f[1], f[2], f[3], s, c);
    for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; this.quad(b[i], b[n], f[n], f[i], s, c, [0.55, 0.55, 0.95, 0.95]); }
  }
  /**
   * A face of stones, w wide and h high, its lower left corner at the origin.
   * @param {any} rng @param {number} w @param {number} h
   * @param {{ course?: number, long?: number[], deep?: number, open?: (x0: number, x1: number, y0: number, y1: number) => boolean }} [o] open: true where there is none: doors, windows, what has fallen down
   */
  face(rng, w, h, { course = 0.24, long = [0.22, 0.55], deep = 0.045, open = (..._) => false } = {}) {
    for (let y = 0; y < h - 0.02;) { const t = Math.min(h - y, course * rng.range(0.8, 1.25)); for (let x = -rng.range(0, 0.2); x < w;) { const l = rng.range(long[0], long[1]), a = Math.max(0, x), b = Math.min(w, x + l); if (b - a > 0.04 && !open(a, b, y, y + t)) this.stone(rng, a + 0.006, b - 0.006, y + 0.005, y + t - 0.005, deep); x += l; } y += t; }
  }
  /** a plain box of one stuff */
  block(w, h, d, m, colour, o = {}) { this.box(w, h, d, { skin: as(m), colour, ...o }); }
  /** a bar from a to b @param {number[]} a @param {number[]} b @param {number} r @param {number[]} colour @param {number} [m] @param {number} [sides] @param {number} [r1] */
  rod(a, b, r, colour, m = OF.iron, sides = 5, r1 = r) {
    // Kit takes names from its own sheet; here every corner says what it is made of
    const from = this.uv.length; this.bar(a, b, r, r1, { sides, colour }); this.uv.fill(m, from);
  }
  /** rings round the y axis */
  spun(rings, sides, m, colour) { const from = this.uv.length; this.turned(rings.map(([y, r, r2 = r]) => [y, r, r2, colour]), sides); this.uv.fill(m, from); }
}

/** @param {any} scene @param {any} stuff */
export const builtMaterial = (scene, stuff) => nightMaterial(scene, {
  uniforms: { uStuff: { value: stuff } }, side: THREE.DoubleSide,
  vertexHead: 'attribute vec3 color; varying vec3 vN; varying vec3 vDye; varying float vOf;',
  vertex: 'mat4 m = modelMatrix; worldPos = (m * vec4(position, 1.0)).xyz; worldNormal = normalize(mat3(m) * normal); vN = worldNormal; vDye = color; vOf = uv.x;',
  fragmentHead: 'uniform highp sampler2DArray uStuff; varying vec3 vN; varying vec3 vDye; varying float vOf;',
  fragment: /* glsl */ `
    vec3 n = normalize(vN), p = vWorld, c = vDye; if (!gl_FrontFacing) n = -n; float of = floor(vOf + 0.5), shine = 0.0;
    if (of == ${OF.glow}.0) { float f = 0.55 + 0.45 * abs(dot(n, normalize(uEye - p))); gl_FragColor = vec4(c * f * (0.96 + 0.04 * sin(uClock * 9.0 + p.x)), 1.0); }
    else {
      vec3 w = abs(n); vec2 uv = w.y > 0.6 ? p.xz : w.x > w.z ? p.zy : p.xy; vec4 t = texture(uStuff, vec3(uv * 0.9, ${STUFF.stone}.0));
      if (of == ${OF.stone}.0) {
        vec4 f = texture(uStuff, vec3(uv * 3.1 + 0.3, ${STUFF.stone}.0)); c *= 0.45 + 0.8 * t.b * (0.6 + 0.6 * f.b); c = mix(c, vec3(0.30, 0.29, 0.22), 0.35 * smoothstep(0.6, 0.95, f.a) * smoothstep(0.3, 0.8, t.a));
        c = mix(c, mix(vec3(0.020, 0.036, 0.010), vec3(0.075, 0.105, 0.024), f.b), 0.85 * smoothstep(0.62, 0.95, 0.75 * n.y + 0.55 * t.a + 0.3 * f.b - 0.05)); c = mix(c, c * vec3(1.25, 0.95, 0.65), 0.4 * t.r);
        vec3 k = vec3(0.0); vec2 s = (t.xy + f.xy - 1.0) * 0.85; if (w.y > 0.6) k.xz = s; else if (w.x > w.z) k.zy = s; else k.xy = s; n = normalize(n - k); shine = 0.4;
      } else if (of == ${OF.wood}.0) { float g = texture(uStuff, vec3(uv.yx * vec2(1.7, 0.25), ${STUFF.oak}.0)).b; c *= 0.55 + 0.65 * g; shine = 0.3; }
      else if (of == ${OF.slate}.0) { vec2 q = uv * vec2(3.6, 4.4); float row = floor(q.y); q.x += 0.5 * mod(row, 2.0); vec2 e = fract(q); c *= (0.6 + 0.8 * hash1(floor(q.x) * 7.1 + row * 31.7 + 3.0)) * mix(0.25, 1.0, smoothstep(0.0, 0.09, e.x) * smoothstep(0.0, 0.16, e.y)) * (0.6 + 0.6 * t.b); c = mix(c, vec3(0.04, 0.07, 0.015), 0.6 * smoothstep(0.55, 0.8, t.a)); shine = 1.0; }
      else if (of == ${OF.iron}.0) shine = 0.3;
      gl_FragColor = vec4(night(p, n, c, 0.0, 2.0), 1.0);
      if (shine > 0.0) gl_FragColor.rgb += glint(p, n, normalize(p - uEye), 22.0) * 0.035 * shine;
    }`,
});

/** One mesh out of a kit, standing still. */
export function stand(group, kit, material, name) {
  const m = new THREE.Mesh(kit.geometry(), material); m.name = name; m.matrixAutoUpdate = false; m.castShadow = true; m.receiveShadow = true; m.renderOrder = 4; group.add(m); return m;
}
export { Rng, tint };
