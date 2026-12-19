// The dropship (v129, Retreat in a campaign battle; its rules: game/dropship.js; v130 also the player's home base):
// drawn here, flying in, landing, lowering its ramp, and taking off again. Its landing zone is a ring on the ground
// (yellow while it is on its way, green once it is down).
// v132: David's Tiger Class model (assets/dropship.gltf). The file holds the ship twice: in flight (nodes 1-22, at
// x 0) and landed (nodes 23-44, DROP_MODEL.landedX along x): legs out, lift engines tilted, the nose door down as a
// ramp, and the two turret bases slid out to the sides onto the ground (the home ship's free turret pads). Each part
// is drawn once and moved between its two poses (DROP_MODEL pairs them by mesh and place). Door: the landed file's
// door, hinged at its foot, standing up when shut. Painted grey and worn (units/milpaint.js MIL.GREY), laid out in
// the landed pose, so streaks and soot gather toward the ground, with a team roundel on the roof.
// Model frame: the door (nose) at -z, the main engines at +z, so it flies toward -z; the ramp's foot is behind its
// middle in the game's frame (DROPSHIP.rampAt), which is where -z points.
import * as THREE from 'three';
import { DROPSHIP, HOME_SHIP_TYPE, LANDING } from '../config.js';
import { loadGltf } from '../units/modelview.js';
import { edgeData, militaryMaterial, milMarks, milState, MIL } from '../units/milpaint.js';

// url; landedX: how far along x the landed copy sits; K: world units per model unit (the Retreat ship, the home one);
// door: [flight node, landed node]; pads: the turret bases (landed nodes), drawn padScale wider so a turret fits.
export const DROP_MODEL = { url: 'assets/dropship.gltf', landedX: 2.27342129, K: 9, homeK: 18, door: [1, 34], pads: [25, 42], padScale: 2.2 };
export const HOME_SHIP = { scale: DROP_MODEL.homeK / DROP_MODEL.K };

const DARK = 0x2e332b;
const lerp = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k));
const clamp01 = k => Math.min(1, Math.max(0, k));
const smooth = k => { k = clamp01(k); return k * k * (3 - 2 * k); };

// The model's parts, loaded once and shared: [{ geo (model units, the landed pose, ship frame), m0, m1 (flight and
// landed transforms, model units, ship frame), door, pad, pod, nozzle }], and ground (the landed pose's lowest y).
let shared = null;
function loadModel() {
  if (shared) return shared;
  shared = loadGltf(DROP_MODEL.url).then(f => {
    const g = f.json, X = DROP_MODEL.landedX, mat = n => f.matrix(g.nodes[n]);
    const meshOf = n => g.meshes[g.nodes[n].mesh].primitives[0], countOf = n => g.accessors[meshOf(n).attributes.POSITION].count;
    const pos = n => new THREE.Vector3(...(g.nodes[n].translation || [0, 0, 0]));
    const flight = [...Array(22)].map((_, k) => k + 1), landed = [...Array(22)].map((_, k) => k + 23);
    const left = new Set(landed), parts = [];
    const shift = new THREE.Matrix4().makeTranslation(-X, 0, 0);
    for (const a of flight) {
      let b;
      if (a === DROP_MODEL.door[0]) b = DROP_MODEL.door[1];
      else {
        // the landed node with the same mesh nearest this one's place (the door and the turret bases move furthest)
        const pa = pos(a);
        b = [...left].filter(n => n !== DROP_MODEL.door[1] && countOf(n) === countOf(a))
          .sort((p, q) => pos(p).setX(pos(p).x - X).distanceTo(pa) - pos(q).setX(pos(q).x - X).distanceTo(pa))[0];
      }
      left.delete(b);
      const m1 = shift.clone().multiply(mat(b));
      let m0, local;
      if (a === DROP_MODEL.door[0]) {
        // the landed door, shut: standing up on its hinge (no turn)
        const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
        m1.decompose(p, q, s);
        m0 = new THREE.Matrix4().compose(p, new THREE.Quaternion(), s);
        local = f.node(b).applyMatrix4(mat(b).invert());
      } else { m0 = mat(a); local = f.node(a).applyMatrix4(mat(a).invert()); }
      const geo = local.clone().applyMatrix4(m1);
      const pad = DROP_MODEL.pads.includes(b), pod = countOf(a) === 68;
      if (pad) {
        // (wider, about its own middle on the ground)
        geo.computeBoundingBox();
        const c = geo.boundingBox.getCenter(new THREE.Vector3()), k = DROP_MODEL.padScale;
        geo.applyMatrix4(new THREE.Matrix4().makeTranslation(c.x, 0, c.z).multiply(new THREE.Matrix4().makeScale(k, 1, k)).multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z)));
      }
      let nozzle = null;
      if (pod) {
        // a lift engine's nozzle: the middle of its lowest vertices (in the landed pose, ship frame)
        const P = geo.attributes.position, ys = [];
        for (let i = 0; i < P.count; i++) ys.push(P.getY(i));
        const lo = Math.min(...ys), c = new THREE.Vector3();
        let n = 0;
        for (let i = 0; i < P.count; i++) if (P.getY(i) < lo + 0.03) { c.x += P.getX(i); c.y += P.getY(i); c.z += P.getZ(i); n++; }
        nozzle = c.divideScalar(n);
      }
      parts.push({ geo, m0, m1, door: a === DROP_MODEL.door[0], pad, pod, nozzle, main: countOf(a) === 32 });
    }
    const box = new THREE.Box3();
    for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
    const hull = parts.find(p => p.geo.attributes.position.count === 134);
    return { parts, ground: box.min.y, top: hull.geo.boundingBox.max.y };
  });
  return shared;
}

