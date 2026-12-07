// Cliffs, biomes and random maps (v38; sharp cliff edges v64). Checks: ground raised steep enough to turn grey becomes a cliff, which
// nothing can cross (paths go round); river banks and road sides never become cliffs; in a match craters make no
// new cliffs, but blasting a cliff wears it away; cliffs are grey and steep ground that isn't a cliff is not; the
// sample map's HQs and capture points are joined up; the biome brushes paint desert / rocky / industrial over grass
// (not over roads) and save in the map; random maps differ by seed, repeat for the same seed and are crossable.
// Run: node tests/cliffs-unit.mjs
import { readFileSync } from 'node:fs';
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface, SURFACE, FEATURE, CLIFF } from '../src/terrain/surface.js';
import { NavGrid, NAV_CLASSES } from '../src/nav/navgrid.js';
import { PathFinder } from '../src/nav/pathfinding.js';
import { Damage } from '../src/combat/damage.js';
import { deserializeMap, serializeMap } from '../src/maps/format.js';
import { randomMap } from '../src/maps/random.js';
import { applyBrush } from '../editor/tools/terrain.js';
import { biomeStamp, roadStamp, riverStamp } from '../editor/tools/features.js';
import { TERRAIN, MAP_SIZE } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
const L = NAV_CLASSES.length - 1;
const newHf = () => new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
const count = a => a.reduce((s, v) => s + v, 0);
const grey = c => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
// Is (bx, bz) reachable from (ax, az) for class c? (4-way flood over passable cells)
function joined(nav, c, ax, az, points) {
  const n = nav.n, cost = nav.cost[c], seen = new Uint8Array(n * n), st = [nav.idx(ax, az)];
  seen[st[0]] = 1;
  while (st.length) {
    const k = st.pop(), i = k % n, j = (k - i) / n;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, q = b * n + a;
      if (a < 0 || b < 0 || a >= n || b >= n || seen[q] || cost[q] === Infinity) continue;
      seen[q] = 1; st.push(q);
    }
  }
  return points.map(p => !!seen[nav.idx(p.x, p.z)]);
}

// ---------- raising ground until it turns grey makes a cliff (editor: live cliffs) ----------
{
  const hf = newHf(), sf = new Surface(hf);
  sf.cliffsLocked = false;
  sf.findCliffs();
  check(count(sf.cliff) === 0, 'flat ground has no cliffs');
  // A gentle hill first: steep-ish but not grey.
  for (let k = 0; k < 10; k++) applyBrush(hf, 'raise', 0, 0, { radius: 20, strength: 0.5, dt: 0.1 });
  const gentle = Math.max(...[...Array(40)].map((_, k) => hf.slopeAt(-20 + k, 0)));
  check(gentle < CLIFF.slope && count(sf.cliff) === 0, `a gentle hill (steepest ${gentle.toFixed(2)}) is not a cliff`);
  // Keep raising with a small brush: a steep spire.
  for (let k = 0; k < 60; k++) applyBrush(hf, 'raise', 0, 0, { radius: 8, strength: 1, dt: 0.1 });
  const n = count(sf.cliff);
  check(n > 50, `raising it into a steep peak makes cliffs (${n} samples, steeper than ${CLIFF.slope})`);
  // Cliff samples are drawn grey; steep ground that isn't a cliff isn't.
  let cliffGrey = 0, cliffN = 0, steepGrey = 0, steepN = 0;
  const c = [0, 0, 0];
  for (let j = 0; j < hf.verts; j++) for (let i = 0; i < hf.verts; i++) {
    const k = j * hf.verts + i, s = sf.slopeAt(i, j);
    if (sf.cliff[k]) { cliffGrey += grey(sf.colorAt(i, j, s, hf.h[k], c)); cliffN++; }
    else if (s > 0.55 && s < CLIFF.slope) { steepGrey += grey(sf.colorAt(i, j, s, hf.h[k], c)); steepN++; }
  }
  check(cliffN && cliffGrey / cliffN < 0.05, `cliffs are grey rock (colour spread ${(cliffGrey / cliffN).toFixed(3)})`);
  check(steepN && steepGrey / steepN > 0.12, `steep ground short of a cliff is earth or warm rock, not grey (colour spread ${(steepGrey / steepN).toFixed(3)})`);
  // Nothing crosses it: a path from one side to the other goes round.
  const nav = new NavGrid({ hf, surface: sf }), pf = new PathFinder(nav);
  const blocked = NAV_CLASSES.every((_, c) => nav.costAt(c, 0, 5) === Infinity || nav.costAt(c, 5, 0) === Infinity);
  check(blocked, 'cliffs are impassable for every class');
  const p = pf.find(0, -30, 0, 30, 0);
  const crossed = p.points.some(q => sf.cliffAt(q.x, q.z));
  check(p.reached && !crossed, `a Light Mech's path goes round the cliffs (${p.points.length} waypoints, none on a cliff)`);
  // Flattening it again takes the cliff away.
  for (let k = 0; k < 40; k++) applyBrush(hf, 'flatten', 0, 0, { radius: 24, strength: 1, dt: 0.2, target: 0 });
  check(count(sf.cliff) < n / 10, `flattening it back down removes the cliffs (${n} -> ${count(sf.cliff)})`);
}

