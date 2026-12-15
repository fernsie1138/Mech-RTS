// The Mech Lab and Barracks menus (v52): tap your finished Mech Lab to design a mech variant (loadout, armour traded
// for weapon rating), Add Variant gives a build button "Light 20 PL"; its marks show next to its health bar;
// the Barracks menu designs a squad (soldiers carry the weapons, the rest unarmed); variants belong to one
// game (a saved game keeps them; a new game starts with the stock units only). Run: node tests/workshop.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const server = await serve();
const out = await outDir();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
page.setDefaultTimeout(120000);
const w = watchPage(page, server.url);
const g = fn => page.evaluate(fn);
const ready = async () => { await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 }); await g(() => window.__game.pause(true)); };
await page.goto(server.url + '?sandbox');
await ready();
await g(() => localStorage.removeItem('mechrts.variants'));
await page.reload();
await ready();

// A finished Mech Lab of yours, on screen: tap it.
const pt = await g(() => {
  const G = window.__game, lab = G.units.addStructure('mechlab', 0, 20, 30);
  G.nav.flush();
  G.rts.target.set(20, G.heightAt(20, 30), 30); G.rts.distance = 40; G.rts.update(0); G.render();
  const v = new G.THREE.Vector3(lab.x, lab.y + 2, lab.z).project(G.camera);
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
});
await page.touchscreen.tap(pt.x, pt.y);
await page.waitForTimeout(400);
// (v82: the tap shows its build buttons in the console; its Lab button opens the designer.)
check(await page.isVisible('#btnLab'), 'tapping your Mech Lab shows its build buttons and a Lab button');
await page.tap('#btnLab');
await page.waitForTimeout(300);
check(await page.isVisible('#workshop') && /Mech Lab/.test(await page.textContent('#workshop h2')), 'the Lab button opens its menu');
const bases = await g(() => [...document.querySelectorAll('#workshop [data-act="base"]')].map(b => b.textContent));
check(bases.join() === 'Light Mech,Medium Mech,Heavy Mech,Assault Mech', `with the four mechs only (${bases})`);
// Light Mech: off with the two 20mm, armour -1 (rating 5), a Pulse Laser (3) and a 20mm (2).
await page.tap('#workshop [data-act="base"][data-base="scout"]');
await page.tap('#workshop [data-act="rm"][data-i="0"]');
await page.tap('#workshop [data-act="rm"][data-i="0"]');
await page.tap('#workshop [data-act="armour"][data-d="-1"]');
const opts = await g(() => [...document.querySelector('#workshop select[data-act="addw"]').options].map(o => o.value).filter(Boolean));
check(opts.includes('laser') && opts.includes('rail') === false && !opts.includes('ac30') && !opts.includes('rifle'), `only vehicle weapons that fit are offered (rating 5: ${opts})`);
await page.selectOption('#workshop select[data-act="addw"]', 'laser');
await page.selectOption('#workshop select[data-act="addw"]', 'ac20');
const txt = await g(() => document.querySelector('#workshop .wedit').innerText);
check(/strength 65/.test(txt) && /weapon rating 5/.test(txt) && /used: 5 \/ 5/.test(txt), 'armour -1: strength 140 -> 65, weapon rating 4 -> 5, all used');
await page.screenshot({ path: join(out, 'workshop.png') });
await page.tap('#workshop [data-act="add"]');
const v = await g(() => { const G = window.__game, T = G.config.UNIT_TYPES['scout:A:0']; return { name: T?.name, lo: T?.loadout.join(), hp: T?.hp, card: document.querySelector('.card[data-type="scout:A:0"] .nm')?.textContent, msg: document.querySelector('#workshop .msg').textContent }; });
check(v.name === 'Light Mech 20 PL' && v.lo === 'laser,ac20' && v.hp === 65 && v.card === 'Light 20 PL', `Add Variant: "${v.name}" (${v.lo}, ${v.hp} strength) and a build button "${v.card}"`);
await page.tap('#workshop [data-act="close"]');

// Its letter next to the health bar.
const icon = await g(() => { const G = window.__game, u = G.units.spawn('scout:A:0', 0, 14, 24); G.units.stop([u]); G.render(); return { order: Object.keys(G.mechView.icons).filter(k => k === 'W20' || k === 'WPL').join(), n: G.mechView.icons.WPL?.count, n2: G.mechView.icons.W20?.count, a: !!G.mechView.icons.VA, w: u.weapons.map(wi => wi.id).join() }; });
check(icon.n === 1 && icon.n2 === 1 && icon.order === 'W20,WPL' && !icon.a && icon.w === 'laser,ac20', 'a Light Mech 20 PL shows "PL" and "20" by its health bar (no letter) and carries its weapons');
// The same weapons again (only the armour different): not saved (v88).
await g(() => window.__game.workshop.open('mechlab'));
await page.tap('#workshop [data-act="base"][data-base="scout"]');
await page.tap('#workshop [data-act="stock"]');
await page.tap('#workshop [data-act="rm"][data-i="0"]');
await page.tap('#workshop [data-act="armour"][data-d="-1"]');
await page.selectOption('#workshop select[data-act="addw"]', 'laser');
await page.tap('#workshop [data-act="add"]');
const dup = await g(() => ({ msg: document.querySelector('#workshop .msg').textContent, n: window.__game.config.UNIT_TYPES['scout:B:0'] ? 2 : 1 }));
check(dup.n === 1 && /Not saved/.test(dup.msg), `a duplicate isn't saved: "${dup.msg}"`);
await page.tap('#workshop [data-act="close"]');
await page.screenshot({ path: join(out, 'workshop-unit.png') });

