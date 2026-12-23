// Somebody is always watching. At the edge of the light two dots look up, think about it, turn, and are gone.
// And there is one owl.
import * as THREE from '../../../../vendor/three.module.js';
import { clamp01, damp, smoothstep, wrapAngle } from '../../../core/math.js';
import { Growth } from './growth.js';
import { nightMaterial } from './light.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** what each vertex belongs to */
const BODY = 0, HEAD = 1, LEG = 2, EYE = 6, TAIL = 7, WING = 8;

/** @param {(k: Growth, part: (id: number, fn: () => void) => void) => void} make */
function creature(make) {
  const k = new Growth(), parts = [];
  make(k, (id, fn) => { const from = k.wood.p.length / 3; fn(); for (let i = from; i < k.wood.p.length / 3; i++) parts[i] = id; });
  const g = k.geometry('wood'); g.setAttribute('aPart', new THREE.Float32BufferAttribute(Float32Array.from(parts), 1)); return g;
}
const eye = (k, x, y, z, r) => { k.tube([V(x, y, z - r), V(x, y, z - r * 0.5), V(x, y, z), V(x, y, z + r * 0.4)], [0.001, r * 0.86, r, 0.001], 6); };

/** Facing -Z. Shoulders at 0.95 m */
const deer = () => creature((k, part) => {
  part(BODY, () => k.tube([V(0, 0.92, 0.62), V(0, 0.93, 0.5), V(0, 0.90, 0.2), V(0, 0.88, -0.15), V(0, 0.94, -0.42), V(0, 1.06, -0.56)], [0.05, 0.15, 0.18, 0.185, 0.16, 0.09], 9));
  part(HEAD, () => {
    k.tube([V(0, 0.98, -0.48), V(0, 1.18, -0.62), V(0, 1.36, -0.70), V(0, 1.44, -0.72)], [0.12, 0.085, 0.066, 0.05], 8);
    k.tube([V(0, 1.45, -0.62), V(0, 1.46, -0.70), V(0, 1.42, -0.84), V(0, 1.37, -0.95), V(0, 1.355, -0.99)], [0.03, 0.078, 0.062, 0.036, 0.015], 8);
    for (const s of [-1, 1]) {
      k.tube([V(s * 0.05, 1.50, -0.66), V(s * 0.12, 1.58, -0.64), V(s * 0.17, 1.65, -0.62)], [0.016, 0.040, 0.004], 5);
      // a young stag, still counting on his fingers
      let at = V(s * 0.03, 1.52, -0.68); const pts = [at.clone()]; for (const [x, y, z] of [[0.05, 0.12, 0.05], [0.05, 0.14, 0.02], [-0.01, 0.13, -0.05]]) { at = at.clone().add(V(s * x, y, z)); pts.push(at.clone()); } k.tube(pts, [0.014, 0.011, 0.009, 0.003], 4); k.tube([pts[1], pts[1].clone().add(V(s * 0.03, 0.10, -0.12))], [0.009, 0.002], 4);
    }
  });
  part(EYE, () => { for (const s of [-1, 1]) eye(k, s * 0.058, 1.455, -0.775, 0.021); });
  [[-0.10, -0.40], [0.10, -0.40], [-0.10, 0.44], [0.10, 0.44]].forEach(([x, z], i) => part(LEG + i, () => k.tube([V(x, 0.92, z), V(x, 0.62, z + (i < 2 ? 0.02 : -0.03)), V(x, 0.48, z + (i < 2 ? 0 : 0.07)), V(x, 0.05, z + (i < 2 ? 0.01 : 0.02)), V(x, 0, z)], [0.09, 0.055, 0.032, 0.019, 0.024], 6)));
  part(TAIL, () => k.tube([V(0, 0.99, 0.60), V(0, 0.93, 0.70), V(0, 0.84, 0.72)], [0.035, 0.05, 0.008], 5));
});
const fox = () => creature((k, part) => {
  part(BODY, () => k.tube([V(0, 0.36, 0.34), V(0, 0.37, 0.26), V(0, 0.36, 0.0), V(0, 0.36, -0.18), V(0, 0.42, -0.28)], [0.03, 0.082, 0.085, 0.095, 0.06], 8));
  part(HEAD, () => { k.tube([V(0, 0.40, -0.22), V(0, 0.47, -0.32), V(0, 0.50, -0.36)], [0.075, 0.062, 0.05], 7); k.tube([V(0, 0.50, -0.30), V(0, 0.50, -0.36), V(0, 0.48, -0.44), V(0, 0.46, -0.54)], [0.03, 0.068, 0.036, 0.010], 7); for (const s of [-1, 1]) k.tube([V(s * 0.04, 0.54, -0.34), V(s * 0.055, 0.60, -0.335), V(s * 0.062, 0.655, -0.33)], [0.032, 0.022, 0.002], 4); });
  part(EYE, () => { for (const s of [-1, 1]) eye(k, s * 0.033, 0.515, -0.412, 0.013); });
  [[-0.05, -0.20], [0.05, -0.20], [-0.05, 0.24], [0.05, 0.24]].forEach(([x, z], i) => part(LEG + i, () => k.tube([V(x, 0.34, z), V(x, 0.18, z + (i < 2 ? 0 : 0.03)), V(x, 0.02, z), V(x, 0, z - 0.03)], [0.045, 0.024, 0.016, 0.018], 5)));
  part(TAIL, () => k.tube([V(0, 0.37, 0.32), V(0, 0.30, 0.48), V(0, 0.24, 0.66), V(0, 0.24, 0.80)], [0.025, 0.058, 0.066, 0.006], 7));
});
/** A barn owl: white underneath, and quite sure of itself */
const owl = () => creature((k, part) => {
  part(BODY, () => k.tube([V(0, 0.0, 0.10), V(0, 0.06, 0.05), V(0, 0.18, 0), V(0, 0.27, -0.01)], [0.02, 0.07, 0.092, 0.06], 8));
  part(HEAD, () => k.tube([V(0, 0.27, 0.035), V(0, 0.32, 0.01), V(0, 0.33, -0.05), V(0, 0.325, -0.075)], [0.05, 0.082, 0.076, 0.03], 9));
  part(EYE, () => { for (const s of [-1, 1]) eye(k, s * 0.028, 0.335, -0.082, 0.012); });
  part(TAIL, () => k.tube([V(0, 0.05, 0.08), V(0, -0.06, 0.13)], [0.05, 0.012], 5));
  for (const s of [-1, 1]) part(WING + (s < 0 ? 0 : 1), () => k.tube([V(s * 0.06, 0.22, 0.0), V(s * 0.22, 0.24, -0.02), V(s * 0.36, 0.23, 0.02), V(s * 0.48, 0.21, 0.07)], [0.05, 0.085, 0.075, 0.01], 6));
});

