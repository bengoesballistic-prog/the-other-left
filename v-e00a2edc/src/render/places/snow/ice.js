// Pressure ridges: where the ice of the lake has pushed against itself all winter and broken up into slabs. They keep well away
// from the crossing, further out than anybody gets before the run is called off, so nobody can drive into one.
import * as THREE from '../../../../vendor/three.module.js';
import { Rng, lerp, noise2, smoothstep } from '../../../core/math.js';
import { litMaterial, shadeOf } from '../../forest/shade.js';
import { SNOW_LIGHT } from './light.js';

/** seen from the middle of the crossing, like the shore in core/places/snow.js: [share of half its length along it, m to the right of it] */
const RIDGES = [
  [[-0.66, 150], [-0.42, 104], [-0.1, 92], [0.16, 118], [0.5, 142], [0.9, 118], [1.28, 150], [1.62, 220]],
  [[-0.3, 330], [0.05, 262], [0.5, 286], [0.95, 246], [1.35, 300], [1.7, 330]],
];
const CLEAR = 44;      // m from the edge of the road
const STRETCH = 110;   // m of ridge that are in the picture together, or not at all

/** @param {import('../../../types').RenderCtx} ctx @returns {import('../../../types').RenderModule} */
export function createRidges(ctx) {
  const { stage, scene, quality } = ctx, { level, lakeAt } = stage.survey, [[a, b]] = stage.parts.lake, i0 = Math.round(a), i1 = Math.round(b), { px, pz } = stage;
  const mx = (px[i0] + px[i1]) / 2, mz = (pz[i0] + pz[i1]) / 2, half = Math.hypot(px[i1] - px[i0], pz[i1] - pz[i0]) / 2, ux = (px[i1] - px[i0]) / half / 2, uz = (pz[i1] - pz[i0]) / half / 2;
  const rng = new Rng(2210), pos = { s: 0, lat: 0, dist: 0, yaw: 0, edge: 0 }, near = [], every = quality.level === 'low' ? 1.8 : 1.0, stretches = [];
  const free = (x, z) => { stage.locate(x, z, null, pos); return pos.edge > CLEAR && lakeAt(x, z) > 5 && !stage.treesNear(x, z, 9, near).length; };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let P = [], N = [], K = [], I = [];
  /** a broken plate of ice, w x h x d, standing on its edge and leaning. own: its shade of blue */
  const slab = (x, y, z, yaw, lean, roll, w, h, d, own) => {
    m.compose(v.set(x, y, z), q.setFromEuler(e.set(lean, yaw, roll, 'YXZ')), one);
    // no slab is square: the corners at the top are knocked off
    const top = [rng.range(0.55, 1), rng.range(0.7, 1), rng.range(0.55, 1), rng.range(0.7, 1)], corner = (sx, sy, sz) => { const k = sy > 0 ? (sx < 0 ? top[0] : top[2]) : 1, up = sy > 0 ? (sx < 0 ? top[1] : top[3]) : 0; return new THREE.Vector3((sx * w * k) / 2, up * h, (sz * d) / 2).applyMatrix4(m); };
    // two broad sides and the broken edge on top: from forty metres nobody misses the rest
    for (const side of [1, -1, 0]) {
      const at = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, r]) => (side ? corner(p * side, r, side) : corner(p, 1, -r))), n = at[1].clone().sub(at[0]).cross(at[3].clone().sub(at[0])).normalize(), f = P.length / 3;
      for (const c of at) { P.push(c.x, c.y, c.z); N.push(n.x, n.y, n.z); K.push(own, c === at[2] || c === at[3] || !side ? 1 : 0); }
      I.push(f, f + 1, f + 2, f, f + 2, f + 3);
    }
  };
  const cut = () => { if (I.length) stretches.push([P, N, K, I]); P = []; N = []; K = []; I = []; };
  for (const line of RIDGES) {
    const pts = line.map(([u, w]) => new THREE.Vector3(mx + ux * u * half - uz * w, 0, mz + uz * u * half + ux * w)), curve = new THREE.CatmullRomCurve3(pts), long = curve.getLength(), at = new THREE.Vector3(), dir = new THREE.Vector3();
    let last = -1, from = 0;
    for (let s = 0, step = 0; s < long; s += every * rng.range(0.6, 1.4), step++) {
      curve.getPointAt(s / long, at); curve.getTangentAt(s / long, dir);
      const wob = 2.2 * noise2(s / 19, 3.3, 61) + 0.8 * noise2(s / 5, 9.1, 62), x = at.x - dir.z * wob, z = at.z + dir.x * wob, tall = smoothstep(-0.45, 0.65, noise2(s / 27, 1.7, 63)) * smoothstep(0, 14, Math.min(s, long - s));
      if (!free(x, z)) { last = -1; continue; }
      const yaw = Math.atan2(dir.x, dir.z) + Math.PI / 2;
      // snow has blown against it: a low bank under everything, with its lee side drawn out
      if (last < 0 || step % 3 === 0) {
        const f = P.length / 3;
        for (const [o, y] of [[-2.6, 0], [-0.8, 0.30], [0.3, 0.36], [1.6, 0.16], [4.4, 0]]) { const r = noise2((x + o) / 1.3, z / 1.3, 64); P.push(x - dir.z * o, level - 0.05 + y * (0.35 + 0.9 * tall) * (1 + 0.6 * r), z + dir.x * o); N.push(-dir.z * o * 0.12, 1, dir.x * o * 0.12); K.push(-1, 0); }
        if (last >= 0) for (let k = 0; k < 4; k++) I.push(last + k, f + k, last + k + 1, last + k + 1, f + k, f + k + 1);
        last = f;
        if (s - from > STRETCH) { cut(); last = -1; from = s; }
      }
      for (let k = 0; k < 2; k++) {
        const o = rng.gauss() * 0.7, h = lerp(0.35, 1.5, tall) * rng.range(0.5, 1.15);
        slab(x - dir.z * o, level - 0.18, z + dir.x * o, yaw + rng.range(-0.7, 0.7), rng.range(-1.05, 1.05), rng.range(-0.3, 0.3), rng.range(0.7, 2.1), h, rng.range(0.1, 0.24), rng.next());
      }
    }
    cut();
  }
  const material = litMaterial(shadeOf(scene), {
    vertexHead: 'attribute vec2 aIce; varying vec2 vIce; varying vec3 vN;', vertex: 'worldPos = position; worldNormal = normalize(normal); vN = worldNormal; vIce = aIce;', fragmentHead: `${SNOW_LIGHT} varying vec2 vIce; varying vec3 vN;`, side: THREE.DoubleSide,
    fragment: /* glsl */ `
      vec3 n = normalize(vN), toEye = normalize(uEye - vWorld); if (vIce.x >= 0.0 && dot(n, toEye) < 0.0) n = -n;
      vec2 near = nearSun(1.0); float sun = mix(1.0, near.x, near.y);
      if (vIce.x < 0.0) gl_FragColor = vec4(snowShine(vec3(0.86, 0.885, 0.925), n, sun, 1.0, 0.95), 1.0);
      else {
        // broken edges are white, the plates behind them are the blue of everything they have let through
        float edge = smoothstep(0.80, 1.0, vIce.y), rime = smoothstep(0.35, 0.75, n.y + 0.35 * (hash3(floor(vWorld * 14.0)) - 0.5));
        vec3 c = mix(mix(vec3(0.16, 0.36, 0.44), vec3(0.40, 0.60, 0.68), vIce.x), vec3(0.80, 0.86, 0.90), max(edge * 0.75, rime));
        float toward = max(dot(-toEye, uSun), 0.0), e = pow(1.0 - max(dot(n, toEye), 0.0), 4.0), hot = pow(max(dot(reflect(-toEye, n), uSun), 0.0), 60.0);
        gl_FragColor = vec4(snowShine(c, n, sun, 1.0, 1.0) + c * vec3(0.55, 1.0, 1.05) * sunColour() * sun * (0.05 + 0.42 * toward * toward * toward), 1.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.42, 0.56, 0.78), 0.55 * e) + sunColour() * sun * hot * 0.8;
      }`,
  });
  const group = new THREE.Group(), eye = new THREE.Vector3(); group.name = 'pressure ridges';
  const parts = stretches.map(([p, n, k, i]) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aIce', new THREE.Float32BufferAttribute(k, 2)); g.setIndex(i); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material); mesh.name = 'pressure ridge'; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.renderOrder = 4; group.add(mesh);
    return { mesh, g };
  });
  scene.add(group);
  return {
    update(dt, run, view, camera) { if (camera) for (const { mesh, g } of parts) mesh.visible = eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(g.boundingSphere.center) < 330; },
    dispose() { scene.remove(group); for (const { g } of parts) g.dispose(); material.dispose(); },
  };
}
