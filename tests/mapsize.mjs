// Map sizes and the Random building tools (v72), in the browser. Editor: New offers Small / Medium / Large; a
// Small random map is 128 across and a Large flat map 512; Buildings -> Random and Infrastructure -> Random place a
// different building each tap. Then Test: the game runs on the Small map and on the Large one, everything sized to
// the map (camera bounds, minimap, fog of war, crater texture capped at 2048), water flat. Screenshots. No errors.
// Run: node tests/mapsize.mjs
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
const editor = async () => {
  await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 60000 });
  await page.evaluate(() => { const c = window.__editor.config.CAMERA; c.tapMaxTime = 1e5; c.strokeHoldMs = 1e9; });
};
await page.goto(server.url + 'editor.html?map=sample');
await editor();

// ---- New: the size choice ----
await page.tap('#btnNew');
const sizes = await page.$$eval('#newSize [data-size]', bs => bs.map(b => b.textContent + (b.classList.contains('on') ? '*' : '')));
check(sizes.join() === 'Small,Medium*,Large', `New offers ${sizes.join(', ')} (Medium picked)`);
await page.tap('#newSize [data-size="small"]');
await page.tap('#btnNewRandom');
await page.waitForFunction(() => window.__editor.map.hf.size === 128 && /Random map/.test(document.getElementById('status').textContent), null, { timeout: 30000 });
const sm = await page.evaluate(() => { const E = window.__editor, m = E.map; return { size: m.hf.size, cells: m.hf.cells, cfg: E.config.MAP_SIZE, cam: E.view.rts.mapSize, marks: E.view.roadMarks.size, caps: m.markers.capturePoints.length }; });
check(sm.size === 128 && sm.cells === 256 && sm.cfg === 128 && sm.cam === 128 && sm.marks === 128, `Small random map: ${sm.size} across, ${sm.cells} cells; MAP_SIZE, camera and road marks follow (${sm.cfg}, ${sm.cam}, ${sm.marks}); ${sm.caps} points`);

// ---- Buildings -> Random, Infrastructure -> Random, Farms -> Random ----
const placeRandom = (tool, n) => page.evaluate(([tool, n]) => {
  const E = window.__editor, types = [];
  E.selectTool(tool);
  for (let k = 0; k < n; k++) {
    const before = E.map.buildings.length, x = -45 + (k % 4) * 28, z = -40 + Math.floor(k / 4) * 28;
    E.buildingTap(x, z);
    if (E.map.buildings.length > before) types.push(E.map.buildings.at(-1).type);
    E.select(-1);
  }
  return types;
}, [tool, n]);
await tapTool(page, 'randbuilding');
check(await page.evaluate(() => window.__editor.state.tool) === 'randbuilding', 'Buildings has a Random button');
const bt = await placeRandom('randbuilding', 8);
const BUILD = ['house', 'house2', 'house3', 'house4', 'house5', 'house6', 'storey2', 'storey3', 'storey4', 'storey5', 'factory', 'bunker'];
check(bt.length === 8 && bt.every(t => BUILD.includes(t)) && new Set(bt).size >= 3, `Random places buildings: ${bt.join(', ')}`);
await page.evaluate(() => { const E = window.__editor; E.map.buildings.length = 0; E.view.reloadBuildings(); });
await tapTool(page, 'randinfra');
check(await page.evaluate(() => window.__editor.state.tool) === 'randinfra', 'Infrastructure has a Random button');
const it = await placeRandom('randinfra', 8);
check(it.length === 8 && it.every(t => !BUILD.includes(t) && t !== 'wall' && t !== 'bridge') && new Set(it).size >= 3, `Random places infrastructure: ${it.join(', ')}`);
await page.evaluate(() => { const v = window.__editor.view; v.rts.target.set(-5, 0, -25); v.rts.distance = 90; v.rts.yaw = 0.4; v.rts.pitch = 0.9; v.rts.update(0); v.update(0, Infinity); v.render(); });
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, 'mapsize-random-infra.png') });
// Farms (v76): their own menu, with a Random button: a different farm each tap.
await page.evaluate(() => { const E = window.__editor; E.map.buildings.length = 0; E.view.reloadBuildings(); });
await tapTool(page, 'randfarm');
check(await page.evaluate(() => window.__editor.state.tool) === 'randfarm' && await page.evaluate(() => window.__editor.toolCat('farmorchard')) === 'farms', 'Farms has its own menu with a Random button');
const ft = await page.evaluate(() => {
  const E = window.__editor, types = [];
  for (let k = 0; k < 8; k++) { const before = E.map.buildings.length; E.buildingTap(-60 + (k % 4) * 40, -45 + Math.floor(k / 4) * 40); if (E.map.buildings.length > before) types.push(E.map.buildings.at(-1).type); E.select(-1); }
  return types;
});
check(ft.length === 8 && ft.every(t => /^farm/.test(t)) && new Set(ft).size >= 4, `Random places farms: ${ft.join(', ')}`);
await page.evaluate(() => { const v = window.__editor.view; v.rts.target.set(0, 0, -25); v.rts.distance = 130; v.rts.yaw = 0.4; v.rts.pitch = 0.9; v.rts.update(0); v.update(0, Infinity); v.render(); });
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, 'mapsize-random-farms.png') });

