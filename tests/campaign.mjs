// Campaign Mode (v127) in the browser: Campaign on the title screen -> New Campaign -> the planet (8 regions, the
// ones next to home ringed) -> Attack -> the battle on that region's random map; win with three survivors -> the
// debrief's tick boxes -> back on the planet with the region taken and the veterans on the roster -> the next battle:
// the veteran's card at the Mech Lab (its price, rank chevrons), built, comes out at its rank with its name, no card
// once fielded; Main Menu and Continue Game keep all that; lose with it killed -> it is gone from the roster.
// The planet screen fits on a phone too. No errors.
// Run: node tests/campaign.mjs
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
const g = (fn, arg) => page.evaluate(fn, arg);
const ready = () => page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
const camp = () => g(() => JSON.parse(localStorage.getItem('mechrts.campaign')));

await page.goto(server.url);
await ready();
await page.tap('#btnCampaign');
await page.waitForSelector('#btnCampNew', { state: 'visible' });
check(await page.isVisible('#cmine-human') && await page.isVisible('#cenemy-insectoid') && await page.isVisible('#cDiffNote') && !await page.isVisible('#cdiff-normal'), 'New Campaign: factions, and a note on the difficulty (no choice)');
await page.tap('#btnCampNew');
await page.waitForSelector('#planet', { state: 'visible' });
// (Small maps for the test: quicker to make.)
await g(() => { const c = JSON.parse(localStorage.getItem('mechrts.campaign')); for (const r of c.regions) r.size = 'small'; localStorage.setItem('mechrts.campaign', JSON.stringify(c)); window.__game.campaignScreen.show(); });
const p1 = await g(() => ({ regs: document.querySelectorAll('#planet [data-region]').length, mine: document.querySelectorAll('#planet .reg.mine').length, can: document.querySelectorAll('#planet .reg.can').length, pick: document.querySelectorAll('#planet .reg.pick').length,
  info: document.getElementById('campInfo').textContent, wide: document.documentElement.scrollWidth }));
check(p1.regs === 8 && p1.mine === 1 && p1.can >= 1 && p1.pick === 1, 'the planet: 8 regions, home, the ones next to it ringed, one picked', p1);
check(/Small map/.test(p1.info), 'picked region described', p1.info);
// (v134) The planet fills the screen as a quarter: its centre at the bottom left corner, its edge across most of it.
const q = await g(() => { const c = document.getElementById('planetDisc'), W = innerWidth, H = innerHeight;
  return { cx: +c.getAttribute('cx'), cy: +c.getAttribute('cy'), r: +c.getAttribute('r'), W, H, name: document.querySelector('.pvName')?.getBoundingClientRect().right }; });
check(q.cx < q.W * 0.1 && q.cy >= q.H && q.r > q.H * 0.7 && q.name > q.W * 0.9, 'the planet: a quarter from the bottom left, big; its name top right', q);
// (v135) One of David's planet images, one quarter of it, kept with the campaign; the image loads.
const art = await g(async () => { const im = document.getElementById('planetImg'), c = JSON.parse(localStorage.getItem('mechrts.campaign'));
  const res = await fetch(im.getAttribute('href')); return { href: im.getAttribute('href'), img: +im.dataset.img, quarter: +im.dataset.quarter, saved: c.art, ok: res.ok, type: res.headers.get('content-type') }; });
