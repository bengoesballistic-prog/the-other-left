// One maize plant, three times: every leaf of it, most of them, and what is left of it from far away. Real leaves all the way, no
// see-through cards. The shader gives every plant other leaves, bends it in the wind, and lays it flat where a car has been.
import * as THREE from '../../../../vendor/three.module.js';

/** What a vertex belongs to: aPart = [what, which one, how far along 0..1, where across -1..1 or round 0..1] */
const LEAVES = 11, STALK = 0, LEAF = 1, TASSEL = 2, COB = 3;

/** @param {{ leaves: number[], rows: number[], fold: boolean, sides: number, knots: number[], plumes: number, cob: number }} o */
function build({ leaves, rows, fold, sides, knots, plumes, cob }) {
  const part = [], index = [];
  const v = (a, b, c, d) => { part.push(a, b, c, d); return part.length / 4 - 1; };
  const tube = (what, which, ts, n, round) => {
    const first = part.length / 4;
    for (const t of ts) for (let k = 0; k <= (round ? n : 1); k++) v(what, which, t, round ? k / n : k * 2 - 1);
    const w = round ? n + 1 : 2;
    for (let r = 0; r + 1 < ts.length; r++) for (let k = 0; k + 1 < w; k++) { const a = first + r * w + k; index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  };
  for (const l of leaves) {
    const which = l / (LEAVES - 1), across = fold ? [-1, 0, 1] : [-1, 1], last = rows.slice(0, -1).map((t) => across.map((x) => v(LEAF, which, t, x)));
    const tip = v(LEAF, which, 1, 0);
    last.forEach((r, i) => {
      for (let k = 0; k + 1 < r.length; k++) { const n = last[i + 1]; if (n) index.push(r[k], r[k + 1], n[k], r[k + 1], n[k + 1], n[k]); else index.push(r[k], r[k + 1], tip); }
    });
  }
  tube(STALK, 0, knots, sides, sides > 2);
  if (cob) tube(COB, 0, [0, 0.25, 0.7, 1], cob, true);
  for (let i = 0; i < plumes; i++) { const which = plumes === 1 ? 0 : i / (plumes - 1), a = v(TASSEL, which, 0.15, -1), b = v(TASSEL, which, 0.15, 1), c = v(TASSEL, which, 0.75, 1), d = v(TASSEL, which, 0.75, -1), e = v(TASSEL, which, 1, 0); index.push(a, b, c, a, c, d, d, c, e); }
  // Its shadow needs half of that: every other bend of a leaf, no fold, no tassel. Same corners, second list
  const whole = index.length, w = fold ? 3 : 2, per = (rows.length - 1) * w + 1, at = [...rows.keys()].filter((k) => k % 2 === 0 && k < rows.length - 1);
  leaves.forEach((_, l) => at.forEach((r, i) => {
    const a = l * per + r * w, b = a + w - 1, n = at[i + 1] === undefined ? l * per + per - 1 : l * per + at[i + 1] * w;
    if (at[i + 1] === undefined) index.push(a, b, n); else index.push(a, b, n, b, n + w - 1, n);
  }));
  const stalk = leaves.length * per, ring = sides > 2 ? sides + 1 : 2, top = stalk + (knots.length - 1) * ring;
  index.push(stalk, stalk + 1, top, stalk + 1, top + 1, top, stalk + 2, stalk, top + 2, stalk, top, top + 2);
  return { part: new THREE.Float32BufferAttribute(part, 4), index, whole, triangles: whole / 3 };
}

export const SHAPES = {
  near: () => build({ leaves: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], rows: [0, 0.16, 0.42, 0.72, 1], fold: true, sides: 5, knots: [0, 1], plumes: 7, cob: 5 }),
  mid: () => build({ leaves: [0, 2, 3, 4, 5, 6, 7, 9, 10], rows: [0, 0.32, 0.66, 1], fold: false, sides: 3, knots: [0, 1], plumes: 3, cob: 0 }),
  far: () => build({ leaves: [1, 3, 4, 6, 7, 9], rows: [0, 0.42, 1], fold: false, sides: 2, knots: [0, 1], plumes: 1, cob: 0 }),
};

