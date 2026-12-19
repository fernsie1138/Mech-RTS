// Retreat (v129) in the browser: a campaign battle with two veterans fielded -> Retreat (a tab, campaign only) ->
// tap the ground: the dropship is on its way (countdown), lands on open level ground -> Board Dropship sends a
// veteran and a scout aboard, a tap on the dropship sends an Infantry squad: they leave the field (no wrecks, no
// kills) -> a saved game keeps the dropship and who is aboard -> Launch (two taps) -> it takes off; the battle ends:
// RETREAT, the units aboard to keep, the veteran left behind lost -> the planet: the region still the enemy's, a loss,
// the roster as picked. Then the same region again: its craters, wrecks and ground pictures are still there.
// Not in a plain match. A phone: the Retreat tab fits. No errors.
// Run: node tests/retreat.mjs
import { serve, outDir, playwright, checker, watchPage, newGame, landNow } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
w.warnings = []; page.on('console', m => { if (m.type() === 'warning') w.warnings.push(m.text()); });
const g = (fn, arg) => page.evaluate(fn, arg);
const ready = () => page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
const camp = () => g(() => JSON.parse(localStorage.getItem('mechrts.campaign')));
const shown = sel => g(s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0; }, sel);
// Where a world point is on screen.
const onScreen = (x, z) => g(([x, z]) => {
  const G = window.__game, v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera), r = G.renderer.domElement.getBoundingClientRect();
  return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
}, [x, z]);
const look = (x, z, d = 70) => g(([x, z, d]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z), z); G.rts.distance = d; G.rts.update(0); G.render(); }, [x, z, d]);

// A plain match: no Retreat.
await page.goto(server.url);
await ready();
await newGame(page);
check(!await shown('#btnRetreat'), 'a plain match has no Retreat');

