// In the game (v111): a Bridging Tank on the sample map. Its build card at the Mech Lab, the Lay Bridge button, a tap
// on the river: it drives to the bank and lays its bridge; a Medium Mech crosses on it. Screenshots: bridging-travel,
// -laying, -laid, -crossing. No errors. Run: node tests/bridging.mjs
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

await page.goto(server.url + '?map=sample&start=1&fog=0&hq=0');
await page.waitForFunction(() => window.__game?.ready && window.__game.match && window.__game.mechView.bridger.ready, null, { timeout: 60000 });
const card = await page.evaluate(() => { const G = window.__game; G.pause(); G.ai.step = () => {}; return !!document.querySelector('[data-type="bridger"]'); });
check(card, 'the Mech Lab has a Bridging Tank build card');

// A river crossing on the sample map that a tank can bridge: try river samples until one plans.
const site = await page.evaluate(async () => {
  const G = window.__game, { planBridge } = await import('./src/world/bridging.js'), hf = G.hf, sf = G.world.surface;
  const W = { hf, water: G.world.water, nav: G.world.nav };
  for (let k = 0; k < sf.features.length; k += 131) {
    if (!(sf.features[k] & 8) && !G.world.water.crossing(hf.wx(k % hf.verts), hf.wz(Math.floor(k / hf.verts)))) continue;
    const x = hf.wx(k % hf.verts), z = hf.wz(Math.floor(k / hf.verts));
    if (!G.world.water.crossing(x, z) || G.view.buildings.bridgeAt(x, z, 12)) continue;
    for (const [dx, dz] of [[0, 25], [25, 0], [0, -25], [-25, 0]]) {
      const from = { x: x + dx, z: z + dz };
      if (!G.world.nav.passable(2, from.x, from.z)) continue;
      const p = planBridge(W, from, x, z);
      if (!p.error && p.gap >= 5) return { x, z, from, p };
    }
  }
  return null;
});
check(!!site, `a river crossing to bridge (${site && `${site.x.toFixed(0)}, ${site.z.toFixed(0)}, gap ${site.p.gap}`})`);

