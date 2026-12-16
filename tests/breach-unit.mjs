// Breaching walls (v126, AI.breachChance in config.js, EnemyAI._breach / _wallAcross): an enemy wave group that sets
// off with g.breach and finds a wall of the player's across its way shoots a hole in the segment in the way and goes
// on through the gap; one without goes round. Insectoids break walls with their legs (BUILDING_DAMAGE.melee). Its own
// side's walls are never breached.
// Run: node tests/breach-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings, BUILDING_DAMAGE } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Match } from '../src/game/match.js';
import { Construction } from '../src/world/construction.js';
import { EnemyAI } from '../src/ai/enemy.js';
import { TERRAIN, MAP_SIZE, AI } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
// A wall of 12 pieces, 10 long each, across the map at z = 20 (x -60..60), belonging to `team`.
const wallDefs = team => Array.from({ length: 12 }, (_, k) => ({ type: 'wall', x: -55 + k * 10, z: 20, rot: 0, len: 10, team, ta: k === 0, tb: true }));
function world({ faction = 'human', team = 0 } = {}) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings(wallDefs(team), hf) };
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 7);
  w.match = new Match(w.units, { playerHQ: { x: 0, z: 110 }, enemyHQ: { x: 0, z: -110 }, capturePoints: [{ x: 0, z: 60 }] }, { faction, tactics: 'cautious' });
  const m = w.match;
  w.construction = new Construction(w, { pay: () => true });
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
// A wave group of the AI's, already attacking (leg 1) toward (0, 60), from just short of the wall.
function wave(w, types, breach) {
  const us = types.map((k, i) => w.units.spawn(k, 1, -6 + i * 4, 6));
  const g = { id: 99, wave: 0, x: 0, z: 60, kind: 'point', legs: [{ x: 0, z: 0 }], leg: 1, t: 0, ready: true, breach };
  w.ai.groups.push(g);
  for (const u of us) { u.aiRole = 'wave'; u.waveG = g.id; }
  w.units.order(us, 'amove', 0, 60);
  return us;
}
const wallSegs = w => w.buildings.pieces.filter(p => p.kind === 'wallseg');
const evs = [];
const watch = w => { const push = w.ai.events.push.bind(w.ai.events); w.ai.events.push = (...a) => { evs.push(...a); return push(...a); }; };

check(AI.breachChance > 0.1 && AI.breachChance < 0.5, `only sometimes: ${AI.breachChance * 100}% of attacking groups may breach (most go round)`);
check(BUILDING_DAMAGE.melee?.power > 0, 'leg strikes damage buildings (Insectoids can break walls)');

// ---------- a breaching group: shoots a hole and goes through ----------
{
  const w = world(); evs.length = 0; watch(w);
  const us = wave(w, ['medium', 'medium', 'titan'], true);
  const segs0 = wallSegs(w).filter(p => p.alive).length;
  w.run(150, () => us.every(u => !u.alive || u.z > 30));
  const b = evs.find(e => e.type === 'breach'), ok = evs.find(e => e.type === 'breached');
  const lost = segs0 - wallSegs(w).filter(p => p.alive).length;
  check(b && Math.abs(b.z - 20) < 1 && Math.abs(b.x) < 12 && b.team === 0, `it picks the wall segment straight ahead (${b ? `${b.x.toFixed(1)}, ${b.z.toFixed(1)}` : 'none'})`);
  check(ok && lost >= 1, `it shoots it down (${lost} segment${lost === 1 ? '' : 's'} destroyed; event ${ok?.type})`);
  const far = us.filter(u => u.alive && u.z > 30);
  check(far.length === us.length && far.every(u => Math.abs(u.x) < 25), `and goes on through the gap, not round the end (${far.map(u => `${u.x.toFixed(0)},${u.z.toFixed(0)}`).join(' ')})`);
  check(w.units.list.every(u => Number.isFinite(u.x + u.z)), 'no NaN positions');
}

// ---------- a group that isn't breaching: goes round ----------
{
  const w = world(); evs.length = 0; watch(w);
  const us = wave(w, ['medium', 'medium', 'titan'], false);
  w.run(150, () => us.every(u => u.z > 30));
  const lost = wallSegs(w).filter(p => !p.alive).length;
  check(!evs.some(e => e.type === 'breach') && lost === 0, `no breach: the wall is left standing (${lost} segments down)`);
  check(us.some(u => u.z > 30 && Math.abs(u.x) > 55), `it went round the end of the wall (${us.map(u => `${u.x.toFixed(0)},${u.z.toFixed(0)}`).join(' ')})`);
}

// ---------- Insectoids: with their legs ----------
{
  const w = world({ faction: 'insectoid' }); evs.length = 0; watch(w);
  const us = wave(w, ['ibuller', 'ibuller', 'idrone'], true);
  w.run(120, () => us.some(u => u.z > 30));
  const lost = wallSegs(w).filter(p => !p.alive).length;
  check(evs.some(e => e.type === 'breached') && lost >= 1 && us.some(u => u.z > 30 && Math.abs(u.x) < 25), `Bullers and Drones break through with leg strikes (${lost} down; ${us.map(u => `${u.x.toFixed(0)},${u.z.toFixed(0)}`).join(' ')})`);
}

// ---------- its own walls are never breached ----------
{
  const w = world({ team: 1 }); evs.length = 0; watch(w);
  const us = wave(w, ['medium', 'medium'], true);
  w.run(60);
  check(!evs.some(e => e.type === 'breach') && wallSegs(w).every(p => p.alive), 'its own side\'s wall: not breached');
}

done();
