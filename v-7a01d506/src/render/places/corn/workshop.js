// Tools for everything here that is made of wood, tin, rubber or cow: one material with a few surfaces in it, told apart by the texture coordinate.
import * as THREE from '../../../../vendor/three.module.js';
import { Kit, tint } from '../../props/kit.js';
import { litMaterial, depthMaterial } from './light.js';
export { Kit, tint };

/** Surfaces, as texture coordinates in metres: hand one of these to Kit as `uv` or `skin`. */
const sheet = (id) => (w = 1, h = 1, u = 0, v = 0) => [id * 100 + 50 + u, v, id * 100 + 50 + u + w, v + h];
export const plain = sheet(0), boards = sheet(1), tin = sheet(2), shiny = sheet(3), straw = sheet(4);          // 5 cloth, 6 cow, 7 glows by itself

const RECIPE = {
  vertexHead: 'attribute vec3 color; varying vec2 vAt; varying vec3 vDye; varying vec3 vNorm; varying float vHigh; varying vec3 vLocal;',
  vertex: /* glsl */ `
    vec3 q = position; float id = floor(uv.x / 100.0); vAt = uv; vDye = color; vHigh = position.y; vLocal = position;
    // cloth: u = metres from the pole it hangs on
    if (id == 5.0) { float u = uv.x - 500.5; q += normal * (sin(u * 7.0 - uTime * 7.5) * 0.10 + sin(u * 3.0 - uTime * 4.1) * 0.08) * min(u * 1.6, 1.0); q.y -= 0.10 * u * u; }
    worldPos = (modelMatrix * vec4(q, 1.0)).xyz; worldNormal = normalize(mat3(modelMatrix) * normal); vNorm = worldNormal;`,
  fragmentHead: /* glsl */ `
    varying vec2 vAt; varying vec3 vDye; varying vec3 vNorm; varying float vHigh; varying vec3 vLocal;
    float lump(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); float n = dot(i, vec3(1.0, 57.0, 113.0));
      return mix(mix(mix(hash1(n), hash1(n + 1.0), f.x), mix(hash1(n + 57.0), hash1(n + 58.0), f.x), f.y), mix(mix(hash1(n + 113.0), hash1(n + 114.0), f.x), mix(hash1(n + 170.0), hash1(n + 171.0), f.x), f.y), f.z); }`,
  fragment: /* glsl */ `
    float id = floor(vAt.x / 100.0), u = vAt.x - id * 100.0, v = vAt.y, gloss = 0.0, far = distance(vWorld, uEye), thin = 0.0, near = smoothstep(60.0, 12.0, far);
    vec3 n = normalize(vNorm), eye = normalize(uEye - vWorld), colour = vDye; if (dot(n, eye) < 0.0) n = -n;
    float grime = 0.6 * lump(vLocal * 1.7) + 0.4 * lump(vLocal * 7.0);
    if (id == 1.0) {                                                      // boards, painted long ago
      float i = floor(u / 0.21), f = fract(u / 0.21), wood = hash1(i + 11.0), grain = lump(vec3(u * 38.0, v * 1.3, i)), bare = smoothstep(0.60, 0.80, 0.55 * grain + 0.45 * lump(vec3(u * 3.0, v * 1.1, i * 3.1)) + 0.16 * smoothstep(1.2, 0.0, v));
      colour *= 0.74 + 0.36 * wood; colour = mix(colour, vec3(0.23, 0.19, 0.15) * (0.7 + 0.6 * grain), bare * 0.75);
      colour *= mix(1.0, 0.30, near * smoothstep(0.06, 0.0, min(f, 1.0 - f)));
    } else if (id == 2.0) {                                               // corrugated tin, rusting from the bottom
      float w = sin(u * 41.0); n = normalize(n + near * 0.35 * w * vec3(eye.z, 0.0, -eye.x)); colour *= 0.90 + 0.12 * w * near;
      colour = mix(colour, vec3(0.26, 0.105, 0.04) * (0.6 + grime), smoothstep(0.50, 0.78, grime + 0.20 * smoothstep(1.5, 0.0, fract(v / 2.4) * 2.4))); gloss = 0.35;
    } else if (id == 3.0) { colour *= 0.9 + 0.2 * grime; gloss = 1.0; }
    else if (id == 4.0) { float s = lump(vec3(u * 60.0, v * 9.0, 1.0)) * 0.6 + 0.4 * lump(vec3(u * 13.0, v * 70.0, 5.0)); colour *= 0.45 + 0.95 * s; thin = 0.2; }
    else if (id == 5.0) thin = 0.9;
    else if (id == 6.0) { float spot = lump(vLocal * vec3(3.4, 3.0, 2.3) + vDye * 40.0); colour = mix(vec3(0.62, 0.56, 0.48), vec3(0.045, 0.034, 0.028), smoothstep(0.50, 0.54, spot)); }
    else colour *= 0.82 + 0.32 * grime;
    colour = mix(colour, vec3(0.34, 0.265, 0.17), 0.32 * smoothstep(0.9, 0.0, vHigh) * (0.4 + grime));      // dust from the ground up
    vec2 field = fieldAt(vWorld.xz);
    float sun = sunReaches(vHigh, field, 2.0), front = dot(n, uSun), sky = mix(mix(0.80, 0.35, smoothstep(-2.0, 0.5, field.y)), 1.0, smoothstep(0.0, 2.6, vHigh));
    vec3 lit = colour * (sunColour() * sun * (max(front, 0.0) + thin * 0.7 * max(-front, 0.0)) + softLight(n) * sky);
    if (gloss > 0.0) { vec3 r = reflect(-eye, n); float edge = pow(1.0 - max(dot(eye, n), 0.0), 4.0); lit += gloss * (sunColour() * sun * pow(max(dot(r, uSun), 0.0), 60.0) * 1.6 + softLight(r) * (0.05 + 0.5 * edge) * sky); }
    if (id == 7.0) lit = vDye;
    gl_FragColor = vec4(lit, 1.0);`,
};

