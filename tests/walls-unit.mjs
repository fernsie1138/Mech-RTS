// Walls (v122): a wall line stops right against buildings, cliffs and the map's edge; a tower at each end; a new
// wall started near an end tower joins it (no second tower). Pure modules, run in Node.
// Run: node tests/walls-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings, blueprint, WALL_TOWER } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Construction } from '../src/world/construction.js';
import { TERRAIN, MAP_SIZE, BUILD } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world({ fn = () => 0, defs = [] } = {}) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(fn);
  const surface = new Surface(hf);
  surface.findCliffs();
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1) };
  w.buildings = new Buildings(defs, hf);
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  Object.defineProperty(w, 'construction', { get: () => w.con });
  w.units = new Units(w, w.movers, w.damage, 5);
  w.credits = 1e6;
  w.con = new Construction(w, { pay: (team, c) => (w.credits >= c ? ((w.credits -= c), true) : false) });
  w.run = (secs, until = () => false) => { let t = 0; for (; t < secs && !until(); t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); w.units.step(1 / 60); w.con.step(1 / 60); } return t; };
  w.build = (plan, at = [0, 0, 20]) => {
    const b = w.units.spawn('builder', 0, at[0], at[2]);
    const r = w.con.order([b], plan);
    w.run(400, () => r.jobs.every(j => j.done));
    return r;
  };
  return w;
}
const ends = p => [[p.ax, p.az], [p.bx, p.bz]];
const towers = w => w.buildings.pieces.filter(p => p.kind === 'tower' && p.alive);

// ---------- the blueprint ----------
{
  const old = blueprint({ type: 'wall', x: 0, z: 0, rot: 0 });
  check(old.pieces.length === 5 && old.pieces.every(p => p.kind === 'wallseg'), 'an old wall (no len) keeps its five segments and no towers, so saved games line up');
  const nw = blueprint({ type: 'wall', x: 0, z: 0, rot: 0, len: 7, ta: true, tb: false });
  const segs = nw.pieces.filter(p => p.kind === 'wallseg'), tw = nw.pieces.filter(p => p.kind === 'tower');
  check(Math.abs(segs.reduce((s, p) => s + p.sx, 0) - 7) < 1e-6 && tw.length === 1 && tw[0].x === -3.5 && tw[0].sy > segs[0].sy,
    `a 7-long wall: ${segs.length} segments 7 long in all, one tower (at the start only), taller than the wall`);
}

// ---------- right up against a building ----------
{
  const w = world({ defs: [{ type: 'factory', x: 0, z: 0, rot: 0 }] });
  const fp = w.buildings.list[0].footprint;
  const plan = w.con.plan('wall', -40, 0, 40, 0);
  const inner = plan.filter(p => p.ok).flatMap(ends).map(([x]) => Math.abs(x)).filter(x => x < 30);
  const gap = Math.min(...inner) - fp.hw;
  check(plan.every(p => p.ok) && plan.length >= 2 && gap >= 0 && gap < 1.4,
    `a line through a building stops right against it on both sides (${plan.length} pieces, ${gap.toFixed(2)} from its wall; footprint half-width ${fp.hw})`);
  check(plan.every(p => p.len <= BUILD.wall.len * 1.25 + 1e-6 && p.len >= BUILD.wall.min - 1e-6), `pieces between ${BUILD.wall.min} and ${BUILD.wall.len * 1.25} long (${plan.map(p => p.len.toFixed(1)).join(', ')})`);
  const near = plan.filter(p => Math.min(Math.abs(p.ax), Math.abs(p.bx)) < 30);
  const before = w.credits;
  const r = w.build(near, [0, 0, 25]);
  check(r.jobs.every(j => j.done), 'the Builder builds the two pieces beside it');
  check(Math.abs(before - w.credits - near.reduce((s, p) => s + Math.round(BUILD.wall.cost * (p.len / BUILD.wall.len)), 0)) < 1e-6, `priced by length (${before - w.credits} for ${near.map(p => p.len.toFixed(1)).join(' + ')})`);
  // Two lines of three pieces each, end to end: one tower at every end and every join.
  check(towers(w).length === 8, `a tower at each end and one at each join (${towers(w).length} for two lines of three)`);
}

