// Equipment (v74): Entrenching Tools (Infantry dig trenches and foxholes), Sensor Units (sight x 1.5, blips of every
// enemy unit within stock sight, seen or not) and ECM (no enemy sensor works on it; enemies see it at 60%).
// Equipment takes weapon rating, never fires and takes no attach point. Run: node tests/equipment-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Construction } from '../src/world/construction.js';
import { TERRAIN, MAP_SIZE, UNIT_TYPES, WEAPONS, SENSORS, COMBAT, BUILD, WEAPON_KEYS } from '../src/config.js';
import { checkLoadout, arm, reach, minReach, hasEquip, usable, loadoutStats, weaponDps, equipLast } from '../src/units/weapons.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world(fn = () => 0) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(fn);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings([], hf) };
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.nav.flush();
  w.movers = new Movers(w.nav); w.damage = new Damage(w);
  Object.defineProperty(w, 'construction', { get: () => w.con });
  w.units = new Units(w, w.movers, w.damage, 3);
  w.credits = 1000;
  w.con = new Construction(w, { pay: (team, c) => (w.credits >= c ? ((w.credits -= c), true) : false), onBuilding: () => {} });
  w.run = (secs, until = () => false) => { let t = 0; for (; t < secs && !until(); t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); w.units.step(1 / 60); w.con.step(1 / 60); w.damage.update(1 / 60); } return t; };
  return w;
}
const kit = (u, ids) => { arm(u, ids); return u; };

// ---------- the items ----------
check(WEAPONS.etool.size === 1 && WEAPONS.etool.class === 'infantry' && WEAPONS.etool.icon === 'E', 'Entrenching Tools: Infantry, rating 1, "E"');
check(WEAPONS.sensor.size === 4 && WEAPONS.sensor.class === 'infantry' && WEAPONS.vsensor.size === 3 && WEAPONS.vsensor.class === 'vehicle', 'Sensor Unit: Infantry rating 4, vehicles rating 3');
check(WEAPONS.ecm.size === 3 && WEAPONS.ecm.class === 'vehicle', 'ECM: vehicles, rating 3');
check(SENSORS.sight === 1.5 && SENSORS.ecmSight === 0.6, 'sensor sight x 1.5; ECM: enemies see it at 60%');
check(!WEAPON_KEYS.some(k => WEAPONS[k].equip), "equipment isn't in the weapons table");

// ---------- loadouts ----------
{
  const L = UNIT_TYPES.scout;           // rating 4, 2 attach points
  check(checkLoadout(L, ['ac20', 'ac20']).ok && !checkLoadout(L, ['ac20', 'ac20', 'vsensor']).ok, 'equipment takes weapon rating (2 + 2 + 3 > 4)');
  const M = UNIT_TYPES.titan;           // rating 10, 4 attach points
  check(checkLoadout(M, ['c120', 'ac20', 'vsensor']).ok, 'Assault Mech: 120mm + 20mm + Sensor (5 + 2 + 3 = 10)');
  const H = UNIT_TYPES.medium;          // rating 6, 2 attach points
  check(checkLoadout(H, ['ecm', 'ac20']).ok && checkLoadout(H, ['vsensor', 'vsensor']).ok, "equipment takes no attach point (Medium: ECM + 20mm; two sensors)");
  check(!checkLoadout(UNIT_TYPES.infantry, ['vsensor']).ok && !checkLoadout(M, ['sensor']).ok && !checkLoadout(M, ['etool']).ok, "vehicle and infantry equipment don't mix");
  check(equipLast(['ecm', 'c40', 'vsensor', 'ac20']).join() === 'c40,ac20,ecm,vsensor', 'equipment goes after the weapons (weapon k stays on attach point k)');
  check(checkLoadout(UNIT_TYPES.infantry, ['sensor', 'rifle']).ok && !checkLoadout(UNIT_TYPES.infantry, ['sensor', 'rifle', 'rifle']).ok, 'Infantry: sensor (4 soldiers) + 1 rifle fits the 5, not + 2');
  check(weaponDps(WEAPONS.ecm) === 0 && loadoutStats(UNIT_TYPES.medium, ['c40', 'ecm']).dps === loadoutStats(UNIT_TYPES.medium, ['c40']).dps, 'equipment adds no DPS');
}