// ---------- no cliffs on river banks or beside roads ----------
{
  const hf = newHf(), sf = new Surface(hf);
  sf.cliffsLocked = false;
  hf.generate(() => 2);
  const before = Float32Array.from(hf.h);
  for (let z = -60; z <= 60; z += 1) riverStamp(hf, sf, 0, z, 6, before);
  const bankSteep = Math.max(...[...Array(30)].map((_, k) => hf.slopeAt(-15 + k, 0)));
  const bankCliffs = count(sf.cliff.filter((v, k) => v && Math.abs(hf.wz(Math.floor(k / hf.verts))) < 50));
  check(bankSteep > CLIFF.slope && bankCliffs === 0, `a river's steep banks (${bankSteep.toFixed(2)}) are not cliffs (${bankCliffs})`);
  // A road cut into a steep slope: no cliff on the road or its sides.
  const hf2 = newHf(), sf2 = new Surface(hf2);
  sf2.cliffsLocked = false;
  hf2.generate((x) => Math.max(0, Math.min(20, x)));          // a 1:1 slope from x 0 to 20
  sf2.findCliffs();
  const had = count(sf2.cliff);
  const b2 = Float32Array.from(hf2.h);
  for (let z = -40; z <= 40; z += 1) roadStamp(hf2, sf2, 10, z, 2, b2, null);
  const onRoad = [...Array(81)].filter((_, k) => sf2.cliffAt(10, -40 + k)).length;
  check(had > 0 && onRoad === 0, `a 1:1 slope is a cliff (${had} samples), but not where a road runs over it`);
}

// ---------- in a match: craters make no new cliffs; blasting a cliff wears it away ----------
{
  const hf = newHf(), sf = new Surface(hf);
  hf.generate((x) => (x > 20 ? 1.4 * Math.min(2.5, x - 20) : 0));     // a low cliff at x 20..22.5, 3.5 high (since v64 a
                                                                       // taller one is sheer: shells can't wear that below a cliff)
  sf.findCliffs();                                                       // (locked: a match)
  const c0 = count(sf.cliff);
  const dmg = new Damage({ hf, surface: sf });
  for (let k = 0; k < 12; k++) dmg.explode(-40 + (k % 4) * 6, -30 + Math.floor(k / 4) * 6, 'shell');
  const flatCliffs = count(sf.cliff.filter((v, k) => v && hf.wx(k % hf.verts) < 0));
  check(c0 > 0 && flatCliffs === 0, `shell craters on open ground make no cliffs (${flatCliffs})`);
  for (let k = 0; k < 120; k++) dmg.explode(21.25 + (k % 3) - 1, -2 + (k % 5), 'shell', hf.heightAt(21.25, 0));
  const near = (a) => count(a.filter((v, k) => v && Math.abs(hf.wx(k % hf.verts) - 21.25) < 3 && Math.abs(hf.wz(Math.floor(k / hf.verts))) < 2));
  const before = new Uint8Array(sf.cliff.length);
  const hf3 = newHf(), sf3 = new Surface(hf3); hf3.generate((x) => (x > 20 ? 1.4 * Math.min(2.5, x - 20) : 0)); sf3.findCliffs();
  check(near(sf.cliff) < near(sf3.cliff), `120 shells on one spot of a cliff wear it away there (${near(sf3.cliff)} -> ${near(sf.cliff)} cliff samples)`);
  void before;
}

