// The big drops on the windscreen in the rain: they land, sit, swallow their neighbours, and run once they are too heavy.
// Slow car: down. Fast car: up, and away from the middle. Always crooked.
//
// How many there are is not decided here but by the grid of the simulation, so that the picture is as bad as the crew thinks it is.
// Only a list of circles; the graphics card draws them into the state of the glass (see RAIN in muck.js).
import * as THREE from '../../../vendor/three.module.js';
import { Rng, clamp, clamp01 } from '../../core/math.js';
import { NU, NV } from '../../core/glass.js';
import { GLASS_L, GLASS_W0, GLASS_W1, PIVOTS, BLADE_FROM } from './wipers.js';
import { QUAD_VERT } from './mud.js';
import { DROP_MAX, MUCK } from './muck.js';

/** drops on a patch of glass that is covered completely */
const PER_CELL = 0.9;
const half = (y) => GLASS_W0 + (GLASS_W1 - GLASS_W0) * (y / GLASS_L);

/** @typedef {{ x: number, y: number, r: number, vx: number, vy: number, hold: number, id: number, run: number }} Drop  metres on the glass, from the middle of its lower edge */

export function createDrops(most) {
  const rng = new Rng(4711), /** @type {Drop[]} */ drops = [], count = new Float32Array(NU * NV);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4), way = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2);
  for (const a of [at, way]) a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aDrop', at); g.setAttribute('aWay', way); g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({ vertexShader: MUCK.rain.dropVert, fragmentShader: MUCK.rain.dropFrag, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const mesh = new THREE.Mesh(g, m), scene = new THREE.Scene(); mesh.frustumCulled = false; scene.add(mesh);

  const cellOf = (x, y) => clamp(Math.floor((y / GLASS_L) * NV), 0, NV - 1) * NU + clamp(Math.floor((x / half(y) * 0.5 + 0.5) * NU), 0, NU - 1);
  const land = (x, y, r) => { if (drops.length < most) drops.push({ x, y, r, vx: 0, vy: 0, hold: rng.range(0.7, 1.35), id: rng.range(0, 1000), run: 0 }); };
  let clock = 0, turn = 0;

  return {
    scene, drops,
    /** @param {number} dt @param {Float32Array} grid @param {number} speed m/s @param {number[][]} legs where the blades went: [from, to] */
    move(dt, grid, speed, legs) {
      clock += dt;
      for (const [a, b] of legs) for (let i = drops.length; i--;) {
        const d = drops[i], lo = Math.min(a, b), hi = Math.max(a, b);
        if (PIVOTS.some((p) => { const dx = d.x - p.x, dy = d.y - p.y, r = Math.hypot(dx, dy), w = Math.atan2(dy, dx), wide = d.r / r; return r > BLADE_FROM - d.r && r < p.r + d.r && w > lo - wide && w < hi + wide; })) drops.splice(i, 1);
      }
      const wind = (Math.abs(speed) / 15) ** 2, uphill = clamp(wind - 1, -1, 1.8);          // below 54 km/h they run down, above it up
      count.fill(0);
      for (let i = drops.length; i--;) {
        const d = drops[i], sideways = (d.x / 0.6) * 0.6 * wind, weight = (d.r / 0.0098) ** 2, pull = Math.hypot(uphill, sideways) * weight;
        d.r += 0.0004 * dt;                                                    // it keeps raining on it
        // stick and slip: hard to get going, easy to keep going
        d.run = pull > (d.run ? 0.4 : 0.85) * d.hold && d.r > 0.0045 ? d.run + dt : 0;
        if (d.run) {
          const fast = 0.11 * Math.min(4, pull) * (0.45 + 0.9 * Math.abs(Math.sin(clock * 2.3 + d.id * 7) * Math.sin(clock * 0.9 + d.id))), crooked = Math.sin(d.y * 95 + d.id) * 0.5 + Math.sin(d.y * 41 + d.id * 3) * 0.7;
          const l = Math.hypot(uphill, sideways) || 1, k = Math.min(1, dt * 12);
          d.vx += ((sideways / l + crooked * Math.abs(uphill / l) * 0.7) * fast - d.vx) * k; d.vy += ((uphill / l) * fast - d.vy) * k;
          d.x += d.vx * dt; d.y += d.vy * dt; d.r -= Math.hypot(d.vx, d.vy) * dt * 0.008;
          if (rng.chance(dt * 9)) land(d.x - d.vx * 0.09, d.y - d.vy * 0.09, rng.range(0.0013, 0.0028));            // what it leaves in its trail
        } else { d.vx = d.vy = 0; }
        if (d.r < 0.0012 || d.y < -d.r || d.y > GLASS_L + d.r || Math.abs(d.x) > half(d.y) + d.r) { drops.splice(i, 1); continue; }
        const c = cellOf(d.x, d.y); count[c] += d.r > 0.003 ? 1 : 0.3;
        if (count[c] > grid[c] * PER_CELL * 1.6 + 0.7) d.r -= 0.005 * dt;       // more than the simulation knows of: it dries
      }
      // Two that touch are one. Only those that move can have met somebody; the rest are looked at in turn, for they grow.
      turn = (turn + 1) % 10;
      for (let i = 0; i < drops.length; i++) for (let j = drops[i].run || i % 10 === turn ? 0 : drops.length; j < drops.length; j++) {
        if (i === j) continue;
        const a = drops[i], b = drops[j], near = (a.r + b.r) * 0.85, dx = a.x - b.x; if (dx > near || dx < -near) continue; const dy = a.y - b.y; if (dx * dx + dy * dy > near * near) continue;
        const [big, small] = a.r >= b.r ? [a, b] : [b, a], v = big.r ** 3, w = small.r ** 3;
        big.x += (small.x - big.x) * (w / (v + w)); big.y += (small.y - big.y) * (w / (v + w)); big.r = Math.min(DROP_MAX, Math.cbrt(v + w)); if (small.run && !big.run) big.run = 0.01;
        drops.splice(small === a ? i : j, 1); if (small === a) { i--; break; } if (j < i) i--; j--;
      }
      // new ones where there should be more
      const often = 1 - Math.exp(-dt * 14);
      for (let c = 0; c < count.length; c++) {
        const lack = grid[c] * PER_CELL - count[c]; if (lack <= 0 || !rng.chance(clamp01(lack) * often * 0.5)) continue;
        const y = (((c / NU) | 0) + rng.next()) / NV * GLASS_L; land((((c % NU) + rng.next()) / NU * 2 - 1) * half(y), y, rng.range(0.0026, 0.0070) * (0.8 + rng.next() ** 4 * 0.9));
      }
      this.fill();
    },
    /** A sheet of water takes most of them along. */
    flush() { for (let i = drops.length; i--;) if (rng.chance(0.75)) drops.splice(i, 1); },
    fill() {
      drops.forEach((d, i) => {
        const v = Math.hypot(d.vx, d.vy), moving = v > 0.004;
        at.setXYZW(i, d.x, d.y, d.r, moving ? Math.min(2.2, v * 14) : 0.12); way.setXY(i, moving ? d.vx / v : 0, moving ? d.vy / v : -1);
      });
      g.instanceCount = drops.length; at.needsUpdate = way.needsUpdate = true;
    },
    clear() { drops.length = 0; g.instanceCount = 0; },
    dispose() { g.dispose(); m.dispose(); },
  };
}

