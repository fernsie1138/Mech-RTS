// Equipment (v74) in the browser (sandbox): a squad with Entrenching Tools gets a "Dig" panel with only Trench and
// Foxhole, and digs a foxhole; a Sensor Unit finds an enemy behind cover as a red blip (drawn on the ground and the
// minimap, not tappable); equipment letters (E, S, ECM) show by the health bars. Screenshots. No errors.
// Run: node tests/equipment.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
await page.evaluate(() => { const G = window.__game; G.pause(); });
const g = (fn, a) => page.evaluate(fn, a);

// A digging squad, on open ground.
const s = await g(async () => {
  const G = window.__game, W = { arm: (u, ids) => (u.weapons = ids.map(id => ({ id, w: G.config.WEAPONS[id], cool: 0, salvo: null }))) };
  const s = { x: 40, z: 60 };
  for (const u of G.units.list) if (Math.hypot(u.x - s.x, u.z - s.z) < 70) u.alive = false;
  const inf = G.units.spawn('infantry', 0, s.x, s.z + 8);
  inf.weapons = W.arm(inf, ['etool', 'rifle', 'rifle', 'rifle', 'rifle']);
  G.units.stop([inf]);
  G.commander.setSelection([inf]);
  G.rts.target.set(s.x, G.heightAt(s.x, s.z), s.z); G.rts.distance = 40; G.rts.yaw = 0.5; G.rts.pitch = 0.8; G.rts.update(0); G.render();
  return s;
});
await page.waitForTimeout(300);
const panel = await g(() => {
  const P = document.getElementById('buildpanel');
  return { dig: P.classList.contains('dig'), shown: [...P.querySelectorAll('.btn[data-build]')].filter(b => b.offsetParent).map(b => b.dataset.build) };
});
check(panel.dig && panel.shown.sort().join() === 'foxhole,trench', `a squad with Entrenching Tools: a Dig panel with only ${panel.shown.join(', ')}`);
await page.screenshot({ path: join(out, 'equipment-dig-panel.png') });
await page.tap('[data-build="foxhole"]');
const p = await g(([x, z]) => { const G = window.__game, v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }, [s.x, s.z]);
await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(200);
const ordered = await g(() => window.__game.construction.jobs.filter(j => j.kind === 'foxhole').length);
check(ordered === 1, 'a tap orders a foxhole');
const dug = await g(([x, z]) => { const G = window.__game, C = G.construction, h0 = G.heightAt(x, z); for (let k = 0; k < 60 && C.jobs.some(j => !j.done); k++) G.step(1);
  return { left: C.jobs.filter(j => !j.done).length, deep: h0 - G.heightAt(x, z), bags: C.bags.length }; }, [s.x, s.z]);
check(dug.left === 0 && dug.deep > 0.8 && dug.bags > 10, `the squad digs it (${dug.deep.toFixed(2)} deep, ${dug.bags} sandbags)`);
// A plain squad: no build panel.
await g(() => { const G = window.__game, u = G.units.spawn('infantry', 0, 50, 70); G.commander.setSelection([u]); G.render(); });
await page.waitForTimeout(400);
const plain = await g(() => getComputedStyle(document.getElementById('buildpanel')).display);
check(plain === 'none', `a squad without tools: no build panel (${plain})`);

// Sensors and blips: fog on, a Medium Mech with a sensor; an enemy behind a house-sized ridge.
const b = await g(async () => {
  const G = window.__game, W = { arm: (u, ids) => (u.weapons = ids.map(id => ({ id, w: G.config.WEAPONS[id], cool: 0, salvo: null }))) };
  G.setFog(true);
  for (const u of G.units.list) if (u.team === 1) u.alive = false;
  const m = G.units.spawn('medium', 0, 40, 40); W.arm(m, ['vsensor', 'ac20']);
  const ec = G.units.spawn('assault', 0, 55, 40); W.arm(ec, ['ecm', 'c40']);
  // An enemy Light Mech 33 away: inside the Medium's stock sight (40), outside what it can spot (sight 60 x its
  // detection 45% = 27), so not seen; a blip.
  const e = G.units.spawn('scout', 1, 40, 7); e.weapons = [];
  G.units.stop([m, ec, e]);
  for (let k = 0; k < 6; k++) G.step(0.25);
  G.commander.setSelection([m, ec]);
  G.rts.target.set(40, G.heightAt(40, 25), 25); G.rts.distance = 60; G.rts.yaw = 0; G.rts.pitch = 0.9; G.rts.update(0); G.render();
  return { seen: G.vision.sees(0, e), blip: G.units.blip(0, e), drawn: G.mechView.blipCount, icons: G.mechView.iconKeys.filter(k => /^W(E|S|ECM)$/.test(k)) };
});
check(!b.seen && b.blip && b.drawn >= 1, `an enemy the side can't see is a sensor blip, drawn (seen ${b.seen}, blip ${b.blip}, ${b.drawn} drawn)`);
check(['WE', 'WS', 'WECM'].every(k => b.icons.includes(k)), `E, S and ECM icons exist (${b.icons.join(', ')})`);
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'equipment-blip.png') });
await g(() => { const G = window.__game; G.rts.target.set(47, G.heightAt(47, 40), 40); G.rts.distance = 18; G.rts.pitch = 0.5; G.rts.update(0); G.render(); });
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'equipment-icons.png') });

check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
