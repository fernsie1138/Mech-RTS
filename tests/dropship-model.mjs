// The dropship model (v132, David's Tiger Class, assets/dropship.gltf), in the browser (Testing Area, where your HQ is the
// home dropship): it loads; its 22 parts pair flight with landed poses; landed its legs reach the ground, the door is
// down as a ramp in front (toward the HQ's front), the turret bases lie on the turret pads; in flight the legs are up
// and the door shut; ruined it is burnt dark. Screenshots of each. No errors. Run: node tests/dropship-model.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
await page.goto(server.url + '?map=@testarea&start=1');
await page.waitForFunction(() => window.__game?.ready && window.__game.match && window.__game.homeView.ready, null, { timeout: 60000 });
await page.evaluate(() => { const V = window.__game.homeView; window.__game.pause(); V._upd = V.update; V.update = () => {}; V._ruin = V.setRuined; V.setRuined = () => {}; });   // (the frame loop poses it no more: the test does)
const g = (fn, a) => page.evaluate(fn, a);

// Pose the ship (state) and measure: the lowest point of the legs over the ground, the door's far end from the
// middle along the HQ's front, and whether the door is lying low.
const pose = st => g(st => {
  const G = window.__game, V = G.homeView, h = G.match.teams[0].hq;
  for (const u of G.units.list) if (Math.hypot(u.x - h.x, u.z - h.z) < 40) u.alive = false;
  V._ruin(!!st.ruined);
  V._upd({ state: st.state, t: st.t, x: h.x, z: h.z, yaw: h.yaw + Math.PI, from: h.yaw, aim: 0, ring: false }, 0.016);
  V.group.updateMatrixWorld(true);
  const B = new G.THREE.Box3(), box = o => B.setFromObject(o).clone();
  const all = new G.THREE.Box3(); for (const p of V.parts) all.union(box(p.mesh)); const door = V.parts.find(p => p.door), db = box(door.mesh), g0 = G.hf.heightAt(h.x, h.z);
  const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw), c = db.getCenter(new G.THREE.Vector3());
  return { parts: V.parts.length, low: all.min.y - g0, top: all.max.y - g0, doorFront: (c.x - h.x) * fx + (c.z - h.z) * fz, doorLow: db.min.y - g0, doorH: db.max.y - db.min.y, hq: { x: h.x, z: h.z, yaw: h.yaw } };
}, st);
const shot = async (name, d, pitch, turn) => {
  await g(({ d, pitch, turn }) => {
    const G = window.__game, h = G.match.teams[0].hq;
    G.rts.target.set(h.x, G.heightAt(h.x, h.z) + 4, h.z); G.rts.distance = d; G.rts.pitch = pitch; G.rts.yaw = h.yaw + turn; G.rts.update(0); G.render();
  }, { d, pitch, turn });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, name) });
};

const L = await pose({ state: 'landed', t: 5 });
check(L.parts === 22, `22 parts, each paired flight / landed (${L.parts})`);
check(Math.abs(L.low) < 0.3, `landed, it stands on the ground (lowest point ${L.low.toFixed(2)} over it)`);
check(L.doorFront > 9 && L.doorLow < 1 && L.doorH < 5, `its door is down as a ramp in front (${L.doorFront.toFixed(1)} toward the front, foot ${L.doorLow.toFixed(2)} up, ${L.doorH.toFixed(1)} high)`);
await shot('dropship-front.png', 52, 0.45, 0);
await shot('dropship-side.png', 55, 0.5, 2.2);
// A turret on one of its pads, from above.
const tur = await g(() => { const G = window.__game, p = G.construction.turretPads(0)[0]; const t = G.units.addStructure('turret', 0, p.x, p.z); t.lift = G.config.HOME_SHIP_TYPE.padTop; t.free = true; return { x: t.x, z: t.z, y: t.y, n: G.units.structures.filter(s => s.type === 'turret').length }; });
console.log('turret', JSON.stringify(tur));
await shot('dropship-pads.png', 80, 1.35, 0);

const F = await pose({ state: 'inbound', t: 2.5 });
check(F.low > 20, `in flight it is high up (${F.low.toFixed(0)} over the ground)`);
const F2 = await pose({ state: 'inbound', t: 0.5 });
check(F2.doorH > 6, `in flight the door is shut, standing up (${F2.doorH.toFixed(1)} high)`);
await g(() => { const G = window.__game, h = G.match.teams[0].hq, V = G.homeView; V.group.position.set(h.x, G.heightAt(h.x, h.z) + 8, h.z); });
await shot('dropship-flight.png', 55, 0.35, 0.6);

const R = await pose({ state: 'landed', t: 5, ruined: true });
const ruined = await g(() => ({ r: window.__game.homeView.ruined, gun: window.__game.homeView.gun.visible, st: window.__game.homeView.parts[0].mesh.geometry.attributes.aState.getY(0) }));
check(ruined.r && !ruined.gun && ruined.st === 1, `ruined: burnt dark, its gun gone (${JSON.stringify(ruined)})`);
await shot('dropship-ruined.png', 52, 0.45, 0.3);

check(w.errors.length === 0, `no errors${w.errors.length ? ': ' + w.errors.join(' | ') : ''}`);
await browser.close();
server.close();
done();
