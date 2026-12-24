// The one lighting and colour setup. World and cabin are two scenes drawn one over the other,
// so they must agree about where the sun is and what colour the haze is.
//
// Every place has its own: src/render/places/<id>.js says what is different from the forest, and useLook() puts it
// here before anything is built. SUN_DIR and LOOK are always the same two objects, so import them and read them while
// building or drawing, never at the top of a module.
import * as THREE from '../../vendor/three.module.js';

/** What `skyColor(d)` of a place may use. d: direction, normalised. uSunDisc: 1 in the sky you see, 0 in reflections. */
const SKY_PARS = 'uniform vec3 uSun; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunColor; uniform float uSunDisc;\n';

/** The forest, a late afternoon. @type {import('../types').Look} */
const FOREST = Object.freeze({
  sun: [-0.55, 0.42, 0.35],
  sunColor: 0xffd9a0,
  sunIntensity: 4.2,
  skyColor: 0xa9bccb,      // hemisphere light, from above
  groundColor: 0x4a4330,   // hemisphere light, bounce
  hemiIntensity: 0.9,
  haze: 0xc9c4b0,
  hazeDensity: 0.0085,     // FogExp2
  zenith: 0x7e9db8,
  horizon: 0xe9dcc0,
  exposure: 1.0,
  worldEnv: 0.75, cabinEnv: 0.7,       // how much the surroundings light things, outside and in the car
  sunShadow: true,
  sky: /* glsl */ `
  vec3 skyColor(vec3 d) {
    float up = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(uHorizon, uZenith, pow(up, 0.55));
    float s = max(dot(d, uSun), 0.0);
    c += uSunColor * (0.35 * pow(s, 6.0) + 0.5 * pow(s, 48.0) + uSunDisc * smoothstep(0.9994, 0.9998, s) * 20.0);
    // below the horizon: dark forest floor
    return mix(c, vec3(0.10, 0.09, 0.06), smoothstep(0.02, -0.18, d.y));
  }`,
  around: /* glsl */ `
  float h(float x){ return fract(sin(x * 91.7) * 4375.5); }
  vec3 around(vec3 d, vec3 c) {
    float a = atan(d.x, d.z) * 24.0;
    float i = floor(a), f = fract(a);
    float top = 0.30 + 0.28 * mix(h(i), h(i + 1.0), f);       // jagged treeline
    float tree = smoothstep(top + 0.03, top - 0.03, d.y);
    vec3 bark = vec3(0.055, 0.060, 0.035) * (0.6 + 0.8 * h(floor(a * 3.0)));
    float gap = smoothstep(0.75, 0.95, h(floor(a * 2.0) + 7.0)) * smoothstep(-0.02, 0.25, d.y);
    return mix(c, mix(bark, c * 0.5, gap * 0.5), tree);
  }`,
  // Crown shapes by tree kind: where it starts (share of height), radius at its foot and near its top, how solid it is.
  // Only for the soft shade far away and under things (world/canopy.js). null: just the lump itself. Not listed: no shade.
  crowns: {
    0: { foot: 0.34, wide: 1.9, top: 0.12, solid: 0.55 },   // spruce
    1: { foot: 0.62, wide: 1.8, top: 0.8, solid: 0.35 },    // pine
    2: { foot: 0.32, wide: 1.8, top: 0.6, solid: 0.3 },     // birch
    3: null, 4: null, 5: null,                              // dead trunk, boulder, stump
  },
  air: [0.36, 0.40, 0.42],             // sky light on dust, steam and whatever else hangs in the air
  farSun: 0.22, farSky: 0.32,          // light on the ground past the last planted tree: 1 = open country
  passing: 4.5,                        // m beside the car, at eye level: what flies past there. Trunks, corn, rock. Only for the speed blur

  // what the outside of the car wears: a film of dust, and mud where it is wet and where it has dried. Linear colours. much: 0 = washed this morning
  grime: { much: 1, dust: [0.31, 0.255, 0.18], dark: [0.075, 0.047, 0.026], pale: [0.19, 0.135, 0.082] },

  // the crew and their car look the same everywhere
  carPaint: 0xc9952c,
  driverSuit: 0xa83a2a,
  navSuit: 0x3d5a80,
});

