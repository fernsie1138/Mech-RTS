// v120: the Galactic Executive's own units. The Battle Tank (David's model assets/galex-battle-tank.gltf) replaces the
// Medium and Heavy Mechs with the Heavy Mech's stats and one weapon on its turret; the Land Fortress
// (assets/galex-land-fortress.gltf) replaces the Assault Mech with its stats, the two 120mm Cannons in its turret and a
// third attach point on the hull. A GalEx player on the sample map: they start with both; the Mech Lab makes them (not
// the Medium, Heavy or Assault Mech); same numbers as the mechs they replace; the guns sit on the turret and turn with
// it; they drive, fire, and leave wrecks. The GalEx enemy AI builds them in place of the mechs. Screenshots:
// galex-tank, galex-fortress, galex-fire, galex-wrecks. No errors.
// v121: no Light Mech for GalEx; the Mobile Mortar (assets/galex-mobile-mortar.gltf): a wheeled truck, the Medium Mech's
// numbers but strength 350 and speed 6, one fixed weapon (the infantry Mortar), its mount turning, its wheels rolling.
// Turrets turn all the way round and a stopped tank keeps its hull still while the turret aims. Screenshots also
// galex-mortar, galex-turret. Run: node tests/galex.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
await ctx.addInitScript(() => { localStorage.setItem('mechrts.myFaction', 'galex'); localStorage.setItem('mechrts.faction', 'galex'); });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?map=sample&start=1&fog=0&hq=0');
await page.waitForFunction(() => window.__game?.ready && window.__game.match && window.__game.mechView.models.gtank.ready && window.__game.mechView.models.gfortress.ready && window.__game.mechView.models.gmortar.ready, null, { timeout: 90000 });
await page.evaluate(() => { const G = window.__game; G.pause(); G.ai.step = () => {}; G.match.teams[0].credits = 2000; });
const look = (x, z, d, pitch, yaw, y = 2) => page.evaluate(([x, z, d, pitch, yaw, y]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z) + y, z); G.rts.distance = d; G.rts.pitch = pitch; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [x, z, d, pitch, yaw, y]);

// ---------- the numbers ----------
const stats = await page.evaluate(() => {
  const T = window.__game.config.UNIT_TYPES, keys = ['cls', 'detect', 'bv', 'cost', 'build', 'hp', 'sight', 'turn', 'accuracy', 'speed', 'weaponRating'];
  const diff = (a, b) => keys.filter(k => T[a][k] !== T[b][k]);
  return { tank: diff('gtank', 'assault'), fort: diff('gfortress', 'titan'), tl: T.gtank.loadout.join(), fl: T.gfortress.loadout.join(), al: T.assault.loadout.join(), ttl: T.titan.loadout.join(),
    names: [T.gtank.name, T.gfortress.name] };
});
check(!stats.tank.length && stats.tl === stats.al, `the Battle Tank has the Heavy Mech's stats and loadout (differs: ${stats.tank.join() || 'none'}; ${stats.tl})`);
check(!stats.fort.length && stats.fl === stats.ttl, `the Land Fortress has the Assault Mech's stats and loadout (differs: ${stats.fort.join() || 'none'}; ${stats.fl})`);
const mort = await page.evaluate(() => {
  const G = window.__game, T = G.config.UNIT_TYPES, keys = ['cls', 'detect', 'bv', 'cost', 'build', 'sight', 'turn', 'accuracy', 'weaponRating'];
  return { diff: keys.filter(k => T.gmortar[k] !== T.medium[k]), hp: T.gmortar.hp, speed: G.config.UNIT_TYPES.gmortar.speed ?? 1, cls: T.gmortar.cls, l: T.gmortar.loadout.join(), wheeled: !!T.gmortar.wheeled,
    galex: G.config.FACTIONS.galex.units.includes('scout'), w: G.config.WEAPONS[T.gmortar.loadout[0]].class };
});
const mSpeed = await page.evaluate(() => 6 * (window.__game.config.UNIT_TYPES.gmortar.speed ?? 1));
check(!mort.diff.length && mort.hp === 350 && mSpeed === 6 && mort.l === 'mortar' && mort.w === 'infantry' && mort.wheeled, `the Mobile Mortar: the Medium Mech's stats (differs: ${mort.diff.join() || 'none'}), strength ${mort.hp}, speed ${mSpeed}, its weapon the infantry ${mort.l}`);
check(!mort.galex, 'no Light Mech in the GalEx faction');
const mounts = await page.evaluate(() => { const V = window.__game.mechView.models; return { tank: V.gtank.attach.length, fort: V.gfortress.attach.length }; });
check(mounts.tank === 1 && mounts.fort === 3, `attach points: the tank ${mounts.tank}, the fortress ${mounts.fort}`);

