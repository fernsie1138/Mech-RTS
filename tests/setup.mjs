// The one New Game screen (v115, ui/setup.js): your faction, the enemy's faction, the map (Random sizes, the map list,
// a map file), your HQ, Enemy Difficulty and Enemy Tactics, then Start. Fits on the iPad and on a phone (scrolls, no
// sideways overflow). Then a PFL game against the Insectoids: four squads of 6, no HQ model on your side, a flag on
// your HQ building, the Lab button and Infantry cards at it, Transfer HQ. No errors.
// Run: node tests/setup.mjs
import { serve, outDir, playwright, checker, watchPage, landNow } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const FK = ['human', 'galex', 'insectoid', 'pfl'];

for (const [label, dev] of [['iPad', 'iPad Pro 11 landscape'], ['phone', 'iPhone 13 landscape']]) {
  const ctx = await browser.newContext({ ...devices[dev] });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  const g = (fn, arg) => page.evaluate(fn, arg);
  const vp = page.viewportSize();
  const lit = p => g(([p, ks]) => ks.filter(k => document.getElementById(`${p}-${k}`)?.classList.contains('on')), [p, FK]);
  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  // (v136) The title screen: David's picture behind it, the heading top right, the buttons bottom right.
  const t = await g(() => { const ss = document.getElementById('startScreen'), b = s => document.querySelector(s).getBoundingClientRect();
    const h = b('#startScreen h1'), m = b('#titleMenu');
    return { home: ss.classList.contains('home'), bg: getComputedStyle(ss).backgroundImage, h1: [h.left, h.top, h.right], menu: [m.left, m.top, m.right, m.bottom], W: innerWidth, H: innerHeight }; });
  check(t.home && /title\.jpg/.test(t.bg) && t.h1[2] > t.W - 40 && t.h1[1] < 40 && t.menu[2] > t.W - 40 && t.menu[3] > t.H - 60 && t.menu[0] > t.W * 0.3,
    `title screen: picture, heading top right, buttons bottom right (${label})`, t);
  const titleBg = await g(() => fetch('assets/title.jpg').then(r => r.ok && r.headers.get('content-type')));
  check(/image/.test(titleBg || ''), `title picture loads (${label})`, titleBg);
  await page.tap('#btnStart');
  check(!(await g(() => document.getElementById('startScreen').classList.contains('home'))), `New Game: the usual panel, not the title layout (${label})`);
  await page.waitForSelector('#setupMenu #setMaps .btn.on', { state: 'visible', timeout: 40000 });
  const s = await g(() => ({
    title: getComputedStyle(document.getElementById('titleMenu')).display,
    ids: ['setMine', 'setEnemy', 'setMap', 'setHQ', 'setDiff', 'setTactics', 'btnSetupGo'].filter(id => document.getElementById(id)),
    names: [...document.querySelectorAll('#setMine .btn')].map(b => b.textContent),
    maps: document.querySelectorAll('#setMaps [data-map]').length, rnd: document.querySelectorAll('[data-rsize]').length,
    hqs: [...document.querySelectorAll('#hqChoices [data-hq]')].map(b => b.textContent),
    wide: document.documentElement.scrollWidth, diff: document.querySelectorAll('#setDiff .btn').length, tac: document.querySelectorAll('#setTactics .btn').length,
  }));
  check(s.title === 'none' && s.ids.length === 7, `${label}: one screen holds factions, map, HQ, difficulty, tactics and Start (${s.ids.join()})`);
  check(s.names.join() === 'UE,GalEx,Insectoids,PFL', `${label}: four factions (${s.names.join()})`);
  check(s.maps >= 1 && s.rnd === 4 && s.hqs.length === 2 && s.diff >= 3 && s.tac >= 5, `${label}: ${s.maps} maps, 4 random sizes, HQs ${s.hqs.join(' / ')}, ${s.diff} difficulty and ${s.tac} tactics buttons`);
  check(s.wide <= vp.width + 1, `${label}: nothing runs off the side (${s.wide} <= ${vp.width})`);
  check((await lit('mine')).join() === 'human' && (await lit('enemy')).length === 1, `${label}: UE lit for you, one enemy faction lit`);
  await page.screenshot({ path: join(out, `setup-${label}-top.png`) });
  // The enemy's Insectoids hide Enemy Tactics (their own strategies).
  await page.locator('#enemy-insectoid').scrollIntoViewIfNeeded();
  await page.tap('#enemy-insectoid');
  check(!await page.isVisible('#setTactics'), `${label}: Insectoid enemy: Enemy Tactics hidden`);
  await page.tap('#enemy-human');
  check(await page.isVisible('#setTactics'), `${label}: UE enemy: Enemy Tactics shown`);
  // Random Map: a size lights; then back to the map list's map.
  await page.locator('#rnd-large').scrollIntoViewIfNeeded();
  await page.tap('#rnd-large');
  check(await g(() => document.getElementById('rnd-large').classList.contains('on') && !document.querySelector('#setMaps .btn.on')), `${label}: Random Map Large picked`);
  await page.locator('#btnSetupGo').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(out, `setup-${label}-bottom.png`) });
  check(w.errors.length === 0, `${label}: no errors${w.errors.length ? ': ' + w.errors.slice(0, 3).join(' | ') : ''}`);
  if (label === 'phone') { await ctx.close(); continue; }

  // A PFL game against the Insectoids on the sample map: the page loads it (factions differ), then starts.
  await page.locator('#setMaps [data-map="sample"]').scrollIntoViewIfNeeded();
  await page.tap('#setMaps [data-map="sample"]');
  await page.locator('#mine-pfl').scrollIntoViewIfNeeded();
  await page.tap('#mine-pfl');
  await page.tap('#enemy-insectoid');
  await page.locator('#btnSetupGo').scrollIntoViewIfNeeded();
  await Promise.all([page.waitForURL(/start=1/, { timeout: 30000 }), page.tap('#btnSetupGo')]);
  await landNow(page);
  await page.waitForFunction(() => window.__game?.match && window.__game.game.started, null, { timeout: 60000 });
  const m = await g(() => {
    const G = window.__game, M = G.match, h = M.teams[0].hq, mine = G.units.list.filter(u => u.team === 0);
    return { f: M.factions.join(), hidden: !!h.hidden, alive: h.alive, bi: h.bi, squads: mine.map(u => u.type + (u.big ? '6' : '')).join(),
      soldiers: mine.map(u => u.soldiers).join(), hqStructs: G.units.structures.filter(s => s.type === 'hq').map(s => s.team).join(),
      store: [localStorage.getItem('mechrts.myFaction'), localStorage.getItem('mechrts.faction')].join() };
  });
  check(m.f === 'pfl,insectoid' && m.store === 'pfl,insectoid', `PFL against Insectoids, remembered (${m.f}; ${m.store})`);
  check(m.hidden && m.alive && m.bi >= 0 && m.hqStructs === '1', `your HQ is building ${m.bi} (no HQ structure of yours; HQ structures: team ${m.hqStructs})`);
  check(m.squads === 'infantry6,infantry6,infantry6,infantry6', `four squads of 6 (${m.squads}; soldiers ${m.soldiers})`);
  // The flag over it; the camera there.
  await g(() => { const G = window.__game, h = G.match.teams[0].hq; G.rts.target.set(h.x, h.y, h.z); G.rts.distance = 45; G.rts.update(0); });
  await page.waitForTimeout(1500);
  const flag = await g(() => { const f = window.__game.view.markers.hqFlag; return f && { vis: f.visible, x: f.position.x, z: f.position.z }; });
  const hq = await g(() => { const h = window.__game.match.teams[0].hq; return { x: h.x, z: h.z }; });
  check(flag?.vis && Math.hypot(flag.x - hq.x, flag.z - hq.z) < 8, `a flag stands on your HQ building (${flag && flag.x.toFixed(1)}, ${flag && flag.z.toFixed(1)})`);
  await page.screenshot({ path: join(out, 'setup-pfl-flag.png') });
  // Its panel: the Lab button and Infantry cards only.
  await g(() => { const G = window.__game; G.console.showProducer(G.match.teams[0].hq); });
  const panel = await g(() => ({ lab: getComputedStyle(document.getElementById('btnLab')).display !== 'none',
    cards: [...document.querySelectorAll('#ctxCards .card')].filter(c => c.style.display !== 'none').map(c => c.dataset.type || c.id).join() }));
  check(panel.lab && /infantry/.test(panel.cards) && !/scout|minf|builder/.test(panel.cards), `the HQ's panel: Lab button and Infantry cards only (${panel.cards})`);
  await page.screenshot({ path: join(out, 'setup-pfl-panel.png') });
  // Transfer HQ: a squad into another building, select it, the button shows.
  const tr = await g(() => {
    const G = window.__game, U = G.units, B = G.view.buildings, h = G.match.teams[0].hq;
    const bi = B.list.findIndex((b, i) => i !== h.bi && U.capacity(b));
    const sq = U.list.find(u => u.team === 0);
    if (bi < 0) return { bi };
    U.list.forEach(u => u.team === 0 && (u.selected = false));
    sq.garrison = bi; sq.mover && U.movers.remove?.(sq);
    G.selected.clear(); G.selected.add(sq);
    return { bi };
  });
  await page.waitForTimeout(800);
  const btn = await g(() => getComputedStyle(document.getElementById('btnTransfer')).display !== 'none');
  check(tr.bi >= 0 && btn, `Transfer HQ shows with a squad selected inside another building (${tr.bi})`);
  check(w.errors.length === 0, `${label} PFL game: no errors${w.errors.length ? ': ' + w.errors.slice(0, 3).join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
await server.close();
done();
