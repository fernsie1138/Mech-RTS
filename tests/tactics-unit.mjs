// Enemy Tactics (v99, TACTICS in config.js, ai/enemy.js): Aggressive never retreats and attacks with 5+ (a push
// waits for 10+); Cautious pulls back in the red (ranked units sooner) and gets mended; Rush sends every idle unit at
// once in ones and twos and builds no forward defences; Defensive takes and fortifies the capture points (turret,
// trench, foxholes with Infantry in them, Artillery deployed behind); Mixed changes tactic every 10-15 minutes;
// switching away from Defensive frees its fort guards and posts.
// Run: node tests/tactics-unit.mjs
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
import { TERRAIN, MAP_SIZE, AI, TURRET_TYPE, TACTICS, MIXED } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world(tactics, buildings = []) {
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
  m.tactics = tactics;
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

const mine = (w, f = () => true) => w.units.list.filter(u => u.alive && u.team === 1 && f(u));
const allMine = (w) => { for (const p of w.match.points) { p.owner = 1; p.control = -1; } };

// ---------- Aggressive ----------
{
  const w = world('aggressive'), m = w.match, U = w.units;
  m.teams[1].credits = 0; allMine(w);
  w.run(2);
  check(w.ai.tacticNow === 'aggressive' && w.ai.waveSize >= 5, `Aggressive: tactic on, first wave ${w.ai.waveSize}`);
  const hurt = U.spawn('assault', 1, 30, -40);
  hurt.rank = 1;
  w.run(2); hurt.hp = hurt.maxHp * 0.1; w.run(4);
  check(hurt.aiRole !== 'retreat', `a unit at 10% health (ranked too) does not retreat (${hurt.aiRole})`);
  hurt.hp = hurt.maxHp;
  // 4 idle units: no wave even after the timer (at least 5).
  const four = [0, 1, 2].map(k => U.spawn('medium', 1, -10 + k * 5, -80));
  w.ai.waveSize = 99; w.ai.lastWave = -999;
  w.run(8);
  check(!w.ai.events.some(e => e.type === 'wave'), `4 idle units and the timer up: no wave (needs ${TACTICS.aggressive.minWave})`);
  four.push(U.spawn('medium', 1, 10, -80));
  w.run(8);
  const ev = w.ai.events.find(e => e.type === 'wave');
  check(ev && ev.size >= 5, `5 idle units: a wave of ${ev?.size}`);
  // A push: the next wave is 10-14 strong and the timer doesn't send fewer than 10.
  let r = 0; const rng = U.rng; U.rng = () => (r++ ? rng() : 0.01);
  w.ai._nextWave(); U.rng = rng;
  check(w.ai.pushing && w.ai.waveSize >= 10 && w.ai.waveSize <= 14, `a massive push waits for ${w.ai.waveSize} units`);
  w.ai.events.length = 0;
  m.canMake = () => true;                // (not capped: a capped side goes with what it has)
  for (const u of mine(w, u => u.aiRole === 'wave')) { u.aiRole = null; U.stop([u]); }
  w.ai.groups = [];
  const more = [0, 1, 2, 3].map(k => U.spawn('scout', 1, -10 + k * 5, -70));
  w.ai.lastWave = -999; w.run(6);
  const idle = mine(w, u => !u.t.unarmed && !u.aiRole).length;
  check(!w.ai.events.some(e => e.type === 'wave'), `${idle} waiting, the timer up: the push still waits (${w.ai.events.map(e => e.type)})`);
  for (let k = 0; k < 6; k++) U.spawn('medium', 1, -20 + k * 4, -75);
  w.run(8);
  const big = w.ai.events.find(e => e.type === 'wave');
  check(big && big.size >= 10 && big.push, `with enough waiting the push goes: ${big?.size} units`);
}

// ---------- Aggressive / Cautious (v101): waves keep together ----------
for (const tac of ['cautious', 'aggressive']) {
  const w = world(tac), m = w.match, U = w.units, ai = w.ai;
  const keep = TACTICS[tac].sameType; TACTICS[tac].sameType = 1;      // (the one-type roll, every time here)
  m.teams[1].credits = 0;
  const own = m.points[0], pt = m.points[1];
  own.owner = 1; own.control = -1; pt.owner = 0; pt.control = 1;        // its point at (0, -40); the player's at (60, 0)
  w.run(2);
  ai.waveSize = 5; ai.lastWave = -999;
  // Five Medium Mechs and three slow Assault Mechs waiting: the wave is the Mediums (one type, one speed).
  const meds = [0, 1, 2, 3, 4].map(k => U.spawn('medium', 1, -14 + k * 6, -82));
  const slow = [0, 1, 2].map(k => U.spawn('titan', 1, -8 + k * 8, -72));
  U.stop([...meds, ...slow]);
  w.run(4);
  const ev = w.ai.events.find(e => e.type === 'wave');
  const wave = mine(w, u => u.aiRole === 'wave');
  check(ev && wave.length === 5 && wave.every(u => u.type === 'medium') && slow.every(u => u.aiRole !== 'wave'),
    `${tac}: a wave of one type (${wave.map(u => u.type)}), the slow Assault Mechs wait for the next`);
  const g = ai.groups.find(g => g.wave === ai.wave - 1);
  check(g && ai.groups.filter(x => x.wave === g.wave).length === 1 && Math.hypot(g.legs[0].x - own.x, g.legs[0].z - own.z) < 6,
    `it gathers as one group at its own capture point (${g && Math.hypot(g.legs[0].x - own.x, g.legs[0].z - own.z).toFixed(1)} from it)`);
  // Gathered: all at the point when it sets off.
  let t = w.run(120, () => g.leg === 1);
  const spreadAt = Math.max(...wave.map(u => Math.hypot(u.x - own.x, u.z - own.z)));
  check(g.leg === 1 && spreadAt < 16, `they wait for each other at the point (${t.toFixed(0)} s; all within ${spreadAt.toFixed(1)} of it), then set off`);
  // On to the target together: they arrive within a few seconds of each other, never strung out.
  const arrive = new Map(); let spread = 0;
  for (let k = 0; k < 90 * 4 && arrive.size < wave.length; k++) {
    w.run(0.25);
    const alive = wave.filter(u => u.alive);
    const far = alive.filter(u => !arrive.has(u));
    if (far.length > 1) spread = Math.max(spread, ...far.map(a => Math.max(...far.map(b => Math.hypot(a.x - b.x, a.z - b.z)))));
    for (const u of alive) if (!arrive.has(u) && Math.hypot(u.x - pt.x, u.z - pt.z) < 12) arrive.set(u, m.time);
  }
  const times = [...arrive.values()];
  check(arrive.size === wave.length && Math.max(...times) - Math.min(...times) < 6 && spread < 18,
    `all ${arrive.size} reach the point of contact within ${(Math.max(...times) - Math.min(...times)).toFixed(1)} s of each other (at most ${spread.toFixed(1)} apart on the way)`);
  TACTICS[tac].sameType = keep;
}
{
  // Mixed types, none with five: everyone waiting goes, as one group that marches at the slowest one's pace.
  const w = world('cautious'), m = w.match, U = w.units, ai = w.ai;
  m.teams[1].credits = 0;
  m.points[0].owner = 1; m.points[0].control = -1; m.points[1].owner = 0; m.points[1].control = 1;
  w.run(2);
  ai.waveSize = 5; ai.lastWave = -999;
  const list = ['scout', 'scout', 'scout', 'medium', 'medium', 'medium', 'titan', 'titan'].map((k, i) => U.spawn(k, 1, -20 + i * 5, -80));
  U.stop(list);
  w.run(4);
  const wave = mine(w, u => u.aiRole === 'wave');
  check(wave.length === 8 && new Set(wave.map(u => u.waveG)).size === 1, `mixed: all ${wave.length} go, in one group (${wave.map(u => u.type)})`);
}

// ---------- Cautious ----------
{
  const w = world('cautious'), m = w.match, U = w.units;
  m.teams[1].credits = 2000; w.ai.waveSize = 99; allMine(w);
  w.run(3);
  const a = U.spawn('medium', 1, 20, -40), b = U.spawn('medium', 1, -20, -40), v = U.spawn('medium', 1, 0, -30);
  v.rank = 1; v.kills = 5;
  w.run(2);
  a.hp = a.maxHp * 0.4; b.hp = b.maxHp * 0.25; v.hp = v.maxHp * 0.45;
  w.run(3);
  check(a.aiRole !== 'retreat', `Cautious: a unit at 40% (yellow) fights on (${a.aiRole})`);
  check(b.aiRole === 'retreat', `one in the red (25%) pulls back (${b.aiRole})`);
  check(v.aiRole === 'retreat', `a ranked one pulls back sooner, at 45% (${v.aiRole})`);
  const t = w.run(150, () => b.aiRole !== 'retreat');
  check(b.aiRole === null && b.hp >= b.maxHp * AI.healed, `an Engineer mends it and it rejoins (${t.toFixed(0)} s, ${Math.round(b.hp / b.maxHp * 100)}%)`);
}

// ---------- Rush ----------
{
  const w = world('rush'), m = w.match, U = w.units;
  for (const p of m.points) { p.owner = 0; p.control = 1; }
  m.teams[1].credits = 0;
  w.run(2);
  const r = [0, 1, 2].map(k => U.spawn('medium', 1, -10 + k * 5, -80));
  w.run(3);
  const sent = w.ai.events.filter(e => e.type === 'rush');
  check(r.every(u => u.order === 'amove'), `Rush: 3 idle units all go at once (${r.map(u => u.order)})`);
  check(sent.length === 2 && sent.map(e => e.size).sort().join() === '1,2', `in ones and twos (${sent.map(e => e.size)})`);
  check(r.every(u => m.points.some(p => Math.hypot(u.goal?.x - p.x, u.goal?.z - p.z) < 6)), 'each for one of the player\'s capture points');
  r[0].hp = r[0].maxHp * 0.1; w.run(3);
  check(r[0].aiRole !== 'retreat', 'and they never retreat');
  // No forward defences: only the HQ pad turrets.
  const v = world('rush'), T = v.match.teams[1];
  v.ai.waveSize = 99;
  for (let k = 0; k < 6 * 60; k += 5) { T.credits = Math.max(T.credits, 1500); v.run(5); }
  const turrets = v.units.structures.filter(h => h.alive && h.team === 1 && h.type === 'turret');
  check(turrets.length === 2 && turrets.every(h => h.free) && !v.ai.trenchSpots.length, `it builds only the pad turrets, no trenches (${turrets.length} turrets, ${v.ai.trenchSpots.length} trenches)`);
  check(v.units.structures.some(h => h.alive && h.team === 1 && h.type === 'mechlab'), 'and still its Mech Lab');
}

// ---------- Defensive ----------
{
  const w = world('defensive'), m = w.match, U = w.units, T = m.teams[1];
  w.run(2);
  check(w.ai.waveSize === TACTICS.defensive.firstWave, `Defensive: waves start at ${w.ai.waveSize}`);
  // Taking points: two units for each free one.
  const scouts = [0, 1, 2, 3].map(k => U.spawn('scout', 1, -10 + k * 5, -80));
  w.run(3);
  const ex = m.points.map(p => scouts.filter(u => u.aiRole === 'expand' && u.expandPoint === p.index).length);
  check(ex.every(n => n === TACTICS.defensive.expanders), `${ex.join(' + ')} units sent to take each free capture point`);
  for (const u of scouts) u.alive && (u.hp = 0, u.alive = false);
  allMine(w);
  U.addStructure('mechlab', 1, 30, -110, 1); U.addStructure('barracks', 1, -30, -110, 1);
  w.ai.waveSize = 99;
  const F = TACTICS.defensive.fort;
  const fortDone = () => m.points.every(p => w.ai.fortSpots.filter(t => t.pt === p.index && t.job?.done).length >= F.trench + F.foxholes
    && U.structures.some(h => h.alive && h.team === 1 && h.type === 'turret' && Math.hypot(h.x - p.x, h.z - p.z) < F.dist + 8 && h.built >= 1));
  let t = 0;
  for (; t < 12 * 60 && !fortDone(); t += 5) { T.credits = Math.max(T.credits, 1500); w.run(5); }
  const desc = m.points.map(p => `${w.ai.fortSpots.filter(s => s.pt === p.index && s.job?.done).map(s => s.kind[0]).join('')}+${U.structures.filter(h => h.alive && h.team === 1 && h.type === 'turret' && Math.hypot(h.x - p.x, h.z - p.z) < F.dist + 8).length}T`);
  check(fortDone(), `each capture point it holds gets a turret, a trench and ${F.foxholes} foxholes (${desc.join(', ')}; ${(t / 60).toFixed(1)} min)`);
  const them = m.teams[0].hq;
  check(w.ai.fortSpots.every(s => Math.hypot(s.x - them.x, s.z - them.z) < Math.hypot(m.points[s.pt].x - them.x, m.points[s.pt].z - them.z)), 'all on the side facing the player');
  // Infantry man the foxholes, Artillery deploys behind the point.
  const inf = [0, 1, 2, 3].map(k => U.spawn('infantry', 1, -6 + k * 4, -70));
  const art = U.spawn('artillery', 1, 0, -60);
  w.run(60);
  const inFox = inf.filter(u => u.aiRole === 'guard' && u.guardSlot?.inf && u.defend && w.ai.fortSpots.some(s => s.kind === 'foxhole' && Math.hypot(u.x - s.x, u.z - s.z) < 2.5));
  check(inFox.length >= 2, `Infantry sit in the foxholes, crouched (${inFox.length}; roles ${inf.map(u => u.aiRole + (u.guardSlot?.inf ? '/f' : ''))})`);
  // (One gun per point it holds: its own, or this one.)
  const hq1 = m.teams[1].hq, posts = mine(w, u => u.aiRole === 'post');
  const behind = u => { const p = m.points[u.postPt]; return p && Math.hypot(u.x - p.x, u.z - p.z) < 16 && Math.hypot(u.x - hq1.x, u.z - hq1.z) < Math.hypot(p.x - hq1.x, p.z - hq1.z); };
  check(posts.length === m.points.length && new Set(posts.map(u => u.postPt)).size === m.points.length && posts.every(u => u.deploy > 0.9 && behind(u)),
    `Artillery deployed behind each capture point (${posts.map(u => `pt ${u.postPt} deployed ${u.deploy.toFixed(2)} ${behind(u)}`).join('; ')})`);
  // Switching to Rush: the fort guards and the gun are freed.
  m.tactics = 'rush';
  w.run(3);
  check(w.ai.tacticNow === 'rush' && inf.every(u => u.aiRole !== 'guard' || !u.guardSlot?.fort) && !posts.some(u => u.aiRole === 'post'), `switched to Rush, the fort guards and the guns go (${inf.map(u => u.aiRole)}, ${posts.map(u => u.aiRole)})`);
}

// ---------- Mixed ----------
{
  const w = world('mixed'), m = w.match;
  w.run(2);
  const first = w.ai.tacticNow, until = w.ai.mixedUntil;
  check(MIXED.pick.includes(first) && until >= MIXED.every[0] && until <= MIXED.every[1] + 2, `Mixed: starts on ${first}, until ${(until / 60).toFixed(1)} min`);
  const seen = new Set([first]);
  let prev = first, same = 0;
  for (let k = 0; k < 12; k++) {
    m.time = w.ai.mixedUntil + 0.1;
    w.ai.timer = 0; w.ai.step(0.01);
    if (w.ai.tacticNow === prev) same++;
    seen.add(prev = w.ai.tacticNow);
    const gap = w.ai.mixedUntil - m.time;
    if (gap < MIXED.every[0] - 0.2 || gap > MIXED.every[1] + 0.2) { same = 99; break; }
  }
  check(same === 0 && seen.size >= 3, `it changes every 10-15 minutes, never to the same one (${[...seen].join(', ')})`);
  m.tactics = 'defensive'; w.ai.timer = 0; w.ai.step(0.01);
  check(w.ai.tacticNow === 'defensive', 'set to Defensive in the Pause menu: it switches at once');
}
done();