/** @param {import('./light.js').Light} light */
export function createWorkshop(light, shadows) {
  const material = litMaterial(light, { ...RECIPE, side: THREE.DoubleSide }), depth = depthMaterial(light, RECIPE);
  /** @type {any[]} */
  const made = [];
  return {
    material,
    /** A thing at (x, y, z), turned by yaw, forward = -Z. */
    stand(kit, name, { x, y, z, yaw = 0 }, casts = true) {
      const m = new THREE.Mesh(kit.geometry ? kit.geometry() : kit, material); m.name = name;
      m.position.set(x, y, z); m.rotation.y = yaw; m.updateMatrix(); m.matrixAutoUpdate = false; m.receiveShadow = true;
      if (casts && shadows) { m.castShadow = true; m.customDepthMaterial = depth; }
      made.push(m); return m;
    },
    dispose() { for (const m of made) m.geometry.dispose(); material.dispose(); depth.dispose(); },
  };
}

/** A surface given by four corners, with its texture measured in metres. */
export function panel(k, a, b, c, d, skin, colour, shade) {
  const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  k.quad(a, b, c, d, skin(w, h), colour, shade);
}
/** A box from corner to corner. */
export function block(k, x0, y0, z0, x1, y1, z1, skin, colour) {
  const [w, h, l] = [x1 - x0, y1 - y0, z1 - z0], p = (a, b, c) => [a ? x1 : x0, b ? y1 : y0, c ? z1 : z0];
  k.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), skin(w, h, x0, y0), colour); k.quad(p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), skin(w, h, x0, y0), colour);
  k.quad(p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), skin(l, h, z0, y0), colour); k.quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), skin(l, h, z0, y0), colour);
  k.quad(p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0), skin(w, l, x0, z0), colour); k.quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), skin(w, l, x0, z0), colour);
}
/** A lump: a ball squashed to three radii. */
export function ball(k, x, y, z, rx, ry, rz, colour, skin = plain, sides = 10, rows = 6) {
  const first = k.p.length / 3, uv = skin(1, 1);
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2, b = (j / rows) * Math.PI, nx = Math.sin(b) * Math.cos(a), ny = Math.cos(b), nz = Math.sin(b) * Math.sin(a);
    k.vertex(x + nx * rx, y + ny * ry, z + nz * rz, nx / rx, ny / ry, nz / rz, uv[0], uv[1], colour);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) { const a = first + j * (sides + 1) + i, b = a + sides + 1; k.i.push(a, a + 1, b, a + 1, b + 1, b); }
}
/** A wheel lying along the x axis: tyre, and a rim that shows. */
export function wheel(k, x, y, z, r, w, rim, { tread = 0 } = {}) {
  const black = [0.030, 0.027, 0.025], n = 18;
  k.bar([x - w / 2, y, z], [x + w / 2, y, z], r * 0.97, r * 0.97, { sides: n, colour: black });
  for (const s of [-1, 1]) { k.bar([x + s * w * 0.42, y, z], [x + s * (w / 2 + 0.012), y, z], r * 0.58, r * 0.55, { sides: 14, colour: rim }); k.bar([x + s * w * 0.4, y, z], [x + s * (w / 2 + 0.06), y, z], r * 0.16, r * 0.13, { sides: 8, colour: [rim[0] * 0.6, rim[1] * 0.6, rim[2] * 0.6] }); }
  for (let i = 0; i < tread; i++) { const a = (i / tread) * Math.PI * 2, s = i % 2 ? 1 : -1; k.at(x + s * w * 0.22, y + Math.cos(a) * r * 0.985, z + Math.sin(a) * r * 0.985, () => k.box(w * 0.55, r * 0.07, r * 0.07, { colour: black }), { pitch: a, yaw: 0 }); }
}
