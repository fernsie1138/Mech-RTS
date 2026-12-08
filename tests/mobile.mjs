// Mobile Mode test: phone-sized screens (landscape and portrait). The compact UI turns itself on, every control
// is on screen and nothing overlaps; the toggle works and is remembered; tapping beside a small mech selects it.
// Run: node tests/mobile.mjs
import { serve, outDir, playwright, checker, watchPage, newGame, tapCard, showBuild } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// Boxes of the visible HUD elements, and any pairs that overlap or stick out of the screen.
const layout = page => page.evaluate(() => {
  const ids = ['btnMobile', 'res', 'build', 'fire', 'console', 'conTabs', 'topright', 'buildpanel', 'placebar', 'buildhint', 'groups', 'selinfo'];   // (v82: the console holds the minimap, orders and build buttons)
  const box = {};
  for (const id of ids) {
    const e = document.getElementById(id);
    if (!e || getComputedStyle(e).display === 'none') continue;
    const r = e.getBoundingClientRect();
    if (r.width && r.height) box[id] = r;
  }
  const bad = [], off = [];
  const k = Object.keys(box);
  for (let a = 0; a < k.length; a++) {
    const A = box[k[a]];
    if (A.left < 0 || A.top < 0 || A.right > innerWidth + 0.5 || A.bottom > innerHeight + 0.5) off.push(k[a]);
    for (let b = a + 1; b < k.length; b++) {
      const B = box[k[b]];
      if (k[a] === 'console' && k[b] === 'conTabs') continue;   // (the tabs sit on the console)
      if (A.left < B.right && B.left < A.right && A.top < B.bottom && B.top < A.bottom) bad.push(`${k[a]}/${k[b]}`);
    }
  }
  // How much of the screen the HUD covers (the rest is the battlefield).
  const area = Object.values(box).reduce((s, r) => s + r.width * r.height, 0) / (innerWidth * innerHeight);
  return { shown: k, bad, off, area, w: innerWidth, h: innerHeight };
});

