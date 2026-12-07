// Roads (v70): road classes from the painted width (dirt track / country road / main road), centrelines, ditches,
// fences and barriers along them, knocked down by blasts; wide bridges for main roads, kept in the map file.
// Run: node tests/roads-unit.mjs
import { readFileSync } from 'node:fs';
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface, SURFACE, FEATURE, CLIFF } from '../src/terrain/surface.js';
import { RoadField, ROADS, ROAD_CLASS, roadClass, carveDitches } from '../src/terrain/roads.js';
import { placeRoadside, standing, ROADSIDE } from '../src/world/roadside.js';
import { deserializeMap, serializeMap } from '../src/maps/format.js';
import { roadStamp } from '../editor/tools/features.js';
import { TERRAIN, MAP_SIZE, TERRAIN_DAMAGE as P } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
const make = (fn = () => 0) => { const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope }); hf.generate(fn); return { hf, sf: new Surface(hf) }; };
const at = (hf, x, z) => hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z)));

// ---------- three straight roads of different widths, drawn with the editor's road tool ----------
{
  const { hf, sf } = make();
  const draw = (z, r) => { const before = hf.h.slice(); for (let x = -90; x <= 90; x += 1) roadStamp(hf, sf, x, z, r, before, null); };
  draw(-60, 0.9);      // narrow: a dirt track
  draw(0, 1.7);        // a country road
  draw(60, 3.0);       // a main road (the editor's default brush makes these)
  const t0 = performance.now(), f = new RoadField(hf, sf), ms = performance.now() - t0;
  check(ms < 400, `the road field for the whole map takes ${ms.toFixed(0)} ms here`);
  const cls = z => roadClass(f.w[at(hf, 0, z)]);
  check(cls(-60) === ROAD_CLASS.TRACK && cls(0) === ROAD_CLASS.ROAD && cls(60) === ROAD_CLASS.MAIN,
    `classes by width: track ${f.w[at(hf, 0, -60)].toFixed(2)}, country ${f.w[at(hf, 0, 0)].toFixed(2)}, main ${f.w[at(hf, 0, 60)].toFixed(2)} (half widths)`);
  check(f.s[at(hf, 0, 60)] > 2 && f.s[at(hf, 0, 64)] < 0 && f.s[at(hf, 0, 66)] < -2, `edge distance: + in the road, - outside (${f.s[at(hf, 0, 60)].toFixed(2)}, ${f.s[at(hf, 0, 64)].toFixed(2)}, ${f.s[at(hf, 0, 66)].toFixed(2)})`);
  const edge = [56, 57, 58, 59].map(z => f.s[at(hf, 30, z)]);
  check(edge.every((v, i) => !i || v > edge[i - 1]), `edge distance rises steadily into the road (${edge.map(v => v.toFixed(2)).join(', ')})`);
  check(f.lines.length === 3 && f.lines.every(L => Math.abs(L.pts[0][0] - L.pts[L.pts.length - 1][0]) > 150),
    `one centreline per road, the length of the road (${f.lines.map(L => L.pts.length).join(', ')} points)`);
  const zs = f.lines.map(L => L.pts.reduce((s, p) => s + p[1], 0) / L.pts.length).sort((a, b) => a - b);
  check(zs.every((z, i) => Math.abs(z - [-60, 0, 60][i]) < 0.6), `centrelines run down the middle (${zs.map(z => z.toFixed(2)).join(', ')})`);
  check([...f.lines].sort((a, b) => a.w - b.w).map(L => L.cls).join() === '0,1,2', 'each centreline has its road\'s class');

  // Ditches: beside the paved roads, not the track; shallow; slopes never cliff-steep; carving again settles.
  const h0 = hf.h.slice();
  const ch = carveDitches(hf, sf, f);
  const dip = z => h0[at(hf, 0, z)] - hf.h[at(hf, 0, z)];
  const mainDitch = Math.max(...[63.5, 64, 64.5, 65, 65.5, 66].map(dip)), roadDitch = Math.max(...[2, 2.5, 3, 3.5, 4].map(dip)), trackDitch = Math.max(...[-62.5, -62, -61.5, -61, -60.5].map(dip));
  check(ch && mainDitch > 0.25 && mainDitch <= ROADS.ditch.depth + 1e-6 && roadDitch > 0.25, `ditches beside the main and country roads (${mainDitch.toFixed(2)}, ${roadDitch.toFixed(2)} deep; at most ${ROADS.ditch.depth})`);
  check(trackDitch === 0, 'no ditch beside a dirt track');
  check(dip(60) === 0 && dip(0) === 0 && dip(-30) === 0, 'roads and open fields keep their height');
  let steep = 0;
  for (let z = -70; z <= 70; z += 0.5) steep = Math.max(steep, Math.abs(hf.heightAt(0, z + 0.5) - hf.heightAt(0, z)) / 0.5);
  check(steep < CLIFF.slope, `ditch sides are walkable, not cliffs (steepest ${steep.toFixed(2)} < ${CLIFF.slope})`);
  const h1 = hf.h.slice();
  carveDitches(hf, sf, f);
  let moved = 0;
  for (let k = 0; k < h1.length; k++) moved = Math.max(moved, Math.abs(h1[k] - hf.h[k]));
  check(moved < 0.03, `carving the ditches again changes little (${moved.toFixed(3)})`);

  // Fences and barriers: wire by the track, wooden fences by the country road, no crash barriers on a straight
  // flat main road except the odd run; none on a road or in water.
  const S = placeRoadside(hf, sf, f), by = k => S.filter(s => s.kind === k);
  const near = (s, z) => Math.abs((s.z0 + s.z1) / 2 - z) < 8;
  check(by('wire').length > 10 && by('wire').every(s => near(s, -60)), `wire fences beside the dirt track (${by('wire').length} sections)`);
  check(by('fence').length > 10 && by('fence').every(s => near(s, 0)), `wooden fences beside the country road (${by('fence').length} sections)`);
  check(by('guardrail').every(s => near(s, 60)), `crash barriers only on the main road (${by('guardrail').length} sections)`);
  check(S.every(s => f.s[at(hf, s.x0, s.z0)] < -0.2 && f.s[at(hf, s.x1, s.z1)] < -0.2), 'no section stands on a road');
  const off = s => Math.abs((s.z0 + s.z1) / 2 - (s.kind === 'fence' ? 0 : -60));
  check(by('fence').every(s => off(s) > 3.5), `fences stand beyond the ditch (${Math.min(...by('fence').map(off)).toFixed(1)} from the middle)`);
  check(S.every(s => Math.abs(s.y0 - hf.heightAt(s.x0, s.z0)) < 1e-6 && Number.isFinite(s.y1)), 'each section remembers the ground it stands on');
  // Placed the same way every time.
  const S2 = placeRoadside(hf, sf, f);
  check(S2.length === S.length && S2.every((s, i) => s.x0 === S[i].x0 && s.kind === S[i].kind), 'the same map gets the same fences');

  // A shell blast knocks down the fence it hits, not the ones far off; and placing again leaves the gap.
  const s0 = by('fence')[Math.floor(by('fence').length / 2)];
  const far = by('fence').find(s => Math.hypot(s.x0 - s0.x0, s.z0 - s0.z0) > 30);
  hf.crater(s0.x0, s0.z0, { radius: P.shell.radius, depth: P.shell.depth, rim: P.shell.rim, erode: P.shell.erode });
  sf.wear(s0.x0, s0.z0, P.shell.radius * 1.2, 1.5, 0.6);
  check(!standing(hf, sf, s0), 'a shell blast knocks down the fence it lands on');
  check(standing(hf, sf, far), 'fences far from the blast still stand');
  const S3 = placeRoadside(hf, sf, f);
  check(!S3.some(s => s.kind === 'fence' && Math.hypot(s.x0 - s0.x0, s.z0 - s0.z0) < 0.1), 'placed again (a loaded game), the knocked-down fence stays down');
  check(f.differs(0, 0, hf.verts - 1, hf.verts - 1) === false, 'the road paint is unchanged by blasts');
}

