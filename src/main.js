// Game bootstrap and main loop.
// Loads a map (?map=<name> from maps/, ?map=@test from the editor, ?map=@procedural), then plays a match on it:
// both HQs, an economy, capture points and the enemy AI (CLAUDE.md §9). With ?sandbox (or a map without both
// HQs) it is the combat sandbox instead: your squad, test enemy squads and the test weapons, no AI.
import * as NAMES from './units/names.js';
import * as THREE from 'three';
import { VERSION } from './version.js';
import * as config from './config.js';
import { SIM } from './config.js';
import { createView } from './view.js';
import { loadMapUrl, loadMapStorage, proceduralMap, snapshot, restore, reloadFresh, clearFreshReload, TEST_KEY } from './maps/loader.js';
import { Effects, SHOT_TRAIL } from './combat/effects.js';
import { Damage } from './combat/damage.js';
import { DebugOverlay } from './ui/debug.js';
import { NavGrid, NAV_CLASSES } from './nav/navgrid.js';
import { Movers } from './units/movers.js';
import { Units } from './units/units.js';
import { MechView } from './units/mech.js';
import { Commander } from './ui/command.js';
import { Match } from './game/match.js';
import { EnemyAI } from './ai/enemy.js';
import { Hud } from './ui/hud.js';
import { Minimap } from './ui/minimap.js';
import { Groups } from './ui/groups.js';
import { Workshop } from './ui/workshop.js';
import { variantsOf } from './units/variants.js';
import { MAP_SIZE, setMapSize, setTileset, BUILD, BUILD_KEYS, buildName, TERRAIN, TURRET_TYPE, MAP_SIZES, LONG_MAP, TILESETS, LANDING, HOME_SHIP_TYPE, CAMERA } from './config.js';
import { DECK } from './world/bridging.js';
import { randomLayout } from './maps/layout.js';
import { rng } from './maps/random.js';
import { Construction } from './world/construction.js';
import { SandbagView } from './world/sandbagview.js';
import { initMobileMode } from './ui/mobile.js';
import { Vision } from './game/vision.js';
import { StatsEditor } from './ui/stats.js';
import { FogView } from './world/fogview.js';
import { Decals } from './world/decals.js';
import { captureSave, applySave, checkSave, saveMap, saveFileName, stashSave, takeStash, clearStash, captureWorld, applyWorld, applyWorldLate } from './game/savegame.js';
import { downloadJSON } from './maps/loader.js';
import { HelpPage } from './ui/help.js';
import { Smoke } from './combat/smoke.js';
import { listLibrary, loadFromLibrary, saveToLibrary, deleteFromLibrary } from './maps/library.js';
import { deserializeMap, serializeMap } from './maps/format.js';
import { listMaps, loadMapFile, blankMap } from './maps/loader.js';
import { Spawner } from './ui/spawner.js';
import { buildConsole } from './ui/console.js';
import { ContextArea } from './ui/context.js';
import { Thumbs } from './ui/thumbs.js';
import { initDifficulty, storedDifficulty } from './ui/difficulty.js';
import { initTactics, storedTactics } from './ui/tactics.js';
import { storedFactions } from './ui/faction.js';
import { SetupScreen } from './ui/setup.js';
import { CampaignScreen, battleQuery, showDebrief } from './ui/campaign.js';
import { loadCampaign, saveCampaign, registerVets, vetKey, entryOf, keepable, afterBattle, worldKey } from './game/campaign.js';
import { Dropship } from './game/dropship.js';
import { DropshipView } from './world/dropshipview.js';
import { siteNear, intoHalf, landingZone, zoneView } from './game/landing.js';
import { roofOf } from './game/hideout.js';

// ---------- version label (warns if index.html and the JS are from different builds) ----------
const htmlBuild = document.querySelector('meta[name="build"]')?.content;
const verEl = document.getElementById('ver');
verEl.textContent = VERSION;
if (htmlBuild && htmlBuild !== VERSION) {
  verEl.textContent = `${VERSION} (page ${htmlBuild}: stale cache, reload)`;
  verEl.classList.add('stale');
}

const loading = document.getElementById('loading');
function fatal(msg) {
  const f = document.getElementById('fatal');
  f.style.display = 'flex';
  f.textContent = msg;
  loading.style.display = 'none';
}

// ---------- which map ----------
const params = new URLSearchParams(location.search);
// ?resume: a saved game handed over by "Load Game" (stashed in IndexedDB before the page reloaded);
// ?continue: the game left with Main Menu (kept in the browser), from Continue Game.
let resumeSave = null;
if (params.has('resume') || params.has('continue')) {
  try { const text = await takeStash(params.has('continue') ? 'continue' : 'resume'); if (text) resumeSave = checkSave(JSON.parse(text)); } catch (e) { console.warn('Saved game:', e.message); }
}
const mapParam = resumeSave ? resumeSave.mapId || 'sample' : params.get('map') || 'sample';
const fromEditor = mapParam === '@test';
// The Testing Area (v77, title screen): the same game on a generic map (a random map from a fixed seed, the same every
// time), where new things are tried before they go into the real game.
const testArea = mapParam === '@testarea';
if (testArea) { verEl.textContent += ' · Testing Area'; document.body.classList.add('testarea'); }
// The command console along the bottom (v80-81 in the Testing Area, every game since v82): body.cui.
document.body.classList.add('cui'); buildConsole();
let consoleCtx = null;            // (the console's context area, ui/context.js)   // (v80: the new bottom console, tried here first)
const wantSandbox = resumeSave ? resumeSave.sandbox : params.has('sandbox');
// Campaign Mode (v127, game/campaign.js): a battle for one of the planet's regions (?campaign=<region id>; a saved
// game of one brings its own). Its veterans (the roster when the battle began) are unit types of their own, made
// before the match and its build buttons.
const campaignBattle = resumeSave ? resumeSave.campaign || null : params.has('campaign') ? (() => {
  const c = loadCampaign(), id = +params.get('campaign');
  return c?.regions[id] ? { region: id, name: c.regions[id].name, seed: c.seed, vets: c.roster.map(v => ({ ...v })) } : null;
})() : null;
const vetKeys = campaignBattle ? registerVets(campaignBattle.vets) : [];
if (campaignBattle) verEl.textContent += ` · ${campaignBattle.name}`;

async function loadChosenMap() {
  if (resumeSave) return saveMap(resumeSave);
  if (mapParam === '@procedural') return proceduralMap();
  if (mapParam === '@random') {
    // Random Map (v104, New Game): a random layout on a random tile set, of the size the player picked (Long: a
    // strip the Medium map's width and the Large map's length, LONG_MAP). Made here; saved games keep it.
    const sz = params.get('size') in MAP_SIZES || params.get('size') === 'long' ? params.get('size') : 'medium';
    const seed = (+params.get('seed') >>> 0) || Math.floor(Math.random() * 1e9), R = rng(seed + 31);
    const sets = Object.keys(TILESETS), pickTs = sets[Math.floor(R() * sets.length) % sets.length], ts = TILESETS[params.get('ts')] ? params.get('ts') : pickTs;   // (?ts: a campaign region's own, v127)
    const size = sz === 'long' ? LONG_MAP.size : MAP_SIZES[sz], width = sz === 'long' ? LONG_MAP.width : size;
    loading.textContent = 'Making a random map…';
    await new Promise(r => setTimeout(r, 30));          // (let the message show)
    setTileset(ts); setMapSize(size, width);
    const m = randomLayout(seed, 'Random map', size, width);
    m.meta.randomMap = sz;
    return deserializeMap(await serializeMap(m));
  }
  if (testArea) {
    // (v88: a plain flat map, HQs at either end, three capture points across the middle; v77-87: a random map)
    const m = blankMap('Testing Area', 256);
    m.markers.playerHQ = { x: 0, z: 90 }; m.markers.enemyHQ = { x: 0, z: -90 };
    m.markers.capturePoints = [{ x: -60, z: 0 }, { x: 0, z: 0 }, { x: 60, z: 0 }];
    return deserializeMap(await serializeMap(m));
  }
  if (mapParam.startsWith('@saved:')) return deserializeMap(await loadFromLibrary(mapParam.slice(7)));   // saved from the editor
  if (fromEditor) {
    const m = await loadMapStorage(TEST_KEY);
    if (!m) throw new Error('No map from the editor was found. Open the editor and press Test again.');
    return m;
  }
  if (!/^[\w-]+$/.test(mapParam)) throw new Error(`Bad map name "${mapParam}"`);
  return loadMapUrl(`maps/${mapParam}.json`);
}

let map;
try {
  map = await loadChosenMap();
  setMapSize(map.hf.size, map.hf.hx * 2);   // small, medium, large (v72) or Long (v104): everything below sizes itself from MAP_SIZE
  setTileset(map.meta?.tileset);    // Country Farmland or Moonscape (v96)
  // Your HQ (v75; v115 chosen on the New Game screen): ?hq=1 is the map's other one. The markers are swapped before
  // anything is made with them, so the match and a save follow. (A saved game's map has them as they were.)
  if (params.get('hq') === '1' && !resumeSave && map.markers.playerHQ && map.markers.enemyHQ) {
    const m = map.markers; [m.playerHQ, m.enemyHQ] = [m.enemyHQ, m.playerHQ];
  }
} catch (e) {
  if (reloadFresh(e)) { loading.textContent = 'Updating to the latest version…'; await new Promise(() => {}); }
  fatal(`Could not load the map: ${e.message}`);
  await new Promise(() => {});     // stop here; the message stays on screen
}
clearFreshReload();
loading.style.display = 'none';
const pristine = snapshot(map);   // matches never modify the map file: Reset restores this copy

// Editor button: back to the editor (with this map if it came from there).
// (Shown only when testing a map from the editor, and in the sandbox; otherwise the editor is on the title screen.)
const btnEditor = document.getElementById('btnEditor');
btnEditor.textContent = fromEditor ? '◀ Editor' : 'Editor';
btnEditor.style.display = fromEditor || wantSandbox ? '' : 'none';
btnEditor.addEventListener('pointerup', () => {
  location.href = fromEditor ? 'editor.html' : `editor.html?map=${encodeURIComponent(mapParam)}`;
});
document.getElementById('mapname').textContent = map.name;

// ---------- view ----------
const canvas = document.getElementById('view');
const view = createView(canvas, map);
const { renderer, scene, camera, rts } = view;
const { hf, surface } = map;
const heightAt = view.heightAt;
// Start looking at the player HQ if the map has one (from behind it, toward the enemy's).
function lookFromHQ() {
  const P = map.markers.playerHQ, E = map.markers.enemyHQ;
  if (!P) return;
  const dx = E ? E.x - P.x : 0, dz = E ? E.z - P.z : -1, d = Math.hypot(dx, dz) || 1;
  rts.target.set(P.x + dx / d * 30, heightAt(P.x + dx / d * 30, P.z + dz / d * 30), P.z + dz / d * 30);
  rts.yaw = Math.atan2(-dx / d, -dz / d);
  rts.update(0);
}
lookFromHQ();

// ---------- effects and damage ----------
const effects = new Effects(scene, (x, z) => hf.heightAt(x, z));
const world = { hf, surface, smoke: new Smoke(hf), get water() { return view.water; }, get forest() { return view.forest; }, get buildings() { return view.buildings; } };
// Crater pictures baked into the ground, and in a match a limit on how deep craters can go.
const decals = new Decals(renderer, `assets/craters.png?${VERSION}`, `assets/rubble.png?${VERSION}`, `assets/scorch.png?${VERSION}`, `assets/forest-scorch.png?${VERSION}`);
decals.patch(view.terrain.material);
world.decals = decals;                   // (v124: diggers paint fresh dirt)
hf.setFloor(TERRAIN.maxDig);
const damage = new Damage({ hf, surface, effects, decals,
  get water() { return view.water; }, get forest() { return view.forest; }, get buildings() { return view.buildings; }, get nav() { return nav; }, get units() { return units; }, get construction() { return construction; } });

