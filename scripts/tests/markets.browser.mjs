// Headless Chrome check of the farmers market directory details (not part of `node scripts/test.mjs`: it needs
// Playwright and a build that has `.cache/state/markets.json`). Build with GA4 on first, then:
//   PLAYWRIGHT=/path/to/node_modules/playwright-core node scripts/tests/markets.browser.mjs
// Optional SHOTS=<dir> saves screenshots of a card and the pop-up at 1440 and 375 px, light and dark.
// Checks: cards show market days, foods and the listing date (and "May be out of date" only on old listings); the
// pop-up adds Market days, Sells, EBT at the market and a "See the listing" link (new tab, nofollow); cards drawn
// in the browser (itemHTML) carry the same block; AA contrast; no sideways scroll; the listing URL never in a hit.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const port = 9030 + Math.floor(Math.random() * 40);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const BASE = `http://localhost:${port}`;
const PAGE = '/georgia/clarke-county/';
const FRESH = '1686732', OLD = '1713359'; // Marigold Market (listing Mar 2025), Athens Farmers Market (Dec 2020)
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const SHOTS = process.env.SHOTS || process.argv[2] || '';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log(`not ok ${n} - ${m}`); } else console.log(`ok ${n} - ${m}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open({ width, height, dark }) {
  const c = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width, height }, userAgent: UA,
    colorScheme: dark ? 'dark' : 'light', isMobile: width < 641, hasTouch: width < 641 });
  await c.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    localStorage.setItem('ebtn-consent', 'granted'); localStorage.removeItem('ebtn-type');
    sessionStorage.setItem('ebtn-promo-peek', '1');
  });
  const hits = [];
  await c.route(/google-analytics\.com|googletagmanager|cloudflareinsights/, (r) => { hits.push(r.request().url() + ' ' + (r.request().postData() || '')); r.fulfill({ status: 204, body: '' }); });
  await c.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 204, body: '' }));
  const page = await c.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + PAGE, { waitUntil: 'load' }); await wait(300);
  return { c, page, hits, errors };
}

const contrast = (page, sel) => page.evaluate((sel) => {
  const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0) { layers.push(c); if ((c[3] ?? 1) >= 1) break; } }
    let out = [255, 255, 255];
    for (const c of layers.reverse()) { const a = c[3] ?? 1; out = out.map((v, i) => v * (1 - a) + c[i] * a); }
    return out;
  };
  return [...document.querySelectorAll(sel)].map((el) => { const a = lum(rgb(getComputedStyle(el).color)), b = lum(bgOf(el)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); });
}, sel);

try {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  for (const [width, height] of [[1440, 900], [375, 760]]) for (const dark of [false, true]) {
    const tag = `${width} ${dark ? 'dark' : 'light'}`;
    const { c, page, hits, errors } = await open({ width, height, dark });
    const card = (id) => page.$eval(`main li[data-id="${id}"]`, (li) => li.querySelector('.fmx')?.innerText || '');
    const fresh = await card(FRESH), old = await card(OLD);
    ok(/Market days: .*Saturday 9 AM to 1 PM/.test(fresh) && /Sells: fruit, vegetables/.test(fresh)
      && /Listing last updated Mar 2025 \(USDA farmers market directory, filled in by the market\)/.test(fresh) && !/out of date/.test(fresh),
    `${tag}: card shows market days, foods and the listing date`);
    ok(/Listing last updated Dec 2020/.test(old) && /May be out of date/.test(old), `${tag}: an old listing is marked possibly out of date`);
    const cr = [...await contrast(page, 'main .fmx > span, main .fmx b, main .fmd strong')];
    ok(cr.length && Math.min(...cr) >= 4.5, `${tag}: card text AA (lowest ${Math.min(...cr).toFixed(2)})`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: no sideways scroll`);
    if (SHOTS) {
      const li = await page.$(`main li[data-id="${OLD}"]`);
      await li.scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, -120)); await wait(150);
      await page.screenshot({ path: path.join(SHOTS, `card-${width}-${dark ? 'dark' : 'light'}.png`) });
    }
    // pop-up
    await page.click(`main li[data-id="${FRESH}"] .sn`);
    await page.waitForSelector('#store-pop .fmd', { timeout: 5000 });
    const pop = await page.$eval('#store-pop', (d) => ({
      rows: [...d.querySelectorAll('dt')].map((x) => x.textContent),
      text: d.querySelector('.pop-body').innerText,
      link: (() => { const a = [...d.querySelectorAll('a')].find((x) => x.textContent === 'See the listing'); return a && { href: a.href, target: a.target, rel: a.rel }; })(),
    }));
    ok(['Market days', 'Sells', 'EBT at the market'].every((k) => pop.rows.includes(k)), `${tag}: pop-up rows ${pop.rows.join(', ')}`);
    ok(/Listing last updated Mar 2025/.test(pop.text) && pop.link && /usdalocalfoodportal\.com\/fe\/flisting\/\?lid=\d+&directory_type=farmersmarket$/.test(pop.link.href)
      && pop.link.target === '_blank' && /noopener/.test(pop.link.rel) && /nofollow/.test(pop.link.rel), `${tag}: pop-up listing date and link`);
    const pcr = await contrast(page, '#store-pop dd, #store-pop .fmd, #store-pop .fmd strong, #store-pop .fmd a');
    ok(Math.min(...pcr) >= 4.5, `${tag}: pop-up text AA (lowest ${Math.min(...pcr).toFixed(2)})`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `popup-${width}-${dark ? 'dark' : 'light'}.png`) });
    // the listing link click is counted without its address or query
    await page.evaluate(() => { const a = [...document.querySelectorAll('#store-pop a')].find((x) => x.textContent === 'See the listing'); a.addEventListener('click', (e) => e.preventDefault(), { once: true }); a.click(); });
    await wait(300);
    ok(!hits.some((h) => /lid(=|%3D)\d/.test(h)), `${tag}: the listing id never in a GA hit`);
    if (width === 1440 && !dark) {
      // cards drawn in the browser (near-me sheet, ZIP results, map lists) carry the same block
      const drawn = await page.evaluate(async (id) => {
        const api = window.ebtnApi; const json = document.querySelector('main .stores[data-json]')?.dataset.json || '/data/ga/clarke-county.json';
        const s = (await api.countyStores(json)).find((x) => String(x.id) === id);
        const box = document.createElement('ul'); box.innerHTML = api.itemHTML(s, 'GA'); return box.querySelector('.fmx')?.innerText || '';
      }, FRESH);
      ok(/Market days:/.test(drawn) && /Listing last updated Mar 2025/.test(drawn), 'browser-drawn card has the details');
    }
    ok(!errors.length, `${tag}: no page errors ${errors.join(' | ')}`);
    await c.close();
  }
} finally {
  await browser.close(); server.kill();
}
console.log(fails.length ? `\n${fails.length} of ${n} failed` : `\nall ${n} passed`);
process.exit(fails.length ? 1 : 0);
