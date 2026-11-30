// Saving maps to the game and choosing one under New Game (v37). Checks: the editor's Save offers "Save to game"
// and "Download file"; a map saved to the game is listed under New Game with the built-in ones; picking it starts
// a match on it; it can be opened in the editor from there; saved maps can be deleted; with only one map New Game
// starts straight away. No errors.
// Run: node tests/library.mjs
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

// With only the built-in map, New Game starts at once.
await page.goto(server.url);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForTimeout(300);
await page.tap('#btnStart');
await page.waitForTimeout(300);
check(!(await page.isVisible('#startScreen')) && !(await page.isVisible('#mapMenu')), 'with one map, New Game starts the match straight away');

// The editor: rename the map, raise a hill so it is recognisable, Save -> Save to game.
await page.goto(server.url + 'editor.html?map=sample');
await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });
await page.evaluate(() => { const E = window.__editor; E.map.name = 'Hill Fort'; document.getElementById('mapname').textContent = 'Hill Fort'; const hf = E.map.hf; hf.h[hf.index(256, 256)] += 9; });
await page.tap('#btnSave');
check(await page.isVisible('#btnSaveGame') && await page.isVisible('#btnDownload'), 'Save offers "Save to game" and "Download file"');
await page.tap('#btnSaveGame');
await page.waitForFunction(() => /Saved/.test(document.getElementById('saveMsg').textContent), null, { timeout: 10000 });
check(/Hill Fort/.test(await page.textContent('#saveMsg')), `the map is saved to the game ("${await page.textContent('#saveMsg')}")`);

// The game: New Game lists both maps.
await page.goto(server.url);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForTimeout(300);
await page.tap('#btnStart');
await page.waitForSelector('#mapMenu', { state: 'visible', timeout: 40000 });
const names = await page.evaluate(() => [...document.querySelectorAll('#mapChoices .row .btn:not(.del)')].map(b => b.textContent));
check(names.some(n => /Sample/.test(n)) && names.some(n => /Hill Fort/.test(n)), `New Game lists the maps: ${names.join(', ')}`);
await page.screenshot({ path: join(out, 'library-menu.png') });
await Promise.all([page.waitForURL(/map=%40saved%3Ahill-fort|map=@saved:hill-fort/, { timeout: 30000 }), page.tap('#mapChoices [data-map="@saved:hill-fort"]')]);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForTimeout(500);
const g = await page.evaluate(() => ({ name: window.__game.map.name, started: window.__game.game.started, title: getComputedStyle(document.getElementById('startScreen')).display, h: window.__game.hf.h[window.__game.hf.index(256, 256)], match: !!window.__game.match }));
check(g.name === 'Hill Fort' && g.started && g.title === 'none' && g.match, `picking it starts a match on that map ("${g.name}")`);
check(g.h > 8, 'with the changes made in the editor');

// From the title screen of that map, Map Editor opens it.
await page.goto(server.url + '?map=@saved:hill-fort');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await Promise.all([page.waitForURL(/editor\.html\?saved=hill-fort/, { timeout: 30000 }), page.tap('#btnTitleEditor')]);
await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });
check(await page.evaluate(() => window.__editor.map.name) === 'Hill Fort', 'Map Editor opens the saved map in the editor');

// Delete it from the list.
await page.goto(server.url);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForTimeout(300);
await page.tap('#btnStart');
await page.waitForSelector('#mapMenu', { state: 'visible', timeout: 40000 });
page.once('dialog', d => d.accept());
await page.tap('#mapChoices .del');
await page.waitForFunction(() => ![...document.querySelectorAll('#mapChoices .btn')].some(b => /Hill Fort/.test(b.textContent)), null, { timeout: 40000 }).catch(() => {});
const after = await page.evaluate(() => [...document.querySelectorAll('#mapChoices .row .btn:not(.del)')].map(b => b.textContent));
check(!after.some(n => /Hill Fort/.test(n)), `a saved map can be deleted (left: ${after.join(', ')})`);
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
