// Infantry soldiers (David's model, assets/infantry.gltf): one InstancedMesh per part, so every soldier on the map
// costs a handful of draw calls. Each soldier of a squad is posed on its own (units/infantry.js soldierPos): its
// place in the squad, its own walk rhythm (legs and arms swing), and its facing. Fallen soldiers lie face down.
// Squads inside a building are drawn as see-through outlines instead (green yours, red the enemy's), so you can
// tell which buildings are held.
import * as THREE from 'three';
import { soldierPos } from './infantry.js';

const TEAM = [0x3d8fe0, 0xd9442e];
const OUTLINE = [0x5dff7a, 0xff4a3a];
const WHITE = new THREE.Color(1, 0.95, 0.8);
// key: [node name, colour ('team' or hex), joint ('hip' / 'shoulder' / null)]
const PARTS = {
  body: ['Body', 'team'], head: ['Head', 0x3a3f45], pack: ['backpack', 0x4d5546], gun: ['Gun', 0x23272b],
  leg0: ['left_leg', 0x59616a, 'hip'], leg1: ['Right_leg', 0x59616a, 'hip'],
  arm0: ['Left_Arm', 'team', 'shoulder'], arm1: ['Right_Arm', 'team', 'shoulder'],
};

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
    const g = await (await fetch(url)).json();
    const bin = Uint8Array.from(atob(g.buffers[0].uri.split(',')[1]), c => c.charCodeAt(0)).buffer;
    const acc = i => {
      const a = g.accessors[i], bv = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3 }[a.type];
      const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType];
      return new T(bin, (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * n);
    };
    const geos = {}, all = new THREE.Box3();
    for (const [key, [name]] of Object.entries(PARTS)) {
      const node = g.nodes.find(n => n.name === name);
      if (!node) throw new Error(`${url}: no part "${name}"`);
      const prim = g.meshes[node.mesh].primitives[0], geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(acc(prim.attributes.POSITION)), 3));
      geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(acc(prim.indices)), 1));
      geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(node.scale || [1, 1, 1]))));
      geo.computeBoundingBox();
      all.union(geo.boundingBox);
      geos[key] = geo;
    }
    // Feet on the ground at the origin, scaled to the soldier's height (the model faces +z already).
    const K = this.height / (all.max.y - all.min.y), fit = new THREE.Matrix4().makeScale(K, K, K).multiply(new THREE.Matrix4().makeTranslation(0, -all.min.y, 0));
    this.joints = {};
    const merged = [];
    for (const [key, geo] of Object.entries(geos)) {
      geo.applyMatrix4(fit);
      geo.computeBoundingBox();
      const b = geo.boundingBox, j = PARTS[key][2];
      // Hip: the top middle of the leg. Shoulder: near the top of the arm.
      if (j) this.joints[key] = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y - (b.max.y - b.min.y) * (j === 'hip' ? 0.08 : 0.15), (b.min.z + b.max.z) / 2);
      merged.push(geo);
      const flat = geo.toNonIndexed();
      flat.computeVertexNormals();
      const mesh = new THREE.InstancedMesh(flat, this.material, this.max);
      mesh.count = 0; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this._c.setHex(0xffffff));
      this.group.add(mesh);
      this.meshes[key] = mesh;
    }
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

  begin() { this.n = 0; this.no = 0; }

  // Draw a squad: each soldier still standing, posed on its own. time: the simulation clock.
  squad(u, time) {
    if (!this.ready) return;
    for (let k = 0; k < u.soldiers; k++) {
      const p = soldierPos(u, k, time), y = this.heightAt(p.x, p.z);
      if (u.garrison != null) { this._outline(u.team, p.x, u.y, p.z, p.yaw); continue; }
      const ph = u.phase * 1.15 + k * 1.7;
      this._soldier(u.team, { x: p.x, y, z: p.z, yaw: p.yaw, phase: ph, amp: u.amp, flash: u.hitT, crouch: u.crouch || 0 });
    }
  }
  // A fallen soldier (a wreck of type 'soldier'): face down, fading into the ground at the end.
  body(team, w, sink) {
    if (!this.ready) return;
    const fall = Math.min(1, w.t / 0.5);
    this._soldier(team, { x: w.x, y: w.y + 0.12 * this.height * fall - sink, z: w.z, yaw: w.yaw, tiltX: fall * Math.PI / 2 * 0.97, phase: 0, amp: 0, dead: true });
  }

  _soldier(team, s) {
    if (this.n >= this.max) return;
    const i = this.n++, T = this._t, H = this.height;
    this._e.set(s.tiltX || 0, s.yaw, 0, 'YXZ');
    const bob = -Math.abs(Math.cos(s.phase)) * 0.05 * H * s.amp - 0.22 * H * (s.crouch || 0);
    this._m.compose(this._p.set(s.x, s.y + bob, s.z), this._q.setFromEuler(this._e), this._s.set(1, 1, 1));
    for (const [key, [, color, joint]] of Object.entries(PARTS)) {
      const mesh = this.meshes[key];
      if (joint) {
        const side = key.endsWith('0') ? 0 : 1, sw = Math.sin(s.phase + side * Math.PI);
        // Legs swing as it walks (and bend forward when crouched); arms swing a little against them.
        const a = joint === 'hip' ? sw * 0.6 * s.amp - 0.9 * (s.crouch || 0) : -sw * 0.22 * s.amp;
        const J = this.joints[key];
        T.copy(this._m).multiply(this._r.makeTranslation(J.x, J.y, J.z)).multiply(this._r.makeRotationX(a)).multiply(this._r.makeTranslation(-J.x, -J.y, -J.z));
        mesh.setMatrixAt(i, T);
      } else mesh.setMatrixAt(i, this._m);
      this._c.setHex(color === 'team' ? TEAM[team] : color);
      if (s.dead) this._c.multiplyScalar(0.4).offsetHSL(0, -0.25, 0);
      if (s.flash > 0) this._c.lerp(WHITE, Math.min(1, s.flash * 6));
      mesh.setColorAt(i, this._c);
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
    for (const mesh of Object.values(this.meshes)) { mesh.count = this.n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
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
