// Target Ground and Artillery smoke (v36), plus the title screen. Checks:
//   title: shown when the game loads, with New Game / Load Game / Map Editor / Instructions; Instructions shows the
//   controls and Back returns; How combat works opens; Map Editor opens the editor; New Game starts the match;
//   Target Ground: the button, then a tap on the ground: the selected units fire at the spot (cratering it) and keep
//   at it; one out of range walks up first; a move order ends it;
//   smoke: the Smoke button, then a tap: the Artillery deploys and fires one smoke shell, then holds; the cloud
//   blocks line of sight (spotting) and the fog of war, lasts 20-40 s, and the gun can't fire smoke again for 60 s
//   (the button counts down); clouds are saved and loaded;
//   no console errors.
// Run: node tests/targeting.mjs
import { serve, outDir, playwright, checker, watchPage, newGame } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// ---- Title screen (a match) ----
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  const vis = id => page.isVisible(id);
  const labels = await page.evaluate(() => [...document.querySelectorAll('#titleMenu .btn')].map(b => b.textContent.trim()));
  check(await vis('#startScreen') && labels.join('|') === 'New Game|Continue Game|Load Game|Map Editor|Testing Area|Instructions|Unit Stats', `the title screen shows: ${labels.join(', ')}`);
  await page.screenshot({ path: join(out, 'title.png') });
  check(await page.evaluate(() => document.body.classList.contains('compact')), 'the iPad gets the compact layout by default');
  await page.tap('#btnInstructions');
  check(await vis('#instructions') && !(await vis('#titleMenu')) && /Target Ground/.test(await page.textContent('#instructions')), 'Instructions shows how to play (with Target Ground and Smoke)');
  await page.screenshot({ path: join(out, 'title-instructions.png') });
  await page.tap('#btnCombatHelp');
  check(await vis('#helpScreen'), '... and "How combat works" opens from there');
  await page.tap('#helpClose');
  await page.tap('#btnInstrBack');
  check(await vis('#titleMenu') && !(await vis('#instructions')), 'Back returns to the menu');
  const t0 = await page.evaluate(() => window.__game.state.time);
  await newGame(page);
  await page.waitForTimeout(500);
  check(!(await vis('#startScreen')) && (await page.evaluate(() => window.__game.state.time)) > t0, 'New Game starts the match');
  // Map Editor (a fresh load).
  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  await Promise.all([page.waitForURL(/editor\.html/, { timeout: 30000 }), page.tap('#btnTitleEditor')]);
  await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });
  await page.waitForSelector('#dlgOpen.open', { timeout: 10000 }).catch(() => {});