// ---------- equipment never fires; reach ignores it ----------
{
  const w = world();
  const s = kit(w.units.spawn('medium', 0, 0, 0), ['vsensor', 'ecm']);
  check(reach(s) === 0, `a mech carrying only equipment has no reach (${reach(s)})`);
  const g = kit(w.units.spawn('medium', 0, 10, 0), ['ac20', 'vsensor']);
  check(reach(g) === WEAPONS.ac20.range && minReach(g) === 0, `reach is the guns' (${reach(g)})`);
  const e = w.units.spawn('scout', 1, 0, -15);
  w.units.stop([s, g, e]); e.weapons = [];
  arm(g, ['vsensor']);
  w.run(4);
  check(w.units.stats.shots === 0 && e.hp === e.t.hp, `equipment never fires (shots ${w.units.stats.shots})`);
}

// ---------- sensor sight ----------
{
  const w = world();
  const a = w.units.spawn('medium', 0, 0, 0), b = kit(w.units.spawn('medium', 0, 30, 0), ['vsensor', 'ac20']);
  const base = w.units.sightOf(a);
  check(Math.abs(w.units.sightOf(b) - base * 1.5) < 1e-9, `a sensor: sight x 1.5 (${base} -> ${w.units.sightOf(b)})`);
  const fw = world(), fi = kit(fw.units.spawn('infantry', 0, 0, 0), ['sensor', 'rifle']), plain = fw.units.spawn('infantry', 0, 40, 0);
  fw.units.stop([fi, plain]);
  check(Math.abs(fw.units.sightOf(fi) / fw.units.sightOf(plain) - 1.5) < 1e-9, 'Infantry with a sensor: x 1.5');
  const fx = fw.con.order([fw.units.spawn('builder', 0, 0, 6)], fw.con.plan('foxhole', 0, 0)); fw.run(40, () => fx.jobs[0].done);
  fi.x = 0; fi.z = 0; fi.rank = 2; plain.rank = 2;
  const k = fw.units.sightOf(fi) / fw.units.sightOf(plain);
  check(Math.abs(k - 1.5 * (1 + COMBAT.foxholeSight * 2)) < 1e-9, `it stacks with the foxhole's rank bonus (x ${k.toFixed(3)} = 1.5 x ${(1 + COMBAT.foxholeSight * 2).toFixed(2)})`);
}

// ---------- blips ----------
{
  // A ridge between them: no line of sight. Enemy 25 away (inside the Medium's stock sight).
  const ridge = (x, z) => (Math.abs(z + 12) < 2 ? 9 : 0);
  const w = world(ridge);
  const s = kit(w.units.spawn('medium', 0, 0, 0), ['vsensor', 'ac20']), plain = w.units.spawn('medium', 0, 60, 0);
  const e = w.units.spawn('scout', 1, 0, -25), far = w.units.spawn('scout', 1, 0, -(UNIT_TYPES.medium.sight + 12));
  for (const u of [s, plain, e, far]) w.units.stop([u]);
  e.weapons = []; far.weapons = [];
  w.run(2);
  check(!w.units.canSeeDirect(s, e), 'the ridge hides the enemy');
  check(w.units.blip(0, e), 'the sensor finds it all the same: a blip');
  check(!(e.seenBy[0] > w.units.time), 'but it is not seen');
  check(w.units.stats.shots === 0 && s.target == null, 'and not a target (no shots)');
  check(!w.units.blip(0, far), `nothing beyond its stock sight (${UNIT_TYPES.medium.sight}) is a blip, though its sensor sight is ${w.units.sightOf(s)}`);
  s.alive = false;
  w.run(SENSORS.blipTime + 0.5);
  check(!w.units.blip(0, e), 'the blip fades once no sensor finds it');
}

