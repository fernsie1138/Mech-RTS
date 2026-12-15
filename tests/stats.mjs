// Dev stats editor test: open it from Dev, change stats through the inputs, and check they apply at once (to new
// and existing units), show on the build buttons, are remembered after a reload, and reset. No errors.
// Run: node tests/stats.mjs
import { serve, outDir, playwright, checker, watchPage, newGame } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
const g = fn => page.evaluate(fn);
const start = async () => {
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
  await newGame(page);
  await g(() => { const G = window.__game; G.pause(); G.ai.step = () => {}; });
};
// Type a value into the stats dialog's input for an id (e.g. 'scout.cost').
const setInput = async (id, v) => { const sel = `#statsDialog input[data-id="${id}"]`; await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); };

await page.goto(server.url);
await start();
await page.tap('#btnDev');
check(await page.isVisible('#btnStats'), 'Dev has a Stats button');
await page.tap('#btnStats');
check(await page.isVisible('#statsDialog'), 'it opens the unit stats dialog');
const cols = await g(() => [...document.querySelectorAll('#statsDialog table:first-of-type tr:first-child th')].map(t => t.textContent).filter(Boolean));
const rows = await g(() => [...document.querySelectorAll('#statsDialog table:first-of-type tr th:first-child')].map(t => t.textContent).filter(Boolean));
check(['Light', 'Medium', 'Heavy', 'Assault', 'Engineer', 'Turret', 'HQ'].every(c => cols.includes(c)), `columns for every unit (${cols.join(', ')})`);
check(['Cost (⚡)', 'Build time (s)', 'Speed', 'Strength (hp)', 'DPS', 'Weapon rating', 'Sight'].every(r => rows.includes(r)), `rows include cost, build time, speed, strength, DPS, weapon rating, sight (+ ${rows.length - 7} more)`);
await page.screenshot({ path: join(out, 'stats-dialog.png') });

// Change some stats.
const assault0 = await g(() => { const a = window.__game.units.list.find(u => u.team === 0 && u.type === 'assault'); return { hp: a.hp, max: a.maxHp }; });
await setInput('scout.cost', 55);
await setInput('scout.speed', 18);
await setInput('assault.hp', 720);
await setInput('weapon.c120.dmg', 300);
await setInput('scout.sight', 60);
await setInput('turret.cost', 99);
await setInput('economy.baseIncome', 12);
const r = await g(() => {
  const G = window.__game, C = G.config, a = G.units.list.find(u => u.team === 0 && u.type === 'assault'), s = G.units.list.find(u => u.team === 0 && u.type === 'scout');
  return { cost: C.UNIT_TYPES.scout.cost, card: document.querySelector('.card[data-type="scout"] .cost').textContent, speed: s.mover.speedMult * 9, sm: s.mover.speedMult,
    ahp: a.hp, amax: a.maxHp, tdmg: C.WEAPONS.c120.dmg, sight: C.UNIT_TYPES.scout.sight, turret: C.BUILD.turret.cost, turretBtn: document.querySelector('[data-build="turret"] .c').textContent, inc: G.match.income(0),
    mod: document.querySelectorAll('#statsDialog input.mod').length };
});
check(r.cost === 55 && r.card === '⚡55', `Scout cost changed to 55, and the build button shows it (${r.card})`);
check(Math.abs(r.speed - 18) < 1e-6, `Scouts already on the map move at the new speed (${r.speed.toFixed(1)})`);
check(r.amax === 720 && Math.abs(r.ahp / r.amax - assault0.hp / assault0.max) < 1e-9, `Assault strength 720: the one on the map now has ${r.ahp.toFixed(0)}/${r.amax}`);
check(r.tdmg === 300 && r.sight === 60 && r.turret === 99 && r.turretBtn === '⚡99', 'the 120mm Cannon\'s damage, Scout sight and the turret price change too');
check(r.inc === 12, `economy values change (income now +${r.inc}/s)`);
check(r.mod === 7, `changed values are highlighted (${r.mod})`);
const bad = await g(() => { const i = document.querySelector('#statsDialog input[data-id="scout.hp"]'); i.value = 'abc'; i.dispatchEvent(new Event('change', { bubbles: true })); return { v: i.value, hp: window.__game.config.UNIT_TYPES.scout.hp }; });
check(bad.hp === 140 && bad.v === '140', 'a value that isn\'t a number is ignored');
// A new Scout gets the new stats; queuing costs the new price.
const q = await g(() => { const G = window.__game, m = G.match; const h = G.match.teams[0].hq; outer: for (const d of [14, 17, 11]) for (let k = 0; k < 16; k++) { const x = h.x + Math.sin(k / 16 * Math.PI * 2) * d, z = h.z + Math.cos(k / 16 * Math.PI * 2) * d; if (G.construction.plan('mechlab', x, z, null, null, 0, 0)[0].ok) { G.units.addStructure('mechlab', 0, x, z); G.nav.flush(); break outer; } } const c0 = m.teams[0].credits; m.enqueue(0, 'scout'); return c0 - m.teams[0].credits; });
check(Math.abs(q - 55) < 1e-6, `building a Scout now costs ${q}`);
await page.tap('#statsDone');
check(!(await page.isVisible('#statsDialog')), 'Done closes it');

