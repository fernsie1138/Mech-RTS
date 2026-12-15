// v119: the Insectoids' Science Academy (their Mech Lab, David's model assets/insectoid-academy.gltf, painted in
// world/academypaint.js), the Insectoid Bomber (the Artillery's ways, its own model assets/insectoid-bomber.gltf,
// a Fire Arc: a stream of fire in an arc that lands as hard as a Howitzer shell) and the Insect Assault's 120mm Cannon.
// An Insectoid player on the sample map: an Engineer puts up the Academy (its name, picture, shape, model); it makes
// a Bomber; the Bomber walks, deploys (and can't move), fires; the shot's damage and splash match the Artillery's;
// a fire burns where it lands. Screenshots: insect-academy, insect-academy-ruin, insect-bomber-travel,
// insect-bomber-deployed, insect-bomber-fire. No errors. Run: node tests/insect-academy.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
await ctx.addInitScript(() => { localStorage.setItem('mechrts.myFaction', 'insectoid'); localStorage.setItem('mechrts.faction', 'human'); });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?map=sample&start=1&fog=0&hq=0');
await page.waitForFunction(() => window.__game?.ready && window.__game.match && window.__game.mechView.ibomber.ready && window.__game.mechView.models.iacademy.ready, null, { timeout: 90000 });
await page.evaluate(() => { const G = window.__game; G.pause(); G.ai.step = () => {}; G.match.teams[0].credits = 2000; });
const look = (x, z, d, pitch, yaw, y = 2) => page.evaluate(([x, z, d, pitch, yaw, y]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z) + y, z); G.rts.distance = d; G.rts.pitch = pitch; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [x, z, d, pitch, yaw, y]);

// ---------- the Science Academy ----------
// The Engineer's build item is the Academy (name and picture).
const item = await page.evaluate(() => {
  const G = window.__game, eng = G.units.list.find(u => u.team === 0 && u.type === 'builder');
  G.selected.clear(); G.selected.add(eng); G.commander.onSelect?.(); G.render();
  const e = document.querySelector('[data-build="mechlab"]');
  return { name: e?.querySelector('.nm')?.textContent, pic: e?.querySelector('img')?.dataset.k, eng: !!eng };
});
check(item.eng && item.name === 'Science Academy' && item.pic === 'b:iacademy', `the Engineer's build item is the Science Academy ("${item.name}", picture ${item.pic})`);
// The Engineer puts one up near the HQ.
const site = await page.evaluate(() => {
  const G = window.__game, hq = G.match.teams[0].hq, eng = G.units.list.find(u => u.team === 0 && u.type === 'builder');
  const fx = Math.sin(hq.yaw), fz = Math.cos(hq.yaw), rx = Math.cos(hq.yaw), rz = -Math.sin(hq.yaw);
  for (const [a, s] of [[26, 18], [26, -18], [30, 26], [30, -26], [20, 30], [20, -30], [40, 0]]) {
    const x = hq.x + fx * a + rx * s, z = hq.z + fz * a + rz * s;
    const pl = G.construction.plan('mechlab', x, z, null, null, 0, 0);
    if (!pl[0]?.ok) continue;
    const r = G.construction.order([eng], pl);
    if (r.jobs?.length) return { x, z, ok: true };
  }
  return { ok: false };
});
check(site.ok, `an Engineer is ordered to build it (${site.ok ? `${site.x.toFixed(0)}, ${site.z.toFixed(0)}` : 'no site'})`);
const lab = await page.evaluate(() => {
  const G = window.__game;
  for (let k = 0; k < 1500 && !G.units.structures.some(h => h.type === 'mechlab' && h.team === 0 && h.built >= 1); k++) G.step(0.1);
  const h = G.units.structures.find(h => h.type === 'mechlab' && h.team === 0);
  G.render();
  const V = G.mechView;
  return h && { built: h.built, name: h.t.name, academy: !!h.t.academy, hp: h.hp, blockers: h.blockers.length, radius: h.radius, x: h.x, z: h.z, yaw: h.yaw,
    drawn: V.models.iacademy.meshes.main.count, labDrawn: V.models.mechlab.meshes.main.count,
    banner: document.getElementById('banner').textContent };
});
check(lab && lab.built >= 1 && lab.academy && lab.name === 'Science Academy' && Math.round(lab.hp) === 3000, `it stands, a Science Academy with the Mech Lab's strength (${Math.round(lab?.hp)})`);
check(lab && lab.drawn === 1 && lab.labDrawn === 0, `drawn as the Academy model, not the Mech Lab (${lab?.drawn} / ${lab?.labDrawn})`);
check(lab && lab.blockers === 7, `its block (two circles and its middle) and four pods are obstacles (${lab?.blockers})`);
// In play: its middle and pods block; the producer panel names it and offers the Bomber.
const p = await page.evaluate(({ x, z, yaw }) => {
  const G = window.__game, N = G.world.nav, h = G.units.structures.find(h => h.type === 'mechlab' && h.team === 0);
  N.flush?.();
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), at = (a, s) => ({ x: x + fx * a + rx * s, z: z + fz * a + rz * s });
  const blocked = [[0, 0], [4, 0], [-4, 0], [4, 4.5], [-4, -4.5]].map(([a, s]) => at(a, s)).filter(q => !N.passable(0, q.x, q.z)).length;
  const exit = G.match.exitOf(h).spawn;
  G.console.showProducer(h); G.render();
  const ttl = document.querySelector('#ctxArea .ttl')?.textContent;
  const cards = [...document.querySelectorAll('#ctxArea .card[data-type]')].filter(c => c.offsetParent).map(c => c.dataset.type);
  return { blocked, exitOk: N.passable(2, exit.x, exit.z), ttl, cards };
}, lab);
check(p.blocked === 5, `its middle and pods block the way (${p.blocked} of 5)`);
check(p.exitOk, 'the way out in front of it is open');
check(p.ttl === 'Science Academy' && ['idrone', 'ibuller', 'iassault', 'ibomber'].every(k => p.cards.includes(k)), `tapped: "${p.ttl}", making ${p.cards.join(', ')}`);
await look(lab.x, lab.z, 30, 0.55, lab.yaw + 0.7, 1);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'insect-academy.png') });

