// Playing as the Insectoids (v116): their finished Mech Lab shows the Drone, Buller and Insectoid Assault build
// buttons (none of the UE's), and a tap queues one, which comes out of the Mech Lab. Their HQ makes Engineers. No errors.
// Run: node tests/insect-player.mjs
import { serve, outDir, playwright, checker, watchPage, landNow } from './harness.mjs';
import { join } from 'node:path';

const { chromium, devices } = playwright;
const { check, done } = checker();
const out = await outDir();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'] });
const page = await ctx.newPage();
const w = watchPage(page, server.url);
const g = (fn, a) => page.evaluate(fn, a);
await page.goto(server.url);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
await g(() => { localStorage.setItem('mechrts.myFaction', 'insectoid'); localStorage.setItem('mechrts.faction', 'human'); });
await page.goto(server.url + '?map=sample&start=1&fog=0');
await landNow(page);
await page.waitForFunction(() => window.__game?.ready && window.__game.game.started, null, { timeout: 60000 });
const f = await g(() => window.__game.match.factions.join());
check(f === 'insectoid,human', `you are the Insectoids (${f})`);
// A finished Mech Lab of yours beside the HQ; tap it (its panel).
const lab = await g(() => {
  const G = window.__game, h = G.match.teams[0].hq; G.ai.step = () => {};
  for (const d of [16, 20, 24]) for (let k = 0; k < 16; k++) {
    const x = h.x + Math.sin(k / 16 * Math.PI * 2) * d, z = h.z + Math.cos(k / 16 * Math.PI * 2) * d;
    if (G.construction.plan('mechlab', x, z, null, null, 0, 0)[0].ok) { const s = G.units.addStructure('mechlab', 0, x, z); G.nav.flush(); G.match._prod(s); G.console.showProducer(s); return true; }
  }
  return false;
});
await page.waitForTimeout(1500);
const cards = await g(() => [...document.querySelectorAll('#ctxCards .card')].filter(c => c.style.display !== 'none').map(c => c.dataset.type).join());
check(lab && cards === 'idrone,ibuller,iassault,ibomber', `the Mech Lab's build buttons: ${cards}`);
await page.screenshot({ path: join(out, 'insect-player-mechlab.png') });
const n0 = await g(() => window.__game.units.list.filter(u => u.team === 0).length);
await g(() => { window.__game.match.teams[0].credits = 2000; });
await page.tap('#ctxCards .card[data-type="idrone"]');
const q = await g(() => window.__game.match.queued(0).join());
check(q === 'idrone', `a tap on Drone queues one (${q})`);
await g(() => { const G = window.__game; G.pause(); G.step(8); });
const made = await g(n0 => window.__game.units.list.filter(u => u.team === 0).slice(n0).map(u => u.type).join(), n0);
check(made === 'idrone', `...and a Drone comes out (${made})`);
// The HQ: Engineers.
await g(() => { const G = window.__game; G.console.showProducer(G.match.teams[0].hq); });
const hq = await g(() => [...document.querySelectorAll('#ctxCards .card')].filter(c => c.style.display !== 'none').map(c => c.dataset.type).join());
check(hq === 'builder', `the HQ makes Engineers (${hq})`);
check(w.errors.length === 0, `no errors${w.errors.length ? ': ' + w.errors.slice(0, 3).join(' | ') : ''}`);
await browser.close();
await server.close();
done();