// Remembered after a reload; the new match uses them.
await page.reload();
await start();
const kept = await g(() => { const C = window.__game.config; return [C.UNIT_TYPES.scout.cost, C.UNIT_TYPES.assault.hp, C.WEAPONS.c120.dmg, window.__game.units.list.find(u => u.type === 'assault' && u.team === 0).maxHp, document.querySelector('.card[data-type="scout"] .cost').textContent]; });
check(kept[0] === 55 && kept[1] === 720 && kept[2] === 300 && kept[3] === 720 && kept[4] === '⚡55', `the changes are remembered after a reload (${kept.join(', ')})`);
// Loadouts: take a 20mm Autocannon off the Light Mech (its units on the map are re-armed); only weapons that fit
// its rating (4) are offered; remembered after a reload.
await page.tap('#btnDev');
await page.tap('#btnStats');
const lo0 = await g(() => document.querySelector('#statsLoadouts').innerText);
check(/Light\s+4 \/ 4[\s\S]*20mm Autocannon[\s\S]*Heavy\s+8 \/ 8[\s\S]*75mm MLRS Rack/.test(lo0), 'the Loadouts table lists each unit\'s weapons and rating used (Light 4 / 4, Heavy 8 / 8 ...)');
await page.tap('#statsLoadouts [data-rm="scout:0"]');
const lo1 = await g(() => ({ ids: window.__game.config.UNIT_TYPES.scout.loadout.join(), onMap: window.__game.units.list.filter(u => u.type === 'scout').map(u => u.weapons.length),
  offered: [...document.querySelector('#statsLoadouts select[data-add="scout"]').options].map(o => o.value).filter(Boolean) }));
check(lo1.ids === 'ac20' && lo1.onMap.every(n => n === 1) && lo1.offered.join() === 'ac20', `one taken off: Light Mechs on the map carry one now, and only a 20mm (size 2) fits the 2 left (${lo1.offered})`);
const ws = await g(() => [...document.querySelectorAll('#statsDialog table.weapons th')].map(t => t.textContent).join('|'));
check(/20mm Autocannon/.test(ws) && /155mm Howitzer/.test(ws) && /Assault Rifle/.test(ws), 'the Weapons table lists every weapon');
// Download spreadsheet (v116): every table as it stands, changes included, as a .csv.
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.tap('#statsSheet')]);
const csvPath = join(out, 'stats-download.csv');
await dl.saveAs(csvPath);
const csv = (await import('node:fs')).readFileSync(csvPath, 'utf8');
const L = csv.replace(/^\ufeff/, '').split(/\r\n/);
const row = (label, from = 0) => L.slice(from).find(l => l.split(',')[0] === label || l.split(',')[0] === `"${label}"`)?.split(',');
const head = L[1].split(','), ci = k => head.indexOf(k);
check(/\.csv$/.test(dl.suggestedFilename()) && csv.charCodeAt(0) === 0xfeff, `the button downloads ${dl.suggestedFilename()}`);
check(['Light', 'Heavy', 'Turret', 'HQ'].every(h => head.includes(h)) && head.some(h => /Drone/.test(h)), `a column per unit (${head.slice(1).join(', ')})`);
check(row('Cost (⚡)')?.[ci('Light')] === '55' && row('Strength (hp)')?.[ci('Heavy')] === '720', 'with the changed values (Light 55 ⚡, Heavy 720 hp)');
check(+row('DPS')?.[ci('Light')] > 0, `worked-out DPS too (Light ${row('DPS')?.[ci('Light')]})`);
const wi = L.indexOf('Weapons'), li = L.indexOf('Loadouts'), ei = L.indexOf('Economy');
check(wi > 0 && li > wi && L.indexOf('Engineer jobs') > li && L.indexOf('Rank') > li && ei > li, 'sections: units, Weapons, Loadouts, Engineer jobs, Rank, Economy');
check(/^Light,2 \/ 4[^,]*,20mm Autocannon$/.test(L[li + 1]), `loadouts as changed ("${L[li + 1]}")`);
check(row('Income per second', ei)?.[1] === '12', 'and the economy as changed (income 12)');
await page.tap('#statsDone');
await page.reload();
await start();
check(await g(() => window.__game.config.UNIT_TYPES.scout.loadout.join() === 'ac20' && window.__game.units.list.filter(u => u.type === 'scout').every(u => u.weapons.length === 1)), 'the loadout is remembered after a reload');
// Reset.
await page.tap('#btnDev');
await page.tap('#btnStats');
await page.tap('#statsReset');
check(await g(() => window.__game.config.UNIT_TYPES.scout.loadout.join() === 'ac20,ac20'), 'Reset to defaults puts the stock loadouts back');
const back = await g(() => { const C = window.__game.config; return [C.UNIT_TYPES.scout.cost, C.UNIT_TYPES.assault.hp, C.WEAPONS.c120.dmg, C.UNIT_TYPES.scout.sight, C.BUILD.turret.cost, C.ECONOMY.baseIncome, document.querySelectorAll('#statsDialog input.mod').length]; });
check(back.join() === '100,450,20,50,180,4,0', `Reset to defaults puts everything back (${back.join(', ')})`);

// On a phone (Mobile Mode) the dialog fits. (The iPad page is checked for errors and closed first: still rendering, it slowed the phone page past the wait.)
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await ctx.close();
const pctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
const pp = await pctx.newPage();
await pp.goto(server.url + '?sandbox');
await pp.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
await pp.evaluate(() => window.__game.statsEditor.open());
const fit = await pp.evaluate(() => { const r = document.querySelector('#statsDialog .box').getBoundingClientRect(), d = document.getElementById('statsDone').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && d.bottom <= innerHeight && d.right <= innerWidth; });
await pp.screenshot({ path: join(out, 'stats-phone.png'), timeout: 180000 });
check(fit, 'on a phone the stats dialog fits on screen (its table scrolls)');
await pctx.close();

await browser.close();
await server.close();
done();