const VERTEX = /* glsl */ `
  vec3 q = position, m = normal; float part = aPart; vPart = part; vRest = position;
  #ifdef OWL
    if (part > 7.5) { float s = part < 8.5 ? -1.0 : 1.0; q.y = (q.y - 0.22) * 0.22 + 0.22; vec2 a = vec2(q.x - s * 0.06, q.y - 0.22); float f = mix(-1.45 * s, s * (0.25 + 0.75 * sin(uRun.y * 2.0)), uRun.x), c = cos(f), d = sin(f); q.xy = vec2(c * a.x - d * a.y, d * a.x + c * a.y) * mix(vec2(0.62, 0.7), vec2(1.0), uRun.x) + vec2(s * 0.06, 0.22); m = vec3(-d, c, 0.0); }
  #else
    if (part > 1.5 && part < 5.5) { float k = part - 2.0, hip = uTall * 0.62; float a = uRun.x * (k < 1.5 ? 0.85 : -0.85) * sin(uRun.y + (k < 1.5 ? 0.0 : 0.5) + 0.5 * mod(k, 2.0)), c = cos(a), d = sin(a); vec2 l = vec2(q.y - hip, q.z); q.yz = vec2(c * l.x - d * l.y + hip, d * l.x + c * l.y); }
    if (part > 6.5) q.y += uRun.x * 0.22 * uTall * (q.z - 0.3);
  #endif
  if (part == 1.0 || part == 6.0) { vec3 at = uNeck; float a = uLook.x, c = cos(a), d = sin(a); q -= at; q.xz = vec2(c * q.x + d * q.z, c * q.z - d * q.x); m.xz = vec2(c * m.x + d * m.z, c * m.z - d * m.x); float b = uLook.y, e = cos(b), f = sin(b); q.yz = vec2(e * q.y - f * q.z, f * q.y + e * q.z); q += at; }
  worldPos = (modelMatrix * vec4(q, 1.0)).xyz; worldNormal = normalize(mat3(modelMatrix) * m); vN = worldNormal;`;
