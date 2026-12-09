// Scorch marks (v92, assets/scorch.png from David's artwork): stamped into the ground picture under every crater
// picture (a little wider) and, smaller, where a burning weapon (the Flamethrower) hits without
// cratering; none from rifles or MGs. Logged for saved games, the scorch before its crater, and replayed in that
// order. Picture: tests/out/scorch.png. No console errors.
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
await page.waitForFunction(() => window.__game?.ready && window.__game.decals.scorchSheet && window.__game.decals.sprites, null, { timeout: 30000 });

const r = await page.evaluate(() => {
  const G = window.__game, D = G.decals, X = G.damage;
  G.pause();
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

// A saved game replays them in the same order.
const rp = await page.evaluate(() => {
  const D = window.__game.decals, log = D.log.map(e => [...e]);
  D.clear(); D.replay(log);
  return { same: JSON.stringify(D.log) === JSON.stringify(log), s: D.scorchCount };
});
check(rp.same && rp.s >= 5, `replayed from a saved game's log, same order (${rp.s} scorch marks)`);

await page.evaluate(() => { const G = window.__game; G.rts.target.set(10, G.heightAt(10, 32), 32); G.rts.distance = 45; G.rts.pitch = 1.1; G.rts.yaw = 0; G.rts.update(0); G.render(); });
await page.screenshot({ path: join(out, 'scorch.png') });

check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
