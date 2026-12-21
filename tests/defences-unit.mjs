import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface, FEATURE } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Construction, DIG_KINDS, zigCorners } from '../src/world/construction.js';
import { coverAt, inZigzag } from '../src/combat/los.js';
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
// v141: Engineer-built bunkers (75% of the old size), zig-zag trenches (Infantry only, splash x COMBAT.zigzagSplash),
// the Fighting Position at 75%, the new splash numbers and the Mobile Infantry research's price.
// Run: node tests/defences-unit.mjs
import { RESEARCH, INFANTRY } from '../src/config.js';
import { blueprint } from '../src/world/buildings.js';

// ---------- numbers ----------
check(RESEARCH.mobileinf.cost === 500, `Mobile Infantry research costs ⚡${RESEARCH.mobileinf.cost}`);
check(COMBAT.defendSplash === 0.6 && COMBAT.trenchSplash === 0.5 && COMBAT.foxholeSplash === 0.4 && COMBAT.zigzagSplash === 0.45,
  `splash: Defend x${COMBAT.defendSplash}, trench / Fighting Position x${COMBAT.trenchSplash}, foxhole x${COMBAT.foxholeSplash}, zig-zag x${COMBAT.zigzagSplash}`);
check(BUILD.fpos.hw === 3.6 && BUILD.fpos.hd === 4.65, `Fighting Position ${2 * BUILD.fpos.hw} x ${2 * BUILD.fpos.hd} (75% of 9.6 x 12.4)`);
check(DIG_KINDS.includes('ztrench') && !DIG_KINDS.includes('bunker'), 'Infantry with Entrenching Tools dig zig-zag trenches, not bunkers');
check(FACTION_KEYS.every(f => ['ztrench', 'bunker'].every(k => Match.prototype.allowsBuild.call({ factions: [f, f] }, 0, k))), 'every faction can build both');

// ---------- the bunker's size ----------
{
  const bp = blueprint({ type: 'bunker', x: 0, z: 0, rot: 0 });
  if (bp) check(Math.abs(bp.footprint.hw - 3) < 1e-6, `a bunker's footprint is ${2 * bp.footprint.hw} across (was 8)`);
}

// ---------- splash in a trench, a foxhole, a zig-zag trench ----------
{
  const w = world();
  // A squad and a mech in a zig-zag trench, dug by hand; another squad in the open.
  const b = w.units.spawn('builder', 0, 0, -8);
  const r = w.con.order([b], w.con.plan('ztrench', -5, 0, 5, 0));
  check(r.jobs.length === 1 && w.credits === 1e5 - BUILD.ztrench.cost, `one zig-zag section ordered for ⚡${BUILD.ztrench.cost}`);
  w.run(90, () => !w.con.jobs.length);
  check(!w.con.jobs.length, 'it is dug');
  const { hf, surface } = w;
  let zig = 0, tr = 0, deep = 0, xs = [];
  for (let gj = 0; gj < hf.verts; gj++) for (let gi = 0; gi < hf.verts; gi++) {
    const k = gj * hf.verts + gi, f = surface.features[k];
    if (f & FEATURE.ZIGZAG) { zig++; xs.push(hf.wz(gj)); if (hf.h[k] < -BUILD.ztrench.depth + 0.15) deep++; }
    if (f & FEATURE.TRENCH) tr++;
  }
  const zmin = Math.min(...xs), zmax = Math.max(...xs);
  check(zig > 50 && tr === 0, `${zig} samples marked zig-zag, none plain trench`);
  check(zmax - zmin > 2 * BUILD.ztrench.amp + 1, `it swings from z ${zmin.toFixed(1)} to ${zmax.toFixed(1)} (zig-zags)`);
  check(deep > 5, `it is ${BUILD.ztrench.depth} deep in the middle`);
  // Its middle at the first zig's corner (along P/4, across amp toward the enemy or away).
  const C = zigCorners(10), side = -1;    // (team 0's enemy is -z: the corners' across goes +/- along that)
  let at = null;
  for (const [a, c] of C.slice(1, -1)) for (const s of [1, -1]) { const x = -5 + a, z = s * c; if (inZigzag(w, x, z)) { at = { x, z }; break; } }
  check(!!at, `a corner of the zig-zag is in it (${at && at.x.toFixed(1)}, ${at && at.z.toFixed(1)})`);
  // Infantry get a trench's cover there; a mech nothing.
  check(coverAt(w, at.x, at.z, true) >= COMBAT.trenchCover && coverAt(w, at.x, at.z, false) < COMBAT.trenchCover, `cover there: Infantry ${coverAt(w, at.x, at.z, true)}, a mech ${coverAt(w, at.x, at.z, false)}`);
  // Splash: the same blast beside an Infantry squad in it, and beside one in the open; and a mech in it.
  const hit = (type, x, z) => {
    const u = w.units.spawn(type, 1, x, z); u.mover && w.movers.stop?.(u.mover);
    u.x = x; u.z = z; const hp = u.hp;
    w.damage.explode(x + 1.5, z, 'shell', hf.heightAt(x, z), { dmg: 100, splash: 4, team: 0 });
    const got = hp - u.hp; w.units.remove?.(u); u.alive = false; return got;
  };
  const inf = hit('infantry', at.x, at.z), open = hit('infantry', 40, 40), mech = hit('medium', at.x, at.z), mopen = hit('medium', 40, -40);
  check(open > 0 && Math.abs(inf / open - COMBAT.zigzagSplash) < 0.02, `Infantry in it take ${inf.toFixed(1)} of ${open.toFixed(1)} (x${(inf / open).toFixed(2)})`);
  check(mopen > 0 && Math.abs(mech / mopen - 1) < 0.02, `a mech in it takes it all (${mech.toFixed(1)} of ${mopen.toFixed(1)})`);
  // Sandbags were laid along it.
  check(w.con.bags.length > 20, `${w.con.bags.length} sandbags along it`);
  // (v142) The fresh dirt and the spoil bank follow the zigs: stamps turned both ways along them, and the bank's top
  // beside each corner, on the enemy side of it, not on a straight line past them.
  const angles = new Set(w.dirt.map(d => Math.round(d[4] * 100)));
  check(angles.size >= 2 && w.dirt.every(d => d.every(Number.isFinite)), `fresh dirt laid along the zigs (${w.dirt.length} stamps, ${angles.size} directions)`);
  const top = [];
  for (const [a, c] of C.slice(1, -1)) {
    // the highest ground within 6 of the corner's middle, on one side of it (toward -z, past the cut)
    let best = -Infinity;
    for (let f = 0; f < 6; f += 0.25) best = Math.max(best, hf.heightAt(-5 + a, -c - f));
    top.push([c, best]);
  }
  check(top.every(([c, h]) => h > 0.2), `a bank beside every corner (tops ${top.map(t => t[1].toFixed(2))})`);

  // Passable for Infantry and every mech (no steeper than a crater).
  const n = w.nav;
  let worst = 0;
  for (const z of [-3, -2, -1, 0, 1, 2, 3]) for (const x of [-4, -2, 0, 2, 4]) worst = Math.max(worst, n.slope[n.idx(x, z)]);
  check(worst < 1.9, `its sides are crossable (steepest ${worst.toFixed(2)})`);
}