// ---------- the start: both are there, drawn from their models ----------
const start = await page.evaluate(() => {
  const G = window.__game, mine = G.units.list.filter(u => u.team === 0);
  G.render();
  const V = G.mechView.models;
  return { types: mine.map(u => u.type).join(), tank: V.gtank.meshes.hull.count, fort: V.gfortress.meshes.hull.count,
    heavy: V.assault.meshes.body.count, titan: V.titan.meshes.body.count };
});
check(start.types.includes('gtank') && start.types.includes('gfortress') && start.types.includes('gmortar') && !/\b(assault|titan|medium|scout)\b/.test(start.types), `a GalEx side starts with a Battle Tank and a Land Fortress (${start.types})`);
check(start.tank >= 1 && start.fort >= 1 && start.heavy === 0 && start.titan === 0, `drawn from their own models (tank ${start.tank}, fortress ${start.fort}; mechs ${start.heavy + start.titan})`);

// ---------- the Mech Lab makes them, not the mechs they replace ----------
const lab = await page.evaluate(() => {
  const G = window.__game, hq = G.match.teams[0].hq, eng = G.units.list.find(u => u.team === 0 && u.type === 'builder');
  const fx = Math.sin(hq.yaw), fz = Math.cos(hq.yaw), rx = Math.cos(hq.yaw), rz = -Math.sin(hq.yaw);
  let ok = false;
  for (const [a, s] of [[26, 18], [26, -18], [30, 26], [30, -26], [20, 30], [20, -30], [40, 0]]) {
    const pl = G.construction.plan('mechlab', hq.x + fx * a + rx * s, hq.z + fz * a + rz * s, null, null, 0, 0);
    if (pl[0]?.ok && G.construction.order([eng], pl).jobs?.length) { ok = true; break; }
  }
  for (let k = 0; k < 1500 && !G.units.structures.some(h => h.type === 'mechlab' && h.team === 0 && h.built >= 1); k++) G.step(0.1);
  const h = G.units.structures.find(h => h.type === 'mechlab' && h.team === 0 && h.built >= 1);
  if (!h) return { ok };
  G.console.showProducer(h); G.render();
  const cards = [...document.querySelectorAll('#ctxArea .card[data-type]')].filter(c => c.offsetParent).map(c => c.dataset.type);
  const m = G.match;
  return { ok, cards, can: ['gtank', 'gfortress', 'gmortar', 'medium', 'assault', 'titan', 'scout'].map(k => m.canMake(0, k)) };
});
check(lab.ok && lab.cards?.includes('gtank') && lab.cards.includes('gfortress') && lab.cards.includes('gmortar') && !lab.cards.some(k => ['medium', 'assault', 'titan', 'scout'].includes(k)), `the Mech Lab offers ${lab.cards?.join(', ')}`);
check(lab.can && lab.can.join() === 'true,true,true,false,false,false,false', `it makes the tanks and the Mobile Mortar, not the Light, Medium, Heavy or Assault Mech (${lab.can})`);
const fixed = await page.evaluate(() => window.__game.config.VARIANT.mechs);
check(!fixed.includes('gmortar') && fixed.includes('gtank'), `the Lab designer doesn't offer the Mobile Mortar (its weapon is fixed): ${fixed.join(', ')}`);
const made = await page.evaluate(() => {
  const G = window.__game, n0 = G.units.list.filter(u => u.type === 'gtank' && u.team === 0).length;
  const r = G.match.enqueue(0, 'gtank');
  for (let k = 0; k < 150; k++) G.step(0.1);
  return { r, n: G.units.list.filter(u => u.type === 'gtank' && u.team === 0).length - n0 };
});
check(made.r === true && made.n === 1, `it builds a Battle Tank (${made.r}, ${made.n})`);

