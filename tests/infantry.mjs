// Infantry squads, plus the v34 fixes (Artillery minimum range 15, power capped at 2000, Builders demolishing
// their own turrets and walls). Checks:
//   a squad is 5 soldiers drawn as one unit; each soldier carries a weapon (stock: an Assault Rifle each);
//   a soldier falls at each 20% of health (a body is left); Builders can't repair them; next to the HQ they get
//   soldiers back (Resupply sends them there);
//   tapped onto a house they go in: hidden from damage (shots and splash hit the building), still firing out of the
//   windows, drawn as a green outline (an enemy squad you can see inside: red); when the house falls to rubble
//   they come out; a move order brings them out; saved and loaded inside;
//   no console errors.
// Run: node tests/infantry.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ ...devices['iPad Pro 11 landscape'] })).newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForFunction(() => window.__game.mechView.infantry.ready, null, { timeout: 30000 });

// ---- the squad, its soldiers, damage per soldier ----
const a = await page.evaluate(() => {
  const G = window.__game, U = G.units;
  G.pause();
  for (const u of [...U.list]) G.movers.remove(U.list[0].mover), U.list.shift();
  G.commander.setSelection([]);
  const s = U.spawn('infantry', 0, 20, 20), foe = U.spawn('assault', 1, 20, 31);
  foe.hp = foe.maxHp = 1e6; foe.weapons = [];
  G.units.stop([s, foe]);
  G.render();
  const drawn = G.mechView.infantry.n;
  // Shots: count the damage carried by the squad's projectiles.
  const shots = [];
  const fire = U.projectiles.fire.bind(U.projectiles);
  U.projectiles.fire = o => { if (o.shooter === s) shots.push(o.dmg); return fire(o); };
  G.step(2);
  const full = Math.max(...shots), fullN = shots.length;
  shots.length = 0;
  s.hp = 299; G.step(0.05);
  const after = s.soldiers, bodies = U.wrecks.filter(w => w.type === 'soldier').length;
  G.step(2);
  const fewer = Math.max(...shots), fewerN = shots.length;
  U.projectiles.fire = fire;
  G.render();
  return { drawn, full, fewer, fullN, fewerN, after, bodies, drawn2: G.mechView.infantry.n, hp: foe.maxHp - foe.hp, shotsAt: shots.length };
});
check(a.drawn === 5, `a new squad is drawn as 5 soldiers (${a.drawn})`);
check(a.full === 2 && a.fullN > 50, `at full strength each soldier's rifle fires: 2 damage a shot, ${a.fullN} shots in 2 s`);
check(a.after === 3 && a.bodies === 2, `at 299 of 500 health 3 soldiers are left (${a.after}), the 2 fallen lie on the ground (${a.bodies} bodies)`);
check(a.fewer === 2 && a.fewerN < a.fullN * 0.75 && a.fewerN > a.fullN * 0.45, `with 3 soldiers only 3 rifles fire (${a.fewerN} shots vs ${a.fullN})`);
check(a.drawn2 === 3 + 2, `3 soldiers and 2 bodies drawn (${a.drawn2})`);

// ---- Builders can't repair them; resupply at the HQ ----
const rs = await page.evaluate(() => {
  const G = window.__game, U = G.units, s = U.list.find(u => u.t.infantry);
  const b = U.spawn('builder', 0, 24, 18);
  const rep = G.construction.repair([b], s);
  for (const u of U.list.filter(u => u.team === 1)) G.damage.hitUnit(u, 1e9);
  G.step(0.5);
  const hq = U.addHQ(0, 20, 60);
  G.nav.flush();
  const sent = U.resupply([s]);
  const t0 = G.state.time;
  let back = null;
  for (let k = 0; k < 60 && s.hp < s.maxHp; k++) { G.step(0.5); if (s.soldiers >= 4 && back === null) back = G.state.time - t0; }
  const d = Math.hypot(s.x - hq.x, s.z - hq.z) - hq.radius;
  return { rep, sent, soldiers: s.soldiers, hp: s.hp, d, time: G.state.time - t0 };
});
check(rs.rep === false, 'a Builder ordered to repair Infantry refuses');
check(rs.sent === 1 && rs.soldiers === 5 && rs.hp === 500 && rs.d < 12, `Resupply: back to the HQ (${rs.d.toFixed(1)} from it) and up to 5 soldiers again (${rs.hp} hp, ${rs.time.toFixed(0)} s)`);