// ---------- the Bomber ----------
const b0 = await page.evaluate(() => {
  const G = window.__game, h = G.units.structures.find(h => h.type === 'mechlab' && h.team === 0);
  const r = G.match.enqueue(0, 'ibomber');
  for (let k = 0; k < 200 && !G.units.list.some(u => u.type === 'ibomber' && u.team === 0); k++) G.step(0.1);
  const b = G.units.list.find(u => u.type === 'ibomber' && u.team === 0);
  window.__b = b;
  return b && { r, hp: b.hp, ia: G.config.UNIT_TYPES.iassault.hp, art: G.config.UNIT_TYPES.artillery.hp, loadout: b.weapons.map(w => w.id).join(), deploy: b.deploy };
});
check(!!b0, `the Academy makes a Bomber (${b0?.r})`);
check(b0 && b0.hp === b0.ia && b0.hp > b0.art, `with the Insect Assault's strength (${b0?.hp}; the Artillery ${b0?.art})`);
check(b0 && b0.loadout === 'firearc' && b0.deploy === 0, `armed with the Fire Arc, in Travel (${b0?.loadout})`);
const ia = await page.evaluate(() => window.__game.config.UNIT_TYPES.iassault.loadout.join());
check(ia === 'c120,laser,laser', `the Insect Assault carries a 120mm Cannon and 2 Pulse Lasers (${ia})`);

// It walks (legs stepping), then deploys.
const walk = await page.evaluate(({ x, z, yaw }) => {
  const G = window.__game, b = window.__b, fx = Math.sin(yaw), fz = Math.cos(yaw);
  const gx = b.x + fx * 25, gz = b.z + fz * 25, x0 = b.x, z0 = b.z;
  G.units.order([b], 'move', gx, gz);
  let amp = 0;
  for (let k = 0; k < 40; k++) { G.step(0.1); amp = Math.max(amp, b.amp); }
  return { moved: Math.hypot(b.x - x0, b.z - z0), amp };
}, lab);
check(walk.moved > 1.5 && walk.amp > 0.3, `in Travel it walks (${walk.moved.toFixed(1)} in 4 s, its legs stepping: amp ${walk.amp.toFixed(2)})`);
await page.evaluate(() => window.__game.render());
const bp = await page.evaluate(() => ({ x: window.__b.x, z: window.__b.z, yaw: window.__b.yaw }));
await look(bp.x, bp.z, 13, 0.4, bp.yaw + 0.9, 1.5);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'insect-bomber-travel.png') });
const dep = await page.evaluate(() => {
  const G = window.__game, b = window.__b;
  G.units.stop?.([b]);
  for (let k = 0; k < 20; k++) G.step(0.1);
  G.units.deploy([b], true);
  for (let k = 0; k < 50; k++) G.step(0.1);
  const x0 = b.x, z0 = b.z;
  G.units.order([b], 'move', b.x + 15, b.z + 15);
  for (let k = 0; k < 10; k++) G.step(0.1);
  const stayed = Math.hypot(b.x - x0, b.z - z0);
  return { deploy: b.deploy, stayed };
});
check(dep.stayed < 0.05, `deployed, it does not move (${dep.stayed.toFixed(2)})`);
await page.evaluate(() => { const G = window.__game, b = window.__b; G.units.deploy([b], true); for (let k = 0; k < 50; k++) G.step(0.1); G.render(); });
const dp = await page.evaluate(() => ({ x: window.__b.x, z: window.__b.z, yaw: window.__b.yaw, deploy: window.__b.deploy }));
check(dp.deploy === 1, `and deploys (${dp.deploy})`);
await look(dp.x, dp.z, 13, 0.4, dp.yaw + 0.9, 1.0);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'insect-bomber-deployed.png') });