// ---------- sharp cliff edges (v64): a level top edge and a near-vertical face, not a rounded shoulder ----------
{
  // A round hill steep enough in the middle of its side to be a cliff (David's "present" sketch).
  const hf = newHf(), sf = new Surface(hf), R = 14, A = 8;
  const hill = (x, z) => { const d = Math.hypot(x, z); return d < R ? A * 0.5 * (1 + Math.cos(Math.PI * d / R)) : 0; };
  hf.generate(hill);
  const prof = [], at = x => hf.heightAt(x, 0);
  const raw = Float32Array.from(hf.h);
  sf.findCliffs();
  check(hf.h.every((v, k) => v === raw[k]), 'loading a map never reshapes its cliffs');
  sf.cliffsLocked = false;                             // (the editor: a stroke over the hill)
  const all = [0, 0, hf.verts - 1, hf.verts - 1];
  sf.sharpen(...all);
  for (let x = 0; x <= 16; x += 0.5) prof.push(at(x));
  let face = 0, faceAt = 0;
  for (let k = 1; k < prof.length; k++) { const s = (prof[k - 1] - prof[k]) / 0.5; if (s > face) { face = s; faceAt = k * 0.5; } }
  const shelf = prof.filter((h, k) => k * 0.5 > faceAt - 4 && k * 0.5 < faceAt - 0.75), foot = prof.filter((h, k) => k * 0.5 > faceAt + 0.75 && k * 0.5 < faceAt + 4);
  const spread = a => Math.max(...a) - Math.min(...a);
  check(face > 5, `the cliff on a round hill becomes a sheer face (steepest ${face.toFixed(1)}:1 at ${faceAt} from the top; it was ${(A * Math.PI / 2 / R).toFixed(2)}:1)`);
  check(spread(shelf) < 0.15 && spread(foot) < 0.4 && Math.min(...shelf) - Math.max(...foot) > 6, `with a level top edge above it (${prof.slice(0, 33).map(h => h.toFixed(1)).filter((_, k) => k % 2 === 0).join(' ')})`);
  check(prof.every((h, k) => k === 0 || h <= prof[k - 1] + 0.12), 'and the ground still falls all the way down (no ridge or dip at the top or foot)');
  const snap = Float32Array.from(hf.h);
  sf.sharpen(...all);
  check(hf.h.every((v, k) => v === snap[k]), 'another stroke over it leaves the sharp cliff as it is');
  const hf2 = newHf(), sf2 = new Surface(hf2);
  hf2.generate((x, z) => hill(x, z) * 0.85);
  sf2.cliffsLocked = false;
  sf2.sharpen(...all);
  check(count(sf2.cliff) === 0 && hf2.h.every((v, k) => Math.abs(v - hill(hf2.wx(k % hf2.verts), hf2.wz(Math.floor(k / hf2.verts))) * 0.85) < 1e-4), 'a hill just short of a cliff is left as it is');
  // In a match (locked) cliffs aren't reshaped as they wear.
  const hf3 = newHf(), sf3 = new Surface(hf3);
  hf3.h.set(hf.h); sf3.findCliffs(); sf3.lockCliffs();
  const hf4 = newHf(), sf4 = new Surface(hf4);          // (a twin that can never reshape cliffs)
  hf4.h.set(hf3.h); sf4.cliff.set(sf3.cliff); sf4.lockCliffs(); sf4.sharpenCliffs = () => null;
  let calls = 0;
  const sharpen = sf3.sharpenCliffs.bind(sf3);
  sf3.sharpenCliffs = (...a) => { calls++; return sharpen(...a); };
  new Damage({ hf: hf3, surface: sf3 }).explode(faceAt, 0, 'shell');
  new Damage({ hf: hf4, surface: sf4 }).explode(faceAt, 0, 'shell');
  let diff = 0;
  for (let k = 0; k < hf3.h.length; k++) if (hf3.h[k] !== hf4.h[k]) diff++;
  check(calls === 0 && diff === 0, `in a match a shell on the cliff only digs its crater (nothing else is reshaped; ${diff} samples differ)`);
}
// ---------- the editor: a Raise stroke that makes a cliff gives it sharp edges when the finger lifts ----------
{
  const hf = newHf(), sf = new Surface(hf);
  sf.cliffsLocked = false;
  for (let k = 0; k < 120; k++) applyBrush(hf, 'raise', 0, 0, { radius: 12, strength: 1, dt: 1 / 60 });
  const br = hf.rect(0, 0, 12);
  sf.sharpen(br.i0, br.j0, br.i1, br.j1);                // (the finger lifts)
  const top0 = hf.heightAt(0, 0), mesa = [1, 2, 3, 4, 5].every(x => Math.abs(hf.heightAt(x, 0) - top0) < 0.5 && Math.abs(hf.heightAt(0, x) - top0) < 0.5);
  let face = 0;
  for (let x = 0; x < 13; x += 0.5) face = Math.max(face, (hf.heightAt(x, 0) - hf.heightAt(x + 0.5, 0)) / 0.5);
  const top = hf.heightAt(0, 0);
  check(top > 8 && face > 5 && count(sf.cliff) > 100, `two seconds of the Raise brush, then the finger lifts: a ${top.toFixed(1)}-high mound with a sheer cliff round it (steepest ${face.toFixed(1)}:1, ${count(sf.cliff)} cliff samples)`);
  check(mesa, `with a level top (${[0, 2, 4, 6, 8, 10, 12].map(x => hf.heightAt(x, 0).toFixed(1)).join(' ')})`);
  const hfR = newHf(), sfR = new Surface(hfR);
  hfR.generate(() => 0);
  sfR.base.fill(SURFACE.ROAD);
  sfR.cliffsLocked = false;
  for (let k = 0; k < 120; k++) applyBrush(hfR, 'raise', 0, 0, { radius: 12, strength: 1, dt: 1 / 60 });
  sfR.sharpen(br.i0, br.j0, br.i1, br.j1);
  let faceR = 0;
  for (let x = 0; x < 13; x += 0.5) faceR = Math.max(faceR, (hfR.heightAt(x, 0) - hfR.heightAt(x + 0.5, 0)) / 0.5);
  const brushSlope = hfR.heightAt(0, 0) * Math.PI / 24;   // (the brush's own cosine slope)
  check(faceR < brushSlope * 1.1 && count(sfR.cliff) === 0, `the same mound raised on road keeps the brush's smooth slope (steepest ${faceR.toFixed(1)}:1, brush ${brushSlope.toFixed(1)}:1: no cliff there)`);
}

