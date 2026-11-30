// Editor (v38): New -> Random terrain, the biome brushes (painted with a finger drag) and cliffs, then the map in a
// game. Checks: the New dialog offers Flat map and Random terrain; a random map arrives with hills, cliffs, trees and
// markers, and Undo goes back; raising ground with the brush makes grey cliffs live; a drag with Desert / Rocky /
// Industrial paints that ground; in the game the cliffs are impassable. Screenshots. No errors.
// Run: node tests/biomes.mjs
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
await page.goto(server.url + 'editor.html?map=sample');
await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });
await page.evaluate(() => { const c = window.__editor.config.CAMERA; c.tapMaxTime = 1e5; c.strokeHoldMs = 0; });
const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i, radiusX: 1, radiusY: 1, force: 1 })) });
const drag = async (pts) => {
  await touch('touchStart', [pts[0]]);
  for (const p of pts.slice(1)) { await touch('touchMove', [p]); await page.waitForTimeout(40); }
  await touch('touchEnd', []);
  await page.waitForTimeout(250);
};
// Look straight-ish down at (x, z) and give screen points along a line from x - len/2 to x + len/2.
const strokeAt = (x, z, len = 24, dist = 70) => page.evaluate(([x, z, len, dist]) => {
  const E = window.__editor, v = E.view;
  v.rts.target.set(x, v.heightAt(x, z), z); v.rts.distance = dist; v.rts.yaw = 0; v.rts.pitch = 1.0; v.rts.update(0); v.update(0, Infinity); v.render();
  const pts = [];
  for (let k = 0; k <= 12; k++) {
    const px = x - len / 2 + len * k / 12, p = new E.THREE.Vector3(px, v.heightAt(px, z), z).project(v.camera);
    pts.push([(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]);
  }
  return pts;
}, [x, z, len, dist]);

// ---- New -> Random terrain ----
const h0 = await page.evaluate(() => window.__editor.map.hf.h[1000]);
await page.tap('#btnNew');
check(await page.isVisible('#btnNewFlat') && await page.isVisible('#btnNewRandom'), 'New offers "Flat map" and "Random terrain"');
await page.tap('#btnNewRandom');
await page.waitForFunction(() => /Random map/.test(document.getElementById('status').textContent), null, { timeout: 20000 });
const r = await page.evaluate(() => {
  const E = window.__editor, m = E.map, sf = m.surface;
  let maxH = 0; for (const h of m.hf.h) maxH = Math.max(maxH, h);
  return { maxH, cliffs: sf.cliff.reduce((a, b) => a + b, 0), trees: E.view.forest.trees.length, caps: m.markers.capturePoints.length, hq: !!m.markers.playerHQ && !!m.markers.enemyHQ, status: document.getElementById('status').textContent };
});
check(r.maxH > 10 && r.cliffs > 500 && r.trees > 300 && r.caps >= 3 && r.hq, `a random map: highest ${r.maxH.toFixed(1)}, ${r.cliffs} cliff samples, ${r.trees} trees, ${r.caps} capture points and both HQs ("${r.status}")`);
await page.evaluate(() => { const v = window.__editor.view; v.rts.target.set(0, 0, 0); v.rts.distance = 230; v.rts.yaw = 0.3; v.rts.pitch = 0.9; v.rts.update(0); v.update(0, Infinity); v.render(); });
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'random-map.png') });
await page.tap('#btnUndo');
check(await page.evaluate(h0 => window.__editor.map.hf.h[1000] === h0, h0), 'Undo goes back to the map before');
await page.tap('#btnRedo');