/** Per plant: iPlace = where its foot is and how big it is; iKind = turned how far, which one (0..1), how deep in the crop, how dry; iFall = which way it lies, since when, how flat. */
export const PLANT_VERTEX_HEAD = /* glsl */ `
  attribute vec4 aPart; attribute vec4 iPlace; attribute vec4 iKind; attribute vec3 iFall;
  varying vec4 vPart; varying vec4 vLook; varying vec3 vNorm;
  vec3 aside; vec3 away;
  float rnd(float k) { return hash1(iKind.y * 917.0 + k * 13.7); }
  /** a gust runs over the field: how far it bends the tops */
  float gust(vec2 p) { float w = dot(p, uWind); return 0.55 + 0.45 * sin(w * 0.16 - uTime * 1.35 + 1.6 * sin(p.x * 0.043 + p.y * 0.031 + uTime * 0.21)) + 0.22 * sin(w * 0.55 - uTime * 2.7); }
`;
export const PLANT_VERTEX = /* glsl */ `
  float tall = 2.2 * iPlace.w, what = aPart.x, which = aPart.y, t = aPart.z, x = aPart.w, far = distance(iPlace.xyz, uEye);
  vec3 q; vec3 n; float shade = 1.0;
  vec2 lean = (vec2(rnd(1.0), rnd(2.0)) - 0.5) * 0.12;
  if (what < 0.5) {                                                       // stalk
    float r = mix(0.0150, 0.0085, t) * iPlace.w * (1.0 + 0.02 * far);
    #ifdef FLAT_STALK
      vec2 side = normalize(vec2(uEye.z - iPlace.z, iPlace.x - uEye.x) + 0.001);
      q = vec3(side.x * x * r, t * tall, side.y * x * r); n = vec3(-side.y, 0.1, side.x);
    #else
      float g = x * 6.2832; n = vec3(cos(g), 0.0, sin(g)); q = vec3(n.x * r, t * tall, n.z * r);
    #endif
    vPart = vec4(what, which, t, x);
  } else if (what < 1.5) {                                                // leaf: comes out of the stalk steeply, arches over, hangs
    float g = iKind.x + mod(floor(which * 10.0 + 0.5), 2.0) * 3.1416 + (rnd(which * 31.0 + 3.0) - 0.5) * 1.3;      // left, right, left
    float up = 0.14 + 0.80 * which + (rnd(which * 17.0 + 5.0) - 0.5) * 0.05, len = (0.52 + 0.46 * sin(which * 2.5 + 0.35)) * (0.82 + 0.36 * rnd(which * 23.0 + 7.0)) * iPlace.w;
    float hang = mix(0.75, 0.10, which) + 0.5 * (rnd(which * 41.0 + 9.0) - 0.4) + 0.35 * iKind.w * (1.0 - which);
    vec2 b = vec2(len * 0.42, len * mix(0.42, 0.62, which)), c = vec2(len * 0.92, len * mix(0.30, 0.55, which) - len * hang * 0.8);
    vec2 arc = 2.0 * (1.0 - t) * t * b + t * t * c, go = 2.0 * (1.0 - t) * b + 2.0 * t * (c - b);
    float flutter = sin(uTime * (3.1 + 2.0 * rnd(which * 7.0)) + rnd(which * 3.0) * 6.28) * t * t * 0.06 * len * (0.5 + gust(iPlace.xz));
    arc.y += flutter;
    vec2 d = vec2(cos(g), sin(g)); vec3 along = normalize(vec3(d.x * go.x, go.y, d.y * go.x)), side = vec3(-d.y, 0.0, d.x);
    float curl = (rnd(which * 11.0 + 2.0) - 0.5) * 2.2 * t; vec3 face = cross(side, along); side = side * cos(curl) + face * sin(curl); face = cross(side, along);
    float wide = 0.043 * iPlace.w * min(1.0, 0.45 + 4.0 * t) * pow(max(1.0 - t * t, 0.0), 0.75) * WIDER * (1.0 + 0.012 * far);
    q = vec3(d.x * arc.x, tall * up + arc.y, d.y * arc.x) + side * x * wide + face * (abs(x) * wide * 0.42);
    n = normalize(face - side * x * 0.42); vPart = vec4(what, which, t, x);
  } else if (what < 2.5) {                                                // tassel
    float g = which * 6.2832 * 0.83 + rnd(4.0) * 6.28, open = which < 0.01 ? 0.04 : 0.32 + 0.22 * rnd(which * 9.0), len = (0.26 + 0.10 * rnd(which * 5.0)) * iPlace.w;
    vec3 d = normalize(vec3(cos(g) * open, 1.0 - open * t * 0.5, sin(g) * open)), side = normalize(cross(d, vec3(sin(g), 0.2, -cos(g))));
    q = vec3(0.0, tall * 0.995, 0.0) + d * len * t + side * x * 0.0055 * TUFT * (1.0 + 0.045 * far); n = normalize(cross(side, d) + vec3(0.0, 0.5, 0.0)); vPart = vec4(what, which, t, x);
  } else {                                                                // cob, in its husk, standing off the stalk
    float g = x * 6.2832, fat = (t < 0.1 ? 0.012 : t < 0.5 ? 0.030 : t < 0.9 ? 0.024 : 0.004) * iPlace.w * step(rnd(6.0), 0.8), a = iKind.x + 0.4;
    vec3 out3 = vec3(cos(a), 0.0, sin(a)), up3 = normalize(vec3(0.0, 1.0, 0.0) + out3 * 0.42), s3 = normalize(cross(up3, out3)), f3 = cross(s3, up3);
    n = s3 * cos(g) + f3 * sin(g); q = vec3(0.0, tall * (0.44 + 0.08 * rnd(8.0)), 0.0) + out3 * 0.015 + up3 * t * 0.25 * iPlace.w + n * fat; vPart = vec4(what, which, t, x);
  }
  float high = q.y / tall, sway = high * high;
  q.xz += lean * q.y;
  // wind, and the rush of a car going past
  vec2 off = iPlace.xz - uCar.xy; float near = length(off), rush = smoothstep(4.2, 0.9, near) * smoothstep(3.0, 26.0, uCar.z) * step(iFall.z, 0.01);
  vec2 push = uWind * (0.13 * gust(iPlace.xz)) + off / max(near, 0.3) * rush * (0.24 + 0.12 * sin(uTime * 23.0 + iKind.y * 40.0));
  q.xz += push * sway; q.y -= dot(push, push) * sway * 0.5;
  // laid flat: down it goes, hits the ground, stays there
  if (iFall.z > 0.0) {
    float since = max(uTime - iFall.y, 0.0), k = clamp(since / 0.24, 0.0, 1.0); k = k * k * (1.0 + 0.18 * sin(min(since * 9.0, 6.28)) * exp(-since * 3.0));
    float a = min(k, 1.03) * iFall.z * 1.50, ca = cos(a), sa = sin(a); vec2 d = vec2(cos(iFall.x), sin(iFall.x));
    float f = dot(q.xz, d); vec2 rest = q.xz - d * f; float squeeze = mix(1.0, 0.45, k * iFall.z);
    q = vec3(0.0, 0.0, 0.0) + vec3(rest.x, 0.0, rest.y) + vec3(d.x, 0.0, d.y) * (f * ca * squeeze + q.y * sa) + vec3(0.0, max(q.y * ca - f * sa * squeeze, 0.0) + 0.02 + 0.05 * rnd(which * 5.0 + what), 0.0);
    float nf = dot(n.xz, d); n = vec3(n.xz - d * nf, 0.0).xzy + vec3(d.x, 0.0, d.y) * (nf * ca + n.y * sa) + vec3(0.0, n.y * ca - nf * sa, 0.0);
  }
  worldPos = iPlace.xyz + q;
  if (near < 4.5) {                                                       // under the car or beside it, but never in it
    vec3 foot = (uIntoCar * vec4(iPlace.xyz, 1.0)).xyz, c = (uIntoCar * vec4(worldPos, 1.0)).xyz;
    if (abs(foot.x) < 0.92 && abs(foot.z) < 2.08) worldPos.y -= max(c.y - 0.10, 0.0);
    else if (abs(c.x) < 0.92 && abs(c.z) < 2.08 && c.y < 1.6) worldPos += (abs(foot.x) > 0.92 ? vec3(sign(foot.x) * 0.92 - c.x, 0.0, 0.0) : vec3(0.0, 0.0, sign(foot.z) * 2.08 - c.z)) * mat3(uIntoCar);
  }
  worldNormal = normalize(n); vNorm = worldNormal;
  vLook = vec4(q.y, iKind.z, iKind.w, iKind.y);
`;

