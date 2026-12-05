// Engineers repair bridges (v60): ordered to repair a bridge, they mend its damaged pieces and rebuild the fallen
// ones from the banks outward (pillars, then deck, then rails), so a bridge that was cut can be crossed again.
// Pure modules, run in Node. Run: node tests/bridgerepair-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface, FEATURE } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { PathFinder } from '../src/nav/pathfinding.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Construction } from '../src/world/construction.js';
import { TERRAIN, MAP_SIZE } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
const M = 1;
// A river along z at x in [-6, 6], 3 deep, with no ford: the bridge at z = 0 is the only way across.
function world() {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate((x) => (Math.abs(x) <= 6 ? -3 : 0));
  const surface = new Surface(hf);
  for (let j = 0; j < hf.verts; j++) for (let i = 0; i < hf.verts; i++) if (Math.abs(hf.wx(i)) <= 6) surface.features[j * hf.verts + i] |= FEATURE.WATER;
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1) };
  w.buildings = new Buildings([{ type: 'bridge', x: 0, z: 0, rot: 0, len: 20, drop: 4, y: 0.3 }], hf);
  w.nav = new NavGrid(w);
  w.pf = new PathFinder(w.nav);
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 5);
  w.con = new Construction(w);
  w.nav.flush();
  w.run = (secs, until = () => false) => { let t = 0; for (; t < secs && !until(); t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); w.units.step(1 / 60); w.con.step(1 / 60); } return t; };
  return w;
}
const across = w => { const p = w.pf.find(M, -20, 0, 20, 0); return p.reached; };

// ---------- a cut bridge rebuilt ----------
{
  const w = world(), B = w.buildings, b = B.list[0];
  check(across(w), 'a bridge over a river with no ford: the way across');
  // Cannon fire on the middle: the pillars and the middle of the deck fall.
  for (let k = 0; k < 12; k++) w.damage.explode(0, 0, 'shell', 0);
  for (let k = 0; k < 4; k++) w.damage.explode(-5, 0, 'shell', -1);
  w.nav.markDirty(0, 0, 14); w.nav.flush();
  const down = B.piecesOf(b).filter(p => !p.alive);
  check(b.state === 'broken' && !across(w), `shelled, the bridge is broken (${down.length} pieces down: ${[...new Set(down.map(p => p.role))]}) and can't be crossed`);
  check(w.con.canRepair({ bridge: b }), 'it can be repaired');

  // Two Engineers on the west bank, ordered to repair it.
  const e1 = w.units.spawn('builder', 0, -22, -4), e2 = w.units.spawn('builder', 0, -22, 4);
  check(w.con.repair([e1, e2], { bridge: b }), 'two Engineers ordered to repair it');
  const task = B.bridgeTask(b, e1);
  check(task && Math.abs(B._local(b, task.stand.x, task.stand.z).lx) > 0, `they start from a bank or the deck still standing (stand at x ${task.stand.x.toFixed(1)})`);
  // Watch it come back: pieces return one by one, never one that couldn't stand (a deck without its pillars).
  let order = [], bad = 0, alive0 = B.piecesOf(b).map(p => p.alive);
  const t = w.run(400, () => {
    B.piecesOf(b).forEach((p, k) => {
      if (p.alive && !alive0[k]) {
        alive0[k] = true; order.push(p.role);
        if (p.supports.length && p.supports.filter(i => B.pieces[i].alive).length / p.supports.length < p.need) bad++;
      }
    });
    return !B.needsRepair(b);
  });
  check(!B.needsRepair(b) && b.state === 'intact', `in ${t.toFixed(0)} s the bridge is whole again (${order.length} pieces rebuilt: ${order.join(' ')})`);
  check(bad === 0 && order.indexOf('rail') > order.lastIndexOf('pillar'), 'every piece came back on what holds it up (pillars first, rails last)');
  check(B.piecesOf(b).every(p => p.hp === p.maxHp && !p.brk && !p.marks.length), 'every piece at full strength, no holes or blast marks left');
  w.run(1);
  check(across(w), 'and it can be crossed again');
  check(e1.order === 'idle' && e2.order === 'idle', 'the Engineers stop when it is done');
  check([e1, e2].every(u => Number.isFinite(u.x + u.z) && (Math.abs(u.x) > 6 || w.nav.standHeight(u.x, u.z) > 0)), `no Engineer ended up in the river (at x ${e1.x.toFixed(1)}, ${e2.x.toFixed(1)})`);
  check(!w.con.canRepair({ bridge: b }) && !w.con.repair([e1], { bridge: b }), "a whole bridge can't be ordered repaired");
}

// ---------- one Engineer: damaged pieces mended, rate ----------
{
  const w = world(), B = w.buildings, b = B.list[0];
  w.damage.explode(-8, 0, 'autocannon', 0.3); w.damage.explode(-4, 0, 'autocannon', 0.3);
  const hurt = B.piecesOf(b).filter(p => p.alive && p.hp < p.maxHp);
  const need = hurt.reduce((s, p) => s + p.maxHp - p.hp, 0);
  check(hurt.length > 0 && B.piecesOf(b).every(p => p.alive) && b.state === 'intact', `autocannon rounds on the deck: ${hurt.length} pieces damaged (${need.toFixed(0)} strength), none down`);
  const e = w.units.spawn('builder', 1, -18, 0);     // (any side's Engineers can mend a bridge)
  w.con.repair([e], { bridge: b });
  const t = w.run(200, () => !B.needsRepair(b));
  check(!B.needsRepair(b) && t > need / 25 && t < need / 25 + 15, `one Engineer mends it at its repair rate (${t.toFixed(1)} s for ${need.toFixed(0)} strength at 25 a second, walk included)`);
}

// ---------- a bridge fully down except the end decks: rebuilt from both banks ----------
{
  const w = world(), B = w.buildings, b = B.list[0];
  B.piecesOf(b).forEach((p, k) => { if (p.role === 'pillar') B.destroy(b.first + k); });
  const left = B.piecesOf(b).filter(p => p.alive && p.role === 'deck').length;
  const e = w.units.spawn('builder', 0, 22, 0);
  w.con.repair([e], { bridge: b });
  // Partway: a piece being rebuilt keeps its progress in hp while it is down.
  w.run(12);
  const part = B.piecesOf(b).find(p => !p.alive && p.hp > 0);
  check(left === 2 && (!!part || B.piecesOf(b).some(p => p.role === 'pillar' && p.alive)), `pillars gone, only the two end decks left (${left}); the Engineer from the east bank is rebuilding (a piece ${part ? Math.round(part.hp / part.maxHp * 100) + '% done' : 'already up'})`);
  const t = w.run(500, () => !B.needsRepair(b));
  w.run(1);
  check(!B.needsRepair(b) && across(w), `rebuilt and crossable in ${(t + 12).toFixed(0)} s`);
}
done();
