// Sandbags (v73): small khaki bags laid two high along the front edge of Engineers' trenches and round foxholes
// (Construction.bags, world/construction.js). One InstancedMesh of a pillow shape; each bag sits on the ground
// under it, the top layer on the bottom one, a little lighter or darker, a little turned. Redrawn only when bags
// are laid or knocked down (Construction.bagsVersion). Scenery: cover comes from the trench or foxhole itself.
import * as THREE from 'three';
import { SANDBAG } from './construction.js';

const COLOURS = [0xa79a72, 0x9c8f68, 0xb0a47c, 0x948862];

// A pillow: a low sphere squashed into a bag 1 x 1 x 1 (scaled per bag), flat underneath.
export function bagGeometry() {
  const g = new THREE.SphereGeometry(0.5, 10, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z) / 0.5;
    x *= 1.12; z *= 1.08;                                   // fuller at the corners
    y = y < 0 ? y * 0.25 : y * (0.9 + 0.1 * (1 - r));       // flat bottom, rounded top
    p.setXYZ(i, x, (y + 0.125) / 0.625, z);                 // (0 at the bottom, 1 at the top)
  }
  g.computeVertexNormals();
  return g;
}

export class SandbagView {
  constructor(scene, heightAt) {
    this.scene = scene;
    this.heightAt = heightAt;
    this.geo = bagGeometry();
    this.mat = new THREE.MeshLambertMaterial();
    this.mesh = null;
    this.version = -1;
    this.count = 0;                                         // bags drawn (tests)
  }

  // Redraw if the bags changed since last time.
  // stale: the ground changed (a crater, a blast's rim, more digging), so every bag is set on the ground again (v131).
  update(construction) {
    if (!construction || (construction.bagsVersion === this.version && !this.stale)) return;
    this.version = construction.bagsVersion;
    this.stale = false;
    const bags = construction.bags, n = bags.length;
    if (!this.mesh || this.mesh.instanceMatrix.count < n) {
      if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); }
      this.mesh = new THREE.InstancedMesh(this.geo, this.mat, Math.max(64, Math.ceil(n * 1.5)));
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;
      this.mesh.frustumCulled = false;
      this.scene.add(this.mesh);
    }
    const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), C = new THREE.Color();
    bags.forEach((b, i) => {
      const h = (Math.sin(b.x * 12.9898 + b.z * 78.233) * 43758.5453) % 1, j = h - Math.floor(h);
      // On the highest ground under the bag (its ends and sides, so it never sinks into the bank or a crater's
      // rim and always shows), the top layer on the bottom one.
      const c = Math.cos(b.rot), s = Math.sin(b.rot), hl = SANDBAG.len * 0.45, hw = SANDBAG.wid * 0.45, H = this.heightAt;
      const y = Math.max(H(b.x, b.z), H(b.x + c * hl, b.z - s * hl), H(b.x - c * hl, b.z + s * hl), H(b.x + s * hw, b.z + c * hw), H(b.x - s * hw, b.z - c * hw)) - 0.02;
      E.set(0, b.rot + (j - 0.5) * 0.18, 0);
      M.compose(P.set(b.x, y + b.k * SANDBAG.h * 0.92, b.z), Q.setFromEuler(E), S.set(SANDBAG.len * (0.88 + j * 0.1), SANDBAG.h, SANDBAG.wid * 0.92));
      this.mesh.setMatrixAt(i, M);
      this.mesh.setColorAt(i, C.setHex(COLOURS[Math.floor(j * COLOURS.length)]));
    });
    this.mesh.count = n;
    this.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() { if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); } this.geo.dispose(); this.mat.dispose(); }
}
