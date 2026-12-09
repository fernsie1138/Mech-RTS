// Snapping into foxholes and trenches (v85) in the browser (sandbox): a move order on or next to a dug foxhole or
// trench puts the units into it. Infantry take the foxholes (one squad each), the rest spread along the trench; places
// already held are skipped; an order away from them is a normal move. Also a real tap. Screenshot. No errors.
// Run: node tests/snap.mjs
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

// Dig two foxholes and a trench beside them on open ground (an Engineer, stepped until done).
const s = await g(() => {
  const G = window.__game, C = G.construction, s = { x: 40, z: 60 };
  for (const u of G.units.list) if (Math.hypot(u.x - s.x, u.z - s.z) < 70) u.alive = false;
  const b = G.units.spawn('builder', 0, s.x, s.z + 12);
  const plans = [C.plan('foxhole', s.x - 4, s.z, null, null, 0, 0), C.plan('foxhole', s.x + 4, s.z, null, null, 0, 0), C.plan('trench', s.x - 8, s.z - 7, s.x + 8, s.z - 7, 0)];
  const r = plans.map(p => C.order([b], p));
  for (let k = 0; k < 400 && C.jobs.some(j => !j.done); k++) G.step(0.5);
  b.alive = false;
  return { ...s, ordered: r.reduce((a, q) => a + q.jobs.length, 0), left: C.jobs.length };
});
check(s.ordered >= 3 && s.left === 0, `two foxholes and a trench dug (${s.ordered} jobs)`);

// A squad of each kind, away from the holes: two Infantry, a Light and a Medium Mech.
const r = await g(({ x, z }) => {
  const G = window.__game, F = { TRENCH: 16, FOXHOLE: 32 }, hf = G.hf;
  const at = (x, z) => G.surface.features[hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z)))];
  const us = [['infantry', -6], ['infantry', -2], ['scout', 2], ['medium', 6]].map(([t, dx]) => G.units.spawn(t, 0, x + dx, z + 25));
  G.units.order(us, 'move', x - 4, z + 0.5, { snap: true });       // (a little off the first foxhole's middle)
  const goals = us.map(u => ({ t: u.type, x: u.mover.goal.x, z: u.mover.goal.z }));
  for (let k = 0; k < 120; k++) G.step(0.5);
  const at2 = us.map(u => ({ t: u.type, x: u.x, z: u.z, f: at(u.x, u.z), moving: !!u.mover.goal }));
  const fox = at2.filter(u => u.t === 'infantry'), mech = at2.filter(u => u.t !== 'infantry');
  return { goals, at: at2, foxIn: fox.every(u => u.f & F.FOXHOLE), twoHoles: Math.hypot(fox[0].x - fox[1].x, fox[0].z - fox[1].z) > 5,
    mechIn: mech.every(u => u.f & F.TRENCH), apart: Math.hypot(mech[0].x - mech[1].x, mech[0].z - mech[1].z), still: at2.every(u => !u.moving), ids: us.map(u => u.id) };
}, s);
check(r.foxIn && r.twoHoles, `ordered to a foxhole: the two Infantry squads go one into each foxhole (${r.at.filter(u => u.t === 'infantry').map(u => `${u.x.toFixed(1)},${u.z.toFixed(1)}`).join(' / ')})`);
check(r.mechIn && r.apart > 2, `the mechs take places in the trench beside them, ${r.apart.toFixed(1)} apart`);
check(r.still, 'and stay there');
await g(({ x, z }) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z), z - 3); G.rts.distance = 38; G.rts.pitch = 0.9; G.rts.update(0); G.render(); }, s);
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'snap.png') });

// Another squad ordered to the foxholes: both are held, so it goes into the trench.
const r2 = await g(({ x, z }) => {
  const G = window.__game, hf = G.hf, u = G.units.spawn('infantry', 0, x, z + 25);
  G.units.order([u], 'move', x + 4, z, { snap: true });
  for (let k = 0; k < 120; k++) G.step(0.5);
  const f = G.surface.features[hf.index(Math.round(hf.gx(u.x)), Math.round(hf.gz(u.z)))];
  const others = G.units.list.filter(o => o !== u && o.alive && o.team === 0).map(o => Math.hypot(o.x - u.x, o.z - u.z));
  return { f, near: Math.min(...others) };
}, s);
check((r2.f & 16) && !(r2.f & 32) && r2.near > 1.5, `a third squad finds both foxholes held: into the trench instead (${r2.near.toFixed(1)} from the nearest unit)`);

// An order away from them: a normal move (no snapping).
const r3 = await g(({ x, z }) => {
  const G = window.__game, u = G.units.spawn('scout', 0, x, z + 25);
  G.units.order([u], 'move', x + 20, z + 25, { snap: true });
  return Math.hypot(u.mover.goal.x - (x + 20), u.mover.goal.z - (z + 25));
}, s);
check(r3 < 1.5, 'an order away from foxholes and trenches is an ordinary move');

// A real tap on the trench with a mech selected.
const r4 = await g(({ x, z }) => {
  const G = window.__game;
  for (const o of G.units.list) if (o.team === 0 && Math.hypot(o.x - x, o.z - z) < 20) o.alive = false;   // (so the tap can't land on one)
  const u = G.units.spawn('scout', 0, x + 14, z + 20);
  G.commander.setSelection([u]); G.render();
  const v = new G.THREE.Vector3(x + 7, G.heightAt(x + 7, z - 7), z - 7).project(G.camera);
  return { id: u.id, sx: (v.x + 1) / 2 * innerWidth, sy: (1 - v.y) / 2 * innerHeight };
}, s);
await page.touchscreen.tap(r4.sx, r4.sy); await page.waitForTimeout(200);
const r5 = await g(id => {
  const G = window.__game, hf = G.hf, u = G.units.list.find(u => u.id === id), gl = u.mover.goal;
  return { f: gl ? G.surface.features[hf.index(Math.round(hf.gx(gl.x)), Math.round(hf.gz(gl.z)))] : 0, gl, sel: G.selected.size, order: u.order };
}, r4.id);
check(r5.f & 16, 'a tap on the trench with a mech selected sends it into the trench');

check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
server.close();
done();
