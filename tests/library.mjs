// Saving maps to the game and choosing one under New Game (v37). Checks: the editor's Save offers "Save to game"
// and "Download file"; a map saved to the game is listed under New Game with the built-in ones; picking it starts
// a match on it; it can be opened in the editor from there; saved maps can be deleted; with only one map New Game
// starts straight away. No errors.
// Run: node tests/library.mjs
import { serve, outDir, playwright, checker, watchPage, newGame, landNow } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);

// The title screen: black, with New Game, Continue Game (nothing to continue yet), Load Game, Map Editor, Instructions.
await page.goto(server.url);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForTimeout(500);
const menu = await page.evaluate(() => [...document.querySelectorAll('#titleMenu > .btn')].filter(b => b.offsetParent).map(b => b.textContent.trim()));
check(menu.join('|') === 'New Game|Continue Game|Campaign|Load Game|Map Editor|Testing Area|Instructions|Unit Stats', `the main menu: ${menu.join(', ')}`);
check(await page.evaluate(() => getComputedStyle(document.getElementById('startScreen')).backgroundColor) === 'rgb(0, 0, 0)', 'on a black background');
check(await page.evaluate(() => document.getElementById('btnContinue').classList.contains('dis')), 'Continue Game is greyed out until a game is left with Main Menu');
await page.screenshot({ path: join(out, 'title.png') });
// New Game: a map list (even with one map), and Load Map.
await page.tap('#btnStart');
await page.waitForSelector('#setMaps .btn', { state: 'visible', timeout: 40000 });
check(await page.isVisible('#btnMapFile') && /Load Map/.test(await page.textContent('#btnMapFile')) && await page.isVisible('#startScreen'),
  'New Game shows the map list, with Load Map');
await page.tap('#btnSetupBack');

// The editor: rename the map, raise a hill so it is recognisable, Save -> Save to game.
await page.goto(server.url + 'editor.html?map=sample');
await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });
await page.evaluate(() => { const E = window.__editor; E.map.name = 'Hill Fort'; document.getElementById('mapname').textContent = 'Hill Fort'; const hf = E.map.hf; hf.h[hf.index(256, 256)] += 9; });
await page.tap('#btnSave');
check(await page.isVisible('#btnSaveGame') && await page.isVisible('#btnDownload'), 'Save offers "Save to game" and "Download file"');
await page.tap('#btnSaveGame');
await page.waitForFunction(() => /Saved/.test(document.getElementById('saveMsg').textContent), null, { timeout: 30000 });
check(/Hill Fort/.test(await page.textContent('#saveMsg')), `the map is saved to the game ("${await page.textContent('#saveMsg')}")`);

// The game: New Game lists both maps.
await page.goto(server.url);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForTimeout(300);
await page.tap('#btnStart');
await page.waitForSelector('#setupMenu', { state: 'visible', timeout: 40000 });
const names = await page.evaluate(() => [...document.querySelectorAll('#setMaps .row .btn:not(.del)')].map(b => b.textContent));
check(names.some(n => /Sample/.test(n)) && names.some(n => /Hill Fort/.test(n)), `New Game lists the maps: ${names.join(', ')}`);
await page.screenshot({ path: join(out, 'library-menu.png') });
// (v115: pick it, then Start, on the one New Game screen.)
await page.tap('#setMaps [data-map="@saved:hill-fort"]');
await page.locator('#btnSetupGo').scrollIntoViewIfNeeded();
await Promise.all([page.waitForURL(/map=%40saved%3Ahill-fort|map=@saved:hill-fort/, { timeout: 30000 }), page.tap('#btnSetupGo')]);
await landNow(page);
await page.waitForFunction(() => window.__game?.ready && window.__game.game.started, null, { timeout: 30000 });
await page.waitForTimeout(500);
const g = await page.evaluate(() => ({ name: window.__game.map.name, started: window.__game.game.started, title: getComputedStyle(document.getElementById('startScreen')).display, h: window.__game.hf.h[window.__game.hf.index(256, 256)], match: !!window.__game.match }));
check(g.name === 'Hill Fort' && g.started && g.title === 'none' && g.match, `picking it starts a match on that map ("${g.name}")`);
check(g.h > 8, 'with the changes made in the editor');

