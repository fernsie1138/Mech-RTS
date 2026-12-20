// The Industrial set (v138, src/world/industrial.js): every blueprint is sound (supports in range, finite sizes,
// structural parts, a link height); the works blocks have storeys Infantry climb and that collapse; the houses
// and blocks take squads; blasts break them down to rubble; lit pieces are drawn lit; links (catwalk, conduit,
// pipe gantry) planned between two buildings meet their walls, stand on legs to the ground, don't block movement or
// sight under them, break up, and keep their legs in a map file. Run: node tests/industrial-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings, blueprint, BUILDING_NAMES, BUILDING_TYPES, planLink, BUILDING_DAMAGE } from '../src/world/buildings.js';
import { INDUSTRIAL, IND_BLOCKS, LINKS, LINK, linkLegs } from '../src/world/industrial.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { serializeMap, deserializeMap } from '../src/maps/format.js';
import { TERRAIN, MAP_SIZE, INFANTRY } from '../src/config.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world(buildings, fn = () => 0) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(fn);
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

// ---------- every blueprint ----------
for (const t of [...INDUSTRIAL, ...LINKS]) {
  const bp = blueprint({ type: t, x: 5, z: 7, rot: 0.3, len: 16, y: 4, legs: [4, 4, 4] });
  const bad = bp.pieces.filter(p => p.supports.some(k => k < 0 || k >= bp.pieces.length) || [p.x, p.y, p.z, p.sx, p.sy, p.sz].some(v => !Number.isFinite(v) || Number.isNaN(v)));
  const top = Math.max(...bp.pieces.filter(p => p.structural).map(p => p.y + p.sy / 2));
  check(BUILDING_TYPES.includes(t) && BUILDING_NAMES[t] && !bad.length && bp.pieces.some(p => p.structural) && Number.isFinite(bp.link) && bp.pieces.some(p => p.role === 'glow'),
    `${BUILDING_NAMES[t]} (${t}): ${bp.pieces.length} pieces, sound, structural parts up to ${top.toFixed(1)}, links meet it at ${bp.link.toFixed(1)}, lit parts`);
}
const low = ['ihouse1', 'ihouse2', 'ihouse3', 'ihouse4', 'ihouse5'].map(t => Math.max(...blueprint({ type: t, x: 0, z: 0 }).pieces.filter(p => p.structural && p.role !== 'leg' && p.role !== 'tank').map(p => p.y + p.sy / 2)));
const frontier = Math.max(...blueprint({ type: 'house', x: 0, z: 0 }).pieces.filter(p => !p.detail).map(p => p.y + p.sy / 2));
check(low.every(h => h < frontier), `the industrial houses are lower than the Frontier House (${low.map(h => h.toFixed(1)).join(', ')} against ${frontier.toFixed(1)})`);
for (const t of INDUSTRIAL.filter(t => !['itanks', 'ireactor'].includes(t))) check(INFANTRY.capacity[t] > 0, `  ${BUILDING_NAMES[t]} takes ${INFANTRY.capacity[t]} squads`);
check(!INFANTRY.capacity.itanks && !INFANTRY.capacity.ireactor && LINKS.every(t => !INFANTRY.capacity[t]), 'the tank farm, fusion core and links take none');

// ---------- works blocks: storeys, climbing, collapse ----------
for (const [t, n] of IND_BLOCKS.map((t, k) => [t, k + 2])) {
  const bp = blueprint({ type: t, x: 0, z: 0 });
  check(bp.storeys.length === n && new Set(bp.pieces.map(p => p.storey)).size === n, `${BUILDING_NAMES[t]}: ${n} storeys, every piece tagged`);
}
{
  const w = world([{ type: 'iblock3', x: 0, z: 0, rot: 0 }]), U = w.units, B = w.buildings, b = B.list[0];
  const a = U.spawn('infantry', 0, 0, -16), c = U.spawn('infantry', 0, 3, -16);
  U.enter([a, c], 0); w.run(25);
  U.climb([c], 1); U.climb([c], 1);
  check(a.garrison === 0 && c.garrison === 0 && c.floor === 2, `two squads go into the process plant; one climbs to the 3rd storey (${c.floor + 1})`);
  for (let i = b.first; i < b.first + b.count; i++) { const p = B.pieces[i]; if (p.alive && p.storey === 1 && p.structural) B._destroy(i, p.px, p.py, p.pz); }
  B._settle(b);
  for (let k = 0; k < 10; k++) w.run(0.1);
  check(b.collapsedAt === 1 && !c.alive && a.alive, 'its 2nd storey blown away: the storeys above collapse, the squad up there dies, the one below lives');
}

// ---------- blasts break them down ----------
for (const t of ['ihouse1', 'ihouse3', 'ihouse5', 'iblock2', 'ihall', 'itanks', 'ireactor']) {
  const w = world([{ type: t, x: 0, z: 0, rot: 0 }]), B = w.buildings, b = B.list[0];
  let shots = 0;
  while (b.state !== 'rubble' && shots < 400) { const k = shots++ * 2.4; B.blast(Math.cos(k) * 4, 1.5 + (shots % 4), Math.sin(k) * 4, BUILDING_DAMAGE.shell); B._takeRubble(); }
  check(b.state === 'rubble', `${BUILDING_NAMES[t]}: shells bring it down to rubble (${shots} hits)`);
}

