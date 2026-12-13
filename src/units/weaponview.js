// Weapon models on a vehicle's attach points (units/mounts.js says where and how each sits): one InstancedMesh per
// (weapon, attach point), made the first time a unit carries that weapon there, posed with the unit's torso.
// Used by ModelView (Light, Heavy, Assault Mechs) and MediumMechView.
import * as THREE from 'three';
import { WEAPON_MODELS, mountPlace } from './mounts.js';
import { WEAPONS } from '../config.js';

const WEAPON_FILE = 'assets/weapons.gltf';
const WHITE = new THREE.Color(1, 0.95, 0.8);
let shapes = null;                       // (one load of the weapon file for every vehicle view)

// Every weapon's shape with its attach point at the origin, in weapon model units.
function weaponShapes(base, loadGltf) {
  return (shapes ??= loadGltf(base + WEAPON_FILE).then(f => {
    const out = {};
    for (const [id, W] of Object.entries(WEAPON_MODELS)) {
      const geo = f.node(W.node), ap = f.attachPoint(W.attach);
      geo.applyMatrix4(new THREE.Matrix4().makeTranslation(-ap.x, -ap.y, -ap.z));
      out[id] = geo;
    }
    return out;
  }));
}

export class WeaponMounts {
  // type: the unit type (MOUNT_MODELS key); place: the vehicle's model units -> its unit frame in world units.
  constructor(group, material, type, place, max = 200) {
    this.group = group; this.material = material; this.type = type; this.place = place.clone(); this.max = max;
    this.geos = null;
    this.meshes = {};                      // 'id@k' -> { mesh, n, color, id, k }
    this._c = new THREE.Color();
  }

  async load(base, loadGltf) { this.geos = await weaponShapes(base, loadGltf); }

  // The mesh of weapon `id` on attach point k.
  mesh(id, k) {
    const key = id + '@' + k;
    if (this.meshes[key]) return this.meshes[key];
    const P = mountPlace(this.type, k, id), src = this.geos?.[id];
    if (!P || !src) return null;
    const geo = src.clone();
    if (P.mirror) {
      geo.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1));
      const ix = geo.index.array;          // (turn the faces back the right way out)
      for (let t = 0; t < ix.length; t += 3) { const b = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = b; }
    }
    geo.applyMatrix4(new THREE.Matrix4().makeRotationZ(P.roll));
    geo.applyMatrix4(new THREE.Matrix4().makeScale(P.s, P.s, P.s));
    if (P.yaw) geo.applyMatrix4(new THREE.Matrix4().makeRotationY(-P.yaw));   // (laid out facing the model's front)
    geo.applyMatrix4(new THREE.Matrix4().makeTranslation(P.a[0], P.a[1], P.a[2]));
    geo.applyMatrix4(this.place);
    const flat = geo.toNonIndexed();
    flat.computeVertexNormals();
    this.prep?.(flat);            // (extra per-vertex data its material needs: the military paint's edges)
    flat.computeBoundingBox();
    const mesh = new THREE.InstancedMesh(flat, this.material, this.max);
    mesh.count = 0;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, this._c.setHex(0xffffff));
    this.group.add(mesh);
    return (this.meshes[key] = { mesh, n: 0, color: WEAPON_MODELS[id].color, id, k });
  }

  begin() { for (const w of Object.values(this.meshes)) w.n = 0; }

  // One unit's weapons (ids, or u.weapons) on its attach points in order, moving with `torso` (a Matrix4).
  add(weapons, torso, wreck = false, flash = 0) {
    if (!weapons || !this.geos) return;
    for (let k = 0; k < weapons.length; k++) {
      const id = weapons[k]?.id ?? weapons[k];
      if (WEAPONS[id]?.equip) continue;                 // (equipment has no model: v74)
      const wm = this.mesh(id, k);
      if (!wm || wm.n >= this.max) continue;
      const j = wm.n++;
      wm.mesh.setMatrixAt(j, torso);
      this._c.setHex(wm.color);
      if (wreck) this._c.multiplyScalar(0.25).offsetHSL(0, -0.3, 0);
      if (flash > 0) this._c.lerp(WHITE, Math.min(1, flash * 6));
      wm.mesh.setColorAt(j, this._c);
    }
  }

  end() {
    for (const w of Object.values(this.meshes)) {
      w.mesh.count = w.n;
      w.mesh.visible = w.n > 0;
      w.mesh.instanceMatrix.needsUpdate = true;
      if (w.mesh.instanceColor) w.mesh.instanceColor.needsUpdate = true;
    }
  }
}
