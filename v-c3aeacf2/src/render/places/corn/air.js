// What is in the air over the field: crows that mind being driven at, swallows that do not, chaff from the harvester,
// and whatever the car tears off the plants it goes through.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp, damp, TAU } from '../../../core/math.js';
import { Kit, ball } from './workshop.js';
import { depthMaterial, litMaterial } from './light.js';

/** One shape, many of it, everything about each in `floats` numbers. */
function swarm(shape, most, attributes) {
  const g = new THREE.InstancedBufferGeometry(), floats = Object.values(attributes).reduce((a, b) => a + b, 0), data = new Float32Array(most * floats), buffer = new THREE.InstancedInterleavedBuffer(data, floats);
  for (const n of ['position', 'normal', 'color', 'uv']) if (shape.attributes[n]) g.setAttribute(n, shape.attributes[n]);
  g.setIndex(shape.index); buffer.setUsage(THREE.DynamicDrawUsage); let at = 0;
  for (const [name, n] of Object.entries(attributes)) { g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, n, at)); at += n; }
  g.instanceCount = 0;
  return { g, data, buffer, floats };
}

// ---------------------------------------------------------------- birds

/** Wings are told from the body by colour: r = how far out on the wing (0..1). */
function birdShape() {
  const k = new Kit(), w = (r) => [r, 0, 0];
  ball(k, 0, 0, 0, 0.055, 0.05, 0.16, w(0), undefined, 7, 5); ball(k, 0, 0.03, -0.17, 0.034, 0.034, 0.05, w(0), undefined, 6, 4); k.bar([0, 0.025, -0.20], [0, 0.018, -0.27], 0.014, 0.003, { sides: 4, colour: w(0) });
  k.quad([-0.02, 0, 0.12], [0.02, 0, 0.12], [0.06, 0, 0.30], [-0.06, 0, 0.30], undefined, w(0));
  for (const s of [-1, 1]) {
    const v = [[0.03, -0.08, 0], [0.03, 0.09, 0], [0.24, -0.11, 0.5], [0.24, 0.09, 0.5], [0.50, -0.02, 1], [0.50, 0.06, 1]].map(([x, z, r]) => k.vertex(s * x, 0.02, z, 0, 1, 0, 0, 0, w(r)));
    for (const [a, b, c] of [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4]]) k.i.push(v[a], v[b], v[c]);
  }
  return k.geometry();
}
const BIRD = {
  vertexHead: 'attribute vec3 color; attribute vec4 iAt; attribute vec4 iWing; varying vec3 vNorm; varying float vSwift;',
  // iAt: x y z yaw. iWing: lift of the wings (rad), folded 0..1, size (below 0: a swallow), bank
  vertex: /* glsl */ `
    float r = color.r, size = abs(iWing.z); vSwift = step(iWing.z, 0.0); vec3 q = position, n = normal;
    if (r > 0.0) { float s = sign(q.x), a = iWing.x * (0.5 + 0.5 * r); q = vec3(s * abs(q.x) * cos(a) * (1.0 - 0.80 * iWing.y), 0.02 + abs(position.x) * sin(a) * (1.0 - iWing.y), q.z + iWing.y * abs(q.x) * 0.62 + vSwift * r * r * 0.10); n = normalize(vec3(-s * sin(a), cos(a), 0.0)); }
    if (vSwift > 0.5 && q.z > 0.2) q.x *= 1.8;
    if (iWing.y > 0.5) { q.yz = turn(q.yz, -0.62); n.yz = turn(n.yz, -0.62); q.y += 0.10; if (position.z < -0.14 && r == 0.0) q.z -= 0.02; }      // sitting: chest up
    float cb = cos(iWing.w), sb = sin(iWing.w); q.xy = vec2(cb * q.x - sb * q.y, sb * q.x + cb * q.y);
    float c = cos(iAt.w), k = sin(iAt.w); q *= size; q = vec3(c * q.x + k * q.z, q.y, -k * q.x + c * q.z);
    worldPos = iAt.xyz + q; worldNormal = vec3(c * n.x + k * n.z, n.y, -k * n.x + c * n.z); vNorm = worldNormal;`,
  fragmentHead: 'varying vec3 vNorm; varying float vSwift;',
  fragment: /* glsl */ `vec3 n = normalize(vNorm), eye = normalize(uEye - vWorld); if (dot(n, eye) < 0.0) n = -n;
    vec3 colour = mix(vec3(0.016, 0.016, 0.020), mix(vec3(0.02, 0.025, 0.05), vec3(0.45, 0.36, 0.28), step(n.y, -0.2)), vSwift);
    gl_FragColor = vec4(colour * (sunColour() * max(dot(n, uSun), 0.0) + softLight(n)) + 0.05 * pow(max(dot(reflect(-eye, n), uSun), 0.0), 20.0) * sunColour(), 1.0);`,
};

