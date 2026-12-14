// Research (v86; no three.js): what each side has researched at its Research Lab (RESEARCH in config.js), and how
// that changes its units' stats. Kept per side, like the variants (units/variants.js); saved in games.
//   researched(team, id)                 done?
//   addResearch(team, id)                it is done (Match, when the lab finishes it)
//   bonusFor(team, base)                 { rating, speed, squad } for units of base type `base` (a variant's base)
//   researchedType(t, key, team, big)    unit type t (key: its UNIT_TYPES key) with its side's research, read live
//   clearResearch / saveResearch / loadResearch
// Weapon and engine upgrades apply to every unit of the type at once (and to its variants). The Infantry squad size
// applies to squads built after it, and to older squads once they resupply (big: that squad has it).
import { RESEARCH, WEAPONS } from '../config.js';
import { MOVE } from '../units/movers.js';

const done = [new Set(), new Set()];

export const researched = (team, id) => !!done[team]?.has(id);
export function addResearch(team, id) { if (RESEARCH[id] && done[team]) done[team].add(id); }
export function clearResearch(team) { done[team]?.clear(); }
export const saveResearch = team => [...(done[team] || [])];
export function loadResearch(team, list) { clearResearch(team); for (const id of list || []) addResearch(team, id); }

export function bonusFor(team, base) {
  const b = { rating: 0, speed: 0, squad: 0 };
  for (const id of done[team] || []) {
    const r = RESEARCH[id];
    if (!r || !(r.units || [r.unit]).includes(base)) continue;
    b.rating += r.rating || 0;
    b.speed += r.speed || 0;
    if (r.squad) b.squad = Math.max(b.squad, r.squad);
  }
  return b;
}

// A loadout filled up with rifles (or `fill`) to `rating`: the new soldiers' guns.
export function fillLoadout(ids, rating, fill = 'rifle') {
  const out = [...ids], size = id => WEAPONS[id]?.size || 0;
  let used = out.reduce((a, id) => a + size(id), 0);
  while (WEAPONS[fill] && used + size(fill) <= rating) { out.push(fill); used += size(fill); }
  return out;
}

export function researchedType(t, key, team, big = false) {
  if (!t || team == null) return t;
  const b = bonusFor(team, String(key).split(':')[0]);
  const squad = big && t.infantry && b.squad > (t.squad || 0) ? b.squad : 0;
  if (!b.rating && !b.speed && !squad) return t;
  const extra = squad ? squad - t.squad : 0, props = {};
  if (b.rating || extra) props.weaponRating = { get: () => (t.weaponRating || 0) + b.rating + extra, enumerable: true };
  if (b.speed) props.speed = { get: () => (MOVE.speeds[t.cls] * (t.speed || 1) + b.speed) / MOVE.speeds[t.cls], enumerable: true };
  if (squad) {
    props.squad = { value: squad, enumerable: true };
    props.hp = { get: () => Math.round(t.hp * squad / t.squad), enumerable: true };
    props.loadout = { get: () => fillLoadout(t.loadout || [], (t.weaponRating || 0) + b.rating + extra), enumerable: true };
  }
  return Object.create(t, props);
}