// ---------- ECM ----------
{
  const w = world();
  const s = kit(w.units.spawn('medium', 0, 0, 0), ['vsensor', 'ac20']), plain = w.units.spawn('medium', 0, 50, 0);
  const e = kit(w.units.spawn('assault', 1, 0, -20), ['ecm']), e2 = w.units.spawn('assault', 1, 50, -20);
  check(Math.abs(w.units.sightOf(plain, e) - w.units.sightOf(plain) * 0.6) < 1e-9, 'enemies see an ECM unit at 60% of their sight');
  check(Math.abs(w.units.sightOf(s, e) - w.units.sightOf(plain) * 0.6) < 1e-9, 'and a sensor gives no bonus against it');
  check(Math.abs(w.units.sightOf(s, e2) - w.units.sightOf(plain) * 1.5) < 1e-9, 'other enemies: the sensor works');
  // Behind a ridge: no blip for the ECM unit.
  const w2 = world((x, z) => (Math.abs(z + 10) < 2 ? 9 : 0));
  const s2 = kit(w2.units.spawn('medium', 0, 0, 0), ['vsensor']), ec = kit(w2.units.spawn('scout', 1, 0, -22), ['ac20', 'ecm']), no = w2.units.spawn('scout', 1, 8, -22);
  w2.units.stop([s2, ec, no]); arm(ec, ['ecm']); no.weapons = [];
  w2.run(2);
  check(w2.units.blip(0, no) && !w2.units.blip(0, ec), 'ECM: no blip from an enemy sensor (its neighbour without one is a blip)');
  // In the open: seen only within 60%.
  const w3 = world(), sp = w3.units.spawn('assault', 0, 0, 0), d = w3.units.sightOf(sp) * 0.8, tgt = kit(w3.units.spawn('assault', 1, 0, -d), ['ecm']);
  w3.units.stop([sp, tgt]); sp.weapons = [];
  w3.run(2);
  check(!(tgt.seenBy[0] > w3.units.time), `an ECM unit at 80% of sight in the open is not spotted`);
  tgt.weapons = [];
  w3.run(2);
  check(tgt.seenBy[0] > w3.units.time, 'without its ECM it is');
}

// ---------- entrenching tools ----------
{
  const w = world();
  const dig = kit(w.units.spawn('infantry', 0, 0, 20), ['etool', 'rifle', 'rifle', 'rifle', 'rifle']), plain = w.units.spawn('infantry', 0, 10, 20);
  check(w.con.canDig(dig) && !w.con.canDig(plain), 'a squad with Entrenching Tools can dig, one without can\'t');
  check(!w.con.canBuild(dig, 'wall') && !w.con.canBuild(dig, 'turret'), 'but builds nothing else');
  check(usable(dig).length === 5, 'the tools take a soldier (4 rifles + tools)');
  const r0 = w.con.order([plain], w.con.plan('foxhole', 10, 0));
  check(r0.jobs.length === 0, 'a squad without tools is given no job');
  const r = w.con.order([dig], w.con.plan('foxhole', 0, 0));
  const t = w.run(60, () => r.jobs[0]?.done);
  check(r.jobs[0]?.done && w.hf.heightAt(0, 0) < -BUILD.foxhole.depth * 0.9, `it digs a foxhole (${t.toFixed(1)} s)`);
  const tr = w.con.order([dig], w.con.plan('trench', -6, 8, 6, 8));
  const t2 = w.run(120, () => tr.jobs.every(j => j.done));
  check(tr.jobs.length && tr.jobs.every(j => j.done), `and a trench (${tr.jobs.length} sections, ${t2.toFixed(1)} s)`);
  // Lose soldiers until the tools go (smallest first): it stops digging.
  const tr2 = w.con.order([dig], w.con.plan('trench', -6, -10, 6, -10));
  w.run(1);
  w.damage.hitUnit(dig, dig.t.hp * 0.85);   // one soldier left: the tools (size 1, the smallest) are dropped first
  w.run(1);
  check(!hasEquip(dig, 'etool') || usable(dig).length <= 1, `soldiers left ${dig.soldiers ?? '?'}, tools usable: ${hasEquip(dig, 'etool')}`);
  if (!hasEquip(dig, 'etool')) {
    w.run(2);
    check(!dig.jobs?.length && dig.order !== 'build', 'without its tools the squad stops digging');
  }
  check(w.units.list.every(u => Number.isFinite(u.x + u.z + u.hp)), 'no NaN');
}

done();
