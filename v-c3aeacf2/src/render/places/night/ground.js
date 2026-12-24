// The lane: wet old tarmac with leaves stuck all over it, water standing in the ruts and right across it here and there,
// and the leaves of a hundred autumns beside it. The road mirrors what the headlights reach, the lamps and the gap in the crowns.
import * as THREE from '../../../../vendor/three.module.js';
import { buildRoad } from '../../world/road.js';
import { buildTerrain } from '../../world/terrain.js';
import { createNoiseTextures } from '../../world/textures.js';
import { YARD } from '../../../core/places/night.js';
import { LAMPS, nightMaterial } from './light.js';
import { CARPET, STUCK, STUFF } from './textures.js';

/** m. Nobody plants trees further away than this, and a bare hill in a flash of lightning would tell */
const LAND_ENDS = 72;
const FINE_ROAD = 45, AFTER_TREES = 20;

const PARS = /* glsl */ `
  uniform sampler2D uNoise; uniform highp sampler2DArray uLeaves; uniform highp sampler2DArray uRelief; uniform highp sampler2DArray uStuff;
  uniform vec4 uYardAt; uniform vec4 uYardTo; uniform vec3 uGap;
  varying vec4 vRoad; varying vec3 vN; varying vec2 vWater;
  vec4 noise4(vec2 p) { return texture2D(uNoise, p); }
  float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // rain on standing water: rings that spread and die, one drop per cell and beat
  vec2 rings(vec2 p, float size, float beat, float fade) {
    p /= size; vec2 cell = floor(p), f = p - cell; float clock = uClock * beat + hash2(cell) * 7.0, n = floor(clock), t = clock - n;
    vec2 at = 0.3 + 0.4 * vec2(hash2(cell + n * 1.7), hash2(cell.yx + n * 2.3 + 5.0)), d = f - at; float r = length(d) + 1e-4, w = (r - t * 0.42) * 34.0;
    return d / r * sin(w) * exp(-w * w * 0.10) * (1.0 - t) * fade;
  }
`;

