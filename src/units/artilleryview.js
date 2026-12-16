// The Artillery: David's model (assets/artillery.gltf), drawn with one InstancedMesh per part.
// The file (v02) holds the vehicle twice: in Travel mode (centred: four track pads under the chassis, barrel
// level) and in Deployed mode (1.78 to the side: the pads swung out 45 degrees as outriggers, barrel raised). Parts
// are named by node index (several share a name in the file). Each part moves rigidly from one to the other (a rotation and a shift, found by a best fit of its
// vertices), plus a small per-vertex correction so it lands exactly on the Deployed shape. A unit's `deploy`
// (0 = Travel .. 1 = Deployed) poses every part in between, so deploying and packing up are animated.
// The turret and barrel turn with the unit's torso (aim); the rest with the hull.
// The Bridging Tank (v111, BRIDGE_TANK below) is drawn the same way from its own file: Travel with the six bridge
// plates stacked on its back, Deployed with them laid end to end as a bridge.
import * as THREE from 'three';
import { paintedMaterial } from './mediummech.js';
import { milMesh, milState, MIL } from './milpaint.js';
import { BRIDGING, DECK, bedAt } from '../world/bridging.js';
import { chitinMaterial } from './insectpaint.js';

const TEAM = [0x3d8fe0, 0xd9442e];
const WHITE = new THREE.Color(1, 0.95, 0.8);
export const ARTILLERY = {
  url: 'assets/artillery.gltf',
  shift: 1.77669966,                       // the Deployed copy's offset in the file (Chassis_Copy), added back
  K: 3.4,                                  // model units -> world units (about 5.3 long, 3.4 wide in Travel)
  origin: [0, -0.5563, 0],                 // model point that stands on the unit's position (bottom of the treads)
  // part: [travel node, deployed node (node indices in the file), turns with the turret?, colour]
  parts: {
    chassis: [1, 11, false, 'team'],
    // The four track pads: left rear, left front, right front, right rear. Deployed they swing out as outriggers.
    pad0: [4, 15, false, 0x2e3338], pad1: [5, 12, false, 0x2e3338], pad2: [6, 17, false, 0x2e3338], pad3: [7, 10, false, 0x2e3338],
    cyl0: [8, 16, false, 0x59616a], cyl1: [9, 18, false, 0x59616a],          // the two rear cylinders
    turret: [2, 13, true, 'team'],
    barrel: [3, 14, true, 0x3a3f45],
  },
  // The Testing Area's military paint (milpaint.js): part kinds and team marks (stripes down the turret's top,
  // either side of the barrel, and round the hull).
  military: {
    kind: { chassis: 'CAMO', turret: 'CAMO', barrel: 'FRAME', cyl0: 'FRAME', cyl1: 'FRAME', pad0: 'DARK', pad1: 'DARK', pad2: 'DARK', pad3: 'DARK' },
    marks: { turret: { twin: { off: 1.18, w: 0.13 } }, chassis: { ring: 0.7 } },
  },
};

// The Bridging Tank (v111): David's model (assets/bridging-tank.gltf). Travel copy at x = 0, Deployed copy 2.29 to
// the side. Its front is +z (the exhausts are at the back). Deployed, the six plates lie end to end along z: a ramp
// down behind the hull, four flat over and ahead of it, a ramp down onto the far bank (world/bridging.js has the
// same shape for the nav grid). Each plate turns about its own middle as it moves (pivot 'centre'), and they go one
// after another, the top one (to the far end) first: [.., from, to] = the share of the laying time it moves in.
const PLATE = 0x6d7064;
const FALL = { time: 0.7, delay: 0.06, thick: 0.25, roll: 0.18 };     // a fallen bridge's plates (_fall)
export const BRIDGE_TANK = {
  url: 'assets/bridging-tank.gltf',
  shift: 2.29473376,
  K: BRIDGING.K, origin: BRIDGING.origin, pivot: 'centre',
  parts: {
    chassis: [1, 18, false, 'team'],
    tread0: [2, 16, false, 0x2e3338], tread1: [3, 22, false, 0x2e3338], tread2: [4, 13, false, 0x2e3338], tread3: [5, 23, false, 0x2e3338],
    exhaust0: [6, 17, false, 0x59616a, 0, 0.3], exhaust1: [8, 15, false, 0x59616a, 0, 0.3],
    plate1: [7, 14, false, PLATE, 0.45, 1], plate2: [9, 20, false, PLATE, 0.36, 0.91], plate3: [10, 21, false, PLATE, 0.27, 0.82],
    plate4: [11, 19, false, PLATE, 0.18, 0.73], plate5: [12, 24, false, PLATE, 0.09, 0.64], plate6: [25, 26, false, PLATE, 0, 0.55],
  },
  military: {
    kind: { chassis: 'CAMO', tread0: 'DARK', tread1: 'DARK', tread2: 'DARK', tread3: 'DARK', exhaust0: 'FRAME', exhaust1: 'FRAME',
      plate1: 'CAMO', plate2: 'CAMO', plate3: 'CAMO', plate4: 'CAMO', plate5: 'CAMO', plate6: 'CAMO' },
    marks: { chassis: { ring: 0.7 }, plate6: { twin: { off: 1.5, w: 0.16 } } },
  },
};

