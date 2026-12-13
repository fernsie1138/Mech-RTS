// Weapons and loadouts (v50): units carry separate weapons whose sizes add up to no more than their weapon rating;
// the stock loadouts and weapon numbers; each weapon fires on its own (its own range, minimum range, cooldown), so
// a unit fires only the weapons that reach; vehicle and infantry weapons don't mix; Infantry fire per soldier;
// custom loadouts (setLoadout) arm new units. Run: node tests/weapons-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { TERRAIN, MAP_SIZE, UNIT_TYPES, TURRET_TYPE, WEAPONS } from '../src/config.js';
import { checkLoadout, setLoadout, loadoutSize, loadoutStats, arm, usable } from '../src/units/weapons.js';
import { BEAM_TIME } from '../src/combat/projectiles.js';
import { addVariant, variantsOf, clearVariants, checkVariant, saveVariants, loadVariants, weaponIcons, weaponMarks } from '../src/units/variants.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world() {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings([], hf) };
  w.nav = new NavGrid(w); w.nav.flush();
  w.movers = new Movers(w.nav); w.damage = new Damage(w); w.units = new Units(w, w.movers, w.damage, 7);
  w.run = secs => { for (let t = 0; t < secs; t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); w.units.step(1 / 60); w.damage.update(1 / 60); } };
  return w;
}

// ---------- the numbers ----------
const spec = {
  ac20: [2, 4, 0.22, 18, 0, 0, 90, false, 'mg'], c40: [3, 8, 0.45, 25, 0, 0.6, 75, false, 'autocannon'],
  mlrs75: [8, 75, 2.6, 32, 10, 4, 38, true, 'missile'], c120: [5, 20, 0.9, 23, 0, 2, 60, false, 'cannon'],
  how155: [12, 200, 3, 50, 15, 5, 45, true, 'shell'], ac30: [3, 5, 0.16, 35, 0, 0, 90, false, 'mg'], rifle: [1, 2, 0.1, 15, 0, 0, 100, false, 'rifle'],
  laser: [3, 12, 1, 30, 3, 0, 0, false, 'laser'], rail: [6, 50, 2.5, 45, 5, 0, 100, false, 'rail'],
  lmg: [2, 3, 0.1, 22, 0, 0, 100, false, 'mg'], hmg: [3, 4, 0.1, 25, 0, 0, 100, false, 'mg'], flamer: [3, 150, 3, 10, 0, 2, 10, false, 'flame'],
  atm: [3, 100, 6, 35, 0, 3, 30, false, 'atm'], mortar: [4, 75, 5, 50, 15, 4, 25, true, 'mortar'],
};
const bad = Object.entries(spec).filter(([id, v]) => { const w = WEAPONS[id]; return !w || JSON.stringify([w.size, w.dmg, w.rof, w.range, w.minRange, w.splash, w.projSpeed, w.indirect, w.proj]) !== JSON.stringify(v); });
check(!bad.length, `all ${Object.keys(spec).length} weapons have their numbers (size, damage, fire every, range, min range, splash, shot speed, arcing, look)${bad.length ? ': wrong ' + bad.map(b => b[0]) : ''}`);
const INF = ['rifle', 'lmg', 'hmg', 'flamer', 'atm', 'mortar'];
check(Object.keys(spec).every(k => WEAPONS[k].class === (INF.includes(k) ? 'infantry' : 'vehicle')), 'infantry weapons: Assault Rifle, LMG, HMG, Flamethrower, AT Missile, Mortar; the rest vehicle weapons');
check(WEAPONS.laser.hitscan && WEAPONS.ac30.turretOnly, 'the Pulse Laser hits at once; the 30mm Autocannon is for turrets only');
check(WEAPONS.mlrs75.salvo === 6, 'the MLRS rack fires 6 rockets a shot');
const stock = { scout: [4, 'ac20,ac20'], medium: [6, 'c40,c40'], assault: [8, 'mlrs75'], titan: [10, 'c120,c120'], artillery: [12, 'how155'], infantry: [5, 'rifle,rifle,rifle,rifle,rifle'] };
const wrong = Object.entries(stock).filter(([k, [r, l]]) => UNIT_TYPES[k].weaponRating !== r || UNIT_TYPES[k].loadout.join() !== l || !checkLoadout(UNIT_TYPES[k], UNIT_TYPES[k].loadout).ok);
check(!wrong.length && TURRET_TYPE.weaponRating === 6 && TURRET_TYPE.loadout.join() === 'ac30,ac30', `weapon ratings and stock loadouts: Light 4 (2x20mm), Medium 6 (2x40mm), Heavy 8 (MLRS), Assault 10 (2x120mm), Artillery 12 (155mm), Turret 6 (2x30mm), Infantry 5 soldiers (5 rifles)${wrong.length ? ': wrong ' + wrong.map(x => x[0]) : ''}`);
check(['hp', 'sight', 'accuracy', 'turn', 'detect'].every(k => UNIT_TYPES.titan[k] === { hp: 950, sight: 36, accuracy: 0.5, turn: 2, detect: 100 }[k]) && UNIT_TYPES.artillery.deploy === 3,
  'armour, sight, accuracy, turn, detection and deploy stay as they were');