const FRAGMENT = /* glsl */ `
  vec3 p = vWorld, n = normalize(vN), view = normalize(p - uEye);
  float away = distance(p, uEye), edge = vRoad.w, lat = vRoad.y;
  if (away > ${LAND_ENDS.toFixed(1)}) discard;             // from here on the sky knows what a wood looks like
  vec4 slow = noise4(p.xz / 19.0), mid = noise4(p.zx / 5.3 + 0.37), quick = noise4(p.xz / 1.3 + 0.71);
  vec2 uv = p.xz / 1.7;
  // the carpet twice, turned and stretched, so that nobody sees it repeat
  vec2 uv2 = mat2(0.788, 0.616, -0.616, 0.788) * uv * 0.83 + 0.37; float which = smoothstep(0.46, 0.54, mid.r + 0.25 * (quick.g - 0.5));
  vec4 leaf = mix(texture(uLeaves, vec3(uv, ${CARPET}.0)), texture(uLeaves, vec3(uv2, ${CARPET}.0)), which), rel = mix(texture(uRelief, vec3(uv, ${CARPET}.0)), texture(uRelief, vec3(uv2, ${CARPET}.0)), which);
  vec3 c = leaf.rgb * (0.62 + 0.85 * slow.g); vec2 tilt = (rel.xy - 0.5) * 1.7; float gloss = 0.28 + 0.3 * rel.z, water = 0.0;
  // needles of moss and bare wet earth where leaves do not hold: on the steep
  float steep = 1.0 - smoothstep(0.62, 0.90, n.y + 0.10 * (mid.g - 0.5) + 0.12 * (quick.r - 0.5)), moss = smoothstep(0.52, 0.66, mid.b + 0.35 * (quick.b - 0.5)) * smoothstep(0.2, 1.2, edge);
  vec3 earth = mix(vec3(0.052, 0.031, 0.018), vec3(0.030, 0.019, 0.012), quick.g) * (0.7 + 0.8 * quick.a);
  c = mix(c, earth, steep * 0.92); tilt = mix(tilt, (quick.rg - 0.5) * 1.1, steep * 0.8);
  c = mix(c, mix(vec3(0.030, 0.052, 0.012), vec3(0.075, 0.105, 0.020), quick.r) * (0.5 + 0.9 * quick.g), moss * (0.45 + 0.4 * steep)); gloss *= 1.0 - 0.6 * max(moss, steep);
  #ifdef YARD
    // long wet grass among the dead, and a path to the door of the chapel
    vec2 gate = p.xz - uYardAt.xz; float yu = dot(gate, uYardTo.xy), yv = dot(gate, uYardTo.zw), yard = smoothstep(${(YARD.half + 0.6).toFixed(1)}, ${(YARD.half - 0.4).toFixed(1)}, abs(yu)) * smoothstep(-0.2, 0.5, yv) * smoothstep(${(YARD.deep + 1).toFixed(1)}, ${(YARD.deep - 1).toFixed(1)}, yv);
    if (yard > 0.0) {
      vec3 blades = mix(vec3(0.026, 0.040, 0.012), vec3(0.070, 0.082, 0.026), quick.g) * (0.55 + 0.9 * noise4(p.xz * vec2(3.1, 2.3)).r); float path = smoothstep(0.85, 0.55, abs(yu) + 0.3 * (mid.r - 0.5));
      c = mix(c, mix(blades, vec3(0.085, 0.078, 0.068) * (0.5 + quick.b), path), yard * (0.55 + 0.35 * mid.g)); gloss = mix(gloss, 0.25, yard);
    }
  #endif
  #ifdef ROAD
    float track = exp(-pow((abs(lat) - 0.74) / 0.27, 2.0)), ragged = edge + 0.42 * (mid.g - 0.5) + 0.22 * (quick.r - 0.5);
    float road = 1.0 - smoothstep(-0.16, 0.10, ragged);                         // 1 = tarmac, 0 = the leaves have it
    if (road > 0.001) {
      vec4 tar = texture(uStuff, vec3(p.xz / 0.62, ${STUFF.tar}.0)); float patchy = smoothstep(0.40, 0.62, slow.b + 0.3 * (mid.a - 0.5));
      vec3 tc = mix(vec3(0.034, 0.035, 0.038), vec3(0.058, 0.056, 0.054), tar.a) * mix(0.72, 1.12, patchy) * (0.62 + 0.55 * tar.b); vec2 tt = (tar.xy - 0.5) * 0.62;
      // cracks with moss in them, along the crown
      float seam = smoothstep(0.035, 0.0, abs(lat - 0.10 + 0.30 * (noise4(vec2(vRoad.x / 9.0, 0.3)).r - 0.5))) * smoothstep(0.45, 0.6, slow.r); tc = mix(tc, vec3(0.020, 0.030, 0.010), 0.8 * seam);
      // leaves: single ones everywhere, drifts on the crown and along the edges, few where the wheels run
      vec4 one = texture(uLeaves, vec3(uv, ${STUCK}.0)), two = texture(uLeaves, vec3(uv2 * 1.13, ${STUCK}.0)); float many = smoothstep(0.30, 0.78, slow.g * 0.55 + mid.a * 0.55 + 0.42 * smoothstep(-0.95, -0.15, edge) - 0.34 * track + 0.14 * exp(-lat * lat * 5.0));
      float drift = smoothstep(0.80, 0.97, many + 0.35 * (quick.b - 0.5));
      float a = one.a * smoothstep(0.02, 0.10, many), b = two.a * smoothstep(0.40, 0.48, many);
      vec3 stuck = mix(one.rgb, two.rgb, b); float on = max(a, b); vec2 st = ((b > a ? texture(uRelief, vec3(uv2 * 1.13, ${STUCK}.0)) : texture(uRelief, vec3(uv, ${STUCK}.0))).xy - 0.5) * 0.8;
      // water: in the ruts, in the hollows, and wherever the route says there is a lot of it
      float film = smoothstep(0.52, 0.72, 0.45 * track + 0.62 * mid.b + 0.28 * slow.a - 0.14); water = max(film * 0.9, smoothstep(0.25, 0.75, vWater.x + 0.25 * (quick.r - 0.5)));
      float deep = smoothstep(0.35, 0.9, vWater.x); on *= 1.0 - 0.75 * deep; drift *= 1.0 - deep;
      tc = mix(tc, tc * 0.78, water); tc = mix(tc, vec3(0.030, 0.024, 0.015), deep * 0.8); tt *= 1.0 - water;
      tc = mix(tc, stuck * 1.12, on); tt = mix(tt, st, on); float tg = mix(mix(0.62, 1.0, water), 0.66, on);
      water *= 1.0 - on;
      road *= 1.0 - drift * 0.9;
      c = mix(c, tc, road); tilt = mix(tilt, tt, road); gloss = mix(gloss, tg, road); water *= road;
    }
    if (vWater.x > 0.02 && road < 0.999) { float w = smoothstep(0.2, 0.6, vWater.x) * (1.0 - road); water = max(water, w * 0.8); gloss = mix(gloss, 1.0, w); }
  #endif
  // relief dies away with distance, or it would glitter
  float calm = 1.0 / (1.0 + away * away * 0.0011);
  vec3 bent = normalize(n + vec3(-tilt.x, 0.0, -tilt.y) * calm);
  leanIn = 0.16;
  gl_FragColor = vec4(night(p, bent, c, 0.0, 2.0), 1.0);
  float wet = shadeSeen;
  #ifdef ROAD
    if (gloss > 0.4) {
      vec2 rip = vec2(0.0); float close = 1.0 - smoothstep(9.0, 26.0, away);
      if (close > 0.0) rip = (rings(p.xz, 0.31, 1.9, close) + rings(p.zx + 3.7, 0.23, 2.3, close) + rings(p.xz * vec2(-1.0, 1.0) + 8.1, 0.47, 1.5, close)) * 0.16;
      rip += (noise4(p.xz * 0.9 + vec2(uClock * 0.05, 0.0)).rg - 0.5) * 0.035 * (1.0 - 0.6 * water);
      vec3 m = normalize(vec3(n.x, n.y, n.z) + vec3(-tilt.x, 0.0, -tilt.y) * calm * (1.0 - water) * 0.55 + vec3(rip.x, 0.0, rip.y));
      vec3 r = reflect(view, m); r.y = abs(r.y) + 0.004;
      float f = 0.02 + 0.98 * pow(1.0 - clamp(dot(-view, m), 0.0, 1.0), 5.0); f *= mix(0.42, 1.0, water) * smoothstep(0.35, 0.8, gloss);
      // what stands where the mirrored ray leaves the lane: trunks and leaves, as bright as the beams make them
      vec2 right = vec2(cos(vRoad.z), -sin(vRoad.z)), along = vec2(-right.y, right.x); float side = dot(r.xz, right);
      float t = min((3.7 - sign(side) * lat) / max(abs(side), 0.045), 30.0); vec3 q = p + r * t; float at = dot(q.xz, along) + side * 3.0;
      float trunk = smoothstep(0.50, 0.60, noise4(vec2(at * 0.085, 0.21 + 0.004 * q.y)).r + 0.10 * (noise4(vec2(at * 0.31, 0.7)).g - 0.5)), leafy = noise4(vec2(at * 0.11, q.y * 0.09)).b;
      vec3 seen = beam(q) * 0.3183 * mix(vec3(0.020, 0.013, 0.007) + vec3(0.09, 0.045, 0.012) * smoothstep(0.45, 0.7, leafy), vec3(0.125, 0.105, 0.080), trunk);
      // the night between the crowns
      float gap = smoothstep(0.30, 0.62, r.y * 1.25 + 0.55 * (noise4(vec2(at * 0.045, r.y * 0.8)).a - 0.5) - 0.35 * abs(side)); seen += (uGap + uFlash * 0.16) * gap;
      // lamps draw long streaks toward you
      for (int i = 0; i < ${LAMPS}; i++) { vec3 d = uWarmAt[i].xyz - p; float l = length(d); d /= l; vec2 flat2 = normalize(r.xz + 1e-5); float across = dot(d.xz, vec2(-flat2.y, flat2.x)), up = r.y - d.y; if (dot(d.xz, flat2) > 0.0) seen += uWarm[i] * 0.55 * exp(-across * across * mix(500.0, 1500.0, water) - up * up * mix(9.0, 30.0, water)) / (1.0 + l * 0.05); }
      gl_FragColor.rgb = mix(gl_FragColor.rgb * (1.0 - 0.5 * f * water), seen, f) + glint(p, m, view, mix(24.0, 180.0, water)) * 0.05 * gloss;
      // a wet thing that happens to face the lamps answers
      gl_FragColor.rgb += beam(p) * wet * pow(clamp(dot(bent, normalize(uLampAt[0] - p + vec3(0.0, 1.2, 0.0))), 0.0, 1.0), 5.0) * 0.045 * (1.0 - water) * gloss;
    }
  #else
    gl_FragColor.rgb += beam(p) * wet * pow(clamp(dot(bent, normalize(uLampAt[0] - p + vec3(0.0, 1.4, 0.0))), 0.0, 1.0), 7.0) * 0.030 * gloss;
  #endif
`;