// The player's home dropship (v130, HOME_SHIP_TYPE: their HQ) is drawn at DROP_MODEL.homeK, with a gun turret on its
// roof and its turret bases as the two free turret pads; turned so its ramp faces the middle of the map.
export class DropshipView {
  // heightAt(x, z): the ground; effects: dust where it comes down. home: the player's home dropship (v130).
  constructor(scene, heightAt, effects = null, { home = false } = {}) {
    Object.assign(this, { heightAt, effects, home });
    this.K = home ? DROP_MODEL.homeK : DROP_MODEL.K;
    this.k = this.K / DROP_MODEL.K;
    this.group = new THREE.Group();
    this.group.name = 'dropship';
    this.group.visible = false;
    scene.add(this.group);
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.parts = [];
    this.ready = false;
    this.ruined = false;
    this.time = 0; this.dustT = 0;
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.cone = new THREE.ConeGeometry(0.5, 1, 14, 1, true).rotateX(Math.PI).translate(0, -0.5, 0);   // (base at 0, apex 1 down)
    this.flameMat = flameMat;
    this.flamesV = []; this.flamesR = [];
    this.loaded = loadModel().then(m => this._build(m)).catch(e => { console.error(e); throw e; });
    // The landing zone.
    const R = home ? HOME_SHIP_TYPE.pad.half : DROPSHIP.pad;
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.6, depthWrite: false, depthTest: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.5, R, 56).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.renderOrder = 10;
    this.ring.visible = false;
    scene.add(this.ring);
  }

  _build(model) {
    const K = this.K, lift = -model.ground;
    // model units, ship frame -> world units, standing on y 0
    this.place = new THREE.Matrix4().makeScale(K, K, K).multiply(new THREE.Matrix4().makeTranslation(0, lift, 0));
    for (const p of model.parts) {
      const geo = p.geo.clone().applyMatrix4(this.place).toNonIndexed();
      geo.computeVertexNormals();
      const hull = p.geo.attributes.position.count === 134;
      // (one instance, for its wreck flag; a team roundel on the hull's roof only, not the cargo bay floor below it)
      edgeData(geo); geo.computeBoundingBox();
      geo.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(3), 3).setUsage(THREE.DynamicDrawUsage));
      let marks = null;
      if (hull) { marks = milMarks(geo.boundingBox, { roundel: { r: 0.12 * K } }); marks.ring.x = geo.boundingBox.max.y - 0.6; }
      const mesh = new THREE.InstancedMesh(geo, militaryMaterial(MIL.GREY, marks), 1);
      mesh.setMatrixAt(0, new THREE.Matrix4());
      milState(mesh, 0, 0, false, 0);
      mesh.count = 1;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.body.add(mesh);
      // pose(k): its transform at k (0 flight, 1 landed), applied to the landed-pose geometry
      const a = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()], b = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
      p.m0.decompose(...a); p.m1.decompose(...b);
      const inv1 = this.place.clone().multiply(p.m1).invert();
      this.parts.push({ ...p, mesh, a, b, inv1 });
    }
    // engine flames: one under each lift engine, one behind each main engine nozzle
    for (const p of this.parts) {
      if (p.pod) { const f = new THREE.Mesh(this.cone, this.flameMat); this.body.add(f); this.flamesV.push({ f, p }); }
    }
    for (const p of this.parts.filter(p => p.main)) {
      p.geo.computeBoundingBox();
      const c = p.geo.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(this.place);
      const f = new THREE.Mesh(this.cone, this.flameMat);
      f.position.set(c.x, c.y, p.geo.boundingBox.max.z * K);
      f.rotation.x = -Math.PI / 2;                       // (apex out the back, +z)
      this.body.add(f); this.flamesR.push(f);
    }
    // The home dropship's gun on its roof (turns with the HQ's aim).
    if (this.home) {
      const std = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.7, metalness: 0.4 }), grey = new THREE.MeshStandardMaterial({ color: 0x4a4d4f, roughness: 0.7, metalness: 0.3 });
      this.gunMats = [std, grey];
      this.gun = new THREE.Group();
      this.gun.position.set(0, (model.top + lift) * K - 0.1, 0);
      this.group.add(this.gun);
      const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; this.gun.add(o); return o; };
      add(new THREE.CylinderGeometry(1.3, 1.5, 0.8, 12), std, 0, 0.4, 0);
      add(new THREE.BoxGeometry(1.65, 0.75, 1.95), grey, 0, 1.1, 0.2);
      for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.13, 0.16, 2.9, 8).rotateX(Math.PI / 2), std, s * 0.35, 1.1, 2.0);
    }
    this.ready = true;
    if (this.ruined) { this.ruined = false; this.setRuined(true); }
  }

  // The home dropship destroyed (its HQ fell): burnt dark, slumped, ramp half up; or back as it was.
  setRuined(on) {
    if (this.ruined === on) return;
    this.ruined = on;
    for (const p of this.parts) milState(p.mesh, 0, 0, on, 0);
    this.body.rotation.z = on ? 0.06 : 0;
    if (this.gun) this.gun.visible = !on;
  }

  // Each part at legs / engines / pads `k` and door `kd` (0 flight / shut, 1 landed / open).
  _pose(k, kd) {
    const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), M = new THREE.Matrix4();
    for (const p of this.parts) {
      const t = p.door ? kd : k;
      P.lerpVectors(p.a[0], p.b[0], t); Q.slerpQuaternions(p.a[1], p.b[1], t); S.lerpVectors(p.a[2], p.b[2], t);
      p.mesh.matrix.copy(this.place).multiply(M.compose(P, Q, S)).multiply(p.inv1);
      p.mesh.matrixWorldNeedsUpdate = true;
    }
  }

  // ship: the Dropship (or null): { state, t, x, z, yaw } (home: also aim, the gun's turn from the HQ's front; ring
  // false: no landing ring; good: the ring green for a site that will do, red for one that won't; from: the way it
  // travels as it flies in and out, else its nose's, -z).
  update(ship, dt) {
    this.time += dt;
    const on = !!ship?.state && ship.state !== 'gone';
    const site = ship?.state === 'site';                             // (home: a site picked, not landed yet: the ring alone)
    this.group.visible = on && !site && this.ready; this.ring.visible = on && ship.state !== 'launch' && ship.ring !== false;
    if (!on) return;
    if (site) {
      this.ring.position.set(ship.x, this.heightAt(ship.x, ship.z) + 0.3, ship.z);
      this.ringMat.color.setHex(ship.good ? 0x6dff8a : 0xff5a4a); this.ringMat.opacity = 0.45 + 0.25 * Math.sin(this.time * 5);
      return;
    }
    const h0 = this.heightAt(ship.x, ship.z);
    const dx = ship.from != null ? Math.sin(ship.from) : -Math.sin(ship.yaw), dz = ship.from != null ? Math.cos(ship.from) : -Math.cos(ship.yaw);
    let off = 0, up = 0, pitch = 0, tv = 0, tr = 0, legs = 1, door = 0;
    const t = ship.t;
    if (ship.state === 'inbound') {
      const p = Math.max(0, 1 - t / (this.home ? LANDING.arrive : DROPSHIP.arrive));
      up = 95 * Math.pow(p, 1.7); off = -240 * Math.pow(p, 2.2);       // (in along its way, high up, slowing as it comes down)
      pitch = p > 0.25 ? 0.12 : 0.5 * p; tv = p < 0.45 ? 1 : 0.35; tr = p > 0.3 ? 1 : p / 0.3;
      legs = smooth((0.3 - p) / 0.25);
    } else if (ship.state === 'landed') {
      door = (t - 0.6) / 1.6;
      tv = Math.max(0, 1 - t / 1.5) * 0.7;
    } else {                                                             // (launch)
      const q = Math.min(1, t / DROPSHIP.launch);
      door = 1 - t / 1.0;
      legs = 1 - smooth((q - 0.2) / 0.25);
      up = q < 0.2 ? 0 : 4 * (q - 0.2) + 130 * Math.pow((q - 0.2) / 0.8, 3); off = 200 * Math.pow(q, 3);
      pitch = -0.18 * q; tv = 1; tr = q > 0.35 ? 1 : 0;
    }
    if (this.ruined) { door = 0.3; legs = 1; }
    this.group.position.set(ship.x + dx * off, h0 + up, ship.z + dz * off);
    this.group.rotation.set(0, ship.yaw, 0);
    this.body.rotation.x = pitch;                                        // (+: the nose, -z, up)
    if (!this.ready) return;
    this._pose(smooth(legs), smooth(door));
    if (this.gun) this.gun.rotation.y = Math.PI + (ship.aim || 0);
    const flick = 0.85 + 0.15 * Math.sin(this.time * 40) * Math.sin(this.time * 23), K = this.K, V = new THREE.Vector3();
    for (const { f, p } of this.flamesV) {
      f.visible = tv > 0.02;
      if (!f.visible) continue;
      f.position.copy(V.copy(p.nozzle).applyMatrix4(this.place).applyMatrix4(p.mesh.matrix));
      f.scale.set(0.16 * K, (0.08 + 0.3 * tv) * K * flick, 0.16 * K);
    }
    for (const f of this.flamesR) { f.visible = tr > 0.02; f.scale.set(0.09 * K, (0.1 + 0.35 * tr) * K * flick, 0.09 * K); }
    // Dust blown up from the ground while it hovers low.
    if (this.effects && tv > 0.4 && up < 14 && (this.dustT -= dt) <= 0) {
      this.dustT = 0.12 / this.k;
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * (DROPSHIP.pad + 2) * this.k, x = ship.x + Math.cos(a) * r, z = ship.z + Math.sin(a) * r;
      this.effects.dust(x, this.heightAt(x, z), z, 2.5 + Math.random() * 2);
    }
    // The landing zone.
    this.ring.position.set(ship.x, h0 + 0.3, ship.z);
    if (ship.state === 'inbound') { this.ringMat.color.setHex(0xffd23a); this.ringMat.opacity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(this.time * 5)); }
    else { this.ringMat.color.setHex(0x6dff8a); this.ringMat.opacity = 0.45; }
  }
}
