// Headless Chrome check of how the parts work together (not part of `node scripts/test.mjs`: it needs Playwright,
// which this repo does not install). Build with GA4 on first (GA4_ID=G-... node scripts/build.mjs --offline ...), then:
//   PLAYWRIGHT=/path/to/node_modules/playwright-core node scripts/tests/site.browser.mjs
// Uses the installed Chrome (channel "chrome"). GA hits and map tiles are answered locally, never sent.
// Checks: the cookie banner (every first visit; Berlin: nothing sent before Accept) hides the sticky search bar and nothing is sent before Accept; the
// bar and map events go through window.track; a map pin opens the pop-up (via map_pin); a store from the map's
// "Stores near me" list sends no record number or state; the opened map clears the docked bar.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const port = 8950 + Math.floor(Math.random() * 40);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const BASE = `http://localhost:${port}`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) fails.push(m); else console.log(`ok ${n} - ${m}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function ctx(tz) {
  const c = await browser.newContext({ timezoneId: tz, viewport: { width: 1440, height: 900 }, userAgent: UA,
    geolocation: { latitude: 33.749, longitude: -84.388 }, permissions: ['geolocation'] });
  await c.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); localStorage.setItem('ebtn-ga-local', '1'); });
  const hits = [];
  await c.route(/google-analytics\.com|googletagmanager|cloudflareinsights/, (r) => { hits.push(new URL(r.request().url())); r.fulfill({ status: 204, body: '' }); });
  await c.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  const page = await c.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const ev = (en) => hits.filter((u) => u.searchParams.get('en') === en).map((u) => Object.fromEntries([...u.searchParams].filter(([k]) => /^ep/.test(k))));
  return { c, page, hits, ev, errors };
}
const bar = (page) => page.evaluate(() => { const b = document.getElementById('sbar'); return { disp: getComputedStyle(b).display, show: b.classList.contains('show') }; });

// 1. Berlin: banner open hides the sticky bar; Accept brings it back; events wait for Accept
{
  const { page, hits, ev, errors, c } = await ctx('Europe/Berlin');
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' });
  ok(await page.locator('#consent').isVisible(), 'Berlin: banner shown');
  await page.evaluate(() => scrollTo(0, 1200)); await wait(500);
  ok((await bar(page)).disp === 'none', 'Berlin: sticky bar hidden while the banner is open');
  ok(hits.length === 0, 'Berlin: nothing sent before Accept');
  await page.click('#consent button[data-choice="granted"]'); await wait(600);
  const b = await bar(page);
  ok(b.disp === 'block' && b.show, 'Berlin: sticky bar shown after Accept');
  await page.click('#sbar #q'); await wait(300);
  ok(ev('search_bar_open').length === 1, 'search_bar_open sent through window.track');
  await page.keyboard.press('Escape'); await wait(400);
  await page.click('.sbar-type-btn'); await wait(300);
  ok(ev('ui_click').some((p) => p['ep.click_area'] === 'sticky_search'), 'ui_click area sticky_search (type picker)');
  ok(!errors.length, `Berlin: no page errors ${errors}`);
  await c.close();
}