// ---------- loadout rules ----------
{
  const T = UNIT_TYPES.assault;          // rating 8
  check(checkLoadout(T, ['c40', 'c40', 'ac20']).ok && loadoutSize(['c40', 'c40', 'ac20']) === 8, 'sizes up to the rating fit (3 + 3 + 2 = 8)');
  const over = checkLoadout(T, ['c120', 'c40', 'ac20']);
  check(!over.ok && /too big: 10 of 8/.test(over.why), `more than the rating doesn't ("${over.why}")`);
  check(!checkLoadout(T, ['rifle']).ok && !checkLoadout(UNIT_TYPES.infantry, ['ac20']).ok, "vehicle and infantry weapons don't mix");
  check(!checkLoadout(UNIT_TYPES.builder, ['ac20']).ok, 'the Engineer carries no weapons');
  check(!checkLoadout(UNIT_TYPES.medium, ['ac30']).ok && checkLoadout(TURRET_TYPE, ['ac30', 'ac30']).ok, 'the 30mm Autocannon only goes on turrets');
  const keep = [...UNIT_TYPES.titan.loadout];
  check(!setLoadout(UNIT_TYPES.titan, ['how155']).ok && UNIT_TYPES.titan.loadout.join() === keep.join(), 'a loadout that does not fit is refused (the old one stays)');
}

// ---------- each weapon fires on its own ----------
{
  // A custom Assault Mech: a 120mm Cannon (range 23) and a 20mm Autocannon (range 18). size 5 + 2 = 7 of 10.
  const T = UNIT_TYPES.titan, keep = [...T.loadout];
  check(setLoadout(T, ['c120', 'ac20']).ok, 'a custom loadout: 120mm Cannon + 20mm Autocannon on an Assault Mech');
  const w = world(), U = w.units, a = U.spawn('titan', 0, 0, 0);
  setLoadout(T, keep);
  check(a.weapons.map(wi => wi.id).join() === 'c120,ac20' && U.spawn('titan', 0, 40, 40).weapons.map(wi => wi.id).join() === 'c120,c120', 'units built while it was set carry it; later ones the stock loadout');
  const kinds = () => U.projectiles.list.map(p => p.kind);
  const far = U.spawn('scout', 1, 0, -21); far.t = { ...far.t, detect: 100 }; far.weapons = []; far.hp = far.maxHp = 1e6;
  U.stop([a, far]);
  const seen = new Set(), watch = secs => { for (let t = 0; t < secs; t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); U.step(1 / 60); for (const k of kinds()) seen.add(k); } };
  watch(4);
  check(seen.has('cannon') && !seen.has('mg'), `an enemy 20 away: only the 120mm (range 23) fires, not the 20mm (range 18) (${[...seen]})`);
  far.mover.x = 0; far.mover.z = -14; far.x = 0; far.z = -14;
  seen.clear(); watch(3);
  check(seen.has('cannon') && seen.has('mg'), `at 13 away both fire (${[...seen]})`);
  const c = a.weapons.map(wi => wi.cool);
  check(c[0] !== c[1], 'each weapon on its own cooldown');
}