// ---- into a house (by tapping it with the squad selected) ----
const setup = await page.evaluate(() => {
  const G = window.__game, U = G.units, B = G.buildings;
  for (const h of [...U.structures]) U.removeStructure(h);
  for (const u of [...U.list]) { G.movers.remove(u.mover); } U.list.length = 0; U.wrecks.length = 0;
  const bi = B.list.findIndex(b => b.def.type === 'house' && Math.abs(b.def.x - 55) < 3);
  const b = B.list[bi];
  const s = U.spawn('infantry', 0, b.def.x, b.def.z + 14);
  G.commander.setSelection([s]);
  G.nav.flush();
  G.rts.target.set(b.def.x, b.y, b.def.z + 4); G.rts.distance = 40; G.rts.yaw = 0; G.rts.update(0); G.render();
  // Screen point of the house's roof.
  const v = new G.THREE.Vector3(b.def.x, b.y + 3.5, b.def.z).project(G.camera);
  return { bi, x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
});
await page.mouse.click(setup.x, setup.y);
const inn = await page.evaluate(bi => {
  const G = window.__game, U = G.units, s = U.list.find(u => u.t.infantry);
  const ordered = s.order;
  for (let k = 0; k < 40 && s.garrison == null; k++) G.step(0.5);
  return { ordered, garrison: s.garrison, mover: s.mover, inMovers: G.movers.list.length };
}, setup.bi);
check(inn.ordered === 'enter', `a tap on a house with Infantry selected sends them in (order: ${inn.ordered})`);
check(inn.garrison === setup.bi && inn.mover === null, `they go inside (building ${inn.garrison})`);

const g = await page.evaluate(bi => {
  const G = window.__game, U = G.units, B = G.buildings, b = B.list[bi], s = U.list.find(u => u.t.infantry);
  const hp0 = s.hp;
  G.damage.hitUnit(s, 400);
  G.damage.explode(b.def.x, b.def.z, 'shell', null, { dmg: 500, splash: 8, team: 1 });
  const hpAfterBlast = s.hp;
  const pieceHp = () => B.piecesOf(b).reduce((n, p) => n + (p.alive ? p.hp : 0), 0);
  // An enemy squad shoots at them from outside.
  const foe = U.spawn('infantry', 1, b.def.x, b.def.z + 13);
  foe.hp = foe.maxHp = 1e6;
  U.stop([foe]); U.attack([foe], s);
  const h0 = pieceHp();
  G.step(8);
  G.render();
  return { hp0, hpAfterBlast, hpNow: s.hp, buildingLost: h0 - pieceHp(), foeHurt: foe.maxHp - foe.hp, outlines: G.mechView.infantry.no, soldiersDrawn: G.mechView.infantry.n, foeId: foe.id };
}, setup.bi);
check(g.hp0 === 500 && g.hpAfterBlast === 500 && g.hpNow === 500, `inside, direct hits and blasts don't hurt them (${g.hpNow} hp)`);
check(g.buildingLost > 0, `shots at them hit the house instead (it lost ${g.buildingLost.toFixed(0)} strength)`);
check(g.foeHurt > 0, `they fire out of the windows (the enemy took ${g.foeHurt.toFixed(0)} damage)`);
check(g.outlines === 5 && g.soldiersDrawn === 5, `drawn as 5 outlines, not as soldiers (${g.outlines} outlines; the 5 soldiers drawn are the enemy squad outside)`);
await page.evaluate(bi => { const G = window.__game, b = G.buildings.list[bi]; G.rts.target.set(b.def.x, b.y, b.def.z + 4); G.rts.distance = 34; G.rts.update(0); G.render(); }, setup.bi);
await page.screenshot({ path: join(out, 'infantry-inside.png') });
const col = await page.evaluate(() => { const c = new window.__game.THREE.Color(); window.__game.mechView.infantry.outlines[0].getColorAt(0, c); return c.getHexString(); });
check(col === '5dff7a', `your squad's outline is green (#${col})`);

// ---- save and load with them inside ----
const sv = await page.evaluate(async bi => {
  const G = window.__game, save = await G.captureSave();
  await G.applySave(JSON.parse(JSON.stringify(save)));
  const s = G.units.list.find(u => u.t.infantry);
  return { garrison: s?.garrison, soldiers: s?.soldiers, mover: s?.mover };
}, setup.bi);
check(sv.garrison === setup.bi && sv.mover === null && sv.soldiers === 5, `saved and loaded, they are still inside (${sv.garrison})`);

// ---- a move order brings them out; back in; the house falls: exposed ----
const ex = await page.evaluate(bi => {
  const G = window.__game, U = G.units, B = G.buildings, b = B.list[bi];
  for (const u of U.list.filter(u => u.team === 1)) G.damage.hitUnit(u, 1e9);
  let s = U.list.find(u => u.t.infantry);
  U.order([s], 'move', b.def.x + 20, b.def.z + 20);
  const out1 = s.garrison === null && !!s.mover && G.movers.list.includes(s.mover);
  G.step(3);
  const walked = Math.hypot(s.x - b.def.x, s.z - b.def.z);
  U.enter([s], bi);
  for (let k = 0; k < 40 && s.garrison == null; k++) G.step(0.5);
  const back = s.garrison === bi;
  // Knock the house down to rubble.
  for (let i = b.first; i < b.first + b.count; i++) if (B.pieces[i].alive) B.destroy(i);
  const ev = [];
  G.step(0.1);
  return { out1, walked, back, state: b.state, garrison: s.garrison, mover: !!s.mover, hp: s.hp };
}, setup.bi);
check(ex.out1 && ex.walked > 8, `a move order brings them out and they walk off (${ex.walked.toFixed(1)} from the house)`);
check(ex.back, 'ordered in again, they go back in');
check(ex.state === 'rubble' && ex.garrison === null && ex.mover, `the house reduced to rubble: they are out in the open (${ex.state})`);
const hurt = await page.evaluate(() => { const G = window.__game, s = G.units.list.find(u => u.t.infantry); G.damage.hitUnit(s, 150); return s.hp; });
check(hurt === 350, `... and can be hurt again (${hurt} hp)`);

// ---- an enemy squad in a building you can see: red outline ----
const red = await page.evaluate(() => {
  const G = window.__game, U = G.units, B = G.buildings;
  const bi = B.list.findIndex(b => b.def.type === 'house' && Math.abs(b.def.x - 67) < 3), b = B.list[bi];
  const e = U.spawn('infantry', 1, b.def.x + 8, b.def.z);
  U._garrison(e, bi);
  e.seenBy[0] = U.time + 5;
  G.render();
  const c = new G.THREE.Color(); let found = false;
  for (let i = 0; i < G.mechView.infantry.no; i++) { G.mechView.infantry.outlines[0].getColorAt(i, c); if (c.getHexString() === 'ff4a3a') found = true; }
  // A full house can't take another squad; an enemy-held one can't be entered at all.
  const mine = U.list.find(u => u.t.infantry && u.team === 0);
  return { found, canEnter: U.canEnter(mine, bi) };
});
check(red.found, 'an enemy squad you can see inside a building is a red outline');
check(red.canEnter === false, "your Infantry can't go into a building the enemy holds");

// ---- v34 fixes: Artillery minimum range, Builders demolish ----
const fx = await page.evaluate(() => {
  const G = window.__game, U = G.units, C = G.construction, B = G.buildings, cfg = G.config;
  const minRange = cfg.WEAPONS.how155.minRange;
  for (const u of [...U.list]) G.movers.remove(u.mover); U.list.length = 0;
  U.wrecks.length = 0;
  const bld = U.spawn('builder', 0, 25, 34), bld2 = U.spawn('builder', 0, 15, 40);
  const jt = C.order([bld], C.plan('turret', 30, 40)).jobs[0];
  const jw = C.order([bld2], C.plan('wall', 8, 48, 18, 48)).jobs[0];
  for (let k = 0; k < 60 && !(jt.done && jw.done); k++) G.step(1);
  const tur = jt.structure, wall = B.list[B.list.length - 1];
  const okT = C.demolish([bld], tur), okW = C.demolish([bld2], { building: wall });
  const enemyWall = B.list.find(b => b.def.type === 'wall' && b.def.team === undefined);
  const notMap = C.canDemolish({ building: enemyWall }, 0);
  for (let k = 0; k < 30 && (tur.alive || wall.state !== 'rubble'); k++) G.step(1);
  return { minRange, built: jt.done && jw.done, okT, okW, turretGone: !U.structures.includes(tur) && !tur.alive, wallGone: B.piecesOf(wall).every(p => !p.alive), notMap, wrecks: U.wrecks.length };
});
check(fx.minRange === 15, `Artillery minimum range is 15 (${fx.minRange})`);
check(fx.built && fx.okT && fx.okW && fx.turretGone && fx.wallGone && fx.wrecks === 0, 'Builders take down a turret and a wall they built (no wreck left)');
check(fx.notMap === false, "walls that came with the map can't be demolished");

// ---- v35: detection 30%, range 22, full cover on cratered ground, bigger muzzle flash ----
const v35 = await page.evaluate(() => {
  const G = window.__game, U = G.units, S = G.surface, hf = G.hf, C = G.config.COMBAT;
  for (const u of [...U.list]) G.movers.remove(u.mover); U.list.length = 0;
  const s = U.spawn('infantry', 0, -20, 60), m = U.spawn('scout', 0, -14, 60), foe = U.spawn('scout', 1, -20, 72);    // (within the rifles' range of 15)
  U.stop([s, m, foe]);
  const det = U.detectOf(s), range = s.weapons[0].w.range;
  const open = U.hitChance(foe, s);
  // Churn the ground under both to cratered earth (wear 1+).
  for (const x of [-20, -14]) { const k = hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(60))); for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) S.damage[k + dj * hf.verts + di] = 1.5; }
  const rough = U.hitChance(foe, s), mechRough = U.hitChance(foe, m);
  G.step(0.5);
  // Muzzle flash size for a rifle shot.
  const sizes = []; const mz = G.effects.muzzle.bind(G.effects);
  G.effects.muzzle = (x, y, z, size) => { sizes.push(size); return mz(x, y, z, size); };
  foe.hp = foe.maxHp = 1e6;
  G.step(1);
  G.effects.muzzle = mz;
  return { det, range, open, rough, mechRough, level: s.coverLevel, mlevel: m.coverLevel, rifle: Math.max(0, ...sizes), trench: C.trenchCover };
});
check(Math.abs(v35.det - 0.3) < 1e-9 && v35.range === 15, `Infantry detection 30% (${(v35.det * 100).toFixed(0)}%), rifle range 15 since v52 (${v35.range})`);
check(Math.abs(v35.rough - v35.open * (1 - v35.trench)) < 0.02 && v35.level === 2, `on cratered ground Infantry take full cover: hit chance ${(v35.open * 100).toFixed(0)}% -> ${(v35.rough * 100).toFixed(0)}%, a green C`);
check(v35.mechRough > v35.rough && v35.mlevel === 0, `(a mech on the same ground gets nothing: ${(v35.mechRough * 100).toFixed(0)}%)`);
check(v35.rifle >= 0.5, `rifle muzzle flashes are bigger (size ${v35.rifle}, was 0.22; a Light Mech's MG is 0.4)`);