// A campaign with two veterans on the roster, small maps.
await g(() => localStorage.removeItem('mechrts.campaign'));
await page.goto(server.url);
await ready();
await page.tap('#btnCampaign');
await page.waitForSelector('#btnCampNew', { state: 'visible' });
await page.tap('#btnCampNew');
await page.waitForSelector('#planet', { state: 'visible' });
await g(() => {
  const c = JSON.parse(localStorage.getItem('mechrts.campaign'));
  for (const r of c.regions) r.size = 'small';
  c.roster = [{ id: 1, base: 'medium', loadout: ['c40', 'c40'], armour: 0, kills: 6, name: 'Ada Kerr', portrait: 3 },
    { id: 2, base: 'scout', loadout: ['ac20', 'ac20'], armour: 0, kills: 13, name: 'Bram Holt', portrait: 4 }];
  c.nextVet = 3;
  localStorage.setItem('mechrts.campaign', JSON.stringify(c));
  window.__game.campaignScreen.show();
});
const target = await g(() => +document.querySelector('#planet .reg.pick').dataset.region);
await page.tap('#btnCampAttack');
await page.waitForURL(/campaign=/, { timeout: 20000 });
await ready();
await landNow(page);
await page.waitForFunction(() => window.__game.game.started, null, { timeout: 60000 });
check(await shown('#btnRetreat') && await g(() => document.getElementById('btnRetreat').parentElement.id) === 'conTabs', 'a campaign battle: Retreat on the console tabs');
// The army: both veterans fielded, a scout and an Infantry squad near the HQ.
const army = await g(() => {
  const G = window.__game, U = G.units, P = G.match.teams[0].hq;
  const d = -Math.sign(P.z) || 1;
  const va = U.spawn('medium:V1:0', 0, P.x + 10, P.z + d * 22), vb = U.spawn('scout:V2:0', 0, P.x - 12, P.z + d * 22);
  const sc = U.spawn('scout', 0, P.x + 4, P.z + d * 26), inf = U.spawn('infantry', 0, P.x - 4, P.z + d * 26);
  // (The battlefield to remember: a few shell craters near the HQ.)
  const cx = P.x * 0.7 + 12, cz = P.z * 0.7;
  for (let k = 0; k < 4; k++) G.damage.explode(cx, cz + k * 3, 'shell');
  G.step(1);
  return { va: va.vet, vb: vb.vet, hx: P.x, hz: P.z, cx, cz, wrecks: U.wrecks.length, deaths: G.units.stats.kills };
});
check(army.va === 1 && army.vb === 2, 'the veterans are on the field', army);
// Retreat: tap the tab, then the ground in front of the HQ.
const spot = { x: army.hx * 0.6, z: army.hz * 0.45 };     // (toward the middle of the map from the HQ)
await look(spot.x, spot.z, 80);
await page.tap('#btnRetreat');
check(await g(() => window.__game.commander.placing) === 'dropship' && await shown('#buildhint'), 'Retreat: tap where it lands');
const sp = await onScreen(spot.x, spot.z);
await page.touchscreen.tap(sp.x, sp.y);
const s1 = await g(() => { const D = window.__game.dropship; return { hint: document.getElementById('buildhint').textContent, ban: document.getElementById('banner')?.textContent, state: D.state, x: D.x, z: D.z, ok: D.siteOk(D.x, D.z), txt: document.getElementById('btnRetreat').textContent }; });
check(s1.state === 'inbound' && s1.ok && Math.hypot(s1.x - spot.x, s1.z - spot.z) < 42, `the dropship is on its way, to open level ground near the spot (${JSON.stringify({ ...s1, spot })})`);
check(/^Dropship \d+s$/.test(s1.txt), 'the tab counts down', s1.txt);
await g(() => window.__game.step(9));
await look(s1.x, s1.z, 70);
await page.screenshot({ path: join(out, 'retreat-inbound.png') });
// It lands.
await g(() => window.__game.step(7));
check(await g(() => window.__game.dropship.state) === 'landed', 'it lands after its countdown');
check(/^Launch \(0\)$/.test(await g(() => document.getElementById('btnRetreat').textContent)), 'the tab reads Launch (0)');
// Board Dropship: the first veteran and the scout.
await g(() => { const G = window.__game, U = G.units.list; G.commander.setSelection(U.filter(u => u.team === 0 && (u.vkey === 'medium:V1:0' || (u.type === 'scout' && !u.vkey && u.alive))).slice(0, 2)); });
await g(() => window.__game.render());
check(await shown('#btnBoard'), 'Board Dropship shows for the selection');
await page.tap('#btnBoard');
// A tap on the dropship sends the Infantry squad.
await g(() => { const G = window.__game; G.commander.setSelection(G.units.list.filter(u => u.team === 0 && u.type === 'infantry' && u.alive).slice(-1)); });
const yaw = await g(() => window.__game.dropship.yaw);
const shipAt = await onScreen(s1.x + Math.sin(yaw) * 4, s1.z + Math.cos(yaw) * 4);      // (its nose: units walking to the ramp are under its middle)
await page.touchscreen.tap(shipAt.x, shipAt.y);
const sent = await g(() => window.__game.units.list.filter(u => u.boarding).length + window.__game.dropship.aboard.length);   // (on their way, or aboard already)
const infDbg = await g(() => { const G = window.__game, i = G.units.list.filter(u => u.team === 0 && u.type === 'infantry'); return JSON.stringify(i.map(u => [Math.round(u.x), Math.round(u.z), Math.round(u.hp), !!u.boarding, u.garrison])) + ' hq ' + Math.round(G.match.teams[0].hq.x) + ',' + Math.round(G.match.teams[0].hq.z) + ' ship ' + Math.round(G.dropship.x) + ',' + Math.round(G.dropship.z) + ' sel ' + G.selected.size; });
check(sent === 3, `three units on their way aboard (${sent}; infantry ${infDbg})`);
await g(() => { const G = window.__game; for (let k = 0; k < 60 && G.units.list.some(u => u.boarding); k++) G.step(1); });
const s2 = await g(() => {
  const G = window.__game, D = G.dropship, U = G.units;
  return { aboard: D.aboard.map(a => a.type + (a.vet ? ':V' + a.vet : '')), left: U.list.some(u => u.vkey === 'medium:V1:0'), wrecks: U.wrecks.length, kills: U.stats.kills, txt: document.getElementById('btnRetreat').textContent };
});
check(s2.aboard.length === 3 && s2.aboard.includes('medium:V1') && !s2.left, `they board and leave the field (${JSON.stringify(s2)})`);
check(s2.wrecks === army.wrecks && s2.kills === army.deaths, 'no wrecks, no kills for them', s2);
check(s2.txt === 'Launch (3)', 'Launch (3)', s2.txt);
await look(s1.x, s1.z, 45);
await page.screenshot({ path: join(out, 'retreat-landed.png') });
// A saved game keeps the dropship and who is aboard.
const sv = await g(async () => {
  const G = window.__game, save = await G.captureSave();
  G.dropship.state = null; G.dropship.aboard = [];
  await G.applySave(save);
  return { state: G.dropship.state, aboard: G.dropship.aboard.length, saved: !!save.dropship };
});
check(sv.saved && sv.state === 'landed' && sv.aboard === 3, 'a saved game keeps the dropship and its passengers', sv);
// Launch: one tap asks, the second goes.
await g(() => { window.__game.config.DROPSHIP.confirm = 60; });     // (the software renderer is slow between taps)
await page.tap('#btnRetreat');
check(await g(() => window.__game.dropship.state) === 'landed' && await g(() => document.getElementById('btnRetreat').textContent) === 'Confirm', 'one tap on Launch asks to confirm');
await page.tap('#btnRetreat');
check(await g(() => window.__game.dropship.state) === 'launch', 'the second takes off');
await g(() => window.__game.step(2.5));
await look(s1.x, s1.z, 80);
await page.screenshot({ path: join(out, 'retreat-launch.png') });
await g(() => window.__game.step(4));
await page.waitForSelector('#btnCampDone', { state: 'visible', timeout: 10000 });
const d = await g(() => ({ title: document.getElementById('endTitle').textContent, keep: [...document.querySelectorAll('#campKeep .ktick b')].map(b => b.textContent), lost: [...document.querySelectorAll('#campLost .vrow b')].map(b => b.textContent) }));
check(d.title === 'RETREAT' && d.keep.length === 3 && d.keep.includes('Ada Kerr'), 'the debrief: RETREAT, the three aboard to keep', d);
check(d.lost.length === 1 && d.lost[0] === 'Bram Holt', 'the veteran left behind is lost', d.lost);
await page.screenshot({ path: join(out, 'retreat-debrief.png') });
await page.tap('#btnCampDone');
await page.waitForURL(/planet/, { timeout: 20000 });
await ready();
const c = await camp();
check(c.regions[target].owner === 1 && c.losses === 1 && c.wins === 0, 'the region is still the enemy\'s: a loss', { owner: c.regions[target].owner, losses: c.losses });
check(c.roster.length === 3 && c.roster.some(v => v.id === 1 && v.name === 'Ada Kerr') && !c.roster.some(v => v.id === 2), 'the roster: the veteran who got away plus the two new ones; the one left behind gone', c.roster.map(v => `${v.id} ${v.base}`));