// ---------- the Heavy's MLRS can't fire close; a mixed loadout still fires what it can ----------
{
  const T = UNIT_TYPES.assault, keep = [...T.loadout];
  setLoadout(T, ['c40', 'c40', 'ac20']);
  const w = world(), U = w.units, h = U.spawn('assault', 0, 0, 0);
  setLoadout(T, keep);
  const e = U.spawn('medium', 1, 0, -8); e.weapons = []; e.hp = e.maxHp = 1e6; U.stop([h, e]);
  w.run(3);
  check(U.stats.shots > 0, `a Heavy Mech with cannons instead of its MLRS fires at an enemy 8 away (${U.stats.shots} shots)`);
  const w2 = world(), U2 = w2.units, h2 = U2.spawn('assault', 0, 0, 0), e2 = U2.spawn('medium', 1, 0, -8);
  e2.weapons = []; e2.hp = e2.maxHp = 1e6; U2.stop([h2, e2]);
  w2.run(3);
  check(U2.stats.shots === 0, 'with its stock MLRS (minimum range 10) it holds fire at 8');
}

// ---------- Infantry: the squad carries the weapons; soldiers fall smallest weapons first ----------
{
  const w = world(), U = w.units, sq = U.spawn('infantry', 0, 0, 0), e = U.spawn('assault', 1, 0, -12);
  e.weapons = []; e.hp = e.maxHp = 1e6; U.stop([sq, e]);
  w.run(2);
  const p = U.projectiles.list.find(p => p.kind === 'rifle');
  check(sq.weapons.length === 5 && p && p.dmg === WEAPONS.rifle.dmg, `a stock squad: 5 soldiers, 5 rifles, ${WEAPONS.rifle.dmg} damage a shot each`);
  check(Math.abs(loadoutStats(UNIT_TYPES.infantry).dps - 100) < 1e-9, 'stock Infantry DPS: 5 x 2 / 0.1 = 100');
  // A mortar (size 4) and a rifle: with 4 soldiers left (the rifleman fell first) the mortar still fires; with 3, nothing.
  const m = U.spawn('infantry', 0, 30, 30); arm(m, ['mortar', 'rifle']);
  m.soldiers = 5; check(usable(m).map(wi => wi.id).join() === 'mortar,rifle', 'mortar (4) + rifle (1): all 5 soldiers armed');
  m.soldiers = 4; check(usable(m).map(wi => wi.id).join() === 'mortar', 'one falls (the rifleman, smallest first): the mortar still fires');
  m.soldiers = 3; check(usable(m).length === 0, 'two fall: 3 left, less than the mortar needs (4): no weapon can fire');
  const a = U.spawn('infantry', 0, 40, 30); arm(a, ['atm', 'lmg']);
  a.soldiers = 4; check(usable(a).map(wi => wi.id).join() === 'atm', 'AT Missile (3) + LMG (2), 4 left: the LMG crew fell first, the AT Missile fires');
  const u2 = U.spawn('infantry', 0, 50, 30); arm(u2, ['mortar']);
  u2.soldiers = 4; check(usable(u2).length === 1, 'a mortar and one unarmed soldier: the unarmed one falls first');
}

