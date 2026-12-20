// Weapon models (v62, v63): the Light, Medium, Heavy and Assault Mechs are drawn as base models plus one model per
// weapon from David's weapon master file (assets/weapons.gltf), weapon k on attach point k: against the face the
// attach point sits on (hanging outward on a side, mirrored on the left; upright on top; tilted on a sloped face), the
// same size on every mech. The numbers in src/units/mounts.js match the files; the loadout rules follow the attach
// points and the unique weapons (155mm Howitzer: Artillery; 30mm Autocannon: turrets); shots leave from the barrels.
// Screenshots: weapons-models-<type>.png, weapons-models-wreck.png. Run: node tests/weapons-models.mjs
import { serve, outDir, playwright, checker, watchPage, ROOT } from './harness.mjs';
import { join } from 'node:path';
import fs from 'node:fs';
import * as THREE from '../lib/three.module.js';
import { UNIT_TYPES, WEAPONS } from '../src/config.js';
import { checkLoadout, offered } from '../src/units/weapons.js';
import { MOUNT_MODELS, WEAPON_MODELS, WEAPON_K, mountCount, mountPlace, mountPoint, mountMuzzle, turnY } from '../src/units/mounts.js';

const { check, done } = checker();
const NAME = { scout: 'Light', medium: 'Medium', assault: 'Heavy', titan: 'Assault', iassault: 'Insectoid Assault', gtank: 'Battle Tank', gfortress: 'Land Fortress', technical: 'Technical' };
const FILE = { scout: 'light-mech', medium: 'medium-mech', assault: 'heavy-mech', titan: 'assault-mech', iassault: 'insectoid-assault', gtank: 'galex-battle-tank', gfortress: 'galex-land-fortress', technical: 'technical' };

// ---------- a glTF reader (node transforms applied) ----------
function gltf(path) {
  const g = JSON.parse(fs.readFileSync(join(ROOT, path))), bin = Buffer.from(g.buffers[0].uri.split(',')[1], 'base64');
  const acc = i => { const a = g.accessors[i], bv = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3 }[a.type], T = { 5126: Float32Array, 5125: Uint32Array }[a.componentType], o = bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0); return new T(bin.buffer.slice(o, o + a.count * n * T.BYTES_PER_ELEMENT)); };
  const mat = n => new THREE.Matrix4().compose(new THREE.Vector3(...(n.translation || [0, 0, 0])), new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(n.scale || [1, 1, 1])));
  const tris = n => { const m = mat(n), out = []; for (const pr of g.meshes[n.mesh].primitives) { const p = acc(pr.attributes.POSITION), ix = acc(pr.indices), V = k => new THREE.Vector3(p[3 * k], p[3 * k + 1], p[3 * k + 2]).applyMatrix4(m); for (let t = 0; t < ix.length; t += 3) out.push(new THREE.Triangle(V(ix[t]), V(ix[t + 1]), V(ix[t + 2]))); } return out; };
  const box = ts => { const b = new THREE.Box3(); for (const t of ts) b.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c); return b; };
  return { g, tris, box, node: name => g.nodes.find(n => n.name === name) };
}

