// How dust, steam and flying bits are drawn. Both know where the sun gets through the trees (the same canopy map
// the ground uses), so a cloud lights up as it drifts across a shaft of light, and both fade away before they
// could ever show inside the car.
import * as THREE from '../../../vendor/three.module.js';
import { LOOK, SUN_DIR } from '../look.js';
import { CAR } from '../../core/layout.js';
import { MOTION_GLSL } from './pool.js';

/** @param {import('../world/canopy.js').Canopy} canopy */
export function sharedUniforms(canopy) {
  const sun = new THREE.Color(LOOK.sunColor).multiplyScalar(LOOK.sunIntensity / Math.PI);
  return {
    uNow: { value: 0 }, uWind: { value: new THREE.Vector3(0.35, 0.04, 0.2) },
    uSun: { value: SUN_DIR.clone() }, uSunColor: { value: sun },
    uAir: { value: new THREE.Color(...LOOK.air) },                // what the open sky adds in the shade
    tCanopy: { value: canopy.texture }, uCanopy: { value: canopy.transform },
    uCarInv: { value: new THREE.Matrix4() },
    fogColor: { value: new THREE.Color(LOOK.haze) }, fogDensity: { value: LOOK.hazeDensity },
  };
}

const COMMON_VERTEX = /* glsl */ `
  uniform vec3 uSun; uniform sampler2D tCanopy; uniform vec4 uCanopy; uniform mat4 uCarInv;
  // sun and sky at a point in the air: follow the ray down to the ground and ask the map there
  vec2 lightAt(vec3 p, float ground) {
    float up = max(0.0, p.y - ground) / uSun.y;
    vec2 a = textureLod(tCanopy, (p.xz - uSun.xz * up) * uCanopy.xy + uCanopy.zw, 1.0).rg;
    return vec2(a.r, textureLod(tCanopy, p.xz * uCanopy.xy + uCanopy.zw, 2.0).g);
  }
  // 0 inside the cabin, 1 once a thing of this size is clear of it
  float outside(vec3 p, float size) {
    vec3 q = (uCarInv * vec4(p, 1.0)).xyz - vec3(0.0, 0.82, 0.32);
    vec3 d = abs(q) - vec3(${(CAR.width / 2 - 0.04).toFixed(2)}, 0.60, 1.12);
    float away = length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0);
    return smoothstep(-0.05, 0.75 * size + 0.12, away);
  }
`;

