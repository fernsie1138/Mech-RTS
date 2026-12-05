// Tests for mechs and combat: line of sight, cover, high ground, indirect fire, dodging shells, terrain damage,
// orders, and a performance check. Pure modules, run in Node.
// Run: node tests/units-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface, FEATURE } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest, newTree, TREE } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { lineOfSight, coverAt } from '../src/combat/los.js';
import { TERRAIN, MAP_SIZE, COMBAT, UNIT_TYPES, WEAPONS } from '../src/config.js';
import { loadoutStats } from '../src/units/weapons.js';
import { checker } from './harness.mjs';

const { check, done } = checker();
function world(fn = () => 0, { trees = [], buildings = [], seed = 3 } = {}) {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(fn);
  hf.setFloor(TERRAIN.maxDig);                    // as in the game: craters never go deeper than this
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest(trees, MAP_SIZE, 1) };
  w.buildings = new Buildings(buildings, hf);
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, seed);
  w.run = (secs, until = () => false) => { let t = 0; for (; t < secs && !until(); t += 1 / 60) { w.nav.update(); w.movers.step(1 / 60); w.units.step(1 / 60); } return t; };
  return w;
}
const finite = w => w.units.list.every(u => Number.isFinite(u.x + u.y + u.z + u.hp + u.yaw + u.torsoYaw));

// ---------- a fair fight in the open resolves ----------
{
  const w = world(), U = w.units, A = [], B = [];
  for (let k = 0; k < 6; k++) { A.push(U.spawn(['scout', 'assault', 'titan'][k % 3], 0, -10 + (k % 3) * 8, 40 + Math.floor(k / 3) * 8)); B.push(U.spawn(['scout', 'assault', 'titan'][k % 3], 1, -10 + (k % 3) * 8, -40 - Math.floor(k / 3) * 8)); }
  U.order(A, 'amove', 0, -40); U.order(B, 'amove', 0, 40);
  const wreckTime = COMBAT.wreckTime; COMBAT.wreckTime = 1e9;          // keep every wreck for the count below
  const t = w.run(120, () => U.counts().some(c => c === 0));
  COMBAT.wreckTime = wreckTime;
  const c = U.counts();
  check(c.some(n => n === 0) && t < 120, `6 v 6 in the open is decided in ${t.toFixed(0)} s (${c[0]} vs ${c[1]} left, ${U.stats.kills} destroyed, ${U.stats.shots} shots, ${U.stats.hits} direct hits)`);
  check(finite(w), 'no NaN positions, angles or hit points');
  check(U.wrecks.length === U.stats.kills, `every destroyed mech leaves a wreck (${U.wrecks.length})`);
  let dug = 0; for (const v of w.hf.h) if (v < -0.3) dug++;
  check(dug > 200, `the fight cratered the ground (${dug} samples dug)`);
}

// ---------- line of sight ----------
{
  const w = world((x, z) => Math.max(0, 10 - Math.abs(z) * 0.8));       // ridge along x at z = 0, 10 high
  const U = w.units, a = U.spawn('assault', 0, 0, 20), b = U.spawn('assault', 1, 0, -20);
  check(!U.canSeeDirect(a, b), 'a ridge between two mechs blocks line of sight');
  const c = U.spawn('scout', 0, 30, 0);
  check(lineOfSight(w, 0, 3, -30, 0, 3, -20).clear, 'clear ground: line of sight is clear');
  const v = world(() => 0, { buildings: [{ type: 'wall', x: 0, z: 0, rot: 0 }] });
  check(!lineOfSight(v, 0, 2, 10, 0, 2, -10).clear && lineOfSight(v, 0, 8, 10, 0, 8, -10).clear, 'a standing wall blocks a low line of sight; a high one passes over');
  const trees = []; for (let x = -4; x <= 4; x += 2) for (let z = -4; z <= 4; z += 2) trees.push(newTree(x, z));
  const f = world(() => 0, { trees });
  check(lineOfSight(f, 0, 3, 15, 0, 3, -15).clear, 'trees do not block line of sight (they give cover instead)');
  check(coverAt(f, 0, 0) > 0.3 && coverAt(f, 40, 0) === 0, `forest gives cover (${coverAt(f, 0, 0).toFixed(2)} in the trees, 0 in the open)`);
}

