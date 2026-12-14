// The Forward Operating Base (v75): an Engineer builds it anywhere for 1000 power (no Battle Value since v111; one a
// side at a time); once finished it is a resupply point for Infantry (they go to the nearer of it and the HQ) and its
// octagon takes a turret free of Battle Value, as the HQ's pads. An Engineer can demolish it (its pad turret goes too)
// and build it again elsewhere (v111). Run: node tests/fob-unit.mjs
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
import { TERRAIN, MAP_SIZE, BUILD, FOB_TYPE, INFANTRY } from '../src/config.js';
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
  w.construction = new Construction(w, { pay: (team, cost) => { if (T[team].credits < cost) return false; T[team].credits -= cost; return true; }, refund: (team, a) => { T[team].credits += a; } });
  w.nav.flush();
  w.run = (secs, until = () => false) => {
    let t = 0;
    for (; t < secs && !until(); t += 1 / 60) { w.nav.update(); w.damage.update(1 / 60); w.movers.step(1 / 60); w.units.step(1 / 60); w.construction.step(1 / 60); w.match.step(1 / 60); }
    return t;
  };
  return w;
}


check(BUILD.fob.cost === 1000 && !FOB_TYPE.bv && FOB_TYPE.supply && FOB_TYPE.one, 'a FOB costs 1000 power, no Battle Value, one a side, and is a resupply point');

