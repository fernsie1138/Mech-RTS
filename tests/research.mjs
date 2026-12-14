// v86: the Engineer's new model, and the Research Lab: locked until a Mech Lab and Barracks stand, put up by an
// Engineer (1200 power, 50 s), its research in the console (Infantry Squad Size, each mech's Weapon and Engine
// Upgrades), what each does, losing the lab, and saved games. Screenshots. No errors.
// Run: node tests/research.mjs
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
const COSTS = { squad6: 750 }, G_COST = id => COSTS[id] ?? (id.startsWith('weapon') ? 1200 : 1000);

await page.goto(server.url + '?map=sample&fog=0');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 40000 });
await newGame(page);
await page.waitForFunction(() => window.__game?.match && Object.values(window.__game.mechView.models).every(m => m.ready), null, { timeout: 60000 });

// ---------- the Engineer's model ----------
const eng = await g(() => {
  const G = window.__game, THREE = G.THREE; G.pause(); G.ai.step = () => {};
  const u = G.units.list.find(u => u.team === 0 && u.type === 'builder'), mv = G.mechView.models.builder;
  G.rts.target.set(u.x, u.y, u.z); G.rts.distance = 18; G.rts.update(0); G.render();
  const m = new THREE.Matrix4(), all = new THREE.Box3();
  for (const mesh of Object.values(mv.meshes)) for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); const b = mesh.geometry.boundingBox.clone().applyMatrix4(m); if (b.getCenter(new THREE.Vector3()).distanceTo(new THREE.Vector3(u.x, u.y, u.z)) < 4) all.union(b); }
  const foot = () => { mv.meshes.foot0.getMatrixAt(0, m); return new THREE.Vector3().applyMatrix4(m); };
  const f0 = foot().clone();
  G.units.order([u], 'move', u.x + 10, u.z); G.step(0.5); G.render();
  return { parts: Object.keys(mv.meshes).length, count: mv.meshes.body.count, h: all.max.y - all.min.y, want: u.height, footY: all.min.y - u.y, moved: f0.distanceTo(foot()) };
});
check(eng.parts === 11 && eng.count >= 1, `the Engineer is drawn with its new model (${eng.parts} parts, ${eng.count} drawn)`);
check(Math.abs(eng.h - eng.want) < eng.want * 0.15 && Math.abs(eng.footY) < 0.3, `the right size (${eng.h.toFixed(2)} tall, unit ${eng.want.toFixed(2)}), feet on the ground (${eng.footY.toFixed(2)})`);
check(eng.moved > 0.05, `its legs walk (${eng.moved.toFixed(2)})`);
await page.screenshot({ path: join(out, 'research-engineer.png') });

// ---------- locked until a Mech Lab and Barracks stand ----------
const spot = kind => g(new Function(`
  const G = window.__game, hq = G.match.teams[0].hq, kind = ${JSON.stringify(kind)};
  for (let r = 22; r < 80; r += 4) for (let k = 0; k < 24; k++) {
    const a = k / 24 * Math.PI * 2, x = hq.x + Math.sin(a) * r, z = hq.z + Math.cos(a) * r;
    if (G.construction.plan(kind, x, z, null, null, 0, 0)[0].ok) return { x, z };
  }
  return null;`));
const locked = await g(() => {
  const G = window.__game, u = G.units.list.find(u => u.team === 0 && u.type === 'builder');
  G.selected.clear(); G.selected.add(u); G.commander.onSelect?.(); G.match.teams[0].credits = 2000; G.render();
  G.step(0.05);
  const btn = document.querySelector('[data-build="reslab"]');
  return { missing: G.construction.missing('reslab', 0), shown: !!btn.offsetParent, text: btn.textContent, locked: btn.classList.contains('nobuilding'),
    order: G.construction.order([u], [{ kind: 'reslab', x: 0, z: 0, ok: true }]).refused, credits: G.match.teams[0].credits };
});
check(locked.shown && /Research Lab/.test(locked.text) && /1200/.test(locked.text) && /50 s/.test(locked.text), `the Engineer's build items include the Research Lab ("${locked.text.replace(/\s+/g, ' ').trim()}")`);
check(locked.locked && locked.missing.join() === 'mechlab,barracks', `locked without a Mech Lab and Barracks (missing ${locked.missing.join(', ')})`);
check(locked.order === 'needs' && locked.credits === 2000, `an order is refused ("${locked.order}"), nothing paid`);
await page.screenshot({ path: join(out, 'research-locked.png') });