// ---------- cover and high ground change the hit chance ----------
{
  const trees = []; for (let x = 20; x <= 32; x += 2.2) for (let z = -6; z <= 6; z += 2.2) trees.push(newTree(x, z));
  const w = world((x, z) => (x < -20 ? 8 : 0), { trees }), U = w.units;
  const shooter = U.spawn('assault', 0, 0, 25), inOpen = U.spawn('assault', 1, 0, 0), inWood = U.spawn('scout', 1, 26, 0.5), high = U.spawn('assault', 0, -26, 0);
  const pOpen = U.hitChance(shooter, inOpen), pWood = U.hitChance(shooter, inWood), pHigh = U.hitChance(high, inOpen);
  check(pWood < pOpen * 0.8, `harder to hit a mech in forest (${(pWood * 100).toFixed(0)}% vs ${(pOpen * 100).toFixed(0)}% in the open)`);
  check(pHigh > pOpen, `easier to hit from high ground (${(pHigh * 100).toFixed(0)}% vs ${(pOpen * 100).toFixed(0)}%)`);
}

// ---------- arcing fire (the Heavy Mech's missiles) goes over hills, but only at what its side can see ----------
{
  const w = world((x, z) => Math.max(0, 10 - Math.abs(z - 10) * 0.9));   // ridge at z = 10
  const U = w.units, titan = U.spawn('assault', 0, 0, 22), target = U.spawn('medium', 1, 0, 0);   // (a Heavy Mech: missiles over the ridge)
  target.hp = target.maxHp = 1e6;            // keep it alive for counting
  U.stop([titan]);
  w.run(8);
  const blind = U.stats.shots;
  check(!U.canSeeDirect(titan, target) && blind === 0, `a Titan behind a ridge holds fire at an enemy nobody can see (${blind} shots)`);
  const spotter = U.spawn('scout', 0, 30, 0);                              // off to the side, in the open: sees the target
  U.stop([spotter]);
  spotter.weapons = [];                                 // the spotter itself doesn't shoot
  w.run(10);
  const titanShots = U.stats.shots;
  check(titanShots >= 2 && target.hp < target.maxHp, `once a Scout spots it, the Titan shells it over the ridge (${titanShots} shells, ${Math.round(target.maxHp - target.hp)} damage)`);
}

// ---------- fast movers dodge shells ----------
{
  const dmg = moving => {
    const w = world(), U = w.units, titan = U.spawn('assault', 0, 0, 22), scout = U.spawn('scout', 1, -14, 0);
    scout.t = { ...scout.t, detect: 100 };          // (seen at full sight: this is about dodging)
    scout.hp = scout.maxHp = 1e6; scout.weapons = [];
    // (The Titan has no orders, so it guards: it may step forward to keep sight of the Scout in its craters.)
    if (moving) U.order([scout], 'move', 14, 0);
    let back = false;
    w.run(30, () => {
      if (moving && scout.mover.state === 'idle') { U.order([scout], 'move', back ? 14 : -14, 0); back = !back; }
      return false;
    });
    return scout.maxHp - scout.hp;
  };
  const still = dmg(false), dodging = dmg(true);
  check(dodging < still * 0.6, `a Scout running across a Titan's front takes far less shell damage than one standing still (${dodging.toFixed(0)} vs ${still.toFixed(0)})`);
}

// ---------- Titans flatten trees; shells knock them down ----------
{
  const trees = []; for (let z = -20; z <= 20; z += 2.5) trees.push(newTree(0.5, z));
  const w = world(() => 0, { trees }), U = w.units, t = U.spawn('titan', 0, 0, -30);
  U.order([t], 'move', 0, 30);
  w.run(25);
  const flat = w.forest.trees.filter(tr => tr.state === TREE.FALLEN).length;
  check(flat >= trees.length * 0.7, `a Titan walking down a line of trees flattens them (${flat} of ${trees.length})`);
}

