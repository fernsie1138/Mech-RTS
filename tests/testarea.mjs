// The Testing Area (v77-78, v88): Testing Area on the title screen opens the same game on a plain flat map (v88),
// enemy AI and fog off, with a Spawn menu: any unit or building, either side, put down at once with a tap. Every
// vehicle in military paint (units/milpaint.js). Screenshots. No errors.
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
  const G = window.__game, h = G.map.hf.h;
  let lo = Infinity, hi = -Infinity; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return { url: location.search, name: G.map.name, ver: document.getElementById('ver').textContent, hqs: !!(G.map.markers.playerHQ && G.map.markers.enemyHQ),
    points: G.map.markers.capturePoints.length, trees: G.map.trees.length, buildings: G.map.buildings.length, flat: hi - lo, fog: G.fog.on, ai: !G.game.aiOff };
});
check(/@testarea/.test(info.url) && info.name === 'Testing Area' && info.hqs && info.points === 3 && !info.trees && !info.buildings && info.flat < 0.01,
  `a plain flat map: "${info.name}", both HQs, ${info.points} capture points, no trees or buildings, height range ${info.flat.toFixed(3)}`);
check(!info.fog && !info.ai, 'the enemy AI and the fog of war start off');
check(/Testing Area/.test(info.ver), `the version label says so ("${info.ver}")`);

// The Spawn menu: open it, pick an Assault Mech (yours), tap the ground twice; an enemy Medium Mech; a Mech Lab.
check(await page.isVisible('#btnSpawnMenu'), 'a Spawn button');
await page.tap('#btnSpawnMenu');
const menu = await page.evaluate(() => ({ units: [...document.querySelectorAll('#spawner [data-act="unit"]')].map(b => b.dataset.key), blds: [...document.querySelectorAll('#spawner [data-act="building"]')].map(b => b.dataset.key) }));
check(['scout', 'medium', 'assault', 'titan', 'artillery', 'infantry', 'builder'].every(k => menu.units.includes(k)) && ['turret', 'mechlab', 'barracks', 'fob', 'reslab'].every(k => menu.blds.includes(k)), `it lists every unit (${menu.units.length}) and building (${menu.blds.join(', ')})`);
await page.screenshot({ path: join(out, 'testarea-spawn.png') });
const scr = (x, z) => page.evaluate(([x, z]) => { const G = window.__game; G.rts.target.set(0, 0, 40); G.rts.distance = 70; G.rts.update(0); G.render(); const v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }, [x, z]);
const n0 = await page.evaluate(() => window.__game.units.list.length), sel0 = await page.evaluate(() => [...window.__game.selected].map(u => u.id).join());
await page.tap('#spawner [data-act="unit"][data-key="titan"]');
for (const x of [20, 30]) { const p = await scr(x, 40); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(250); }
await page.tap('#spawner [data-act="side"][data-side="1"]');
await page.tap('#spawner [data-act="unit"][data-key="medium"]');
{ const p = await scr(25, 25); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(250); }
await page.tap('#spawner [data-act="side"][data-side="0"]');
await page.tap('#spawner [data-act="building"][data-key="mechlab"]');
{ const p = await scr(35, 55); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(250); }
const sp = await page.evaluate(n0 => { const G = window.__game, nw = G.units.list.slice(n0); return { mine: nw.filter(u => u.team === 0 && u.type === 'titan').length, foe: nw.filter(u => u.team === 1 && u.type === 'medium').length,
  lab: G.units.structures.filter(h => h.type === 'mechlab' && h.team === 0 && h.built >= 1).length, sel: [...G.selected].map(u => u.id).join() }; }, n0);
check(sp.mine === 2 && sp.foe === 1 && sp.lab === 1 && sp.sel === sel0, `taps put them down at once: ${sp.mine} Assault Mechs, ${sp.foe} enemy Medium Mech, ${sp.lab} finished Mech Lab (the selection left as it was)`);
await page.tap('#spawner [data-act="ai"]');
check(await page.evaluate(() => !window.__game.game.aiOff), 'the Enemy AI button turns it on');
await page.tap('#spawner [data-act="close"]');
check(!(await page.isVisible('#spawner')) && !(await page.evaluate(() => !!window.__game.commander.spawnTap)), 'Close: the menu goes and taps are taps again');
await page.screenshot({ path: join(out, 'testarea-spawned.png') });

// Every vehicle, both sides: a row each (blue in front), and an auto turret each.
const TYPES = ['scout', 'medium', 'assault', 'titan', 'artillery', 'builder'];
const spot = await page.evaluate(async TYPES => {
  const G = window.__game; G.ai.step = () => {};
  const V = G.mechView, ready = () => V.medium.ready && V.artillery.ready && Object.values(V.models).every(m => m.ready);
  for (let k = 0; k < 300 && !ready(); k++) await new Promise(r => setTimeout(r, 100));
  const hq = G.match.teams[0].hq, x = hq.x * 0.5 + 40, z = hq.z * 0.5;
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

// The real game: the same paint (v79).
await page.goto(server.url + '?map=sample&start=1&hq=0&fog=0');
await page.waitForFunction(() => window.__game?.ready && window.__game.match, null, { timeout: 60000 });
const normal = await page.evaluate(async () => {
  const G = window.__game, V = G.mechView;
  for (let k = 0; k < 300 && !(V.medium.ready && V.artillery.ready && Object.values(V.models).every(m => m.ready)); k++) await new Promise(r => setTimeout(r, 100));
  return { mil: [V.medium.mil, V.artillery.mil, V.military, ...['scout', 'assault', 'titan', 'turret'].map(k => V.models[k].mil)], label: document.getElementById('ver').textContent };
});
check(normal.mil.every(Boolean) && !/Testing/.test(normal.label), `a normal game: every vehicle in the military paint too (v79), no Testing Area label (${normal.mil})`);
// A normal match on the sample map: both sides' vehicles, from above and from the side.
const s2 = await page.evaluate(() => {
  const G = window.__game; G.ai.step = () => {}; G.pause(); G.setFog(false);
  const hq = G.match.teams[0].hq, x = hq.x, z = hq.z * 0.55;
  ['scout', 'medium', 'assault', 'titan', 'artillery', 'builder'].forEach((t, k) => { for (const team of [0, 1]) { const u = G.units.spawn(t, team, x - 15 + k * 6, z + (team ? -7 : 0)); u.yaw = 0.3; u.torsoYaw = 0; } });
  return { x, z };
});
for (const [name, d, p] of [['game-paint', 40, 0.55], ['game-paint-above', 40, 1.4]]) {
  await page.evaluate(([x, z, d, p]) => { const G = window.__game; G.rts.target.set(x + 3, G.heightAt(x, z) + 2, z - 3); G.rts.distance = d; G.rts.pitch = p; G.rts.yaw = 0.25; G.rts.update(0); G.render(); }, [s2.x, s2.z, d, p]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, name + '.png') });
}
check(!w.errors.length, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close(); await server.close();
done();
