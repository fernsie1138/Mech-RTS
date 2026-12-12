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
import { TERRAIN, MAP_SIZE, AI, TURRET_TYPE, ECONOMY, RANK, TACTICS } from '../src/config.js';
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
  for (const p of m.points) { p.owner = 1; p.control = -1; }      // (nothing to expand to: a healed unit rejoins the pool)
  w.run(5);
  const heavy = U.spawn('assault', 1, 30, -30);
  w.run(2);
  heavy.hp = heavy.maxHp * 0.25;                   // (in the red: Cautious, the default tactic, pulls it back)
  w.run(3);
  check(heavy.aiRole === 'retreat', `a badly hurt Heavy Mech pulls back (${heavy.aiRole})`);
  const t = w.run(120, () => heavy.aiRole !== 'retreat');
  check(heavy.aiRole === null && heavy.hp >= heavy.maxHp * AI.healed, `a Builder repairs it at the base, and it rejoins (${t.toFixed(0)} s, ${Math.round(heavy.hp / heavy.maxHp * 100)}%)`);
  // Resting on a capture point it holds: Defend stance.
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
// ---------- v66: it attacks often, expands fast, rebuilds bridges, ranks up and repairs ----------
check(ECONOMY.baseIncome === 4 && ECONOMY.pointIncome === 2, `income ${ECONOMY.baseIncome}/s, plus ${ECONOMY.pointIncome}/s per capture point`);
{
  // A few idle units and a wave that would need many more: the timer sends them anyway.
  const w = world(), m = w.match, U = w.units;
  m.teams[1].credits = 0; w.ai.waveSize = 99;
  for (const p of m.points) { p.owner = 1; p.control = -1; }       // (nothing left to expand to)
  const army = [0, 1, 2, 3, 4].map(k => U.spawn('medium', 1, -10 + k * 5, -80));
  const t = w.run(AI.attackEvery + 10, () => w.ai.events.some(e => e.type === 'wave'));
  const ev = w.ai.events.find(e => e.type === 'wave');
  check(ev && army.filter(u => u.aiRole === 'wave').length >= TACTICS.cautious.minWave, `with only ${army.length} idle units it still attacks within ${AI.attackEvery} s (${t.toFixed(0)} s, target ${ev?.target})`);
}
{
  // Capture points nobody holds: the fastest units go and take them at once.
  const w = world(), m = w.match, U = w.units;
  m.teams[1].credits = 0; w.ai.waveSize = 99;
  const slow = U.spawn('titan', 1, 0, -85), fast = U.spawn('scout', 1, 5, -85);
  w.run(3);
  check(fast.aiRole === 'expand' && fast.order === 'amove', `a Light Mech heads for an unclaimed capture point (${fast.aiRole}, ${fast.order})`);
  const t = w.run(120, () => m.points.every(p => p.owner === 1));
  check(m.points.every(p => p.owner === 1), `it takes both capture points (${t.toFixed(0)} s)`);
}
{
  // A broken bridge, with no foe near it: a spare Engineer rebuilds it.
  const w = world([{ type: 'bridge', x: 40, z: -70, rot: 0, len: 20, drop: 4, y: 0.3 }]), m = w.match, U = w.units, B = w.buildings, b = B.list[0];
  w.nav.flush();
  m.teams[1].credits = 0; w.ai.waveSize = 99;
  for (let k = 0; k < 12; k++) w.damage.explode(40, -70, 'shell', 1);
  const down = B.piecesOf(b).filter(p => !p.alive).length;
  U.spawn('builder', 1, 10, -90); U.spawn('builder', 1, 14, -90);
  w.ai.bridgeT = 0;
  const t = w.run(60, () => U.list.some(u => u.alive && u.team === 1 && u.repairTarget?.bridge === b));
  check(down > 0 && U.list.some(u => u.alive && u.team === 1 && u.repairTarget?.bridge === b), `an Engineer is sent to rebuild a broken bridge (${down} pieces down, ${t.toFixed(0)} s)`);
  w.run(300, () => !B.needsRepair(b));
  check(!B.needsRepair(b), 'and the bridge is whole again');
}
{
  // A wounded enemy within reach of two units: the one nearest its next rank finishes it.
  const w = world(), m = w.match, U = w.units;
  m.teams[1].credits = 0; w.ai.waveSize = 99;
  const a = U.spawn('medium', 1, -6, -10), b = U.spawn('medium', 1, 6, -10);
  a.kills = 1; b.kills = RANK.kills[0] - 1;
  U.stop([a, b]);
  const prey = U.spawn('scout', 0, 0, 10); prey.hp = prey.maxHp * 0.2; U.stop([prey]);
  w.run(2);
  check(b.order === 'attack' && a.order !== 'attack', `the unit one kill from promotion is sent to finish a wounded foe (${a.order}, ${b.order})`);
}
{
  // A damaged unit and turret by the base (not badly enough to retreat): an Engineer mends them.
  const w = world(), m = w.match, U = w.units;
  m.teams[1].credits = 0; w.ai.waveSize = 99;
  for (const p of m.points) { p.owner = 1; p.control = -1; }
  const e1 = U.spawn('builder', 1, 8, -90), e2 = U.spawn('builder', 1, -8, -90);
  const mech = U.spawn('medium', 1, 12, -80); U.stop([mech]);
  mech.hp = mech.maxHp * 0.6;
  const t = w.run(90, () => mech.hp >= mech.maxHp);
  check(mech.hp >= mech.maxHp && mech.aiRole !== 'retreat', `an Engineer repairs a damaged mech near the HQ (${t.toFixed(0)} s, ${Math.round(mech.hp / mech.maxHp * 100)}%)`);
}
{
  // A big wave goes out as a formation: three groups, each forming up at its own staging point (head-on and both
  // flanks), waiting for the others, then attacking together, each at its slowest unit's pace.
  const w = world(), m = w.match, U = w.units, ai = w.ai;
  m.tactics = 'defensive';            // (formations from staging points: Defensive; Aggressive / Cautious gather at a point: tactics-unit)
  m.teams[1].credits = 0;
  m.points[0].owner = 1; m.points[0].control = -1;
  const pt = m.points[1]; pt.owner = 0; pt.control = 1;                // the player's capture point at (60, 0)
  const army = [];
  for (let k = 0; k < 12; k++) army.push(U.spawn(['scout', 'medium', 'titan'][k % 3], 1, -12 + (k % 6) * 5, -70 + Math.floor(k / 6) * 5));
  U.stop(army);
  ai.waveSize = 12;
  w.run(3);
  const groups = ai.groups.slice();
  const stages = groups.map(g => g.legs[0]);
  const apart = Math.min(...stages.flatMap((a, i) => stages.slice(i + 1).map(b => Math.hypot(a.x - b.x, a.z - b.z))));
  check(groups.length === 3 && army.every(u => u.aiRole === 'wave'), `12 units attack in 3 groups (${groups.map(g => army.filter(u => u.waveG === g.id).length)})`);
  check(apart > 20, `each group has its own staging point (at least ${apart.toFixed(0)} apart)`);
  // Forming up: nobody goes on to the target until every group is ready.
  let early = 0, t = 0, startT = [];
  t = w.run(200, () => {
    for (const g of ai.groups) if (g.leg === 1 && startT[g.id] == null) startT[g.id] = m.time;
    if (ai.groups.every(g => g.leg === 0)) early = Math.max(early, ...army.filter(u => u.alive).map(u => 60 - Math.hypot(u.x - pt.x, u.z - pt.z)));
    return groups.every(g => startT[g.id] != null);
  });
  const starts = groups.map(g => startT[g.id]);
  check(starts.every(s => s != null) && Math.max(...starts) - Math.min(...starts) < 1.5, `the groups form up, then all set off together (${t.toFixed(0)} s)`);
  // Marching: each group keeps to its slowest unit's pace, so it stays together.
  w.run(6);
  const paced = groups.every(g => { const us = army.filter(u => u.waveG === g.id && u.alive); const p = Math.min(...us.map(u => ai._speed(u))); return us.every(u => u.mover.pace == null || u.mover.pace <= p); });
  const spread = Math.max(...groups.map(g => { const us = army.filter(u => u.waveG === g.id && u.alive); const cx = us.reduce((a, u) => a + u.x, 0) / us.length, cz = us.reduce((a, u) => a + u.z, 0) / us.length; return Math.max(...us.map(u => Math.hypot(u.x - cx, u.z - cz))); }));
  check(paced && spread < 12, `each group marches no faster than its slowest unit (stragglers catch up) and stays together (spread ${spread.toFixed(1)})`);
  // From different directions.
  const ang = groups.map(g => { const us = army.filter(u => u.waveG === g.id && u.alive); return Math.atan2(us.reduce((a, u) => a + u.x, 0) / us.length - pt.x, us.reduce((a, u) => a + u.z, 0) / us.length - pt.z); });
  let wide = 0;
  for (const a of ang) for (const b of ang) wide = Math.max(wide, Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))));
  check(wide > 1.0, `they close in from different directions (${(wide * 180 / Math.PI).toFixed(0)}° apart)`);
  w.run(120, () => pt.owner === 1);
  check(pt.owner === 1, 'and take the capture point');
}
done();
