// Saved games: the whole state of a match (or the sandbox) in one JSON file, and loading it back.
//
// A save holds the map as it was at the start (so Reset and the crater depth limit still work), the ground as it
// is now (heights, ground types, wear and scorch, features such as flooded craters and trenches), the trees, the
// buildings piece by piece (strength, blast marks, holes) and the rubble round them, every crater and rubble
// picture on the ground (replayed in order), the mechs, turrets, HQs and wrecks, Engineers' unfinished jobs, the
// economy, capture points and the enemy AI, what each side has explored, and the camera.
// Not saved: smoke and fires burning at the time, shells in flight, and each mech's exact path (mechs that were
// moving or attacking are given the same order again).
//
// Loading: the file is stashed in IndexedDB and the page reloads with ?resume, so the game starts up normally on
// the saved map and then applies the rest (applySave).
import { serializeMap, deserializeMap, encodeHeights, decodeHeights, encodeBytes, decodeBytes, encodeF32, decodeF32 } from '../maps/format.js';
import { Buildings } from '../world/buildings.js';
import { newJobId } from '../world/construction.js';
import { soldierCount } from '../units/infantry.js';
import { arm } from '../units/weapons.js';
import { saveVariants, loadVariants } from '../units/variants.js';
import { saveResearch, loadResearch } from './research.js';
import { ECONOMY, UNIT_TYPES, JUMP } from '../config.js';
import { storeFactions } from '../ui/faction.js';

export const SAVE_KIND = 'mech-rts-save';
export const SAVE_VERSION = 1;

const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;

