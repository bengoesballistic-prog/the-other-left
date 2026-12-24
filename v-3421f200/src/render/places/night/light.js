// The light of this world: two headlights, slightly cross-eyed, a few lamps other people have left on, the red behind the car,
// and now and then lightning. Everything out here stands in it, so there is one shader function for all of them.
import * as THREE from '../../../../vendor/three.module.js';
import { clamp01, noise2, smoothstep } from '../../../core/math.js';
import { CAR } from '../../../core/layout.js';
import { shadeOf, litMaterial, depthMaterial } from '../../forest/shade.js';
import { turnTheMoon } from './cabin.js';

/** how many warm lamps can light things at the same time */
export const LAMPS = 4;
/** half the width and height of the painted beam, as slopes: 1 = 45 degrees */
const WIDE = 1.45, TALL = 1.1;
const FAR = 62;
/** Where the headlights sit in the car, m */
const LAMP = { x: 0.56, y: 0.66, z: -(CAR.length ?? 3.8) / 2 - 0.12 };

/** Shared by everything. Change a value once, all follow. */
export const uniforms = {
  uBeamMap: { value: /** @type {any} */ (null) },
  uBeamShadow: { value: /** @type {any} */ (null) },
  uBeamMatrix: { value: new THREE.Matrix4() },
  /** the two lamps: where, and which way they look */
  uLampAt: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  uLampTo: { value: [new THREE.Matrix3(), new THREE.Matrix3()] },
  uBeamColor: { value: new THREE.Color(1.0, 0.80, 0.53).multiplyScalar(36) },
  uFill: { value: new THREE.Vector4() },
  uWarmAt: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -999, 0, 1)) },
  uWarm: { value: Array.from({ length: LAMPS }, () => new THREE.Color(0, 0, 0)) },
  uTailAt: { value: new THREE.Vector3() }, uTailTo: { value: new THREE.Vector3(0, 0, 1) }, uTail: { value: 1 },
  uFlash: { value: new THREE.Color(0, 0, 0) }, uFlashDir: { value: new THREE.Vector3(0.3, 0.8, 0.2).normalize() },
  uFlashShadow: { value: /** @type {any} */ (null) }, uFlashMatrix: { value: new THREE.Matrix4() },
  uNightSky: { value: new THREE.Color(0.0052, 0.0085, 0.0165) },
  uClock: { value: 0 },
};

/** `beam(p)`: how much light of the headlights arrives at p, not asking what stands in between. For rain, mist, eyes and vests. */
export const BEAM = /* glsl */ `
  uniform sampler2D uBeamMap; uniform vec3 uLampAt[2]; uniform mat3 uLampTo[2]; uniform vec3 uBeamColor;
  float lampAt(vec3 p, int i) {
    vec3 d = p - (i == 0 ? uLampAt[0] : uLampAt[1]), q = (i == 0 ? uLampTo[0] : uLampTo[1]) * d;       // x right, y up, z ahead
    if (q.z < 0.05) return 0.0;
    vec2 uv = q.xy / q.z * vec2(${(0.5 / WIDE).toFixed(4)}, ${(0.5 / TALL).toFixed(4)}) + 0.5;
    float far = dot(d, d);
    // your eyes get used to it: what stands right in front of the car does not turn white
    return textureLod(uBeamMap, uv, 0.0).r / (1.0 + far / 120.0) * mix(0.42, 1.0, smoothstep(4.0, 190.0, far)) * smoothstep(${(FAR * FAR).toFixed(1)}, ${(FAR * FAR * 0.35).toFixed(1)}, far) * smoothstep(0.05, 0.5, q.z);
  }
  vec3 beam(vec3 p) { return uBeamColor * 0.5 * (lampAt(p, 0) + lampAt(p, 1)); }
`;
/** `lamps(p)`: light of the lamps along the road at p, from no particular side */
export const WARM = /* glsl */ `
  uniform vec4 uWarmAt[${LAMPS}]; uniform vec3 uWarm[${LAMPS}];
  vec3 lamps(vec3 p) { vec3 sum = vec3(0.0); for (int i = 0; i < ${LAMPS}; i++) { vec3 d = uWarmAt[i].xyz - p; sum += uWarm[i] / (1.0 + dot(d, d) * uWarmAt[i].w); } return sum; }
`;

