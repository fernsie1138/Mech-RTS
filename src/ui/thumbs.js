// Unit pictures for the console (v81): each unit type (and variant) drawn once from its real model, in military paint
// and the player's colour, three-quarters from the front, into a small picture (a data URL) for the unit panels and
// build buttons. Drawn with the game's renderer into an off-screen target, one picture a frame, after the models load.
import * as THREE from 'three';
import { MechView } from '../units/mech.js';
import { UNIT_TYPES } from '../config.js';

const PX = 192;                              // picture size (square, pixels)

export class Thumbs {
  // fog: the FogView (switched off while a picture is drawn, so the model isn't darkened by unexplored ground).
  constructor(renderer, { fog = null, team = 0 } = {}) {
    Object.assign(this, { renderer, fog, team });
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xe4ecff, 0x3b3a2e, 1.5));
    const sun = new THREE.DirectionalLight(0xfff4e0, 2.4); sun.position.set(-4, 9, 7); this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x9fb8ff, 0.8); rim.position.set(6, 4, -6); this.scene.add(rim);
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
    this.view = new MechView(this.scene, () => 0, { military: true });
    this.view.shown = () => true;
    this.target = new THREE.WebGLRenderTarget(PX, PX, { samples: 4 });
    this.target.texture.colorSpace = THREE.SRGBColorSpace;       // (written as the screen would show it)
    this.pixels = new Uint8Array(PX * PX * 4);
    this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = PX;
    this.urls = new Map();                   // type key -> data URL
    this.wanted = new Set();
    this.ready = false;
    this.view.loadModels().then(() => { this.ready = true; }).catch(e => console.warn('Unit pictures:', e.message));
  }

  // The picture of unit type k ('scout', 'scout:A:0', ...), or null until it is drawn (then ask again).
  get(k) {
    const u = this.urls.get(k);
    if (u) return u;
    if (UNIT_TYPES[k]) this.wanted.add(k);
    return null;
  }

  // Per frame: draw one wanted picture.
  update() {
    if (!this.ready || !this.wanted.size) return;
    const k = this.wanted.values().next().value;
    this.wanted.delete(k);
    try { this.urls.set(k, this._draw(k)); } catch (e) { console.warn('Unit picture', k, e.message); }
  }

  _draw(k) {
    const t = UNIT_TYPES[k], base = k.split(':')[0];
    const u = { id: 1, type: base, t, team: this.team, alive: true, x: 0, y: 0, z: 0, yaw: 0, torsoYaw: 0, phase: 0.6, amp: 0, hitT: 0,
      crouch: 0, deploy: 0, garrison: null, soldiers: t.squad || 5, weapons: t.loadout || [] };
    const V = this.view;
    V.update({ list: [u], structures: [], wrecks: [], time: 0, projectiles: { list: [] } }, new Set(), this.camera);
    // Only the model: no health bar, rings or icons.
    for (const m of [V.rings, V.barBg, V.barFg, V.tracers, V.rangeRings, V.blips, ...Object.values(V.icons).map(i => i.mesh || i)]) if (m && 'count' in m) m.count = 0;
    // Frame it: the box round everything drawn.
    const box = new THREE.Box3(), b = new THREE.Box3();
    this.scene.updateMatrixWorld(true);
    this.scene.traverse(o => {
      if (!o.isInstancedMesh || !o.count || !o.visible || [V.rings, V.barBg, V.barFg, V.tracers, V.rangeRings, V.blips].includes(o)) return;
      o.computeBoundingBox();
      if (!o.boundingBox.isEmpty()) box.union(b.copy(o.boundingBox).applyMatrix4(o.matrixWorld));
    });
    if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 3, 1));
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const dir = new THREE.Vector3(0.62, 0.42, 1).normalize();          // three-quarters from the front, a little above
    const dist = r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 0.92;
    this.camera.position.copy(c).addScaledVector(dir, dist);
    this.camera.near = dist / 20; this.camera.far = dist * 4;
    this.camera.lookAt(c); this.camera.updateProjectionMatrix();
    // Draw it off screen, on a clear background, then copy the pixels into a picture (upside down in GL).
    const R = this.renderer, prevTarget = R.getRenderTarget(), prevAlpha = R.getClearAlpha(), prevColor = R.getClearColor(new THREE.Color());
    const fogWas = this.fog ? this.fog.enabled : false;
    if (this.fog) this.fog.enabled = false;
    R.setRenderTarget(this.target); R.setClearColor(0x000000, 0); R.clear(true, true, true);
    R.render(this.scene, this.camera);
    R.readRenderTargetPixels(this.target, 0, 0, PX, PX, this.pixels);
    R.setRenderTarget(prevTarget); R.setClearColor(prevColor, prevAlpha);
    if (this.fog) this.fog.enabled = fogWas;
    const g = this.canvas.getContext('2d'), img = g.createImageData(PX, PX), row = PX * 4;
    for (let y = 0; y < PX; y++) img.data.set(this.pixels.subarray((PX - 1 - y) * row, (PX - y) * row), y * row);
    g.putImageData(img, 0, 0);
    return this.canvas.toDataURL('image/png');
  }
}