// ---------- new weapons: the laser hits at once (a beam to see), mortar bombs arc at 60 degrees ----------
{
  const w = world(), U = w.units, a = U.spawn('medium', 0, 0, 0), e = U.spawn('medium', 1, 0, -20);
  arm(a, ['laser']); e.weapons = []; e.hp = e.maxHp = 1e6; U.stop([a, e]);
  const evs = [];
  for (let t = 0; t < 3 && !U.projectiles.beams.length; t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); U.step(1 / 60); evs.push(...U.events); U.events.length = 0; }
  check(U.projectiles.beams.length === 1 && !U.projectiles.list.some(p => p.kind === 'laser'), 'the Pulse Laser: no projectile in flight, a beam drawn');
  const beam = U.projectiles.beams[0];
  check(Math.abs(beam.t - BEAM_TIME) < 0.05 && BEAM_TIME === 0.5, `the beam shows for ${BEAM_TIME} s`);
  w.run(0.6);
  check(!U.projectiles.beams.length, 'and is gone after it');
  const m = U.spawn('infantry', 0, 40, 40), t2 = U.spawn('assault', 1, 40, 10);
  arm(m, ['mortar']); t2.weapons = []; t2.hp = t2.maxHp = 1e6; U.stop([m, t2]);
  let bomb = null;
  for (let t = 0; t < 8 && !bomb; t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); U.step(1 / 60); bomb = U.projectiles.list.find(p => p.kind === 'mortar'); }
  const D = bomb ? Math.hypot(bomb.to.x - bomb.from.x, bomb.to.z - bomb.from.z) : 1, ang = bomb ? Math.atan(Math.PI * bomb.arc / D) * 180 / Math.PI : 0;
  check(bomb && Math.abs(ang - 60) < 0.5, `a mortar bomb goes up at ${ang.toFixed(1)} degrees`);
  const r = U.spawn('titan', 0, -40, 40), t3 = U.spawn('assault', 1, -40, 10);
  arm(r, ['rail']); t3.weapons = []; t3.hp = t3.maxHp = 1e6; U.stop([r, t3]);
  let hit = false;
  for (let t = 0; t < 6 && !hit; t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); U.step(1 / 60); hit = U.events.some(e => e.type === 'impact' && e.kind === 'rail'); U.events.length = 0; }
  check(hit, 'a Rail Gun round strikes (its shockwave is drawn there)');
}

