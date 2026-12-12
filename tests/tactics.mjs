// Enemy Tactics (v99): five buttons (Aggressive, Cautious, Defensive, Rush, Mixed) under "Choose your HQ" at New Game
// and in the Pause menu, Cautious lit at first. A tap sets the live match's tactics (the AI switches), the choice is
// remembered on the device, and it goes into saved games (with Mixed's current pick) and comes back on load. Fits on
// the iPad and on a phone. Not in the sandbox's Pause menu. No errors.
// Run: node tests/tactics.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// (Under software rendering the game runs slowly: make the enemy AI think now.)
const think = page => page.evaluate(() => { const A = window.__game.ai; A.timer = 0; A.step(0.01); return A.tacticNow; });
const KEYS = ['aggressive', 'cautious', 'defensive', 'rush', 'mixed'];

for (const [label, dev] of [['iPad', 'iPad Pro 11 landscape'], ['phone', 'iPhone 13 landscape']]) {
  const ctx = await browser.newContext({ ...devices[dev] });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  const g = (fn, arg) => page.evaluate(fn, arg);
  const vp = page.viewportSize();
  const rects = ids => g(ids => ids.map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }), ids);
  const overlap = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  const clean = bs => { for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (overlap(bs[i], bs[j])) return false; return bs.every(b => b.l >= 0 && b.r <= vp.width && b.t >= 0 && b.b <= vp.height); };
  const lit = prefix => g(([p, ks]) => ks.filter(k => document.getElementById(`${p}-${k}`).classList.contains('on')), [prefix, KEYS]);

  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  // New Game: the map, then the HQ choice with Enemy Tactics under it.
  await page.tap('#btnStart');
  await page.waitForSelector('#mapChoices .btn.go', { state: 'visible', timeout: 40000 });
  await page.tap('#mapChoices .btn.go');
  await page.waitForSelector('#hqChoices .btn.go', { state: 'visible', timeout: 40000 });
  check(await page.isVisible('#hqTactics') && (await lit('hqtac')).join() === 'cautious', `${label}: New Game shows Enemy Tactics under the HQ choice, Cautious lit (${await lit('hqtac')})`);
  await page.locator('#hqtac-mixed').scrollIntoViewIfNeeded();
  const hqIds = [...KEYS.map(k => 'hqtac-' + k)];
  check(clean(await rects(hqIds)), `${label}: the five buttons don't overlap and fit on screen (${vp.width}x${vp.height})`);
  await page.tap('#hqtac-rush');
  check((await lit('hqtac')).join() === 'rush' && await g(() => localStorage.getItem('mechrts.tactics')) === 'rush', `${label}: tap Rush: lit and remembered`);
  await page.screenshot({ path: join(out, `tactics-${label}-new.png`) });
  await page.locator('#hqChoices .btn.go').scrollIntoViewIfNeeded();
  await page.tap('#hqChoices .btn.go');
  await page.waitForFunction(() => window.__game?.match && window.__game.game.started, null, { timeout: 30000 });
  const now0 = await think(page);
  check(await g(() => window.__game.match.tactics === 'rush') && now0 === 'rush', `${label}: the match starts on Rush, and so does the enemy AI (${now0})`);

  // Pause: the same row, Rush lit; tap Defensive.
  await page.tap('#btnPause');
  await page.locator('#tac-mixed').scrollIntoViewIfNeeded();
  check(await page.isVisible('#tacticsBox') && (await lit('tac')).join() === 'rush', `${label}: Pause shows Enemy Tactics with Rush lit`);
  check(clean(await rects(KEYS.map(k => 'tac-' + k))), `${label}: in the Pause menu too, no overlaps, on screen`);
  await page.tap('#tac-defensive');
  await g(() => { window.__game.setUserPause(false); });
  const now1 = await think(page);
  const st = await g(() => ({ k: window.__game.match.tactics, store: localStorage.getItem('mechrts.tactics'), note: document.querySelector('#tacticsBox .diffNote').textContent }));
  check(st.k === 'defensive' && st.store === 'defensive' && now1 === 'defensive', `${label}: tap Defensive: the enemy switches (${now1}: "${st.note}")`);
  await page.tap('#btnPause');
  await page.locator('#tac-mixed').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(out, `tactics-${label}-pause.png`) });

  if (label === 'iPad') {
    // Mixed: its current pick and when it changes go into the save; loading brings them back.
    await page.tap('#tac-mixed');
    await g(() => window.__game.setUserPause(false));
    await think(page);
    const save = await g(() => window.__game.captureSave());
    const pick = save.ai?.mixedNow;
    check(save.match?.tactics === 'mixed' && pick && save.ai.mixedUntil > 500, `the saved game holds Mixed, now ${pick} until ${(save.ai?.mixedUntil / 60).toFixed(1)} min`);
    await g(() => { window.__game.match.tactics = 'aggressive'; localStorage.setItem('mechrts.tactics', 'aggressive'); window.__game.ai.mixedNow = null; });
    await g(s => window.__game.applySave(s), save);
    const back = await g(() => ({ k: window.__game.match.tactics, store: localStorage.getItem('mechrts.tactics'), now: window.__game.ai.mixedNow, until: window.__game.ai.mixedUntil }));
    check(back.k === 'mixed' && back.store === 'mixed' && back.now === pick && Math.abs(back.until - save.ai.mixedUntil) < 1, `loading it brings back Mixed (${back.now})`);
    delete save.match.tactics;
    await g(s => window.__game.applySave(s), save);
    check(await g(() => window.__game.match.tactics === 'cautious'), 'a save from before v99 loads as Cautious');
  }
  check(w.errors.length === 0, `${label}: no errors${w.errors.length ? ': ' + w.errors.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
}

// Sandbox: no match, so no tactics row in the Pause menu.
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  await page.goto(server.url + '?sandbox');
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  await page.evaluate(() => window.__game.setUserPause(true));
  check(!(await page.isVisible('#tacticsBox')), 'sandbox: no Enemy Tactics in the Pause menu');
  await ctx.close();
}

await browser.close();
await server.close();
done();
