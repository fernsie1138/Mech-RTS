// v124: the Fighting Position (a square dugout a vehicle backs into, a sandbagged berm along the front) and fresh
// dirt painted over the ground where trenches, foxholes and fighting positions are dug. Pure modules, run in Node.
// Run: node tests/fpos-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface, FEATURE } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Construction, DIG_KINDS } from '../src/world/construction.js';
import { coverAt } from '../src/combat/los.js';
import { TERRAIN, MAP_SIZE, BUILD, COMBAT, FACTION_KEYS, FACTIONS } from '../src/config.js';
import { Match } from '../src/game/match.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world() {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1) };
  w.buildings = new Buildings([], hf);
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.dirt = [];
  w.decals = { dirt: (...a) => w.dirt.push(a), crater() {}, scorch() {}, rubble() {}, forestScorch() {} };
  Object.defineProperty(w, 'construction', { get: () => w.con });
  w.units = new Units(w, w.movers, w.damage, 5);
  w.credits = 1e5;
  w.con = new Construction(w, { pay: (team, c) => (w.credits >= c ? ((w.credits -= c), true) : false) });
  w.run = (secs, until = () => false) => { let t = 0; for (; t < secs && !until(); t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); w.units.step(1 / 60); w.con.step(1 / 60); } return t; };
  return w;
}
const S = BUILD.fpos;

// ---------- planning ----------
{
  const w = world();
  const tap = w.con.plan('fpos', 0, 20, null, null, 0);
  check(tap.length === 1 && tap[0].ok && tap[0].x === 0 && tap[0].z === 20, 'a tap plans one Fighting Position there');
  const drag = w.con.plan('fpos', -10, 0, 10, 0.0001);
  check(drag.length === 1 && Math.abs(drag[0].x) < 1e-6, 'a long drag still plans just one, in the middle of the line (not stretched)');
  const turned = w.con.plan('fpos', 0, -5, 0, 5);
  check(Math.abs(Math.abs(turned[0].rot) - Math.PI / 2) < 1e-6, 'a drag sets which way it lies');
  check(DIG_KINDS.includes('fpos'), 'Infantry with Entrenching Tools can dig one too');
  // Every faction may build one.
  check(FACTION_KEYS.every(f => Match.prototype.allowsBuild.call({ factions: [f, f] }, 0, 'fpos')), `all factions can build it (${FACTION_KEYS.map(f => FACTIONS[f].short).join(', ')})`);
}

