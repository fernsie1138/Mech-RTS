// The Insectoids' HQ (v118): David's hive (assets/insectoid-hq.gltf) in place of the usual HQ for an Insectoid side,
// painted in its shader (world/insecthqview.js). Its shape in play: the core and four arms block movement, the ground
// is levelled under it, its units come out of the front tunnel and get away, its gun fires from the pit. Destroyed,
// a charred ruin. Either side: the enemy's hive (UE player), then your own (Insectoid player).
// Screenshots: insect-hq-front, -top, -ruin, -player. Run: node tests/insect-hq.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function open(mine, enemy) {
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  await ctx.addInitScript(([a, b]) => { localStorage.setItem('mechrts.myFaction', a); localStorage.setItem('mechrts.faction', b); }, [mine, enemy]);
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  await page.goto(server.url + '?map=sample&start=1&fog=0&hq=0');
  await page.waitForFunction(() => window.__game?.ready && window.__game.match && window.__game.view.markers.ihqParts, null, { timeout: 90000 });
  await page.evaluate(() => { const G = window.__game; G.pause(); G.ai.step = () => {}; });
  return { ctx, page, w };
}
const look = (page, x, z, d, pitch, yaw, y = 3) => page.evaluate(([x, z, d, pitch, yaw, y]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z) + y, z); G.rts.distance = d; G.rts.pitch = pitch; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [x, z, d, pitch, yaw, y]);

// ---------- a UE player against the Insectoids ----------
{
  const { ctx, page, w } = await open('human', 'insectoid');
  const r = await page.evaluate(() => {
    const G = window.__game, M = G.view.markers, it = k => M.items.find(i => i.kind === k);
    const h = G.match.teams[1].hq, mine = G.match.teams[0].hq;
    const eu = it('enemyHQ').obj.userData, pu = it('playerHQ').obj.userData;
    return { enemyInsect: !!eu.insect && !!eu.filled && Object.keys(eu.parts).join(), playerInsect: !!pu.insect,
      blockers: h.blockers.length, padsE: h.t.turretPads.length, padsP: mine.t.turretPads.length, hp: h.hp, hpP: mine.hp, height: h.height,
      x: h.x, z: h.z, yaw: h.yaw };
  });
  check(r.enemyInsect === 'main,spire' && !r.playerInsect, `the Insectoids' HQ is the hive (${r.enemyInsect}), yours the usual HQ`);
  check(r.blockers === 5 && r.padsE === 0 && r.padsP === 2 && r.hp === r.hpP && Math.abs(r.height - 5.6) < 0.01, `the hive's own shape: core and 4 arms block, no turret pads, the HQ's strength (${r.hp})`);
  // In play: the arms block, the ground round it is level, the exit is open, the Engineer it makes walks away.
  const p = await page.evaluate(({ x, z, yaw }) => {
    const G = window.__game, N = G.world.nav, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    G.world.nav.flush?.();
    const at = (a, s) => ({ x: x + fx * a + rx * s, z: z + fz * a + rz * s });
    const arms = [[6, 0], [-6, 0], [0, 6], [0, -6], [0, 0]].map(([a, s]) => at(a, s)).filter(q => N.passable(2, q.x, q.z)).length;
    const gaps = [[6.5, 6.5], [-6.5, 6.5], [6.5, -6.5]].map(([a, s]) => at(a, s)).filter(q => N.passable(0, q.x, q.z)).length;
    const hs = [[7, 7], [-7, 7], [7, -7], [-7, -7], [8.5, 0], [0, 8.5]].map(([a, s]) => { const q = at(a, s); return G.heightAt(q.x, q.z); });
    const level = Math.max(...hs) - Math.min(...hs);
    const { spawn } = G.match.exitOf(G.match.teams[1].hq);
    const mz = G.units.muzzle(G.match.teams[1].hq, null);
    const e = G.units.spawn('builder', 1, spawn.x, spawn.z, yaw);
    G.units.order([e], 'move', x + fx * 40, z + fz * 40);
    for (let k = 0; k < 200 && Math.hypot(e.x - x, e.z - z) < 30; k++) G.step(0.1);
    return { arms, gaps, level, exitOk: N.passable(2, spawn.x, spawn.z), away: Math.hypot(e.x - x, e.z - z), mzY: mz.y - G.heightAt(x, z), mzD: Math.hypot(mz.x - x, mz.z - z) };
  }, r);
  check(p.arms === 0, `its core and arms block the way (${p.arms} of 5 open)`);
  check(p.gaps >= 2, `the corners between the arms are open ground (${p.gaps} of 3)`);
  check(p.level < 0.05, `the ground under it is levelled (${p.level.toFixed(3)} difference)`);
  check(p.exitOk && p.away >= 29.5, `its units come out in front and get away (exit open: ${p.exitOk}; an Engineer ${p.away.toFixed(1)} out)`);
  check(p.mzD < 1 && p.mzY > 4.5 && p.mzY < 6.5, `its gun fires from the pit (${p.mzY.toFixed(1)} up, ${p.mzD.toFixed(1)} from the middle)`);
  await page.evaluate(() => { const G = window.__game; for (const u of [...G.units.list]) if (u.type === 'builder' && u.team === 1) G.units.kill(u); for (let k = 0; k < 40; k++) G.step(0.1); G.units.wrecks.length = 0; });
  const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
  await look(page, r.x, r.z, 30, 0.42, r.yaw + 0.55);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'insect-hq-front.png') });
  await look(page, r.x, r.z, 34, 1.25, r.yaw + 0.2);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, 'insect-hq-top.png') });
  // Destroyed: a charred ruin.
  const dead = await page.evaluate(() => { const G = window.__game, h = G.match.teams[1].hq; G.damage.hitUnit(h, 1e7); for (let k = 0; k < 10; k++) G.step(0.1); G.render();
    const u = G.view.markers.items.find(i => i.kind === 'enemyHQ').obj.userData; return { alive: h.alive, ruined: u.dead, slump: u.parts.main.scale.y, spire: u.parts.spire.rotation.z }; });
  check(!dead.alive && dead.ruined && dead.slump < 0.6 && Math.abs(dead.spire) > 1, `destroyed: a slumped, charred ruin, its stalk toppled`);
  await look(page, r.x, r.z, 30, 0.42, r.yaw + 0.55);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, 'insect-hq-ruin.png') });
  check(!w.errors.length, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
  void fx; void fz;
  await ctx.close();
}

// ---------- an Insectoid player ----------
{
  const { ctx, page, w } = await open('insectoid', 'human');
  const r = await page.evaluate(() => {
    const G = window.__game, M = G.view.markers, it = k => M.items.find(i => i.kind === k).obj.userData, h = G.match.teams[0].hq;
    return { mine: !!it('playerHQ').insect && it('playerHQ').filled, theirs: !!it('enemyHQ').insect, x: h.x, z: h.z, yaw: h.yaw };
  });
  check(r.mine && !r.theirs, 'playing the Insectoids, your HQ is the hive and the enemy\'s the usual one');
  await look(page, r.x, r.z, 32, 0.5, r.yaw + 2.6);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'insect-hq-player.png') });
  check(!w.errors.length, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
  await ctx.close();
}
await browser.close(); await server.close();
done();