// Map Editor: first asks which map, listing the saved ones and the built-in one (and Load Map for a file).
await page.goto(server.url);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await Promise.all([page.waitForURL(/editor\.html/, { timeout: 30000 }), page.tap('#btnTitleEditor')]);
await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });
await page.waitForFunction(() => document.querySelectorAll('#mapList .btn').length >= 2, null, { timeout: 20000 });
const offered = await page.evaluate(() => [...document.querySelectorAll('#mapList .btn')].map(b => b.textContent));
check(await page.isVisible('#dlgOpen') && offered.some(n => /Hill Fort.*saved/.test(n)) && offered.some(n => /Sample/.test(n)) && await page.isVisible('#fileMap >> xpath=..'),
  `Map Editor first asks for a map: ${offered.join(', ')}, or a map file`);
await page.screenshot({ path: join(out, 'editor-pick.png') });
await page.tap('#mapList .btn >> text=Hill Fort');
await page.waitForFunction(() => window.__editor.map.name === 'Hill Fort', null, { timeout: 20000 }).catch(() => {});
check(await page.evaluate(() => window.__editor.map.name) === 'Hill Fort' && !(await page.isVisible('#dlgOpen')), 'picking a saved map opens it in the editor');
// The editor's Main Menu: saves the map to the game, then the title screen.
await page.evaluate(() => { const E = window.__editor; E.map.name = 'Valley Two'; });
await Promise.all([page.waitForURL(u => !/editor/.test(u.toString()), { timeout: 30000 }), page.tap('#btnMainMenu')]);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
check(await page.isVisible('#titleMenu'), "the editor's Main Menu goes back to the title screen");
await page.tap('#btnStart');
await page.waitForFunction(() => [...document.querySelectorAll('#setMaps .btn')].some(b => /Valley Two/.test(b.textContent)), null, { timeout: 20000 }).catch(() => {});
check(await page.evaluate(() => [...document.querySelectorAll('#setMaps .btn')].some(b => /Valley Two/.test(b.textContent))), '...having saved the map to the game first');
// Pause in a match: Resume, Save, Main Menu. Main Menu keeps the game for Continue Game.
await page.tap('#btnSetupBack');
await newGame(page);
await landNow(page);
await page.waitForFunction(() => window.__game.game.started, null, { timeout: 20000 });
await page.evaluate(() => { window.__game.pause(true); window.__game.step(30); });
const before = await page.evaluate(() => ({ t: window.__game.state.time, n: window.__game.units.list.length, cr: window.__game.match.teams[0].credits }));
await page.tap('#btnPause');
const pauseBtns = await page.evaluate(() => [...document.querySelectorAll('#pauseScreen .btn:not(.diffBtn)')].filter(b => b.offsetParent).map(b => b.textContent.trim()));
check(pauseBtns.join('|') === 'Resume|Save|Main Menu', `the pause menu: ${pauseBtns.join(', ')}`);
await page.screenshot({ path: join(out, 'pause.png') });
await page.evaluate(() => { window.__before = true; });
await page.tap('#btnMainMenu');
await page.waitForFunction(() => !window.__before && window.__game?.ready, null, { timeout: 40000, polling: 250 });
await page.waitForTimeout(500);
check(await page.isVisible('#titleMenu') && !(await page.evaluate(() => document.getElementById('btnContinue').classList.contains('dis'))), 'Main Menu: back at the title screen, with Continue Game ready');
await Promise.all([page.waitForURL(/continue=/, { timeout: 30000 }), page.tap('#btnContinue')]);
await landNow(page);
await page.waitForFunction(() => window.__game?.ready && window.__game.game.started, null, { timeout: 40000 });
const after2 = await page.evaluate(() => ({ t: window.__game.state.time, n: window.__game.units.list.length, cr: window.__game.match.teams[0].credits, msg: document.getElementById('pauseMsg').textContent }));
check(Math.abs(after2.t - before.t) < 1 && after2.n === before.n && Math.abs(after2.cr - before.cr) < 20, `Continue Game carries on where it was left (${after2.t.toFixed(0)} s, ${after2.n} units; "${after2.msg}")`);

// Delete it from the list.
await page.goto(server.url);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForTimeout(300);
await page.tap('#btnStart');
await page.waitForSelector('#setMaps .del', { state: 'visible', timeout: 40000 });
page.once('dialog', d => d.accept());
await page.tap('#setMaps .row:has-text("Hill Fort") .del');
await page.waitForFunction(() => ![...document.querySelectorAll('#setMaps .btn')].some(b => /Hill Fort/.test(b.textContent)), null, { timeout: 40000 }).catch(() => {});
const after = await page.evaluate(() => [...document.querySelectorAll('#setMaps .row .btn:not(.del)')].map(b => b.textContent));
check(!after.some(n => /Hill Fort/.test(n)), `a saved map can be deleted (left: ${after.join(', ')})`);
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