// ---------- the turret's two autocannons ----------
{
  const w = world(), U = w.units, t = U.addStructure('turret', 0, 0, 0), e = U.spawn('assault', 1, 0, -30);
  e.weapons = []; e.hp = e.maxHp = 1e6; U.stop([e]); w.nav.flush();
  w.run(3);
  check(t.weapons.length === 2 && t.weapons.every(wi => wi.id === 'ac30') && U.stats.shots > 20, `a turret fires its two 30mm Autocannons at range 30 (${U.stats.shots} shots)`);
}
// ---------- variants ----------
{
  clearVariants(0);
  const bad = checkVariant('assault', { loadout: ['mlrs75', 'ac20'], armour: 0 });
  check(!bad.ok, `a Heavy Mech can't carry MLRS + 20mm (10 of 8): "${bad.why}"`);
  const k = addVariant(0, 'assault', { loadout: ['mlrs75'], armour: -1 });
  const T = UNIT_TYPES[k];
  check(k === 'assault:A:0' && T.name === 'Heavy Mech 75' && T.hp === 450 - 75 && T.weaponRating === 9, `armour traded for weapon rating: ${T.name} has ${T.hp} strength, rating ${T.weaponRating}`);
  const k2 = addVariant(0, 'assault', { loadout: ['c120'], armour: 1 });
  check(k2 === 'assault:B:0' && UNIT_TYPES[k2].hp === 525 && UNIT_TYPES[k2].weaponRating === 7, `and back: ${UNIT_TYPES[k2].name} has 525 strength, rating 7`);
  const dup = addVariant(0, 'assault', { loadout: ['c120'], armour: 0 });
  check(dup.error && dup.dup === 'Heavy Mech 120' && addVariant(0, 'assault', { loadout: ['mlrs75'], armour: 0 }).dup === 'Heavy Mech 75' && addVariant(0, 'medium', { loadout: ['c40'] }) === 'medium:A:0', `no duplicates: the same marks aren't saved ("${dup.error}"), whatever the armour; another unit's are its own`);
  check(addVariant(0, 'infantry', { loadout: ['rifle', 'rifle'] }).dup === 'Infantry', 'a squad with no special weapons would look like the stock squad: not saved');
  // A weapon carried twice shows twice (v97): letters repeated, longer marks with a count.
  const mk = [weaponIcons(['hmg', 'hmg']), weaponIcons(['rifle', 'hmg', 'rifle', 'hmg', 'etool']), weaponIcons(['atm', 'atm']), weaponIcons(['laser', 'ac20', 'ac20']), weaponIcons(['lmg', 'lmg', 'lmg']), weaponMarks([{ id: 'hmg' }, { id: 'hmg' }, { id: 'vsensor' }], W => W.equip).join()];
  check(mk.join('|') === 'HH|HH E|2×AT|2×20 PL|LLL|S', `marks with counts: ${mk.join(' | ')}`);
  check(addVariant(0, 'assault', { loadout: [], armour: 2 }).error && addVariant(0, 'artillery', { loadout: ['how155'] }).error, 'only one unit of armour either way; only mechs and Infantry have variants');
  const ki = addVariant(0, 'infantry', { loadout: ['atm', 'lmg'] });
  check(ki === 'infantry:A:0' && !addVariant(0, 'infantry', { loadout: ['mortar', 'atm'] }).key && addVariant(0, 'infantry', { loadout: ['mortar', 'atm'] }).error, 'a squad of 5: AT Missile + LMG fits; Mortar + AT Missile (7) does not');
  const w = world(), U = w.units, u = U.spawn(k, 0, 0, 0);
  check(u.type === 'assault' && u.vkey === k && u.variant === 'A' && u.maxHp === 375 && u.weapons.map(wi => wi.id).join() === 'mlrs75', 'a Heavy Mech 75 built: the Heavy model, its strength and weapons');
  const saved = JSON.parse(JSON.stringify(saveVariants(0)));
  clearVariants(0);
  check(!UNIT_TYPES[k] && !variantsOf(0).length, 'variants can be cleared');
  loadVariants(0, saved);
  check(variantsOf(0).join() === 'assault:A:0,assault:B:0,medium:A:0,infantry:A:0' && UNIT_TYPES[k].hp === 375, 'and loaded back (saved games, kept on the device)');
  check(!variantsOf(1).length, "each side's variants are its own");
  clearVariants(0);
}
// ---------- Infantry Ambush: hard to spot, holding fire until shot at ----------
{
  const w = world(), U = w.units, sq = U.spawn('infantry', 0, 0, 0), lm = U.spawn('scout', 1, 0, -25);
  lm.weapons = []; U.stop([sq, lm]);
  sq.firedT = 1e9;                                   // (just fired: twice as easy to spot, 30 from a Light Mech)
  w.run(1);
  const open = sq.seenBy[1] > U.time;
  U.ambush([sq], true);
  sq.seenBy[1] = 0; w.run(1);
  check(open && !(sq.seenBy[1] > U.time), 'a squad a Light Mech would spot at 25 is hidden in Ambush (only within 15)');
  lm.mover.x = 0; lm.mover.z = -12; lm.guard = { x: 0, z: -12 }; w.run(1);
  check(sq.seenBy[1] > U.time, 'within 15 it is spotted');
  const shots0 = U.stats.shots;
  w.run(2);
  check(sq.holdFire && U.stats.shots === shots0, 'in Ambush it holds fire with an enemy in range');
  w.damage.hitUnit(sq, 5, lm);
  check(!sq.ambush && !sq.holdFire && U.events.some(e => e.type === 'ambushSprung'), 'shot at: the ambush is sprung');
  w.run(2);
  check(U.stats.shots > shots0, `and it opens fire (${U.stats.shots - shots0} shots)`);
  U.ambush([sq], true); U.attack([sq], lm);
  check(!sq.ambush, 'an attack order ends it too');
}
done();
