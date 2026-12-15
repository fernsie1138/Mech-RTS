// The Bridging Tank (v111): the Artillery's chassis and stats (BV 2), Humans only. Ordered to lay a bridge it drives
// to the near bank, faces across and lays its plates; then anyone can cross, both ways, and it never moves again.
// Destroyed, its bridge goes. Bridges can no longer be repaired. Run: node tests/bridging-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface, FEATURE } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Match } from '../src/game/match.js';
import { Construction } from '../src/world/construction.js';
import { TERRAIN, MAP_SIZE, UNIT_TYPES, UNIT_KEYS, FACTIONS, PRODUCER } from '../src/config.js';
import { DECK, planBridge, isBridge, bedAt } from '../src/world/bridging.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
// A flat map with a river across it (along x) at |z| <= half, 3 deep.
function world(half = 5) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate((x, z) => (Math.abs(z) <= half ? -3 : Math.abs(z) <= half + 1.5 ? -3 + 3 * (Math.abs(z) - half) / 1.5 : 0));
  const surface = new Surface(hf);
  for (let j = 0; j < hf.verts; j++) for (let i = 0; i < hf.verts; i++) if (Math.abs(hf.wz(j)) <= half + 0.5) surface.features[j * hf.verts + i] |= FEATURE.WATER;
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings([], hf) };
  surface.findCliffs();
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 5);
  w.match = new Match(w.units, { playerHQ: { x: -60, z: 100 }, enemyHQ: { x: -60, z: -100 }, capturePoints: [] }, { faction: 'insectoid' });
  w.construction = new Construction(w, {});
  w.nav.flush();
  w.run = (secs, until = () => false) => {
    let t = 0;
    for (; t < secs && !until(); t += 1 / 30) { w.nav.update(); w.damage.update(1 / 30); w.movers.step(1 / 30); w.units.step(1 / 30); w.construction.step(1 / 30); }
    return t;
  };
  return w;
}

// ---------- the unit ----------
{
  const A = UNIT_TYPES.artillery, B = UNIT_TYPES.bridger;
  const same = ['cls', 'detect', 'cost', 'build', 'hp', 'sight', 'speed', 'turn', 'vehicle'].filter(k => A[k] !== B[k]);
  check(!same.length && B.bv === 2 && A.bv === 6, `the Bridging Tank has the Artillery's stats${same.length ? ' (not ' + same.join(', ') + ')' : ''}, but BV 2`);
  check(B.unarmed && !B.loadout.length && !B.deploy, 'it is unarmed (no gun, no Artillery deploy)');
  check(PRODUCER.bridger === 'mechlab' && UNIT_KEYS.includes('bridger') && FACTIONS.human.units.includes('bridger'), 'Humans build it at the Mech Lab');
  check(!FACTIONS.insectoid.units.includes('bridger'), 'the Insectoids have none');
  const w = world();
  check(w.match.allows(0, 'bridger') && !w.match.allows(1, 'bridger'), 'the match lets the Humans make one, the Insectoids not');
  const t = w.units.spawn('bridger', 0, 30, 30);
  check(!t.jobs && !w.construction.canBuild(t, 'wall'), 'it is no Engineer (builds nothing)');
  check(w.match.bvUsed(0) === 2, `it counts 2 Battle Value (${w.match.bvUsed(0)})`);
}

// ---------- planning ----------
{
  const w = world();
  check(planBridge(w, { x: 0, z: 40 }, 0, 50).error === 'nowater', 'a tap far from water: nothing to bridge');
  const p = planBridge(w, { x: 0, z: 40 }, 3, 2);
  check(!p.error && p.z > 5 && Math.abs(p.x - 3) < 1 && Math.abs(Math.cos(p.yaw) + 1) < 0.05, `a tap on the river: it lays from the near (north) bank, facing south (at ${p.x?.toFixed(1)}, ${p.z?.toFixed(1)}; gap ${p.gap})`);
  const q = planBridge(w, { x: 0, z: -40 }, 3, 2);
  check(!q.error && q.z < -5 && Math.abs(Math.cos(q.yaw) - 1) < 0.05, 'from the south bank for a tank on the south side');
  const wide = world(9);
  const r = planBridge(wide, { x: 0, z: 40 }, 0, 0);
  check(r.error === 'wide' && r.gap > DECK.maxGap, `a river ${r.gap} across is too wide (at most ${DECK.maxGap})`);
}

