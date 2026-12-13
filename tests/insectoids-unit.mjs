// The Insectoids (v109; FACTIONS, UNIT_TYPES.idrone / ibuller / iassault in config.js): their units' stats as David
// gave them; leg strikes (melee) only when right next to the target; they close in until right next to their enemy
// (the Insectoid Assault too, firing as it comes); as the enemy faction the AI builds only its Mech Lab (no Barracks,
// Research Lab, turrets or Infantry), makes only Insectoid units, never retreats; each side can only make its own
// faction's units. And Enemy Difficulty accuracy (v109): enemy units 0.6 on Advanced, 0.7 on Expert, +0.1 a rank.
// Run: node tests/insectoids-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers, MOVE } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Match } from '../src/game/match.js';
import { Construction } from '../src/world/construction.js';
import { EnemyAI } from '../src/ai/enemy.js';
import { TERRAIN, MAP_SIZE, TURRET_TYPE, UNIT_TYPES, WEAPONS, FACTIONS, INSECT_KEYS, DIFFICULTY } from '../src/config.js';
import { loadoutStats, checkLoadout } from '../src/units/weapons.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world({ faction = 'insectoid', tactics = 'cautious', difficulty = 'normal', ai = true } = {}) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings([], hf) };
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 5);
  w.match = new Match(w.units, { playerHQ: { x: 0, z: 100 }, enemyHQ: { x: 0, z: -100 }, capturePoints: [{ x: 0, z: -40 }, { x: 60, z: 0 }, { x: -60, z: 0 }] }, { faction, tactics, difficulty });
  const m = w.match, T = m.teams;
  w.construction = new Construction(w, { pay: (team, cost, kind, plan) => { if (kind === 'turret' && !plan?.pad && m.bvLeft(team) < TURRET_TYPE.bv) return 'bv'; if (T[team].credits < cost) return false; T[team].credits -= cost; return true; } });
  m.pendingBV = team => w.construction.jobs.filter(j => j.kind === 'turret' && !j.pad && j.team === team && !j.done && !j.structure).length;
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
const edge = (u, e) => Math.hypot(e.x - u.x, e.z - u.z) - e.radius;
const finite = w => w.units.list.every(u => Number.isFinite(u.x + u.y + u.z + u.hp + u.yaw + u.torsoYaw));

// ---------- the units, as given ----------
{
  const spd = k => MOVE.speeds[UNIT_TYPES[k].cls] * (UNIT_TYPES[k].speed || 1);
  const want = {
    iassault: { bv: 8, build: 15, speed: 4, hp: 1200, weaponRating: 12, sight: 36, detect: 100, accuracy: 0.5, turn: 2 },
    ibuller: { bv: 6, build: 12, speed: 7.5, hp: 500, sight: 45, detect: 100, accuracy: 0.5, turn: 4 },
    idrone: { bv: 2, build: 4, speed: 9, hp: 150, sight: 50, detect: 100, accuracy: 0.5, turn: 10 },
  };
  for (const [k, v] of Object.entries(want)) {
    const t = UNIT_TYPES[k], bad = Object.entries(v).filter(([f, x]) => Math.abs((f === 'speed' ? spd(k) : t[f]) - x) > 1e-9);
    check(!bad.length, `${t.name}: ${Object.entries(v).map(([f, x]) => `${f} ${x}`).join(', ')}${bad.length ? ` (wrong: ${bad.map(([f]) => f)})` : ''}`);
  }
  const A = UNIT_TYPES.iassault;
  check(A.loadout.join() === 'rail,laser,laser' && checkLoadout(A, A.loadout).ok && A.mounts === 3, 'Insectoid Assault: Rail Gun and 2 x Pulse Laser (12 of its 12 weapon rating, 3 attach points)');
  check(UNIT_TYPES[A.loadout[0]] === undefined && WEAPONS.rail.size + 2 * WEAPONS.laser.size === 12, 'its loadout fills its rating exactly');
  for (const [k, dps] of [['ibuller', 60], ['idrone', 30]]) {
    const t = UNIT_TYPES[k], w = WEAPONS[t.loadout[0]];
    check(t.loadout.length === 1 && w.melee && loadoutStats(t).dps === dps && checkLoadout(t, t.loadout).ok, `${t.name}: melee only (legs), ${dps} damage a second, reach ${w.range} from its middle to the target's edge`);
  }
  check(UNIT_TYPES.iassault.scale * 3.6 > UNIT_TYPES.titan.scale * 3.6 && UNIT_TYPES.iassault.cls === 2, `Insectoid Assault taller than the Assault Mech (${(UNIT_TYPES.iassault.scale * 3.6).toFixed(1)} vs ${(UNIT_TYPES.titan.scale * 3.6).toFixed(1)})`);
  check(INSECT_KEYS.every(k => UNIT_TYPES[k].closeIn && UNIT_TYPES[k].faction === 'insectoid'), 'all three close in and belong to the Insectoids');
  check(FACTIONS.insectoid.buildings.join() === 'mechlab' && !FACTIONS.insectoid.turrets && !FACTIONS.insectoid.units.includes('infantry'), 'the Insectoids: HQ and Mech Lab only, no turrets, no Infantry');
}

