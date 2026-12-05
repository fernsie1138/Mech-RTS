// Engineers repair bridges, in the game (v60): shell the sample map's bridge until it is cut, select an Engineer,
// tap Repair and then the gap where the deck was: the Engineer walks to the bank and rebuilds it piece by piece
// (a section being rebuilt grows into place), and units can cross again. A tap on an intact bridge is refused.
// Screenshots: bridgerepair-broken, -rebuilding, -done. Run: node tests/bridgerepair.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
page.setDefaultTimeout(240000);
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 240000 });
const g = (fn, a) => page.evaluate(fn, a);
const cdp = await ctx.newCDPSession(page);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 0, radiusX: 1, radiusY: 1, force: 1 }] });
const tap = async (x, y) => { await touch('touchStart', x, y); await touch('touchEnd'); await page.waitForTimeout(200); };
const shot = async name => { await g(() => window.__game.render()); await page.waitForTimeout(200); await page.screenshot({ path: join(out, name + '.png') }); };

// The bridge, shelled until its middle falls; an Engineer on the west bank, selected.
const s = await g(() => {
  const G = window.__game, B = G.buildings;
  G.pause();
  for (const u of [...G.units.list]) G.units.kill?.(u);
  G.step(0.1);
  const bi = B.list.findIndex(b => b.def.type === 'bridge'), b = B.list[bi];
  const c = Math.cos(b.def.rot), sn = Math.sin(b.def.rot);
  window._b = b;
  const at = lx => ({ x: b.def.x + lx * c, z: b.def.z - lx * sn });
  for (let k = 0; k < 8; k++) { const p = at(-1 + k % 3); G.damage.explode(p.x, p.z, 'shell', b.y - 0.5); }
  G.step(2);
  const e = G.units.spawn('builder', 0, at(-b.footprint.hw - 10).x, at(-b.footprint.hw - 10).z);
  G.units.stop([e]);
  G.commander.setSelection([e]);
  G.rts.target.set(b.def.x, b.y, b.def.z + 2); G.rts.distance = 38; G.rts.yaw = 0.4; G.rts.pitch = 0.75; G.rts.update(0); G.render();
  const down = B.piecesOf(b).filter(p => !p.alive).length;
  return { down, n: b.count, state: b.state, mid: (() => { const v = new G.THREE.Vector3(b.def.x, b.y - 0.5, b.def.z).project(G.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; })(), id: e.id, canCross: !Number.isNaN(G.nav.deck[G.nav.idx(b.def.x, b.def.z)]) };
});
check(s.state === 'broken' && s.down > 3 && !s.canCross, `the sample map's bridge, shelled: ${s.down} of ${s.n} pieces down, its middle gone`);
await shot('bridgerepair-broken');
await page.waitForTimeout(300);
check(await page.isVisible('#btnRepair'), 'with an Engineer selected there is a Repair button');
await page.tap('#btnRepair');
const hint = await page.textContent('#buildhint').catch(() => '');
check(/bridge/i.test(hint || ''), `its hint mentions bridges ("${hint}")`);
await tap(s.mid.x, s.mid.y);
const o = await g(id => { const G = window.__game, e = G.units.list.find(u => u.id === id); return { order: e.order, bridge: e.repairTarget?.bridge === window._b, banner: document.getElementById('banner')?.textContent || '' }; }, s.id);
check(o.order === 'repair' && o.bridge, `a tap on the gap where the deck was: the Engineer is ordered to repair the bridge ("${o.banner}")`);

// Partway: something rebuilt or growing.
const mid = await g(() => {
  const G = window.__game, B = G.buildings, b = window._b;
  for (let k = 0; k < 40; k++) G.step(0.5);
  const ps = B.piecesOf(b);
  return { growing: ps.filter(p => !p.alive && p.hp > 0).length, down: ps.filter(p => !p.alive).length };
});
check(mid.down < s.down || mid.growing > 0, `20 s later it is coming back (${s.down - mid.down} pieces up, ${mid.growing} being rebuilt)`);
await shot('bridgerepair-rebuilding');
const fin = await g(id => {
  const G = window.__game, B = G.buildings, b = window._b, e = G.units.list.find(u => u.id === id);
  let t = 20;
  for (; t < 400 && B.needsRepair(b); t += 0.5) G.step(0.5);
  G.step(1);
  return { t, state: b.state, order: e.order, deck: !Number.isNaN(G.nav.deck[G.nav.idx(b.def.x, b.def.z)]) };
}, s.id);
check(fin.state === 'intact' && fin.deck && fin.order === 'idle', `the bridge is whole again in about ${fin.t.toFixed(0)} s and can be crossed; the Engineer stops`);
await shot('bridgerepair-done');
// Repair, then a tap on a bridge that needs nothing: refused.
await page.tap('#btnRepair');
await tap(s.mid.x, s.mid.y);
const r = await g(id => ({ order: window.__game.units.list.find(u => u.id === id).order, banner: document.getElementById('banner')?.textContent || '' }), s.id);
check(r.order === 'idle' && /no repair/i.test(r.banner), `a whole bridge: "${r.banner}"`);
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