check(/editor\.html/.test(page.url()) && await page.isVisible('#dlgOpen'), `Map Editor opens the editor, asking which map (${page.url().replace(server.url, '')})`);
  check(w.errors.length === 0, `title: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
  await ctx.close();
}

// ---- Target Ground and smoke (sandbox) ----
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.evaluate(() => { window.__game.config.CAMERA.tapMaxTime = 1e5; window.__game.config.CAMERA.strokeHoldMs = 1e9; });

// Through the buttons: select a Heavy Mech, Target Ground, tap a spot.
const tg = await page.evaluate(() => {
  const G = window.__game, U = G.units;
  G.pause();
  for (const u of [...U.list]) G.movers.remove(u.mover); U.list.length = 0;
  const h = U.spawn('assault', 0, 20, 20), far = U.spawn('scout', 0, 26, 20);
  U.stop([h, far]);
  G.commander.setSelection([h, far]);
  G.rts.target.set(22, G.heightAt(22, 30), 32); G.rts.distance = 60; G.rts.yaw = 0; G.rts.update(0); G.render();
  const v = new G.THREE.Vector3(20, G.heightAt(20, 38), 38).project(G.camera);
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
});
await page.evaluate(() => window.__game.render());
await page.waitForTimeout(100);
check(await page.isVisible('#btnTarget'), 'with armed units selected a Target Ground button shows');
await page.tap('#btnTarget');
await page.mouse.click(tg.x, tg.y);
const g1 = await page.evaluate(() => {
  const G = window.__game, U = G.units, h = U.list[0], far = U.list[1], t = h.attackTarget;
  const y0 = G.heightAt(t.x, t.z), shots0 = U.stats.shots;
  const explosions = [];
  const ex = G.damage.explode.bind(G.damage);
  G.damage.explode = (x, z, ...a) => { explosions.push(Math.hypot(x - t.x, z - t.z)); return ex(x, z, ...a); };
  G.step(6);
  G.damage.explode = ex;
  const near = explosions.filter(d => d < 4).length;
  return { ground: !!t?.isGround, at: t && [t.x, t.z], order: h.order, shots: U.stats.shots - shots0, near, n: explosions.length, dug: y0 - G.heightAt(t.x, t.z), stillOn: h.order === 'attack' && h.attackTarget === t, farD: Math.hypot(far.x - t.x, far.z - t.z) };
});
check(g1.ground && Math.hypot(g1.at[0] - 20, g1.at[1] - 38) < 2, `tapping the ground sets a ground target (${g1.at?.map(v => v.toFixed(1))})`);
check(g1.shots > 4 && g1.near >= 3 && g1.dug > 0.05, `they fire at the spot: ${g1.shots} shots, ${g1.near} of ${g1.n} bursts within 4 of it, the ground ${g1.dug.toFixed(2)} lower`);
check(g1.stillOn, '... and keep at it (the order stays)');
const g2 = await page.evaluate(() => {
  const G = window.__game, U = G.units, h = U.list[0];
  const t = U.attackGround([h], 20, 80)[0].attackTarget;
  const d0 = Math.hypot(h.x - 20, h.z - 80);
  G.step(8);
  const d1 = Math.hypot(h.x - 20, h.z - 80);
  U.order([h], 'move', 10, 10);
  return { d0, d1, range: Math.max(...h.weapons.map(wi => wi.w.range)), after: h.attackTarget, order: h.order };
});
check(g2.d1 < g2.d0 - 10 && g2.d1 <= g2.range + 2, `a spot out of range: it walks up to it first (${g2.d0.toFixed(0)} -> ${g2.d1.toFixed(0)}; range ${g2.range})`);
check(g2.after === null && g2.order === 'move', 'a move order ends Target Ground');

// ---- Smoke ----
const sm = await page.evaluate(() => {
  const G = window.__game, U = G.units, C = G.config;
  for (const u of [...U.list]) G.movers.remove(u.mover); U.list.length = 0;
  const art = U.spawn('artillery', 0, 20, 10), spot = U.spawn('scout', 0, 20, 30), foe = U.spawn('scout', 1, 20, 46);
  foe.weapons = []; foe.hp = foe.maxHp = 1e6; spot.holdFire = true;
  U.stop([art, spot, foe]);
  G.step(1);
  const seenBefore = U.canSeeDirect(spot, foe) && foe.seenBy[0] > U.time;
  G.setFog(true); G.vision.update(Infinity, true);
  const fogBefore = G.vision.isVisible(0, 20, 46);
  G.commander.setSelection([art]);
  return { seenBefore, fogBefore };
});
await page.evaluate(() => window.__game.render());
await page.waitForTimeout(100);
check(await page.isVisible('#btnSmoke'), 'with Artillery selected a Smoke button shows');
const sp = await page.evaluate(() => { const G = window.__game; G.rts.target.set(20, G.heightAt(20, 30), 40); G.rts.distance = 70; G.rts.update(0); G.render(); const v = new G.THREE.Vector3(20, G.heightAt(20, 38), 38).project(G.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; });
await page.tap('#btnSmoke');
await page.mouse.click(sp.x, sp.y);
const s1 = await page.evaluate(() => {
  const G = window.__game, U = G.units, art = U.list.find(u => u.type === 'artillery'), spot = U.list[1], foe = U.list[2];
  const smokeOrder = art.smokeShot, shells0 = U.stats.shots;
  let t = 0;
  while (!G.smoke.list.length && t < 20) { G.step(0.5); t += 0.5; }
  const c = G.smoke.list[0];
  G.step(3.5);                                    // the cloud grows
  G.vision.update(Infinity, true);
  return {
    smokeOrder, fired: !!c, t, cd: art.smokeCool, deployed: art.deploy, order: art.order, at: c && [c.x, c.z], life: c?.life,
    los: U.canSeeDirect(spot, foe), fogAfter: G.vision.isVisible(0, 20, 46), shells: U.stats.shots - shells0,
  };
});
check(s1.smokeOrder && s1.fired && s1.shells === 1, `the Artillery deploys and fires one smoke shell (${s1.t} s; ${s1.shells} shot)`);
check(Math.hypot(s1.at[0] - 20, s1.at[1] - 38) < 3, `it lands where tapped (${s1.at.map(v => v.toFixed(1))})`);
check(s1.order === 'idle' && s1.deployed === 1, 'then it holds, still deployed');
check(s1.life >= 20 && s1.life <= 40, `the cloud lasts ${s1.life.toFixed(0)} s (20-40)`);
await page.evaluate(() => { const G = window.__game; G.setFog(false); G.rts.target.set(20, G.heightAt(20, 34), 30); G.rts.distance = 70; G.rts.update(0); for (let k = 0; k < 10; k++) G.step(0.5); G.render(); });
await page.screenshot({ path: join(out, 'smoke.png') });
check(s1.los === false, 'the cloud blocks the line of sight between the units on either side');
const seen = await page.evaluate(() => { const G = window.__game; G.step(1.5); return window.__game.units.list[2].seenBy[0] > window.__game.units.time; });
check(!seen, 'the enemy behind it is no longer spotted');
check(s1.fogAfter === false, 'and the fog of war stays dark behind it');
await page.waitForTimeout(300);
s1.btn = await page.textContent('#btnSmoke');
check(/Smoke 5\d|Smoke 60/.test(s1.btn) && s1.cd > 50, `the next smoke shell is a minute away: the button reads "${s1.btn}"`);
const s2 = await page.evaluate(() => {
  const G = window.__game, U = G.units, art = U.list.find(u => u.type === 'artillery');
  const again = U.fireSmoke([art], 20, 40);
  return { sent: again.sent.length, wait: again.wait };
});
check(s2.sent === 0 && s2.wait > 40, `fired again too soon: refused, ready in ${s2.wait.toFixed(0)} s`);
// Saved and loaded with the cloud.
const sv = await page.evaluate(async () => {
  const G = window.__game, save = await G.captureSave();
  await G.applySave(JSON.parse(JSON.stringify(save)));
  const art = G.units.list.find(u => u.type === 'artillery');
  return { clouds: G.smoke.list.length, saved: save.smoke.length, cd: art.smokeCool };
});
check(sv.saved === 1 && sv.clouds === 1 && sv.cd > 40, `saved and loaded: the cloud (${sv.clouds}) and the cooldown (${sv.cd.toFixed(0)} s)`);
const s3 = await page.evaluate(() => {
  const G = window.__game, U = G.units, spot = U.list.find(u => u.type === 'scout' && u.team === 0), foe = U.list.find(u => u.team === 1);
  G.step(41);
  return { clouds: G.smoke.list.length, los: U.canSeeDirect(spot, foe), cd: U.list.find(u => u.type === 'artillery').smokeCool };
});
check(s3.clouds === 0 && s3.los, 'after 40 s the cloud is gone and they can see each other again');
check(s3.cd < 20, `the smoke cooldown counts down (${s3.cd.toFixed(0)} s left)`);
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);

await browser.close();
await server.close();
done();
