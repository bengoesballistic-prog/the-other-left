// Speed. What flies past at the edges of the picture smears along the way it goes, and the road in the middle, which has to be read, stays sharp.
//
// Between the world and the things you look through (see _draw() in renderer.js) the picture so far is copied, and one triangle over
// the whole screen draws the smeared copy. It lies just behind the last thing in the cabin, so the depth test keeps it off the car:
// pillars, mirrors and the bonnet stay as sharp as they were, and only what can be seen of the country costs anything.
//
// How long a smear is follows from geometry: the way the car goes, and how near things are. That is not known, so it is guessed: the ground
// is as far below the eye as it always is, and something stands beside the road as far away as this country has it (LOOK.passing).
import * as THREE from '../../vendor/three.module.js';
import { CABIN } from '../core/layout.js';
import { LOOK } from './look.js';
import { smearAt } from './lens.js';

/** m of road that go by while the picture is taken, at full speed: 36 m/s with the shutter open for a 70th of a second */
const TRAVEL = 0.5;
/** the longest smear, in heights of the picture */
const LONGEST = 0.085;
/** Just behind the cabin, which is squeezed into the nearest twentieth of the depth range (NEAREST in renderer.js). */
const BEHIND_THE_CABIN = -0.8995;

const COVER = /* glsl */ `void main() { gl_Position = vec4(position.xy, ${BEHIND_THE_CABIN}, 1.0); }`;
const VERT = /* glsl */ `
  uniform vec2 uLens; uniform mat3 uTurn; uniform vec3 uGoing; uniform float uBeside;
  varying vec2 vAt; varying vec2 vFlow; varying float vGround; varying float vBeside;
  void main() {
    gl_Position = vec4(position.xy, ${BEHIND_THE_CABIN}, 1.0);
    vec2 ray = position.xy * uLens; vec3 way = uTurn * vec3(ray, -1.0);
    vAt = position.xy * 0.5 + 0.5;
    // everything flies away from the point we are heading for, or toward it when we look back; all of this is linear across the screen
    vFlow = -(uGoing.xy + ray * uGoing.z) / uLens * 0.5;
    vec2 ahead = normalize((uTurn * uGoing).xz + vec2(0.0, 1e-5));
    vGround = -way.y / ${CABIN.driverEye.y.toFixed(2)}; vBeside = (way.x * ahead.y - way.z * ahead.x) / uBeside;
  }`;
const FRAG = /* glsl */ `
  uniform sampler2D uFrame; uniform float uMuch; uniform float uWide; uniform float uDice; uniform vec2 uPixel;
  varying vec2 vAt; varying vec2 vFlow; varying float vGround; varying float vBeside;
  void main() {
    vec2 smear = vFlow * max(vGround, abs(vBeside)) * uMuch;
    float l = length(smear * vec2(uWide, 1.0)); smear *= min(1.0, ${LONGEST.toFixed(3)} / max(l, 1e-5));
    // shorter than a pixel: leave what is there, with all its smooth edges
    float px = length(smear * uPixel); if (px < 1.0) discard;
    // a look at the copy every few pixels: long smears need more of them, and there are not many of those
    float n = floor(clamp(4.0 + px / 6.0, 6.0, MOST));
    float dice = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uDice);
    vec4 sum = vec4(0.0);
    for (float i = 0.0; i < n; i++) {
      vec4 c = textureLod(uFrame, vAt + smear * ((i + dice) / n - 0.5), 0.0);
      // The car is in the copy as well, marked by its alpha. It must not leave a ghost beside every pillar.
      float w = smoothstep(0.5, 1.0, c.a);
      sum += vec4(c.rgb * c.rgb, 1.0) * w;               // light adds up squared, more or less: lamps draw streaks, not shadows
    }
    // through a gap so narrow that there is only car around it: as it was
    gl_FragColor = vec4(sum.a > 0.01 ? sqrt(sum.rgb / sum.a) : textureLod(uFrame, vAt, 0.0).rgb, 1.0);
  }`;

export class SpeedBlur {
  /** @param {number} most how many looks at the copy the longest smear may take */
  constructor(most) {
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    /** what is on the screen, copied @type {any} */
    this.frame = null;
    this.u = {
      uFrame: { value: null }, uLens: { value: new THREE.Vector2() }, uTurn: { value: new THREE.Matrix3() }, uGoing: { value: new THREE.Vector3() }, uBeside: { value: 5 },
      uMuch: { value: 0 }, uWide: { value: 1 }, uDice: { value: 0 }, uPixel: { value: new THREE.Vector2() },
    };
    const mark = (alpha, func) => new THREE.ShaderMaterial({ vertexShader: COVER, fragmentShader: `void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, ${alpha}); }`, depthWrite: false, depthFunc: func, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor });
    const smear = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, defines: { MOST: most.toFixed(1) }, depthWrite: false, transparent: true, blending: THREE.NoBlending });
    // Only alpha: 0 where the car is, 1 where the world is. Then the smear, and then the car is solid again.
    this.materials = [mark('0.0', THREE.GreaterDepth), mark('1.0', THREE.LessEqualDepth), smear, mark('1.0', THREE.GreaterDepth)];
    this.scene = new THREE.Scene(); this.tri = tri;
    this.materials.forEach((m, i) => { const o = new THREE.Mesh(tri, m); o.frustumCulled = false; o.renderOrder = i; if (m === smear) o.onBeforeRender = (gl) => this._copy(gl); this.scene.add(o); });
  }

  _copy(gl) {
    const size = gl.getDrawingBufferSize(_size);
    if (!this.frame || this.frame.image.width !== size.x || this.frame.image.height !== size.y) { this.frame?.dispose(); this.frame = new THREE.FramebufferTexture(size.x, size.y); this.frame.minFilter = this.frame.magFilter = THREE.LinearFilter; }
    gl.copyFramebufferToTexture(this.frame);
    this.u.uFrame.value = this.frame; this.u.uPixel.value.copy(size);
  }

  /**
   * After the solid parts of the cabin and the whole world, before anything you look through.
   * @param {any} gl @param {any} camera the world's @param {import('../types').Run} run
   */
  draw(gl, camera, run) {
    const { u } = this, v = run.car.vel, near = LOOK.passing, much = smearAt(Math.hypot(v.x, v.y, v.z));
    if (!much) return;
    const p = camera.projectionMatrix.elements, at = camera.matrixWorld.elements;
    u.uLens.value.set(1 / p[0], 1 / p[5]); u.uTurn.value.setFromMatrix4(camera.matrixWorld);
    u.uGoing.value.set(v.x, v.y, v.z).normalize().transformDirection(camera.matrixWorldInverse);
    u.uMuch.value = much * TRAVEL; u.uWide.value = camera.aspect; u.uBeside.value = typeof near === 'function' ? near(run) : near;
    // another grain for every bit of road, or it would look like dirt on the screen. While the game is paused it stands still with the rest
    u.uDice.value = Math.abs((at[12] + at[14]) * 3.7) % 1;
    gl.render(this.scene, camera);
  }

  dispose() { this.frame?.dispose(); this.frame = null; this.tri.dispose(); for (const m of this.materials) m.dispose(); }
}
const _size = new THREE.Vector2();