// ---------- orders ----------
{
  const w = world(), U = w.units;
  const a = U.spawn('medium', 0, -15, 40), m = U.spawn('medium', 0, 15, 40);
  const foe = U.spawn('titan', 1, 0, 0); foe.hp = foe.maxHp = 1e6; foe.weapons = [];
  U.order([a], 'amove', -15, -60); U.order([m], 'move', 15, -60);
  w.run(12);
  check(a.z > -5 && m.z < -20, `attack-move stops to fight (z ${a.z.toFixed(0)}); move walks on past (z ${m.z.toFixed(0)})`);
  check(a.weapons.every(wi => wi.cool <= wi.w.rof * 1.1) && U.stats.shots > 10, `both fire on the way (the torso turns independently of the legs; ${U.stats.shots} shots, cool ${a.weapons[0].cool.toFixed(2)})`);
}
{
  const w = world(), U = w.units, a = U.spawn('assault', 0, 0, 50);
  const near = U.spawn('scout', 1, 0, 20), far = U.spawn('scout', 1, 40, -30);
  near.weapons = []; far.weapons = [];
  U.attack([a], far);
  w.run(40, () => !far.alive);
  check(!far.alive && near.alive, 'an attack order goes after its target and ignores a closer enemy');
}

// ---------- move orders are obeyed, even in a fight ----------
{
  const w = world(), U = w.units;
  const mine = [U.spawn('assault', 0, -4, 10), U.spawn('assault', 0, 4, 10)];
  const foes = [U.spawn('assault', 1, -4, -8), U.spawn('assault', 1, 4, -8)];
  for (const f of foes) { f.hp = f.maxHp = 1e6; }
  for (const u of mine) { u.hp = u.maxHp = 1e6; }
  U.stop(foes);
  w.run(4);
  check(U.stats.shots > 4 && mine.every(u => u.target), 'two squads are trading fire');
  // Pull back, out of the fight.
  U.order(mine, 'move', 0, 60);
  let stalled = 0;
  w.run(20, () => { if (mine.some(u => u.mover.state === 'idle' && u.z < 50)) stalled++; return mine.every(u => u.mover.state === 'idle' && u.z > 50); });
  check(mine.every(u => u.z > 50) && stalled < 10, `a move order pulls engaged mechs out of the fight (now at z ${mine.map(u => u.z.toFixed(0)).join(', ')})`);
  check(mine.every(u => u.order === 'idle' && u.hold), 'once there, they hold their ground');
  // The enemy follows to 30 away (out of range, inside the old chase distance): they stay put.
  for (const f of foes) f.mover.speedMult = 1;
  U.order(foes, 'move', 0, 60 - 32);
  w.run(10);
  const moved = Math.max(...mine.map(u => Math.hypot(u.x - u.guard.x, u.z - u.guard.z)));
  check(moved < 1.5, `holding: they don't go chasing enemies out of range (moved ${moved.toFixed(1)})`);
  // ... but they shoot whatever comes into range.
  const shots0 = U.stats.shots;
  U.order(foes, 'move', 0, 60 - 15);
  w.run(6);
  check(mine.every(u => u.target) && U.stats.shots > shots0 + 4, 'and they shoot enemies that come into range');
  // Fresh mechs (no orders yet) still guard: they go after a nearby enemy.
  const g = world(), gu = g.units.spawn('medium', 0, 0, 30), gf = g.units.spawn('scout', 1, 0, 0);
  gf.t = { ...gf.t, detect: 100 };
  gf.weapons = []; g.units.order([gf], 'move', 0, 4);
  g.run(6);
  check(gu.z < 29, `a mech that hasn't been given orders still guards (goes after an enemy 26 away; now at z ${gu.z.toFixed(0)})`);
  // Re-ordering mid-fight takes effect at once.
  const r = world(), ra = r.units.spawn('assault', 0, 0, 10), rf = r.units.spawn('titan', 1, 0, -6);
  rf.hp = rf.maxHp = 1e6; r.units.stop([rf]);
  r.units.order([ra], 'amove', 0, -40);
  r.run(3);
  const zA = ra.z;
  r.units.order([ra], 'move', 40, 30);
  r.run(2);
  check(Math.abs(zA) < 30 && ra.x > 5, `an A-Move that stopped to fight can be overridden by a move order (x ${ra.x.toFixed(0)})`);
}