// ---------- melee: only when right next to it ----------
{
  const w = world({ ai: false }), U = w.units;
  const d = U.spawn('idrone', 1, 0, 0), e = U.spawn('titan', 0, 0, 12);   // (a titan: seen from afar, detection 100%)
  U.stop([e]); e.holdFire = true;
  const hp0 = e.hp;
  U.order([d], 'move', 0, -20);                                         // (a move order: it goes, it doesn't close in)
  w.run(3);
  check(e.hp === hp0 && d.z < -10, `a Drone given a move order away goes (z ${d.z.toFixed(0)}), not after the enemy (${hp0 - e.hp} damage)`);
  U.order([d], 'amove', d.x, d.z + 1);
  const t = w.run(30, () => e.hp < hp0);
  check(e.hp < hp0, `on attack-move it closes in and strikes (after ${t.toFixed(1)} s, ${edge(d, e).toFixed(1)} from its edge; reach ${WEAPONS.claw.range})`);
  check(edge(d, e) <= WEAPONS.claw.range + 0.01 && U.stats.shots > 0, 'it struck from right next to it');
  w.run(10);
  const done10 = hp0 - e.hp;
  check(done10 > 100 && done10 < 300, `in ~10 s it did ${done10.toFixed(0)} damage (30 a second at its hit chance)`);
  check(finite(w), 'no NaN');
}

// ---------- closing in: the Insectoid Assault doesn't stand off at range ----------
{
  const w = world({ ai: false }), U = w.units;
  const a = U.spawn('iassault', 1, 0, -17), e = U.spawn('titan', 0, 0, 17);
  e.hp = e.maxHp = 1e6; U.stop([e]); e.holdFire = true;
  U.order([a], 'amove', 0, -16);                                          // (barely moving: it finds the target itself)
  let fired = 0, firstAt = null;
  w.run(40, () => { if (U.stats.shots > fired) { fired = U.stats.shots; if (firstAt === null) firstAt = edge(a, e); } return false; });
  const d = edge(a, e);
  check(firstAt !== null && firstAt > 25, `it opens fire at range (${firstAt?.toFixed(0)} away)`);
  check(d <= U.closeDist(a) + 2, `then walks in until right next to it: ${d.toFixed(1)} from its edge (close: ${U.closeDist(a)}, its own radius ${a.radius})`);
  const h = U.spawn('titan', 1, 60, -17), f = U.spawn('titan', 0, 60, 17);
  f.hp = f.maxHp = 1e6; U.stop([f]); f.holdFire = true; U.order([h], 'amove', 60, -16);
  w.run(25);
  check(edge(h, f) > 15, `an Assault Mech in the same place stays at range (${edge(h, f).toFixed(0)} away)`);
  check(Math.abs(a.torsoYaw) < 1e-9, 'it turns its whole body (no torso)');
}

// ---------- 5 Insectoids v 5 Humans resolves ----------
{
  const w = world({ ai: false }), U = w.units, A = [], B = [];
  for (let k = 0; k < 5; k++) {
    A.push(U.spawn(['idrone', 'idrone', 'ibuller', 'ibuller', 'iassault'][k], 1, -16 + k * 8, -40));
    B.push(U.spawn(['scout', 'medium', 'assault', 'titan', 'scout'][k], 0, -16 + k * 8, 40));
  }
  U.order(A, 'amove', 0, 40); U.order(B, 'amove', 0, -40);
  const t = w.run(150, () => U.counts().some(c => c === 0));
  const c = U.counts();
  check(c.some(n => n === 0), `5 Insectoids v 5 Humans is decided in ${t.toFixed(0)} s (${c[1]} Insectoids vs ${c[0]} Humans left)`);
  check(finite(w), 'no NaN');
}

// ---------- the faction rules ----------
{
  const w = world({ ai: false }), m = w.match;
  m.teams[0].credits = m.teams[1].credits = 2000;
  for (const t of [0, 1]) w.units.addStructure('mechlab', t, 30, t ? -70 : 70, 1);
  check(m.enqueue(0, 'idrone') === 'faction' && m.enqueue(1, 'scout') === 'faction' && m.enqueue(1, 'infantry') === 'faction', 'the player can\'t make Insectoids; the Insectoids can\'t make Human units');
  check(m.enqueue(1, 'idrone') === true && m.enqueue(0, 'scout') === true && m.canMake(1, 'iassault') && !m.canMake(1, 'titan'), 'each side makes its own at its Mech Lab');
  check(m.enqueue(1, 'builder') === true, 'the Insectoids\' HQ makes Engineers');
}