// ---------- nav grid and test units (milestone 6) ----------
const nav = new NavGrid(world);
hf.onChange((i0, j0, i1, j1) => nav.markSamples(i0, j0, i1, j1));
let waterHooked = null;
// A Bridging Tank destroyed with its bridge down (v117): its plates fall into the gap (artilleryview.js _fall);
// spray or dust where they land, a moment later.
function bridgeFalls(u) {
  if (u.team === 0) hud.banner('Your Bridging Tank is destroyed: its bridge has fallen', '#ff8a70', 2);
  const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
  for (let a = DECK.front + 1.5, k = 0; a < DECK.s2 + 1; a += 2.2, k++) {
    const x = u.x + fx * a, z = u.z + fz * a, g = hf.heightAt(x, z), wl = view.water?.levelAt?.(x, z) ?? -Infinity, wet = wl > g;
    state.fx.push({ at: state.time + 0.45 + k * 0.08, run: () => {
      if (wet) { effects.smokePuff(x, wl + 0.2, z, 1.4, 0.92); effects.dust(x, wl, z, 0.8); }
      else { effects.dust(x, g + 0.2, z, 1.6); effects.smokePuff(x, g + 0.4, z, 1.2, 0.5); }
    } });
  }
}
function hookWater() { if (waterHooked !== view.water) { waterHooked = view.water; view.water.onChange((i0, j0, i1, j1) => nav.markSamples(i0, j0, i1, j1)); } }
hookWater();
const movers = new Movers(nav);
world.nav = nav;
const units = new Units(world, movers, damage, 7);
// Dev: unit stats editor. Saved changes are applied now, before anything is built or spawned.
let costsReady = false;           // the HUD and Engineer panel exist (set further down)
const stats = new StatsEditor({ units, onChange: () => refreshCosts() });
// Every vehicle in military paint (v79: tried in the Testing Area in v77-78, now the game's look).
const mechView = new MechView(scene, heightAt, { military: true });
mechView.loadModels().catch(e => console.warn('A unit model did not load:', e.message));
// Engineers' construction: walls, turrets, trenches. Paid from the match's credits (free in the sandbox).
const construction = new Construction(world, {
  pay: (team, cost, kind, plan) => {
    if (!match) return true;
    const T = match.teams[team];
    if (kind === 'turret' && !plan?.pad && match.bvLeft(team) < TURRET_TYPE.bv) return 'bv';     // (on an HQ or FOB pad: no BV)
    if (T.credits < cost) return false;
    T.credits -= cost;
    return true;
  },
  refund: (team, amount) => { if (match) { const T = match.teams[team]; T.credits = Math.min(config.ECONOMY.maxCredits, T.credits + amount); } },
  onBuilding: () => view.buildingView.setBuildings(view.buildings),
  allowed: (team, kind) => !match || match.allowsBuild(team, kind),
  enemyDir: team => { const m = map.markers; return m.playerHQ && m.enemyHQ ? Math.sign((team === 0 ? m.enemyHQ.z - m.playerHQ.z : m.playerHQ.z - m.enemyHQ.z)) || -1 : (team === 0 ? -1 : 1); },
});
mechView.construction = construction;
const sandbagView = new SandbagView(scene, heightAt);      // sandbags along trenches and round foxholes
hf.onChange(() => { sandbagView.stale = true; });          // (v131: set on the ground again after every crater)
world.units = units;
const selected = new Set();
let groups = null;            // unit groups (ui/groups.js; set up with the HUD below)
const SQUAD = ['scout', 'assault', 'titan'], START_SQUAD = [...SQUAD, 'builder'];
function spawnSquad(team, x, z, types = SQUAD) {
  return types.map((type, k) => units.spawn(type, team, x + (k - 1) * 7, z));
}
// Match or sandbox.
const sandbox = wantSandbox || !map.markers.playerHQ || !map.markers.enemyHQ;
document.body.classList.toggle('match', !sandbox);
// The player's home dropship (v130, game/landing.js): in a new match (not the Testing Area, a loaded game or a PFL
// side, whose HQ is a building) the player first chooses where it lands, in their landing zone (v133); until then their
// HQ waits at the map's marker, its ground not levelled. (?land=0: no choice, it lands at the marker; tests.)
const landing = { pending: !sandbox && !testArea && !resumeSave && params.get('land') !== '0' && !config.FACTIONS[storedFactions()[0]]?.hideout,
  choosing: false, site: null, zone: null, anim: null, landedT: 99, get hide() { return this.choosing || !!this.anim; } };
let match = null, ai = null;
// Fog of war: on in a match (?fog=0 or the Dev "Fog" button turns it off), off in the sandbox.
const vision = new Vision(world, units, { teams: [0] });
const fogView = new FogView(vision.n);
const fog = { on: !sandbox && !testArea && params.get('fog') !== '0' };      // (the Testing Area starts with it off: v88)
fogView.enabled = fog.on;
const seesEnemy = u => !fog.on || u.team === 0 || vision.sees(0, u);
mechView.shown = u => !(landing.hide && u.team === 0) && (seesEnemy(u) || (u.isStructure && u.known));
mechView.blipped = u => fog.on && u.team !== 0 && !u.isStructure && units.blip(0, u);   // (sensor blips: v74)
mechView.inView = (x, z, explored) => !fog.on || vision.isVisible(0, x, z) || (explored && vision.isExplored(0, x, z));
mechView.factionOf = team => match?.factions?.[team] || 'human';   // (an Insectoid side's Engineers: their own model, v112)
units.factionOf = mechView.factionOf;   // (v119: an Insectoid side's Mech Lab is its Science Academy)
const game = { started: sandbox, endAt: null, hqWarnT: -99, aiOff: testArea };      // (the Testing Area's enemy AI: off to start with, v88)
function resetFog() {
  vision.clear();
  vision.update(Infinity, true);
  fogView.clear();
  fogView.snap(vision);
}
function setFog(on) {
  fog.on = on;
  fogView.enabled = on;
  document.getElementById('btnFog')?.classList.toggle('on', on);
  if (on) resetFog();
}
function clearUnits() {
  for (const u of units.list) movers.remove(u.mover);
  if (groups) { groups.slots = groups.slots.map(() => []); groups.update(); }
  units.list.length = 0; units.structures.length = 0; units.wrecks.length = 0; units.projectiles.list.length = 0; units.events.length = 0;
  world.blockers = [];
  world.smoke.clear();
  selected.clear();
  construction.clear();
}
// A new match: HQs, economy, capture points and the enemy AI (no mechs yet).
// factions: [yours, the enemy's] (v115: chosen on the New Game screen; a saved game brings its own).
// hideouts: a loaded game's PFL HQ buildings ([team] = building index).
function newMatch(factions = storedFactions(), hideouts = null) {
  match = new Match(units, map.markers, { size: MAP_SIZE, difficulty: storedDifficulty(), tactics: storedTactics(), factions, hideouts, noLevel: [landing.pending] });
  // A PFL side (v115): its HQ is a building (one was put down if none stood near its HQ spot), so no HQ model there.
  if (match.addedBuilding) view.buildingView.setBuildings(view.buildings);
  view.markers.setFactions(match.factions);                 // (an Insectoid side's HQ is its hive, v118)
  match.teams.forEach(T => view.markers.showHQ(T.team, !T.hq.hidden && !T.hq.t?.home));   // (your home dropship: drawn by homeView, v130)
  // Turrets ordered but not started yet count against the Battle Value limit too.
  match.pendingBV = team => construction.jobs.filter(j => j.kind === 'turret' && !j.pad && j.team === team && !j.done && !j.structure).length * TURRET_TYPE.bv;
  ai = new EnemyAI(match, 1, { construction });
  return match;
}
// Units at the start: a squad each side in a match (by the HQs), just yours in the sandbox.
function startUnits() {
  clearUnits();
  if (!sandbox) {
    newMatch();
    nav.flush();                                // the HQs block movement before anything spawns
    for (const T of match.teams) {
      // A squad and a Engineer (to put up a Mech Lab and Barracks: only Engineers come from the HQ).
      // (Each side's faction its own: v109, FACTIONS[..].start; the Insectoids have no Infantry.)
      const sq = spawnSquad(T.team, T.rally.x, T.rally.z, config.FACTIONS[match.factions[T.team]].start || START_SQUAD);
      if (T.team === 0) sq.forEach(u => selected.add(u));
    }
    game.endAt = null;
    resetFog();
    return;
  }
  const P = map.markers.playerHQ || { x: 0, z: 40 };
  const sq = spawnSquad(0, P.x, P.z - 18);
  selected.clear(); sq.forEach(u => selected.add(u));
}
// A campaign region fought over before (v129): its battlefield as it was left (craters, ruins, felled trees, wrecks),
// put back before the match (whose HQ pads are levelled on it). (A loaded game brings its own.)
let campaignWorld = null;
if (campaignBattle && !resumeSave) {
  try {
    const t = await takeStash(worldKey(campaignBattle.seed ?? loadCampaign()?.seed, campaignBattle.region));
    if (t) { campaignWorld = JSON.parse(t); if (await applyWorld({ map, view, decals }, campaignWorld)) nav.rebuild(); else campaignWorld = null; }
  } catch (e) { console.warn('Campaign battlefield:', e.message); campaignWorld = null; }
}
startUnits();
if (campaignWorld) applyWorldLate({ construction, units }, campaignWorld);
// Retreat (v129, game/dropship.js): a campaign battle's dropship (drawn by world/dropshipview.js).
const dropship = campaignBattle ? new Dropship(units, nav, hf, 0) : null;
const dropshipView = campaignBattle ? new DropshipView(scene, heightAt, effects) : null;
// ---------- the home dropship (v130) ----------
// Your HQ is a dropship (HOME_SHIP_TYPE): drawn by homeView. A new match begins with you choosing where it lands
// (startLanding: your half of the map shown, a tap picks a site, siteNear), then it flies in (LANDING.arrive) and the
// match starts there (land: the HQ marker moved there, the match made again on it, trees under the pad flattened).
const homeView = new DropshipView(scene, heightAt, effects, { home: true });
const btnLand = document.getElementById('btnLand');
const homeHQ = () => { const h = match?.teams[0].hq; return h?.t?.home ? h : null; };
const LAND_WHY = { edge: 'Too near the edge of the map', zone: 'Land inside your landing zone (the ring)', half: 'Your dropship must land in your half of the map', point: 'Not on a capture point',
  ground: 'No room to land there: try open, level ground' };