// The Insectoid Bomber (v119): David's model (assets/insectoid-bomber.gltf). Travel copy at the origin (standing on four
// legs, the launcher upright on its back), Deployed copy 3.109 behind it in z (legs splayed flat, body down on the
// ground, the launcher tilted up 46 degrees). Its front is the model's +x (the mouth in the launcher's face), hence
// yaw. The launcher is its turret (turns to aim) and its barrel (the shots leave from its mouth). In Travel it walks:
// each leg and its shoulder swing about the shoulder (`legs`: the corner's step, gait offsets) and lift in turn.
// Drawn in the Insectoids' chitin (units/insectpaint.js), the team colour worked into the shell.
export const INSECT_BOMBER = {
  url: 'assets/insectoid-bomber.gltf',
  shift: [0, 0, 3.109], yaw: -Math.PI / 2, material: 'chitin',
  K: 3.6, origin: [0, -0.623, 0], barrel: 'turret',      // (v123: 120% of v119's 3.0)
  parts: {
    chassis: [9, 14, false, 'team'], turret: [10, 13, true, 0x8a7a5c],
    sh0: [1, 15, false, 'team'], leg0: [2, 16, false, 0x4a4339],     // front right (+x, -z in the file)
    sh1: [4, 12, false, 'team'], leg1: [3, 11, false, 0x4a4339],     // front left
    sh2: [5, 19, false, 'team'], leg2: [6, 20, false, 0x4a4339],     // back left
    sh3: [8, 17, false, 'team'], leg3: [7, 18, false, 0x4a4339],     // back right
  },
  legs: { sh0: 0, leg0: 0, sh1: Math.PI, leg1: Math.PI, sh2: 0, leg2: 0, sh3: Math.PI, leg3: Math.PI },
  hips: { sh0: 'sh0', leg0: 'sh0', sh1: 'sh1', leg1: 'sh1', sh2: 'sh2', leg2: 'sh2', sh3: 'sh3', leg3: 'sh3' },
  walk: { swing: 0.32, lift: 0.28 },
  military: { kind: {}, marks: {} },
};
const ISHELL = new THREE.Color(0x4a3f30);

// Best rigid fit B ~ q A + t (Horn's quaternion method; the point lists correspond one to one).
function rigidFit(A, B) {
  const n = A.length / 3, ca = [0, 0, 0], cb = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { ca[k] += A[i * 3 + k] / n; cb[k] += B[i * 3 + k] / n; }
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += (A[i * 3 + r] - ca[r]) * (B[i * 3 + c] - cb[c]);
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, -xx + yy - zz, yz + zy], [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
  let v = [1, 0, 0, 0];
  const shift = 1e3;                        // power iteration on N + shift: its top eigenvector is the rotation
  for (let it = 0; it < 300; it++) {
    const w = N.map((row, r) => row.reduce((s, x, c) => s + x * v[c], 0) + shift * v[r]), l = Math.hypot(...w);
    v = w.map(x => x / l);
  }
  const q = new THREE.Quaternion(v[1], v[2], v[3], v[0]).normalize();
  const t = new THREE.Vector3(...cb).sub(new THREE.Vector3(...ca).applyQuaternion(q));
  // As a turn of `angle` about an axis through a hinge point, plus a slide along that axis: posed part way, a part
  // swings round its hinge (an anchor folding down stays on the hull) instead of round its middle.
  const angle = 2 * Math.acos(Math.min(1, Math.abs(q.w))), s = Math.sqrt(Math.max(0, 1 - q.w * q.w));
  const axis = s > 1e-6 ? new THREE.Vector3(q.x, q.y, q.z).multiplyScalar(Math.sign(q.w || 1) / s) : new THREE.Vector3(0, 1, 0);
  const slide = axis.clone().multiplyScalar(t.dot(axis)), tp = t.clone().sub(slide);
  const hinge = angle > 0.02 ? tp.clone().add(axis.clone().cross(tp).multiplyScalar(1 / Math.tan(angle / 2))).multiplyScalar(0.5) : null;
  return { q, t, axis, angle, hinge, slide };
}