check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);

// ---- in a match: power capped at 2000; a demolished turret gives half its cost back ----
const mp = await (await browser.newContext({ ...devices['iPad Pro 11 landscape'] })).newPage();
const w2 = watchPage(mp, server.url);
await mp.goto(server.url + '?map=sample');
await mp.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
const m = await mp.evaluate(() => {
  const G = window.__game, T = G.match.teams[0];
  G.pause(); G.game.started = true;
  T.credits = 1990; G.step(5);
  const capped = T.credits;
  G.render(); G.hud.update(1);                // (the HUD text refreshes a few times a second: make sure it has)
  const label = document.getElementById('credits').textContent;
  // Demolish refund (it would go over the cap: stays at 2000), then lower.
  T.credits = 1000;
  const U = G.units, C = G.construction;
  const bld = U.spawn('builder', 0, 25, 78);
  const r = C.order([bld], C.plan('turret', 30, 80)), j = r.jobs[0];
  if (!j) return { err: r.refused };
  for (let k = 0; k < 40 && !j.done; k++) G.step(1);
  const before = T.credits;
  C.demolish([bld], j.structure);
  for (let k = 0; k < 20 && j.structure.alive; k++) G.step(1);
  const inc = G.match.income(0);
  return { capped, label, refund: T.credits - before, inc };
});
if (m.err) console.log('turret refused:', m.err);
check(m.capped === 2000 && /max/.test(m.label), `power stops at 2000 (${m.capped}; shown "${m.label}")`);
const want = 180 * 0.5;
check(Math.abs(m.refund - want - m.inc * 6) < m.inc * 6 + 1 && m.refund > want, `demolishing a turret gives ⚡${want} back (credits rose by ${m.refund.toFixed(0)}, with income)`);
check(w2.errors.length === 0, `match: no console/page errors${w2.errors.length ? ':\n   ' + w2.errors.join('\n   ') : ''}`);

await browser.close();
await server.close();
done();
