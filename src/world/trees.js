// Draws the forest with InstancedMesh (CLAUDE.md §6.1): one instanced mesh per kind of tree (six; two draw calls each: wood and foliage), one for stumps, one for bare
// trunks left standing by blasts (snags), one for flames.
// Reads Forest data and its `changed` set; never creates or destroys meshes during play.
import * as THREE from 'three';
import { TREE } from './forest.js';

// ---------- the look: six kinds of tree; leaf, needle and bark textures ----------
// Each standing tree is drawn as one of six models (TREE_KINDS), chosen from where it stands, so a map's tree list
// (conifer or broadleaf, t 0 / 1) needs nothing new: conifers are tall pines, spruces or young firs, broadleaf trees
// oaks, birches or bushes. Each tree is also stretched, leant and shaded a little (from its position), so no two
// match. Four tiling textures are drawn on canvases at start-up: leaves, needles, bark and birch bark. Each model is
// one geometry in two groups (wood, foliage), drawn with two materials.

// World units each texture covers (it repeats).
const TILE = { leaf: 1.7, needle: 1.5, bark: 1.2, birch: 1.6 };

function hash3(x, y, z) {
  let h = (Math.round(x * 97) * 374761393 + Math.round(y * 97) * 668265263 + Math.round(z * 97) * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// A tiling texture (256 x 256) drawn by `paint`, whose shapes are drawn again across the edges so it repeats.
function canvasTexture(paint) {
  const H = 256, cv = document.createElement('canvas');
  cv.width = cv.height = H;
  const g = cv.getContext('2d');
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const wrap = (x, y, r, f) => { for (const dx of [-H, 0, H]) for (const dy of [-H, 0, H]) if (Math.abs(x + dx - H / 2) < H / 2 + r && Math.abs(y + dy - H / 2) < H / 2 + r) f(x + dx, y + dy); };
  paint(g, H, rnd, wrap);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
function makeTextures() {
  return {
    // Leaves: overlapping leaf shapes over deep shadow, the lighter ones on top.
    leaf: canvasTexture((g, H, rnd, wrap) => {
      g.fillStyle = '#26331c'; g.fillRect(0, 0, H, H);
      const n = 2200;
      for (let k = 0; k < n; k++) {
        const x = rnd() * H, y = rnd() * H, a = rnd() * Math.PI, l = 3.5 + rnd() * 5, w = 1.8 + rnd() * 2.2;
        const L = 16 + (k / n) * 30 + rnd() * 10;
        g.fillStyle = `hsl(${78 + rnd() * 26}, ${22 + rnd() * 18}%, ${L}%)`;
        wrap(x, y, l, (px, py) => { g.beginPath(); g.ellipse(px, py, l, w, a, 0, Math.PI * 2); g.fill(); });
      }
    }),
    // Needles: dark sprays of short strokes drooping from layered branches.
    needle: canvasTexture((g, H, rnd, wrap) => {
      g.fillStyle = '#17241b'; g.fillRect(0, 0, H, H);
      g.lineWidth = 1.3;
      const n = 3800;
      for (let k = 0; k < n; k++) {
        const x = rnd() * H, y = rnd() * H, a = Math.PI * (0.2 + rnd() * 0.6), l = 4 + rnd() * 7;
        g.strokeStyle = `hsl(${118 + rnd() * 34}, ${18 + rnd() * 18}%, ${12 + (k / n) * 24 + rnd() * 8}%)`;
        wrap(x, y, l, (px, py) => { g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); g.stroke(); });
      }
    }),
    // Bark: grey-brown with long dark furrows.
    bark: canvasTexture((g, H, rnd, wrap) => {
      g.fillStyle = '#4a3c30'; g.fillRect(0, 0, H, H);
      for (let k = 0; k < 520; k++) {
        const x = rnd() * H, y = rnd() * H, w = 1 + rnd() * 3, h = 20 + rnd() * 70;
        g.fillStyle = `hsl(${20 + rnd() * 14}, ${14 + rnd() * 14}%, ${12 + rnd() * 24}%)`;
        wrap(x, y, h, (px, py) => g.fillRect(px, py - h / 2, w, h));
      }
    }),
    // Birch: pale bark with black dashes across it.
    birch: canvasTexture((g, H, rnd, wrap) => {
      g.fillStyle = '#d6d1c4'; g.fillRect(0, 0, H, H);
      for (let k = 0; k < 240; k++) {
        const x = rnd() * H, y = rnd() * H, w = 6 + rnd() * 28, h = 1 + rnd() * 3.5;
        g.fillStyle = rnd() < 0.8 ? `hsl(30, 8%, ${8 + rnd() * 18}%)` : '#b8b0a0';
        wrap(x, y, w, (px, py) => g.fillRect(px - w / 2, py, w, h));
      }
    }),
  };
}
const WOOD = new Set(['bark', 'birch']);

// One part of a model: a geometry (moved into place), its texture, a tint, and how its normals are smoothed ('blob':
// outward from its centre, soft and round; 'smooth': averaged; flat otherwise).
function part(g, tex, tint, shade = 'smooth') { return { g, tex, tint, shade }; }

// Merge parts into one geometry, wood first then foliage (two groups), with positions, normals, uvs and vertex
// colours (the tint, darker low in a crown: light reaches inside it less). Wood is mapped round its trunk; foliage is
// box-mapped in world units (each triangle takes the plane it faces most), so the leaves are the same size everywhere.
// Returns the geometry and its two textures' names.
function build(parts) {
  const pos = [], nrm = [], uv = [], col = [];
  const wood = parts.filter(p => WOOD.has(p.tex)), leaves = parts.filter(p => !WOOD.has(p.tex));
  let woodCount = 0;
  for (const { g, tex, tint, shade } of [...wood, ...leaves]) {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.computeVertexNormals();
    ng.computeBoundingBox();
    const bb = ng.boundingBox, c = new THREE.Vector3(); bb.getCenter(c);
    const P = ng.attributes.position.array, F = ng.attributes.normal.array, n = P.length / 3;
    const h = Math.max(1e-3, bb.max.y - bb.min.y);
    let N = F;
    if (shade === 'blob') {
      N = new Float32Array(P.length);
      for (let i = 0; i < n; i++) {
        const dx = P[i * 3] - c.x, dy = (P[i * 3 + 1] - c.y) * 0.8 + h * 0.15, dz = P[i * 3 + 2] - c.z, L = Math.hypot(dx, dy, dz) || 1;
        N[i * 3] = dx / L; N[i * 3 + 1] = dy / L; N[i * 3 + 2] = dz / L;
      }
    } else if (shade === 'smooth') {
      const acc = new Map();
      const key = i => `${P[i * 3].toFixed(3)},${P[i * 3 + 1].toFixed(3)},${P[i * 3 + 2].toFixed(3)}`;
      for (let i = 0; i < n; i++) { const k = key(i), a = acc.get(k) || [0, 0, 0]; a[0] += F[i * 3]; a[1] += F[i * 3 + 1]; a[2] += F[i * 3 + 2]; acc.set(k, a); }
      N = new Float32Array(P.length);
      for (let i = 0; i < n; i++) { const a = acc.get(key(i)), L = Math.hypot(...a) || 1; N[i * 3] = a[0] / L; N[i * 3 + 1] = a[1] / L; N[i * 3 + 2] = a[2] / L; }
    }
    const tc = new THREE.Color(tint), T = TILE[tex], isWood = WOOD.has(tex);
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      pos.push(x, y, z); nrm.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      if (isWood) {
        const r = Math.hypot(x - c.x, z - c.z) || 0.1;
        uv.push(Math.abs(Math.atan2(z - c.z, x - c.x)) * Math.max(r, 0.15) / T * 2, y / T);
      } else {
        // (the triangle's own face normal picks the plane, so the triangle is mapped in one piece)
        const t3 = i - i % 3, fx = Math.abs(F[t3 * 3]), fy = Math.abs(F[t3 * 3 + 1]), fz = Math.abs(F[t3 * 3 + 2]);
        if (fy >= fx && fy >= fz) uv.push(x / T, z / T); else if (fx >= fz) uv.push(z / T, y / T); else uv.push(x / T, y / T);
      }
      const d = isWood ? 1 : 0.7 + 0.3 * (y - bb.min.y) / h;
      col.push(tc.r * d, tc.g * d, tc.b * d);
    }
    if (isWood) woodCount += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.addGroup(0, woodCount, 0);
  out.addGroup(woodCount, pos.length / 3 - woodCount, 1);
  return { geo: out, tex: [wood[0]?.tex || 'bark', leaves[0]?.tex || 'leaf'] };
}

// A lumpy clump of leaves: an icosahedron with every corner pushed in or out a little (the same corner always the
// same way, so the clump stays closed), stretched by (sx, sy, sz).
function clump(r, detail, x, y, z, sx = 1, sy = 1, sz = 1, rough = 0.3) {
  const g = new THREE.IcosahedronGeometry(r, detail), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const px = P.getX(i), py = P.getY(i), pz = P.getZ(i), k = 1 + (hash3(px + x, py + y, pz + z) - 0.5) * 2 * rough;
    P.setXYZ(i, px * k * sx + x, py * k * sy + y, pz * k * sz + z);
  }
  return g;
}
// A tier of a conifer: an open cone whose rim is ragged and droops.
function tier(r, h, y, seg = 9, seed = 0) {
  const g = new THREE.ConeGeometry(r, h, seg, 1, true), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const px = P.getX(i), py = P.getY(i), pz = P.getZ(i);
    if (py < 0) {                                            // the rim
      const k = 1 + (hash3(px, seed, pz) - 0.5) * 0.45;
      P.setXYZ(i, px * k, py - (hash3(pz, seed + 1, px) * 0.25) * h, pz * k);
    }
  }
  return g.translate(0, y, 0);
}
const trunk = (r0, r1, h, y = 0, seg = 7) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, true).translate(0, y + h / 2, 0);
const branch = (len, r, y, a, tilt) => new THREE.CylinderGeometry(r * 0.6, r, len, 5, 1, true).translate(0, len / 2, 0).rotateZ(tilt).rotateY(a).translate(0, y, 0);

