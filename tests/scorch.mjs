// Scorch marks (v92, assets/scorch.png from David's artwork): stamped into the ground picture under every crater
// picture (a little wider) and, smaller, where a burning weapon (the Flamethrower) hits without
// cratering; none from rifles or MGs. Logged for saved games, the scorch before its crater, and replayed in that
// order. Among trees, standing or already felled (v93), the forest scorch marks (charred branches) instead.
// About half the blasts (v94) leave the scorch mark alone, no crater picture.
// Pictures: tests/out/scorch.png, scorch-forest.png. No console errors.
// Run: node tests/scorch.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ ...devices['iPad Pro 11 landscape'] })).newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready && window.__game.decals.scorchSheet && window.__game.decals.forestSheet && window.__game.decals.sprites, null, { timeout: 30000 });

const r = await page.evaluate(() => {
  const G = window.__game, D = G.decals, X = G.damage;
  G.pause();
  G.config.DECALS.craterChance = 1;                    // (every crater picture, for the counts below)
  const n0 = D.log.length, s0 = D.scorchCount, c0 = D.count;
  X.explode(-20, 30, 'shell'); X.explode(-8, 34, 'mortar'); X.explode(4, 30, 'cannon'); X.explode(14, 34, 'missile');
  const afterBlasts = { s: D.scorchCount - s0, c: D.count - c0 };
  X.explode(24, 30, 'flame');
  const afterBurn = D.scorchCount - s0;
  X.explode(36, 30, 'rifle'); X.explode(40, 30, 'mg');
  const afterSmall = D.scorchCount - s0;
  const log = D.log.slice(n0).map(e => e[0]).join('');
  // A pixel just outside the crater picture but inside its scorch mark is painted.
  const N = D.N, M = G.config.MAP_SIZE ?? 256, ppu = D.ppu;
  const at = (x, z) => D.ctx.getImageData(Math.floor((x / M + 0.5) * N), Math.floor((z / M + 0.5) * N), 1, 1).data[3];
  G.render();
  return { afterBlasts, afterBurn, afterSmall, log, centre: at(-20, 30), far: at(-20, 70) };
});
check(r.afterBlasts.s === 4 && r.afterBlasts.c === 4, `every crater gets a scorch mark under it (${r.afterBlasts.s} scorch, ${r.afterBlasts.c} craters)`);
check(r.afterBurn === 5, `a Flamethrower hit leaves a scorch mark (${r.afterBurn - 4})`);
check(r.afterSmall === 5, 'rifles and machine guns leave none');
check(/^(sc){4}s$/.test(r.log), `logged in order, each scorch before its crater (${r.log})`);
check(r.centre > 200 && r.far === 0, `painted into the ground where it hit (opacity ${r.centre}; far away ${r.far})`);

// v94: about half the blasts leave a scorch mark alone, no crater picture (the ground is still dug).
const h = await page.evaluate(() => {
  const G = window.__game, D = G.decals, X = G.damage;
  G.config.DECALS.craterChance = 0.5;
  const s0 = D.scorchCount + D.forestCount, c0 = D.count, h0 = G.heightAt(60, -60);
  for (let k = 0; k < 200; k++) X.explode(40 + (k % 20) * 2, -80 + Math.floor(k / 20) * 4, 'cannon');
  return { s: D.scorchCount + D.forestCount - s0, c: D.count - c0 };
});
await page.evaluate(() => { const G = window.__game; G.rts.target.set(58, G.heightAt(58, -62), -62); G.rts.distance = 55; G.rts.pitch = 1.25; G.rts.yaw = 0; G.rts.update(0); G.step(20); G.render(); });
await page.screenshot({ path: join(out, 'scorch-mix.png') });
check(h.s === 200 && h.c > 70 && h.c < 130, `half the blasts get a crater picture over their scorch mark (${h.c} of ${h.s})`);

// A saved game replays them in the same order.
const rp = await page.evaluate(() => {
  const D = window.__game.decals, log = D.log.map(e => [...e]);
  D.clear(); D.replay(log);
  return { same: JSON.stringify(D.log) === JSON.stringify(log), s: D.scorchCount };
});
check(rp.same && rp.s >= 5, `replayed from a saved game's log, same order (${rp.s} scorch marks)`);

// ---- among trees ----
const f = await page.evaluate(() => {
  const G = window.__game, D = G.decals, X = G.damage, F = G.world.forest;
  G.config.DECALS.craterChance = 1;
  // A spot in the middle of a wood (most trees within 6), away from the map's edge.
  let best = null;
  for (let k = 0; k < F.trees.length; k += 7) { const t = F.trees[k]; if (Math.abs(t.x) > 100 || Math.abs(t.z) > 100) continue; const n = F.near(t.x, t.z, 6).length; if (!best || n > best.n) best = { x: t.x, z: t.z, n }; }
  const f0 = D.forestCount, s0 = D.scorchCount;
  X.explode(best.x, best.z, 'shell');
  const first = { f: D.forestCount - f0, s: D.scorchCount - s0 };
  const standing = F.near(best.x, best.z, 3).filter(i => F.trees[i].state === 0).length;
  X.explode(best.x + 1, best.z, 'shell');                // the same spot again, its trees now down
  const second = { f: D.forestCount - f0, s: D.scorchCount - s0 };
  X.explode(best.x + 2, best.z + 1, 'flame');
  const flame = D.forestCount - f0;
  G.render();
  return { best, first, second, flame, standing, log: D.log.slice(-5).map(e => e[0]).join('') };
});
check(f.first.f === 1 && f.first.s === 0, `a shell among trees leaves a forest scorch mark (${f.best.n} trees near; ${f.first.f} forest, ${f.first.s} plain)`);
check(f.second.f === 2 && f.second.s === 0, `... and again where the trees are already down (${f.standing} still standing within 3)`);
check(f.flame === 3, 'a Flamethrower hit in the wood leaves one too');
check(f.log === 'fcfcf', `each forest scorch is logged before its crater (${f.log})`);
await page.evaluate(([x, z]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z), z); G.rts.distance = 40; G.rts.pitch = 1.2; G.rts.yaw = 0; G.rts.update(0); G.step(30); G.render(); }, [f.best.x, f.best.z]);   // (the blasts and fires died down)
await page.screenshot({ path: join(out, 'scorch-forest.png') });

await page.evaluate(() => { const G = window.__game; G.rts.target.set(10, G.heightAt(10, 32), 32); G.rts.distance = 45; G.rts.pitch = 1.1; G.rts.yaw = 0; G.rts.update(0); G.render(); });
await page.screenshot({ path: join(out, 'scorch.png') });

check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
