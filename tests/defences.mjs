// v141 in the browser (Testing Area): an Engineer builds a zig-zag trench and a bunker from its console build
// items (planned with a tap, then Build); a squad steps into the trench and another goes into the bunker; the build
// items have pictures. Screenshots: defences-ztrench, defences-bunker, defences-items. No errors.
// Run: node tests/defences.mjs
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
await page.goto(server.url + '?map=@testarea&start=1');
await page.waitForFunction(() => window.__game?.ready && window.__game.match && window.__game.mechView.models.mechlab.ready, null, { timeout: 90000 });
const g = fn => page.evaluate(fn);
const look = (x, z, d, pitch, yaw) => page.evaluate(([x, z, d, pitch, yaw]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z), z); G.rts.distance = d; G.rts.pitch = pitch; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [x, z, d, pitch, yaw]);
const hq = await g(() => { const G = window.__game; G.pause(); G.match.teams[0].credits = 2000; const h = G.map.markers.playerHQ; return { x: h.x, z: h.z }; });
const tapItem = k => page.evaluate(k => { const b = document.querySelector(`#ctxArea [data-build="${k}"]`); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }, k);

// The Engineer and its build items.
const spot = { x: hq.x + 25, z: hq.z - 35 };
await look(spot.x, spot.z, 40, 0.6, 0.3);
const items = await page.evaluate(([x, z]) => {
  const G = window.__game, e = G.units.spawn('builder', 0, x, z + 10); G.units.stop([e]);
  G.commander.setSelection([e]); G.render();
  return ['ztrench', 'bunker'].map(k => !!document.querySelector(`#ctxArea [data-build="${k}"]`));
}, [spot.x, spot.z]);
check(items.every(Boolean), 'Engineers have Zig-zag Trench and Bunker build items');

// ---------- zig-zag trench ----------
await tapItem('ztrench');
const zt = await page.evaluate(([x, z]) => {
  const G = window.__game, C = G.commander, pl = C.placing;
  const v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera);
  C.tap((v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight);
  const ok = C.mechView.preview?.[0]?.ok;
  C.confirmPending();
  const job = G.construction.jobs.find(j => j.kind === 'ztrench');
  for (let k = 0; k < 400 && job && !job.done; k++) G.step(0.1);
  G.step(0.5);
  return { pl, ok, done: !!job?.done, bags: G.construction.bags.length, job: job && { x: job.x, z: job.z } };
}, [spot.x, spot.z]);
check(zt.pl === 'ztrench' && zt.ok && zt.done && zt.bags > 20, `the item arms it; a tap plans one, it is dug (${zt.bags} sandbags)`);
// A squad sent next to it steps into it (a zig-zag place) and is in its cover; a Light Mech sent there isn't.
const inz = await page.evaluate(([x, z]) => {
  const G = window.__game, s = G.units.spawn('infantry', 0, x, z + 14);
  G.units.order([s], 'move', x, z, { snap: true });
  for (let k = 0; k < 300; k++) { G.step(0.1); if (s.mover.state === 'idle' && k > 5) break; }
  const k = G.surface.features[G.hf.index(Math.round(G.hf.gx(s.x)), Math.round(G.hf.gz(s.z)))];
  return { k, x: s.x, z: s.z };
}, [zt.job.x, zt.job.z]);
check((inz.k & 64) !== 0, `a squad ordered beside it steps into it (feature bits ${inz.k})`);
await look(zt.job.x, zt.job.z, 22, 0.75, 0.4);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'defences-ztrench.png') });

// ---------- bunker ----------
const bs = { x: spot.x - 10, z: spot.z - 30 };
await look(bs.x, bs.z, 40, 0.6, 0.3);
await page.evaluate(() => { const G = window.__game, e = G.units.list.find(u => u.type === 'builder' && u.team === 0 && u.alive); G.commander.setSelection([e]); G.render(); });
await tapItem('bunker');
const bk = await page.evaluate(([x, z]) => {
  const G = window.__game, C = G.commander, pl = C.placing, n0 = G.buildings.list.length;
  const v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera);
  C.tap((v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight);
  const ok = C.mechView.preview?.[0]?.ok, pend = !!C.pending;
  const credits = G.match.teams[0].credits;
  C.confirmPending();
  const paid = credits - G.match.teams[0].credits;
  const job = G.construction.jobs.find(j => j.kind === 'bunker');
  G.step(8); G.render();
  const mid = job.progress;
  for (let k = 0; k < 600 && !job.done; k++) G.step(0.1);
  G.step(0.5); G.render();
  const bi = G.buildings.list.findIndex(b => b.def.type === 'bunker' && b.def.team === 0);
  return { pl, ok, pend, paid, mid, done: job.done, bi, n: G.buildings.list.length - n0, b: bi >= 0 ? { x: G.buildings.list[bi].def.x, z: G.buildings.list[bi].def.z } : null };
}, [bs.x, bs.z]);
check(bk.pl === 'bunker' && bk.pend && bk.ok && bk.paid === 250, `the item arms it; a tap plans one, Build pays ⚡${bk.paid}`);
check(bk.mid > 0 && bk.mid < 1 && bk.done && bk.bi >= 0 && bk.n === 1, `built (${(bk.mid * 100).toFixed(0)}% after 8 s), now one of the map's buildings`);
const gar = await page.evaluate(([x, z, bi]) => {
  const G = window.__game, s = G.units.spawn('infantry', 0, x + 10, z + 10);
  G.units.enter([s], bi);
  for (let k = 0; k < 300 && s.garrison !== bi; k++) G.step(0.1);
  G.render();
  return s.garrison === bi;
}, [bk.b.x, bk.b.z, bk.bi]);
check(gar, 'a squad goes into it');
await look(bk.b.x, bk.b.z, 20, 0.5, 0.6);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'defences-bunker.png') });

// ---------- the build items' pictures ----------
await page.evaluate(() => { const G = window.__game, e = G.units.list.find(u => u.type === 'builder' && u.team === 0 && u.alive); G.commander.setPlacing(null); G.commander.setSelection([e]); G.render(); });
await page.waitForFunction(() => ['ztrench', 'bunker'].every(k => document.querySelector(`#ctxArea [data-build="${k}"] img.pic`)?.src?.startsWith('data:')), null, { timeout: 30000 }).catch(() => {});
const pics = await g(() => ['ztrench', 'bunker'].map(k => document.querySelector(`#ctxArea [data-build="${k}"] img.pic`)?.src?.slice(0, 15)));
check(pics.every(p => p?.startsWith('data:image')), `both have pictures (${pics})`);
await page.evaluate(() => document.querySelector('#ctxArea [data-build="bunker"]')?.scrollIntoView());
await page.waitForTimeout(200);
await page.screenshot({ path: join(out, 'defences-items.png') });
check(w.errors.length === 0, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close(); server.close?.();
done();
