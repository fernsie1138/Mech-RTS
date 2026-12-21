// Mobile Infantry (v113): Infantry's stats but ⚡200 and BV 3, a Human unit made at the Barracks only once researched
// (⚡500 since v141, at a Research Lab), squads of 5 (6 with the Squad Size research), its own variants. Jump: an arc to a spot
// at most JUMP.range away, over a river, no shooting or orders in the air, then a recharge. Run: node tests/minf-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface, FEATURE } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Match } from '../src/game/match.js';
import { TERRAIN, MAP_SIZE, UNIT_TYPES, UNIT_KEYS, FACTIONS, PRODUCER, RESEARCH, JUMP, VARIANT } from '../src/config.js';
import { addResearch, clearResearch } from '../src/game/research.js';
import { addVariant, clearVariants } from '../src/units/variants.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
// A flat map with a river across it (along x) at |z| <= 5, 3 deep: nobody walks across.
function world() {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate((x, z) => (Math.abs(z) <= 5 ? -3 : Math.abs(z) <= 6.5 ? -3 + 3 * (Math.abs(z) - 5) / 1.5 : 0));
  const surface = new Surface(hf);
  for (let j = 0; j < hf.verts; j++) for (let i = 0; i < hf.verts; i++) if (Math.abs(hf.wz(j)) <= 5.5) surface.features[j * hf.verts + i] |= FEATURE.WATER;
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings([], hf) };
  surface.findCliffs();
  w.nav = new NavGrid(w);
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 5);
  w.match = new Match(w.units, { playerHQ: { x: -60, z: 100 }, enemyHQ: { x: -60, z: -100 }, capturePoints: [] }, { faction: 'insectoid' });
  w.nav.flush();
  w.run = (secs, until = () => false) => {
    let t = 0;
    for (; t < secs && !until(); t += 1 / 30) { w.nav.update(); w.damage.update(1 / 30); w.movers.step(1 / 30); w.units.step(1 / 30); }
    return t;
  };
  return w;
}

// ---------- the unit ----------
{
  const I = UNIT_TYPES.infantry, M = UNIT_TYPES.minf;
  const diff = Object.keys(I).filter(k => !['name', 'short', 'cost', 'bv'].includes(k) && JSON.stringify(I[k]) !== JSON.stringify(M[k]));
  check(!diff.length && M.cost === 200 && M.bv === 3 && M.squad === 5, `Mobile Infantry has Infantry's stats${diff.length ? ' (not ' + diff + ')' : ''}, but ⚡200 and BV 3, squads of 5`);
  check(M.jump && M.research === 'mobileinf' && RESEARCH.mobileinf.cost === 500 && RESEARCH.mobileinf.unlock && !UNIT_TYPES.mobileinf, 'it jumps, and needs the Mobile Infantry research (⚡500, v141; was 1500)');
  check(PRODUCER.minf === 'barracks' && UNIT_KEYS.includes('minf') && FACTIONS.human.units.includes('minf') && !FACTIONS.insectoid.units.includes('minf'), 'a Human unit from the Barracks (the Insectoids have none)');
  check(VARIANT.infantry.includes('minf'), 'it can have its own variants (the Barracks designer)');
}

// ---------- locked until researched ----------
{
  clearResearch(0);
  const w = world(), m = w.match;
  w.units.addStructure('barracks', 0, -40, 60, 1);
  m.teams[0].credits = 2000;
  check(m.canMake(0, 'infantry') && !m.canMake(0, 'minf'), 'with Barracks: Infantry can be made, Mobile Infantry not yet');
  check(m.enqueue(0, 'minf') === 'research', `ordering one is refused: research it first (${m.enqueue(0, 'minf')})`);
  addResearch(0, 'mobileinf');
  check(m.canMake(0, 'minf') && m.enqueue(0, 'minf') === true, 'researched: it can be made');
  check(!m.canMake(1, 'minf'), 'not by the Insectoids');
}

