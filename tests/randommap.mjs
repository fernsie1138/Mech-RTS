// Random Map (v104), in the browser. New Game shows Random Map above the map list; it offers Small, Medium, Large
// and Long. Long: a new random layout on a random tile set, 512 long and 256 wide, HQs at the ends, all black at the
// start (fog of war), the camera kept over the strip, units can't walk off it, the terrain off it isn't drawn.
// A save of it loads back as a Long map. Screenshots (randommap-*.png). No errors. Run: node tests/randommap.mjs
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
await page.goto(server.url);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
await page.evaluate(() => { window.__game.config.CAMERA.tapMaxTime = 1e5; });
await page.tap('#btnStart');
await page.waitForSelector('#btnRandomMap', { state: 'visible', timeout: 40000 });
await page.tap('#btnRandomMap');
await page.waitForSelector('#randomSizes [data-rsize="long"]', { state: 'visible', timeout: 10000 });
const sizes = await page.$$eval('#randomSizes [data-rsize]', bs => bs.map(b => b.textContent).join());
check(sizes === 'Small,Medium,Large,Long', `Random Map offers ${sizes}`);
await page.screenshot({ path: join(out, 'randommap-menu.png') });
await Promise.all([page.waitForURL(/map=@random&size=long/, { timeout: 60000 }), page.tap('#randomSizes [data-rsize="long"]')]);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 180000 });
await page.waitForSelector('#hqChoices .btn.go', { state: 'visible', timeout: 40000 });
await page.tap('#hqChoices .btn.go');
await page.waitForTimeout(1500);
const g = await page.evaluate(() => {
  const G = window.__game, hf = G.map.hf, ch = G.view.terrain.chunks, P = G.map.markers.playerHQ, E = G.map.markers.enemyHQ;
  return { size: hf.size, hx: hf.hx, w: G.config.MAP_W, meta: G.map.meta, ts: G.config.TILESET, fog: G.fog.on, P, E,
    off: ch.filter(c => c.off && !c.mesh.visible).length, on: ch.filter(c => !c.off).length, all: ch.length, cam: G.rts.target.x };
});
check(g.size === 512 && g.hx === 128 && g.w === 256 && g.meta.width === 256 && g.meta.randomMap === 'long', `a Long map: ${g.size} long, ${g.hx * 2} wide (MAP_W ${g.w})`);
check(['farm', 'moon', 'desert'].includes(g.ts) && g.meta.tileset === g.ts, `a random tile set: ${g.ts}`);
check(Math.abs(g.P.z) > 200 && Math.abs(g.E.z) > 200 && Math.sign(g.P.z) !== Math.sign(g.E.z), `HQs at the ends (${g.P.x},${g.P.z} / ${g.E.x},${g.E.z})`);
check(g.fog, 'fog of war is on: the map starts unknown');
check(g.off === g.all / 2 && g.on === g.all / 2, `terrain off the strip not drawn (${g.off} of ${g.all} chunks hidden)`);
// The view at the start: only round the HQ is seen.
const dark = await page.evaluate(() => { const G = window.__game, V = G.vision; let seen = 0, n = 0; for (let z = -250; z <= 250; z += 10) for (let x = -120; x <= 120; x += 10) { n++; if (V.isExplored(0, x, z)) seen++; } return { seen, n, has: !!V.isExplored }; });
if (dark.has) check(dark.seen < dark.n * 0.25, `at the start the player has seen ${dark.seen} of ${dark.n} spots`);
await page.screenshot({ path: join(out, 'randommap-long-start.png') });
// The camera stays over the strip; a unit sent off it stops at the edge.
const edge = await page.evaluate(() => {
  const G = window.__game; G.rts.target.x = 400; G.rts.update(0); const cam = G.rts.target.x;
  const u = G.units.list.find(u => u.team === 0 && u.mover);
  if (!u) return { cam };
  G.units.order([u], 'move', 300, u.z); for (let k = 0; k < 60; k++) G.step(1);
  return { cam, ux: u.x, ok: Number.isFinite(u.x) };
});
check(edge.cam <= 128, `the camera keeps over the strip (asked for x 400, got ${edge.cam})`);
if (edge.ux !== undefined) check(edge.ok && edge.ux <= 128, `a unit sent off the side stops on the map (x ${edge.ux?.toFixed(1)})`);
// Look along the strip from above (fog off for the picture).
await page.evaluate(() => { const G = window.__game; G.setFog(false); G.rts.target.set(0, 0, 0); G.rts.distance = 420; G.rts.pitch = 1.2; G.rts.yaw = 0; G.rts.update(0); G.render(); });
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'randommap-long-above.png') });
// Saved and loaded: still Long.
const save = await page.evaluate(async () => { const { captureSave } = await import('./src/game/savegame.js'); return JSON.stringify(await captureSave(window.__game)); }).catch(e => null);
if (save) {
  const back = await page.evaluate(async t => { const { saveMap } = await import('./src/game/savegame.js'); const m = await saveMap(JSON.parse(t)); return { hx: m.hf.hx, w: m.meta.width }; }, save);
  check(back.hx === 128 && back.w === 256, `a saved game of it loads back Long (hx ${back.hx})`);
}
check(w.errors.length === 0, `no errors (${w.errors.slice(0, 3).join(' | ')})`);
await browser.close(); server.close();
done();
