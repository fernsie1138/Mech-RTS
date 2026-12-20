// Infantry soldiers (David's model, assets/infantry.gltf): one InstancedMesh per part, so every soldier on the map
// costs a handful of draw calls. Weapons are separate models (v90), each put on the soldier's attach point
// (Attach_Point_Soldier) by its own attach point, one InstancedMesh per weapon part: each soldier carries the weapon
// infantry.js soldierWeapons gives it (crew members of a bigger weapon carry nothing). The Flamethrower is the LMG
// model with a small flame flickering at its muzzle. Each soldier of a squad is posed on its own (units/infantry.js soldierPos): its
// place in the squad, its own walk rhythm (legs and arms swing), and its facing. Fallen soldiers lie face down.
// Squads inside a building are drawn as see-through outlines instead (green yours, red the enemy's), so you can
// tell which buildings are held.
import * as THREE from 'three';
import { soldierPos, soldierWeapons } from './infantry.js';

const TEAM = [0x3d8fe0, 0xd9442e];
const OUTLINE = [0x5dff7a, 0xff4a3a];
const WHITE = new THREE.Color(1, 0.95, 0.8);
// key: [node name, colour ('team' or hex), joint ('hip' / 'shoulder' / null)]
const PARTS = {
  body: ['Body', 'team'], head: ['Head', 0x3a3f45], pack: ['backpack', 0x4d5546],
  leg0: ['left_leg', 0x59616a, 'hip'], leg1: ['Right_leg', 0x59616a, 'hip'],
  arm0: ['Left_Arm', 'team', 'shoulder'], arm1: ['Right_Arm', 'team', 'shoulder'],
};
const SOLDIER_ATTACH = 'Attach_Point_Soldier';
// Mobile Infantry (v113, assets/mobile-infantry.gltf): the same soldier with two jump-pack cylinders on its back. Its
// soldiers are drawn from that file (the weapons are the Infantry file's: the attach point is in the same place).
const MOBILE_URL = 'mobile-infantry.gltf';
const JETS = { jet0: ['Cylinder', 0x3a3f45], jet1: ['Cylinder_Copy', 0x3a3f45] };
// Weapon models: their attach point and parts [node, colour]. The weapon id -> model (the Flamethrower uses the LMG's).
const WEAPON_MODELS = {
  rifle: { attach: 'Attach_Point_Assault_Rifle_Copy', parts: [['Assault_Rifle', 0x23272b]] },
  lmg: { attach: 'Attach_Point_Light_Machine_Gun', parts: [['Light_Machine_Gun', 0x23272b]] },
  hmg: { attach: 'Attach_Point_Heavy_Machine_Gun', parts: [['Heavy_Machine_Gun', 0x2a2e33]] },
  atm: { attach: 'Attach_Point_AT_Missile', parts: [['AT_launcher', 0x4a5240], ['AT_Missile', 0x7a7e66]] },
  mortar: { attach: 'Attach_Point_Mortar', parts: [['Mortar', 0x3a3f36]] },
};
const MODEL_OF = { rifle: 'rifle', lmg: 'lmg', flamer: 'lmg', hmg: 'hmg', atm: 'atm', mortar: 'mortar' };

export class InfantryView {
  // height: a soldier's height in world units. heightAt: ground height.
  constructor(group, height, heightAt, max = 600) {
    Object.assign(this, { group, height, heightAt, max });
    this.ready = false;
    this.meshes = {};
    this.material = new THREE.MeshLambertMaterial({ flatShading: true });
    this._m = new THREE.Matrix4(); this._t = new THREE.Matrix4(); this._r = new THREE.Matrix4(); this._c = new THREE.Color();
    this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(1, 1, 1); this._e = new THREE.Euler();
  }

