// Map editor (CLAUDE.md §7.2), part 1: image import, terrain brushes, gameplay markers, undo/redo,
// save/load and a Test button that opens the current map in the game.
//
// Touch: one finger paints with the current tool, two fingers pan / pinch-zoom / twist-rotate.
// Mouse: left button paints, right or middle drag pans, wheel zooms.
import * as THREE from 'three';
import { VERSION } from '../src/version.js';
import * as config from '../src/config.js';
import { MAP_SIZES, TILESETS, setTileset, tileset } from '../src/config.js';
import { createView } from '../src/view.js';
import { serializeMap } from '../src/maps/format.js';
import { importImages, FEATURE_KEYS } from '../src/maps/imageimport.js';
import {
  listMaps, loadMapUrl, loadMapFile, loadMapStorage, saveMapStorage, blankMap, decodeImage, downloadJSON,
  snapshot, restore, reloadFresh, clearFreshReload, TEST_KEY, AUTOSAVE_KEY,
} from '../src/maps/loader.js';
import { DebugOverlay } from '../src/ui/debug.js';
import { saveToLibrary, loadFromLibrary, listLibrary } from '../src/maps/library.js';
import { deserializeMap } from '../src/maps/format.js';
import { initMobileMode } from '../src/ui/mobile.js';
import { applyBrush } from './tools/terrain.js';
import { placeMarker } from './tools/markers.js';
import { carveDitches } from '../src/terrain/roads.js';
import { riverStamp, roadStamp, forestStamp, treeStamp, eraseStamp, biomeStamp } from './tools/features.js';
import { SURFACE } from '../src/terrain/surface.js';
import { randomMap } from '../src/maps/random.js';
import { randomLayout } from '../src/maps/layout.js';
import { blueprint, flattenFootprint, fitBridge, fillLots, BUILDING_NAMES, planLink } from '../src/world/buildings.js';
import { SPACECRAFT, INFRA, PAD_TOP } from '../src/world/infrastructure.js';
import { FARMS } from '../src/world/farms.js';
import { INDUSTRIAL, IND_HOUSES, IND_BLOCKS, LINKS, isLink } from '../src/world/industrial.js';
import { History, copyRect, pasteRect } from './history.js';

const $ = id => document.getElementById(id);
const verEl = $('ver');
verEl.textContent = VERSION;
const htmlBuild = document.querySelector('meta[name="build"]')?.content;
if (htmlBuild && htmlBuild !== VERSION) { verEl.textContent = `${VERSION} (page ${htmlBuild}: stale cache, reload)`; verEl.classList.add('stale'); }

// ---------- initial map: ?map=<id>, else the autosave, else the sample ----------
const params = new URLSearchParams(location.search);
let map;
try {
  if (params.get('saved')) map = await deserializeMap(await loadFromLibrary(params.get('saved')));     // a map saved to the game
  else if (params.get('map') && /^[\w-]+$/.test(params.get('map'))) map = await loadMapUrl(`maps/${params.get('map')}.json`);
  else map = (await loadMapStorage(AUTOSAVE_KEY)) || await loadMapUrl('maps/sample.json');
} catch (e) {
  if (reloadFresh(e)) { $('loading').textContent = 'Updating to the latest version…'; await new Promise(() => {}); }
  console.warn('initial map failed, starting blank:', e);
  map = blankMap();
}
clearFreshReload();
$('loading').style.display = 'none';

// ---------- view ----------
const view = createView($('view'), map, { maxRebuildsPerFrame: 16, liveCliffs: true });
const { rts, renderer } = view;
rts.oneFingerPan = false;
const debug = new DebugOverlay($('debug'), $('btnDebug'), renderer);
const mobile = initMobileMode($('btnMobile'));          // compact layout for phones (shared setting with the game)

// Brush cursor: a ring that follows the ground.
const CURSOR_PTS = 64;
const cursor = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }));
cursor.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CURSOR_PTS * 3), 3));
cursor.renderOrder = 20;
cursor.frustumCulled = false;
cursor.visible = false;
view.scene.add(cursor);
function placeCursor(x, z, r) {
  const pos = cursor.geometry.attributes.position.array;
  for (let n = 0; n < CURSOR_PTS; n++) {
    const a = (n / CURSOR_PTS) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    pos[n * 3] = px; pos[n * 3 + 1] = map.hf.heightAt(px, pz) + 0.3; pos[n * 3 + 2] = pz;
  }
  cursor.geometry.attributes.position.needsUpdate = true;
  cursor.visible = true;
}

// ---------- state ----------
const state = { tool: 'raise', size: 10, strength: 0.5, stroke: null, dirty: false };
const history = new History();
const HEIGHT_TOOLS = new Set(['raise', 'lower', 'flatten', 'smooth']);
const BIOME_TOOLS = { desert: SURFACE.DESERT, rocky: SURFACE.ROCKY, industrial: SURFACE.INDUSTRIAL, grass: SURFACE.GRASS };
const FEATURE_TOOLS = new Set(['river', 'road', 'forest', 'tree', 'erase', ...Object.keys(BIOME_TOOLS)]);
const BRUSH_TOOLS = new Set([...HEIGHT_TOOLS, ...FEATURE_TOOLS]);
const BUILD_TOOLS = new Set(['house', 'house2', 'house3', 'house4', 'house5', 'house6', 'storey2', 'storey3', 'storey4', 'storey5', 'factory', 'bunker', 'wall', 'bridge',
  'gastank', 'crane', 'crates', 'fence', 'biodome', 'landingpad', ...FARMS, ...INFRA, ...SPACECRAFT, ...INDUSTRIAL, ...LINKS, 'randbuilding', 'randinfra', 'randfarm', 'randindustrial']);
