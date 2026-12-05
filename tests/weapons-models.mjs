// Weapon models (v62): the Assault Mech is drawn as its base model plus one model per weapon from David's weapon
// master file (assets/weapons.gltf), weapon k on attach point k, mirrored on the right. The numbers in
// src/units/mounts.js match the files; the loadout rules follow the attach points (at most 4 weapons) and the
// unique weapons (155mm Howitzer: Artillery; 30mm Autocannon: turrets); shots leave from the barrels.
// Screenshot: weapons-models.png. Run: node tests/weapons-models.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';
import { UNIT_TYPES, WEAPONS } from '../src/config.js';
import { checkLoadout, offered } from '../src/units/weapons.js';
import { MOUNT_MODELS, WEAPON_MODELS, mountCount } from '../src/units/mounts.js';

const { check, done } = checker();

// ---------- the rules (pure) ----------
const T = UNIT_TYPES.titan;
check(mountCount('titan') === 4 && T.mounts === 4, `the Assault Mech has 4 attach points and carries at most 4 weapons (config mounts ${T.mounts})`);
check(checkLoadout(T, ['ac20', 'ac20', 'ac20', 'ac20']).ok, 'four 20mm Autocannons fit (rating 10, 4 mounts)');
const five = checkLoadout(T, ['ac20', 'ac20', 'ac20', 'ac20', 'ac20']);
check(!five.ok && /mount/.test(five.why || ''), `a fifth weapon is refused ("${five.why}")`);
check(!checkLoadout(T, ['how155']).ok && !offered(WEAPONS.how155, T) && offered(WEAPONS.how155, UNIT_TYPES.artillery), 'the 155mm Howitzer is for the Artillery only');
check(!checkLoadout(T, ['ac30']).ok && !offered(WEAPONS.ac30, T) && !offered(WEAPONS.ac30, UNIT_TYPES.scout), 'the 30mm Autocannon is for turrets only');
const vehicleWeapons = Object.keys(WEAPONS).filter(id => offered(WEAPONS[id], T));
check(vehicleWeapons.every(id => WEAPON_MODELS[id]), `every weapon a mech can carry has a model (${vehicleWeapons.join(', ')})`);

// ---------- in the game ----------
const { chromium, devices } = playwright;
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
await page.waitForFunction(() => Object.values(window.__game.mechView.models).every(m => m.ready), null, { timeout: 60000 });

const r = await page.evaluate(([MM, WM]) => {
  const G = window.__game, THREE = G.THREE, mv = G.mechView.models.titan, out = {};
  G.pause();
  for (const u of [...G.units.list]) G.movers.remove(u.mover);
  G.units.list.length = 0;
  // The file's numbers against mounts.js.
  out.attach = mv._mount.raw.map((p, k) => p.distanceTo(new THREE.Vector3(...MM.titan.attach[k])));
  out.tips = {};
  for (const [id, W] of Object.entries(WM)) {
    const geo = mv.weaponGeos[id]; geo.computeBoundingBox();
    const b = geo.boundingBox, t = new THREE.Vector3(...W.tip);
    out.tips[id] = { inside: b.clone().expandByScalar(0.01).containsPoint(t), front: Math.abs(b.max.z - t.z) };
  }
  // Three Assault Mechs: stock (2x 120mm), all four mounts (laser, rail, 40mm, MLRS), and one 20mm.
  const x = 30, z = 30;
  const loadouts = [['c120', 'c120'], ['laser', 'rail', 'c40', 'mlrs75'], ['ac20']];
  const us = loadouts.map((l, k) => { const u = G.units.spawn('titan', k === 2 ? 1 : 0, x + k * 9, z + (k === 1 ? 3 : 0), 0.4 - k * 0.4); u.weapons = l.map(id => ({ id, w: G.config.WEAPONS[id], cool: 0, salvo: null })); return u; });
  out.armed = us.map(u => u.weapons.map(wi => wi.id).join());
  us[1].torsoYaw = 0.5; us[0].phase = 0.8; us[0].amp = 1;
  G.rts.target.set(x + 9, G.heightAt(x, z) + 3, z + 1); G.rts.distance = 24; G.rts.yaw = 0.25; G.rts.pitch = 0.3; G.rts.update(0); G.render();
  out.meshes = Object.values(mv.wmeshes).filter(m => m.n).map(m => `${m.id}@${m.k}x${m.n}`).sort();
  // Left slots hang left, right slots right (mirrored), in the unit's own frame.
  out.sides = Object.values(mv.wmeshes).map(m => { m.mesh.geometry.computeBoundingBox(); const c = m.mesh.geometry.boundingBox.getCenter(new THREE.Vector3()); return { k: m.k, x: c.x }; });
  // Shots leave from the barrels: each slot's muzzle is at the front of its weapon's mesh.
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  out.muzzles = [];
  us.forEach((u, i) => u.weapons.forEach((wi, k) => {
    const wm = mv.wmeshes[wi.id + '@' + k], idx = us.slice(0, i).filter(o => o.weapons[k]?.id === wi.id).length;
    wm.mesh.getMatrixAt(idx, m);
    const p = G.units.muzzle(u, null, k), q = new THREE.Vector3(p.x, p.y, p.z), pos = wm.mesh.geometry.attributes.position;
    let d = Infinity;
    for (let j = 0; j < pos.count; j++) d = Math.min(d, v.fromBufferAttribute(pos, j).applyMatrix4(m).distanceTo(q));
    out.muzzles.push({ id: wi.id, k, d });
  }));
  return out;
}, [MOUNT_MODELS, WEAPON_MODELS]);

check(r.attach.every(d => d < 1e-3), `mounts.js attach points match the Assault Mech file (${r.attach.map(d => d.toExponential(1)).join(', ')})`);
for (const [id, t] of Object.entries(r.tips)) check(t.inside && t.front < 0.02, `${id}: its muzzle in mounts.js is at the front of its model (${t.front.toFixed(3)} from the front face)`);
check(r.armed.join(' | ') === 'c120,c120 | laser,rail,c40,mlrs75 | ac20', `three Assault Mechs armed: ${r.armed.join(' | ')}`);
check(r.meshes.join() === 'ac20@0x1,c120@0x1,c120@1x1,c40@2x1,laser@0x1,mlrs75@3x1,rail@1x1', `each weapon drawn on its own attach point: ${r.meshes.join(', ')}`);
check(r.sides.every(s => (s.k === 0 || s.k === 3) ? s.x < 0 : s.x > 0), `slots 1 and 4 on the left, 2 and 3 on the right (mirrored): ${r.sides.map(s => `${s.k + 1}:${s.x.toFixed(1)}`).join(' ')}`);
check(r.muzzles.every(m => m.d < 0.3), `shots leave from each weapon's barrel (${r.muzzles.map(m => `${m.id}@${m.k + 1} ${m.d.toFixed(2)}`).join(', ')})`);
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'weapons-models.png') });

// Wrecks keep their weapons drawn (dark).
const wr = await page.evaluate(() => {
  const G = window.__game, mv = G.mechView.models.titan, u = G.units.list[1];
  G.damage.hitUnit(u, 1e6, null); G.step(0.1); G.render();
  const wk = G.units.wrecks.find(w => w.type === 'titan');
  return { weapons: wk?.weapons?.join(), drawn: Object.values(mv.wmeshes).reduce((s, m) => s + m.n, 0) };
});
check(wr.weapons === 'laser,rail,c40,mlrs75' && wr.drawn === 7, `a wreck keeps its weapons (${wr.weapons}; ${wr.drawn} weapon models drawn)`);
await page.screenshot({ path: join(out, 'weapons-models-wreck.png') });
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