function createBirds(ctx, light, field) {
  const { stage } = ctx, rng = new Rng(31), { survey } = stage, SWALLOWS = 9;
  /** @type {any[]} */
  const crows = [];
  const perch = (x, y, z) => crows.push({ x0: x, y0: y, z0: z, x, y, z, yaw: rng.range(0, TAU), way: rng.range(0, TAU), size: rng.range(0.95, 1.2), wait: rng.range(0, 0.5), nerve: rng.range(17, 27), phase: rng.range(0, 9), t: -1, v: 0 });
  for (const t of survey.things) {
    const y = field.ground(t.x, t.z), c = Math.cos(t.yaw), s = Math.sin(t.yaw), spot = (u, h, f) => perch(t.x + c * u - s * f, y + h, t.z - s * u - c * f);
    if (['marshal', 'helmet', 'codriver'].includes(t.what)) { spot(0.5, 1.53, 0); if (rng.chance(0.6)) spot(-0.42, 1.53, 0); } else if (t.what === 'tractor') spot(0, 1.44, 1.2); else if (t.what === 'cow') spot(0.05, 1.42, -0.1); else if (t.what === 'privy') spot(0.1, 2.4, 0); else if (t.what === 'sofa') spot(-0.4, 0.96, -0.35);
  }
  const { barn } = survey; if (barn) for (let i = 0; i < 7; i++) { const f = rng.range(-5.5, 5.5); perch(barn.x + Math.sin(barn.yaw) * f, field.ground(barn.x, barn.z) + 7.56, barn.z + Math.cos(barn.yaw) * f); }
  // and where there is something to eat: on the road
  for (const [s, many] of [[242, 5], [452, 6], [800, 5], [1120, 6]]) for (let i = 0; i < many; i++) { const at = Math.min(stage.n - 1, Math.round(s + rng.range(-5, 5))), lat = rng.range(-1.8, 1.8), x = stage.px[at] + Math.cos(stage.yaw[at]) * lat, z = stage.pz[at] - Math.sin(stage.yaw[at]) * lat; perch(x, stage.heightAt(x, z) + 0.07, z); }
  const { g, data, buffer, floats } = swarm(birdShape(), crows.length + SWALLOWS, { iAt: 4, iWing: 4 }), mesh = new THREE.Mesh(g, litMaterial(light, { ...BIRD, side: THREE.DoubleSide }));
  mesh.name = 'birds'; mesh.frustumCulled = false; mesh.renderOrder = 7;
  return {
    mesh,
    update(dt, time, run, eye) {
      const { pos, vel } = run.car, fast = Math.hypot(vel.x, vel.z); let n = 0;
      const put = (x, y, z, yaw, lift, fold, size, bank) => { data.set([x, y, z, yaw, lift, fold, size, bank], n++ * floats); };
      for (const c of crows) {
        const dx = c.x - pos.x, dz = c.z - pos.z, d = Math.hypot(dx, dz);
        if (c.t < 0) {
          if (d > 90) continue;
          if (d < c.nerve + fast * 0.45 && fast > 1.5) { c.wait -= dt; if (c.wait < 0) { c.t = 0; c.way = Math.atan2(-(dx / d + rng.range(-0.9, 0.9)), -(dz / d + rng.range(-0.9, 0.9))); } }
          put(c.x, c.y + 0.012 * Math.max(0, Math.sin(time * 1.9 + c.phase * 5)), c.z, c.yaw + 0.5 * Math.sin(Math.floor(time * 0.45 + c.phase) * 7.1), 0.15, 1, c.size, 0); continue;
        }
        if (c.t > 16) continue;
        c.t += dt; c.v = damp(c.v, 9.5, 1.6, dt); c.yaw += clamp(Math.atan2(Math.sin(c.way - c.yaw), Math.cos(c.way - c.yaw)), -5 * dt, 5 * dt); c.way += 0.12 * dt * Math.sin(c.phase * 9);
        c.x -= Math.sin(c.yaw) * c.v * dt; c.z -= Math.cos(c.yaw) * c.v * dt; c.y += dt * (3.4 * Math.exp(-c.t * 0.32) + 0.3);
        put(c.x, c.y, c.z, c.yaw, 0.12 + 0.85 * Math.sin(c.t * (c.t < 1.2 ? 24 : 15) + c.phase), 0, c.size, 0.2 * Math.sin(c.t * 2 + c.phase));
      }
      // swallows hunt low over the tassels, always somewhere ahead
      for (let i = 0; i < SWALLOWS; i++) {
        const a = i * 2.4, f = (t) => { const u = t * (0.36 + 0.03 * i) + a; return [Math.sin(u) * (17 + 2 * i) + Math.sin(u * 2.3 + i) * 7, 4.4 + 1.1 * Math.sin(u * 1.7 + i * 2) + 0.35 * i, Math.cos(u * 0.83 + i) * (19 + 2 * i) + Math.sin(u * 1.9) * 6]; };
        const p = f(time), q = f(time + 0.05), r = f(time + 0.1), yaw = Math.atan2(-(q[0] - p[0]), -(q[2] - p[2])), turn = Math.atan2(-(r[0] - q[0]), -(r[2] - q[2])) - yaw, beat = Math.sin(time * 0.7 + i) > -0.2;
        const x = Math.round(eye.x / 60) * 60 + p[0], z = Math.round(eye.z / 60) * 60 + p[2];
        put(x, field.ground(x, z) + p[1], z, yaw, beat ? 0.1 + 0.7 * Math.sin(time * 34 + i) : 0.05, 0, -0.62, clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * 9, -1.1, 1.1));
      }
      g.instanceCount = n; buffer.clearUpdateRanges(); buffer.addUpdateRange(0, n * floats); buffer.needsUpdate = true;
    },
    reset() { for (const c of crows) Object.assign(c, { x: c.x0, y: c.y0, z: c.z0, t: -1, v: 0, wait: rng.range(0, 0.5) }); },
  };
}

