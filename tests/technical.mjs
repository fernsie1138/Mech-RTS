// v140: the PFL's Technical and setting a unit's facing by a long press.
// The Technical (David's model assets/technical.gltf): a pickup truck with a weapon pylon in the bed (attach point 1,
// turns with the torso) and a swivel mount on the dashboard (attach point 2), two soldiers on the front seats. BV 2,
// build 5 s, speed 8, strength 150, rating 5 (AT Missile + LMG), infantry and vehicle weapons both fit, sight 50,
// detection 45, accuracy 0.5, turn 6; PFL only. Checks the numbers, the weapon shapes against the Infantry file, the
// muzzles, the drawing (crew, weapons, wheels), driving and firing, the PFL's HQ making it and no other faction.
// Facing: units.face turns a unit in place and it keeps the facing; a move with a facing arrives and turns; a long
// press (mouse held 0.6 s, then dragged) on a unit and on open ground does the same; a quick tap still selects, a
// quick drag still box-selects; the facing is saved. Screenshots: technical-*.png. Run: node tests/technical.mjs
import { serve, outDir, playwright, checker, watchPage, ROOT } from './harness.mjs';
import { join } from 'node:path';
import fs from 'node:fs';
import { UNIT_TYPES, FACTIONS, WEAPONS, PRODUCER } from '../src/config.js';
import { checkLoadout } from '../src/units/weapons.js';
import { INF_MOUNT_WEAPONS, MOUNT_MODELS, mountMuzzle, mountPivot } from '../src/units/mounts.js';

const { check, done } = checker();

// ---------- the numbers (pure) ----------
const T = UNIT_TYPES.technical;
check(T.bv === 2 && T.build === 5 && Math.abs(T.speed * 9 - 8) < 1e-9 && T.cls === 0 && T.hp === 150 && T.weaponRating === 5 && T.sight === 50 && T.detect === 45 && T.accuracy === 0.5 && T.turn === 6,
  `Technical: BV ${T.bv}, build ${T.build} s, speed ${(T.speed * 9).toFixed(1)}, strength ${T.hp}, rating ${T.weaponRating}, sight ${T.sight}, detection ${T.detect}, accuracy ${T.accuracy}, turn ${T.turn}`);
check(T.loadout.join() === 'atm,lmg' && WEAPONS.atm.class === 'infantry' && WEAPONS.lmg.class === 'infantry' && checkLoadout(T, T.loadout).ok, `stock loadout: ${T.loadout.map(id => WEAPONS[id].name).join(' + ')}`);
check(checkLoadout(T, ['ac20', 'lmg']).ok && checkLoadout(T, ['c40', 'rifle']).ok, 'vehicle and infantry weapons both fit');
check(!checkLoadout(T, ['rifle', 'rifle', 'rifle']).ok && !checkLoadout(T, ['c40', 'c40']).ok, 'at most two weapons (two mounts), within rating 5');
check(!checkLoadout(UNIT_TYPES.scout, ['lmg']).ok && !checkLoadout(UNIT_TYPES.infantry, ['ac20']).ok, 'other units still keep to their own class');
const who = Object.entries(FACTIONS).filter(([, f]) => f.units.includes('technical')).map(([k]) => k);
check(who.join() === 'pfl', `only the PFL fields it (${who.join()})`);
check(PRODUCER.technical && FACTIONS.pfl.producer === 'hq', 'the PFL makes it at its HQ');