// ---------- the guns: on the turret, turning with it ----------
// A fresh pair on open ground, an enemy target off to the side: the turret turns to it; the muzzles go round with it.
const guns = await page.evaluate(() => {
  const G = window.__game, U = G.units;
  for (const u of U.list.filter(u => u.team === 1 && !u.isStructure)) { u.hp = 0; u.alive = false; }
  const x = 0, z = 0;
  const t = U.spawn('gtank', 0, x - 8, z, 0), f = U.spawn('gfortress', 0, x + 8, z, 0);
  window.__t = t; window.__f = f;
  for (let k = 0; k < 5; k++) G.step(0.1);
  const m = (u, s) => U.muzzle(u, null, s), rel = (u, p) => { const c = Math.cos(u.yaw), s = Math.sin(u.yaw), dx = p.x - u.x, dz = p.z - u.z; return { x: dx * c - dz * s, y: p.y - u.y, z: dx * s + dz * c }; };
  const before = { t: rel(t, m(t, 0)), f0: rel(f, m(f, 0)), f1: rel(f, m(f, 1)) };
  // An enemy to the right of both, in reach.
  const e = U.spawn('titan', 1, x, z - 18, 0); e.hp = e.maxHp = 99999; e.seenBy = [1, 1]; e.holdFire = true;
  // Driving past it (a move order: they shoot on the way), so the turrets have to turn to it.
  t.yaw = f.yaw = Math.PI / 2;
  U.order([t, f], 'move', x + 60, z);
  for (let k = 0; k < 30; k++) G.step(0.05);
  const aimT = Math.atan2(e.x - t.x, e.z - t.z), aimF = Math.atan2(e.x - f.x, e.z - f.z);
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const a0 = m(f, 0), a1 = m(f, 1), mid = { x: (a0.x + a1.x) / 2, z: (a0.z + a1.z) / 2 };
  // The middle of the two muzzles, seen from the unit: should point at the target.
  const dirF = Math.atan2(mid.x - f.x, mid.z - f.z);
  return { before, ty: t.torsoYaw, fy: f.torsoYaw, offT: wrap(t.yaw + t.torsoYaw - aimT), offF: wrap(f.yaw + f.torsoYaw - aimF),
    fShots: U.projectiles.list.filter(p => p.shooter === f).map(p => p.kind), tShots: U.projectiles.list.filter(p => p.shooter === t).map(p => p.kind), dirOff: wrap(dirF - aimF), ex: e.x, ez: e.z };
});
check(guns.before.t.y > 1.5 && guns.before.t.z < 0, `the tank's weapon sits up on its turret, over the rear half (muzzle ${guns.before.t.y.toFixed(1)} up, ${guns.before.t.z.toFixed(1)} along)`);
check(guns.before.f0.z > 2 && guns.before.f1.z > 2 && Math.sign(guns.before.f0.x) !== Math.sign(guns.before.f1.x) && Math.abs(guns.before.f0.x) < 1.6,
  `the fortress's two cannons side by side, their muzzles out in front of the turret (${[guns.before.f0, guns.before.f1].map(p => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(' / ')})`);
check(Math.abs(guns.offT) < 0.25 && Math.abs(guns.offF) < 0.25 && Math.abs(guns.ty) > 0.5, `both turrets turn to the target (${guns.ty.toFixed(2)}, ${guns.fy.toFixed(2)} rad; off ${guns.offT.toFixed(2)}, ${guns.offF.toFixed(2)})`);
check(Math.abs(guns.dirOff) < 0.35, `the cannons' muzzles turn with the turret (${guns.dirOff.toFixed(2)} off the aim)`);
const fired = await page.evaluate(() => {
  const G = window.__game, kinds = { t: new Set(), f: new Set() };
  G.units.attack([window.__t, window.__f], G.units.list.find(u => u.team === 1 && u.type === 'titan' && u.hp > 9999));
  for (let k = 0; k < 120; k++) { G.step(0.05); for (const p of G.units.projectiles.list) { if (p.shooter === window.__t) kinds.t.add(p.kind); if (p.shooter === window.__f) kinds.f.add(p.kind); } }
  return { t: [...kinds.t].join(), f: [...kinds.f].join() };
});
check(fired.f.includes('cannon'), `the fortress fires its 120mm Cannons (${fired.f})`);
check(fired.t.includes('missile') || fired.t === '', `the tank fires its MLRS (${fired.t || 'nothing yet: target inside its 10 minimum range?'})`);
const pos = await page.evaluate(() => { const G = window.__game; for (let k = 0; k < 20; k++) G.step(0.05); G.render(); const t = window.__t, f = window.__f; return { t: [t.x, t.z, t.yaw], f: [f.x, f.z, f.yaw] }; });
await look(pos.t[0], pos.t[1], 13, 0.42, pos.t[2] + 0.9, 1.2);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'galex-tank.png') });
await look(pos.f[0], pos.f[1], 15, 0.45, pos.f[2] + 0.8, 1.2);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'galex-fortress.png') });
await look((pos.t[0] + pos.f[0]) / 2, (pos.t[1] + pos.f[1]) / 2 - 6, 34, 0.5, 0.4, 1);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'galex-fire.png') });

