// Settling into foxholes and sandbags on the ground (v131), in the browser (sandbox):
// - an Infantry squad that stops next to a foxhole (not ordered into it) slides into its middle, crouches, its
//   soldiers bunch up inside the hole, and a green marker marks it; moving off clears it;
// - a squad doesn't settle into a foxhole another unit holds;
// - after craters beside a trench and a foxhole, every sandbag sits on the ground under it (none buried).
// Screenshots. No errors. Run: node tests/foxhole-settle.mjs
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
await page.evaluate(() => window.__game.pause());
const g = (fn, a) => page.evaluate(fn, a);

// Two foxholes and a trench on open ground.
const s = await g(() => {
  const G = window.__game, C = G.construction, s = { x: 40, z: 60 };
  for (const u of G.units.list) if (Math.hypot(u.x - s.x, u.z - s.z) < 70) u.alive = false;
  const b = G.units.spawn('builder', 0, s.x, s.z + 12);
  for (const p of [C.plan('foxhole', s.x - 5, s.z, null, null, 0, 0), C.plan('foxhole', s.x + 5, s.z, null, null, 0, 0), C.plan('trench', s.x - 8, s.z - 7, s.x + 8, s.z - 7, 0)]) C.order([b], p);
  for (let k = 0; k < 400 && C.jobs.some(j => !j.done); k++) G.step(0.5);
  b.alive = false;
  return { ...s, bags: C.bags.length };
});
check(s.bags > 30, `foxholes and a trench dug, ${s.bags} sandbags`);

// A squad walks to a spot just off the first foxhole (an order without snapping: it stops at the edge).
const r = await g(({ x, z }) => {
  const G = window.__game, u = G.units.spawn('infantry', 0, x - 5, z + 20);
  const marks0 = G.effects.marks.length;
  G.units.order([u], 'move', x - 5 + 1.6, z + 1.2);
  let marked = false;
  for (let k = 0; k < 200; k++) { G.step(0.1); if (G.effects.marks.length > marks0) marked = true; }
  return { id: u.id, d: Math.hypot(u.x - (x - 5), u.z - z), inFox: !!u.inFox, crouch: u.crouch, marked };
}, s);
check(r.inFox && r.d < 0.35, `a squad stopping beside a foxhole settles into its middle (${r.d.toFixed(2)} from it)`);
check(r.crouch > 0.8, `and crouches there (${r.crouch.toFixed(2)})`);
check(r.marked, 'a green marker shows it went in');

// Its soldiers are all in the hole.
const sol = await g(async ({ x, z, id }) => {
  const G = window.__game, { soldierPos } = await import(new URL('src/units/infantry.js', location.href).href);
  const u = G.units.list.find(o => o.id === id);
  const far = [...Array(u.soldiers)].map((_, k) => soldierPos(u, k, G.units.time)).map(p => Math.hypot(p.x - (x - 5), p.z - z));
  return { n: far.length, max: Math.max(...far) };
}, { ...s, id: r.id });
check(sol.n >= 5 && sol.max < 1.1, `all ${sol.n} soldiers stand inside the hole (furthest ${sol.max.toFixed(2)} from the middle; the hole's radius is 1.4)`);

await g(({ x, z }) => { const G = window.__game; G.rts.target.set(x - 5, G.heightAt(x - 5, z), z); G.rts.distance = 14; G.rts.pitch = 0.75; G.rts.update(0); G.render(); }, s);
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'foxhole-settle.png') });

// A second squad stopping beside the held foxhole stays put; one beside the free one settles.
const r2 = await g(({ x, z }) => {
  const G = window.__game;
  const a = G.units.spawn('infantry', 0, x - 5, z - 12), b = G.units.spawn('infantry', 0, x + 5, z + 20);
  G.units.order([a], 'move', x - 5 - 1.8, z - 1.5);
  G.units.order([b], 'move', x + 5 + 1.5, z - 1.4);
  for (let k = 0; k < 200; k++) G.step(0.1);
  return { a: !!a.inFox, b: !!b.inFox, bd: Math.hypot(b.x - (x + 5), b.z - z) };
}, s);
check(!r2.a, 'a squad beside a foxhole another squad holds stays where it stopped');
check(r2.b && r2.bd < 0.35, 'one beside the free foxhole settles into it');

// Moving off clears it.
const r3 = await g(({ x, z, id }) => {
  const G = window.__game, u = G.units.list.find(o => o.id === id);
  G.units.order([u], 'move', x - 5, z + 15);
  for (let k = 0; k < 10; k++) G.step(0.1);
  return { inFox: !!u.inFox, d: Math.hypot(u.x - (x - 5), u.z - z) };
}, { ...s, id: r.id });
check(!r3.inFox && r3.d > 0.5, 'ordered away, it climbs out');

// Craters just beyond the reach that knocks bags down, beside the second foxhole: their rims raise the ground
// under its ring of bags. Every bag still sits on the ground under it (none buried).
const b = await g(({ x, z }) => {
  const G = window.__game, C = G.construction, before = C.bags.length;
  for (let k = 0; k < 3; k++) G.damage.explode(x + 5 + 6.0, z + 0.3, 'shell');
  G.render();
  const v = G.sandbagView, M = new G.THREE.Matrix4(), P = new G.THREE.Vector3();
  let worst = 0, buried = 0, n = 0;
  C.bags.forEach((bag, i) => {
    v.mesh.getMatrixAt(i, M); P.setFromMatrixPosition(M);
    const ground = G.heightAt(bag.x, bag.z), bottom = P.y - bag.k * 0.2 * 0.92;
    if (bottom < ground - 0.05) buried++;
    worst = Math.max(worst, ground - bottom); n++;
  });
  return { before, after: n, buried, worst };
}, s);
check(b.after === b.before, `no bags knocked down by blasts out of reach (${b.after} of ${b.before})`);
check(b.buried === 0 && b.worst < 0.05, `every bag sits on the ground after the craters (${b.buried} buried, worst gap ${b.worst.toFixed(2)})`);

await g(({ x, z }) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z), z - 3); G.rts.distance = 26; G.rts.pitch = 0.8; G.rts.update(0); G.render(); }, s);
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'foxhole-bags.png') });

check(w.errors.length === 0, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close();
server.close();
done();