/**
 * `night(p, n, albedo, thin, taps)`: all the light on something matt. thin: 0..1, how much shines through from behind (leaves).
 * `glint(p, n, sharp)`: what a wet surface throws back into the eye. Both in linear light.
 */
export const NIGHT = /* glsl */ `
  ${BEAM} ${WARM}
  uniform sampler2DShadow uBeamShadow; uniform mat4 uBeamMatrix; uniform vec4 uFill;
  uniform vec3 uTailAt; uniform vec3 uTailTo; uniform float uTail;
  uniform vec3 uFlash; uniform vec3 uFlashDir; uniform vec3 uNightSky; uniform float uClock;
  #ifdef FLASH_SHADOW
    uniform sampler2DShadow uFlashShadow; uniform mat4 uFlashMatrix;
  #endif
  float beamReaches(vec3 p, vec3 n, float taps) {
    vec4 c = uBeamMatrix * vec4(p + n * 0.045, 1.0);
    if (c.w <= 0.0) return 1.0;
    vec3 q = c.xyz / c.w; q.z -= 0.00025 + 0.0012 / c.w;
    if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
    float one = texture(uBeamShadow, q);
    if (taps < 1.5) return one;
    // four taps, turned by a different angle in every pixel. The two lamps make the edge wider sideways than up
    float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); vec2 r = vec2(cos(a) * 1.7, sin(a)) * 0.0009, s = vec2(-sin(a) * 1.7, cos(a)) * 0.0009;
    return 0.2 * (one + texture(uBeamShadow, q + vec3(r, 0.0)) + texture(uBeamShadow, q - vec3(r, 0.0)) + texture(uBeamShadow, q + vec3(s, 0.0)) + texture(uBeamShadow, q - vec3(s, 0.0)));
  }
  float flashReaches(vec3 p, vec3 n) {
    #ifdef FLASH_SHADOW
      if (uFlash.g < 0.001) return 1.0;
      vec3 q = (uFlashMatrix * vec4(p + n * 0.06, 1.0)).xyz; q.z -= 0.0012;
      return q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0 ? 0.6 : texture(uFlashShadow, q);
    #else
      return 0.6;
    #endif
  }
  float shadeSeen = 1.0;                                   // what beamReaches() said last, for glints of the same spot
  float leanIn = 0.0;                                      // for ground: light that comes in this flat still finds a side of everything to land on
  vec3 night(vec3 p, vec3 n, vec3 albedo, float thin, float taps) {
    vec3 mid = 0.5 * (uLampAt[0] + uLampAt[1]), to = mid - p; float away = length(to); to /= away;
    float facing = dot(n, to), front = clamp(mix(facing, (facing + leanIn) / (1.0 + leanIn), step(0.0001, leanIn)), 0.0, 1.0);
    vec3 b = beam(p); shadeSeen = 0.0;
    if (b.g > 0.0004 && (front > 0.0 || thin > 0.0)) shadeSeen = beamReaches(p, n, away < 34.0 ? taps : 1.0);
    vec3 sum = b * shadeSeen * (front + thin * 0.55 * clamp(-facing, 0.0, 1.0) * vec3(1.15, 0.95, 0.5));
    // what the wet road and the trunks throw back into the shadows
    vec3 near = p - uFill.xyz; sum += uBeamColor * uFill.w * vec3(1.0, 0.86, 0.68) / (1.0 + dot(near, near) * 0.020) * (0.65 - 0.35 * n.y);
    for (int i = 0; i < ${LAMPS}; i++) { vec3 d = uWarmAt[i].xyz - p; float q = dot(d, d); sum += uWarm[i] / (1.0 + q * uWarmAt[i].w) * clamp(dot(n, d) * inversesqrt(q + 0.01) * 0.8 + 0.2 + thin * 0.3, 0.0, 1.0); }
    vec3 back = p - uTailAt; float behind = dot(back, uTailTo);
    if (behind > 0.0) sum += vec3(2.4, 0.10, 0.045) * uTail / (1.0 + dot(back, back) * 0.10) * smoothstep(0.0, 1.2, behind) * (0.35 + 0.65 * clamp(-dot(n, normalize(back)) + 0.45, 0.0, 1.0));
    if (uFlash.g > 0.001) { float f = dot(n, uFlashDir); sum += uFlash * ((max(f, 0.0) + thin * 0.4 * max(-f, 0.0)) * flashReaches(p, n) + 0.055 + 0.045 * n.y); }
    sum += uNightSky * (0.62 + 0.38 * n.y);
    return albedo * sum * 0.3183;
  }
  vec3 glint(vec3 p, vec3 n, vec3 view, float sharp) {
    vec3 r = reflect(view, n), sum = beam(p) * shadeSeen * pow(max(dot(r, normalize(uLampAt[0] - p)), 0.0), sharp);
    for (int i = 0; i < ${LAMPS}; i++) { vec3 d = uWarmAt[i].xyz - p; sum += uWarm[i] / (1.0 + dot(d, d) * uWarmAt[i].w * 0.5) * pow(max(dot(r, normalize(d)), 0.0), sharp); }
    return sum + uFlash * 0.5 * pow(max(dot(r, uFlashDir), 0.0), sharp);
  }
`;

