// Shared helpers for headless tests: a static file server for the repo and a Playwright loader.
// Playwright is pre-installed globally, so it is loaded with require() (ES imports can't see it).
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const OUT = join(ROOT, 'tests', 'out');
export const playwright = createRequire(import.meta.url)('playwright');

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.css': 'text/css', '.svg': 'image/svg+xml',
};

export async function serve() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end('not found'); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  return { url, close: () => new Promise(r => server.close(r)) };
}

export async function outDir() { await mkdir(OUT, { recursive: true }); return OUT; }

// Tiny assertion collector so one run reports every failure.
export function checker() {
  const failures = [];
  const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failures.push(msg); };
  const done = () => {
    console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nall checks passed');
    process.exitCode = failures.length ? 1 : 0;
  };
  return { check, done };
}

// Watches a page for console errors, uncaught exceptions, failed requests and off-site requests.
export function watchPage(page, baseUrl) {
  const errors = [], external = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', r => errors.push('requestfailed: ' + r.url()));
  page.on('response', r => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
  page.on('request', r => { if (!r.url().startsWith(baseUrl) && !r.url().startsWith('data:')) external.push(r.url()); });
  return { errors, external };
}

// Title screen -> New Game -> the map already loaded (marked "go" in the map list): starts the match.
// (v130: then your dropship lands at the map's HQ spot at once, unless land is false: the choice is left open.)
export async function newGame(page, { land = true } = {}) {
  await page.tap('#btnStart');
  // The one New Game screen (v115, ui/setup.js): factions, map, HQ, difficulty, tactics; it starts on the map this
  // page has loaded and its usual HQ, so Start begins the match here.
  await page.waitForSelector('#setupMenu #setMaps .btn.on', { state: 'visible', timeout: 40000 });
  await page.tap('#btnSetupGo');
  if (land) await landNow(page);
}
// A new match first asks where your dropship lands (v130): land it at the map's HQ spot at once and start. (A match
// that doesn't ask, e.g. a PFL side or the Testing Area: nothing to do.)
export async function landNow(page, timeout = 180000) {
  await page.waitForFunction(() => window.__game?.ready && (window.__game.landing?.choosing || window.__game.game.started), null, { timeout });
  await page.evaluate(() => { const G = window.__game; if (G.landing?.choosing) { const P = G.map.markers.playerHQ; G.land(P.x, P.z, false); } });
}

// The editor's tool menu (v57): tools sit in category submenus. Open the tool's category, then tap the tool.
export async function tapTool(page, tool) {
  const cat = await page.evaluate(t => window.__editor.toolCat(t), tool);
  if (cat && !(await page.isVisible(`#sub [data-tool="${tool}"]`))) await page.tap(`#tools .cat[data-cat="${cat}"]`);
  await page.tap(`[data-tool="${tool}"]`);
}

// The build buttons live in the console's context area (v82): shown for the building that makes the unit (a tap on
// your Mech Lab / Barracks / HQ). Show them for unit type k's building (a stand-in if you have none yet).
export async function showBuild(page, k) {
  await page.evaluate(k => {
    const G = window.__game, prod = G.config.PRODUCER[k];
    const h = G.units.structures.find(s => s.alive && s.team === 0 && s.type === prod && s.built >= 1);
    G.console.showProducer(h || { type: prod, alive: true, queue: [] });
  }, k);
}
// Tap unit type k's build button.
export async function tapCard(page, k) { await showBuild(page, k); await page.tap(`.card[data-type="${k}"]`); }
