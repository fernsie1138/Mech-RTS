// Ground and trees (v42): the grass is drawn from David's photo tiles (assets/grass.jpg), blended at the tile edges,
// only where the ground is plain grass (not on roads, worn or scorched ground); and shelling a forest leaves about
// a third of the trees it would flatten as bare trunks still standing. Cliff faces get the rock photos (v64). Screenshots. No errors.
// Run: node tests/ground.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ ...devices['iPad Pro 11 landscape'] })).newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox&grass=1');   // (the grass photos are off on the test browser's software renderer unless asked for)
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 40000 });
await page.waitForFunction(() => window.__game.terrain.grassReady, null, { timeout: 30000 });
check(true, 'the grass tiles load');

// Plain grass gets the photo; a road, and ground worn by a blast, don't.
const g = await page.evaluate(() => {
  const G = window.__game, S = G.surface, hf = G.hf, c = [0, 0, 0, 0];
  let grass = null, road = null;
  for (let j = 20; j < hf.verts - 20 && (!grass || !road); j += 7) for (let i = 20; i < hf.verts - 20; i += 7) {
    const k = hf.index(i, j);
    if (!grass && S.base[k] === 0 && !S.features[k] && S.slopeAt(i, j) < 0.2 && !S.damage[k]) grass = [i, j];
    if (!road && S.base[k] === 3 && S.roadWeight(i, j) > 0.95) road = [i, j];
  }
  const at = ([i, j]) => S.colorAt(i, j, S.slopeAt(i, j), hf.h[hf.index(i, j)], c)[3];
  const before = at(grass);
  G.pause(); G.damage.explode(hf.wx(grass[0]), hf.wz(grass[1]), 'shell');
  return { grass: before, road: at(road), worn: at(grass), x: hf.wx(grass[0]), z: hf.wz(grass[1]) };
});
check(g.grass === 1 && g.road < 0.05 && g.worn < 0.2, `photo grass on plain grass (${g.grass}), not on roads (${g.road.toFixed(2)}) or blasted ground (${g.worn.toFixed(2)})`);
await page.evaluate(([x, z]) => { const G = window.__game; G.rts.target.set(x + 25, G.heightAt(x + 25, z), z); G.rts.distance = 40; G.rts.pitch = 0.9; G.rts.update(0); G.render(); }, [g.x, g.z]);
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'grass-close.png') });
await page.evaluate(() => { const G = window.__game; G.rts.target.set(0, 0, 40); G.rts.distance = 120; G.rts.pitch = 0.95; G.rts.update(0); G.render(); });
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'grass-wide.png') });

// Cliffs (v64): the rock photos on the cliff faces, sharp edges.
await page.waitForFunction(() => window.__game.terrain.cliffReady, null, { timeout: 30000 });
const cl = await page.evaluate(() => {
  const G = window.__game, S = G.surface, hf = G.hf;
  let best = null, bn = 0;
  for (let x = -110; x <= 110; x += 8) for (let z = -110; z <= 110; z += 8) {
    let n = 0;
    for (let dz = -10; dz <= 10; dz += 1) for (let dx = -10; dx <= 10; dx += 1) n += S.cliff[hf.index(Math.round(hf.gx(x + dx)), Math.round(hf.gz(z + dz)))] ? 1 : 0;
    if (n > bn) { bn = n; best = { x, z }; }
  }
  return { ...best, n: bn };
});
check(cl.n > 20, `cliff rock tiles load; a cliff to look at (${cl.n} samples)`);
for (const [name, d, p, yaw] of [['cliffs-close', 30, 0.45, 0.6], ['cliffs-wide', 70, 0.7, 2.4]]) {
  await page.evaluate(([x, z, d, p, yaw]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z), z); G.rts.distance = d; G.rts.pitch = p; if ('yaw' in G.rts) G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [cl.x, cl.z, d, p, yaw]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, name + '.png') });
}

// Shell a forest: about a third of the trees knocked down are left standing as bare trunks.
const f = await page.evaluate(() => {
  const G = window.__game, F = G.forest;
  // The densest patch of forest.
  let best = null, bn = 0;
  for (let x = -110; x <= 110; x += 10) for (let z = -110; z <= 110; z += 10) { const n = F.near(x, z, 12).length; if (n > bn) { bn = n; best = { x, z }; } }
  const ids = F.near(best.x, best.z, 12);
  for (let k = 0; k < 30; k++) G.damage.explode(best.x + (Math.random() - 0.5) * 18, best.z + (Math.random() - 0.5) * 18, 'shell');
  G.step(12);
  const hit = ids.filter(i => F.trees[i].state !== 0), snags = hit.filter(i => F.trees[i].snag);
  G.rts.target.set(best.x, G.heightAt(best.x, best.z), best.z + 6); G.rts.distance = 38; G.rts.pitch = 0.55; G.rts.update(0); G.render();
  return { trees: ids.length, hit: hit.length, snags: snags.length, drawn: G.view.trees.snags.count };
});
const share = f.snags / f.hit;
check(f.hit > 20 && share > 0.2 && share < 0.5, `${f.hit} of ${f.trees} trees hit; ${f.snags} (${Math.round(share * 100)}%) left standing as bare trunks`);
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'snags.png') });
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
