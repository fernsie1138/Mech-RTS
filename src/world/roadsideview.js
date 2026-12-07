// Draws the fences and barriers along the roads (world/roadside.js) and round the yards of houses (world/yards.js)
// with InstancedMeshes: posts, bars (rails, wires, crash-barrier beams, hedges, low stone walls: a box stretched from
// one post to the next, tilted with the ground), picket slats, concrete blocks and garden sheds. Colours per
// instance. In the editor (live) they are placed again after edits; in a match a section or shed whose ground a
// blast moved or churned is knocked down (hidden).
import * as THREE from 'three';
import { placeRoadside, standing, ROADSIDE } from './roadside.js';
import { placeYards } from './yards.js';

// Per kind: post [width, height, colour], bars [[height of its middle, tall, thick] ...], bar colour.
const LOOK = {
  guardrail: { post: [0.1, 0.72, 0x55595e], bars: [[0.56, 0.3, 0.07]], bar: 0xb4b9bd },
  fence:     { post: [0.14, 1.0, 0x6b5238], bars: [[0.45, 0.1, 0.06], [0.85, 0.1, 0.06]], bar: 0x7d6446 },
  wire:      { post: [0.08, 1.05, 0x735e44], bars: [[0.35, 0.025, 0.025], [0.65, 0.025, 0.025], [0.95, 0.025, 0.025]], bar: 0x3a3a3a },
  jersey:    { block: 0xb3b1aa },
  // Yards (v71).
  picket:    { post: [0.09, 0.9, 0xe6e3da], bars: [[0.28, 0.07, 0.04], [0.66, 0.07, 0.04]], bar: 0xdcd9cf, slats: 0xece9e0 },
  rails:     { post: [0.13, 1.0, 0x6b5238], bars: [[0.42, 0.1, 0.06], [0.82, 0.1, 0.06]], bar: 0x7d6446 },
  hedge:     { bars: [[0.55, 1.1, 0.75]], bar: 0x41612c, jitter: 0.12 },
  stone:     { bars: [[0.3, 0.6, 0.45]], bar: 0x8b8274, jitter: 0.08 },
};
const SHED_TINTS = [0x8a6a48, 0x5f7c5b, 0x9aa0a4, 0x8c4f3c, 0x7a5a3e];