// Your half of the map is shown (explored) while you choose, and stays known after.
function revealHalf() {
  if (!match || !fog.on) return;
  const n = vision.n, E = vision.explored[0], V = vision.visible[0], m = map.markers;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * MAP_SIZE, z = ((j + 0.5) / n - 0.5) * MAP_SIZE, k = j * n + i;
    const mine = intoHalf(m, x, z) > 0 && hf.inPlay(x, z);
    if (mine) E[k] = 1;
    if (landing.choosing) V[k] = mine && inZone(x, z) ? 1 : 0;        // (while choosing: the landing zone in full view, the rest of your half dimmed)
  }
  fogView.snap(vision);
}
// The landing zone (v133, game/landing.js landingZone): a circle round the middle of your end of the map, its radius
// picked at random (LANDING.zoneMin..zoneMax); drawn as a ring on the ground while you choose.
const inZone = (x, z) => !landing.zone || Math.hypot(x - landing.zone.x, z - landing.zone.z) <= landing.zone.r;
const landWorld = () => ({ hf, nav, water: view.water, markers: map.markers, zone: landing.zone });
let zoneRing = null;
function showZone(on) {
  if (zoneRing) { scene.remove(zoneRing); zoneRing.geometry.dispose(); zoneRing = null; }
  const Z = landing.zone;
  if (!on || !Z) return;
  // A ribbon following the ground round the circle (the part inside the map).
  const pos = [], idx = [], n = Math.ceil(Z.r * 1.2), w = 0.9;
  for (let k = 0; k <= n; k++) {
    const a = k / n * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
    for (const d of [-w, w]) { const x = Z.x + cx * (Z.r + d), z = Z.z + cz * (Z.r + d); pos.push(x, heightAt(x, z) + 0.45, z); }
    const x = Z.x + cx * Z.r, z = Z.z + cz * Z.r;
    if (k < n && hf.inPlay(x, z)) { const b = k * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  zoneRing = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
  zoneRing.renderOrder = 5;
  scene.add(zoneRing);
}
function startLanding() {
  landing.choosing = true; landing.site = null;
  document.body.classList.add('landing');
  selected.clear(); commander.onSelect?.();
  const h = homeHQ();
  if (h) { units._unblock(h); nav.flush(); }                  // (its own obstacles at the marker don't count)
  landing.zone = landingZone(landWorld());
  showZone(true);
  revealHalf();
  const v = zoneView(landing.zone, hf);
  rts.target.set(v.x, heightAt(v.x, v.z), v.z); rts.yaw = v.yaw; rts.distance = Math.min(CAMERA.maxDistance, v.span * 0.95); rts.update(0);
  commander.setPlacing('landing');
  btnLand.classList.add('dis');
  hud.banner('Choose a landing site inside the ring', '#9dd0ff', 3);
}
function landTap(g) {
  const r = siteNear(landWorld(), g.x, g.z);
  landing.site = r.why ? { x: g.x, z: g.z, good: false } : { x: r.x, z: r.z, good: true };
  btnLand.classList.toggle('dis', !!r.why);
  if (r.why) hud.banner(LAND_WHY[r.why], '#ffd25a', 2.2);
  return r;
}
// Bring it down at (x, z) and start the match there (anim false: at once).
function land(x, z, anim = true) {
  landing.choosing = false; landing.pending = false; landing.site = null;
  showZone(false);
  document.body.classList.remove('landing');
  commander.setPlacing(null);
  map.markers.playerHQ = { x, z };
  view.markers.move('playerHQ', 0, x, z);
  const P = HOME_SHIP_TYPE.pad, cx = x + Math.sin(Math.atan2(-x, -z)) * P.z, cz = z + Math.cos(Math.atan2(-x, -z)) * P.z;
  if (view.forest) for (let k = 0; k < 2; k++) view.forest.blast(cx, cz, { fallR: P.half + 4, stumpR: P.half + 2 });   // (blown flat as it comes down)
  startUnits();
  if (campaignWorld) applyWorldLate({ construction, units }, campaignWorld);
  revealHalf();
  rts.distance = CAMERA.startDistance;
  lookFromHQ();
  if (anim) landing.anim = { t: 0 }; else touchdown();
}
function touchdown() {
  landing.anim = null; landing.landedT = 0;
  const h = homeHQ();
  if (h) for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.4, r = 5 + (k % 2) * 4; decals.scorch(h.x + Math.cos(a) * r, h.z + Math.sin(a) * r, 11); }
  game.started = true;
  hud.banner('Dropship down: build mechs and take the capture points', '#9dffb0', 3);
}
btnLand.addEventListener('pointerup', () => { if (landing.choosing && landing.site?.good) land(landing.site.x, landing.site.z); });
// What homeView draws this frame.
function homeState(dt) {
  if (landing.anim && (landing.anim.t += dt) >= LANDING.arrive) touchdown();
  if (landing.choosing) { if (commander.placing !== 'landing') commander.setPlacing('landing'); return landing.site ? { state: 'site', ...landing.site } : null; }
  const h = homeHQ();
  if (!h) return null;
  landing.landedT += dt;
  homeView.setRuined(!h.alive);
  const yaw = h.yaw + Math.PI;              // (the ship turned round: its ramp toward the HQ's front)
  if (landing.anim) return { state: 'inbound', t: landing.anim.t, x: h.x, z: h.z, yaw, from: h.yaw, ring: false };   // (in nose first, ramp toward the front, v132)
  return { state: 'landed', t: landing.landedT, x: h.x, z: h.z, yaw, aim: h.torsoYaw, ring: false };
}
// Nav overlay: tint ground the selected (or medium) class can't cross red, slow ground yellow.
const navOverlay = { on: false };
function overlayClass() { const s = [...selected][0]; return s ? s.t.cls : 1; }
function setNavOverlay(on) {
  navOverlay.on = on;
  view.terrain.overlay = on ? (gi, gj, rgb) => {
    const c = nav.cost[overlayClass()][nav.idx(hf.wx(gi), hf.wz(gj))];
    const t = c === Infinity ? 0.6 : c > 2 ? 0.3 : 0, col = c === Infinity ? [0.9, 0.1, 0.05] : [0.95, 0.8, 0.1];
    for (let q = 0; q < 3; q++) rgb[q] += (col[q] - rgb[q]) * t;
  } : null;
  view.terrain.rebuildAll();
  document.getElementById('btnNav').classList.toggle('on', on);
}
document.getElementById('btnNav').addEventListener('pointerup', () => setNavOverlay(!navOverlay.on));
// Range circles round your units, a ring per weapon range (mech.js _ranges).
function setRanges(on) { mechView.showRanges = on; document.getElementById('btnRanges').classList.toggle('on', on); }
document.getElementById('btnRanges').addEventListener('pointerup', () => setRanges(!mechView.showRanges));

// ---------- debug overlay ----------
const debug = new DebugOverlay(document.getElementById('debug'), document.getElementById('btnDebug'), renderer);
debug.extra = () => {
  const c = view.forest.counts();
  const uc = units.counts();
  return (match ? `match      ${match.time.toFixed(0)} s  credits ${match.teams.map(T => Math.floor(T.credits)).join(' / ')}  queue ${match.teams.map(T => T.queue.length).join(' / ')}  AI wave ${ai.wave} (next ${ai.waveSize})\n` : '') +
         `mechs      ${uc[0]} yours, ${uc[1]} enemy (${units.wrecks.length} wrecks) shots ${units.stats.shots} hits ${units.stats.hits}\n` +
         `paths      ${movers.stats.paths}  projectiles ${units.projectiles.list.length}  particles ${effects.activeCount()}\n` +
         `nav queue  ${nav.queue.length}  escapes ${movers.stats.escapes}  replans ${movers.stats.replans}\n` +
         `chunks     ${view.terrain.chunks.length} (dirty ${view.terrain.dirty.size})\n` +
         `rebuilds   ${view.terrain.rebuildCount}\n` +
         `water tris ${view.waterMesh.triangleCount()}\n` +
         `trees      ${view.forest.trees.length} (${c.fallen} down, ${c.burning} burning, ${c.stump} gone)\n` +
         `buildings  ${view.buildings.list.length} (${Object.entries(view.buildings.counts()).filter(e => e[1]).map(e => e[1] + ' ' + e[0]).join(', ')})`;
};

// ---------- simulation (fixed step) ----------
const state = { time: 0, steps: 0, weapon: 'move', pending: [], fx: [] };   // fx: effects a moment later (a fallen bridge's plates landing)   // weapon 'move' = Move mode. pending: scheduled impacts

function simStep(dt) {
  state.time += dt;
  state.steps++;
  for (const f of state.fx) if (f.at <= state.time) f.run();
  state.fx = state.fx.filter(f => f.at > state.time);
  while (state.pending.length && state.pending[0].at <= state.time) {
    const s = state.pending.shift();
    damage.explode(s.x, s.z, s.weapon);
  }
  damage.update(dt);
  // Nav changes: apply a couple of dirty rectangles per step, refreshing the overlay there.
  for (let k = 0; k < 2 && nav.queue.length; k++) {
    const r = nav.queue[0];
    nav.update();
    if (navOverlay.on && r) view.terrain.markDirty(hf.gx(nav.cx(r[0]) - 4), hf.gz(nav.cz(r[1]) - 4), hf.gx(nav.cx(r[2]) + 4), hf.gz(nav.cz(r[3]) + 4));
  }
  movers.step(dt);
  units.step(dt);
  // Smoke trails behind every round in flight.
  for (const p of units.projectiles.list) {
    if (p.kind === 'flame') continue;                 // (drawn as a stream from the muzzle: effects.flameJet)
    const tr = SHOT_TRAIL[p.kind];
    if (!tr) continue;
    if ((p.trailT = (p.trailT ?? Math.random() * tr.every) - dt) <= 0) { p.trailT += tr.every; effects.shotTrail(p.x, p.y, p.z, p.kind); }
  }
  construction.step(dt);
  // Smoke screens: keep each cloud thick with fresh puffs while it blocks sight, then let it thin away.
  world.smoke.step(dt);
  for (const c of world.smoke.list) if (world.smoke.blocking(c) && Math.random() < dt * 8) effects.smokeScreen(c.x, c.y, c.z, world.smoke.radius(c));
  if (fog.on) vision.update(dt);
  if (dropship) { dropship.step(dt); shipEvents(); }
  for (const e of construction.events) {
    if (e.type === 'work') { if (e.kind === 'trench' || e.kind === 'ztrench' || e.kind === 'fpos' || e.kind === 'foxhole') effects.dust(e.x, e.y, e.z, 0.5); else effects.sparksAt(e.x, e.y + (e.kind === 'repair' ? 0 : 0.8), e.z, e.kind === 'repair' ? 6 : 2); }
    else if (e.type === 'built' && e.job.team === 0) hud.banner(`${buildName(e.job.kind, match?.factions?.[0])} finished`, '#e8b02a', 1.5);
    else if (e.type === 'demolished' && e.team === 0) hud.banner(`${BUILD[e.kind].name} taken down: ⚡${Math.round(BUILD[e.kind].cost * BUILD.refund)} back`, '#e8b02a', 1.8);
  }
  construction.events.length = 0;
  if (match) { match.step(dt); if (!game.aiOff) ai.step(dt); }
  for (const e of units.events) {
    if (e.type === 'fire') {
      if (e.kind === 'melee') { effects.dust(e.x, e.y, e.z, 0.45); continue; }   // (an Insectoid's leg striking: dust where it lands, sparks if it hits)
      effects.muzzle(e.x, e.y, e.z, MUZZLE_FLASH[e.kind] ?? 1.3);
      // Flamethrower: a stream of fire out to its full range, lasting until the fire reaches the target.
      if (e.kind === 'flamearc' && e.p) effects.flameArc(e.p);     // (v119) the Bomber's Fire Arc: a stream of fire along its arc
      if (e.kind === 'flame' && e.p) {
        const range = e.unit?.weapons?.find(wi => wi.w.proj === 'flame')?.w.range ?? config.WEAPONS.flamer.range;
        effects.flameJet(e, e.p.to, range, Math.max(0.6, (e.p.dur || 0) + 0.3));
      }
    }
    else if (e.type === 'hit') {
      effects.sparksAt(e.x, e.y, e.z, e.kind === 'rifle' ? 1 : e.kind === 'mg' ? 3 : e.kind === 'melee' ? 5 : 8);
      if (e.unit.isHQ && e.unit.team === 0 && state.time - game.hqWarnT > 20) { game.hqWarnT = state.time; hud.banner('Your HQ is under attack!', '#ff8a70'); }
    }
    else if (e.type === 'death') { selected.delete(e.unit); match?.unitLost(e.unit); groups?.update(); }   // (its kill count; group sizes)
    else if (e.type === 'impact') { if (e.kind === 'rail') effects.shockwave(e.x, e.y, e.z); else if (e.kind === 'flamearc') effects.burn(e.x, hf.heightAt(e.x, e.z) + 0.2, e.z, FLAME_FIRE.size * 1.8, FLAME_FIRE.secs); else effects.burn(e.x, hf.heightAt(e.x, e.z) + 0.2, e.z, FLAME_FIRE.size, FLAME_FIRE.secs); }   // the Flamethrower leaves a fire burning on the ground
    else if (e.type === 'smoke') effects.smokeScreen(e.x, e.y, e.z, config.SMOKE.radius * 0.5, true);
    else if (e.type === 'soldierDown') effects.dust(e.x, e.y + 0.3, e.z, 0.5);
    else if (e.type === 'foxholeIn') { if (e.team === 0) effects.orderMarker(e.x, e.y, e.z, 'move'); }   // (a squad settled into a foxhole, v131)
    else if (e.type === 'jumpOff' || e.type === 'jumpLand') { effects.dust(e.x, e.y + 0.2, e.z, 1.3); effects.smokePuff(e.x, e.y + 0.4, e.z, 0.8, 0.5); }   // (Mobile Infantry's jump packs, v113)
    else if (e.type === 'entered' && e.unit.team === 0) hud.banner('Infantry in the building', '#7cff9a', 1.4);
    else if (e.type === 'exposed' && e.unit.team === 0) hud.banner('Building destroyed: your Infantry are exposed', '#ff8a70', 2);
    else if (e.type === 'squadUp' && e.unit.team === 0) hud.banner(`Squad of ${e.unit.t.squad}: resupplying the new soldier`, '#9dffb0', 1.8);
    else if (e.type === 'rankup' && e.unit.team === 0) { hud.banner(`${e.unit.t.name} promoted to ${RANK_NAMES[e.rank]}`, '#ffc83d', 2.2); updateSelInfo(); }
    else if (e.type === 'crushed' && e.unit.team === 0) hud.banner('The storeys came down: your Infantry inside were killed', '#ff8a70', 2.2);
    else if (e.type === 'bridgeLaid' && e.unit.team === 0) hud.banner('Bridge laid: units can cross it', '#e8b02a', 1.8);
    else if (e.type === 'layFailed' && e.unit.team === 0) hud.banner("The Bridging Tank couldn't get to the bank", '#ffd25a', 2);
    else if (e.type === 'bridgeLost') bridgeFalls(e.unit);
    else if (e.type === 'ambushSprung' && e.unit.team === 0) hud.banner('Ambush sprung: your Infantry open fire', '#ffd25a', 1.6);
    else if (e.type === 'enterFailed' && e.unit.team === 0) hud.banner('That building is full or held by the enemy', '#ffd25a', 1.8);
  }
  units.events.length = 0;
  if (match) {
    for (const e of match.events) {
      if (e.type === 'captured') hud.banner(e.team === 0 ? 'Capture point secured' : 'The enemy took a capture point', e.team === 0 ? '#7cb8ff' : '#ff8a70');
      else if (e.type === 'lost' && e.team === 0) hud.banner('Capture point lost', '#ff8a70');
      else if (e.type === 'transferred' && e.team === 0) hud.banner('Your HQ has moved: the flag shows where', '#9dffb0', 2.5);
      else if (e.type === 'transferCancelled' && e.team === 0) hud.banner('HQ transfer stopped: no squad left inside', '#ffd25a', 2.2);
      else if (e.type === 'hqHit' && e.team === 0 && state.time - game.hqWarnT > 20) { game.hqWarnT = state.time; hud.banner('Your HQ is under attack!', '#ff8a70'); }
      else if (e.type === 'researched' && e.team === 0) hud.banner(`Research done: ${config.RESEARCH[e.id].name}`, '#9dffb0', 2.5);
      else if (e.type === 'end') { game.endAt = state.time + 3; hud.banner(e.winner === 0 ? 'Enemy HQ destroyed!' : 'Your HQ has fallen', e.winner === 0 ? '#7cb8ff' : '#ff8a70', 3); }
    }
    match.events.length = 0;
    for (const e of ai.events) {
      if (e.target === 'hq') hud.banner('Enemy attack heading for your HQ!', '#ff8a70');
      else if (e.type === 'ambush' && seesEnemy(e.unit)) hud.banner('Ambush!', '#ff8a70', 2);
      else if (e.type === 'breached' && e.team === 0) hud.banner('The enemy has broken through your wall!', '#ff8a70', 2.2);   // (v126)
    }
    ai.events.length = 0;
    if (game.endAt !== null && state.time >= game.endAt) { game.endAt = null; if (campaignBattle && loadCampaign()) campaignEnd(match.over.winner === 0 ? 'won' : 'lost'); else hud.end(match.over.winner === 0, match); clearStash('continue').catch(() => {}); }   // (nothing left to continue)
  }
  // While your Engineers are mending something, a cyan marker pulses on it.
  if ((game.repairPulse = (game.repairPulse || 0) - dt) <= 0) {
    game.repairPulse = 1.5;
    const mending = new Set(units.list.filter(u => u.alive && u.team === 0 && u.order === 'repair' && u.repairTarget?.alive).map(u => u.repairTarget));
    for (const t of mending) { const m = commander.repairMark(t); effects.orderMarker(m.x, m.y, m.z, 'repair'); }
  }
  effects.update(dt);
}

const pickGround = view.pickGround;
function fireAt(x, z, weapon = state.weapon) { return damage.explode(x, z, weapon); }

// Barrage: shells land at random around a point over a few seconds.
function barrage(cx, cz, { count = 24, radius = 22, seconds = 3, weapon = 'shell', seed = 1 } = {}) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const shots = [];
  for (let n = 0; n < count; n++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * radius;
    shots.push({ at: state.time + rnd() * seconds, x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, weapon });
  }
  state.pending.push(...shots);
  state.pending.sort((a, b) => a.at - b.at);
}