// ---------- laying it, crossing both ways ----------
{
  const w = world(), U = w.units, N = w.nav;
  check(!N.passable(2, 20, 0) && !N.passable(0, 20, 0), 'before: the river blocks everyone');
  const t = U.spawn('bridger', 0, 30, 30);
  const r = U.layBridge([t], 20, 1);
  check(r.unit === t && t.order === 'lay', 'ordered to lay a bridge, it sets off');
  const tt = w.run(90, () => t.lay?.state === 'laid');
  check(t.lay?.state === 'laid' && t.deploy === 1 && !t.mover, `it reaches the bank, turns and lays it (${tt.toFixed(0)} s)`);
  check(Math.abs(t.x - r.plan.x) < 0.01 && Math.abs(t.z - r.plan.z) < 0.01, 'on the spot it planned');
  w.nav.flush();
  const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw), mid = (s) => ({ x: t.x + fx * s, z: t.z + fz * s });
  const m0 = mid(Math.abs(t.z));                                            // (over the middle of the river)
  check(N.passable(2, m0.x, m0.z) && N.passable(0, m0.x, m0.z), 'now the river can be crossed on it');
  check(Math.abs(N.standHeight(m0.x, m0.z) - (w.hf.heightAt(t.x, t.z) + DECK.top)) < 0.01, `its deck is ${DECK.top.toFixed(2)} above the bank`);
  // Units cross both ways: a Medium Mech, an Assault Mech and Infantry north to south and back, an Insectoid south to north.
  const goers = [['medium', 0], ['titan', 0], ['infantry', 0]].map(([k, team], i) => U.spawn(k, team, 10 + i * 6, 40));
  U.order(goers, 'move', 20, -40);
  w.run(80, () => goers.every(u => u.z < -30));
  check(goers.every(u => u.z < -30), `north to south across it (${goers.map(u => u.z.toFixed(0)).join(', ')})`);
  U.order(goers, 'move', 20, 40);
  w.run(80, () => goers.every(u => u.z > 30));
  check(goers.every(u => u.z > 30), `and back again (${goers.map(u => u.z.toFixed(0)).join(', ')})`);
  const bug = U.spawn('idrone', 1, 25, -40);
  U.order([bug], 'move', 25, 45);
  w.run(60, () => bug.z > 35);
  check(bug.z > 35, `the enemy can use it too (an Insectoid Drone crossed to z ${bug.z.toFixed(0)})`);
  check([...goers, bug].every(u => Number.isFinite(u.x) && Number.isFinite(u.y) && Number.isFinite(u.z)), 'no NaN positions');
  // It can't move any more.
  const at = { x: t.x, z: t.z };
  U.order([t], 'move', 60, 60); U.stop([t]);
  const r2 = U.layBridge([t], 60, 0);
  w.run(5);
  check(t.x === at.x && t.z === at.z && t.lay.state === 'laid' && r2.error === 'none', 'laid, it takes no more orders and stays put');
  // Destroyed: the bridge goes, and a unit on it drops off into the river and gets out.
  const on = U.spawn('medium', 0, m0.x, m0.z + 3);
  w.run(0.5);
  w.damage.hitUnit(t, 1e6);
  w.nav.flush();
  check(!t.alive && !w.buildings.spans.length && !N.passable(2, m0.x, m0.z), 'destroyed, its bridge is gone: the river blocks again');
  w.run(20);
  check(Number.isFinite(on.x) && N.passable(on.t.cls, on.x, on.z), `a mech that was on it gets out (at ${on.x.toFixed(1)}, ${on.z.toFixed(1)})`);
}