// The same region again: its battlefield as it was left.
await page.waitForSelector('#planet', { state: 'visible', timeout: 20000 });
await page.tap(`#planet [data-region="${target}"] .dot`);
await page.tap('#btnCampAttack');
await page.waitForURL(/campaign=/, { timeout: 20000 });
await ready();
await landNow(page);
await page.waitForFunction(() => window.__game.game.started, null, { timeout: 60000 });
const again = await g(async () => { const G = window.__game; const d = await new Promise(r => { const q = indexedDB.open('mechrts', 1); q.onsuccess = () => { const t = q.result.transaction('kv').objectStore('kv').getAllKeys(); t.onsuccess = () => r(t.result); }; }); return { keys: d, seed: G.campaignBattle.seed, decals: G.decals.log.length + G.decals.queue.length, wrecks: G.units.wrecks.length, dropship: G.dropship.state }; });
const depth = await g(([x, z]) => {
  const G = window.__game, hf = G.map.hf, V = hf.verts;
  let most = 0;
  for (let dz = -4; dz <= 14; dz += 0.5) for (let dx = -4; dx <= 4; dx += 0.5) {
    const i = hf.gx(x + dx), j = hf.gz(z + dz), k = Math.round(j) * V + Math.round(i);
    most = Math.max(most, G.pristine.h[k] - hf.h[k]);
  }
  return most;
}, [army.cx, army.cz]);
check(again.decals > 0 && again.dropship === null, `the same region again: the craters' pictures are still on the ground (${JSON.stringify(again)} ${w.warnings?.slice(-3)})`);
check(depth > 0.3, 'the craters are still dug into the ground', depth);
await look(army.cx, army.cz + 4, 45);
await page.screenshot({ path: join(out, 'retreat-scars.png') });
check(w.errors.length === 0, `no errors${w.errors.length ? ': ' + w.errors.slice(0, 3).join(' | ') : ''}`);
const url = page.url(), campText = await g(() => localStorage.getItem('mechrts.campaign'));
await ctx.close();

// A phone: the Retreat tab fits beside the others.
{
  const ctx2 = await browser.newContext({ ...devices['iPhone 13 landscape'] });
  await ctx2.addInitScript(t => { localStorage.setItem('mechrts.campaign', t); }, campText);
  const p = await ctx2.newPage();
  const w2 = watchPage(p, server.url);
  await p.goto(url);
  await landNow(p);
  await p.waitForFunction(() => window.__game?.ready && window.__game.game.started, null, { timeout: 120000 });
  const r = await p.evaluate(() => {
    const t = document.getElementById('conTabs').getBoundingClientRect(), b = document.getElementById('btnRetreat').getBoundingClientRect();
    return { inTabs: b.left >= t.left - 1 && b.right <= t.right + 1, right: t.right, vw: innerWidth, one: b.height < 30 };
  });
  check(r.inTabs && r.right < r.vw * 0.6 && r.one, `phone: the Retreat tab fits on the tabs (${JSON.stringify(r)})`);
  await p.screenshot({ path: join(out, 'retreat-phone.png') });
  check(w2.errors.length === 0, `phone: no errors${w2.errors.length ? ': ' + w2.errors.slice(0, 3).join(' | ') : ''}`);
  await ctx2.close();
}
await browser.close();
await server.close();
done();
