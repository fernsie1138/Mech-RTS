// Campaign Mode (v127): a series of battles across a planet (no three.js).
//
// The planet is a map of regions (CAMPAIGN.regions) joined by routes. The player starts owning one (the home region);
// the enemy holds the rest. A region the enemy holds next to one of the player's can be attacked: its battle is a
// Random Map (its own seed, size and tile set, fixed when the campaign is made). Winning takes the region; taking
// them all wins the campaign. A lost battle can be fought again.
//
// Veterans: after a battle the player picks the roster (at most CAMPAIGN.keep): the surviving units of a won battle
// (or those that got away), and every veteran already on it, those that sat the battle out too (v132); one left out goes.
// In later battles each veteran is a build card of its own at the building that makes its unit (a unit type in
// UNIT_TYPES under '<base>:V<id>:0', like a variant: units/variants.js), at its rank, with its name, portrait and
// loadout, and costs CAMPAIGN.rankCost (25%) more per rank. Each can be fielded once a battle. A veteran killed is
// gone for good (won or lost); one that survives a lost battle stays on the roster with its new kills.
//
// Retreat (v129, game/dropship.js): a dropship pulls the player's forces out; those aboard come through (kept as after
// a win), those left behind are lost, and the region stays the enemy's. A region's battlefield is kept between its
// battles (worldKey), so its craters and ruins are still there when it is fought over again.
//
// The campaign is kept on the device (localStorage CAMPAIGN_KEY). A battle's page has ?campaign=<region id>; its
// veterans' types are registered (registerVets) before the match, and a saved game of it keeps them (save.campaign).
import { UNIT_TYPES, PRODUCER, CAMPAIGN, RANK, TILESETS, FACTIONS, DIFFICULTY_KEYS } from '../config.js';
import { variantType } from '../units/variants.js';

export const CAMPAIGN_KEY = 'mechrts.campaign';
export const RANK_TITLES = ['Recruit', 'Private First Class', 'Corporal', 'Sergeant'];
export const rankOf = kills => RANK.kills.filter(k => (kills || 0) >= k).length;

const REGION_NAMES = ['Ashfall Basin', 'Cinder Reach', 'Kessel Plateau', 'Hollow Marches', 'Varn Highlands', 'Redwater Flats',
  'Tamsin Rift', 'Gorran Steppe', 'Ironvale', 'Saltmere', 'Duskfield', 'Orrin Gap', 'Brannock Downs', 'Sable Coast', 'Thule Expanse', 'Corvane Hills'];
const PLANET_NAMES = ['Kepler Vesta', 'Orun IV', 'Hadrel', 'Tessaris', 'New Calder', 'Yaru Prime', 'Morrow', 'Aldane'];

