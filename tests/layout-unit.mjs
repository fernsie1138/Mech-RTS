// Random layout (v75, src/maps/layout.js): terrain, rivers and lakes, roads with bridges, towns, farms, industry, a
// spaceport... on every map size. Checks each map is joined up with its buildings in place (nav grid of the
// biggest mechs, bridges and all), nothing stands in water or on a road, buildings don't overlap, the same seed
// gives the same map, and it saves and loads. Run: node tests/layout-unit.mjs
import { randomLayout } from '../src/maps/layout.js';
import { serializeMap, deserializeMap } from '../src/maps/format.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings, blueprint } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { MAP_SIZES, setMapSize } from '../src/config.js';
import { SURFACE, FEATURE } from '../src/terrain/surface.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
const SHIPS = new Set(['shuttle', 'lander', 'freighter', 'rocket']);   // (rocket: older maps; no longer made, v137)
let spaceports = 0, bridges = 0, rivers = 0;

for (const [name, size] of Object.entries(MAP_SIZES)) for (const seed of [11, 22]) {
  setMapSize(size);
  const t0 = performance.now(), m = randomLayout(seed, 'r', size), ms = performance.now() - t0;
  const L = m.meta.layout, B = m.buildings, tag = `${name} #${seed}`;
  spaceports += L.spaceport; rivers += L.rivers; bridges += B.filter(b => b.type === 'bridge').length;
  const houses = B.filter(b => /^(house|storey|ihouse|iblock)/.test(b.type)).length;
  check(houses >= (size < 256 ? 1 : 8) && L.roads >= 3 && L.towns >= (size < 256 ? 0 : 1) && m.trees.length > 50 && m.markers.capturePoints.length >= 3,
    `${tag}: ${houses} houses, ${L.towns} towns, ${L.roads} roads, ${L.rivers} rivers, ${L.lakes} lakes, ${L.farms} farms, ${L.industry} industry, ${L.spaceport} spaceport, ${L.industrialTowns} industrial towns, ${L.links} links, ${m.trees.length} trees (${ms.toFixed(0)} ms)`);

  // Nothing (but bridges) in water or on a road; no two buildings overlap (ships sit on their pads).
  const sf = m.surface, hf = m.hf, at = (x, z) => hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z)));
  const solid = B.filter(b => b.type !== 'bridge' && !/^i(catwalk|conduit|gantry)$/.test(b.type));
  const wet = solid.filter(b => sf.features[at(b.x, b.z)] & FEATURE.WATER);
  const onRoad = solid.filter(b => !SHIPS.has(b.type) && sf.base[at(b.x, b.z)] === SURFACE.ROAD);
  check(!wet.length && !onRoad.length, `${tag}: no building in water (${wet.map(b => b.type)}) or on a road (${onRoad.map(b => b.type)})`);
  const fp = solid.filter(b => !SHIPS.has(b.type)).map(b => { const f = blueprint(b).footprint; return { b, r: Math.min(f.hw, f.hd) }; });
  let overlap = 0;
  for (let a = 0; a < fp.length; a++) for (let c = a + 1; c < fp.length; c++)
    if (Math.hypot(fp[a].b.x - fp[c].b.x, fp[a].b.z - fp[c].b.z) < fp[a].r + fp[c].r) overlap++;
  check(!overlap, `${tag}: no buildings overlap (${overlap})`);

  // Joined up with the buildings in place: flood the biggest mechs' nav grid from the player HQ.
  const w = { hf, surface: sf, water: new Water(hf, sf), forest: new Forest(Forest.fromSnapshot(m.trees), size), buildings: new Buildings(B, hf) };
  sf.findCliffs(); sf.lockCliffs();
  const nav = new NavGrid(w), n = nav.n, cost = nav.cost[2], seen = new Uint8Array(n * n), stack = [nav.idx(m.markers.playerHQ.x, m.markers.playerHQ.z)];
  seen[stack[0]] = 1;
  while (stack.length) {
    const k = stack.pop(), i = k % n, j = (k - i) / n;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, q = b * n + a;
      if (a < 0 || b < 0 || a >= n || b >= n || seen[q] || !(cost[q] < Infinity)) continue;
      seen[q] = 1; stack.push(q);
    }
  }
  const goals = [m.markers.enemyHQ, ...m.markers.capturePoints], miss = goals.filter(p => !seen[nav.idx(p.x, p.z)]);
  check(!miss.length, `${tag}: the enemy HQ and every capture point can be reached from the player HQ by an Assault Mech (${miss.length} cut off)`);

  if (seed === 11) {
    const again = randomLayout(seed, 'r', size);
    check(again.buildings.length === B.length && again.hf.h.every((v, k) => v === hf.h[k]), `${tag}: the same seed gives the same map`);
    const back = await deserializeMap(JSON.parse(JSON.stringify(await serializeMap(m))));
    check(back.buildings.length === B.length && back.hf.size === size, `${tag}: saved and loaded with its ${B.length} buildings`);
  }
}
check(spaceports >= 2, `spaceports on the bigger maps (${spaceports} in 6 maps)`);
check(!rivers || bridges >= 1, `rivers get bridges (${rivers} rivers, ${bridges} bridges)`);
setMapSize(256);
done();