for (const [name, dev] of [['landscape', devices['iPhone 13 landscape']], ['portrait', devices['iPhone 13']]]) {
  const ctx = await browser.newContext({ ...dev });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  check(await page.evaluate(() => document.body.classList.contains('mobile') && window.__game.mobile.on), `${name} phone: Mobile Mode turns itself on`);
  const st = await page.evaluate(() => { const r = document.getElementById('btnStart').getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0; });
  await page.screenshot({ path: join(out, `mobile-${name}-start.png`) });
  check(st, `${name}: the Start button fits on screen`);
  const mb = await page.evaluate(() => { const r = document.getElementById('btnMobile').getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { r: [r.left, r.top, r.right, r.bottom], ok: r.left >= 0 && r.top >= 0 && r.right < innerWidth / 2 && r.bottom < 60, top: hit?.id === 'btnMobile' }; });
  check(mb.ok && mb.top, `${name}: the Mobile button is in the top-left corner and can be tapped, even on the start screen (${mb.r.map(Math.round).join(', ')})`);
  await newGame(page);
  await page.evaluate(() => { const G = window.__game; G.pause(); G.ai.step = () => {}; G.match.teams[0].credits = 1000; });
  // Select a Builder so its panel shows too.
  await tapCard(page, 'builder');
  await page.evaluate(() => { const G = window.__game; G.step(10); G.commander.setSelection(G.units.list.filter(u => u.team === 0)); G.render(); });
  await page.waitForTimeout(400);
  const L = await layout(page);
  await page.screenshot({ path: join(out, `mobile-${name}.png`) });
  check(L.shown.includes('buildpanel') && L.shown.includes('console') && L.shown.includes('conTabs') && L.shown.includes('res'), `${name}: HUD, console (minimap, orders, unit panels) and Builder panel all showing (${L.w}x${L.h})`);
  check(L.bad.length === 0 && L.off.length === 0, `${name}: no controls overlap or run off the screen${L.bad.length ? ' (overlap: ' + L.bad.join(', ') + ')' : ''}${L.off.length ? ' (off screen: ' + L.off.join(', ') + ')' : ''}`);
  check(L.area < (name === 'landscape' ? 0.5 : 0.38),   // (v82: the console along the bottom takes about a third of a phone held sideways)
   `${name}: controls cover ${(L.area * 100).toFixed(0)}% of the screen`);
  // Planning a wall: the Turn / Build / Cancel bar and the hint fit too.
  await page.evaluate(() => { const G = window.__game, h = G.map.markers.playerHQ; G.setPlacing('wall'); G.commander._setPending({ kind: 'wall', cx: h.x, cz: h.z - 40, len: 10, rot: 0 }); });
  await page.waitForTimeout(300);
  const P = await layout(page);
  check(P.shown.includes('placebar') && P.bad.length === 0 && P.off.length === 0, `${name}: while planning a wall, Turn / Build / Cancel fit with no overlaps${P.bad.length ? ' (overlap: ' + P.bad.join(', ') + ')' : ''}${P.off.length ? ' (off: ' + P.off.join(', ') + ')' : ''}`);
  await page.screenshot({ path: join(out, `mobile-${name}-planning.png`) });
  await page.evaluate(() => window.__game.setPlacing(null));
  // Dev tools open: the bar wraps but still fits.
  await page.tap('#btnDev');
  await page.waitForTimeout(200);
  const D = await layout(page);
  check(D.bad.length === 0 && D.off.length === 0, `${name}: with Dev tools open nothing overlaps${D.bad.length ? ' (' + D.bad.join(', ') + ')' : ''}${D.off.length ? ' (off: ' + D.off.join(', ') + ')' : ''}`);
  await page.screenshot({ path: join(out, `mobile-${name}-dev.png`) });
  await page.tap('#btnDev');
  if (name === 'landscape') {
    // Tap just beside a small mech: it is selected.
    const cdp = await ctx.newCDPSession(page);
    const p = await page.evaluate(() => {
      const G = window.__game, u = G.units.list.find(u => u.team === 0 && u.type === 'scout'); G.commander.setSelection([]); G.render();
      // A finger-width off it, below its feet (other units stand in a row beside it).
      const q = G.commander.screen(u);
      return { x: q.x + 4, y: q.y + 16, id: u.id };
    });
    await page.evaluate(() => { window.__game.config.CAMERA.tapMaxTime = 1e5; });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 0, radiusX: 1, radiusY: 1, force: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    const sel = await page.evaluate(() => [...window.__game.selected].map(u => u.id));
    check(sel.length === 1 && sel[0] === p.id, `a tap a finger-width beside a Scout selects it (${await page.evaluate(() => [...window.__game.selected].map(u => u.type).join(',') || 'nothing')})`);
    // Toggle off: remembered after a reload.
    await page.tap('#btnMobile');
    check(!(await page.evaluate(() => document.body.classList.contains('mobile'))), 'the Mobile button turns it off');
    await page.reload();
    await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
    check(!(await page.evaluate(() => document.body.classList.contains('mobile'))), 'and the choice is remembered after a reload');
    await page.tap('#btnMobile');
    check(await page.evaluate(() => document.body.classList.contains('mobile')), 'tapping it again turns it back on');
  }
  check(w.errors.length === 0, `${name}: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
  await ctx.close();
}

// The editor on a phone: compact, everything on screen, nothing overlapping.
const edLayout = page => page.evaluate(() => {
  const els = { left: document.querySelector('#top .grp:first-child'), right: document.querySelector('#top .grp:last-child'), tools: document.getElementById('tools'),
    brush: document.getElementById('brush'), bpanel: document.getElementById('bpanel') };
  const box = {};
  for (const [k, e] of Object.entries(els)) { if (e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden') { const r = e.getBoundingClientRect(); if (r.width) box[k] = r; } }
  const bad = [], off = [], k = Object.keys(box);
  for (let a = 0; a < k.length; a++) {
    const A = box[k[a]];
    if (A.left < 0 || A.top < 0 || A.right > innerWidth + 0.5 || A.bottom > innerHeight + 0.5) off.push(k[a]);
    for (let b = a + 1; b < k.length; b++) { const B = box[k[b]]; if (A.left < B.right && B.left < A.right && A.top < B.bottom && B.top < A.bottom) bad.push(`${k[a]}/${k[b]}`); }
  }
  return { shown: k, bad, off };
});
for (const [name, dev] of [['landscape', devices['iPhone 13 landscape']], ['portrait', devices['iPhone 13']]]) {
  const ctx = await browser.newContext({ ...dev });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  await page.goto(server.url + 'editor.html');
  await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });
  check(await page.evaluate(() => document.body.classList.contains('mobile')), `editor, ${name} phone: Mobile Mode turns itself on`);
  const mb = await page.evaluate(() => { const r = document.getElementById('btnMobile').getBoundingClientRect(); return r.left < 60 && r.top < 60; });
  check(mb, `editor, ${name}: the Mobile button is top left`);
  let L = await edLayout(page);
  await page.screenshot({ path: join(out, `mobile-editor-${name}.png`) });
  check(L.bad.length === 0 && L.off.length === 0 && L.shown.includes('tools') && L.shown.includes('brush'), `editor, ${name}: toolbars fit with no overlaps${L.bad.length ? ' (overlap: ' + L.bad.join(', ') + ')' : ''}${L.off.length ? ' (off: ' + L.off.join(', ') + ')' : ''}`);
  await page.evaluate(() => window.__editor.selectTool('house'));
  await page.waitForTimeout(200);
  L = await edLayout(page);
  check(L.bad.length === 0 && L.off.length === 0 && L.shown.includes('bpanel'), `editor, ${name}: with a building tool, its panel fits too${L.bad.length ? ' (overlap: ' + L.bad.join(', ') + ')' : ''}${L.off.length ? ' (off: ' + L.off.join(', ') + ')' : ''}`);
  await page.screenshot({ path: join(out, `mobile-editor-${name}-house.png`) });
  const scroll = await page.evaluate(() => { const t = document.getElementById('tools'); return t.scrollHeight <= t.clientHeight + 1 || getComputedStyle(t).overflowY === 'auto'; });
  check(scroll, `editor, ${name}: every tool can be reached (the tool list scrolls if it doesn't fit)`);
  check(w.errors.length === 0, `editor, ${name}: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
  await ctx.close();
}

// On an iPad it stays off unless asked for.
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  check(!(await page.evaluate(() => document.body.classList.contains('mobile'))), 'on an iPad Mobile Mode starts off');
  await page.goto(server.url + '?mobile=1');
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  check(await page.evaluate(() => document.body.classList.contains('mobile')), '?mobile=1 turns it on anywhere');
  await ctx.close();
}

await browser.close();
await server.close();
done();
