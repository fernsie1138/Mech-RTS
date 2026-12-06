// Makes assets/cliff.jpg (4 rock tiles, 2 x 2 cells of 768 x 512, the photos' own shape) from David's sheet assets/cliff-source.png (four
// rock-face photos on a white grid). The tiles are found by scanning for the non-white areas, trimmed a little at the
// edges and scaled to 768 x 512. The game lays them over cliff faces (terrain/chunks.js), a random tile per cell,
// blended into each other, so they don't need to tile seamlessly.
// Run: node tools/make-cliff.mjs        (uses the headless Chromium that the tests use, for its canvas)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const src = 'data:image/png;base64,' + readFileSync(new URL('../assets/cliff-source.png', import.meta.url)).toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage();
const out = await page.evaluate(async src => {
  const img = new Image(); img.src = src; await img.decode();
  const W = img.width, H = img.height, SW = 768, SH = 512, COLS = 2, ROWS = 2;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const k = c.getContext('2d'); k.drawImage(img, 0, 0);
  const p = k.getImageData(0, 0, W, H).data;
  const white = (x, y) => { const i = (y * W + x) * 4; return p[i] > 225 && p[i + 1] > 225 && p[i + 2] > 225; };
  // A line is a gap if (nearly) all of it is white; runs of non-gap lines are the tiles.
  const gapCol = x => { let n = 0; for (let y = 0; y < H; y += 4) n += white(x, y); return n > H / 4 * 0.8; };
  const gapRow = y => { let n = 0; for (let x = 0; x < W; x += 4) n += white(x, y); return n > W / 4 * 0.8; };
  const runs = (n, gap) => { const r = []; let s = -1; for (let i = 0; i <= n; i++) { const on = i < n && !gap(i); if (on && s < 0) s = i; if (!on && s >= 0) { if (i - s > 60) r.push([s, i]); s = -1; } } return r; };
  const cols = runs(W, gapCol), rows = runs(H, gapRow), tiles = [];
  for (const [y0, y1] of rows) for (const [x0, x1] of cols) tiles.push([x0, y0, x1, y1]);
  const atlas = document.createElement('canvas'); atlas.width = SW * COLS; atlas.height = SH * ROWS;
  const a = atlas.getContext('2d');
  tiles.slice(0, 4).forEach(([x0, y0, x1, y1], n) => {
    const inset = 6;
    a.drawImage(img, x0 + inset, y0 + inset, x1 - x0 - 2 * inset, y1 - y0 - 2 * inset, (n % COLS) * SW, Math.floor(n / COLS) * SH, SW, SH);
  });
  return { url: atlas.toDataURL('image/jpeg', 0.8), tiles: tiles.length, boxes: tiles.map(t => t.join(',')) };
}, src);
await browser.close();
writeFileSync(new URL('../assets/cliff.jpg', import.meta.url), Buffer.from(out.url.split(',')[1], 'base64'));
console.log(`assets/cliff.jpg: ${Math.min(4, out.tiles)} tiles (found ${out.tiles}: ${out.boxes.join(' | ')})`);