// The weapon shapes on the mounts: base under the middle of the weapon, muzzle at its front (the Infantry file).
const g = JSON.parse(fs.readFileSync(join(ROOT, 'assets/infantry.gltf'))), bin = Buffer.from(g.buffers[0].uri.split(',')[1], 'base64');
const qrot = (q, v) => { const [x, y, z, w] = q, [vx, vy, vz] = v, ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz; return [ix * w - iw * x - iy * z + iz * y, iy * w - iw * y - iz * x + ix * z, iz * w - iw * z - ix * y + iy * x]; };
const pts = name => { const n = g.nodes.find(x => x.name === name), a = g.accessors[g.meshes[n.mesh].primitives[0].attributes.POSITION], bv = g.bufferViews[a.bufferView], o = bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), f = new Float32Array(bin.buffer.slice(o, o + a.count * 12)), s = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], out = []; for (let k = 0; k < f.length; k += 3) { const v = qrot(q, [f[k] * s[0], f[k + 1] * s[1], f[k + 2] * s[2]]); out.push([v[0] + t[0], v[1] + t[1], v[2] + t[2]]); } return out; };
for (const [id, W] of Object.entries(INF_MOUNT_WEAPONS)) {
  const P = W.nodes.flatMap(pts), mn = [0, 1, 2].map(a => Math.min(...P.map(p => p[a]))), mx = [0, 1, 2].map(a => Math.max(...P.map(p => p[a])));
  const tip = W.tip.map((v, a) => v + W.base[a]);
  const inside = tip[0] > mn[0] - 0.05 && tip[0] < mx[0] + 0.05 && tip[1] > mn[1] - 0.05 && tip[1] < mx[1] + 0.05 && Math.abs(tip[2] - mx[2]) < 0.05;
  check(inside && W.base[1] >= mn[1] - 1e-3 && W.base[1] < mx[1], `${id}: stands on the mount, muzzle at the front of the barrel (${Math.abs(tip[2] - mx[2]).toFixed(3)} from it)`);
}
// Muzzles: the AT Missile above the bed (behind the middle), the LMG at the front, both above the ground.
const TY = 1.2;     // (any torso height: compared with itself)
const m0 = mountMuzzle('technical', 0, 'atm', TY), m1 = mountMuzzle('technical', 1, 'lmg', TY);
check(m0[2] < 0.5 && m0[2] > -3 && m1[2] > 2 && m1[0] < 0 && m0[1] + TY > 1.5 && m1[1] + TY > 1, `muzzles: the AT Missile over the bed (z ${m0[2].toFixed(2)}), the LMG at the front on the passenger side (x ${m1[0].toFixed(2)}, z ${m1[2].toFixed(2)})`);
const pv0 = mountPivot('technical'), pv1 = mountPivot('technical', 1);
check(pv0[1] < 0 && pv1[1] > 2 && MOUNT_MODELS.technical.swivel[1], `the pylon turns about the bed (z ${pv0[1].toFixed(2)}), the dashboard gun about its own mount (z ${pv1[1].toFixed(2)})`);

// ---------- in the game ----------
const { chromium, devices } = playwright;
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'], hasTouch: false });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready && window.__game.mechView.models.technical.ready && window.__game.mechView.models.technical.weapons.geos?.atm && window.__game.mechView.infantry.ready, null, { timeout: 90000 });
const look = (x, z, d, pitch, yaw, y = 1.2) => page.evaluate(([x, z, d, pitch, yaw, y]) => { const G = window.__game; G.rts.target.set(x, G.heightAt(x, z) + y, z); G.rts.distance = d; G.rts.pitch = pitch; G.rts.yaw = yaw; G.rts.update(0); G.render(); }, [x, z, d, pitch, yaw, y]);

const drawn = await page.evaluate(() => {
  const G = window.__game; G.pause();
  for (const u of [...G.units.list]) G.movers.remove(u.mover);
  G.units.list.length = 0; G.units.wrecks.length = 0;
  G.render();
  const IV = G.mechView.infantry, n0 = IV.n;
  const a = G.units.spawn('technical', 0, 30, 30, 0.6); a.torsoYaw = 0.7;
  const b = G.units.spawn('technical', 1, 37, 25, -0.9);
  G.render();
  const V = G.mechView.models.technical;
  return { chassis: V.meshes.chassis.count, crew: IV.n - n0, weapons: Object.values(V.weapons.meshes).filter(m => m.n).map(m => `${m.id}@${m.k + 1}:${m.n}`).sort().join(' '),
    crewSeats: a.t.crew.length, height: a.height };
});
check(drawn.chassis === 2 && drawn.crew === 4 && drawn.crewSeats === 2, `two Technicals drawn from the model, two soldiers seated in each (${drawn.crew} seated)`);
check(drawn.weapons === 'atm@1:2 lmg@2:2', `the AT Missile on the pylon, the LMG on the dashboard (${drawn.weapons})`);
await look(32, 28, 15, 0.42, 0.9);
await page.screenshot({ path: join(out, 'technical-pair.png') });
await look(30, 30, 9, 0.3, -0.6);
await page.screenshot({ path: join(out, 'technical-close.png') });