/** The pattern of one headlight: a hot middle just under the horizon, a soft cut-off that climbs toward the verge, and spill for the trees. */
function paintBeam(size = 256) {
  const px = new Uint16Array(size * size * 4), half = THREE.DataUtils.toHalfFloat, one = half(1);
  const bump = (v, m, s) => Math.exp(-(((v - m) / s) ** 2));
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = ((i + 0.5) / size * 2 - 1) * WIDE, y = ((j + 0.5) / size * 2 - 1) * TALL, cut = 0.012 + 0.20 * Math.max(0, Math.min(x, 0.5)), over = y - cut;
    const under = 1 - smoothstep(-0.05, 0.06, over);
    let v = 2.1 * bump(x, 0.02, 0.17) * bump(y, -0.02, 0.055) + 1.0 * bump(x, 0.04, 0.42) * bump(y, -0.045, 0.11) * (0.35 + 0.65 * under) + 0.42 * bump(x, 0, 0.8) * bump(y, -0.12, 0.26) * (0.25 + 0.75 * under);
    // what an old reflector throws where it should not: the only reason anybody sees the trees
    v += 0.30 * bump(x, 0, 0.75) * Math.exp(-Math.max(0, over) / 0.42) + 0.05 * bump(x, 0, 1.1);
    // stripes of the ribbed glass
    v *= 1 + 0.10 * noise2(x * 26, y * 3, 5) + 0.12 * noise2(x * 6, y * 9, 9);
    v *= clamp01((1 - Math.abs(x) / WIDE) * 5) * clamp01((1 - Math.abs(y) / TALL) * 5);
    const o = (j * size + i) * 4; px[o] = px[o + 1] = px[o + 2] = half(v); px[o + 3] = one;
  }
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** A material that stands in the light of the night. The same options as litMaterial(); `night()` and `glint()` are there to be used. @param {any} scene @param {any} o */
export function nightMaterial(scene, o) {
  const { fragmentHead = '', uniforms: own = {}, defines = {}, ...rest } = o;
  return litMaterial(shadeOf(scene), { ...rest, defines: { ...defines, ...scene.userData.night }, uniforms: { ...uniforms, ...own }, fragmentHead: `${NIGHT}\n${fragmentHead}` });
}
export { THREE, shadeOf, depthMaterial };

/** The props of the forest were painted for daylight. This makes them stand in the dark like everything else. @param {any} group @param {any} scene */
export function intoTheDark(group, scene) {
  const seen = new Set();
  group.traverse((o) => {
    const m = o.material; if (!m || seen.has(m)) return; seen.add(m);
    if (!m.isShaderMaterial || !m.fragmentShader.includes('vec3 shine(')) return;
    m.fragmentShader = m.fragmentShader
      .replace('struct Surface', `${NIGHT}\nstruct Surface`)
      // orange tabards and white tape throw the light straight back at the lamps
      .replace('vec3 shine(', `vec3 shine(Surface s, float above, float open, float taps) {
        vec3 c = s.colour; float loud = smoothstep(0.35, 0.8, max(c.r, c.g) - 0.75 * c.b);
        return night(vWorld, s.normal, c, s.glow, taps) * mix(0.35, 0.62, s.shade) + c * beam(vWorld) * loud * 0.16;
      }
      vec3 daylight(`)
      .replace('gl_FragColor.rgb += uGloss', 'gl_FragColor.rgb += 0.0 * uGloss');
    Object.assign(m.uniforms, uniforms); Object.assign(m.defines, scene.userData.night); m.needsUpdate = true;
  });
}

