// Weather that lies across the road, and that you drive into: a wall of dust, a wall of snow. What it does to the road is Place.fronts;
// how thick it is anywhere is stage.front(s), and everything here goes by that. How it looks is `front` in the look of a place.
//   the wall     a few sheets round the stretch it covers, seen from outside only. It lets you through as you get there
//   the air      fog, light and the whole sky change with stage.front(run.s), so a restart is a clear day at once
//   what flies   veils that pass, lines that come at the windscreen, and snakes of sand or snow that cross the road
// All colours are what is on the screen in the end, like those of the fog.
import * as THREE from '../../vendor/three.module.js';
import { lerp, Rng, smoothstep } from '../core/math.js';
import { LOOK } from './look.js';
import { shadeOf } from './forest/shade.js';
import { fbm } from './world/noise.js';

const FAR = 85;                 // m: past this there is only the storm
const CELL = 14;                // m between two points of the wall

/** Two kinds of noise that tile: big lumps, small lumps */
function noiseSheet() {
  const n = 256, a = fbm(n, 5, 5, 901), b = fbm(n, 14, 4, 902), data = new Uint8Array(n * n * 4);
  const even = (f) => { let lo = Infinity, hi = -Infinity; for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return (v) => (255 * (v - lo)) / (hi - lo); }, ea = even(a), eb = even(b);
  for (let i = 0; i < n * n; i++) { data[i * 4] = ea(a[i]); data[i * 4 + 1] = eb(b[i]); data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/**
 * The country that belongs to this stretch of road and to no other, not more than `reach` metres from it: its rim, and the same again so many metres further in.
 * Halfway between two stretches the nearer one wins, so the wall always stands straight across the road where it begins.
 * @param {import('../types').Stage} stage @param {number[]} insets @returns {number[][][][]} for each of them closed lines
 */
function rimsOf({ px, pz, n }, a, b, reach, insets) {
  const mine = [], others = [];
  for (let i = 0; i < n; i += 7) (i >= a && i <= b ? mine : others).push([px[i], pz[i]]);
  const x0 = Math.min(...mine.map((p) => p[0])) - reach - 2 * CELL, z0 = Math.min(...mine.map((p) => p[1])) - reach - 2 * CELL;
  const w = Math.ceil((Math.max(...mine.map((p) => p[0])) + reach + 2 * CELL - x0) / CELL) + 1, h = Math.ceil((Math.max(...mine.map((p) => p[1])) + reach + 2 * CELL - z0) / CELL) + 1;
  const near = (list, x, z) => { let d = Infinity; for (const p of list) d = Math.min(d, (p[0] - x) ** 2 + (p[1] - z) ** 2); return Math.sqrt(d); };
  const field = new Float32Array(w * h).map((_, g) => { const x = x0 + (g % w) * CELL, z = z0 + Math.floor(g / w) * CELL, d = near(mine, x, z); return Math.min(near(others, x, z), reach) - d; });
  return insets.map((inset) => linesOf(field.map((v) => v - inset), w, h, x0, z0));
}
/** Where a field crosses zero, as smooth closed lines. */
function linesOf(f, w, h, x0, z0) {
  // walk round every cell the rim goes through. A piece joins the next one where they leave the cell
  const next = new Map(), key = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const at = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], v = at.map(([p, q]) => f[q * w + p]), cuts = [];
    for (let k = 0; k < 4; k++) { const m = (k + 1) % 4; if (v[k] > 0 === v[m] > 0) continue; const t = v[k] / (v[k] - v[m]); cuts.push({ out: v[k] > 0, p: [x0 + lerp(at[k][0], at[m][0], t) * CELL, z0 + lerp(at[k][1], at[m][1], t) * CELL] }); }
    for (let k = 0; k < cuts.length; k += 2) { const [c, d] = [cuts[k], cuts[k + 1]], [from, to] = c.out ? [c.p, d.p] : [d.p, c.p]; next.set(key(from), { from, to }); }
  }
  const loops = [];
  while (next.size) {
    let [k, e] = next.entries().next().value; const loop = [];
    while (e) { loop.push(e.from); next.delete(k); k = key(e.to); e = next.get(k); }
    if (loop.length > 12) loops.push(loop);
  }
  return loops.map((l) => { let q = l; for (let pass = 0; pass < 24; pass++) q = q.map((p, i) => { const a1 = q[(i + q.length - 1) % q.length], b1 = q[(i + 1) % q.length]; return [(a1[0] + 2 * p[0] + b1[0]) / 4, (a1[1] + 2 * p[1] + b1[1]) / 4]; }); return q; });
}

