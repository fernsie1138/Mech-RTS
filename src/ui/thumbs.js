// Unit pictures for the console (v81): each unit type (and variant) drawn once from its real model, in military paint
// and the player's colour, three-quarters from the front, into a small picture (a data URL) for the unit panels and
// build buttons. Drawn with the game's renderer into an off-screen target, one picture a frame, after the models load.
// v84: the Engineer's build items too ('b:turret', 'b:mechlab', ...: the structures' own models; 'b:wall', 'b:trench',
// 'b:foxhole': a short wall of David's wall segments, and a bit of ground with the hole and its sandbags).
import * as THREE from 'three';
import { MechView } from '../units/mech.js';
import { STRUCTURE_TYPES } from '../units/units.js';
import { INSECT_LAB_TYPE } from '../config.js';
import { loadGltf } from '../units/modelview.js';
import { bagGeometry } from '../world/sandbagview.js';
import { SANDBAG } from '../world/construction.js';
import { UNIT_TYPES } from '../config.js';

const BUILD_PICS = ['wall', 'trench', 'ztrench', 'foxhole', 'fpos', 'bunker', 'turret', 'mechlab', 'barracks', 'fob', 'reslab', 'iacademy'];   // (iacademy: the Insectoids' Science Academy, v119)
const PROPS = ['wall', 'trench', 'ztrench', 'foxhole', 'fpos', 'bunker'];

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
    this.props = {};                         // 'wall' | 'trench' | 'foxhole' -> a Group (hidden but while drawn)
    Promise.all([this.view.loadModels(), this._props()]).then(() => { this.ready = true; }).catch(e => console.warn('Unit pictures:', e.message));
  }

  // The picture of unit type k ('scout', 'scout:A:0', ...), or null until it is drawn (then ask again).
  get(k) {
    const u = this.urls.get(k);
    if (u) return u;
    if (UNIT_TYPES[k] || BUILD_PICS.includes(k.slice(2)) && k.startsWith('b:')) this.wanted.add(k);
    return null;
  }

  // Per frame: draw one wanted picture.
  update() {
    if (!this.ready || !this.wanted.size) return;
    const k = this.wanted.values().next().value;
    this.wanted.delete(k);
    try { this.urls.set(k, this._draw(k)); } catch (e) { console.warn('Unit picture', k, e.message); }
  }

  // The wall, trench and foxhole pictures' scenery.
  async _props() {
    const earth = new THREE.MeshLambertMaterial({ color: 0x6b5236 }), grass = new THREE.MeshLambertMaterial({ color: 0x5d7a3a });
    const dark = new THREE.MeshLambertMaterial({ color: 0x3a2b1c }), bagMat = new THREE.MeshLambertMaterial({ color: 0xa79a72 });
    const bagGeo = bagGeometry(), add = (name, g) => { g.visible = false; this.props[name] = g; this.scene.add(g); };
    // A sandbag at (x, z), layer k, turned rot.
    const bag = (g, x, y, z, k, rot) => {
      const m = new THREE.Mesh(bagGeo, bagMat);
      m.position.set(x, y + k * SANDBAG.h * 0.92, z); m.rotation.y = rot; m.scale.set(SANDBAG.len * 0.95, SANDBAG.h, SANDBAG.wid);
      g.add(m);
    };
    // A block of ground: grass on top, earth on the sides.
    const block = (w, h, d, x, y, z, top = grass) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [earth, earth, top, earth, earth, earth]); m.position.set(x, y - h / 2, z); return m; };
    // Wall: three of David's wall segments (assets/wall-segment.gltf, the intact one), concrete grey.
    const f = await loadGltf('assets/wall-segment.gltf'), seg = f.node(1);
    seg.computeBoundingBox();
    const sb = seg.boundingBox, sc = sb.getCenter(new THREE.Vector3());
    seg.translate(-sc.x, -sb.min.y, -sc.z); seg.computeVertexNormals();
    const wall = new THREE.Group(), concrete = new THREE.MeshLambertMaterial({ color: 0x9a9c98 }), sw = sb.max.x - sb.min.x;
    for (const i of [-1, 0, 1]) { const m = new THREE.Mesh(seg, concrete); m.position.x = i * sw; wall.add(m); }
    add('wall', wall);
    // Trench: a cut across a bit of ground, its floor dark, sandbags two high along the far (enemy) edge.
    const tr = new THREE.Group(), half = 0.55, len = 4;
    tr.add(block(len, 0.5, 1.6, 0, 0, -half - 0.8), block(len, 0.5, 1.6, 0, 0, half + 0.8), block(len, 0.12, half * 2, 0, -0.38, 0, dark));
    for (let k = 0; k < 2; k++) for (let x = -len / 2 + 0.35 + k * 0.3; x < len / 2 - 0.3; x += SANDBAG.len) bag(tr, x, 0, -half - 0.22, k, 0);
    add('trench', tr);
    // Foxhole: a round hole in the grass, ringed by two layers of sandbags.
    const fx = new THREE.Group(), r = 0.75;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.4, 32), [earth, grass, earth]); disc.position.y = -0.2; fx.add(disc);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(r, 24), dark); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.01; fx.add(hole);
    for (let k = 0; k < 2; k++) { const n = 10; for (let i = 0; i < n; i++) { const a = (i + k * 0.5) / n * Math.PI * 2, rr = r + 0.28; bag(fx, Math.cos(a) * rr, 0, Math.sin(a) * rr, k, -a + Math.PI / 2); } }
    add('foxhole', fx);
    // Fighting Position (v124): a square pit in a block of ground, a ramp down at the back, a bank of earth along the
    // front with two rows of sandbags on it.
    const fp = new THREE.Group(), pw = 3.2, pd = 3.2;
    fp.add(block(1.2, 0.5, pd + 2.4, -pw / 2 - 0.6, 0, 0.0), block(1.2, 0.5, pd + 2.4, pw / 2 + 0.6, 0, 0.0), block(pw, 0.12, pd, 0, -0.38, 0, dark));
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.12, 1.4), dark); ramp.position.set(0, -0.19, pd / 2 + 0.55); ramp.rotation.x = -0.28; fp.add(ramp);
    const berm = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, pw + 2.4, 12, 1, false, 0, Math.PI), earth); berm.rotation.z = Math.PI / 2; berm.rotation.x = -Math.PI / 2; berm.scale.set(1, 1, 0.55); berm.position.set(0, 0, -pd / 2 - 0.7); fp.add(berm);
    for (let k = 0; k < 2; k++) for (let x = -pw / 2 + 0.35 + k * 0.3; x < pw / 2 - 0.3; x += SANDBAG.len) bag(fp, x, 0.35, -pd / 2 - 0.7, k, 0);
    add('fpos', fp);
    // Zig-zag trench (v141): a thin dark cut zig-zagging across a slab of ground, sandbags along its far side.
    const zt = new THREE.Group(), zl = 5, zw = 0.36, zA = 0.6, zP = 2.5;
    zt.add(block(zl, 0.5, 4, 0, 0, 0));
    for (let k = 0; k < 4; k++) {
      const a0 = -zl / 2 + k * zP / 2, c0 = k % 2 ? zA : -zA, c1 = -c0, len = Math.hypot(zP / 2, c1 - c0), rot = Math.atan2(-(c1 - c0), zP / 2);
      const cut = new THREE.Mesh(new THREE.BoxGeometry(len + zw, 0.06, zw * 2), dark); cut.position.set(a0 + zP / 4, 0.01, (c0 + c1) / 2); cut.rotation.y = rot; zt.add(cut);
      for (let q = 0; q < 3; q++) { const t = (q + 0.5) / 3; bag(zt, a0 + zP / 2 * t, 0, c0 + (c1 - c0) * t - zw - 0.2, 0, rot); }
    }
    add('ztrench', zt);
    // Bunker (v141): a squat octagonal concrete pillbox with a slab roof, a gun slit and a periscope.
    const bk = new THREE.Group(), concrete2 = new THREE.MeshLambertMaterial({ color: 0x8f918b }), slit = new THREE.MeshLambertMaterial({ color: 0x1d1f1e });
    bk.add(block(5, 0.3, 5, 0, 0, 0));
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.95, 1.35, 8), concrete2); body.rotation.y = Math.PI / 8; body.position.y = 0.67; bk.add(body);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.7, 0.4, 8), concrete2); top.rotation.y = Math.PI / 8; top.position.y = 1.5; bk.add(top);
    const gap = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 0.2), slit); gap.position.set(0, 1.0, 1.72); bk.add(gap);
    const per = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.4, 10), slit); per.position.set(0.5, 1.9, 0.3); bk.add(per);
    add('bunker', bk);
  }

  _draw(k) {
    const V = this.view, bk = k.startsWith('b:') ? k.slice(2) : null;
    let list = [], structures = [];
    if (!bk) {
      const t = UNIT_TYPES[k], base = k.split(':')[0];
      list = [{ id: 1, type: base, t, team: this.team, alive: true, x: 0, y: 0, z: 0, yaw: 0, torsoYaw: 0, phase: 0.6, amp: 0, hitT: 0,
        crouch: 0, deploy: 0, garrison: null, soldiers: t.squad || 5, weapons: t.loadout || [] }];
    } else if (!PROPS.includes(bk)) {
      const t = bk === 'iacademy' ? INSECT_LAB_TYPE : STRUCTURE_TYPES[bk];
      structures = [{ id: 1, type: bk === 'iacademy' ? 'mechlab' : bk, view: bk === 'iacademy' ? 'iacademy' : null, t, team: this.team, alive: true, isStructure: true, x: 0, y: 0, z: 0, yaw: 0, torsoYaw: 0, hitT: 0, built: 1, lift: 0,
        height: t.height, radius: t.radius, hp: t.hp, maxHp: t.hp, weapons: (t.loadout || []).map(id => ({ id })) }];
    }
    for (const [name, g] of Object.entries(this.props)) g.visible = name === bk;
    V.update({ list, structures, wrecks: [], time: 0, projectiles: { list: [] } }, new Set(), this.camera);
    // Only the model: no health bar, rings or icons.
    for (const m of [V.rings, V.barBg, V.barFg, V.tracers, V.rangeRings, V.blips, ...Object.values(V.icons).map(i => i.mesh || i)]) if (m && 'count' in m) m.count = 0;
    // Frame it: the box round everything drawn.
    const box = new THREE.Box3(), b = new THREE.Box3();
    this.scene.updateMatrixWorld(true);
    this.scene.traverse(o => {
      if (o.isMesh && !o.isInstancedMesh) { let p = o, vis = true; while (p) { vis &&= p.visible; p = p.parent; } if (vis) { o.geometry.computeBoundingBox(); box.union(b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); } return; }
      if (!o.isInstancedMesh || !o.count || !o.visible || [V.rings, V.barBg, V.barFg, V.tracers, V.rangeRings, V.blips].includes(o)) return;
      o.computeBoundingBox();
      if (!o.boundingBox.isEmpty()) box.union(b.copy(o.boundingBox).applyMatrix4(o.matrixWorld));
    });
    if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 3, 1));
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const dir = (bk === 'trench' || bk === 'ztrench' || bk === 'foxhole' || bk === 'fpos' ? new THREE.Vector3(0.5, 0.95, 1) : new THREE.Vector3(0.62, 0.42, 1)).normalize();   // three-quarters from the front, a little above (holes: higher)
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
    for (const g of Object.values(this.props)) g.visible = false;
    const g = this.canvas.getContext('2d'), img = g.createImageData(PX, PX), row = PX * 4;
    for (let y = 0; y < PX; y++) img.data.set(this.pixels.subarray((PX - 1 - y) * row, (PX - y) * row), y * row);
    g.putImageData(img, 0, 0);
    return this.canvas.toDataURL('image/png');
  }
}