/**
 * The lamps themselves: puts the headlights where the car is, picks the nearest warm lamps, lets the lightning strike.
 * @param {import('../../../types').RenderCtx} ctx
 */
export function createRig(ctx) {
  const { scene, quality, stage } = ctx, low = quality.level === 'low';
  scene.userData.night = low || !quality.shadows ? {} : { FLASH_SHADOW: 1 };
  uniforms.uBeamMap.value = paintBeam();
  // until the first shadow map has been drawn: everything reaches everywhere
  const open = new THREE.DepthTexture(1, 1); open.compareFunction = THREE.LessEqualCompare; open.needsUpdate = true;
  uniforms.uBeamShadow.value = uniforms.uFlashShadow.value = open;
  const spot = new THREE.SpotLight(0xffd9a0, 260, FAR, 0.88, 0.9, 1.4), to = new THREE.Object3D();
  spot.castShadow = quality.shadows; spot.shadow.mapSize.setScalar(low ? 1024 : quality.level === 'high' ? 3072 : 2048);
  spot.shadow.camera.near = 0.35; spot.shadow.camera.far = low ? 34 : 48; spot.shadow.bias = -0.0004; spot.target = to;
  scene.add(spot, to);
  const flash = new THREE.DirectionalLight(0xffffff, 0), box = flash.shadow.camera;
  if (!low) {
    flash.castShadow = quality.shadows; flash.shadow.mapSize.setScalar(2048); flash.shadow.autoUpdate = false;
    box.left = box.bottom = -44; box.right = box.top = 44; box.near = 1; box.far = 190; scene.add(flash, flash.target);
  }
  /** everything warm that stands about: { x, y, z, reach, colour, flicker } */
  const warm = [], v = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), eye = new THREE.Vector3(), ahead = new THREE.Vector3();
  const storm = createStorm(stage);
  const aim = (i, side, yaw, pitch, car) => {
    uniforms.uLampAt.value[i].set(side * LAMP.x, LAMP.y, LAMP.z).applyQuaternion(car.quat).add(car.pos);
    q.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w).multiply(_q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')));
    // from the world into the lamp, with z pointing ahead
    m4.makeRotationFromQuaternion(q); const k = m4.elements;
    uniforms.uLampTo.value[i].set(k[0], k[1], k[2], k[4], k[5], k[6], -k[8], -k[9], -k[10]);
  };
  let brake = 0;
  return {
    storm, warm,
    /** @param {number} x @param {number} y @param {number} z @param {number[]} colour @param {{ reach?: number, flicker?: number }} [o] */
    lamp(x, y, z, colour, { reach = 3, flicker = 0 } = {}) { warm.push({ x, y, z, colour, w: 1 / (reach * reach), flicker, d: 0, seed: warm.length * 1.7 }); },
    update(dt, run, view, camera) {
      const { car } = run, t = view?.time ?? 0; uniforms.uClock.value = t % 1000;
      // cross-eyed: nobody has touched these screws since 1984
      aim(0, -1, -0.030, 0.000, car); aim(1, 1, 0.045, 0.014, car);
      const at = v.set(0, LAMP.y, LAMP.z - 0.05).applyQuaternion(car.quat).add(car.pos); spot.position.copy(at);
      ahead.set(0, -0.01, -1).applyQuaternion(car.quat); to.position.copy(at).addScaledVector(ahead, 10); to.updateMatrixWorld();
      uniforms.uFill.value.set(at.x + ahead.x * 9, at.y + 0.6, at.z + ahead.z * 9, 0.0042);
      uniforms.uBeamMatrix.value = spot.shadow.matrix; uniforms.uBeamShadow.value = spot.shadow.map?.depthTexture ?? open;
      brake += (Math.min(1, car.brake + (car.handbrake ? 0.2 : 0)) - brake) * Math.min(1, dt * 14);
      uniforms.uTailAt.value.set(0, 0.62, 1.92).applyQuaternion(car.quat).add(car.pos); uniforms.uTailTo.value.copy(ahead).negate(); uniforms.uTail.value = 0.45 + 1.6 * brake;
      if (camera) eye.setFromMatrixPosition(camera.matrixWorld);
      for (const l of warm) l.d = (l.x - eye.x - ahead.x * 8) ** 2 + (l.y - eye.y) ** 2 + (l.z - eye.z - ahead.z * 8) ** 2;
      warm.sort((a, b) => a.d - b.d);
      // the one that would lose its place fades out before it does
      const last = warm[LAMPS] ? Math.sqrt(warm[LAMPS].d) : 1e9;
      for (let i = 0; i < LAMPS; i++) {
        const l = warm[i], c = uniforms.uWarm.value[i]; if (!l) { c.setRGB(0, 0, 0); continue; }
        const k = clamp01((last - Math.sqrt(l.d)) / 4) * clamp01((95 - Math.sqrt(l.d)) / 20) * (1 + l.flicker * (0.6 * noise2(t * 7, l.seed, 3) + 0.4 * noise2(t * 17, l.seed, 4)));
        uniforms.uWarmAt.value[i].set(l.x, l.y, l.z, l.w); c.setRGB(l.colour[0] * k, l.colour[1] * k, l.colour[2] * k);
      }
      storm.update(dt, run); turnTheMoon(car, storm);
      uniforms.uFlash.value.copy(storm.colour); uniforms.uFlashDir.value.copy(storm.dir);
      if (!low) {
        uniforms.uFlashMatrix.value = flash.shadow.matrix; uniforms.uFlashShadow.value = flash.shadow.map?.depthTexture ?? open;
        flash.color.copy(storm.colour); flash.intensity = 1;
        // the shadows only need to be drawn when there is something to see
        if (storm.fresh || !flash.shadow.map) {
          flash.target.position.copy(car.pos).addScaledVector(ahead, 22); flash.position.copy(flash.target.position).addScaledVector(storm.dir, 95); flash.target.updateMatrixWorld();
          flash.shadow.needsUpdate = true;
        }
      }
    },
    reset() { storm.reset(); },
    dispose() {
      uniforms.uBeamMap.value.dispose(); open.dispose(); uniforms.uBeamMap.value = null; uniforms.uBeamShadow.value = uniforms.uFlashShadow.value = null; uniforms.uFlash.value.setRGB(0, 0, 0);
      for (const l of [spot, flash]) { l.shadow.map?.depthTexture?.dispose(); l.dispose(); }
      scene.remove(spot, to, flash, flash.target); delete scene.userData.night;
    },
  };
}
const _q = new THREE.Quaternion();