// The six kinds. Sizes are for a tree of scale 1; mechs are 3-6 units tall.
function pine() {        // tall, a long bare trunk and a high ragged crown
  return build([
    part(trunk(0.11, 0.24, 5.2, -0.2), 'bark', 0xffffff),
    part(tier(1.35, 1.6, 4.0, 9, 1), 'needle', 0xdce8dc), part(tier(1.15, 1.5, 4.8, 9, 2), 'needle', 0xe2ecdc),
    part(tier(0.85, 1.4, 5.6, 8, 3), 'needle', 0xe6f0e0), part(tier(0.5, 1.2, 6.4, 7, 4), 'needle', 0xeaf4e2),
  ]);
}
function spruce() {      // dense, branches down to the ground
  const parts = [part(trunk(0.08, 0.2, 1.4, -0.2), 'bark', 0xe8e0d8)];
  const tiers = [[1.75, 1.8, 1.2], [1.5, 1.7, 2.1], [1.25, 1.6, 3.0], [0.98, 1.5, 3.85], [0.7, 1.4, 4.65], [0.42, 1.2, 5.4]];
  tiers.forEach(([r, h, y], k) => parts.push(part(tier(r, h, y, 10, 10 + k), 'needle', 0xd4e2d8)));
  return build(parts);
}
function fir() {         // a young fir: small and narrow
  return build([
    part(trunk(0.05, 0.1, 0.6, -0.1), 'bark', 0xe8e0d8),
    part(tier(0.9, 1.2, 0.85, 8, 21), 'needle', 0xf0ffe0), part(tier(0.7, 1.1, 1.5, 8, 22), 'needle', 0xf4ffe4),
    part(tier(0.45, 1.0, 2.15, 7, 23), 'needle', 0xf8ffe8),
  ]);
}
// (v107: fewer triangles: only the oak's and birch's main crown clump is a finer icosahedron, the rest plain ones.)
function oak() {         // a wide, lumpy crown on a stout trunk with boughs
  return build([
    part(trunk(0.22, 0.38, 2.6, -0.2), 'bark', 0xffffff),
    part(branch(1.6, 0.14, 1.9, 0.4, 0.8), 'bark', 0xffffff), part(branch(1.5, 0.13, 2.1, 2.5, 0.75), 'bark', 0xffffff),
    part(branch(1.4, 0.12, 2.0, 4.4, 0.85), 'bark', 0xffffff),
    part(clump(1.55, 1, 0, 3.7, 0, 1.15, 0.85, 1.15), 'leaf', 0xffffff, 'blob'),
    part(clump(1.15, 0, 1.2, 3.4, 0.5, 1, 0.85, 1), 'leaf', 0xf4fcec, 'blob'),
    part(clump(1.1, 0, -1.0, 3.5, 0.9, 1, 0.85, 1), 'leaf', 0xfcfff4, 'blob'),
    part(clump(1.05, 0, -0.6, 3.3, -1.2, 1, 0.85, 1), 'leaf', 0xeef6e6, 'blob'),
    part(clump(0.95, 0, 0.8, 3.2, -1.0, 1, 0.85, 1), 'leaf', 0xffffff, 'blob'),
    part(clump(0.95, 0, 0.1, 4.6, 0.2), 'leaf', 0xfaffee, 'blob'),
  ]);
}
function birch() {       // slim pale trunk, a narrow airy crown
  return build([
    part(trunk(0.08, 0.15, 4.6, -0.2), 'birch', 0xffffff),
    part(branch(0.9, 0.06, 2.6, 1.0, 0.6), 'birch', 0xffffff), part(branch(0.8, 0.05, 3.1, 3.8, 0.55), 'birch', 0xffffff),
    part(clump(0.85, 1, 0.15, 3.4, 0, 1, 1.35, 1), 'leaf', 0xfff8c8, 'blob'),
    part(clump(0.75, 0, -0.3, 4.3, 0.2, 1, 1.4, 1), 'leaf', 0xfffcd0, 'blob'),
    part(clump(0.6, 0, 0.35, 5.1, -0.15, 1, 1.4, 1), 'leaf', 0xffffd8, 'blob'),
    part(clump(0.55, 0, -0.5, 3.2, -0.4, 1, 1.2, 1), 'leaf', 0xfff8c8, 'blob'),
  ]);
}
function bush() {        // a low shrub
  return build([
    part(clump(0.85, 0, 0, 0.55, 0, 1.2, 0.75, 1.2, 0.3), 'leaf', 0xf0f4dc, 'blob'),
    part(clump(0.6, 0, 0.6, 0.45, 0.3, 1, 0.8, 1, 0.3), 'leaf', 0xe8f0d4, 'blob'),
    part(clump(0.55, 0, -0.5, 0.4, -0.35, 1, 0.8, 1, 0.3), 'leaf', 0xf4f8e0, 'blob'),
  ]);
}
// The kinds, by tree type: [model, share] (shares of a type add to 1).
export const TREE_KINDS = [[['pine', 0.4], ['spruce', 0.45], ['fir', 0.15]], [['oak', 0.5], ['birch', 0.3], ['bush', 0.2]]];
const MODELS = { pine, spruce, fir, oak, birch, bush };
const KIND_NAMES = TREE_KINDS.flat().map(k => k[0]);
// Which of the six a tree is drawn as (0-2 conifers, 3-5 broadleaf), and how it is stretched: always the same for
// a tree standing at the same spot.
export function treeLook(t) {
  const h = hash3(t.x, 0.37, t.z), kinds = TREE_KINDS[t.t ? 1 : 0];
  let k = 0, acc = kinds[0][1];
  while (k < kinds.length - 1 && h > acc) acc += kinds[++k][1];
  return {
    kind: (t.t ? 3 : 0) + k,
    size: 0.78 + 0.5 * hash3(t.x, 8.3, t.z) ** 2,             // mostly middling, now and then a big one
    tall: 0.82 + 0.5 * hash3(t.z, 1.7, t.x),                 // height
    wide: 0.85 + 0.3 * hash3(t.x, 2.9, -t.z),                 // spread
    lean: [(hash3(t.x, 4.1, t.z) - 0.5) * 0.12, (hash3(t.z, 5.3, t.x) - 0.5) * 0.12],
    shade: 0.86 + 0.24 * hash3(-t.x, 6.7, t.z),               // a little lighter or darker
  };
}

