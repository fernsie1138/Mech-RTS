// Unit variants (no three.js): a side's own versions of the mechs (made in the Mech Lab) and of the Infantry squad
// (made in the Barracks), each with its own loadout and, for mechs, armour traded for weapon rating (VARIANT in
// config.js). Each is named by its loadout's marks (v88: WEAPONS[..].icon, calibre for the mechs' guns: "Light Mech 20 PL",
// a squad's special weapons: "Infantry M AT"); no two of a side's variants of a unit may share them. Internally each
// still has a letter (A, B, C... per unit and per side) for its key.
// A variant is a unit type of its own, kept in UNIT_TYPES under a key 'scout:A:0' (base type : letter : side), so
// queues, prices and spawning work as for any unit (Units.spawn gives the unit type = the base, vkey = the variant).
//   addVariant(team, base, { loadout, armour })   a new variant (if its loadout fits): its key, or { error }
//   variantsOf(team, base?)                       the side's variant keys (of one base type)
//   clearVariants(team)                           forget a side's variants (a new match, a loaded game)
//   saveVariants(team) / loadVariants(team, list) as plain data (saved games; the player's are kept on the device)
import { UNIT_TYPES, PRODUCER, VARIANT, WEAPONS } from '../config.js';
import { checkLoadout } from './weapons.js';
import { researchedType } from '../game/research.js';

export const baseOf = key => key.split(':')[0];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const lists = [[], []];                       // per side: variant keys, in order made

// The variant's stats: the base type's (read live), with its own loadout, and armour (-1..1) moving strength and
// weapon rating the other way.
// A loadout's marks (WEAPONS[..].icon: a squad's M, AT, F, L, H, E, S; a mech's 20, 40, 75, 120, PL, RG, S, ECM), one
// each, always in the same order (WEAPONS'), so the same weapons always read the same.
export const ORDER = id => Object.keys(WEAPONS).indexOf(id);      // (weapons in this order everywhere their marks show)
// A weapon carried more than once shows it (v97): a letter repeated ("HH": two Heavy Machine Guns), longer marks with a
// count ("2×AT", "2×20").
export const markOf = (icon, n) => n <= 1 ? icon : icon.length === 1 ? icon.repeat(n) : `${n}×${icon}`;
// A list of weapon ids (or { id } entries) -> its marks, one per different weapon, in WEAPONS order, with counts.
// keep(W): which weapons show (default: all with an icon).
export function weaponMarks(list, keep = () => true) {
  const n = new Map();
  for (const e of list) { const id = typeof e === 'string' ? e : e.id, W = WEAPONS[id]; if (W?.icon && keep(W)) n.set(id, (n.get(id) || 0) + 1); }
  return [...n.keys()].sort((a, b) => ORDER(a) - ORDER(b)).map(id => markOf(WEAPONS[id].icon, n.get(id)));
}
export const weaponIcons = loadout => weaponMarks(loadout).join(' ');

export function variantType(base, letter, team, { loadout, armour = 0 }) {
  const B = UNIT_TYPES[base];
  return Object.create(B, {
    // Named by its marks, as by its health bar ("Light Mech 20 PL", "Infantry M AT").
    name: { get() { return `${B.name} ${weaponIcons(this.loadout)}`.trim(); }, enumerable: true },
    short: { get() { return `${B.short || B.name} ${weaponIcons(this.loadout)}`.trim(); }, enumerable: true },
    marks: { get() { return weaponIcons(this.loadout); }, enumerable: true },
    variant: { value: letter, enumerable: true }, base: { value: base, enumerable: true }, team: { value: team, enumerable: true },
    loadout: { value: [...loadout], writable: true, enumerable: true }, armour: { value: armour, writable: true, enumerable: true },
    hp: { get() { return B.hp + this.armour * VARIANT.armourHp; }, enumerable: true },
    weaponRating: { get() { return B.weaponRating - this.armour; }, enumerable: true },
  });
}

// Would this variant be allowed? { ok, why, used, rating }   (With the side's research: v86, game/research.js.)
export function checkVariant(base, { loadout, armour = 0 }, team = 0) {
  if (![...VARIANT.mechs, ...VARIANT.infantry, ...VARIANT.vehicles].includes(base)) return { ok: false, why: `${UNIT_TYPES[base]?.name || base} can't have variants` };
  if (Math.abs(armour) > VARIANT.maxArmour || (armour && !VARIANT.mechs.includes(base))) return { ok: false, why: 'armour can change by 1 at most (mechs only)' };
  return checkLoadout(researchedType(variantType(base, '?', team, { loadout, armour }), base, team, true), loadout);
}

// Its marks match another of the side's variants of that unit (or, for a squad with none, the stock squad)? It would
// look the same everywhere, so it isn't kept (v88).
export function sameAs(team, base, loadout) {
  const m = weaponIcons(loadout);
  if (!m) return UNIT_TYPES[base].name;
  const k = lists[team].find(k => baseOf(k) === base && UNIT_TYPES[k].marks === m);
  return k ? UNIT_TYPES[k].name : null;
}

// letter given: a variant loaded back (a saved game), kept even if it matches another.
export function addVariant(team, base, spec, letter = null) {
  const c = checkVariant(base, spec, team);
  if (!c.ok) return { error: c.why };
  const dup = letter ? null : sameAs(team, base, spec.loadout);
  if (dup) return { error: `it looks the same as ${dup}`, dup };
  const used = new Set(lists[team].filter(k => baseOf(k) === base).map(k => k.split(':')[1]));
  letter ??= [...LETTERS].find(L => !used.has(L));
  if (!letter) return { error: 'no letters left' };
  const key = `${base}:${letter}:${team}`;
  UNIT_TYPES[key] = variantType(base, letter, team, spec);
  PRODUCER[key] = PRODUCER[base];
  if (!lists[team].includes(key)) lists[team].push(key);
  return key;
}

export const variantsOf = (team, base = null) => lists[team].filter(k => !base || baseOf(k) === base);
export function clearVariants(team) {
  for (const k of lists[team]) { delete UNIT_TYPES[k]; delete PRODUCER[k]; }
  lists[team].length = 0;
}
export const saveVariants = team => lists[team].map(k => { const t = UNIT_TYPES[k]; return { base: t.base, letter: t.variant, loadout: [...t.loadout], armour: t.armour || 0 }; });
export function loadVariants(team, list) {
  clearVariants(team);
  for (const v of list || []) addVariant(team, v.base, { loadout: v.loadout, armour: v.armour || 0 }, v.letter);
}
