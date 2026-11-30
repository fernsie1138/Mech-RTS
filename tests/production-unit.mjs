// Production buildings and the new wall (v39). Checks: only Builders come from the HQ; a Builder puts up a Mech Lab
// (200) or Barracks (200) only within 100 of its HQ, and not where the HQ's units come out; it rises as it is built
// and makes units only once finished: mechs from the Mech Lab, Infantry from the Barracks; two Labs work in parallel;
// a destroyed Lab refunds its queue; the Light Mech sees 50. Walls are five segments of David's model with three
// damage stages; a nearly destroyed segment is half height (seen over) but still in the way.
// Run: node tests/production-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings, wallStage, WALLSEG } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Match } from '../src/game/match.js';
import { Construction } from '../src/world/construction.js';
import { TERRAIN, MAP_SIZE, UNIT_TYPES, BUILD, ECONOMY } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world() {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings([], hf) };
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 5);
  w.match = new Match(w.units, { playerHQ: { x: 0, z: 100 }, enemyHQ: { x: 0, z: -100 }, capturePoints: [] });
  const T = w.match.teams;
  w.construction = new Construction(w, { pay: (team, cost) => { if (T[team].credits < cost) return false; T[team].credits -= cost; return true; } });
  w.nav.flush();
  w.run = (secs, until = () => false) => {
    let t = 0;
    for (; t < secs && !until(); t += 1 / 60) { w.nav.update(); w.damage.update(1 / 60); w.movers.step(1 / 60); w.units.step(1 / 60); w.construction.step(1 / 60); w.match.step(1 / 60); }
    return t;
  };
  return w;
}

check(UNIT_TYPES.scout.sight === 50, `the Light Mech sees ${UNIT_TYPES.scout.sight}`);
check(BUILD.mechlab.cost === 200 && BUILD.barracks.cost === 200 && BUILD.nearHQ === 100, 'a Mech Lab and Barracks cost 200 each and go within 100 of the HQ');

// ---------- where they can go ----------
{
  const w = world(), C = w.construction, hq = w.match.teams[0].hq;
  // The player's HQ at (0, 100) faces the middle of the map (-z): its units come out at about (0, 89).
  const at = (x, z) => C.plan('mechlab', x, z, null, null, 0, 0)[0];
  check(at(15, 100).ok && at(-14, 104).ok && at(40, 30).ok, 'beside the HQ or well away from it, within 100: allowed');
  check(at(0, -5).why === 'far' && at(-60, 10).why === 'far', `farther than 100 from it: refused ("far")`);
  check(!at(0, 86).ok, "where the HQ's units come out: refused");
  check(!at(3, 100).ok, 'on top of the HQ: refused');
  check(C.plan('barracks', 14, -100, null, null, 0, 0)[0].why === 'far' && C.plan('barracks', 14, -100, null, null, 0, 1)[0].ok, "only near your own HQ (the enemy's is not yours to build by)");
  void hq;
}

