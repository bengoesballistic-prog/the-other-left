// Things lying on the forest floor: the stage's boulders (you can hit those), and moss cushions, fallen trunks and
// broken branches (you cannot: they are kept behind the first row of trees, or too low to matter).
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp, lerp, noise2, TAU } from '../../core/math.js';
import { litMaterial, depthMaterial, LEAF_GLSL } from './shade.js';
import { SURFACE_GLSL, slopeAt } from './trees.js';
import { BARK } from './bark.js';
import { LEAF } from './foliage.js';
import { KIND, SLOPE_GLSL, packSlope } from './shape.js';
import { Batch, Cells, STRIDE } from './cells.js';

/** A ball of triangles, finer toward nothing in particular: `detail` splits of an icosahedron, as unit vectors. */
function ball(detail) {
  const ico = new THREE.IcosahedronGeometry(1, detail), p = ico.attributes.position, seen = new Map(), pos = [], index = [];
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join();
    if (!seen.has(key)) { seen.set(key, pos.length / 3); pos.push(p.getX(i), p.getY(i), p.getZ(i)); }
    index.push(seen.get(key));
  }
  ico.dispose();
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index);
  return g;
}

/**
 * A few flat cuts through a ball, rounded and roughened: every seed breaks differently. iDim = radius, height, mossiness, seed.
 * SOFT is the moss cushion: no cuts, and iDim.z holds the slope of the ground instead.
 */
