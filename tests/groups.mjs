// Groups and rank in the browser (v47): the group slots down the right side (tap an empty slot with units selected
// to make a group, tap a group to select it, tap again to go to it, hold to change it); rank chevrons over the
// health bar; groups, kills and rank kept in a saved game; Dev -> Stats has the rank numbers.
// Run: node tests/groups.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const server = await serve();
const out = await outDir();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.evaluate(() => window.__game.pause(true));
const g = fn => page.evaluate(fn);

check(await g(() => document.querySelectorAll('#groups .grp').length === 5 && [...document.querySelectorAll('#groups .grp')].every(b => b.getBoundingClientRect().left > innerWidth * 0.8)),
  'five group slots down the right side');
// Make group 1 from two units, group 2 from another.
const ids = await g(() => { const G = window.__game, mine = G.units.list.filter(u => u.team === 0 && !u.t.unarmed); G.commander.setSelection(mine.slice(0, 2)); return mine.map(u => u.id); });
await page.tap('#groups .grp[data-g="0"]');
await g(() => { const G = window.__game, u = G.units.list.filter(u => u.team === 0 && !u.t.unarmed)[2]; G.commander.setSelection([u]); });
await page.tap('#groups .grp[data-g="1"]');
const a = await g(() => ({ slots: window.__game.groups.slots.map(s => s.map(u => u.id)), n: [...document.querySelectorAll('#groups .grp .n')].map(e => e.textContent) }));
check(a.slots[0].length === 2 && a.slots[1].length === 1 && a.n[0] === '2' && a.n[1] === '1', `tapping an empty slot with units selected makes a group (sizes shown: ${a.n.join(',')})`);
// Tap group 1: selects it; tap again: the camera goes there.
await g(() => { const G = window.__game; G.commander.setSelection([]); G.rts.target.set(100, 0, 100); G.rts.update(0); });
await page.tap('#groups .grp[data-g="0"]');
const sel = await g(() => [...window.__game.selected].map(u => u.id).sort());
check(JSON.stringify(sel) === JSON.stringify([...a.slots[0]].sort()) && await g(() => document.querySelector('#groups .grp[data-g="0"]').classList.contains('on')), 'tapping a group selects its units (the slot lights up)');
await page.tap('#groups .grp[data-g="0"]');
const cam = await g(() => { const G = window.__game, s = G.groups.slots[0]; const x = s.reduce((a, u) => a + u.x, 0) / s.length, z = s.reduce((a, u) => a + u.z, 0) / s.length; return Math.hypot(G.rts.target.x - x, G.rts.target.z - z); });
check(cam < 1, 'tapping it again centres the camera on the group');
// Hold a slot: it becomes the selection.
await g(() => { const G = window.__game; G.commander.setSelection(G.units.list.filter(u => u.team === 0 && !u.t.unarmed).slice(0, 3)); });
const box = await page.locator('#groups .grp[data-g="1"]').boundingBox();
const cdp = await ctx.newCDPSession(page), pt = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
await page.waitForTimeout(900);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
check(await g(() => window.__game.groups.slots[1].length) === 3, 'holding a slot puts the selected units in it instead');
// A unit lost: the group shrinks.
await g(() => { const G = window.__game; G.damage.hitUnit(G.groups.slots[1][2], 1e6); G.step(0.1); });
check(await g(() => window.__game.groups.slots[1].length === 2 && document.querySelector('#groups .grp[data-g="1"] .n').textContent === '2'), 'a unit destroyed leaves its group');

// Rank chevrons and the selection info.
const r = await g(() => { const G = window.__game, u = G.groups.slots[0][0]; G.units.setKills(u, 12); G.commander.setSelection([u]); G.step(0.1); G.render();
  return { rank: u.rank, r2: G.mechView.icons.R2.count, r1: G.mechView.icons.R1.count, info: getComputedStyle(document.getElementById('selinfo')).display }; });
check(r.rank === 2 && r.r2 === 1 && r.r1 === 0, 'a rank 2 unit shows two chevrons over its health bar');
check(r.info === 'none', 'and no floating selection text (v82: the console\'s unit panels show it)');
await page.screenshot({ path: join(out, 'groups.png') });

// Saved and loaded: groups, kills and rank.
const keep = await g(() => { const G = window.__game; return { s: G.groups.slots.map(s => s.length), k: G.groups.slots[0][0].kills, hp: G.groups.slots[0][0].maxHp }; });
const res = await g(async () => { const G = window.__game, save = JSON.parse(JSON.stringify(await G.captureSave())); await G.applySave(save);
  const u = G.groups.slots[0][0]; return { s: G.groups.slots.map(s => s.length), k: u?.kills, rank: u?.rank, hp: u?.maxHp, dmg: u?.weapons[0].w.dmg, base: G.config.WEAPONS[u?.weapons[0].id]?.dmg }; });
check(JSON.stringify(res.s) === JSON.stringify(keep.s) && res.k === keep.k && res.rank === 2 && res.hp === keep.hp && res.dmg > res.base,
  `a saved game keeps groups (${res.s.join(',')}), kills (${res.k}) and rank (${res.rank}, damage ${res.base} -> ${res.dmg})`);

// Range circles: the Ranges button rings each of your units' weapon ranges (the selected ones, or all).
const rc = await g(() => { const G = window.__game, U = G.units; G.commander.setSelection([]); G.setRanges(false); G.render(); const off = G.mechView.rangeRings.count;
  document.getElementById('btnRanges').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); G.render();
  const mine = U.list.filter(u => u.alive && u.team === 0 && u.weapons.length), all = G.mechView.rangeRings.count;
  const h = U.spawn('assault', 0, -40, 40); G.commander.setSelection([h]); G.render();
  const one = G.mechView.rangeRings.count; G.setRanges(false); return { off, all, mine: mine.length, one }; });
check(rc.off === 0 && rc.all >= rc.mine && rc.one === 2, `Ranges: circles round all your units (${rc.all} for ${rc.mine}); a selected Heavy Mech alone: 2 (its range and minimum range)`);

// Dev -> Stats: the rank numbers.
await g(() => window.__game.statsEditor.open());
const st = await g(() => [...document.querySelectorAll('#statsDialog input[data-id^="rank."]')].map(i => [i.dataset.id, i.value]));
check(st.length === 11 && st.some(([k, v]) => k === 'rank.kills0' && v === '5') && st.some(([k, v]) => k === 'rank.dmg' && v === '0.1'), `Dev -> Stats lists the rank numbers (${st.length})`);
await g(() => window.__game.statsEditor.reset());
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