// 2. US: map events, pin pop-up, near-me list privacy, map clear of the docked bar
{
  const { page, ev, errors, c } = await ctx('America/New_York');
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' });
  ok(await page.locator('#consent').isVisible(), 'US: banner on the first visit (owner 2026-12-22)');
  ok(ev('page_view').length === 1, 'US: counted before a choice');
  const ch = await page.evaluate(() => { const r = document.getElementById('consent').getBoundingClientRect(); return { h: r.height, cookies: document.getElementById('consent').textContent }; });
  ok(/Google Analytics/.test(ch.cookies) && /two small cookies/.test(ch.cookies) && /2 years/.test(ch.cookies), 'US: banner says in plain words what is counted and which cookies (names on /about/#privacy)');
  await page.click('#consent button[data-choice="granted"]'); await wait(300);
  ok(await page.locator('#consent').count() === 0, 'US: Accept closes it');
  await page.evaluate(() => scrollTo(0, 1500)); await wait(500);
  ok((await bar(page)).show, 'US: sticky bar docked after scroll');
  await page.locator('.smap-open').first().click();
  await page.waitForSelector('.smap-map .leaflet-marker-icon', { timeout: 15000 }); await wait(800);
  const m = ev('map_open')[0];
  ok(m && m['ep.where'] === 'county' && +m['epn.stores'] > 0, `map_open sent (${JSON.stringify(m)})`);
  const box = await page.evaluate(() => { const s = document.querySelector('.smap'); return { mb: parseFloat(s.style.scrollMarginBottom), h: document.getElementById('sbar').offsetHeight }; });
  ok(box.mb >= box.h, `map scroll margin ${box.mb} clears the bar ${box.h}`);
  // zoom until a single dot exists, then press it
  for (let i = 0; i < 6 && !(await page.locator('.smap-map .mp:not(.mp-me)').count()); i++) { await page.locator('.leaflet-control-zoom-in').click(); await wait(500); }
  await page.locator('.smap-map .leaflet-marker-icon:has(.mp)').first().click(); await wait(800);
  ok(await page.locator('#store-pop[open]').count() === 1, 'pin opens the pop-up');
  const pin = ev('map_pin_click')[0], po = ev('store_popup_open').pop();
  ok(pin && pin['ep.type'], `map_pin_click sent (${JSON.stringify(pin)})`);
  ok(po && po['ep.via'] === 'map_pin' && po['ep.record_id'] && po['ep.store_type'] && po['ep.click_area'] === 'map', `pop-up from a pin: via map_pin, type filled (${JSON.stringify(po)})`);
  await page.click('#store-pop .pop-close'); await wait(300);
  await page.click('.smap-near'); await page.waitForSelector('.smap-here .stores li', { timeout: 10000 });
  await page.locator('.smap-here .stores button.sn').first().click(); await wait(800);
  const pn = ev('store_popup_open').pop();
  ok(pn && pn['ep.near_me'] === 'yes' && !pn['ep.record_id'] && !pn['ep.state'], `pop-up from the map's near list sends no store details (${JSON.stringify(pn)})`);
  const clicks = ev('ui_click').filter((p) => p['ep.click_area'] === 'map');
  ok(clicks.length && clicks.every((p) => !/Dollar|Kroger|Food|Mart/i.test(p['ep.click_text'] || '')), 'map clicks carry no store names from the near list');
  ok(!errors.length, `US: no page errors ${errors}`);
  await c.close();
}
// 3. Phone, US, first visit: banner compact, above the tab bar, not over the search card; Decline stops and deletes cookies
{
  const c = await browser.newContext({ timezoneId: 'America/Chicago', viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true, userAgent: UA });
  await c.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); localStorage.setItem('ebtn-ga-local', '1'); });
  const hits = [];
  await c.route(/google-analytics\.com|googletagmanager|cloudflareinsights/, (r) => { hits.push(r.request().url()); r.fulfill({ status: 204, body: '' }); });
  const page = await c.newPage();
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' });
  const g = await page.evaluate(() => {
    const b = document.getElementById('consent').getBoundingClientRect(), t = document.querySelector('.tabbar').getBoundingClientRect(), q = document.getElementById('search').getBoundingClientRect();
    return { h: b.height, bottom: b.bottom, tabTop: t.top, qBottom: q.bottom, top: b.top };
  });
  ok(g.h <= 230, `phone: banner compact (${Math.round(g.h)}px)`);
  ok(g.bottom <= g.tabTop + 1, 'phone: banner above the tab bar');
  ok(g.qBottom <= g.top, `phone: banner does not cover the search (${Math.round(g.qBottom)} <= ${Math.round(g.top)})`);
  ok(hits.length > 0 && (await c.cookies()).some((k) => k.name === '_ga'), 'phone US: counted before a choice');
  await page.click('#consent button[data-choice="denied"]'); await wait(300);
  const before = hits.length;
  await page.locator('.faq summary').nth(1).click(); await wait(300);
  ok(hits.length === before && !(await c.cookies()).some((k) => /^_ga/.test(k.name)), 'phone US: Decline stops sending and deletes the cookies');
  await page.reload({ waitUntil: 'networkidle' });
  ok(await page.locator('#consent').count() === 0, 'phone US: no banner once a choice is saved');
  await c.close();
}