/** The wall itself: every sheet stands further in than the one before and is higher. */
function buildWall(stage, front, look, sheets) {
  const P = [], N = [], A = [], I = [], rows = 7, rims = rimsOf(stage, front.from + 0.55 * front.come, front.to - 0.5 * front.go, look.reach, Array.from({ length: sheets }, (_, k) => (k * look.reach * 0.5) / sheets));
  for (let k = 0; k < sheets; k++) for (const loop of rims[k]) {
    const n = loop.length, first = P.length / 3; let u = 0;
    let len = 0; for (let i = 0; i < n; i++) len += Math.hypot(loop[(i + 1) % n][0] - loop[i][0], loop[(i + 1) % n][1] - loop[i][1]);
    // it has to meet itself again: a whole number of times round the noise
    const fit = (Math.max(1, Math.round(len / 512)) * 512) / len;
    for (let i = 0; i <= n; i++) {
      const p = loop[i % n], a = loop[(i + n - 4) % n], b = loop[(i + 4) % n], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, nx = tz / l, nz = -tx / l;
      const foot = Math.min(stage.heightAt(p[0], p[1]), 12) - 22;
      for (let j = 0; j <= rows; j++) {
        const v = j / rows, lean = 16 * (1 - v) ** 2 - 10 * v, high = look.high * lerp(0.42, 1, k / (sheets - 1));
        P.push(p[0] + nx * lean, foot + v * (high - foot), p[1] + nz * lean); N.push(nx, 0, nz); A.push(u * fit, v * (high - foot) + foot, high, k);
      }
      u += Math.hypot(loop[(i + 1) % n][0] - p[0], loop[(i + 1) % n][1] - p[1]);
      if (i < n) for (let j = 0; j < rows; j++) { const q = first + i * (rows + 1) + j, r = q + rows + 1; I.push(q, q + 1, r, r, q + 1, r + 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aWall', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I);
  return g;
}

/** What crosses the road at ankle height: a ribbon that lies on the ground. */
function buildSnakes(stage, front) {
  const P = [], A = [], I = [], lats = [-17, -10, -6.5, -4, -2, 0, 2, 4, 6.5, 10, 17], w = lats.length, { px, pz, yaw, n } = stage;
  for (let s = Math.max(0, Math.round(front.from - 45)), k = 0; s <= Math.min(n - 1, front.to + 30); s += 3, k++) {
    const much = smoothstep(front.from - 45, front.from + 30, s) * smoothstep(front.to + 30, front.to - 20, s);
    for (const lat of lats) { const x = px[s] + Math.cos(yaw[s]) * lat, z = pz[s] - Math.sin(yaw[s]) * lat; P.push(x, stage.heightAt(x, z) + 0.05 + 0.02 * Math.abs(lat), z); A.push(s, lat, much * smoothstep(17, 9, Math.abs(lat))); }
    if (k) for (let j = 0; j < w - 1; j++) { const b = k * w + j, a = b - w; I.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I);
  return g;
}

/** Specks that fill a box round the eye. Each is a line as long as it moves past while a shutter is open. */
function buildSpecks(count) {
  const g = new THREE.InstancedBufferGeometry(), seat = new Float32Array(count * 4), rng = new Rng(733); for (let i = 0; i < seat.length; i++) seat[i] = rng.next();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeat', new THREE.InstancedBufferAttribute(seat, 4)); g.instanceCount = count;
  return g;
}

const SCREEN = '\nvec4 onScreen(vec3 c, float a) { return vec4(linearToOutputTexel(vec4(c, 1.0)).rgb, a); }\n';

/**
 * @param {import('../types').RenderCtx} ctx the world
 * @param {{ cabin: any, worldLights: any, cabinLights: any }} o whose light it takes away
 * @returns {import('../types').RenderModule}
 */
export function createFront({ scene, stage, quality }, { cabin, worldLights, cabinLights }) {
  const look = LOOK.front, [front] = stage.fronts, low = quality.level === 'low', noise = noiseSheet(), group = new THREE.Group(); group.name = 'front';
  const colour = (/** @type {number} */ hex) => new THREE.Color(hex), wind = new THREE.Vector3(...look.wind), drift = new THREE.Vector3();
  const all = { tN: { value: noise }, uTime: { value: 0 }, uK: { value: 0 }, uThick: { value: 0 }, uHaze: { value: colour(look.haze) }, uAbove: { value: colour(look.above) }, uBright: { value: colour(look.bright) }, uDark: { value: colour(look.dark) }, uSunny: { value: colour(look.sunny) }, uSun: { value: new THREE.Vector3(...LOOK.sun).normalize() }, uGust: { value: look.gust } };
  const make = (name, geometry, order, o) => {
    const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, ...o, uniforms: { ...all, ...o.uniforms }, fragmentShader: 'uniform sampler2D tN; uniform float uTime, uK, uThick, uGust; uniform vec3 uHaze, uAbove, uBright, uDark, uSunny, uSun;' + SCREEN + o.fragmentShader }));
    m.name = name; m.frustumCulled = false; m.renderOrder = order; group.add(m); return m;
  };

  const wall = make('front wall', buildWall(stage, front, look, low ? 2 : 3), 3, {
    side: THREE.FrontSide, uniforms: { uEdge: { value: look.edge } },
    vertexShader: /* glsl */ `attribute vec4 aWall; varying vec4 vWall; varying vec3 vP, vN;
      void main() { vWall = aWall; vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999); }`,
    fragmentShader: /* glsl */ `varying vec4 vWall; varying vec3 vP, vN; uniform float uEdge;
      // heaps on heaps, and the crease between two of them
      float heap(vec2 p) { vec2 q = p / 512.0; float a = texture2D(tN, q * vec2(1.0, 1.35) + vec2(uTime * 0.0011, -uTime * 0.0016)).r, b = texture2D(tN, q * 2.0 + vec2(-uTime * 0.002, -uTime * 0.0046) + a * 0.10).r, c = texture2D(tN, q * 4.0 + vec2(0.3, -uTime * 0.009) + b * 0.06).g;
        return a * 0.60 + (1.0 - abs(2.0 * b - 1.0)) * 0.30 + c * 0.10; }
      void main() {
        vec2 p = vec2(vWall.x + vWall.w * 171.0, vWall.y); float h = heap(p), high = vWall.z, facing = dot(normalize(vN.xz), normalize(cameraPosition.xz - vP.xz));
        // where it turns away from you it comes down to the ground, so that it is a heap from every side and never a box
        float crown = high * (0.46 + 0.36 * texture2D(tN, vec2(p.x / 1024.0, 0.13 + vWall.w * 0.31)).r) * sqrt(smoothstep(-0.02, 0.85, facing)) + (h - 0.5) * high * 0.42;
        float a = smoothstep(0.0, high * uEdge, crown - p.y), up = clamp(p.y / high, 0.0, 1.0);
        vec2 side = normalize(vec2(-vN.z, vN.x) + 1e-4), way = vec2(dot(side, uSun.xz), uSun.y); 
        float lee = heap(p + way * 24.0), lit = clamp(0.46 + (h - lee) * 1.9 + 0.22 * dot(vN.xz, uSun.xz) + 0.34 * (up - 0.4), 0.0, 1.0);
        vec3 c = mix(uDark, uBright, lit); c = mix(c, uSunny, smoothstep(0.62, 1.0, lit) * smoothstep(0.1, 0.8, up) * 0.75);
        // the foot of it is already here: thin, fast, along the ground
        float d = distance(vP, cameraPosition); c = mix(c, uHaze, max(smoothstep(0.16, 0.0, up) * 0.65, 1.0 - smoothstep(20.0, 110.0, d)));
        a *= smoothstep(0.02, 0.36, facing + (h - 0.5) * 0.9 * (1.0 - facing)) * smoothstep(4.0, 34.0, d) * (1.0 - 0.9 * uK); if (a < 0.004) discard;
        gl_FragColor = onScreen(c, a);
      }`,
  });

  // everything too far away to be seen any more, the sky included
  const ball = new THREE.SphereGeometry(FAR, 32, 20);
  const dome = make('front sky', ball, 5, {
    side: THREE.BackSide, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `varying vec3 vD; void main() {
        vec3 d = normalize(vD); float up = max(0.0, d.y), a = 1.0 - exp(-uThick * uThick * ${(FAR * FAR).toFixed(1)}); if (a < 0.004) discard;
        vec2 q = d.xz / (up + 0.45); float n = texture2D(tN, q * 0.16 + vec2(uTime * 0.05, uTime * 0.021)).r, m = texture2D(tN, q * 0.42 + vec2(uTime * 0.13, uTime * 0.05)).g;
        vec3 c = mix(uHaze, uAbove, smoothstep(0.02, 0.62, up)); c = mix(c, uSunny, pow(max(dot(d, uSun), 0.0), 7.0) * 0.42); c *= 1.0 + uGust * (0.62 * (n - 0.5) + 0.3 * (m - 0.5)) * smoothstep(0.0, 0.22, up);
        gl_FragColor = onScreen(c, a);
      }`,
  });

  // veils: gusts you can see coming. Each one hangs at its own distance, so that they slide past each other
  const veilShape = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true), veils = (low ? [17] : [26, 11]).map((r, i) => {
    const m = make('veil', veilShape, 6 + i, {
      side: THREE.BackSide, uniforms: { uFar: { value: r }, uFlow: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
      fragmentShader: /* glsl */ `varying vec3 vP; uniform float uFar; uniform vec2 uFlow; void main() {
          vec3 w = vP - cameraPosition; float az = atan(w.x, -w.z) / 6.2831853, y = w.y / uFar;
          float a = texture2D(tN, vec2(az * 2.0 + uFlow.x, y * 0.42 + uFlow.y)).r, b = texture2D(tN, vec2(az * 5.0 + uFlow.x * 2.3, y * 1.9 + uFlow.y + a * 0.25)).g;
          float g = smoothstep(0.46, 0.86, a * 0.62 + b * 0.38), s = smoothstep(0.9, 0.1, abs(y - 0.05)); vec3 c = mix(uHaze * 0.72, uBright, smoothstep(0.35, 0.75, b));
          gl_FragColor = onScreen(c, g * s * uK * uGust * 0.95); }`,
    });
    m.scale.set(r, r * 2, r); return m;
  });

  const snakes = make('snakes', buildSnakes(stage, front), 2, {
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide,
    vertexShader: 'attribute vec3 aRoad; varying vec3 vRoad; varying float vFar; void main() { vRoad = aRoad; vec4 p = viewMatrix * vec4(position, 1.0); vFar = length(p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: /* glsl */ `varying vec3 vRoad; varying float vFar; void main() {
        float bend = texture2D(tN, vec2(vRoad.y / 60.0 - uTime * 0.05, vRoad.x / 90.0)).r, s = vRoad.x + bend * 9.0;
        float a = texture2D(tN, vec2(vRoad.y / 46.0 - uTime * 0.42, s / 13.0)).r, b = texture2D(tN, vec2(vRoad.y / 24.0 - uTime * 0.80, s / 4.5)).g;
        float m = smoothstep(0.47, 0.80, a * 0.6 + b * 0.4) * vRoad.z * exp(-uThick * uThick * vFar * vFar) * smoothstep(90.0, 40.0, vFar); if (m < 0.01) discard;
        gl_FragColor = onScreen(mix(uBright, uSunny, b * 0.6), m * 0.62); }`,
  });

  const rush = { value: new THREE.Vector3() }, inside = { value: new THREE.Matrix4() }, box = [26, 9, 26];
  const specks = make('specks', buildSpecks({ low: 260, medium: 800, high: 1400 }[quality.level]), 9, {
    side: THREE.DoubleSide, uniforms: { uRush: rush, uDrift: { value: drift }, uCarInv: inside, uSize: { value: look.speck } },
    vertexShader: /* glsl */ `attribute vec4 aSeat; uniform vec3 uRush, uDrift; uniform mat4 uCarInv; uniform float uK, uTime, uSize; varying vec2 vUv; varying float vA;
      void main() {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (aSeat.w > uK) return;
        const vec3 box = vec3(${box.map((v) => v.toFixed(1)).join()}); vec3 centre = cameraPosition + vec3(0.0, 1.2, 0.0), sway = vec3(sin(uTime * 1.3 + aSeat.x * 40.0), sin(uTime * 1.7 + aSeat.y * 50.0), cos(uTime * 1.1 + aSeat.z * 60.0)) * 0.35;
        vec3 p = centre + (fract(aSeat.xyz + (uDrift + sway - centre) / box) - 0.5) * box, q = abs((uCarInv * vec4(p, 1.0)).xyz - vec3(0.0, 0.8, 0.3)) - vec3(1.0, 0.8, 1.6);
        if (max(q.x, max(q.y, q.z)) < 0.0) return;
        vec3 along = uRush * 0.022, a = (viewMatrix * vec4(p - along, 1.0)).xyz, b = (viewMatrix * vec4(p + along, 1.0)).xyz, m = mix(a, b, position.x * 0.5 + 0.5); if (max(a.z, b.z) > -0.4) return;
        float d = length(m), w = uSize * (0.5 + aSeat.w) * (1.0 + d * 0.06); vec3 dir = b - a; float l = length(dir); dir = l > 1e-4 ? dir / l : vec3(0.0, 1.0, 0.0);
        m += dir * w * position.x + normalize(cross(dir, normalize(m))) * w * position.y; vUv = position.xy;
        vA = smoothstep(1.4, 3.2, d) * smoothstep(13.0, 7.0, d); gl_Position = projectionMatrix * vec4(m, 1.0);
      }`,
    fragmentShader: 'varying vec2 vUv; varying float vA; void main() { float a = (1.0 - vUv.y * vUv.y) * (1.0 - vUv.x * vUv.x * vUv.x * vUv.x) * vA; gl_FragColor = onScreen(uSunny, a * 0.8); }',
  });
  scene.add(group);

  // ------------------------------------------------ the light, before and after
  const lamps = [worldLights, cabinLights].map((l) => ({ ...l, bright: l.sun.intensity, tint: l.sun.color.clone(), soft: l.hemi.intensity, up: l.hemi.color.clone(), down: l.hemi.groundColor.clone() }));
  const clear = { haze: scene.fog.color.clone(), thick: scene.fog.density, cabin: cabin.environmentIntensity }, haze = colour(look.haze), skyTint = colour(look.sky), soilTint = colour(look.soil), sunTint = colour(look.sunny);
  /** @type {THREE.Color[]} */ let ambient = [];
  /** dust and spray of the place and the car: the colour of the sun and of the sky on it. @type {{ u: any, sun: THREE.Color, air: THREE.Color }[] | null} */ let puffs = null;
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let now = 0, k = 0, dusk = 0, last = -1e9, shown = -1;

  function light() {
    const shade = shadeOf(scene).uniforms.uAmbient.value;
    if (!puffs) {
      // the first time: whoever measures light has done so by now
      ambient = shade.map((/** @type {THREE.Color} */ c) => c.clone()); const seen = new Set(); puffs = [];
      scene.traverse((/** @type {any} */ o) => { const u = o.material?.uniforms; if (u?.uAir && u.uSunColor && !seen.has(u.uSunColor)) { seen.add(u.uSunColor); puffs?.push({ u, sun: u.uSunColor.value.clone(), air: u.uAir.value.clone() }); } });
    }
    scene.fog.color.copy(clear.haze).lerp(haze, smoothstep(0, 0.45, k)); scene.fog.density = lerp(clear.thick, look.thick, k); all.uThick.value = look.thick * k; all.uK.value = k;
    lamps.forEach((l, i) => {
      l.sun.intensity = l.bright * lerp(1, i ? look.sunIn : look.sunOut, dusk); l.sun.color.copy(l.tint).lerp(sunTint, k * 0.6);
      l.hemi.intensity = l.soft * lerp(1, look.soft, k); l.hemi.color.copy(l.up).lerp(skyTint, k); l.hemi.groundColor.copy(l.down).lerp(soilTint, k);
    });
    cabin.environmentIntensity = clear.cabin * lerp(1, look.env, k);
    shade.forEach((/** @type {THREE.Color} */ c, /** @type {number} */ i) => c.copy(ambient[i]).lerp(i === 3 ? soilTint : skyTint, k * 0.8).multiplyScalar(lerp(1, look.dim, k)));
    for (const { u, sun, air } of puffs) { u.uSunColor.value.copy(sun).multiplyScalar(lerp(1, look.sunOut, k)); u.uAir.value.copy(air).lerp(skyTint, k).multiplyScalar(lerp(1, look.dim, k)); u.fogColor?.value.copy(scene.fog.color); if (u.fogDensity) u.fogDensity.value = scene.fog.density; }
  }

  return {
    update(dt, run, _view, camera) {
      const s = run.s, want = stage.front(s), { car } = run;
      // it changes with the road and not with the clock, except that a push from behind is not a flash
      k = Math.abs(s - last) > 12 || dt === 0 ? want : k + (want - k) * (1 - Math.exp(-dt * 9)); if (Math.abs(want - k) < 0.002) k = want; last = s;
      now = (now + dt) % 3600; all.uTime.value = now; 
      // where the sun stands behind it, its shadow is there first
      dusk = Math.max(k, s < front.to ? 0.9 * smoothstep(front.from - look.shadow, front.from + 10, s) : 0); if (k + dusk !== shown || !puffs) { light(); shown = k + dusk; }
      const gust = 1 + 0.35 * Math.sin(now * 0.7) + 0.2 * Math.sin(now * 1.9 + 1); drift.addScaledVector(wind, dt * gust); drift.set(drift.x % box[0], drift.y % box[1], drift.z % box[2]);
      p3.set(car.pos.x, car.pos.y, car.pos.z); rush.value.set(wind.x * gust - car.vel.x, wind.y - car.vel.y, wind.z * gust - car.vel.z); inside.value.copy(m4.compose(p3, q4.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w), one)).invert();
      if (camera) p3.setFromMatrixPosition(camera.matrixWorld);
      dome.position.copy(p3); dome.visible = specks.visible = k > 0.004; snakes.visible = s > front.from - 170 && s < front.to + 90; wall.visible = k < 0.995;
      veils.forEach((v, i) => { v.position.copy(p3); v.visible = k > 0.02; const f = /** @type {any} */ (v.material).uniforms.uFlow.value; f.x = (f.x + dt * (0.055 + 0.05 * i) * gust) % 1000; f.y = (f.y + dt * 0.03 * (i ? -1 : 1)) % 1000; });
    },
    reset() { last = -1e9; },
    dispose() { scene.remove(group); noise.dispose(); for (const o of new Set(group.children.map((/** @type {any} */ c) => c.geometry))) o.dispose(); for (const c of group.children) /** @type {any} */ (c).material.dispose(); },
  };
}
