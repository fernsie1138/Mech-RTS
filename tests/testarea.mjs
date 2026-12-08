// The Testing Area (v77-78): Testing Area on the title screen opens the same game on a generic map (a random map
// from a fixed seed, the same each time) with every vehicle in military paint (units/milpaint.js): camo, worn edges
// and team markings, seen from above too. The real game keeps the old look. Screenshots. No errors.
// Run: node tests/testarea.mjs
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

await page.goto(server.url + '?fog=0');
await page.waitForSelector('#btnTestArea', { state: 'visible', timeout: 40000 });
check(true, 'the title screen has a Testing Area button');
await page.tap('#btnTestArea');
await page.waitForSelector('#hqChoices .btn', { state: 'visible', timeout: 60000 });
await page.tap('#hqChoices .btn');
await page.waitForFunction(() => window.__game?.ready && window.__game.match, null, { timeout: 60000 });
const info = await page.evaluate(() => {
  const G = window.__game;
  return { mapId: G.mapId ?? null, url: location.search, name: G.map.name, ver: document.getElementById('ver').textContent, hqs: !!(G.map.markers.playerHQ && G.map.markers.enemyHQ),
    points: G.map.markers.capturePoints.length, trees: G.map.trees.length, h: [...G.map.hf.h.slice(0, 4000)].reduce((a, b) => a + b, 0), };
});
check(/@testarea/.test(info.url) && info.name === 'Testing Area' && info.hqs && info.points >= 3 && info.trees > 100,
  `a generic map: "${info.name}", both HQs, ${info.points} capture points, ${info.trees} trees`);
check(/Testing Area/.test(info.ver), `the version label says so ("${info.ver}")`);

// Every vehicle, both sides: a row each (blue in front), and an auto turret each.
const TYPES = ['scout', 'medium', 'assault', 'titan', 'artillery', 'builder'];
const spot = await page.evaluate(async TYPES => {
  const G = window.__game; G.ai.step = () => {};
  const V = G.mechView, ready = () => V.medium.ready && V.artillery.ready && Object.values(V.models).every(m => m.ready);
  for (let k = 0; k < 300 && !ready(); k++) await new Promise(r => setTimeout(r, 100));
  const hq = G.match.teams[0].hq, x = hq.x * 0.5, z = hq.z * 0.5;
  TYPES.forEach((t, k) => { for (const team of [0, 1]) { const u = G.units.spawn(t, team, x - 15 + k * 6, z + (team ? -7 : 0)); u.yaw = 0.3; u.torsoYaw = 0; if (t === 'artillery' && team) u.deploy = 1; } });
  G.units.addStructure('turret', 0, x + 22, z); G.units.addStructure('turret', 1, x + 22, z - 7);
  G.pause(); G.setFog(false);
  return { x, z, ready: ready(), mil: [V.medium.mil, V.artillery.mil, ...['scout', 'assault', 'titan', 'turret'].map(k => V.models[k].mil)] };
}, TYPES);
check(spot.ready && spot.mil.every(Boolean), `every vehicle model loaded, all in military paint (${spot.mil})`);
const shots = [['testarea-mechs', 34, 0.45, 0.25], ['testarea-above', 38, 1.4, 0.0], ['testarea-game', 70, 0.85, 0.8]];
for (const [name, d, p, yaw] of shots) {
  await page.evaluate(([x, z, d, p, yaw]) => { const G = window.__game; G.rts.target.set(x + 3, G.heightAt(x, z) + 2, z - 3); G.rts.distance = d; G.rts.pitch = p; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [spot.x, spot.z, d, p, yaw]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, name + '.png') });
}
// A wreck and a hit flash draw without errors.
await page.evaluate(() => { const G = window.__game, t = G.units.list.filter(u => u.type === 'titan'); G.damage.hitUnit(t[0], 50, t[1]); G.damage.hitUnit(t[1], 99999, t[0]); G.step(0.05); G.render(); });

// The real game keeps the old look.
await page.goto(server.url + '?map=sample&hq=0&fog=0');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
check(await page.evaluate(() => !window.__game.mechView.models.titan.mil && !window.__game.mechView.medium.mil && !/Testing/.test(document.getElementById('ver').textContent)), 'a normal game: the old paint, no Testing Area label');
check(!w.errors.length, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close(); await server.close();
done();