// ---------- the Insectoid AI ----------
{
  const w = world({ faction: 'insectoid', tactics: 'cautious' }), m = w.match, U = w.units, T = m.teams[1];
  for (const k of FACTIONS.insectoid.start) U.spawn(k, 1, T.rally.x + (Math.random() - 0.5) * 10, T.rally.z);
  m.teams[1].credits = 1500;
  const made = new Set(), kinds = new Set();
  let maxRole = 0;
  const t = w.run(420, () => {
    for (const u of U.list) if (u.team === 1) made.add(u.type);
    for (const h of U.structures) if (h.team === 1) kinds.add(h.type);
    for (const j of w.construction.jobs) if (j.team === 1) kinds.add(j.kind);
    if (U.list.some(u => u.team === 1 && u.aiRole === 'retreat')) maxRole++;
    return false;
  });
  check(kinds.has('mechlab'), `it puts up a Mech Lab (${[...kinds].join(', ')})`);
  check(!['barracks', 'reslab', 'turret', 'trench', 'foxhole', 'fob'].some(k => kinds.has(k)), 'no Barracks, Research Lab, turrets, trenches or foxholes');
  check([...made].every(k => FACTIONS.insectoid.units.includes(k)) && [...made].some(k => k === 'idrone'), `it makes only Insectoid units and Engineers (${[...made].join(', ')})`);
  check(m.teams[1].built >= 6, `it keeps making them (${m.teams[1].built} made in ${t.toFixed(0)} s)`);
  check(!maxRole, 'none of its units ever retreats (Cautious)');
  check(w.ai.wave >= 1, `it attacks in waves (${w.ai.wave} so far)`);
  check(finite(w), 'no NaN');
  // A unit at 10% health under Cautious: no retreat.
  const hurt = U.list.find(u => u.team === 1 && !u.t.unarmed && u.alive);
  hurt.hp = hurt.maxHp * 0.1; w.run(4);
  check(hurt.aiRole !== 'retreat', `an Insectoid at 10% health doesn't retreat (${hurt.aiRole})`);
  check(!w.ai.P.retreat && !w.ai.P.ambush && !w.ai.P.defences, 'under every tactic: no retreat, no ambushes, no defences');
}
// Human AI still builds its Barracks.
{
  const w = world({ faction: 'human' }), m = w.match, U = w.units;
  for (const k of FACTIONS.human.start) U.spawn(k, 1, m.teams[1].rally.x, m.teams[1].rally.z);
  m.teams[1].credits = 1500;
  w.run(150);
  const kinds = new Set([...U.structures.filter(h => h.team === 1).map(h => h.type), ...w.construction.jobs.filter(j => j.team === 1).map(j => j.kind)]);
  check(kinds.has('mechlab') && kinds.has('barracks'), `the Human enemy still puts up a Mech Lab and Barracks (${[...kinds].join(', ')})`);
}

// ---------- Enemy Difficulty accuracy ----------
{
  for (const [d, base] of [['normal', 0.5], ['advanced', 0.6], ['expert', 0.7]]) {
    const w = world({ ai: false, difficulty: d }), U = w.units;
    const e = U.spawn('scout', 1, 0, 0), p = U.spawn('scout', 0, 20, 0), t = U.addStructure('turret', 1, 40, 0);
    const accs = [0, 1, 2, 3].map(r => { U.setKills(e, [0, 5, 12, 20][r], false); return U.accuracyOf(e); });
    const ok = accs.every((a, r) => Math.abs(a - Math.min(1, base + 0.1 * r)) < 1e-9);
    check(ok && U.accuracyOf(p) === 0.5 && U.accuracyOf(t) === TURRET_TYPE.accuracy, `${DIFFICULTY[d].name}: enemy units ${accs.map(a => a.toFixed(1)).join(' / ')} at ranks 0-3; yours ${U.accuracyOf(p)}; its turrets their own`);
  }
  const w = world({ ai: false, difficulty: 'normal' }), U = w.units, e = U.spawn('scout', 1, 0, 0), p = U.spawn('scout', 0, 20, 0);
  const h0 = U.hitChance(e, p);
  w.match.difficulty = 'expert';
  check(Math.abs(U.hitChance(e, p) - h0 * 0.7 / 0.5) < 1e-9, `changed mid-match, it applies at once (hit chance in the open ${h0.toFixed(2)} -> ${U.hitChance(e, p).toFixed(2)})`);
}

done();