// Fire: at a dummy enemy Medium Mech 35 ahead. The Fire Arc's damage and splash are the Howitzer's.
const fire = await page.evaluate(() => {
  const G = window.__game, b = window.__b, fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  const e = G.units.spawn('assault', 1, b.x + fx * 35, b.z + fz * 35, 0);
  e.hp = e.maxHp = 5000;
  e.seenBy = [1, 1];
  G.units.attack([b], e);
  let shot = null, arcs = 0, maxFire = 0;
  for (let k = 0; k < 120 && !shot; k++) {
    G.step(0.05);
    shot = G.units.projectiles.list.find(p => p.kind === 'flamearc' && p.shooter === b) || null;
  }
  if (!shot) return { shot: false };
  const hp0 = e.hp, dmg = shot.dmg, splash = shot.splash;
  for (let k = 0; k < 10; k++) { G.step(0.05); arcs = Math.max(arcs, G.effects.arcs.length); }
  G.render();
  return { shot: true, dmg, splash, arcs, head: { x: shot.x, y: shot.y, z: shot.z }, hp0, ex: e.x, ez: e.z, how: G.config.WEAPONS.how155 };
});
check(fire.shot && fire.dmg === fire.how.dmg && fire.splash === fire.how.splash, `it fires a Fire Arc: damage ${fire.dmg}, splash ${fire.splash} (the Howitzer: ${fire.how?.dmg}, ${fire.how?.splash})`);
check(fire.arcs > 0, `drawn as a stream of fire along its arc (${fire.arcs})`);
// Look along the arc while it flies.
await look((dp.x + fire.ex) / 2, (dp.z + fire.ez) / 2, 42, 0.18, dp.yaw + Math.PI / 2, 6);
await page.evaluate(() => { const G = window.__game; for (let k = 0; k < 4; k++) G.step(0.05); G.render(); });
await page.waitForTimeout(200);
await page.screenshot({ path: join(out, 'insect-bomber-fire.png') });
// It lands: the same blast as a shell (a crater), a fire burning; the target or the ground took the hit.
const land = await page.evaluate(() => {
  const G = window.__game, before = G.effects.burners.length;
  let landed = false, kind = null;
  const orig = G.damage.explode.bind(G.damage);
  G.damage.explode = (x, z, weapon, ...rest) => { if (weapon === 'shell') { landed = true; kind = weapon; } return orig(x, z, weapon, ...rest); };
  for (let k = 0; k < 80 && !landed; k++) G.step(0.05);
  G.damage.explode = orig;
  return { landed, kind, burning: G.effects.burners.length > before };
});
check(land.landed && land.kind === 'shell', `it lands as a shell does (blast, crater, splash: ${land.kind})`);
check(land.burning, 'and leaves a fire burning where it lands');
// The same damage as the Artillery's shell on a direct hit: compare, unit for unit.
const same = await page.evaluate(() => {
  const G = window.__game, b = window.__b, hit = [];
  for (const kind of ['flamearc', 'shell']) {
    const e = G.units.spawn('titan', 1, b.x + 60, b.z + 60, 0); e.hp = e.maxHp = 5000;
    G.units._impact({ kind, dmg: 200, splash: 5, team: 0, shooter: b, target: e }, e.x, e.y + 1, e.z, e);
    hit.push(5000 - e.hp);
    e.hp = 0; e.alive = false;
  }
  return hit;
});
check(same[0] === same[1] && same[0] > 0, `a Fire Arc hit does what a Howitzer hit does (${same.join(' vs ')})`);

// Destroyed: the Academy chars (ruin), the Bomber leaves a wreck.
const ruin = await page.evaluate(() => {
  const G = window.__game, h = G.units.structures.find(h => h.type === 'mechlab' && h.team === 0), b = window.__b;
  G.damage.hitUnit(h, 99999, null); G.damage.hitUnit(b, 99999, null);
  for (let k = 0; k < 10; k++) G.step(0.1);
  G.render();
  return { lab: !h.alive, wreck: G.units.wrecks.some(w => w.type === 'mechlab'), bw: G.units.wrecks.some(w => w.type === 'ibomber'), drawn: G.mechView.models.iacademy.meshes.main.count, bd: G.mechView.ibomber.n };
});
check(ruin.lab && ruin.wreck && ruin.drawn === 1, `destroyed, the Academy is a burnt-out wreck (drawn: ${ruin.drawn})`);
check(ruin.bw && ruin.bd >= 1, 'and the Bomber leaves a wreck');
await look(lab.x, lab.z, 30, 0.55, lab.yaw + 0.7, 1);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'insect-academy-ruin.png') });

check(!w.errors.length, `no errors (${w.errors.slice(0, 3).join(' | ')})`);
await browser.close();
server.close();
done();