// ---------- the Medium Mech sits between the Light and Heavy ----------
{
  const T = (await import('../src/config.js')).UNIT_TYPES, L = T.scout, M = T.medium, H = T.assault;
  check(L.name === 'Light Mech' && M.name === 'Medium Mech' && H.name === 'Heavy Mech' && T.titan.name === 'Assault Mech', 'names: Light, Medium, Heavy and Assault Mechs');
  check(L.cost < M.cost && M.cost < H.cost && L.hp < M.hp && M.hp < H.hp, `Medium costs and takes more than a Light, less than a Heavy (cost ${L.cost} < ${M.cost} < ${H.cost}, hp ${L.hp} < ${M.hp} < ${H.hp})`);
  const sp = t => [9, 6, 3.6][t.cls] * (t.speed || 1);
  check(sp(L) > sp(M) && sp(M) > sp(H), `and is quicker than a Heavy, slower than a Light (${sp(L)} > ${sp(M)} > ${sp(H)})`);
  const duel = (a, b, seed) => {
    const w = world(() => 0, { seed }), U = w.units, x = U.spawn(a, 0, 0, 12), y = U.spawn(b, 1, 0, -12);
    U.stop([x, y]); x.hold = y.hold = false;
    w.run(60, () => !x.alive || !y.alive);
    return x.alive && !y.alive ? a : y.alive && !x.alive ? b : 'draw';
  };
  const r1 = [1, 2, 3].map(s => duel('medium', 'scout', s)), r2 = [1, 2, 3].map(s => duel('medium', 'assault', s));
  check(r1.filter(r => r === 'medium').length >= 2, `one on one, a Medium usually beats a Light (${r1.join(', ')})`);
  check(r2.filter(r => r === 'assault').length >= 2, `and usually loses to a Heavy (${r2.join(', ')})`);
  const w = world(), U = w.units, m = U.spawn('medium', 0, 0, 10), e = U.spawn('assault', 1, 0, -8);
  e.hp = e.maxHp = 1e6; U.stop([e]);
  w.run(4);
  check(U.stats.shots > 4 && w.damage.log.some(l => l.weapon === 'autocannon'), `it fires its autocannon (${U.stats.shots} shots)`);
}

// ---------- performance: 40 v 40 ----------
{
  const w = world((x, z) => Math.sin(x / 13) * 2 + Math.cos(z / 11) * 2), U = w.units, A = [], B = [];
  for (let k = 0; k < 40; k++) { A.push(U.spawn(['scout', 'assault', 'titan'][k % 3], 0, -60 + (k % 10) * 12, 60 + Math.floor(k / 10) * 8)); B.push(U.spawn(['scout', 'assault', 'titan'][k % 3], 1, -60 + (k % 10) * 12, -60 - Math.floor(k / 10) * 8)); }
  U.order(A, 'amove', 0, -60); U.order(B, 'amove', 0, 60);
  w.run(10);
  const t0 = performance.now();
  w.run(5);
  const ms = (performance.now() - t0) / (5 * 60);
  check(ms < 6, `80 mechs: one simulation step (movement, targeting, line of sight, projectiles) takes ${ms.toFixed(2)} ms here`);
  check(finite(w), 'no NaN in the big battle');
}

// ---------- the Heavy Mech's MLRS rack fires a stream of small missiles ----------
{
  const w = world(), U = w.units;
  const a = U.spawn('assault', 0, 0, 20), e = U.spawn('medium', 1, 0, 0);
  e.weapons = []; e.hp = e.maxHp = 1e6;
  U.stop([e]); U.stop([a]);
  const T = WEAPONS.mlrs75, seen = [];
  let t = 0;
  for (; t < 6 && seen.length < T.salvo; t += 1 / 60) {
    w.nav.update(); w.movers.step(1 / 60); U.step(1 / 60);
    for (const p of U.projectiles.list) if (!seen.includes(p)) { p.launchT = t; seen.push(p); }
  }
  const spread = seen.length ? seen[seen.length - 1].launchT - seen[0].launchT : 0;
  check(a.weapons.length === 1 && a.weapons[0].id === 'mlrs75' && T.dmg === 75 && T.splash === 4 && T.proj === 'missile' && T.indirect, `Heavy Mech: one 75mm MLRS Rack, damage ${T.dmg} a salvo, splash ${T.splash}, missiles (arcing)`);
  const D = Math.hypot(seen[0].to.x - seen[0].from.x, seen[0].to.z - seen[0].from.z), angle = Math.atan(Math.PI * seen[0].arc / D) * 180 / Math.PI;
  check(Math.abs(angle - 30) < 0.5, `missiles leave the launcher at ${angle.toFixed(1)}° up`);
  check(seen.length === T.salvo && seen.every(p => p.kind === 'missile'), `a salvo is a stream of ${seen.length} missiles`);
  check(Math.abs(spread - (T.salvo - 1) * T.salvoGap) < 0.05, `launched one after another over ${spread.toFixed(2)} s`);
  check(Math.abs(seen.reduce((s, p) => s + p.dmg, 0) - T.dmg) < 1e-6 && seen.every(p => p.splash === T.splash), `together they carry its ${T.dmg} damage, each with a splash of ${T.splash}`);
  const mz = U.muzzle(a, null, 0);
  check(seen.every(p => Math.hypot(p.from.x - mz.x, p.from.y - mz.y, p.from.z - mz.z) < 1.5), 'all from its MLRS rack (its weapon model on attach point 1)');
  const as = U.spawn('titan', 0, 30, 20);
  check(as.weapons.length === 2 && as.weapons.every(wi => wi.id === 'c120' && wi.w.proj === 'cannon' && !wi.w.indirect && !wi.w.salvo), 'the Assault Mech carries two 120mm Cannons: single rounds, flat (direct fire)');
  const hp0 = e.hp;
  w.run(4);
  check(e.hp < hp0 && seen.every(p => !U.projectiles.list.includes(p)), `they land on the target (${(hp0 - e.hp).toFixed(0)} damage)`);
  check(finite(w), 'no NaN');
}