/** Direction from the ground TOWARD the sun (or the moon), world space. */
export const SUN_DIR = new THREE.Vector3(...FOREST.sun).normalize();
/** @type {import('../types').Look} */
export const LOOK = { ...FOREST };
/** From now on everything is built for this place. @param {Partial<import('../types').Look>} [look] what is different from the forest */
export function useLook(look = {}) {
  for (const k of Object.keys(LOOK)) if (!(k in FOREST)) delete LOOK[k];
  Object.assign(LOOK, FOREST, look);
  SUN_DIR.set(.../** @type {[number, number, number]} */ (LOOK.sun)).normalize();
}

/** Renderer settings every scene and preview must share. */
export function setupRenderer(renderer) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = LOOK.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
}

/** The sky as a GLSL function `vec3 skyColor(vec3 direction)` with the uniforms it needs, for anything that wants to blend into it or mirror it. */
export const skyGlsl = () => SKY_PARS + LOOK.sky;
/** @param {number} disc 1: with the sun itself in it */
export function skyUniforms(disc) {
  return {
    uSun: { value: SUN_DIR.clone() },
    uZenith: { value: new THREE.Color(LOOK.zenith) },
    uHorizon: { value: new THREE.Color(LOOK.horizon) },
    uSunColor: { value: new THREE.Color(LOOK.sunColor) },
    uSunDisc: { value: disc },
  };
}

/** Big inverted sphere that follows the camera. */
export function createSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: skyUniforms(1),
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `varying vec3 vDir; ${skyGlsl()}
      void main(){ gl_FragColor = vec4(skyColor(normalize(vDir)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}

/** Image-based light made from the same sky plus what stands around (a ring of dark forest), for reflections and soft fill. */
export function createEnvironment(renderer) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    uniforms: skyUniforms(0), side: THREE.BackSide, depthWrite: false,
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vDir; ${skyGlsl()} ${LOOK.around}
      void main(){ vec3 d = normalize(vDir); gl_FragColor = vec4(around(d, skyColor(d)), 1.0); }`,
  });
  const ball = new THREE.SphereGeometry(10, 48, 24);
  scene.add(new THREE.Mesh(ball, mat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.02);
  // whoever throws the texture away means all of it
  target.texture.addEventListener('dispose', () => target.dispose());
  pmrem.dispose(); ball.dispose(); mat.dispose();
  return target.texture;
}

/**
 * Sun + sky fill for a scene. The world scene uses world axes. The cabin scene lives in the car's own axes,
 * so call `aim(dirInThatSpace)` every frame with the sun direction rotated into the car.
 */
export function createLights(scene, { shadowSize = 2048, extent = 45, near = 1, far = 160, shadows = true, distance = 80 } = {}) {
  const sun = new THREE.DirectionalLight(LOOK.sunColor, LOOK.sunIntensity);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  const c = sun.shadow.camera;
  c.left = -extent; c.right = extent; c.top = extent; c.bottom = -extent; c.near = near; c.far = far;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const hemi = new THREE.HemisphereLight(LOOK.skyColor, LOOK.groundColor, LOOK.hemiIntensity);
  scene.add(sun, sun.target, hemi);
  const target = new THREE.Vector3();
  return {
    sun, hemi,
    /** @param {THREE.Vector3} dir toward the sun @param {THREE.Vector3} [centre] point the shadow box follows */
    aim(dir, centre) {
      if (centre) target.copy(centre);
      sun.target.position.copy(target);
      sun.position.copy(target).addScaledVector(dir, distance);
      sun.target.updateMatrixWorld();
    },
  };
}