// ---------- by water: crash barriers on the bridge approach ----------
{
  const { hf, sf } = make();
  const before = hf.h.slice();
  for (let x = -90; x <= 90; x += 1) roadStamp(hf, sf, x, 0, 3.0, before, null);
  for (let j = 0; j < hf.verts; j++) for (let i = 0; i < hf.verts; i++) if (Math.abs(hf.wx(i) - 40) < 4 && Math.abs(hf.wz(j)) > 6) sf.features[j * hf.verts + i] |= FEATURE.WATER;
  const f = new RoadField(hf, sf), S = placeRoadside(hf, sf, f).filter(s => s.kind === 'guardrail');
  const nearWater = S.filter(s => Math.abs(s.x0 - 40) < 16).length, away = S.filter(s => s.x0 < -20 && s.x0 > -52).length;
  check(nearWater >= 10, `crash barriers on the approach to the water (${nearWater} sections within 16 units)`);
  check(nearWater > away, `more there than on a plain straight of the same length (${away})`);
}

// ---------- the sample map ----------
{
  const m = await deserializeMap(JSON.parse(readFileSync(new URL('../maps/sample.json', import.meta.url), 'utf8')));
  const f = new RoadField(m.hf, m.surface);
  const L = c => f.lines.filter(l => l.cls === c);
  const len = ls => ls.reduce((s, l) => s + l.pts.length * 0.5, 0);
  check(len(L(ROAD_CLASS.MAIN)) > 150 && len(L(ROAD_CLASS.ROAD)) > 100 && len(L(ROAD_CLASS.TRACK)) > 80,
    `the sample map has a main road (${len(L(ROAD_CLASS.MAIN)).toFixed(0)} units), country roads (${len(L(ROAD_CLASS.ROAD)).toFixed(0)}) and dirt tracks (${len(L(ROAD_CLASS.TRACK)).toFixed(0)})`);
  const S = placeRoadside(m.hf, m.surface, f), kinds = new Set(S.map(s => s.kind));
  check(kinds.has('guardrail') && kinds.has('fence') && kinds.has('wire'), `fences and barriers along its roads (${S.length} sections: ${[...kinds].join(', ')})`);
  const br = m.buildings.find(b => b.type === 'bridge');
  check(br && br.width > 5.5, `its bridge is as wide as the highway it carries (${br?.width})`);
  const again = await deserializeMap(JSON.parse(JSON.stringify(await serializeMap({ ...m, name: 'x' }))));
  check(again.buildings.find(b => b.type === 'bridge').width === br.width, 'a bridge keeps its width through a map file');
  // Its roads stay connected to cliffs-free sides (no ditch dug a cliff).
  m.surface.findCliffs();
  let cl = 0;
  for (let k = 0; k < m.surface.cliff.length; k++) if (m.surface.cliff[k] && f.s[k] > -2.5 && f.w[k] >= ROADS.thin) cl++;
  check(cl === 0, `no cliff beside any road (${cl} cliff samples within 2.5 units)`);
}

done();