/**
 * A small blurred copy of the last frame, for the drops to show upside down. The frame itself is only copied, never drawn again.
 * @param {any} renderer
 */
export function createLookback(renderer, tri) {
  const size = new THREE.Vector2(), small = new THREE.WebGLRenderTarget(192, 108, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const u = { uFrame: { value: null }, uStep: { value: new THREE.Vector2(1 / 576, 1 / 324) } };
  const m = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: MUCK.rain.shrink, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending }), mesh = new THREE.Mesh(tri, m), scene = new THREE.Scene();
  mesh.frustumCulled = false; scene.add(mesh);
  /** @type {any} */ let frame = null, news = false;
  return {
    texture: small.texture, size,
    /** While the frame is being drawn: everything but what is on the glass is there already. */
    catch() {
      if (renderer.getRenderTarget()) return;            // the mirror, or a picture for somebody else
      renderer.getDrawingBufferSize(size);
      if (!frame || frame.image.width !== size.x || frame.image.height !== size.y) { frame?.dispose(); frame = new THREE.FramebufferTexture(size.x, size.y); frame.minFilter = frame.magFilter = THREE.LinearFilter; }
      renderer.copyFramebufferToTexture(frame); news = true;
    },
    /** @param {(scene: any, target: any) => void} draw */
    shrink(draw) { if (news) { news = false; u.uFrame.value = frame; draw(scene, small); } },
    dispose() { frame?.dispose(); small.dispose(); m.dispose(); },
  };
}