/** Two or three flickers within a third of a second, [when, how bright, how long it takes to die] */
const FLICKER = [[0, 0.75, 0.05], [0.105, 1, 0.07], [0.225, 0.5, 0.12]];

/** Lightning, exactly when Place.storm says so. */
function createStorm(stage) {
  const strikes = stage.place.storm || [], dir = new THREE.Vector3(0.3, 0.75, 0.3).normalize(), colour = new THREE.Color(0, 0, 0);
  return {
    dir, colour,
    /** true in the first picture of a strike: whoever keeps something about it has to do so now */
    fresh: false,
    /** the strike that is on its way right now, or null; and 0..1, how bright */
    strike: /** @type {null | { at: number, far: number }} */ (null), power: 0, much: 0, bearing: 0,
    update(dt, run) {
      const t = run.time; let power = 0; this.fresh = false; const before = this.strike; this.strike = null;
      if (run.phase === 'running' || run.phase === 'finished') strikes.forEach((f, i) => {
        const age = t - f.at; if (age < 0 || age > 0.8) return;
        for (const [from, bright, fade] of FLICKER) if (age >= from) power = Math.max(power, bright * Math.exp(-(age - from) / fade));
        if (before !== f) {
          this.fresh = true;
          // somewhere ahead, left and right in turn, so that it is not wasted on people looking the other way
          this.bearing = run.car.yaw + (i % 2 ? 1 : -1) * (0.35 + 0.5 * ((i * 0.618) % 1)); const high = f.far < 300 ? 1.1 : 0.75;
          dir.set(-Math.sin(this.bearing + (i % 2 ? 0.8 : -0.8)), high, -Math.cos(this.bearing + (i % 2 ? 0.8 : -0.8))).normalize();
        }
        this.strike = f;
      });
      this.power = power; if (this.strike) this.much = Math.min(1.6, 0.55 + 380 / (this.strike.far + 330));
      colour.setRGB(0.40, 0.62, 1.0).multiplyScalar(4.4 * power * this.much);
    },
    reset() { this.strike = null; this.power = 0; colour.setRGB(0, 0, 0); },
  };
}
