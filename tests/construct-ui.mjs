// v124 in the browser (Testing Area): placing a Mech Lab shows a green see-through ghost of it (red where it can't
// go) and no marked-out square; a Mech Lab making a unit shows a blue status bar under its health bar, filling;
// an Engineer digs a Fighting Position (from its console build item) over fresh craters, and fresh dirt is painted
// over them (the 'd' stamps come after the craters in the decal log, and replay). Screenshots: construct-ghost,
// construct-bar, construct-fpos. No errors. Run: node tests/construct-ui.mjs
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

// ---------- the ghost ----------
const hq = await g(() => { const G = window.__game; G.pause(); G.match.teams[0].credits = 2000; const h = G.map.markers.playerHQ; return { x: h.x, z: h.z }; });
const spot = { x: hq.x + 30, z: hq.z - 25 };
await look(spot.x, spot.z, 40, 0.55, 0);
const gh = await page.evaluate(([x, z]) => {
  const G = window.__game, C = G.commander;
  const e = G.units.spawn('builder', 0, x - 12, z + 6); G.units.stop([e]);
  C.setSelection([e]); C.setPlacing('mechlab');
  const v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera);
  C.tap((v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight);
  G.render();
  const gs = G.mechView.ghosts || {}, m = gs.mechlab;
  const parts = G.mechView.parts.count;
  return { pending: !!C.pending, vis: !!m?.visible, at: m ? [m.position.x, m.position.z] : null, ok: m?.children[0]?.material === G.mechView.ghostMat.ok, n: m?.children.length, parts,
    opacity: m?.children[0]?.material.opacity, plan: C.mechView.preview?.[0]?.ok };
}, [spot.x, spot.z]);
check(gh.pending && gh.vis && gh.n > 0 && Math.hypot(gh.at[0] - spot.x, gh.at[1] - spot.z) < 3, `placing a Mech Lab shows a ghost of it where it goes (${gh.n} parts at ${gh.at?.map(v => v.toFixed(1))})`);
check(gh.ok && gh.plan && gh.opacity < 0.8, `green and see-through where it can go (opacity ${gh.opacity})`);
// The square: _sites draws nothing for it, only the ring of markers round the HQ showing how far from it it may go.
const ring = await g(() => Math.round(2 * Math.PI * window.__game.config.BUILD.nearHQ / 4));
check(gh.parts === ring, `no marked-out square (marker parts ${gh.parts}: just the HQ ring's ${ring})`);
await page.waitForTimeout(200);
await page.screenshot({ path: join(out, 'construct-ghost.png') });
// Red on ground it can't go: over the HQ.
const bad = await page.evaluate(([x, z]) => {
  const G = window.__game, C = G.commander, v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera);
  C.tap((v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight); G.render();
  const m = G.mechView.ghosts.mechlab; return { vis: m.visible, bad: m.children[0].material === G.mechView.ghostMat.bad, ok: C.mechView.preview?.[0]?.ok };
}, [hq.x, hq.z]);
check(bad.vis && bad.bad && bad.ok === false, 'red where it can\'t go (on the HQ)');
await g(() => { const G = window.__game; G.commander.setPlacing(null); G.render(); });
check(!(await g(() => window.__game.mechView.ghosts.mechlab.visible)), 'gone once placing ends');

// ---------- the status bar ----------
const bar = await page.evaluate(([x, z]) => {
  const G = window.__game;
  const lab = G.units.addStructure('mechlab', 0, x, z, 1);
  G.match._prod?.(lab);
  G.render();
  const before = G.mechView.barFg.count;
  const r = G.match.enqueue(0, 'scout');
  G.step(1.5); G.render();
  return { r, lab: lab.prodFrac, before, after: G.mechView.barFg.count };
}, [spot.x, spot.z]);
check(bar.lab > 0 && bar.lab < 1, `a Mech Lab making a Light Mech: its progress ${bar.lab?.toFixed(2)} (enqueue ${bar.r})`);
check(bar.after === bar.before + 1, `a status bar shows under its health bar (bars ${bar.before} -> ${bar.after})`);
await look(spot.x, spot.z, 26, 0.5, 0.3);
await page.waitForTimeout(200);
await page.screenshot({ path: join(out, 'construct-bar.png') });
const idle = await g(() => { const G = window.__game; G.step(8); G.render(); const lab = G.units.structures.find(h => h.type === 'mechlab' && h.team === 0); return { f: lab.prodFrac, light: G.units.list.some(u => u.type === 'scout' && u.team === 0) }; });
check(idle.f === null && idle.light, 'gone once the Light Mech is out and the queue is empty');

// ---------- a Fighting Position over fresh craters ----------
const fp = { x: hq.x - 30, z: hq.z - 30 };
const dug = await page.evaluate(([x, z]) => {
  const G = window.__game, C = G.commander;
  for (const [dx, dz] of [[0, 0], [3, -2], [-3, 3], [2, 4]]) G.damage.explode(x + dx, z + dz, 'shell');
  G.step(0.2); G.render();
  const craters = G.decals.log.filter(s => s[0] === 'c').length;
  const e = G.units.spawn('builder', 0, x + 4, z + 14); G.units.stop([e]);
  C.setSelection([e]); G.render();
  return { craters, item: !!document.querySelector('#ctxUnits [data-build="fpos"], #ctxArea [data-build="fpos"]') };
}, [fp.x, fp.z]);
check(dug.item, 'Engineers have a Fighting Position build item in the console');
await page.evaluate(() => { const b = document.querySelector('#ctxArea [data-build="fpos"]'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); });
const placed = await page.evaluate(([x, z]) => {
  const G = window.__game, C = G.commander;
  const pl = C.placing;
  const v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera);
  C.tap((v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight);
  const pend = C.pending && C.mechView.preview?.[0];
  C.confirmPending();
  const job = G.construction.jobs.find(j => j.kind === 'fpos');
  for (let k = 0; k < 400 && job && !job.done; k++) G.step(0.1);
  G.step(0.5);
  const log = G.decals.log, lastC = log.map(s => s[0]).lastIndexOf('c'), firstD = log.map(s => s[0]).indexOf('d');
  return { pl, pend: !!pend, ok: pend?.ok, done: !!job?.done, dirt: log.filter(s => s[0] === 'd').length, lastC, firstD, depth: G.heightAt(job.x, job.z), bags: G.construction.bags.length };
}, [fp.x, fp.z]);
check(placed.pl === 'fpos' && placed.pend && placed.ok, `the item arms it; a tap plans one (${placed.ok ? 'buildable' : 'refused'})`);
check(placed.done && placed.depth < -1 && placed.bags > 20, `built: ${(-placed.depth).toFixed(2)} deep, ${placed.bags} sandbags`);
check(placed.dirt >= 4 && placed.firstD > placed.lastC, `fresh dirt painted over the ${dug.craters} craters (${placed.dirt} stamps, after them in the log)`);
const rep = await g(() => { const G = window.__game, log = G.decals.log.slice(); G.decals.clear(); G.decals.replay(log); return G.decals.log.length === log.length && G.decals.dirtCount; });
check(!!rep, `a saved game replays them (${rep} dirt stamps)`);
await look(fp.x, fp.z + 4, 30, 0.6, 0.5);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'construct-fpos.png') });
check(w.errors.length === 0, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close(); server.close?.();
done();
