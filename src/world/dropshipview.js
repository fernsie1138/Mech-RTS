// The dropship (v129, Retreat in a campaign battle; its rules: game/dropship.js): drawn here, flying in, landing,
// lowering its ramp, and taking off again. Built from simple shapes (no model file yet): a wedge hull, stub wings with
// two lift engines, two main engines at the back, a tail fin, landing legs and a ramp at the rear. Its landing zone is
// a ring on the ground (yellow while it is on its way, green once it is down).
import * as THREE from 'three';
import { DROPSHIP } from '../config.js';

const HULL = 0x5b6254, DARK = 0x2e332b, TEAM = 0x3d7be0;
const RAMP_SHUT = Math.PI / 2, RAMP_OPEN = -Math.atan2(1.1, 2.8);

// Ease toward: a + (b - a) * k.
const lerp = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k));

export class DropshipView {
  // heightAt(x, z): the ground; effects: dust where it comes down.
  constructor(scene, heightAt, effects = null) {
    Object.assign(this, { heightAt, effects });
    this.group = new THREE.Group();
    this.group.name = 'dropship';
    this.group.visible = false;
    scene.add(this.group);
    const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.35, ...o });
    const hullMat = std(HULL), darkMat = std(DARK), teamMat = std(TEAM, { roughness: 0.6 });
    const glassMat = std(0x1c262c, { roughness: 0.15, metalness: 0.7 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffb060 });
    const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = this.body) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    this.body = new THREE.Group();
    this.group.add(this.body);
    // Hull: a side profile (z forward, y up), extruded 4.4 across and turned so the profile runs along z.
    const prof = new THREE.Shape([[-7, 1.0], [-7, 3.8], [-2, 4.4], [3.5, 4.0], [6.8, 2.4], [7.2, 1.6], [6, 0.9], [-6, 0.9]].map(([x, y]) => new THREE.Vector2(x, y)));
    const hullGeo = new THREE.ExtrudeGeometry(prof, { depth: 4.0, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.2, bevelSegments: 1 });
    hullGeo.rotateY(-Math.PI / 2).translate(2.0, 0, 0);
    hullGeo.computeVertexNormals();
    mesh(hullGeo, hullMat);
    // Cockpit glass on the sloping nose, a spine and a tail fin.
    const glass = mesh(new THREE.BoxGeometry(3.3, 0.12, 2.7), glassMat, 0, 3.32, 5.0);
    glass.rotation.x = 0.45;
    mesh(new THREE.BoxGeometry(1.5, 0.5, 6.5), darkMat, 0, 4.55, -2.2);
    const fin = mesh(new THREE.BoxGeometry(0.3, 2.4, 2.8), hullMat, 0, 5.4, -5.4);
    fin.rotation.x = -0.35;
    mesh(new THREE.BoxGeometry(0.34, 0.7, 1.2), teamMat, 0, 6.1, -5.9).rotation.x = -0.35;
    // Team stripes down each side.
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.06, 0.45, 8), teamMat, s * 2.23, 3.0, -1);
    // Stub wings and the two lift engines (pointing down), with glowing nozzles.
    mesh(new THREE.BoxGeometry(11.5, 0.35, 3.2), hullMat, 0, 2.5, -1.6);
    this.lift = [];
    for (const s of [-1, 1]) {
      mesh(new THREE.CylinderGeometry(0.95, 1.15, 2.6, 16), darkMat, s * 5.3, 2.6, -1.6);
      mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.3, 16), hullMat, s * 5.3, 3.95, -1.6);
      mesh(new THREE.CircleGeometry(0.85, 16).rotateX(Math.PI / 2), glowMat, s * 5.3, 1.28, -1.6);
      this.lift.push(new THREE.Vector3(s * 5.3, 1.25, -1.6));
    }
    // Main engines at the back.
    this.main = [];
    for (const s of [-1, 1]) {
      mesh(new THREE.CylinderGeometry(0.75, 0.9, 2.2, 14).rotateX(Math.PI / 2), darkMat, s * 1.25, 2.5, -7.4);
      mesh(new THREE.CircleGeometry(0.62, 14).rotateY(Math.PI), glowMat, s * 1.25, 2.5, -8.52);
      this.main.push(new THREE.Vector3(s * 1.25, 2.5, -8.55));
    }
    // Landing legs with feet.
    for (const [x, z] of [[-1.8, 4.4], [1.8, 4.4], [-1.9, -4.6], [1.9, -4.6]]) {
      mesh(new THREE.BoxGeometry(0.35, 1.1, 0.35), darkMat, x, 0.55, z);
      mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.15, 10), darkMat, x, 0.08, z);
    }
    // The ramp: hinged at the bottom of the rear, folded up when shut.
    this.ramp = new THREE.Group();
    this.ramp.position.set(0, 1.1, -7.1);
    this.ramp.rotation.x = RAMP_SHUT;
    this.body.add(this.ramp);
    mesh(new THREE.BoxGeometry(3.3, 0.22, 2.8), darkMat, 0, 0, -1.4, this.ramp);
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.12, 0.3, 2.8), teamMat, s * 1.6, 0.12, -1.4, this.ramp);
    // Engine flames (cones pointing out of the nozzles; scaled by thrust).
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const cone = new THREE.ConeGeometry(0.75, 1, 14, 1, true).translate(0, 0.5, 0);   // (base at 0, apex 1 up)
    this.flamesV = this.lift.map(p => { const m = new THREE.Mesh(cone.clone().rotateX(Math.PI), flameMat); m.position.copy(p); this.body.add(m); return m; });
    this.flamesR = this.main.map(p => { const m = new THREE.Mesh(cone.clone().rotateX(-Math.PI / 2), flameMat); m.position.copy(p); this.body.add(m); return m; });
    // The landing zone.
    const R = DROPSHIP.pad;
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.6, depthWrite: false, depthTest: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.5, R, 56).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.renderOrder = 10;
    this.ring.visible = false;
    scene.add(this.ring);
    this.time = 0; this.dustT = 0;
  }

  // ship: the Dropship (or null).
  update(ship, dt) {
    this.time += dt;
    const on = !!ship?.state && ship.state !== 'gone';
    this.group.visible = on; this.ring.visible = on && ship.state !== 'launch';
    if (!on) return;
    const h0 = this.heightAt(ship.x, ship.z), fx = Math.sin(ship.yaw), fz = Math.cos(ship.yaw);
    let off = 0, up = 0, pitch = 0, tv = 0, tr = 0, ramp = RAMP_SHUT;
    const t = ship.t;
    if (ship.state === 'inbound') {
      const p = Math.max(0, 1 - t / DROPSHIP.arrive);
      up = 95 * Math.pow(p, 1.7); off = -240 * Math.pow(p, 2.2);       // (in from behind, high up, slowing as it comes down)
      pitch = p > 0.25 ? -0.12 : -0.5 * p; tv = p < 0.45 ? 1 : 0.35; tr = p > 0.3 ? 1 : p / 0.3;
    } else if (ship.state === 'landed') {
      ramp = lerp(RAMP_SHUT, RAMP_OPEN, (t - 0.6) / 1.6);
      tv = Math.max(0, 1 - t / 1.5) * 0.7;
    } else {                                                             // (launch)
      const q = Math.min(1, t / DROPSHIP.launch);
      ramp = lerp(RAMP_OPEN, RAMP_SHUT, t / 1.0);
      up = q < 0.2 ? 0 : 4 * (q - 0.2) + 130 * Math.pow((q - 0.2) / 0.8, 3); off = 200 * Math.pow(q, 3);
      pitch = 0.18 * q; tv = 1; tr = q > 0.35 ? 1 : 0;
    }
    this.group.position.set(ship.x + fx * off, h0 + up, ship.z + fz * off);
    this.group.rotation.set(0, ship.yaw, 0);
    this.body.rotation.x = pitch;
    this.ramp.rotation.x = ramp;
    const flick = 0.85 + 0.15 * Math.sin(this.time * 40) * Math.sin(this.time * 23);
    for (const f of this.flamesV) { f.visible = tv > 0.02; f.scale.set(1, (1.5 + 4 * tv) * flick, 1); }
    for (const f of this.flamesR) { f.visible = tr > 0.02; f.scale.set(0.85, 0.85, (1.5 + 5 * tr) * flick); }
    // Dust blown up from the ground while it hovers low.
    if (this.effects && tv > 0.4 && up < 14 && (this.dustT -= dt) <= 0) {
      this.dustT = 0.12;
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * (DROPSHIP.pad + 2), x = ship.x + Math.cos(a) * r, z = ship.z + Math.sin(a) * r;
      this.effects.dust(x, this.heightAt(x, z), z, 2.5 + Math.random() * 2);
    }
    // The landing zone.
    this.ring.position.set(ship.x, h0 + 0.3, ship.z);
    if (ship.state === 'inbound') { this.ringMat.color.setHex(0xffd23a); this.ringMat.opacity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(this.time * 5)); }
    else { this.ringMat.color.setHex(0x6dff8a); this.ringMat.opacity = 0.45; }
  }
}