const lab = await spot('mechlab');
await g(new Function(`const G = window.__game; G.units.addStructure('mechlab', 0, ${lab.x}, ${lab.z}, 1); G.step(0.05);`));
const half = await g(() => window.__game.construction.missing('reslab', 0));
check(half.join() === 'barracks', `with just a Mech Lab it still needs Barracks (${half.join()})`);
const bar = await spot('barracks');
await g(new Function(`const G = window.__game; G.units.addStructure('barracks', 0, ${bar.x}, ${bar.z}, 1); G.step(0.05); G.render();`));
const open = await g(() => {
  const G = window.__game, btn = document.querySelector('[data-build="reslab"]');
  return { missing: G.construction.missing('reslab', 0), locked: btn.classList.contains('nobuilding') };
});
check(!open.missing.length && !open.locked, 'with both standing it is unlocked');

// ---------- an Engineer puts it up: 1200 power, 50 s ----------
const rs = await spot('reslab');
const built = await g(new Function(`
  const G = window.__game, u = G.units.list.find(u => u.team === 0 && u.type === 'builder');
  const plan = G.construction.plan('reslab', ${rs.x}, ${rs.z}, null, null, 0, 0);
  const r = G.construction.order([u], plan), paid = 2000 - G.match.teams[0].credits;
  let t = 0; const j = r.jobs[0];
  while (!j.done && t < 400) { G.step(1); t++; }
  const h = G.units.structures.find(s => s.type === 'reslab' && s.team === 0);
  return { refused: r.refused, paid, done: j.done, t, built: h?.built, work: G.config.BUILD.reslab.work };`));
check(built.paid === 1200 && built.done && built.built === 1, `an Engineer builds it: ⚡${built.paid} paid, finished after ${built.t} s (work ${built.work} s plus the walk)`);

// The lab drawn with its model; a tap on it shows its research in the console.
const shown = await g(() => {
  const G = window.__game, h = G.units.structures.find(s => s.type === 'reslab' && s.team === 0);
  G.selected.clear(); G.commander.onSelect?.();
  G.rts.target.set(h.x, h.y, h.z); G.rts.distance = 55; G.rts.update(0); G.render();
  G.console.showProducer(h); G.console.update(1); G.render();
  const cards = [...document.querySelectorAll('#ctxCards .rcard')].filter(c => c.offsetParent);
  return { drawn: G.mechView.models.reslab.meshes.main.count, title: document.querySelector('#ctxProd .ttl').textContent,
    cards: cards.map(c => c.dataset.research), text: cards.map(c => c.title + ': ' + c.textContent.replace(/\s+/g, ' ').trim()),
    units: [...document.querySelectorAll('#ctxCards .card[data-type]')].filter(c => c.offsetParent).length,
    lab: !!document.getElementById('btnLab').offsetParent };
});
check(shown.drawn >= 1, 'the Research Lab is drawn with its model');
check(shown.title === 'Research Lab' && shown.cards.length === 10 && !shown.units && !shown.lab, `a tap on it shows its research (${shown.cards.length} cards, no unit buttons, no Lab button)`);
const txt = id => shown.text[shown.cards.indexOf(id)] || '';
check(/Infantry Squad Size/.test(txt('squad6')) && /750/.test(txt('squad6')) && /40 s/.test(txt('squad6')), `"${txt('squad6')}"`);
check(/Light Mech Weapon Upgrade/.test(txt('weapon:scout')) && /1200/.test(txt('weapon:scout')) && /60 s/.test(txt('weapon:scout')) && /rating \+1/.test(txt('weapon:scout')), `"${txt('weapon:scout')}"`);
check(/Assault Mech Engine Upgrade/.test(txt('engine:titan')) && /1000/.test(txt('engine:titan')) && /60 s/.test(txt('engine:titan')) && /speed \+1/.test(txt('engine:titan')), `"${txt('engine:titan')}"`);
check(['scout', 'medium', 'assault', 'titan'].every(k => shown.cards.includes('weapon:' + k) && shown.cards.includes('engine:' + k)), 'a Weapon and an Engine Upgrade for every mech');
await page.waitForTimeout(600);
await g(() => { window.__game.console.update(1); window.__game.render(); });
await page.screenshot({ path: join(out, 'research-lab.png') });