// Random (v72): each tap places a building (or piece of infrastructure) picked at random, at a random angle.
const RANDOM_TOOLS = {
  randbuilding: ['house', 'house2', 'house3', 'house4', 'house5', 'house6', 'storey2', 'storey3', 'storey4', 'storey5', 'factory', 'bunker'],
  randinfra: ['gastank', 'crane', 'crates', 'fence', 'biodome', 'landingpad', ...INFRA],
  randfarm: FARMS,                       // (v76: farms have their own menu)
  randindustrial: [...IND_HOUSES, ...IND_HOUSES, ...IND_BLOCKS],   // (v138: the Industrial set; houses twice as likely)
};
const NO_SIZE = new Set(['tree', ...BUILD_TOOLS]);
const HINTS = {
  raise: 'Drag one finger to raise ground · two fingers to move the view',
  lower: 'Drag one finger to lower ground · two fingers to move the view',
  flatten: 'Drag from the height you want to keep · two fingers to move the view',
  smooth: 'Drag one finger to smooth bumps · two fingers to move the view',
  playerHQ: 'Tap to place the player HQ (blue)',
  enemyHQ: 'Tap to place the enemy HQ (red)',
  capture: 'Tap to add a capture point · tap an existing one to remove it',
  river: 'Draw a river with one finger (Size = width) · two fingers to move the view',
  road: 'Draw a road with one finger (Size = width) · two fingers to move the view',
  forest: 'Spray trees with one finger (Strength = density) · two fingers to move the view',
  tree: 'Tap to place a tree, or drag to plant a row',
  erase: 'Rub out trees, water and roads (the ground shape stays)',
  desert: 'Paint desert over the grass with one finger · two fingers to move the view',
  rocky: 'Paint rocky ground over the grass with one finger · two fingers to move the view',
  industrial: 'Paint industrial concrete over the grass with one finger · two fingers to move the view',
  grass: 'Paint grass back over a biome with one finger · two fingers to move the view',
  house: 'Tap to place a house (the ground is levelled) · tap a building to select it',
  factory: 'Tap to place a factory · tap a building to select it',
  bunker: 'Tap to place a bunker · tap a building to select it',
  wall: 'Tap to place a wall section · tap a building to select it',
  bridge: 'Tap on a river to bridge it (fits itself) · tap a building to select it',
  ...Object.fromEntries(SPACECRAFT.map(t => [t, `Tap a landing pad to set the ${BUILDING_NAMES[t].toLowerCase()} down on it (or tap open ground) · tap a building to select it`])),
  ...Object.fromEntries(['house2', 'house3', 'house4', 'house5', 'house6', 'storey2', 'storey3', 'storey4', 'storey5', 'gastank', 'crane', 'crates', 'fence', 'biodome', 'landingpad', ...FARMS, ...INFRA]
    .map(t => [t, `Tap to place: ${BUILDING_NAMES[t].toLowerCase()} · tap a building to select it`])),
  randbuilding: 'Tap to place a random Frontier building (house, tower, factory or bunker) · tap again for another',
  randinfra: 'Tap to place a random piece of infrastructure · tap again for another',
  ...Object.fromEntries(INDUSTRIAL.map(t => [t, `Tap to place: ${BUILDING_NAMES[t].toLowerCase()} · tap a building to select it`])),
  ...Object.fromEntries(LINKS.map(t => [t, `${BUILDING_NAMES[t]}: tap a building, then the building to join it to`])),
  linkNext: 'Now tap the building to join it to (tap the first again to start over)',
  randindustrial: 'Tap to place a random industrial building · tap again for another',
  randfarm: 'Tap to place a random farm (field, orchard, barn, silos...) · tap again for another',
  select: 'Selected: drag it to move · Angle slider or ⟲ ⟳ to turn · Delete',
  arrow: 'Tap a building, bridge, wall, tree, HQ or capture point to select it, then drag it to move it or Delete it',
  markerSel: 'Selected: drag it to move it · Delete removes it',
  treeSel: 'Tree selected: drag it to move it · Delete removes it',
};

const HINTS_WET = { river: HINTS.river, erase: HINTS.erase, bridge: HINTS.bridge, grass: HINTS.grass };

function selectTool(t) {
  state.tool = t;
  state.linkFrom = null;
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $('hint').textContent = HINTS[t];
  document.getElementById('brush').style.visibility = BRUSH_TOOLS.has(t) && !NO_SIZE.has(t) ? 'visible' : 'hidden';
  if (!BUILD_TOOLS.has(t) && t !== 'arrow') select(-1);
  selectTree(-1);
  if (selMarker) selectMarker(null);
  updatePanel();
  if (!BRUSH_TOOLS.has(t)) cursor.visible = false;
  // The category holding the tool is lit; picking a tool closes its submenu.
  const cat = toolCat(t);
  document.querySelectorAll('#tools .cat').forEach(b => b.classList.toggle('on', b.dataset.cat === cat));
  openCat(null);
}
document.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('pointerup', () => selectTool(b.dataset.tool)));

// Tool menu categories: a category button opens its submenu (#sub) next to the menu, level with the button.
function toolCat(t) { return document.querySelector(`#sub [data-tool="${t}"]`)?.closest('.grp').dataset.cat ?? null; }
function openCat(cat) {
  const sub = $('sub');
  document.querySelectorAll('#tools .cat').forEach(b => b.classList.toggle('open', b.dataset.cat === cat));
  sub.querySelectorAll('.grp').forEach(g => g.classList.toggle('open', g.dataset.cat === cat));
  sub.classList.toggle('open', !!cat);
  if (!cat) return;
  const menu = $('tools').getBoundingClientRect(), btn = document.querySelector(`#tools .cat[data-cat="${cat}"]`).getBoundingClientRect();
  sub.style.left = `${Math.round(menu.right + 6)}px`;
  sub.style.top = '0px';
  const h = sub.offsetHeight, top = Math.max(menu.top, Math.min(btn.top - 6, innerHeight - 8 - h));
  sub.style.top = `${Math.round(Math.max(4, top))}px`;
}
document.querySelectorAll('#tools .cat').forEach(b => b.addEventListener('pointerup', () =>
  openCat(b.classList.contains('open') ? null : b.dataset.cat)));
addEventListener('resize', () => { const o = document.querySelector('#tools .cat.open'); if (o) openCat(o.dataset.cat); });
renderer.domElement.addEventListener('pointerdown', () => openCat(null));      // (touching the map closes a submenu)

for (const [id, key, fmt] of [['size', 'size', v => v], ['strength', 'strength', v => Math.round(v * 100) + '%']]) {
  const input = $(id), out = $(id + 'Val');
  input.value = state[key];
  const sync = () => { state[key] = +input.value; out.textContent = fmt(state[key]); };
  input.addEventListener('input', sync);
  sync();
}

function setName(n) { map.name = n || 'Untitled'; $('mapname').textContent = map.name; }
$('mapname').addEventListener('pointerup', () => {
  const n = prompt('Map name', map.name);
  if (n !== null && n.trim()) { setName(n.trim()); markDirty(); }
});
setName(map.name);

function status(msg) { $('status').textContent = msg; }

// ---------- undo / redo ----------
function applyEntry(e, which) {
  if (e.kind === 'heights') {
    pasteRect(map.hf.h, map.hf.verts, e.rect, e[which]);
    map.hf.changed(e.rect.i0, e.rect.j0, e.rect.i1, e.rect.j1);
  } else if (e.kind === 'region') {
    const V = map.hf.verts, r = e.rect;
    pasteRect(map.hf.h, V, r, e[which].h);
    pasteRect(map.surface.base, V, r, e[which].base);
    pasteRect(map.surface.features, V, r, e[which].features);
    map.surface.updateCliffs(r.i0 - 9, r.j0 - 9, r.i1 + 9, r.j1 + 9);
    map.trees = e[which].trees;
    view.reloadTrees();
    selectTree(-1);
    if (e[which].buildings) { map.buildings = e[which].buildings.map(b => ({ ...b })); select(-1); }
    view.reloadBuildings();
    map.hf.changed(r.i0, r.j0, r.i1, r.j1);
    map.surface.changed(r.i0 - 9, r.j0 - 9, r.i1 + 9, r.j1 + 9);
    view.rebuildWater();
  } else if (e.kind === 'markers') {
    selectMarker(null);
    map.markers = e[which];
    view.markers.set(map.markers);
  } else if (e.kind === 'map') {
    restore(map, e[which].snap);
    map.surface.findCliffs();
    map.markers = e[which].markers;
    setName(e[which].name);
    view.markers.set(map.markers);
    roadsAgain();
    view.terrain.rebuildAll();
    view.reloadTrees();
    view.rebuildWater();
    view.reloadBuildings();
    select(-1);
  }
  if (e.kind === 'heights') { view.rebuildWater(); view.reloadBuildings(); }
  markDirty();
}
const undo = () => history.undo(applyEntry);
const redo = () => history.redo(applyEntry);
history.onChange = () => {
  $('btnUndo').classList.toggle('dis', !history.canUndo());
  $('btnRedo').classList.toggle('dis', !history.canRedo());
};
$('btnUndo').addEventListener('pointerup', undo);
$('btnRedo').addEventListener('pointerup', redo);
window.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
});

