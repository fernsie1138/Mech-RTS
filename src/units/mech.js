// Mech models (from the prototype) drawn with instancing: every box part of every mech is one instance of a
// single box mesh, so 80 walking mechs cost one draw call (plus shadows). Each frame the parts are posed from
// the unit's state: walk cycle (hips and knees), body bob, independent torso yaw, hit flash. Wrecks are drawn
// the same way, dark, tilted and sinking. Also: selection rings, health bars and projectile tracers.
import * as THREE from 'three';
import { BEAM_TIME } from '../combat/projectiles.js';
import { usable } from './weapons.js';
import { TORSO_Y, STRUCTURE_TYPES } from './units.js';
import { MediumMechView } from './mediummech.js';
import { ModelView, MODELS } from './modelview.js';
import { ArtilleryView, BRIDGE_TANK, INSECT_BOMBER } from './artilleryview.js';
import { InfantryView } from './infantryview.js';
import { MECH_HEIGHT } from './units.js';
import { weaponMarks } from './variants.js';
import { zigCorners } from '../world/construction.js';
import { COMBAT, UNIT_TYPES, BUILD, WEAPONS, BUILDING_KINDS, SITE_KINDS } from '../config.js';

const TEAM = [0x3d8fe0, 0xd9442e];
const ROLE = { metal: 0x8a949c, dark: 0x2e3338, glass: 0x9fe8ff, hazard: 0xe8b02a };
const SITE = { plan: 0xe8b02a, ok: 0x7cff9a, bad: 0xff5040 };
// A placement ghost's look (v124): lit a little, see-through, drawn over the ground without hiding what's behind.
function ghostMaterial(color) {
  return new THREE.MeshLambertMaterial({ color, emissive: new THREE.Color(color).multiplyScalar(0.35), transparent: true, opacity: 0.45, depthWrite: false });
}

// Part lists: [group, role, w, h, d, x, y, z]. Groups: body, hip0/1 (left/right), knee0/1, torso.
function legs() {
  const p = [['body', 'dark', 1.3, 0.45, 0.8, 0, 2.2, 0]];
  for (const i of [0, 1]) {
    p.push([`hip${i}`, 'metal', 0.45, 1.15, 0.55, 0, -0.55, 0]);
    p.push([`knee${i}`, 'team', 0.5, 0.35, 0.6, 0, 0, 0.05]);
    p.push([`knee${i}`, 'metal', 0.4, 1.1, 0.5, 0, -0.5, -0.05]);
    p.push([`knee${i}`, 'dark', 0.62, 0.2, 1.05, 0, -1.02, 0.12]);
  }
  return p;
}
const PARTS = {
  scout: [...legs(),
    ['torso', 'team', 1.6, 0.9, 1.3, 0, 0.45, 0], ['torso', 'glass', 0.9, 0.32, 0.1, 0, 0.55, 0.66],
    ['torso', 'dark', 0.3, 0.35, 0.8, -0.98, 0.35, 0.1], ['torso', 'metal', 0.16, 0.16, 1.2, -0.98, 0.35, 0.9],
    ['torso', 'dark', 0.3, 0.35, 0.8, 0.98, 0.35, 0.1], ['torso', 'metal', 0.16, 0.16, 1.2, 0.98, 0.35, 0.9],
    ['torso', 'dark', 0.08, 0.9, 0.08, -0.5, 1.2, -0.4]],
  assault: [...legs(),
    ['torso', 'team', 2.0, 1.2, 1.6, 0, 0.6, 0], ['torso', 'glass', 1.0, 0.36, 0.1, 0, 0.8, 0.81], ['torso', 'dark', 2.3, 0.25, 1.2, 0, 1.25, -0.1],
    ['torso', 'team', 0.6, 0.8, 1.2, -1.32, 0.5, 0.1], ['torso', 'dark', 0.28, 0.28, 1.8, -1.32, 0.45, 1.3],
    ['torso', 'team', 0.6, 0.8, 1.2, 1.32, 0.5, 0.1], ['torso', 'dark', 0.28, 0.28, 1.8, 1.32, 0.45, 1.3]],
  titan: [...legs(),
    ['torso', 'team', 2.4, 1.4, 1.9, 0, 0.7, 0], ['torso', 'glass', 1.2, 0.4, 0.1, 0, 0.95, 0.96], ['torso', 'dark', 2.6, 0.3, 1.6, 0, 1.5, -0.1],
    ['torso', 'team', 0.8, 1.0, 1.4, 1.6, 0.6, 0.1], ['torso', 'dark', 0.5, 0.5, 2.8, 1.6, 0.55, 1.7], ['torso', 'dark', 0.7, 0.7, 0.4, 1.6, 0.55, 0.6],
    ['torso', 'team', 1.1, 0.9, 1.4, -1.5, 1.7, -0.1], ['torso', 'dark', 0.9, 0.7, 0.1, -1.5, 1.7, 0.62]],
  // Engineer: a squat cab with a work arm and shovel on the right, a toolbox and beacon on the back.
  builder: [...legs(),
    ['torso', 'team', 1.5, 0.95, 1.4, 0, 0.45, 0], ['torso', 'glass', 0.9, 0.3, 0.1, -0.15, 0.6, 0.71],
    ['torso', 'hazard', 1.55, 0.18, 1.45, 0, 1.0, 0], ['torso', 'dark', 0.9, 0.55, 0.6, 0, 0.6, -0.9],
    ['torso', 'hazard', 0.22, 0.22, 0.22, -0.45, 1.25, -0.4],
    ['torso', 'hazard', 0.28, 0.28, 1.5, 0.95, 0.5, 0.6], ['torso', 'metal', 0.22, 0.6, 0.22, 0.95, 0.25, 1.35],
    ['torso', 'dark', 0.7, 0.14, 0.55, 0.95, -0.05, 1.55]],
  // Auto turret: base and pillar (root), turning head with twin guns (torso, at TORSO_Y).
  turret: [
    ['root', 'dark', 2.6, 0.5, 2.6, 0, 0.25, 0], ['root', 'metal', 1.3, 1.8, 1.3, 0, 1.4, 0], ['root', 'hazard', 1.4, 0.15, 1.4, 0, 2.3, 0],
    ['torso', 'team', 1.7, 0.95, 1.7, 0, 0.45, 0], ['torso', 'glass', 0.7, 0.2, 0.1, 0, 0.75, 0.86],
    ['torso', 'dark', 0.2, 0.2, 1.7, -0.3, 0.55, 1.1], ['torso', 'dark', 0.2, 0.2, 1.7, 0.3, 0.55, 1.1]],
};
const scaleOf = type => (UNIT_TYPES[type] || STRUCTURE_TYPES[type]).scale;
const MAX_PARTS = 4000, MAX_UNITS = 200, MAX_TRACERS = 300;
const ICONS = ['D', 'C', 'H', 'R1', 'R2', 'R3'];      // status icons, then rank chevrons
const RANGE_COLORS = [0xffffff, 0x6fc4ff, 0x7cff9a, 0xff9a4a];   // range circles: a colour per different range
const RANGE_RING = 0.4;                                          // range circles: line width (world units)
// Tracer look per projectile kind: [width, least length, colour, length fixed (not stretched with speed)].
const TRACER = {
  rifle: [0.055, 1.1, 0xfff4c8], mg: [0.1, 1.6, 0xfff08a], autocannon: [0.17, 1.6, 0xffd060], cannon: [0.25, 1.1, 0xffa040],
  missile: [0.22, 0.9, 0xffe0a0, true], shell: [0.55, 0.8, 0xff7a2a, true],
  rail: [0.2, 3.2, 0x6fc4ff], atm: [0.24, 0.9, 0xffe0a0, true], mortar: [0.28, 0.45, 0x3a3a36, true], flame: [0.7, 1.4, 0xff7a20, true],
  flamearc: [0.75, 1.3, 0xffb040, true],     // (v119) the Bomber's Fire Arc: a hot head (the stream itself: effects.flameArc)
};