// ---------- capture ----------
// G: the game's parts (see main.js).
export async function captureSave(G) {
  const { map, pristine, view, units, construction, decals, vision, rts, state } = G;
  const match = G.match, ai = G.ai, hf = map.hf, surface = map.surface, V = hf.verts;
  const pristineMap = await serializeMap({
    name: map.name, markers: map.markers, meta: map.meta, trees: pristine.trees, buildings: pristine.buildings,
    hf: { h: pristine.h, verts: V, size: hf.size, cells: hf.cells, bedrock: hf.bedrock },
    surface: { base: pristine.base, features: pristine.features },
  });
  const [height, base, features, damage, scorch, char, cliff] = await Promise.all([
    encodeHeights(hf.h, V), encodeBytes(surface.base), encodeBytes(surface.features), encodeF32(surface.damage), encodeF32(surface.scorch), encodeF32(surface.char), encodeBytes(surface.cliff),
  ]);
  const B = view.buildings;
  const ids = new Map();          // unit / structure object -> its id in the save
  const idOf = o => (o ? ids.get(o) ?? null : null);
  units.structures.forEach((h, k) => ids.set(h, 's' + k));
  units.list.forEach((u, k) => ids.set(u, 'u' + k));
  const jobIds = new Map(construction.jobs.filter(j => !j.done).map((j, k) => [j, k]));
  return {
    kind: SAVE_KIND, saveVersion: SAVE_VERSION, gameVersion: G.version, savedAt: new Date().toISOString(),
    mapId: G.mapId, mapName: map.name, sandbox: G.sandbox, fog: G.fog.on, time: r3(state.time),
    pristine: pristineMap,
    ground: { height, base, features, damage, scorch, char, cliff },
    trees: view.forest.trees.map(t => [r2(t.x), r2(t.z), r2(t.s), t.t, t.state, r3(t.dir || 0), r2(t.burn || 0), t.charred ? 1 : 0, t.short ? 1 : 0, t.snag ? 1 : 0]),
    buildings: {
      defs: B.list.map(b => ({ ...b.def, y: r3(b.y) })),
      // Pieces that aren't as built: [index, hp, alive, marks, broken hole]
      pieces: B.pieces.map((p, i) => (p.alive && p.hp >= p.maxHp && !p.marks.length ? null
        : [i, r2(p.hp), p.alive ? 1 : 0, p.marks.map(m => m.map(r3)), p.brk ? p.brk.map(r3) : null])).filter(Boolean),
      chunks: B.chunks.filter(c => c.alive).map(c => [r2(c.x), r2(c.z), r2(c.s), c.color, r2(c.rot), r2(c.lift || 0)]),
    },
    decals: [...decals.log, ...decals.queue],                 // (stamps still waiting for their picture sheet too: the same form)
    smoke: (G.world?.smoke?.list || []).map(c => ({ x: r2(c.x), z: r2(c.z), t: r2(c.t), life: r2(c.life) })),
    // A campaign battle (v127, game/campaign.js): its region, its veterans' unit types, and those already fielded.
    campaign: G.campaign ? { ...G.campaign, out: [...(units.vetsOut || [])] } : null,
    dropship: G.dropship?.save() || null,                       // (Retreat, v129: game/dropship.js)
    variants: [saveVariants(0), saveVariants(1)],             // each side's own unit variants (units/variants.js)
    research: [saveResearch(0), saveResearch(1)],             // what each side has researched (v86, game/research.js)
    structures: units.structures.map(h => ({ type: h.type, team: h.team, x: r2(h.x), z: r2(h.z), hp: r2(h.hp), alive: h.alive, built: h.built, yaw: r3(h.yaw), known: !!h.known, ...(h.free ? { free: 1, lift: h.lift } : {}),
      ...(h.queue ? { queue: [...h.queue], prog: r3(h.prog) } : {}) })),
    // (Mobile Infantry in the air: saved where it lands, its jump packs recharging.)
    units: units.list.filter(u => u.alive).map(u => ({
      id: idOf(u), type: u.vkey || u.type, team: u.team, x: r2(u.jump ? u.jump.x1 : u.x), z: r2(u.jump ? u.jump.z1 : u.z), yaw: r3(u.yaw), torsoYaw: r3(u.torsoYaw), hp: r2(u.hp), maxHp: u.maxHp,
      order: u.order, goal: u.goal && { x: r2(u.goal.x), z: r2(u.goal.z) }, guard: u.guard && { x: r2(u.guard.x), z: r2(u.guard.z) },
      hold: !!u.hold, defend: !!u.defend, deploy: u.deploy, deployWant: u.deployWant, holdFire: !!u.holdFire, ambush: !!u.ambush, face: u.face ?? null, garrison: u.garrison ?? null, floor: u.floor || 0, enterB: u.enterB ?? null, attack: u.attackTarget?.isGround ? null : idOf(u.attackTarget),
      attackGround: u.attackTarget?.isGround ? { x: r2(u.attackTarget.x), z: r2(u.attackTarget.z) } : null, smokeShot: !!u.smokeShot, smokeCool: r2(u.smokeCool || 0), ...(u.jumpCool > 0 || u.jump ? { jumpCool: r2(u.jump ? JUMP.cooldown : u.jumpCool) } : {}), jobs: u.jobs ? u.jobs.filter(j => jobIds.has(j)).map(j => jobIds.get(j)) : null,
      selected: G.selected.has(u), kills: u.kills || 0, ...(u.boarding ? { board: 1 } : {}), ...(u.big ? { big: 1 } : {}), ...(u.lay ? { lay: { ...u.lay } } : {}), name: u.name, portrait: u.portrait, weapons: u.weapons.map(wi => wi.id),
      ...(u.aiRole ? { ai: { role: u.aiRole, slot: u.guardSlot || null, spot: u.ambushSpot || null, sprung: !!u.ambushSprung, lie: !!u.lieLow, pt: u.expandPoint ?? null, wg: u.waveG ?? null, pp: u.postPt ?? null } } : {}),
    })),
    wrecks: units.wrecks.map(w => ({ ...w, x: r2(w.x), y: r2(w.y), z: r2(w.z) })),
    sandbags: construction.bags.map(b => [r2(b.x), r2(b.z), r3(b.rot), b.k]),
    jobs: [...jobIds.keys()].map(j => {
      const o = {};
      for (const [k, v] of Object.entries(j)) if (k !== 'structure' && k !== 'id') o[k] = typeof v === 'number' ? r3(v) : v;
      o.structure = j.structure ? idOf(j.structure) : null;
      return o;
    }),
    match: match && {
      time: r3(match.time), over: match.over, difficulty: match.difficulty, tactics: match.tactics, factions: match.factions,      // (Enemy Difficulty, v95)
      teams: match.teams.map(T => ({ credits: r2(T.credits), built: T.built, lost: T.lost,      // (queues: with their buildings)
        ...(T.hq.hidden ? { hideout: { ...T.hq.save(), queue: [...T.hq.queue], prog: r3(T.hq.prog) } } : {}) })),   // (a PFL HQ, v115)
      points: match.points.map(p => ({ control: r3(p.control), owner: p.owner })),
    },
    ai: ai && { timer: r3(ai.timer), wave: ai.wave, waveSize: ai.waveSize, turretsWanted: ai.turretsWanted, lastWave: r3(ai.lastWave || 0), nextGroup: ai.nextGroup, groups: (ai.groups || []).map(g => ({ ...g })),
      trenchSpots: (ai.trenchSpots || []).map(t => ({ x: r2(t.x), z: r2(t.z), ax: r2(t.ax), az: r2(t.az), bx: r2(t.bx), bz: r2(t.bz), done: !!t.job?.done })),
      mixedNow: ai.mixedNow || null, pushing: !!ai.pushing, mixedUntil: r3(ai.mixedUntil || 0), tacticNow: ai.tacticNow || null,     // (Enemy Tactics, v99)
      fortSpots: (ai.fortSpots || []).map(t => ({ ...t, x: r2(t.x), z: r2(t.z), job: undefined, done: !!t.job?.done })) },
    explored: await Promise.all(vision.explored.map(a => encodeBytes(a))),
    groups: G.groups ? G.groups.ids(idOf) : null,
    camera: { x: r2(rts.target.x), y: r2(rts.target.y), z: r2(rts.target.z), distance: r2(rts.distance), yaw: r3(rts.yaw), pitch: r3(rts.pitch) },
  };
}

