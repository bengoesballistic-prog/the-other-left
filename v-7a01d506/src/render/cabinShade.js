// Trunks and crowns between the car and the sun, as invisible shadow casters in the cabin's own scene.
// This is what makes stripes of light sweep across the dash and everyone's arms as you drive.
// Which kinds of things do that, and how wide their crowns are, is up to the place: Place.casts.
import * as THREE from '../../vendor/three.module.js';
import { SUN_DIR } from './look.js';

const MAX = 48;

/** Blotchy cut-out so crowns let flecks of sun through. */
function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#fff';
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) { g.beginPath(); g.ellipse(r() * 128, r() * 128, 3 + r() * 7, 2 + r() * 4, r() * 3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 4);
  return t;
}

export function createCabinShade(ctx) {
  const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1, 1, 7, 1, true).translate(0, 0.5, 0), ghost, MAX);
  const crownGeo = new THREE.ConeGeometry(1, 1, 9, 1, true).translate(0, 0.5, 0);
  const crown = new THREE.InstancedMesh(crownGeo, ghost, MAX), leaves = leafTexture();
  crown.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaMap: leaves, alphaTest: 0.5, side: THREE.DoubleSide });
  for (const m of [trunk, crown]) { m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; m.count = 0; m.renderOrder = -10; ctx.scene.add(m); }

  const flat = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize();
  const climb = SUN_DIR.y / Math.hypot(SUN_DIR.x, SUN_DIR.z);
  const inv = new THREE.Matrix4(), m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const near = [], casts = ctx.stage.place.casts || {};
  return {
    /** @param {any} run @param {THREE.Matrix4} carMatrix */
    update(run, carMatrix) {
      const { trees } = run.stage, { x, y, z } = run.car.pos;
      inv.copy(carMatrix).invert();
      // only trees standing toward the sun can shade the cabin
      run.stage.treesNear(x + flat.x * 13, z + flat.y * 13, 16, near);
      let n = 0, k = 0;
      for (const i of near) {
        if (n >= MAX) break;
        const wide = casts[trees.kind[i]];
        if (wide === undefined) continue;
        const dx = trees.x[i] - x, dz = trees.z[i] - z;
        const along = dx * flat.x + dz * flat.y, side = Math.abs(dx * flat.y - dz * flat.x);
        const h = trees.h[i];
        if (along < 0.5 || side > 4.5 || trees.y[i] + h < y + along * climb - 1) continue;
        p.set(trees.x[i], trees.y[i], trees.z[i]); q.identity(); s.set(trees.r[i], h, trees.r[i]);
        trunk.setMatrixAt(n++, m.compose(p, q, s).premultiply(inv));
        if (!wide) continue;
        p.y += h * 0.34; q.setFromAxisAngle(up, trees.rot[i]); s.set(wide, h * 0.66, wide);
        crown.setMatrixAt(k++, m.compose(p, q, s).premultiply(inv));
      }
      trunk.count = n; crown.count = k;
      trunk.instanceMatrix.needsUpdate = true; crown.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      ctx.scene.remove(trunk, crown);
      for (const m of [trunk, crown]) { m.geometry.dispose(); m.dispose(); }
      leaves.dispose(); crown.customDepthMaterial?.dispose(); ghost.dispose();
    },
  };
}
