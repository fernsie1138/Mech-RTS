// The browser's "ResizeObserver loop completed with undelivered notifications" notice (v98) is harmless and must not
// bring up the on-screen error box (Safari reported it at the start of a match), while a real error still does.
// Run: node tests/resize-notice.mjs
import { serve, playwright, checker } from './harness.mjs';

const { chromium, devices } = playwright;
const { check, done } = checker();
const server = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ ...devices['iPad Pro 11 landscape'] })).newPage();
await page.goto(server.url + '?sandbox');
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
const fatal = () => page.evaluate(() => { const f = document.getElementById('fatal'); return f.style.display === 'flex' ? f.textContent : ''; });
await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.', filename: location.href, lineno: 0 })));
await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop limit exceeded' })));
const a = await fatal();
check(a === '', `the ResizeObserver notice shows no error box ("${a}")`);
// The selection panel's placing still runs (a frame after a watched element changes size).
await page.evaluate(() => { document.getElementById('console').style.paddingTop = '3px'; });
await page.waitForTimeout(300);
await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'Something real broke', filename: location.href, lineno: 7 })));
const b = await fatal();
check(/Something real broke/.test(b), `a real error still shows ("${b}")`);
await browser.close(); server.close();
done();
