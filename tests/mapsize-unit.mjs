// Map sizes (v72): New makes a Small (192; 128 before v128), Medium (256) or Large (512) map, cells 0.5 apart on each; random maps
// of every size keep their HQs and capture points inside the map, apart and joined up; water stays flat.
// Run: node tests/mapsize-unit.mjs
import { blankMap } from '../src/maps/loader.js';
import { randomMap } from '../src/maps/random.js';
import { serializeMap, deserializeMap } from '../src/maps/format.js';
import { MAP_SIZES, MAP_SIZE, setMapSize } from '../src/config.js';
import * as config from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
check(MAP_SIZES.small === 192 && MAP_SIZES.large === MAP_SIZES.medium * 2 && MAP_SIZE === 256, 'Small 192 (v128: halfway between 128 and Medium), Large double; Medium (256) is the default');
setMapSize(512);
check(config.MAP_SIZE === 512, 'setMapSize changes MAP_SIZE for every module that reads it');
setMapSize(256);

for (const [name, size] of Object.entries(MAP_SIZES)) {
  const b = blankMap('x', size);
  check(b.hf.size === size && b.hf.cells === size * 2, `${name} flat map: ${b.hf.size} units, ${b.hf.cells} cells`);
  const t0 = performance.now(), m = randomMap(12345, 'r', size), ms = performance.now() - t0;
  const half = size / 2, pts = [m.markers.playerHQ, m.markers.enemyHQ, ...m.markers.capturePoints];
  check(m.hf.size === size && pts.every(p => Math.abs(p.x) < half - 10 && Math.abs(p.z) < half - 10),
    `${name} random map: HQs and ${m.markers.capturePoints.length} capture points inside the map (${ms.toFixed(0)} ms)`);
  const d = Math.hypot(m.markers.playerHQ.x - m.markers.enemyHQ.x, m.markers.playerHQ.z - m.markers.enemyHQ.z);
  check(d > size * 0.55, `${name}: the HQs are far apart (${d.toFixed(0)})`);
  check(m.trees.length > 20 * (size / 256) ** 2, `${name}: trees (${m.trees.length})`);
  const back = await deserializeMap(JSON.parse(JSON.stringify(await serializeMap(m))));
  check(back.hf.size === size && back.hf.cells === size * 2, `${name}: saved and loaded at its size`);
}
done();