// A small seeded random number generator (the same campaign from the same seed).
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
// Do segments ab and cd cross (not just touch at an end)?
function crosses(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  if (a === c || a === d || b === c || b === d) return false;
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

// A new campaign. factions: [yours, the enemy's]. (Its Enemy Difficulty follows the regions taken: campaignDifficulty.)
export function newCampaign(seed, factions = ['human', 'human']) {
  const R = rng(seed + 7), n = CAMPAIGN.regions;
  // Regions spread over the planet's face (a disc of radius 1; x, y in -1..1), no two too close.
  const pts = [];
  for (let tries = 0; pts.length < n && tries < 5000; tries++) {
    const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 0.82, p = { x: Math.cos(a) * r, y: Math.sin(a) * r };
    if (pts.every(q => Math.hypot(q.x - p.x, q.y - p.y) > 0.5 - tries / 20000)) pts.push(p);
  }
  // Routes: a spanning tree of the shortest links (so every region can be reached), then more short links that cross none.
  const links = [], key = (i, j) => (i < j ? `${i}-${j}` : `${j}-${i}`), have = new Set();
  const add = (i, j) => { links.push([i, j]); have.add(key(i, j)); };
  const dist = (i, j) => Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
  const inTree = new Set([0]);
  while (inTree.size < pts.length) {
    let best = null;
    for (const i of inTree) for (let j = 0; j < pts.length; j++) if (!inTree.has(j) && (!best || dist(i, j) < best[2])) best = [i, j, dist(i, j)];
    add(best[0], best[1]); inTree.add(best[1]);
  }
  const pairs = [];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (!have.has(key(i, j))) pairs.push([i, j, dist(i, j)]);
  pairs.sort((a, b) => a[2] - b[2]);
  for (const [i, j, d] of pairs) {
    if (d > 0.95) break;
    if (links.some(([a, b]) => crosses(pts[i], pts[j], pts[a], pts[b]))) continue;
    if (R() < 0.75) add(i, j);
  }
  const names = [...REGION_NAMES].sort(() => R() - 0.5);
  const sets = Object.keys(TILESETS);
  // Home: the region furthest west.
  const home = pts.reduce((b, p, i) => (p.x < pts[b].x ? i : b), 0);
  const regions = pts.map((p, i) => ({
    id: i, name: names[i % names.length], x: +p.x.toFixed(3), y: +p.y.toFixed(3),
    links: links.filter(l => l.includes(i)).map(l => (l[0] === i ? l[1] : l[0])).sort((a, b) => a - b),
    size: CAMPAIGN.sizes[Math.floor(R() * CAMPAIGN.sizes.length)], tileset: sets[Math.floor(R() * sets.length)],
    seed: Math.floor(R() * 1e9) + 1, owner: i === home ? 0 : 1,
  }));
  return {
    version: 1, seed, planet: PLANET_NAMES[Math.floor(R() * PLANET_NAMES.length)],
    factions: factions.map(f => (FACTIONS[f] ? f : 'human')), home, regions,
    roster: [], nextVet: 1, battles: 0, wins: 0, losses: 0, won: false,
    art: pickArt(R()),
  };
}

// The planet's picture (v135): one of David's planet images (PLANETS) and one quarter of it (0 top right, 1 top
// left, 2 bottom left, 3 bottom right), picked at random for each campaign and kept with it. Each image's disc:
// centre (cx, cy) and radius r as fractions of the image's width.
export const PLANETS = [
  { url: 'assets/planets/planet1.jpg', cx: 0.5156, cy: 0.5000, r: 0.4717 },
  { url: 'assets/planets/planet2.jpg', cx: 0.5156, cy: 0.5000, r: 0.4717 },
  { url: 'assets/planets/planet3.jpg', cx: 0.5156, cy: 0.5000, r: 0.4717 },
  { url: 'assets/planets/planet4.jpg', cx: 0.5098, cy: 0.4922, r: 0.4639 },
  { url: 'assets/planets/planet5.jpg', cx: 0.5159, cy: 0.5000, r: 0.4721 },
  { url: 'assets/planets/planet6.jpg', cx: 0.5195, cy: 0.5004, r: 0.4749 },
  { url: 'assets/planets/planet7.jpg', cx: 0.5227, cy: 0.5020, r: 0.4701 },
];
export function pickArt(rand = Math.random()) {
  const n = Math.min(PLANETS.length * 4 - 1, Math.floor(rand * PLANETS.length * 4));
  return { img: n >> 2, quarter: n & 3 };
}
// The campaign's picture; an older campaign (or one whose image has gone) is given one now (and kept when next saved).
export function planetArt(c) {
  if (!c.art || !PLANETS[c.art.img] || !(c.art.quarter >= 0 && c.art.quarter < 4)) c.art = pickArt(Math.random());
  return c.art;
}

// Enemy Difficulty (v128): it starts on Normal and goes one step harder every CAMPAIGN.harderEvery (2) regions
// taken (Normal, Normal, Advanced, Advanced, Expert...). Retrying a lost battle doesn't change it.
export const taken = c => c.regions.filter(r => r.owner === 0 && r.id !== c.home).length;
export const campaignDifficulty = c => DIFFICULTY_KEYS[Math.min(DIFFICULTY_KEYS.length - 1, Math.floor(taken(c) / CAMPAIGN.harderEvery))];
// How many more regions to take before it gets harder (null: as hard as it gets).
export function untilHarder(c) {
  const step = Math.floor(taken(c) / CAMPAIGN.harderEvery);
  return step >= DIFFICULTY_KEYS.length - 1 ? null : (step + 1) * CAMPAIGN.harderEvery - taken(c);
}

// Regions the player can attack: the enemy's, next to one of the player's.
export function attackable(c) {
  return c.regions.filter(r => r.owner !== 0 && r.links.some(j => c.regions[j].owner === 0)).map(r => r.id);
}

// Kept on the device.
export function loadCampaign() {
  try { const t = localStorage.getItem(CAMPAIGN_KEY); const c = t && JSON.parse(t); return c?.regions ? c : null; } catch { return null; }
}
export function saveCampaign(c) { try { localStorage.setItem(CAMPAIGN_KEY, JSON.stringify(c)); return true; } catch { return false; } }
export function clearCampaign() { try { localStorage.removeItem(CAMPAIGN_KEY); } catch { /* nothing kept */ } }

// ---------- veterans ----------
// A roster entry: { id, base (unit type), loadout (weapon ids), armour, kills, name, portrait }.
export const vetKey = v => `${v.base}:V${v.id}:0`;
export const vetCost = v => Math.round((UNIT_TYPES[v.base]?.cost || 0) * (1 + CAMPAIGN.rankCost * rankOf(v.kills)));
const sameList = (a = [], b = []) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);