// After a whole-map change: the roads' classes, markings and the fences along them worked out again.
function roadsAgain() {
  const n = map.hf.verts - 1;
  view.roadsStale = { i0: 0, j0: 0, i1: n, j1: n, t: 0 };
  view.refreshRoads(true);
}

// Whole-map changes (import / open / new) are undoable too.
function replaceMap(next, label) {
  const before = { snap: snapshot(map), markers: map.markers, name: map.name };
  if (next.hf.verts !== map.hf.verts || next.hf.size !== map.hf.size || (next.meta?.tileset || 'farm') !== (map.meta?.tileset || 'farm')) {
    // Different size or tile set: switch maps outright (can't be undone).
    map = next;
    view.setMap(map);
    history.clear();
  } else {
    restore(map, snapshot(next));
    map.surface.findCliffs();
    map.markers = next.markers;
    map.meta = next.meta || {};
    view.markers.set(map.markers);
    roadsAgain();
    view.terrain.rebuildAll();
    view.reloadTrees();
    view.rebuildWater();
    view.reloadBuildings();
    select(-1);
    history.push({ kind: 'map', before, after: { snap: snapshot(map), markers: map.markers, name: next.name } });
  }
  setName(next.name);
  applyTileset();
  markDirty();
  status(label);
}

// The map's tile set (v96, TILESETS in config.js): Moonscape and Desert (v102) have no trees or farms, and their rivers are dry canyons.
function applyTileset() {
  const T = tileset();
  for (const t of ['forest', 'tree']) document.querySelector(`[data-tool="${t}"]`).style.display = T.trees ? '' : 'none';
  document.querySelector('#tools .cat[data-cat="farms"]').style.display = T.farms ? '' : 'none';
  document.querySelector('[data-tool="river"]').textContent = T.river;
  document.querySelector('[data-tool="grass"]').textContent = T.trees ? 'Grass' : 'Plain';
  $('catWater').textContent = T.water ? 'Water, Roads, Trees' : 'Canyons, Roads';
  $('hdrWater').textContent = T.water ? 'Water, roads, trees' : 'Canyons, roads';
  Object.assign(HINTS, T.water ? HINTS_WET : {
    river: 'Draw a canyon with one finger (Size = width): a deep dry gorge with cliff walls · two fingers to move the view',
    erase: 'Rub out canyons and roads (the ground shape stays)',
    bridge: 'Tap on a canyon to bridge it (fits itself) · tap a building to select it',
    grass: 'Paint plain ground back over a biome with one finger · two fingers to move the view',
  });
  if (!T.trees && (state.tool === 'forest' || state.tool === 'tree') || !T.farms && toolCat(state.tool) === 'farms') selectTool('raise');
  else $('hint').textContent = HINTS[state.tool] ?? '';
}

// ---------- painting ----------
function groundAt(cx, cy) { return view.pickGround(cx, cy); }

rts.onStrokeStart = (cx, cy) => {
  const p = groundAt(cx, cy);
  if (!p) return;
  if (state.tool === 'arrow') { arrowPress(cx, cy, p); return; }
  if (BUILD_TOOLS.has(state.tool)) {
    // A one-finger drag that starts on the selected building moves it.
    if (selected >= 0 && view.buildings.at(p.x, p.z) === selected) {
      const d = map.buildings[selected];
      state.drag = { i: selected, dx: d.x - p.x, dz: d.z - p.z, before: buildingSnapshot(), cx, cy };
    }
    return;
  }
  if (!BRUSH_TOOLS.has(state.tool)) return;
  state.stroke = beginStroke(state.tool, p.x, p.z, cx, cy);
};

function beginStroke(tool, x, z, cx = -1, cy = -1) {
  const s = { tool, x, z, lastX: x, lastZ: z, cx, cy, target: map.hf.heightAt(x, z), before: Float32Array.from(map.hf.h), rect: null };
  if (FEATURE_TOOLS.has(tool)) {
    s.baseBefore = Uint8Array.from(map.surface.base);
    s.featBefore = Uint8Array.from(map.surface.features);
    s.treesBefore = view.forest.snapshot();
  }
  return s;
}

// One stamp of the current tool at (x, z); `dt` is the share of brush time for this stamp.
function stamp(s, x, z, dt) {
  const hf = map.hf, sf = map.surface, f = view.forest, r = state.size;
  switch (s.tool) {
    case 'river': return riverStamp(hf, sf, x, z, r * 0.5, s.before);
    case 'road': return roadStamp(hf, sf, x, z, r * 0.3, s.before, f);
    case 'forest': return forestStamp(hf, sf, x, z, r, f, Math.max(1, Math.round(Math.PI * r * r / 7 * state.strength * dt * 4)));
    case 'tree': return treeStamp(hf, sf, x, z, f);
    case 'erase': return eraseStamp(hf, sf, x, z, r, f);
    case 'desert': case 'rocky': case 'industrial': case 'grass': return biomeStamp(hf, sf, x, z, r, BIOME_TOOLS[s.tool]);
    default: return applyBrush(hf, s.tool, x, z, { radius: r, strength: state.strength, dt, target: s.target });
  }
}
rts.onStrokeMove = (cx, cy) => {
  if (state.drag) { dragBuilding(cx, cy); return; }
  if (state.treeDrag) { dragTree(cx, cy); return; }
  if (state.markerDrag) { dragMarker(cx, cy); return; }
  if (!state.stroke) return;
  state.stroke.cx = cx; state.stroke.cy = cy;
};
rts.onStrokeEnd = () => { if (state.drag) endDrag(); else if (state.treeDrag) endTreeDrag(); else if (state.markerDrag) endMarkerDrag(); else endStroke(); };

// The sample rectangle where two height grids differ (null if they don't).
function diffRect(a, b, V) {
  let r = null;
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) {
    const i = k % V, j = (k - i) / V;
    if (!r) r = { i0: i, j0: j, i1: i, j1: j };
    else { if (i < r.i0) r.i0 = i; if (i > r.i1) r.i1 = i; if (j < r.j0) r.j0 = j; if (j > r.j1) r.j1 = j; }
  }
  return r;
}