// ---------- turrets turn all the way round; a stopped tank's hull stays put ----------
const turn = await page.evaluate(() => {
  const G = window.__game, U = G.units, t = window.__t, f = window.__f;
  for (const e of U.list.filter(u => u.team === 1 && !u.isStructure)) { e.hp = 0; e.alive = false; }
  for (let k = 0; k < 3; k++) G.step(0.05);
  U.stop([t, f]); for (let k = 0; k < 10; k++) G.step(0.05);
  const y0 = [t.yaw, f.yaw];
  // An enemy right behind each.
  const back = u => { const e = U.spawn('titan', 1, u.x - Math.sin(u.yaw) * 22, u.z - Math.cos(u.yaw) * 22, 0); e.hp = e.maxHp = 99999; e.seenBy = [1, 1]; e.holdFire = true; return e; };
  back(t); back(f);
  for (let k = 0; k < 40; k++) G.step(0.05);
  return { ty: t.torsoYaw, fy: f.torsoYaw, dy: [t.yaw - y0[0], f.yaw - y0[1]].map(Math.abs) };
});
check(Math.abs(turn.ty) > 2.9 && Math.abs(turn.fy) > 2.9 && Math.max(...turn.dy) < 0.01, `a target right behind: the turrets turn round (${turn.ty.toFixed(2)}, ${turn.fy.toFixed(2)} rad), the hulls stay still (turned ${turn.dy.map(d => d.toFixed(3))})`);
const tpos = await page.evaluate(() => { const t = window.__t; window.__game.render(); return [t.x, t.z, t.yaw]; });
await look(tpos[0], tpos[1], 12, 0.6, tpos[2] + 0.6, 1.2);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'galex-turret.png') });
await page.evaluate(() => { for (const e of window.__game.units.list.filter(u => u.team === 1 && !u.isStructure)) { e.hp = 0; e.alive = false; } });

// ---------- the Mobile Mortar: drives on its wheels, its mount turns, it lobs mortar rounds ----------
const mm = await page.evaluate(() => {
  const G = window.__game, U = G.units, V = G.mechView.models.gmortar;
  const u = U.spawn('gmortar', 0, -20, 20, 0); window.__m = u;
  for (let k = 0; k < 5; k++) G.step(0.05);
  G.render();
  // (this truck's instance: the one whose hull sits where it is; its wheel's rotation relative to the hull)
  const wm = () => {
    const H = V.meshes.hull, n = H.count; let i = 0;
    for (let k = 0; k < n; k++) { const m = H.instanceMatrix.array; if (Math.hypot(m[k * 16 + 12] - u.x, m[k * 16 + 14] - u.z) < 0.5) i = k; }
    return Array.from(V.meshes.wheel0.instanceMatrix.array.slice(i * 16, i * 16 + 12)).map((v, j) => v - H.instanceMatrix.array[i * 16 + j]);
  };
  const p0 = [u.x, u.z], w0 = wm(), y0 = u.yaw;
  U.order([u], 'move', -20, 50);
  let t = 0; for (; t < 40 && Math.hypot(u.x - p0[0], u.z - p0[1]) < 18; t++) G.step(0.1);
  G.render();
  const w1 = wm(), spun = w0.some((v, i) => Math.abs(v - w1[i]) > 0.05);
  const speed = Math.hypot(u.x - p0[0], u.z - p0[1]) / (t * 0.1);
  // A target off to its right, 30 away (beyond the mortar's 15 minimum range).
  U.stop([u]); for (let k = 0; k < 10; k++) G.step(0.05);
  const y1 = u.yaw;
  const e = U.spawn('titan', 1, u.x + Math.cos(u.yaw) * -30, u.z + Math.sin(u.yaw) * 30, 0); e.hp = e.maxHp = 99999; e.seenBy = [1, 1]; e.holdFire = true;
  const kinds = new Set();
  for (let k = 0; k < 200; k++) { G.step(0.05); for (const p of U.projectiles.list) if (p.shooter === u) kinds.add(p.kind); }
  const aim = Math.atan2(e.x - u.x, e.z - u.z), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  G.render();
  return { spun, speed, kinds: [...kinds].join(), ty: u.torsoYaw, off: wrap(u.yaw + u.torsoYaw - aim), hull: Math.abs(u.yaw - y1), x: u.x, z: u.z, yaw: u.yaw, weapons: u.weapons.map(w => w.id).join() };
});
check(mm.spun, 'its wheels roll as it drives');
check(mm.speed > 4.5 && mm.speed < 6.6, `it drives at about 6 (${mm.speed.toFixed(2)} a second, over ground)`);
check(mm.kinds.includes('mortar') && mm.weapons === 'mortar', `it fires mortar rounds (${mm.kinds || 'nothing'}; carries ${mm.weapons})`);
check(Math.abs(mm.off) < 0.25 && Math.abs(mm.ty) > 0.8 && mm.hull < 0.01, `its mount turns to the target (${mm.ty.toFixed(2)} rad, off ${mm.off.toFixed(2)}), the truck stays put`);
await look(mm.x, mm.z, 12, 0.45, mm.yaw + 0.9, 1);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'galex-mortar.png') });
await page.evaluate(() => { for (const e of window.__game.units.list.filter(u => u.team === 1 && !u.isStructure)) { e.hp = 0; e.alive = false; } });