// ---------- the sample map ----------
{
  const m = await deserializeMap(JSON.parse(readFileSync(new URL('../maps/sample.json', import.meta.url), 'utf8')));
  m.surface.findCliffs();
  const n = count(m.surface.cliff), V = m.hf.verts;
  let wet = 0, road = 0;
  for (let k = 0; k < n * 0 + V * V; k++) if (m.surface.cliff[k]) { if (m.surface.features[k] & FEATURE.WATER) wet++; if (m.surface.base[k] === SURFACE.ROAD) road++; }
  check(n > 1000 && wet === 0 && road === 0, `sample map: its mountains have cliffs (${n} samples), none in the river or on roads`);
  const nav = new NavGrid({ hf: m.hf, surface: m.surface });
  const pts = [m.markers.enemyHQ, ...m.markers.capturePoints];
  const ok = NAV_CLASSES.map((_, c) => joined(nav, c, m.markers.playerHQ.x, m.markers.playerHQ.z, pts).every(Boolean));
  check(ok.every(Boolean), `sample map: the HQs and every capture point are still joined up for every class (${ok})`);
}

// ---------- biomes ----------
{
  const hf = newHf(), sf = new Surface(hf);
  hf.generate(() => 0);
  sf.paint(30, 0, 3, SURFACE.ROAD);
  const types = [[SURFACE.DESERT, -40], [SURFACE.ROCKY, 0], [SURFACE.INDUSTRIAL, 40]];
  for (const [t, x] of types) biomeStamp(hf, sf, x, 0, 12, t);
  const at = (x, z) => sf.base[hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z)))];
  check(types.every(([t, x]) => at(x, 0) === t && at(x + 9, 3) === t), 'the biome brushes paint desert, rocky and industrial ground');
  check(at(30, 0) === SURFACE.ROAD, 'they leave roads alone');
  const c = [0, 0, 0], avg = (x) => { const s = [0, 0, 0]; for (let k = 0; k < 40; k++) { sf.colorAt(Math.round(hf.gx(x - 4 + (k % 8))), Math.round(hf.gz(-4 + (k >> 3))), 0, 0, c); s[0] += c[0] / 40; s[1] += c[1] / 40; s[2] += c[2] / 40; } return s; };
  const grass = avg(-100), desert = avg(-40), rocky = avg(0), ind = avg(40);
  const f = a => a.map(v => v.toFixed(2)).join(' ');
  check(desert[0] > grass[0] + 0.2 && desert[0] > desert[2] + 0.2, `desert is sandy (${f(desert)} vs grass ${f(grass)})`);
  check(grey(rocky) < 0.12 && rocky[1] < grass[1], `rocky ground is grey-brown stone (${f(rocky)})`);
  check(grey(ind) < 0.06, `industrial ground is grey concrete (${f(ind)})`);
  biomeStamp(hf, sf, -40, 0, 6, SURFACE.GRASS);
  check(at(-40, 0) === SURFACE.GRASS && at(-40 + 10, 0) === SURFACE.DESERT, 'the Grass brush paints a biome back to grass');
  const back = await deserializeMap(JSON.parse(JSON.stringify(await serializeMap({ name: 'b', hf, surface: sf, markers: { playerHQ: null, enemyHQ: null, capturePoints: [] }, trees: [], buildings: [], meta: {} }))));
  check(back.surface.base.every((v, k) => v === sf.base[k]), 'biomes are saved in the map file');
}