const LUMP_VERTEX = {
  head: /* glsl */ `
    attribute vec4 iPos; attribute vec4 iDim;
    varying vec3 vRock; varying vec3 vNormalW; varying vec4 vKind;
    uniform vec2 uReach;
    ${SLOPE_GLSL}
    float lattice(vec3 p) {
      vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
      float n = dot(i, vec3(1.0, 57.0, 113.0));
      return mix(mix(mix(hash1(n), hash1(n + 1.0), f.x), mix(hash1(n + 57.0), hash1(n + 58.0), f.x), f.y), mix(mix(hash1(n + 113.0), hash1(n + 114.0), f.x), mix(hash1(n + 170.0), hash1(n + 171.0), f.x), f.y), f.z);
    }
    float rockAt(vec3 d, float s) {
      #ifdef SOFT
        return 0.72 + 0.52 * lattice(d * vec3(1.9, 0.2, 1.9) + 20.0 + s * 90.0);
      #else
        float r = 1.12;
        for (int i = 0; i < 10; i++) {
          float f = float(i) + s * 57.0;
          vec3 n = normalize(vec3(hash1(f) - 0.5, (hash1(f + 13.0) - 0.42) * 0.9, hash1(f + 29.0) - 0.5));
          float c = 0.80 + 0.22 * hash1(f + 43.0), q = c / max(dot(d, n), 0.05);
          r = min(r, q + 0.05 * smoothstep(0.12, 0.0, r - q));
        }
        return r * (0.90 + 0.13 * lattice(d * 3.1 + s * 60.0) + 0.07 * lattice(d * 7.3 + s * 30.0));
      #endif
    }`,
  body: /* glsl */ `
    float seed = iDim.w, squash = iDim.y / iDim.x;
    vec3 d = normalize(position), u = normalize(cross(abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), d)), v = cross(d, u);
    float r = rockAt(d, seed);
    // the shape is squashed so its widest part is the radius you collide with and its top the given height
    vec3 stretch = vec3(iDim.x, iDim.y * 0.62, iDim.x);
    vec3 a = normalize(d + u * 0.05), b = normalize(d + v * 0.05);
    vec3 p0 = d * r * stretch, pa = a * rockAt(a, seed) * stretch, pb = b * rockAt(b, seed) * stretch;
    #ifndef SOFT
      // stones sit in the ground, not on it: below the waist they do not tuck in again
      p0.xz *= mix(1.0, 1.0 / max(length(d.xz), 0.6), smoothstep(0.0, -0.35, d.y)); pa.xz *= mix(1.0, 1.0 / max(length(a.xz), 0.6), smoothstep(0.0, -0.35, a.y)); pb.xz *= mix(1.0, 1.0 / max(length(b.xz), 0.6), smoothstep(0.0, -0.35, b.y));
    #endif
    vec3 n = normalize(cross(pa - p0, pb - p0));
    #ifdef SOFT
      // a cushion: thick in the middle, running out thin into the ground
      p0.y = sign(d.y) * iDim.y * pow(abs(d.y), 1.5); n = normalize(vec3(d.x * 0.55 * squash / 0.4, max(d.y, 0.05) + 0.35, d.z * 0.55 * squash / 0.4));
    #endif
    vec3 q = vec3(turn(p0.xz, iPos.w), 0.0).xzy; q.y = p0.y;
    n = vec3(turn(n.xz, iPos.w), n.y).xzy;
    float away = distance(uEye.xz, iPos.xz), rise = 1.0 - smoothstep(uReach.x, uReach.y, away);
    #ifdef SOFT
      vec2 tilt = groundSlope(iDim.z); q.y += dot(tilt, q.xz); n = normalize(n + vec3(-tilt.x, 0.0, -tilt.y));
      worldPos = iPos.xyz + q - vec3(0.0, iDim.y * 1.1 * (1.0 - rise), 0.0);
    #else
      worldPos = iPos.xyz + q + vec3(0.0, iDim.y * (0.38 - 1.1 * (1.0 - rise)), 0.0);
    #endif
    worldNormal = n; vNormalW = n; vRock = p0 + seed * 17.0;
    #ifdef SOFT
      vKind = vec4(1.2, seed, p0.y + 0.12, squash);
    #else
      vKind = vec4(iDim.z, seed, worldPos.y - iPos.y, squash);
    #endif`,
};
const LUMP_SURFACE = /* glsl */ `
  uniform sampler2DArray uBark; uniform sampler2DArray uRelief;
  varying vec3 vRock; varying vec3 vNormalW; varying vec4 vKind;
  // the picture projected from whichever sides the surface faces
  vec4 around(sampler2DArray t, float layer, vec3 w) {
    return texture(t, vec3(vRock.zy * vec2(1.33, 0.67), layer)) * w.x + texture(t, vec3(vRock.xz * vec2(1.33, 0.67), layer)) * w.y + texture(t, vec3(vRock.xy * vec2(1.33, 0.67), layer)) * w.z;
  }
  Surface lumpSurface() {
    vec3 n = normalize(vNormalW);
    #ifndef SOFT
      // broken stone has edges: lean on the true facets
      vec3 facet = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
      n = normalize(mix(n, facet * sign(dot(facet, n)), 0.5));
    #endif
    vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
    vec4 mc = around(uBark, ${BARK.moss}.0, w), mr = around(uRelief, ${BARK.moss}.0, w);
    #ifdef SOFT
      // the rim of a cushion frays into the ground
      if (vKind.z - 0.12 < (mr.b - 0.35) * 0.06) discard;
      vec4 c = mc, r = mr;
    #else
    vec4 c = around(uBark, ${BARK.rock}.0, w), r = around(uRelief, ${BARK.rock}.0, w);
    float cover = smoothstep(0.0, 0.30, n.y - 1.05 + 1.35 * vKind.x + (c.a - 0.6) * 0.35 + (mr.b - 0.5) * 0.7);
    c = mix(c, mc, cover); r = mix(r, mr, cover);
    #endif
    vec2 bump = r.xy * 2.0 - 1.0;
    vec3 t3 = normalize(cross(vec3(0.0, 1.0, 0.0001), n) + vec3(0.0001, 0.0, 0.0)), b3 = cross(n, t3);
    Surface s;
    s.normal = normalize(n + t3 * bump.x + b3 * bump.y);
    s.colour = c.rgb * mix(0.8, 1.15, vKind.y); s.shade = mix(0.45, 1.0, c.a) * mix(0.4, 1.0, smoothstep(-0.02, 0.28, vKind.z)); s.glow = 0.0; s.alpha = 1.0;
    #ifdef SOFT
      s.colour *= 1.45; s.shade = mix(0.65, 1.0, c.a);
    #endif
    return s;
  }`;

