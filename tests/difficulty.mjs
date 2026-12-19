// Enemy Difficulty in the Pause menu (v95): three buttons (Normal lit at first), a tap changes the live match's enemy
// income and Battle Value at once, the choice is remembered on the device for the next new game, and it goes into
// saved games and comes back on load. Fits on the iPad and on a phone. Not shown in the sandbox. No errors.
// Run: node tests/difficulty.mjs
import { serve, outDir, playwright, checker, watchPage, newGame, landNow } from './harness.mjs';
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
  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  await newGame(page);
  await landNow(page);
  await page.waitForFunction(() => window.__game?.match && window.__game.game.started, null, { timeout: 30000 });

  await page.tap('#btnPause');
  const vis = await page.isVisible('#diffBox') && await page.isVisible('#diff-normal') && await page.isVisible('#diff-expert');
  const lit = await g(() => ['normal', 'advanced', 'expert'].filter(k => document.getElementById('diff-' + k).classList.contains('on')));
  check(vis && lit.join() === 'normal', `${label}: Pause shows Enemy Difficulty with Normal lit (${lit})`);
  // All three inside the box, side by side, not overlapping each other or Resume.
  const boxes = await g(() => ['diff-normal', 'diff-advanced', 'diff-expert', 'btnResume'].map(id => document.getElementById(id).getBoundingClientRect()).map(r => ({ l: r.left, r: r.right, t: r.top, b: r.bottom })));
  const overlap = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  let clash = false; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (overlap(boxes[i], boxes[j])) clash = true;
  const vp = page.viewportSize();
  const inView = boxes.every(b => b.l >= 0 && b.r <= vp.width && b.t >= 0 && b.b <= vp.height);
  check(!clash && inView, `${label}: the buttons don't overlap and fit on screen (${vp.width}x${vp.height})`);
  await page.screenshot({ path: join(out, `difficulty-${label}.png`) });

  const before = await g(() => { const m = window.__game.match; return { inc: m.income(1), bv: m.bvCap(1), pinc: m.income(0), pbv: m.bvCap(0), held: m.held(1) }; });
  await page.tap('#diff-expert');
  const after = await g(() => { const m = window.__game.match; return { k: m.difficulty, inc: m.income(1), bv: m.bvCap(1), pinc: m.income(0), pbv: m.bvCap(0), held: m.held(1), store: localStorage.getItem('mechrts.difficulty'), on: document.getElementById('diff-expert').classList.contains('on'), note: document.querySelector('#diffBox .diffNote').textContent }; });
  const h = after.held;
  check(after.k === 'expert' && after.on && after.inc === before.inc + 2 + 2 * h && after.bv === before.bv + 2 + 2 * h && after.pinc === before.pinc && after.pbv === before.pbv,
    `${label}: tap Expert: enemy power ${before.inc} -> ${after.inc}/s, BV ${before.bv} -> ${after.bv} (holding ${h}); yours unchanged (${after.pinc}/s, ${after.pbv})`);
  check(after.store === 'expert', `${label}: remembered on the device ("${after.note}")`);
  await page.screenshot({ path: join(out, `difficulty-${label}-expert.png`) });

  if (label === 'iPad') {
    // Save -> load in a fresh match brings Expert back, even with the device set to Normal meanwhile.
    const save = await g(() => window.__game.captureSave());
    check(save.match?.difficulty === 'expert', 'the saved game holds the difficulty');
    await page.tap('#diff-normal');
    check(await g(() => window.__game.match.difficulty === 'normal' && localStorage.getItem('mechrts.difficulty') === 'normal'), 'back to Normal');
    await g(s => window.__game.applySave(s), save);
    const back = await g(() => ({ k: window.__game.match.difficulty, store: localStorage.getItem('mechrts.difficulty') }));
    check(back.k === 'expert' && back.store === 'expert', `loading the save brings back Expert (${back.k}, device ${back.store})`);
    // An old save without the field loads as Normal.
    delete save.match.difficulty;
    await g(s => window.__game.applySave(s), save);
    check(await g(() => window.__game.match.difficulty === 'normal'), 'a save from before v95 loads as Normal');
    // A new game starts with the device's choice.
    await page.tap('#diff-advanced');
    await page.goto(server.url);
    await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
    await newGame(page);
    await landNow(page);
    await page.waitForFunction(() => window.__game?.match && window.__game.game.started, null, { timeout: 30000 });
    check(await g(() => window.__game.match.difficulty === 'advanced'), 'a new game starts on the remembered setting (Advanced)');
  }
  check(w.errors.length === 0, `${label}: no errors${w.errors.length ? ': ' + w.errors.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
}

// Sandbox: no match, so no difficulty row.
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  await page.goto(server.url + '?sandbox');
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  await page.evaluate(() => window.__game.setUserPause(true));
  check(!(await page.isVisible('#diffBox')), 'sandbox: no Enemy Difficulty in the Pause menu');
  await ctx.close();
}

await browser.close();
await server.close();
done();
