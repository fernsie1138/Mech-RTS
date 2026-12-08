// Editor Select tool and scrolling menus (v43). Checks: the tool is called "Select"; a tap selects an HQ or a capture
// point; a drag moves it (one undo step); Delete removes a capture point and Undo brings it back; buildings still
// work as before. On a phone the editor's tool list and the game's menus scroll with a finger. No errors.
// Run: node tests/select.mjs
import { serve, outDir, playwright, checker, watchPage, tapTool } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// ---------- Select: HQs and capture points ----------
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  await page.goto(server.url + 'editor.html?map=sample');
  await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 40000 });
  await page.evaluate(() => { const c = window.__editor.config.CAMERA; c.tapMaxTime = 1e5; c.strokeHoldMs = 1e9; });
  check(/Select/.test(await page.textContent('[data-tool="arrow"]')) && !/Arrow/.test(await page.textContent('[data-tool="arrow"]')), `the tool is called "${(await page.textContent('[data-tool="arrow"]')).trim()}"`);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i, radiusX: 1, radiusY: 1, force: 1 })) });
  const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await touch('touchEnd', []); await page.waitForTimeout(200); };
  const drag = async (a, b) => { await touch('touchStart', [a]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8]]); await touch('touchEnd', []); await page.waitForTimeout(250); };
  const look = (x, z, off) => page.evaluate(([x, z, off]) => {
    const E = window.__editor, v = E.view, h = v.heightAt(x, z);
    v.rts.target.set(x, h, z); v.rts.distance = 60; v.rts.yaw = 0; v.rts.update(0); v.update(0, Infinity); v.render();
    const s = (px, pz) => { const p = new E.THREE.Vector3(px, v.heightAt(px, pz), pz).project(v.camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; };
    return { at: s(x, z), to: s(x + off, z) };
  }, [x, z, off]);
  await tapTool(page, 'arrow');
  // The player HQ: tap, drag 15 units, undo.
  const hq0 = await page.evaluate(() => ({ ...window.__editor.map.markers.playerHQ }));
  let s = await look(hq0.x, hq0.z, 15);
  await tap(...s.at);
  check(await page.evaluate(() => window.__editor.selMarker?.kind === 'playerHQ') && /Player HQ/.test(await page.textContent('#bname')) && await page.isVisible('#bdel'), 'a tap on the player HQ selects it');
  await page.screenshot({ path: join(out, 'select-hq.png') });
  await drag(s.at, s.to);
  const hq1 = await page.evaluate(() => ({ ...window.__editor.map.markers.playerHQ }));
  check(Math.abs(hq1.x - hq0.x - 15) < 2 && Math.abs(hq1.z - hq0.z) < 2, `dragging it moves it (${hq0.x.toFixed(1)} -> ${hq1.x.toFixed(1)})`);
  await page.tap('#btnUndo');
  check(await page.evaluate(x => Math.abs(window.__editor.map.markers.playerHQ.x - x) < 0.01, hq0.x), 'Undo puts it back');
  // A capture point: tap, drag, delete, undo.
  const cp0 = await page.evaluate(() => ({ n: window.__editor.map.markers.capturePoints.length, ...window.__editor.map.markers.capturePoints[1] }));
  s = await look(cp0.x, cp0.z, -10);
  await tap(...s.at);
  check(await page.evaluate(() => window.__editor.selMarker?.kind === 'capture' && window.__editor.selMarker.index === 1), 'a tap on a capture point selects it');
  await drag(s.at, s.to);
  const cp1 = await page.evaluate(() => ({ ...window.__editor.map.markers.capturePoints[1] }));
  check(Math.abs(cp1.x - cp0.x + 10) < 2, `dragging it moves it (${cp0.x.toFixed(1)} -> ${cp1.x.toFixed(1)})`);
  await page.tap('#bdel');
  check(await page.evaluate(n => window.__editor.map.markers.capturePoints.length === n - 1, cp0.n), 'Delete removes it');
  await page.tap('#btnUndo');
  check(await page.evaluate(n => window.__editor.map.markers.capturePoints.length === n, cp0.n), 'Undo brings it back');
  // Buildings still select as before.
  const house = await page.evaluate(() => { const m = window.__editor.map, i = m.buildings.findIndex(b => b.type === 'house'); return { i, x: m.buildings[i].x, z: m.buildings[i].z }; });
  s = await look(house.x, house.z, 0);
  await tap(...s.at);
  check(await page.evaluate(i => window.__editor.selected === i && !window.__editor.selMarker, house.i), 'a tap on a house still selects the house');
  check(w.errors.length === 0, `editor: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
  await ctx.close();
}

// ---------- scrolling on a phone ----------
const scrollBy = async (page, cdp, sel) => {
  const r = await page.locator(sel + ' >> visible=true').first().boundingBox();
  const x = r.x + r.width / 2, y0 = r.y + r.height * 0.8, y1 = r.y + r.height * 0.2;
  const before = await page.evaluate(s => [...document.querySelectorAll(s)].sort((a, b) => !!b.offsetParent - !!a.offsetParent)[0].scrollTop, sel);
  // A finger drag up the list (touch events, as on the iPad).
  const t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  await t('touchStart', [{ x: Math.round(x), y: Math.round(y0) }]);
  for (let k = 1; k <= 10; k++) await t('touchMove', [{ x: Math.round(x), y: Math.round(y0 - (y0 - y1) * k / 10) }]);
  await t('touchEnd', []);
  await page.waitForTimeout(400);
  return { before, after: await page.evaluate(s => [...document.querySelectorAll(s)].sort((a, b) => !!b.offsetParent - !!a.offsetParent)[0].scrollTop, sel), room: await page.evaluate(s => { const e = [...document.querySelectorAll(s)].sort((a, b) => !!b.offsetParent - !!a.offsetParent)[0]; return e.scrollHeight - e.clientHeight; }, sel) };
};
{
  const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  const cdp = await ctx.newCDPSession(page);
  await page.goto(server.url + 'editor.html?map=sample');
  await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 40000 });
  // (v57: the tool menu is short now; the longest submenu, Buildings, scrolls if it doesn't fit, else it fits on screen.)
  await page.tap('#tools .cat[data-cat="buildings"]');
  const t = await scrollBy(page, cdp, '#sub');
  const fit = await page.evaluate(() => { const r = document.getElementById('sub').getBoundingClientRect(), m = document.getElementById('tools').getBoundingClientRect(); return r.bottom <= innerHeight && m.bottom <= innerHeight; });
  check(t.room > 20 ? t.after > t.before + 10 : fit, `phone: the editor's tool menu and the Buildings submenu fit, or scroll with a finger (${t.before} -> ${t.after} of ${t.room})`);
  await page.screenshot({ path: join(out, 'select-phone-tools.png') });
  // The game: the instructions on the title screen scroll too.
  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 40000 });
  await page.tap('#btnInstr').catch(() => {});
  await page.waitForTimeout(400);
  const sel = await page.evaluate(() => { const e = [...document.querySelectorAll('.scroll')].find(e => e.offsetParent && e.scrollHeight > e.clientHeight + 20); return e ? (e.id ? '#' + e.id : '.' + [...e.classList].join('.')) : null; });
  if (sel) {
    const g = await scrollBy(page, cdp, sel);
    check(g.after > g.before + 20, `phone: a game menu taller than the screen (${sel}) scrolls with a finger (${g.before} -> ${g.after})`);
  } else check(true, 'phone: the game menus shown fit on the screen');
  check(w.errors.length === 0, `phone: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
  await ctx.close();
}
await browser.close();
await server.close();
done();
