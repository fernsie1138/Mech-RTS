// Factions (v115): United Empire (the old Human), Galactic Executive (the UE's units for now), Insectoids and the
// People's Freedom League, either side any of them. The PFL: Infantry (and v140 Technicals), squads of 6 from the start, made at its
// HQ, which is one of the map's buildings (game/hideout.js; a house is put down if none stands near its HQ spot):
// no HQ structure, so nothing targets it; Transfer HQ (60 s, a squad inside the other building; called off when it
// leaves); losing the building loses the game; the enemy AI only learns which building it is by coming close. The PFL
// enemy AI: Infantry and (v140) Technicals, no Engineers, buildings or turrets. A faction can't build what it doesn't have.
// Run: node tests/factions-unit.mjs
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
import { TERRAIN, MAP_SIZE, FACTIONS, FACTION_KEYS, PFL_HQ, UNIT_KEYS } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
const MARKERS = { playerHQ: { x: 0, z: 100 }, enemyHQ: { x: 0, z: -100 }, capturePoints: [{ x: 0, z: -40 }, { x: 60, z: 0 }, { x: -60, z: 0 }] };
function world({ factions, houses = [], ai = true } = {}) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings(houses.map(([x, z]) => ({ type: 'house', x, z, rot: 0 })), hf) };
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 5);
  w.match = new Match(w.units, MARKERS, { factions });
  const m = w.match, T = m.teams;
  w.construction = new Construction(w, { pay: (team, cost) => { if (T[team].credits < cost) return false; T[team].credits -= cost; return true; }, allowed: (team, kind) => m.allowsBuild(team, kind) });
  m.pendingBV = () => 0;
  if (ai) w.ai = new EnemyAI(m, 1, { construction: w.construction });
  w.nav.flush();
  w.run = (secs, until = () => false) => {
    let t = 0;
    for (; t < secs && !until(); t += 1 / 60) {
      w.nav.update(); w.damage.update(1 / 60); w.movers.step(1 / 60); w.units.step(1 / 60); w.construction.step(1 / 60); m.step(1 / 60); w.ai?.step(1 / 60);
      for (const e of w.units.events) if (e.type === 'death') m.unitLost(e.unit);
      w.units.events.length = 0;
    }
    return t;
  };
  return w;
}
const finite = w => w.units.list.every(u => Number.isFinite(u.x + u.y + u.z + u.hp + u.yaw));

// ---------- the factions ----------
check(FACTION_KEYS.join() === 'human,galex,insectoid,pfl', `four factions (${FACTION_KEYS.join()})`);
check(FACTIONS.human.name === 'United Empire' && FACTIONS.human.short === 'UE', `"Human" is now the United Empire (UE)`);
check(FACTIONS.galex.name === 'Galactic Executive' && FACTIONS.galex.short === 'GalEx' && FACTIONS.galex.buildings.join() === FACTIONS.human.buildings.join()
  && FACTIONS.galex.units.filter(k => !['gtank', 'gfortress', 'gmortar'].includes(k)).join() === FACTIONS.human.units.filter(k => !['scout', 'medium', 'assault', 'titan'].includes(k)).join()
  && ['gtank', 'gfortress', 'gmortar'].every(k => FACTIONS.galex.units.includes(k)), 'GalEx (v120, v121): the UE buildings, and its units but with Mobile Mortars, Battle Tanks and Land Fortresses for the Light, Medium, Heavy and Assault Mechs');
check(FACTIONS.pfl.short === 'PFL' && FACTIONS.pfl.units.join() === 'infantry,technical' && !FACTIONS.pfl.buildings.length && !FACTIONS.pfl.turrets && FACTIONS.pfl.start.length === 4,
  'PFL: Infantry and Technicals (v140), no buildings or turrets, four squads to start');
{
  const w = world({ factions: ['galex', 'human'], ai: false }), m = w.match;
  const swap = ['scout', 'medium', 'assault', 'titan'];
  check(UNIT_KEYS.every(k => swap.includes(k) ? !m.allows(0, k) && m.allows(1, k) : m.allows(0, k) === m.allows(1, k)) && ['gtank', 'gfortress', 'gmortar'].every(k => m.allows(0, k) && !m.allows(1, k)),
    'a GalEx side makes what a UE side does, but Mobile Mortars, Battle Tanks and Land Fortresses for the mechs (and the UE not those)');
}

