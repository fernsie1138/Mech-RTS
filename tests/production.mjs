// In the game (v39): the new HQ model, a Builder putting up a Mech Lab and Barracks with the Builder panel, the locked
// build buttons, mechs coming out of the Mech Lab, and walls in their three damage stages. Screenshots. No errors.
// Run: node tests/production.mjs
import { serve, outDir, playwright, checker, watchPage, tapCard, showBuild } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?map=sample&start=1&hq=0&fog=0');
await page.waitForFunction(() => window.__game?.ready && window.__game.match, null, { timeout: 40000 });
await page.waitForFunction(() => window.__game.view.markers.hqParts && window.__game.mechView.models.mechlab.ready && window.__game.view.buildingView.wallGeos, null, { timeout: 30000 });
const look = (x, z, dist = 60, yaw = 0.6, pitch = 0.75) => page.evaluate(([x, z, dist, yaw, pitch]) => {
  const G = window.__game; G.rts.target.set(x, G.heightAt(x, z), z); G.rts.distance = dist; G.rts.yaw = yaw; G.rts.pitch = pitch; G.rts.update(0); G.render();
}, [x, z, dist, yaw, pitch]);

// ---- the HQ ----
const hq = await page.evaluate(() => { const G = window.__game, h = G.match.teams[0].hq; G.pause(); return { x: h.x, z: h.z, yaw: h.yaw, parts: G.view.markers.items.find(i => i.kind === 'playerHQ').obj.children.length }; });
check(hq.parts >= 8, `the HQ is drawn from David's model, with pipes and roof units (${hq.parts} parts)`);
await look(hq.x, hq.z - 8, 75);
await page.screenshot({ path: join(out, 'hq-model.png') });

// ---- the build buttons are locked until there is a Mech Lab / Barracks; a Builder is there at the start ----
const st = await page.evaluate(() => {
  const G = window.__game; G.render();
  G.hud.update(1);
  const locked = k => document.querySelector(`.card[data-type="${k}"]`).classList.contains('nobuilding');
  return { scout: locked('scout'), infantry: locked('infantry'), builder: locked('builder'), builders: G.units.list.filter(u => u.team === 0 && u.type === 'builder').length };
});
check(st.scout && st.infantry && !st.builder, 'mech and Infantry buttons are locked at first; Builder is not');
check(st.builders === 1, 'each side starts with a Builder');
await tapCard(page, 'scout');
check(/Mech Lab/.test(await page.textContent('#banner')), `tapping a locked mech says why ("${await page.textContent('#banner')}")`);