// ---------- squad size and variants ----------
{
  clearResearch(0);
  const w = world();
  const a = w.units.spawn('minf', 0, 20, 30);
  check(a.soldiers === 5 && a.hp === 500 && a.t.infantry, `a squad of 5, strength 500 (${a.soldiers}, ${a.hp})`);
  addResearch(0, 'squad6');
  const b = w.units.spawn('minf', 0, 25, 30);
  check(b.soldiers === 6 && b.hp === 600 && b.weapons.length === 6, `after Squad Size: 6 soldiers, strength 600, 6 rifles (${b.soldiers}, ${b.hp}, ${b.weapons.length})`);
  check(w.units.grow(a) && a.t.squad === 6, 'an older squad grows to 6 at a supply point');
  clearVariants?.(0);
  const v = addVariant(0, 'minf', { loadout: ['lmg', 'atm'] });
  check(v && !v.error && UNIT_TYPES[v.key || v]?.jump, `a Mobile Infantry variant (LMG + AT) jumps too (${JSON.stringify(v).slice(0, 80)})`);
  const bad = addVariant(0, 'minf', { loadout: ['ac20'] });
  check(!bad || bad.error, 'a vehicle weapon is refused');
  clearResearch(0);
}

// ---------- the jump ----------
{
  const w = world(), U = w.units;
  const a = U.spawn('minf', 0, 30, 30), g = U.spawn('infantry', 0, 40, 30);
  w.run(0.5);
  check(!w.nav.passable(0, 30, 0), 'the river can\'t be walked');
  const r = U.jump([a, g], 30, -30);           // 60 away: as far as it can (40)
  check(r.sent.length === 1 && r.sent[0] === a && !!a.jump, 'Jump: the Mobile Infantry squad takes off (plain Infantry can\'t)');
  const land = { x: a.jump.x1, z: a.jump.z1 };
  check(Math.abs(Math.hypot(land.x - 30, land.z - 30) - JUMP.range) < 1.5 && land.z < -5, `a tap 60 away: it lands ${Math.hypot(land.x - 30, land.z - 30).toFixed(1)} away, across the river (z ${land.z.toFixed(1)})`);
  U.order([a], 'move', 60, 30);
  let top = 0, shot = false, badPos = false;
  const fl = w.run(10, () => { top = Math.max(top, a.y); if (a.target) shot = true; if (!Number.isFinite(a.x + a.y + a.z)) badPos = true; return !a.jump; });
  check(fl > 1.5 && fl < 4, `the flight takes ${fl.toFixed(2)} s`);
  check(top > 8, `it flies in an arc (${top.toFixed(1)} up at the top)`);
  check(!badPos && !shot, 'no bad positions, no targets in the air');
  check(Math.hypot(a.x - land.x, a.z - land.z) < 0.6 && Math.abs(a.y - w.hf.heightAt(a.x, a.z)) < 0.6, `it lands where planned, on the ground (${a.x.toFixed(1)}, ${a.z.toFixed(1)})`);
  check(w.movers.list.includes(a.mover) && a.order === 'idle', 'back on its feet (the move order given in the air was ignored)');
  check(a.jumpCool === JUMP.cooldown, `the jump packs recharge (${a.jumpCool} s)`);
  const r2 = U.jump([a], 30, -40);
  check(!r2.sent.length && r2.wait > 9, `a second jump at once waits (${r2.wait.toFixed(1)} s)`);
  U.order([a], 'move', land.x + 6, land.z - 4);
  const t = w.run(8, () => Math.hypot(a.x - land.x - 6, a.z - land.z + 4) < 1.5);
  check(t < 8, `it walks on from where it landed (${t.toFixed(1)} s)`);
  w.run(JUMP.cooldown);
  const r3 = U.jump([a], a.x + 10, a.z - 2);
  check(r3.sent.length === 1, 'recharged: it can jump again');
  w.run(0.4);
  w.damage.hitUnit(a, 1e6, null);
  w.run(1);
  check(!a.alive && U.wrecks.every(k => Number.isFinite(k.y) && Math.abs(k.y - w.hf.heightAt(k.x, k.z)) < 0.5), 'killed in the air: the soldiers fall to the ground');
  const b = U.spawn('minf', 0, 30, 40);
  const rr = U.jump([b], 30, 0);
  check(rr.sent.length === 1 && w.nav.passable(0, b.jump.x1, b.jump.z1) && Math.abs(b.jump.z1) > 5.5, `a jump into the middle of the river: it lands on the nearest bank (z ${b.jump?.z1.toFixed(1)})`);
  const c = U.spawn('minf', 0, 30, 80);
  check(U.jump([c], 30, -80).sent.length === 1 && Math.hypot(c.jump.x1 - 30, c.jump.z1 - 80) <= JUMP.range + 0.5, 'never further than the jump range');
}

done();
