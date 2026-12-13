// Makes assets/moon.jpg (10 moon ground tiles, for the Moonscape tile set (v95), 4 x 3 cells of 256 x 256; the last two cells repeat tiles 1 and 2) from David's
// sheet assets/moon-source.png (ten square moon ground pictures on white). With an argument, another tile set's sheet
// the same way: `node tools/make-moon.mjs desert` makes assets/desert.jpg from assets/desert-source.png (v102). The tiles are found by scanning for the
// non-white areas, trimmed a little at the edges and scaled to 256 x 256. The game blends them together
// (terrain/chunks.js), so they don't need to tile seamlessly.
// Run: node tools/make-moon.mjs [name]       (uses the headless Chromium that the tests use, for its canvas)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const name = process.argv[2] || 'moon';
const src = 'data:image/png;base64,' + readFileSync(new URL(`../assets/${name}-source.png`, import.meta.url)).toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage();
const out = await page.evaluate(async src => {
  const img = new Image(); img.src = src; await img.decode();
  const W = img.width, H = img.height, S = 256, COLS = 4, ROWS = 3;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const k = c.getContext('2d'); k.drawImage(img, 0, 0);
  const p = k.getImageData(0, 0, W, H).data;
  const white = (x, y) => { const i = (y * W + x) * 4; return p[i] > 235 && p[i + 1] > 235 && p[i + 2] > 235; };
  // (The pictures have near-white highlights, so a line is a gap only when nearly all of it is white.)
  const runs = (n, test) => { const r = []; let s = -1; for (let i = 0; i <= n; i++) { const on = i < n && test(i); if (on && s < 0) s = i; if (!on && s >= 0) { if (i - s > 60) r.push([s, i]); s = -1; } } return r; };
  const share = (len, at) => { let w = 0; for (let t = 0; t < len; t++) if (at(t)) w++; return w / len; };
  const rows = runs(H, y => share(W, x => white(x, y)) < 0.5);
  const tiles = [];
  for (const [y0, y1] of rows) for (const [x0, x1] of runs(W, x => share(y1 - y0, t => white(x, y0 + t)) < 0.5)) tiles.push([x0, y0, x1, y1]);
  const atlas = document.createElement('canvas'); atlas.width = S * COLS; atlas.height = S * ROWS;
  const a = atlas.getContext('2d');
  tiles.slice(0, 10).forEach(([x0, y0, x1, y1], n) => {
    const inset = 4;
    a.drawImage(img, x0 + inset, y0 + inset, x1 - x0 - 2 * inset, y1 - y0 - 2 * inset, (n % COLS) * S, Math.floor(n / COLS) * S, S, S);
  });
  // The two spare cells get copies of the first tiles, so nothing black can bleed into the tiles from far away (mipmaps).
  for (const n of [10, 11]) a.drawImage(atlas, ((n - 10) % COLS) * S, 0, S, S, (n % COLS) * S, Math.floor(n / COLS) * S, S, S);
  return { url: atlas.toDataURL('image/jpeg', 0.86), tiles: tiles.length, boxes: tiles.map(t => t.join(',')) };
}, src);
await browser.close();
writeFileSync(new URL(`../assets/${name}.jpg`, import.meta.url), Buffer.from(out.url.split(',')[1], 'base64'));
console.log(`assets/${name}.jpg: ${Math.min(10, out.tiles)} tiles (found ${out.tiles}: ${out.boxes.join(' | ')})`);
