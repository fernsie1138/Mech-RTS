// Draws the fences and barriers along the roads (world/roadside.js) and round the yards of houses (world/yards.js)
// with InstancedMeshes. Crash barriers, wooden fences, wire fences and yard rails are billboards (v107): one upright
// textured panel per section (two triangles; posts, rails and wires drawn on a canvas atlas, cut out by alphaTest),
// sheared so the posts stay upright on a slope. Hedges and low stone walls are a box per section, concrete blocks
// a little extruded profile, garden sheds a box with a roof. In the editor (live) they are placed again after edits;
// in a match a section or shed whose ground a blast moved or churned is knocked down (hidden).
import * as THREE from 'three';
import { placeRoadside, standing, ROADSIDE } from './roadside.js';
import { placeYards } from './yards.js';

// Billboard kinds: panel height and atlas row. Box kinds: bars [[height of its middle, tall, thick] ...], colour.
const LOOK = {
  guardrail: { panel: 0.8, row: 0 },
  fence:     { panel: 1.05, row: 1 },
  wire:      { panel: 1.1, row: 2 },
  jersey:    { block: 0xb3b1aa },
  // Yards (v71; white picket fences removed in v107).
  rails:     { panel: 1.0, row: 3 },
  hedge:     { bars: [[0.55, 1.1, 0.75]], bar: 0x41612c, jitter: 0.12 },
  stone:     { bars: [[0.3, 0.6, 0.45]], bar: 0x8b8274, jitter: 0.08 },
};
export const PANEL_KINDS = Object.keys(LOOK).filter(k => LOOK[k].panel);
const ROWS = 4, AW = 512, AH = 64;           // atlas: four rows of 512 x 64 px, bottom of each row = the ground