/**
 * @param {import('../../../types').RenderCtx} ctx @param {{ leaves: any, stuff: any }} maps
 */
export function createGround(ctx, maps) {
  const { scene, stage, quality } = ctx, group = new THREE.Group(); group.name = 'ground';
  const [noise, bumps] = createNoiseTextures(); bumps.dispose();
  const { yard } = stage.survey, shared = {
    uNoise: { value: noise }, uLeaves: { value: maps.leaves.colour }, uRelief: { value: maps.leaves.relief }, uStuff: { value: maps.stuff }, uGap: { value: new THREE.Color(0.010, 0.017, 0.034) },
    uYardAt: { value: new THREE.Vector4(yard.x, yard.y, yard.z, 0) }, uYardTo: { value: new THREE.Vector4(yard.ux, yard.uz, yard.vx, yard.vz) },
  };
  const material = (road, water) => nightMaterial(scene, {
    defines: { ...(road ? { ROAD: 1 } : {}), YARD: 1 }, uniforms: shared,
    vertexHead: `varying vec4 vRoad; varying vec3 vN; varying vec2 vWater; attribute vec4 aMixB; ${road ? 'attribute vec4 aRoad;' : 'attribute float aEdge;'}`,
    // the forest's mud is lumpy; water lies flat, so its lumps are taken out again
    vertex: `worldPos = position; worldNormal = normal; vN = normal; ${road ? 'vRoad = aRoad;' : 'vRoad = vec4(0.0, 9.0, 0.0, aEdge);'} vWater = vec2(0.0); ${water ? 'vWater = vec2(aMixB.z, 1.0); worldPos.y -= (aMixB.w - 0.5) / 5.0;' : ''}`,
    fragmentHead: PARS, fragment: FRAGMENT,
  });
  const mats = { road: material(true, false), water: material(true, true), land: material(false, false) };
  const add = (geometry, mat, name) => { const m = new THREE.Mesh(geometry, mat); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = AFTER_TREES; group.add(m); return m; };
  const chunks = buildRoad(stage).map((c) => ({ ...c, centre: c.core.boundingSphere.center, meshes: c.mud ? [add(c.core, mats.water, 'water')] : [add(c.core, mats.road, 'road'), add(c.verge, mats.road, 'verge')] }));
  const tiles = buildTerrain(stage).map((g) => ({ mesh: add(g, mats.land, 'land'), centre: g.boundingSphere.center, r: g.boundingSphere.radius }));
  scene.add(group);
  const eye = new THREE.Vector3(), far = quality.level === 'low' ? 56 : LAND_ENDS;
  return {
    group, noise,
    update(dt, run, view, camera) {
      if (camera) eye.setFromMatrixPosition(camera.matrixWorld);
      for (const c of chunks) {
        const d = Math.max(0, c.centre.distanceTo(eye) - (c.s1 - c.s0) / 2), near = d < FINE_ROAD;
        c.meshes.forEach((m, i) => { m.visible = d < far; if (near) m.geometry.setDrawRange(0, c.fine[i]); else m.geometry.setDrawRange(c.fine[i], c.coarse[i]); });
      }
      for (const t of tiles) t.mesh.visible = t.centre.distanceTo(eye) - t.r < far;
    },
    dispose() {
      scene.remove(group); group.traverse((/** @type {any} */ o) => { if (o.isMesh) o.geometry.dispose(); });
      for (const m of Object.values(mats)) m.dispose(); noise.dispose();
    },
  };
}