function unionRect(a, b) {
  if (!b) return a;
  if (!a) return { ...b };
  return { i0: Math.min(a.i0, b.i0), j0: Math.min(a.j0, b.j0), i1: Math.max(a.i1, b.i1), j1: Math.max(a.j1, b.j1) };
}

// Apply the brush along the path since the last frame, so fast swipes leave no gaps.
function paintStep(dt) {
  const s = state.stroke;
  if (!s) return;
  const p = groundAt(s.cx, s.cy);
  if (p) { s.x = p.x; s.z = p.z; }
  const dist = Math.hypot(s.x - s.lastX, s.z - s.lastZ);
  // Path tools stamp along the path only (not while the finger rests); brushes keep working while held.
  const pathTool = s.tool === 'river' || s.tool === 'road' || s.tool === 'tree';
  const spacing = s.tool === 'tree' ? 3 : Math.max(0.5, state.size * (pathTool ? 0.15 : 0.3));
  if (pathTool && dist < spacing && s.rect) return;
  const n = Math.max(1, Math.ceil(dist / spacing));
  for (let k = 1; k <= n; k++) {
    const x = s.lastX + (s.x - s.lastX) * (k / n), z = s.lastZ + (s.z - s.lastZ) * (k / n);
    s.rect = unionRect(s.rect, stamp(s, x, z, dt / n));
  }
  s.lastX = s.x; s.lastZ = s.z;
}

function endStroke() {
  const s = state.stroke;
  state.stroke = null;
  if (!s || !s.rect) return;
  commitStroke(s);
}

function commitStroke(s) {
  // Ground raised or lowered into a cliff gets sharp edges when the finger lifts (CLAUDE.md §5.5); they may reach
  // past the brush, so the undo record covers everything that changed.
  if (s.tool === 'raise' || s.tool === 'lower') map.surface.sharpen(s.rect.i0, s.rect.j0, s.rect.i1, s.rect.j1);
  // A road stroke: ditches beside it if it is a paved road (roads.js), inside the same undo record.
  if (s.tool === 'road' && s.rect) {
    map.surface.roads.compute();
    const d = carveDitches(map.hf, map.surface, map.surface.roads, s.rect.i0, s.rect.j0, s.rect.i1, s.rect.j1);
    if (d) map.hf.changed(d.i0, d.j0, d.i1, d.j1);
    view.refreshRoads(true);
  }
  const V = map.hf.verts, r = unionRect(s.rect, diffRect(s.before, map.hf.h, V));
  if (FEATURE_TOOLS.has(s.tool)) {
    map.trees = view.forest.snapshot();
    history.push({
      kind: 'region', rect: r,
      before: { h: copyRect(s.before, V, r), base: copyRect(s.baseBefore, V, r), features: copyRect(s.featBefore, V, r), trees: s.treesBefore },
      after: { h: copyRect(map.hf.h, V, r), base: copyRect(map.surface.base, V, r), features: copyRect(map.surface.features, V, r), trees: map.trees },
    });
  } else {
    history.push({ kind: 'heights', rect: r, before: copyRect(s.before, V, r), after: copyRect(map.hf.h, V, r) });
  }
  view.rebuildWater();
  view.reloadBuildings();          // buildings sit on the (edited) ground
  markDirty();
}

// A tap: one dab of brush, or place a marker.
rts.onTap = (cx, cy) => {
  const p = groundAt(cx, cy);
  if (!p && state.tool !== 'arrow') return;
  if (state.tool === 'arrow') { arrowTap(cx, cy, p); return; }
  if (BUILD_TOOLS.has(state.tool)) { buildingTap(p.x, p.z); return; }
  if (BRUSH_TOOLS.has(state.tool)) {
    const s = beginStroke(state.tool, p.x, p.z);
    s.rect = stamp(s, p.x, p.z, 0.15);
    if (s.rect) commitStroke(s);
    return;
  } else {
    const before = map.markers;
    map.markers = placeMarker(map.markers, state.tool, p.x, p.z);
    view.markers.set(map.markers);
    history.push({ kind: 'markers', before, after: map.markers });
  }
  markDirty();
};

// ---------- buildings ----------
// A bridge moved or turned keeps its deck width (a wide one carries a main road).
const keepWidth = (def, old) => def ? (old.width ? { ...def, width: old.width } : def) : old;
let selected = -1;
let selMarker = null;            // a selected HQ or capture point: { kind, index } (Select tool)
const outline = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd23a, depthTest: false }));
outline.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(15), 3));
outline.renderOrder = 21; outline.frustumCulled = false; outline.visible = false;
view.scene.add(outline);

const deg = r => ((Math.round(r * 180 / Math.PI) % 360) + 360) % 360;
const NAMES = BUILDING_NAMES;
function select(i) {
  selected = i;
  const d = map.buildings?.[i];
  outline.visible = !!d;
  $('bdel').classList.toggle('dis', !d);
  $('bname').textContent = d ? `${NAMES[d.type]}: ${deg(d.rot || 0)}°` : `New: ${deg(state.rot || 0)}°`;
  $('bangle').value = deg(d ? d.rot || 0 : state.rot || 0);
  if (d) { $('hint').textContent = HINTS.select; if (selTree >= 0) selectTree(-1); if (selMarker) selectMarker(null); }
  else if (BUILD_TOOLS.has(state.tool) || state.tool === 'arrow') $('hint').textContent = HINTS[state.tool];
  updatePanel();
  if (!d) return;
  const fp = blueprint(d).footprint, c = Math.cos(d.rot || 0), s = Math.sin(d.rot || 0), pos = outline.geometry.attributes.position.array;
  const y = view.buildings.list[i]?.y ?? map.hf.heightAt(d.x, d.z);
  [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].forEach(([u, v], n) => {
    const lx = u * (fp.hw + 0.5), lz = v * (fp.hd + 0.5);
    pos[n * 3] = d.x + lx * c + lz * s; pos[n * 3 + 1] = y + 0.4; pos[n * 3 + 2] = d.z - lx * s + lz * c;
  });
  outline.geometry.attributes.position.needsUpdate = true;
}

function buildingSnapshot() {
  return { h: Float32Array.from(map.hf.h), base: Uint8Array.from(map.surface.base), features: Uint8Array.from(map.surface.features),
           trees: map.trees, buildings: map.buildings.map(b => ({ ...b })) };
}

// An undoable change to the building list (and the ground it levels). fn() returns the changed sample rect or null.
// `before`: a snapshot taken before live edits (dragging, the angle slider); default: now.
function editBuildings(fn, before = buildingSnapshot()) {
  const rect0 = fn() || { i0: 0, j0: 0, i1: 1, j1: 1 };
  // A live edit may have moved the building: cover where it started as well.
  const startRect = before.rect;
  const rect = startRect ? union(rect0, startRect) : rect0;
  view.reloadBuildings();
  const V = map.hf.verts;
  history.push({
    kind: 'region', rect,
    before: { h: copyRect(before.h, V, rect), base: copyRect(before.base, V, rect), features: copyRect(before.features, V, rect), trees: before.trees, buildings: before.buildings },
    after: { h: copyRect(map.hf.h, V, rect), base: copyRect(map.surface.base, V, rect), features: copyRect(map.surface.features, V, rect), trees: map.trees, buildings: map.buildings.map(b => ({ ...b })) },
  });
  view.rebuildWater();
  markDirty();
}

