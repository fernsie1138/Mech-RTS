// Draws the fences and barriers along the roads (world/roadside.js) with three InstancedMeshes: posts, bars (rails,
// wires, crash-barrier beams: a box stretched from one post to the next, tilted with the ground) and concrete blocks.
// Colours per instance. In the editor (live) they are placed again after edits; in a match a section whose ground a
// blast moved or churned is knocked down (hidden).
import * as THREE from 'three';
import { placeRoadside, standing, ROADSIDE } from './roadside.js';

// Per kind: post [width, height, colour], bars [[height of its middle, tall, thick] ...], bar colour.
const LOOK = {
  guardrail: { post: [0.1, 0.72, 0x55595e], bars: [[0.56, 0.3, 0.07]], bar: 0xb4b9bd },
  fence:     { post: [0.14, 1.0, 0x6b5238], bars: [[0.45, 0.1, 0.06], [0.85, 0.1, 0.06]], bar: 0x7d6446 },
  wire:      { post: [0.08, 1.05, 0x735e44], bars: [[0.35, 0.025, 0.025], [0.65, 0.025, 0.025], [0.95, 0.025, 0.025]], bar: 0x3a3a3a },
  jersey:    { block: 0xb3b1aa },
};

function blockGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.3, 0); s.lineTo(0.3, 0); s.lineTo(0.3, 0.08); s.lineTo(0.13, 0.25); s.lineTo(0.1, 0.8);
  s.lineTo(-0.1, 0.8); s.lineTo(-0.13, 0.25); s.lineTo(-0.3, 0.08); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.rotateY(Math.PI / 2);                     // extruded along +x, from 0 to 1
  return g;
}

export class RoadsideView {
  constructor(scene, hf, surface, field, { live = false } = {}) {
    Object.assign(this, { scene, hf, surface, field, live });
    this.post = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.bar = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0);
    this.block = blockGeometry();
    this.mat = new THREE.MeshLambertMaterial();
    this.meshes = {};
    this.sections = [];
    this.dirty = false;            // ground changed (match: check what still stands; editor: place again)
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this.place();
    hf.onChange((i0, j0, i1, j1) => { if (!this.disposed) this._changed(i0, j0, i1, j1); });
    surface.onChange((i0, j0, i1, j1) => { if (!this.disposed) this._changed(i0, j0, i1, j1); });
  }

  get count() { return this.sections.filter(s => !s.down).length; }

  _changed(i0, j0, i1, j1) {
    if (this.live) { this.dirty = true; return; }
    const hf = this.hf, x0 = hf.wx(i0) - 0.5, x1 = hf.wx(i1) + 0.5, z0 = hf.wz(j0) - 0.5, z1 = hf.wz(j1) + 0.5;
    for (const s of this.sections) {
      if (s.down) continue;
      const inA = s.x0 >= x0 && s.x0 <= x1 && s.z0 >= z0 && s.z0 <= z1, inB = s.x1 >= x0 && s.x1 <= x1 && s.z1 >= z0 && s.z1 <= z1;
      if (inA || inB) { s.check = true; this.dirty = true; }
    }
  }

  // Place every section again (a new map, or the roads changed in the editor).
  place() {
    this.sections = placeRoadside(this.hf, this.surface, this.field);
    this._write();
  }

  update() {
    if (!this.dirty) return;
    this.dirty = false;
    if (this.live) {                                    // (editor: at most every 0.4 s while a stroke goes on)
      const now = performance.now();
      if (now - (this._placed || 0) < 400) { this.dirty = true; return; }
      this._placed = now; this.place(); return;
    }
    let any = false;
    for (const s of this.sections) if (s.check) { s.check = false; if (!standing(this.hf, this.surface, s)) { s.down = true; any = true; } }
    if (any) this._write();
  }

  _mesh(name, geo, n) {
    let m = this.meshes[name];
    if (!m || m.instanceMatrix.count < n) {
      if (m) { this.scene.remove(m); m.dispose(); }
      m = new THREE.InstancedMesh(geo, this.mat, Math.max(16, Math.ceil(n * 1.3)));
      m.name = 'roadside ' + name;
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
      this.meshes[name] = m;
    }
    return m;
  }

  _write() {
    const S = this.sections.filter(s => !s.down), posts = [], bars = [], blocks = [];
    S.forEach((s, i) => {
      const L = LOOK[s.kind];
      if (L.block) { blocks.push(s); return; }
      posts.push([s.x0, s.z0, s.y0, L]);
      const nx = S[i + 1];
      if (!nx || nx.kind !== s.kind || Math.hypot(nx.x0 - s.x1, nx.z0 - s.z1) > 0.01) posts.push([s.x1, s.z1, s.y1, L]);
      for (const b of L.bars) bars.push([s, b, L.bar]);
    });
    const { _m: M, _q: Q, _e: E, _p: P, _s: SC, _c: C } = this;
    const pm = this._mesh('posts', this.post, posts.length);
    posts.forEach(([x, z, y, L], k) => {
      M.compose(P.set(x, y - 0.1, z), Q.identity(), SC.set(L.post[0], L.post[1] + 0.1, L.post[0]));
      pm.setMatrixAt(k, M); pm.setColorAt(k, C.setHex(L.post[2]));
    });
    const bm = this._mesh('bars', this.bar, bars.length);
    bars.forEach(([s, [h, tall, thick], col], k) => {
      const dx = s.x1 - s.x0, dz = s.z1 - s.z0, dy = s.y1 - s.y0, hz = Math.hypot(dx, dz);
      E.set(0, Math.atan2(-dz, dx), Math.atan2(dy, hz));
      M.compose(P.set(s.x0, s.y0 + h, s.z0), Q.setFromEuler(E), SC.set(Math.hypot(hz, dy), tall, thick));
      bm.setMatrixAt(k, M); bm.setColorAt(k, C.setHex(col));
    });
    const km = this._mesh('blocks', this.block, blocks.length);
    blocks.forEach((s, k) => {
      const dx = s.x1 - s.x0, dz = s.z1 - s.z0, dy = s.y1 - s.y0, hz = Math.hypot(dx, dz);
      E.set(0, Math.atan2(-dz, dx), Math.atan2(dy, hz));
      M.compose(P.set(s.x0, Math.min(s.y0, s.y1) - 0.05, s.z0), Q.setFromEuler(E), SC.set(Math.hypot(hz, dy) * 0.95, 1, 1));
      km.setMatrixAt(k, M); km.setColorAt(k, C.setHex(LOOK.jersey.block));
    });
    for (const [m, n] of [[pm, posts.length], [bm, bars.length], [km, blocks.length]]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }

  dispose() {
    this.disposed = true;
    for (const m of Object.values(this.meshes)) { this.scene.remove(m); m.dispose(); }
  }
}

export { ROADSIDE };