// ---------- a bunker ----------
{
  const w = world(), b = w.units.spawn('builder', 0, 0, 0);
  const plan = w.con.plan('bunker', 0, 15, null, null, 0);
  check(plan.length === 1 && plan[0].ok, 'a tap plans one bunker');
  const r = w.con.order([b], plan);
  check(r.jobs.length === 1 && w.credits === 1e5 - BUILD.bunker.cost, `ordered for ⚡${BUILD.bunker.cost}`);
  check(!w.con.plan('bunker', 1, 16, null, null, 0)[0].ok, 'another can\'t go on its site');
  const t = w.run(120, () => !w.con.jobs.length);
  const bi = w.buildings.list.findIndex(x => x.def.type === 'bunker');
  check(bi >= 0 && w.buildings.list[bi].def.team === 0, `built in ${t.toFixed(0)} s (work ${BUILD.bunker.work}): a bunker of team 0`);
  check([0, 1, 2, 3].some(k => w.buildings.blockedAt(Math.cos(k * Math.PI / 2) * 2.6, 15 + Math.sin(k * Math.PI / 2) * 2.6, 0.2)), 'its walls block the ground');
  // A squad goes in.
  const sq = w.units.spawn('infantry', 0, 10, 10);
  check(w.units.canEnter(sq, bi), `a squad can go in (holds ${INFANTRY.capacity.bunker})`);
  w.units.enter([sq], bi);
  w.run(30, () => sq.garrison === bi);
  check(sq.garrison === bi, 'and does');
  // Demolished by its Engineer.
  const before = w.credits;
  w.con.refund = (team, c) => { w.credits += c; };
  check(w.con.canDemolish({ building: w.buildings.list[bi] }, 0) && !w.con.canDemolish({ building: w.buildings.list[bi] }, 1), 'its side can demolish it, the other can\'t');
  w.con.demolish([b], { building: w.buildings.list[bi] });
  w.run(60, () => !w.con._wallAlive(w.buildings.list[bi]));
  check(w.credits === before + BUILD.bunker.cost * BUILD.refund, `demolished, ⚡${w.credits - before} back`);
  w.run(2);
  check(sq.alive && sq.garrison == null && Number.isFinite(sq.x), 'the squad inside comes out unhurt');
}
done();