// ---------------------------------------------------------------- the harvester's exhaust

const QUAD = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
/** Straw and husks thrown out behind it and across the road, for ever. Nobody keeps count: where each one is follows from the time. */
const CHAFF = {
  vertexHead: 'attribute vec4 iSeed; uniform vec3 uFrom; uniform vec2 uBack; uniform vec2 uAcross; varying vec2 vAt; varying vec4 vSeed; varying float vAge;',
  vertex: /* glsl */ `
    float life = mix(2.2, 5.0, iSeed.x), age = fract(uTime / life + iSeed.y), t = age * life, soft = step(1.0, iSeed.w);
    float speed = mix(2.2, 6.5, iSeed.z), run = speed * (1.0 - exp(-0.75 * t)) / 0.75, spread = (iSeed.x - 0.5) * 1.8;
    vec2 xz = uFrom.xz + uBack * run + uAcross * ((0.9 + 2.2 * fract(iSeed.y * 7.0)) * t * 0.85 + spread * (0.4 + t * 0.5)) + 0.25 * vec2(sin(t * 3.0 + iSeed.x * 40.0), cos(t * 2.3 + iSeed.z * 40.0));
    float up = uFrom.y + 1.1 * t * fract(iSeed.z * 5.0) - mix(0.75, 0.10, soft) * t * t * (0.35 + 0.4 * iSeed.x) + 0.1 * sin(t * 5.0 + iSeed.y * 30.0);
    vec3 centre = vec3(xz.x, max(up, uFrom.y - 1.85), xz.y), look = normalize(uEye - centre), side = normalize(vec3(look.z, 0.0, -look.x)), high = cross(look, side);
    float a = iSeed.x * 40.0 + t * (4.0 + 9.0 * iSeed.z) * (1.0 - soft), size = soft > 0.5 ? 0.35 + 0.75 * t : mix(0.007, 0.019, iSeed.z);
    vec2 p = position.xy * size; p.x *= mix(mix(1.0, 3.4, step(0.45, iSeed.x)), 1.0, soft); p.y *= mix(0.35 + 0.65 * abs(cos(a * 1.7)), 1.0, soft); p = turn(p, a);
    worldPos = centre + side * p.x + high * p.y; worldNormal = vec3(0.0, 1.0, 0.0); vAt = position.xy; vSeed = iSeed; vAge = age;`,
  fragmentHead: 'varying vec2 vAt; varying vec4 vSeed; varying float vAge;',
  fragment: /* glsl */ `
    float s = max(dot(normalize(vWorld - uEye), uSun), 0.0), sun = sunReaches(1.4, fieldAt(vWorld.xz), 1.0); vec3 light = sunColour() * sun * (0.45 + 1.1 * s * s * s) + softLight(vec3(0.0, 1.0, 0.0)) * 0.8;
    #ifdef DUST
      float r = length(vAt), a = smoothstep(1.0, 0.1, r + 0.25 * sin(vAt.x * 5.0 + vSeed.x * 20.0) * sin(vAt.y * 4.0 + vSeed.y * 20.0)); a *= 0.20 * smoothstep(0.0, 0.08, vAge) * smoothstep(1.0, 0.35, vAge) * smoothstep(1.0, 4.0, distance(vWorld, uEye));
      if (a < 0.004) discard; gl_FragColor = vec4(vec3(0.62, 0.47, 0.25) * light, a);
    #else
      gl_FragColor = vec4(mix(vec3(0.50, 0.34, 0.12), vec3(0.80, 0.63, 0.32), vSeed.y) * light * 1.1, 1.0);
    #endif`,
};
function createChaff(ctx, light, field) {
  const { combine } = ctx.stage.survey, many = { low: 160, medium: 420, high: 800 }[ctx.quality.level], dusty = ctx.quality.level === 'low' ? 14 : 30, rng = new Rng(8), group = new THREE.Group();
  const back = new THREE.Vector2(Math.sin(combine.yaw), Math.cos(combine.yaw)), across = new THREE.Vector2(Math.cos(combine.yaw), -Math.sin(combine.yaw));
  const uniforms = { uFrom: { value: new THREE.Vector3(combine.x + back.x * 3.2, field.ground(combine.x, combine.z) + 1.95, combine.z + back.y * 3.2) }, uBack: { value: back }, uAcross: { value: across } };
  for (const [n, soft] of [[many, 0], [dusty, 1]]) {
    const { g, data } = swarm(QUAD(), n, { iSeed: 4 }); for (let i = 0; i < n; i++) data.set([rng.next(), rng.next(), rng.next(), soft], i * 4); g.instanceCount = n;
    const m = new THREE.Mesh(g, litMaterial(light, { ...CHAFF, uniforms, side: THREE.DoubleSide, defines: soft ? { DUST: 1 } : {}, more: soft ? { transparent: true, depthWrite: false } : {} }));
    m.name = soft ? 'chaff dust' : 'chaff'; m.frustumCulled = false; m.renderOrder = soft ? 950 : 8; group.add(m);
  }
  return { group, update(eye) { group.visible = Math.hypot(eye.x - combine.x, eye.z - combine.z) < 130; } };
}

