// What people have carried into the forest for the day: arches, tape, bales, banners, a van full of sausages.
// And the people. Everything stands where stage.props says.
import * as THREE from '../../vendor/three.module.js';
import { Rng } from '../core/math.js';
import { ALL } from '../core/stages/index.js';
import { shadeOf, litMaterial } from './forest/shade.js';
import { SURFACE_GLSL } from './forest/trees.js';
import { barkTextures, BARK } from './forest/bark.js';
import { createLogs } from './forest/litter.js';
import { STRIDE } from './forest/cells.js';
import { propTextures } from './props/paint.js';
import { Kit, tint } from './props/kit.js';
import { Cloth, clothMaterials } from './props/cloth.js';
import { gantry, bale, cone, cabin, van, stake, limeLine } from './props/things.js';
import { createPeople } from './props/people.js';

const PLAIN = {
  head: 'attribute vec3 color; varying vec2 vPaintUv; varying vec3 vNormalW; varying vec3 vDye;',
  body: 'worldPos = (modelMatrix * vec4(position, 1.0)).xyz; worldNormal = normal; vNormalW = normal; vPaintUv = uv; vDye = color;',
};
const PAINTED = /* glsl */ `
  uniform sampler2D uPaint; uniform float uGloss; varying vec2 vPaintUv; varying vec3 vNormalW; varying vec3 vDye;
  Surface paintedSurface() { Surface s; s.colour = texture2D(uPaint, vPaintUv).rgb * vDye; s.normal = normalize(vNormalW); s.shade = 1.0; s.glow = 0.0; s.alpha = 1.0; return s; }`;
// painted metal and glass: a soft sky reflection and a hot spot where the sun is
const GLOSS = /* glsl */ `
  vec3 toEye = normalize(uEye - vWorld), mirror = reflect(-toEye, s.normal); float edge = pow(1.0 - max(dot(toEye, s.normal), 0.0), 4.0);
  vec3 seen = mix(vec3(0.05, 0.055, 0.04), vec3(0.62, 0.66, 0.68), smoothstep(-0.05, 0.55, mirror.y + 0.12 * sin(mirror.x * 9.0) * sin(mirror.z * 7.0)));
  gl_FragColor.rgb += uGloss * (0.05 + 0.6 * edge) * seen + uGloss * pow(max(dot(mirror, uSun), 0.0), 90.0) * 2.2 * sunReaches(1.0, 1.0) * sunColour();`;

/** Lime thrown down across the road, half of it already driven away. uv = metres. */
const CHALK = {
  fragmentHead: /* glsl */ `
    varying vec2 vPaintUv; varying vec3 vNormalW; varying vec3 vDye;
    float grit(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); float n = dot(i, vec2(1.0, 57.0)); return mix(mix(hash1(n), hash1(n + 1.0), f.x), mix(hash1(n + 57.0), hash1(n + 58.0), f.x), f.y); }`,
  fragment: /* glsl */ `
    vec2 p = vPaintUv; float worn = 0.45 * grit(p * 9.0) + 0.35 * grit(p * 31.0 + 7.0) + 0.20 * grit(p * 90.0);
    float tracks = exp(-pow((abs(p.x) - 0.72) / 0.22, 2.0)), edge = smoothstep(0.0, 0.05, vDye.y) * smoothstep(1.0, 0.95, vDye.y);
    if (worn + 0.30 * edge - 0.20 * tracks < 0.52) discard;
    float tile = vDye.z < 0.5 ? 1.0 : mod(floor(p.x / 0.3 + 40.0) + floor(p.y / 0.3 + 40.0), 2.0);
    Surface s; s.colour = mix(vec3(0.030, 0.028, 0.026), vec3(0.66, 0.64, 0.58), tile) * (0.75 + 0.4 * grit(p * 60.0)); s.normal = normalize(vNormalW); s.shade = 1.0; s.glow = 0.0; s.alpha = 1.0;
    gl_FragColor = vec4(shine(s, 0.0, 1.0, 1.0), 1.0);`,
};

