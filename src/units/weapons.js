// Weapons and loadouts (no three.js). The weapons themselves are in config.js (WEAPONS).
// Each unit type has a weaponRating and a loadout (weapon ids); the sizes of the weapons in it may add up to no
// more than the rating. Infantry: the loadout is the squad's, a weapon's size is how many soldiers carry it (rating =
// the squad); soldiers fall smallest weapons first, and a weapon with fewer soldiers left than its size can't fire.
// Vehicle weapons (mechs, Artillery, turrets) and infantry weapons can't be mixed (except on a Technical, v140); turretOnly ones are for turrets,
// artilleryOnly ones for the Artillery. A vehicle with weapon models (t.mounts) carries one weapon per attach point.
//   checkLoadout(t, ids)  is this loadout allowed for unit type t? { ok, used, rating, why }
//   setLoadout(t, ids)    make it t's loadout (if allowed): units built from now on carry it
//   arm(u, ids, rng)      give a unit its weapons: u.weapons = [{ id, w (with its rank), cool, salvo }]
// Each weapon fires on its own: its own cooldown, range and minimum range, so a unit may fire only the weapons that
// can reach its target. Rank (RANK) makes each weapon better: damage and range up (rounded up), minimum range down.
// Equipment (v74: WEAPONS with `equip`: entrenching tools, sensor, ECM) is carried the same way but never fires: it
// is left out of reach, minimum range, DPS and range circles, takes no attach point, and comes after the weapons in
// u.weapons (so weapon k still sits on attach point k). It works only while carried (Infantry: enough soldiers).
import { WEAPONS, RANK } from '../config.js';

export const weaponClass = t => (t.infantry ? 'infantry' : 'vehicle');
// Can unit type t carry weapons of this class? (v140: t.anyClass, the Technical, carries both.)
export const classOk = (w, t) => !!t.anyClass || w.class === weaponClass(t);

// A weapon's numbers at a rank (live: changes to WEAPONS or RANK apply at once).
export function rankedWeapon(base, r = 0) {
  if (!r) return base;
  return Object.create(base, {
    dmg: { get: () => Math.ceil(base.dmg * (1 + RANK.dmg * r)), enumerable: true },
    range: { get: () => Math.ceil(base.range * (1 + RANK.range * r)), enumerable: true },
    minRange: { get: () => Math.max(0, base.minRange - RANK.minRange * r), enumerable: true },
  });
}

export const loadoutSize = ids => ids.reduce((a, id) => a + (WEAPONS[id]?.size || 0), 0);
// Weapons (not equipment) in a list of ids; and equipment last (weapons keep their attach points).
const gunCount = ids => ids.filter(id => !WEAPONS[id]?.equip).length;
export const equipLast = ids => [...ids.filter(id => !WEAPONS[id]?.equip), ...ids.filter(id => WEAPONS[id]?.equip)];

// Can unit type t carry this weapon at all (leaving size and mounts aside)? The 30mm Autocannon is the turret's, the
// 155mm Howitzer the Artillery's.
export const offered = (w, t) => !w.internal && classOk(w, t) && (!w.turretOnly || !!t.isTurret) && (!w.artilleryOnly || !!t.vehicle);
// Room for one more weapon of this size? (weapon rating left, and on a vehicle with weapon models a free attach point)
export const fits = (t, ids, w) => w.size <= (t.weaponRating || 0) - loadoutSize(ids) && (w.equip || t.mounts == null || gunCount(ids) < t.mounts);

