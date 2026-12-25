// Headless Chrome check of the home page's "EBT deposit dates" section and the "Near <county>" box (owner
// 2026-12-23; CLAUDE.md "Home: deposit dates and near you"). Not part of `node scripts/test.mjs` (needs
// Playwright). Build with GA4 on first, then:
//   PLAYWRIGHT=/path/to/playwright-core/index.mjs node scripts/tests/home.browser.mjs [screenshot dir]
// The location is put in localStorage the way site.js saves it; the browser is never asked. GA hits are answered
// locally and checked for any place name or coordinate.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const port = 9070 + Math.floor(Math.random() * 40);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const BASE = `http://localhost:${port}`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PLACES = {
  atlanta: { lat: 33.749, lon: -84.388 }, // Fulton County, GA: Georgia has a deposit page
  la: { lat: 47.606, lon: -122.332 }, // King County, WA: Washington has none (SKIPPED); key kept from when this was Los Angeles
  providence: { lat: 41.824, lon: -71.413 }, // Rhode Island: one day for everyone
};
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log(`not ok ${n} - ${m}`); } else console.log(`ok ${n} - ${m}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function ctx({ width = 390, height = 844, dark = false, where = null } = {}) {
  const c = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width, height }, userAgent: UA, colorScheme: dark ? 'dark' : 'light',
    isMobile: width < 641, hasTouch: width < 641 });
  await c.addInitScript(([p]) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); localStorage.setItem('ebtn-ga-local', '1');
    window.__geo = 0;
    Geolocation.prototype.getCurrentPosition = function () { window.__geo++; };
    localStorage.setItem('ebtn-consent', 'granted');
    sessionStorage.setItem('ebtn-promo-peek', '1');
    if (p && !sessionStorage.getItem('home-init')) { sessionStorage.setItem('home-init', '1'); localStorage.setItem('ebtn-loc', JSON.stringify({ ...p, at: Date.now() })); }
    // Layout shifts, and where the slot and the kind cards were at the first paint (before home.js can run).
    window.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    document.addEventListener('DOMContentLoaded', () => {
      const s = document.getElementById('near-home'), k = document.querySelector('.kinds-sec');
      if (s && k) window.__first = { slot: s.getBoundingClientRect().height, gap: k.getBoundingClientRect().top - s.getBoundingClientRect().top };
    });
  }, [where && PLACES[where]]);
  const hits = [];
  await c.route(/google-analytics\.com|googletagmanager|cloudflareinsights/, (r) => { hits.push(decodeURIComponent(r.request().url() + '\n' + (r.request().postData() || ''))); r.fulfill({ status: 204, body: '' }); });
  await c.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 204, body: '' }));
  const page = await c.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const loaded = []; page.on('request', (r) => loaded.push(r.url()));
  return { c, page, hits, errors, loaded };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const open = async (page) => { await page.goto(BASE + '/', { waitUntil: 'networkidle' }); await wait(700); };
const state = (page) => page.evaluate(() => {
  const s = document.getElementById('near-home'), k = document.querySelector('.kinds-sec'), you = document.querySelector('.tl.you');
  const key = document.querySelector('.you-key');
  return {
    hloc: document.documentElement.classList.contains('hloc'),
    slot: s.getBoundingClientRect().height, gap: k.getBoundingClientRect().top - s.getBoundingClientRect().top, first: window.__first,
    title: document.querySelector('#nh-h')?.textContent || '',
    rows: [...document.querySelectorAll('.nh-list li')].filter((li) => li.getClientRects().length).length,
    dist: [...document.querySelectorAll('.nh-meta b')].map((b) => b.textContent),
    dirs: [...document.querySelectorAll('.nh .dir')].filter((a) => a.getClientRects().length).map((a) => { const r = a.getBoundingClientRect(); return Math.min(r.width, r.height); }),
    dep: document.querySelector('.nh-dep')?.innerText || '', depHref: document.querySelector('.nh-dep a')?.getAttribute('href') || '',
    links: [...document.querySelectorAll('.nh a[data-nh]')].map((a) => [a.dataset.nh, a.getAttribute('href')]),
    you: you ? [you.dataset.st, you.getAttribute('aria-label')] : null, yous: document.querySelectorAll('.tl.you').length,
    key: key && getComputedStyle(key).display !== 'none' && getComputedStyle(key).visibility === 'visible' ? key.textContent : '',
    ring: you ? getComputedStyle(you).boxShadow : '',
    sideways: document.documentElement.scrollWidth > innerWidth + 1, cls: window.__cls,
  };
});
// WCAG contrast of each visible text element against the first opaque background behind it.
const contrastAll = (page, sel) => page.evaluate((sel) => {
  const rgba = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0.9)) return c; } return [255, 255, 255]; };
  let worst = 99, at = '';
  for (const el of document.querySelectorAll(sel)) {
    if (!el.getClientRects().length || ![...el.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim())) continue;
    const [a, b] = [lum(rgba(getComputedStyle(el).color)), lum(bgOf(el))].sort((x, y) => y - x);
    const r = (a + 0.05) / (b + 0.05);
    if (r < worst) { worst = r; at = `${el.tagName}.${el.className} "${el.textContent.trim().slice(0, 30)}"`; }
  }
  return [Math.round(worst * 100) / 100, at];
}, sel);
const leaks = (hits) => hits.filter((h) => /33\.74|84\.38|34\.05|118\.24|41\.82|71\.41|Fulton|Los[+ ]Angeles|Providence[+ ]County|Near[+ ]/.test(h.replace(/(^|[?&\n])d[tl]=[^&\n]*/g, '')));

// 1. No location: the static deposit section only, nothing reserved, home.js not loaded
for (const [width, height] of [[390, 844], [1440, 900]]) {
  const { c, page, errors, loaded } = await ctx({ width, height });
  await open(page);
  const s = await state(page);
  ok(!s.hloc && s.slot === 0 && !s.title && !s.yous && !s.key, `${width} no location: no box, no space kept, no state marked`);
  ok(!loaded.some((u) => /\/assets\/js\/home\.js/.test(u)), `${width} no location: home.js not loaded`);
  const tiles = await page.$$eval('.dep-tiles a', (as) => as.map((a) => [a.getAttribute('href'), a.innerText.replace(/\s+/g, ' '), Math.min(a.offsetWidth, a.offsetHeight)]));
  ok(tiles.length === 8 && tiles.every(([h, t, m]) => /^\/[a-z-]+\/deposit-dates\/$/.test(h) && /\d(st|nd|rd|th)/.test(t) && m >= 44), `${width}: 8 deposit tiles with a window, linked, 44px (${tiles.slice(0, 2).map((t) => t[1]).join('; ')})`);
  ok(await page.$eval('.dep-home .pill-dark', (a) => a.getAttribute('href')) === '/ebt-deposit-dates/', `${width}: link to all states`);
  const order = await page.evaluate(() => { const k = document.querySelector('.kinds-sec'), d = document.querySelector('.dep-home'), ch = document.querySelector('.chains-sec'); return k.compareDocumentPosition(d) & 4 && d.compareDocumentPosition(ch) & 4; });
  ok(order, `${width}: deposit section after the map, before the chains`);
  ok(!s.sideways, `${width}: no sideways scroll`);
  ok(!errors.length, `${width}: no page errors ${errors}`);
  if (width === 390) { await page.$eval('.dep-home', (e) => e.scrollIntoView()); await wait(300); await shot(page, 'deposit-390-light'); }
  await c.close();
}
{
  const { c, page } = await ctx({ width: 390, height: 844 });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  const html = await page.content();
  ok(/<section class="dep-home"/.test(html) && /dep-tiles/.test(html), 'deposit section is in the page HTML (crawlable)');
  await c.close();
}

// 2. Saved Atlanta location: the box, Georgia's deposit dates, the GA tile, no shift, the X removes it
const report = [];
for (const [width, height, dark] of [[390, 844, false], [390, 844, true], [1440, 900, false], [1440, 900, true]]) {
  const tag = `${width}-${dark ? 'dark' : 'light'}`;
  const { c, page, errors, hits } = await ctx({ width, height, dark, where: 'atlanta' });
  await open(page);
  await page.waitForSelector('.nh-list li', { timeout: 15000 }); await wait(500);
  const s = await state(page);
  ok(s.hloc && /^Near Fulton County, GA$/.test(s.title), `${tag}: box titled "${s.title}"`);
  ok(s.rows === (width < 760 ? 3 : 5) && s.dist.every((d) => /^\d+(\.\d)? mi$/.test(d)), `${tag}: ${s.rows} closest stores with distances (${s.dist.slice(0, 3).join(', ')})`);
  ok(s.dirs.length === s.rows && s.dirs.every((m) => m >= 44), `${tag}: Directions on each, 44px`);
  ok(s.depHref === '/georgia/deposit-dates/' && /GEORGIA DEPOSIT DATES|Georgia deposit dates/i.test(s.dep) && /5th to 23rd/.test(s.dep), `${tag}: Georgia deposit window and link`);
  ok(s.links.some(([k, h]) => k === 'county' && h === '/georgia/fulton-county/') && s.links.some(([k, h]) => k === 'state' && h === '/georgia/'), `${tag}: county and state links`);
  ok(s.you && s.you[0] === 'GA' && s.you[1] === 'GA, your state' && s.yous === 1 && /255, 255, 255/.test(s.ring), `${tag}: GA tile marked (ring, label "${s.you && s.you[1]}")`);
  ok(/Your state: Georgia/.test(s.key), `${tag}: "Your state: Georgia" under the map heading`);
  ok(s.first && s.first.slot > 300 && Math.abs(s.first.slot - s.slot) <= 1.5 && Math.abs(s.first.gap - s.gap) <= 1.5,
    `${tag}: space kept from the first paint, nothing below moves (slot ${s.first && s.first.slot.toFixed(1)} then ${s.slot.toFixed(1)})`);
  ok(!s.sideways, `${tag}: no sideways scroll`);
  report.push([tag, await contrastAll(page, '.nh, .nh *'), await contrastAll(page, '.dep-home, .dep-home *'), await contrastAll(page, '.you-key, .you-key *, .tl.you')]);
  await shot(page, `home-${tag}`);
  if (width === 390) { await page.$eval('#states', (e) => e.scrollIntoView()); await wait(400); await shot(page, `map-${tag}`); }
  else { await page.$eval('#near-home', (e) => e.scrollIntoView({ block: 'center' })); await wait(300); await shot(page, `box-${tag}`); }
  if (width === 390 && !dark) {
    // a store name opens the pop-up; the event carries the type only
    await page.$eval('#near-home', (e) => e.scrollIntoView()); await wait(200);
    await page.click('.nh-list li .sn'); await wait(700);
    ok(await page.evaluate(() => document.getElementById('store-pop').open), `${tag}: a store name opens the pop-up`);
    await page.keyboard.press('Escape'); await wait(300);
    await page.click('.nh a[data-nh="deposit"]'); await page.waitForURL(/deposit-dates/); await wait(400);
    ok(hits.some((h) => /en=home_near_click/.test(h) && /ep\.link=deposit/.test(h)), `${tag}: home_near_click { link: deposit }`);
    const pop = hits.filter((h) => /en=store_popup_open/.test(h));
    ok(pop.length && pop.every((h) => /near_me/.test(h) && !/record_id/.test(h)), `${tag}: store pop-up event carries the type only`);
    ok(!hits.some((h) => /en=ui_click/.test(h) && /fulton-county|georgia%2Fdeposit|\/georgia\/deposit/.test(h)), `${tag}: no ui_click from the box (its links name the county)`);
    await page.goBack({ waitUntil: 'networkidle' }); await wait(600);
    // the X on the location chip: box, space and the state mark go
    await page.click('#loc-chip .lchip-x'); await wait(500);
    const g = await state(page);
    ok(!g.hloc && g.slot === 0 && !g.title && !g.yous && !g.key, `${tag}: the X removes the box, its space and the GA mark`);
    ok(!leaks(hits).length, `${tag}: no place or coordinate in any GA hit ${leaks(hits).slice(0, 1)}`);
  }
  ok(!errors.length, `${tag}: no page errors ${errors}`);
  await c.close();
}

// 3. A location arriving on the page (Near me elsewhere, another tab): the box appears; a state without a deposit page
{
  const { c, page, errors } = await ctx({ width: 1440, height: 900 });
  await open(page);
  await page.evaluate((p) => window.ebtnLoc.set(p.lat, p.lon), PLACES.la);
  await page.waitForSelector('.nh-list li', { timeout: 20000 }); await wait(800);
  const s = await state(page);
  ok(/King County, WA/.test(s.title) && s.you && s.you[0] === 'WA', `arriving location: box for "${s.title}", WA marked`);
  ok(/Washington deposit dates/i.test(s.dep) && /Check your notice/.test(s.dep) && /back of your card/.test(s.dep) && s.depHref === '/ebt-deposit-dates/',
    'state without a deposit page: says where to check, links to the hub');
  await shot(page, 'box-1440-light-washington');
  await page.evaluate((p) => window.ebtnLoc.set(p.lat, p.lon), PLACES.providence);
  await page.waitForFunction(() => /RI|Rhode/.test(document.querySelector('#nh-h')?.textContent || '') || document.querySelector('.tl.you')?.dataset.st === 'RI', null, { timeout: 20000 }); await wait(800);
  const r = await state(page);
  ok(r.you && r.you[0] === 'RI' && r.yous === 1 && /On the 1st of every month/.test(r.dep) && r.depHref === '/rhode-island/deposit-dates/', `new point: redrawn for Rhode Island (one day for everyone), one tile marked`);
  ok(!errors.length, `arriving: no page errors ${errors}`);
  await c.close();
}

// 4. 320 px wide, extra large text: still fits, space still matches
{
  const { c, page, errors } = await ctx({ width: 320, height: 640, where: 'atlanta' });
  await page.addInitScript(() => localStorage.setItem('ebtn-text', 'xl'));
  await open(page);
  await page.waitForSelector('.nh-list li', { timeout: 15000 }); await wait(500);
  const s = await state(page);
  ok(!s.sideways && s.rows === 3 && Math.abs(s.first.slot - s.slot) <= 1.5, `320 extra large: no sideways scroll, 3 stores, space matches (${s.first.slot.toFixed(1)} / ${s.slot.toFixed(1)})`);
  ok(!errors.length, `320: no page errors ${errors}`);
  await c.close();
}

for (const [tag, box, dep, map] of report) {
  ok(box[0] >= 4.5 && dep[0] >= 4.5 && map[0] >= 4.5, `contrast ${tag}: box ${box[0]}:1 (${box[1]}), deposit section ${dep[0]}:1, map key and tile ${map[0]}:1`);
}
await browser.close();
server.kill();
console.log(fails.length ? `\n${fails.length} failed:\n${fails.join('\n')}` : `\nall ${n} passed`);
process.exit(fails.length ? 1 : 0);