export class MechView {
  // heightAt: ground height (for construction sites). construction / preview are set by the game.
  // opts.military: the Testing Area's look (v77): the Assault Mech in military paint (units/milpaint.js).
  constructor(scene, heightAt = () => 0, opts = {}) {
    this.heightAt = heightAt;
    this._up = new THREE.Vector3();
    this.construction = null;
    this.preview = null;
    // Fog of war: which enemy mechs/structures to draw, and whether a spot is in view (wrecks, tracers).
    this.shown = () => true;
    this.blipped = () => false;                          // (the game: an enemy known only by a sensor blip, v74)
    this.inView = () => true;
    this.group = new THREE.Group();
    this.military = !!opts.military;
    this.medium = new MediumMechView(this.group, 200, opts);     // Medium Mechs use David's model (loaded by the game: loadModels)
    // Light, Heavy and Assault Mechs and turrets too (until their models are loaded they are drawn from boxes).
    this.artillery = new ArtilleryView(this.group, 60, opts);    // the Artillery (Travel / Deployed)
    this.bridger = new ArtilleryView(this.group, 40, opts, BRIDGE_TANK);   // the Bridging Tank (Travel / bridge laid, v111)
    this.ibomber = new ArtilleryView(this.group, 40, {}, INSECT_BOMBER);   // the Insectoid Bomber (Travel / Deployed, v119)
    this.infantry = new InfantryView(this.group, MECH_HEIGHT * UNIT_TYPES.infantry.scale, heightAt);   // Infantry soldiers
    const mo = { military: opts.military };
    this.models = { scout: new ModelView(this.group, MODELS.light, 200, mo), assault: new ModelView(this.group, MODELS.heavy, 200, mo), titan: new ModelView(this.group, MODELS.assault, 200, mo), turret: new ModelView(this.group, MODELS.turret, 120, mo),
      mechlab: new ModelView(this.group, MODELS.mechlab, 24), barracks: new ModelView(this.group, MODELS.barracks, 24), fob: new ModelView(this.group, MODELS.fob, 24),
      reslab: new ModelView(this.group, MODELS.reslab, 24), builder: new ModelView(this.group, MODELS.engineer, 200, mo),
      // The Insectoids (v109).
      idrone: new ModelView(this.group, MODELS.idrone, 200), ibuller: new ModelView(this.group, MODELS.ibuller, 120), iassault: new ModelView(this.group, MODELS.iassault, 80),
      ibuilder: new ModelView(this.group, MODELS.iengineer, 60),     // (an Insectoid side's Engineer, v112: viewOf)
      iacademy: new ModelView(this.group, MODELS.iacademy, 24),     // (an Insectoid side's Mech Lab: their Science Academy, v119)
      // The Galactic Executive's tracked vehicles (v120).
      gtank: new ModelView(this.group, MODELS.gtank, 120, mo), gfortress: new ModelView(this.group, MODELS.gfortress, 80, mo), gmortar: new ModelView(this.group, MODELS.gmortar, 120, mo),
      // The PFL's Technical (v140).
      technical: new ModelView(this.group, MODELS.technical, 120, mo) };
    this.factionOf = () => 'human';                      // (the game: each side's faction, match.factions)
    this.group.name = 'mechs';
    scene.add(this.group);
    this.parts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), MAX_PARTS);
    this.parts.castShadow = this.parts.receiveShadow = true;
    this.parts.frustumCulled = false;
    this.parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.parts);
    this.rings = new THREE.InstancedMesh(new THREE.RingGeometry(1.05, 1.3, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x7cff9a, transparent: true, opacity: 0.9, depthTest: false }), MAX_UNITS);
    this.rings.renderOrder = 15;
    const bar = new THREE.PlaneGeometry(1, 1);
    // Health bars: bright, unlit colours on an opaque black backing; never darkened by the fog.
    this.barBg = new THREE.InstancedMesh(bar, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.88, depthTest: false, toneMapped: false }), MAX_UNITS);
    // (Transparent, so they are drawn in the same pass as smoke and explosions, and after them: on top.)
    this.barFg = new THREE.InstancedMesh(bar.clone(), new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, toneMapped: false, transparent: true, opacity: 1 }), MAX_UNITS);
    this.barBg.material.userData.fogPatched = this.barFg.material.userData.fogPatched = true;
    this.barBg.renderOrder = 100; this.barFg.renderOrder = 101;
    this.tracers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), MAX_TRACERS);
    // Range circles (the Ranges button: showRanges): a thin ring on the ground per weapon range round each of your
    // units (the selected ones, or all of them when none is), and a faint red one for a minimum range.
    this.showRanges = false;
    // Sensor blips (v74): enemies a friendly Sensor Unit has found but nobody sees, a pulsing red ring and dot on the
    // ground where they are (not their type, not a target).
    this.blips = new THREE.InstancedMesh(mergeFlat(new THREE.RingGeometry(0.72, 1, 28, 1), new THREE.CircleGeometry(0.26, 14)).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), MAX_UNITS);
    this.blips.material.userData.fogPatched = true;
    this.blips.renderOrder = 101; this.blips.frustumCulled = false; this.blips.count = 0;
    this.blipCount = 0;
    this.rangeRings = new THREE.InstancedMesh(new THREE.RingGeometry(1, 2, 96, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), MAX_UNITS * 4);
    this.rangeRings.material.userData.fogPatched = true;
    // The ring runs from radius 1 (inside) to 2 (outside) in the geometry; drawn, its inside is at the range (the
    // instance's scale) and it is always RANGE_RING world units wide, however big.
    this.rangeRings.material.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float R = length(instanceMatrix[0].xyz), t = length(position.xz) - 1.0;
        transformed.xz = normalize(position.xz) * (1.0 + t * ${RANGE_RING.toFixed(2)} / max(R, 0.01));`);
    };
    this.rangeRings.renderOrder = 14;
    this.rangeRings.setColorAt(0, new THREE.Color());
    for (const m of [this.rings, this.barBg, this.barFg, this.tracers, this.rangeRings, this.blips]) { m.frustumCulled = false; m.count = 0; this.group.add(m); }
    // Status icons over the health bar: D (Defend), C (in cover), H (high ground). Each a white letter on a dark
    // tile, tinted per unit: green (good) or yellow (moderate).
    // Rank: R1-R3, one to three chevrons (like army stripes) in gold, left of the health bar.
    this.icons = {};
    this._bar = bar;
    this.iconKeys = [...ICONS];
    for (const L of ICONS) this._makeIcon(L);
    this._ic = Object.fromEntries(ICONS.map(L => [L, 0]));
    this._m = new THREE.Matrix4(); this._g = {}; this._t = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._e = new THREE.Euler(); this._c = new THREE.Color(); this._y = new THREE.Vector3(0, 1, 0); this._x = new THREE.Vector3(1, 0, 0);
    for (const k of ['root', 'body', 'hip0', 'hip1', 'knee0', 'knee1', 'torso']) this._g[k] = new THREE.Matrix4();
  }

  // Pose one mech (or wreck) and write its parts from instance index n. Returns the next free index.
  // An icon tile: D / C / H (status), R1-R3 (rank chevrons), V + a letter (a variant), W + a weapon's icon (a squad's
  // special weapon) or AMB (Ambush); the last three are made when first needed.
  _makeIcon(L) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const k = cv.getContext('2d');
    k.fillStyle = 'rgba(0,0,0,0.82)'; k.beginPath(); if (k.roundRect) k.roundRect(4, 4, 56, 56, 12); else k.rect(4, 4, 56, 56); k.fill();   // (roundRect: Safari 16+)
    if (L[0] === 'R') {
      const n = +L[1];
      k.strokeStyle = '#fff'; k.lineWidth = 7; k.lineJoin = 'miter'; k.lineCap = 'butt';
      for (let c = 0; c < n; c++) {                       // chevrons pointing up, stacked from the top down
        const y = 32 - (n - 1) * 6.5 + c * 13;
        k.beginPath(); k.moveTo(14, y + 8); k.lineTo(32, y - 6); k.lineTo(50, y + 8); k.stroke();
      }
    } else if (L[0] === 'W') {               // a squad's special weapon: orange letters (AT smaller, to fit)
      const t = L.slice(1);
      k.fillStyle = '#ff9a4a'; k.font = `bold ${t.length > 2 ? 21 : t.length > 1 ? 30 : 42}px sans-serif`;
      const tw = k.measureText(t).width; if (tw > 54) k.font = `bold ${Math.floor(21 * 54 / tw)}px sans-serif`;   // (long marks such as 2×120 shrunk to fit)
      k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(t, 32, 35);
    } else if (L === 'AMB') { k.strokeStyle = '#7cff9a'; k.lineWidth = 4; k.strokeRect(8, 8, 48, 48); k.fillStyle = '#7cff9a'; k.font = 'bold 40px sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('A', 32, 35); }
    else { k.fillStyle = L[0] === 'V' ? '#ffd25a' : '#fff'; k.font = 'bold 44px sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(L[0] === 'V' ? L.slice(1) : L, 32, 35); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.InstancedMesh(this._bar.clone(), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }), MAX_UNITS);
    m.material.userData.fogPatched = true;
    m.renderOrder = 102; m.frustumCulled = false; m.count = 0;
    m.setColorAt(0, new THREE.Color());
    this.group.add(m);
    this.icons[L] = m;
    return m;
  }

  // Range circles: each different range of a unit's weapons (the ones it can fire: a squad's crewed weapons), in its
  // own colour, and minimum ranges in red.
  _ranges(units, selected) {
    const M = this.rangeRings;
    let n = 0;
    if (this.showRanges) {
      const mine = units.list.filter(u => u.alive && u.team === 0 && u.weapons?.length && this.shown(u));
      const sel = mine.filter(u => selected.has(u)), list = sel.length ? sel : mine;
      for (const u of list) {
        const ws = usable(u).filter(wi => !wi.w.equip), seen = new Set();
        let c = 0;
        for (const wi of [...ws].sort((a, b) => b.w.range - a.w.range)) {
          for (const [r, min] of [[wi.w.range, false], [wi.w.minRange || 0, true]]) {
            if (r <= 0 || seen.has(r + (min ? 'm' : '')) || n >= MAX_UNITS * 4) continue;
            seen.add(r + (min ? 'm' : ''));
            this._m.compose(this._p.set(u.x, u.y + 0.35, u.z), this._q.identity(), this._s.set(r, 1, r));
            M.setMatrixAt(n, this._m);
            M.setColorAt(n, this._c.setHex(min ? 0xff4a3a : RANGE_COLORS[c % RANGE_COLORS.length]));
            n++;
          }
          if (!seen.has('c' + wi.w.range)) { seen.add('c' + wi.w.range); c++; }
        }
      }
    }
    M.count = n;
    M.instanceMatrix.needsUpdate = true;
    if (M.instanceColor) M.instanceColor.needsUpdate = true;
  }

  _pose(n, type, team, s) {
    if (!PARTS[type]) return n;                          // (a model still loading with no box stand-in: the Insectoids)
    const g = this._g, sc = scaleOf(type);
    // Root: position, legs yaw (+ wreck tilt), scale.
    this._e.set(s.tiltX || 0, s.yaw, s.tiltZ || 0, 'YXZ');
    g.root.compose(this._p.set(s.x, s.y - (s.sink || 0), s.z), this._q.setFromEuler(this._e), this._s.setScalar(sc));
    // Defend: crouched low, knees bent (s.crouch 0..1).
    const cr = s.crouch || 0;
    g.body.multiplyMatrices(g.root, this._t.makeTranslation(0, -Math.abs(Math.cos(s.phase)) * 0.12 * s.amp - 0.75 * cr, 0));
    for (const i of [0, 1]) {
      const ph = s.phase + i * Math.PI, side = i ? 1 : -1;
      g[`hip${i}`].multiplyMatrices(g.body, this._t.makeTranslation(side * (0.62 + 0.12 * cr), 2.2, 0)).multiply(this._t.makeRotationX(-Math.sin(ph) * 0.55 * s.amp - 0.85 * cr));
      g[`knee${i}`].multiplyMatrices(g[`hip${i}`], this._t.makeTranslation(0, -1.1, 0.05)).multiply(this._t.makeRotationX((0.15 + 0.75 * Math.max(0, Math.cos(ph))) * s.amp + 1.6 * cr));
    }
    g.torso.multiplyMatrices(g.body, this._t.makeTranslation(0, TORSO_Y, 0)).multiply(this._t.makeRotationY(s.torsoYaw));
    const flash = s.flash || 0;
    for (const [grp, role, w, h, d, x, y, z] of PARTS[type]) {
      if (n >= MAX_PARTS) break;
      this._m.multiplyMatrices(g[grp], this._t.makeTranslation(x, y, z)).multiply(this._t.makeScale(w, h, d));
      this.parts.setMatrixAt(n, this._m);
      // (The Engineer in military paint, the Testing Area: khaki, its hazard-yellow top and arm in the team colour.)
      const mil = this.military && type === 'builder';
      const base = mil ? (role === 'team' ? 0x5d5841 : role === 'hazard' ? TEAM[team] : role === 'metal' ? 0x5a5d5a : ROLE[role]) : role === 'team' ? TEAM[team] : ROLE[role];
      this._c.setHex(base);
      if (s.wreck) this._c.multiplyScalar(0.25).offsetHSL(0, -0.3, 0);
      if (flash > 0) this._c.lerp(new THREE.Color(1, 0.95, 0.8), Math.min(1, flash * 6));
      this.parts.setColorAt(n, this._c);
      n++;
    }
    return n;
  }

  // Load the models that aren't boxes (the Medium Mech). Until then those mechs aren't drawn.
  loadModels(base = '') {
    return Promise.all([this.medium.load(`${base}assets/medium-mech.gltf`), this.artillery.load(base), this.bridger.load(base), this.ibomber.load(base), this.infantry.load(`${base}assets/infantry.gltf`), ...Object.values(this.models).map(m => m.load(base))]);
  }
  // The model view drawing a type, if its model is loaded.
  // A vehicle's seated crew (v140, UNIT_TYPES[..].crew: [x, y, z] seats in the unit's frame, world units at scale 1;
  // crewSize: how big they are drawn against the Infantry).
  _crew(u) {
    const c = Math.cos(u.yaw), sn = Math.sin(u.yaw), k = u.t.scale / UNIT_TYPES[u.type].scale, y = u.y - 0.08 * (u.crouch || 0);
    for (const [x, h, z] of u.t.crew) this.infantry.seated(u.team, u.x + (x * c + z * sn) * k, y + h * k, u.z + (-x * sn + z * c) * k, u.yaw, u.hitT, u.t.crewSize || 1);
  }
  _model(type) { const m = this.models[type]; return m && m.ready ? m : null; }

  // (v124) Placing a building or turret: a see-through green copy of its model where it would go (red where it
  // can't), in place of the marked-out square. One Group of plain meshes per model, sharing its parts' geometry.
  _ghost(kind) {
    const key = this.viewOf(kind, 0), mv = this._model(key);
    if (!mv) return null;
    if (this.ghosts?.[key]) return this.ghosts[key];
    this.ghosts ||= {};
    this.ghostMat ||= { ok: ghostMaterial(SITE.ok), bad: ghostMaterial(SITE.bad) };
    const g = new THREE.Group();
    for (const m of Object.values(mv.meshes)) { const gm = new THREE.Mesh(m.geometry, this.ghostMat.ok); gm.renderOrder = 5; g.add(gm); }
    g.visible = false;
    this.group.add(g);
    return (this.ghosts[key] = g);
  }
  _ghosts(preview) {
    for (const g of Object.values(this.ghosts || {})) g.visible = false;
    for (const p of preview || []) {
      if (!SITE_KINDS.includes(p.kind)) continue;
      const g = this._ghost(p.kind);
      if (!g || g.visible) continue;
      g.visible = true;
      g.position.set(p.x, this.heightAt(p.x, p.z) + (p.pad ? p.lift ?? 0 : 0), p.z);
      g.rotation.set(0, p.kind === 'turret' ? Math.PI : p.rot ?? 0, 0);
      const mat = this.ghostMat[p.ok ? 'ok' : 'bad'];
      for (const m of g.children) m.material = mat;
    }
  }
  // Is a placement ghost showing for this kind? (Then _sites draws no square for it.)
  ghostFor(kind) { return SITE_KINDS.includes(kind) && !!this._model(this.viewOf(kind, 0)); }
  // The model key a unit (or wreck) of this type and side is drawn with: an Insectoid side's Engineers have their own.
  // (v119: their Mech Lab is drawn as their Science Academy)
  viewOf(type, team) {
    if (this.factionOf(team) !== 'insectoid') return type;
    return type === 'builder' ? 'ibuilder' : type === 'mechlab' ? 'iacademy' : type;
  }

  update(units, selected, camera) {
    let n = 0;
    this.medium.begin();
    this.artillery.begin();
    this.bridger.begin();
    this.ibomber.begin();
    this.infantry.begin();
    for (const m of Object.values(this.models)) m.begin();
    for (const u of units.list) {
      if (!this.shown(u)) continue;
      if (u.t.infantry) { this.infantry.squad(u, units.time); continue; }
      if (u.type === 'medium') { this.medium.pose(u.team, { x: u.x, y: u.y, z: u.z, yaw: u.yaw, torsoYaw: u.torsoYaw, phase: u.phase, amp: u.amp, flash: u.hitT, crouch: u.crouch, weapons: u.weapons }); continue; }
      if (u.type === 'artillery' || u.type === 'bridger' || u.type === 'ibomber') { this[u.type].pose(u.team, { x: u.x, y: u.y, z: u.z, yaw: u.yaw, torsoYaw: u.torsoYaw, deploy: u.deploy, phase: u.phase, amp: u.amp, flash: u.hitT }); continue; }
      const mv = this._model(this.viewOf(u.type, u.team));
      // (strike: an Insectoid's leg lunge, counting down from its last melee strike)
      if (mv) { mv.pose(u.team, { x: u.x, y: u.y, z: u.z, yaw: u.yaw, torsoYaw: u.torsoYaw, phase: u.phase, amp: u.amp, flash: u.hitT, crouch: u.crouch, weapons: u.weapons,
        strike: u.strikeT != null ? Math.max(0, 1 - (units.time - u.strikeT) / 0.35) : 0 });
        if (u.t.crew) this._crew(u);
        continue; }
      n = this._pose(n, u.type, u.team, { x: u.x, y: u.y, z: u.z, yaw: u.yaw, torsoYaw: u.torsoYaw, phase: u.phase, amp: u.amp, flash: u.hitT, crouch: u.crouch });
    }
    for (const h of units.structures || []) {
      // Turrets, Mech Labs and Barracks rise out of the ground while they are being built. (HQs: the markers.)
      if (h.isHQ || !h.alive || !this.shown(h)) continue;
      const ts = { x: h.x, y: h.y + (h.lift || 0), z: h.z, yaw: h.yaw, torsoYaw: h.torsoYaw, phase: 0, amp: 0, flash: h.hitT, sink: (1 - h.built) * h.height * (h.type === 'turret' ? 1 : 1.25) };
      const hv = this._model(h.view || this.viewOf(h.type, h.team));     // (h.view: a picture's own, ui/thumbs.js)
      if (hv) hv.pose(h.team, ts); else if (h.type === 'turret') n = this._pose(n, 'turret', h.team, ts);
    }
    n = this._sites(n, this.construction, this.preview);
    this._ghosts(this.preview);
    for (const w of units.wrecks) {
      if (!this.inView(w.x, w.z, true)) continue;
      // Wrecks topple over in the first second, then sink into the ground at the end of their time.
      const fall = Math.min(1, w.t / 0.8);
      const ws = { x: w.x, y: w.y, z: w.z, yaw: w.yaw, torsoYaw: w.torsoYaw, phase: w.phase, amp: 0.3,
        tiltX: 0.35 * fall, tiltZ: w.tilt * 1.1 * fall, wreck: true, sink: (w.sink0 || 0) + Math.max(0, w.t - COMBAT.wreckTime) * 1.5 };
      ws.weapons = w.weapons || UNIT_TYPES[w.type]?.loadout;   // (wrecks from saves before v62 had none)
      if (BUILDING_KINDS.includes(w.type)) {
        // A building doesn't topple: it slumps a little, burnt out, and stays as long as a wreck does.
        ws.tiltX = 0.04 * fall; ws.tiltZ = w.tilt * 0.05 * fall; ws.sink += 0.8 * fall; ws.amp = 0;
        this._model(this.viewOf(w.type, w.team))?.pose(w.team, ws);
        continue;
      }
      if (w.type === 'soldier') this.infantry.body(w.team, w, ws.sink);
      else if (w.type === 'medium') this.medium.pose(w.team, ws);
      else if (w.type === 'artillery' || w.type === 'ibomber') this[w.type].pose(w.team, { ...ws, deploy: w.deploy || 0, tiltX: ws.tiltX * 0.3, tiltZ: ws.tiltZ * 0.3 });
      else if (w.type === 'bridger') this.bridger.pose(w.team, { ...ws, deploy: w.deploy || 0, bed: w.bed, fallT: w.t, tiltX: ws.tiltX * (w.deploy ? 0.05 : 0.3), tiltZ: ws.tiltZ * (w.deploy ? 0.05 : 0.3) });
      // (A tracked vehicle, v120: it doesn't topple; it settles at a slight lean, its turret knocked askew.)
      else if ((UNIT_TYPES[w.type]?.tracked || UNIT_TYPES[w.type]?.wheeled) && this._model(w.type)) this._model(w.type).pose(w.team, { ...ws, amp: 0, tiltX: ws.tiltX * 0.15, tiltZ: ws.tiltZ * 0.12, torsoYaw: (w.torsoYaw || 0) + w.tilt * 0.45 * fall });
      else if (this._model(this.viewOf(w.type, w.team))) this._model(this.viewOf(w.type, w.team)).pose(w.team, ws);
      else n = this._pose(n, w.type, w.team, ws);
    }
    this.parts.count = n;
    this.medium.end();
    this.artillery.end();
    this.bridger.end();
    this.ibomber.end();
    this.infantry.end();
    for (const m of Object.values(this.models)) m.end();
    this.parts.instanceMatrix.needsUpdate = true;
    if (this.parts.instanceColor) this.parts.instanceColor.needsUpdate = true;

    // Selection rings and health bars (on every unit shown), facing the camera.
    let r = 0, b = 0;
    const ic = this._ic; for (const L of this.iconKeys) ic[L] = 0;
    const camQ = camera.quaternion;
    for (const u of units.structures ? [...units.list, ...units.structures] : units.list) {
      if (!u.alive || !this.shown(u)) continue;
      const sel = selected.has(u);
      if (sel && r < MAX_UNITS) {
        this._m.compose(this._p.set(u.x, u.y + 0.15, u.z), this._q.identity(), this._s.set(u.radius, 1, u.radius));
        this.rings.setMatrixAt(r++, this._m);
      }
      if (b < MAX_UNITS) {                                   // every unit you can see has its bar
        // A slim bar floating just above the mech on screen (lifted along the camera's up direction, so it
        // never covers the body), growing a little when the camera is further away so it stays readable.
        const k = Math.min(2, Math.max(1, camera.position.distanceTo(this._p.set(u.x, u.y + u.height, u.z)) / 60));
        const wdt = Math.max(1.2, u.radius * 1.25) * k, frac = Math.max(0, u.hp / u.maxHp);
        // Placed just outside a sphere round the whole mech (its height and its width), straight up on screen.
        const up = this._up.set(0, 1, 0).applyQuaternion(camQ);
        const R = Math.max(u.height * 0.55, u.radius * 1.5) + 0.45 * k, mid = u.y + u.height * 0.5;
        const cx = u.x + up.x * R, cy = mid + up.y * R, cz = u.z + up.z * R;
        this._m.compose(this._p.set(cx, cy, cz), camQ, this._s.set(wdt + 0.16 * k, 0.34 * k, 1));
        this.barBg.setMatrixAt(b, this._m);
        // Foreground bar shrinks from the right: shift its centre left along the camera's right vector.
        this._p.set(-(1 - frac) * wdt / 2, 0, 0).applyQuaternion(camQ).add(this._s.set(cx, cy, cz));
        this._m.compose(this._p, camQ, this._s.set(Math.max(0.001, wdt * frac), 0.2 * k, 1));
        this.barFg.setMatrixAt(b, this._m);
        this.barFg.setColorAt(b, this._c.setHex(frac > 0.6 ? 0x3dff5a : frac > 0.3 ? 0xffe62e : 0xff2e2e));
        b++;
        // (v124) A building of yours making something (a unit or research): a blue status bar under its health bar,
        // filling as the first thing in its queue is made.
        if (u.isStructure && u.team === 0 && u.prodFrac != null && b < MAX_UNITS) {
          const pf = Math.max(0, Math.min(1, u.prodFrac)), py = -0.42 * k;
          this._p.set(0, py, 0).applyQuaternion(camQ).add(this._s.set(cx, cy, cz));
          this._m.compose(this._p, camQ, this._s.set(wdt + 0.16 * k, 0.3 * k, 1));
          this.barBg.setMatrixAt(b, this._m);
          this._p.set(-(1 - pf) * wdt / 2, py, 0).applyQuaternion(camQ).add(this._s.set(cx, cy, cz));
          this._m.compose(this._p, camQ, this._s.set(Math.max(0.001, wdt * pf), 0.16 * k, 1));
          this.barFg.setMatrixAt(b, this._m);
          this.barFg.setColorAt(b, this._c.setHex(0x38bdf8));
          b++;
        }
        // Icons in a row just above the bar: D (Defend, always green), C (cover), H (high ground): green good, yellow moderate.
        const list = [];
        if (u.defend) list.push(['D', 2]);
        if (u.coverLevel) list.push(['C', u.coverLevel]);
        if (u.highLevel) list.push(['H', u.highLevel]);
        const sz = 0.95 * k;
        list.forEach(([L, lv], n) => {
          if (ic[L] >= MAX_UNITS) return;
          this._p.set((n - (list.length - 1) / 2) * sz * 1.12, 0.17 * k + sz * 0.62, 0).applyQuaternion(camQ).add(this._s.set(cx, cy, cz));
          this._m.compose(this._p, camQ, this._s.set(sz, sz, 1));
          this.icons[L].setMatrixAt(ic[L], this._m);
          this.icons[L].setColorAt(ic[L], this._c.setHex(lv >= 2 ? 0x3dff5a : 0xffe62e));
          ic[L]++;
        });
        // Rank chevrons: left of the bar.
        const RK = u.rank ? 'R' + Math.min(3, u.rank) : null;
        if (RK && ic[RK] < MAX_UNITS) {
          this._p.set(-(wdt / 2 + 0.08 * k + sz * 0.55), 0, 0).applyQuaternion(camQ).add(this._s.set(cx, cy, cz));
          this._m.compose(this._p, camQ, this._s.set(sz, sz, 1));
          this.icons[RK].setMatrixAt(ic[RK], this._m);
          this.icons[RK].setColorAt(ic[RK], this._c.setHex(0xffc83d));
          ic[RK]++;
        }
        // Right of the bar, in a row: an Infantry squad's special weapons (F flamethrower, M mortar, L / H light / heavy
        // machine gun, AT missile: WEAPONS[..].icon), or a mech variant's marks (calibres); then a green "A" in Ambush.
        const right = [];
        // A weapon carried twice shows twice (v97, weaponMarks: "HH", "2×AT").
        // A mech variant's marks (v88: its guns' calibres, PL, RG and equipment); a stock mech's equipment only (v74).
        for (const c of weaponMarks(u.weapons || [], W => u.t.infantry || u.variant || W.equip)) right.push('W' + c);
        if (u.ambush) right.push('AMB');
        right.forEach((IK, n) => {
          if (!this.icons[IK]) { this._makeIcon(IK); this.iconKeys.push(IK); ic[IK] = 0; }
          if (ic[IK] >= MAX_UNITS) return;
          this._p.set(wdt / 2 + 0.08 * k + sz * (0.55 + 1.12 * n), 0, 0).applyQuaternion(camQ).add(this._s.set(cx, cy, cz));
          this._m.compose(this._p, camQ, this._s.set(sz, sz, 1));
          this.icons[IK].setMatrixAt(ic[IK], this._m);
          this.icons[IK].setColorAt(ic[IK], this._c.setHex(0xffffff));
          ic[IK]++;
        });
      }
    }
    this.rings.count = r; this.barBg.count = this.barFg.count = b;
    this._ranges(units, selected);
    // Sensor blips.
    let nb = 0;
    const pulse = 1 + 0.18 * Math.sin((units.time || 0) * 5);
    for (const u of units.list) {
      if (!u.alive || nb >= MAX_UNITS || this.shown(u) || !this.blipped(u)) continue;
      const s = Math.max(1.4, u.radius * 1.4) * pulse;
      this._m.compose(this._p.set(u.x, u.y + 0.3, u.z), this._q.identity(), this._s.set(s, 1, s));
      this.blips.setMatrixAt(nb++, this._m);
    }
    this.blips.count = this.blipCount = nb;
    this.blips.instanceMatrix.needsUpdate = true;
    for (const L of this.iconKeys) { const m = this.icons[L]; m.count = ic[L]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    for (const m of [this.rings, this.barBg, this.barFg]) m.instanceMatrix.needsUpdate = true;
    if (this.barFg.instanceColor) this.barFg.instanceColor.needsUpdate = true;

    // Tracers: a streak from where the projectile was to where it is (TRACER: width, least length, colour).
    let t = 0;
    for (const p of units.projectiles.list) {
      if (t >= MAX_TRACERS || p.px === undefined || !this.inView(p.x, p.z)) continue;
      const dx = p.x - p.px, dy = p.y - p.py, dz = p.z - p.pz, len = Math.hypot(dx, dy, dz) || 0.01;
      const [w, l0, col, fixed] = TRACER[p.kind] || TRACER.shell;
      const l = fixed ? l0 : Math.max(len, l0);
      this._q.setFromUnitVectors(this._p.set(0, 0, 1), this._s.set(dx / len, dy / len, dz / len));
      this._m.compose(this._p.set(p.x - dx / 2, p.y - dy / 2, p.z - dz / 2), this._q, this._s.set(w, w, l));
      this.tracers.setMatrixAt(t, this._m);
      this.tracers.setColorAt(t, this._c.setHex(col));
      t++;
    }
    // Pulse Laser beams: a bright green beam from the gun to where it struck, flickering, for BEAM_TIME.
    for (const bm of units.projectiles.beams || []) {
      if (t >= MAX_TRACERS) break;
      const dx = bm.to.x - bm.from.x, dy = bm.to.y - bm.from.y, dz = bm.to.z - bm.from.z, len = Math.hypot(dx, dy, dz) || 0.01;
      const f = 0.55 + Math.random() * 0.6, w = 0.16 * f * (0.6 + bm.t / BEAM_TIME * 0.6);
      this._q.setFromUnitVectors(this._p.set(0, 0, 1), this._s.set(dx / len, dy / len, dz / len));
      this._m.compose(this._p.set(bm.from.x + dx / 2, bm.from.y + dy / 2, bm.from.z + dz / 2), this._q, this._s.set(w, w, len));
      this.tracers.setMatrixAt(t, this._m);
      this.tracers.setColorAt(t, this._c.setRGB(0.25 * f, 1.4 * f, 0.35 * f));
      t++;
    }
    this.tracers.count = t;
    this.tracers.instanceMatrix.needsUpdate = true;
    if (this.tracers.instanceColor) this.tracers.instanceColor.needsUpdate = true;
  }

  // Construction sites (yellow): a wall rising as it is built, a pad for a turret not yet started, a marked line
  // for trench still to dig. Plus the placement preview while a Engineer order is being drawn (green / red).
  _sites(n, construction, preview) {
    const box = (x, y, z, rot, w, h, d, color) => {
      if (n >= MAX_PARTS) return;
      this._m.compose(this._p.set(x, y, z), this._q.setFromAxisAngle(this._y, rot), this._s.set(w, h, d));
      this.parts.setMatrixAt(n, this._m);
      this.parts.setColorAt(n, this._c.setHex(color));
      n++;
    };
    const hf = this.heightAt;
    const draw = (j, color, planned) => {
      const y = hf(j.x, j.z);
      if (planned && this.ghostFor(j.kind)) return;                  // (v124: the green ghost instead, _ghosts)
      if (j.kind === 'turret') { if (planned || !j.structure) box(j.x, y + 0.08, j.z, 0, 3, 0.16, 3, color); return; }
      if (j.kind === 'foxhole') {
        // A ring of marker pegs where the hole goes (until it is half dug and its sandbags are down).
        if (!planned && j.progress >= 0.5) return;
        const R = BUILD.foxhole.radius + 0.3;
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * Math.PI * 2, px = j.x + Math.cos(a) * R, pz = j.z + Math.sin(a) * R;
          box(px, hf(px, pz) + 0.15, pz, -a, 0.3, 0.3, 0.9, color);
        }
        return;
      }
      if (j.kind === 'fpos' && construction) {
        // (v124) A Fighting Position: the pit marked out, the berm's line along the front a bar (until half dug).
        if (!planned && j.progress >= 0.5) return;
        const S = BUILD.fpos, { lx, lz, ex, ez } = construction.fposFrame(j);
        const at = (a, f) => [j.x + lx * a + ex * f, j.z + lz * a + ez * f];
        const edge = (a0, f0, a1, f1, w, c) => { const [x0, z0] = at(a0, f0), [x1, z1] = at(a1, f1), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; box(mx, hf(mx, mz) + 0.12, mz, Math.atan2(-(z1 - z0), x1 - x0), Math.hypot(x1 - x0, z1 - z0) + w, 0.24, w, c); };
        edge(-S.hw, -S.hd, S.hw, -S.hd, 0.3, color); edge(-S.hw, -S.hd, -S.hw, S.hd, 0.3, color); edge(S.hw, -S.hd, S.hw, S.hd, 0.3, color);
        edge(-S.hw, S.hd + S.bermW / 2, S.hw, S.hd + S.bermW / 2, 0.9, planned ? color : ROLE.hazard);
        return;
      }
      if (j.kind === 'bunker') {
        // (v141) A bunker: its square marked out, then a block of concrete rising as it is built.
        const r = BUILD.bunker.hw, c = Math.cos(j.rot), s = Math.sin(j.rot);
        if (!planned && j.progress > 0) { const h = Math.max(0.15, 1.9 * j.progress); box(j.x, y + h / 2, j.z, j.rot, 2 * r - 0.4, h, 2 * r - 0.4, ROLE.dark); }
        for (const [ox, oz, w, d] of [[0, r, 2 * r, 0.3], [0, -r, 2 * r, 0.3], [r, 0, 0.3, 2 * r], [-r, 0, 0.3, 2 * r]]) {
          const px = j.x + ox * c + oz * s, pz = j.z - ox * s + oz * c;
          box(px, hf(px, pz) + 0.12, pz, j.rot, w, 0.24, d, color);
        }
        return;
      }
      if (j.kind === 'ztrench' && construction) {
        // (v141) A zig-zag trench: a marker along each zig still to dig.
        const C = zigCorners(j.len), dx = (j.bx - j.ax) / j.len, dz = (j.bz - j.az) / j.len;
        const side = (Math.abs(dx) < 1e-6 ? 1 : Math.sign(dx)) === construction.enemyDir(j.team ?? 0) ? 1 : -1, ex = -dz * side, ez = dx * side;
        const from = planned ? 0 : j.dug;
        for (let k = 0; k + 1 < C.length; k++) {
          const [a0, c0] = C[k], [a1, c1] = C[k + 1];
          if (a1 <= from + 0.2) continue;
          const t0 = Math.max(a0, from), c0b = c0 + (c1 - c0) * (t0 - a0) / (a1 - a0);
          const x0 = j.ax + dx * t0 + ex * c0b, z0 = j.az + dz * t0 + ez * c0b, x1 = j.ax + dx * a1 + ex * c1, z1 = j.az + dz * a1 + ez * c1;
          const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
          box(mx, hf(mx, mz) + 0.1, mz, Math.atan2(-(z1 - z0), x1 - x0), Math.hypot(x1 - x0, z1 - z0), planned ? 0.5 : 0.3, planned ? 0.45 : 0.25, color);
        }
        return;
      }
      if (BUILDING_KINDS.includes(j.kind)) {
        // A marked-out square the size of the building, with corner posts (until it starts going up).
        if (!planned && j.structure) return;
        const r = STRUCTURE_TYPES[j.kind].radius + 0.6, c = Math.cos(j.rot), s = Math.sin(j.rot);
        for (const [ox, oz, w, d] of [[0, r, 2 * r, 0.3], [0, -r, 2 * r, 0.3], [r, 0, 0.3, 2 * r], [-r, 0, 0.3, 2 * r]]) {
          const px = j.x + ox * c + oz * s, pz = j.z - ox * s + oz * c;
          box(px, hf(px, pz) + 0.12, pz, j.rot, w, 0.24, d, color);
        }
        for (const [ox, oz] of [[r, r], [r, -r], [-r, r], [-r, -r]]) {
          const px = j.x + ox * c + oz * s, pz = j.z - ox * s + oz * c;
          box(px, hf(px, pz) + 0.9, pz, j.rot, 0.25, 1.8, 0.25, planned ? color : ROLE.hazard);
        }
        return;
      }
      if (j.kind === 'wall') {
        const h = planned ? 0.7 : Math.max(0.12, 2.6 * j.progress);
        box(j.x, y + (planned ? 0.1 : h / 2), j.z, j.rot, j.len, h, planned ? 0.5 : 0.8, color);
        // (v122) its end towers: a square post at each end, the tower's width
        for (const e of [-0.5, 0.5]) {
          const ex = j.x + Math.cos(j.rot) * j.len * e, ez = j.z - Math.sin(j.rot) * j.len * e, th = planned ? 1.2 : Math.max(0.2, 3.4 * j.progress);
          box(ex, hf(ex, ez) + th / 2, ez, j.rot, planned ? 1.1 : 1.3, th, planned ? 1.1 : 1.3, planned ? color : ROLE.dark);
        }
        return;
      }
      // Trench: a marker line along what is still to dig.
      const from = planned ? 0 : j.dug, L = j.len - from;
      if (L < 0.3) return;
      const dx = (j.bx - j.ax) / j.len, dz = (j.bz - j.az) / j.len, cx = j.ax + dx * (from + L / 2), cz = j.az + dz * (from + L / 2);
      box(cx, hf(cx, cz) + 0.1, cz, j.rot, L, planned ? 0.5 : 0.3, planned ? 0.6 : 0.3, color);
    };
    if (construction) for (const j of construction.jobs) if (!j.done && j.team === 0) draw(j, SITE.plan, false);
    if (preview) for (const p of preview) draw(p, p.ok ? SITE.ok : SITE.bad, true);
    // Placing a Mech Lab or Barracks: a ring of markers round the HQ shows how far from it it may go.
    const hq = preview?.length && ['mechlab', 'barracks', 'reslab'].includes(preview[0].kind) && construction?.units?.structures.find(h => h.isHQ && h.team === 0 && h.alive);
    const marks = Math.round(2 * Math.PI * BUILD.nearHQ / 4);              // a marker every 4 units round
    if (hq) for (let k = 0; k < marks; k++) {
      const a = k / marks * Math.PI * 2, px = hq.x + Math.sin(a) * BUILD.nearHQ, pz = hq.z + Math.cos(a) * BUILD.nearHQ;
      box(px, hf(px, pz) + 0.15, pz, -a, 1.4, 0.3, 0.3, SITE.plan);
    }
    return n;
  }

  // Unit under a screen ray (closest to the ray within its body), or null.
  // withStructures: HQs can be picked too (to attack them).
  // slack: how far outside its body a ray may pass (generous for selecting your own, tight for attacking).
  pick(ray, units, team = null, withStructures = false, slack = 0.8) {
    let best = null, bd = Infinity;
    const c = new THREE.Vector3(), p = new THREE.Vector3();
    for (const u of withStructures && units.structures ? [...units.list, ...units.structures] : units.list) {
      if (!u.alive || (team !== null && u.team !== team)) continue;
      c.set(u.x, u.y + u.height * 0.55, u.z);
      ray.closestPointToPoint(c, p);
      const d = p.distanceTo(c);
      // A sphere round the mech (tall mechs are slim: not much more than their height x 0.4, or a tall Heavy Mech
      // would catch taps meant for the small mech beside it).
      if (d < Math.max(u.radius, u.height * (slack < 0.5 ? 0.35 : 0.4)) + slack && d < bd) { bd = d; best = u; }
    }
    return best;
  }
}

// Two flat geometries as one (positions only).
function mergeFlat(...geos) {
  const pos = [];
  for (const g of geos) { const n = g.toNonIndexed().attributes.position.array; for (let k = 0; k < n.length; k++) pos.push(n[k]); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return out;
}