function resetTerrain() {
  state.pending.length = 0;
  restore(map, pristine);
  surface.findCliffs();
  hf.setFloor(TERRAIN.maxDig);
  decals.clear();
  view.terrain.rebuildAll();
  view.rebuildWater();
  view.reloadTrees();
  view.reloadBuildings();
  hookWater();
  clearUnits();
  nav.queue.length = 0;
  nav.rebuild();
  if (navOverlay.on) view.terrain.rebuildAll();
  startUnits();
}

// ---------- HUD: orders and test toolbar ----------
const commander = new Commander({ units, mechView, view, rts, effects, damage, selected, state, boxEl: document.getElementById('boxsel'), construction });
commander.canSee = u => seesEnemy(u) || (u.isStructure && u.known);
document.getElementById('btnFog').classList.toggle('on', fog.on);
commander.onSelect = () => { if (navOverlay.on) view.terrain.rebuildAll(); groups.update(); updateSelInfo(); consoleCtx?.onSelect(); };

// The selection panel (bottom middle, above the order bar): how many of each unit are selected, and their kills
// (one unit: its rank too). It moves up out of the way of any other HUD item it would cover.
const selInfo = document.getElementById('selinfo');
// The Testing Area's spawn menu (v88, ui/spawner.js): any unit or building, either side, at once.
const spawner = testArea ? new Spawner(document.getElementById('btnSpawnMenu'), document.getElementById('spawner'), {
  units, commander,
  aiOn: () => !game.aiOff, onAI: on => { game.aiOff = !on; },
  fogOn: () => fog.on, onFog: on => setFog(on),
  addPower: () => { if (match) { match.teams[0].credits = config.ECONOMY.maxCredits; hud.update?.(0); } },
  onArm: a => { if (a) setPlacing(null); buildHint.style.display = a ? 'block' : 'none'; if (a) buildHint.textContent = `Tap the ground to put down ${a.kind === 'unit' ? 'a unit' : 'a building'} (${spawner?.side ? 'enemy' : 'yours'}); tap it again to stop`; },
}) : null;
const SEL_AVOID = ['spawner', 'btnSpawnMenu', 'fire', 'placebar', 'buildhint', 'build', 'buildpanel', 'minimap', 'groups', 'res', 'topright', 'btnMobile', 'debug', 'console', 'conTabs'];
let selText = null;
// (re-placed at once whenever any of them changes size, e.g. the order bar gaining buttons for the selection)
// (v98: a frame later, so the moves don't happen inside the observer's own callback: Safari called that a loop)
let selPlaced = 0;
if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (!selPlaced) selPlaced = requestAnimationFrame(() => { selPlaced = 0; placeSelInfo(); }); }); for (const id of SEL_AVOID) { const e = document.getElementById(id); if (e) ro.observe(e); } }
function updateSelInfo() {
  const n = {};
  let kills = 0, armed = 0;
  for (const u of selected) {
    n[u.t.name] = (n[u.t.name] || 0) + 1;
    if (!u.isStructure && !u.t.unarmed) { kills += u.kills || 0; armed++; }
  }
  let txt = Object.entries(n).map(([k, v]) => `${v} ${k}${v > 1 ? 's' : ''}`).join(', ');
  const one = selected.size === 1 ? [...selected][0] : null;
  if (armed) txt += `\n${one && one.rank ? RANK_NAMES[one.rank] + ', ' : ''}${kills} kill${kills === 1 ? '' : 's'}`;
  if (txt !== selText) { selText = txt; selInfo.textContent = txt; selInfo.style.display = txt ? 'block' : 'none'; }
  placeSelInfo();
}
function placeSelInfo() {
  if (!selText) return;
  selInfo.style.bottom = '0px';
  const H = innerHeight, me = () => selInfo.getBoundingClientRect();
  const boxes = SEL_AVOID.map(id => document.getElementById(id)).filter(e => { if (!e) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden'; })   // (HUD items are position:fixed: no offsetParent)
    .map(e => e.getBoundingClientRect()).filter(r => r.width && r.height);
  let bottom = 6;
  for (let pass = 0; pass < 12; pass++) {       // (up past whatever it would cover, until it covers nothing)
    selInfo.style.bottom = bottom + 'px';
    const r = me(), hit = boxes.filter(b => b.left < r.right && r.left < b.right && b.top < r.bottom && r.top < b.bottom);
    if (!hit.length) return;
    bottom = H - Math.min(...hit.map(b => b.top)) + 6;
  }
}
// Groups: slots down the right side (ui/groups.js).
groups = new Groups(document.getElementById('groups'), {
  selected, select: list => commander.setSelection(list),
  focus: list => { const x = list.reduce((a, u) => a + u.x, 0) / list.length, z = list.reduce((a, u) => a + u.z, 0) / list.length; rts.target.set(x, heightAt(x, z), z); rts.update(0); },
  note: text => hud.banner(text, '#9ec9ff', 1.4),
});
// Engineer panel: shown while Engineers are selected.
const buildPanel = document.getElementById('buildpanel'), buildHint = document.getElementById('buildhint');
const buildBtns = buildPanel.querySelectorAll('[data-build]');
function refreshCosts() {
  if (!costsReady) return;
  buildBtns.forEach(b => { b.querySelector('.c').textContent = `⚡${BUILD[b.dataset.build].cost}`; });
  hud.refreshCosts();
}
function setPlacing(kind) {
  if (kind && spawner?.armed) spawner.arm(null);      // (the Testing Area's spawn menu, v88)
  commander.setPlacing(kind);
  document.getElementById('btnTarget')?.classList.remove('on');
  document.getElementById('btnSmoke')?.classList.remove('on');
  document.getElementById('btnBridge')?.classList.remove('on');
  document.getElementById('btnJump')?.classList.remove('on');
  document.getElementById('btnRetreat')?.classList.remove('on');
  document.getElementById('btnRepair')?.classList.remove('on');
  document.getElementById('btnDemolish')?.classList.remove('on');
  buildBtns.forEach(b => b.classList.toggle('on', b.dataset.build === kind));
  buildHint.style.display = kind ? 'block' : 'none';
  buildHint.textContent = kind === 'turret' ? 'Tap where the turret goes (on a yellow pad at your HQ or a FOB it costs no BV), then Build'
    : kind === 'fob' ? 'Tap where the FOB goes: anywhere on open, level ground (one at a time); then Build'
    : kind === 'foxhole' ? 'Tap where the foxhole goes: heavy cover for Infantry'
    : kind === 'fpos' ? 'Tap where the fighting position goes (its berm faces the enemy), or drag across it to turn it; then Build'
    : kind === 'bunker' ? 'Tap where the bunker goes, on open, level ground; then Build'
    : kind === 'ztrench' ? 'Tap to place a zig-zag trench (cover for Infantry only), or drag a line for a longer one'
    : kind === 'mechlab' || kind === 'barracks' || kind === 'reslab' ? `Tap where the ${buildName(kind, match?.factions?.[0])} goes: inside the yellow ring round your HQ; then Build`
    : kind ? `Tap to place a ${BUILD[kind].name.toLowerCase()}, or drag a line for a longer one` : '';
}
// A planned wall / trench: Turn (15° steps), Build, Cancel.
const btnRepair = document.getElementById('btnRepair');
btnRepair.addEventListener('pointerup', () => {
  selectWeapon('move');
  const on = commander.placing !== 'repair';
  setPlacing(null);
  if (on) { commander.setPlacing('repair'); btnRepair.classList.add('on'); buildHint.style.display = 'block'; buildHint.textContent = 'Tap the mech, turret or HQ to repair'; }
});
// Demolish: tap one of your turrets or walls.
const btnDemolish = document.getElementById('btnDemolish');
btnDemolish.addEventListener('pointerup', () => {
  selectWeapon('move');
  const on = commander.placing !== 'demolish';
  setPlacing(null);
  if (on) { commander.setPlacing('demolish'); btnDemolish.classList.add('on'); buildHint.style.display = 'block'; buildHint.textContent = 'Tap one of your turrets, walls or your FOB to take it down'; }
});
const placeBar = document.getElementById('placebar');
commander.onPending = p => {
  placeBar.style.display = p ? 'flex' : 'none';
  document.body.classList.toggle('pending', !!p);
  document.body.classList.toggle('pendpoint', !!p?.point);      // (a building or turret: no turning, v88)
  if (p) buildHint.textContent = p.point ? `Tap elsewhere to move the ${BUILD[p.kind].name}${p.kind === 'turret' ? '' : ' (it faces the middle of the map)'} · then Build` : 'Turn it with ⟲ ⟳ · tap elsewhere to move it · then Build';
};
const ROT = Math.PI / 12;
document.getElementById('btnRotL').addEventListener('pointerup', () => commander.rotatePending(ROT));
document.getElementById('btnRotR').addEventListener('pointerup', () => commander.rotatePending(-ROT));
document.getElementById('btnPlace').addEventListener('pointerup', () => commander.confirmPending());
document.getElementById('btnPlaceX').addEventListener('pointerup', () => setPlacing(null));
buildBtns.forEach(b => b.addEventListener('pointerup', () => { selectWeapon('move'); setPlacing(commander.placing === b.dataset.build ? null : b.dataset.build); }));
commander.onPlaced = (r, kind) => {
  if (!r.keep) { setPlacing(null); commander.onPending(null); }
  if (kind === 'repair') { hud.banner(r.repair ? `Repairing ${r.repair.t.name}` : r.refused === 'infantry' ? "Infantry can't be repaired: Resupply them at the HQ" : 'Tap one of your mechs to repair it', '#e8b02a', r.refused === 'infantry' ? 2.5 : 1.5); return; }
  if (kind === 'dropship') { if (r.error) hud.banner(r.error === 'nosite' ? 'No room for the dropship to land there: try open, level ground' : 'The dropship is already on its way', '#ffd25a', 2.2); else shipEvents(); return; }
  if (kind === 'ground') { hud.banner(r.sent.length ? `${r.sent.length > 1 ? r.sent.length + ' units' : r.sent[0].t.name} firing at the ground` : 'Tap the ground to fire at', '#ff9a7a', 1.5); return; }
  if (kind === 'jump') {
    if (r.sent.length) hud.banner(`Jump packs lit: ${r.sent.length > 1 ? r.sent.length + ' squads' : 'Mobile Infantry'} in the air`, '#ffb45a', 1.5);
    else if (r.none) hud.banner("Nowhere to land there", '#ffd25a', 1.8);
    else if (r.wait > 0) hud.banner(`Jump ready in ${Math.ceil(r.wait)} s`, '#ffd25a', 1.8);
    else hud.banner('Tap where to land', '#ffd25a', 1.5);
    return;
  }
  if (kind === 'bridge') {
    hud.banner(r.unit ? 'Bridging Tank on its way to lay the bridge'
      : r.error === 'wide' ? `Too wide to bridge there (${Math.round(r.gap)} across; ${DECK.maxGap} at most)`
      : r.error === 'bank' ? 'No room on the bank there to lay a bridge from' : 'Tap a river or canyon to bridge', r.unit ? '#e8b02a' : '#ffd25a', r.unit ? 1.5 : 2.2);
    return;
  }
  if (kind === 'smoke') {
    if (r.sent.length) hud.banner(`Smoke shell${r.sent.length > 1 ? 's' : ''} on the way`, '#e8eef2', 1.5);
    else if (r.wait > 0) hud.banner(`Smoke ready in ${Math.ceil(r.wait)} s`, '#ffd25a', 1.8);
    else hud.banner('Tap the ground to fire smoke at', '#ffd25a', 1.5);
    return;
  }
  if (kind === 'demolish') { hud.banner(r.demolish ? `Taking down the ${r.demolish.building ? 'wall' : r.demolish.type === 'fob' ? 'FOB' : 'turret'}` : 'Tap one of your turrets, walls or your FOB to take it down', '#e8b02a', 1.5); return; }
  if (r.refused === 'poor' || r.refused === 'bv') hud.refused(r.refused);
  else if (r.refused === 'site' && !r.jobs.length) hud.banner("Can't build there", '#ffd25a', 1.8);
  else if (r.refused === 'far') hud.banner(`Too far from your HQ: a ${buildName(kind, match?.factions?.[0])} must be within ${BUILD.nearHQ} of it`, '#ffd25a', 2.2);
  else if (r.refused === 'nohq') hud.banner('No HQ to build next to', '#ffd25a', 1.8);
  else if (r.refused === 'onefob') hud.banner('Only one FOB at a time: demolish it with an Engineer to build it elsewhere', '#ffd25a', 2.6);
  else if (r.refused === 'needs') hud.banner(`A ${buildName(kind, match?.factions?.[0])} needs a finished ${construction.missing(kind, 0).map(k => BUILD[k].name).join(' and ')} first`, '#ffd25a', 2.5);
  else if (r.jobs.length) hud.banner(`${r.jobs.length > 1 ? r.jobs.length + ' ' : ''}${buildName(kind, match?.factions?.[0])}${r.jobs.length > 1 ? (kind === 'trench' ? ' sections' : 's') : ''} ordered`, '#e8b02a', 1.5);
};
function updateBuildPanel() {
  const any = commander.builders().length > 0, eng = commander.engineers().length > 0;
  buildPanel.style.display = any ? 'flex' : 'none';
  consoleCtx?.setBuild(any ? (eng ? 'eng' : 'dig') : null);      // (v84: the build items are in the console's context area)
  // Only Infantry with Entrenching Tools selected (v74): just Trench and Foxhole.
  if (any && buildPanel.classList.contains('dig') === eng) {
    buildPanel.classList.toggle('dig', !eng);
    buildPanel.querySelector('.lbl').textContent = eng ? 'Engineer' : 'Dig';
    if (!eng && commander.placing && !['trench', 'ztrench', 'foxhole', 'fpos'].includes(commander.placing)) setPlacing(null);
  }
  // (A Research Lab: locked until a Mech Lab and Barracks stand.)
  if (any) buildBtns.forEach(b => {
    b.classList.toggle('nobuilding', construction.missing(b.dataset.build, 0).length > 0);
    b.classList.toggle('nofaction', !!match && !match.allowsBuild(0, b.dataset.build));      // (not your faction's, v115)
  });
  if (!any && commander.placing && (BUILD[commander.placing] || commander.placing === 'repair' || commander.placing === 'demolish')) setPlacing(null);
}
const weaponBtns = document.querySelectorAll('[data-weapon]');
function selectWeapon(w) {
  state.weapon = w;
  weaponBtns.forEach(b => b.classList.toggle('on', b.dataset.weapon === w));
}
weaponBtns.forEach(b => b.addEventListener('pointerup', () => selectWeapon(b.dataset.weapon)));
selectWeapon(state.weapon);
const btnKind = document.getElementById('btnKind');
// Tap-on-ground order: Move (default; go there, shooting on the way) or A-Move (stop to fight anything met).
function setMoveKind(k) { commander.moveKind = k; btnKind.textContent = k === 'amove' ? 'A-Move' : 'Move'; btnKind.classList.toggle('on', k === 'amove'); }
btnKind.addEventListener('pointerup', () => setMoveKind(commander.moveKind === 'amove' ? 'move' : 'amove'));
setMoveKind('move');
document.getElementById('btnAll').addEventListener('pointerup', () => { selectWeapon('move'); commander.setSelection(commander.mine()); });
document.getElementById('btnSpawn').addEventListener('pointerup', () => { selectWeapon('move'); commander.setSelection(spawnSquad(0, rts.target.x, rts.target.z + 12)); });
document.getElementById('btnEnemy').addEventListener('pointerup', () => spawnSquad(1, rts.target.x, rts.target.z - 30, [...SQUAD, 'scout', 'assault']));
document.getElementById('btnFog').addEventListener('pointerup', () => setFog(!fog.on));
document.getElementById('btnStats').addEventListener('pointerup', () => stats.open());
document.getElementById('btnStop').addEventListener('pointerup', () => units.stop([...selected].filter(u => u.alive)));
// Defend: on for the selected mechs (off again if they are all defending already).
const btnDefend = document.getElementById('btnDefend');
function toggleDefend() {
  const sel = [...selected].filter(u => u.alive && !u.isStructure);
  if (!sel.length) return;
  units.defend(sel, !sel.every(u => u.defend));
}
btnDefend.addEventListener('pointerup', toggleDefend);
// Hold Fire: on for the selected armed units (off again if they all hold fire already).
const btnHoldFire = document.getElementById('btnHoldFire');
const selectedArmed = () => [...selected].filter(u => u.alive && !u.isStructure && !u.t.unarmed);
btnHoldFire.addEventListener('pointerup', () => { const s = selectedArmed(); if (s.length) units.holdFire(s, !s.every(u => u.holdFire)); });
function updateHoldFireBtn() { const s = selectedArmed(); btnHoldFire.classList.toggle('on', s.length > 0 && s.every(u => u.holdFire)); }
// Deploy / Travel: shown while Artillery is selected.
const btnDeploy = document.getElementById('btnDeploy');
const selectedArtillery = () => [...selected].filter(u => u.alive && u.t.deploy);
btnDeploy.addEventListener('pointerup', () => {
  const arts = selectedArtillery();
  if (arts.length) units.deploy(arts, !arts.every(u => u.deployWant));
});
function updateDeployBtn() {
  const arts = selectedArtillery(), want = arts.length > 0 && arts.every(u => u.deployWant);
  btnDeploy.style.display = arts.length ? '' : 'none';
  btnDeploy.textContent = want ? 'Travel' : 'Deploy';
  btnDeploy.classList.toggle('on', want);
}
// Resupply: shown while Infantry are selected. They go back to the HQ for lost soldiers.
const btnResupply = document.getElementById('btnResupply');
const selectedInfantry = () => [...selected].filter(u => u.alive && u.t.infantry);
btnResupply.addEventListener('pointerup', () => {
  const inf = selectedInfantry();
  if (!inf.length) return;
  if (units.resupply(inf)) {
    // (Each squad goes to its nearest HQ or FOB, v75.)
    const hs = [...new Set(inf.filter(u => u.alive).map(u => units.nearestSupply(u)).filter(Boolean))], at = hs.length === 1 && hs[0].type === 'fob' ? 'the FOB' : hs.length > 1 ? 'the HQ and FOB' : 'the HQ';
    hud.banner(inf.every(u => u.hp >= u.maxHp) ? `Going back to ${at} (at full strength)` : `Resupplying at ${at}`, '#7cb8ff', 1.5);
    for (const h of hs) effects.orderMarker(h.x, h.y, h.z, 'move');
  }
  else hud.banner('No HQ to resupply at', '#ffd25a', 1.8);
});
// Target Ground: tap a spot; the selected armed units fire at it. Smoke (Artillery): the same, with a smoke shell.
// Lay Bridge (Bridging Tank, v111): tap a river or canyon; the tank drives to the near bank and lays a bridge across.
// Jump (Mobile Infantry, v113): tap where to land, within JUMP.range.
const btnTarget = document.getElementById('btnTarget'), btnSmoke = document.getElementById('btnSmoke'), btnBridge = document.getElementById('btnBridge'), btnJump = document.getElementById('btnJump');
const selectedJumpers = () => [...selected].filter(u => u.alive && u.t.jump && !u.jump);
const selectedBridgers = () => [...selected].filter(u => u.alive && u.t.bridger && !units.committed(u));
for (const [btn, kind, hint] of [[btnTarget, 'ground', 'Tap the ground to fire at'], [btnSmoke, 'smoke', 'Tap where the smoke shell should land'],
  [btnBridge, 'bridge', `Tap the river or canyon to bridge (at most ${DECK.maxGap} across)`], [btnJump, 'jump', `Tap where to land (at most ${config.JUMP.range} away)`]]) {
  btn.addEventListener('pointerup', () => {
    selectWeapon('move');
    const on = commander.placing !== kind;
    setPlacing(null);
    if (on) { commander.setPlacing(kind); btn.classList.add('on'); buildHint.style.display = 'block'; buildHint.textContent = hint; }
  });
}
// Retreat (v129, campaign battles; game/dropship.js): the Retreat tab, then a tap, calls the dropship down there; it
// counts down to touchdown, then reads Launch (n aboard): a second tap within DROPSHIP.confirm s takes off. Board
// Dropship (or a tap on the dropship) sends the selected units aboard.
const btnRetreat = document.getElementById('btnRetreat'), btnBoard = document.getElementById('btnBoard');
btnRetreat.style.display = dropship ? '' : 'none';
commander.dropship = dropship;
commander.onLandTap = g => landTap(g);        // (choosing where your dropship lands, v130)
let launchArm = -1;
btnRetreat.addEventListener('pointerup', () => {
  if (!dropship || game.campaignOver || match?.over) return;
  if (!dropship.state) {
    selectWeapon('move');
    const on = commander.placing !== 'dropship';
    setPlacing(null);
    if (on) { commander.setPlacing('dropship'); btnRetreat.classList.add('on'); buildHint.style.display = 'block'; buildHint.textContent = 'Retreat: tap where the dropship should land (open, level ground). Tap Retreat again to call it off'; }
    return;
  }
  if (dropship.state !== 'landed') return;
  const now = performance.now();
  if (now - launchArm < config.DROPSHIP.confirm * 1000) { launchArm = -1; dropship.launch(); shipEvents(); }
  else {
    launchArm = now;
    const n = dropship.aboard.length;
    hud.banner(`Tap Launch again to take off with ${n} unit${n === 1 ? '' : 's'} aboard: anyone left behind is lost`, '#ffd25a', config.DROPSHIP.confirm);
  }
  updateRetreatBtn();
});
const boardable = () => (dropship?.state === 'landed' ? [...selected].filter(u => dropship.canBoard(u)) : []);
btnBoard.addEventListener('pointerup', () => {
  const n = dropship ? dropship.board(boardable()) : 0;
  if (n) { const r = dropship.ramp; effects.orderMarker(r.x, heightAt(r.x, r.z), r.z, 'move'); hud.banner(`${n > 1 ? n + ' units' : 'Unit'} heading for the dropship`, '#9dffb0', 1.5); }
});
function updateRetreatBtn() {
  if (!dropship) return;
  const st = dropship.state, armed = performance.now() - launchArm < config.DROPSHIP.confirm * 1000;
  const txt = !st ? 'Retreat' : st === 'inbound' ? `Dropship ${Math.ceil(dropship.eta)}s` : st === 'landed' ? (armed ? 'Confirm' : `Launch (${dropship.aboard.length})`) : 'Launching';
  if (btnRetreat.textContent !== txt) btnRetreat.textContent = txt;
  btnRetreat.classList.toggle('wait', st === 'inbound');
  btnRetreat.classList.toggle('launch', st === 'landed');
  btnRetreat.classList.toggle('dis', st === 'launch' || st === 'gone');
  btnBoard.style.display = boardable().length ? '' : 'none';
}
// The dropship's news: banners; units gone aboard leave the selection; gone: the battle ends.
function shipEvents() {
  for (const e of dropship.events) {
    if (e.type === 'shipCalled') hud.banner(`Dropship on its way: it lands in ${e.eta} s`, '#ffd25a', 2.5);
    else if (e.type === 'shipLanded') hud.banner('The dropship has landed: send units aboard (Board Dropship, or tap it), then Launch', '#9dffb0', 3.5);
    else if (e.type === 'boarded') { selected.delete(e.unit); groups?.update(); }
    else if (e.type === 'shipLaunch') hud.banner(`Dropship lifting off with ${e.aboard} unit${e.aboard === 1 ? '' : 's'} aboard. Anyone left behind is lost`, '#ffd25a', 3);
    else if (e.type === 'shipGone') campaignEnd('retreat');
  }
  dropship.events.length = 0;
}
const btnTransfer = document.getElementById('btnTransfer');
// The building a selected squad of yours is in, if your PFL HQ can move there.
function transferBuilding() {
  const hid = match?.hideout(0);
  if (!hid) return null;
  const u = selectedInfantry().find(v => v.garrison != null && hid.canTransfer(v.garrison));
  return u ? u.garrison : null;
}
btnTransfer.addEventListener('pointerup', () => {
  const hid = match?.hideout(0);
  if (!hid) return;
  if (hid.transfer) { hid.transfer = null; hud.banner('HQ transfer called off', '#ffd25a', 1.8); return; }
  const bi = transferBuilding();
  if (bi != null && hid.startTransfer(bi)) hud.banner(`Moving your HQ: ${config.PFL_HQ.transfer} s (keep the squad inside)`, '#9dffb0', 2.2);
  updateTargetBtns();
});
function updateTargetBtns() {
  btnTarget.style.display = selectedArmed().length ? '' : 'none';
  const arts = selectedArtillery();
  btnSmoke.style.display = arts.length ? '' : 'none';
  if (arts.length) {
    // The countdown until the first gun's smoke is ready.
    const w = Math.min(...arts.map(u => u.smokeCool || 0)), txt = w > 0 ? `Smoke ${Math.ceil(w)}s` : 'Smoke';
    if (btnSmoke.textContent !== txt) btnSmoke.textContent = txt;
    btnSmoke.classList.toggle('wait', w > 0);
  }
  const brs = selectedBridgers(), jps = selectedJumpers();
  btnBridge.style.display = brs.length ? '' : 'none';
  btnJump.style.display = jps.length ? '' : 'none';
  if (jps.length) {
    // The countdown until the first squad's jump packs are ready again.
    const w = Math.min(...jps.map(u => u.jumpCool || 0)), txt = w > 0 ? `Jump ${Math.ceil(w)}s` : 'Jump';
    if (btnJump.textContent !== txt) btnJump.textContent = txt;
    btnJump.classList.toggle('wait', w > 0);
  }
  // Transfer HQ (v115, a PFL side): a selected squad inside a building that isn't the HQ; the countdown while moving.
  const hid = match?.hideout(0), tb = transferBuilding();
  btnTransfer.style.display = hid && (hid.transfer || tb != null) ? '' : 'none';
  if (hid) {
    const left = hid.transferLeft, txt = left != null ? `Transfer ${Math.ceil(left)}s` : 'Transfer HQ';
    if (btnTransfer.textContent !== txt) btnTransfer.textContent = txt;
    btnTransfer.classList.toggle('wait', left != null);
  }
  if ((commander.placing === 'ground' && !selectedArmed().length) || (commander.placing === 'smoke' && !arts.length) || (commander.placing === 'bridge' && !brs.length) || (commander.placing === 'jump' && !jps.length)) setPlacing(null);
}
// Up / Down: squads inside a multi-storey house move between its storeys.
const btnUp = document.getElementById('btnUp'), btnDown = document.getElementById('btnDown');
const selectedUpstairs = () => selectedInfantry().filter(u => u.garrison != null && view.buildings.list[u.garrison]?.storeys);
for (const [btn, d] of [[btnUp, 1], [btnDown, -1]]) btn.addEventListener('pointerup', () => {
  const inf = selectedUpstairs();
  if (!inf.length) return;
  units.climb(inf, d);
  const f = inf[0].floor || 0, n = units.storeysOf(view.buildings.list[inf[0].garrison]);
  hud.banner(f === 0 ? 'On the ground floor' : `Up on storey ${f + 1} of ${n}: +${Math.round(f * config.INFANTRY.storeySight * 100)}% sight`, '#7cff9a', 1.4);
});
function updateResupplyBtn() {
  const inf = selectedInfantry(), up = selectedUpstairs();
  btnUp.style.display = btnDown.style.display = up.length ? '' : 'none';
  if (up.length) {
    const f = up[0].floor || 0, n = units.storeysOf(view.buildings.list[up[0].garrison]);
    btnUp.classList.toggle('dis', f >= n - 1); btnDown.classList.toggle('dis', f <= 0);
  }
  btnResupply.style.display = btnAmbush.style.display = inf.length ? '' : 'none';
  btnAmbush.classList.toggle('on', inf.length > 0 && inf.every(u => u.ambush));
}
// Ambush (Infantry): hard to spot (only within COMBAT.ambushSpot), holding fire until shot at. Tap again to end it.
const btnAmbush = document.getElementById('btnAmbush');
btnAmbush.addEventListener('pointerup', () => {
  const inf = selectedInfantry();
  if (!inf.length) return;
  const on = !inf.every(u => u.ambush);
  units.ambush(inf, on);
  hud.banner(on ? `Ambush: hidden until the enemy is within ${config.COMBAT.ambushSpot}, holding fire until shot at` : 'Ambush off', '#7cff9a', 1.8);
});
commander.onEnter = (ok, bi, inf) => {
  if (!ok) hud.banner("Infantry can't go in there", '#ffd25a', 1.6);
  else if (!inf.some(u => units.canEnter(u, bi))) hud.banner('That building is full or held by the enemy', '#ffd25a', 1.8);
};
function updateDefendBtn() {
  const sel = [...selected].filter(u => u.alive);
  btnDefend.classList.toggle('on', sel.length > 0 && sel.every(u => u.defend));
}
document.getElementById('btnDev').addEventListener('pointerup', () => {
  const on = document.body.classList.toggle('devopen');
  document.getElementById('btnDev').classList.toggle('on', on);
  if (!on) selectWeapon('move');
});
document.getElementById('btnBarrage').addEventListener('pointerup', () => barrage(rts.target.x, rts.target.z, { seed: (state.steps % 9973) + 1 }));
document.getElementById('btnReset').addEventListener('pointerup', resetTerrain);
// Muzzle flash size per projectile kind.
const FLAME_FIRE = { size: 0.85, secs: 9 };         // the fire a Flamethrower leaves where it hits
const MUZZLE_FLASH = { flamearc: 1.1, rifle: 0.55, mg: 0.4, autocannon: 0.6, cannon: 0.8, missile: 0.5, laser: 0.35, rail: 0.9, flame: 0.6, atm: 0.6, mortar: 0.5 };
// Rank names (one, two, three chevrons).
const RANK_NAMES = ['', 'Private First Class', 'Corporal', 'Sergeant'];
// Your unit variants (the Mech Lab and Barracks menus: ui/workshop.js) belong to one game: a new game starts with
// the stock units only (a saved or continued game brings its own back: savegame.js). (Before v58 they were kept on
// the device: forget those.)
try { localStorage.removeItem('mechrts.variants'); } catch { /* nothing kept */ }
// Match HUD and minimap.
const hud = new Hud({
  getMatch: () => match,
  onBuild: type => { if (!match) return; const r = match.enqueue(0, type); if (r !== true) hud.refused(r); },
  onUnbuild: type => match?.dequeue(0, type),
  onStart: () => { if (landing.pending && homeHQ()) { startLanding(); return; } game.started = true; hud.banner(match?.teams[0].hq.hidden ? 'Your HQ is the building with the flag: tap it to raise squads' : 'Build mechs and take the capture points'); },
  onMenu: () => toMainMenu(),                 // (the end screen, v103: back to the title screen)
});
costsReady = true;
refreshCosts();
// Build buttons for your variants; the Mech Lab / Barracks menu (tap one of yours).
for (const k of variantsOf(0)) hud.addCard(k);
for (const k of vetKeys) hud.addCard(k);           // (a campaign battle's veterans, v127)
const workshop = new Workshop({ team: 0, onAdd: k => hud.addCard(k), allows: k => match ? match.allows(0, k) : config.FACTIONS.human.units.includes(k) });
// The designer for a producer: a PFL hidden HQ designs Infantry squads (v115).
const openLab = h => workshop.open(h.hidden ? 'barracks' : h.type);
commander.onWorkshop = openLab;
// The console's context area (v81; every game since v82): selected units' panels, and a tapped Mech Lab / Barracks /
// HQ's build buttons (moved from the left of the screen), with pictures of the units; its Lab button opens the designer.
{
  consoleCtx = new ContextArea({ el: document.getElementById('ctxArea'), hud, thumbs: new Thumbs(renderer, { fog: fogView }), selected,
    openLab, select: list => commander.setSelection(list), getMatch: () => match,
    onResearch: id => { if (!match) return; const r = match.research(0, id); if (r === true) hud.banner(`Researching ${config.RESEARCH[id].name}`, '#9dffb0', 1.5); else hud.refused(r); },
    onUnresearch: id => { if (match?.dequeue(0, id)) hud.banner(`${config.RESEARCH[id].name}: cancelled, ⚡${config.RESEARCH[id].cost} back`, '#ffd25a', 1.8); },
  builds: [...buildPanel.querySelectorAll('[data-build]'), btnRepair, btnDemolish],
    cardFor: (k, type) => match ? match.producerKind(0, k) === type && match.allows(0, k) && !match.vetOut(0, k) : config.PRODUCER[k] === type,   // (a veteran already in the battle: no card, v127)
    hasLab: h => workshop.basesFor(h.hidden ? 'barracks' : h.type).length > 0 });
  commander.hideoutAt = bi => { const h = match?.hideout(0); return h && h.alive && h.bi === bi ? h : null; };
  commander.prodTypes = ['mechlab', 'barracks', 'reslab', 'hq'];
  commander.onWorkshop = h => consoleCtx.showProducer(h);
  commander.onEmpty = () => consoleCtx.clearProducer();
}
// Mobile Mode: compact UI for phones; the camera starts a little closer so mechs are big enough to tap.
let mobileFirst = true;
const mobile = initMobileMode(document.getElementById('btnMobile'), on => {
  commander.tapSlop = on ? 26 : 14;
  if (mobileFirst && on) { rts.distance = Math.min(rts.distance, 85); rts.update(0); }
  mobileFirst = false;
});
const minimap = new Minimap(document.getElementById('minimap'), { world, rts, units, size: MAP_SIZE, getMatch: () => match, selected, fog: { vision, on: () => fog.on } });
// The title screen, or straight into the match: ?start (the New Game screen chose this game, ui/setup.js).
// Enemy Tactics (v99, ui/tactics.js): in the Pause menu (and on the New Game screen).
const tactics = initTactics(document.getElementById('tacticsBox'), () => match);
if (!sandbox && !resumeSave) { if (fromEditor || params.has('start')) hud.startNow(); else hud.showStart(); }   // (Test from the editor: straight into the match)
// Title screen: New Game (hud: btnStart), Load Game (file, below), Map Editor, Instructions.
// (The editor first asks which map to open: ?pick.)
// Campaign Mode (v127, ui/campaign.js): the planet screen, from Campaign on the title screen (and ?planet, after a
// campaign battle).
const campaignMenu = document.getElementById('campaignMenu');
const campaignScreen = new CampaignScreen({
  el: campaignMenu, getCampaign: loadCampaign, onBack: () => showCampaign(false),
  onAttack: (c, r) => { location.href = `${location.pathname}?${battleQuery(c, r)}`; },
});
function showCampaign(on) {
  campaignMenu.style.display = on ? '' : 'none';
  document.getElementById('titleMenu').style.display = on ? 'none' : '';
  document.querySelector('#startScreen .box').classList.toggle('wide', on);
  if (on) campaignScreen.show();
}
document.getElementById('btnCampaign').addEventListener('pointerup', () => showCampaign(true));
if (params.has('planet') && !resumeSave && !params.has('start')) showCampaign(true);
// The end of a campaign battle: pick the survivors to keep (a win), the veterans lost are gone; then the planet.
// result: 'won' | 'lost' | 'retreat' (v129: the dropship took off). Units aboard the dropship came through whatever
// the result (a lost battle with units aboard counts as a retreat: it gets away with them); on a retreat those left on
// the field are lost. The region's battlefield is kept for its next battle (worldKey).
function campaignEnd(result) {
  if (result === true || result === false) result = result ? 'won' : 'lost';
  if (game.campaignOver) return;
  game.campaignOver = true; game.endAt = null;
  if (userPaused) setUserPause(false);          // (the Pause menu would sit over the debrief)
  setPlacing(null);
  const c = loadCampaign(), region = c.regions[campaignBattle.region];
  const aboard = dropship?.aboard || [];
  const won = result === 'won', retreat = !won && (result === 'retreat' || aboard.length > 0);
  const out = [...(units.vetsOut || [])];
  const field = retreat ? [] : units.list.filter(keepable);
  const came = [...field.map(u => ({ key: String(u.id), entry: entryOf(u), vet: u.vet != null })),
    ...aboard.filter(a => a.keep).map((a, k) => ({ key: `a${k}`, entry: a.entry, vet: a.vet != null }))];
  const alive = came.filter(u => u.vet).map(u => u.entry);
  const lost = c.roster.filter(v => out.includes(v.id) && !alive.some(e => e.id === v.id));
  // (Kept as it is now, for the next battle here: waited for before leaving the page.)
  const kept$ = captureWorld({ ...saveParts }).then(w => stashSave(JSON.stringify(w), worldKey(c.seed, region.id))).catch(e => console.warn('Campaign battlefield:', e.message));
  clearStash('continue').catch(() => {});          // (nothing left to continue)
  showDebrief(document.querySelector('#endScreen .box'), {
    won, retreat, region, lost, units: came, bench: c.roster.filter(v => !out.includes(v.id)),
    onDone: async pick => { afterBattle(c, region.id, won, { out, alive, retreat, pick }); saveCampaign(c); await kept$; location.href = `${location.pathname}?planet`; },
  });
  document.getElementById('endScreen').style.display = 'flex';
}
document.getElementById('btnTestArea').addEventListener('pointerup', () => { location.href = `${location.pathname}?map=@testarea&start=1`; });
document.getElementById('btnTitleEditor').addEventListener('pointerup', () => { location.href = 'editor.html?pick'; });
// Continue Game: the game left with Main Menu, if there is one.
const btnContinue = document.getElementById('btnContinue');
takeStash('continue').then(t => btnContinue.classList.toggle('dis', !t)).catch(() => btnContinue.classList.add('dis'));
btnContinue.addEventListener('pointerup', () => { if (!btnContinue.classList.contains('dis')) location.href = `${location.pathname}?continue=${Date.now().toString(36)}`; });
// New Game (v115, ui/setup.js): one screen for both factions, the map, your HQ, Enemy Difficulty and Tactics.
const setupMenu = document.getElementById('setupMenu');
async function mapsToChoose() {
  const builtIn = await listMaps().catch(() => []);
  const saved = await listLibrary().catch(() => []);
  return [...saved.map(m => ({ ...m, saved: true })), ...builtIn.map(m => ({ ...m, saved: false }))];
}
// A map's HQ spots, without loading the whole map (its file's markers).
const markersCache = new Map();
async function markersOf(key) {
  if (!markersCache.has(key)) {
    const json = key.startsWith('@saved:') ? await loadFromLibrary(key.slice(7)) : await (await fetch(`maps/${key}.json?${VERSION}`)).json();
    markersCache.set(key, json.markers || null);
  }
  return markersCache.get(key);
}
// The match this page has set up: its map, your HQ (?hq) and both factions.
const hqParam = params.get('hq') === '1' ? 1 : 0;
const setup = new SetupScreen({
  el: setupMenu, current: { map: testArea || fromEditor ? null : mapParam, hq: hqParam }, maps: mapsToChoose, markersOf,
  onBack: () => showSetup(false),
  onFile: async f => {
    await loadMapFile(f);                                   // (checks it is a map file)
    const json = JSON.parse(await f.text());
    const r = await saveToLibrary(json, json.name || f.name.replace(/\.json$/i, ''));
    markersCache.delete('@saved:' + r.id);
    return '@saved:' + r.id;
  },
  onDelete: async m => { if (!confirm(`Delete the saved map "${m.name}"?`)) return false; await deleteFromLibrary(m.id); return true; },
  onGo: c => {
    // The game already set up on this page (same map, HQ and factions): start it here. Otherwise load it.
    const same = c.map === mapParam && c.map !== '@random' && !testArea && c.hq === hqParam && match && c.factions.every((f, k) => f === match.factions[k]);
    if (same) {
      match.difficulty = storedDifficulty(); match.tactics = storedTactics();
      showSetup(false); hud.startNow(); return;
    }
    const q = c.map === '@random' ? `map=@random&size=${c.size}&seed=${Math.floor(Math.random() * 1e9)}` : `map=${encodeURIComponent(c.map)}`;
    location.href = `${location.pathname}?${q}&hq=${c.hq}&start=1`;
  },
});
function showSetup(on) {
  setupMenu.style.display = on ? '' : 'none';
  titleMenu.style.display = on ? 'none' : '';
  document.querySelector('#startScreen .box').classList.toggle('wide', on);
}
hud.onNewGame = async () => {
  // (Testing a map from the editor: play that one.)
  if (fromEditor) { hud.startNow(); return; }
  showSetup(true);
  await setup.fill();
};
const titleMenu = document.getElementById('titleMenu'), instructions = document.getElementById('instructions');
// The title screen's main-menu look (v136): .home on #startScreen while the main menu itself shows.
{ const ss = document.getElementById('startScreen'), sync = () => ss.classList.toggle('home', titleMenu.style.display !== 'none');
  new MutationObserver(sync).observe(titleMenu, { attributes: true, attributeFilter: ['style'] }); sync(); }
function showInstructions(on) { titleMenu.style.display = on ? 'none' : ''; instructions.style.display = on ? '' : 'none'; }
document.getElementById('btnInstructions').addEventListener('pointerup', () => showInstructions(true));
// Unit Stats (the Dev stats list) from the title screen too.
document.getElementById('btnTitleStats').addEventListener('pointerup', () => stats.open());
document.getElementById('btnInstrBack').addEventListener('pointerup', () => showInstructions(false));
let patchT = Infinity;
function updateFogView(dt) {
  if ((patchT += dt) > 1) { patchT = 0; fogView.patchScene(scene); }       // new materials (e.g. rebuilt buildings)
  if (!fog.on) return;
  fogView.update(dt, vision);
  for (const h of units.structures) if (h.team !== 0 && vision.sees(0, h)) h.known = true;
}
function updateMatchView(dt) {
  if (!match) return;
  for (const h of units.structures) if (h.isHQ) view.markers.setHQ(h.team, h.yaw + h.torsoYaw, h.alive);   // (HQs only: a side's other buildings once kept a fallen HQ standing)
  // Your PFL HQ's flag (v115): on its building's roof; the enemy's has none.
  const hid = match.hideout(0);
  view.markers.setFlag(hid?.alive ? { x: hid.x, y: roofOf(view.buildings, hid.bi), z: hid.z } : null);
  for (const p of match.points) view.markers.setCapture(p.index, p.control);
  hud.update(dt);
  consoleCtx?.update(dt);
  minimap.update(dt);
}

window.addEventListener('keydown', e => {
  if (e.key === '0') selectWeapon('move');
  if (e.key === '1') selectWeapon('mg');
  if (e.key === '2') selectWeapon('cannon');
  if (e.key === '3') selectWeapon('shell');
  if (e.key === 'm') setMoveKind(commander.moveKind === 'amove' ? 'move' : 'amove');
  if (e.key === 'b') barrage(rts.target.x, rts.target.z, { seed: (state.steps % 9973) + 1 });
  if (e.key === 'p' || e.key === 'Escape') setUserPause(!userPaused);
  if (e.key === 'r') setRanges(!mechView.showRanges);
});

// ---------- pause, save and load ----------
const pauseScreen = document.getElementById('pauseScreen'), pauseMsg = document.getElementById('pauseMsg');
let userPaused = false;
function setUserPause(on, msg = '') {
  userPaused = on;
  paused = on;
  pauseScreen.style.display = on ? 'flex' : 'none';
  pauseMsg.textContent = msg;
  document.getElementById('btnPause').classList.toggle('on', on);
  if (on) { difficulty.refresh(); tactics.refresh(); document.getElementById('tacticsBox').style.display = match?.faction === 'insectoid' ? 'none' : ''; }
}
// Enemy Difficulty (v95): Normal / Advanced / Expert in the Pause menu (ui/difficulty.js); hidden in the sandbox.
const difficulty = initDifficulty(document.getElementById('diffBox'), () => match);
if (campaignBattle) document.getElementById('diffBox').style.display = 'none';   // (a campaign sets it from the regions taken, v128)
document.getElementById('btnPause').addEventListener('pointerup', () => setUserPause(!userPaused));
document.getElementById('btnResume').addEventListener('pointerup', () => setUserPause(false));
const saveParts = {
  version: VERSION, mapId: mapParam, sandbox, map, pristine, view, units, world, construction, decals, vision, fogView, rts, state, nav, selected, fog,
  get match() { return match; }, get ai() { return ai; }, newMatch, clearUnits, setFog, groups,
  onVariants: () => { hud.clearVariantCards(); for (const k of [...variantsOf(0), ...vetKeys]) hud.addCard(k); },
  campaign: campaignBattle,
  get dropship() { return dropship; },
};
async function saveGame() {
  pauseMsg.textContent = 'Saving…';
  try {
    const save = await captureSave(saveParts);
    downloadJSON(save, saveFileName(save));
    pauseMsg.textContent = `Saved ${saveFileName(save)}. On the iPad it goes to Downloads in the Files app.`;
    return save;
  } catch (e) { pauseMsg.textContent = `Could not save: ${e.message}`; return null; }
}
document.getElementById('btnSaveGame').addEventListener('pointerup', saveGame);
// Main Menu: keep this game in the browser (Continue Game), then back to the title screen.
// (A finished match isn't kept: there's nothing to continue.)
async function toMainMenu() {
  pauseMsg.textContent = 'Saving…';
  try {
    if (match?.over) await clearStash('continue');
    else await stashSave(JSON.stringify(await captureSave(saveParts)), 'continue');
  } catch (e) { pauseMsg.textContent = `Could not keep the game: ${e.message}`; return false; }
  location.href = location.pathname;
  return true;
}
document.getElementById('btnMainMenu').addEventListener('pointerup', toMainMenu);
// How combat works: the reference page (from Instructions).
const help = new HelpPage();
document.getElementById('btnCombatHelp').addEventListener('pointerup', () => help.open());
// Load: read the file, hand it to a fresh page load (?resume).
async function loadGameFile(file, msgEl) {
  try {
    const text = await file.text();
    checkSave(JSON.parse(text));
    msgEl.textContent = 'Loading…';
    await stashSave(text);
    location.href = `${location.pathname}?resume=${Date.now().toString(36)}`;
  } catch (e) { msgEl.textContent = e instanceof SyntaxError ? 'That file is not a Mech RTS saved game.' : e.message; }
}
for (const [id, msg] of [['fileLoadStart', document.getElementById('startMsg')]]) {
  document.getElementById(id).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadGameFile(f, msg); });
}