// Level the ground for a building and clear trees under it. Returns the changed rect.
function settle(def) {
  if (isLink(def.type)) return map.hf.rect(def.x, def.z, 1);      // links stand on their own legs (v138)
  if (def.type !== 'bridge') flattenFootprint(map.hf, def);
  const fp = blueprint(def).footprint, R = Math.hypot(fp.hw, fp.hd) + 3;
  view.forest.removeNear(def.x, def.z, def.type === 'bridge' ? 0 : Math.hypot(fp.hw, fp.hd) + 1.8);   // + canopy
  map.trees = view.forest.snapshot();
  return map.hf.rect(def.x, def.z, R);
}
const union = (a, b) => !a ? b : { i0: Math.min(a.i0, b.i0), j0: Math.min(a.j0, b.j0), i1: Math.max(a.i1, b.i1), j1: Math.max(a.j1, b.j1) };

// A landing pad at map building index i with nothing on it yet: { x, z, rot, y } where a ship stands on it.
function padSpot(i, self = -1) {
  const d = map.buildings[i];
  if (!d || PAD_TOP[d.type] === undefined) return null;
  if (map.buildings.some((o, k) => k !== self && SPACECRAFT.includes(o.type) && Math.hypot(o.x - d.x, o.z - d.z) < 2)) return null;
  return { x: d.x, z: d.z, rot: d.rot || 0, y: view.buildings.list[i].y + PAD_TOP[d.type] };
}

// Links (v138): a catwalk, conduit or pipe gantry from one building to another, two taps.
const LINK_ERR = { same: 'Pick two different buildings', short: 'Those buildings are too close to join', long: 'Those buildings are too far apart to join (60 at most)' };
function linkTap(hit) {
  if (hit < 0 || isLink(map.buildings[hit].type)) { state.linkFrom = null; status('Tap a building to start the link'); $('hint').textContent = HINTS[state.tool]; return; }
  if (state.linkFrom == null || state.linkFrom === hit || !map.buildings[state.linkFrom]) {
    state.linkFrom = state.linkFrom === hit ? null : hit;
    if (state.linkFrom != null) { select(hit); $('hint').textContent = HINTS.linkNext; } else $('hint').textContent = HINTS[state.tool];
    return;
  }
  const a = { ...map.buildings[state.linkFrom], y: view.buildings.list[state.linkFrom].y }, b = { ...map.buildings[hit], y: view.buildings.list[hit].y };
  const def = planLink(map.hf, state.tool, a, b);
  state.linkFrom = null;
  $('hint').textContent = HINTS[state.tool];
  if (def.error) { status(LINK_ERR[def.error]); return; }
  editBuildings(() => { map.buildings.push(def); return map.hf.rect(def.x, def.z, 1); });
  select(map.buildings.length - 1);
  status(`${BUILDING_NAMES[def.type]} built (${Math.round(def.len)} long)`);
}

function buildingTap(x, z) {
  const hit = view.buildings.at(x, z);
  if (LINKS.includes(state.tool)) { linkTap(hit >= 0 ? hit : view.buildings.at(x, z)); return; }
  // A spacecraft tool on an empty landing pad: set the ship down in the middle of the pad, lined up with it.
  const spot = SPACECRAFT.includes(state.tool) && hit >= 0 ? padSpot(hit) : null;
  if (spot) {
    const def = { type: state.tool, ...spot };
    editBuildings(() => { map.buildings.push(def); return map.hf.rect(def.x, def.z, 1); });
    select(map.buildings.length - 1);
    status(`${BUILDING_NAMES[def.type]} set down on the landing pad`);
    return;
  }
  if (hit >= 0) { select(hit); return; }
  const pick = RANDOM_TOOLS[state.tool];
  let def = pick ? { type: pick[Math.floor(Math.random() * pick.length)], x, z, rot: Math.floor(Math.random() * 24) * Math.PI / 12 }
    : { type: state.tool, x, z, rot: state.rot || 0 };
  if (pick) status(`Random: ${BUILDING_NAMES[def.type]}`);
  if (state.tool === 'bridge') {
    def = fitBridge(map.hf, view.water, x, z);
    if (!def) { status('Tap on a river to place a bridge'); return; }
  }
  editBuildings(() => { const r = settle(def); map.buildings.push(def); return r; });
  select(map.buildings.length - 1);
}

function rotateSelected(dir) {
  state.rot = ((state.rot || 0) + dir * Math.PI / 12);
  if (selected < 0) { select(-1); return; }
  const old = map.buildings[selected];
  let def = { ...old, rot: (old.rot || 0) + dir * Math.PI / 12 };
  if (def.type === 'bridge') def = keepWidth(fitBridge(map.hf, view.water, old.x, old.z, def.rot), old);
  const i = selected;
  editBuildings(() => { map.buildings[i] = def; return settle(def); });
  select(i);
}
// Live preview while dragging / turning (no levelling until the edit is committed).
function preview(i, def) {
  map.buildings[i] = def;
  view.reloadBuildings();
  select(i);
}
function dragBuilding(cx, cy) {
  const g = state.drag, p = groundAt(cx, cy);
  if (!p) return;
  const old = map.buildings[g.i];
  let def = { ...old, x: p.x + g.dx, z: p.z + g.dz };
  if (def.type === 'bridge') def = keepWidth(fitBridge(map.hf, view.water, def.x, def.z, old.rot), old);
  preview(g.i, def);
}
function endDrag() {
  const g = state.drag;
  state.drag = null;
  const d0 = g.before.buildings[g.i], d = map.buildings[g.i];
  if (Math.hypot(d.x - d0.x, d.z - d0.z) < 0.01) return;
  g.before.rect = map.hf.rect(d0.x, d0.z, 14);
  if (SPACECRAFT.includes(d.type)) {
    // A ship dropped on an empty landing pad stands on it; anywhere else, on the ground.
    const pad = map.buildings.findIndex((o, k) => k !== g.i && PAD_TOP[o.type] !== undefined && Math.hypot(o.x - d.x, o.z - d.z) < blueprint(o).footprint.hd * 0.7);
    const spot = pad >= 0 ? padSpot(pad, g.i) : null;
    if (spot) { map.buildings[g.i] = { ...d, ...spot }; editBuildings(() => map.hf.rect(spot.x, spot.z, 1), g.before); select(g.i); return; }
    delete d.y;
  }
  editBuildings(() => settle(d), g.before);
  select(g.i);
}

