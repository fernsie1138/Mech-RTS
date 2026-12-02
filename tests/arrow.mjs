// Editor Arrow tool (v36): select a building, bridge, wall or tree with a tap, drag it with one finger to move it,
// Delete removes it; every change is one undo step. No errors.
// Run: node tests/arrow.mjs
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
await page.goto(server.url + 'editor.html?map=sample');
await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });
await page.evaluate(() => { const c = window.__editor.config.CAMERA; c.tapMaxTime = 1e5; c.strokeHoldMs = 1e9; });
const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i, radiusX: 1, radiusY: 1, force: 1 })) });
const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await touch('touchEnd', []); await page.waitForTimeout(150); };
const drag = async (a, b) => {
  await touch('touchStart', [a]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [[a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8]]);
  await touch('touchEnd', []);
  await page.waitForTimeout(200);
};
// Look at a spot and give its screen position (and the screen position of a point `off` units further along x).
const look = (x, z, y = null, off = 0, offZ = 0) => page.evaluate(([x, z, y, off, offZ]) => {
  const E = window.__editor, v = E.view, h = y ?? v.heightAt(x, z);
  v.rts.target.set(x, h, z); v.rts.distance = 45; v.rts.yaw = 0; v.rts.update(0); v.update(0, Infinity); v.render();
  const s = (px, pz, py) => { const p = new E.THREE.Vector3(px, py, pz).project(v.camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; };
  return { at: s(x, z, h), to: s(x + off, z + offZ, (y ?? v.heightAt(x + off, z + offZ))) };
}, [x, z, y, off, offZ]);

await tapTool(page, 'arrow');
check(await page.evaluate(() => window.__editor.state.tool === 'arrow' && !!document.querySelector('[data-tool="arrow"].on')), 'the Arrow tool is in the tool list and can be picked');

// ---- A house: tap selects, drag moves, Delete removes, Undo brings it back ----
const house = await page.evaluate(() => { const m = window.__editor.map; const i = m.buildings.findIndex(b => b.type === 'house'); return { i, x: m.buildings[i].x, z: m.buildings[i].z, n: m.buildings.length }; });
let s = await look(house.x, house.z, null, 12);
await tap(...s.at);
check(await page.evaluate(i => window.__editor.selected === i, house.i) && await page.isVisible('#bpanel'), 'a tap on a house selects it (its panel shows)');
await drag(s.at, s.to);
const moved = await page.evaluate(i => ({ ...window.__editor.map.buildings[i] }), house.i);
check(Math.abs(moved.x - house.x - 12) < 2 && Math.abs(moved.z - house.z) < 2, `dragging it moves it (${house.x.toFixed(1)} -> ${moved.x.toFixed(1)})`);
await page.screenshot({ path: join(out, 'arrow-house.png') });
await page.tap('#bdel');
check(await page.evaluate(() => window.__editor.map.buildings.length) === house.n - 1, 'Delete removes it');
await page.tap('#btnUndo');
check(await page.evaluate(n => window.__editor.map.buildings.length === n, house.n), 'Undo brings it back');
await page.tap('#btnUndo');
const back = await page.evaluate(i => ({ ...window.__editor.map.buildings[i] }), house.i);
check(Math.abs(back.x - house.x) < 0.01, 'and Undo again puts it back where it was');

// ---- A wall and the bridge: selectable and movable ----
for (const type of ['wall', 'bridge']) {
  const b = await page.evaluate(t => { const E = window.__editor, m = E.map, i = m.buildings.findIndex(b => b.type === t); return { i, x: m.buildings[i].x, z: m.buildings[i].z, y: E.view.buildings.list[i].y }; }, type);
  // (A bridge fits itself across the river: drag it along the river, not along itself.)
  const along = await page.evaluate(i => { const r = window.__editor.map.buildings[i].rot || 0; return [-Math.sin(r) * 6, -Math.cos(r) * 6]; }, b.i);
  s = await look(b.x, b.z, b.y + (type === 'wall' ? 1.5 : 0.2), type === 'wall' ? 6 : along[0], type === 'wall' ? 0 : along[1]);
  await page.evaluate(() => window.__editor.select(-1));
  await tap(...s.at);
  const sel = await page.evaluate(() => window.__editor.selected);
  check(sel === b.i, `a tap on the ${type} selects it (${sel} / ${b.i})`);
  await drag(s.at, s.to);
  const m = await page.evaluate(i => ({ ...window.__editor.map.buildings[i] }), b.i);
  check(Math.hypot(m.x - b.x, m.z - b.z) > 0.5, `dragging the ${type} moves it (${Math.hypot(m.x - b.x, m.z - b.z).toFixed(1)})`);
}

// ---- A tree ----
const tree = await page.evaluate(() => {
  const E = window.__editor, f = E.view.forest;
  // A tree standing a little apart (none within 4), so the tap can't hit a neighbour.
  const i = f.trees.findIndex(t => f.near(t.x, t.z, 4).length === 1 && Math.abs(t.x) < 100 && Math.abs(t.z) < 100);
  return { i, x: f.trees[i].x, z: f.trees[i].z, n: f.trees.length };
});
s = await look(tree.x, tree.z, null, 8);
await page.evaluate(() => window.__editor.select(-1));
await tap(...s.at);
check(await page.evaluate(i => window.__editor.selectedTree === i, tree.i) && await page.isVisible('#bdel') && !(await page.isVisible('#brotL')), 'a tap on a tree selects it (Delete shows, no turn buttons)');
await page.screenshot({ path: join(out, 'arrow-tree.png') });
await drag(s.at, s.to);
const t1 = await page.evaluate(i => { const t = window.__editor.view.forest.trees[i]; return { x: t.x, z: t.z, saved: window.__editor.map.trees[i] }; }, tree.i);
check(Math.abs(t1.x - tree.x - 8) < 2 && Math.abs(t1.saved.x - t1.x) < 0.01, `dragging the tree moves it (${tree.x.toFixed(1)} -> ${t1.x.toFixed(1)}), into the map`);
await page.tap('#bdel');
check(await page.evaluate(() => window.__editor.view.forest.trees.length) === tree.n - 1 && await page.evaluate(() => window.__editor.map.trees.length) === tree.n - 1, 'Delete removes the tree');
await page.tap('#btnUndo');
check(await page.evaluate(n => window.__editor.view.forest.trees.length === n, tree.n), 'Undo brings it back');
// A tap on empty ground clears the selection.
const empty = await page.evaluate(() => { const E = window.__editor, f = E.view.forest; for (let x = -90; x < 90; x += 7) for (let z = -90; z < 90; z += 7) if (!f.near(x, z, 6).length && E.view.buildings.at(x, z) < 0 && E.view.water.depthAt(x, z) <= 0) return { x, z }; return null; });
s = await look(empty.x, empty.z);
await tap(...s.at);
check(await page.evaluate(() => window.__editor.selected === -1 && window.__editor.selectedTree === -1) && !(await page.isVisible('#bpanel')), 'a tap on empty ground clears the selection');
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