// ---------- main loop ----------
let paused = false;          // tests can pause the real-time loop and drive simStep() via __game.step()
let accum = 0;
let lastT = performance.now();
let groupsPlaceT = 0;

function frame(now) {
  const dt = Math.min((now - lastT) / 1000, 0.25);
  lastT = now;
  if (!paused && game.started) {
    accum += dt;
    let n = 0;
    while (accum >= SIM.stepSeconds && n < SIM.maxStepsPerFrame) {
      simStep(SIM.stepSeconds);
      accum -= SIM.stepSeconds;
      n++;
    }
    if (n === SIM.maxStepsPerFrame) accum = 0;   // fell behind: drop time rather than spiral
  }
  view.update(dt);
  updateFogView(dt);
  decals.flush();
  mechView.update(units, selected, camera);
  sandbagView.update(construction);
  dropshipView?.update(dropship, dt);
  homeView.update(homeState(dt), dt);
  if (landing.anim) effects.update(dt);       // (dust from the landing, before the match has started)
  updateMatchView(dt);
  updateBuildPanel();
  updateDefendBtn();
  updateDeployBtn();
  updateResupplyBtn();
  updateTargetBtns();
  updateRetreatBtn();
  updateHoldFireBtn();
  if ((groupsPlaceT -= dt) <= 0) { groupsPlaceT = 0.25; groups.place(); updateSelInfo(); }      // (the Engineer's panel comes and goes; kills change)
  view.render();
  debug.frame(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A loaded game: put everything back, then wait (paused) for the player.
if (resumeSave) {
  try {
    await applySave(saveParts, resumeSave);
    game.started = true;
    setUserPause(true, `${params.has('continue') ? 'Carrying on with' : 'Loaded'} the game saved ${new Date(resumeSave.savedAt).toLocaleString()}.`);
  } catch (e) { fatal(`Could not load the saved game: ${e.message}`); }
}

// ---------- test hook (see CLAUDE.md §11) ----------
window.__game = {
  version: VERSION,
  config,               // live tunables (tests may adjust, e.g. tap timing under slow software rendering)
  THREE, renderer, scene, camera, rts, state, debug, view, map,
  hf, surface, terrain: view.terrain, effects, damage,
  get water() { return view.water; }, get forest() { return view.forest; }, get buildings() { return view.buildings; },
  heightAt, pickGround, fireAt, barrage, resetTerrain, selectWeapon,
  nav, movers, units, mechView, commander, selected, get groups() { return groups; }, get console() { return consoleCtx; }, names: NAMES, setRanges, get workshop() { return workshop; }, spawnSquad, setNavOverlay, setMoveKind, NAV_CLASSES,
  get match() { return match; }, get ai() { return ai; }, sandbox, game, hud, minimap, construction, setPlacing, mobile,
  vision, fogView, fog, setFog, spawner, sandbagView, statsEditor: stats, decals, world, smoke: world.smoke, showInstructions, showSetup, mapParam,
  pause(on = true) { paused = on; },
  setUserPause, get userPaused() { return userPaused; }, difficulty, tactics, setup, help, saveGame, toMainMenu, captureSave: () => captureSave(saveParts), applySave: save => applySave(saveParts, save), resumeSave,
  // Advance the simulation by `seconds` in fixed steps, independent of real time.
  step(seconds) {
    const n = Math.round(seconds / SIM.stepSeconds);
    for (let i = 0; i < n; i++) simStep(SIM.stepSeconds);
    return state.time;
  },
  // Rebuild dirty chunks (all, or up to `limit`) and render one frame immediately.
  render(limit = Infinity) { view.update(0, limit); updateFogView(1); decals.flush(); mechView.update(units, selected, camera); sandbagView.update(construction); updateMatchView(0.3); view.render(); return debug.stats(); },
  stats: () => debug.stats(),
  campaignBattle, campaignEnd, campaignScreen, showCampaign,      // (Campaign Mode, v127)
  dropship, dropshipView,                                          // (Retreat, v129)
  landing, homeView, landTap, land, startLanding,                  // (the home dropship, v130)
  pristine,                                                         // (the map as it was made: tests compare the ground with it)
  ready: true,
};