// ---------- Arrow tool: select a building, bridge, wall or tree; drag it to move it; Delete removes it ----------
let selTree = -1;
const treeRing = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd23a, depthTest: false }));
treeRing.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CURSOR_PTS * 3), 3));
treeRing.renderOrder = 21; treeRing.frustumCulled = false; treeRing.visible = false;
view.scene.add(treeRing);
function selectTree(i) {
  selTree = i;
  const t = view.forest.trees[i];
  treeRing.visible = !!t;
  if (t) {
    if (selected >= 0) select(-1);
    if (selMarker) selectMarker(null);
    const r = 1.2 + t.s * 0.9, pos = treeRing.geometry.attributes.position.array;
    for (let n = 0; n < CURSOR_PTS; n++) {
      const a = n / CURSOR_PTS * Math.PI * 2, px = t.x + Math.cos(a) * r, pz = t.z + Math.sin(a) * r;
      pos[n * 3] = px; pos[n * 3 + 1] = map.hf.heightAt(px, pz) + 0.3; pos[n * 3 + 2] = pz;
    }
    treeRing.geometry.attributes.position.needsUpdate = true;
    $('hint').textContent = HINTS.treeSel;
    $('bname').textContent = 'Tree';
    $('bdel').classList.remove('dis');
  } else if (state.tool === 'arrow' && selected < 0 && !selMarker) $('hint').textContent = HINTS.arrow;
  updatePanel();
}

// ---------- HQs and capture points (Select tool) ----------
// selMarker: { kind: 'playerHQ' | 'enemyHQ' | 'capture', index } or null (declared with the other selections).
const MARKER_NAMES = { playerHQ: 'Player HQ', enemyHQ: 'Enemy HQ' };
const markerPos = m => m.kind === 'capture' ? map.markers.capturePoints[m.index] : map.markers[m.kind];
function ringAt(x, z, r) {
  const pos = treeRing.geometry.attributes.position.array;
  for (let n = 0; n < CURSOR_PTS; n++) {
    const a = n / CURSOR_PTS * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    pos[n * 3] = px; pos[n * 3 + 1] = map.hf.heightAt(px, pz) + 0.4; pos[n * 3 + 2] = pz;
  }
  treeRing.geometry.attributes.position.needsUpdate = true;
  treeRing.visible = true;
}
function selectMarker(m) {
  selMarker = m && markerPos(m) ? m : null;
  if (selMarker) {
    if (selected >= 0) select(-1);
    if (selTree >= 0) { selTree = -1; }
    const p = markerPos(selMarker);
    ringAt(p.x, p.z, selMarker.kind === 'capture' ? 8.6 : 7);
    $('hint').textContent = HINTS.markerSel;
    $('bname').textContent = selMarker.kind === 'capture' ? `Capture point ${selMarker.index + 1}` : MARKER_NAMES[selMarker.kind];
    $('bdel').classList.remove('dis');
  } else {
    if (selTree < 0) treeRing.visible = false;
    if (state.tool === 'arrow' && selected < 0 && selTree < 0) $('hint').textContent = HINTS.arrow;
  }
  updatePanel();
}
// The HQ or capture point under a ground point, or null.
function pickMarker(p) {
  if (!p) return null;
  const M = map.markers;
  for (const kind of ['playerHQ', 'enemyHQ']) if (M[kind] && Math.hypot(M[kind].x - p.x, M[kind].z - p.z) < 6.5) return { kind };
  let best = null, bd = 5;
  M.capturePoints.forEach((c, index) => { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = { kind: 'capture', index }; } });
  return best;
}
function setMarkerPos(m, x, z) {
  const M = map.markers, next = { playerHQ: M.playerHQ, enemyHQ: M.enemyHQ, capturePoints: [...M.capturePoints] };
  if (m.kind === 'capture') next.capturePoints[m.index] = { x, z }; else next[m.kind] = { x, z };
  map.markers = next;
  view.markers.move(m.kind, m.index, x, z);
}
function dragMarker(cx, cy) {
  const g = state.markerDrag, p = groundAt(cx, cy);
  if (!p) return;
  setMarkerPos(g.m, p.x + g.dx, p.z + g.dz);
  selectMarker(g.m);
}
function endMarkerDrag() {
  const g = state.markerDrag;
  state.markerDrag = null;
  const now = markerPos(g.m);
  if (!now || Math.hypot(now.x - g.x0, now.z - g.z0) < 0.01) return;
  history.push({ kind: 'markers', before: g.before, after: map.markers });
  markDirty();
}
function deleteMarker(m) {
  const before = map.markers, M = map.markers, next = { playerHQ: M.playerHQ, enemyHQ: M.enemyHQ, capturePoints: [...M.capturePoints] };
  if (m.kind === 'capture') next.capturePoints.splice(m.index, 1); else next[m.kind] = null;
  map.markers = next;
  view.markers.set(map.markers);
  history.push({ kind: 'markers', before, after: map.markers });
  selectMarker(null);
  markDirty();
}
// The building panel: always with a building tool; with the Arrow, only while something is selected (a tree gets
// just its name and Delete).
function updatePanel() {
  const t = state.tool, tree = t === 'arrow' && (selTree >= 0 || !!selMarker), show = BUILD_TOOLS.has(t) || (t === 'arrow' && (selected >= 0 || tree));
  $('bpanel').style.display = show ? 'flex' : 'none';
  document.body.classList.toggle('bpanel-on', show);
  for (const id of ['brotL', 'brotR']) $(id).style.display = tree ? 'none' : '';
  $('bangle').parentElement.style.display = tree ? 'none' : '';
  $('bfill').style.display = t === 'arrow' ? 'none' : '';
}
// What is under a screen point: { building: index } or { tree: index } or null. Buildings by their pieces (so a
// bridge over water or a thin wall can be picked), then by footprint; trees within a finger's width of the ground
// point.
function pickObject(cx, cy, p) {
  const hit = view.pickBuilding(cx, cy);
  if (hit) return { building: view.buildings.pieces[hit.piece].b };
  if (!p) return null;
  const b = view.buildings.at(p.x, p.z);
  if (b >= 0) return { building: b };
  let best = -1, bd = Infinity;
  for (const i of view.forest.near(p.x, p.z, 3)) {
    const t = view.forest.trees[i], d = Math.hypot(t.x - p.x, t.z - p.z);
    if (d < Math.max(1.6, t.s * 1.4) && d < bd) { bd = d; best = i; }
  }
  return best >= 0 ? { tree: best } : null;
}
function arrowTap(cx, cy, p) {
  const mk = pickMarker(p);
  if (mk) { selectMarker(mk); return; }
  const o = pickObject(cx, cy, p);
  if (o?.building !== undefined) select(o.building);
  else if (o?.tree !== undefined) selectTree(o.tree);
  else { select(-1); selectTree(-1); selectMarker(null); }
}
// A one-finger press on an object: select it and drag it.
function arrowPress(cx, cy, p) {
  const mk = pickMarker(p);
  if (mk) {
    selectMarker(mk);
    const q = markerPos(mk);
    state.markerDrag = { m: mk, dx: q.x - p.x, dz: q.z - p.z, x0: q.x, z0: q.z, before: map.markers };
    return;
  }
  const o = pickObject(cx, cy, p);
  if (o?.building !== undefined) {
    select(o.building);
    const d = map.buildings[o.building];
    state.drag = { i: o.building, dx: d.x - p.x, dz: d.z - p.z, before: buildingSnapshot(), cx, cy };
  } else if (o?.tree !== undefined) {
    selectTree(o.tree);
    const t = view.forest.trees[o.tree];
    state.treeDrag = { i: o.tree, dx: t.x - p.x, dz: t.z - p.z, x0: t.x, z0: t.z, before: view.forest.snapshot() };
  }
}
function dragTree(cx, cy) {
  const g = state.treeDrag, p = groundAt(cx, cy), t = view.forest.trees[g.i];
  if (!p || !t) return;
  t.x = p.x + g.dx; t.z = p.z + g.dz;
  view.forest.reindex(); view.forest.allChanged = true;
  selectTree(g.i);
}
function treeEdit(before, x, z) {
  map.trees = view.forest.snapshot();
  const V = map.hf.verts, r = map.hf.rect(x, z, 2);
  history.push({ kind: 'region', rect: r,
    before: { h: copyRect(map.hf.h, V, r), base: copyRect(map.surface.base, V, r), features: copyRect(map.surface.features, V, r), trees: before },
    after: { h: copyRect(map.hf.h, V, r), base: copyRect(map.surface.base, V, r), features: copyRect(map.surface.features, V, r), trees: map.trees } });
  markDirty();
}
function endTreeDrag() {
  const g = state.treeDrag, t = view.forest.trees[g.i];
  state.treeDrag = null;
  if (!t || Math.hypot(t.x - g.x0, t.z - g.z0) < 0.01) return;
  treeEdit(g.before, t.x, t.z);
}
function deleteTree(i) {
  const t = view.forest.trees[i];
  if (!t) return;
  const before = view.forest.snapshot();
  map.trees = before.filter((_, k) => k !== i);
  view.reloadTrees();
  selectTree(-1);
  treeEdit(before, t.x, t.z);
}