/** Look for a spot near (x, z) where a thing this long and wide does not have a tree growing through it. */
function settle(stage, p, wide, long, away, reach) {
  const near = [], c = Math.cos(p.yaw), s = Math.sin(p.yaw), half = wide / 2, pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  stage.locate(p.x, p.z, p.s, pos); const side = Math.sign(pos.lat) || 1, rx = Math.cos(pos.yaw) * side, rz = -Math.sin(pos.yaw) * side, fx = -Math.sin(pos.yaw), fz = -Math.cos(pos.yaw);
  const free = (x, z) => { for (let v = -long / 2; v <= long / 2 + 0.01; v += Math.min(0.8, long / 4)) for (let u = -half; u <= half + 0.01; u += Math.max(0.3, Math.min(0.8, half))) if (stage.treesNear(x + c * u + s * v, z - s * u + c * v, 0.25, near).length) return false; return true; };
  let best = null;
  for (let a = 0; a <= away + 0.01; a += 0.35) for (let k = 0; k <= reach + 0.01; k += 0.5) for (const d of k ? [k, -k] : [0]) {
    const cost = a * 1.3 + Math.abs(d); if (best && cost >= best.cost) continue;
    const x = p.x + rx * a + fx * d, z = p.z + rz * a + fz * d; if (free(x, z)) best = { x, z, cost };
  }
  const at = best || p; return { x: at.x, z: at.z, y: stage.heightAt(at.x, at.z), clear: !!best };
}

/**
 * @param {import('../types').RenderCtx} ctx
 * @returns {import('../types').RenderModule & { group: any, people: any, stats: () => any }}
 */