// The fence atlas: each row one section, half a post at each end (neighbouring sections make a whole post).
function fenceAtlas() {
  const cv = document.createElement('canvas'); cv.width = AW; cv.height = AH * ROWS;
  const g = cv.getContext('2d');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // y measured up from the row's ground line, in px; h px tall.
  const rect = (row, x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, AH * (row + 1) - 2 - y - h, w, h); };
  const wood = (row, x, y, w, h, base, dark) => {       // a plank or post with grain
    rect(row, x, y, w, h, base);
    for (let k = 0; k < (w > h ? 6 : 3); k++) {
      if (w > h) rect(row, x + rnd() * w * 0.7, y + 1 + rnd() * (h - 2), w * (0.1 + rnd() * 0.3), 1, dark);
      else rect(row, x + 1 + rnd() * (w - 2), y + rnd() * h * 0.6, 1, h * (0.2 + rnd() * 0.4), dark);
    }
    rect(row, x, y, w, 1, dark);
  };
  const posts = (row, half, h, base, dark) => { wood(row, 0, 0, half, h, base, dark); wood(row, AW - half, 0, half, h, base, dark); };
  // 0 Crash barrier (0.8 high): steel posts, a W-beam rail 0.42..0.72 up with two grooves and a shadow under it.
  const k0 = AH / 0.8, beam0 = 0.42 * k0, beam1 = 0.72 * k0;
  rect(0, 0, 0, 10, 0.68 * k0, '#4f5358'); rect(0, AW - 10, 0, 10, 0.68 * k0, '#4f5358');
  rect(0, AW / 2 - 8, 0, 16, 0.68 * k0, '#4f5358');
  rect(0, 0, beam0 - 2, AW, 2, '#3a3d40');
  rect(0, 0, beam0, AW, beam1 - beam0, '#aeb3b6');
  rect(0, 0, beam0 + (beam1 - beam0) * 0.3, AW, 2, '#7d8286'); rect(0, 0, beam0 + (beam1 - beam0) * 0.66, AW, 2, '#80868a');
  rect(0, 0, beam1 - 2, AW, 2, '#cfd3d5');
  for (let k = 0; k < 14; k++) rect(0, rnd() * AW, beam0 + rnd() * (beam1 - beam0 - 3), 6 + rnd() * 30, 2, '#8a7a66');   // dirt, rust
  for (const x of [5, AW / 2, AW - 5]) rect(0, x - 2, (beam0 + beam1) / 2 - 2, 4, 4, '#5b6064');                    // bolts
  // 1 Road fence (1.05 high): wooden posts and two rails.
  const k1 = AH / 1.05;
  posts(1, 14, 1.0 * k1, '#6b5238', '#4c3a27');
  for (const h of [0.45, 0.85]) wood(1, 0, (h - 0.06) * k1, AW, 0.12 * k1, '#7d6446', '#5e4a33');
  // 2 Wire fence (1.1 high): thin posts, a stake in the middle, three slightly sagging wires.
  const k2 = AH / 1.1;
  posts(2, 6, 1.05 * k2, '#735e44', '#54442f'); wood(2, AW / 2 - 4, 0, 8, 1.0 * k2, '#6d5a42', '#4e402d');
  for (const h of [0.35, 0.65, 0.95]) for (let x = 0; x < AW; x += 4) {
    const sag = Math.sin(Math.PI * ((x % (AW / 2)) / (AW / 2))) * 2;
    rect(2, x, h * k2 - sag - 1, 4, 3, '#353535');
  }
  // 3 Yard rails (1.0 high): sturdier posts, two rails and a third low board.
  const k3 = AH / 1.0;
  posts(3, 16, 1.0 * k3, '#6f553a', '#4d3b28');
  for (const h of [0.4, 0.8]) wood(3, 0, (h - 0.06) * k3, AW, 0.12 * k3, '#86694a', '#634d35');
  wood(3, 0, 0.1 * k3, AW, 0.07 * k3, '#7a5f42', '#5a4630');
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// One upright panel from x 0 to 1, y 0 to 1 (stretched per section), its UVs on its kind's atlas row.
function panelGeometry(row) {
  const g = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), uv = g.attributes.uv;
  const v0 = 1 - (row + 1) / ROWS + 2 / (AH * ROWS), v1 = 1 - row / ROWS;
  for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) > 0.5 ? v1 : v0);
  return g;
}
const SHED_TINTS = [0x8a6a48, 0x5f7c5b, 0x9aa0a4, 0x8c4f3c, 0x7a5a3e];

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
    this.atlas = fenceAtlas();
    this.panels = PANEL_KINDS.map(k => panelGeometry(LOOK[k].row));
    this.panelMat = new THREE.MeshLambertMaterial({ map: this.atlas, alphaTest: 0.5, side: THREE.DoubleSide });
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
    const S = this.sections.filter(s => !s.down), bars = [], blocks = [], panels = PANEL_KINDS.map(() => []);
    for (const s of S) {
      const L = LOOK[s.kind];
      if (L.block) { blocks.push(s); continue; }
      if (L.panel) { panels[PANEL_KINDS.indexOf(s.kind)].push(s); continue; }
      for (const b of L.bars) {
        // (hedges and stone walls: a little taller, thicker, lighter or darker from one section to the next)
        const r = Math.abs(Math.sin((s.x0 * 7.1 + s.z0 * 3.7) * 12.9898) * 43758.5453) % 1, t = 1 + (r - 0.5) * 2 * L.jitter;
        bars.push([s, [b[0] * t, b[1] * t, b[2] * (1 + (r - 0.5) * L.jitter)], shade(L.bar, L.jitter, s.x0 + s.z0)]);
      }
    }
    const { _m: M, _q: Q, _e: E, _p: P, _s: SC, _c: C } = this;
    const done = [];
    PANEL_KINDS.forEach((kind, k) => {
      const list = panels[k], m = this._mesh(kind, this.panels[k], list.length, this.panelMat), h = LOOK[kind].panel + 0.1;
      list.forEach((s, i) => {
        // (sheared: x runs along the section and up its slope, y straight up, so the posts stay upright)
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, dy = s.y1 - s.y0, hz = Math.hypot(dx, dz) || 1;
        M.set(dx, 0, -dz / hz, s.x0,
              dy, h, 0, s.y0 - 0.1,
              dz, 0, dx / hz, s.z0,
              0, 0, 0, 1);
        m.setMatrixAt(i, M);
      });
      done.push([m, list.length]);
    });
    const bm = this._mesh('bars', this.bar, bars.length);
    bars.forEach(([s, [h, tall, thick], col], k) => {
      const dx = s.x1 - s.x0, dz = s.z1 - s.z0, dy = s.y1 - s.y0, hz = Math.hypot(dx, dz);
      E.set(0, Math.atan2(-dz, dx), Math.atan2(dy, hz));
      M.compose(P.set(s.x0, s.y0 + h, s.z0), Q.setFromEuler(E), SC.set(Math.hypot(hz, dy), tall, thick));
      bm.setMatrixAt(k, M); bm.setColorAt(k, C.setHex(col));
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
    for (const [m, n] of [...done, [bm, bars.length], [km, blocks.length], [hm, live.length]]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }

  dispose() {
    this.disposed = true;
    for (const m of Object.values(this.meshes)) { this.scene.remove(m); m.dispose(); }
    this.atlas.dispose(); this.panelMat.dispose();
  }
}

// A colour a little lighter or darker (hedges and stone walls vary along their length).
function shade(hex, j, seed) {
  const h = Math.sin(seed * 12.9898) * 43758.5453, f = 1 + (h - Math.floor(h) - 0.5) * 2 * j;
  const r = Math.min(255, ((hex >> 16) & 255) * f), g = Math.min(255, ((hex >> 8) & 255) * f), b = Math.min(255, (hex & 255) * f);
  return (r << 16) | (g << 8) | b;
}

export { ROADSIDE };