// Angle slider: turns the selected building live (or sets the angle for new buildings); one undo step on release.
let angleBefore = null;
$('bangle').addEventListener('input', () => {
  const r = +$('bangle').value * Math.PI / 180;
  state.rot = r;
  if (selected < 0) { $('bname').textContent = `New: ${deg(r)}°`; return; }
  angleBefore ||= buildingSnapshot();
  const old = map.buildings[selected];
  let def = { ...old, rot: r };
  if (def.type === 'bridge') def = keepWidth(fitBridge(map.hf, view.water, old.x, old.z, r), old);
  preview(selected, def);
});
$('bangle').addEventListener('change', () => {
  if (selected < 0 || !angleBefore) { angleBefore = null; return; }
  const i = selected, before = angleBefore;
  angleBefore = null;
  editBuildings(() => settle(map.buildings[i]), before);
  select(i);
});

$('brotL').addEventListener('pointerup', () => rotateSelected(1));
$('brotR').addEventListener('pointerup', () => rotateSelected(-1));
$('bdel').addEventListener('pointerup', () => {
  if (selMarker) { deleteMarker(selMarker); return; }
  if (selTree >= 0) { deleteTree(selTree); return; }
  if (selected < 0) return;
  const i = selected;
  editBuildings(() => { map.buildings.splice(i, 1); return null; });
  select(-1);
});
$('bfill').addEventListener('pointerup', () => {
  const add = fillLots(map.hf, map.surface, map.buildings);
  if (!add.length) { status('No empty building areas (red on the feature map) to fill'); return; }
  editBuildings(() => { let r = null; for (const d of add) { r = union(r, settle(d)); map.buildings.push(d); } return r; });
  status(`Placed ${add.length} buildings`);
});

// Mouse hover shows the brush cursor.
$('view').addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || !BRUSH_TOOLS.has(state.tool)) return;
  const p = groundAt(e.clientX, e.clientY);
  if (p) placeCursor(p.x, p.z, state.size); else cursor.visible = false;
});

// ---------- autosave (survives Safari reloading the tab) ----------
let saveTimer = null;
function markDirty() {
  state.dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(autosave, 1200);
}
async function autosave() {
  const ok = await saveMapStorage(AUTOSAVE_KEY, map);
  status(ok ? 'Autosaved' : 'Autosave failed (storage full?)');
}

// ---------- dialogs ----------
function openDialog(id) { $(id).classList.add('open'); }
function closeDialogs() { document.querySelectorAll('.dialog').forEach(d => d.classList.remove('open')); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('pointerup', closeDialogs));

// New
$('btnNew').addEventListener('pointerup', () => { pickTileset(map.meta?.tileset || 'farm'); openDialog('dlgNew'); });
// (v95: also from the list of maps the editor opens with)
$('btnOpenNew').addEventListener('pointerup', () => { closeDialogs(); pickTileset(map.meta?.tileset || 'farm'); openDialog('dlgNew'); });
// Tile set (v96): chosen first; the new map keeps it (meta.tileset).
let newTileset = 'farm';
const TILESET_NOTES = {
  farm: 'Country Farmland: green grass, trees and forests, rivers and lakes of water, farms.',
  moon: 'Moonscape: grey moon ground, no trees, no farms; rivers are dry canyons with cliff walls, bridged where roads cross.',
  desert: 'Desert: sand and stony ground, no trees, no farms; rivers are dry canyons with cliff walls, bridged where roads cross.',
};
function pickTileset(t) {
  newTileset = TILESETS[t] ? t : 'farm';
  document.querySelectorAll('#newTileset [data-tileset]').forEach(b => b.classList.toggle('on', b.dataset.tileset === newTileset));
  $('newTilesetNote').textContent = TILESET_NOTES[newTileset];
}
document.querySelectorAll('#newTileset [data-tileset]').forEach(b => b.addEventListener('pointerup', () => pickTileset(b.dataset.tileset)));
// A new map of the chosen tile set: the generators read the live tile set (config.js), so it is set first.
function newMap(make) {
  setTileset(newTileset);
  let m;
  try { m = make(); } catch (e) { setTileset(map.meta?.tileset); throw e; }
  m.meta = { ...(m.meta || {}), tileset: newTileset };
  return m;
}
// Map size (v72): Small is 3/4 of the Medium map across (v128; was half), Large double (MAP_SIZES).
let newSize = 'medium';
const SIZE_NOTES = {
  small: 'Small: 192 x 192. A quick fight.',
  medium: 'Medium: 256 x 256, the usual size.',
  large: 'Large: 512 x 512. Four times the ground of Medium: slower to load and heavier on the iPad.',
};
function pickSize(s) {
  newSize = s;
  document.querySelectorAll('#newSize [data-size]').forEach(b => b.classList.toggle('on', b.dataset.size === s));
  $('newSizeNote').textContent = SIZE_NOTES[s];
}
document.querySelectorAll('#newSize [data-size]').forEach(b => b.addEventListener('pointerup', () => pickSize(b.dataset.size)));
pickSize('medium');
$('btnNewFlat').addEventListener('pointerup', () => { closeDialogs(); replaceMap(newMap(() => blankMap('New map', MAP_SIZES[newSize])), 'New map'); });
$('btnNewRandom').addEventListener('pointerup', () => {
  closeDialogs();
  status('Making a random map…');
  setTimeout(() => {                                    // (let the message show first: it takes a moment)
    const m = newMap(() => randomMap(undefined, 'Random map', MAP_SIZES[newSize]));
    replaceMap(m, `Random map (seed ${m.meta.random})`);
  }, 30);
});