// ---------- random maps ----------
{
  const t0 = performance.now();
  const a = randomMap(12345), ms = performance.now() - t0, b = randomMap(12345), c = randomMap(999);
  check(a.hf.h.every((v, k) => v === b.hf.h[k]) && a.trees.length === b.trees.length, 'the same seed gives the same map');
  check(!a.hf.h.every((v, k) => v === c.hf.h[k]), 'another seed gives a different map');
  let maxH = 0; for (const h of a.hf.h) maxH = Math.max(maxH, h);
  check(maxH > 10 && count(a.surface.cliff) > 500, `it has hills and mountains (highest ${maxH.toFixed(1)}) with cliffs (${count(a.surface.cliff)} samples)`);
  const dense = a.surface.features.filter(f => f & FEATURE.FOREST).length;
  check(a.trees.length > 300 && dense > 1000, `and forests (${a.trees.length} trees)`);
  check(a.markers.playerHQ && a.markers.enemyHQ && a.markers.capturePoints.length >= 3, `both HQs and ${a.markers.capturePoints.length} capture points are placed`);
  check(ms < 3000, `it takes ${ms.toFixed(0)} ms here`);
  let allJoined = true, onCliff = 0;
  for (let s = 1; s <= 12; s++) {
    const m = randomMap(s * 7717), nav = new NavGrid({ hf: m.hf, surface: m.surface });
    const pts = [m.markers.enemyHQ, ...m.markers.capturePoints];
    for (let c = 0; c < NAV_CLASSES.length; c++) if (!joined(nav, c, m.markers.playerHQ.x, m.markers.playerHQ.z, pts).every(Boolean)) allJoined = false;
    onCliff += m.trees.filter(t => m.surface.cliffAt(t.x, t.z)).length;
  }
  check(allJoined, '12 random maps: every class can reach the enemy HQ and all capture points from the player HQ');
  check(onCliff === 0, 'no trees grow on cliffs');
}
done();
