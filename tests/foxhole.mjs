// Foxholes, trench sandbags and the black outside (v73), in the browser (sandbox). An Engineer is ordered to dig a
// foxhole with the Foxhole button and a tap, and a trench; both get sandbags (a ring round the foxhole, a row
// two high along the trench's front edge), drawn by the sandbag view and kept in the saved game. Infantry in the
// foxhole have heavy cover. Beyond the map edge is black. Screenshots. No errors.
// Run: node tests/foxhole.mjs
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
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
await page.evaluate(() => { const G = window.__game, c = G.config.CAMERA; c.tapMaxTime = 1e5; c.strokeHoldMs = 1e5; G.pause(); });
const g = fn => page.evaluate(fn);
const tap = async (x, y) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(150); };

// An Engineer on open ground; the camera over it.
const site = await g(() => {
  const G = window.__game, s = { x: 40, z: 60 };
  for (const u of G.units.list) if (Math.hypot(u.x - s.x, u.z - s.z) < 40) u.alive = false;
  const b = G.units.spawn('builder', 0, s.x - 6, s.z + 6);
  G.commander.setSelection([b]);
  G.rts.target.set(s.x, G.heightAt(s.x, s.z), s.z); G.rts.distance = 40; G.rts.yaw = 0.5; G.rts.pitch = 0.8; G.rts.update(0); G.render();
  return s;
});
await page.waitForTimeout(300);
check(await page.isVisible('[data-build="foxhole"]'), 'the Engineer panel has a Foxhole button');
await page.tap('[data-build="foxhole"]');
check(await g(() => window.__game.commander.placing) === 'foxhole', 'Foxhole: placing mode');
const p = await page.evaluate(([x, z]) => { const G = window.__game, v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }, [site.x, site.z]);
await tap(p.x, p.y);
const job = await g(() => { const j = window.__game.construction.jobs.find(j => j.kind === 'foxhole'); return j && { x: j.x, z: j.z }; });
check(!!job && Math.hypot(job.x - site.x, job.z - site.z) < 1.5, `a tap orders a foxhole there (${job ? job.x.toFixed(1) + ', ' + job.z.toFixed(1) : 'none'})`);
// And a trench across in front of it (enemy to the north, -z).
await g(() => { const G = window.__game, C = G.construction, b = G.units.list.find(u => u.type === 'builder' && u.alive);
  C.order([b], C.plan('trench', 28, 51, 48, 51)); });
const r = await g(() => { const G = window.__game; for (let k = 0; k < 120 && G.construction.jobs.some(j => !j.done); k++) G.step(1); return { left: G.construction.jobs.filter(j => !j.done).length, bags: G.construction.bags.length, drawn: (G.render(), G.sandbagView.count) }; });
check(r.left === 0, 'the Engineer digs the foxhole and the trench');
check(r.bags > 80 && r.drawn === r.bags, `sandbags laid and drawn (${r.bags} laid, ${r.drawn} drawn)`);
// Infantry in the foxhole: heavy cover.
const cov = await g(() => { const G = window.__game, u = G.units.spawn('infantry', 0, 40, 60); G.units.stop([u]); G.step(1.5);
  return { level: u.coverLevel, x: u.x, z: u.z }; });
check(cov.level === 2, `Infantry in the foxhole (at ${cov.x.toFixed(1)}, ${cov.z.toFixed(1)}) show good cover (level ${cov.level})`);
await g(() => { const G = window.__game; G.rts.target.set(40, G.heightAt(40, 56), 56); G.rts.distance = 26; G.rts.yaw = 0.4; G.rts.pitch = 0.7; G.rts.update(0); G.render(); });
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, 'foxhole-sandbags.png') });
// Saved with the game.
const saved = await g(async () => (await window.__game.captureSave()).sandbags.length);
check(saved === r.bags, `the sandbags are in the saved game (${saved})`);
// A shell among them knocks some down.
const after = await g(() => { const G = window.__game; G.fireAt(40, 60 - 1.6, 'shell'); G.render(); return { bags: G.construction.bags.length, drawn: G.sandbagView.count }; });
check(after.bags < r.bags && after.drawn === after.bags, `a shell knocks sandbags down (${r.bags} -> ${after.bags})`);

// The black outside: look over the map's corner.
await g(() => { const G = window.__game, h = G.map.hf.size / 2; G.rts.target.set(h - 20, 0, h - 20); G.rts.distance = 120; G.rts.yaw = 0.7; G.rts.pitch = 0.9; G.rts.update(0); G.render(); });
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'outside-black.png') });
const px = await page.evaluate(() => {
  // (a point a little past the edge that is on screen)
  const G = window.__game, h = G.map.hf.size / 2;
  for (const d of [12, 8, 5, 3]) for (const [a, b] of [[h + d, h - 40], [h - 40, h + d], [h + d, h + d], [h + d, h - 80]]) {
    const v = new G.THREE.Vector3(a, 0, b).project(G.camera), x = Math.round((v.x + 1) / 2 * innerWidth), y = Math.round((1 - v.y) / 2 * innerHeight);
    if (x > 10 && y > 120 && x < innerWidth - 10 && y < innerHeight - 10 && v.z < 1) return { x, y };
  }
  return { x: 10, y: 10 };
});
const shot = await page.screenshot({ clip: { x: px.x - 2, y: px.y - 2, width: 4, height: 4 } });
const rgb = await page.evaluate(async b64 => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); return [...x.getImageData(1, 1, 1, 1).data].slice(0, 3);
}, shot.toString('base64'));
check(rgb[0] + rgb[1] + rgb[2] < 30, `beyond the map edge is black (rgb ${rgb.join(', ')})`);

check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
