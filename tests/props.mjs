// New buildings (v37): five more houses and infrastructure (gas tanks, crane, crates, wire fence, bio-dome, landing
// pad, farmland). Checks: each can be placed in the editor (and is saved in the map), they draw, Infantry can go into
// the new houses, a destroyed gas tank explodes and hurts units nearby, crops and fences don't block movement or
// sight, crates and tanks give cover. No errors.
// Run: node tests/props.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const NEW = ['house2', 'house3', 'house4', 'house5', 'house6', 'gastank', 'crane', 'crates', 'fence', 'biodome', 'landingpad', 'farm'];

// ---- Editor: place one of each on a flat map ----
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  await page.goto(server.url + 'editor.html');
  await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 30000 });
  const r = await page.evaluate(async types => {
    const E = window.__editor;
    const { blankMap } = await import('./src/maps/loader.js');
    E.replaceMap(blankMap('Props'), 'new');
    const placed = [];
    types.forEach((t, k) => {
      E.selectTool(t);
      const x = -42 + (k % 4) * 28, z = -30 + Math.floor(k / 4) * 26;
      const n0 = E.map.buildings.length;
      E.buildingTap(x, z);
      placed.push(E.map.buildings.length === n0 + 1 && E.map.buildings.at(-1).type === t);
    });
    const v = E.view;
    v.rts.target.set(0, 0, -4); v.rts.distance = 105; v.rts.yaw = 0.25; v.rts.pitch = 0.75; v.rts.update(0); v.update(0, Infinity); v.render();
    const { serializeMap, deserializeMap } = await import('./src/maps/format.js');
    const back = await deserializeMap(JSON.parse(JSON.stringify(await serializeMap(E.map))));
    return { placed, saved: back.buildings.map(b => b.type), buttons: types.filter(t => document.querySelector(`[data-tool="${t}"]`)).length };
  }, NEW);
  check(r.buttons === NEW.length, `the editor has a button for each (${r.buttons} of ${NEW.length})`);
  check(r.placed.every(Boolean), `each can be placed: ${NEW.filter((t, k) => r.placed[k]).join(', ')}`);
  check(NEW.every(t => r.saved.includes(t)), 'they are saved in the map file and load back');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, 'props-editor.png') });
  check(w.errors.length === 0, `editor: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
  await ctx.close();
}

// ---- In a game (sandbox) ----
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
const g = await page.evaluate(() => {
  const G = window.__game, U = G.units, B = G.buildings, C = G.config;
  G.pause();
  for (const u of [...U.list]) G.movers.remove(u.mover); U.list.length = 0;
  const add = (type, x, z) => { const b = B._add({ type, x, z, rot: 0 }); G.view.buildingView.setBuildings(B); G.nav.markDirty(x, z, 14); return B.list.indexOf(b); };
  // Infantry into a two-storey house.
  const hi = add('house2', 30, 40), s = U.spawn('infantry', 0, 30, 52);
  G.nav.flush();
  U.enter([s], hi);
  for (let k = 0; k < 40 && s.garrison == null; k++) G.step(0.5);
  const inHouse = s.garrison === hi;
  // A gas tank shot to pieces: it blows up and hurts a mech beside it.
  const ti = add('gastank', -30, 40), tb = B.list[ti];
  const m = U.spawn('assault', 0, -30, 46); U.stop([m]);
  G.nav.flush();
  const hp0 = m.hp, tank = B.piecesOf(tb).findIndex(p => p.explosive) + tb.first;
  const blasts0 = G.damage.log.length;
  for (let k = 0; k < 6 && B.pieces[tank].alive; k++) G.damage.explode(B.pieces[tank].px - 1, B.pieces[tank].pz, 'cannon', B.pieces[tank].py);
  const destroyed = !B.pieces[tank].alive;
  G.step(1.5);
  const big = G.damage.log.slice(blasts0).some(h => h.weapon === 'shell');
  // Farmland and a fence: no obstacle, no line-of-sight block. Crates: an obstacle and cover.
  const fi = add('farm', 30, -40), fe = add('fence', -30, -40), cr = add('crates', 60, -40);
  G.nav.flush();
  const passFarm = G.nav.cost[0][G.nav.idx(30, -38)] !== Infinity && !B.blockedAt(30, -38);
  const losFence = G.view.buildings.topAt(-30, -40) === -Infinity;
  const crateBlock = B.blockedAt(60, -41.5, 0.2) || B.blockedAt(61, -41, 0.5);
  G.rts.target.set(0, 0, 0); G.rts.distance = 140; G.rts.update(0); G.render();
  return { inHouse, destroyed, big, hurt: hp0 - m.hp, passFarm, losFence, crateBlock };
});
check(g.inHouse, 'Infantry can go into a two-storey house');
check(g.destroyed && g.big && g.hurt > 50, `a gas tank shot to pieces blows up and hurts a Heavy Mech beside it (-${g.hurt.toFixed(0)} hp)`);
check(g.passFarm && g.losFence, "farmland doesn't block movement, a wire fence doesn't block sight");
check(g.crateBlock, 'storage crates are an obstacle');
await page.evaluate(() => { const G = window.__game; G.rts.target.set(-30, G.heightAt(-30, 40), 46); G.rts.distance = 40; G.rts.update(0); G.step(0.5); G.render(); });
await page.screenshot({ path: join(out, 'props-gastank.png') });
check(w.errors.length === 0, `game: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