  async load(url) {
    const parse = async url => {
    const g = await (await fetch(url)).json();
    const bin = Uint8Array.from(atob(g.buffers[0].uri.split(',')[1]), c => c.charCodeAt(0)).buffer;
    const acc = i => {
      const a = g.accessors[i], bv = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3 }[a.type];
      const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
      return new T(bin, (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * n);
    };
    const nodeGeo = name => {
      const node = g.nodes.find(n => n.name === name);
      if (!node) throw new Error(`${url}: no part "${name}"`);
      const prim = g.meshes[node.mesh].primitives[0], geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(acc(prim.attributes.POSITION)), 3));
      geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(acc(prim.indices)), 1));
      geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(node.scale || [1, 1, 1]))));
      geo.computeBoundingBox();
      return geo;
    };
    return nodeGeo;
    };
    const nodeGeo = await parse(url);
    const mobileGeo = await parse(url.replace(/[^/]*$/, MOBILE_URL));
    const centre = name => nodeGeo(name).boundingBox.getCenter(new THREE.Vector3());
    const geos = {}, all = new THREE.Box3();
    for (const [key, [name]] of Object.entries(PARTS)) {
      const geo = geos[key] = nodeGeo(name);
      all.union(geo.boundingBox);
    }
    // Weapons: moved so their attach point sits on the soldier's.
    const at = centre(SOLDIER_ATTACH), wgeos = {};
    for (const [m, def] of Object.entries(WEAPON_MODELS)) {
      const d = at.clone().sub(centre(def.attach));
      def.parts.forEach(([name], k) => { wgeos[`${m}:${k}`] = nodeGeo(name).translate(d.x, d.y, d.z); });
    }
    // Feet on the ground at the origin, scaled to the soldier's height (the model faces +z already).
    const K = this.height / (all.max.y - all.min.y), fit = new THREE.Matrix4().makeScale(K, K, K).multiply(new THREE.Matrix4().makeTranslation(0, -all.min.y, 0));
    this.joints = {};
    const merged = [];
    const instanced = geo => {
      const flat = geo.toNonIndexed();
      flat.computeVertexNormals();
      const mesh = new THREE.InstancedMesh(flat, this.material, this.max);
      mesh.count = 0; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this._c.setHex(0xffffff));
      this.group.add(mesh);
      return mesh;
    };
    // Mobile Infantry's soldier: its own parts (the same shapes) and the jump packs, fitted the same way.
    const mgeos = {};
    for (const [key, [name]] of Object.entries(PARTS)) mgeos[key] = mobileGeo(name).applyMatrix4(fit);
    for (const [key, [name]] of Object.entries(JETS)) mgeos[key] = mobileGeo(name).applyMatrix4(fit);
    for (const [key, geo] of Object.entries(geos)) {
      geo.applyMatrix4(fit);
      geo.computeBoundingBox();
      const b = geo.boundingBox, j = PARTS[key][2];
      // Hip: the top middle of the leg. Shoulder: near the top of the arm.
      if (j) this.joints[key] = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y - (b.max.y - b.min.y) * (j === 'hip' ? 0.08 : 0.15), (b.min.z + b.max.z) / 2);
      merged.push(geo);
      this.meshes[key] = instanced(geo);
    }
    this.mobile = {};
    for (const [key, geo] of Object.entries(mgeos)) this.mobile[key] = instanced(geo);
    // The jets' nozzles (the bottom middle of each cylinder), where the flames come out in a jump.
    this.nozzles = ['jet0', 'jet1'].map(k => { mgeos[k].computeBoundingBox(); const b = mgeos[k].boundingBox; return new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2); });
    this.nm = 0;
    // Weapon parts: { mesh, colour, n } per part, listed per model.
    this.weapons = {};
    for (const [m, def] of Object.entries(WEAPON_MODELS)) {
      this.weapons[m] = def.parts.map(([, colour], k) => {
        const geo = wgeos[`${m}:${k}`].applyMatrix4(fit);
        geo.computeBoundingBox();
        return { mesh: instanced(geo), colour, n: 0, geo };
      });
    }
    // The Flamethrower's flame: where the LMG's barrel ends (the middle of its front end).
    const lg = this.weapons.lmg[0].geo, pa = lg.attributes.position, zmax = lg.boundingBox.max.z, tip = new THREE.Vector3();
    let nt = 0;
    for (let k = 0; k < pa.count; k++) if (pa.getZ(k) > zmax - 0.02 * this.height) { tip.x += pa.getX(k); tip.y += pa.getY(k); nt++; }
    this.flameAt = tip.set(tip.x / nt, tip.y / nt, zmax);
    // Two cones pointing forward (a yellow core inside an orange flame), drawn bright and see-through.
    const cone = (r, l) => new THREE.ConeGeometry(r, l, 7).rotateX(Math.PI / 2).translate(0, 0, l / 2);
    const fmat = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flames = [[cone(0.09, 0.45), 0xff7a1a], [cone(0.045, 0.28), 0xffe27a]].map(([geo, c]) => {
      const mesh = new THREE.InstancedMesh(geo.scale(this.height / 1.8, this.height / 1.8, this.height / 1.8), fmat(c), this.max);
      mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 5;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      return mesh;
    });
    this.nf = 0;
    // Jump-pack flames (Mobile Infantry in the air): the same cones pointing down, longer.
    this.jets = [[cone(0.16, 1.4), 0xff8a2a], [cone(0.08, 0.85), 0xfff0a0]].map(([geo, c]) => {
      const mesh = new THREE.InstancedMesh(geo.clone().rotateX(Math.PI / 2).scale(this.height / 1.8, this.height / 1.8, this.height / 1.8), fmat(c), this.max * 2);
      mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 5;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      return mesh;
    });
    this.nj = 0;
    // Outlines for squads inside buildings: the whole soldier as one shape, drawn through walls. A slightly grown
    // copy (back faces, bright) behind a dark see-through fill gives a glowing outline.
    const one = mergeGeometries(merged);
    one.computeVertexNormals();                       // smooth normals: the grown copy stays closed at the corners
    const shader = (grow, fill) => new THREE.ShaderMaterial({
      uniforms: { uGrow: { value: grow } },
      vertexShader: `uniform float uGrow; varying vec3 vCol;
        void main() {
          #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
          #else
          vCol = vec3(1.0);
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position + normal * uGrow, 1.0);
        }`,
      fragmentShader: `varying vec3 vCol; void main() { gl_FragColor = ${fill ? 'vec4(vCol * 0.18, 0.62)' : 'vec4(vCol, 0.95)'}; }`,
      transparent: true, depthTest: false, depthWrite: false, side: fill ? THREE.FrontSide : THREE.BackSide,
    });
    this.outlines = [shader(0.07, false), shader(0, true)].map((mat, k) => {
      mat.userData.fogPatched = true;
      const mesh = new THREE.InstancedMesh(one, mat, this.max);
      mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 60 + k;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this._c.setHex(0xffffff));
      this.group.add(mesh);
      return mesh;
    });
    this.ready = true;
  }

  begin() {
    this.n = 0; this.no = 0; this.nf = 0; this.nm = 0; this.nj = 0;
    if (this.weapons) for (const parts of Object.values(this.weapons)) for (const p of parts) p.n = 0;
  }

  // Draw a squad: each soldier still standing, posed on its own. time: the simulation clock.
  squad(u, time) {
    if (!this.ready) return;
    const carry = soldierWeapons(u);
    for (let k = 0; k < u.soldiers; k++) {
      const p = soldierPos(u, k, time), fly = u.jump;
      // (In a jump the squad flies as one, each soldier a little above or below the others.)
      const y = fly ? u.y + Math.sin(k * 2.3 + u.id) * 0.25 : this.heightAt(p.x, p.z);
      if (u.garrison != null) { this._outline(u.team, p.x, u.y, p.z, p.yaw); continue; }
      const ph = u.phase * 1.15 + k * 1.7;
      this._soldier(u.team, { x: p.x, y, z: p.z, yaw: p.yaw, phase: ph, amp: u.amp, flash: u.hitT, crouch: fly ? 0.35 : u.crouch || 0, weapon: carry[k]?.id, time, seed: u.id * 7 + k,
        mobile: !!u.t.jump, jets: fly ? 1 : 0 });
    }
  }
  // A soldier sitting (v140: the Technical's crew): hips at (x, y, z), facing yaw, legs forward, scaled by `size`.
  seated(team, x, y, z, yaw, flash = 0, size = 1) {
    if (!this.ready) return;
    const J = this.joints.leg0;
    this._soldier(team, { x, y: y - J.y * size, z, yaw, phase: 0, amp: 0, flash, sit: true, size });
  }
  // A fallen soldier (a wreck of type 'soldier'): face down, fading into the ground at the end.
  body(team, w, sink) {
    if (!this.ready) return;
    const fall = Math.min(1, w.t / 0.5);
    this._soldier(team, { x: w.x, y: w.y + 0.12 * this.height * fall - sink, z: w.z, yaw: w.yaw, tiltX: fall * Math.PI / 2 * 0.97, phase: 0, amp: 0, dead: true });
  }

  _soldier(team, s) {
    if (this.n >= this.max) return;
    const mobile = s.mobile && this.mobile, i = mobile ? this.nm++ : this.n++, T = this._t, H = this.height;
    if (mobile && i >= this.max) return;
    this._e.set(s.tiltX || 0, s.yaw, 0, 'YXZ');
    const bob = -Math.abs(Math.cos(s.phase)) * 0.05 * H * s.amp - 0.22 * H * (s.crouch || 0), z = s.size || 1;
    this._m.compose(this._p.set(s.x, s.y + bob, s.z), this._q.setFromEuler(this._e), this._s.set(z, z, z));
    for (const [key, [, color, joint]] of mobile ? Object.entries({ ...PARTS, ...JETS }) : Object.entries(PARTS)) {
      const mesh = (mobile ? this.mobile : this.meshes)[key];
      if (joint) {
        const side = key.endsWith('0') ? 0 : 1, sw = Math.sin(s.phase + side * Math.PI);
        // Legs swing as it walks (and bend forward when crouched); arms swing a little against them.
        // (Seated: thighs straight out in front, hands forward.)
        const a = s.sit ? (joint === 'hip' ? -1.5 : -0.7) : joint === 'hip' ? sw * 0.6 * s.amp - 0.9 * (s.crouch || 0) : -sw * 0.22 * s.amp;
        const J = this.joints[key];
        T.copy(this._m).multiply(this._r.makeTranslation(J.x, J.y, J.z)).multiply(this._r.makeRotationX(a)).multiply(this._r.makeTranslation(-J.x, -J.y, -J.z));
        mesh.setMatrixAt(i, T);
      } else mesh.setMatrixAt(i, this._m);
      this._c.setHex(color === 'team' ? TEAM[team] : color);
      if (s.dead) this._c.multiplyScalar(0.4).offsetHSL(0, -0.25, 0);
      if (s.flash > 0) this._c.lerp(WHITE, Math.min(1, s.flash * 6));
      mesh.setColorAt(i, this._c);
    }
    // The weapon it carries, held with the body (the arms swing round it).
    const parts = s.weapon && this.weapons[MODEL_OF[s.weapon]];
    if (parts) for (const p of parts) {
      if (p.n >= this.max) continue;
      p.mesh.setMatrixAt(p.n, this._m);
      this._c.setHex(p.colour);
      if (s.flash > 0) this._c.lerp(WHITE, Math.min(1, s.flash * 6));
      p.mesh.setColorAt(p.n++, this._c);
    }
    if (s.jets && this.nj < this.max * 2 - 1) {
      // Jump packs burning: a long flickering flame down from each nozzle.
      const t = (s.time || 0) * 23 + (s.seed || 0);
      for (const [k, N] of this.nozzles.entries()) {
        const f = 0.8 + 0.25 * Math.sin(t + k * 2.1) + 0.12 * Math.sin(t * 2.9 + k), w = 0.9 + 0.12 * Math.sin(t * 3.3 + k);
        T.copy(this._m).multiply(this._r.makeTranslation(N.x, N.y, N.z)).multiply(this._r.makeScale(w, f, w));
        for (const m of this.jets) m.setMatrixAt(this.nj, T);
        this.nj++;
      }
    }
    if (s.weapon === 'flamer' && this.nf < this.max) {
      // A pilot flame at the muzzle: flickers in length and width.
      const t = (s.time || 0) * 17 + (s.seed || 0), f = 0.75 + 0.18 * Math.sin(t) + 0.12 * Math.sin(t * 2.7 + 1.3), w = 0.85 + 0.15 * Math.sin(t * 3.1);
      const F = this.flameAt;
      T.copy(this._m).multiply(this._r.makeTranslation(F.x, F.y, F.z)).multiply(this._r.makeScale(w, w, f));
      for (const m of this.flames) m.setMatrixAt(this.nf, T);
      this.nf++;
    }
  }

  _outline(team, x, y, z, yaw) {
    if (this.no >= this.max) return;
    const i = this.no++;
    this._m.compose(this._p.set(x, y, z), this._q.setFromAxisAngle(this._s.set(0, 1, 0), yaw), this._s.set(1, 1, 1));
    for (const m of this.outlines) { m.setMatrixAt(i, this._m); m.setColorAt(i, this._c.setHex(OUTLINE[team])); }
  }

  end() {
    if (!this.ready) return;
    for (const mesh of Object.values(this.mobile)) { mesh.count = this.nm; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    for (const m of this.jets) { m.count = this.nj; m.instanceMatrix.needsUpdate = true; }
    for (const mesh of Object.values(this.meshes)) { mesh.count = this.n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    for (const parts of Object.values(this.weapons)) for (const p of parts) { p.mesh.count = p.n; p.mesh.instanceMatrix.needsUpdate = true; if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true; }
    for (const m of this.flames) { m.count = this.nf; m.instanceMatrix.needsUpdate = true; }
    for (const mesh of this.outlines) { mesh.count = this.no; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
  }
}

// Indexed geometries (position only) into one.
function mergeGeometries(list) {
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, ov * 3);
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k++) idx[oi + k] = ix[k] + ov;
    ov += g.attributes.position.count; oi += ix.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