// ---------- dug ----------
{
  const w = world(), b = w.units.spawn('builder', 0, 0, 0);
  const plan = w.con.plan('fpos', 0, 20, null, null, 0);
  const r = w.con.order([b], plan);
  check(r.jobs.length === 1 && w.credits === 1e5 - S.cost, `ordered for ⚡${S.cost}`);
  const t = w.run(200, () => r.jobs[0].done);
  check(r.jobs[0].done, `the Engineer digs it (${t.toFixed(0)} s, work ${S.work} s)`);
  const { ex, ez, lx, lz } = w.con.fposFrame(r.jobs[0]);
  const at = (a, f) => [lx * a + ex * f, 20 + lz * a + ez * f];
  const h = (a, f) => w.hf.heightAt(...at(a, f));
  check(Math.abs(h(0, 0) + S.depth) < 0.05 && Math.abs(h(1.5, 2) + S.depth) < 0.1 && Math.abs(h(-1.5, -2) + S.depth) < 0.15, `a flat floor ${(-h(0, 0)).toFixed(2)} deep`);
  check(h(0, S.hd + S.bermW / 2) > S.berm * 0.8, `an earth berm ${h(0, S.hd + S.bermW / 2).toFixed(2)} high along the front (toward the enemy: z ${Math.sign(ez)})`);
  check(Math.abs(h(0, -S.hd - 0.5)) < 0.05 && Math.abs(h(S.hw + 0.5, 0)) < 0.05, 'the ground round its back and sides is left alone');
  // The floor: v141 75% of the first size (which was just bigger than a Land Fortress, 6.5 x 7.7).
  let floorW = 0, floorD = 0;
  for (let a = 0; a < S.hw; a += 0.25) if (h(a, 0) < -S.depth + 0.15) floorW = 2 * a;
  for (let f = -S.hd; f < S.hd; f += 0.25) if (h(0, f) < -S.depth + 0.15) floorD = Math.max(floorD, f);
  let back = 0; for (let f = 0; f > -S.hd; f -= 0.25) if (h(0, f) < -S.depth + 0.15) back = f;
  floorD -= back;
  check(floorW >= 4.3 && floorD >= 5.5, `its floor ${floorW.toFixed(1)} x ${floorD.toFixed(1)} (75% size, v141)`);
  const front = w.con.bags.filter(q => ((q.x - 0) * ex + (q.z - 20) * ez) > S.hd);
  check(w.con.bags.length > 20 && front.length === w.con.bags.length && w.con.bags.some(q => q.k === 1), `two rows of sandbags on the front berm (${w.con.bags.length})`);
  const k = w.hf.index(Math.round(w.hf.gx(0)), Math.round(w.hf.gz(20)));
  check(!!(w.surface.features[k] & FEATURE.TRENCH) && Math.abs(coverAt(w, 0, 20) - COMBAT.trenchCover) < 1e-9 && Math.abs(coverAt(w, 2, 18) - COMBAT.trenchCover) < 1e-9, `anything in it gets a trench's cover (${coverAt(w, 0, 20)})`);
  check(w.dirt.length >= 4 && w.dirt.every(d => d.every(Number.isFinite)), `fresh dirt painted over it as it was dug (${w.dirt.length} stamps)`);
  // A Land Fortress drives in from behind and stops on the floor; and back out.
  w.nav.flush();
  const f = w.units.spawn('gfortress', 0, ...[at(0, -S.hd - 12)[0], at(0, -S.hd - 12)[1]]);
  w.units.order([f], 'move', at(0, 0)[0], at(0, 0)[1]);
  w.run(40, () => Math.hypot(f.x - at(0, 0)[0], f.z - at(0, 0)[1]) < 1.5 && f.mover.state === 'idle');
  check(Math.hypot(f.x - at(0, 0)[0], f.z - at(0, 0)[1]) < 2 && f.y < -S.depth + 0.3, `a Land Fortress drives in (at ${f.x.toFixed(1)}, ${f.z.toFixed(1)}, y ${f.y.toFixed(2)}) and is in cover (${coverAt(w, f.x, f.z)})`);
  const out = at(0, -S.hd - 10);
  w.units.order([f], 'move', out[0], out[1]);
  w.run(40, () => Math.hypot(f.x - out[0], f.z - out[1]) < 1.5);
  check(Math.hypot(f.x - out[0], f.z - out[1]) < 2, 'and back out up the ramp');
}

// ---------- fresh dirt for trenches and foxholes too ----------
{
  const w = world(), b = w.units.spawn('builder', 0, 0, 10);
  const r = w.con.order([b], [...w.con.plan('trench', -10, 0, 10, 0), ...w.con.plan('foxhole', 0, 15)]);
  w.run(200, () => r.jobs.every(j => j.done));
  check(r.jobs.every(j => j.done), 'a trench and a foxhole dug');
  const tr = w.dirt.filter(d => !d[5]), fx = w.dirt.filter(d => d[5]);
  const along = tr.reduce((s, d) => s + d[2], 0);
  check(tr.length >= 6 && along >= 20, `the trench is painted with fresh dirt along its length (${tr.length} stamps, ${along.toFixed(1)} long in all)`);
  check(fx.length >= 2 && fx.every(d => Math.hypot(d[0], d[1] - 15) < 1e-6), `and the foxhole (${fx.length} round stamps)`);
}
done();