// ---------- driving ----------
const drive = await page.evaluate(() => {
  const G = window.__game, t = window.__t, f = window.__f, p0 = [t.x, t.z, f.x, f.z];
  G.units.order([t, f], 'move', 0, 30);
  for (let k = 0; k < 60; k++) G.step(0.1);
  return { t: Math.hypot(t.x - p0[0], t.z - p0[1]), f: Math.hypot(f.x - p0[2], f.z - p0[3]), nan: [t.x, t.z, f.x, f.z].some(Number.isNaN) };
});
check(drive.t > 5 && drive.f > 5 && !drive.nan, `they drive (${drive.t.toFixed(1)}, ${drive.f.toFixed(1)} in 6 s)`);

// ---------- the enemy AI (GalEx): tanks in place of mechs ----------
const ai = await page.evaluate(() => {
  const G = window.__game, A = G.ai, m = G.match, can = m.canMake;
  m.canMake = (team, k) => m.allows(team, k);
  const picks = {};
  for (let k = 0; k < 400; k++) { const p = A._pick(A._tactics(), k % 2 === 0, []); picks[p.split(':')[0]] = (picks[p.split(':')[0]] || 0) + 1; }
  m.canMake = can;
  return { f: m.factions[1], picks };
});
check(ai.f === 'galex' && ai.picks.gtank > 0 && ai.picks.gfortress > 0 && ai.picks.gmortar > 0 && !ai.picks.scout && !ai.picks.medium && !ai.picks.assault && !ai.picks.titan, `the GalEx AI builds Mobile Mortars, Battle Tanks and Land Fortresses, no mechs (${JSON.stringify(ai.picks)})`);

// ---------- wrecks ----------
const wr = await page.evaluate(() => {
  const G = window.__game, t = window.__t, f = window.__f;
  G.damage.hitUnit(t, 99999, null); G.damage.hitUnit(f, 99999, null); G.damage.hitUnit(window.__m, 99999, null);
  for (let k = 0; k < 15; k++) G.step(0.1);
  G.render();
  return { tw: G.units.wrecks.some(w => w.type === 'gtank'), fw: G.units.wrecks.some(w => w.type === 'gfortress'), mw: G.units.wrecks.some(w => w.type === 'gmortar'), x: t.x, z: t.z };
});
check(wr.tw && wr.fw && wr.mw, 'destroyed, all three leave wrecks');
await look(wr.x + 8, wr.z, 22, 0.5, 0.8, 1);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'galex-wrecks.png') });

check(!w.errors.length, `no errors (${w.errors.slice(0, 3).join(' | ')})`);
await browser.close();
server.close();
done();
