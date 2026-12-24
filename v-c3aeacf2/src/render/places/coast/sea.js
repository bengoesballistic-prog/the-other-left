// The sea. One flat sheet out to the horizon: which way every bit of it is tilted comes from ripples in a texture, how deep it is
// and how far the next rock is from a map drawn at load. No mirror: it reflects the sky as a formula, and the sun as sparks.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, clamp01, smoothstep } from '../../../core/math.js';
import { skyGlsl, skyUniforms } from '../../look.js';
import { fbm } from '../../world/noise.js';

const FAR = 14000;
/** the part of the sea that has a map: x, z, metres across */
const BOX = [-640, -640, 1024];

/** Ripples: RG slopes, B height, A foam */
function rippleTexture(size = 256) {
  const n = size * size, h = fbm(size, 7, 5, 91, 0.62), foam = fbm(size, 11, 5, 92, 0.75), out = new Uint8Array(n * 4), m = size - 1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    out[i * 4] = clamp01(0.5 + (h[y * size + ((x + 1) & m)] - h[y * size + ((x - 1) & m)]) * 1.9) * 255;
    out[i * 4 + 1] = clamp01(0.5 + (h[((y + 1) & m) * size + x] - h[((y - 1) & m) * size + x]) * 1.9) * 255;
    out[i * 4 + 2] = clamp01(0.5 + 0.5 * h[i]) * 255; out[i * 4 + 3] = clamp01(1 - Math.abs(foam[i]) * 1.5) * 255;
  }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
/** R: metres from the shore / 60. G: surf round a rock that stands in the water */
function shoreTexture(v, rocks, size = 512) {
  const out = new Uint8Array(size * size * 4), cell = BOX[2] / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) out[(j * size + i) * 4] = clamp01(-v.inland(BOX[0] + (i + 0.5) * cell, BOX[1] + (j + 0.5) * cell) / 60) * 255;
  for (const { x, z, r } of rocks) {
    const cx = (x - BOX[0]) / cell, cz = (z - BOX[1]) / cell, q = Math.ceil((r * 2 + 5) / cell);
    for (let j = Math.max(0, Math.round(cz - q)); j <= Math.min(size - 1, cz + q); j++) for (let i = Math.max(0, Math.round(cx - q)); i <= Math.min(size - 1, cx + q); i++) {
      const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz) * cell, k = (j * size + i) * 4; out[k + 1] = Math.max(out[k + 1], 255 * (1 - smoothstep(r * 0.9, r * 1.6 + 4, d)));
    }
  }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** Rocks in the surf, for the sea to foam round and for somebody else to draw. */
export function seaRocks(stage) {
  const v = stage.survey, rng = new Rng(77), list = [];
  for (let k = 0; k < v.shore.length - 1; k++) {
    const [ax, az] = v.shore[k], [bx, bz] = v.shore[k + 1], len = Math.hypot(bx - ax, bz - az);
    if (Math.abs(ax) > 620 || (ax < -128 && ax > -360)) continue;          // not in the harbour
    for (let d = rng.range(2, 9); d < len; d += rng.range(5, 15)) {
      const t = d / len, x = ax + (bx - ax) * t, z = az + (bz - az) * t, out = rng.next() ** 1.6 * 19 - 0.5, nx = (bz - az) / len, nz = -(bx - ax) / len, side = v.inland(x + nx * 4, z + nz * 4) < 0 ? 1 : -1;
      list.push({ x: x + nx * out * side, z: z + nz * out * side, r: rng.range(0.8, 3.4) * (rng.chance(0.12) ? 1.7 : 1), h: rng.range(0.5, 1.15), yaw: rng.range(0, 6.28), seed: rng.int(1e6) });
    }
  }
  return list;
}