/** Dust, steam, spray: soft, see-through, facing the camera. */
export function puffMaterial(shared, map) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, map: { value: map } },
    transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      ${MOTION_GLSL} ${COMMON_VERTEX}
      varying vec2 vUv; varying vec2 vTurn; varying vec4 vTint; varying vec3 vLight; varying vec2 vRise; varying float vAge; varying float vDepth;
      void main() {
        float age = uNow - aFrom.w, t = age / aPush.w;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        if (t < 0.0 || t >= 1.0) return;
        vec3 vel; float landed; vec3 p = fly(age, vel, landed);
        float size = mix(aForm.x, aForm.y, 1.0 - (1.0 - t) * (1.0 - t));
        p.y = max(p.y, aWorld.x + size * 0.32);                              // rolls along the ground, does not sink into it
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float fade = outside(p, size) * smoothstep(0.35, 1.2 + size * 0.5, -mv.z);
        // appears fast, leaves slowly
        fade *= smoothstep(0.0, 0.07, t) * (1.0 - smoothstep(0.30, 1.0, t));
        if (fade < 0.004) return;
        float a = aForm.w * 6.2831853 + (aForm.w - 0.5) * age * 0.9, c = cos(a), s = sin(a);
        vec2 q = position.xy; vTurn = vec2(c, s);
        vec2 r = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
        mv.xy += r * size;
        gl_Position = projectionMatrix * mv;
        // the corner's height above the ground, for a soft edge where the cloud meets it
        vRise = vec2(p.y - aWorld.x + dot(vec3(r * size, 0.0), viewMatrix[1].xyz), 0.06 + size * 0.26);
        float cell = floor(fract(aForm.w * 7.31) * 4.0);
        vUv = (position.xy * 0.48 + 0.5 + vec2(mod(cell, 2.0), floor(cell / 2.0))) * 0.5;
        vTint = vec4(aTint.rgb, aTint.a * fade); vAge = t; vDepth = -mv.z;
        vec2 l = lightAt(p, aWorld.x);
        vLight = vec3(l, max(0.0, dot(normalize(p - cameraPosition), uSun)));
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec3 uSunColor; uniform vec3 uAir; uniform vec3 uSun; uniform vec3 fogColor; uniform float fogDensity;
      varying vec2 vUv; varying vec2 vTurn; varying vec4 vTint; varying vec3 vLight; varying vec2 vRise; varying float vAge; varying float vDepth;
      void main() {
        vec4 t = texture2D(map, vUv);
        // old clouds come apart instead of just turning clear
        float a = t.r * smoothstep(vAge * 0.9 - 0.25, vAge * 0.9 + 0.35, t.a * 0.7 + t.r * 0.5);
        a *= vTint.a * smoothstep(0.0, vRise.y, vRise.x);
        if (a < 0.003) discard;
        vec2 n2 = t.gb * 2.0 - 1.0; n2 = vec2(vTurn.x * n2.x - vTurn.y * n2.y, vTurn.y * n2.x + vTurn.x * n2.y);
        vec3 n = vec3(n2, sqrt(max(0.05, 1.0 - dot(n2, n2)))), l = (viewMatrix * vec4(uSun, 0.0)).xyz;
        float side = dot(n, l) * 0.5 + 0.5;
        // dust scatters forward: it glows when you look through it toward the sun
        float glow = 0.55 + 1.5 * pow(vLight.z, 6.0);
        vec3 c = vTint.rgb * (uSunColor * vLight.x * side * side * 1.25 * glow + uAir * mix(0.45, 1.1, vLight.y) * (0.75 + 0.25 * n.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float f = 1.0 - exp(-fogDensity * fogDensity * vDepth * vDepth);
        gl_FragColor = vec4(mix(gl_FragColor.rgb, linearToOutputTexel(vec4(fogColor, 1.0)).rgb, f) * a, a);
      }`,
  });
}

/** Stones, clods, drops, leaves, splinters, needles: small, solid, alpha-tested. */
export function bitMaterial(shared, map) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, map: { value: map } }, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */ `
      ${MOTION_GLSL} ${COMMON_VERTEX}
      varying vec2 vUv; varying vec3 vTint; varying vec2 vLight; varying float vFacing; varying float vDepth; varying float vWet;
      mat3 tumble(vec3 axis, float a) { float c = cos(a), s = sin(a); vec3 t = axis * (1.0 - c); return mat3(t.x * axis.x + c, t.x * axis.y + s * axis.z, t.x * axis.z - s * axis.y, t.x * axis.y - s * axis.z, t.y * axis.y + c, t.y * axis.z + s * axis.x, t.x * axis.z + s * axis.y, t.y * axis.z - s * axis.x, t.z * axis.z + c); }
      void main() {
        float age = uNow - aFrom.w, t = age / aPush.w, kind = aForm.z;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        if (t < 0.0 || t >= 1.0) return;
        bool light = kind > 3.5 && kind != 6.0;                    // leaves and needles float, the rest is thrown
        vec3 vel; float landed; vec3 p = light ? fly(age, vel, landed) : toss(age, vel, landed);
        float size = mix(aForm.x, aForm.y, t) * smoothstep(1.0, 0.85, t) * smoothstep(0.45, 1.5, distance(p, cameraPosition)), rnd = aForm.w;
        if (light) {
          // swinging down like leaves do, then lying flat
          landed = 1.0 - smoothstep(0.0, 0.06, p.y - aWorld.x);
          float sway = age * (3.0 + 3.0 * rnd) + rnd * 40.0;
          p.xz += vec2(sin(sway), cos(sway * 0.8)) * 0.12 * (1.0 - landed) * min(1.0, age * 2.0);
          p.y = max(p.y, aWorld.x + 0.015);
        }
        if (outside(p, size) < 0.6) return;
        vec3 centre = p; vec2 q = position.xy;
        vFacing = 0.8;
        if (kind > 3.5) {
          vec3 axis = normalize(vec3(sin(rnd * 91.0), 0.35 + cos(rnd * 57.0), cos(rnd * 33.0)));
          float spin = rnd * 6.28 + age * (light ? 5.0 : 13.0) * (0.5 + fract(rnd * 9.7)) * (1.0 - landed);
          mat3 m = tumble(axis, spin);
          vec3 u = m * vec3(1.0, 0.0, 0.0), v = m * vec3(0.0, 0.0, 1.0);
          u.y *= 1.0 - landed * 0.9; v.y *= 1.0 - landed * 0.9;
          vec3 n = normalize(cross(v, u)); if (n.y < 0.0) n = -n;
          p += (u * q.x + v * q.y) * size; vFacing = 0.35 + 0.65 * abs(dot(n, uSun));
          vec4 mv = viewMatrix * vec4(p, 1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv;
        } else {
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vec2 along = (viewMatrix * vec4(vel, 0.0)).xy; float fast = length(along);
          float a = rnd * 6.28 + age * 14.0 * (rnd - 0.5) * (1.0 - landed); vec2 d = vec2(cos(a), sin(a)); float longer = 1.0;
          if (kind == 3.0) { d = fast > 0.2 ? along / fast : vec2(0.0, -1.0); longer = 1.0 + min(fast * 0.22, 3.5); }
          mv.xy += (d * q.x * longer + vec2(-d.y, d.x) * q.y) * size;
          vDepth = -mv.z; gl_Position = projectionMatrix * mv;
        }
        if (vDepth < 0.32) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vUv = vec2((kind + 0.5 + position.x * 0.5) / 8.0, 0.5 + position.y * 0.5);
        vTint = aTint.rgb; vWet = aTint.a; vLight = lightAt(centre, aWorld.x);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec3 uSunColor; uniform vec3 uAir; uniform vec3 fogColor; uniform float fogDensity;
      varying vec2 vUv; varying vec3 vTint; varying vec2 vLight; varying float vFacing; varying float vDepth; varying float vWet;
      void main() {
        vec4 t = texture2D(map, vUv);
        if (t.a < 0.45) discard;
        float g = t.r / t.a;
        vec3 c = vTint * g * (uSunColor * vLight.x * vFacing + uAir * mix(0.4, 1.0, vLight.y));
        c += vWet * vWet * smoothstep(0.85, 1.0, g) * (uSunColor * vLight.x * 0.5 + uAir * 0.6);      // wet things glint
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float f = 1.0 - exp(-fogDensity * fogDensity * vDepth * vDepth);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(fogColor, 1.0)).rgb, f);
      }`,
  });
}