const COAT = {
  deer: 'float fur = 0.55 + 0.45 * sin(vRest.z * 61.0 + 7.0 * sin(vRest.y * 23.0)) * sin(vRest.y * 97.0 + 5.0 * sin(vRest.z * 31.0)); vec3 c = mix(vec3(0.070, 0.042, 0.025), vec3(0.125, 0.105, 0.080), smoothstep(0.90, 0.68, vRest.y + 0.04 * fur) * step(vPart, 0.5)) * (0.7 + 0.6 * fur); if (vPart > 6.5) c = vec3(0.55, 0.52, 0.46); if (vRest.y > 1.6 && abs(vRest.x) > 0.02) c = vec3(0.16, 0.13, 0.09);',
  fox: 'vec3 c = mix(vec3(0.21, 0.058, 0.012), vec3(0.50, 0.46, 0.40), smoothstep(0.33, 0.28, vRest.y) * step(vPart, 1.5)); if (vPart > 1.5 && vPart < 5.5) c = mix(vec3(0.02), c, smoothstep(0.12, 0.22, vRest.y)); if (vPart > 6.5) c = mix(c, vec3(0.62, 0.60, 0.55), smoothstep(0.66, 0.70, vRest.z));',
  owl: 'vec3 c = mix(vec3(0.36, 0.25, 0.12), vec3(0.72, 0.70, 0.64), smoothstep(0.02, -0.05, vRest.z)); if (vPart > 7.5) c = mix(vec3(0.62, 0.58, 0.50), vec3(0.34, 0.24, 0.12), step(0.0, n.y) * 0.8);',
};

