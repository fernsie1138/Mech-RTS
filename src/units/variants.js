// Unit variants (no three.js): a side's own versions of the mechs (made in the Mech Lab) and of the Infantry squad
// (made in the Barracks), each with its own loadout and, for mechs, armour traded for weapon rating (VARIANT in
// config.js). Variants are lettered A, B, C... per unit and per side.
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
// A squad's special weapons' icons (WEAPONS[..].icon: M, AT, F, L, H), one each, in loadout order.
export const weaponIcons = loadout => [...new Set(loadout.map(id => WEAPONS[id]?.icon).filter(Boolean))].join(' ');

export function variantType(base, letter, team, { loadout, armour = 0 }) {
  const B = UNIT_TYPES[base];
  return Object.create(B, {
    name: { value: `${B.name} ${letter}`, enumerable: true },
    // Its build button: a mech's letter ("Light A"); a squad's special weapons, as by its health bar ("Infantry M AT").
    short: { get() { return `${B.short || B.name} ${B.infantry ? weaponIcons(this.loadout) : letter}`.trim(); }, enumerable: true },
    variant: { value: letter, enumerable: true }, base: { value: base, enumerable: true }, team: { value: team, enumerable: true },
    loadout: { value: [...loadout], writable: true, enumerable: true }, armour: { value: armour, writable: true, enumerable: true },
    hp: { get() { return B.hp + this.armour * VARIANT.armourHp; }, enumerable: true },
    weaponRating: { get() { return B.weaponRating - this.armour; }, enumerable: true },
  });
}

// Would this variant be allowed? { ok, why, used, rating }   (With the side's research: v86, game/research.js.)
export function checkVariant(base, { loadout, armour = 0 }, team = 0) {
  if (![...VARIANT.mechs, ...VARIANT.infantry].includes(base)) return { ok: false, why: `${UNIT_TYPES[base]?.name || base} can't have variants` };
  if (Math.abs(armour) > VARIANT.maxArmour || (armour && !VARIANT.mechs.includes(base))) return { ok: false, why: 'armour can change by 1 at most (mechs only)' };
  return checkLoadout(researchedType(variantType(base, '?', team, { loadout, armour }), base, team, true), loadout);
}

export function addVariant(team, base, spec, letter = null) {
  const c = checkVariant(base, spec, team);
  if (!c.ok) return { error: c.why };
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