/** Trunk lying down. iPos = middle x, y, z, heading. iDim = length, radius, slope along it (rad), seed + 10 * wood kind + 100 if freshly cut. */
const LOG_VERTEX = {
  head: /* glsl */ `
    attribute vec4 iPos; attribute vec4 iDim; attribute float end;
    varying vec3 vBark; varying vec4 vTree; varying vec3 vNormalW; varying vec2 vCut;
    uniform vec2 uReach;`,
  body: /* glsl */ `
    float seed = fract(iDim.w), fresh = step(99.0, iDim.w), len = iDim.x, r0 = iDim.y, ang = position.x * PI2, z = position.y - 0.5;
    float r = r0 * (1.0 - mix(0.32, 0.12, fresh) * position.y) * (1.0 + 0.05 * sin(ang * 2.0 + z * 9.0 + seed * 30.0) + 0.04 * sin(ang * 3.0 - z * 14.0));
    if (end > 1.5) r = 0.0;
    vec3 f = vec3(-sin(iPos.w) * cos(iDim.z), sin(iDim.z), -cos(iPos.w) * cos(iDim.z)), s3 = normalize(cross(f, vec3(0.0, 1.0, 0.0))), u3 = cross(s3, f);
    vec3 dir = s3 * cos(ang) + u3 * sin(ang);
    float away = distance(uEye.xz, iPos.xz), rise = 1.0 - smoothstep(uReach.x, uReach.y, away);
    float sagging = 0.02 * len * sin(z * 5.0 + seed * 9.0) * (1.0 - fresh);
    worldPos = iPos.xyz + f * z * len + dir * r + s3 * sagging + vec3(0.0, r0 * mix(0.72, 1.0, fresh) - (1.0 - rise) * 2.4 * r0, 0.0);
    worldNormal = end > 0.5 ? f * sign(z) : dir; vNormalW = worldNormal;
    vBark = vec3(position.x * max(1.0, floor(r0 * PI2 / 0.75 + 0.5)) + seed * 5.0, z * len / 1.5 + seed * 11.0, dir.y);
    vTree = vec4(floor(mod(iDim.w, 100.0) / 10.0), 0.5 + 0.45 * fresh, seed, end > 0.5 ? 1.0 : 0.0); vCut = vec2(cos(ang), sin(ang)) * (end > 1.5 ? 0.0 : 0.47) + 0.5;`,
};
const LOG_SURFACE = /* glsl */ `
  uniform sampler2DArray uBark; uniform sampler2DArray uRelief;
  varying vec3 vBark; varying vec4 vTree; varying vec3 vNormalW; varying vec2 vCut;
  Surface logSurface() {
    vec3 n = normalize(vNormalW);
    float layer = vTree.w > 0.5 ? ${BARK.rings}.0 : floor(vTree.x + 0.5); vec2 uv = vTree.w > 0.5 ? vCut : vBark.xy, gx = dFdx(uv), gy = dFdy(uv);
    vec4 c = textureGrad(uBark, vec3(uv, layer), gx, gy); vec3 r = textureGrad(uRelief, vec3(uv, layer), gx, gy).rgb;
    bool fresh = vTree.y > 0.7;
    if (vTree.w > 0.5) c.rgb = mix(c.rgb, vec3(0.17, 0.15, 0.13), fresh ? 0.12 : 0.55);
    else if (!fresh) {
      float m = smoothstep(0.0, 0.35, n.y - 0.75 + 0.9 * vTree.z + 0.5 * (c.a - 0.6) + 0.35 * sin(vBark.y * 2.3 + vTree.z * 40.0));
      c = mix(c, textureGrad(uBark, vec3(uv, ${BARK.moss}.0), gx, gy), m); r = mix(r, textureGrad(uRelief, vec3(uv, ${BARK.moss}.0), gx, gy).rgb, m);
    }
    vec2 bump = r.xy * 2.0 - 1.0;
    vec3 t3 = normalize(cross(n, vec3(0.31, 0.2, 0.93))), b3 = cross(t3, n);
    Surface s;
    s.normal = normalize(n + t3 * bump.x + b3 * bump.y); s.colour = c.rgb * mix(0.75, 1.1, vTree.z);
    s.shade = mix(0.45, 1.0, c.a) * mix(0.35, 1.0, smoothstep(-1.0, 0.3, vBark.z)); s.glow = 0.0; s.alpha = 1.0;
    return s;
  }`;