// ---------- the rules and the numbers (pure) ----------
const W = gltf('assets/weapons.gltf');
for (const [id, M] of Object.entries(WEAPON_MODELS)) {
  const ap = W.box(W.tris(W.node(M.attach))).getCenter(new THREE.Vector3()), b = W.box(W.tris(W.node(M.node)));
  const c = b.getCenter(new THREE.Vector3()).sub(ap), t = new THREE.Vector3(...M.tip).add(ap);
  // The face its attach point is on: the way from the middle of the weapon to its attach point, roughly.
  const face = Math.abs(c.x) > Math.abs(c.y) ? [Math.sign(-c.x), 0] : [0, Math.sign(-c.y)];
  check(face.join() === M.face.join() && b.clone().expandByScalar(0.01).containsPoint(t) && Math.abs(b.max.z - t.z) < 0.02,
    `${id}: attach point on its ${M.face[0] ? 'side' : 'bottom'}; muzzle at the front of the barrel (${Math.abs(b.max.z - t.z).toFixed(3)} from it)`);
}
for (const [type, M] of Object.entries(MOUNT_MODELS)) {
  const F = gltf(`assets/${FILE[type]}.gltf`), parts = F.g.nodes.filter(n => n.mesh != null && !/Attach/.test(n.name));
  const tris = parts.flatMap(n => F.tris(n)), aps0 = F.g.nodes.filter(n => /^Attach_Point_\d+$/.test(n.name)).sort((a, b) => a.name.localeCompare(b.name));
  // (The GalEx vehicles, v120: Attach_Point, Attach_Point_Copy, Attach_Point_Copy_Copy, in the file's order.)
  const aps = aps0.length ? aps0 : F.g.nodes.filter(n => /^Attach_Point(_Copy)*$/.test(n.name));
  check(aps.length === M.attach.length && M.attach.length === UNIT_TYPES[type].mounts, `${NAME[type]}${type[0] === 'i' || type[0] === 'g' || type === 'technical' ? '' : ' Mech'}: ${aps.length} attach points in the file, ${M.attach.length} in mounts.js, carries at most ${UNIT_TYPES[type].mounts} weapons`);
  aps.forEach((n, k) => {
    const c = F.box(F.tris(n)).getCenter(new THREE.Vector3());
    let best = Infinity, nrm = null;
    for (const t of tris) { if (t.getArea() < 1e-9) continue; const d = t.closestPointToPoint(c, new THREE.Vector3()).distanceTo(c); if (d < best - 1e-6) { best = d; nrm = t.getNormal(new THREE.Vector3()); } }
    const d = c.distanceTo(new THREE.Vector3(...M.attach[k])), dn = nrm.distanceTo(new THREE.Vector3(...M.normal[k]).normalize());
    check(d < 1e-4 && dn < 0.02, `${NAME[type]}${type[0] === 'i' || type[0] === 'g' || type === 'technical' ? '' : ' Mech'} attach point ${k + 1}: at (${c.toArray().map(v => v.toFixed(2))}), on a face pointing (${nrm.toArray().map(v => v.toFixed(2))}) as mounts.js says`);
  });
  const all = F.box(tris);
  check(Math.abs(all.min.y - M.origin[1]) < 0.01 * (all.max.y - all.min.y), `${NAME[type]}${type[0] === 'i' || type[0] === 'g' || type === 'technical' ? '' : ' Mech'}: its origin is at its feet (${all.min.y.toFixed(3)})`);
}
check(WEAPON_K === MOUNT_MODELS.titan.K, 'the weapons are at the Assault Mech model\'s scale');
// How each weapon sits on each kind of face.
const P = (type, k, id) => mountPlace(type, k, id), deg = p => Math.round(p.roll * 180 / Math.PI);
check(deg(P('titan', 0, 'c120')) === 0 && !P('titan', 0, 'c120').mirror && P('titan', 1, 'c120').mirror && deg(P('titan', 1, 'c120')) === 0, 'on an arm: hangs outward as modelled (right), mirrored (left)');
check(deg(P('titan', 2, 'c40')) === -90 && deg(P('scout', 0, 'ac20')) === -90 && deg(P('titan', 2, 'mlrs75')) === 0, 'on top: a gun turned upright (its side down), the MLRS rack as modelled');
check(deg(P('medium', 1, 'c40')) === -45, 'on the Medium Mech\'s sloped edge: tilted 45°');
check(deg(P('titan', 0, 'mlrs75')) === 90, 'the MLRS rack on a side: turned with its base against it');
// The muzzle is the same size from every mech (in world units).
const len = (type, k) => { const p = P(type, k, 'c120'), K = MOUNT_MODELS[type].K, a = mountPoint(p, [0, 0, 0]), b = mountPoint(p, WEAPON_MODELS.c120.tip); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * K; };
check(['scout', 'medium', 'assault', 'titan'].every(t => Math.abs(len(t, 0) - len('titan', 0)) < 1e-6), `a 120mm Cannon is as long on every mech (${len('scout', 0).toFixed(2)} from attach point to muzzle)`);
// Loadouts.
// The Insectoid Assault's front is the model's +x (the cockpit bulge under its body): each of its weapons points that way.
{
  const F = gltf('assets/insectoid-assault.gltf'), body = F.tris(F.g.nodes.find(n => n.name === 'Body'));
  const low = body.flatMap(t => [t.a, t.b, t.c]).filter(v => v.y < 0.3), bulge = low.reduce((s, v) => s + v.x, 0) / low.length;
  const fwd = turnY([1, 0, 0], MOUNT_MODELS.iassault.yaw);
  const dirs = ['rail', 'laser', 'laser'].map((id, k) => { const p = P('iassault', k, id), a = mountPoint(p, [0, 0, 0]), b = mountPoint(p, WEAPON_MODELS[id].tip); return turnY([b[0] - a[0], b[1] - a[1], b[2] - a[2]], MOUNT_MODELS.iassault.yaw); });
  check(bulge > 0.3 && Math.abs(fwd[2] - 1) < 1e-9, `Insectoid Assault: the cockpit bulge is at the model's +x (${bulge.toFixed(2)}), turned to face forward (+z)`);
  check(dirs.every(d => d[2] > 0.9 * Math.hypot(...d)), `Insectoid Assault: every barrel points forward (${dirs.map(d => d.map(v => v.toFixed(2)).join(',')).join(' | ')})`);
  const M = MOUNT_MODELS.iassault, k = M.K / UNIT_TYPES.iassault.scale;
  const mz = ['rail', 'laser', 'laser'].map((id, j) => mountMuzzle('iassault', j, id, 0)[2] - turnY(M.attach[j].map((v, i) => v - M.origin[i]), M.yaw)[2] * k);
  check(mz.every(d => d > 0.5), `Insectoid Assault: its shots leave ahead of each weapon's attach point (${mz.map(d => d.toFixed(2)).join(', ')} further forward)`);
}
const T = UNIT_TYPES.titan;
check(checkLoadout(T, ['ac20', 'ac20', 'ac20', 'ac20']).ok, 'four 20mm Autocannons fit the Assault Mech (rating 10, 4 mounts)');
const five = checkLoadout(T, ['ac20', 'ac20', 'ac20', 'ac20', 'ac20']);
check(!five.ok && /mount/.test(five.why || ''), `a fifth weapon is refused ("${five.why}")`);
check(!checkLoadout(UNIT_TYPES.scout, ['ac20', 'ac20', 'ac20']).ok && !checkLoadout(UNIT_TYPES.assault, ['ac20', 'ac20', 'ac20', 'ac20']).ok, 'a Light Mech carries at most 2 weapons, a Heavy Mech 3');
check(['scout', 'medium', 'assault', 'titan'].every(t => checkLoadout(UNIT_TYPES[t], UNIT_TYPES[t].loadout).ok), 'every stock loadout fits its mounts');
check(!checkLoadout(T, ['how155']).ok && !offered(WEAPONS.how155, T) && offered(WEAPONS.how155, UNIT_TYPES.artillery), 'the 155mm Howitzer is for the Artillery only');
check(!checkLoadout(T, ['ac30']).ok && !offered(WEAPONS.ac30, T) && !offered(WEAPONS.ac30, UNIT_TYPES.scout), 'the 30mm Autocannon is for turrets only');
const vehicleWeapons = Object.keys(WEAPONS).filter(id => offered(WEAPONS[id], T) && !WEAPONS[id].equip);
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
await page.waitForFunction(() => Object.values(window.__game.mechView.models).every(m => m.ready) && window.__game.mechView.medium.ready, null, { timeout: 60000 });

