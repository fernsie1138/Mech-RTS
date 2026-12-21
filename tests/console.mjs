// The command console (v80, Testing Area only): one military-metal panel along the bottom of the screen. Minimap on
// the left with Pause / Ranges / Nav / FPS on tabs above it, a 3 x 4 grid of command buttons (only those the selection
// can use), and an empty context area. Checks the layout, that nothing overlaps it, that the buttons still work,
// on an iPad and on a phone (Mobile Mode), and that the normal game has it too (v82). Screenshots. No errors.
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

  // v81: the context area. A panel for each selected unit, two high, with its picture, type, rank (kills).
  await page.evaluate(({ x, z }) => { const G = window.__game; for (const [t, k] of [['scout', 0], ['scout', 1], ['assault', 2], ['builder', 3], ['infantry', 4], ['medium', 5], ['titan', 6]]) G.units.spawn(t, 0, x - 10 + k * 3.5, z + 9); }, spot);
  await sel(['medium', 'titan', 'artillery', 'infantry', 'scout', 'assault', 'builder']);
  await page.waitForFunction(() => [...document.querySelectorAll('#ctxUnits img')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 30000 }).catch(() => {});
  const P = await page.evaluate(() => {
    const G = window.__game, ctx = document.getElementById('ctxArea').getBoundingClientRect();
    const ps = [...document.querySelectorAll('#ctxUnits .upanel')].map(p => { const b = p.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, ty: p.querySelector('.ty').textContent, rk: p.querySelector('.rk').textContent, img: p.querySelector('img').naturalWidth, port: !!p.querySelector('.portrait'), face: /portraits\.jpg/.test(p.querySelector('.portrait').style.backgroundImage), nm: p.querySelector('.nm').textContent, order: [...p.querySelector('.txt').children].map(c => c.className).slice(0, 3).join() }; });
    const u = document.getElementById('ctxUnits');
    const us = [...G.selected], N = G.names;
    const fits = us.every(u => (N.FEMALE_PORTRAITS.has(u.portrait) ? N.FEMALE : N.MALE).includes(u.name.split(' ')[0]) && N.SURNAMES.includes(u.name.split(' ').slice(1).join(' ')));
    const mine = G.units.list.filter(u => u.team === 0 && u.alive), distinct = new Set(mine.map(u => u.portrait)).size === Math.min(mine.length, 100);
    return { n: G.selected.size, ps, fits, distinct, ctx: { x: ctx.left, y: ctx.top, r: ctx.right, b: ctx.bottom }, scroll: u.scrollWidth > u.clientWidth };
  });
  const rows = new Set(P.ps.map(p => Math.round(p.y)));
  check(P.ps.length === P.n && P.n >= 10, `${tag} a panel for each of the ${P.n} selected units`);
  check(rows.size === 2 && P.ps.every(p => p.y >= P.ctx.y - 0.5 && p.b <= P.ctx.b + 0.5), `${tag} the panels stack two high inside the context area (${P.scroll ? 'scrolling sideways' : 'all in view'})`);
  check(P.ps.every(p => p.img > 0 && p.port), `${tag} every panel has a portrait box and its unit's picture`);
  check(P.ps.every(p => p.face && /^\S+ \S/.test(p.nm)), `${tag} every panel shows its unit's portrait and name (${P.ps.slice(0, 3).map(p => p.nm).join(', ')})`);
  check(P.fits && P.distinct, `${tag} names come from the lists, a man's or woman's to match the portrait; no portrait used twice on a side`);
  check(P.ps.every(p => p.order === 'ty,nm,rk'), `${tag} each card: type, then name, then rank and kills (${P.ps[0]?.order})`);
  check(P.ps.some(p => p.ty === 'Infantry') && P.ps.some(p => p.ty === 'Assault Mech') && P.ps.every(p => /^(Recruit|Private First Class|Corporal|Sergeant) \(\d+ kills?\)$/.test(p.rk)), `${tag} type and rank (kills): ${P.ps.slice(0, 3).map(p => p.ty + ' / ' + p.rk).join('; ')}`);
  // v87: each panel has the status bar as over the unit on screen: health (green / yellow / red), rank chevrons, icons.
  const S = await page.evaluate(async () => {
    const G = window.__game, us = [...G.selected];
    const a = us.find(u => u.type === 'titan'), b = us.find(u => u.type === 'scout'), c = us.find(u => u.t.infantry);
    a.hp = a.maxHp * 0.5; b.hp = b.maxHp * 0.2; b.rank = 2; b.defend = true; c.ambush = true;
    await new Promise(r => setTimeout(r, 600));
    const get = u => { const p = G.console.panels.get(u), i = p.querySelector('.st .hp i'), h = p.querySelector('.st .hp').getBoundingClientRect(), f = i.getBoundingClientRect(), pb = p.getBoundingClientRect();
      return { f: f.width / (h.width - 2), col: getComputedStyle(i).backgroundColor, chev: p.querySelectorAll('.chev path').length, ics: [...p.querySelectorAll('.ics b')].map(x => x.textContent + ':' + x.className), inside: h.bottom <= pb.bottom + 0.5 && h.left >= pb.left }; };
    const full = us.find(u => u.hp >= u.maxHp && u !== c);
    return { a: get(a), b: get(b), c: get(c), full: get(full) };
  });
  check(Math.abs(S.full.f - 1) < 0.03 && S.full.col === 'rgb(61, 255, 90)' && Math.abs(S.a.f - 0.5) < 0.04 && S.a.col === 'rgb(255, 230, 46)' && Math.abs(S.b.f - 0.2) < 0.04 && S.b.col === 'rgb(255, 46, 46)',
    `${tag} each panel's health bar: full green, half yellow, a fifth red (${[S.full, S.a, S.b].map(x => x.f.toFixed(2) + ' ' + x.col).join('; ')})`);
  check(S.b.chev === 2 && S.b.ics.includes('D:g') && S.c.ics.includes('A:a') && S.full.chev === 0, `${tag} rank chevrons and icons on the bar (${S.b.chev} chevrons, ${S.b.ics.join(' ')}; squad ${S.c.ics.join(' ')})`);
  check([S.a, S.b, S.c, S.full].every(x => x.inside), `${tag} the status bar fits inside the panel`);
  await page.screenshot({ path: join(out, `console-${name}-panels.png`) });
  const pp = P.ps[1]; await page.mouse.click((pp.x + pp.r) / 2, (pp.y + pp.b) / 2);
  check(await page.evaluate(() => window.__game.selected.size) === 1, `${tag} tapping a panel selects just that unit`);
  // v84: an Engineer selected: its build items follow its panel, in a new column, on grey plates with a picture,
  // cost and build time (the old panel top right is gone). Infantry with Entrenching Tools: Trench and Foxhole only.
  const items = async () => page.evaluate(() => {
    const ps = [...document.querySelectorAll('#ctxUnits .upanel')].map(p => p.getBoundingClientRect());
    const its = [...document.querySelectorAll('#ctxUnits .bitem')].map(e => { const b = e.getBoundingClientRect(), bg = getComputedStyle(e).backgroundColor.match(/\d+/g).map(Number);
      return { k: e.dataset.build || e.id, x: b.left, y: b.top, r: b.right, b: b.bottom, img: e.querySelector('img.pic').naturalWidth, nm: e.querySelector('.nm').textContent, cost: e.querySelector('.cost')?.textContent || '', tm: e.querySelector('.tm').textContent, bg,
        fits: e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1 }; });
    const ctx = document.getElementById('ctxArea').getBoundingClientRect();
    return { ps: ps.map(b => ({ r: b.right, y: b.top })), its, ctx: { y: ctx.top, b: ctx.bottom }, old: getComputedStyle(document.getElementById('buildpanel')).display };
  });
  await sel(['builder']);
  await page.evaluate(() => { const G = window.__game; G.commander.setSelection([[...G.selected][0]]); });
  await page.waitForTimeout(400);
  await page.waitForFunction(() => [...document.querySelectorAll('#ctxUnits .bitem img.pic')].every(i => i.naturalWidth > 0), null, { timeout: 40000 }).catch(() => {});
  let B = await items();
  check(B.old === 'none' && B.its.map(i => i.k).join() === 'btnRepair,btnDemolish,mechlab,barracks,reslab,turret,trench,ztrench,wall,foxhole,fpos,bunker,fob',
    `${tag} an Engineer selected: its build items in the context area, not top right (${B.its.map(i => i.k)})`);
  check(B.ps.length === 1 && B.its.every(i => i.x >= B.ps[0].r - 0.5 && i.y >= B.ctx.y - 0.5 && i.b <= B.ctx.b + 0.5) && new Set(B.its.map(i => Math.round(i.y))).size === 2,
    `${tag} they start a new column after the unit's panel, two high`);
  check(B.its.every(i => i.img > 0 && i.fits), `${tag} each has a picture, and its text fits`);
  check(B.its.filter(i => !i.k.startsWith('btn')).every(i => /^⚡\d+$/.test(i.cost) && /^⏱ \d+(\.\d+)? s$/.test(i.tm)), `${tag} cost and build time: ${B.its.slice(0, 3).map(i => `${i.nm} ${i.cost} ${i.tm}`).join('; ')}`);
  check(B.its.every(i => Math.max(...i.bg.slice(0, 3)) - Math.min(...i.bg.slice(0, 3)) <= 6), `${tag} on grey plates (rgb ${B.its[0].bg.slice(0, 3)})`);
  await page.screenshot({ path: join(out, `console-${name}-engineer.png`) });
  await page.evaluate(() => document.querySelector('#ctxUnits [data-build="wall"]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
  check(await page.evaluate(() => window.__game.commander.placing === 'wall' && document.querySelector('[data-build="wall"]').classList.contains('on')), `${tag} tapping Wall starts planning a wall (lit up)`);
  await page.evaluate(() => document.querySelector('#ctxUnits [data-build="wall"]').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
  await page.evaluate(({ x, z }) => { const G = window.__game, inf = G.units.spawn('infantry', 0, x, z + 14); inf.weapons = ['etool', 'rifle', 'rifle', 'rifle', 'rifle'].map(id => ({ id, w: G.config.WEAPONS[id], cool: 0, salvo: null })); G.commander.setSelection([inf]); }, spot);
  await page.waitForTimeout(400);
  B = await items();
  check(B.its.map(i => i.k).join() === 'trench,ztrench,foxhole,fpos', `${tag} Infantry with Entrenching Tools: just ${B.its.map(i => i.k)}`);
  await sel(['medium']);
  B = await items();
  check(!B.its.length, `${tag} no build items without an Engineer`);

  // A Mech Lab, Barracks and HQ: tap one for its build buttons (no longer on the left).
  const labs = await page.evaluate(({ x, z }) => { const G = window.__game; const m = G.units.addStructure('mechlab', 0, x + 12, z - 12); const b = G.units.addStructure('barracks', 0, x - 12, z - 12);
    for (const u of G.units.list) if (u.team === 0 && Math.hypot(u.x - G.match.teams[0].hq.x, u.z - G.match.teams[0].hq.z) < 12) { u.x += 25; u.mover && (u.mover.x = u.x); }   // (nothing in front of the HQ)
    G.rts.target.set(x, G.heightAt(x, z), z - 10); G.rts.distance = 85; G.rts.update(0); G.render();
    const s = h => G.commander.screen(h); return { m: s(m), b: s(b), hq: s(G.match.teams[0].hq), left: getComputedStyle(document.getElementById('build')).display }; }, spot);
  check(labs.left === 'none', `${tag} no build buttons down the left any more`);
  const prodView = async () => page.evaluate(() => ({ mode: document.getElementById('ctxArea').className, ttl: document.querySelector('#ctxProd .ttl').textContent, lab: getComputedStyle(document.getElementById('btnLab')).display !== 'none',
    cards: [...document.querySelectorAll('#ctxCards .card')].filter(c => getComputedStyle(c).display !== 'none').map(c => ({ k: c.dataset.type, img: c.querySelector('img.pic')?.naturalWidth || 0, tm: c.querySelector('.tm')?.textContent || '' })) }));
  await page.mouse.click(labs.m.x, labs.m.y); await page.waitForTimeout(300);
  await page.waitForFunction(() => [...document.querySelectorAll('#ctxCards .card')].filter(c => getComputedStyle(c).display !== 'none').every(c => c.querySelector('img.pic')?.naturalWidth > 0), null, { timeout: 30000 }).catch(() => {});
  let V = await prodView();
  check(/mode-prod/.test(V.mode) && V.ttl === 'Mech Lab' && V.lab && V.cards.map(c => c.k).join() === 'scout,medium,assault,titan,artillery,bridger' && V.cards.every(c => c.img > 0 && /^⏱ \d+(\.\d+)? s$/.test(c.tm)),
    `${tag} tap the Mech Lab: its build buttons with pictures and build times, and a Lab button (${V.cards.map(c => c.k)})`);
  await page.screenshot({ path: join(out, `console-${name}-mechlab.png`) });
  const q0 = await page.evaluate(() => window.__game.match.teams[0].queue.length);
  await page.evaluate(() => { const c = document.querySelector('#ctxCards [data-type="scout"]'); c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); c.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); });
  const q1 = await page.evaluate(() => ({ n: window.__game.match.teams[0].queue.length, b: document.getElementById('banner').textContent }));
  check(q1.n === q0 + 1 || /Battle Value/.test(q1.b), `${tag} a build button there orders a unit (${q1.n === q0 + 1 ? 'queued' : 'refused: ' + q1.b})`);
  await page.evaluate(() => document.getElementById('btnLab').dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
  const ws = await page.evaluate(() => { const w = document.getElementById('workshop'); const on = w && getComputedStyle(w).display !== 'none'; w?.querySelector('[data-act=close]')?.click(); return on; });
  check(ws, `${tag} the Lab button opens the variant designer`);
  await page.mouse.click(labs.b.x, labs.b.y); await page.waitForTimeout(300);
  V = await prodView();
  check(V.ttl === 'Barracks' && V.lab && V.cards.length >= 1 && V.cards.every(c => ['infantry', 'minf'].includes(c.k.split(':')[0])), `${tag} tap the Barracks: Infantry (${V.cards.map(c => c.k)})`);
  labs.hq = await page.evaluate(() => { const G = window.__game, h = G.match.teams[0].hq; G.rts.target.set(h.x, h.y, h.z); G.rts.distance = 60; G.rts.update(0); G.render(); return G.commander.screen(h); });
  if (labs.hq) { await page.mouse.click(labs.hq.x, labs.hq.y); await page.waitForTimeout(300); V = await prodView(); }
  const hqDbg = await page.evaluate(() => [...window.__game.selected].map(u => u.type).join());
  check(V.ttl === 'HQ' && !V.lab && V.cards.map(c => c.k).join() === 'builder', `${tag} tap the HQ: the Engineer, no Lab button (${V.ttl}: ${V.cards.map(c => c.k)}; selected ${hqDbg}; at ${JSON.stringify(labs.hq)})`);
  await page.screenshot({ path: join(out, `console-${name}-hq.png`) });
  await page.mouse.click(L.W * 0.72, L.H * 0.22); await page.waitForTimeout(200);
  V = await prodView();
  check(!/mode-prod|mode-units/.test(V.mode), `${tag} a tap on the ground clears it (${V.mode})`);
  await sel(['infantry']);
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

// The normal game has the console too (v82).
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  await page.goto(server.url + '?map=sample&start=1&hq=0&fog=0');
  await page.waitForFunction(() => window.__game?.ready && window.__game.match, null, { timeout: 60000 });
  const n = await page.evaluate(() => ({ con: getComputedStyle(document.getElementById('console')).display !== 'none', mm: document.getElementById('minimap').parentElement.id, pause: document.getElementById('btnPause').parentElement.id,
    left: getComputedStyle(document.getElementById('build')).display, ctx: !!window.__game.console }));
  check(n.con && n.mm === 'conMap' && n.pause === 'conTabs' && n.left === 'none' && n.ctx, `the real game has the console too, since v82 (${JSON.stringify(n)})`);
  await page.screenshot({ path: join(out, 'console-game.png') });
  await ctx.close();
}
await browser.close(); await server.close();
done();