// The dashboard gun swivels about its own mount, the pylon about the bed: posed with the torso turned.
const sw = await page.evaluate(() => {
  const G = window.__game, V = G.mechView.models.technical, THREE = G.THREE, u = G.units.list[0];
  const box = (id, yaw) => { u.torsoYaw = yaw; G.render(); const m = V.weapons.meshes[id], M = new THREE.Matrix4(); m.mesh.getMatrixAt(0, M); const b = m.mesh.geometry.boundingBox.clone().applyMatrix4(M); return b.getCenter(new THREE.Vector3()); };
  const l0 = box('lmg@1', 0), l1 = box('lmg@1', 1.2), a0 = box('atm@0', 0), a1 = box('atm@0', 1.2);
  u.torsoYaw = 0.7;
  return { lmgMoved: Math.hypot(l1.x - l0.x, l1.z - l0.z), atmMoved: Math.hypot(a1.x - a0.x, a1.z - a0.z), toFront: Math.hypot(l0.x - u.x, l0.z - u.z) };
});
check(sw.lmgMoved < 1 && sw.toFront > 1.5, `the dashboard gun turns in place at the front (moved ${sw.lmgMoved.toFixed(2)} as it turned, ${sw.toFront.toFixed(2)} ahead of the middle)`);

// Driving: speed 8, wheels roll. Firing: both weapons, from their muzzles.
const drive = await page.evaluate(() => {
  const G = window.__game, u = G.units.list[0], x0 = u.x, z0 = u.z;
  const o = G.units.list[1]; G.movers.remove(o.mover); o.x = 200; o.z = 200;     // (the other one out of the way)
  G.units.order([u], 'move', 30, 80);
  G.step(1.5);
  const x1 = u.x, z1 = u.z, ph = u.phase; G.step(2);
  const v = Math.hypot(u.x - x1, u.z - z1) / 2;
  return { v, rolled: u.phase !== ph, nan: !Number.isFinite(u.x) };
});
check(!drive.nan && drive.v > 6 && drive.v < 9.5 && drive.rolled, `it drives at ${drive.v.toFixed(1)} a second (speed 8 on open ground) and its wheels roll`);
const fire = await page.evaluate(() => {
  const G = window.__game, u = G.units.list[0], old = G.units.list[1];
  G.units.stop([u]); G.step(1);
  G.movers.remove(old.mover); G.units.list.splice(G.units.list.indexOf(old), 1);
  const e = G.units.spawn('titan', 1, u.x + 3, u.z + 25, Math.PI); G.units.holdFire([e]);
  const fired = new Set(), at = [];
  const orig = G.units.muzzle.bind(G.units);
  G.units.muzzle = (v, t, slot) => { const m = orig(v, t, slot); if (v === u) { fired.add(slot); at.push([slot, m]); } return m; };
  G.units.attack([u], e);
  G.step(8);
  G.units.muzzle = orig;
  const d = at.map(([s, m]) => Math.hypot(m.x - u.x, m.z - u.z));
  return { slots: [...fired].sort().join(), hp: e.hp, max: e.t.hp, near: d.every(v => v < 5), above: at.every(([, m]) => m.y > u.y + 0.8) };
});
check(fire.slots.includes('0') && fire.slots.includes('1') && fire.near && fire.above, `it fires both weapons (slots ${fire.slots}) from its own muzzles`);
check(fire.hp < fire.max, `and hurts its target (${Math.round(fire.hp)} / ${fire.max})`);
await look(33, 85, 18, 0.45, 0.6);
await page.screenshot({ path: join(out, 'technical-fire.png') });

// ---------- facing ----------
const turn = await page.evaluate(() => {
  const G = window.__game;
  for (const u of [...G.units.list]) G.movers.remove(u.mover);
  G.units.list.length = 0; G.units.wrecks.length = 0;
  const a = G.units.spawn('titan', 0, 20, 40, 0), b = G.units.spawn('infantry', 0, 30, 40, 0), c = G.units.spawn('technical', 0, 40, 40, 0);
  G.step(0.5);
  const at = [a, b, c].map(u => [u.x, u.z]);
  G.units.face([a, b, c], Math.PI / 2);
  G.step(3);
  const r = [a, b, c].map((u, k) => ({ yaw: u.yaw, moved: Math.hypot(u.x - at[k][0], u.z - at[k][1]) }));
  G.step(5);
  const keep = [a, b, c].every(u => Math.abs(Math.atan2(Math.sin(u.yaw - Math.PI / 2), Math.cos(u.yaw - Math.PI / 2))) < 0.05);
  return { r, keep };
});
const wrapd = a => Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2)));
check(turn.r.every(o => wrapd(o.yaw) < 0.1 && o.moved < 0.3) && turn.keep, `units.face: an Assault Mech, Infantry and a Technical turn in place to face east and keep it (${turn.r.map(o => (o.yaw * 180 / Math.PI).toFixed(0) + '°, moved ' + o.moved.toFixed(2)).join('; ')}; kept ${turn.keep})`);
const moveFace = await page.evaluate(() => {
  const G = window.__game, u = G.units.list[0];
  G.units.order([u], 'move', 20, 65, { face: Math.PI });
  G.step(14);
  return { d: Math.hypot(u.x - 20, u.z - 65), yaw: u.yaw, face: u.face };
});
check(moveFace.d < 3 && Math.abs(Math.atan2(Math.sin(moveFace.yaw - Math.PI), Math.cos(moveFace.yaw - Math.PI))) < 0.1, `a move with a facing: arrives (${moveFace.d.toFixed(1)} off) and turns to face it (${(moveFace.yaw * 180 / Math.PI).toFixed(0)}°)`);
const forget = await page.evaluate(() => { const G = window.__game, u = G.units.list[0]; G.units.order([u], 'move', 20, 60); const a = u.face; G.units.face([u], 1); G.units.stop([u]); return [a, u.face]; });
check(forget[0] === null && forget[1] === null, 'another order (a plain move, Stop) forgets the facing');

