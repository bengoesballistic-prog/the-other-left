// The farm track, the mown tracks that lead nowhere, the yard, and the soil under the crop: one recipe for all of it.
import * as THREE from '../../../../vendor/three.module.js';
import { smoothstep } from '../../../core/math.js';
import { buildRoad } from '../../world/road.js';
import { duck, RIBBON } from '../../world/ground.js';
import { getField } from './field.js';
import { litMaterial } from './light.js';
import { paintEarth } from './earth.js';

const TILE = 32, FAR = 48;                 // m: size of a piece of land, and how far from the road it is needed: past that there is only crop
const FINE_ROAD = 60, AFTER_CROP = 20;     // draw order: ground hidden behind stalks is then never shaded

/** For any spot: metres right of the middle of the nearest mown track, metres along it. */
function trackFinder({ tracks }) {
  const lines = [];
  for (const t of tracks) for (let k = 1, run = 0; k < t.points.length; k++) {
    const [ax, az] = t.points[k - 1], [bx, bz] = t.points[k], len = Math.hypot(bx - ax, bz - az);
    lines.push({ ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, run }); run += len;
  }
  return (x, z, out) => {
    out[0] = 9; out[1] = 0; let best = 9;
    for (const l of lines) {
      const u = (x - l.ax) * l.dx + (z - l.az) * l.dz;
      if (u < -9 || u > l.len + 9) continue;
      const v = (z - l.az) * l.dx - (x - l.ax) * l.dz, past = Math.max(-u - 0.4, u - l.len - 0.4, 0), d = Math.hypot(v, past);
      if (d < best) { best = d; out[0] = past ? d * (v < 0 ? -1 : 1) : v; out[1] = l.run + u; }
    }
    return out;
  };
}

const RECIPE = {
  vertexHead: /* glsl */ `attribute vec4 aRoad; attribute vec3 aTrack; varying vec4 vRoad; varying vec3 vTrack; varying vec3 vUp;`,
  vertex: /* glsl */ `worldPos = position; worldNormal = normalize(normal.xyz); vUp = worldNormal; vRoad = aRoad; vTrack = aTrack;`,
  fragmentHead: /* glsl */ `
    precision highp sampler2DArray; uniform sampler2DArray uEarth; uniform sampler2DArray uSlopes;
    varying vec4 vRoad; varying vec3 vTrack; varying vec3 vUp;
    vec3 total; vec2 lean; float weight;
    void put(vec2 uv, float layer, float share) {
      if (share < 0.01) return;
      vec4 t = texture(uEarth, vec3(uv, layer));
      float w = share * (0.12 + share * smoothstep(0.75 - share, 1.0, t.a + 0.25 * share)); total += t.rgb * w; weight += w;
      lean += (texture(uSlopes, vec3(uv, layer)).rg * 2.0 - 1.0) * w;
    }`,
  fragment: /* glsl */ `
    vec2 p = vWorld.xz; float far = distance(vWorld, uEye);
    vec2 field = fieldAt(p);
    float big = texture(uEarth, vec3(p * 0.021, 0.0)).a - 0.36, mid = texture(uEarth, vec3(p * 0.13 + 0.3, 3.0)).a - 0.25;
    float wob = big * 2.2 + mid * 1.1, a = abs(vRoad.y), edge = vRoad.w + wob * 0.35, b = abs(vTrack.x) + wob * 0.2;
    // the road: two pale ruts, grass where no wheel goes
    float crown = smoothstep(0.50, 0.16, a + wob * 0.4) * smoothstep(-0.35, 0.25, wob + 0.12);
    float grassy = max(crown * 0.85, smoothstep(-0.62, 0.05, edge));
    float open = smoothstep(0.35, -0.1, field.y);                           // nobody has planted anything here
    float rut = exp(-pow((b - 0.74) / 0.33, 2.0)), track = smoothstep(2.0, 1.5, b);
    float off = smoothstep(0.15, 0.7, edge);
    grassy = mix(grassy, 1.0 - 0.88 * rut * track, off);
    float soil = off * (1.0 - open), chaff = clamp(vTrack.z * (1.0 + 1.6 * wob), 0.0, 1.0);
    grassy *= 1.0 - soil; float dust = (1.0 - grassy) * (1.0 - soil);
    float buried = smoothstep(0.15, 0.8, chaff);
    total = vec3(0.0); lean = vec2(0.0); weight = 0.0001;
    put(p * 0.47, 0.0, dust * (1.0 - buried)); put(p * 0.66, 1.0, grassy * (1.0 - buried)); put(p * 0.41, 3.0, soil * (1.0 - buried));
    put(p * 0.58, 2.0, max(buried, chaff * 0.6));
    vec3 colour = total / weight; lean /= weight;
    colour *= 0.86 + 0.75 * big + 0.3 * mid;
    float wheel = exp(-pow((a - 0.72) / 0.24, 2.0)) * (1.0 - off);
    colour *= 1.0 + 0.22 * wheel * (1.0 - buried);                          // ground to flour, and paler for it
    colour = mix(colour, vec3(dot(colour, vec3(0.33))) * vec3(1.15, 0.98, 0.72), 0.15 * off);
    vec3 n = normalize(vUp + vec3(-lean.x, 0.0, -lean.y) * 1.5 * smoothstep(40.0, 6.0, far));
    float sky = mix(1.0, 0.34, smoothstep(-3.4, 1.2, field.y)) * (1.0 - 0.12 * soil);
    float sun = sunReaches(0.0, field, 2.0);
    // what light there is in the shade comes off walls of ripe corn
    vec3 soft = softLight(n) * mix(vec3(1.0), vec3(1.16, 0.90, 0.56), smoothstep(-5.0, -2.0, field.y));
    gl_FragColor = vec4(colour * (max(dot(n, uSun), 0.0) * sun * sunColour() + soft * sky), 1.0);`,
};