export class ArtilleryView {
  // opts.military: military paint (the Testing Area). spec: ARTILLERY or BRIDGE_TANK.
  constructor(group, max = 60, opts = {}, spec = ARTILLERY) {
    this.group = group;
    this.spec = spec;
    this.mil = !!opts.military;
    this.max = max;
    this.ready = false;
    this.meshes = {};
    this.moves = {};                        // part -> { q, t } rigid move from Travel to Deployed (world units)
    this.material = spec.material === 'chitin' ? deployMaterial(chitinMaterial()) : deployMaterial();
    if (spec.material === 'chitin') this.mil = false;      // (the Insectoids have no military paint)
    this._m = new THREE.Matrix4(); this._t = new THREE.Matrix4(); this._r = new THREE.Matrix4(); this._c = new THREE.Color();
    this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(1, 1, 1);
    this._qi = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._u = new THREE.Matrix4();
    this.root = new THREE.Matrix4(); this.hull = new THREE.Matrix4(); this.turretM = new THREE.Matrix4();
  }

  async load(base = '') {
    const S = this.spec, g = await (await fetch(base + S.url)).json();
    const bin = Uint8Array.from(atob(g.buffers[0].uri.split(',')[1]), c => c.charCodeAt(0)).buffer;
    const acc = i => {
      const a = g.accessors[i], bv = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
      const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
      return new T(bin, (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * n);
    };
    // A node's vertices in world units relative to the vehicle (shift: the Deployed copy's offset).
    const yaw = S.yaw || 0, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const bake = (ref, shift) => {
      const sh = Array.isArray(shift) ? shift : [shift, 0, 0];
      const node = typeof ref === 'number' ? g.nodes[ref] : g.nodes.find(n => n.name === ref);
      if (!node || node.mesh === undefined) throw new Error(`${S.url}: no part "${ref}"`);
      const prim = g.meshes[node.mesh].primitives[0], src = acc(prim.attributes.POSITION);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(node.scale || [1, 1, 1])));
      const out = new Float32Array(src.length), v = new THREE.Vector3();
      for (let i = 0; i < src.length; i += 3) {
        v.set(src[i], src[i + 1], src[i + 2]).applyMatrix4(m);
        const x = (v.x + sh[0] - S.origin[0]) * S.K, z = (v.z + sh[2] - S.origin[2]) * S.K;
        out[i] = x * cy + z * sy; out[i + 1] = (v.y + sh[1] - S.origin[1]) * S.K; out[i + 2] = -x * sy + z * cy;   // (turned by the spec's yaw)
      }
      return { pos: out, index: acc(prim.indices) };
    };
    const turretPivot = new THREE.Vector3();
    for (const [key, [travel, deployed]] of Object.entries(S.parts)) {
      const A = bake(travel, 0), B = bake(deployed, S.shift);
      // (a walking leg's hip: the middle of its shoulder's top, v119)
      if (S.legs && S.hips && S.hips[key] === key) {
        let mx = 0, mz = 0, top = -Infinity;
        for (let i = 1; i < A.pos.length; i += 3) top = Math.max(top, A.pos[i]);
        for (let i = 0; i < A.pos.length; i += 3) { mx += A.pos[i]; mz += A.pos[i + 2]; }
        (this.hips ||= {})[key] = new THREE.Vector3(mx * 3 / A.pos.length, top, mz * 3 / A.pos.length);
      }
      if (A.pos.length !== B.pos.length) throw new Error(`${S.url}: "${travel}" and "${deployed}" differ`);
      // Rigid move A -> B, and what is left over (in A's frame, so it turns with the part).
      const fit = rigidFit(A.pos, B.pos), qi = fit.q.clone().invert();
      const delta = new Float32Array(A.pos.length), a = new THREE.Vector3(), b = new THREE.Vector3();
      for (let i = 0; i < A.pos.length; i += 3) {
        a.set(A.pos[i], A.pos[i + 1], A.pos[i + 2]); b.set(B.pos[i], B.pos[i + 1], B.pos[i + 2]);
        b.sub(fit.t).applyQuaternion(qi).sub(a);                       // q^-1 (B - t) - A
        delta[i] = b.x; delta[i + 1] = b.y; delta[i + 2] = b.z;
      }
      // (pivot 'centre': it turns about its own middle, which slides straight to where it ends up)
      const c = new THREE.Vector3();
      for (let i = 0; i < A.pos.length; i += 3) c.add(a.set(A.pos[i], A.pos[i + 1], A.pos[i + 2]));
      fit.centre = c.multiplyScalar(3 / A.pos.length);
      fit.to = fit.centre.clone().applyQuaternion(fit.q).add(fit.t);
      this.moves[key] = fit;
      // Deployed, its two ends along the vehicle (z) and the top there (for a bridge's plates falling, v117).
      let za = Infinity, zb = -Infinity;
      for (let i = 2; i < B.pos.length; i += 3) { za = Math.min(za, B.pos[i]); zb = Math.max(zb, B.pos[i]); }
      let ya = -Infinity, yb = -Infinity;
      for (let i = 0; i < B.pos.length; i += 3) {
        if (B.pos[i + 2] < za + 0.4) ya = Math.max(ya, B.pos[i + 1]);
        if (B.pos[i + 2] > zb - 0.4) yb = Math.max(yb, B.pos[i + 1]);
      }
      fit.ends = { za, zb, ya, yb, x: fit.to.x };
      let geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(A.pos, 3));
      geo.setAttribute('aDelta', new THREE.BufferAttribute(delta, 3));
      geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(A.index), 1));
      geo = geo.toNonIndexed();
      geo.computeVertexNormals();
      if (key === 'turret') { geo.computeBoundingBox(); geo.boundingBox.getCenter(turretPivot); }
      geo.setAttribute('aDeploy', new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1).setUsage(THREE.DynamicDrawUsage));
      const mesh = this.mil ? milMesh(geo, MIL[S.military.kind[key]], S.military.marks[key], this.max, { deploy: true }) : new THREE.InstancedMesh(geo, this.material, this.max);
      mesh.count = 0;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this._c.setHex(0xffffff));
      this.group.add(mesh);
      this.meshes[key] = mesh;
    }
    this.turretPivot = turretPivot;
    this.ready = true;
  }

  begin() { this.n = 0; }

  // s: { x, y, z, yaw, torsoYaw, deploy (0..1), flash, tiltX, tiltZ, sink, wreck, phase, amp }
  //    (a Bridging Tank's wreck with its bridge down: bed, the ground under the bridge's line (world/bridging.js
  //    bedProfile), and fallT, seconds since it was destroyed: the plates over the gap fall into it, v117)
  pose(team, s) {
    if (!this.ready || this.n >= this.max) return;
    const i = this.n++, k0 = Math.max(0, Math.min(1, s.deploy || 0)), P = this.turretPivot, S = this.spec;
    this._e.set(s.tiltX || 0, s.yaw, s.tiltZ || 0, 'YXZ');
    // A slight rock as it drives (tracked vehicles bob less than walkers).
    const bob = (s.amp || 0) * Math.sin((s.phase || 0) * 2) * 0.04;
    this.root.compose(this._p.set(s.x, s.y - (s.sink || 0) + bob, s.z), this._q.setFromEuler(this._e), this._s.set(1, 1, 1));
    this.turretM.copy(this.root).multiply(this._t.makeTranslation(P.x, 0, P.z)).multiply(this._r.makeRotationY(s.torsoYaw || 0)).multiply(this._t.makeTranslation(-P.x, 0, -P.z));
    const flash = s.flash || 0;
    for (const [key, [, , turns, color, from = 0, to = 1]] of Object.entries(S.parts)) {
      const mv = this.moves[key], mesh = this.meshes[key], k = Math.max(0, Math.min(1, (k0 - from) / (to - from)));
      // Rigid part of the move, k of the way: turn k of the angle round the hinge and slide k of the way (a part
      // that barely turns just slides).
      if (S.pivot === 'centre') {
        this._qi.identity().slerp(mv.q, k);
        const c = mv.centre;
        this._m.makeTranslation(c.x + (mv.to.x - c.x) * k, c.y + (mv.to.y - c.y) * k, c.z + (mv.to.z - c.z) * k).multiply(this._r.makeRotationFromQuaternion(this._qi)).multiply(this._t.makeTranslation(-c.x, -c.y, -c.z));
      } else if (mv.hinge) {
        this._qi.setFromAxisAngle(mv.axis, mv.angle * k);
        const h = mv.hinge;
        this._m.makeTranslation(h.x + mv.slide.x * k, h.y + mv.slide.y * k, h.z + mv.slide.z * k).multiply(this._r.makeRotationFromQuaternion(this._qi)).multiply(this._t.makeTranslation(-h.x, -h.y, -h.z));
      } else {
        this._qi.identity().slerp(mv.q, k);
        this._m.compose(this._v.copy(mv.t).multiplyScalar(k), this._qi, this._s.set(1, 1, 1));
      }
      if (s.bed && mv.ends && key.startsWith('plate')) this._fall(key, mv.ends, s.bed, s.fallT || 0);
      // A walker in Travel (v119): the leg and its shoulder swing forward and back about the shoulder and lift in turn.
      if (S.legs && S.legs[key] !== undefined && (s.amp || 0) > 0.01 && k < 1) {
        const h = this.hips[S.hips[key]], ph = (s.phase || 0) + S.legs[key], a = s.amp * (1 - k), out = Math.sign(h.x) || 1;
        const swing = Math.sin(ph) * S.walk.swing * a * out, lift = Math.max(0, Math.cos(ph)) * S.walk.lift * a;
        this._m.premultiply(this._t.makeTranslation(h.x, h.y + lift, h.z).multiply(this._r.makeRotationY(swing)).multiply(this._u.makeTranslation(-h.x, -h.y, -h.z)));
      }
      this._m.premultiply(turns ? this.turretM : this.root);
      mesh.setMatrixAt(i, this._m);
      mesh.geometry.attributes.aDeploy.array[i] = k;
      this._c.setHex(color === 'team' ? TEAM[team] : color);
      if (color === 'team' && S.material === 'chitin') this._c.lerp(ISHELL, 0.6);     // (an Insectoid's carapace, as in modelview.js)
      if (s.wreck) this._c.multiplyScalar(0.25).offsetHSL(0, -0.3, 0);
      if (flash > 0) this._c.lerp(WHITE, Math.min(1, flash * 6));
      mesh.setColorAt(i, this._c);
      if (this.mil) milState(mesh, i, team, s.wreck, flash);
    }
  }

  // A plate of a fallen bridge: each end resting on the hull stays put, an end over the gap drops to the bed below
  // (the far ramp's end already lies on the far bank), so a plate lies flat on the bottom or leans from the hull or
  // the bank down into the river or canyon. It falls (gravity) in its first `FALL.time`, the further plates a
  // moment later, with a little roll of its own.
  _fall(key, e, bed, t) {
    const n = +key.slice(5) || 0, held = a => a <= DECK.front + 0.3;
    const drop = (a, y) => held(a) ? 0 : Math.max(0, y - (bedAt(bed, a) + FALL.thick));
    const dA = drop(e.za, e.ya), dB = drop(e.zb, e.yb);
    if (dA === 0 && dB === 0) return;
    const L = e.zb - e.za, f = Math.min(1, Math.max(0, (t - FALL.delay * (6 - n)) / FALL.time)) ** 2;
    const pitch = Math.asin(Math.max(-0.95, Math.min(0.95, (dB - dA) / L))), roll = Math.sin(n * 12.9898) * FALL.roll;
    const cy = (e.ya + e.yb) / 2, cz = (e.za + e.zb) / 2, dy = (dA + dB) / 2;
    this._e.set(pitch * f, 0, roll * f, 'XYZ');
    const F = this._t.makeTranslation(e.x, cy - dy * f, cz).multiply(this._r.makeRotationFromEuler(this._e)).multiply(this._u.makeTranslation(-e.x, -cy, -cz));
    this._m.premultiply(F);
  }

  end() {
    if (!this.ready) return;
    for (const mesh of Object.values(this.meshes)) {
      mesh.count = this.n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.geometry.attributes.aDeploy.needsUpdate = true;
    }
  }

  // Where the barrel's end is, in the unit's frame (x right, y up, z forward; turret turned by torsoYaw = 0),
  // when fully deployed. For units.js MUZZLES.
  muzzle() {
    const b = this.spec.barrel || 'barrel', mesh = this.meshes[b], pos = mesh.geometry.attributes.position, d = mesh.geometry.attributes.aDelta, mv = this.moves[b];
    let best = null;
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3(pos.getX(i) + d.getX(i), pos.getY(i) + d.getY(i), pos.getZ(i) + d.getZ(i)).applyQuaternion(mv.q).add(mv.t);
      if (!best || v.z > best.z) best = v;
    }
    return best;
  }
}

// The painted look of the mechs, plus each vertex's small correction toward the Deployed shape (aDelta x aDeploy).
function deployMaterial(m = paintedMaterial()) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.() || '';
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aDelta; attribute float aDeploy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aDelta * aDeploy;');
  };
  m.customProgramCacheKey = () => 'artillery-paint' + key;
  return m;
}