// The Barracks: the squad, soldiers carrying the weapons.
await g(() => window.__game.workshop.open('barracks'));
const bb = await g(() => [...document.querySelectorAll('#workshop [data-act="base"]')].map(b => b.textContent).join());
check(/^Infantry,Mobile Inf/.test(bb), `the Barracks menu: the Infantry squad and Mobile Infantry (${bb})`);
const sq0 = await g(() => [...document.querySelectorAll('#workshop .sol')].map(e => e.textContent));
check(sq0.length === 5 && sq0.every(t => t === 'Assault Rifle'), 'stock: 5 soldiers with an Assault Rifle each');
for (let k = 0; k < 5; k++) await page.tap('#workshop [data-act="rm"][data-i="0"]');
await page.selectOption('#workshop select[data-act="addw"]', 'mortar');
const sq1 = await g(() => [...document.querySelectorAll('#workshop .sol')].map(e => e.textContent));
const opts2 = await g(() => [...document.querySelector('#workshop select[data-act="addw"]').options].map(o => o.value).filter(Boolean));
check(sq1.join() === 'Mortar,unarmed' && opts2.join() === 'rifle,etool', `a Mortar takes 4 soldiers, one is left unarmed (only a rifle or Entrenching Tools fit now: ${opts2})`);
await page.screenshot({ path: join(out, 'workshop-barracks.png') });
await page.tap('#workshop [data-act="add"]');
await page.tap('#workshop [data-act="close"]');
const icard = await g(() => document.querySelector('.card[data-type="infantry:A:0"] .nm')?.textContent);
check(icard === 'Infantry M', `the Mortar squad gets a build button named by its weapon, not a letter ("${icard}")`);

// Ambush: select the Mortar squad, tap Ambush: an "A" icon next to its "M".
await g(() => { const G = window.__game, u = G.units.spawn('infantry:A:0', 0, 26, 22); G.units.stop([u]); G.commander.setSelection([u]); G.step(0.05); });
await page.waitForTimeout(300);
check(await page.isVisible('#btnAmbush'), 'with Infantry selected there is an Ambush button');
await page.tap('#btnAmbush');
const amb = await g(() => { const G = window.__game, u = [...G.selected][0]; G.render(); return { a: u.ambush, hf: u.holdFire, icon: G.mechView.icons.AMB?.count, m: G.mechView.icons.WM?.count, va: G.mechView.icons.WPL?.count, on: document.getElementById('btnAmbush').classList.contains('on') }; });
check(amb.a && amb.hf && amb.icon === 1 && amb.on, 'tapped: the squad is in Ambush (holding fire), with a green "A" icon');
check(amb.m === 1 && amb.va === 1, 'the Mortar squad shows an "M" (its special weapon) instead of a letter; the Light Mech 20 PL still shows its "PL"');
await g(() => { const G = window.__game, u = [...G.selected][0]; G.rts.target.set(u.x, u.y, u.z); G.rts.distance = 22; G.rts.update(0); G.render(); });
await page.screenshot({ path: join(out, 'ambush.png') });

// Kept in a saved game, and on the device.
const back = await g(async () => { const G = window.__game, s = JSON.parse(JSON.stringify(await G.captureSave())); await G.applySave(s); return { amb: G.units.list.some(u => u.vkey === 'infantry:A:0' && u.ambush), v: s.variants[0].map(x => x.base + x.letter).join(), u: G.units.list.filter(u => u.vkey === 'scout:A:0').length, card: !!document.querySelector('.card[data-type="scout:A:0"]') }; });
check(back.v === 'scoutA,infantryA' && back.u === 1 && back.card && back.amb, `a saved game keeps the variants and units of them (${back.v})`);
await page.reload();
await ready();
const fresh = await g(() => ({ cards: [...document.querySelectorAll('.card[data-type]')].map(c => c.dataset.type).filter(t => t.includes(':')).length, types: Object.keys(window.__game.config.UNIT_TYPES).filter(k => k.endsWith(':0')).length }));
check(fresh.cards === 0 && fresh.types === 0, `a new game starts with the stock units only: no variant build buttons (${fresh.cards}, ${fresh.types} variant types)`);
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