/** Needs `vec2 field` = fieldAt(). Writes gl_FragColor. */
export const PLANT_FRAGMENT_HEAD = /* glsl */ `
  varying vec4 vPart; varying vec4 vLook; varying vec3 vNorm;
`;
export const PLANT_FRAGMENT = /* glsl */ `
  float what = vPart.x, t = vPart.z, x = vPart.w, high = vLook.x, dry = vLook.z, seed = vLook.w, thin = 0.0, far = distance(vWorld, uEye);
  vec3 colour;
  vec3 green = mix(vec3(0.085, 0.135, 0.022), vec3(0.165, 0.200, 0.038), fract(seed * 7.0)), straw = mix(vec3(0.40, 0.275, 0.095), vec3(0.52, 0.385, 0.17), fract(seed * 11.0));
  if (what < 0.5) { colour = mix(mix(vec3(0.20, 0.21, 0.065), vec3(0.36, 0.27, 0.10), dry), vec3(0.24, 0.16, 0.075), 0.5 * smoothstep(0.35, 0.0, t)); colour *= 0.82 + 0.3 * step(0.12, fract(t * 9.0)); }
  else if (what < 1.5) {
    // yellow from the tip and the edges inwards, and from the bottom of the plant upwards
    float old = clamp(dry * 1.25 + 0.75 * smoothstep(0.55, 0.0, vPart.y) + 0.30 * (fract(seed * 91.0 + vPart.y * 7.0) - 0.5) - 0.28, 0.0, 1.0);
    old = smoothstep(0.0, 1.0, old + 0.55 * old * t + 0.5 * smoothstep(0.55, 1.0, abs(x)) * (0.25 + t) - 0.12);
    colour = mix(green, straw, old); thin = mix(0.95, 0.75, old);
    float rib = smoothstep(0.16, 0.05, abs(x)) * smoothstep(1.0, 0.6, t), fine = smoothstep(9.0, 2.0, far);
    colour = mix(colour, mix(vec3(0.33, 0.35, 0.14), straw, old), 0.55 * rib); thin *= 1.0 - 0.6 * rib;
    colour *= 1.0 + 0.10 * fine * sin(x * 42.0);
  } else if (what < 2.5) { colour = mix(vec3(0.42, 0.29, 0.10), vec3(0.60, 0.46, 0.21), fract(seed * 5.0 + vPart.y)); thin = 0.6; }
  else { colour = mix(vec3(0.25, 0.27, 0.085), vec3(0.50, 0.39, 0.18), clamp(dry * 1.2 + 0.2 * sin(x * 25.0), 0.0, 1.0)); colour = mix(colour, vec3(0.16, 0.065, 0.025), smoothstep(0.86, 0.97, t)); }
  vec3 n = normalize(vNorm), eye = normalize(uEye - vWorld); if (dot(n, eye) < 0.0) n = -n;
  vec2 field = fieldAt(vWorld.xz);
  float sun = sunReaches(high, field, 1.0), front = dot(n, uSun);
  // the crop swallows light: dark at the foot, darker the deeper you look into it
  float open = smoothstep(-0.2, 2.5, high), sky = mix(mix(0.42, 0.12, smoothstep(-0.2, 2.2, vLook.y)), 1.0, open * open);
  vec3 lit = colour * (max(front, 0.0) * 0.9 + 0.1) + thin * max(-front, 0.0) * colour * vec3(1.75, 1.60, 0.70);
  float shine = what > 0.5 && what < 1.5 ? pow(max(dot(reflect(-eye, n), uSun), 0.0), 12.0) * 0.10 : 0.0;
  gl_FragColor = vec4(sunColour() * sun * (lit + shine) + colour * (softLight(n) * 0.75 + softLight(-n) * 0.35 * thin) * sky, 1.0);
`;
