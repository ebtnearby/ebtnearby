// Headless Chrome check of the saved location and the location chip (owner 2026-12-23). Not part of
// `node scripts/test.mjs` (needs Playwright). Build with GA4 on first, then:
//   PLAYWRIGHT=/path/to/playwright-core/index.mjs node scripts/tests/location.browser.mjs [screenshot dir]
// Geolocation is a fake point in Atlanta; every call to getCurrentPosition is counted on the page, so "no prompt"
// means the browser was never asked. GA hits and map tiles are answered locally.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const port = 9030 + Math.floor(Math.random() * 40);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const BASE = `http://localhost:${port}`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
const ME = { latitude: 33.749, longitude: -84.388 };
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log(`not ok ${n} - ${m}`); } else console.log(`ok ${n} - ${m}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function ctx({ width = 390, height = 844, dark = false, init = {} } = {}) {
  const c = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width, height }, userAgent: UA, colorScheme: dark ? 'dark' : 'light',
    isMobile: width < 641, hasTouch: width < 641 });
  await c.grantPermissions(['geolocation']);
  await c.setGeolocation(ME);
  await c.addInitScript(([store]) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    window.__geo = 0;
    const orig = Geolocation.prototype.getCurrentPosition;
    Geolocation.prototype.getCurrentPosition = function (...a) { window.__geo++; return orig.apply(this, a); };
    localStorage.setItem('ebtn-consent', 'granted');
    sessionStorage.setItem('ebtn-promo-peek', '1');
    if (sessionStorage.getItem('loc-init')) return;
    sessionStorage.setItem('loc-init', '1');
    for (const [k, [where, v]] of Object.entries(store)) (where === 'session' ? sessionStorage : localStorage).setItem(k, v);
  }, [init]);
  const hits = [];
  await c.route(/google-analytics\.com|googletagmanager|cloudflareinsights/, (r) => { hits.push(decodeURIComponent(r.request().url() + '\n' + (r.request().postData() || ''))); r.fulfill({ status: 204, body: '' }); });
  await c.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  const page = await c.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  return { c, page, hits, errors };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ebtn-loc')));
const geo = (page) => page.evaluate(() => window.__geo);
const chipText = (page) => page.evaluate(() => { const c = document.getElementById('loc-chip'); return c && !c.hidden && c.getClientRects().length ? c.querySelector('.lchip-t').textContent : ''; });
const closeSheet = async (page) => { await page.click('#sheet .sheet-done'); await wait(450); };
// The page title and address (dt, dl) name the page's own county; everything else must not carry the visitor's place.
const leaks = (hits) => hits.map((h) => h.replace(/(^|[?&\n])d[tl]=[^&\n]*/g, '')).filter((h) => /33\.74|84\.38|33\.75|-84\.3|Fulton[+ ]County,[+ ]GA|Near[+ ]Fulton|Location[+ ]saved/.test(h));
// WCAG contrast of an element's text (or icon) colour on the chip background.
const contrast = (page, sel) => page.evaluate((sel) => {
  const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const fg = rgb(getComputedStyle(document.querySelector(sel)).color), bg = rgb(getComputedStyle(document.getElementById('loc-chip')).backgroundColor);
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100;
}, sel);
const rect = (page, sel) => page.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const meet = (a, b) => a && b && a.w && b.w && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
const report = [];

// 1. Phone: Near me saves it, the chip shows with the county, new pages and tabs reuse it, the X removes it
{
  const { c, page, hits, errors } = await ctx();
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' });
  ok(!(await saved(page)) && !(await chipText(page)), 'phone: nothing saved, no chip before Near me');
  await page.click('#near-go');
  await page.waitForSelector('#sheet-body .stores', { timeout: 15000 }); await wait(500);
  const v = await saved(page);
  ok(v && v.lat === 33.749 && v.lon === -84.388 && Date.now() - v.at < 60000, `location saved in localStorage, rounded: ${JSON.stringify(v)}`);
  ok(v && /^[A-Z][A-Za-z .'-]+ (County|Parish|Borough|city), [A-Z]{2}$/.test(v.place || ''), `place name from the site's counties: ${v && v.place}`);
  ok(await geo(page) === 1, 'the browser was asked once');
  ok(!(await page.evaluate(() => sessionStorage.getItem('ebtn-loc'))), 'not in sessionStorage');
  await closeSheet(page);
  const t = await chipText(page);
  ok(t === `Near ${v.place}`, `chip shows "${t}"`);
  ok(await page.getAttribute('#loc-chip .lchip-x', 'aria-label') === 'Remove my location', 'X has the label "Remove my location"');
  const chip = await rect(page, '#loc-chip'), go = await rect(page, '#loc-chip .lchip-go'), x = await rect(page, '#loc-chip .lchip-x');
  const tab = await rect(page, '.tabbar');
  ok(go.h >= 44 && x.h >= 44 && x.w >= 44 && go.w >= 44, `targets 44px or more (chip ${go.w.toFixed(0)}x${go.h.toFixed(0)}, X ${x.w.toFixed(0)}x${x.h.toFixed(0)})`);
  ok(chip.b <= tab.t && chip.l >= 0 && chip.r <= 390, 'chip above the tab bar, inside the screen');
  await page.evaluate(() => scrollTo(0, 2500)); await wait(500);
  ok(!meet(await rect(page, '#loc-chip'), await rect(page, '#to-top')) && !meet(await rect(page, '#loc-chip'), await rect(page, '#to-end')), 'chip clear of the scroll buttons');
  await shot(page, 'phone-390-light-scrolled');
  await page.evaluate(() => scrollTo(0, 0)); await wait(400);
  await shot(page, 'phone-390-light');
  ok(await page.locator('main .dist').count() > 0, 'distances on the page list');

  // a new page in the same tab: no prompt, chip, banner and distances from the saved location
  await page.goto(BASE + '/georgia/atlanta/', { waitUntil: 'networkidle' }); await wait(800);
  ok(await geo(page) === 0 && await chipText(page) === `Near ${v.place}`, 'new page: chip shown, the browser not asked');
  ok(await page.locator('#near-top:not([hidden]) .chip').count() > 0, 'new page: closest-by-type banner from the saved location');
  ok(await page.locator('main .dist').count() > 0, 'new page: distances');
  // a new tab (a later visit): sessionStorage is empty there, localStorage is not
  const p2 = await c.newPage();
  await p2.evaluate(() => 0).catch(() => {});
  await p2.goto(BASE + '/georgia/dekalb-county/', { waitUntil: 'networkidle' }); await wait(800);
  ok(await geo(p2) === 0 && await chipText(p2) === `Near ${v.place}`, 'new tab: chip shown, the browser not asked');
  // the chip opens the near-me results, still without asking
  await page.click('#loc-chip .lchip-go');
  await page.waitForSelector('#sheet-body .stores', { timeout: 15000 }); await wait(400);
  ok(await page.textContent('#sheet-title') === 'Near you' && await geo(page) === 0, 'chip tap: near-me results, no prompt');
  await closeSheet(page);
  // the X
  await page.click('#loc-chip .lchip-x'); await wait(500);
  ok(!(await saved(page)), 'X: removed from localStorage');
  ok(!(await chipText(page)), 'X: chip hidden');
  ok(await page.locator('#near-top:not([hidden])').count() === 0 && await page.locator('.dist').count() === 0, 'X: banner and distances gone');
  ok(/removed from this device/.test(await page.textContent('[role="status"].vh')), 'X: removal announced');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.id === 'near-go'), 'X: focus moves to Near me');
  await wait(300);
  ok(!(await chipText(p2)), 'X: the other tab drops its chip too');
  await page.click('#near-go'); await page.waitForSelector('#sheet-body .stores', { timeout: 15000 });
  ok(await geo(page) === 1, 'after X, Near me asks again');
  await closeSheet(page);
  ok(!leaks(hits).length, `no location or place name in any GA hit ${leaks(hits).slice(0, 1)}`);
  const clicks = hits.filter((h) => /en=ui_click/.test(h) && /loc_chip/.test(h));
  ok(clicks.length >= 2 && clicks.every((h) => /click_text=(Location[+ ]chip|Remove[+ ]my[+ ]location)/.test(h)), 'chip clicks: area loc_chip, fixed labels');
  ok(hits.some((h) => /en=near_me_forget/.test(h) && /ep\.via=chip/.test(h)), 'near_me_forget via chip');
  ok(!errors.length, `phone: no page errors ${errors}`);
  report.push(['light', await contrast(page, '#loc-chip .lchip-t'), await contrast(page, '#loc-chip .lchip-x'), await contrast(page, '#loc-chip .lchip-go svg')]);
  await c.close();
}