// The long press, with the mouse: on a unit, then drag; on open ground with it selected, then drag.
const screenOf = id => page.evaluate(id => { const G = window.__game, u = G.units.list.find(v => v.id === id); const p = G.commander.screen(u); return p; }, id);
await page.evaluate(() => { const G = window.__game; G.units.list[0].x = 20; G.units.list[0].z = 40; G.movers.remove(G.units.list[0].mover); for (const u of [...G.units.list]) G.movers.remove(u.mover); G.units.list.length = 0;
  const u = G.units.spawn('titan', 0, 30, 40, 0); G.commander.setSelection([]); G.rts.target.set(30, G.heightAt(30, 40), 40); G.rts.distance = 45; G.rts.pitch = 0.9; G.rts.yaw = 0; G.rts.update(0); G.render(); });
const uid = await page.evaluate(() => window.__game.units.list[0].id);
const pressDrag = async (x, y, dx, dy, holdMs = 650) => {
  await page.mouse.move(x, y); await page.mouse.down();
  await page.waitForTimeout(holdMs);
  for (let k = 1; k <= 6; k++) await page.mouse.move(x + dx * k / 6, y + dy * k / 6);
  const arrow = await page.evaluate(() => { const el = document.getElementById('faceArrow'); return el && getComputedStyle(el).display !== 'none'; });
  await page.mouse.up();
  return arrow;
};
let p = await screenOf(uid);
const camYaw = await page.evaluate(() => { const G = window.__game, a = G.pickGround(innerWidth / 2, innerHeight / 2), b = G.pickGround(innerWidth / 2 + 100, innerHeight / 2); return Math.atan2(b.x - a.x, b.z - a.z); });
const arrow1 = await pressDrag(p.x, p.y, 140, 0);
const lp = await page.evaluate(() => { const G = window.__game, u = G.units.list[0], x = u.x, z = u.z; const f = u.face; G.step(4); return { face: f, yaw: u.yaw, sel: G.selected.has(u), moved: Math.hypot(u.x - x, u.z - z) }; });
check(arrow1 && lp.sel && lp.face != null, `long press on a unit: the arrow shows, the unit is selected and given a facing`);
check(Math.abs(Math.atan2(Math.sin(lp.yaw - camYaw), Math.cos(lp.yaw - camYaw))) < 0.15 && lp.moved < 0.3, `dragged to the right of the screen: it turns in place to face that way (${(lp.yaw * 180 / Math.PI).toFixed(0)}°, screen right ${(camYaw * 180 / Math.PI).toFixed(0)}°)`);
await page.evaluate(() => window.__game.render());
// On open ground, dragged up the screen: it goes there and then faces up the screen.
const gp = await page.evaluate(() => { const G = window.__game, x = innerWidth * 0.3, y = innerHeight * 0.45, g = G.pickGround(x, y), u = G.pickGround(x, y - 100); return { x, y, gx: g.x, gz: g.z, up: Math.atan2(u.x - g.x, u.z - g.z) }; });
const arrow2 = await pressDrag(gp.x, gp.y, 0, -120);
await page.screenshot({ path: join(out, 'technical-arrow-after.png') });
const lg = await page.evaluate(() => { const G = window.__game, u = G.units.list[0], f = u.face, goal = u.goal && { ...u.goal }; G.step(16); return { face: f, goal, x: u.x, z: u.z, yaw: u.yaw }; });
check(arrow2 && lg.goal && Math.hypot(lg.goal.x - gp.gx, lg.goal.z - gp.gz) < 2, `long press on open ground: the selection is sent there (${lg.goal ? lg.goal.x.toFixed(1) + ', ' + lg.goal.z.toFixed(1) : 'no order'})`);
check(Math.hypot(lg.x - gp.gx, lg.z - gp.gz) < 3 && Math.abs(Math.atan2(Math.sin(lg.yaw - gp.up), Math.cos(lg.yaw - gp.up))) < 0.15, `it arrives and faces up the screen, as the arrow pointed (${(lg.yaw * 180 / Math.PI).toFixed(0)}° vs ${(gp.up * 180 / Math.PI).toFixed(0)}°)`);
// A screenshot with the arrow showing (held, not let go).
await page.evaluate(() => window.__game.render());
p = await screenOf(uid);
await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.move(p.x - 60, p.y - 90); await page.mouse.move(p.x - 90, p.y - 130);
await page.screenshot({ path: join(out, 'technical-arrow.png') });
await page.mouse.up();
// A quick tap still selects; a quick drag still box-selects; a long press on nothing with nothing selected does nothing.
await page.evaluate(() => { const G = window.__game; G.commander.setSelection([]); G.step(3); G.render(); });
p = await screenOf(uid);
await page.mouse.click(p.x, p.y);
const tapSel = await page.evaluate(() => window.__game.selected.size);
await page.evaluate(() => window.__game.commander.setSelection([]));
await page.mouse.move(p.x - 80, p.y - 80); await page.mouse.down(); for (let k = 1; k <= 8; k++) await page.mouse.move(p.x - 80 + 20 * k, p.y - 80 + 20 * k); await page.mouse.up();
const boxSel = await page.evaluate(() => window.__game.selected.size);
await page.evaluate(() => window.__game.commander.setSelection([]));
const arrow3 = await pressDrag(80, 300, 100, 0);
const none = await page.evaluate(() => ({ sel: window.__game.selected.size, face: window.__game.units.list[0].face }));
check(tapSel === 1 && boxSel === 1 && !arrow3 && none.sel === 0, `a quick tap selects (${tapSel}), a quick drag box-selects (${boxSel}); a long press on the ground with nothing selected does nothing`);