check(art.ok && /image/.test(art.type) && art.saved && art.saved.img === art.img && art.saved.quarter === art.quarter && art.quarter >= 0 && art.quarter < 4, 'the planet: a picture and a quarter of it, kept with the campaign', art);
await page.screenshot({ path: join(out, 'campaign-planet.png') });
// Tap a ringed region, then Attack.
const target = await g(() => +document.querySelector('#planet .reg.can:not(.pick)')?.dataset.region || +document.querySelector('#planet .reg.can').dataset.region);
await page.tap(`#planet [data-region="${target}"] .dot`);
check(await g(t => document.querySelector(`#planet [data-region="${t}"]`).classList.contains('pick'), target), 'tapping a ringed region picks it');
await page.tap('#btnCampAttack');
await page.waitForURL(/campaign=/, { timeout: 20000 });
await ready();
await landNow(page);
await page.waitForFunction(() => window.__game.game.started, null, { timeout: 60000 });
const b1 = await g(() => ({ ver: document.getElementById('ver').textContent, cb: window.__game.campaignBattle, size: window.__game.map.hf.size, ts: window.__game.map.meta.tileset }));
const c0 = await camp();
check(b1.cb?.region === target && b1.ver.includes(c0.regions[target].name), 'the battle for that region', b1.ver);
check(await g(() => window.__game.match.difficulty) === 'normal' && await g(() => getComputedStyle(document.getElementById('diffBox')).display) === 'none', 'first battle on Normal; no difficulty buttons in its Pause menu');
check(b1.size === 192 && b1.ts === c0.regions[target].tileset, "on the region's own map (size and tile set)", [b1.size, b1.ts]);
// Win, with three units that came through (one with kills) and an Engineer (not kept).
await g(() => {
  const G = window.__game, U = G.units, P = G.match.teams[0].hq;
  const a = U.spawn('assault', 0, P.x + 8, P.z - 20); U.setKills(a, 13, false);
  U.spawn('scout', 0, P.x - 8, P.z - 20); U.spawn('infantry', 0, P.x, P.z - 24);
  G.match.over = { winner: 0, time: G.match.time };
  G.campaignEnd(true);
});
await page.waitForSelector('#btnCampDone', { state: 'visible' });
const d1 = await g(() => ({ rows: document.querySelectorAll('#campKeep .ktick').length, ticked: document.querySelectorAll('#campKeep input:checked').length, title: document.getElementById('endTitle').textContent }));
check(d1.title === 'VICTORY' && d1.rows >= 4 && d1.ticked === d1.rows, 'the debrief lists the survivors, all ticked (room for them)', d1);
await page.screenshot({ path: join(out, 'campaign-debrief.png') });
// Untick all but the assault mech with 13 kills and one scout.
await g(() => {
  const U = window.__game.units.list;
  for (const l of document.querySelectorAll('#campKeep .ktick')) {
    const u = U.find(x => String(x.id) === l.dataset.key), cb = l.querySelector('input');
    const keep = (u.type === 'assault' && u.kills === 13) || u === U.find(x => x.type === 'scout' && x.team === 0 && x.alive);   // (the start army has its own Assault Mech)
    if (!keep) { cb.checked = false; cb.dispatchEvent(new Event('change')); }
  }
});
await page.tap('#btnCampDone');
await page.waitForURL(/planet/, { timeout: 20000 });
await ready();
await page.waitForSelector('#planet', { state: 'visible', timeout: 20000 });
const c1 = await camp();
check(c1.regions[target].owner === 0 && c1.wins === 1, 'back on the planet: the region is yours');
check(c1.roster.length === 2 && c1.roster.some(v => v.base === 'assault' && v.kills === 13), 'two veterans on the roster', c1.roster.map(v => `${v.base} ${v.kills}`));
await page.tap('#btnCampRoster');
check(await g(() => document.querySelectorAll('#campRoster .vrow').length) === 2, 'the roster lists them');
await page.screenshot({ path: join(out, 'campaign-roster.png') });