// ---------- Infantry Squad Size ----------
const sq = await g(() => {
  const G = window.__game, hq = G.match.teams[0].hq, T = G.match.teams[0];
  T.credits = 2000;
  const old = G.units.spawn('infantry', 0, hq.x + 60, hq.z + 60);
  document.querySelector('.rcard[data-research="squad6"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  document.querySelector('.rcard[data-research="squad6"]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  const paid = 2000 - T.credits, again = G.match.research(0, 'squad6');
  G.step(20); G.console.update(1);
  const mid = { pr: G.match.progress(0, 'squad6'), q: document.querySelector('.rcard[data-research="squad6"] .q').textContent };
  G.step(21); G.console.update(1);
  const fresh = G.units.spawn('infantry', 0, hq.x + 30, hq.z + 30);
  const r = { paid, again, mid, done: G.match.research(0, 'squad6'), tick: document.querySelector('.rcard[data-research="squad6"] .q').textContent,
    fresh: { squad: fresh.t.squad, hp: fresh.hp, max: fresh.maxHp, soldiers: fresh.soldiers, rifles: fresh.weapons.filter(w => w.id === 'rifle').length, rating: fresh.t.weaponRating },
    old: { squad: old.t.squad, max: old.maxHp, soldiers: old.soldiers, guns: old.weapons.length } };
  // The old squad resupplies at the HQ: it takes the bigger squad there and fills it up.
  G.units.resupply([old]);
  let t = 0; while (old.soldiers < 6 && t < 200) { G.step(1); t++; }
  r.after = { squad: old.t.squad, max: old.maxHp, soldiers: old.soldiers, guns: old.weapons.length, t, big: old.big };
  return r;
});
check(sq.paid === 750 && sq.again === 'queued', `tapping Infantry Squad Size researches it: ⚡${sq.paid} paid; tapping again: "${sq.again}"`);
check(sq.mid.pr > 0.45 && sq.mid.pr < 0.55 && /%/.test(sq.mid.q), `half way after 20 s (${(sq.mid.pr * 100).toFixed(0)}%, card shows "${sq.mid.q}")`);
check(sq.done === 'done' && sq.tick === '✓', `done after 40 s (card ${sq.tick}; again: "${sq.done}")`);
check(sq.fresh.squad === 6 && sq.fresh.hp === 600 && sq.fresh.max === 600 && sq.fresh.soldiers === 6 && sq.fresh.rifles === 6 && sq.fresh.rating === 6,
  `a squad built now: ${sq.fresh.soldiers} soldiers, strength ${sq.fresh.hp}, ${sq.fresh.rifles} rifles, rating ${sq.fresh.rating}`);
check(sq.old.squad === 5 && sq.old.max === 500 && sq.old.soldiers === 5 && sq.old.guns === 5, `a squad already in the field stays at 5 (strength ${sq.old.max}) until it resupplies`);
check(sq.after.big && sq.after.squad === 6 && sq.after.max === 600 && sq.after.soldiers === 6 && sq.after.guns === 6, `resupplied: ${sq.after.soldiers} soldiers, strength ${sq.after.max}, ${sq.after.guns} weapons (after ${sq.after.t} s)`);

// ---------- Engine and Weapon Upgrades ----------
const up = await g(() => {
  const G = window.__game, T = G.match.teams[0], hq = T.hq, MOVE = { speeds: [9, 6, 3.6] };
  const light = G.units.spawn('scout', 0, hq.x + 40, hq.z + 40), heavy = G.units.spawn('assault', 0, hq.x + 45, hq.z + 40);
  const sp = u => +(u.mover.speedMult * MOVE.speeds[u.t.cls]).toFixed(3);
  const before = { light: sp(light), heavy: sp(heavy), rating: light.t.weaponRating };
  T.credits = 2000;
  const r1 = G.match.research(0, 'engine:scout'), paid1 = 2000 - T.credits;
  T.credits = 2000;
  const r2 = G.match.research(0, 'weapon:scout'), paid2 = 2000 - T.credits;
  const queued = G.match.queued(0, true).join();
  G.step(61);
  const mid = { light: sp(light), done: G.match.queued(0, true).join() };
  G.step(61);
  const fresh = G.units.spawn('scout', 0, hq.x + 35, hq.z + 40);
  return { before, r1, r2, paid1, paid2, queued, mid, after: { light: sp(light), heavy: sp(heavy), rating: light.t.weaponRating, fresh: sp(fresh), freshRating: fresh.t.weaponRating, heavyRating: heavy.t.weaponRating }};
});
check(up.r1 === true && up.r2 === true && up.paid1 === 1000 && up.paid2 === 1200, `Light Mech Engine Upgrade ⚡${up.paid1}, Weapon Upgrade ⚡${up.paid2}`);
check(up.queued === 'engine:scout,weapon:scout' && up.mid.done === 'weapon:scout', `one at a time: the engine first (${up.queued} -> ${up.mid.done} after 61 s)`);
check(Math.abs(up.mid.light - up.before.light - 1) < 0.01, `Engine Upgrade: Light Mechs in the field go 1 faster at once (${up.before.light} -> ${up.mid.light})`);
check(Math.abs(up.after.fresh - up.before.light - 1) < 0.01 && up.after.heavy === up.before.heavy, `new Light Mechs too (${up.after.fresh}); Heavy Mechs unchanged (${up.after.heavy})`);
check(up.before.rating === 4 && up.after.rating === 5 && up.after.freshRating === 5 && up.after.heavyRating === 8, `Weapon Upgrade: Light Mech weapon rating ${up.before.rating} -> ${up.after.rating} (Heavy still ${up.after.heavyRating})`);
const des = await page.evaluate(async () => {
  const V = await import('./src/units/variants.js?v=' + window.__game.version);
  const ids = ['ac20', 'ac20'];
  return { us: V.checkVariant('scout', { loadout: ids, armour: 0 }, 0).rating, them: V.checkVariant('scout', { loadout: ids, armour: 0 }, 1).rating };
});
check(des.us === 5 && des.them === 4, `the Mech Lab designer allows weapon rating ${des.us} for your Light Mech variants (the enemy's: ${des.them})`);

// ---------- losing the lab: upgrades kept, no more research ----------
const lost = await g(() => {
  const G = window.__game, T = G.match.teams[0], h = G.units.structures.find(s => s.type === 'reslab' && s.team === 0);
  T.credits = 1000;
  const q = G.match.research(0, 'engine:titan'), c0 = T.credits;
  G.units.kill(h); G.step(0.5);
  const light = G.units.list.find(u => u.alive && u.team === 0 && u.type === 'scout');
  return { q, c0, refund: T.credits - c0, again: G.match.research(0, 'engine:medium'), rating: light.t.weaponRating, squad: G.units.spawn('infantry', 0, T.hq.x + 30, T.hq.z + 30).t.squad };
});
check(lost.q === true && lost.refund >= 999, `the lab destroyed mid-research: its research is refunded (⚡${lost.refund.toFixed(0)})`);
check(lost.again === 'noreslab' && lost.rating === 5 && lost.squad === 6, `upgrades already done stay (rating ${lost.rating}, squads of ${lost.squad}); nothing more until a new lab ("${lost.again}")`);

// ---------- saved games keep the research ----------
const saved = await g(async () => {
  const G = window.__game, s = JSON.parse(JSON.stringify(await G.captureSave()));
  const r = { research: s.research, bigs: s.units.filter(u => u.big).length };
  await G.applySave(s);
  const inf = G.units.list.filter(u => u.alive && u.team === 0 && u.t.infantry), light = G.units.list.find(u => u.alive && u.team === 0 && u.type === 'scout');
  r.loaded = { research: ['squad6', 'engine:scout', 'weapon:scout'].filter(id => G.match.research(0, id) === 'done').length,
    squads: inf.map(u => `${u.t.squad}/${u.maxHp}/${u.soldiers}`).sort().join(' '), speed: +(light.mover.speedMult * 9).toFixed(2), rating: light.t.weaponRating };
  return r;
});
check(saved.research[0].length === 3 && saved.research[0].includes('squad6') && saved.research[1].length === 0, `a saved game holds each side's research (${saved.research[0].join(', ')})`);
check(saved.bigs >= 2, `and which squads have taken the bigger squad (${saved.bigs})`);
check(saved.loaded.research === 3 && saved.loaded.speed === 10 && saved.loaded.rating === 5, `loaded back: all 3 researched, Light Mechs at speed ${saved.loaded.speed}, rating ${saved.loaded.rating}`);
check(/6\/600\/6/.test(saved.loaded.squads) && !/5\/600|6\/500/.test(saved.loaded.squads), `squads come back as they were (squad/strength/soldiers: ${saved.loaded.squads})`);

// ---------- the enemy AI researches too ----------
const ai = await g(() => {
  const G = window.__game, E = G.match.teams[1], hq = E.hq;
  const lab = G.units.addStructure('reslab', 1, hq.x + 30, hq.z, 1);
  E.credits = 2000;
  G.ai._research();
  return { q: G.match.queued(1, true).filter(k => G.config.RESEARCH[k]), paid: 2000 - E.credits, lab: !!lab };
});
check(ai.q.length === 1 && ai.paid === G_COST(ai.q[0]), `the enemy AI researches with a lab and power to spare (${ai.q.join()}, ⚡${ai.paid})`);
check(!w.errors.length, `no errors (${w.errors.slice(0, 3).join(' | ')})`);
await browser.close(); server.close?.();
done();