// Picket slats for one section: nine upright slats spread along x from 0 to 1 (stretched with the section).
function slatGeometry() {
  const parts = [];
  for (let k = 0; k < 9; k++) parts.push(new THREE.BoxGeometry(0.045, 0.62, 0.025).translate((k + 0.5) / 9, 0.31 + 0.12, 0));
  return mergeBoxes(parts);
}
// A garden shed 1 x 1 x 1 (scaled per shed): walls to 0.8, a roof sloping down to the back (-z), a dark door at
// the front (+z). Vertex colours: walls white (the shed's tint), roof and door darker.
function shedGeometry() {
  const body = new THREE.BoxGeometry(1, 0.8, 1).translate(0, 0.4, 0);
  const roof = new THREE.BoxGeometry(1.14, 0.07, 1.22).rotateX(-0.2).translate(0, 0.93, 0);
  const door = new THREE.BoxGeometry(0.32, 0.62, 0.04).translate(0.18, 0.31, 0.51);
  return mergeBoxes([body, roof, door], [[1, 1, 1], [0.42, 0.4, 0.38], [0.3, 0.26, 0.22]]);
}
function mergeBoxes(geos, cols) {
  const pos = [], nrm = [], col = [];
  geos.forEach((g, i) => {
    const n = g.toNonIndexed(), P = n.attributes.position.array, N = n.attributes.normal.array, c = cols ? cols[i] : [1, 1, 1];
    for (let k = 0; k < P.length; k++) { pos.push(P[k]); nrm.push(N[k]); }
    for (let k = 0; k < P.length / 3; k++) col.push(...c);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function blockGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.3, 0); s.lineTo(0.3, 0); s.lineTo(0.3, 0.08); s.lineTo(0.13, 0.25); s.lineTo(0.1, 0.8);
  s.lineTo(-0.1, 0.8); s.lineTo(-0.13, 0.25); s.lineTo(-0.3, 0.08); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.rotateY(Math.PI / 2);                     // extruded along +x, from 0 to 1
  return g;
}

export class RoadsideView {
  constructor(scene, hf, surface, field, { live = false, defs = [] } = {}) {
    Object.assign(this, { scene, hf, surface, field, live, defs });
    this.post = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.bar = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0);
    this.block = blockGeometry();
    this.slat = slatGeometry();
    this.shed = shedGeometry();
    this.mat = new THREE.MeshLambertMaterial();
    this.shedMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.sheds = [];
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
  get shedCount() { return this.sheds.filter(s => !s.down).length; }

  _changed(i0, j0, i1, j1) {
    if (this.live) { this.dirty = true; return; }
    const hf = this.hf, x0 = hf.wx(i0) - 0.5, x1 = hf.wx(i1) + 0.5, z0 = hf.wz(j0) - 0.5, z1 = hf.wz(j1) + 0.5;
    for (const s of this.sections) {
      if (s.down) continue;
      const inA = s.x0 >= x0 && s.x0 <= x1 && s.z0 >= z0 && s.z0 <= z1, inB = s.x1 >= x0 && s.x1 <= x1 && s.z1 >= z0 && s.z1 <= z1;
      if (inA || inB) { s.check = true; this.dirty = true; }
    }
    for (const s of this.sheds) if (!s.down && s.x >= x0 - 1.5 && s.x <= x1 + 1.5 && s.z >= z0 - 1.5 && s.z <= z1 + 1.5) { s.check = true; this.dirty = true; }
  }

  // Place everything again (a new map, or the roads or buildings changed in the editor).
  place() {
    const Y = placeYards(this.hf, this.surface, this.defs, this.field);
    this.sections = [...placeRoadside(this.hf, this.surface, this.field), ...Y.sections];
    this.sheds = Y.sheds;
    this._write();
  }
  setBuildings(defs) { this.defs = defs; if (this.live) { this._placed = 0; this.dirty = true; } }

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
    for (const s of this.sheds) if (s.check) {
      s.check = false;
      if (!standing(this.hf, this.surface, { x0: s.x, z0: s.z, y0: s.y0, x1: s.x, z1: s.z, y1: s.y0 })) { s.down = true; any = true; }
    }
    if (any) this._write();
  }

  _mesh(name, geo, n, mat = this.mat) {
    let m = this.meshes[name];
    if (!m || m.instanceMatrix.count < n) {
      if (m) { this.scene.remove(m); m.dispose(); }
      m = new THREE.InstancedMesh(geo, mat, Math.max(16, Math.ceil(n * 1.3)));
      m.name = 'roadside ' + name;
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
      this.meshes[name] = m;
    }
    return m;
  }

  _write() {
    const S = this.sections.filter(s => !s.down), posts = [], bars = [], blocks = [], slats = [];
    S.forEach((s, i) => {
      const L = LOOK[s.kind];
      if (L.block) { blocks.push(s); return; }
      if (L.post) {
        posts.push([s.x0, s.z0, s.y0, L]);
        const nx = S[i + 1];
        if (!nx || nx.kind !== s.kind || Math.hypot(nx.x0 - s.x1, nx.z0 - s.z1) > 0.01) posts.push([s.x1, s.z1, s.y1, L]);
      }
      for (const b of L.bars) {
        if (!L.jitter) { bars.push([s, b, L.bar]); continue; }
        // (hedges and stone walls: a little taller, thicker, lighter or darker from one section to the next)
        const r = Math.abs(Math.sin((s.x0 * 7.1 + s.z0 * 3.7) * 12.9898) * 43758.5453) % 1, t = 1 + (r - 0.5) * 2 * L.jitter;
        bars.push([s, [b[0] * t, b[1] * t, b[2] * (1 + (r - 0.5) * L.jitter)], shade(L.bar, L.jitter, s.x0 + s.z0)]);
      }
      if (L.slats) slats.push(s);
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
    const sm = this._mesh('slats', this.slat, slats.length);
    slats.forEach((s, k) => {
      const dx = s.x1 - s.x0, dz = s.z1 - s.z0, dy = s.y1 - s.y0, hz = Math.hypot(dx, dz);
      E.set(0, Math.atan2(-dz, dx), Math.atan2(dy, hz));
      M.compose(P.set(s.x0, s.y0, s.z0), Q.setFromEuler(E), SC.set(Math.hypot(hz, dy), 1, 1));
      sm.setMatrixAt(k, M); sm.setColorAt(k, C.setHex(LOOK.picket.slats));
    });
    const live = this.sheds.filter(s => !s.down), hm = this._mesh('sheds', this.shed, live.length, this.shedMat);
    live.forEach((s, k) => {
      E.set(0, s.rot, 0);
      M.compose(P.set(s.x, s.y - 0.05, s.z), Q.setFromEuler(E), SC.set(s.w, s.h, s.d));
      hm.setMatrixAt(k, M); hm.setColorAt(k, C.setHex(SHED_TINTS[Math.floor(s.tint * SHED_TINTS.length)]));
    });
    const km = this._mesh('blocks', this.block, blocks.length);
    blocks.forEach((s, k) => {
      const dx = s.x1 - s.x0, dz = s.z1 - s.z0, dy = s.y1 - s.y0, hz = Math.hypot(dx, dz);
      E.set(0, Math.atan2(-dz, dx), Math.atan2(dy, hz));
      M.compose(P.set(s.x0, Math.min(s.y0, s.y1) - 0.05, s.z0), Q.setFromEuler(E), SC.set(Math.hypot(hz, dy) * 0.95, 1, 1));
      km.setMatrixAt(k, M); km.setColorAt(k, C.setHex(LOOK.jersey.block));
    });
    for (const [m, n] of [[pm, posts.length], [bm, bars.length], [km, blocks.length], [sm, slats.length], [hm, live.length]]) {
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

// A colour a little lighter or darker (hedges and stone walls vary along their length).
function shade(hex, j, seed) {
  const h = Math.sin(seed * 12.9898) * 43758.5453, f = 1 + (h - Math.floor(h) - 0.5) * 2 * j;
  const r = Math.min(255, ((hex >> 16) & 255) * f), g = Math.min(255, ((hex >> 8) & 255) * f), b = Math.min(255, (hex & 255) * f);
  return (r << 16) | (g << 8) | b;
}

export { ROADSIDE };