/** @param {import('../../../types').RenderCtx} ctx */
export function createEyes(ctx) {
  const { scene, stage } = ctx, group = new THREE.Group(); group.name = 'eyes'; const shapes = { deer: deer(), fox: fox(), owl: owl() }, all = [], at = V(0, 0, 0), pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 };
  const how = { deer: { tall: 1, neck: V(0, 1.0, -0.5), shy: 27, fast: 9, hop: 0.42, stride: 9 }, fox: { tall: 0.4, neck: V(0, 0.42, -0.26), shy: 20, fast: 6.5, hop: 0.10, stride: 15 }, owl: { tall: 0.4, neck: V(0, 0.28, 0), shy: 19, fast: 7.5, hop: 0, stride: 8 } };
  for (const p of stage.props) {
    const kind = /** @type {'deer' | 'fox' | 'owl'} */ (p.kind); if (!shapes[kind]) continue; const h = how[kind];
    const own = { uRun: { value: new THREE.Vector2(0, 0) }, uLook: { value: new THREE.Vector2(0, 0) }, uNeck: { value: h.neck }, uTall: { value: h.tall } };
    const material = nightMaterial(scene, {
      uniforms: own, defines: kind === 'owl' ? { OWL: 1 } : {}, vertexHead: 'attribute float aPart; uniform vec2 uRun; uniform vec2 uLook; uniform vec3 uNeck; uniform float uTall; varying vec3 vN; varying vec3 vRest; varying float vPart;', vertex: VERTEX, fragmentHead: 'varying vec3 vN; varying vec3 vRest; varying float vPart;',
      fragment: `vec3 n = normalize(vN), p = vWorld;
        // the back of the eye is a mirror. That is the whole trick
        if (vPart > 5.5 && vPart < 6.5) { gl_FragColor = vec4(${kind === 'fox' ? 'vec3(0.75, 1.0, 0.45)' : kind === 'owl' ? 'vec3(1.0, 0.62, 0.25)' : 'vec3(1.0, 0.92, 0.62)'} * (beam(p) * 0.85 * (0.25 + 0.75 * max(0.0, dot(n, normalize(uEye - p)))) + 0.03), 1.0); }
        else { ${COAT[kind]} gl_FragColor = vec4(night(p, n, c, 0.0, 2.0), 1.0); }`,
    });
    const mesh = new THREE.Mesh(shapes[kind], material); mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = kind; mesh.renderOrder = 3; mesh.frustumCulled = false; mesh.rotation.order = 'YXZ'; group.add(mesh);
    const y = kind === 'owl' ? p.y + 1.08 : p.y; all.push({ p, kind, h, mesh, own, home: V(p.x, y, p.z), yaw: p.yaw, turn: p.yaw, gone: 0, run: 0, seen: 0, phase: 0, way: 0, away: 0 });
  }
  // from far away an eye is smaller than a pixel, and still you see it
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const dots = new THREE.InstancedBufferAttribute(new Float32Array(all.length * 8), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAt', dots); g.instanceCount = 0;
  const glow = nightMaterial(scene, { vertexHead: 'attribute vec4 aAt; varying vec2 vQ;', vertex: 'vQ = position.xy; { vec3 z = normalize(uEye - aAt.xyz), x = normalize(vec3(z.z, 0.0, -z.x)); float d = distance(uEye, aAt.xyz), w = aAt.w * 2.0 + d * 0.0032; worldPos = aAt.xyz + z * 0.05 + (x * position.x + cross(z, x) * position.y) * w; worldNormal = z; }', fragmentHead: 'varying vec2 vQ;', fragment: 'float r = length(vQ); if (r > 1.0) discard; gl_FragColor = vec4(beam(vWorld) * vec3(1.0, 0.92, 0.6) * (0.16 * pow(1.0 - r, 2.0) + 0.5 * smoothstep(0.38, 0.16, r)), 1.0);' });
  glow.transparent = true; glow.depthWrite = false; glow.blending = THREE.AdditiveBlending; const shine = new THREE.Mesh(g, glow); shine.frustumCulled = false; shine.renderOrder = 43; group.add(shine);
  scene.add(group);
  const EYES = { deer: [[-0.058, 1.455, -0.785], [0.058, 1.455, -0.785]], fox: [[-0.033, 0.515, -0.42], [0.033, 0.515, -0.42]], owl: [[-0.028, 0.335, -0.09], [0.028, 0.335, -0.09]] };
  return {
    group,
    update(dt, run) {
      const { car } = run; let n = 0; dt = Math.min(dt, 0.1);
      for (const a of all) {
        const { h, mesh, own } = a, dx = car.pos.x - a.home.x, dz = car.pos.z - a.home.z, d = Math.hypot(dx, dz);
        mesh.visible = d < 60 && a.gone < 1; if (!mesh.visible) { if (d > 90 && a.gone) { a.gone = a.run = a.seen = 0; a.turn = a.yaw; own.uRun.value.set(0, 0); } continue; }
        if (d < 42 && run.phase !== 'ready') a.seen += dt;
        // long enough to be seen, then away from the road, into the dark
        const flee = (d < h.shy && a.seen > 0.55) || a.run > 0;
        if (flee) {
          if (!a.run) { stage.locate(a.home.x, a.home.z, a.p.s, pos); a.away = a.kind === 'owl' ? pos.yaw - 0.55 * Math.sign(-pos.lat || 1) : pos.yaw - Math.sign(pos.lat || 1) * 1.9; }
          a.run += dt; a.turn += wrapAngle(a.away - a.turn) * Math.min(1, dt * 5);
        }
        const v = a.run ? h.fast * smoothstep(0.12, 0.7, a.run) : 0, going = clamp01(v / h.fast); a.phase += dt * (a.run ? h.stride : 0); a.way = a.run ? a.way + v * dt : 0;
        at.set(a.home.x - Math.sin(a.turn) * a.way, 0, a.home.z - Math.cos(a.turn) * a.way);
        at.y = a.kind === 'owl' ? a.home.y + 1.5 * smoothstep(0, 1.3, a.run) + 0.10 * Math.sin(a.phase * 2) * going : stage.heightAt(at.x, at.z) + h.hop * going * Math.max(0, Math.sin(a.phase + 1.2));
        mesh.position.copy(at); mesh.rotation.set(a.kind === 'owl' ? -0.75 * going : -0.16 * going * Math.cos(a.phase + 1.2), a.turn, 0);
        const face = wrapAngle(Math.atan2(-(car.pos.x - at.x), -(car.pos.z - at.z)) - a.turn), look = a.seen > 0.05 && !going ? Math.max(-1.7, Math.min(1.7, face)) : 0;
        own.uLook.value.set(damp(own.uLook.value.x, look, 9, dt), damp(own.uLook.value.y, a.seen > 0.05 || a.kind === 'owl' ? 0 : -0.75, 6, dt)); own.uRun.value.set(going, a.phase);
        if (a.run > 3.2) a.gone = 1;
        // the dots, while somebody looks this way
        const facing = Math.abs(wrapAngle(face - own.uLook.value.x)); if (facing > 1.0 || a.seen < 0.05) continue;
        for (const [x, y, z] of EYES[a.kind]) { at.set(x, y, z).sub(h.neck); at.applyAxisAngle(_y, own.uLook.value.x).add(h.neck).applyAxisAngle(_y, a.turn).add(mesh.position); dots.setXYZW(n++, at.x, at.y, at.z, (a.kind === 'deer' ? 0.020 : 0.013) * (1 - smoothstep(0.6, 1.0, facing))); }
      }
      g.instanceCount = n; shine.visible = n > 0; dots.needsUpdate = true;
    },
    reset() { for (const a of all) { a.gone = a.run = a.seen = a.way = a.phase = 0; a.turn = a.yaw; a.own.uRun.value.set(0, 0); } },
    dispose() { scene.remove(group); for (const k of Object.values(shapes)) k.dispose(); for (const a of all) a.mesh.material.dispose(); g.dispose(); glow.dispose(); },
  };
}
const _y = V(0, 1, 0);
