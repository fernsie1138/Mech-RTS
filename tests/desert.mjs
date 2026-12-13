// Desert tile set (v102), in the browser. New Map offers Desert; a Desert random layout: the desert ground tiles,
// no trees, the tree and farm tools hidden, the river tool called Canyon, no water. Then Test: the game on it
// (desert.jpg drawn, not grass.jpg; the minimap's plain ground sand-coloured). Screenshots (desert-*.png).
// No errors. Run: node tests/desert.mjs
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
await page.goto(server.url + 'editor.html?pick');
await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 60000 });
await page.evaluate(() => { const c = window.__editor.config.CAMERA; c.tapMaxTime = 1e5; c.strokeHoldMs = 1e9; });
await page.waitForFunction(() => document.getElementById('dlgOpen').classList.contains('open'), null, { timeout: 60000 });
await page.tap('#btnOpenNew');
await page.waitForFunction(() => document.getElementById('dlgNew').classList.contains('open'), null, { timeout: 60000 });
await page.tap('#newTileset [data-tileset="desert"]');
const note = await page.textContent('#newTilesetNote');
check(/Desert/.test(note) && await page.$eval('#newTileset [data-tileset="desert"]', b => b.classList.contains('on')), `Desert picked: "${note}"`);
await page.screenshot({ path: join(out, 'desert-new.png'), timeout: 120000 });
await page.tap('#btnNewLayout');
await page.waitForFunction(() => /Random layout/.test(document.getElementById('status').textContent), null, { timeout: 60000 });
const ed = await page.evaluate(() => {
  const E = window.__editor, m = E.map, vis = t => getComputedStyle(document.querySelector(`[data-tool="${t}"]`)).display !== 'none';
  return { ts: m.meta.tileset, cfg: E.config.TILESET, trees: m.trees.length, wet: E.view.water.wetCount(), forest: vis('forest'), tree: vis('tree'),
    farms: getComputedStyle(document.querySelector('#tools .cat[data-cat="farms"]')).display !== 'none', river: document.querySelector('[data-tool="river"]').textContent };
});
check(ed.ts === 'desert' && ed.cfg === 'desert' && !ed.trees && ed.wet === 0, `Desert layout: tile set ${ed.ts} (live ${ed.cfg}), ${ed.trees} trees, ${ed.wet} wet samples`);
check(!ed.forest && !ed.tree && !ed.farms && ed.river === 'Canyon', `tools: Forest ${ed.forest}, Tree ${ed.tree}, Farms ${ed.farms}; river tool "${ed.river}"`);

// A layout with a canyon (seed 44), seen from above it.
const cv = await page.evaluate(async () => {
  const E = window.__editor, { randomLayout } = await import('./src/maps/layout.js');
  E.replaceMap(randomLayout(44, 'Desert 44', 256), 'Desert 44');
  const v = E.view; v.rts.target.set(-20, 0, 20); v.rts.distance = 90; v.rts.pitch = 0.75; v.rts.update(0);
  for (let k = 0; k < 40; k++) v.update(0.016, Infinity);
  v.render();
  return { ts: E.map.meta.tileset, ready: v.terrain.grassReady };
});
await page.waitForFunction(() => window.__editor.view.terrain.grassReady, null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(800);
await page.screenshot({ path: join(out, 'desert-editor.png'), timeout: 120000 });
check(cv.ts === 'desert', `seed 44 layout in the desert (${cv.ts})`);

// ---- In a match ----
await Promise.all([page.waitForURL(/index\.html\?map=@test/, { timeout: 60000 }), page.tap('#btnTest')]);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
await page.goto(server.url + 'index.html?map=@test&grass=1');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
await page.waitForFunction(() => window.__game.view.terrain.grassReady, null, { timeout: 30000 }).catch(() => {});
const g = await page.evaluate(() => {
  const G = window.__game, W = G.world, res = performance.getEntriesByType('resource');
  G.setFog(false);
  // The minimap's colour in the middle of the map's plain ground.
  const mm = G.minimap, d = mm?.img?.data;
  let sand = 0, green = 0;
  if (d) for (let o = 0; o < d.length; o += 4 * 37) { const r = d[o], gg = d[o + 1], b = d[o + 2]; if (r > gg && gg > b && r > 110) sand++; else if (gg > r && gg > b) green++; }
  return { ts: G.config.TILESET, meta: G.map.meta.tileset, wet: W.water.wetCount(), trees: G.view.forest.trees.length,
    desert: res.some(e => /assets\/desert\.jpg/.test(e.name)), grass: res.some(e => /assets\/grass\.jpg/.test(e.name)), ready: G.view.terrain.grassReady, sand, green, mm: !!d };
});
check(g.ts === 'desert' && g.meta === 'desert' && g.wet === 0 && !g.trees, `the game in the desert: tile set ${g.ts} (map ${g.meta}), ${g.wet} wet samples, ${g.trees} trees`);
check(g.desert && !g.grass && g.ready, `the ground drawn with the desert tiles (desert.jpg loaded ${g.desert}, grass.jpg ${g.grass}, drawn ${g.ready})`);
check(!g.mm || g.sand > g.green * 4, `minimap: sand-coloured plain ground (${g.sand} sandy, ${g.green} green pixels sampled; minimap found ${g.mm})`);
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'desert-game.png'), timeout: 120000 });
await page.evaluate(() => { const G = window.__game; G.fireAt(0, 0, 'shell'); G.fireAt(6, 4, 'shell'); });
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'desert-game-craters.png'), timeout: 120000 });
check(w.errors.length === 0, `no errors (${w.errors.slice(0, 3).join(' | ')})`);
await browser.close(); server.close();
done();