// ---- the Builder panel: Mech Lab ----
const b = await page.evaluate(() => { const G = window.__game, u = G.units.list.find(u => u.team === 0 && u.type === 'builder'); G.selected.clear(); G.selected.add(u); G.commander.onSelect?.(); G.render(); return { x: u.x, z: u.z }; });
await page.waitForTimeout(300);
check(await page.isVisible('[data-build="mechlab"]') && await page.isVisible('[data-build="barracks"]'), 'the Builder panel has Mech Lab and Barracks');
await page.tap('[data-build="mechlab"]');
// Tap a spot beside the HQ (to its side, 15 away).
const spot = await page.evaluate(() => {
  const G = window.__game, h = G.match.teams[0].hq;
  for (const d of [14, 17, 11]) for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, x = h.x + Math.sin(a) * d, z = h.z + Math.cos(a) * d;
    if (G.construction.plan('mechlab', x, z, null, null, 0, 0)[0].ok) {
      G.rts.target.set(x, G.heightAt(x, z), z); G.rts.distance = 80; G.rts.update(0); G.render();
      const p = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera);
      return { x, z, sx: (p.x + 1) / 2 * innerWidth, sy: (1 - p.y) / 2 * innerHeight };
    }
  }
  return null;
});
check(!!spot, 'there is room for a Mech Lab beside the HQ');
await page.evaluate(([sx, sy]) => { const G = window.__game; G.commander.tap(sx, sy); G.render(); }, [spot.sx, spot.sy]);
await page.screenshot({ path: join(out, 'mechlab-place.png') });
await page.evaluate(([sx, sy]) => { const G = window.__game; G.commander.boxEnd(sx, sy); G.commander.confirmPending(); }, [spot.sx, spot.sy]);
const job = await page.evaluate(() => { const G = window.__game, j = G.construction.jobs.find(j => j.kind === 'mechlab' && j.team === 0); return j ? { x: j.x, z: j.z, credits: G.match.teams[0].credits } : null; });
check(!!job && Math.hypot(job.x - spot.x, job.z - spot.z) < 1, `tapping beside the HQ orders a Mech Lab there`);
await page.evaluate(() => { const G = window.__game; for (let k = 0; k < 60 && !G.construction.jobs.every(j => j.kind !== 'mechlab' || j.team !== 0); k++) G.step(1); G.render(); });
const lab = await page.evaluate(() => { const G = window.__game, h = G.units.structures.find(h => h.type === 'mechlab' && h.team === 0); return h ? { x: h.x, z: h.z, built: h.built } : null; });
check(lab && lab.built >= 1, 'the Builder puts it up');
// Mechs now; one comes out of the Lab.
const made = await page.evaluate(() => {
  const G = window.__game, m = G.match; m.teams[0].credits = 2000;
  G.hud.update(1);
  const unlocked = !document.querySelector('.card[data-type="scout"]').classList.contains('nobuilding');
  const n0 = G.units.list.filter(u => u.type === 'medium' && u.team === 0).length;
  const r = m.enqueue(0, 'medium');
  G.step(G.config.UNIT_TYPES.medium.build + 1);
  return { unlocked, r, made: G.units.list.filter(u => u.type === 'medium' && u.team === 0).length - n0 };
});
check(made.unlocked && made.r === true && made.made === 1, 'the mech buttons unlock, and a Medium Mech comes out of the Mech Lab');
// Barracks too.
await page.evaluate(() => {
  const G = window.__game, h = G.match.teams[0].hq, u = G.units.list.find(u => u.team === 0 && u.type === 'builder');
  for (const d of [13, 17, 11, 19]) for (let k = 0; k < 16; k++) {
    const x = h.x + Math.sin(k / 16 * Math.PI * 2) * d, z = h.z + Math.cos(k / 16 * Math.PI * 2) * d, p = G.construction.plan('barracks', x, z, null, null, 0, 0);
    if (p[0].ok) { G.construction.order([u], p); return; }
  }
});
await page.evaluate(() => { const G = window.__game; for (let k = 0; k < 60 && G.construction.jobs.some(j => j.kind === 'barracks' && j.team === 0); k++) G.step(1); });
const bar = await page.evaluate(() => { const G = window.__game, h = G.units.structures.find(h => h.type === 'barracks' && h.team === 0); return h ? { x: h.x, z: h.z, built: h.built, inf: G.match.enqueue(0, 'infantry') } : null; });
check(bar && bar.built >= 1 && bar.inf === true, 'Barracks go up and train Infantry');
await page.evaluate(() => window.__game.step(7));
const mid = { x: (hq.x + lab.x + bar.x) / 3, z: (hq.z + lab.z + bar.z) / 3 };
await look(mid.x, mid.z, 95, 0.4, 0.8);
await page.screenshot({ path: join(out, 'base-buildings.png') });
await look(lab.x, lab.z, 32, 0.9, 0.5);
await page.screenshot({ path: join(out, 'mechlab-model.png') });
await look(bar.x, bar.z, 26, -0.5, 0.5);
await page.screenshot({ path: join(out, 'barracks-model.png') });

// ---- walls: three damage stages ----
const wall = await page.evaluate(() => {
  const G = window.__game, B = G.buildings, x = hqx => 0;
  const b = B._add({ type: 'wall', x: 40, z: 60, rot: 0 }), segs = B.piecesOf(b);
  G.view.buildingView.setBuildings(B);
  // Segments 1..5: intact, damaged, nearly destroyed, intact, damaged.
  const f = [1, 0.5, 0.2, 1, 0.5];
  segs.forEach((p, k) => { const q = B.pieces[b.first + k]; q.hp = q.maxHp * f[k]; B.changed.add(b.first + k); });
  G.view.buildingView.update(0);
  void x;
  return { n: segs.length };
});
check(wall.n === 5, 'a wall is five segments');
await look(40, 60, 18, 0.25, 0.35);
await page.screenshot({ path: join(out, 'wall-stages.png') });
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