// ---- The Small map in a match ----
const inGame = async (label) => {
  await Promise.all([page.waitForURL(/index\.html\?map=@test/, { timeout: 60000 }), page.tap('#btnTest')]);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
  return page.evaluate(() => {
    const g = window.__game, W = g.world, hf = W.hf;
    // Water: every connected body flat.
    const V = hf.verts, lv = W.water.level, seen = new Uint8Array(V * V);
    let bodies = 0, sloped = 0;
    for (let k0 = 0; k0 < V * V; k0++) {
      if (!(lv[k0] > -1e9) || seen[k0] || !(W.surface.features[k0] & 1)) continue;
      bodies++; const st = [k0]; seen[k0] = 1; let lo = Infinity, hi = -Infinity;
      while (st.length) { const k = st.pop(), i = k % V; lo = Math.min(lo, lv[k]); hi = Math.max(hi, lv[k]);
        for (const q of [i > 0 ? k - 1 : -1, i < V - 1 ? k + 1 : -1, k - V, k + V]) if (q >= 0 && q < V * V && !seen[q] && (W.surface.features[q] & 1) && lv[q] > -1e9) { seen[q] = 1; st.push(q); } }
      if (hi - lo > 1e-6) sloped++;
    }
    return { size: hf.size, cfg: g.config.MAP_SIZE, cam: g.rts.mapSize, mini: g.minimap.size, fog: g.vision.n * g.vision.cell, nav: g.nav.size, decalN: g.decals.N, bodies, sloped };
  });
};
const g1 = await inGame('small');
check(g1.size === 128 && g1.cfg === 128 && g1.cam === 128 && g1.mini === 128 && Math.abs(g1.fog - 128) < 1e-6 && g1.nav === 128 && g1.decalN === 1024,
  `the Small map plays: MAP_SIZE ${g1.cfg}, camera ${g1.cam}, minimap ${g1.mini}, fog ${g1.fog}, nav ${g1.nav}, craters texture ${g1.decalN}`);
await page.evaluate(() => { const g = window.__game; g.fireAt(10, 10, 'shell'); });
await page.waitForTimeout(800);
await page.screenshot({ path: join(out, 'mapsize-small-game.png') });

// ---- Large flat map, with a river, in a match ----
await Promise.all([page.waitForURL(/editor\.html/, { timeout: 60000 }), page.tap('#btnEditor')]);
await editor();
await page.tap('#btnNew');
await page.tap('#newSize [data-size="large"]');
check(/Large: 512/.test(await page.textContent('#newSizeNote')), `Large explains itself ("${await page.textContent('#newSizeNote')}")`);
await page.tap('#btnNewFlat');
await page.waitForFunction(() => window.__editor.map.hf.size === 512, null, { timeout: 30000 });
// A river down a slope (ground rising to the east), markers far apart.
await page.evaluate(() => {
  const E = window.__editor, m = E.map, hf = m.hf;
  for (let j = 0; j < hf.verts; j++) for (let i = 0; i < hf.verts; i++) {
    const k = j * hf.verts + i, x = hf.wx(i), z = hf.wz(j);
    hf.h[k] = z * 0.02;
    if (Math.abs(x - 60) < 4 && Math.abs(z) < 200) { hf.h[k] -= 2.5; m.surface.features[k] |= 1; }
  }
  E.view.terrain.rebuildAll(); E.view.rebuildWater();
  m.markers.playerHQ = { x: -200, z: 0 }; m.markers.enemyHQ = { x: 200, z: 0 }; m.markers.capturePoints = [{ x: 0, z: 150 }];
});
const lg = await page.evaluate(() => { const E = window.__editor; return { size: E.map.hf.size, cells: E.map.hf.cells, cfg: E.config.MAP_SIZE, marks: E.view.roadMarks.N }; });
check(lg.size === 512 && lg.cells === 1024 && lg.cfg === 512 && lg.marks === 2048, `Large flat map: ${lg.size} across, ${lg.cells} cells, road-mark texture capped at ${lg.marks}`);
const g2 = await inGame('large');
check(g2.size === 512 && g2.cam === 512 && g2.mini === 512 && g2.nav === 512 && g2.decalN === 2048, `the Large map plays: camera ${g2.cam}, minimap ${g2.mini}, nav ${g2.nav}, craters texture capped at ${g2.decalN}`);
check(g2.bodies >= 1 && g2.sloped === 0, `water on the sloping Large map: ${g2.bodies} body of water, ${g2.sloped} sloped (each lies flat)`);
await page.evaluate(() => { const g = window.__game; g.setFog(false); g.rts.target.set(-150, 0, 0); g.rts.distance = 200; g.rts.yaw = 0.3; g.rts.update(0); });
await page.waitForTimeout(800);
await page.screenshot({ path: join(out, 'mapsize-large-game.png') });

check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
