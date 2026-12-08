// The command console (v80, Testing Area only): one military-metal panel along the bottom of the screen. Minimap on
// the left with Pause / Ranges / Nav / FPS on tabs above it, a 3 x 4 grid of command buttons (only those the selection
// can use), and an empty context area. Checks the layout, that nothing overlaps it, that the buttons still work,
// on an iPad and on a phone (Mobile Mode), and that the normal game is unchanged. Screenshots. No errors.
// Run: node tests/console.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const layout = () => {
  const r = id => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
    return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height, vis: cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 0 }; };
  const con = r('console'), ids = ['minimap', 'conTabs', 'btnPause', 'btnRanges', 'btnNav', 'btnDebug', 'cmdGrid', 'ctxArea', 'conCmds'];
  const o = { W: innerWidth, H: innerHeight, con }; for (const id of ids) o[id] = r(id);
  o.parent = { minimap: document.getElementById('minimap').parentElement.id, pause: document.getElementById('btnPause').parentElement.id, defend: document.getElementById('btnDefend').parentElement.id };
  o.cmds = [...document.querySelectorAll('#cmdGrid .btn')].filter(e => getComputedStyle(e).display !== 'none').map(e => { const b = e.getBoundingClientRect(); return { id: e.id, t: e.textContent, x: b.left, y: b.top, r: b.right, b: b.bottom, sw: e.scrollWidth, cw: e.clientWidth }; });
  // other HUD items that must stay clear of the console
  o.others = ['fire', 'build', 'groups', 'res', 'topright', 'selinfo', 'placebar', 'buildpanel'].map(id => ({ id, ...r(id) })).filter(e => e.vis);
  return o;
};
const over = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;