// 2. Dark mode, 320 px wide, the old sessionStorage value and an expired one
{
  const old = JSON.stringify({ lat: 33.749, lon: -84.388 });
  const { c, page, errors } = await ctx({ width: 320, height: 640, dark: true, init: { 'ebtn-loc': ['session', old] } });
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' }); await wait(900);
  const v = await saved(page);
  ok(v && v.lat === 33.749 && v.at > 0 && v.place, `old this-visit value moved to localStorage: ${JSON.stringify(v)}`);
  ok(!(await page.evaluate(() => sessionStorage.getItem('ebtn-loc'))), 'old value removed from sessionStorage');
  ok(await geo(page) === 0 && (await chipText(page)).startsWith('Near '), '320 dark: chip from the old value, no prompt');
  ok(!(await sideways(page)), '320: no sideways scroll');
  const chip = await rect(page, '#loc-chip');
  ok(chip.l >= 0 && chip.r <= 320 && chip.r <= 320 - 12 - 44, '320: chip inside the screen, left of the scroll buttons');
  report.push(['dark', await contrast(page, '#loc-chip .lchip-t'), await contrast(page, '#loc-chip .lchip-x'), await contrast(page, '#loc-chip .lchip-go svg')]);
  await shot(page, 'phone-320-dark');
  ok(!errors.length, `320: no page errors ${errors}`);
  await c.close();
}
{
  const stale = JSON.stringify({ lat: 33.749, lon: -84.388, at: Date.now() - 31 * 864e5, place: 'Fulton County, GA' });
  const { c, page } = await ctx({ init: { 'ebtn-loc': ['local', stale] } });
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' }); await wait(500);
  ok(!(await chipText(page)) && !(await saved(page)), '31 days old: dropped, no chip');
  await page.click('#near-go'); await page.waitForSelector('#sheet-body .stores', { timeout: 15000 });
  ok(await geo(page) === 1, '31 days old: Near me asks again');
  await c.close();
}

