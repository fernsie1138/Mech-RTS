// In the game (v75): choosing either HQ at the start, and an Engineer putting up a Forward Operating Base with the
// build panel (1000 power, no Battle Value, one at a time: v111), the model, a turret on its octagon, then
// demolishing it with the turret (v111). Screenshots.
// No errors. Run: node tests/fob.mjs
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

// ---- which HQ: the sample map's are at z = 108 (south) and z = -108 (north) ----
// (The New Game screen, v115: its HQ row; picking North and Start loads ?hq=1&start=1.)
await page.goto(server.url + '?map=sample&fog=0');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 40000 });
await page.tap('#btnStart');
await page.waitForSelector('#hqChoices [data-hq]', { state: 'visible', timeout: 40000 });
const names = await page.$$eval('#hqChoices [data-hq]', bs => bs.map(b => b.textContent.trim()));
check(names.length === 2 && /South/.test(names[0]) && /North/.test(names[1]), `"Your HQ" offers both (${names.join(' / ')}), the map's own first`);
await page.screenshot({ path: join(out, 'hq-choice.png') });
await page.goto(server.url + '?map=sample&hq=1&start=1&fog=0');
await page.waitForFunction(() => window.__game?.ready && window.__game.match, null, { timeout: 40000 });
const hq = await page.evaluate(() => {
  const G = window.__game, T = G.match.teams; G.pause();
  return { me: { x: T[0].hq.x, z: T[0].hq.z }, foe: { x: T[1].hq.x, z: T[1].hq.z }, markers: G.map.markers, cam: { x: G.rts.target.x, z: G.rts.target.z },
    builder: G.units.list.find(u => u.team === 0 && u.type === 'builder') , menu: getComputedStyle(document.getElementById('startScreen')).display };
});
check(Math.abs(hq.me.z + 108) < 1 && Math.abs(hq.foe.z - 108) < 1, `picking North gives the player the north HQ (z ${hq.me.z.toFixed(0)}) and the enemy the south one (z ${hq.foe.z.toFixed(0)})`);
check(hq.markers.playerHQ.z === -108 && hq.markers.enemyHQ.z === 108, 'the map markers are swapped too (so a saved game keeps the choice)');
check(Math.hypot(hq.cam.x - hq.me.x, hq.cam.z - hq.me.z) < 40, `the camera starts at the player's HQ (${hq.cam.x.toFixed(0)}, ${hq.cam.z.toFixed(0)})`);
check(hq.builder && Math.hypot(hq.builder.x - hq.me.x, hq.builder.z - hq.me.z) < 30, "the player's Engineer starts beside it");
check(hq.menu === 'none', 'the menu is gone');
await page.evaluate(() => { const G = window.__game; G.render(); });
await page.screenshot({ path: join(out, 'hq-north.png') });

// ---- the FOB in the Engineer's build panel ----
await page.evaluate(() => { const G = window.__game; G.ai.step = () => {}; G.match.teams[0].credits = 2000; const u = G.units.list.find(u => u.team === 0 && u.type === 'builder'); G.selected.clear(); G.selected.add(u); G.commander.onSelect?.(); G.render(); });
await page.waitForTimeout(300);
check(await page.isVisible('[data-build="fob"]') && /1000/.test(await page.textContent('[data-build="fob"]')), `the Engineer panel has the FOB ("${(await page.textContent('[data-build="fob"]')).trim()}")`);
await page.tap('[data-build="fob"]');
// A spot well out from the HQ, toward the middle of the map (beyond where a Mech Lab may go).
const spotAt = (from) => page.evaluate(from => {
  const G = window.__game;
  for (const d of [from, from + 8, from - 8, from + 16]) for (let k = -6; k <= 6; k++) {
    const x = k * 6, z = -108 + d;
    if (G.construction.plan('fob', x, z, null, null, 0, 0)[0].ok) {
      G.rts.target.set(x, G.heightAt(x, z), z); G.rts.distance = 80; G.rts.update(0); G.render();
      const p = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera);
      return { x, z, sx: (p.x + 1) / 2 * innerWidth, sy: (1 - p.y) / 2 * innerHeight };
    }
  }
  return null;
}, from);
const onBridge = await page.evaluate(() => {
  const G = window.__game, br = G.view.buildings.list.find(b => b.def.type === 'bridge');
  if (!br) return null;
  const c = Math.cos(br.def.rot), s = Math.sin(br.def.rot), end = br.def.len / 2;
  return [0, end - 1, -end + 1].map(t => G.construction.plan('fob', br.def.x + c * t, br.def.z - s * t, null, null, 0, 0)[0].ok);
});
check(onBridge && onBridge.every(ok => !ok), `not on a bridge, nor its ends (${JSON.stringify(onBridge)})`);
const spot = await spotAt(105);
check(!!spot, `there is room for a FOB 105 out from the HQ (${spot?.x}, ${spot?.z})`);
await page.evaluate(([sx, sy]) => { const G = window.__game; G.commander.tap(sx, sy); G.render(); }, [spot.sx, spot.sy]);
await page.screenshot({ path: join(out, 'fob-place.png') });
await page.evaluate(([sx, sy]) => { const G = window.__game; G.commander.boxEnd(sx, sy); G.commander.confirmPending(); }, [spot.sx, spot.sy]);
const job = await page.evaluate(() => { const G = window.__game, j = G.construction.jobs.find(j => j.kind === 'fob' && j.team === 0); return j ? { x: j.x, z: j.z, credits: G.match.teams[0].credits } : null; });
check(job && job.credits === 1000, `placed: a FOB job, 1000 paid (${job?.credits} left)`);
const bvOut = await page.evaluate(() => { const G = window.__game; return G.match.pendingBV ? G.match.pendingBV(0) : -1; });
check(bvOut === 0, `it holds no Battle Value while it waits to be started (${bvOut} pending)`);

