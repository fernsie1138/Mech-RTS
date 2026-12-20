// Spaceport buildings and spacecraft (v59). Editor: a button for each, each can be placed and is saved in the map;
// a spacecraft tool on an empty landing pad sets the ship down on the pad (lined up, on its deck); on a pad that
// already has a ship it selects instead. Game: they draw, block movement where they stand on the ground, break up
// piece by piece under cannon fire, and fuel tanks / reactor core / a ship's fuel section blow up. No errors.
// Run: node tests/spaceport.mjs
import { serve, outDir, playwright, checker, watchPage } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const INFRA = ['bigpad', 'gantry', 'fueldepot', 'cargo', 'mast', 'radar', 'generator'];
const SHIPS = ['shuttle', 'lander', 'freighter'];
let mapJson = null;

// ---- Editor ----
{
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
  const page = await ctx.newPage();
  page.setDefaultTimeout(240000);
  const w = watchPage(page, server.url);
  await page.goto(server.url + 'editor.html');
  await page.waitForFunction(() => window.__editor?.ready, null, { timeout: 240000 });
  const r = await page.evaluate(async ({ INFRA, SHIPS }) => {
    const E = window.__editor;
    const { blankMap } = await import('./src/maps/loader.js');
    E.replaceMap(blankMap('Spaceport'), 'new');
    const placed = [];
    const put = (t, x, z) => { E.selectTool(t); const n0 = E.map.buildings.length; E.buildingTap(x, z); placed.push(E.map.buildings.length === n0 + 1 && E.map.buildings.at(-1).type === t); return E.map.buildings.length - 1; };
    // The infrastructure in a row at the back; pads at the front, ships set down on them.
    INFRA.forEach((t, k) => put(t, -96 + k * 32, -60));
    const pads = [put('landingpad', -60, 30), put('bigpad', -20, 30), put('landingpad', 20, 30), put('landingpad', 52, 30)];
    const shipOn = {};
    for (const [t, pi] of [['shuttle', pads[0]], ['freighter', pads[1]], ['lander', pads[3]]]) {
      const p = E.map.buildings[pi], i = put(t, p.x + 2.5, p.z - 1.5), d = E.map.buildings[i];
      const pb = E.view.buildings.list[pi];
      shipOn[t] = { centred: Math.hypot(d.x - p.x, d.z - p.z) < 1e-6, y: d.y - pb.y, sel: E.selected === i };
    }
    // A second ship on an occupied pad: selects the ship there instead.
    E.selectTool('lander');
    const n0 = E.map.buildings.length; E.buildingTap(E.map.buildings[pads[3]].x, E.map.buildings[pads[3]].z);
    const occupied = E.map.buildings.length === n0 && E.map.buildings[E.selected]?.type === 'lander';
    // A ship on open ground stands on the ground.
    const gi = put('shuttle', 90, 60), gd = E.map.buildings[gi];
    E.selectTool('arrow');
    const { serializeMap, deserializeMap } = await import('./src/maps/format.js');
    const json = JSON.parse(JSON.stringify(await serializeMap(E.map)));
    const back = await deserializeMap(json);
    const v = E.view;
    v.rts.target.set(-10, 0, -10); v.rts.distance = 150; v.rts.yaw = 0.3; v.rts.pitch = 0.8; v.rts.update(0); v.update(0, Infinity); v.render();
    return { placed, shipOn, occupied, ground: gd.y === undefined, saved: back.buildings.map(b => b.type), ys: back.buildings.filter(b => b.y !== undefined).length,
      buttons: [...INFRA, ...SHIPS].filter(t => document.querySelector(`#sub [data-tool="${t}"]`)).length, cat: !!document.querySelector('#tools .cat[data-cat="ships"]'), rocket: !!document.querySelector('#sub [data-tool="rocket"]'), json };
  }, { INFRA, SHIPS });
  mapJson = r.json;
  check(!r.rocket, 'v137: no Rocket in the Spacecraft menu');
  check(r.buttons === INFRA.length + SHIPS.length && r.cat, `the editor has a button for each (${r.buttons}), the ships under a Spacecraft category`);
  check(r.placed.every(Boolean), `each can be placed (${r.placed.filter(Boolean).length} placed)`);
  for (const t of SHIPS) {
    const s = r.shipOn[t], top = t === 'freighter' ? 0.6 : 0.5;
    check(s.centred && Math.abs(s.y - top) < 1e-6 && s.sel, `${t}: tapped on a landing pad, it is set down in the middle of the pad, on its deck (+${s.y.toFixed(2)})`);
  }
  check(r.occupied, 'tapping a pad that already has a ship selects the ship (no second one)');
  check(r.ground, 'a ship placed on open ground stands on the ground');
  check([...INFRA, ...SHIPS].every(t => r.saved.includes(t)) && r.ys === 3, `they are saved in the map file and load back (the 3 ships on pads keep their height)`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'spaceport-editor.png') });
  // Close-ups.
  for (const [name, x, z, d, yaw] of [['spaceport-pads', -20, 30, 70, 0.5], ['spaceport-infra-a', -64, -60, 62, 0.3], ['spaceport-infra-b', 16, -60, 62, 0.3],
    ['spaceport-ships', 36, 30, 60, 3.6], ['spaceport-shuttle', -60, 30, 34, 2.4], ['spaceport-cargo', 0, -60, 40, 3.4], ['spaceport-power', 80, -60, 60, 3.6]]) {
    await page.evaluate(([x, z, d, yaw]) => { const v = window.__editor.view; v.rts.target.set(x, 4, z); v.rts.distance = d; v.rts.yaw = yaw; v.rts.pitch = 0.5; v.rts.update(0); v.update(0, Infinity); v.render(); }, [x, z, d, yaw]);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, name + '.png') });
  }
  check(w.errors.length === 0, `editor: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
  await ctx.close();
}

// ---- In a game (sandbox) ----
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
page.setDefaultTimeout(240000);
const w = watchPage(page, server.url);
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 240000 });
const g = await page.evaluate(async ({ INFRA, SHIPS }) => {
  const G = window.__game, B = G.buildings;
  G.pause();
  // Count the big blasts (an exploding tank is set off as a shell burst: damage.js).
  let shells = 0;
  const explode = G.damage.explode.bind(G.damage);
  G.damage.explode = (x, z, wpn, ...rest) => { if (wpn === 'shell') shells++; return explode(x, z, wpn, ...rest); };
  const res = {};
  const spots = [[-60, -80], [-20, -80], [20, -80], [60, -80], [-60, -40], [-20, -40], [20, -40], [60, -40], [-60, 0], [-20, 0], [20, 0]];
  const list = [...INFRA, ...SHIPS].map((type, k) => { const [x, z] = spots[k]; return B.list.indexOf(B._add({ type, x, z, rot: 0 })); });
  G.view.buildingView.setBuildings(B);
  G.nav.rebuild?.(); G.nav.flush();
  // Each: blocked where a ground-level structural piece stands.
  for (const [k, type] of [...INFRA, ...SHIPS].entries()) {
    const b = B.list[list[k]], ps = B.piecesOf(b);
    const p = ps.find(p => p.structural && p.py - p.sy / 2 < b.y + 1.5);
    res[type] = { pieces: ps.length, blocked: p ? B.blockedAt(p.px, p.pz) : null };
  }
  // Shoot each with cannon rounds from the front: it breaks up bit by bit.
  for (const [k, type] of [...INFRA, ...SHIPS].entries()) {
    const b = B.list[list[k]], n = b.count, shells0 = shells;
    let first = null, shots = 0;
    for (; shots < 400 && B.piecesOf(b).some(p => p.alive && p.structural); shots++) {
      const alive = B.piecesOf(b).filter(p => p.alive && p.structural);
      const p = alive[shots % alive.length];
      G.damage.explode(p.px, p.pz, 'cannon', p.py);
      if (shots === 2) first = B.piecesOf(b).filter(p => p.alive).length / n;
      if (shots % 10 === 9) G.step(0.2);
    }
    G.step(1);
    res[type].after3 = first; res[type].shots = shots; res[type].state = b.state;
    res[type].boom = shells > shells0;
    res[type].expl = B.piecesOf(b).some(p => p.explosive);
  }
  G.rts.target.set(0, 0, -40); G.rts.distance = 120; G.rts.update(0); G.render();
  return res;
}, { INFRA, SHIPS });
for (const t of [...INFRA, ...SHIPS]) {
  const r = g[t];
  check(r.blocked !== false, `${t}: ${r.pieces} pieces; its standing parts block movement (${r.blocked})`);
  check(r.after3 > 0.5 && r.state === 'rubble', `${t}: three rounds break only part of it (${Math.round(r.after3 * 100)}% left), ${r.shots} bring it down to rubble`);
  if (r.expl) check(r.boom, `${t}: its fuel / core blows up when destroyed`);
}
await page.screenshot({ path: join(out, 'spaceport-game.png') });
check(w.errors.length === 0, `game: no console/page errors${w.errors.length ? ':\n   ' + w.errors.join('\n   ') : ''}`);
await browser.close();
await server.close();
done();