// The tank, selected: the Lay Bridge button shows; tap it, then the river.
const look = (x, z, d = 46, pitch = 0.75, yaw = 0.6) => page.evaluate(([x, z, d, pitch, yaw]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z), z); G.rts.distance = d; G.rts.pitch = pitch; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [x, z, d, pitch, yaw]);
await page.evaluate(({ from }) => {
  const G = window.__game, t = G.units.spawn('bridger', 0, from.x, from.z);
  G.selected.clear(); G.selected.add(t); G.commander.onSelect?.(); window.__tank = t;
  for (let k = 0; k < 10; k++) G.step(0.1);
}, site);
await look(site.from.x, site.from.z, 26, 0.6);
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'bridging-travel.png') });
check(await page.isVisible('#btnBridge'), 'with it selected, the console shows Lay Bridge');
await look(site.x, site.z, 60, 1.0);
await page.tap('#btnBridge');
const r = await page.evaluate(({ x, z }) => {
  const G = window.__game, p = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera), sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
  G.commander.boxStart(sx, sy); G.commander.boxEnd(sx, sy);
  const t = window.__tank;
  return { order: t.order, state: t.lay?.state, banner: document.getElementById('banner').textContent };
}, site);
check(r.order === 'lay' && r.state === 'go', `a tap on the river sends it ("${r.banner}")`);
// Half laid.
const half = await page.evaluate(() => { const G = window.__game, t = window.__tank; let k = 0; for (; k < 1200 && !(t.deploy >= 0.5); k++) G.step(0.1); return { t: k / 10, deploy: t.deploy, x: t.x, z: t.z, yaw: t.yaw }; });
check(half.deploy >= 0.5, `it drives to the bank and starts laying (${half.t.toFixed(0)} s)`);
await look(half.x, half.z, 30, 0.55, half.yaw + 1.9);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'bridging-laying.png') });
const laid = await page.evaluate(() => { const G = window.__game, t = window.__tank; for (let k = 0; k < 100 && t.lay?.state !== 'laid'; k++) G.step(0.1); for (let k = 0; k < 60; k++) G.step(0.05); return { state: t.lay?.state, spans: G.view.buildings.spans.length, btn: getComputedStyle(document.getElementById('btnBridge')).display }; });
check(laid.state === 'laid' && laid.spans === 1, 'the bridge is laid');
check(laid.btn === 'none', 'and Lay Bridge is gone for it (it never moves again)');
const mid = { x: half.x + Math.sin(half.yaw) * (site.p.gap / 2 + 3.5), z: half.z + Math.cos(half.yaw) * (site.p.gap / 2 + 3.5) };
await look(mid.x, mid.z, 34, 0.6, half.yaw + 1.9);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'bridging-laid.png') });
// A Medium Mech crosses on it.
const cross = await page.evaluate(({ half, gap }) => {
  const G = window.__game, fx = Math.sin(half.yaw), fz = Math.cos(half.yaw);
  const m = G.units.spawn('medium', 0, half.x - fx * 12, half.z - fz * 12), gx = half.x + fx * (gap + 18), gz = half.z + fz * (gap + 18);
  G.units.order([m], 'move', gx, gz);
  let k = 0, top = -Infinity;
  for (; k < 900 && Math.hypot(m.x - gx, m.z - gz) > 3; k++) { G.step(0.1); if (k === 60) window.__mid = { x: m.x, z: m.z }; top = Math.max(top, m.y - G.heightAt(m.x, m.z)); }
  return { t: k / 10, d: Math.hypot(m.x - gx, m.z - gz), top };
}, { half, gap: site.p.gap });
check(cross.d <= 3 && cross.top > 1, `a Medium Mech crosses the river on it (${cross.t.toFixed(0)} s, up to ${cross.top.toFixed(1)} above the river bed)`);
await page.evaluate(({ half }) => { const G = window.__game, t = window.__tank, m = G.units.spawn('titan', 0, half.x - Math.sin(half.yaw) * 6, half.z - Math.cos(half.yaw) * 6); G.units.order([m], 'move', half.x + Math.sin(half.yaw) * 30, half.z + Math.cos(half.yaw) * 30); for (let k = 0; k < 40; k++) G.step(0.1); window.__tit = m; void t; }, { half });
const tp = await page.evaluate(() => ({ x: window.__tit.x, z: window.__tit.z }));
await look(tp.x, tp.z, 30, 0.5, half.yaw + 1.7);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'bridging-crossing.png') });

// Destroyed (v117): the plates over the river fall into it; spray where they land.
const plateY = () => page.evaluate(() => { const B = window.__game.mechView.bridger, m = new window.__game.THREE.Matrix4(), out = {};
  for (const k of Object.keys(B.meshes)) if (k.startsWith('plate') && B.meshes[k].count) { B.meshes[k].getMatrixAt(0, m); out[k] = +B.moves[k].centre.clone().applyMatrix4(m).y.toFixed(2); }
  return out; });
await page.evaluate(() => { const G = window.__game; for (const u of G.units.list) if (u !== window.__tank) G.units.kill(u); G.step(0.05); });
const before = await plateY();
await page.evaluate(() => { const G = window.__game; G.damage.hitUnit(window.__tank, 1e6); for (let k = 0; k < 6; k++) G.step(0.05); });
await look(mid.x, mid.z, 30, 0.45, half.yaw + 1.9);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'bridging-falling.png') });
await page.evaluate(() => { const G = window.__game; for (let k = 0; k < 30; k++) G.step(0.05); });
await look(mid.x, mid.z, 30, 0.45, half.yaw + 1.9);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'bridging-fallen.png') });
const after = await plateY();
const fell = Object.keys(before).filter(k => after[k] < before[k] - 1.5), stayed = Object.keys(before).filter(k => Math.abs(after[k] - before[k]) < 0.3);
check(fell.length >= 3 && stayed.length >= 1, `destroyed, the plates over the river fall into it (${Object.keys(before).map(k => `${k} ${before[k]} -> ${after[k]}`).join(', ')}; fell: ${fell.join(', ')})`);
const gone = await page.evaluate(() => window.__game.view.buildings.spans.length);
check(gone === 0, 'and the crossing is gone');

check(!w.errors.length, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close(); await server.close();
done();