export function checkLoadout(t, ids) {
  const rating = t.weaponRating || 0, used = loadoutSize(ids);
  for (const id of ids) {
    const w = WEAPONS[id];
    if (!w) return { ok: false, used, rating, why: `no weapon called "${id}"` };
    if (!w.internal && !t.fixedLoadout && !classOk(w, t)) return { ok: false, used, rating, why: `${w.name} is ${w.class === 'infantry' ? 'an infantry' : 'a vehicle'} weapon` };
    if (w.turretOnly && !t.isTurret) return { ok: false, used, rating, why: `${w.name} is for turrets only` };
    if (w.artilleryOnly && !t.vehicle) return { ok: false, used, rating, why: `${w.name} is for the Artillery only` };
  }
  if (t.unarmed && ids.length) return { ok: false, used, rating, why: `${t.name} can't carry weapons` };
  // A vehicle with weapon models: one weapon on each of its attach points (units/mounts.js).
  if (t.mounts != null && gunCount(ids) > t.mounts) return { ok: false, used, rating, why: `${t.name} has ${t.mounts} weapon mounts` };
  if (used > rating && !ids.every(id => WEAPONS[id].internal)) return { ok: false, used, rating, why: `too big: ${used} of ${rating}` };
  return { ok: true, used, rating, why: '' };
}

export function setLoadout(t, ids) {
  const c = checkLoadout(t, ids);
  if (c.ok) t.loadout = equipLast(ids);
  return c;
}

export function arm(u, ids = u.t.loadout || [], rng = Math.random) {
  u.weapons = equipLast(ids.filter(id => WEAPONS[id])).map(id => {
    const w = rankedWeapon(WEAPONS[id], u.rank || 0);
    return { id, w, cool: rng() * w.rof, salvo: null };
  });
  return u.weapons;
}
// After a rank change: the same weapons, at the new rank.
export function rerank(u) { for (const wi of u.weapons || []) wi.w = rankedWeapon(WEAPONS[wi.id], u.rank || 0); }

// An Infantry squad's weapons that still have enough soldiers: the biggest weapons are kept manned, so with n
// soldiers left the weapons (largest first) whose sizes add up to no more than n. Others: all their weapons.
export function usable(u) {
  if (!u.t?.infantry || !u.weapons) return u.weapons || [];
  const n = u.soldiers ?? u.t.squad;
  if (u._crewN === n && u._crewW === u.weapons) return u._crew;
  let left = n;
  const out = [];
  for (const wi of [...u.weapons].sort((a, b) => (b.w.size || 1) - (a.w.size || 1))) { const s = wi.w.size || 1; if (s <= left) { out.push(wi); left -= s; } else left = 0; }
  u._crewN = n; u._crewW = u.weapons; u._crew = out;
  return out;
}
// Summaries of what a unit (its weapons it can use) can do: the furthest any weapon reaches, the closest any can
// fire, and whether any fires over cover.
export const guns = u => usable(u).filter(wi => !wi.w.equip);
export const reach = u => guns(u).reduce((a, wi) => Math.max(a, wi.w.range), 0);
export const minReach = u => { const ws = guns(u); return ws.length ? Math.min(...ws.map(wi => wi.w.minRange || 0)) : 0; };
export const anyIndirect = u => guns(u).some(wi => wi.w.indirect);
// Does this unit carry (and, Infantry, still have the soldiers for) equipment of this kind ('etool', 'sensor', 'ecm')?
export const hasEquip = (u, kind) => !!u?.weapons?.length && usable(u).some(wi => wi.w.equip === kind);

// The same for a unit type's (stock or current) loadout, and its damage per second.
export function loadoutStats(t, ids = t.loadout || []) {
  const ws = ids.map(id => WEAPONS[id]).filter(w => w && !w.equip);
  return {
    range: ws.reduce((a, w) => Math.max(a, w.range), 0),
    minRange: ws.length ? Math.min(...ws.map(w => w.minRange || 0)) : 0,
    indirect: ws.some(w => w.indirect),
    dps: ws.reduce((a, w) => a + w.dmg / w.rof, 0),
  };
}
export const weaponDps = w => (w.equip ? 0 : w.dmg / w.rof);
export const loadoutNames = ids => {
  const n = {};
  for (const id of ids) n[id] = (n[id] || 0) + 1;
  return Object.entries(n).map(([id, k]) => `${k > 1 ? k + '× ' : ''}${WEAPONS[id]?.name || id}`).join(', ');
};