// ---------- a PFL side with no buildings near its HQ spot: a house is put down ----------
{
  const w = world({ factions: ['pfl', 'human'], ai: false }), m = w.match, U = w.units, h = m.teams[0].hq;
  const b = w.buildings.list[h.bi];
  check(m.addedBuilding && b && b.def.type === PFL_HQ.place && Math.hypot(b.def.x - 0, b.def.z - 100) < 1, `no building near the PFL's HQ spot: a ${b?.def.type} put there`);
  check(h.hidden && h.alive && !U.structures.includes(h) && U.structures.filter(s => s.type === 'hq').map(s => s.team).join() === '1', 'its HQ is that building: no HQ structure for the PFL (nothing can target it)');
  check(m.canMake(0, 'infantry') && !m.canMake(0, 'builder') && !m.canMake(0, 'scout') && !m.canMake(0, 'minf'), 'the PFL make Infantry (at their HQ), no Engineers, mechs or Mobile Infantry');
  check(m.enqueue(0, 'builder') === 'faction' && m.enqueue(0, 'scout') === 'faction', 'queuing an Engineer or a mech is refused');
  check(['mechlab', 'barracks', 'reslab', 'fob', 'turret'].every(k => !m.allowsBuild(0, k)) && m.allowsBuild(0, 'trench'), 'no buildings or turrets for the PFL (trenches still, for squads with Entrenching Tools)');
  m.teams[0].credits = 1000;
  const n0 = U.list.length;
  check(m.enqueue(0, 'infantry') === true, 'an Infantry squad queued at the HQ');
  w.run(40, () => U.list.length > n0);
  const sq = U.list.at(-1);
  check(U.list.length > n0 && sq.team === 0 && sq.type === 'infantry' && sq.big && sq.soldiers === 6, `a squad of ${sq?.soldiers} came out of it (squads of 6 from the start)`);
  check(Math.hypot(sq.x - h.x, sq.z - h.z) < 40, `...beside the HQ (${Math.hypot(sq.x - h.x, sq.z - h.z).toFixed(1)} away)`);
}

// ---------- an existing building near the spot is used; Transfer HQ; losing it ----------
{
  const w = world({ factions: ['pfl', 'human'], houses: [[10, 95], [40, 40]], ai: false }), m = w.match, U = w.units, h = m.teams[0].hq;
  check(!m.addedBuilding && h.bi === 0 && w.buildings.list.length === 2, `a house within ${PFL_HQ.near} of the HQ spot is the HQ (building ${h.bi}, none added)`);
  const sq = U.spawn('infantry', 0, 40, 30);
  U.enter([sq], 1);
  w.run(30, () => sq.garrison === 1);
  check(sq.garrison === 1, 'a squad goes into the other house');
  check(!h.canTransfer(0) && h.canTransfer(1) && h.startTransfer(1), 'Transfer HQ: allowed to the house the squad is in (not the HQ itself)');
  w.run(PFL_HQ.transfer - 2);
  check(h.bi === 0 && h.transferLeft > 0 && h.transferLeft < 3, `not yet after ${PFL_HQ.transfer - 2} s (${h.transferLeft?.toFixed(1)} s left)`);
  w.run(3);
  check(h.bi === 1 && !h.transfer && m.events.some(e => e.type === 'transferred'), `after ${PFL_HQ.transfer} s the HQ is the new house`);
  // Called off when the squad leaves.
  U.enter([sq], 0);
  const sq2 = U.spawn('infantry', 0, 12, 85);
  U.enter([sq2], 0);
  w.run(30, () => sq2.garrison === 0);
  check(h.startTransfer(0), 'a second transfer, back to the first house');
  w.run(5);
  U.order([sq2], 'move', 20, 60);
  w.run(5);
  check(!h.transfer && h.bi === 1 && m.events.some(e => e.type === 'transferCancelled'), 'it is called off when the squad comes out');
  // Lose the HQ building: the game is lost.
  const B = w.buildings, hb = B.list[h.bi];
  for (let i = hb.first; i < hb.first + hb.count; i++) if (B.pieces[i].alive && B.pieces[i].structural) B.destroy(i);
  w.run(1);
  check(!h.alive && m.over?.winner === 1, `its building rubble: the PFL lose (${JSON.stringify(m.over)})`);
}