// ---------- a laid tank in a loaded game ----------
{
  const w = world(), U = w.units;
  const t = U.spawn('bridger', 0, 30, 30);
  const p = planBridge(w, t, 20, 1);
  U.restoreBridge(t, { x: p.x, z: p.z, yaw: p.yaw, gap: p.gap, tx: 20, tz: 1, state: 'laid' });
  w.nav.flush();
  check(t.lay.state === 'laid' && w.buildings.spans.length === 1 && w.nav.passable(2, p.x + Math.sin(p.yaw) * 7, p.z + Math.cos(p.yaw) * 7), 'restored from a save, its bridge is down at once');
}

// ---------- the enemy crosses it rather than shooting it; destroyed, the plates fall (v117) ----------
{
  const w = world(), U = w.units;
  const t = U.spawn('bridger', 0, 30, 30);
  const p = planBridge(w, t, 20, 1);
  U.restoreBridge(t, { x: p.x, z: p.z, yaw: p.yaw, gap: p.gap, tx: 20, tz: 1, state: 'laid' });
  w.nav.flush();
  check(isBridge(t), 'laid, it counts as a bridge');
  // Enemy mechs on the far bank, a few units from it, with nothing else to shoot: they hold fire on it ...
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), far = (s, side = 0) => ({ x: p.x + fx * s + fz * side, z: p.z + fz * s - fx * side });
  const foes = [['medium', 6], ['titan', -6], ['scout', 0]].map(([k, side]) => { const q = far(DECK.s3 + 10, side); return U.spawn(k, 1, q.x, q.z); });
  w.run(12);
  check(t.alive && t.hp === t.maxHp, `enemy mechs beside it leave it alone (${t.hp}/${t.maxHp})`);
  check(foes.every(f => f.target !== t && f.near !== t), 'it is never picked as a target');
  // ... and use it: attack-move to the other side, across the deck.
  U.order(foes, 'amove', p.x - fx * 30, p.z - fz * 30);
  w.run(70, () => foes.every(f => (f.x - p.x) * fx + (f.z - p.z) * fz < -10));
  check(foes.every(f => (f.x - p.x) * fx + (f.z - p.z) * fz < -10) && t.alive && t.hp === t.maxHp, `they cross on it, and it is still whole (${t.hp}/${t.maxHp})`);
  // A blast aimed at someone else nearby leaves it be; a shell on the tank itself doesn't.
  w.damage.explode(t.x + 1, t.z, 'shell', t.y, { dmg: 500, splash: 8, team: 1 });
  check(t.alive && t.hp === t.maxHp, 'splash from a blast beside it does it no harm');
  w.damage.explode(t.x + 1, t.z, 'shell', t.y, { dmg: 100, splash: 8, team: 1, target: t });
  check(t.hp < t.maxHp, `a shell aimed at it hurts it (${t.hp.toFixed(0)}/${t.maxHp})`);
  // Ordered to attack it, they destroy it.
  const att = U.spawn('titan', 1, far(DECK.s3 + 14).x, far(DECK.s3 + 14).z);
  U.attack([att], t);
  w.run(40, () => !t.alive);
  check(!t.alive, 'an order to attack it destroys it');
  const wr = U.wrecks.find(x => x.type === 'bridger');
  check(wr && Array.isArray(wr.bed) && wr.bed.length > 10, `its wreck keeps the ground under the bridge (${wr?.bed?.length} samples)`);
  const gapMid = bedAt(wr.bed, (DECK.front + DECK.s2) / 2), onHull = bedAt(wr.bed, 0), farEnd = bedAt(wr.bed, DECK.s3);
  check(gapMid < -2 && onHull > gapMid + 1 && farEnd > -1, `the plates over the gap have the river bed ${gapMid.toFixed(1)} below to fall to (hull ${onHull.toFixed(1)}, far bank ${farEnd.toFixed(1)})`);
}

// ---------- no bridge repair any more ----------
{
  const w = world(), C = w.construction;
  check(!C.canRepair({ bridge: {} }), 'bridges are not a repair target');
  check(typeof w.buildings.bridgeTask !== 'function' && typeof w.buildings.mend !== 'function', 'the bridge-mending code is gone');
}
done();
