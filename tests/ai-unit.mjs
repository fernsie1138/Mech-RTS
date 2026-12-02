// Enemy AI defences and tactics (v45). Checks: once its Mech Lab is up it puts a turret on each yellow pad by its HQ,
// 2-3 turrets in front of the HQ and two trench sections, and mans the trenches with guards in Defend stance; badly
// hurt units go back to the HQ and are repaired, then rejoin; units resting on a capture point it holds crouch in
// Defend stance; Infantry hide in a building on Hold Fire and open up when the player comes close.
// Run: node tests/ai-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Match } from '../src/game/match.js';
import { Construction } from '../src/world/construction.js';
import { EnemyAI } from '../src/ai/enemy.js';
import { TERRAIN, MAP_SIZE, AI, TURRET_TYPE } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world(buildings = []) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings(buildings, hf) };
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 9);
  w.match = new Match(w.units, { playerHQ: { x: 0, z: 100 }, enemyHQ: { x: 0, z: -100 }, capturePoints: [{ x: 0, z: -40 }, { x: 60, z: 0 }] });
  const m = w.match, T = m.teams;
  // Paid as in the game (main.js): power, and Battle Value for turrets not on an HQ pad.
  w.construction = new Construction(w, { pay: (team, cost, kind, plan) => { if (kind === 'turret' && !plan?.pad && m.bvLeft(team) < TURRET_TYPE.bv) return 'bv'; if (T[team].credits < cost) return false; T[team].credits -= cost; return true; } });
  m.pendingBV = team => w.construction.jobs.filter(j => j.kind === 'turret' && !j.pad && j.team === team && !j.done && !j.structure).length;
  w.ai = new EnemyAI(m, 1, { construction: w.construction });
  w.nav.flush();
  w.run = (secs, until = () => false) => {
    let t = 0;
    for (; t < secs && !until(); t += 1 / 60) {
      w.nav.update(); w.damage.update(1 / 60); w.movers.step(1 / 60); w.units.step(1 / 60); w.construction.step(1 / 60); m.step(1 / 60); w.ai.step(1 / 60);
      for (const e of w.units.events) if (e.type === 'death') m.unitLost(e.unit);
      w.units.events.length = 0;
    }
    return t;
  };
  return w;
}

// ---------- base defences and trench guards ----------
{
  const w = world(), m = w.match, T = m.teams[1], hq = T.hq;
  T.credits = 2000;
  // Keep it rich, and stop it sending waves away, so the base can be watched being built up.
  w.ai.waveSize = 99;
  for (let k = 0; k < 8 * 60 && !(w.ai.trenchSpots.length >= 2 && w.ai.trenchSpots.every(t => t.job?.done)); k += 5) { T.credits = Math.max(T.credits, 1500); w.run(5); }
  w.run(40);
  const turrets = w.units.structures.filter(h => h.alive && h.team === 1 && h.type === 'turret');
  const pad = turrets.filter(h => h.free), around = turrets.filter(h => !h.free);
  check(pad.length === 2, `it puts a turret on both yellow pads by its HQ (${pad.length})`);
  check(around.length >= AI.turretsAround[0] && around.length <= AI.turretsAround[1] && around.every(h => Math.hypot(h.x - hq.x, h.z - hq.z) < AI.turretDist + 12),
    `and ${around.length} turrets in front of the HQ`);
  const dug = w.ai.trenchSpots.filter(t => t.job?.done);
  check(dug.length === AI.trenches, `it digs ${dug.length} trench sections across the approach`);
  const guards = w.units.list.filter(u => u.alive && u.team === 1 && u.aiRole === 'guard');
  check(guards.length >= 1 && guards.every(u => u.defend) && guards.every(u => dug.some(t => Math.hypot(u.x - t.x, u.z - t.z) < 6)),
    `${guards.length} units man the trenches, crouched in Defend stance (${guards.map(u => u.type + (u.defend ? "+D" : "") + " " + Math.min(...dug.map(t => Math.hypot(u.x - t.x, u.z - t.z))).toFixed(1)).join(", ")})`);
  check(m.bvUsed(1) <= m.bvCap(1), `within its Battle Value (${m.bvUsed(1)}/${m.bvCap(1)})`);
}