// My stores: saved stores still listed get the full card (Directions, pop-up, Saved toggle); gone ones a Remove button
{
  const { page, errors, c } = await ctx('America/New_York');
  await page.addInitScript(() => localStorage.setItem('ebtn-consent', 'denied'));
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' });
  const ids = await page.$$eval('ul.stores li[data-id]', (l) => l.slice(0, 2).map((x) => x.dataset.id));
  for (const id of ids) { await page.click(`li[data-id="${id}"] .bm`); await wait(200); }
  await page.evaluate(() => { const l = JSON.parse(localStorage.getItem('ebtn-saved')); l.push({ ...l[0], id: 1, n: 'Gone Store' }); localStorage.setItem('ebtn-saved', JSON.stringify(l)); });
  await page.goto(BASE + '/my-stores/', { waitUntil: 'networkidle' }); await wait(500);
  const rows = await page.$$eval('#my-stores li', (l) => l.map((x) => ({ dir: !!x.querySelector('a.dir'), bm: !!x.querySelector('.bm'), gone: x.classList.contains('gone') })));
  ok(rows.length === 3 && rows.filter((r) => !r.gone).every((r) => r.dir && r.bm), 'My stores: listed stores have Directions and the Saved toggle');
  ok(rows.filter((r) => r.gone).length === 1 && rows.find((r) => r.gone).bm && !rows.find((r) => r.gone).dir, 'My stores: a gone store has Remove, no Directions');
  await page.click('#my-stores li:not(.gone) .sn'); await wait(400);
  ok(await page.isVisible('#store-pop'), 'My stores: a store name opens the pop-up');
  await page.keyboard.press('Escape'); await page.waitForSelector('#store-pop', { state: 'hidden' });
  await page.click('#my-stores li.gone .bm'); await wait(200);
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('ebtn-saved')).length) === 2 && !errors.length, 'My stores: Remove works, no page errors');
  await c.close();
}

// 4. Chain-in-state page: "Near you right now" lists this chain's closest locations; no position or store id is sent
{
  const { page, ev, errors, c, hits } = await ctx('America/Denver');
  await c.setGeolocation({ latitude: 41.67, longitude: -103.34 });
  await page.goto(BASE + '/nebraska/dollar-general/', { waitUntil: 'networkidle' });
  await page.click('#consent button[data-choice="granted"]'); await wait(300);
  ok(await page.locator('#chain-near').isVisible(), 'chain page: Near you panel shown with JS');
  await page.click('.cnear-loc');
  await page.waitForSelector('.cnear-list li', { timeout: 10000 });
  const items = await page.$$eval('.cnear-list li', (l) => l.map((x) => x.textContent));
  ok(items.length === 5 && items.every((t) => /dollar general/i.test(t)), `chain page: 5 closest Dollar General (${items.length})`);
  const r = ev('near_me_result').pop();
  ok(r && r['ep.outcome'] === 'found' && ev('near_me_click').some((p) => p['ep.via'] === 'chain_panel'), 'chain page: near_me_click and near_me_result sent');
  await page.locator('.cnear-list .sn').first().click(); await wait(800);
  ok(await page.locator('#store-pop[open]').count() === 1, 'chain page: a near store opens the pop-up');
  const po = ev('store_popup_open').pop();
  ok(po && po['ep.near_me'] === 'yes' && !po['ep.record_id'], `chain page: near store sends type only (${JSON.stringify(po)})`);
  ok(!hits.some((u) => /41\.67|103\.34/.test(u.toString())), 'chain page: position never sent');
  ok(!errors.length, `chain page: no page errors ${errors}`);
  await c.close();
}
await browser.close();
server.kill();
console.log(`${n} checks, ${fails.length} failed`); for (const f of fails) console.log(' FAIL', f);
process.exit(fails.length ? 1 : 0);