// ---- a second one while the first is planned: refused (one at a time, v111) ----
const refused = await page.evaluate(async () => {
  const G = window.__game; G.match.teams[0].credits = 2000;
  const cap = G.match.bvCap;
  for (const k of [0, 1]) { await new Promise(r => setTimeout(r, 0)); void k; }
  const before = G.construction.jobs.filter(j => j.kind === 'fob').length;
  document.querySelector('[data-build="fob"]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  const x = 40, z = 40, p = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera), sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
  G.rts.target.set(x, G.heightAt(x, z), z); G.rts.update(0); G.render();
  const q = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera);
  G.commander.tap((q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight); G.commander.boxEnd((q.x + 1) / 2 * innerWidth, (1 - q.y) / 2 * innerHeight); G.commander.confirmPending();
  void sx; void sy;
  const r = { jobs: G.construction.jobs.filter(j => j.kind === 'fob').length - before, credits: G.match.teams[0].credits, banner: document.getElementById('banner').textContent };
  G.match.bvCap = cap;
  return r;
});
check(refused.jobs === 0 && refused.credits === 2000 && /one FOB/i.test(refused.banner), `a second FOB is refused, nothing paid ("${refused.banner}")`);

// ---- built, then a turret on its octagon ----
const fob = await page.evaluate(() => {
  const G = window.__game;
  for (let k = 0; k < 200 && !G.units.structures.some(h => h.type === 'fob' && h.built >= 1); k++) G.step(1);
  const f = G.units.structures.find(h => h.type === 'fob' && h.team === 0);
  return f && { x: f.x, z: f.z, yaw: f.yaw, built: f.built, pads: G.construction.turretPads(0).filter(p => p.on === f).map(p => ({ x: p.x, z: p.z })), ready: G.mechView.models.fob.ready };
});
check(fob && fob.built >= 1 && fob.pads.length === 1 && fob.ready, `the Engineer walks out and builds it (${fob && `${fob.x.toFixed(0)}, ${fob.z.toFixed(0)}`}); it has one turret pad; its model is loaded`);
const tur = await page.evaluate(([px, pz]) => {
  const G = window.__game; G.match.teams[0].credits = 2000;
  const b = G.units.list.find(u => u.team === 0 && u.type === 'builder');
  G.construction.order([b], G.construction.plan('turret', px + 0.5, pz, null, null, 0, 0));
  for (let k = 0; k < 120 && !G.units.structures.some(h => h.type === 'turret' && h.team === 0 && h.built >= 1); k++) G.step(1);
  const t = G.units.structures.find(h => h.type === 'turret' && h.team === 0);
  return t && { d: Math.hypot(t.x - px, t.z - pz), free: !!t.free, lift: t.lift, built: t.built };
}, [fob.pads[0].x, fob.pads[0].z]);
check(tur && tur.d < 0.01 && tur.free && tur.lift > 1 && tur.built >= 1, `a turret goes up on the octagon, free of Battle Value, raised onto it (lift ${tur?.lift})`);
for (const [i, [d, p, yaw]] of [[34, 0.55, 0.4], [26, 0.9, 2.6]].entries()) {
  await page.evaluate(([x, z, d, p, yaw]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z) + 2, z); G.rts.distance = d; G.rts.pitch = p; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [fob.x, fob.z, d, p, yaw]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `fob-${i}.png`) });
}

// ---- demolished with the Demolish button (v111): the turret goes with it, half the cost back ----
const demo = await page.evaluate(() => {
  const G = window.__game, f = G.units.structures.find(h => h.type === 'fob' && h.team === 0), b = G.units.list.find(u => u.team === 0 && u.type === 'builder');
  G.selected.clear(); G.selected.add(b); G.commander.onSelect?.();
  G.match.teams[0].credits = 0;
  document.getElementById('btnDemolish').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  G.rts.target.set(f.x, G.heightAt(f.x, f.z), f.z); G.rts.distance = 60; G.rts.pitch = 0.9; G.rts.update(0); G.render();
  const p = new G.THREE.Vector3(f.x, G.heightAt(f.x, f.z) + 2, f.z).project(G.camera), sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
  G.commander.boxStart(sx, sy); G.commander.boxEnd(sx, sy);
  const banner = document.getElementById('banner').textContent, ordered = b.order === 'demolish' && b.demolishTarget === f;
  let t = 0;
  for (; t < 200 && f.alive; t++) G.step(1);
  return { banner, ordered, t, gone: !f.alive && !G.units.structures.includes(f), turrets: G.units.structures.filter(h => h.type === 'turret' && h.team === 0 && h.free && h.lift).length, credits: G.match.teams[0].credits,
    again: G.construction.plan('fob', f.x + 0, f.z + 0, null, null, 0, 0)[0].ok };
});
check(demo.ordered && /FOB/.test(demo.banner), `Demolish, then a tap on the FOB: the Engineer goes to take it down ("${demo.banner}")`);
check(demo.gone && demo.turrets === 0, `it is taken down (${demo.t} s) and its turret with it`);
check(demo.credits >= 500, `half its cost comes back (${demo.credits.toFixed(0)} power, with income)`);
check(demo.again, 'and a FOB can be planned again');

check(!w.errors.length, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close(); await server.close();
done();