async function run(name, device, mobile) {
  const ctx = await browser.newContext({ ...devices[device] });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  await page.goto(server.url + `?map=@testarea&start=1&hq=0&fog=0${mobile ? '&mobile=1' : ''}`);
  await page.waitForFunction(() => window.__game?.ready && window.__game.match, null, { timeout: 60000 });
  if (mobile) await page.evaluate(() => { if (!document.body.classList.contains('mobile')) document.getElementById('btnMobile')?.dispatchEvent(new PointerEvent('pointerup')); });
  const spot = await page.evaluate(async () => {
    const G = window.__game; G.ai.step = () => {}; G.setFog(false);
    const hq = G.match.teams[0].hq, x = hq.x * 0.5, z = hq.z * 0.5;
    const us = ['medium', 'titan', 'artillery', 'infantry'].map((t, k) => G.units.spawn(t, 0, x - 8 + k * 6, z));
    G.rts.target.set(x, G.heightAt(x, z), z); G.rts.distance = 45; G.rts.pitch = 0.8; G.rts.update(0);
    return { x, z, ids: us.map(u => G.units.list.indexOf(u)) };
  });
  const sel = async types => { await page.evaluate(types => { const G = window.__game; G.commander.setSelection(G.units.list.filter(u => u.team === 0 && types.includes(u.type) && !u.isStructure)); }, types); await page.waitForTimeout(500); };
  await sel(['medium', 'titan']);
  const L = await page.evaluate(layout);
  const tag = `[${name}]`;
  check(L.con?.vis && Math.abs(L.con.b - L.H) < 1 && L.con.x <= 0.5 && Math.abs(L.con.r - L.W) < 1, `${tag} the console runs along the whole bottom (${Math.round(L.con.w)} x ${Math.round(L.con.h)} of ${L.W} x ${L.H})`);
  check(L.con.h < L.H * (mobile ? 0.36 : 0.26), `${tag} it takes ${Math.round(100 * L.con.h / L.H)}% of the screen's height`);
  check(L.parent.minimap === 'conMap' && L.minimap.x < L.cmdGrid.x && L.cmdGrid.r < L.ctxArea.x, `${tag} minimap on the left, then the command grid, then the context area`);
  check(Math.abs(L.minimap.w - L.minimap.h) < 1.5, `${tag} the minimap is square (${Math.round(L.minimap.w)} px)`);
  const tabs = ['btnPause', 'btnRanges', 'btnNav', 'btnDebug'].map(id => L[id]);
  check(L.parent.pause === 'conTabs' && tabs.every(t => t.vis && t.b <= L.con.y + 1 && t.x >= L.minimap.x - 12 && t.r < L.cmdGrid.r) && tabs.every((t, i) => !i || t.x >= tabs[i - 1].r - 0.5),
    `${tag} Pause, Ranges, Nav, FPS sit in a row above the minimap (left end of the console)`);
  check(L.ctxArea.w > L.W * (mobile ? 0.15 : 0.4), `${tag} the context area is big (${Math.round(L.ctxArea.w)} px wide)`);
  const cmdNames = L.cmds.map(c => c.t);
  check(L.parent.defend === 'cmdGrid' && ['Move', 'Stop', 'Defend', 'Hold Fire'].every(t => cmdNames.includes(t)) && !cmdNames.includes('Deploy') && !cmdNames.includes('Ambush'), `${tag} mechs selected: ${cmdNames.join(', ')}`);
  const inGrid = L.cmds.every(c => c.x >= L.conCmds.x && c.r <= L.conCmds.r + 0.5 && c.y >= L.conCmds.y && c.b <= L.conCmds.b + 0.5);
  const noOverlap = L.cmds.every((a, i) => L.cmds.every((b, j) => i === j || !over(a, b)));
  check(inGrid && noOverlap && L.cmds.every(c => c.sw <= c.cw + 1), `${tag} the buttons fit their cells, no overlaps, labels fit`);
  const hits = L.others.filter(e => over(e, L.con) || over(e, L.conTabs));
  check(!hits.length, `${tag} nothing else on the HUD overlaps the console${hits.length ? ': ' + hits.map(h => h.id).join(', ') : ''}`);
  const pairs = L.others.flatMap((a, i) => L.others.slice(i + 1).filter(b => over(a, b) && a.id !== 'selinfo' && b.id !== 'selinfo').map(b => a.id + '/' + b.id));
  check(!pairs.length, `${tag} the rest of the HUD doesn't overlap itself${pairs.length ? ': ' + pairs.join(', ') : ''}`);
  await page.screenshot({ path: join(out, `console-${name}-mechs.png`) });

  await sel(['artillery']);
  const A = await page.evaluate(layout);
  check(['Deploy', 'Smoke'].every(t => A.cmds.some(c => c.t.startsWith(t))), `${tag} Artillery: ${A.cmds.map(c => c.t).join(', ')}`);
  await sel(['infantry']);
  const I = await page.evaluate(layout);
  check(['Ambush', 'Resupply'].every(t => I.cmds.some(c => c.t === t)) && I.cmds.length <= 12, `${tag} Infantry: ${I.cmds.map(c => c.t).join(', ')}`);
  await page.screenshot({ path: join(out, `console-${name}-infantry.png`) });

  // The buttons still work where they are now.
  const act = await page.evaluate(async () => {
    const G = window.__game, up = id => document.getElementById(id).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    const r = {};
    up('btnRanges'); r.ranges = G.mechView.showRanges; up('btnRanges');
    up('btnDefend'); await new Promise(f => setTimeout(f, 50)); r.defend = [...G.selected].some(u => u.defend || u.stance === 'defend' || document.getElementById('btnDefend').classList.contains('on'));
    up('btnPause'); r.paused = document.getElementById('btnPause').classList.contains('on'); up('btnPause');
    return r;
  });
  check(act.ranges && act.paused, `${tag} Ranges and Pause work from the console (${JSON.stringify(act)})`);
  // Minimap tap still jumps the camera.
  const before = await page.evaluate(() => window.__game.rts.target.x);
  const mm = L.minimap; await page.mouse.click(mm.x + mm.w * 0.8, mm.y + mm.h * 0.2);
  const after = await page.evaluate(() => window.__game.rts.target.x);
  check(Math.abs(after - before) > 5, `${tag} a tap on the minimap moves the camera (${before.toFixed(0)} -> ${after.toFixed(0)})`);
  // Dev open: its tools sit above the console.
  await page.evaluate(() => document.getElementById('btnDev').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
  await page.waitForTimeout(300);
  const D = await page.evaluate(layout);
  const fire = D.others.find(e => e.id === 'fire');
  const fx = D.others.filter(e => e.id !== 'fire' && e.id !== 'selinfo' && fire && over(e, fire)).map(e => e.id);
  check(fire && fire.b <= D.con.y + 0.5 && fire.b <= D.conTabs.b + 0.5 && !fx.length, `${tag} Dev tools open above the console, clear of the rest${fx.length ? ' (over ' + fx.join(', ') + ')' : ''}`);
  await page.screenshot({ path: join(out, `console-${name}-dev.png`) });
  check(!w.errors.length, `${tag} no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
  await ctx.close();
}

await run('ipad', 'iPad Pro 11 landscape', false);
await run('phone', 'iPhone 13 landscape', true);

// The normal game is unchanged: no console, the old bottom bar and minimap.
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  await page.goto(server.url + '?map=sample&start=1&hq=0&fog=0');
  await page.waitForFunction(() => window.__game?.ready && window.__game.match, null, { timeout: 60000 });
  const n = await page.evaluate(() => ({ con: !!document.getElementById('console'), mm: document.getElementById('minimap').parentElement === document.body, pause: document.getElementById('btnPause').parentElement.id }));
  check(!n.con && n.mm && n.pause === 'topright', `the real game keeps its old HUD (${JSON.stringify(n)})`);
  await ctx.close();
}
await browser.close(); await server.close();
done();