// ---------- anywhere on the map, built by an Engineer ----------
{
  const w = world(), C = w.construction, T = w.match.teams[0];
  const at = (kind, x, z) => C.plan(kind, x, z, null, null, 0, 0)[0];
  check(at('fob', 0, -30).ok && at('fob', 90, 0).ok && at('mechlab', 0, -30).why === 'far', 'a FOB can go far from the HQ (130 away), where a Mech Lab cannot');
  check(!at('fob', 3, 100).ok, 'but not on top of the HQ');
  T.credits = 1500;
  const b = w.units.spawn('builder', 0, 10, 86);
  const r = C.order([b], C.plan('fob', 20, 40, null, null, 0, 0));
  check(r.jobs.length === 1 && Math.abs(T.credits - 500) < 1e-6, `ordering it costs 1000 (${T.credits} left of 1500)`);
  const fob = () => w.units.structures.find(h => h.type === 'fob');
  // No pad to build a turret on until it is finished.
  w.run(40, () => fob() && fob().built > 0.3);
  check(fob() && fob().built < 1 && !C.turretPads(0).some(p => p.on === fob()), `while it is going up (${((fob()?.built || 0) * 100).toFixed(0)}%) its pad takes no turret`);
  T.credits = 1500;
  const r2 = C.order([b], C.plan('fob', -40, 20, null, null, 0, 0));
  check(!r2.jobs.length && r2.refused === 'onefob' && T.credits === 1500, `a second FOB is refused while the first is going up (${r2.refused}), nothing paid`);
  const bvHalf = w.match.bvUsed(0);
  w.run(120, () => fob().built >= 1);
  check(fob().built >= 1, 'the Engineer finishes it');
  check(w.match.bvUsed(0) === bvHalf && bvHalf === 3, `it costs no Battle Value (the side's total, its Engineer: ${w.match.bvUsed(0)})`);
  check(C.order([b], C.plan('fob', -40, 20, null, null, 0, 0)).refused === 'onefob', 'nor while it stands');

  // ---------- a free turret on its octagon ----------
  const pad = C.turretPads(0).find(p => p.on === fob());
  check(pad && Math.hypot(pad.x - (fob().x + FOB_TYPE.turretPads[0][0] * Math.cos(fob().yaw) + FOB_TYPE.turretPads[0][1] * Math.sin(fob().yaw)), pad.z - (fob().z - FOB_TYPE.turretPads[0][0] * Math.sin(fob().yaw) + FOB_TYPE.turretPads[0][1] * Math.cos(fob().yaw))) < 1e-6, 'once finished its octagon is a turret pad');
  const tp = C.plan('turret', pad.x + 0.8, pad.z - 0.6, null, null, 0, 0)[0];
  check(tp.pad && tp.ok && tp.x === pad.x && tp.lift === FOB_TYPE.padTop, 'a turret ordered near it snaps onto the octagon, raised to its top');
  T.credits = 1000;
  const bv0 = w.match.bvUsed(0);
  C.order([b], [tp]);
  w.run(60, () => w.units.structures.some(h => h.type === 'turret' && h.built >= 1));
  const tur = w.units.structures.find(h => h.type === 'turret');
  check(tur && tur.built >= 1 && tur.free && Math.abs(tur.lift - FOB_TYPE.padTop) < 1e-6, 'the turret is built on the pad, free');
  check(w.match.bvUsed(0) === bv0, `and costs no Battle Value (${bv0} -> ${w.match.bvUsed(0)})`);
  check(!C.plan('turret', pad.x, pad.z, null, null, 0, 0)[0].ok, 'only one turret per pad');

  // ---------- resupply at the FOB or the HQ, whichever is nearer ----------
  const hq = w.units.structures.find(h => h.isHQ && h.team === 0);
  const near = w.units.spawn('infantry', 0, fob().x - 14, fob().z - 2), far = w.units.spawn('infantry', 0, hq.x + 12, hq.z - 16);
  check(w.units.nearestSupply(near) === fob() && w.units.nearestSupply(far) === hq, 'the nearest supply point: the FOB for a squad near it, the HQ for one near the HQ');
  for (const u of [near, far]) u.hp = u.maxHp * 0.4;
  check(w.units.resupply([near, far]) === 2, 'both are sent to resupply');
  w.run(30);
  check(Math.hypot(near.x - fob().x, near.z - fob().z) < 16 && Math.hypot(far.x - hq.x, far.z - hq.z) < 16, `each goes to its nearest one (FOB ${Math.hypot(near.x - fob().x, near.z - fob().z).toFixed(1)}, HQ ${Math.hypot(far.x - hq.x, far.z - hq.z).toFixed(1)} away)`);
  w.run(INFANTRY.resupplyTime * 6);
  check(near.hp === near.maxHp && far.hp === far.maxHp, `and both get their soldiers back (${near.hp.toFixed(0)}/${near.maxHp}, ${far.hp.toFixed(0)}/${far.maxHp})`);

  // ---------- demolished (v111): its turret goes with it; then a FOB can go up elsewhere ----------
  {
    const f = fob(), cr = T.credits = 0;
    check(C.canDemolish(f, 0) && !C.canDemolish(f, 1), 'its own side can demolish its FOB, the enemy cannot');
    check(C.demolish([b], f), 'an Engineer is sent to take it down');
    const t = w.run(80, () => !f.alive);
    check(!f.alive && !w.units.structures.includes(f), `it is taken down (${t.toFixed(0)} s)`);
    check(!tur.alive && !w.units.structures.includes(tur), 'its pad turret goes with it');
    const back = T.credits - t * 4;                  // (less the base income meanwhile)
    check(Math.abs(back - BUILD.fob.cost * BUILD.refund) < 30, `half its cost comes back (${back.toFixed(0)} besides income)`);
    check(!w.units.supplyPoints(0).some(h => h.type === 'fob'), 'no FOB to resupply at any more');
    T.credits = 1000;
    const r3 = C.order([b], C.plan('fob', -40, 20, null, null, 0, 0));
    check(r3.jobs.length === 1, 'a new FOB can be ordered elsewhere');
    w.run(150, () => fob()?.built >= 1);
    check(fob()?.built >= 1 && Math.hypot(fob().x + 40, fob().z - 20) < 1, 'and is built there');
  }

  // An unfinished FOB is no supply point; a destroyed one neither.
  check(w.units.supplyPoints(1).every(h => h.isHQ), "the enemy has only its HQ (our FOB is not theirs)");
  w.damage.hitUnit(fob(), 1e6);
  w.run(1);
  check(!w.units.supplyPoints(0).some(h => h.type === 'fob') && w.units.nearestSupply(near) === hq, 'a destroyed FOB supplies no one: back to the HQ');
}