// ---------- the enemy AI against a PFL player: it doesn't know which building is the HQ until it comes close ----------
{
  const w = world({ factions: ['pfl', 'human'], houses: [[0, 92]] }), m = w.match, U = w.units, h = m.teams[0].hq, A = w.ai;
  check(A._foeHQ() === null && !h.known[1], 'the enemy AI does not know where the PFL HQ is');
  const g = A._foeGuess();
  check(Number.isFinite(g.x + g.z), `it looks for it where the PFL's units are (${g.x.toFixed(0)}, ${g.z.toFixed(0)})`);
  const scout = U.spawn('scout', 1, h.x + h.radius + PFL_HQ.reveal - 2, h.z);
  w.run(0.5);
  check(h.known[1] && A._foeHQ() === h, 'a unit of its own beside the building: now it knows');
  scout.order = 'idle';
  A._hitHideout([scout]);
  check(scout.order === 'attack' && scout.attackTarget?.isGround && Math.hypot(scout.attackTarget.x - h.x, scout.attackTarget.z - h.z) < 1, 'and its units near it shell the building');
}

// ---------- the PFL as the enemy: Infantry only, no Engineers, buildings or turrets ----------
{
  const w = world({ factions: ['human', 'pfl'], houses: [[5, -96]] }), m = w.match, U = w.units;
  for (const k of FACTIONS.pfl.start) U.spawn(k, 1, m.teams[1].rally.x, m.teams[1].rally.z);
  m.teams[1].credits = 2000;
  w.run(240);
  const mine = U.list.filter(u => u.team === 1);
  check(mine.length > 4 && mine.every(u => /^(infantry|technical)(:|$)/.test(String(u.type))) && mine.some(u => String(u.type).startsWith('technical')), `the PFL AI made Infantry and Technicals only (${mine.filter(u => u.t.infantry).length} squads, ${mine.filter(u => String(u.type).startsWith('technical')).length} Technicals)`);
  check(!U.structures.some(s => s.team === 1) && !w.construction.jobs.some(j => j.team === 1), 'no buildings, turrets or jobs of its own');
  check(finite(w) && (!m.over || m.over.winner === 1), `no NaNs; the PFL hold out (${JSON.stringify(m.over)}, UE HQ ${m.teams[0].hq.hp.toFixed(0)})`);
}

// ---------- an Insectoid player: only a Mech Lab ----------
{
  const w = world({ factions: ['insectoid', 'human'], ai: false }), m = w.match, U = w.units;
  check(m.allowsBuild(0, 'mechlab') && !m.allowsBuild(0, 'barracks') && !m.allowsBuild(0, 'turret'), 'Insectoids may build a Mech Lab, not Barracks or turrets');
  const eng = U.spawn('builder', 0, 0, 80);
  const r = w.construction.order([eng], [{ kind: 'barracks', x: 20, z: 80, rot: 0, ok: true }]);
  check(r.refused === 'faction' && !r.jobs.length, `an Insectoid Engineer told to build Barracks: refused (${r.refused})`);
}

done();
