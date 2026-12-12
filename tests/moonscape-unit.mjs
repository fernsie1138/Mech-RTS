// Moonscape tile set (v95), in Node: random layouts on the moon have no trees, no farms and no water; their rivers
// are dry canyons (deeper, cliff-walled) with bridges where the roads cross; every map can still be crossed by an
// Assault Mech; house yards have no hedges; the tile set is kept in the map file. Run: node tests/moonscape-unit.mjs
import { randomLayout } from '../src/maps/layout.js';
import { randomMap } from '../src/maps/random.js';
import { serializeMap, deserializeMap } from '../src/maps/format.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings, fitBridge } from '../src/world/buildings.js';
import { yardRects } from '../src/world/yards.js';
import { RoadField } from '../src/terrain/roads.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { setMapSize, setTileset, TILESET } from '../src/config.js';
import { FEATURE } from '../src/terrain/surface.js';
import { FARMS } from '../src/world/farms.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
const FARM = new Set(FARMS);
let canyons = 0, bridges = 0, cliffy = 0;
for (const [size, seed] of [[256, 11], [256, 22], [256, 33], [512, 11], [128, 5]]) {
  setMapSize(size);
  setTileset('moon');
  const m = randomLayout(seed, 'm', size), L = m.meta.layout, hf = m.hf, sf = m.surface, tag = `${size} #${seed}`;
  const B = m.buildings, farms = B.filter(b => FARM.has(b.type)).length, br = B.filter(b => b.type === 'bridge');
  canyons += L.rivers; bridges += br.length;
  check(m.meta.tileset === 'moon' && !m.trees.length && !farms && !L.farms, `${tag}: tile set ${m.meta.tileset}, ${m.trees.length} trees, ${farms} farm pieces, ${L.rivers} canyons, ${L.lakes} basins, ${br.length} bridges, ${B.length} buildings`);
  let forestBits = 0, canyon = 0, deep = 0, wallCliff = 0;
  for (let k = 0; k < sf.features.length; k++) { if (sf.features[k] & (FEATURE.FOREST | FEATURE.TREES)) forestBits++; if (sf.features[k] & FEATURE.WATER) canyon++; }
  const water = new Water(hf, sf);
  sf.findCliffs();
  // Canyon floors well below their rims, walls of cliff.
  const V = hf.verts;
  for (let k = 0; k < V * V; k++) if (sf.features[k] & FEATURE.WATER) {
    const i = k % V, j = (k - i) / V;
    let rim = -Infinity; for (let d = -16; d <= 16; d += 4) for (const q of [j * V + Math.max(0, Math.min(V - 1, i + d)), Math.max(0, Math.min(V - 1, j + d)) * V + i]) rim = Math.max(rim, hf.h[q]);
    if (rim - hf.h[k] > 4) deep++;
  }
  for (let k = 0; k < V * V; k++) if (sf.cliff[k]) { const i = k % V, j = (k - i) / V; for (let d = 1; d <= 8; d++) if (sf.features[j * V + Math.min(V - 1, i + d)] & FEATURE.WATER || sf.features[j * V + Math.max(0, i - d)] & FEATURE.WATER) { wallCliff++; break; } }
  if (wallCliff) cliffy++;
  check(!forestBits && water.wetCount() === 0 && (!canyon || deep > canyon * 0.3), `${tag}: no forest ground (${forestBits}), no water at all (${water.wetCount()} wet samples); ${canyon} canyon samples, ${deep} of them more than 4 below the rim; ${wallCliff} cliff samples beside them`);
  for (const b of br) check(b.y > hf.heightAt(b.x, b.z) + 3, `${tag}: bridge at (${b.x.toFixed(0)}, ${b.z.toFixed(0)}) spans the canyon: deck ${b.y.toFixed(1)}, floor ${hf.heightAt(b.x, b.z).toFixed(1)}`);
  // Joined up (bridges and all), as layout-unit.mjs.
  const w = { hf, surface: sf, water, forest: new Forest(Forest.fromSnapshot(m.trees), size), buildings: new Buildings(B, hf) };
  sf.lockCliffs();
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
  const miss = [m.markers.enemyHQ, ...m.markers.capturePoints].filter(p => !seen[nav.idx(p.x, p.z)]);
  check(!miss.length, `${tag}: the enemy HQ and every capture point reachable by an Assault Mech (${miss.length} cut off)`);
  // No hedges round the houses.
  const yards = yardRects(hf, sf, B, new RoadField(hf, sf));
  const kinds = new Set(yards.map(y => y.kind));
  check(yards.length && !kinds.has('hedge'), `${tag}: ${yards.length} yards, fences ${[...kinds].join(', ')} (no hedge)`);
  if (seed === 11 && size === 256) {
    const back = await deserializeMap(JSON.parse(JSON.stringify(await serializeMap(m))));
    check(back.meta.tileset === 'moon', `saved and loaded: tile set ${back.meta.tileset}`);
  }
}
check(canyons >= 2 && bridges >= 2 && cliffy >= 2, `canyons (${canyons}) with bridges (${bridges}) and cliff walls (on ${cliffy} maps)`);
// A random terrain map on the moon: no trees either.
setMapSize(256); setTileset('moon');
const r = randomMap(7, 'r', 256);
check(!r.trees.length && r.meta.tileset === 'moon', `random terrain on the moon: ${r.trees.length} trees`);
// Country Farmland is unchanged: trees, hedges, water.
setTileset('farm');
const f = randomLayout(33, 'f', 256);
check(TILESET === 'farm' && f.trees.length > 50 && new Water(f.hf, f.surface).wetCount() > 0 && f.meta.tileset === 'farm', `Country Farmland: ${f.trees.length} trees, water ${new Water(f.hf, f.surface).wetCount()} samples`);
const fy = new Set(yardRects(f.hf, f.surface, f.buildings, new RoadField(f.hf, f.surface)).map(y => y.kind));
check(fy.has('hedge'), `Country Farmland yards include hedges (${[...fy].join(', ')})`);
done();