// Saved games keep the facing.
const saved = await page.evaluate(async () => { const G = window.__game, u = G.units.list[0]; G.units.face([u], 2); const s = await G.captureSave(); const e = s.units.find(v => v.id === u.id) || s.units[0]; return e.face; });
check(Math.abs(saved - 2) < 1e-9, `saved games keep a unit's facing (${saved})`);

// ---------- the PFL ----------
const ctx2 = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
await ctx2.addInitScript(() => { localStorage.setItem('mechrts.myFaction', 'pfl'); localStorage.setItem('mechrts.faction', 'human'); });
const page2 = await ctx2.newPage();
const w2 = watchPage(page2, server.url);
await page2.goto(server.url + '?map=sample&start=1&fog=0&hq=0&land=0');
await page2.waitForFunction(() => window.__game?.ready && window.__game.match && window.__game.mechView.models.technical.ready, null, { timeout: 90000 });
const pfl = await page2.evaluate(() => {
  const G = window.__game, M = G.match; G.pause(); M.teams[0].credits = 2000;
  const r = M.enqueue(0, 'technical'), q = M.queued(0);
  const other = ['human', 'galex', 'insectoid'].map(f => { const f0 = M.factions[1]; M.factions[1] = f; const a = M.allows(1, 'technical'); M.factions[1] = f0; return a; });
  G.step(8);
  const made = G.units.list.filter(u => u.team === 0 && u.type === 'technical');
  return { r, q: q.length || q, made: made.length, other, mine: M.factions[0] };
});
check(pfl.mine === 'pfl' && pfl.made >= 1, `a PFL player's HQ builds a Technical (${pfl.made} made after 8 s; queued: ${JSON.stringify(pfl.r)})`);
check(pfl.other.every(a => !a), 'the UE, GalEx and Insectoids can\'t make one');
await page2.evaluate(() => { const G = window.__game, u = G.units.list.find(v => v.type === 'technical' && v.team === 0); G.commander.setSelection([u]); G.rts.target.set(u.x, u.y + 1, u.z); G.rts.distance = 16; G.rts.pitch = 0.5; G.rts.yaw = 0.7; G.rts.update(0); G.render(); G.render(); });
await page2.waitForTimeout(500);
await page2.screenshot({ path: join(out, 'technical-pfl.png') });
const card = await page2.evaluate(() => [...document.querySelectorAll('.upanel')].some(e => /Technical/i.test(e.textContent)));
check(card, 'its unit panel shows in the console');

check(!w.errors.length && !w2.errors.length, `no errors (${[...w.errors, ...w2.errors].join(' | ') || 'none'})`);
await browser.close();
server.close();
done();
