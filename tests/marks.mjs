// Weapon marks with counts (v97): a weapon carried twice shows twice, by the health bar and on the unit's panel:
// an Infantry squad with two Heavy Machine Guns shows "HH", two AT Missiles "2×AT". Screenshot marks.png.
// Run: node tests/marks.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ ...devices['iPad Pro 11 landscape'] })).newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?map=@testarea&start=1&hq=0&fog=0');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
const r = await page.evaluate(() => {
  const G = window.__game, W = G.config.WEAPONS, arm = ids => ids.map(id => ({ id, w: W[id], cool: 0, salvo: 0 }));
  const a = G.units.spawn('infantry', 0, 0, 20), b = G.units.spawn('infantry', 0, 6, 20), c = G.units.spawn('infantry', 0, -6, 20);
  a.weapons = arm(['hmg', 'hmg']); b.weapons = arm(['atm', 'atm']); c.weapons = arm(['rifle', 'rifle', 'rifle', 'rifle', 'hmg']);
  G.units.stop([a, b, c]);
  G.commander.setSelection([a, b, c]);
  const r = G.rts; r.target.set(0, 0, 20); r.distance = 22; r.pitch = 0.8; r.yaw = 0; r.update(0);
  G.render();
  const ic = G.mechView.icons;
  return { hh: ic.WHH?.count, at: ic['W2×AT']?.count, h: ic.WH?.count };
});
check(r.hh >= 1 && r.at >= 1 && r.h >= 1, `by the health bars: "HH" ${r.hh}, "2×AT" ${r.at}, "H" ${r.h}`);
await page.waitForTimeout(800);
const panels = await page.evaluate(() => [...document.querySelectorAll('#ctxArea .upanel .ics')].map(e => [...e.querySelectorAll('b.w')].map(b => b.textContent).join(' ')));
check(panels.includes('HH') && panels.includes('2×AT') && panels.includes('H'), `on the unit panels: ${panels.join(' | ')}`);
await page.screenshot({ path: join(out, 'marks.png') });
// Each tile has its letters drawn (orange pixels on the canvas).
const ink = await page.evaluate(() => ['WHH', 'W2×AT', 'WH'].map(k => { const c = window.__game.mechView.icons[k].material.map.image, d = c.getContext('2d').getImageData(0, 0, 64, 64).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 2] < 120) n++; return n; }));
check(ink.every(n => n > 80), `the tiles' letters are drawn (orange pixels: ${ink.join(', ')})`);
check(w.errors.length === 0, `no errors (${w.errors.slice(0, 3).join(' | ')})`);
await browser.close(); server.close();
done();