/** @param {import('../../../types').RenderCtx} ctx @param {import('./light.js').Light} light */
export function createGround(ctx, light) {
  const { stage, scene, renderer, quality } = ctx, field = getField(stage), find = trackFinder(stage.survey), earth = paintEarth(renderer, quality.level);
  const group = new THREE.Group(); group.name = 'ground'; group.matrixAutoUpdate = false;
  const material = litMaterial(light, { ...RECIPE, uniforms: { uEarth: { value: earth.colour }, uSlopes: { value: earth.slope } } });
  const add = (g, name) => { const m = new THREE.Mesh(g, material); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = AFTER_CROP; group.add(m); return m; };

  /** how much straw lies here */
  const straw = (s, lat) => {
    let k = 0.04;
    for (const p of stage.puddles) {
      const q = Math.hypot((s - p.s) / (p.len / 2), (lat - p.lat) / (p.wid / 2 + 0.4)), after = Math.abs(lat - p.lat) < p.wid ? Math.max(0, 1 - Math.abs(s - p.s) / (p.len * 0.9)) : 0;
      k = Math.max(k, 1.15 * smoothstep(1.35, 0.65, q), 0.42 * after);
    }
    return k;
  };
  const t2 = [0, 0], pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };

  const chunks = buildRoad(stage).map((c) => {
    const P = c.core.attributes.position, R = c.core.attributes.aRoad, T = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { find(P.getX(i), P.getZ(i), t2); T[i * 3] = t2[0]; T[i * 3 + 1] = t2[1]; T[i * 3 + 2] = straw(R.getX(i), R.getY(i)); }
    const aTrack = new THREE.BufferAttribute(T, 3), parts = c.verge ? [c.core, c.verge] : [c.core];
    for (const g of parts) { g.setAttribute('aTrack', aTrack); g.deleteAttribute('aMixA'); g.deleteAttribute('aMixB'); }      // the forest's own recipe
    return { ...c, centre: c.core.boundingSphere.center, meshes: parts.map((g) => add(g, 'road')) };
  });

  // The land: one metre between points, so the wheels and the picture agree. Pieces that nobody can get to are left out.
  const tiles = [];
  for (let z0 = stage.minZ; z0 < stage.maxZ; z0 += TILE) for (let x0 = stage.minX; x0 < stage.maxX; x0 += TILE) {
    if (stage.locate(x0 + TILE / 2, z0 + TILE / 2, null, pos).edge > FAR + TILE * 0.72) continue;
    const w = TILE + 1, P = new Float32Array(w * w * 3), N = new Float32Array(w * w * 3), R = new Float32Array(w * w * 4), T = new Float32Array(w * w * 3), I = [], hidden = new Uint8Array(w * w);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const x = x0 + i, z = z0 + j, k = j * w + i, { edge, s } = stage.locate(x, z, null, pos), y = field.ground(x, z);
      P.set([x, y - (edge < 6 ? duck(edge, s, stage.length) : 0), z], k * 3);
      const gx = field.ground(x + 1, z) - field.ground(x - 1, z), gz = field.ground(x, z + 1) - field.ground(x, z - 1), l = Math.hypot(gx, 2, gz);
      N.set([-gx / l, 2 / l, -gz / l], k * 3);
      find(x, z, t2); R.set([s, 9, 0, Math.max(edge, RIBBON.overlapFrom - 0.9)], k * 4); T.set([t2[0], t2[1], edge < 8 ? straw(s, pos.lat) : 0.04], k * 3);
      hidden[k] = edge > FAR || (edge < RIBBON.overlapFrom - 1.2 && s > 3 && s < stage.length - 3) ? 1 : 0;
    }
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; if (hidden[a] & hidden[b] & hidden[c] & hidden[d]) continue; I.push(a, c, b, b, c, d); }
    if (!I.length) continue;
    const g = new THREE.BufferGeometry();
    for (const [name, a, n] of /** @type {[string, Float32Array, number][]} */ ([['position', P, 3], ['normal', N, 3], ['aRoad', R, 4], ['aTrack', T, 3]])) g.setAttribute(name, new THREE.BufferAttribute(a, n));
    g.setIndex(I); g.computeBoundingSphere();
    tiles.push({ mesh: add(g, 'land'), centre: g.boundingSphere.center, r: g.boundingSphere.radius });
  }
  scene.add(group);
  return {
    group,
    update(eye) {
      for (const c of chunks) {
        const d = c.centre.distanceTo(eye) - (c.s1 - c.s0) / 2, near = d < FINE_ROAD;
        c.meshes.forEach((m, i) => { m.visible = d < quality.drawDistance; if (near) m.geometry.setDrawRange(0, c.fine[i]); else m.geometry.setDrawRange(c.fine[i], c.coarse[i]); });
      }
      // between walls of corn the land beside the road is out of sight after a few steps
      for (const t of tiles) t.mesh.visible = t.centre.distanceTo(eye) - t.r < 70;
    },
    dispose() { scene.remove(group); group.traverse((/** @type {any} */ o) => o.geometry?.dispose()); material.dispose(); earth.dispose(); },
  };
}