// ---------- retreat and repair; holding a capture point ----------
{
  const w = world(), m = w.match, T = m.teams[1], U = w.units;
  T.credits = 2000; w.ai.waveSize = 99;
  w.run(5);
  const heavy = U.spawn('assault', 1, 30, -30);
  w.run(2);
  heavy.hp = heavy.maxHp * 0.42;                   // (a costly unit: it falls back below half)
  w.run(3);
  check(heavy.aiRole === 'retreat', `a badly hurt Heavy Mech pulls back (${heavy.aiRole})`);
  const t = w.run(120, () => heavy.aiRole !== 'retreat');
  check(heavy.aiRole === null && heavy.hp >= heavy.maxHp * AI.healed, `a Builder repairs it at the base, and it rejoins (${t.toFixed(0)} s, ${Math.round(heavy.hp / heavy.maxHp * 100)}%)`);
  // Resting on a capture point it holds: Defend stance.
  m.points[0].owner = 1; m.points[0].control = -1;
  const holder = U.spawn('medium', 1, m.points[0].x + 2, m.points[0].z);
  U.stop([holder]);
  w.run(3);
  check(holder.defend, 'a unit resting on a capture point it holds crouches in Defend stance');
}

// ---------- an ambush ----------
{
  const w = world([{ type: 'house', x: 6, z: -48, rot: 0 }]), m = w.match, U = w.units;
  w.nav.flush();
  m.teams[1].credits = 2000; w.ai.waveSize = 99;
  m.points.length = 1;                                         // (only the point by the house: where it hides doesn't depend on the dice)
  const keep = AI.ambushChance; AI.ambushChance = 1;
  const squad = U.spawn('infantry', 1, 10, -70);
  w.run(25, () => squad.garrison != null);
  AI.ambushChance = keep;
  check(squad.aiRole === 'ambush' && squad.garrison != null && squad.holdFire, `an Infantry squad hides in a house near a capture point, holding its fire`);
  const shots0 = U.stats.shots;
  const scout = U.spawn('scout', 0, 6, 20);                     // a Light Mech wanders up
  U.order([scout], 'move', 6, -40);
  const far = () => Math.hypot(scout.x - squad.x, scout.z - squad.z);
  w.run(30, () => far() < 22);
  check(squad.holdFire && U.stats.shots === shots0, `it stays quiet while the enemy is still some way off (${far().toFixed(1)} away, ${U.stats.shots - shots0} shots, hold ${squad.holdFire})`);
  w.run(20, () => !squad.holdFire);
  check(!squad.holdFire && w.ai.events.some(e => e.type === 'ambush'), 'and opens fire when the enemy is on top of it (an ambush)');
  w.run(5);
  check(U.stats.shots > shots0, `it fires from the windows (${U.stats.shots - shots0} shots)`);
}
// ---------- on an ordinary economy it still builds its defences: always the two HQ pad turrets ----------
{
  const w = world(), m = w.match, T = m.teams[1];
  const t = w.run(6 * 60, () => w.units.structures.filter(h => h.alive && h.team === 1 && h.type === 'turret' && h.free && h.built >= 1).length === 2);
  const pads = w.units.structures.filter(h => h.alive && h.team === 1 && h.type === 'turret' && h.free && h.built >= 1).length;
  check(pads === 2, `with no free power it puts a turret on both HQ pads (${pads}, by ${(t / 60).toFixed(1)} min; power ${Math.round(T.credits)})`);
  w.run(4 * 60);
  const around = w.units.structures.filter(h => h.alive && h.team === 1 && h.type === 'turret' && !h.free).length;
  const eng = w.units.list.filter(u => u.alive && u.team === 1 && u.jobs).length;
  check(around >= AI.turretsAround[0] && eng === 2, `then ${around} turrets in front of the HQ; it keeps 2 Engineers (${eng})`);
}

// ---------- an enemy unit's kills give it rank ----------
{
  const w = world(), U = w.units, h = U.spawn('assault', 1, 0, -60);
  for (let k = 0; k < 5; k++) { const f = U.spawn('scout', 0, 40 + k * 4, 40); w.damage.hitUnit(f, 1e6, h); }
  check(h.kills === 5 && h.rank === 1, `an enemy Heavy Mech that makes 5 kills is promoted (rank ${h.rank})`);
}
done();