/** Broken-off branches flat on the ground. iPos = x, y, z, heading. iDim = size, ground slope x and z, seed. */
const TWIG_VERTEX = {
  head: /* glsl */ `
    attribute vec4 iPos; attribute vec4 iDim; attribute float layer;
    varying vec3 vLeafUv; varying vec3 vNormalW; varying float vSeed; uniform vec2 uReach;`,
  body: /* glsl */ `
    float seed = iDim.w; vec2 flat2 = turn(vec2(position.x * 0.31, position.y - 0.4) * iDim.x * 1.5, iPos.w + position.z * 0.35);
    float away = distance(uEye.xz, iPos.xz), rise = 1.0 - smoothstep(uReach.x, uReach.y, away);
    worldNormal = normalize(vec3(-iDim.y, 1.0, -iDim.z)); vNormalW = worldNormal;
    worldPos = iPos.xyz + vec3(flat2.x, dot(flat2, iDim.yz) + 0.035 + 0.05 * position.z + 0.10 * iDim.x * position.x * position.x + 0.05 * sin(position.y * 5.0 + seed * 20.0) - (1.0 - rise) * 0.4, flat2.y);
    vLeafUv = vec3(position.x * 0.5 + 0.5, position.y, layer); vSeed = seed;`,
};
const TWIG_SURFACE = /* glsl */ `
  ${LEAF_GLSL}
  varying vec3 vLeafUv; varying vec3 vNormalW; varying float vSeed;
  Surface twigSurface() { vec4 t = leafTexel(vLeafUv); Surface s; s.alpha = leafEdge(t.a); s.normal = normalize(vNormalW); s.colour = t.rgb * mix(0.65, 1.1, vSeed); s.shade = 0.75; s.glow = 0.0; return s; }`;

