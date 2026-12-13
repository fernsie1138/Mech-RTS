// Moonscape tile set (v96), in the browser. The editor opens on its map list (?pick), which has New Map; New asks
// for the Tile set first (Country Farmland / Moonscape). A Moonscape random layout: the moon ground tiles, no trees,
// the tree and farm tools hidden, the river tool called Canyon, dry canyons with cliff walls and bridges. Then Test:
// the game on it (tile set, no water, greys). Screenshots (moon-*.png). No errors. Run: node tests/moonscape.mjs
import { serve, outDir, playwright, checker, watchPage, tapTool } from './harness.mjs';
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

// ---- The opening list has New Map; New asks for the tile set first ----
await page.waitForFunction(() => document.getElementById('dlgOpen').classList.contains('open'), null, { timeout: 60000 });
await page.tap('#btnOpenNew');
await page.waitForFunction(() => document.getElementById('dlgNew').classList.contains('open'), null, { timeout: 60000 });
const ts = await page.$$eval('#newTileset [data-tileset]', bs => bs.map(b => b.textContent + (b.classList.contains('on') ? '*' : '')));
const first = await page.evaluate(() => document.querySelector('#dlgNew .box').children[1].id);
check(ts.join() === 'Country Farmland*,Moonscape,Desert' && first === 'newTileset', `New Map from the opening list: Tile set first (${first}): ${ts.join(', ')}`);
await page.screenshot({ path: join(out, 'moon-new.png'), timeout: 120000 });
await page.tap('#newTileset [data-tileset="moon"]');
check(/Moonscape/.test(await page.textContent('#newTilesetNote')), `Moonscape picked: "${await page.textContent('#newTilesetNote')}"`);
await page.tap('#btnNewLayout');
await page.waitForFunction(() => /Random layout/.test(document.getElementById('status').textContent), null, { timeout: 60000 });
const ed = await page.evaluate(() => {
  const E = window.__editor, m = E.map, vis = t => getComputedStyle(document.querySelector(`[data-tool="${t}"]`)).display !== 'none';
  return { ts: m.meta.tileset, cfg: E.config.TILESET, trees: m.trees.length, forest: vis('forest'), tree: vis('tree'), farms: getComputedStyle(document.querySelector('#tools .cat[data-cat="farms"]')).display !== 'none',
    river: document.querySelector('[data-tool="river"]').textContent, cat: document.getElementById('catWater').textContent, wet: E.view.water.wetCount(), ground: E.view.terrain.grassReady };
});
check(ed.ts === 'moon' && ed.cfg === 'moon' && !ed.trees && ed.wet === 0, `Moonscape layout: tile set ${ed.ts} (live ${ed.cfg}), ${ed.trees} trees, ${ed.wet} wet samples`);
check(!ed.forest && !ed.tree && !ed.farms && ed.river === 'Canyon' && ed.cat === 'Canyons, Roads', `tools: Forest ${ed.forest}, Tree ${ed.tree}, Farms ${ed.farms}; river tool "${ed.river}", menu "${ed.cat}"`);

// A layout known to have a canyon and a bridge (seed 33), for the pictures.
const br = await page.evaluate(async () => {
  const E = window.__editor, { randomLayout } = await import('./src/maps/layout.js');
  E.replaceMap(Object.assign(randomLayout(33, 'Moon 33', 256), {}), 'Moon 33');
  const b = E.map.buildings.find(b => b.type === 'bridge');
  const v = E.view; v.rts.target.set(b.x, b.y, b.z); v.rts.distance = 55; v.rts.yaw = b.rot + 0.9; v.rts.pitch = 0.6; v.rts.update(0);
  for (let k = 0; k < 40; k++) v.update(0.016, Infinity);
  v.render();
  return { x: b.x, z: b.z, y: b.y, floor: E.map.hf.heightAt(b.x, b.z), cliffs: E.map.surface.cliff.reduce((a, c) => a + c, 0), tileset: E.map.meta.tileset };
});
check(br.tileset === 'moon' && br.y - br.floor > 4 && br.cliffs > 1000, `a canyon bridge at (${br.x.toFixed(0)}, ${br.z.toFixed(0)}): deck ${br.y.toFixed(1)} over the floor ${br.floor.toFixed(1)}; ${br.cliffs} cliff samples`);
await page.waitForTimeout(600);
await page.screenshot({ path: join(out, 'moon-canyon.png'), timeout: 120000 });