// A tree stripped bare by a blast: a tapering trunk with a splintered top and a few broken-off branch stubs.
function snag() {
  const bark = 0x7a6e64;
  const stub = (y, a, len, tilt) => branch(len, 0.09, y, a, tilt);
  return build([
    part(new THREE.CylinderGeometry(0.1, 0.27, 3.4, 6).translate(0, 1.7, 0), 'bark', bark),
    part(new THREE.ConeGeometry(0.12, 0.6, 5).translate(0.04, 3.6, 0).rotateZ(0.12), 'bark', bark),      // splintered top
    part(stub(2.1, 0.4, 0.9, 1.0), 'bark', bark), part(stub(2.7, 2.6, 0.7, 1.1), 'bark', bark), part(stub(1.5, 4.3, 0.6, 0.9), 'bark', bark),
  ]);
}

const BURNT_TRUNK = new THREE.Color(0.45, 0.4, 0.37);
const WHITE = new THREE.Color(1, 1, 1), BURNT = new THREE.Color(0.22, 0.18, 0.15), BURNING = new THREE.Color(0.5, 0.25, 0.12);

export class TreeView {
  constructor(scene, forest, heightAt) {
    this.scene = scene;
    this.heightAt = heightAt;
    this.group = new THREE.Group();
    this.group.name = 'trees';
    scene.add(this.group);
    const tex = makeTextures(), mats = {};
    for (const k in tex) mats[k] = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex[k] });
    this.textures = tex;
    const models = KIND_NAMES.map(k => MODELS[k]());
    this.geos = models.map(m => m.geo);
    this.mats = models.map(m => m.tex.map(t => mats[t]));
    this.stumpGeo = build([part(new THREE.CylinderGeometry(0.28, 0.34, 0.6, 7).translate(0, 0.3, 0), 'bark', 0xffffff)]).geo;
    this.stumpMat = [mats.bark, mats.bark];
    this.woodMat = [mats.bark, mats.bark];
    this.snagGeo = snag().geo;
    this.flameGeo = new THREE.ConeGeometry(0.9, 2.4, 6).translate(0, 1.2, 0);
    this.flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    this.maxFlames = 96;
    this.flames = new THREE.InstancedMesh(this.flameGeo, this.flameMat, this.maxFlames);
    this.flames.frustumCulled = false;
    this.flames.count = 0;
    this.group.add(this.flames);
    this.time = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._c = new THREE.Color(); this._m2 = new THREE.Matrix4(); this._c2 = new THREE.Color();
    this.setForest(forest);
  }

  // Show a forest (on load, or when the editor changes the tree list). Instanced meshes are reused while
  // they have room, and grown by 1.5x when they don't.
  setForest(forest) {
    this.forest = forest;
    const trees = forest.trees;
    const K = this.geos.length, counts = new Array(K).fill(0);
    this.looks = trees.map(t => treeLook(t));
    for (const l of this.looks) counts[l.kind]++;
    const need = [...counts, trees.length, trees.length];
    if (!this.meshes || need.some((n, k) => n > this.meshes[k].instanceMatrix.count)) {
      for (const m of this.meshes || []) { this.group.remove(m); m.dispose(); }
      const cap = need.map((n, k) => Math.max(16, Math.ceil(Math.max(n, this.meshes ? this.meshes[k].instanceMatrix.count : 0) * 1.5)));
      this.meshes = this.geos.map((g, type) => {
        const m = new THREE.InstancedMesh(g, this.mats[type], cap[type]);
        m.castShadow = true;
        m.receiveShadow = true;
        m.name = KIND_NAMES[type];
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        return m;
      });
      this.stumps = new THREE.InstancedMesh(this.stumpGeo, this.stumpMat, cap[K]);
      this.stumps.castShadow = true;
      this.stumps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes.push(this.stumps);
      this.snags = new THREE.InstancedMesh(this.snagGeo, this.woodMat, cap[K + 1]);
      this.snags.castShadow = this.snags.receiveShadow = true;
      this.snags.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes.push(this.snags);
      for (const m of this.meshes) this.group.add(m);
    }
    // Instances are packed (v107): each mesh draws only the trees that show in it (a stump only once a tree is
    // down, a tree body only while it isn't a stump), so nothing is drawn shrunk to nothing. slotOf[m][i] is tree
    // i's instance in mesh m (-1: none); owner[m][slot] the tree an instance belongs to.
    this.slotOf = this.meshes.map(() => new Int32Array(trees.length).fill(-1));
    this.owner = this.meshes.map(m => new Int32Array(m.instanceMatrix.count));
    for (const m of this.meshes) m.count = 0;
    for (let i = 0; i < trees.length; i++) this._write(i);
    this._flush();
    forest.changed.clear();
    forest.allChanged = false;
  }

  _write(i) {
    const t = this.forest.trees[i], look = this.looks[i], K = this.geos.length;
    const y = this.heightAt(t.x, t.z);
    // Tree body.
    if (t.state === TREE.STUMP) {
      this._put(look.kind, i, null);
    } else if (t.state === TREE.FALLEN) {
      // Lie along `dir`: rotate the upright tree 90 degrees about the horizontal axis across that direction.
      this._e.set(Math.PI / 2 - 0.08, Math.PI / 2 - t.dir, 0);
      this._q.setFromEuler(this._e);
      this._m.compose(this._p.set(t.x, y + 0.25, t.z), this._q, this._s.set(t.s * look.size * look.wide, t.s * look.size * look.tall, t.s * look.size * look.wide));
    } else {
      this._e.set(look.lean[0], (t.x * 7.13 + t.z * 3.7) % 6.28, look.lean[1]);
      this._q.setFromEuler(this._e);
      this._m.compose(this._p.set(t.x, y - 0.1, t.z), this._q, this._s.set(t.s * look.size * look.wide, t.s * look.size * look.tall, t.s * look.size * look.wide));
    }
    if (t.state !== TREE.STUMP) this._put(look.kind, i, this._m, t.burn > 0 ? BURNING : t.charred ? BURNT : this._c.setScalar(look.shade));
    // A bare trunk left standing (snag), else a stump once the tree is gone or lying down.
    if (t.snag && t.state === TREE.STUMP) {
      this._q.setFromAxisAngle(this._p.set(0, 1, 0), (t.x * 5.1 + t.z * 2.3) % 6.28);
      this._m.compose(this._p.set(t.x, y - 0.1, t.z), this._q, this._s.setScalar(t.s));
      this._put(K + 1, i, this._m, BURNT_TRUNK);
    } else this._put(K + 1, i, null);
    if (t.state === TREE.STANDING || t.snag) this._put(K, i, null);
    else this._put(K, i, this._m.compose(this._p.set(t.x, y - 0.05, t.z), this._q.identity(), this._s.set(t.s, t.s * (t.charred ? 0.6 : 1), t.s)), t.charred ? BURNT : WHITE);
  }

  // Show tree i in mesh k with this matrix and colour, or (m null) take it out: the last instance moves into its
  // place, so the mesh stays packed.
  _put(k, i, m, col) {
    const mesh = this.meshes[k], slots = this.slotOf[k], own = this.owner[k];
    let s = slots[i];
    if (!m) {
      if (s < 0) return;
      const last = --mesh.count, j = own[last];
      if (s !== last) {
        mesh.getMatrixAt(last, this._m2); mesh.setMatrixAt(s, this._m2);
        if (mesh.instanceColor) { mesh.getColorAt(last, this._c2); mesh.setColorAt(s, this._c2); }
        own[s] = j; slots[j] = s;
      }
      slots[i] = -1;
      return;
    }
    if (s < 0) { s = slots[i] = mesh.count++; own[s] = i; }
    mesh.setMatrixAt(s, m);
    mesh.setColorAt(s, col);
  }

  _flush() {
    for (const m of this.meshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();         // for frustum culling
    }
  }

  // Ground changed in a world-space circle: re-seat the trees there.
  reseat(x, z, r) { for (const i of this.forest.near(x, z, r)) this.forest.changed.add(i); }

  update(dt) {
    this.time += dt;
    const f = this.forest;
    if (f.allChanged) { this.setForest(f); }
    else if (f.changed.size) {
      for (const i of f.changed) this._write(i);
      f.changed.clear();
      this._flush();
    }
    // Flames on burning trees (nearest-first is unnecessary: cap is generous for one fire front).
    let n = 0;
    for (const i of f.burning) {
      if (n >= this.maxFlames) break;
      const t = f.trees[i];
      const flick = 0.75 + 0.35 * Math.sin(this.time * 13 + i * 1.7) * Math.sin(this.time * 7.3 + i);
      const y = this.heightAt(t.x, t.z);
      if (t.state === TREE.FALLEN) {
        this._m.compose(this._p.set(t.x + Math.cos(t.dir) * 2 * t.s, y, t.z + Math.sin(t.dir) * 2 * t.s), this._q.identity(), this._s.set(1.3 * t.s, flick * t.s, 1.3 * t.s));
      } else {
        this._m.compose(this._p.set(t.x, y + 1.2 * t.s, t.z), this._q.identity(), this._s.set(t.s, flick * 1.6 * t.s, t.s));
      }
      this.flames.setMatrixAt(n++, this._m);
    }
    this.flames.count = n;
    if (n) this.flames.instanceMatrix.needsUpdate = true;
  }
}