// ---------- right up against a cliff ----------
{
  const fn = (x, z) => (x > 20 ? 12 : 0);      // a sheer step 12 high at x = 20
  const w = world({ fn });
  let cl = 0; for (let k = 0; k < w.surface.cliff.length; k++) cl += w.surface.cliff[k];
  const plan = w.con.plan('wall', 0, 0, 40, 0);
  const end = Math.max(...plan.filter(p => p.ok && p.ax < 19).map(p => Math.max(p.ax, p.bx)));
  check(cl > 0 && plan[0].ok && end > 18 && end < 20.5 && plan.every(p => p.bx < 20 || p.ax > 20), `a line run into a cliff face stops right at its foot (ends at x ${end.toFixed(2)}; the cliff at 20)`);
  const r = w.build(plan.filter(p => p.ok && p.bx < 21), [0, 0, 6]);
  check(r.jobs.every(j => j.done) && Math.abs(w.hf.heightAt(25, 0) - 12) < 0.01 && Math.abs(w.hf.heightAt(20.5, 0) - 12) < 0.6, `built, and the cliff isn't levelled (${w.hf.heightAt(20.5, 0).toFixed(2)} at its edge)`);
}

// ---------- right up to the map's edge ----------
{
  const w = world(), H = MAP_SIZE / 2;
  const plan = w.con.plan('wall', H - 25, 0, H + 10, 0);
  const end = Math.max(...plan.map(p => Math.max(p.ax, p.bx)));
  check(plan.every(p => p.ok) && H - end <= WALL_TOWER.d / 2 + 0.3, `a line drawn off the map stops at its edge (${(H - end).toFixed(2)} short, the tower's half-width ${WALL_TOWER.d / 2})`);
}

// ---------- joining: the next wall starts on the end tower ----------
{
  const w = world();
  w.build(w.con.plan('wall', -10, 0, 0, 0), [-5, 0, 6]);
  check(towers(w).length === 2, 'a wall gets a tower at each end');
  // Started 2 off the end tower, at a right angle.
  const plan = w.con.plan('wall', 1, 1.2, 0, 10);
  check(plan.length === 1 && plan[0].ok && Math.hypot(plan[0].ax, plan[0].az) < 1e-6, `a new line started near the end tower snaps onto it (starts at ${plan[0].ax.toFixed(2)}, ${plan[0].az.toFixed(2)})`);
  w.build(plan, [4, 0, 5]);
  check(towers(w).length === 3, `joined: the corner keeps its one tower, the new wall's far end gets one (${towers(w).length} towers)`);
  // And a line drawn back along the first wall from its far end can be joined at both ends.
  const p2 = w.con.plan('wall', -10.5, 1, 1, 9.5);
  check(p2.length >= 1 && p2[0].ok && Math.hypot(p2[0].ax + 10, p2[0].az) < 1e-6 && Math.hypot(p2.at(-1).bx - 0, p2.at(-1).bz - 10) < 1e-6, 'a line between two end towers snaps to both');
  // Snapping onto a wall still being built.
  const w2 = world(), b = w2.units.spawn('builder', 0, 50, 50);
  w2.con.order([b], w2.con.plan('wall', -10, 0, 0, 0));
  const p3 = w2.con.plan('wall', 0.5, 1, 0.5, 10);
  check(p3[0].ok && Math.hypot(p3[0].ax, p3[0].az) < 1e-6, 'and onto the end of a wall still to be built');
  // A saved game keeps the defs and each piece's hp by index: rebuilt from the defs, the pieces line up.
  const again = new Buildings(w.buildings.list.map(b => b.def), w.hf);
  check(again.pieces.length === w.buildings.pieces.length && again.pieces.every((p, k) => p.kind === w.buildings.pieces[k].kind && Math.hypot(p.px - w.buildings.pieces[k].px, p.pz - w.buildings.pieces[k].pz) < 1e-6),
    `rebuilt from their saved defs, the walls' pieces and towers line up (${again.pieces.length} pieces)`);
  // The towers block movement.
  w.nav.flush();
  check(!w.nav.passable(0, 0, 0) && !w.nav.passable(0, 0, 10), 'the towers block movement');
}

// ---------- nothing free: refused ----------
{
  const w = world({ defs: [{ type: 'factory', x: 0, z: 0, rot: 0 }] });
  const p = w.con.plan('wall', -2, 0, 2, 0);
  check(p.length === 1 && !p[0].ok, 'a line wholly inside a building is refused');
}

// ---------- a single tap still plans a 10 piece ----------
{
  const w = world(), p = w.con.plan('wall', 5, 5, null, null, 0);
  check(p.length === 1 && p[0].ok && Math.abs(p[0].len - 10) < 1e-6, 'a tap still plans one 10-long wall');
}
done();
