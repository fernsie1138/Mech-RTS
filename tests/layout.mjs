// Editor New -> Random layout (v75): a map with roads, buildings, water and trees; undo goes back. Screenshot. No errors.
// Run: node tests/layout.mjs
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
await page.goto(server.url + 'editor.html');
await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });

const b0 = await page.evaluate(() => window.__editor.map.buildings.length);
await page.tap('#btnNew');
check(await page.isVisible('#btnNewLayout'), 'New offers "Random layout"');
await page.tap('#btnNewLayout');
await page.waitForFunction(() => /Random layout/.test(document.getElementById('status').textContent), null, { timeout: 60000 });
const r = await page.evaluate(() => {
  const E = window.__editor, m = E.map, sf = m.surface, L = m.meta.layout;
  let road = 0, water = 0; for (let k = 0; k < sf.base.length; k++) { if (sf.base[k] === 3) road++; if (sf.features[k] & 1) water++; }
  return { L, buildings: m.buildings.length, drawn: E.view.buildings?.pieces?.length ?? -1, road, water, trees: E.view.forest.trees.length, lines: sf.roads.lines.length, status: document.getElementById('status').textContent };
});
check(r.buildings > 10 && r.drawn > 0 && r.road > 1000 && r.trees > 100 && r.lines > 2,
  `a random layout: ${r.buildings} buildings (${r.drawn} pieces drawn), ${r.road} road samples (${r.lines} centrelines), ${r.water} water samples, ${r.trees} trees; ${JSON.stringify(r.L)} ("${r.status}")`);
await page.evaluate(() => { const v = window.__editor.view; v.rts.target.set(0, 0, 0); v.rts.distance = 230; v.rts.yaw = 0.3; v.rts.pitch = 0.9; v.rts.update(0); for (let k = 0; k < 40; k++) v.update(0.1, Infinity); v.render(); });
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'random-layout.png') });
const town = await page.evaluate(() => { const m = window.__editor.map, h = m.buildings.find(b => /^house/.test(b.type)); return h && { x: h.x, z: h.z }; });
if (town) {
  await page.evaluate(([x, z]) => { const v = window.__editor.view; v.rts.target.set(x, v.heightAt(x, z), z); v.rts.distance = 70; v.rts.yaw = 0.5; v.rts.pitch = 0.7; v.rts.update(0); for (let k = 0; k < 40; k++) v.update(0.1, Infinity); v.render(); }, [town.x, town.z]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, 'random-layout-town.png') });
}
await page.tap('#btnUndo');
check(await page.evaluate(() => window.__editor.map.buildings.length) === b0, 'Undo goes back to the map before (its buildings)');
check(!w.errors.length, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close(); await server.close();
done();