// ---------- a Builder puts up a Mech Lab, which then makes mechs ----------
{
  const w = world(), m = w.match, T = m.teams[0], C = w.construction;
  T.credits = 1000;
  const b = w.units.spawn('builder', 0, 10, 86);
  check(m.enqueue(0, 'scout') === 'nolab' && m.enqueue(0, 'infantry') === 'nobarracks' && m.enqueue(0, 'builder') === true, 'at first only Builders can be queued (at the HQ)');
  m.dequeue(0, 'builder');
  const c0 = T.credits;
  const r = C.order([b], C.plan('mechlab', 15, 100, null, null, 0, 0));
  check(r.jobs.length === 1 && Math.abs(c0 - T.credits - 200) < 1e-6, `ordering it costs 200 (${c0} -> ${T.credits})`);
  w.run(12);
  const lab = r.jobs[0].structure;
  check(!!lab && lab.built > 0 && lab.built < 1 && m.enqueue(0, 'scout') === 'nolab', `it rises as the Builder works (${lab ? Math.round(lab.built * 100) : 0}%), and makes nothing yet`);
  w.run(40, () => lab.built >= 1);
  check(lab.built >= 1 && r.jobs[0].done, `finished after about ${BUILD.mechlab.work} s of work`);
  T.credits = 2000;
  check(m.enqueue(0, 'scout') === true && m.enqueue(0, 'titan') === true && m.enqueue(0, 'artillery') === true, 'now mechs and Artillery can be queued');
  for (const k of ['titan', 'artillery']) m.dequeue(0, k);
  check(m.enqueue(0, 'infantry') === 'nobarracks', 'Infantry still need Barracks');
  w.run(UNIT_TYPES.scout.build + 0.3);
  const s = w.units.list.find(u => u.type === 'scout');
  check(!!s && Math.hypot(s.x - lab.x, s.z - lab.z) < lab.radius + 8, 'the Light Mech comes out of the Mech Lab');
  // A second Lab: a new order goes to the one with the shorter queue, and both work at once.
  const lab2 = w.units.addStructure('mechlab', 0, -15, 104);
  w.nav.flush();
  for (const h of m.producers) h.queue.length = 0;
  m.enqueue(0, 'medium'); m.enqueue(0, 'medium');
  check(lab.queue.length === 1 && lab2.queue.length === 1, 'with two Mech Labs, orders are shared between them');
  const n0 = w.units.list.filter(u => u.type === 'medium').length;
  w.run(UNIT_TYPES.medium.build + 0.3);
  check(w.units.list.filter(u => u.type === 'medium').length - n0 === 2, 'and both make their mech at the same time');
  // Destroyed with a queue: refunded.
  m.enqueue(0, 'titan'); m.enqueue(0, 'titan');
  const before = T.credits, queued = [...lab.queue, ...lab2.queue];
  w.units.kill(lab); w.units.kill(lab2);
  w.run(0.1);
  const back = queued.reduce((a, k) => a + UNIT_TYPES[k].cost, 0);
  check(!lab.alive && !lab2.alive && Math.abs(T.credits - Math.min(ECONOMY.maxCredits, before + back) ) < 2, `destroyed, the Mech Labs refund their queues (+${back})`);
  check(m.enqueue(0, 'scout') === 'nolab', 'and mechs can no longer be queued');
  check(w.units.wrecks.some(x => x.type === 'mechlab'), 'a burnt-out Mech Lab is left');
}

// ---------- Barracks train Infantry ----------
{
  const w = world(), m = w.match, T = m.teams[0], C = w.construction;
  T.credits = 1000;
  const b = w.units.spawn('builder', 0, -10, 86);
  const r = C.order([b], C.plan('barracks', -14, 100, null, null, 0, 0));
  w.run(60, () => r.jobs[0].done);
  const bar = r.jobs[0].structure;
  check(bar && bar.built >= 1, `a Builder puts up Barracks (${bar ? 'done' : 'none'})`);
  check(m.enqueue(0, 'infantry') === true && m.enqueue(0, 'scout') === 'nolab', 'they train Infantry (mechs still need a Mech Lab)');
  w.run(UNIT_TYPES.infantry.build + 0.3);
  const inf = w.units.list.find(u => u.type === 'infantry');
  check(!!inf && Math.hypot(inf.x - bar.x, inf.z - bar.z) < bar.radius + 8, 'an Infantry squad comes out of the Barracks');
}

// ---------- the wall ----------
{
  const w = world(), B = w.buildings;
  const wall = B._add({ type: 'wall', x: 0, z: 0, rot: 0 });
  const segs = B.piecesOf(wall);
  check(segs.length === 5 && segs.every(p => p.kind === 'wallseg'), `a wall is five segments of the wall model (${segs.length})`);
  const p = segs[2], top0 = B.topAt(p.px, p.pz);
  check(wallStage(p) === 0 && Math.abs(top0 - WALLSEG.height) < 0.05, `intact: stage 1 of 3, ${top0.toFixed(2)} high`);
  p.hp = p.maxHp * 0.5;
  check(wallStage(p) === 1 && Math.abs(B.topAt(p.px, p.pz) - top0) < 0.01, 'below 2/3 strength: damaged (stage 2), still full height');
  p.hp = p.maxHp * 0.2;
  const low = B.topAt(p.px, p.pz);
  check(wallStage(p) === 2 && low < top0 * 0.6, `below 1/3: nearly destroyed (stage 3), only ${low.toFixed(2)} high: it can be seen over`);
  check(B.blockedAt(p.px, p.pz), 'but it is still in the way');
}
done();
