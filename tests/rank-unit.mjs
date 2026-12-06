// Rank (v47): a unit that did more than half the damage to an enemy unit that dies gets the kill; 5 / 12 / 20
// kills give ranks 1 / 2 / 3, each adding damage (+10%, rounded up), range (+5%, rounded up), -1 minimum range,
// +3 sight, +10 strength, +0.1 accuracy and 0.5 s faster deploy. Run: node tests/rank-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units, rankFor } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { TERRAIN, MAP_SIZE, UNIT_TYPES, RANK, WEAPONS } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
hf.generate(() => 0);
const surface = new Surface(hf);
const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings([], hf) };
w.nav = new NavGrid(w); w.nav.flush();
const movers = new Movers(w.nav), damage = new Damage(w), U = new Units(w, movers, damage, 3);
w.units = U;

check(rankFor(4) === 0 && rankFor(5) === 1 && rankFor(11) === 1 && rankFor(12) === 2 && rankFor(19) === 2 && rankFor(20) === 3 && rankFor(99) === 3, 'ranks at 5, 12 and 20 kills');

// ---------- the kill goes to whoever did more than half the damage ----------
{
  const a = U.spawn('medium', 0, 0, 0), b = U.spawn('medium', 0, 10, 0);
  const e = U.spawn('scout', 1, 0, 30);
  damage.hitUnit(e, e.hp * 0.6, a); damage.hitUnit(e, e.hp, b);
  check(!e.alive && a.kills === 1 && b.kills === 0, `60% of the damage: the kill (${a.kills} / ${b.kills})`);
  const e2 = U.spawn('scout', 1, 0, 30), hp = e2.hp;
  damage.hitUnit(e2, hp * 0.5, a); damage.hitUnit(e2, hp * 0.5, b);
  check(!e2.alive && a.kills === 1 && b.kills === 0, 'half each: nobody gets it');
  const e3 = U.spawn('scout', 1, 0, 30);
  damage.hitUnit(e3, e3.hp * 0.7, null); damage.hitUnit(e3, e3.hp, a);
  check(a.kills === 1, 'most of it from no unit (e.g. a gas tank): nobody gets it');
  // Splash counts too.
  const e4 = U.spawn('scout', 1, 40, 40);
  damage.explode(40, 40, 'shell', null, { dmg: 1000, splash: 4, team: 0, by: b });
  check(!e4.alive && b.kills === 1, 'a kill by splash damage counts');
}

// ---------- a unit at rank 3 no longer takes the kills (v65): the others can rank up ----------
{
  const vet = U.spawn('artillery', 0, -20, 0), a = U.spawn('medium', 0, -10, 0), b = U.spawn('medium', 0, -14, 0);
  U.setKills(vet, 20, false);
  const e = U.spawn('scout', 1, -10, 30), hp = e.hp;
  damage.hitUnit(e, hp * 0.7, vet); damage.hitUnit(e, hp * 0.1, a); damage.hitUnit(e, hp, b);   // (b: the last 20%)
  check(!e.alive && vet.kills === 20 && b.kills === 1 && a.kills === 0, `rank 3 did 70%: the kill goes to whoever did most of the rest (veteran ${vet.kills}, ${a.kills}, ${b.kills})`);
  const e2 = U.spawn('scout', 1, -10, 30);
  damage.hitUnit(e2, e2.hp, vet);
  check(!e2.alive && vet.kills === 20, 'all of it from the rank 3 unit: nobody gets it (its damage still kills)');
  const r2 = U.spawn('medium', 0, -30, 0); U.setKills(r2, 12, false);
  const e3 = U.spawn('scout', 1, -10, 30);
  damage.hitUnit(e3, e3.hp, r2);
  check(r2.kills === 13, 'a rank 2 unit still gets its kills');
}

// ---------- ranks and what they add ----------
{
  const T = UNIT_TYPES.assault, W = WEAPONS.mlrs75, u = U.spawn('assault', 0, -40, -40), hp0 = u.maxHp, uw = () => u.weapons[0].w;   // (the Heavy Mech: it has a minimum range)
  for (let k = 0; k < 4; k++) U.addKill(u);
  check(u.rank === 0 && !U.events.some(e => e.type === 'rankup'), '4 kills: no rank yet');
  U.addKill(u);
  check(u.rank === 1 && U.events.some(e => e.type === 'rankup' && e.unit === u && e.rank === 1), '5 kills: rank 1 (a "rankup" event)');
  const t = u.t;
  check(uw().dmg === Math.ceil(W.dmg * 1.1) && uw().range === Math.ceil(W.range * 1.05) && uw().minRange === W.minRange - 1 && t.sight === T.sight + 3 && Math.abs(t.accuracy - (T.accuracy + 0.1)) < 1e-9,
    `rank 1 Heavy Mech: damage ${W.dmg} -> ${uw().dmg}, range ${W.range} -> ${uw().range}, min range ${W.minRange} -> ${uw().minRange}, sight ${T.sight} -> ${t.sight}, accuracy ${T.accuracy} -> ${t.accuracy}`);
  check(u.maxHp === hp0 + 10 && t.hp === T.hp + 10, `strength ${hp0} -> ${u.maxHp}`);
  U.setKills(u, 12);
  check(u.rank === 2 && uw().dmg === Math.ceil(W.dmg * 1.2) && u.maxHp === hp0 + 20, `12 kills: rank 2 (damage ${uw().dmg}, strength ${u.maxHp})`);
  U.setKills(u, 20);
  check(u.rank === 3 && uw().dmg === Math.ceil(W.dmg * 1.3) && uw().range === Math.ceil(W.range * 1.15) && uw().minRange === Math.max(0, W.minRange - 3) && u.maxHp === hp0 + 30, `20 kills: rank 3 (damage ${uw().dmg}, range ${uw().range}, min range ${uw().minRange})`);
  const art = U.spawn('artillery', 0, -60, -40), A = UNIT_TYPES.artillery;
  U.setKills(art, 12);
  check(art.t.deploy === Math.max(0.5, A.deploy - 1) && art.t.deploy > 0, `Artillery at rank 2 deploys in ${art.t.deploy} s (from ${A.deploy})`);
  // Live changes (Dev -> Stats): the weapon's and the rank's numbers.
  const keep = W.dmg, keepR = RANK.dmg;
  W.dmg = 100; RANK.dmg = 0.2;
  check(uw().dmg === Math.ceil(100 * 1.6), `changes to the stats apply to ranked units at once (${uw().dmg})`);
  W.dmg = keep; RANK.dmg = keepR;
  const sc = U.spawn('scout', 0, -20, -40); U.setKills(sc, 5);
  check(sc.t.accuracy <= 1 && sc.weapons.every(wi => wi.w.minRange === 0), 'accuracy never above 1, minimum range never below 0');
  check(U.spawn('assault', 0, 0, -60).t === T, 'an unranked unit uses its type as before');
}
done();
