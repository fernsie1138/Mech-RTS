// Multi-storey houses (v57): the House 2-5 storeys high, walls leaning in (widest at the base); damage piece by
// piece; a storey with no walls left brings down every storey above it, killing Infantry up there; Infantry climb
// up and down and see 7% further per storey; from inside they look out of the windows (their own walls don't block
// their sight), while other buildings still do. Run: node tests/storeys-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings, blueprint, BUILDING_NAMES } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Vision } from '../src/game/vision.js';
import { TERRAIN, MAP_SIZE, INFANTRY, UNIT_TYPES } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world(buildings) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings(buildings, hf) };
  w.nav = new NavGrid(w);
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 9);
  w.nav.flush();
  w.run = secs => { for (let t = 0; t < secs; t += 1 / 60) { w.nav.update(); w.damage.update(1 / 60); w.movers.step(1 / 60); w.units.step(1 / 60); } };
  return w;
}

// ---------- the blueprints ----------
for (let n = 2; n <= 5; n++) {
  const bp = blueprint({ type: `storey${n}`, x: 0, z: 0, rot: 0 });
  const walls = bp.pieces.filter(p => p.structural);
  const top = Math.max(...walls.map(p => p.y + p.sy / 2));
  const wide = y => { const ps = walls.filter(p => Math.abs(p.y - y) < 0.5 && Math.abs(p.yaw) < 0.01); return Math.max(...ps.map(p => Math.abs(p.z))); };
  const base = wide(walls[0].y), high = wide(Math.max(...walls.map(p => p.y)));
  check(bp.storeys.length === n && new Set(bp.pieces.map(p => p.storey)).size === n && BUILDING_NAMES[`storey${n}`],
    `"${BUILDING_NAMES[`storey${n}`]}": ${n} storeys, ${bp.pieces.length} pieces, ${top.toFixed(1)} high`);
  check(high < base - 0.3 * n, `  its walls lean in: ${(2 * base).toFixed(1)} deep at the base, ${(2 * high).toFixed(1)} at the top`);
}
const house = blueprint({ type: 'house', x: 0, z: 0, rot: 0 }), s2 = blueprint({ type: 'storey2', x: 0, z: 0, rot: 0 });
check(house.pieces.filter(p => p.structural).length * 2 === s2.pieces.filter(p => p.structural).length, 'the 2-storey house is the House with its walls carried up a second storey');

// ---------- Infantry inside: climbing, sight ----------
{
  const w = world([{ type: 'storey5', x: 0, z: 0, rot: 0 }]), U = w.units, b = w.buildings.list[0];
  const sq = U.spawn('infantry', 0, 0, -10);
  U.enter([sq], 0);
  w.run(20);
  check(sq.garrison === 0 && sq.floor === 0, 'a squad goes into the 5-storey house, on the ground floor');
  const sight0 = U.sightOf(sq), y0 = sq.y;
  U.climb([sq], 1); U.climb([sq], 1); U.climb([sq], 1); U.climb([sq], 1); U.climb([sq], 1);
  w.run(0.5);
  check(sq.floor === 4, `Up x5: it stops at the top storey (${sq.floor + 1})`);
  const sight4 = U.sightOf(sq), want = UNIT_TYPES.infantry.sight * (1 + 4 * INFANTRY.storeySight);
  check(Math.abs(sight4 - want) < 1e-6 && Math.abs(sight4 / sight0 - 1.28) < 1e-6, `it sees 7% further per storey: ${sight0.toFixed(1)} -> ${sight4.toFixed(1)} (+28%)`);
  check(sq.y > y0 + 10 && U.windowY(b, 4) > U.windowY(b, 0) + 10, `it stands, and its windows are, ${(sq.y - y0).toFixed(1)} higher`);
  U.climb([sq], -1);
  check(sq.floor === 3, 'Down: one storey lower');

  // Vision from the windows: rays start outside its own walls, so the house doesn't blind it; ground out to its
  // sight is seen on every side.
  const v = new Vision(w, U, { teams: [0] });
  v.update(Infinity, true);
  const R = U.sightOf(sq) - 2;
  const sides = [[R, 0], [-R, 0], [0, R], [0, -R], [R * 0.7, R * 0.7]].filter(([x, z]) => v.isVisible(0, x, z)).length;
  check(sides === 5, `from inside it sees out on every side to ${R.toFixed(0)} (${sides}/5)`);
  check(!v.isVisible(0, U.sightOf(sq) + 4, 0), 'and no further than its sight');
}
// ---------- another building still blocks its sight ----------
{
  const w = world([{ type: 'storey2', x: 0, z: 0, rot: 0 }, { type: 'factory', x: 20, z: 0, rot: 0 }]), U = w.units;
  const sq = U.spawn('infantry', 0, 0, -10);
  U.enter([sq], 0); w.run(20);
  const v = new Vision(w, U, { teams: [0] }); v.update(Infinity, true);
  check(sq.garrison === 0 && !v.isVisible(0, 34, 0) && v.isVisible(0, -34, 0), 'a factory next door still hides the ground behind it (the other side is seen)');
}