// ---------- nobody gets stuck on a FOB (v76) ----------
// Squads standing on the site when it goes up walk off it; squads sent onto it (its hut, crates, tanks) and
// then away get out; from every side.
{
  let bad = [], n = 0;
  for (let k = 0; k < 18; k++) {
    const w = world(), fx = 20, fz = 0, yaw = k * 0.37, c = Math.cos(yaw), s = Math.sin(yaw);
    const b = FOB_TYPE.blockers[k % FOB_TYPE.blockers.length], u = w.units.spawn('infantry', 0, fx + b[0] * c + b[1] * s + (k % 3 - 1) * 0.6, fz - b[0] * s + b[1] * c);
    w.run(0.5);
    w.units.addStructure('fob', 0, fx, fz, 1, yaw); w.nav.flush();
    w.units.order([u], 'move', fx - 30, fz + 10); n++;
    if (w.run(40, () => Math.hypot(u.x - (fx - 30), u.z - (fz + 10)) < 3) >= 40) bad.push(`on the site ${k}: at ${u.x.toFixed(1)}, ${u.z.toFixed(1)}`);
  }
  for (let k = 0; k < 18; k++) {
    const w = world(), fx = 20, fz = 0, yaw = k * 0.5, a = k * 1.3;
    const f = w.units.addStructure('fob', 0, fx, fz, 1, yaw); w.nav.flush();
    const u = w.units.spawn('infantry', 0, fx + Math.cos(a) * 25, fz + Math.sin(a) * 25), o = f.blockers[k % f.blockers.length];
    w.units.order([u], 'move', o.x, o.z); w.run(30);
    const gx = fx + Math.cos(a + 3) * 25, gz = fz + Math.sin(a + 3) * 25;
    w.units.order([u], 'move', gx, gz); n++;
    if (w.run(40, () => Math.hypot(u.x - gx, u.z - gz) < 3) >= 40) bad.push(`sent onto it ${k}: at ${u.x.toFixed(1)}, ${u.z.toFixed(1)}`);
  }
  check(!bad.length, `Infantry never get stuck on a FOB (${n - bad.length}/${n} got where they were sent${bad.length ? ': ' + bad.join('; ') : ''})`);
}
// ---------- units standing on the site when it goes up all get away (v114) ----------
// (The FOB's crates and building wall in little pockets of open ground; units put there as it went up, or Medium
// and big mechs on their own one-cell patches, could never path out, and blocked the courtyard for the rest.)
{
  const types = ['infantry', 'scout', 'medium', 'assault', 'titan', 'artillery', 'builder', 'minf'];
  const bad = [], pockets = [];
  let total = 0;
  for (let trial = 0; trial < 4; trial++) {
    const w = world(), C = w.construction; w.match.teams[0].credits = 5000;
    const fx = 10, fz = 40, rot = trial * 1.6 + 0.3;
    const b = w.units.spawn('builder', 0, fx + 8, fz + 8), us = [];
    for (let k = 0; k < 24; k++) { const a = k * 2.4 + trial, r = 2 + (k % 6) * 2.5; us.push(w.units.spawn(types[k % types.length], 0, fx + Math.sin(a) * r, fz + Math.cos(a) * r)); }
    C.order([b], C.plan('fob', fx, fz, null, null, rot, rot));
    const fob = () => w.units.structures.find(h => h.type === 'fob');
    w.run(120, () => fob()?.built >= 1);
    // No walled-in patch of open ground is left round it, for any size of unit.
    const N = w.nav, n = N.n;
    for (let cls = 0; cls < N.cost.length; cls++) {
      const seen = new Uint8Array(n * n), q = [N.idx(fx + 40, fz + 40)]; seen[q[0]] = 1;
      while (q.length) { const k = q.pop(), i = k % n, j = (k - i) / n; for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const kk = (j + c) * n + i + a; if (seen[kk] || N.cost[cls][kk] === Infinity || Math.abs(N.cx(i + a) - fx) > 45 || Math.abs(N.cz(j + c) - fz) > 45) continue; seen[kk] = 1; q.push(kk); } }
      for (let z = fz - 20; z <= fz + 20; z++) for (let x = fx - 20; x <= fx + 20; x++) { const k = N.idx(x, z); if (N.cost[cls][k] < Infinity && !seen[k]) pockets.push(`class ${cls} at ${x - fx}, ${z - fz}`); }
    }
    const tgt = [{ x: fx - 60, z: fz }, { x: fx + 60, z: fz }, { x: fx, z: fz - 60 }];
    [...us, b].forEach((u, i) => { u.goTo = tgt[i % 3]; w.units.order([u], 'move', u.goTo.x, u.goTo.z); });
    w.run(60);
    for (const u of [...us, b]) { total++; if (Math.hypot(u.x - u.goTo.x, u.z - u.goTo.z) > 12) bad.push(`${u.type} at ${(u.x - fx).toFixed(1)}, ${(u.z - fz).toFixed(1)}`); }
  }
  check(!pockets.length, `no walled-in pockets of open ground round a finished FOB${pockets.length ? ': ' + pockets.slice(0, 6).join('; ') : ''}`);
  check(!bad.length, `units standing on the site as it went up all get away from it (${total - bad.length}/${total}${bad.length ? ': ' + bad.join('; ') : ''})`);
}
done();
