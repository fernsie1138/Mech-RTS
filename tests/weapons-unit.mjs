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
import { checkLoadout, setLoadout, loadoutSize, loadoutStats } from '../src/units/weapons.js';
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
  ac20: [2, 5, 0.22, 18, 0, 0, 90, false, 'mg'], c40: [3, 8, 0.45, 21, 0, 0.6, 75, false, 'autocannon'],
  mlrs75: [8, 75, 2.6, 32, 10, 4, 38, true, 'missile'], c120: [5, 14, 0.9, 23, 0, 2, 60, false, 'cannon'],
  how155: [12, 200, 3, 50, 15, 5, 45, true, 'shell'], ac30: [3, 5, 0.16, 35, 0, 0, 90, false, 'mg'], rifle: [1, 2, 0.1, 22, 0, 0, 100, false, 'rifle'],
};
const bad = Object.entries(spec).filter(([id, v]) => { const w = WEAPONS[id]; return !w || JSON.stringify([w.size, w.dmg, w.rof, w.range, w.minRange, w.splash, w.projSpeed, w.indirect, w.proj]) !== JSON.stringify(v); });
check(!bad.length, `the seven weapons have their numbers (size, damage, fire every, range, min range, splash, shot speed, arcing, look)${bad.length ? ': wrong ' + bad.map(b => b[0]) : ''}`);
check(WEAPONS.rifle.class === 'infantry' && Object.keys(spec).filter(k => k !== 'rifle').every(k => WEAPONS[k].class === 'vehicle'), 'the Assault Rifle is an infantry weapon, the rest vehicle weapons');
check(WEAPONS.mlrs75.salvo === 6, 'the MLRS rack fires 6 rockets a shot');
const stock = { scout: [4, 'ac20,ac20'], medium: [6, 'c40,c40'], assault: [8, 'mlrs75'], titan: [10, 'c120,c120'], artillery: [12, 'how155'], infantry: [1, 'rifle'] };
const wrong = Object.entries(stock).filter(([k, [r, l]]) => UNIT_TYPES[k].weaponRating !== r || UNIT_TYPES[k].loadout.join() !== l || !checkLoadout(UNIT_TYPES[k], UNIT_TYPES[k].loadout).ok);
check(!wrong.length && TURRET_TYPE.weaponRating === 6 && TURRET_TYPE.loadout.join() === 'ac30,ac30', `weapon ratings and stock loadouts: Light 4 (2x20mm), Medium 6 (2x40mm), Heavy 8 (MLRS), Assault 10 (2x120mm), Artillery 12 (155mm), Turret 6 (2x30mm), Infantry 1 each (rifle)${wrong.length ? ': wrong ' + wrong.map(x => x[0]) : ''}`);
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

// ---------- Infantry: one rifle per soldier ----------
{
  const w = world(), U = w.units, sq = U.spawn('infantry', 0, 0, 0), e = U.spawn('assault', 1, 0, -15);
  e.weapons = []; e.hp = e.maxHp = 1e6; U.stop([sq, e]);
  w.run(2);
  const p = U.projectiles.list.find(p => p.kind === 'rifle');
  check(sq.weapons.length === 1 && p && p.dmg === WEAPONS.rifle.dmg * sq.soldiers, `a squad's rifle shots carry ${WEAPONS.rifle.dmg} x ${sq.soldiers} soldiers`);
  check(Math.abs(loadoutStats(UNIT_TYPES.infantry).dps - 100) < 1e-9, 'Infantry DPS: 5 soldiers x 2 / 0.1 = 100');
}

// ---------- the turret's two autocannons ----------
{
  const w = world(), U = w.units, t = U.addStructure('turret', 0, 0, 0), e = U.spawn('assault', 1, 0, -30);
  e.weapons = []; e.hp = e.maxHp = 1e6; U.stop([e]); w.nav.flush();
  w.run(3);
  check(t.weapons.length === 2 && t.weapons.every(wi => wi.id === 'ac30') && U.stats.shots > 20, `a turret fires its two 30mm Autocannons at range 30 (${U.stats.shots} shots)`);
}
done();