// ---- Cliffs follow the brush: flatten a patch, then raise a steep spire on it ----
const spot = await page.evaluate(() => {
  const E = window.__editor, m = E.map;
  // Open ground away from the HQs: the middle of the biggest flat-ish patch near a capture point.
  const c = m.markers.capturePoints[0];
  return { x: c.x, z: c.z, cliffs: m.surface.cliff.reduce((a, b) => a + b, 0) };
});
await page.tap('[data-tool="raise"]');
await page.evaluate(() => { const s = document.getElementById('size'); s.value = 4; s.dispatchEvent(new Event('input')); const t = document.getElementById('strength'); t.value = 1; t.dispatchEvent(new Event('input')); });
const spire = await strokeAt(spot.x, spot.z, 0.01, 60);
await touch('touchStart', [spire[6]]);
for (let k = 0; k < 40; k++) { await touch('touchMove', [[spire[6][0] + (k % 2), spire[6][1]]]); await page.waitForTimeout(50); }
await touch('touchEnd', []);
await page.waitForTimeout(300);
const live = await page.evaluate(([x, z]) => { const m = window.__editor.map; let n = 0; for (let dz = -6; dz <= 6; dz += 0.5) for (let dx = -6; dx <= 6; dx += 0.5) if (m.surface.cliffAt(x + dx, z + dz)) n++; return { n, h: m.hf.heightAt(x, z) }; }, [spot.x, spot.z]);
check(live.n > 5, `raising a steep spire with the brush makes cliffs round it at once (${live.n} samples, peak ${live.h.toFixed(1)} high)`);
await page.screenshot({ path: join(out, 'cliff-brush.png') });

// ---- Biome brushes ----
await page.evaluate(() => { const s = document.getElementById('size'); s.value = 8; s.dispatchEvent(new Event('input')); });
const painted = {};
for (const [tool, dz] of [['desert', -26], ['rocky', 0], ['industrial', 26]]) {
  await page.tap(`[data-tool="${tool}"]`);
  const pts = await strokeAt(spot.x + 30, spot.z + dz, 24, 110);
  await drag(pts);
  painted[tool] = await page.evaluate(([x, z]) => { const m = window.__editor.map; return m.surface.base[m.hf.index(Math.round(m.hf.gx(x)), Math.round(m.hf.gz(z)))]; }, [spot.x + 30, spot.z + dz]);
}
check(painted.desert === 5 && painted.rocky === 6 && painted.industrial === 7, `dragging with Desert, Rocky and Industrial paints them (${JSON.stringify(painted)})`);
await page.evaluate(([x, z]) => { const v = window.__editor.view; v.rts.target.set(x, v.heightAt(x, z), z); v.rts.distance = 95; v.rts.yaw = 0; v.rts.pitch = 0.95; v.rts.update(0); v.update(0, Infinity); v.render(); }, [spot.x + 30, spot.z]);
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'biomes.png') });
check(w.errors.length === 0, `editor: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);

// ---- Test it in the game: cliffs block ----
await Promise.all([page.waitForURL(/map=@test/, { timeout: 30000 }), page.tap('#btnTest')]);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 40000 });
const g = await page.evaluate(() => {
  const G = window.__game, sf = G.map.surface, nav = G.nav;
  nav.flush();
  let cl = 0, blocked = 0;
  for (let j = 0; j < nav.n; j += 2) for (let i = 0; i < nav.n; i += 2) {
    const k = j * nav.n + i;
    if (nav.cliff[k]) { cl++; if (nav.cost[0][k] === Infinity && nav.cost[2][k] === Infinity) blocked++; }
  }
  return { cl, blocked, locked: sf.cliffsLocked, cliffs: sf.cliff.reduce((a, b) => a + b, 0), base: [5, 6, 7].map(t => sf.base.filter(v => v === t).length) };
});
check(g.cliffs > 500 && g.cl > 50 && g.blocked === g.cl && g.locked, `in the game the map's cliffs are there (${g.cliffs} samples), fixed for the match, and impassable (${g.blocked} of ${g.cl} cells checked)`);
check(g.base.every(n => n > 50), `and the biomes came with it (${g.base.join(', ')} samples)`);
// Look at a cliff.
await page.evaluate(() => {
  const G = window.__game, sf = G.map.surface, hf = G.map.hf; let best = 0;
  for (let k = 0; k < sf.cliff.length; k += 97) if (sf.cliff[k] && hf.h[k] > hf.h[best]) best = k;
  const x = hf.wx(best % hf.verts), z = hf.wz(Math.floor(best / hf.verts));
  G.rts.target.set(x, hf.heightAt(x, z) * 0.5, z + 10); G.rts.distance = 75; G.rts.update(0); G.render();
});
await page.waitForTimeout(600);
await page.screenshot({ path: join(out, 'cliffs-game.png') });
check(w.errors.length === 0, `game: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