// 3. Computers: the chip in the sticky search bar, nothing overlapping, at 1440, 900 and 641
for (const [width, height] of [[1440, 900], [900, 800], [641, 800]]) {
  const fresh = JSON.stringify({ lat: 33.749, lon: -84.388, at: Date.now(), place: 'Fulton County, GA' });
  const { c, page, errors } = await ctx({ width, height, init: { 'ebtn-loc': ['local', fresh] } });
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' }); await wait(600);
  await page.evaluate(() => scrollTo(0, 1600)); await wait(700);
  const inBar = await page.evaluate(() => !!document.querySelector('#sbar.show #loc-chip:not([hidden])'));
  ok(inBar && await chipText(page) === 'Near Fulton County, GA', `${width}: chip in the docked search bar`);
  const parts = await page.evaluate(() => [...document.querySelectorAll('#sbar .sbar-in > *, #sbar #search > *')]
    .filter((e) => e.offsetParent && getComputedStyle(e).display !== 'none').map((e) => { const r = e.getBoundingClientRect(); return { n: e.className || e.tagName, l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; }));
  const top = parts.filter((p) => !/sbar-dock/.test(p.n));
  let clash = '';
  for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
    const a = top[i], b = top[j];
    if (a.w && b.w && a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b && b.t < a.b && !(/search/.test(a.n) || /search/.test(b.n))) clash = `${a.n} / ${b.n}`;
  }
  const field = parts.find((p) => /field/.test(p.n));
  ok(!clash, `${width}: nothing in the bar overlaps ${clash}`);
  ok(field && field.w >= 150, `${width}: the search field keeps room (${field && field.w.toFixed(0)} px)`);
  ok(!(await sideways(page)), `${width}: no sideways scroll`);
  const go = await rect(page, '#loc-chip .lchip-go'), x = await rect(page, '#loc-chip .lchip-x');
  ok(go.h >= 44 && x.w >= 44 && x.h >= 44, `${width}: targets 44px or more`);
  ok(await page.evaluate(() => getComputedStyle(document.getElementById('near-go')).display === 'none'), `${width}: the chip takes the place of the bar's Near me button`);
  if (width === 1440) {
    await shot(page, 'desktop-1440-light');
    await page.focus('#loc-chip .lchip-x');
    const ring = await page.evaluate(() => getComputedStyle(document.querySelector('#loc-chip .lchip-x')).outlineStyle);
    ok(ring === 'solid', '1440: visible focus ring on the X');
    await page.keyboard.press('Enter'); await wait(400);
    ok(!(await saved(page)) && !(await page.evaluate(() => !!document.querySelector('#loc-chip:not([hidden])'))), '1440: Enter on the X removes it');
  }
  ok(!errors.length, `${width}: no page errors ${errors}`);
  await c.close();
}
{
  const fresh = JSON.stringify({ lat: 33.749, lon: -84.388, at: Date.now(), place: 'Fulton County, GA' });
  const { c, page } = await ctx({ width: 1440, height: 900, dark: true, init: { 'ebtn-loc': ['local', fresh] } });
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' }); await wait(500);
  await page.evaluate(() => scrollTo(0, 1600)); await wait(700);
  await shot(page, 'desktop-1440-dark');
  report.push(['dark (bar)', await contrast(page, '#loc-chip .lchip-t'), await contrast(page, '#loc-chip .lchip-x'), await contrast(page, '#loc-chip .lchip-go svg')]);
  await c.close();
}
for (const [mode, text, xi, pin] of report) {
  ok(text >= 4.5 && xi >= 3 && pin >= 3, `contrast ${mode}: text ${text}:1, X ${xi}:1, pin ${pin}:1 (AA: 4.5 text, 3 icons)`);
}

await browser.close();
server.kill();
console.log(fails.length ? `\n${fails.length} failed:\n${fails.join('\n')}` : `\nall ${n} passed`);
process.exit(fails.length ? 1 : 0);