// ---------- the Heavy Mech's minimum range (it had the Assault Mech's weapon numbers from v48) ----------
{
  const w = world(), U = w.units, T = WEAPONS.mlrs75;
  check(T.minRange === 10, `Heavy Mech (MLRS): minimum range ${T.minRange}`);
  const a = U.spawn('assault', 0, 0, 20), near = U.spawn('scout', 1, 0, 14);         // 6 away (5 to its edge)
  near.weapons = []; near.hp = near.maxHp = 1e6;
  U.stop([a, near]);
  w.run(6);
  check(U.stats.shots === 0, `it won't fire at an enemy ${(Math.hypot(near.x - a.x, near.z - a.z) - near.radius).toFixed(1)} away, inside its minimum range (${U.stats.shots} shots)`);
  check(Math.hypot(a.x, a.z - 20) < 1, "and doesn't walk up to it either");
  // Ordered to attack it: it backs off past the minimum range, then fires.
  U.attack([a], near);
  w.run(15, () => U.stats.shots > 0);
  const d = Math.hypot(near.x - a.x, near.z - a.z) - near.radius;
  check(U.stats.shots > 0 && d >= T.minRange, `ordered to attack it, it backs off to ${d.toFixed(1)} away, then fires (${U.stats.shots} shots)`);
  // Something just beyond the minimum range is fair game.
  const w2 = world(), U2 = w2.units, a2 = U2.spawn('assault', 0, 0, 20), far = U2.spawn('scout', 1, 0, 6);
  far.weapons = []; far.hp = far.maxHp = 1e6; U2.stop([a2, far]);
  w2.run(4);
  check(U2.stats.shots > 0, `an enemy ${(Math.hypot(far.x - a2.x, far.z - a2.z) - far.radius).toFixed(1)} away (beyond the minimum range): it fires`);
  // Other mechs have none.
  check(['scout', 'medium', 'titan'].every(k => loadoutStats(UNIT_TYPES[k]).minRange === 0), 'other mechs have no minimum range');
}

