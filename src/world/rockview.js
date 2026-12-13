// Draws the boulders (world/rocks.js) with one InstancedMesh: a lumpy rock shape, stretched, turned and tilted per
// rock, with a rock texture drawn on a canvas at start-up. In the editor (live) an edit places the rocks of the tiles
// it touched again; in a match they are only re-seated on the ground when it changes under them.
import * as THREE from 'three';
import { placeRocks, placeTile, ROCKS } from './rocks.js';

function rockTexture() {
  const H = 256, cv = document.createElement('canvas');
  cv.width = cv.height = H;
  const g = cv.getContext('2d');
  let seed = 5;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  g.fillStyle = '#8a8378'; g.fillRect(0, 0, H, H);
  // Blotches of lighter and darker stone, then cracks and lichen.
  for (let k = 0; k < 900; k++) {
    const x = rnd() * H, y = rnd() * H, r = 3 + rnd() * 16;
    g.fillStyle = `hsla(${30 + rnd() * 20}, ${6 + rnd() * 10}%, ${36 + rnd() * 30}%, 0.35)`;
    for (const dx of [-H, 0, H]) for (const dy of [-H, 0, H]) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); }
  }
  g.lineWidth = 1.4;
  for (let k = 0; k < 40; k++) {
    let x = rnd() * H, y = rnd() * H;
    g.strokeStyle = `hsla(30, 10%, ${14 + rnd() * 12}%, 0.7)`;
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 30; g.lineTo(x, y); }
    g.stroke();
  }
  for (let k = 0; k < 120; k++) {
    g.fillStyle = `hsla(${70 + rnd() * 30}, 30%, ${38 + rnd() * 14}%, 0.5)`;
    g.beginPath(); g.arc(rnd() * H, rnd() * H, 1 + rnd() * 4, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// A lumpy boulder about 1 unit across, flat underneath (it sits on the ground), with flat-shaded facets and
// box-mapped uvs. (v107: a dodecahedron, 36 triangles less the hidden ones underneath, instead of an 80-triangle
// icosahedron.)
function rockGeometry() {
  const g = new THREE.DodecahedronGeometry(0.5, 0), P = g.attributes.position;
  const jit = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 0.78 + 0.42 * jit(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3));
    P.setXYZ(i, x * k, Math.max(-0.18, y * k), z * k);
  }
  let ng = g.index ? g.toNonIndexed() : g;
  {                                                       // drop the faces lying flat on the ground (never seen)
    const A = ng.attributes.position.array, keep = [];
    for (let t = 0; t < A.length; t += 9) if (!(A[t + 1] <= -0.179 && A[t + 4] <= -0.179 && A[t + 7] <= -0.179)) keep.push(...A.slice(t, t + 9));
    ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  }
  ng.computeVertexNormals();
  const Q = ng.attributes.position.array, N = ng.attributes.normal.array, uv = new Float32Array(Q.length / 3 * 2);
  for (let v = 0; v < Q.length / 3; v++) {
    const t = v - v % 3, ax = Math.abs(N[t * 3]), ay = Math.abs(N[t * 3 + 1]), az = Math.abs(N[t * 3 + 2]);
    const [a, b] = ay >= ax && ay >= az ? [Q[v * 3], Q[v * 3 + 2]] : ax >= az ? [Q[v * 3 + 2], Q[v * 3 + 1]] : [Q[v * 3], Q[v * 3 + 1]];
    uv[v * 2] = a * 0.9; uv[v * 2 + 1] = b * 0.9;
  }
  ng.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return ng;
}

const TINT = { outcrop: [1.0, 0.9, 0.78], scree: [0.86, 0.85, 0.83], lone: [0.95, 0.9, 0.84] };

export class RockView {
  constructor(scene, hf, surface, { live = false } = {}) {
    this.scene = scene; this.hf = hf; this.surface = surface; this.live = live;
    this.geo = rockGeometry();
    this.mat = new THREE.MeshLambertMaterial({ map: rockTexture() });
    this.data = placeRocks(hf, surface);
    this.dirty = new Set();
    this.mesh = null;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._c = new THREE.Color();
    this._write();
    const mark = (i0, j0, i1, j1) => this.markDirty(i0, j0, i1, j1);
    hf.onChange(mark);
    surface.onChange(mark);
  }
  get count() { return this.data.tiles.reduce((n, t) => n + t.length, 0); }

  // Ground or paint changed in this sample rectangle: the tiles round it (rocks look a few samples round them).
  markDirty(i0, j0, i1, j1) {
    if (this.disposed) return;
    const T = ROCKS.tile, n = this.data.n, pad = ROCKS.screeReach + 4;
    const a = Math.max(0, Math.floor((i0 - pad) / T)), b = Math.min(n - 1, Math.floor((i1 + pad) / T));
    const c = Math.max(0, Math.floor((j0 - pad) / T)), d = Math.min(n - 1, Math.floor((j1 + pad) / T));
    for (let tz = c; tz <= d; tz++) for (let tx = a; tx <= b; tx++) this.dirty.add(tz * n + tx);
  }

  update() {
    if (!this.dirty.size) return;
    if (this.live) for (const id of this.dirty) this.data.tiles[id] = placeTile(this.hf, this.surface, id % this.data.n, Math.floor(id / this.data.n));
    this.dirty.clear();
    this._write();
  }

  _write() {
    const all = this.data.tiles.flat();
    if (!this.mesh || all.length > this.mesh.instanceMatrix.count) {
      if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); }
      this.mesh = new THREE.InstancedMesh(this.geo, this.mat, Math.max(64, Math.ceil(all.length * 1.3)));
      this.mesh.name = 'rocks';
      this.mesh.castShadow = this.mesh.receiveShadow = true;
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(this.mesh);
    }
    all.forEach((r, k) => {
      const y = this.hf.heightAt(r.x, r.z) - 0.22 * r.s * r.sy;
      this._e.set(r.tilt, r.yaw, r.tilt * 0.6);
      this._q.setFromEuler(this._e);
      this._m.compose(this._p.set(r.x, y, r.z), this._q, this._s.set(r.s * r.sx, r.s * r.sy, r.s * r.sz));
      this.mesh.setMatrixAt(k, this._m);
      const t = TINT[r.kind], v = 0.85 + 0.3 * ((r.yaw * 7.3) % 1);
      this.mesh.setColorAt(k, this._c.setRGB(t[0] * v, t[1] * v, t[2] * v));
    });
    this.mesh.count = all.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }

  dispose() { this.disposed = true; if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); } }
}
