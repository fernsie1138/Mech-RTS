// Enemy Difficulty (v95): Normal leaves the game as it was; Advanced gives the enemy (team 1) +1 to the HQ's and
// each capture point's power and Battle Value, Expert +2. The player never gets any. Changing it mid-match takes
// effect at once (income over real simulated time, and the AI's queueing against the higher BV limit).
// Run: node tests/difficulty-unit.mjs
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
import { TERRAIN, MAP_SIZE, ECONOMY, UNIT_TYPES } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world() {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings([], hf) };
  surface.findCliffs();
  w.nav = new NavGrid(w); w.movers = new Movers(w.nav); w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 3);
  return w;
}
const MARKS = { playerHQ: { x: 0, z: 100 }, enemyHQ: { x: 0, z: -100 }, capturePoints: [{ x: 0, z: 0 }, { x: 60, z: 0 }, { x: -60, z: 0 }] };
const E = ECONOMY;

// Expected numbers straight from David's spec.
const want = (extra, pts) => ({ inc: (E.baseIncome + extra) + (E.pointIncome + extra) * pts, bv: (E.bvStart + extra) + (E.bvPerPoint + extra) * pts });

for (const [k, extra] of [['normal', 0], ['advanced', 1], ['expert', 2]]) {
  const w = world(), m = new Match(w.units, MARKS, { difficulty: k });
  for (const pts of [0, 1, 3]) {
    m.points.forEach((p, i) => { p.owner = i < pts ? 1 : null; });
    const e = want(extra, pts);
    check(m.income(1) === e.inc && m.bvCap(1) === e.bv, `${k}, enemy holding ${pts} points: power +${m.income(1)}/s (want ${e.inc}), BV ${m.bvCap(1)} (want ${e.bv})`);
    m.points.forEach((p, i) => { p.owner = i < pts ? 0 : null; });
    const p0 = want(0, pts);
    check(m.income(0) === p0.inc && m.bvCap(0) === p0.bv, `${k}, player holding ${pts} points: unchanged (+${m.income(0)}/s, BV ${m.bvCap(0)})`);
  }
}

// Default (no option) is Normal; junk falls back to Normal.
{
  const w = world(), m = new Match(w.units, MARKS);
  check(m.difficulty === 'normal' && m.income(1) === E.baseIncome && m.bvCap(1) === E.bvStart, 'a match with no setting is Normal, exactly as before');
  m.difficulty = 'nonsense';
  check(m.difficulty === 'normal', 'an unknown setting falls back to Normal');
}

// Changed mid-match: credits over 10 simulated seconds follow the new rate; the BV limit lets one more mech queue.
{
  const w = world(), m = new Match(w.units, MARKS);
  m.points[0].owner = 1;                                          // enemy holds one point
  const T = m.teams[1];
  T.credits = 0;
  for (let t = 0; t < 10; t += 1 / 60) m.step(1 / 60);
  const normalGain = T.credits;
  m.difficulty = 'expert';
  T.credits = 0;
  for (let t = 0; t < 10; t += 1 / 60) m.step(1 / 60);
  const expertGain = T.credits;
  check(Math.abs(normalGain - 10 * 6) < 0.5 && Math.abs(expertGain - 10 * 10) < 0.5,
    `enemy with 1 point: Normal earns ${normalGain.toFixed(1)} in 10 s (want 60), switched to Expert earns ${expertGain.toFixed(1)} (want 100)`);

  // Fill the enemy's BV on Normal, then switch to Advanced: room for exactly 2 more BV (1 for the HQ, 1 for the point).
  m.difficulty = 'normal';
  w.units.addStructure('mechlab', 1, 18, -100); w.nav.flush?.();
  T.credits = 1e6;
  const ECOq = E.queueMax; E.queueMax = 999;
  let n = 0; while (m.enqueue(1, 'scout') === true) n++;
  const leftNormal = m.bvLeft(1);
  m.difficulty = 'advanced';
  let more = 0; while (m.enqueue(1, 'scout') === true) more++;
  E.queueMax = ECOq;
  check(leftNormal === 0 && more === 2 && UNIT_TYPES.scout.bv === 1,
    `enemy at its Normal BV limit (${n} Light Mechs queued); switched to Advanced it can queue ${more} more (want 2)`);
}

done();
