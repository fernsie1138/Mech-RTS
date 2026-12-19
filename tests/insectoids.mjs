// The Insectoids in the browser (v109): New Game's HQ choice has Enemy Faction (Human / Insectoids), Human lit at
// first; Insectoids lit and remembered on a tap, and the match starts with the enemy as Insectoids (a Drone, a Buller,
// an Insectoid Assault and an Engineer by its HQ; models drawn). Fits on the iPad and a phone. A saved game keeps the
// faction. In a fight the Insectoids walk in and strike (screenshots). No errors.
// Run: node tests/insectoids.mjs
import { serve, outDir, playwright, checker, watchPage, landNow } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

for (const [label, dev] of [['iPad', 'iPad Pro 11 landscape'], ['phone', 'iPhone 13 landscape']]) {
  const ctx = await browser.newContext({ ...devices[dev] });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  const g = (fn, arg) => page.evaluate(fn, arg);
  const vp = page.viewportSize();
  const lit = () => g(() => ['human', 'galex', 'insectoid', 'pfl'].filter(k => document.getElementById(`enemy-${k}`).classList.contains('on')));

  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  // The New Game screen (v115): Enemy Faction on it, UE lit at first.
  await page.tap('#btnStart');
  await page.waitForSelector('#setupMenu #setMaps .btn.on', { state: 'visible', timeout: 40000 });
  check(await page.isVisible('#setEnemy') && (await lit()).join() === 'human', `${label}: New Game shows Enemy Faction, UE lit (${await lit()})`);
  await page.locator('#enemy-insectoid').scrollIntoViewIfNeeded();
  const r = await g(() => ['enemy-human', 'enemy-insectoid'].map(id => document.getElementById(id).getBoundingClientRect().toJSON()));
  check(r.every(b => b.left >= 0 && b.right <= vp.width && b.top >= 0 && b.bottom <= vp.height) && (r[0].right <= r[1].left + 1 || r[0].bottom <= r[1].top + 1), `${label}: both buttons on screen, not overlapping`);
  await page.tap('#enemy-insectoid');
  check((await lit()).join() === 'insectoid', `${label}: tap Insectoids: lit`);
  check(!await page.isVisible('#setTactics') && /Rush.*Bombardment.*Divert/.test(await page.textContent('#setEnemy .diffNote')), `${label}: Enemy Tactics hidden (the Insectoids' own strategies named in the note)`);
  await page.tap('#enemy-human');
  check(await page.isVisible('#setTactics'), `${label}: back to UE: Enemy Tactics shows again`);
  await page.tap('#enemy-insectoid');
  await page.screenshot({ path: join(out, `insectoids-${label}-hq.png`) });
  await page.locator('#btnSetupGo').scrollIntoViewIfNeeded();
  await Promise.all([page.waitForURL(/start=1/, { timeout: 30000 }), page.tap('#btnSetupGo')]);
  check(await g(() => localStorage.getItem('mechrts.faction')) === 'insectoid', `${label}: remembered`);
  await landNow(page);
  await page.waitForFunction(() => window.__game?.match && window.__game.game.started, null, { timeout: 30000 });
  const st = await g(() => { const G = window.__game; return { f: G.match.factions, e: G.units.list.filter(u => u.team === 1).map(u => u.type).sort(), p: G.units.list.filter(u => u.team === 0).map(u => u.type).sort() }; });
  check(st.f.join() === 'human,insectoid', `${label}: the match: you UE, the enemy Insectoids (${st.f})`);
  check(st.e.join() === 'builder,iassault,ibuller,idrone', `${label}: the enemy starts with a Drone, a Buller, an Insectoid Assault and an Engineer (${st.e})`);
  check(!st.p.some(k => k[0] === 'i' && k !== 'infantry'), `${label}: you start with your usual squad (${st.p})`);
  await page.tap('#btnPause');
  check(await page.isVisible('#diffBox') && !await page.isVisible('#tacticsBox'), `${label}: the Pause menu has Enemy Difficulty but not Enemy Tactics`);
  await g(() => window.__game.setUserPause(false));
  const strat = await g(() => { const A = window.__game.ai; A.timer = 0; A.step(0.01); return A.tacticNow; });
  check(/^i:(rush|bombard|divert)$/.test(strat), `${label}: the enemy AI is on an Insectoid strategy (${strat})`);

  if (label === 'iPad') {
    // The models are drawn: put them in front of the camera, fog off.
    await page.waitForFunction(() => ['idrone', 'ibuller', 'iassault', 'ibuilder'].every(k => window.__game.mechView.models[k]?.ready), null, { timeout: 30000 });
    await g(() => {
      const G = window.__game, P = G.match.teams[0].hq, E = G.units.list.filter(u => u.team === 1);
      G.setFog(false);
      E.forEach((u, k) => { u.mover.x = P.x - 15 + k * 10; u.mover.z = P.z - 26; });
      G.game.aiOff = true;
      G.rts.target.set(P.x, 0, P.z - 22); G.rts.distance = 45;
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, 'insectoids-models.png') });
    // The Insectoids' Engineer has its own model (v112); yours keeps the Engineer's.
    const eng = await g(() => { const V = window.__game.mechView; return [V.viewOf('builder', 1), V.viewOf('builder', 0), V.models.ibuilder.n]; });
    check(eng[0] === 'ibuilder' && eng[1] === 'builder' && eng[2] >= 1, `the Insectoids' Engineer is drawn with its own model, yours with the Engineer's (${eng})`);
    // A fight: the enemy's insects attack-move on your units, which hold fire.
    const res = await g(async () => {
      const G = window.__game, U = G.units, mine = U.list.filter(u => u.team === 0 && u.type !== 'builder');
      for (const u of mine) { u.holdFire = true; u.hp = u.maxHp = 1e5; }
      const E = U.list.filter(u => u.team === 1 && u.type !== 'builder'), T = mine[0];
      U.order(E, 'amove', T.x, T.z);
      const h0 = mine.reduce((s, u) => s + u.hp, 0);
      await new Promise(r => setTimeout(r, 9000));
      return { dmg: h0 - mine.reduce((s, u) => s + u.hp, 0), near: E.map(u => Math.min(...mine.map(m => Math.hypot(m.x - u.x, m.z - u.z) - m.radius)).toFixed(1)) };
    });
    check(res.dmg > 0, `the Insectoids attack (${res.dmg.toFixed(0)} damage in 9 s; nearest gaps ${res.near.join(', ')})`);
    await page.screenshot({ path: join(out, 'insectoids-fight.png') });
    const save = await g(() => window.__game.captureSave());
    check(save.match?.factions?.[1] === 'insectoid', 'a saved game holds the enemy\'s faction');
    await g(() => localStorage.setItem('mechrts.faction', 'human'));
    await g(s => window.__game.applySave(s), save);
    const back = await g(() => ({ f: window.__game.match.factions[1], store: localStorage.getItem('mechrts.faction') }));
    check(back.f === 'insectoid' && back.store === 'insectoid', `loading it brings the Insectoids back (${back.f})`);
    // And back to Human for the next New Game.
    await g(() => localStorage.setItem('mechrts.faction', 'human'));
  }
  check(w.errors.length === 0, `${label}: no errors${w.errors.length ? ': ' + w.errors.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
server.close();
done();
