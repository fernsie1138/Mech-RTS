// Farms (v76, src/world/farms.js): every farm type builds, stays inside its footprint, is the same each time at the
// same spot; fields (crops, orchards, vineyards) can be walked through and seen over, farmyards (barns, silos,
// sheds) are obstacles; a blast flattens crops; farms are kept in a map file. Run: node tests/farms-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings, blueprint, BUILDING_NAMES } from '../src/world/buildings.js';
import { FARMS, FARM_FIELDS, FARM_YARDS, FARM_NAMES } from '../src/world/farms.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { blankMap } from '../src/maps/loader.js';
import { serializeMap, deserializeMap } from '../src/maps/format.js';
import { TERRAIN, MAP_SIZE } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
check(FARMS.length >= 10 && FARMS.every(t => FARM_NAMES[t] && BUILDING_NAMES[t]) && [...FARM_FIELDS, ...FARM_YARDS].every(t => FARMS.includes(t)),
  `${FARMS.length} kinds of farm, each named (${FARMS.map(t => FARM_NAMES[t]).join(', ')})`);

for (const type of FARMS) {
  const a = blueprint({ type, x: 12, z: -30 }), b = blueprint({ type, x: 12, z: -30 }), fp = a.footprint;
  const finite = a.pieces.every(p => [p.x, p.y, p.z, p.sx, p.sy, p.sz].every(Number.isFinite));
  const inside = a.pieces.every(p => Math.abs(p.x) <= fp.hw + 0.6 && Math.abs(p.z) <= fp.hd + 0.6);
  const same = JSON.stringify(a.pieces) === JSON.stringify(b.pieces);
  check(finite && inside && same && a.pieces.length >= 15, `${FARM_NAMES[type]}: ${a.pieces.length} pieces (${a.pieces.filter(p => p.structural).length} solid) inside ${fp.hw * 2} x ${fp.hd * 2}, the same each time`);
}
// Different spots, different looks (crop colours, bales, cows...).
const looks = new Set([0, 1, 2, 3, 4, 5].map(k => JSON.stringify(blueprint({ type: 'farmpaddock', x: k * 31, z: 7 }).pieces.map(p => [p.color, p.x.toFixed(1)]))));
check(looks.size >= 4, `the same kind of farm differs from spot to spot (${looks.size} looks in 6 paddocks)`);

// ---------- in the world ----------
function world(defs) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings(defs, hf) };
  w.nav = new NavGrid(w);
  w.movers = new Movers(w.nav); w.damage = new Damage(w); w.units = new Units(w, w.movers, w.damage, 5);
  w.nav.flush();
  return w;
}
const defs = FARMS.map((type, k) => ({ type, x: -90 + (k % 4) * 50, z: -60 + Math.floor(k / 4) * 50, rot: 0 }));
const w = world(defs), B = w.buildings;
const fieldWalk = FARM_FIELDS.filter(t => t !== 'farmgreen' && t !== 'farmhydro').map(t => {
  // (Where each crop or fruit tree stands: rot 0, so local (x, z) is world (x + dx, z + dz).)
  const d = defs.find(d => d.type === t), crops = blueprint(d).pieces.filter(p => ['crop', 'trunk'].includes(p.role));
  const open = crops.filter(p => !B.blockedAt(d.x + p.x, d.z + p.z) && w.nav.cost[1][w.nav.idx(d.x + p.x, d.z + p.z)] < Infinity).length;
  return { t, share: open / crops.length };
});
check(fieldWalk.every(f => f.share > 0.8), `fields can be walked through (${fieldWalk.map(f => `${FARM_NAMES[f.t]} ${(f.share * 100).toFixed(0)}%`).join(', ')})`);
const yardBlock = ['farmbarn', 'farmsilos', 'farmgreen'].map(t => {
  const d = defs.find(d => d.type === t), b = B.list.find(b => b.def === d || (b.def.x === d.x && b.def.z === d.z));
  return { t, solid: B.piecesOf(b).filter(p => p.structural).some(p => B.blockedAt(d.x + p.x, d.z - p.z) || B.blockedAt(d.x + p.x, d.z + p.z)) };
});
check(yardBlock.every(y => y.solid), `barns, silos and greenhouses are obstacles (${yardBlock.map(y => FARM_NAMES[y.t] + ' ' + y.solid).join(', ')})`);

// A shell landing in a wheat field flattens the crops round it.
{
  const d = defs.find(d => d.type === 'farmwheat'), b = B.list.find(b => b.def.x === d.x && b.def.z === d.z);
  const crops = () => B.piecesOf(b).filter(p => p.role === 'crop' && p.alive).length, c0 = crops();
  for (let k = 0; k < 3; k++) w.damage.explode(d.x - 4.6, d.z, 'shell');
  check(crops() < c0, `a shell flattens the wheat round it (${c0} -> ${crops()} rows)`);
}

// Kept in a map file.
{
  const m = blankMap('farms', 256);
  m.buildings = defs.map(d => ({ ...d }));
  const back = await deserializeMap(JSON.parse(JSON.stringify(await serializeMap(m))));
  check(back.buildings.length === FARMS.length && back.buildings.every((b, k) => b.type === FARMS[k]), 'every kind of farm is saved in a map file and loaded back');
}
done();