// ---------------------------------------------------------------- torn off

/** A strip of leaf (colour r = 0) and a cob (r = 1) in one shape; every piece shows only one of the two. */
function scrapShape() {
  const k = new Kit();
  for (let i = 0; i < 3; i++) { const p = (t, x) => [x * 0.040 * (1 - t * t * 0.8), 0.10 * Math.sin(t * 3), (t - 0.5) * 0.5]; k.quad(p(i / 3, -1), p(i / 3, 1), p((i + 1) / 3, 1), p((i + 1) / 3, -1), undefined, [0, i / 3, 0]); }
  ball(k, 0, 0, 0, 0.030, 0.030, 0.115, [1, 0, 0], undefined, 8, 6);
  return k.geometry();
}
const SCRAP = {
  vertexHead: 'attribute vec3 color; attribute vec4 iFrom; attribute vec4 iSpeed; attribute vec3 iMore; varying vec3 vNorm; varying vec3 vDye;',
  // iFrom: x y z when. iSpeed: x y z, height of the ground. iMore: 1 = cob, seed, size
  vertex: /* glsl */ `
    float t = max(uTime - iFrom.w, 0.0), drag = mix(1.5, 0.15, iMore.x), g = mix(5.0, 9.8, iMore.x), k = (1.0 - exp(-drag * t)) / drag;
    vec3 p = iFrom.xyz + iSpeed.xyz * k; p.y -= g / drag * (t - k); float down = step(p.y, iSpeed.w + 0.03); p.y = max(p.y, iSpeed.w + 0.03);
    float spin = (iMore.y - 0.5) * 30.0 * min(t, 1.4) + iMore.y * 50.0, tip = (fract(iMore.y * 7.0) - 0.5) * 24.0 * min(t, 1.4) * (1.0 - down); vec3 q = position * iMore.z * step(abs(color.r - iMore.x), 0.5) * smoothstep(9.0, 8.0, t), n = normal;
    q.yz = turn(q.yz, tip); n.yz = turn(n.yz, tip); q.xz = turn(q.xz, spin); n.xz = turn(n.xz, spin);
    worldPos = p + q; worldNormal = n; vNorm = n; vDye = vec3(iMore.x, iMore.y, color.g);
    vec3 c = (uIntoCar * vec4(p, 1.0)).xyz; if (abs(c.x) < 0.95 && c.z > -0.95 && c.z < 2.05 && c.y > -0.1 && c.y < 1.62) worldPos = p;`,
  fragmentHead: 'varying vec3 vNorm; varying vec3 vDye;',
  fragment: /* glsl */ `vec3 n = normalize(vNorm), eye = normalize(uEye - vWorld); if (dot(n, eye) < 0.0) n = -n;
    vec3 colour = vDye.x > 0.5 ? mix(vec3(0.80, 0.50, 0.08), vec3(0.42, 0.36, 0.14), step(0.6, vDye.y)) : mix(vec3(0.15, 0.19, 0.04), vec3(0.52, 0.38, 0.16), smoothstep(0.25, 0.75, vDye.y));
    float sun = sunReaches(1.0, fieldAt(vWorld.xz), 1.0), front = dot(n, uSun);
    gl_FragColor = vec4(colour * (sunColour() * sun * (max(front, 0.0) + 0.9 * (1.0 - vDye.x) * max(-front, 0.0)) + softLight(n) * 0.7), 1.0);`,
};
function createScraps(ctx, light, field) {
  const most = { low: 90, medium: 260, high: 420 }[ctx.quality.level], { g, data, buffer, floats } = swarm(scrapShape(), most, { iFrom: 4, iSpeed: 4, iMore: 3 }), rng = new Rng(17);
  const material = litMaterial(light, { ...SCRAP, side: THREE.DoubleSide }), mesh = new THREE.Mesh(g, material); mesh.name = 'scraps'; mesh.frustumCulled = false; mesh.renderOrder = 7;
  if (ctx.quality.shadows) { mesh.castShadow = true; mesh.customDepthMaterial = depthMaterial(light, SCRAP); }
  let next = 0, last = -99;
  for (let i = 0; i < most; i++) data[i * floats + 3] = -99;
  return {
    mesh,
    /** @param {number[]} fallen x y z of every plant that has just gone down */
    update(time, run, fallen) {
      const { car } = run, v = car.vel, k = Math.min(1, Math.hypot(v.x, v.z) / 16), r = (a, b) => rng.range(a, b);
      if (k > 0.12) for (let i = 0; i < fallen.length; i += 3) for (let j = rng.chance(0.75 * k + 0.2) ? 2 : 1; j > 0; j--) {
        const cob = rng.chance(0.22) ? 1 : 0, x = fallen[i] + r(-0.2, 0.2), z = fallen[i + 2] + r(-0.2, 0.2);
        // up over the bonnet, or out to the sides
        data.set([x, fallen[i + 1] + r(0.7, 1.5), z, time - 0.02, v.x * r(0.35, 1.05) + r(-2.6, 2.6), r(1.6, 5.2) * (0.5 + 0.6 * k), v.z * r(0.35, 1.05) + r(-2.6, 2.6), field.ground(x + v.x * 0.5, z + v.z * 0.5), cob, rng.next(), cob ? r(0.85, 1.15) : r(0.6, 1.35)], next * floats);
        next = (next + 1) % most; last = time; buffer.clearUpdateRanges(); buffer.needsUpdate = true;
      }
      mesh.visible = time - last < 9.5; g.instanceCount = mesh.visible ? most : 0;
    },
    reset() { for (let i = 0; i < most; i++) data[i * floats + 3] = -99; buffer.needsUpdate = true; last = -99; },
  };
}

/** @param {import('../../../types').RenderCtx} ctx @param {import('./light.js').Light} light @param {any} crop createCrop() */
export function createAir(ctx, light, crop) {
  const group = new THREE.Group(), birds = createBirds(ctx, light, crop.field), scraps = createScraps(ctx, light, crop.field), chaff = ctx.stage.survey.combine ? createChaff(ctx, light, crop.field) : null;
  group.name = 'air'; group.add(birds.mesh, scraps.mesh); if (chaff) group.add(chaff.group); ctx.scene.add(group);
  return {
    update(dt, run, eye) { const time = light.uniforms.uTime.value; birds.update(dt, time, run, eye); scraps.update(time, run, crop.fallen); chaff?.update(eye); },
    reset() { birds.reset(); scraps.reset(); },
    dispose() { ctx.scene.remove(group); group.traverse((/** @type {any} */ o) => { o.geometry?.dispose(); o.material?.dispose(); o.customDepthMaterial?.dispose(); }); },
  };
}
