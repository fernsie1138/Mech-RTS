// Yards round houses (v71): fenced yards with a gate facing the road and a shed at the back; neighbours share a
// fence; fences keep off roads, water and buildings; the same map gets the same yards; blasts knock them down.
// Run: node tests/yards-unit.mjs
import { readFileSync } from 'node:fs';
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface, FEATURE } from '../src/terrain/surface.js';
import { RoadField } from '../src/terrain/roads.js';
import { placeYards, yardRects, footprintsOf, YARDS } from '../src/world/yards.js';
import { standing } from '../src/world/roadside.js';
import { deserializeMap } from '../src/maps/format.js';
import { roadStamp } from '../editor/tools/features.js';
import { TERRAIN, MAP_SIZE, TERRAIN_DAMAGE as P } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
const make = () => { const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope }); hf.generate(() => 0); return { hf, sf: new Surface(hf) }; };

{
  // A road along z = 0 and three houses north of it, two of them side by side.
  const { hf, sf } = make();
  const before = hf.h.slice();
  for (let x = -80; x <= 80; x += 1) roadStamp(hf, sf, x, 0, 1.7, before, null);
  const f = new RoadField(hf, sf);
  const defs = [{ type: 'house', x: -40, z: 16, rot: 0 }, { type: 'house2', x: 20, z: 16, rot: 0 }, { type: 'house', x: 33, z: 16, rot: Math.PI },
    { type: 'bridge', x: 0, z: -40, rot: 0, len: 12, drop: 4 }];
  const fps = footprintsOf(defs);
  const Y = placeYards(hf, sf, defs, f, fps);
  check(Y.yards.length === 3, `a yard round each house, none round the bridge (${Y.yards.length})`);
  check(Y.yards.every(y => y.front === (y.def.rot ? 'z1' : 'z0')), `each yard's gate side faces the road (${Y.yards.map(y => y.front).join(', ')})`);
  const of = d => Y.sections.filter(s => { const y = Y.yards.find(y => y.def === d); return y && Math.hypot((s.x0 + s.x1) / 2 - d.x, (s.z0 + s.z1) / 2 - d.z) < 14; });
  const lone = of(defs[0]);
  check(lone.length > 12, `the lone house has a fence all round (${lone.length} sections)`);
  // The gate: a gap in the fence on the road side, in front of the house.
  const front = lone.filter(s => (s.z0 + s.z1) / 2 < 16);
  const gap = !front.some(s => Math.abs((s.x0 + s.x1) / 2 - defs[0].x) < YARDS.gate / 2);
  check(front.length > 2 && gap, 'a gate in the front fence, in line with the house');
  const kinds = new Set(Y.sections.map(s => s.kind));
  check([...kinds].every(k => YARDS.kinds.includes(k)), `fence kinds: ${[...kinds].join(', ')}`);
  // Fences keep off the road, off the houses, and neighbours share one fence (no doubled sections).
  check(Y.sections.every(s => f.s[hf.index(Math.round(hf.gx(s.x0)), Math.round(hf.gz(s.z0)))] < -0.3), 'no fence on the road');
  check(Y.sections.every(s => !fps.some(p => p.def.type !== 'bridge' && (p.contains(s.x0, s.z0, 0.3) || p.contains(s.x1, s.z1, 0.3)))), 'no fence through a house');
  const mids = Y.sections.map(s => [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2]);
  let doubled = 0;
  for (let a = 0; a < mids.length; a++) for (let b = a + 1; b < mids.length; b++) if (Math.hypot(mids[a][0] - mids[b][0], mids[a][1] - mids[b][1]) < 0.5) doubled++;
  check(doubled === 0, `neighbours share one fence (${doubled} doubled sections)`);
  // Sheds: in the yard, behind the house, not on it.
  check(Y.sheds.length >= 1, `garden sheds (${Y.sheds.length})`);
  check(Y.sheds.every(s => !fps.some(p => p.contains(s.x, s.z, 0.5))) && Y.sheds.every(s => s.z > 16), 'sheds stand behind the houses, clear of them');
  // The same every time.
  const Y2 = placeYards(hf, sf, defs, f, fps);
  check(Y2.sections.length === Y.sections.length && Y2.sheds.length === Y.sheds.length && Y2.sections.every((s, i) => s.x0 === Y.sections[i].x0), 'the same map gets the same yards');
  // A shell on a fence knocks it down; placed again (a loaded game) it stays down.
  const s0 = lone[Math.floor(lone.length / 2)];
  hf.crater(s0.x0, s0.z0, { radius: P.shell.radius, depth: P.shell.depth, rim: P.shell.rim, erode: P.shell.erode });
  sf.wear(s0.x0, s0.z0, P.shell.radius * 1.2, 1.5, 0.6);
  check(!standing(hf, sf, s0), 'a shell knocks down the yard fence it hits');
  const Y3 = placeYards(hf, sf, defs, f, fps);
  check(!Y3.sections.some(s => Math.hypot(s.x0 - s0.x0, s.z0 - s0.z0) < 0.1), 'and it stays down when placed again');
}

{
  // By water: no fence in the river.
  const { hf, sf } = make();
  for (let j = 0; j < hf.verts; j++) for (let i = 0; i < hf.verts; i++) if (hf.wz(j) > 22) sf.features[j * hf.verts + i] |= FEATURE.WATER;
  const defs = [{ type: 'house', x: 0, z: 16, rot: 0 }];
  const Y = placeYards(hf, sf, defs, null);
  check(Y.sections.length > 4 && Y.sections.every(s => s.z0 < 22 && s.z1 < 22), `no fence in the water (${Y.sections.length} sections on dry ground)`);
}

{
  const m = await deserializeMap(JSON.parse(readFileSync(new URL('../maps/sample.json', import.meta.url), 'utf8')));
  m.surface.findCliffs();
  const t0 = performance.now(), Y = placeYards(m.hf, m.surface, m.buildings, new RoadField(m.hf, m.surface)), ms = performance.now() - t0;
  const houses = m.buildings.filter(b => YARDS.houses.includes(b.type)).length;
  check(Y.yards.length === houses && Y.sections.length > 60 && Y.sheds.length > 0, `the sample map's ${houses} houses get yards (${Y.sections.length} fence sections, ${Y.sheds.length} sheds) in ${ms.toFixed(0)} ms`);
}

done();
