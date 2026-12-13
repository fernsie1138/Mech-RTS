// Shared 3D view used by the game and the editor: renderer, scene, lights, camera, terrain and markers.
import * as THREE from 'three';
import { TERRAIN, RENDER, CAMERA, setMapSize, setTileset, tileset } from './config.js';
import { TerrainMesh, patchGrass, allowGrass, setGround } from './terrain/chunks.js';
import { RTSCamera } from './ui/camera.js';
import { MarkerView } from './world/markers.js';
import { Water } from './terrain/water.js';
import { WaterMesh } from './terrain/watermesh.js';
import { Forest } from './world/forest.js';
import { TreeView } from './world/trees.js';
import { RockView } from './world/rockview.js';
import { RoadField } from './terrain/roads.js';
import { RoadMarks } from './terrain/roadview.js';
import { RoadsideView } from './world/roadsideview.js';
import { Buildings } from './world/buildings.js';
import { BuildingView } from './world/buildingview.js';

export function createView(canvas, map, { maxRebuildsPerFrame = TERRAIN.maxRebuildsPerFrame, liveCliffs = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, RENDER.maxPixelRatio));
  allowGrass(renderer);                    // (grass photos: off on a software renderer)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fb8c8);
  scene.fog = new THREE.Fog(0x9fb8c8, 220, 520);

  const view = { renderer, scene, map, terrain: null, outside: null };   // map set early: the camera samples heights
  const heightAt = (x, z) => view.map.hf.heightAt(x, z);

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 1, 1200);
  const rts = new RTSCamera(camera, canvas, heightAt);

  // Lights: one directional light whose shadow box follows the camera target.
  scene.add(new THREE.HemisphereLight(0xdfeeff, 0x4a4030, 1.0));
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.3);
  const sunOffset = new THREE.Vector3(70, 110, 45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(RENDER.shadowMapSize, RENDER.shadowMapSize);
  const sc = sun.shadow.camera;
  sc.left = -RENDER.shadowArea; sc.right = RENDER.shadowArea;
  sc.top = RENDER.shadowArea; sc.bottom = -RENDER.shadowArea;
  sc.near = 10; sc.far = 400;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.4;
  scene.add(sun, sun.target);

  function updateSun() {
    const texel = (RENDER.shadowArea * 2) / RENDER.shadowMapSize;      // snap to texels: no shimmer while panning
    const tx = Math.round(rts.target.x / texel) * texel;
    const tz = Math.round(rts.target.z / texel) * texel;
    sun.target.position.set(tx, 0, tz);
    sun.position.set(tx + sunOffset.x, sunOffset.y, tz + sunOffset.z);
  }

  const markers = new MarkerView(scene);
  markers.load().catch(e => console.warn('The HQ model did not load:', e.message));

  // Beyond the map edge: a black frame around the map (v73), so nothing shows past the edge of the battlefield.
  // (hx: half the width played; a Long map's strip is narrower than the map, v104.)
  function makeOutside(size, hx = size / 2) {
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
    const far = 1500, half = size / 2;
    for (const [x, z, w, d] of [[0, -(half + far) / 2, 2 * far, far - half], [0, (half + far) / 2, 2 * far, far - half],
                                [-(hx + far) / 2, 0, far - hx, 2 * half], [(hx + far) / 2, 0, far - hx, 2 * half]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat);
      m.position.set(x, -0.02, z);
      g.add(m);
    }
    return g;
  }

  // Show a map (replaces the previous one). Builds the live water and forest for it.
  function setMap(m) {
    if (view.terrain) { scene.remove(view.terrain.group); view.terrain.dispose(); }
    if (view.waterMesh) { scene.remove(view.waterMesh.group); view.waterMesh.dispose(); }
    if (view.outside) scene.remove(view.outside);
    view.map = m;
    setMapSize(m.hf.size, m.hf.hx * 2);     // (v72: maps come in three sizes; MAP_SIZE follows the map shown)
    setTileset(m.meta?.tileset);            // (v96: Country Farmland or Moonscape; TILESET follows the map shown)
    setGround(tileset().ground, tileset().grey);
    m.surface.cliffsLocked = !liveCliffs;   // the editor: cliffs follow the brushes; a match: fixed (only worn away)
    m.surface.findCliffs();                 // grey rock cliffs from the map's ground
    // Roads: their classes, edges and centrelines from the painted road (roads.js), and the centre markings. In the
    // editor they are worked out again after road edits (update); in a match they are fixed.
    m.surface.roads = new RoadField(m.hf, m.surface);
    if (view.roadMarks?.size !== m.hf.size) { view.roadMarks?.dispose(); view.roadMarks = new RoadMarks(m.hf.size); }
    view.roadMarks.draw(m.surface.roads.lines);
    view.roadsStale = null;
    if (liveCliffs) m.surface.onChange((i0, j0, i1, j1) => {
      if (m !== view.map || !m.surface.roads.differs(i0, j0, i1, j1)) return;
      const r = view.roadsStale;
      view.roadsStale = r ? { i0: Math.min(r.i0, i0), j0: Math.min(r.j0, j0), i1: Math.max(r.i1, i1), j1: Math.max(r.j1, j1), t: r.t } : { i0, j0, i1, j1, t: performance.now() };
    });
    view.terrain = new TerrainMesh(m.hf, m.surface, { ...TERRAIN, maxRebuildsPerFrame });
    scene.add(view.terrain.group);
    view.water = new Water(m.hf, m.surface);
    view.waterMesh = new WaterMesh(view.water, { ...TERRAIN, maxRebuildsPerFrame });
    scene.add(view.waterMesh.group);
    view.forest = new Forest(Forest.fromSnapshot(m.trees || []), m.hf.size);
    if (view.trees) view.trees.setForest(view.forest);
    else view.trees = new TreeView(scene, view.forest, heightAt);
    if (!view.buildingView) {
      view.buildingView = new BuildingView(scene, heightAt);
      view.buildingView.load().catch(e => console.warn('The wall model did not load:', e.message));
    }
    reloadBuildings();
    // Boulders (from the ground: outcrops, scree under cliffs). The editor places them again as the ground is edited.
    if (view.rocks) view.rocks.dispose();
    view.rocks = new RockView(scene, m.hf, m.surface, { live: liveCliffs });
    // Fences and barriers along the roads.
    if (view.roadside) view.roadside.dispose();
    view.roadside = new RoadsideView(scene, m.hf, m.surface, m.surface.roads, { live: liveCliffs, defs: m.buildings || [] });
    // When the ground changes, trees standing on it move with it.
    m.hf.onChange((i0, j0, i1, j1) => {
      if (m !== view.map) return;
      const hf = m.hf, cx = (hf.wx(i0) + hf.wx(i1)) / 2, cz = (hf.wz(j0) + hf.wz(j1)) / 2;
      const r = Math.hypot(hf.wx(i1) - hf.wx(i0), hf.wz(j1) - hf.wz(j0)) / 2 + 1;
      for (const i of view.forest.near(cx, cz, r)) view.forest.changed.add(i);
      // Rubble chunks lying there move with the ground too.
      if (view.buildings?.chunks.some(c => c.alive && Math.abs(c.x - cx) < r + 1 && Math.abs(c.z - cz) < r + 1)) view.buildings.chunksChanged = true;
    });
    view.outside = makeOutside(m.hf.size, m.hf.hx);
    scene.add(view.outside);
    rts.mapSize = m.hf.size;
    rts.mapW = m.hf.hx * 2;                 // (a Long map: the camera keeps over its strip)
    markers.set(m.markers);
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));
  resize();

  // Terrain point under a screen position (ray against the heightfield), or null.
  function pickGround(clientX, clientY) {
    const ray = rts.screenRay(clientX, clientY);
    return view.map.hf.raycast(ray.origin.x, ray.origin.y, ray.origin.z, ray.direction.x, ray.direction.y, ray.direction.z);
  }

  // Reload trees from the map's static tree list (after editing / reset), and recompute water.
  function reloadTrees() { view.forest.setTrees(Forest.fromSnapshot(view.map.trees || [])); }
  function rebuildWater() { view.water.rebuild(); }
  function reloadBuildings() {
    view.buildings = new Buildings(view.map.buildings || [], view.map.hf);
    view.buildingView.setBuildings(view.buildings);
    view.roadside?.setBuildings(view.map.buildings || []);     // (yards round the houses follow them in the editor)
  }
  // First building piece under a screen position: { point, piece } or null.
  function pickBuilding(clientX, clientY) { return view.buildingView.pick(rts.screenRay(clientX, clientY)); }

  // Per-frame: rebuild a few dirty chunks, move camera and sun, update markers. limit = chunk rebuild budget.
  // Road paint changed (editor): work the roads out again, at most every ROAD_REFRESH ms while a stroke goes on,
  // and redraw the ground round the change (the road look reaches a few units past the paint).
  const ROAD_REFRESH = 400;
  function refreshRoads(force) {
    const r = view.roadsStale;
    if (!r || (!force && performance.now() - r.t < ROAD_REFRESH)) return;
    view.roadsStale = null;
    const sf = view.map.surface, pad = 24;
    sf.roads.compute();
    view.roadMarks.draw(sf.roads.lines);
    view.terrain.markDirty(r.i0 - pad, r.j0 - pad, r.i1 + pad, r.j1 + pad);
    view.roadside.dirty = true;
  }

  function update(dt, limit) {
    refreshRoads(false);
    view.terrain.update(limit);
    view.waterMesh.update(limit);
    view.trees.update(dt);
    view.rocks.update();
    view.roadside.update();
    view.buildingView.update(dt);
    rts.update(dt);
    view.terrain.lod(camera);
    updateSun();
    markers.update(heightAt, dt);
  }
  function render() { renderer.render(scene, camera); }

  setMap(map);
  Object.assign(view, { refreshRoads, camera, rts, sun, markers, setMap, update, render, resize, pickGround, pickBuilding, heightAt, reloadTrees, rebuildWater, reloadBuildings });
  return view;
}
