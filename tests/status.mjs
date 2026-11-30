// Status icons over units (D Defend, C cover, H high ground; green good, yellow moderate) and the "How combat
// works" reference page in the Pause menu. No errors.
// Run: node tests/status.mjs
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
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });

const r = await page.evaluate(() => {
  const G = window.__game, C = G.config.COMBAT;
  G.pause();
  for (const u of [...G.units.list]) G.movers.remove(u.mover);
  G.units.list.length = 0; G.commander.setSelection([]);
  // A plain patch of ground: one mech defending, one on rubble, one on a hill above an enemy, one in the open.
  const x = 60, z = 0;
  const hf = G.hf, S = G.surface, raise = (cx, cz, r, h) => {
    for (let j = 0; j < hf.verts; j++) for (let i = 0; i < hf.verts; i++) { const d = Math.hypot(hf.wx(i) - cx, hf.wz(j) - cz); if (d < r) hf.h[j * hf.verts + i] += h * (1 - (d / r) ** 2); }
    hf.changed(0, 0, hf.verts - 1, hf.verts - 1);
  };
  raise(x + 30, z, 9, 8);                                            // a hill
  const k = hf.index(Math.round(hf.gx(x + 10)), Math.round(hf.gz(z)));
  for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) S.base[k + dj * hf.verts + di] = 4;   // SURFACE.RUBBLE
  G.nav.rebuild(); G.view.terrain.rebuildAll();
  const def = G.units.spawn('assault', 0, x, z), rub = G.units.spawn('assault', 0, x + 10, z), hill = G.units.spawn('assault', 0, x + 30, z), open = G.units.spawn('assault', 0, x - 12, z);
  const foe = G.units.spawn('assault', 1, x + 30, z + 22); foe.t = { ...foe.t, range: 0.1 }; foe.hp = foe.maxHp = 1e6;
  G.units.stop([def, rub, hill, open, foe]);
  G.units.defend([def]);
  G.step(1);
  G.rts.target.set(x + 12, G.heightAt(x + 12, z) + 2, z + 6); G.rts.distance = 48; G.rts.yaw = 0; G.rts.update(0);
  G.render();
  const icons = G.mechView.icons, col = (L, i) => { const c = new G.THREE.Color(); icons[L].getColorAt(i, c); return c.getHexString(); };
  return {
    def: [def.defend, def.coverLevel, def.highLevel], rub: [rub.coverLevel, rub.highLevel], hill: [hill.highLevel, Math.round(hill.y - foe.y)], open: [open.coverLevel, open.highLevel, !!open.defend],
    counts: { D: icons.D.count, C: icons.C.count, H: icons.H.count },
    dCol: icons.D.count ? col('D', 0) : null,
    hCols: [...Array(icons.H.count)].map((_, i) => col('H', i)), cCols: [...Array(icons.C.count)].map((_, i) => col('C', i)),
  };
});
await page.screenshot({ path: join(out, 'status-icons.png') });
check(r.def[0] && r.counts.D === 1 && r.dCol === '3dff5a', `a mech in Defend shows a green D (${r.counts.D})`);
check(r.rub[0] === 1 && r.cCols.includes('ffe62e'), `on rubble: a yellow C (moderate cover; level ${r.rub[0]})`);
check(r.hill[0] >= 1 && r.counts.H >= 1, `on a hill ${r.hill[1]} above its enemy: an H (level ${r.hill[0]}: ${r.hill[0] === 2 ? 'green' : 'yellow'})`);
check(r.open[0] === 0 && r.open[1] === 0 && !r.open[2], 'a mech in the open, on level ground, not defending: no icons');

// In a trench: a green C.
const tr = await page.evaluate(() => {
  const G = window.__game, b = G.units.spawn('builder', 0, -40, 20);
  const jobs = G.construction.order([b], G.construction.plan('trench', -50, 0, -30, 0)).jobs;
  for (let t = 0; t < 120 && !jobs.every(j => j.done); t += 1) G.step(1);
  const m = G.units.spawn('medium', 0, -40, 0.3); G.units.stop([m]); G.step(1); G.render();
  return { done: jobs.every(j => j.done), level: m.coverLevel, green: [...Array(G.mechView.icons.C.count)].some((_, i) => { const c = new G.THREE.Color(); G.mechView.icons.C.getColorAt(i, c); return c.getHexString() === '3dff5a'; }) };
});
check(tr.done && tr.level === 2 && tr.green, 'a mech in a trench: a green C (good cover)');

// The reference page: Pause -> How combat works.
await page.tap('#btnPause');
check(await page.isVisible('#btnHelp'), 'the Pause menu has "How combat works"');
await page.tap('#btnHelp');
await page.waitForTimeout(200);
const hp = await page.evaluate(() => { const el = document.getElementById('helpScreen'), t = el.innerText, s = el.querySelector('.scroll'); return { shown: getComputedStyle(el).display === 'flex', t, scrolls: s.scrollHeight > s.clientHeight }; });
check(hp.shown && /How combat works/.test(hp.t) && /Defend/.test(hp.t) && /Trenches/.test(hp.t) && /Detection/.test(hp.t) && /Sight/.test(hp.t), 'it opens a reference page on defending, cover, trenches, sight and detection');
check(/Light Mech\s+46\s+45%/.test(hp.t) && /hit chance = accuracy/.test(hp.t) && /0\.55/.test(hp.t), 'with the current numbers (e.g. Light Mech: sight 46, detection 45%)');
check(hp.scrolls, 'it scrolls');
await page.screenshot({ path: join(out, 'help-page.png') });
await page.tap('#helpClose');
check(!(await page.isVisible('#helpScreen')) && await page.isVisible('#pauseScreen'), 'Close goes back to the Pause menu');
// Changed stats show up on the page.
await page.evaluate(() => { window.__game.config.UNIT_TYPES.scout.detect = 30; });
await page.tap('#btnHelp');
const t2 = await page.evaluate(() => document.getElementById('helpScreen').innerText);
check(/Light Mech\s+46\s+30%/.test(t2), 'it shows changed stats (Light Mech detection set to 30%)');
await page.evaluate(() => { window.__game.config.UNIT_TYPES.scout.detect = 45; });

// On a phone it fits.
const pctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
const pp = await pctx.newPage();
await pp.goto(server.url + '?sandbox');
await pp.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await pp.evaluate(() => window.__game.help.open());
const fit = await pp.evaluate(() => { const b = document.querySelector('#helpScreen .box').getBoundingClientRect(), c = document.getElementById('helpClose').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && c.bottom <= innerHeight; });
await pp.screenshot({ path: join(out, 'help-phone.png') });
check(fit, 'on a phone it fits on screen, with Close in reach');
await pctx.close();

check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
