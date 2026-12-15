// Gameplay markers drawn in the world: player HQ (blue), enemy HQ (red), capture points (yellow flags).
// In a match the game drives them: a destroyed HQ is a blackened ruin, and capture flags and rings take the colour of
// the side that controls them (setHQ / setCapture).
import * as THREE from 'three';
import { MODELS, modelGeometries } from '../units/modelview.js';
import { buildHQ } from './hqview.js';
import { buildInsectHQ } from './insecthqview.js';

const HQ_TEAM = [0x3d7be0, 0xd0453a];

const CAP_NEUTRAL = new THREE.Color(0xffd23a), CAP_TEAM = [new THREE.Color(0x3d8bff), new THREE.Color(0xe0453a)];

export class MarkerView {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'markers';
    scene.add(this.group);
    this.items = [];
    this.time = 0;
    // The HQ: David's model (assets/hq.gltf, MODELS.hq): the main building in the team colour on a big pad that
    // spreads out in front of it, with a mast, tanks, a crate and landing lights. It faces the middle of the map.
    // Until the model has loaded the HQ group is empty; load() fills every HQ in.
    // An Insectoid side's HQ is their hive instead (v118, assets/insectoid-hq.gltf, MODELS.ihq; setFactions).
    this.hqParts = null; this.ihqParts = null;
    this.hq = (color, insect = false) => {
      const g = new THREE.Group();
      g.userData = { color, insect, mats: [], colors: [], parts: {} };
      if (insect ? this.ihqParts : this.hqParts) this._fillHQ(g);
      return g;
    };
    const poleGeo = new THREE.CylinderGeometry(0.15, 0.15, 6, 6).translate(0, 3, 0);
    const flagGeo = new THREE.PlaneGeometry(2.2, 1.3).translate(1.1, 5.2, 0);
    const ringGeo = new THREE.RingGeometry(7.6, 8, 48).rotateX(-Math.PI / 2);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0xdddddd });
    this.cap = () => {
      const g = new THREE.Group();
      // Own materials per point, so each can show who controls it.
      const flagMat = new THREE.MeshLambertMaterial({ color: 0xffd23a, side: THREE.DoubleSide });
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false });  // drawn over bumpy ground
      const pole = new THREE.Mesh(poleGeo, poleMat), flag = new THREE.Mesh(flagGeo, flagMat), ring = new THREE.Mesh(ringGeo, ringMat);
      pole.castShadow = flag.castShadow = true;
      ring.position.y = 0.25;
      ring.renderOrder = 10;
      g.add(pole, flag, ring);
      g.userData.flag = flag;
      g.userData.mats = [flagMat, ringMat];
      return g;
    };
    // (v115) The flag on your PFL HQ's roof (only its owner sees it): a pole and a flag in your colour, waving.
    {
      const g = this.hqFlag = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 6).translate(0, 1.6, 0), poleMat);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1, 6, 1).translate(0.8, 2.65, 0), new THREE.MeshLambertMaterial({ color: 0x3a8cff, side: THREE.DoubleSide }));
      pole.castShadow = cloth.castShadow = true;
      g.add(pole, cloth);
      g.userData.cloth = cloth;
      g.userData.base = cloth.geometry.attributes.position.array.slice();
      g.visible = false;
      this.group.add(g);
    }
  }
  // Show or hide a side's HQ model (a PFL side has none: its HQ is a building, v115).
  showHQ(team, on) {
    const it = this.items.find(i => i.kind === (team === 0 ? 'playerHQ' : 'enemyHQ'));
    if (it) it.obj.visible = on;
  }
  // The flag on your PFL HQ: on a building's roof at (x, y, z), or null to hide it.
  setFlag(p) {
    const g = this.hqFlag;
    g.visible = !!p;
    if (p) g.position.set(p.x, p.y, p.z);
  }

  // Load the HQ model (once); HQs already on the map get their parts.
  async load(base = '') {
    if (this.hqParts) return;
    const parts = async spec => {
      const { geos } = await modelGeometries(spec, base);
      return Object.entries(spec.parts).map(([key, [, , color]]) => {
        const geo = geos[key].toNonIndexed();
        geo.computeVertexNormals();
        return { key, geo, color };
      });
    };
    const [hq, ihq] = await Promise.all([parts(MODELS.hq), parts(MODELS.ihq).catch(e => { console.warn('The Insectoid HQ model did not load:', e.message); return null; })]);
    this.hqParts = hq; this.ihqParts = ihq;
    for (const it of this.items) if (it.kind !== 'capture') this._fillHQ(it.obj);
  }
  // Each side's faction (a match's [yours, the enemy's]): an Insectoid side gets the hive (v118). The editor and
  // the sandbox never call it: both HQs are the usual one there.
  setFactions(factions) {
    for (const it of this.items) {
      if (it.kind === 'capture') continue;
      const team = it.kind === 'playerHQ' ? 0 : 1, insect = factions?.[team] === 'insectoid';
      if (!!it.obj.userData.insect === insect) continue;
      const obj = this.hq(HQ_TEAM[team], insect);
      obj.visible = it.obj.visible;
      obj.position.copy(it.obj.position); obj.rotation.copy(it.obj.rotation);
      this.group.remove(it.obj); this.group.add(obj);
      it.obj = obj;
    }
  }
  _fillHQ(g) {
    const u = g.userData;
    const parts = u.insect ? this.ihqParts : this.hqParts;
    if (u.filled || !parts) return;
    u.filled = true;
    // Painted as a sci-fi command post (world/hqview.js), or a living hive (world/insecthqview.js).
    u.hq = (u.insect ? buildInsectHQ : buildHQ)(g, parts, u.color);
    u.parts = u.hq.meshes;
    if (u.dead) { u.dead = false; this._ruin(u, true); }
  }
  _ruin(u, dead) {
    u.dead = dead;
    u.hq.setRuined(dead);
    const main = u.parts.main, mast = u.parts.mast;
    if (main) { main.scale.y = dead ? 0.55 : 1; main.rotation.z = dead ? 0.06 : 0; }
    if (mast) mast.visible = !dead;
  }

  // markers = { playerHQ, enemyHQ, capturePoints }
  set(markers) {
    for (const it of this.items) this.group.remove(it.obj);
    this.items = [];
    if (!markers) return;
    if (markers.playerHQ) this._add(this.hq(HQ_TEAM[0]), markers.playerHQ, 'playerHQ');
    if (markers.enemyHQ) this._add(this.hq(HQ_TEAM[1]), markers.enemyHQ, 'enemyHQ');
    (markers.capturePoints || []).forEach((p, i) => this._add(this.cap(), p, 'capture', i));
  }

  // Move a marker (the editor's Select tool dragging it): 'playerHQ' / 'enemyHQ', or 'capture' with its index.
  move(kind, index, x, z) {
    const it = this.items.find(i => i.kind === kind && (kind !== 'capture' || i.index === index));
    if (!it) return;
    it.p = { x, z };
    it.obj.position.x = x; it.obj.position.z = z;
    if (kind !== 'capture') it.obj.rotation.y = Math.hypot(x, z) > 1 ? Math.atan2(-x, -z) : (kind === 'playerHQ' ? Math.PI : 0);
  }

  _add(obj, p, kind, index) {
    obj.position.set(p.x, 0, p.z);
    // An HQ faces the middle of the map (as units.addStructure has it).
    if (kind !== 'capture') obj.rotation.y = Math.hypot(p.x, p.z) > 1 ? Math.atan2(-p.x, -p.z) : (kind === 'playerHQ' ? Math.PI : 0);
    this.group.add(obj);
    this.items.push({ obj, p, kind, index });
  }

  // HQ state from the match: alive or not (a dead HQ is a dark, slumped ruin). (yaw: unused, the HQ has no turret.)
  setHQ(team, yaw, alive) {
    const it = this.items.find(i => i.kind === (team === 0 ? 'playerHQ' : 'enemyHQ'));
    if (!it) return;
    const u = it.obj.userData;
    if (!!u.dead === !alive) return;
    if (u.filled) this._ruin(u, !alive); else u.dead = !alive;
  }

  // Capture point colour: control -1 (enemy, red) .. 0 (neutral, yellow) .. +1 (player, blue).
  setCapture(index, control) {
    const it = this.items.find(i => i.kind === 'capture' && i.index === index);
    if (!it) return;
    const c = CAP_NEUTRAL.clone().lerp(control >= 0 ? CAP_TEAM[0] : CAP_TEAM[1], Math.min(1, Math.abs(control)));
    for (const m of it.obj.userData.mats) m.color.copy(c);
  }

  // Keep markers on the (changing) ground; wave the flags.
  update(heightAt, dt = 0) {
    this.time += dt;
    for (const it of this.items) {
      it.obj.position.y = heightAt(it.p.x, it.p.z);
      it.obj.userData.hq?.tick(this.time);
      if (it.obj.userData.flag) it.obj.userData.flag.rotation.y = Math.sin(this.time * 2 + (it.index || 0)) * 0.25;
    }
    // The PFL HQ's flag ripples (each column of the cloth swings a little more toward its free edge).
    const F = this.hqFlag;
    if (F.visible) {
      const pos = F.userData.cloth.geometry.attributes.position, a = pos.array, b = F.userData.base;
      for (let i = 0; i < a.length; i += 3) { const x = b[i]; a[i + 2] = Math.sin(this.time * 5 - x * 3) * 0.18 * x; }
      pos.needsUpdate = true;
      F.rotation.y = Math.sin(this.time * 0.7) * 0.4;
    }
  }
}
