// Long maps (v104, New Game -> Random Map -> Long): a 512-unit square grid of which only a strip 256 wide (x) down
// the middle is played. A random layout on it keeps its HQs at either end of the long axis (z), its capture points,
// buildings and trees in the strip, nothing (water, forest, roads) outside it; the nav grid blocks the outside; the
// HQs and points are joined up; the width survives a save (the map file's meta). Run: node tests/longmap-unit.mjs
import { randomLayout } from '../src/maps/layout.js';
import { serializeMap, deserializeMap } from '../src/maps/format.js';
import { LONG_MAP, MAP_SIZES, TILESETS, setMapSize, setTileset } from '../src/config.js';
import * as config from '../src/config.js';
import { NavGrid, NAV_CLASSES } from '../src/nav/navgrid.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
check(LONG_MAP.size === MAP_SIZES.large && LONG_MAP.width === MAP_SIZES.medium, `Long: ${LONG_MAP.width} wide (Medium), ${LONG_MAP.size} long (Large)`);
setMapSize(512, 256);
check(config.MAP_SIZE === 512 && config.MAP_W === 256, 'setMapSize sets the width played (MAP_W) with the size');
setMapSize(256);
check(config.MAP_W === 256, 'and a square map plays its whole width');

for (const [ts, seed] of [['farm', 5], ['desert', 77], ['moon', 1234]]) {
  setTileset(ts); setMapSize(512, 256);
  const t0 = performance.now(), m = randomLayout(seed, 'L', LONG_MAP.size, LONG_MAP.width), ms = performance.now() - t0;
  const { hf, surface, markers } = m, hx = hf.hx, V = hf.verts;
  check(hf.size === 512 && hx === 128 && m.meta.width === 256 && m.meta.tileset === ts, `${ts} ${seed}: a 512 map played 256 wide (hx ${hx}, meta width ${m.meta.width}) in ${ms.toFixed(0)} ms`);
  const P = markers.playerHQ, E = markers.enemyHQ;
  check(Math.abs(P.z) > 200 && Math.abs(E.z) > 200 && Math.sign(P.z) !== Math.sign(E.z) && Math.abs(P.x) < hx - 20 && Math.abs(E.x) < hx - 20,
    `${ts}: the HQs at either end of the long axis (${P.x},${P.z} and ${E.x},${E.z})`);
  check(markers.capturePoints.length >= 3 && markers.capturePoints.every(c => Math.abs(c.x) < hx - 10), `${ts}: ${markers.capturePoints.length} capture points, all in the strip`);
  check(m.buildings.every(b => Math.abs(b.x) < hx), `${ts}: all ${m.buildings.length} buildings in the strip`);
  check(m.trees.every(t => Math.abs(t.x) < hx), `${ts}: all ${m.trees.length} trees in the strip`);
  let outside = 0;
  for (let j = 0; j < V; j += 3) for (let i = 0; i < V; i += 3) { const k = j * V + i; if (Math.abs(hf.wx(i)) > hx + 1 && (surface.features[k] || surface.base[k] || hf.h[k])) outside++; }
  check(outside === 0, `${ts}: nothing outside the strip (${outside} samples with ground, water, roads or forest)`);
  const nav = new NavGrid({ hf, surface });
  let open = 0;
  for (let z = -250; z <= 250; z += 10) for (const x of [-200, -140, 140, 200]) if (nav.cost[0][nav.idx(x, z)] !== Infinity) open++;
  check(open === 0, `${ts}: the nav grid blocks everything outside the strip (${open} open cells sampled)`);
  // Joined up: flood from the player HQ for each class.
  for (let c = 0; c < NAV_CLASSES.length; c++) {
    const cost = nav.cost[c].slice(), n = nav.n, seen = new Uint8Array(n * n), st = [nav.idx(P.x, P.z)];
    for (const b of m.buildings) if (b.type === 'bridge') { const dx = Math.cos(b.rot), dz = -Math.sin(b.rot); for (let t = -b.len / 2; t <= b.len / 2; t += 0.5) for (const o of [-1.5, 0, 1.5]) cost[nav.idx(b.x + dx * t - dz * o, b.z + dz * t + dx * o)] = 1; }
    seen[st[0]] = 1;
    while (st.length) { const q = st.pop(), i = q % n, j = (q - i) / n; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { if (a < 0 || b < 0 || a >= n || b >= n) continue; const r = b * n + a; if (seen[r] || cost[r] === Infinity) continue; seen[r] = 1; st.push(r); } }
    const ok = [E, ...markers.capturePoints].every(p => seen[nav.idx(p.x, p.z)]);
    if (c === NAV_CLASSES.length - 1 || !ok) check(ok, `${ts}: class ${c}${c === NAV_CLASSES.length - 1 ? ' (and every smaller one)' : ''} can reach the enemy HQ and every capture point`);
  }
  const back = await deserializeMap(JSON.parse(JSON.stringify(await serializeMap(m))));
  check(back.hf.hx === 128 && back.meta.width === 256, `${ts}: saved and loaded, still played 256 wide (hx ${back.hf.hx})`);
}
// A square map's width is the whole map.
setTileset('farm'); setMapSize(256);
const sq = randomLayout(9, 'S', 256);
check(sq.hf.hx === 128 && sq.meta.width === undefined && (await deserializeMap(JSON.parse(JSON.stringify(await serializeMap(sq))))).hf.hx === 128, 'a square map: played its whole width, no width in its meta');
check(Object.keys(TILESETS).length >= 3, `Random Map picks from ${Object.keys(TILESETS).join(', ')}`);
done();