// ---------- Artillery: Travel and Deployed ----------
{
  const T = UNIT_TYPES.artillery, W = WEAPONS[T.loadout[0]];
  check(T && T.loadout.join() === 'how155' && W.range === 50 && W.dmg === 200 && W.rof === 3 && Math.abs(3.6 * T.speed - 3) < 1e-9 && T.cost === 500 && T.build === 12 && T.hp === 300 && T.sight === 40 && T.detect === 100 && T.accuracy === 0.5 && W.splash === 5 && W.projSpeed === 45 && T.turn === 2,
    'Artillery stats: range 50, damage 200, every 3 s, speed 3, cost 500, build 12 s, 300 hp, sight 40, detection 100, accuracy 0.5 (since v32), splash 5, shot speed 45, turn 2');
  const w = world(), U = w.units;
  const a = U.spawn('artillery', 0, 0, 40, Math.PI);
  check(a.deploy === 0 && !a.deployWant, 'it starts in Travel mode');
  // Drives (Travel), and can't fire while doing so, even with an enemy in range.
  const e = U.spawn('assault', 1, 0, 0); e.weapons = []; e.hp = e.maxHp = 1e6; U.stop([e]);
  const spot = U.spawn('scout', 0, 6, 10); spot.weapons = []; U.stop([spot]);       // spots for it
  U.order([a], 'move', 30, 40);
  let moved = 0, shotsMoving = 0;
  w.run(5, () => { moved = Math.hypot(a.x, a.z - 40); shotsMoving = U.stats.shots; return false; });
  check(moved > 8 && shotsMoving === 0 && a.deploy === 0, `in Travel it drives (${moved.toFixed(1)} in 5 s, speed 3) and doesn't fire (${shotsMoving} shots), though an enemy is in range`);
  w.run(10);
  check(a.deploy === 1 && U.stats.shots > 0, `arrived with an enemy in range, it deploys by itself and fires (${U.stats.shots} shots)`);
  // Deploy (the button), with nothing about: it stops, takes 3 s to deploy, and stays put.
  const w3 = world(), U3 = w3.units, a3 = U3.spawn('artillery', 0, 0, 40);
  U3.order([a3], 'move', 0, 0); w3.run(1);
  const x0 = a3.x, z0 = a3.z;
  U3.deploy([a3]);
  const t = w3.run(10, () => a3.deploy >= 1);
  check(Math.abs(t - T.deploy) < 0.15 && Math.hypot(a3.x - x0, a3.z - z0) < 0.5, `Deploy: it stops and takes ${t.toFixed(1)} s to set up (${T.deploy} s)`);
  w3.run(3);
  check(Math.hypot(a3.x - x0, a3.z - z0) < 0.5, 'it stays put while deployed');
  // A move order: it packs up first (can't move while deployed), then drives off.
  U3.order([a3], 'move', -30, 40);
  w3.run(T.deploy * 0.9);
  const stillThere = Math.hypot(a3.x - x0, a3.z - z0);
  w3.run(6);
  check(stillThere < 0.3 && a3.deploy === 0 && Math.hypot(a3.x - x0, a3.z - z0) > 5, `a move order: it packs up first (${stillThere.toFixed(2)} moved while packing), then drives off`);
  // Attack-move into range: it deploys by itself and fires; a far target 48 away is in range.
  const w2 = world(), U2 = w2.units, a2 = U2.spawn('artillery', 0, 0, 48, Math.PI), e2 = U2.spawn('assault', 1, 0, 0), s2 = U2.spawn('scout', 0, 0, 12);
  e2.weapons = []; e2.hp = e2.maxHp = 1e6; s2.weapons = []; U2.stop([e2, s2]);
  U2.stop([a2]);
  w2.run(10, () => U2.stats.shots > 0);
  check(a2.deploy === 1 && U2.stats.shots > 0, `an enemy ${(Math.hypot(e2.x - a2.x, e2.z - a2.z) - e2.radius).toFixed(0)} away, spotted by a Light Mech: it deploys by itself and fires (range 50, beyond its sight 40)`);
  w2.run(5);
  check(e2.hp < e2.maxHp, `its shells land (${(e2.maxHp - e2.hp).toFixed(0)} damage)`);
  check(finite(w) && finite(w2), 'no NaN');
}

// ---------- Hold Fire; accuracy ----------
{
  check(Object.values(UNIT_TYPES).every(t => t.accuracy === 0.5), `every unit's accuracy is 0.5 (${Object.values(UNIT_TYPES).map(t => t.accuracy).join(', ')})`);
  const w = world(), U = w.units, h = U.spawn('assault', 0, 0, 20), e = U.spawn('assault', 1, 0, 0);
  e.weapons = []; e.hp = e.maxHp = 1e6; U.stop([h, e]);
  U.holdFire([h]);
  w.run(5);
  check(h.holdFire && U.stats.shots === 0, `Hold Fire: an enemy in range, and it doesn't shoot (${U.stats.shots} shots)`);
  check(Math.hypot(h.x, h.z - 20) < 1, 'nor go after it');
  check(h.firedT === undefined && U.detectOf(h) === 1, "so it doesn't give itself away (detection stays 100%)");
  U.holdFire([h], false);
  w.run(3);
  check(U.stats.shots > 0 && U.detectOf(h) === 2, `lifted: it fires again (${U.stats.shots} shots), and firing doubles its detection (${U.detectOf(h) * 100}%)`);
  U.holdFire([h]); U.attack([h], e);
  const s0 = U.stats.shots; w.run(3);
  check(!h.holdFire && U.stats.shots > s0, 'an attack order lifts Hold Fire');
}

done();