// ---------- a storey destroyed: everything above falls, Infantry up there die ----------
{
  const w = world([{ type: 'storey4', x: 0, z: 0, rot: 0 }]), U = w.units, B = w.buildings, b = B.list[0];
  const low = U.spawn('infantry', 0, -3, -10), high = U.spawn('infantry', 0, 3, -10);
  U.enter([low, high], 0); w.run(20);
  U.climb([high], 1); U.climb([high], 1);
  check(low.garrison === 0 && high.garrison === 0 && low.floor === 0 && high.floor === 2, 'two squads in a 4-storey house: one on the ground floor, one on the 3rd storey');
  // Blasts against one wall of storey 2 knock out single pieces first...
  const one = B.pieces.findIndex(p => p.b === 0 && p.storey === 1 && p.structural);
  B._destroy(one, B.pieces[one].px, B.pieces[one].py, B.pieces[one].pz); B._settle(b);
  check(b.collapsedAt === null && B.piecesOf(b).some(p => p.alive && p.storey === 3), 'one wall panel of the 2nd storey gone: the house still stands');
  // ...then every wall of storey 2 goes.
  for (let i = b.first; i < b.first + b.count; i++) { const p = B.pieces[i]; if (p.alive && p.storey === 1 && p.structural) B._destroy(i, p.px, p.py, p.pz); }
  B._settle(b);
  const above = B.piecesOf(b).filter(p => p.alive && p.storey >= 1).length, below = B.piecesOf(b).filter(p => p.alive && p.storey === 0).length;
  check(b.collapsedAt === 1 && above === 0 && below > 0, `the 2nd storey's walls all gone: it and every storey above collapse (${above} pieces left above, ${below} on the ground storey)`);
  const ev = [];
  for (let k = 0; k < 10; k++) { w.run(0.1); ev.push(...U.events.splice(0)); }
  check(!high.alive && ev.some(e => e.type === 'crushed' && e.unit === high), 'the squad on the 3rd storey is killed');
  check(low.alive && low.garrison === 0 && U.storeysOf(b) === 1, 'the squad on the ground floor lives, still inside (1 storey left)');
  U.climb([low], 1);
  check(low.floor === 0, 'and can no longer go up');
}
// ---------- damage through combat/damage.js ----------
{
  const w = world([{ type: 'storey3', x: 0, z: 0, rot: 0 }]), B = w.buildings, b = B.list[0];
  const n0 = B.piecesOf(b).filter(p => p.alive).length;
  const y = b.y + b.storeys[2].y0 + 1.5;
  for (let k = 0; k < 3; k++) w.damage.explode(0, -4.2, 'cannon', y);
  const ps = B.piecesOf(b), n1 = ps.filter(p => p.alive).length, lost = new Set(ps.filter(p => !p.alive).map(p => p.storey));
  check(n1 < n0 && n1 > n0 * 0.7 && !lost.has(0), `cannon rounds into the 3rd storey break pieces up there, not the whole house (${n0} -> ${n1}; storeys hit: ${[...lost].map(k => k + 1)})`);
}
done();