// ---------- links ----------
{
  const hill = (x, z) => x > 20 ? 1.5 : 0;     // the far building stands higher
  const defs = [{ type: 'iblock2', x: -14, z: 0, rot: 0 }, { type: 'iblock3', x: 22, z: 2, rot: Math.PI / 2 }];
  const w0 = world(defs, hill), ys = w0.buildings.list.map(b => b.y);
  const L = planLink(w0.hf, 'icatwalk', { ...defs[0], y: ys[0] }, { ...defs[1], y: ys[1] });
  const want = Math.min(ys[0] + blueprint(defs[0]).link, ys[1] + blueprint(defs[1]).link);
  check(!L.error && Math.abs(L.y - want) < 0.02, `a catwalk between a works block and a process plant: its deck at the lower link height (${L.y}), ${L.len} long`);
  const ux = Math.cos(L.rot), uz = -Math.sin(L.rot), A = { x: L.x - ux * L.len / 2, z: L.z - uz * L.len / 2 }, Bd = { x: L.x + ux * L.len / 2, z: L.z + uz * L.len / 2 };
  check(Math.abs(A.x - (-14 + 5)) < 0.3 && Bd.x < 22 - 4.4 && Bd.x > 22 - 5, `its ends meet the walls (x ${A.x.toFixed(2)} and ${Bd.x.toFixed(2)})`);
  const xs = linkLegs('icatwalk', L.len);
  check(L.legs.length === xs.length && L.legs.every((h, k) => Math.abs(h - (L.y - hill(L.x + ux * xs[k], 0))) < 0.02) && xs.length - 1 >= Math.ceil((L.len - 1.2) / LINK.span.icatwalk),
    `it stands on ${L.legs.length} legs, each down to the ground under it (${L.legs.join(', ')})`);
  check(planLink(w0.hf, 'iconduit', defs[0], defs[0]).error === 'same' && planLink(w0.hf, 'iconduit', defs[0], { type: 'iblock2', x: -2, z: 0 }).error === 'short'
    && planLink(w0.hf, 'iconduit', defs[0], { type: 'ihouse1', x: 90, z: 0 }).error === 'long', 'no link to itself, to a building too close, or one too far (60)');

  const w = world([...defs, L], hill), B = w.buildings, link = B.list[2];
  const mid = { x: L.x + ux * 2.2, z: L.z + uz * 2.2 };
  check(!B.blockedAt(mid.x, mid.z, 0.3) && B.topAt(mid.x, mid.z) === -Infinity, 'under the catwalk: open ground (it blocks no movement or sight)');
  const legI = B.pieces.findIndex(p => p.b === 2 && p.role === 'pillar');
  check(legI >= 0 && Math.abs(B.pieces[legI].py - B.pieces[legI].sy / 2 - w.hf.heightAt(B.pieces[legI].px, B.pieces[legI].pz)) < 0.05, 'its legs reach the ground');
  // A unit walks under it from one side to the other.
  const u = w.units.spawn('assault', 0, mid.x - uz * 12, mid.z + ux * 12);
  w.units.order([u], 'move', mid.x + uz * 12, mid.z - ux * 12); w.run(25);
  check(Math.hypot(u.x - (mid.x + uz * 12), u.z - (mid.z - ux * 12)) < 2.5, `a Heavy Mech walks under it to the other side (${Math.hypot(u.x - (mid.x + uz * 12), u.z - (mid.z - ux * 12)).toFixed(1)} off)`);
  let shots = 0;
  while (link.state !== 'rubble' && shots < 200) { shots++; B.blast(L.x + ux * (shots % 9 - 4) * 2, L.y, L.z + uz * (shots % 9 - 4) * 2, BUILDING_DAMAGE.shell); B._takeRubble(); }
  check(link.state === 'rubble', `shells bring the catwalk down (${shots} hits)`);

  // Map files keep it.
  const json = JSON.parse(JSON.stringify(await serializeMap({ name: 'L', hf: w0.hf, surface: w0.surface, markers: { playerHQ: { x: 0, z: -100 }, enemyHQ: { x: 0, z: 100 }, capturePoints: [] }, trees: [], buildings: [...defs, L], meta: {} })));
  const back = await deserializeMap(json), bl = back.buildings.find(d => d.type === 'icatwalk');
  check(bl && bl.legs.length === L.legs.length && Math.abs(bl.y - L.y) < 1e-3 && Math.abs(bl.len - L.len) < 1e-3, 'a map file keeps the link: its length, deck height and legs');
}
for (const t of LINKS) {
  const bp = blueprint({ type: t, x: 0, z: 0, len: 25, y: 5, legs: linkLegs(t, 25).map(() => 5) });
  check(bp.footprint.hw === 12.5 && Math.abs(bp.footprint.hd - (LINK.width[t] / 2 + 0.2)) < 1e-9 && bp.pieces.filter(p => p.role === 'pillar').length >= linkLegs(t, 25).length,
    `${BUILDING_NAMES[t]}: runs its whole length (25) on ${linkLegs(t, 25).length} supports`);
}

done();