function logGeometry(sides, rings) {
  const pos = [], end = [], index = [], row = sides + 1;
  for (let r = 0; r <= rings; r++) for (let i = 0; i <= sides; i++) { pos.push(i / sides, r / rings, 0); end.push(0); }
  for (let r = 0; r < rings; r++) for (let i = 0; i < sides; i++) { const a = r * row + i, b = a + row; index.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const e of [0, 1]) {
    const rim = pos.length / 3;
    for (let i = 0; i <= sides; i++) { pos.push(i / sides, e, 0); end.push(1); }
    pos.push(0, e, 0); end.push(2);
    for (let i = 0; i < sides; i++) index.push(...(e ? [rim + i, rim + i + 1, rim + sides + 1] : [rim + i + 1, rim + i, rim + sides + 1]));
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('end', new THREE.Float32BufferAttribute(end, 1)); g.setIndex(index);
  return g;
}
function twigGeometry() {
  const pos = [], layer = [], index = [];
  for (let c = 0; c < 2; c++) { const a = pos.length / 3; for (let j = 0; j <= 3; j++) for (const s of [-1, 1]) { pos.push(s, j / 3, c); layer.push(c ? LEAF.twigLichen : LEAF.twig); } for (let j = 0; j < 3; j++) { const q = a + j * 2; index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('layer', new THREE.Float32BufferAttribute(layer, 1)); g.setIndex(index);
  return g;
}

/**
 * Trunks lying about, as a mesh of their own (the log piles use it too). Records: see LOG_VERTEX.
 * @param {any} shade @param {any} bark @param {any} reach THREE.Vector2, where they sink out of sight @param {number} sides @param {number} capacity
 */
export function createLogs(shade, bark, reach, sides, capacity, shadows) {
  const uniforms = { uBark: { value: bark.colour }, uRelief: { value: bark.relief }, uReach: { value: reach } };
  const material = litMaterial(shade, { vertexHead: LOG_VERTEX.head, vertex: LOG_VERTEX.body, fragmentHead: SURFACE_GLSL + LOG_SURFACE, fragment: 'Surface s = logSurface(); gl_FragColor = vec4(shine(s, 0.3, vTree.y, 1.0), 1.0);', uniforms });
  const b = new Batch(logGeometry(sides, 5), material, capacity, -9);
  if (shadows) { b.mesh.castShadow = true; b.mesh.customDepthMaterial = depthMaterial(shade, { vertexHead: LOG_VERTEX.head, vertex: LOG_VERTEX.body, uniforms: { uReach: { value: reach } } }); }
  return b;
}

const LYING = { boulder: 0, cushion: 1, log: 2, branch: 3 };

function scatter(stage, density) {
  const tilt = (x, z) => /** @type {[number, number]} */ (slopeAt(stage, x, z));
  const { trees } = stage, rng = new Rng(trees.n * 17 + 3), rows = [], pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, near = [], nrm = { x: 0, y: 1, z: 0 };
  for (let i = 0; i < trees.n; i++) {
    if (trees.kind[i] !== KIND.boulder) continue;
    rows.push([trees.x[i], trees.y[i], trees.z[i], trees.rot[i], trees.r[i], trees.h[i], lerp(0.25, 0.8, rng.next()), rng.next() * 0.999, LYING.boulder]);
  }
  // moss gathers round the feet of trees and stumps
  for (let i = 0; i < trees.n; i++) {
    const kind = trees.kind[i];
    if (kind > KIND.stump || trees.roadDist[i] > 16 || !rng.chance(0.5 * density)) continue;
    for (let k = 1 + rng.int(2); k > 0; k--) {
      const a = rng.next() * TAU, size = rng.range(0.14, 0.36), d = trees.r[i] * 1.7 + size * 0.6, x = trees.x[i] + Math.cos(a) * d, z = trees.z[i] + Math.sin(a) * d;
      stage.locate(x, z, null, pos); if (pos.edge < 0.9) continue;
      rows.push([x, stage.heightAt(x, z) - 0.015, z, a, size, size * rng.range(0.22, 0.42), packSlope(...tilt(x, z)), rng.next() * 0.999, LYING.cushion]);
    }
  }
  const cell = 3.1;
  for (let z = stage.minZ; z < stage.maxZ; z += cell) for (let x = stage.minX; x < stage.maxX; x += cell) {
    const jx = x + rng.next() * cell, jz = z + rng.next() * cell, dice = rng.next();
    stage.locate(jx, jz, null, pos);
    if (pos.edge < 1.4 || pos.edge > 26) continue;
    const y = stage.heightAt(jx, jz);
    if (dice < 0.07 * density) {
      const size = rng.range(0.2, 0.6);
      rows.push([jx, y - 0.02, jz, rng.next() * TAU, size, size * rng.range(0.16, 0.3), packSlope(...tilt(jx, jz)), rng.next() * 0.999, LYING.cushion]);
    } else if (dice < 0.38 * density + 0.05) {
      stage.normalAt(jx, jz, nrm);
      rows.push([jx, y, jz, rng.next() * TAU, rng.range(0.7, 1.7), -nrm.x / nrm.y, -nrm.z / nrm.y, rng.next() * 0.999, LYING.branch]);
    } else if (dice > 0.955 && pos.edge > 4.6) {
      // a fallen trunk must lie clear of the road along its whole length, and not run through a standing one
      const long = rng.range(3, 8.5), yaw = pos.yaw + rng.range(-0.8, 0.8), fx = -Math.sin(yaw) * long / 2, fz = -Math.cos(yaw) * long / 2, r = rng.range(0.09, 0.21);
      let fits = true;
      for (let t = -1; t <= 1 && fits; t += 0.2) { stage.locate(jx + fx * t, jz + fz * t, null, pos); if (pos.edge < 3.6 || stage.treesNear(jx + fx * t, jz + fz * t, r + 0.05, near).length) fits = false; }
      if (!fits) continue;
      const y0 = stage.heightAt(jx - fx, jz - fz), y1 = stage.heightAt(jx + fx, jz + fz), middle = stage.heightAt(jx, jz);
      const wood = noise2(jx / 60, jz / 60, 99) > 0.25 && rng.chance(0.6) ? BARK.birch : rng.chance(0.4) ? BARK.dead : BARK.spruce;
      rows.push([jx, Math.max((y0 + y1) / 2, middle) - r * 0.2, jz, yaw, long, r, Math.atan2(y1 - y0, long), clamp(rng.next(), 0, 0.999) + 10 * wood, LYING.log]);
    }
  }
  return rows;
}

/**
 * @param {import('../../types').RenderCtx} ctx
 * @param {any} shade @param {{ colour: any, relief: any }} bark @param {{ texture: any }} leaf @param {boolean} soft
 */
export function createLitter(ctx, shade, bark, leaf, soft) {
  const { stage, quality } = ctx, level = quality.level;
  const rows = scatter(stage, Math.max(0.25, quality.grass)), records = new Float32Array(rows.length * STRIDE);
  rows.forEach((r, i) => { for (let k = 0; k < STRIDE; k++) records[i * STRIDE + k] = r[k]; });
  const cells = new Cells(records, rows.length, 12, 1.4, 4.5, 4, (i) => rows[i][STRIDE]);
  const wood = { uBark: { value: bark.colour }, uRelief: { value: bark.relief } };
  // boulders are something to be afraid of: they show as far as you can see
  const reach = [[quality.drawDistance * 0.5, quality.drawDistance * 0.6], level === 'low' ? [18, 24] : [32, 42], level === 'low' ? [40, 52] : [66, 84], level === 'low' ? [16, 22] : [28, 38]].map(([a, b]) => new THREE.Vector2(a, b));
  const group = new THREE.Group();
  const draw = (surface, call, above) => ({ fragmentHead: SURFACE_GLSL + surface, fragment: `Surface s = ${call}(); gl_FragColor = vec4(shine(s, ${above}, 0.6, 1.0), s.alpha);` });
  /** @type {[any, any, number, number][]} */
  const defs = [
    [ball(level === 'high' ? 7 : level === 'medium' ? 5 : 3), litMaterial(shade, { vertexHead: LUMP_VERTEX.head, vertex: LUMP_VERTEX.body, ...draw(LUMP_SURFACE, 'lumpSurface', '0.5'), uniforms: { ...wood, uReach: { value: reach[0] } } }), 200, -10],
    [ball(3), litMaterial(shade, { vertexHead: LUMP_VERTEX.head, vertex: LUMP_VERTEX.body, ...draw(LUMP_SURFACE, 'lumpSurface', '0.1'), uniforms: { ...wood, uReach: { value: reach[1] } }, defines: { SOFT: 1 } }), 1500, 5],
    [twigGeometry(), litMaterial(shade, { vertexHead: TWIG_VERTEX.head, vertex: TWIG_VERTEX.body, ...draw(TWIG_SURFACE, 'twigSurface', '0.05'), uniforms: { uLeaf: { value: leaf.texture }, uReach: { value: reach[3] } }, defines: soft ? { SOFT_EDGES: 1 } : {}, side: THREE.DoubleSide, alphaToCoverage: soft }), 900, 15],
  ];
  const batches = defs.map(([g, m, n, order]) => new Batch(g, m, n, order));
  batches.splice(LYING.log, 0, createLogs(shade, bark, reach[LYING.log], level === 'low' ? 6 : 9, 300, quality.shadows));
  for (const b of batches) group.add(b.mesh);
  if (quality.shadows) {
    batches[LYING.boulder].mesh.castShadow = true;
    batches[LYING.boulder].mesh.customDepthMaterial = depthMaterial(shade, { vertexHead: LUMP_VERTEX.head, vertex: LUMP_VERTEX.body, uniforms: { uReach: { value: reach[LYING.boulder] } } });
  }
  const range = Math.max(...reach.map((r) => r.y));
  return {
    group, batches, count: rows.length,
    select(eye, planes, detail) {
      for (const b of batches) b.clear();
      for (const cell of cells.look(eye, range * detail, planes)) {
        for (let k = 0; k < 4; k++) if (cells.far[cell] < (reach[k].y + 9) ** 2) batches[k].addRun(cells.records, cells.from(cell, k), cells.to(cell, k));
      }
      for (const b of batches) b.commit();
    },
    dispose() { for (const b of batches) { b.dispose(); b.mesh.material.dispose(); b.mesh.customDepthMaterial?.dispose(); } },
  };
}
