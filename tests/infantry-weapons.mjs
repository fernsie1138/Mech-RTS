// Infantry weapons as separate models (v90, assets/infantry.gltf). Checks:
//   each squad's weapons are carried by its soldiers (biggest first, crew members of a bigger weapon unarmed);
//   the view draws one weapon model per carrier (the Flamethrower as the LMG, plus a flame at its muzzle);
//   each weapon's shots start at that weapon's muzzle (soldier carrying that slot);
//   the Flamethrower (v91) fires a stream out to its full range and leaves a fire where it hits;
//   pictures of squads with every weapon (tests/out/infweap-*.png); no console errors.
// Run: node tests/infantry-weapons.mjs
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
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForFunction(() => window.__game.mechView.infantry.ready, null, { timeout: 30000 });

const LOADS = [['rifle', 'rifle', 'rifle', 'rifle', 'rifle'], ['lmg', 'rifle', 'rifle', 'rifle'], ['hmg', 'rifle', 'rifle'],
  ['flamer', 'lmg'], ['atm', 'rifle', 'rifle'], ['mortar', 'rifle'], ['etool', 'atm', 'rifle']];
const r = await page.evaluate(LOADS => {
  const G = window.__game, U = G.units, V = G.mechView.infantry;
  G.pause();
  for (const u of [...U.list]) G.movers.remove(U.list[0].mover), U.list.shift();
  G.commander.setSelection([]);
  const sq = LOADS.map((ids, k) => {
    const s = U.spawn('infantry', 0, -18 + k * 6, 20);
    s.weapons = ids.map(id => ({ id, w: G.config.WEAPONS[id], cool: 0, salvo: null }));
    s.yaw = Math.PI * 0.8;
    return s;
  });
  U.stop(sq);
  G.render();
  const counts = Object.fromEntries(Object.entries(V.weapons).map(([m, p]) => [m, p.map(x => x.n)]));
  // Muzzles: each slot's shot starts at its carrier's muzzle, within reach of that soldier.
  const muz = [];
  sq.forEach((s, k) => s.weapons.forEach((wi, slot) => {
    if (wi.w.equip) return;
    const m = U.muzzle(s, null, slot);
    muz.push({ k, id: wi.id, y: m.y - G.heightAt(m.x, m.z), d: Math.hypot(m.x - s.x, m.z - s.z), ok: [m.x, m.y, m.z].every(Number.isFinite) });
  }));
  return { counts, flames: V.nf, muz, h: sq[0].height };
}, LOADS);
// rifle: 5 + 3 + 2 + 2 + 1 (+1 in the etool squad) = 14; lmg: 1 + 1 (flamer) = 2; hmg 1; atm 2 (two parts each); mortar 1.
check(r.counts.rifle[0] === 14, `rifles drawn: ${r.counts.rifle[0]} (14)`);
check(r.counts.lmg[0] === 3, `LMG models drawn (2 LMGs + 1 Flamethrower): ${r.counts.lmg[0]}`);
check(r.counts.hmg[0] === 1 && r.counts.mortar[0] === 1, `one HMG (${r.counts.hmg}) and one Mortar (${r.counts.mortar})`);
check(r.counts.atm.every(n => n === 2), `two AT launchers, each with its missile (${r.counts.atm})`);
check(r.flames === 1, `one flame, on the Flamethrower (${r.flames})`);
check(r.muz.every(m => m.ok && m.d < 3.5), 'every shot starts beside its squad');
const by = id => r.muz.filter(m => m.id === id);
check(by('atm').every(m => m.y > 1.1 * by('rifle')[0].y), `AT missiles leave from the shoulder (${by('atm')[0].y.toFixed(2)} vs rifle ${by('rifle')[0].y.toFixed(2)})`);
check(by('mortar').every(m => m.y > 0.9 * r.h), `the Mortar fires from the top of its tube (${by('mortar')[0].y.toFixed(2)})`);

const shot = async (name, x, z, d, p, yaw) => {
  await page.evaluate(([x, z, d, p, yaw]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z) + 1, z); G.rts.distance = d; G.rts.pitch = p; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [x, z, d, p, yaw]);
  await page.screenshot({ path: join(out, `infweap-${name}.png`) });
};
await shot('row', 0, 20, 30, 0.45, 0.4);
await shot('lmg-hmg', -9, 20, 9, 0.35, 0.6);
await shot('flamer-atm', 3, 20, 9, 0.35, 0.6);
await shot('flame', 0.5, 20, 3.5, 0.25, 1.2);
await shot('mortar', 12, 20, 7, 0.4, 0.6);

// ---- the Flamethrower firing: a stream out to its full range, and a fire left where it hits ----
const f = await page.evaluate(() => {
  const G = window.__game, U = G.units, E = G.effects;
  for (const u of [...U.list]) G.movers.remove(U.list[0].mover), U.list.shift();
  const s = U.spawn('infantry', 0, 0, 40), foe = U.spawn('scout', 1, 0, 46);
  s.weapons = [{ id: 'flamer', w: G.config.WEAPONS.flamer, cool: 0, salvo: null }];
  foe.hp = foe.maxHp = 1e6; foe.weapons = [];
  U.stop([s, foe]); U.attack([s], foe);
  const burners0 = E.burners.length;
  let jet = null, t = 0;
  for (; t < 4 && !jet; t += 0.05) { G.step(0.05); jet = E.jets[0]; }
  const j = jet && { len: jet.len, from: { ...jet.from }, dur: jet.dur };
  const end = jet && E._jetAt(jet, 1), fire0 = E.counts().fire;
  G.step(0.2);
  return { j, end, range: G.config.WEAPONS.flamer.range, gap: Math.hypot(foe.x - s.x, foe.z - s.z), fire: E.counts().fire, fire0, burners0, sx: s.x, sz: s.z,
    ground: end && G.heightAt(end[0], end[2]) };
});
check(f.j && f.j.len >= f.range - 1e-6 && f.j.len > f.gap, `the stream reaches the Flamethrower's full range (${f.j?.len.toFixed(1)} of ${f.range}; target ${f.gap.toFixed(1)} away)`);
check(f.end && f.end[1] - f.ground < 0.6, 'the stream sinks to the ground at its far end');
check(f.fire > 20, `the stream is drawn with fire (${f.fire} flame puffs)`);
await shot('flamer-fire', f.sx, f.sz + 4, 12, 0.4, 1.3);
const b = await page.evaluate(() => { const G = window.__game, E = G.effects; const n0 = E.burners.length; G.step(1.5); const n1 = E.burners.length; const d = E.burners.at(-1)?.dur; return { n0, n1, d }; });
check(b.n1 > 0 && b.d >= 8, `a fire is left burning where it hits (${b.n1} fires, ${b.d} s)`);
await shot('flamer-burn', f.sx, f.sz + 4, 12, 0.4, 1.3);

check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