/** @param {import('../../../types').RenderCtx} ctx */
export function createSea(ctx, rocks) {
  const { scene, stage, quality } = ctx, v = stage.survey, ripples = rippleTexture(), shore = shoreTexture(v, rocks), lite = quality.level === 'low';
  // rings that get wider with distance. Flat, so all that matters is that far away there is still some of it
  const P = [], I = [], around = 64, radii = [0, 60, 140, 300, 620, 1300, 3000, 6500, FAR];
  radii.forEach((r) => { for (let i = 0; i < around; i++) { const a = (i / around) * Math.PI * 2; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); } });
  for (let k = 0; k < radii.length - 1; k++) for (let i = 0; i < around; i++) { const a = k * around + i, b = k * around + ((i + 1) % around); I.push(a, b, a + around, b, b + around, a + around); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const material = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    defines: lite ? { LITE: 1 } : {},
    uniforms: { ...skyUniforms(0), uTime: { value: 0 }, uRipples: { value: ripples }, uShore: { value: shore }, uBox: { value: new THREE.Vector3(...BOX) }, uOrigin: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld; uniform vec3 uOrigin;
      void main() {
        vWorld = position + uOrigin; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        gl_Position.z = min(gl_Position.z, gl_Position.w * 0.999999);      // past the far plane, but not past the horizon
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld; uniform sampler2D uRipples, uShore; uniform float uTime; uniform vec3 uBox;
      ${skyGlsl()}
      void main() {
        // from below it is a bright ceiling
        if (cameraPosition.y < vWorld.y) { float up = pow(max(normalize(vWorld - cameraPosition).y, 0.0), 2.0); gl_FragColor = vec4(mix(vec3(0.01, 0.13, 0.15), vec3(0.25, 0.62, 0.62) * (0.7 + texture2D(uRipples, vWorld.xz * 0.2 + uTime * 0.05).b), up), 1.0); return; }
        vec3 toEye = cameraPosition - vWorld; float far = length(toEye); toEye /= far;
        vec2 p = vWorld.xz, wind = vec2(0.35, 0.94);
        vec4 a = texture2D(uRipples, p * 0.071 + uTime * vec2(0.012, 0.021)), b = texture2D(uRipples, p.yx * 0.023 - uTime * vec2(0.0075, 0.004)), c = texture2D(uRipples, p * 0.0052 + uTime * 0.0011);
        vec2 slope = (a.rg - 0.5) * 0.55 + (b.gr - 0.5) * 0.75 + (c.rg - 0.5) * 0.35;
        #ifndef LITE
          vec4 near = texture2D(uRipples, p * 0.31 - uTime * vec2(0.05, 0.03)); slope += (near.rg - 0.5) * 0.55 * smoothstep(120.0, 10.0, far);
        #endif
        float calm = smoothstep(-128.0, -150.0, p.x) * smoothstep(-372.0, -350.0, p.x) * smoothstep(-318.0, -296.0, p.y); slope *= 1.0 - 0.62 * calm;
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec2 m = (p - uBox.xy) / uBox.z; vec4 map = texture2D(uShore, m);
        float inBox = step(0.0, min(min(m.x, m.y), 1.0 - max(m.x, m.y))), off = inBox > 0.5 ? map.r * 60.0 : 60.0;
        // colour: sand shining through close to the shore, then green, then a blue you could write with
        float deep = smoothstep(0.0, 1.0, (off - 1.0) / 26.0 + 0.22 * (c.b - 0.5) + 0.1 * (b.b - 0.5));
        vec3 water = mix(vec3(0.075, 0.300, 0.290), vec3(0.012, 0.120, 0.190), smoothstep(0.0, 0.55, deep)); water = mix(water, vec3(0.0045, 0.040, 0.110), smoothstep(0.35, 1.0, deep));
        water *= 0.82 + 0.36 * c.b + 0.22 * (b.b - 0.5);
        // sky in it: more, the flatter you look. Far off every wave turns its face to you, so never all of it
        float graze = 1.0 - max(dot(toEye, n), 0.0), fresnel = 0.02 + 0.62 * pow(graze, 5.0) * mix(1.0, 0.50, smoothstep(80.0, 900.0, far));
        vec3 r = reflect(-toEye, n); r.y = abs(r.y) + 0.02; r = normalize(r);
        vec3 col = mix(water, skyColor(r), fresnel);
        // the sun: a broad shine, and sparks in it where one ripple is just right
        vec3 flatR = normalize(reflect(-toEye, normalize(vec3(-slope.x * 0.42, 1.0, -slope.y * 0.42)))); float sun = max(dot(flatR, uSun), 0.0);
        float spark = pow(max(dot(normalize(reflect(-toEye, normalize(vec3(-slope.x * 1.25, 1.0, -slope.y * 1.25)))), uSun), 0.0), 260.0);
        float twinkle = step(0.62, texture2D(uRipples, p * 0.13 + uTime * vec2(-0.03, 0.041)).b);
        col += uSunColor * (0.85 * pow(sun, 26.0) * (0.35 + 0.65 * a.b) + 9.0 * spark * (0.25 + twinkle) * mix(1.0, 0.45, smoothstep(300.0, 2500.0, far)));
        // white horses far out, surf where it meets the land
        float lace = texture2D(uRipples, p * 0.085 + 0.02 * vec2(sin(uTime * 0.31), cos(uTime * 0.27))).a, fine = texture2D(uRipples, p * 0.27 + uTime * 0.012).a;
        float swell = sin(off * 0.62 + uTime * 0.85 + 5.0 * c.b + 3.0 * b.b), surf = (1.0 - smoothstep(0.5, 5.5 + 3.0 * swell, off)) + 0.55 * smoothstep(0.55, 1.0, swell) * (1.0 - smoothstep(5.0, 17.0, off));
        surf = max(surf, map.g * inBox * (0.75 + 0.35 * sin(uTime * 1.1 + p.x * 0.3)));
        surf *= 1.0 - 0.93 * calm;
        float foam = clamp(smoothstep(1.12 - surf, 1.50 - surf, lace * 0.62 + fine * 0.42), 0.0, 1.0);
        foam = max(foam, 0.8 * smoothstep(0.80, 0.90, b.a * 0.5 + c.b * 0.5) * smoothstep(0.62, 0.9, lace) * (1.0 - calm) * smoothstep(30.0, 60.0, off));
        col = mix(col, vec3(0.86, 0.90, 0.90) * uSunColor, foam * 0.92);
        // the last kilometres sink into the air, but the horizon stays a line
        col = mix(col, uHorizon * vec3(0.42, 0.55, 0.72), 0.60 * smoothstep(500.0, 9000.0, far));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, material); mesh.name = 'sea'; mesh.frustumCulled = false; mesh.renderOrder = 22;
  // what is under it, for those who come to look
  const bed = new THREE.Mesh(new THREE.CircleGeometry(900, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2a5a52 })); bed.position.y = v.sea - 9.4; bed.visible = false; bed.name = 'sea bed';
  scene.add(mesh, bed);
  return {
    mesh, ripples,
    update(dt, run, view, camera) { material.uniforms.uTime.value = (view?.time ?? 0) % 3000; const o = material.uniforms.uOrigin.value; o.setFromMatrixPosition(camera.matrixWorld); o.x = Math.round(o.x / 50) * 50; o.z = Math.round(o.z / 50) * 50; o.y = v.sea; bed.visible = camera.matrixWorld.elements[13] < v.sea; if (bed.visible) { bed.position.x = o.x; bed.position.z = o.z; } },
    dispose() { scene.remove(mesh, bed); bed.geometry.dispose(); bed.material.dispose(); g.dispose(); material.dispose(); ripples.dispose(); shore.dispose(); },
  };
}