export function createProps(ctx) {
  const { renderer, scene, quality, stage } = ctx, began = performance.now(), level = quality.level;
  // bark is only for piles of logs, and costs half a second
  const shade = shadeOf(scene), paint = propTextures(renderer, level, `STAGE ${String(ALL.findIndex((s) => s.id === stage.id) + 1).padStart(2, '0')}  -  ${stage.name}`), bark = stage.props.some((p) => p.kind === 'logs') ? barkTextures(renderer, level) : null;
  const group = new THREE.Group(); group.name = 'props'; group.matrixAutoUpdate = false;
  const rng = new Rng(stage.props.length * 101 + 9);

  const solid = (map, gloss) => litMaterial(shade, { vertexHead: PLAIN.head, vertex: PLAIN.body, fragmentHead: SURFACE_GLSL + PAINTED, fragment: `Surface s = paintedSurface(); gl_FragColor = vec4(shine(s, 1.5, 0.95, 2.0), 1.0); ${gloss ? GLOSS : ''}`, uniforms: { uPaint: { value: map }, uGloss: { value: gloss } } });
  const dull = solid(paint.atlas, 0), shiny = solid(paint.atlas, 1), boards = solid(paint.boards, 0), cloth = clothMaterials(shade, paint.atlas);
  const chalk = litMaterial(shade, { vertexHead: PLAIN.head, vertex: PLAIN.body, fragmentHead: SURFACE_GLSL + CHALK.fragmentHead, fragment: CHALK.fragment });
  chalk.polygonOffset = true; chalk.polygonOffsetFactor = -2; chalk.polygonOffsetUnits = -6;
  const add = (geometry, material, name, shadow, depth) => {
    const m = new THREE.Mesh(geometry, material); m.name = name; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = shadow && quality.shadows; if (depth) m.customDepthMaterial = depth;
    group.add(m); return m;
  };

  // props that stand together become one mesh
  const placed = stage.props.filter((p) => p.kind !== 'marshal' && p.kind !== 'spectator').sort((a, b) => a.s - b.s);
  /** @type {import('../types').Prop[][]} */
  const camps = [];
  for (const p of placed) { const last = camps[camps.length - 1]; if (last && p.s - last[last.length - 1].s < 45) last.push(p); else camps.push([p]); }
  const pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, mid = { x: 0, y: 0, z: 0, yaw: 0, curv: 0, width: 0, sight: 0 }, logRows = [];
  /** a point beside the road */
  const beside = (s, lat) => { stage.at(s, mid); const x = mid.x + Math.cos(mid.yaw) * lat, z = mid.z - Math.sin(mid.yaw) * lat; return [x, stage.heightAt(x, z), z]; };

  for (const camp of camps) {
    const kit = new Kit(), gloss = new Kit(), sign = new Kit(), lime = new Kit(), wind = new Cloth();
    for (const p of camp) {
      const here = (fn, k = kit, y = p.y, x = p.x, z = p.z) => k.at(x, y, z, fn, { yaw: p.yaw });
      if (p.kind === 'start' || p.kind === 'finish') {
        const which = p.kind, span = p.len || 7.5, half = span / 2;
        const drop = [beside(p.s, -half)[1] - p.y, beside(p.s, half)[1] - p.y];
        here(() => here(() => gantry(kit, sign, span, which, drop), sign));
        const top = 3.95, a = beside(p.s, -half - 0.05), b = beside(p.s, half + 0.05), dyes = [0xb3271c, 0xe0a63a, 0x2d5f61, 0xe6dcc2, 0x3d5a80].map((c) => tint(c));
        wind.bunting([a[0], p.y + drop[0] + top, a[2]], [b[0], p.y + drop[1] + top, b[2]], 0.28, dyes, p.seed);
        limeLine(lime, stage, p.s, which === 'finish');
        // printed banners on the outside of the tape, where the crew sees them from the line
        const skins = ['bannerA', 'bannerC', 'bannerB', 'bannerD'];
        [[4, 1], [4.6, -1], [9.5, 1], [10.2, -1]].forEach(([ds, side], i) => {
          const lat = side * (half + 1.05), q0 = beside(p.s + ds, lat), q1 = beside(p.s + ds + 2.5, lat);
          wind.banner(side > 0 ? q0 : q1, side > 0 ? q1 : q0, 0.28, 0.46, skins[i], p.seed + i);
          for (const q of [q0, q1]) stake(kit, q[0], q[1], q[2], 0.86, p.seed + i);
        });
      } else if (p.kind === 'tape') {
        stage.locate(p.x, p.z, p.s, pos);
        const len = p.len || 10, n = Math.max(2, Math.round(len / 3)), knots = [];
        for (let i = 0; i <= n; i++) { const q = beside(p.s + (len * i) / n + (i && i < n ? rng.range(-0.35, 0.35) : 0), pos.lat + rng.range(-0.08, 0.08)); stake(kit, q[0], q[1], q[2], 0.98, p.seed + i); knots.push([q[0], q[1] + 0.88 + rng.range(-0.04, 0.05), q[2]]); }
        for (let i = 0; i < n; i++) wind.tape(knots[i], knots[i + 1], p.seed + i * 7);
      } else if (p.kind === 'flag') {
        stage.locate(p.x, p.z, p.s, pos); const y = p.y;
        kit.bar([p.x, y - 0.3, p.z], [p.x, y + 4.1, p.z], 0.022, 0.012, { sides: 7, colour: tint(0xd8d4c8) });
        wind.flag(p.x, p.z, y + 1.55, y + 4.02, 0.72, p.seed % 2 ? 'flagA' : 'flagB', p.seed);
      } else if (p.kind === 'bale') here(() => { bale(kit, p.seed); if (p.seed % 5 === 0) kit.at(0.12, 0.45, 0.02, () => bale(kit, p.seed + 1), { yaw: 0.16 }); });
      else if (p.kind === 'cone') here(() => cone(kit));
      else if (p.kind === 'cabin') { const q = settle(stage, p, 4.6, 5.2, 3.5, 4); here(() => cabin(kit, p.seed), kit, q.y, q.x, q.z); }
      else if (p.kind === 'van') { const q = settle(stage, p, 2.0, 4.8, 3.5, 5); here(() => here(() => van(kit, gloss), gloss, q.y, q.x, q.z), kit, q.y, q.x, q.z); }
      else if (p.kind === 'logs') {
        const q = settle(stage, p, 1.5, 3.4, 3, 6); if (!q.clear) continue;
        const r = rng.range(0.115, 0.165), long = rng.range(2.6, 3.4), base = 5, wood = rng.pick([BARK.spruce, BARK.pine, BARK.birch]), fx = -Math.sin(p.yaw) * long / 2, fz = -Math.cos(p.yaw) * long / 2, cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw);
        const slope = Math.atan2(stage.heightAt(q.x + fx, q.z + fz) - stage.heightAt(q.x - fx, q.z - fz), long);
        for (let row = 0; row < 4; row++) for (let i = 0; i < base - row; i++) {
          if (row === 3 && rng.chance(0.4)) continue;
          const off = (i - (base - row - 1) / 2) * r * 2.04, slip = rng.gauss() * 0.07;
          logRows.push([q.x + cx * off + fx * slip, q.y + row * r * 1.74 - 0.02, q.z + cz * off + fz * slip, p.yaw + rng.gauss() * 0.012, long * rng.range(0.96, 1.03), r * rng.range(0.88, 1.06), slope, rng.next() * 0.999 + 10 * wood + 100]);
        }
        for (const e of [-1, 1]) for (const f of [-0.6, 0.6]) stake(kit, q.x + cx * e * (base * r + 0.05) + fx * f, q.y, q.z + cz * e * (base * r + 0.05) + fz * f, 0.72, p.seed);
      }
    }
    if (!kit.empty) add(kit.geometry(), dull, 'camp', true);
    if (!gloss.empty) add(gloss.geometry(), shiny, 'van', true);
    if (!sign.empty) add(sign.geometry(), boards, 'boards', true);
    if (!lime.empty) { const m = add(lime.geometry(), chalk, 'chalk', false); m.renderOrder = 6; }
    if (!wind.empty) add(wind.geometry(), cloth.lit, 'cloth', true, cloth.depth);
  }
  const logs = bark && createLogs(shade, bark, new THREE.Vector2(110, 130), level === 'low' ? 8 : 12, Math.max(1, logRows.length), quality.shadows);
  const flat = new Float32Array(logRows.length * STRIDE); logRows.forEach((r, i) => flat.set(r, i * STRIDE));
  if (logs) group.add(logs.mesh);
  const people = createPeople(ctx, shade); group.add(people.mesh);
  scene.add(group);
  /** @type {any[]} everything that never moves */
  const still = group.children.filter((m) => m !== people.mesh && m !== logs?.mesh);

  const built = performance.now() - began, eye = new THREE.Vector3();
  let lastLogs = -1;
  return {
    group, people,
    update(dt, run, view, camera) {
      if (camera) eye.setFromMatrixPosition(camera.matrixWorld); else eye.set(run.car.pos.x, run.car.pos.y + 1, run.car.pos.z);
      // harmless if the forest does the same: they share one set of values
      shade.uniforms.uEye.value.copy(eye); shade.uniforms.uTime.value = view ? view.time : shade.uniforms.uTime.value + dt;
      shade.measure(renderer, scene);
      people.update(dt, run, eye);
      // log piles come in clumps of ten: just take the ones close by
      const key = Math.round(eye.x / 8) * 4096 + Math.round(eye.z / 8);
      if (logs && key !== lastLogs) { lastLogs = key; logs.clear(); for (let i = 0; i < logRows.length; i++) if ((logRows[i][0] - eye.x) ** 2 + (logRows[i][2] - eye.z) ** 2 < 140 * 140) logs.add(flat, i); logs.commit(); }
      for (const m of still) m.visible = m.geometry.boundingSphere.center.distanceTo(eye) - m.geometry.boundingSphere.radius < Math.min(quality.drawDistance, 230);
    },
    reset() { people.reset(); },
    stats: () => ({ builtMs: Math.round(built), textureMB: +(paint.bytes / 1e6).toFixed(1), meshes: group.children.length, triangles: still.reduce((t, m) => t + m.geometry.index.count / 3, 0), person: people.mesh.geometry.index.count / 3 }),
    dispose() {
      scene.remove(group); for (const m of still) m.geometry.dispose();
      for (const m of [dull, shiny, boards, chalk, cloth.lit, cloth.depth]) m.dispose();
      people.dispose(); if (logs) { logs.dispose(); logs.mesh.material.dispose(); } paint.boards.dispose(); paint.atlas.dispose(); bark?.dispose();
    },
  };
}