// A veteran as a unit type: its unit's (read live), with its own loadout and armour, its price for its rank, and
// named after the soldier. (Its marks only show if its loadout isn't the stock one.)
export function vetType(v) {
  const B = UNIT_TYPES[v.base], V = variantType(v.base, `V${v.id}`, 0, { loadout: v.loadout || B.loadout || [], armour: v.armour || 0 });
  const stock = sameList(v.loadout || B.loadout, B.loadout) && !v.armour, surname = String(v.name || '').split(' ').slice(-1)[0];
  return Object.create(V, {
    vet: { value: v.id, enumerable: true }, veteran: { value: v, enumerable: true },
    variant: { value: stock ? null : 'V', enumerable: true },
    name: { get() { return `${V.name} (${v.name})`; }, enumerable: true },
    short: { get() { return `${stock ? B.short || B.name : V.short} · ${surname}`; }, enumerable: true },
    cost: { get() { return vetCost(v); }, enumerable: true },
  });
}

// Make the veterans' unit types (and forget any made before). Returns their keys.
export function registerVets(list = []) {
  for (const k of Object.keys(UNIT_TYPES)) if (/^[^:]+:V\d+:0$/.test(k)) { delete UNIT_TYPES[k]; delete PRODUCER[k]; }
  return list.filter(v => UNIT_TYPES[v.base]).map(v => {
    const k = vetKey(v);
    UNIT_TYPES[k] = vetType(v);
    PRODUCER[k] = PRODUCER[v.base];
    return k;
  });
}

// What a unit would be on the roster (its veteran id if it is one, else none yet).
export function entryOf(u) {
  const T = UNIT_TYPES[u.vkey || u.type];
  return { id: T?.vet ?? u.vet ?? null, base: u.type, loadout: [...(T?.loadout || [])], armour: T?.armour || 0, kills: u.kills || 0, name: u.name, portrait: u.portrait };
}
// Can this unit be kept as a veteran? (Fighting units: not Engineers, turrets, structures or a laid bridge.)
export const keepable = u => u.alive && u.team === 0 && !u.isStructure && !u.jobs && !(u.lay && u.lay.state === 'laid') && !!UNIT_TYPES[u.type];

// After a battle in region id. out: ids of the veterans fielded; alive: the roster entries of those that came through
// (updated kills); kept (a win or a retreat): the entries the player chose to keep (veterans and new ones, id null for
// new). retreat (v129): the player pulled out on a dropship: the region stays the enemy's (a loss), but the units
// aboard (alive) are kept as after a win; the veterans left behind are gone. Returns the campaign (changed in place).
//
// pick (v132): the whole roster as the player chose it at the debrief: the veterans kept (those that sat the battle out
// and those that came through) and the new units kept (id null; only after a win or a retreat). Veterans left out are
// dismissed; a veteran killed or left behind can't be picked. Without pick, the veterans that sat it out stay.
export function afterBattle(c, id, won, { out = [], alive = [], kept = [], retreat = false, pick = null } = {}) {
  const region = c.regions[id];
  c.battles++;
  const living = new Map(alive.filter(e => e.id != null).map(e => [e.id, e]));
  if (pick) {
    const outSet = new Set(out), ok = new Set(c.roster.filter(v => !outSet.has(v.id) || living.has(v.id)).map(v => v.id));
    const old = new Map(c.roster.map(v => [v.id, v])), seen = new Set();
    c.roster = pick.filter(e => (e.id == null ? (won || retreat) : ok.has(e.id) && !seen.has(e.id) && seen.add(e.id)))
      .slice(0, CAMPAIGN.keep)
      .map(e => (e.id == null ? { ...e, id: c.nextVet++ } : { ...old.get(e.id), ...(living.get(e.id) || {}), id: e.id }));
  } else if (won || retreat) {
    const outSet = new Set(out);
    const stay = c.roster.filter(v => !outSet.has(v.id));
    const fresh = kept.slice(0, Math.max(0, CAMPAIGN.keep - stay.length)).map(e => ({ ...e, id: e.id ?? c.nextVet++ }));
    c.roster = [...stay, ...fresh];
  }
  if (won) {
    if (region) region.owner = 0;
    c.wins++;
    c.won = c.regions.every(r => r.owner === 0);
  } else {
    c.losses++;
    if (retreat) c.retreats = (c.retreats || 0) + 1;
    // The veterans killed are gone; the ones that came through keep their new kills.
    else if (!pick) c.roster = c.roster.filter(v => !out.includes(v.id) || living.has(v.id)).map(v => (living.has(v.id) ? { ...v, ...living.get(v.id), id: v.id } : v));
  }
  return c;
}

// The battlefield of a region as it was left (v129, savegame.js captureWorld), kept in IndexedDB under this key, so a
// region fought over again keeps its craters, ruins and wrecks. (WORLD_PREFIX: every campaign's.)
export const WORLD_PREFIX = 'campaign-world:';
export const worldKey = (seed, id) => `${WORLD_PREFIX}${seed}:${id}`;
