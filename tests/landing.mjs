// The home dropship (v130) in the browser: New Game -> Start: the match doesn't start yet; your half of the map is
// shown and a tap picks where your dropship lands (a tap in the enemy's half or on a cliff is refused, a tap near a
// good spot moves to it) -> Land Here: it flies in, then the match starts with your HQ (a dropship, HOME_SHIP_TYPE)
// there, its pad levelled, its two turret pads (a turret on one costs no Battle Value), your starting units out of it
// and Engineers made at it. The enemy's HQ is as before. A saved game keeps it where it landed. A phone: the panel
// fits. No errors.
// Run: node tests/landing.mjs
import { serve, outDir, playwright, checker, watchPage, newGame } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function run(device, name, full) {
  const ctx = await browser.newContext({ ...devices[device] });
  const page = await ctx.newPage();
  const w = watchPage(page, server.url);
  const g = (fn, arg) => page.evaluate(fn, arg);
  const onScreen = (x, z) => g(([x, z]) => {
    const G = window.__game, v = new G.THREE.Vector3(x, G.heightAt(x, z), z).project(G.camera), r = G.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }, [x, z]);
  await page.goto(server.url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
  await newGame(page, { land: false });
  await page.waitForFunction(() => window.__game.landing.choosing, null, { timeout: 30000 });
  const s0 = await g(() => { const G = window.__game, m = G.map.markers; return { started: G.game.started, P: { ...m.playerHQ }, E: { ...m.enemyHQ }, bar: getComputedStyle(document.getElementById('landbar')).display, dis: document.getElementById('btnLand').classList.contains('dis') }; });
  check(!s0.started && s0.bar === 'flex' && s0.dis, `${name}: Start asks where to land first (started ${s0.started}, panel ${s0.bar}, button off ${s0.dis})`);
  await g(() => window.__game.render());
  await page.screenshot({ path: join(out, `landing-${name}-choose.png`) });
  // The panel fits on screen and doesn't cover the console.
  const box = await g(() => { const r = document.getElementById('landbar').getBoundingClientRect(), c = document.getElementById('console')?.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, W: innerWidth, ct: c ? c.top : 1e9 }; });
  check(box.l >= 0 && box.r <= box.W && box.b < box.ct, `${name}: the landing panel fits (${Math.round(box.l)}..${Math.round(box.r)} of ${box.W}, bottom ${Math.round(box.b)} above console ${Math.round(box.ct)})`);
  if (full) {
    // A tap in the enemy's half: refused.
    const far = { x: s0.E.x * 0.8, z: s0.E.z * 0.8 };
    const r1 = await g(p => window.__game.landTap(p), far);
    check(r1.why === 'half' || r1.why === 'edge', `a site in the enemy's half is refused (${JSON.stringify(r1)})`);
    // A real tap on screen near the middle of your half: a good site (maybe moved a little).
    const want = { x: s0.P.x * 0.55 + 20, z: s0.P.z * 0.55 };
    const p = await onScreen(want.x, want.z);
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(300);
    const s1 = await g(() => ({ site: window.__game.landing.site, dis: document.getElementById('btnLand').classList.contains('dis') }));
    check(s1.site?.good && !s1.dis, `a tap in your half picks a site (${JSON.stringify(s1)})`);
    check(s1.site && Math.hypot(s1.site.x - want.x, s1.site.z - want.z) < 30, `the site is near the tap (${Math.round(s1.site?.x)}, ${Math.round(s1.site?.z)} for ${Math.round(want.x)}, ${Math.round(want.z)})`);
    await g(() => window.__game.render());
    await page.screenshot({ path: join(out, `landing-${name}-site.png`) });
    await page.tap('#btnLand');
    const s2 = await g(() => { const G = window.__game, h = G.match.teams[0].hq; return { anim: !!G.landing.anim, started: G.game.started, hq: { x: h.x, z: h.z, home: !!h.t.home, name: h.t.name } }; });
    check(s2.anim && !s2.started && s2.hq.home && Math.hypot(s2.hq.x - s1.site.x, s2.hq.z - s1.site.z) < 0.01, `Land Here: it flies in, the HQ (${s2.hq.name}) is at the site (${JSON.stringify(s2)})`);
    await page.waitForFunction(() => window.__game.landing.anim?.t > 5, null, { timeout: 30000 });
    await g(() => window.__game.render());
    await page.screenshot({ path: join(out, `landing-${name}-inbound.png`) });
    await page.waitForFunction(() => window.__game.game.started, null, { timeout: 30000 });
    await page.waitForTimeout(2500);
    const s3 = await g(() => {
      const G = window.__game, h = G.match.teams[0].hq, E = G.match.teams[1].hq, P = G.config.HOME_SHIP_TYPE.pad;
      const yaw = h.yaw, c = Math.cos(yaw), s = Math.sin(yaw), hs = [];
      for (let v = -P.half + 2; v <= P.half - 2; v += 4) for (let u = -P.half + 2; u <= P.half - 2; u += 4) { const lz = v + P.z; hs.push(G.hf.heightAt(h.x + u * c + lz * s, h.z - u * s + lz * c)); }
      const mine = G.units.list.filter(u => u.team === 0);
      const pads = G.construction.turretPads(0);
      return { flat: Math.max(...hs) - Math.min(...hs), units: mine.length, near: mine.every(u => Math.hypot(u.x - h.x, u.z - h.z) < 50), pads: pads.length,
        enemyHome: !!E.t.home, marker: { ...G.map.markers.playerHQ }, hq: { x: h.x, z: h.z }, bvUsed: G.match.bvUsed(0), shown: G.homeView.group.visible,
        // (v132: the model's turret bases are the pads: each drawn where a turret goes, its top at padTop)
        pv: G.homeView.parts.filter(p => p.pad).map(p => { p.mesh.updateMatrixWorld(true); const b = new G.THREE.Box3().setFromObject(p.mesh), c = b.getCenter(new G.THREE.Vector3());
          return { d: Math.min(...pads.map(q => Math.hypot(q.x - c.x, q.z - c.z))), top: b.max.y - G.hf.heightAt(c.x, c.z) }; }) };
    });
    check(s3.flat < 0.3, `its pad is levelled (heights within ${s3.flat.toFixed(2)})`);
    check(s3.units >= 3 && s3.near, `your starting units are beside it (${s3.units}, near ${s3.near})`);
    check(s3.pads === 2 && s3.shown && s3.pv.length === 2 && s3.pv.every(p => p.d < 1 && Math.abs(p.top - 0.78) < 0.15), `two turret pads, the ship drawn, its turret bases on them (${s3.pads}, ${s3.shown}, ${JSON.stringify(s3.pv)})`);
    check(!s3.enemyHome, 'the enemy keeps its HQ');
    check(Math.hypot(s3.marker.x - s3.hq.x, s3.marker.z - s3.hq.z) < 0.01, 'your HQ marker moved to the landing site (saved games keep it)');
    // A turret on one of its pads: no Battle Value.
    const tr = await g(() => {
      const G = window.__game, pad = G.construction.turretPads(0)[0], eng = G.units.list.find(u => u.team === 0 && u.type === 'builder');
      G.match.teams[0].credits = 2000;
      const r = G.construction.order([eng], G.construction.plan('turret', pad.x, pad.z));
      G.step(40);
      const t = G.units.structures.find(s => s.type === 'turret' && s.team === 0);
      return { jobs: r.jobs?.length, built: t?.built, free: t?.free, bv: G.match.bvUsed(0) };
    });
    check(tr.jobs === 1 && tr.built >= 1 && tr.free && tr.bv === s3.bvUsed, `a turret on its pad is built and free of BV (${JSON.stringify(tr)})`);
    // Engineers come out of it.
    const en = await g(() => { const G = window.__game, T = G.match.teams[0], b0 = T.built; const r = G.match.enqueue(0, 'builder'); G.step(10); return { r, built: T.built - b0, q: T.hq.queue.length }; });
    check(en.r === true && en.built === 1 && en.q === 0, `it makes Engineers (${JSON.stringify(en)})`);
    await g(() => { const G = window.__game, h = G.match.teams[0].hq; G.rts.target.set(h.x, G.heightAt(h.x, h.z), h.z); G.rts.distance = 55; G.rts.update(0); G.render(); });
    await page.screenshot({ path: join(out, `landing-${name}-landed.png`) });
    // A saved game keeps it where it landed.
    const sv = await g(async () => { const G = window.__game, s = await G.captureSave(); return { x: s.pristine.markers.playerHQ.x, z: s.pristine.markers.playerHQ.z }; });
    check(Math.hypot(sv.x - s3.hq.x, sv.z - s3.hq.z) < 0.01, `a saved game keeps the landing site (${Math.round(sv.x)}, ${Math.round(sv.z)})`);
    // Destroyed: a ruin, and the match is lost.
    await g(() => { const G = window.__game, h = G.match.teams[0].hq; G.damage.hitUnit(h, 1e6); G.step(1); G.render(); });
    const dead = await g(() => ({ ruined: window.__game.homeView.ruined, over: !!window.__game.match.over, winner: window.__game.match.over?.winner }));
    check(dead.ruined && dead.over && dead.winner === 1, `destroyed: a ruin, the match lost (${JSON.stringify(dead)})`);
  }
  check(!w.errors.length, `${name}: no errors (${w.errors.slice(0, 3).join(' | ')})`);
  await ctx.close();
}

await run('iPad Pro 11 landscape', 'ipad', true);
await run('iPhone 13 landscape', 'phone', false);
await browser.close();
server.close();
done();
