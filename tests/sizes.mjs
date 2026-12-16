// v123: the GalEx Mobile Mortar drawn at 80% of its size, the Insectoid Bomber at 120%. On the Testing Area: a Mortar
// beside a Medium Mech and a Bomber beside the Artillery; measures each drawn model's box (from its instance matrices
// and geometry) and checks the ratios, that shots leave from the drawn barrels' height, and takes a screenshot
// (sizes.png). No errors. Run: node tests/sizes.mjs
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
await page.waitForFunction(() => window.__game?.ready && window.__game.match && window.__game.mechView.models.gmortar.ready && window.__game.mechView.ibomber.ready, null, { timeout: 90000 });
const r = await page.evaluate(() => {
  const G = window.__game, T = G.THREE;
  G.pause();
  const sp = (type, x, z) => { const u = G.units.spawn(type, 0, x, z); u.yaw = Math.PI / 2; G.units.stop([u]); return u; };
  const m = sp('gmortar', -6, 20), md = sp('medium', 0, 20), b = sp('ibomber', 8, 20), a = sp('artillery', 18, 20);
  for (let k = 0; k < 10; k++) G.step(0.05);
  G.rts.target.set(6, G.heightAt(6, 20) + 1, 20); G.rts.distance = 30; G.rts.pitch = 0.42; G.rts.yaw = 0; G.rts.update(0); G.render();
  // The world box of everything drawn within 4.5 of a spot (all instanced meshes under the mech view's group).
  const boxAt = (x, z, R = 4.5) => {
    const box = new T.Box3(), M = new T.Matrix4(), g = new T.Box3(), c = new T.Vector3();
    G.mechView.group.updateMatrixWorld(true);
    G.mechView.group.traverse(o => {
      if (!o.isInstancedMesh || !o.visible || !o.geometry) return;
      o.geometry.computeBoundingBox();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, M); M.premultiply(o.matrixWorld);
        g.copy(o.geometry.boundingBox).applyMatrix4(M); g.getCenter(c);
        if (Math.hypot(c.x - x, c.z - z) < R && g.max.y - g.min.y < 20) box.union(g);
      }
    });
    const s = box.getSize(new T.Vector3());
    return { len: Math.max(s.x, s.z), h: s.y };
  };
  const muz = u => G.units.muzzle(u, null).y - u.y;
  return { mortar: boxAt(m.x, m.z, 3.5), medium: boxAt(md.x, md.z, 3.5), bomber: boxAt(b.x, b.z, 5.5), art: boxAt(a.x, a.z, 4.5),
    mScale: G.config.UNIT_TYPES.gmortar.scale, bScale: G.config.UNIT_TYPES.ibomber.scale, mMuz: muz(m), bMuz: muz(b) };
});
const f = v => v.toFixed(2);
// v121's sizes: the mortar's spec scale was 4 (now 3.2), the Bomber's K 3.0 (now 3.6).
check(r.mortar.len > 2 && r.mortar.len < 4.5, `the Mobile Mortar is drawn ${f(r.mortar.len)} long (v121: ${f(r.mortar.len * 1.25)})`);
check(r.bomber.len > r.art.len && r.bomber.len > 5, `the Insectoid Bomber is drawn ${f(r.bomber.len)} long (v119: ${f(r.bomber.len / 1.2)}); the Artillery ${f(r.art.len)}`);
check(r.mScale === 0.68 && r.bScale === 1.2, `their unit scales follow (health bar, muzzles): ${r.mScale}, ${r.bScale}`);
check(r.mMuz > 0.3 && r.mMuz < 3, `the Mortar's shots leave ${f(r.mMuz)} up (scaled with it)`);
check(r.bMuz > 0.5 && r.bMuz < 7, `the Bomber's ${f(r.bMuz)} up`);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'sizes.png') });
check(w.errors.length === 0, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close(); server.close?.();
done();