// Per mech: three of them (stock; every mount full; one weapon, red), a close-up; weapons drawn on their attach points,
// shots from the barrels.
const LOADOUTS = {
  scout: [['ac20', 'ac20'], ['laser', 'c40'], ['rail']],
  medium: [['c40', 'c40'], ['ac20', 'laser'], ['mlrs75']],
  assault: [['mlrs75'], ['c40', 'c40', 'mlrs75'], ['c120']],
  titan: [['c120', 'c120'], ['laser', 'rail', 'c40', 'mlrs75'], ['ac20']],
};
for (const [type, loadouts] of Object.entries(LOADOUTS)) {
  const r = await page.evaluate(([type, loadouts]) => {
    const G = window.__game, THREE = G.THREE, mv = type === 'medium' ? G.mechView.medium : G.mechView.models[type], WM = mv.weapons, out = {};
    G.pause();
    for (const u of [...G.units.list]) G.movers.remove(u.mover);
    G.units.list.length = 0; G.units.wrecks.length = 0;
    const gap = G.config.UNIT_TYPES[type].scale * 5.5, x = 30, z = 30;
    const us = loadouts.map((l, k) => { const u = G.units.spawn(type, k === 2 ? 1 : 0, x + k * gap, z + (k === 1 ? gap * 0.3 : 0), 0.4 - k * 0.4); u.weapons = l.map(id => ({ id, w: G.config.WEAPONS[id], cool: 0, salvo: null })); return u; });
    us[1].torsoYaw = 0.5; us[0].phase = 0.8; us[0].amp = 1;
    G.rts.target.set(x + gap, G.heightAt(x, z) + gap * 0.5, z + 1); G.rts.distance = gap * 2.7; G.rts.yaw = 0.25; G.rts.pitch = 0.3; G.rts.update(0); G.render();
    out.meshes = Object.values(WM.meshes).filter(m => m.n).map(m => `${m.id}@${m.k + 1}`).sort();
    // The stock mech's height, its weapons included (instance 0 of each of its weapons is its own).
    const all = new THREE.Box3(), m = new THREE.Matrix4(), v = new THREE.Vector3();
    for (const mesh of [...Object.values(mv.meshes), ...us[0].weapons.map((wi, k) => WM.meshes[wi.id + '@' + k].mesh)]) {
      mesh.getMatrixAt(0, m); const g = mesh.geometry; g.computeBoundingBox(); all.union(g.boundingBox.clone().applyMatrix4(m));
    }
    out.h = all.max.y - us[0].y; out.want = us[0].height;
    out.muzzles = [];
    us.forEach((u, i) => u.weapons.forEach((wi, k) => {
      const wm = WM.meshes[wi.id + '@' + k], idx = us.slice(0, i).filter(o => o.weapons[k]?.id === wi.id).length;
      wm.mesh.getMatrixAt(idx, m);
      const p = G.units.muzzle(u, null, k), q = new THREE.Vector3(p.x, p.y, p.z), pos = wm.mesh.geometry.attributes.position;
      let d = Infinity;
      for (let j = 0; j < pos.count; j++) d = Math.min(d, v.fromBufferAttribute(pos, j).applyMatrix4(m).distanceTo(q));
      out.muzzles.push({ id: wi.id, k, d });
    }));
    return out;
  }, [type, loadouts]);
  const want = [...new Set(loadouts.flatMap(l => l.map((id, k) => `${id}@${k + 1}`)))].sort();
  check(r.meshes.join() === want.join(), `${NAME[type]}${type[0] === 'i' || type[0] === 'g' || type === 'technical' ? '' : ' Mech'}: each weapon drawn on its own attach point (${r.meshes.join(', ')})`);
  check(Math.abs(r.h - r.want) < r.want * 0.15, `${NAME[type]}${type[0] === 'i' || type[0] === 'g' || type === 'technical' ? '' : ' Mech'}: ${r.h.toFixed(2)} tall with its stock weapons (unit height ${r.want.toFixed(2)})`);
  check(r.muzzles.every(m => m.d < 0.3), `${NAME[type]}${type[0] === 'i' || type[0] === 'g' || type === 'technical' ? '' : ' Mech'}: shots leave from each weapon's barrel (${r.muzzles.map(m => `${m.id}@${m.k + 1} ${m.d.toFixed(2)}`).join(', ')})`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, `weapons-models-${type}.png`) });
}

// Wrecks keep their weapons drawn (dark).
const wr = await page.evaluate(() => {
  const G = window.__game, WM = G.mechView.models.titan.weapons, u = G.units.list[1];
  G.damage.hitUnit(u, 1e6, null); G.step(0.1); G.render();
  const wk = G.units.wrecks.find(w => w.type === 'titan');
  return { weapons: wk?.weapons?.join(), drawn: Object.values(WM.meshes).reduce((s, m) => s + m.n, 0) };
});
check(wr.weapons === 'laser,rail,c40,mlrs75' && wr.drawn === 7, `a wreck keeps its weapons (${wr.weapons}; ${wr.drawn} weapon models drawn)`);
await page.screenshot({ path: join(out, 'weapons-models-wreck.png') });
check(w.errors.length === 0, `no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