$('btnNewLayout').addEventListener('pointerup', () => {
  closeDialogs();
  status('Making a random layout…');
  setTimeout(() => {
    const m = newMap(() => randomLayout(undefined, 'Random layout', MAP_SIZES[newSize]));
    replaceMap(m, `Random layout (seed ${m.meta.random})`);
  }, 30);
});

// Open: a map saved in this browser ("Save to game"), a built-in one, or a map file from the device.
// Coming from the title screen (?pick) it opens by itself, so a map is chosen first.
async function showOpen(first = false) {
  const list = $('mapList');
  list.textContent = 'Loading list…';
  $('openTitle').textContent = first ? 'Which map?' : 'Open a map';
  $('openClose').textContent = first ? `Keep editing "${map.name}"` : 'Cancel';
  openDialog('dlgOpen');
  try {
    const saved = await listLibrary().catch(() => []), builtIn = await listMaps().catch(() => []);
    list.textContent = '';
    const add = (name, sub, load) => {
      const b = document.createElement('div');
      b.className = 'btn';
      b.innerHTML = name.replace(/</g, '&lt;') + (sub ? `<span class="sub">${sub}</span>` : '');
      b.addEventListener('pointerup', async () => {
        closeDialogs();
        try { replaceMap(await load(), `Opened ${name}`); } catch (e) { alert(e.message); }
      });
      list.appendChild(b);
    };
    for (const m of saved) add(m.name, 'saved', async () => deserializeMap(await loadFromLibrary(m.id)));
    for (const m of builtIn) add(m.name, 'built-in', () => loadMapUrl(`maps/${m.id}.json`));
    if (!list.children.length) list.textContent = 'No maps saved yet.';
  } catch (e) { list.textContent = `Could not list maps: ${e.message}`; }
}
$('btnOpen').addEventListener('pointerup', () => showOpen());
if (params.has('pick')) { showOpen(true); window.history.replaceState(null, '', location.pathname); }
$('fileMap').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  closeDialogs();
  try { replaceMap(await loadMapFile(f), `Opened ${f.name}`); } catch (err) { alert(err.message); }
});

// Save: to the game (this browser's map library, listed under New Game) or as a file.
$('btnSave').addEventListener('pointerup', () => { $('saveMsg').textContent = ''; openDialog('dlgSave'); });
$('btnSaveGame').addEventListener('pointerup', async () => {
  try {
    const r = await saveToLibrary(await serializeMap(map), map.name);
    $('saveMsg').textContent = `Saved "${map.name}" to the game${r.replaced ? ' (replacing the earlier copy)' : ''}. Pick it under New Game.`;
    status(`Saved "${map.name}" to the game`);
  } catch (e) { $('saveMsg').textContent = `Could not save: ${e.message}`; }
});
$('btnDownload').addEventListener('pointerup', async () => {
  const json = await serializeMap(map);
  const slug = (map.name || 'map').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map';
  downloadJSON(json, `${slug}.json`);
  status(`Saved ${slug}.json`);
});

// Import images
const imp = { height: null, features: null };
$('keyList').innerHTML = FEATURE_KEYS.map(k => {
  const c = k.colors[0];
  const hex = '#' + c.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `<span><span class="sw" style="background:${hex}"></span>${hex}</span><span>${k.label}</span>`;
}).join('') + '<span>other</span><span>Open ground</span>';
$('btnImport').addEventListener('pointerup', () => { $('impReport').textContent = ''; openDialog('dlgImport'); });
for (const [id, key, label] of [['fileHeight', 'height', 'nameHeight'], ['fileFeatures', 'features', 'nameFeatures']]) {
  $(id).addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      imp[key] = await decodeImage(f);
      $(label).textContent = `${f.name} (${imp[key].width} × ${imp[key].height})`;
    } catch (err) { imp[key] = null; $(label).textContent = err.message; }
  });
}
$('btnDoImport').addEventListener('pointerup', () => {
  if (!imp.height && !imp.features) { $('impReport').textContent = 'Choose at least one image.'; return; }
  const r = importImages({
    heightImg: imp.height, featureImg: imp.features,
    maxHeight: +$('impMaxHeight').value || 30, maxDepth: +$('impMaxDepth').value || 0,
  });
  replaceMap({ ...r, name: map.name === 'Untitled' ? 'Imported map' : map.name }, 'Imported images');
  const rep = r.report;
  $('impReport').innerHTML = `Imported: ${rep.markers.capturePoints} capture points, player HQ ${rep.markers.playerHQ ? 'found' : 'missing'}, ` +
    `enemy HQ ${rep.markers.enemyHQ ? 'found' : 'missing'}.` + rep.warnings.map(w => `<br><span class="warn">⚠ ${w}</span>`).join('');
  state.lastImportReport = rep;
  if (!rep.warnings.length) closeDialogs();
});

// Main Menu: save the map to the game (this browser's map library), then back to the title screen.
$('btnMainMenu').addEventListener('pointerup', async () => {
  status('Saving…');
  clearTimeout(saveTimer);
  try {
    await saveMapStorage(AUTOSAVE_KEY, map);
    await saveToLibrary(await serializeMap(map), map.name);
  } catch (e) { alert(`Could not save the map: ${e.message}`); return; }
  location.href = 'index.html';
});

// Test: hand the map to the game through localStorage and open it.
$('btnTest').addEventListener('pointerup', async () => {
  status('Starting test…');
  clearTimeout(saveTimer);
  const ok = await saveMapStorage([TEST_KEY, AUTOSAVE_KEY], map);
  if (!ok) { alert('Could not hand the map to the game (browser storage full or blocked).'); return; }
  location.href = 'index.html?map=@test';
});

// ---------- loop ----------
let lastT = performance.now();
function frame(now) {
  const dt = Math.min((now - lastT) / 1000, 0.1);
  lastT = now;
  paintStep(dt);
  if (state.stroke) placeCursor(state.stroke.x, state.stroke.z, state.size);
  else if (BRUSH_TOOLS.has(state.tool) && cursor.visible && !matchMedia('(hover: hover)').matches) cursor.visible = false;
  view.update(dt);
  view.render();
  debug.frame(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
selectTool('raise');
applyTileset();                                         // (v96: the opened map's tile set: Moonscape hides the tree and farm tools)
history.onChange();

// ---------- test hook ----------
window.__editor = {
  mobile,
  version: VERSION, config, THREE, view, history, state,
  get map() { return map; },
  selectTool, openCat, toolCat, undo, redo, replaceMap, autosave, buildingTap, rotateSelected, get selected() { return selected; }, select, selectMarker, get selMarker() { return selMarker; },
  get selectedTree() { return selTree; }, selectTree, arrowTap, arrowPress, deleteTree,
  paintStep, endStroke, beginStroke, rts,
  ready: true,
};