// The canyon tool: a stroke carves a dry gorge (no water).
const cy = await page.evaluate(() => {
  const E = window.__editor, hf = E.map.hf;
  E.selectTool('river'); E.state.size = 10;
  const h0 = hf.heightAt(-60, 60);
  const pick = E.view.pickGround;
  E.state.stroke = E.beginStroke('river', -75, 60);
  let px = -75; E.view.pickGround = () => ({ x: px, z: 60 });
  for (; px <= -45; px += 1) E.paintStep(0.05);
  E.endStroke(); E.view.pickGround = pick;
  return { h0, h1: hf.heightAt(-60, 60), wet: E.view.water.wetCount(), hint: document.getElementById('hint').textContent };
}).catch(e => ({ err: e.message }));
check(!cy.err && cy.h0 - cy.h1 > 4 && cy.wet === 0 && /canyon/i.test(cy.hint), `Canyon tool: ground ${cy.h0?.toFixed(1)} -> ${cy.h1?.toFixed(1)}, ${cy.wet} wet samples; hint "${cy.hint ?? cy.err}"`);

// Back to Country Farmland: the tools come back.
await page.tap('#btnNew');
check(await page.$eval('#newTileset [data-tileset="moon"]', b => b.classList.contains('on')), 'New remembers the map\'s tile set (Moonscape)');
await page.tap('#newTileset [data-tileset="farm"]');
await page.tap('#btnNewFlat');
await page.waitForFunction(() => window.__editor.map.meta.tileset === 'farm', null, { timeout: 30000 });
const fm = await page.evaluate(() => ({ cfg: window.__editor.config.TILESET, tree: getComputedStyle(document.querySelector('[data-tool="tree"]')).display, river: document.querySelector('[data-tool="river"]').textContent, farms: getComputedStyle(document.querySelector('#tools .cat[data-cat="farms"]')).display }));
check(fm.cfg === 'farm' && fm.tree !== 'none' && fm.farms !== 'none' && fm.river === 'River', `Country Farmland flat map: tools back (tree ${fm.tree}, farms ${fm.farms}, "${fm.river}")`);

// ---- The moon in a match ----
await page.evaluate(async () => {
  const E = window.__editor, { randomLayout } = await import('./src/maps/layout.js');
  E.config.setTileset('moon');
  const m = randomLayout(33, 'Moon 33', 256);
  E.replaceMap(m, 'Moon 33');
});
await Promise.all([page.waitForURL(/index\.html\?map=@test/, { timeout: 60000 }), page.tap('#btnTest')]);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
// (again with the photo tiles on, which the software renderer otherwise leaves off)
await page.goto(server.url + 'index.html?map=@test&grass=1');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
await page.waitForFunction(() => window.__game.view.terrain.grassReady, null, { timeout: 30000 }).catch(() => {});
const g = await page.evaluate(() => {
  const G = window.__game, W = G.world;
  const b = G.map.buildings.find(b => b.type === 'bridge');
  const moon = performance.getEntriesByType('resource').some(e => /assets\/moon\.jpg/.test(e.name)), grass = performance.getEntriesByType('resource').some(e => /assets\/grass\.jpg/.test(e.name));
  G.setFog(false);                                     // (the canyon is far from your units: unexplored, so black)
  if (b) { const r = G.rts; r.target.set(b.x, b.y, b.z); r.distance = 50; r.yaw = b.rot + 0.9; r.pitch = 0.65; r.update(0); }
  return { ts: G.config.TILESET, meta: G.map.meta.tileset, wet: W.water.wetCount(), trees: G.view.forest.trees.length, bridge: !!b, moon, grass, ready: G.view.terrain.grassReady };
});
check(g.ts === 'moon' && g.meta === 'moon' && g.wet === 0 && !g.trees && g.bridge, `the game on the moon: tile set ${g.ts} (map ${g.meta}), ${g.wet} wet samples, ${g.trees} trees, a bridge ${g.bridge}`);
check(g.moon && !g.grass && g.ready, `the ground drawn with the moon tiles (moon.jpg loaded ${g.moon}, grass.jpg ${g.grass}, drawn ${g.ready})`);
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'moon-game-canyon.png'), timeout: 120000 });
await page.evaluate(() => { const G = window.__game; G.fireAt(0, 0, 'shell'); G.fireAt(6, 4, 'shell'); });
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'moon-game.png'), timeout: 120000 });
check(w.errors.length === 0, `no errors (${w.errors.slice(0, 3).join(' | ')})`);
await browser.close(); server.close();
done();