// A file name for a save: mech-rts-<map>-<date>-<time>.json
export function saveFileName(save) {
  const slug = (save.mapName || 'map').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map';
  const d = new Date(save.savedAt), p = n => String(n).padStart(2, '0');
  return `mech-rts-${slug}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}

// Check a parsed file is a save this version can load. Throws an Error with a readable message.
export function checkSave(json) {
  if (!json || typeof json !== 'object' || json.kind !== SAVE_KIND) throw new Error('That file is not a Mech RTS saved game.');
  if (!(json.saveVersion <= SAVE_VERSION)) throw new Error('That saved game is from a newer version of the game. Reload to get the latest version.');
  if (!json.pristine || !json.ground) throw new Error('That saved game is incomplete.');
  return json;
}

// The map to start the game on.
export function saveMap(save) { return deserializeMap(save.pristine); }

// ---------- the battlefield alone (v129) ----------
// The ground, trees, buildings, ground pictures, sandbags and wrecks, as captureSave has them, without units or the
// match. Campaign Mode keeps one per region (game/campaign.js, worldKey), so a region fought over again keeps its scars.
const WORLD_WRECKS = 160;
export async function captureWorld(G) {
  const { map, view, decals, units, construction } = G, hf = map.hf, surface = map.surface, V = hf.verts;
  const [height, base, features, damage, scorch, char, cliff] = await Promise.all([
    encodeHeights(hf.h, V), encodeBytes(surface.base), encodeBytes(surface.features), encodeF32(surface.damage), encodeF32(surface.scorch), encodeF32(surface.char), encodeBytes(surface.cliff),
  ]);
  const B = view.buildings;
  return {
    kind: 'mech-rts-world', gameVersion: G.version, verts: V, savedAt: new Date().toISOString(),
    ground: { height, base, features, damage, scorch, char, cliff },
    trees: view.forest.trees.map(t => [r2(t.x), r2(t.z), r2(t.s), t.t, t.state, r3(t.dir || 0), r2(t.burn || 0), t.charred ? 1 : 0, t.short ? 1 : 0, t.snag ? 1 : 0]),
    buildings: {
      defs: B.list.map(b => ({ ...b.def, y: r3(b.y) })),
      pieces: B.pieces.map((p, i) => (p.alive && p.hp >= p.maxHp && !p.marks.length ? null
        : [i, r2(p.hp), p.alive ? 1 : 0, p.marks.map(m => m.map(r3)), p.brk ? p.brk.map(r3) : null])).filter(Boolean),
      chunks: B.chunks.filter(c => c.alive).map(c => [r2(c.x), r2(c.z), r2(c.s), c.color, r2(c.rot), r2(c.lift || 0)]),
    },
    decals: [...decals.log, ...decals.queue],                 // (stamps still waiting for their picture sheet too: the same form)
    sandbags: construction.bags.map(b => [r2(b.x), r2(b.z), r3(b.rot), b.k]),
    wrecks: units.wrecks.slice(-WORLD_WRECKS).map(w => ({ ...w, x: r2(w.x), y: r2(w.y), z: r2(w.z) })),     // (the newest)
  };
}
// Put the ground, trees, buildings and ground pictures back (w: captureWorld's, or a saved game). Before the match is
// made (its HQ pads are levelled on it). Returns false if it isn't for a map this size.
export async function applyWorld(G, w) {
  if (w.verts != null && w.verts !== G.map.hf.verts) return false;
  const { map, view, decals } = G;
  const hf = map.hf, surface = map.surface, V = hf.verts, N = V * V, g = w.ground;
  const [h, base, features, damage, scorch] = await Promise.all([
    decodeHeights(g.height, V), decodeBytes(g.base, N, 'ground'), decodeBytes(g.features, N, 'features'), decodeF32(g.damage, N, 'wear'), decodeF32(g.scorch, N, 'scorch'),
  ]);
  hf.h.set(h);
  surface.base.set(base); surface.features.set(features); surface.damage.set(damage); surface.scorch.set(scorch);
  surface.char.fill(0);
  if (g.char) surface.char.set(await decodeF32(g.char, N, 'ash'));           // (saves before v37 have none)
  if (g.cliff) surface.cliff.set(await decodeBytes(g.cliff, N, 'cliffs'));   // (before v38: the map's own cliffs, found at start)
  view.terrain.rebuildAll();
  view.rebuildWater();
  // Trees as they were (standing, fallen, burning, gone).
  view.forest.setTrees(w.trees.map(([x, z, s, t, st, dir, burn, charred, short, snag]) => ({ x, z, s, t, state: st, dir, burn, charred: !!charred, short: !!short, snag: !!snag })));
  view.trees.setForest(view.forest);
  // Buildings, piece by piece, and the rubble round them.
  const B = new Buildings(w.buildings.defs, hf);
  // Before v39 a wall had ten pieces (now five segments): in such a save the pieces no longer line up, so its
  // buildings come back undamaged.
  const oldWalls = (parseInt(String(w.gameVersion).replace(/\D/g, ''), 10) || 0) < 39 && w.buildings.defs.some(d => d.type === 'wall');
  for (const [i, hp, alive, marks, brk] of oldWalls ? [] : w.buildings.pieces) {
    const p = B.pieces[i];
    if (!p) continue;
    p.hp = hp; p.alive = !!alive; p.marks = marks || []; p.brk = brk || null;
  }
  for (const b of B.list) B._settle(b);
  B.falling.length = 0; B.changed.clear(); B._rubble = [];
  B.chunks = w.buildings.chunks.map(([x, z, s, color, rot, lift]) => ({ x, z, s, color, rot, lift, alive: true }));
  B.heaps.length = 0;
  for (const c of B.chunks) { const key = Math.round(c.x / 0.8) * 4096 + Math.round(c.z / 0.8); B.piles.set(key, (B.piles.get(key) || 0) + 1); }
  view.buildings = B;
  view.buildingView.setBuildings(B);
  decals.clear();
  decals.replay(w.decals);
  return true;
}
// The sandbags and wrecks, once the match's units are set up (clearing the units clears these too).
export function applyWorldLate(G, w) {
  G.construction.bags = (w.sandbags || []).map(([x, z, rot, k]) => ({ x, z, rot, k }));
  G.construction.bagsVersion++;
  G.units.wrecks.push(...(w.wrecks || []).map(o => ({ ...o })));
}

// ---------- apply ----------
// After the game has started up on saveMap(save): put everything back as it was. G: the game's parts, plus
// newMatch() (sets up a Match and AI with their HQs, no units) and clearUnits().
export async function applySave(G, save) {
  const { view, units, construction, vision, rts, state, nav } = G;
  await applyWorld(G, save);
  // Units.
  G.clearUnits();
  const byId = new Map();
  let mt = null;
  if (save.match) {
    G.world.keepGround = true;                  // (the saved ground is already as it was: don't level the HQ pads again)
    // Both sides' factions (v109 the enemy's, v115 yours too; older saves: United Empire against the saved enemy),
    // before the new match and its AI are made with them; they become the device's choice too.
    const factions = [save.match.factions?.[0] || 'human', save.match.factions?.[1] || 'human'];
    storeFactions(factions);
    const m = mt = G.newMatch(factions, save.match.teams.map(t => t.hideout?.bi ?? null));
    G.world.keepGround = false;
    // Research (v86): before the variants (their loadouts may use it) and the units (whose stats follow it).
    if (save.research) { loadResearch(0, save.research[0]); loadResearch(1, save.research[1]); }
    // Each side's variants (after the new match: its AI designs fresh ones), before the units and queues of them.
    if (save.variants) { loadVariants(0, save.variants[0]); loadVariants(1, save.variants[1]); }
    // (The HQ structures: by side; a PFL side has none, v115.)
    save.structures.forEach((s, k) => { const hq = s.type === 'hq' && m.teams[s.team]?.hq; if (hq && !hq.hidden) byId.set('s' + k, hq); });
    m.time = save.match.time; m.over = save.match.over;
    // Enemy Difficulty (v95): the saved game's own (older saves: Normal); it becomes the device's choice too.
    m.difficulty = save.match.difficulty || 'normal';
    try { localStorage.setItem('mechrts.difficulty', m.difficulty); } catch { /* not remembered */ }
    // Enemy Tactics (v99): the same (older saves: Cautious, the way the enemy fought before).
    m.tactics = save.match.tactics || 'cautious';
    try { localStorage.setItem('mechrts.tactics', m.tactics); } catch { /* not remembered */ }
    save.match.teams.forEach((t, k) => {
      Object.assign(m.teams[k], { credits: t.credits, built: t.built, lost: t.lost });
      const H = m.teams[k].hq;
      if (t.hideout && H.hidden) { H.load(t.hideout); H.queue = [...(t.hideout.queue || [])]; H.prog = t.hideout.prog || 0; }
      // Saves before v39 had one queue per side, at the HQ: refunded (mechs now come from a Mech Lab).
      for (const q of t.queue || []) m.teams[k].credits = Math.min(ECONOMY.maxCredits, m.teams[k].credits + (UNIT_TYPES[q]?.cost || 0));
    });
    save.match.points.forEach((p, k) => { if (m.points[k]) Object.assign(m.points[k], p); });
    if (save.ai && G.ai) {
      Object.assign(G.ai, save.ai);
      // Trench sections: a finished one is a done job; an unfinished one is found again among the jobs below (or rebuilt).
      G.ai.trenchSpots = (save.ai.trenchSpots || []).filter(t => t.done).map(t => ({ ...t, job: { done: true } }));
      G.ai.fortSpots = (save.ai.fortSpots || []).filter(t => t.done).map(t => ({ ...t, job: { done: true } }));
    }
  }
  if (!save.match && save.research) { loadResearch(0, save.research[0]); loadResearch(1, save.research[1]); }
  if (!save.match && save.variants) loadVariants(0, save.variants[0]);
  G.onVariants?.();                               // (the HUD's build buttons for them)
  save.structures.forEach((s, k) => {
    if (!s.alive && s.type !== 'hq') return;          // a destroyed turret is only its wreck now (saved with the wrecks)
    let h = byId.get('s' + k);
    if (!h) { h = units.addStructure(s.type, s.team, s.x, s.z, s.built ?? 1); byId.set('s' + k, h); }
    h.hp = s.hp; h.yaw = s.yaw; h.known = s.known;
    if (s.free) { h.free = true; h.lift = s.lift; }
    if (s.built !== undefined) h.built = s.built;
    if (s.queue && mt) { mt._prod(h); h.queue = [...s.queue]; h.prog = s.prog || 0; }
    if (!s.alive) units.kill(h);
  });
  for (const s of save.units) {
    const u = units.spawn(s.type, s.team, s.x, s.z, s.yaw);
    if (u.t.infantry && !!s.big !== !!u.big) { u.big = !!s.big; u.t = units.typeOf(u); }   // (a squad not yet resupplied since the squad-size upgrade)
    if (s.kills) units.setKills(u, s.kills, false);               // (rank and its stats)
    if (s.name) { units.usedPortraits[u.team]?.delete(u.portrait); u.name = s.name; u.portrait = s.portrait; units.usedPortraits[u.team]?.add(u.portrait); }
    u.hp = s.hp; u.maxHp = s.maxHp; u.torsoYaw = s.torsoYaw;
    if (s.deploy !== undefined && u.t.deploy) { u.deploy = s.deploy; u.deployWant = !!s.deployWant; }
    u.holdFire = !!s.holdFire; u.ambush = !!s.ambush; u.face = s.face ?? null;
    if (s.ai) { u.aiRole = s.ai.role; u.guardSlot = s.ai.slot; u.ambushSpot = s.ai.spot; u.ambushSprung = s.ai.sprung; u.lieLow = s.ai.lie; u.expandPoint = s.ai.pt ?? null; u.waveG = s.ai.wg ?? null; u.postPt = s.ai.pp ?? null; }
    u.smokeCool = s.smokeCool || 0;
    if (s.jumpCool) u.jumpCool = s.jumpCool;                    // (Mobile Infantry's jump recharging, v113)
    if (s.weapons) arm(u, s.weapons, units.rng);                // its own loadout (it may differ from the stock one)
    if (u.t.infantry) u.soldiers = soldierCount(u);              // (no soldiers falling just for being loaded)
    if (s.guard) u.guard = { ...s.guard };
    byId.set(s.id, u);
    if (s.selected) G.selected.add(u);
  }
  if (save.dropship) G.dropship?.load(save.dropship);
  for (const s of save.units) if (s.board && byId.get(s.id)) byId.get(s.id).boarding = true;      // (on their way aboard)
  if (save.campaign) units.vetsOut = new Set([...(units.vetsOut || []), ...(save.campaign.out || [])]);   // (veterans fielded, killed ones too)
  G.groups?.restore(save.groups, byId);
  units.wrecks.push(...save.wrecks.map(w => ({ ...w })));
  // Engineers' unfinished jobs.
  const jobs = save.jobs.map(j => ({ ...j, id: newJobId(), structure: j.structure ? byId.get(j.structure) || null : null }));
  construction.jobs.push(...jobs);
  construction.bags = (save.sandbags || []).map(([x, z, rot, k]) => ({ x, z, rot, k }));
  construction.bagsVersion++;
  // A turret that was being taken down (built < 1 but no job building it) is whole again.
  for (const h of units.structures) if (h.type === 'turret' && h.built < 1 && !jobs.some(j => j.structure === h)) h.built = 1;
  // Orders again.
  for (const s of save.units) {
    const u = byId.get(s.id);
    if (!u) continue;
    const target = s.attack ? byId.get(s.attack) : null;
    if (s.jobs?.length) construction.assign([u], s.jobs.map(k => jobs[k]).filter(Boolean));
    else if (s.order === 'attack' && target?.alive) units.attack([u], target);
    else if (s.order === 'attack' && s.attackGround) { units.attackGround([u], s.attackGround.x, s.attackGround.z); u.smokeShot = !!s.smokeShot; }
    else if ((s.order === 'move' || s.order === 'amove') && s.goal) units.order([u], s.order, s.goal.x, s.goal.z);
    else if (s.hold || s.defend) units.stop([u]);
    if (s.defend) units.defend([u], true);
    // Infantry inside a building, or on their way in.
    if (s.garrison != null && view.buildings.list[s.garrison]) { units._garrison(u, s.garrison); u.floor = s.floor || 0; }
    else if (s.order === 'enter' && s.enterB != null) units.enter([u], s.enterB);
    // A Bridging Tank (v111): its bridge down, being laid, or on its way to lay it.
    if (s.lay?.state === 'laid') units.restoreBridge(u, s.lay);
    else if (s.lay?.state === 'go') units.layBridge([u], s.lay.tx, s.lay.tz);
    else if (s.lay) { u.lay = { ...s.lay }; u.order = 'lay'; u.deploy = s.deploy || 0; }
  }
  units.events.length = 0;
  // Smoke screens still hanging.
  if (G.world?.smoke) { G.world.smoke.clear(); for (const c of save.smoke || []) Object.assign(G.world.smoke.add(c.x, c.z, c.life), { t: c.t }); }
  nav.rebuild();
  // Explored ground, and the camera.
  G.setFog(save.fog);
  if (save.explored) {
    const n = vision.explored[0].length;
    const ex = await Promise.all(save.explored.map(l => decodeBytes(l, n, 'explored')));
    ex.forEach((a, k) => vision.explored[k]?.set(a));
    vision.update(Infinity, true);
    G.fogView.snap(vision);
  }
  state.time = save.time || 0;
  const c = save.camera;
  if (c) { rts.target.set(c.x, c.y, c.z); rts.distance = c.distance; rts.yaw = c.yaw; rts.pitch = c.pitch; rts.update(0); }
}

// ---------- hand-off between page loads (IndexedDB: saves can be larger than localStorage allows) ----------
function db() {
  return new Promise((res, rej) => {
    const q = indexedDB.open('mechrts', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
// key 'resume': a game handed over by Load Game for the next page load; 'continue': the game left with Main Menu
// (Continue Game on the title screen).
export async function stashSave(text, key = 'resume') {
  const d = await db();
  await new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(text, key); t.oncomplete = res; t.onerror = () => rej(t.error); });
  d.close();
}
export async function takeStash(key = 'resume') {
  const d = await db();
  const text = await new Promise((res, rej) => { const t = d.transaction('kv', 'readonly'), q = t.objectStore('kv').get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  d.close();
  return text || null;
}
export async function clearStash(key) {
  const d = await db();
  await new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(key); t.oncomplete = res; t.onerror = () => rej(t.error); });
  d.close();
}
// Every key starting with prefix (a finished or abandoned campaign's battlefields, v129).
export async function clearStashPrefix(prefix) {
  const d = await db();
  await new Promise((res, rej) => {
    const t = d.transaction('kv', 'readwrite'), q = t.objectStore('kv').openCursor();
    q.onsuccess = () => { const c = q.result; if (!c) return; if (String(c.key).startsWith(prefix)) c.delete(); c.continue(); };
    t.oncomplete = res; t.onerror = () => rej(t.error);
  });
  d.close();
}
