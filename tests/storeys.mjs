// Multi-storey houses and the editor's category menu (v57). Editor: the tool menu is Select plus one button per
// category; a category opens its submenu beside the menu (Buildings holds the 2-5 storey houses); picking a tool
// closes it. The four tall houses are placed and photographed, then Test: in the game a squad goes into the
// 5-storey house, Up / Down move it between storeys, and when a lower storey is blown out it is killed.
// Run: node tests/storeys.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
page.setDefaultTimeout(120000);
const w = watchPage(page, server.url);
const ready = n => page.waitForFunction(x => window[x]?.ready, n, { timeout: 120000 });
const vis = sel => page.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none').map(e => e.dataset.tool || e.dataset.cat), sel);

// ================= editor: the category menu =================
await page.goto(server.url + 'editor.html');
await ready('__editor');
const menu = await vis('#tools > .btn');
check(menu.join() === 'arrow,terrain,water,biomes,buildings,indust,infra,farms,ships,gameplay', `the tool menu: Select and nine categories (${menu})`);
check(!(await page.isVisible('#sub')) && !(await page.isVisible('[data-tool="house"]')), 'no submenu open at first: the building tools are hidden');
await page.tap('#tools .cat[data-cat="buildings"]');
const sub = await page.evaluate(() => {
  const t = document.getElementById('tools').getBoundingClientRect(), s = document.getElementById('sub').getBoundingClientRect();
  const tools = [...document.querySelectorAll('#sub .grp.open [data-tool]')].map(b => b.dataset.tool);
  return { left: s.left, right: t.right, top: s.top, bottom: s.bottom, tools, other: document.querySelectorAll('#sub .grp.open').length };
});
check(sub.other === 1 && sub.left >= sub.right && sub.bottom <= 834, `Buildings opens its submenu next to the menu (at x ${Math.round(sub.left)}, menu ends at ${Math.round(sub.right)})`);
check(['house', 'factory', 'storey2', 'storey3', 'storey4', 'storey5'].every(t => sub.tools.includes(t)) && !sub.tools.includes('raise'),
  `holding the buildings, with the 2-5 storey houses (${sub.tools.length} tools)`);
await page.screenshot({ path: join(out, 'editor-submenu.png') });
await page.tap('[data-tool="storey3"]');
const picked = await page.evaluate(() => ({ tool: window.__editor.state.tool, open: document.getElementById('sub').classList.contains('open'), on: document.querySelector('#tools .cat.on')?.dataset.cat }));
check(picked.tool === 'storey3' && !picked.open && picked.on === 'buildings', 'picking "3 Storeys" selects it, closes the submenu and lights Buildings');
await page.tap('#tools .cat[data-cat="terrain"]');
check(await page.isVisible('[data-tool="raise"]') && !(await page.isVisible('[data-tool="house"]')), 'Terrain opens the terrain tools instead');
await page.tap('#tools .cat[data-cat="terrain"]');
check(!(await page.isVisible('#sub')), 'tapping it again closes it');
await page.tap('[data-tool="arrow"]');
await page.tap('#tools .cat[data-cat="gameplay"]');
await page.mouse.click(700, 500);
check(!(await page.isVisible('#sub')), 'touching the map closes a submenu');

// ================= the four tall houses =================
const placed = await page.evaluate(() => {
  const e = window.__editor, xs = [-12, 2, 16, 30], z = 70;
  xs.forEach((x, k) => { e.selectTool(`storey${k + 2}`); e.buildingTap(x, z); });
  e.selectTool('arrow');
  const v = e.view; v.rts.target.set(9, 6, z); v.rts.distance = 48; v.rts.pitch = 0.55; v.rts.yaw = 0.35; v.rts.update(0);
  return e.map.buildings.filter(b => /^storey/.test(b.type)).map(b => b.type);
});
check(placed.join() === 'storey2,storey3,storey4,storey5', `the 2-5 storey houses placed in the editor (${placed})`);
await page.waitForTimeout(2500);
await page.screenshot({ path: join(out, 'storeys.png') });

// ================= the game =================
await Promise.all([page.waitForURL(/map=@test/), page.tap('#btnTest')]);
await ready('__game');
await page.evaluate(() => window.__game.pause(true));
const g = fn => page.evaluate(fn);
const s0 = await g(() => {
  const G = window.__game, B = G.buildings, bi = B.list.findIndex(b => b.def.type === 'storey5'), b = B.list[bi];
  const sq = G.units.spawn('infantry', 0, b.def.x + 1, b.def.z - 12);
  G.units.enter([sq], bi);
  for (let k = 0; k < 60 && sq.garrison == null; k++) G.step(0.5);
  G.commander.setSelection([sq]); G.step(0.05);
  window._sq = sq; window._bi = bi;
  return { bi, garrison: sq.garrison, n: B.list.filter(b => /^storey/.test(b.def.type)).length };
});
check(s0.n === 4 && s0.garrison === s0.bi, 'Test carries the tall houses into the game; a squad goes into the 5-storey one');
await page.waitForTimeout(300);
check(await page.isVisible('#btnUp') && await page.isVisible('#btnDown'), 'with it selected there are Up and Down buttons');
await page.tap('#btnUp'); await page.tap('#btnUp'); await page.tap('#btnUp');
const up = await g(() => { const G = window.__game, sq = window._sq; G.step(0.1); return { floor: sq.floor, sight: G.units.sightOf(sq), base: sq.t.sight, banner: document.getElementById('banner')?.textContent || '' }; });
check(up.floor === 3 && Math.abs(up.sight / up.base - 1.21) < 1e-6, `Up x3: on the 4th storey, seeing 21% further (${up.base} -> ${up.sight.toFixed(1)}; "${up.banner}")`);
await page.tap('#btnDown');
check(await g(() => window._sq.floor) === 2, 'Down: the 3rd storey');
await g(() => { const G = window.__game, b = G.buildings.list[window._bi]; G.rts.target.set(b.def.x, b.y + 6, b.def.z); G.rts.distance = 40; G.rts.update(0); G.render(); });
await page.screenshot({ path: join(out, 'storeys-game.png') });
// Blow out the 2nd storey (shells through damage.js until its walls are gone): the squad on the 3rd is killed.
const fell = await g(() => {
  const G = window.__game, B = G.buildings, b = B.list[window._bi], sq = window._sq;
  const y = b.y + b.storeys[1].y0 + 1.5;
  for (let k = 0; k < 200 && b.collapsedAt === null; k++) {
    const a = k * 0.7, r = Math.hypot(b.footprint.hw, b.footprint.hd) - 1;
    G.damage.explode(b.def.x + Math.cos(a) * r, b.def.z + Math.sin(a) * r, 'cannon', y);
  }
  for (let k = 0; k < 10; k++) G.step(0.1);
  G.render();
  return { at: b.collapsedAt, alive: sq.alive, left: B.piecesOf(b).filter(p => p.alive && p.storey >= 1).length };
});
check(fell.at === 1 && fell.left === 0 && !fell.alive, `cannon fire takes out the 2nd storey: it and everything above collapse, and the squad up there is killed`);
await page.screenshot({ path: join(out, 'storeys-collapsed.png') });
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