// The next battle: the veteran at the Mech Lab.
await page.tap('#btnCampAttack');
await page.waitForURL(/campaign=/, { timeout: 20000 });
await ready();
await landNow(page);
await page.waitForFunction(() => window.__game.game.started, null, { timeout: 60000 });
const vet = c1.roster.find(v => v.base === 'assault'), key = `assault:V${vet.id}:0`;
const r2 = await g(k => {
  const G = window.__game, P = G.match.teams[0].hq, cfg = G.config;
  G.match.teams[0].credits = 2000;
  const lab = G.units.addStructure('mechlab', 0, P.x + 20, P.z - 30);
  G.console.showProducer(lab);
  G.console.update(1);
  const c = document.querySelector(`#ctxCards .card[data-type="${k}"]`);
  return { card: !!c, shown: c && getComputedStyle(c).display !== 'none', cost: c?.querySelector('.cost').textContent, rk: c?.querySelector('.rk')?.textContent, nm: c?.querySelector('.nm').textContent, price: Math.round(cfg.UNIT_TYPES.assault.cost * 1.5) };
}, key);
check(r2.card && r2.shown && r2.cost === `⚡${r2.price}` && r2.rk === '▲▲', 'the veteran card at the Mech Lab: rank 2 price and chevrons', r2);
await page.screenshot({ path: join(out, 'campaign-vetcard.png') });
await page.tap(`#ctxCards .card[data-type="${key}"]`);
const r3 = await g(k => {
  const G = window.__game;
  G.step(G.config.UNIT_TYPES.assault.build + 1);
  G.console.update(1);
  const u = G.units.list.find(x => x.vkey === k);
  const c = document.querySelector(`#ctxCards .card[data-type="${k}"]`);
  return { u: u && { rank: u.rank, kills: u.kills, name: u.name, vet: u.vet }, hidden: getComputedStyle(c).display === 'none', again: G.match.enqueue(0, k) };
}, key);
check(r3.u && r3.u.rank === 2 && r3.u.kills === 13 && r3.u.name === vet.name && r3.u.vet === vet.id, 'built: comes out at its rank with its name', r3.u);
check(r3.hidden && r3.again === 'fielded', 'fielded: its card is gone', r3);
// Main Menu, then Continue Game: still the campaign battle, the veteran still fielded.
await g(() => window.__game.toMainMenu());
await page.waitForURL(u => !/campaign=/.test(u.toString()), { timeout: 60000 });
await ready();
await page.waitForFunction(() => !document.getElementById('btnContinue').classList.contains('dis'), null, { timeout: 20000 });
await page.tap('#btnContinue');
await page.waitForURL(/continue/, { timeout: 20000 });
await ready();
const r4 = await g(k => { const G = window.__game; return { cb: !!G.campaignBattle, out: G.match.vetOut(0, k), u: !!G.units.list.find(x => x.vkey === k && x.alive), ver: document.getElementById('ver').textContent }; }, key);
check(r4.cb && r4.out && r4.u, 'Continue Game: still the campaign battle, the veteran on the field', r4);
// Lose, with the veteran killed.
await g(k => { const G = window.__game, u = G.units.list.find(x => x.vkey === k); u.hp = 0; G.units.kill(u); G.match.over = { winner: 1, time: G.match.time }; G.campaignEnd(false); }, key);
await page.waitForSelector('#btnCampDone', { state: 'visible' });
const d2 = await g(() => ({ title: document.getElementById('endTitle').textContent, lost: document.querySelectorAll('#campLost .vrow').length,
  keep: [...document.querySelectorAll('#campKeep .ktick')].map(l => ({ key: l.dataset.key, on: l.querySelector('input').checked })), heads: [...document.querySelectorAll('#campKeep .cHead')].map(h => h.textContent) }));
check(d2.title === 'DEFEAT' && d2.lost === 1, 'the defeat debrief lists the veteran lost', d2);
check(d2.keep.length === 1 && d2.keep[0].key.startsWith('b') && d2.keep[0].on && d2.heads.includes('Did not fight'), 'v132: the veteran who sat it out is on the debrief to keep or dismiss (ticked)', d2);
await page.screenshot({ path: join(out, 'campaign-defeat.png') });
await page.tap('#btnCampDone');
await page.waitForURL(/planet/, { timeout: 20000 });
await ready();
const c2 = await camp();
check(c2.losses === 1 && !c2.roster.some(v => v.id === vet.id) && c2.roster.length === 1, 'the killed veteran is gone from the roster', c2.roster.map(v => v.base));
check(w.errors.length === 0, `no errors${w.errors.length ? ': ' + w.errors.slice(0, 3).join(' | ') : ''}`);
await ctx.close();

// The planet screen on a phone.
{
  const ctx2 = await browser.newContext({ ...devices['iPhone 13 landscape'] });
  const p = await ctx2.newPage();
  const w2 = watchPage(p, server.url);
  await p.goto(server.url);
  await p.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
  await p.tap('#btnCampaign');
  await p.tap('#btnCampNew');
  await p.waitForSelector('#planet', { state: 'visible' });
  const s = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth, svg: document.getElementById('planet').getBoundingClientRect().width }));
  check(s.wide <= p.viewportSize().width + 1 && s.svg > 150, 'phone: the planet fits', s);
  await p.screenshot({ path: join(out, 'campaign-phone.png') });
  await p.locator('#btnCampBack').scrollIntoViewIfNeeded();
  check(await p.isVisible('#btnCampAttack') && await p.isVisible('#btnCampBack'), 'phone: Attack and Back reachable');
  check(w2.errors.length === 0, `phone: no errors${w2.errors.length ? ': ' + w2.errors.slice(0, 3).join(' | ') : ''}`);
  await ctx2.close();
}
await browser.close();
await server.close();
done();
