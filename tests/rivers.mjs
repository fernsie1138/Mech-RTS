// Natural rivers and canyons (v139), in the browser: random layouts on Country Farmland and the Moonscape, the
// river or canyon seen from above at a few places along it (ragged banks, width and grade changing as it goes), and
// the editor's River tool drawing a stroke with the same banks. Screenshots tests/out/rivers-*.png. No errors.
// Run: node tests/rivers.mjs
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
await page.goto(server.url + 'editor.html?grass=1');
await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 60000 });

for (const [ts, seed] of [['farm', 11], ['moon', 22], ['desert', 44]]) {
  const r = await page.evaluate(async ([ts, seed]) => {
    const E = window.__editor, { randomLayout } = await import('./src/maps/layout.js'), { FEATURE } = await import('./src/terrain/surface.js');
    E.config.setTileset(ts);
    const m = randomLayout(seed, 'R', 256);
    E.replaceMap(m, 'R');
    // Water samples' middle and spread, then look along the river from its middle.
    const hf = m.hf, sf = m.surface, V = hf.verts;
    let n = 0, sx = 0, sz = 0;
    for (let k = 0; k < V * V; k++) if (sf.features[k] & FEATURE.WATER) { const i = k % V, j = (k - i) / V; const x = hf.wx(i), z = hf.wz(j); if (Math.abs(x) < 60 && Math.abs(z) < 60) { n++; sx += x; sz += z; } }
    return { n, x: sx / (n || 1), z: sz / (n || 1), wet: E.view.water.wetCount() };
  }, [ts, seed]);
  check(r.n > 500, `${ts} #${seed}: a river or canyon near the middle (${r.n} samples), ${r.wet} wet samples`);
  for (const [k, view] of [['high', { d: 120, p: 1.1, yaw: 0.3 }], ['low', { d: 45, p: 0.5, yaw: 1.2 }]]) {
    await page.evaluate(([r, v]) => {
      const E = window.__editor, rv = E.view;
      rv.rts.target.set(r.x, E.map.hf.heightAt(r.x, r.z), r.z); rv.rts.distance = v.d; rv.rts.pitch = v.p; rv.rts.yaw = v.yaw; rv.rts.update(0);
      for (let i = 0; i < 40; i++) rv.update(0.016, Infinity);
    }, [r, view]);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, `rivers-${ts}-${k}.png`), timeout: 120000 });
  }
}

// The River tool: one straight stroke over flat ground. The banks it leaves differ along it (width, grade) and the
// edge is ragged; the water lies in it.
const st = await page.evaluate(async () => {
  const E = window.__editor, { blankMap } = await import('./src/maps/loader.js');
  E.config.setTileset('farm'); E.replaceMap(blankMap('Flat', 256), 'Flat');
  const hf = E.map.hf, { FEATURE } = await import('./src/terrain/surface.js');
  E.selectTool('river'); E.state.size = 12;
  const pick = E.view.pickGround;
  let pz = -70; E.view.pickGround = () => ({ x: 0, z: pz });
  E.state.stroke = E.beginStroke('river', 0, pz);
  for (; pz <= 70; pz += 1) E.paintStep(0.05);
  E.endStroke(); E.view.pickGround = pick;
  // Width of the water and of the cut (ground 0.3 below the old level) across the stroke, every 10 units.
  const rows = [];
  for (let z = -60; z <= 60; z += 10) {
    let wet = 0, cut = 0;
    for (let x = -20; x <= 20; x += 0.5) { const k = hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z))); if (E.map.surface.features[k] & FEATURE.WATER) wet += 0.5; if (hf.h[k] < -0.3) cut += 0.5; }
    rows.push([wet, cut]);
  }
  const rv = E.view; rv.rts.target.set(0, -1, 0); rv.rts.distance = 70; rv.rts.pitch = 0.75; rv.rts.yaw = 0.6; rv.rts.update(0);
  for (let i = 0; i < 40; i++) rv.update(0.016, Infinity);
  return { rows, wet: E.view.water.wetCount() };
});
const cuts = st.rows.map(r => r[1]), wets = st.rows.map(r => r[0]);
check(Math.max(...cuts) - Math.min(...cuts) >= 2 && st.wet > 0, `River tool stroke: water widths ${wets.join(' ')}, cut widths ${cuts.join(' ')} (they vary along it), ${st.wet} wet samples`);
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, 'rivers-tool.png'), timeout: 120000 });
check(w.errors.length === 0, `no errors (${w.errors.slice(0, 3).join(' | ')})`);
await browser.close(); server.close();
done();
