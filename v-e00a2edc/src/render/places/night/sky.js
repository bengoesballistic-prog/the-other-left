// A night with a moon somewhere behind it. All that matters is that it is a little less black than the trees,
// and that it is not dark at all when lightning says so.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng } from '../../../core/math.js';
import { skyGlsl, skyUniforms } from '../../look.js';

/** @param {import('../../../types').RenderCtx} ctx @param {any} storm */
export function createNightSky({ scene }, storm) {
  const uniforms = { ...skyUniforms(1), uFlash: { value: storm.colour }, uBolt: { value: new THREE.Vector3(0, 0.2, 1) } };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vDir; uniform vec3 uFlash; uniform vec3 uBolt; ${skyGlsl()}
      void main(){ vec3 d = normalize(vDir), c = skyColor(d);
        // clouds lit from inside, brightest where it struck
        float b = max(dot(normalize(d.xz + 1e-5), normalize(uBolt.xz)), 0.0); c += uFlash * (0.035 + 0.17 * pow(b, 6.0)) * (0.25 + 38.0 * c.b) * smoothstep(-0.05, 0.12, d.y);
        // the rest of the wood, row behind row: further than anybody has planted a tree, and just not quite black
        float a = atan(d.x, d.z) * 25.4648, dark = 0.0;
        for (int i = 0; i < 2; i++) {
          float k = float(i), x = a * (1.0 + 0.5 * k) + k * 31.0, crowns = 0.075 + 0.05 * k + 0.10 * (skyNoise(vec2(x * 0.45, k)) - 0.5) + 0.05 * (skyNoise(vec2(x * 2.1, d.y * 22.0 + k)) - 0.5);
          float trunk = smoothstep(0.62, 0.70, skyNoise(vec2(x * 2.6, 4.0 + k))), roof = smoothstep(crowns + 0.012, crowns - 0.012, d.y) * mix(0.72, 1.0, smoothstep(0.03, 0.11, d.y));
          dark = max(dark, max(roof * (0.86 - 0.2 * k), trunk * smoothstep(crowns, crowns - 0.05, d.y)));
        }
        c = mix(c, c * 0.10 + vec3(0.0004, 0.0006, 0.0010), dark);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat); dome.frustumCulled = false; dome.renderOrder = 60; dome.name = 'sky';
  // the bolt itself: a crooked ribbon, made anew for every strike
  const MOST = 420, pos = new Float32Array(MOST * 12), across = new Float32Array(MOST * 4), g = new THREE.BufferGeometry(), idx = [];
  for (let i = 0; i < MOST; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); across.set([-1, 1, -1, 1], a); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('across', new THREE.BufferAttribute(across, 1)); g.setIndex(idx); g.setDrawRange(0, 0);
  const hot = new THREE.ShaderMaterial({
    uniforms: { uPower: { value: 0 } }, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float across; varying float vA; void main(){ vA = across; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: 'varying float vA; uniform float uPower; void main(){ float a = 1.0 - abs(vA), core = smoothstep(0.72, 0.9, a); gl_FragColor = vec4((vec3(0.55, 0.68, 1.0) * a * a * 0.45 + vec3(core)) * min(1.0, uPower * 1.6), 1.0); }',
  });
  const bolt = new THREE.Mesh(g, hot); bolt.frustumCulled = false; bolt.renderOrder = 61; bolt.visible = false; bolt.name = 'bolt';
  scene.add(dome, bolt);

  /** Where it came down, as seen from here: directions only, it is as far as the sky */
  const strike = (bearing, far, seed) => {
    const rng = new Rng(seed); let n = 0; const near = far < 300 ? 2.2 : 1;
    const piece = (a, b, w) => {
      if (n >= MOST) return; const o = n * 12, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, sx = (-dy / l) * w, sy = (dx / l) * w;
      [[a, -1], [a, 1], [b, -1], [b, 1]].forEach(([q, s], i) => { const yaw = bearing + q[0] + s * sx, h = q[1] + s * sy; pos[o + i * 3] = -Math.sin(yaw); pos[o + i * 3 + 1] = h; pos[o + i * 3 + 2] = -Math.cos(yaw); }); n++;
    };
    const run = (x, y, to, step, lean, w, deep) => { while (y > to) { const nx = x + lean * step + rng.gauss() * step * 0.7, ny = y - step * rng.range(0.6, 1.2); piece([x, y], [nx, ny], w); x = nx; y = ny; if (deep && rng.chance(0.10)) run(x, y, y - rng.range(0.10, 0.35), step * 0.7, rng.range(-1.1, 1.1), w * 0.5, deep - 1); } };
    run(rng.range(-0.1, 0.1), 1.1, 0.0, 0.03, rng.range(-0.25, 0.25), 0.011 * near, 2);
    g.setDrawRange(0, n * 6); g.attributes.position.needsUpdate = true;
  };
  return {
    group: dome,
    update() {
      if (storm.fresh && storm.strike) { strike(storm.bearing, storm.strike.far, Math.round(storm.strike.at * 13)); uniforms.uBolt.value.set(-Math.sin(storm.bearing), 0.2, -Math.cos(storm.bearing)); }
      bolt.visible = storm.power > 0.05; hot.uniforms.uPower.value = storm.power;
    },
    dispose() { scene.remove(dome, bolt); for (const m of [dome, bolt]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
