// The Industrial set in the browser (v138). Editor: the old buildings are under Frontier, the new ones under
// Industrial (a button each, Random, and Catwalk / Conduit / Gantry under Connect); each places; a link is two
// taps (one building, then another), refused between a building and itself, undone by Undo, kept in the saved map.
// Game: the set and its links draw with no errors; lit parts get the lit paint. Screenshots: industrial-*.png.
// Run: node tests/industrial.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const SET = ['ihouse1', 'ihouse2', 'ihouse3', 'ihouse4', 'ihouse5', 'iblock2', 'iblock3', 'iblock4', 'itanks', 'ireactor', 'ihall'];
const LINKS = ['icatwalk', 'iconduit', 'igantry'];

{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(240000);
  const w = watchPage(page, server.url);
  await page.goto(server.url + 'editor.html?grass=1');
  await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 240000 });
  const menu = await page.evaluate(({ SET, LINKS }) => {
    const cat = c => document.querySelector(`#tools .cat[data-cat="${c}"]`)?.textContent.replace('▸', '').trim();
    const tools = c => [...document.querySelectorAll(`#sub .grp[data-cat="${c}"] [data-tool]`)].map(b => b.dataset.tool);
    return { frontier: cat('buildings'), industrial: cat('indust'), ft: tools('buildings'), it: tools('indust') };
  }, { SET, LINKS });
  check(menu.frontier === 'Frontier' && ['house', 'house2', 'house6', 'storey5', 'randbuilding'].every(t => menu.ft.includes(t)) && !menu.ft.some(t => SET.includes(t)),
    `the old houses are the Frontier set (${menu.ft.length} tools)`);
  check(menu.industrial === 'Industrial' && [...SET, ...LINKS, 'randindustrial'].every(t => menu.it.includes(t)), `an Industrial menu: ${menu.it.join(', ')}`);

  const r = await page.evaluate(async ({ SET }) => {
    const E = window.__editor;
    const { blankMap } = await import('./src/maps/loader.js');
    E.replaceMap(blankMap('Industrial'), 'new');
    const at = {}, placed = [];
    const spots = [[-60, -40], [-40, -40], [-20, -40], [0, -40], [20, -40], [-50, 0], [-20, 0], [15, 0], [-50, 35], [-20, 35], [15, 38]];
    SET.forEach((t, k) => { E.selectTool(t); const n = E.map.buildings.length; E.buildingTap(...spots[k]); placed.push(E.map.buildings.length === n + 1 && E.map.buildings.at(-1).type === t); at[t] = E.map.buildings.length - 1; });
    const st = () => document.getElementById('status').textContent;
    const tap = t => { const d = E.map.buildings[at[t]]; E.buildingTap(d.x, d.z); };
    const res = {};
    E.selectTool('icatwalk');
    let n = E.map.buildings.length;
    tap('iblock3'); res.hint = document.getElementById('hint').textContent;
    tap('iblock4'); res.one = E.map.buildings.length === n + 1 && E.map.buildings.at(-1).type === 'icatwalk'; res.msg1 = st();
    res.def = E.map.buildings.at(-1);
    n = E.map.buildings.length;
    E.selectTool('iconduit'); tap('itanks'); tap('itanks'); E.buildingTap(-35, 35);
    res.self = E.map.buildings.length === n;
    E.selectTool('iconduit'); tap('itanks'); tap('ireactor');
    E.selectTool('igantry'); tap('iblock2'); tap('iblock3');
    E.selectTool('igantry'); tap('iblock3'); tap('ireactor');
    E.selectTool('icatwalk'); tap('ireactor'); tap('ihall');
    res.links = E.map.buildings.filter(b => /^i(catwalk|conduit|gantry)$/.test(b.type)).map(b => b.type);
    const before = E.map.buildings.length;
    E.undo(); res.undo = E.map.buildings.length === before - 1; E.redo(); res.redo = E.map.buildings.length === before;
    const { serializeMap, deserializeMap } = await import('./src/maps/format.js');
    const back = await deserializeMap(JSON.parse(JSON.stringify(await serializeMap(E.map))));
    res.saved = back.buildings.filter(b => b.legs?.length).length;
    E.selectTool('arrow'); E.select(-1);
    const { paintClass } = await import('./src/world/buildingview.js');
    res.glow = paintClass({ role: 'glow' });
    return { placed, ...res };
  }, { SET });
  check(r.placed.every(Boolean), `each industrial building places (${r.placed.filter(Boolean).length} of ${SET.length})`);
  check(/Now tap the building/.test(r.hint) && r.one && /Catwalk built/.test(r.msg1) && r.def.legs.length >= 2 && r.def.y > 3,
    `Catwalk: tap a building, then another: "${r.msg1}" (deck at ${r.def.y}, ${r.def.legs.length} legs)`);
  check(r.self, 'tapping the same building twice, or open ground, makes no link');
  check(r.links.length === 5 && r.undo && r.redo && r.saved === 5, `links of every kind (${r.links.join(', ')}); Undo / Redo work; the map file keeps all 5 with their legs`);
  check(r.glow === 6, 'lit parts get the lit paint');
  for (const [name, x, z, d, yaw, pitch] of [['industrial-houses', -20, -40, 55, 3.3, 0.5], ['industrial-blocks', -18, 10, 60, 3.6, 0.45], ['industrial-works', -18, 30, 60, 0.4, 0.5]]) {
    await page.evaluate(([x, z, d, yaw, pitch]) => { const v = window.__editor.view; v.rts.target.set(x, 2, z); v.rts.distance = d; v.rts.yaw = yaw; v.rts.pitch = pitch; v.rts.update(0); v.update(0, Infinity); v.render(); }, [x, z, d, yaw, pitch]);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, name + '.png') });
  }
  check(w.errors.length === 0, `editor: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
  await ctx.close();
}

// ---- in a game: the set and links draw, take a shell, no errors ----
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(240000);
  const w = watchPage(page, server.url);
  await page.goto(server.url + '?sandbox');
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 240000 });
  const g = await page.evaluate(async ({ SET }) => {
    const G = window.__game, B = G.buildings;
    G.pause();
    const { planLink } = await import('./src/world/buildings.js');
    const ids = SET.map((type, k) => B.list.indexOf(B._add({ type, x: -70 + (k % 6) * 28, z: -70 + Math.floor(k / 6) * 30, rot: 0 })));
    const L = planLink(G.hf, 'igantry', { ...B.list[ids[6]].def, y: B.list[ids[6]].y }, { ...B.list[ids[7]].def, y: B.list[ids[7]].y });
    const li = B.list.indexOf(B._add(L));
    G.view.buildingView.setBuildings(B);
    G.nav.rebuild?.(); G.nav.flush();
    for (let k = 0; k < 6; k++) G.damage.explode(L.x + (k - 3) * 3, L.z, 'shell');
    for (let k = 0; k < 30; k++) G.step(0.1);
    return { n: B.list.length, link: !L.error, hit: B.piecesOf(B.list[li]).some(p => !p.alive) };
  }, { SET });
  check(g.link && g.hit, 'in a match: a pipe gantry between two works blocks takes shell hits (pieces broken)');
  await page.evaluate(() => { const v = window.__game.view; v.rts.target.set(-10, 2, -55); v.rts.distance = 90; v.rts.yaw = 0.4; v.rts.pitch = 0.6; v.rts.update(0); });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(out, 'industrial-game.png') });
  check(w.errors.length === 0, `game: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
  await ctx.close();
}
await browser.close();
server.close?.();
done();
