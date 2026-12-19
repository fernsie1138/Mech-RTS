// Mobile Infantry in the game (v113), the Testing Area: its Barracks card locked (🔒) until the Mobile Infantry
// research is done at a Research Lab; a squad selected shows Jump; Jump then a tap on the ground: the squad flies there
// in an arc, jump packs burning (screenshots minf-air, minf-landed), then the button counts down the recharge. A saved
// game keeps the recharge. No errors. Run: node tests/minf.mjs
import { serve, outDir, playwright, checker, watchPage, landNow } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);

await page.goto(server.url + '?map=@testarea&start=1&hq=0');
await landNow(page);
await page.waitForFunction(() => window.__game?.ready && window.__game.match && window.__game.game.started && window.__game.mechView.infantry.ready, null, { timeout: 60000 });
await page.evaluate(() => {
  const G = window.__game, P = G.match.teams[0].hq;
  G.pause();
  G.units.addStructure('barracks', 0, P.x - 22, P.z - 20, 1);
  G.units.addStructure('reslab', 0, P.x + 22, P.z - 20, 1);
  G.match.teams[0].credits = 2000;
  for (let k = 0; k < 5; k++) G.step(0.1);
});
await page.waitForTimeout(600);
const st = await page.evaluate(() => {
  const G = window.__game, c = document.querySelector('[data-type="minf"]');
  return { card: !!c, locked: c?.classList.contains('nobuilding'), inf: document.querySelector('[data-type="infantry"]')?.classList.contains('nobuilding'), refused: G.match.enqueue(0, 'minf'), rcard: !!document.querySelector('[data-research="mobileinf"]') };
});
check(st.card && st.locked && !st.inf, 'the Barracks has a Mobile Infantry card, locked (Infantry is not)');
check(st.refused === 'research', `ordering one is refused until researched (${st.refused})`);
check(st.rcard, 'the Research Lab has a Mobile Infantry research card');
const res = await page.evaluate(() => {
  const G = window.__game, r = G.match.research(0, 'mobileinf');
  let k = 0;
  for (; k < 900 && G.match.queued(0, true).includes('mobileinf'); k++) G.step(0.1);
  return { r, t: k / 10, ok: G.match.enqueue(0, 'minf') };
});
await page.waitForTimeout(600);
res.locked = await page.evaluate(() => document.querySelector('[data-type="minf"]').classList.contains('nobuilding'));
check(res.r === true && res.ok === true && !res.locked && res.t > 55 && res.t < 70, `researched (${res.t.toFixed(0)} s): the card unlocks and one can be ordered`);

// A squad, selected: Jump shows. Jump, then a tap 30 ahead.
const look = (x, z, d = 40, pitch = 0.75, yaw = 0.6, y = null) => page.evaluate(([x, z, d, pitch, yaw, y]) => { const G = window.__game; G.rts.target.set(x, y ?? G.heightAt(x, z), z); G.rts.distance = d; G.rts.pitch = pitch; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [x, z, d, pitch, yaw, y]);
const sq = await page.evaluate(() => {
  const G = window.__game, u = G.units.spawn('minf', 0, 10, 40), i = G.units.spawn('infantry', 0, 18, 40);
  G.selected.clear(); G.selected.add(u); G.commander.onSelect?.(); window.__sq = u; window.__inf = i;
  for (let k = 0; k < 5; k++) G.step(0.1);
  return { x: u.x, z: u.z };
});
check(await page.isVisible('#btnJump'), 'with Mobile Infantry selected, the console shows Jump');
await page.evaluate(() => { const G = window.__game; G.selected.clear(); G.selected.add(window.__inf); G.commander.onSelect?.(); G.step(0.1); });
check(!await page.isVisible('#btnJump'), 'plain Infantry: no Jump');
await page.evaluate(() => { const G = window.__game; G.selected.clear(); G.selected.add(window.__sq); G.commander.onSelect?.(); G.step(0.1); });
const to = { x: sq.x, z: sq.z - 30 };
await look(sq.x, sq.z - 15, 55, 0.9);
await page.tap('#btnJump');
const r = await page.evaluate(({ x, z }) => {
  const G = window.__game, p = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera), sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
  G.commander.boxStart(sx, sy); G.commander.boxEnd(sx, sy);
  const u = window.__sq;
  return { jump: !!u.jump, to: u.jump && { x: u.jump.x1, z: u.jump.z1 }, banner: document.getElementById('banner').textContent };
}, to);
check(r.jump && Math.hypot(r.to.x - to.x, r.to.z - to.z) < 2, `a tap on the ground: it jumps there ("${r.banner}")`);
const air = await page.evaluate(() => { const G = window.__game, u = window.__sq; for (let k = 0; k < 12; k++) G.step(0.1); return { y: u.y, g: G.heightAt(u.x, u.z), x: u.x, z: u.z, jets: G.mechView.infantry.nj }; });
check(air.y - air.g > 5, `in the air (${(air.y - air.g).toFixed(1)} above the ground)`);
await look(air.x, air.z, 30, 0.12, 1.3, air.y);
await page.waitForTimeout(300);
const jets = await page.evaluate(() => window.__game.mechView.infantry.nj);
check(jets >= 10, `jump-pack flames burning (${jets})`);
await page.screenshot({ path: join(out, 'minf-air.png') });
const land = await page.evaluate(() => { const G = window.__game, u = window.__sq; let k = 0; for (; k < 100 && u.jump; k++) G.step(0.1); for (let j = 0; j < 5; j++) G.step(0.1); return { x: u.x, z: u.z, y: u.y, g: G.heightAt(u.x, u.z), cool: u.jumpCool }; });
await page.waitForTimeout(400);
land.btn = await page.textContent('#btnJump');
check(Math.hypot(land.x - r.to.x, land.z - r.to.z) < 1 && Math.abs(land.y - land.g) < 0.6, 'it lands where tapped');
check(/Jump \d+s/.test(land.btn), `the button counts down the recharge ("${land.btn}")`);
await look(land.x, land.z, 14, 0.35, 1.3);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'minf-landed.png') });
const sv = await page.evaluate(async () => {
  const G = window.__game, s = await G.captureSave(), e = s.units.find(x => x.type === 'minf');
  await G.applySave(s);
  const u = G.units.list.find(x => x.type === 'minf');
  return { saved: e?.jumpCool, loaded: u?.jumpCool, jump: !!u?.t.jump, hp: u?.hp === e?.hp && u?.hp === 500 };
});
check(sv.saved > 0 && Math.abs(sv.loaded - sv.saved) < 0.1 && sv.jump && sv.hp, `a saved game keeps the squad and its recharge (${sv.saved} -> ${sv.loaded})`);
check(!w.errors.length, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close();
server.close?.();
done();
