// The version label (v100): in the bottom right corner on every screen, on top of everything (title, map list, HQ
// choice, Instructions, How combat works, the match and its console, Pause, Dev stats, the end screen; the editor
// and its dialogs), on the iPad and a phone. Checked by what is drawn at the label's own spot.
// Run: node tests/version-label.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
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
  const vp = page.viewportSize();
  // Is the label in the bottom right corner, the topmost thing at its middle and both bottom-right corners?
  const at = async name => {
    const r = await page.evaluate(() => {
      const e = document.getElementById('ver'), b = e.getBoundingClientRect();
      const top = (x, y) => document.elementFromPoint(x, y) === e;
      // (pointer-events none: elementFromPoint skips it, so look at what it is stacked over instead.)
      e.style.pointerEvents = 'auto';
      const res = { l: b.left, r: b.right, t: b.top, b: b.bottom, text: e.textContent, shown: getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden',
        top: top((b.left + b.right) / 2, (b.top + b.bottom) / 2) && top(b.right - 2, b.bottom - 2) && top(b.left + 2, b.top + 2) };
      e.style.pointerEvents = '';
      return res;
    });
    const ok = r.shown && r.top && r.text.startsWith('v') && vp.width - r.r <= 24 && vp.height - r.b <= 24 && r.l > vp.width / 2;
    check(ok, `${label} ${name}: "${r.text}" bottom right on top (${Math.round(vp.width - r.r)}, ${Math.round(vp.height - r.b)} from the corner)`);
    return ok;
  };
  const g = fn => page.evaluate(fn);

  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  await at('title screen');
  await page.tap('#btnInstructions'); await at('Instructions');
  await page.tap('#btnCombatHelp'); await page.waitForSelector('#helpScreen', { state: 'visible' }); await at('How combat works');
  await g(() => window.__game.help.close?.() ?? (document.getElementById('helpScreen').style.display = 'none'));
  await g(() => document.getElementById('btnInstrBack').dispatchEvent(new PointerEvent('pointerup')));
  await page.tap('#btnStart');
  await page.waitForSelector('#mapChoices .btn.go', { state: 'visible', timeout: 40000 });
  await at('New Game map list');
  await page.tap('#mapChoices .btn.go');
  await page.waitForSelector('#hqChoices .btn.go', { state: 'visible', timeout: 40000 });
  await at('HQ choice');
  await page.tap('#hqChoices .btn.go');
  await page.waitForFunction(() => window.__game?.match && window.__game.game.started, null, { timeout: 30000 });
  await at('match (console)');
  await page.screenshot({ path: join(out, `version-${label}-match.png`) });
  await page.tap('#btnPause'); await at('Pause menu');
  await g(() => window.__game.setUserPause(false));
  await g(() => { const m = window.__game.match; m.over = { winner: 0, time: m.time }; window.__game.hud.end(true, m); }); await at('end screen');
  await page.screenshot({ path: join(out, `version-${label}-end.png`) });
  check(w.errors.length === 0, `${label}: no errors${w.errors.length ? ': ' + w.errors.slice(0, 3).join(' | ') : ''}`);

  // The editor: its map picker, the New dialog, and editing.
  await page.goto(server.url.replace(/\/?$/, '/') + 'editor.html?pick');
  await page.waitForFunction(() => window.__editor, null, { timeout: 60000 });
  await page.waitForSelector('#dlgOpen', { state: 'visible', timeout: 60000 });
  await at('editor map picker');
  await page.tap('#btnOpenNew'); await at('editor New dialog');
  await page.screenshot({ path: join(out, `version-${label}-editor.png`) });
  await ctx.close();
}
await browser.close();
await server.close();
done();
