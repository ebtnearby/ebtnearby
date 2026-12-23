// Headless Chrome check of the map app chooser (CLAUDE.md "Directions: choose a map app"). Not part of
// `node scripts/test.mjs` (needs Playwright). Build with GA4 on first, then:
//   PLAYWRIGHT=/path/to/node_modules/playwright-core node scripts/tests/mapapp.browser.mjs
// Optional SHOTS=<dir> saves screenshots at 375 and 1440 px, light and dark. GA hits, tiles and every map app
// are answered locally; nothing leaves the machine.
// Checks: the first tap opens the chooser (Google first on Windows, Apple first on iPhone) and opens nothing;
// Escape closes it and focus comes back; Tab stays inside; a pick opens that app with the right URL, is saved and
// sent as map_app_choose + directions_click with app; the next tap goes straight there; Change in the pop-up and
// the menu row work; "Remember" off asks again; no form or input is added; no destination reaches analytics.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const SHOTS = process.env.SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const port = 8990 + Math.floor(Math.random() * 40);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const BASE = `http://localhost:${port}`;
const PAGE = '/georgia/schley-county/';
const UA = {
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log(`not ok ${n} - ${m}`); } else console.log(`ok ${n} - ${m}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function ctx({ width, ua, dark = false }) {
  const c = await browser.newContext({ viewport: { width, height: width < 641 ? 780 : 900 }, userAgent: ua, timezoneId: 'America/New_York',
    colorScheme: dark ? 'dark' : 'light', isMobile: width < 641, hasTouch: width < 641 });
  await c.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); if (!sessionStorage.getItem('t0')) { localStorage.setItem('ebtn-consent', 'granted'); sessionStorage.setItem('t0', '1'); } });
  const hits = [], opened = [];
  await c.route(/google-analytics\.com|googletagmanager|cloudflareinsights/, (r) => { hits.push(new URL(r.request().url())); r.fulfill({ status: 204, body: '' }); });
  await c.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await c.route(/google\.com\/maps|maps\.apple\.com|waze\.com|openstreetmap\.org\/directions/, (r) => { opened.push(r.request().url()); r.fulfill({ status: 200, contentType: 'text/html', body: '<p>map app</p>' }); });
  let page = null;
  c.on('page', (p) => { if (page && p !== page) setTimeout(() => p.close().catch(() => {}), 300); });
  page = await c.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const ev = (en) => hits.filter((u) => u.searchParams.get('en') === en).map((u) => Object.fromEntries([...u.searchParams].filter(([k]) => /^ep|^epn/.test(k))));
  return { c, page, hits, opened, ev, errors };
}
const chooserOpen = (page) => page.evaluate(() => !!document.querySelector('#map-app[open]'));
const fields = (page) => page.evaluate(() => ({ forms: [...document.querySelectorAll('form')].map((f) => f.id || f.getAttribute('method')), inputs: [...document.querySelectorAll('input, select, textarea')].map((i) => i.id) }));

// 1. Computer (Windows): chooser, Escape, focus, pick Waze, remembered, pop-up Change to Apple
{
  const { c, page, hits, opened, ev, errors } = await ctx({ width: 1440, ua: UA.win });
  await page.goto(BASE + PAGE, { waitUntil: 'networkidle' });
  const before = await fields(page);
  const dir = page.locator('.stores li a.dir').first();
  const g = await dir.getAttribute('href');
  ok(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=/.test(g), 'card link in the HTML is Google');
  await dir.click(); await wait(300);
  ok(await chooserOpen(page), 'first tap opens the chooser');
  ok(opened.length === 0, 'nothing opened before a pick');
  ok(!ev('directions_click').length, 'no directions_click before a pick');
  const apps = await page.$$eval('#map-app [data-app]', (l) => l.map((x) => x.dataset.app));
  ok(apps.join() === 'google,apple,waze,osm', `Google first on Windows (${apps})`);
  ok(await page.evaluate(() => document.activeElement.dataset.app === 'google'), 'focus starts on the first app');
  await page.keyboard.press('Shift+Tab');
  ok(await page.evaluate(() => document.activeElement.classList.contains('mapapp-cancel')), 'Shift+Tab from the first wraps to Cancel');
  await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.activeElement.dataset.app === 'google'), 'Tab from Cancel wraps to the first');
  const during = await fields(page);
  ok(JSON.stringify(during) === JSON.stringify(before), `no form or input added (${JSON.stringify(during)})`);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#map-app')).display !== 'none' && document.querySelector('#map-app').matches(':modal')), 'chooser is a modal dialog');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'chooser-1440-light.png') });
  await page.keyboard.press('Escape'); await wait(200);
  ok(!(await chooserOpen(page)), 'Escape closes the chooser');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.matches('.stores li a.dir')), 'focus returns to the Directions link');
  await dir.click(); await wait(300);
  const wazeHref = await page.getAttribute('#map-app a[data-app="waze"]', 'href');
  await page.click('#map-app a[data-app="waze"]'); await wait(700);
  ok(opened.some((u) => /^https:\/\/waze\.com\/ul\?(ll=-?\d+\.\d+%2C-?\d+\.\d+|q=[^&]+)&navigate=yes$/.test(u)), `Waze opened (${opened.at(-1)})`);
  ok(/ll=/.test(wazeHref) || /ll=/.test(opened.at(-1)), 'Waze link uses the point (from the county file)');
  ok(await page.evaluate(() => localStorage.getItem('ebtn-maps')) === 'waze', 'choice saved in ebtn-maps');
  ok(!(await chooserOpen(page)), 'chooser closed after the pick');
  const ch = ev('map_app_choose');
  ok(ch.length === 1 && ch[0]['ep.app'] === 'waze' && ch[0]['ep.via'] === 'card' && ch[0]['ep.remembered'] === 'yes', `map_app_choose { app: waze, via: card } ${JSON.stringify(ch)}`);
  const dc = ev('directions_click');
  ok(dc.length === 1 && dc[0]['ep.app'] === 'waze' && dc[0]['ep.via'] === 'card', `directions_click with app waze ${JSON.stringify(dc)}`);
  const second = page.locator('.stores li a.dir').nth(1);
  const n0 = opened.length;
  await second.click(); await wait(700);
  ok(!(await chooserOpen(page)), 'second tap: no chooser');
  ok(opened.length === n0 + 1 && /^https:\/\/waze\.com\/ul\?/.test(opened.at(-1)), 'second tap goes straight to Waze');
  ok(ev('directions_click').length === 2 && ev('directions_click')[1]['ep.app'] === 'waze', 'second directions_click app waze');
  // pop-up: "Opens in Waze. Change" -> Apple Maps
  await page.locator('.stores li button.sn').first().click(); await wait(600);
  const line = await page.textContent('#store-pop .mapapp-line');
  ok(/Opens in Waze\. Change/.test(line), `pop-up line: ${line}`);
  await page.click('#store-pop .mapapp-line button'); await wait(300);
  ok(await chooserOpen(page), 'Change opens the chooser over the pop-up');
  ok(await page.evaluate(() => document.querySelector('#map-app [data-app="waze"]').getAttribute('aria-pressed') === 'true'), 'current app marked');
  await page.click('#map-app button[data-app="apple"]'); await wait(300);
  ok(await page.evaluate(() => !!document.querySelector('#store-pop[open]') && !document.querySelector('#map-app[open]')), 'pop-up still open after Change');
  ok(/Opens in Apple Maps/.test(await page.textContent('#store-pop .mapapp-line')), 'line now says Apple Maps');
  ok(ev('map_app_choose').at(-1)['ep.via'] === 'change' && ev('map_app_choose').at(-1)['ep.app'] === 'apple', 'map_app_choose via change');
  ok(await page.evaluate(() => document.activeElement && !!document.activeElement.closest('#store-pop')), 'focus back in the pop-up');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'popup-change-1440-light.png') });
  await page.click('#store-pop a.act.primary'); await wait(700);
  ok(/^https:\/\/maps\.apple\.com\/\?daddr=[^&]+&dirflg=d$/.test(opened.at(-1)), `pop-up Get directions opens Apple Maps (${opened.at(-1)})`);
  ok(ev('directions_click').at(-1)['ep.via'] === 'popup' && ev('directions_click').at(-1)['ep.app'] === 'apple', 'directions_click via popup app apple');
  const clicks = ev('ui_click').filter((p) => p['ep.link_type'] === 'directions');
  ok(clicks.length >= 3 && clicks.every((p) => !p['ep.click_url']), 'ui_click: directions links of every app, no URL');
  const epOf = (u) => [...u.searchParams].filter(([k]) => /^ep/.test(k)).map(([, v]) => v).join(' ');
  const leak = hits.map(epOf).find((v) => /waze\.com|apple\.com|openstreetmap\.org|google\.com|daddr|destination|McGarrah|Americus|-?\d{2}\.\d{3,}/i.test(v));
  ok(!leak, `no destination in any analytics hit ${leak || ''}`);
  ok(!errors.length, `no page errors ${errors}`);
  await c.close();
}

// 2. "Remember" off: used once, asked again; ctrl-click skips the chooser
{
  const { c, page, opened, ev, errors } = await ctx({ width: 1440, ua: UA.win });
  await page.goto(BASE + PAGE, { waitUntil: 'networkidle' });
  await page.locator('.stores li a.dir').first().click(); await wait(300);
  await page.click('#map-app .mapapp-remember');
  ok(await page.getAttribute('#map-app .mapapp-remember', 'aria-checked') === 'false', 'Remember switch turns off');
  await page.click('#map-app a[data-app="osm"]'); await wait(700);
  ok(/^https:\/\/www\.openstreetmap\.org\/directions\?(route=%3B-?\d+\.\d+%2C-?\d+\.\d+|to=.+)$/.test(opened.at(-1)), `OpenStreetMap opened (${opened.at(-1)})`);
  ok(await page.evaluate(() => localStorage.getItem('ebtn-maps')) === null, 'not saved with Remember off');
  ok(ev('map_app_choose')[0]['ep.remembered'] === 'no', `remembered sent as no ${JSON.stringify(ev('map_app_choose'))}`);
  await page.locator('.stores li a.dir').nth(1).click(); await wait(300);
  ok(await chooserOpen(page), 'asked again next time');
  await page.click('#map-app .mapapp-cancel'); await wait(200);
  ok(!(await chooserOpen(page)) && ev('directions_click').length === 1, 'Cancel closes, no directions_click');
  ok(!errors.length, `no page errors ${errors}`);
  await c.close();
}

// 3. Phone (iPhone): Apple first, menu row, My stores row; screenshots light and dark
for (const dark of [false, true]) {
  const { c, page, opened, errors } = await ctx({ width: 375, ua: UA.iphone, dark });
  await page.goto(BASE + PAGE, { waitUntil: 'networkidle' });
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  await page.locator('.stores li a.dir').first().click(); await wait(600);
  const apps = await page.$$eval('#map-app [data-app]', (l) => l.map((x) => x.dataset.app));
  ok(apps[0] === 'apple', `Apple first on iPhone (${apps}) ${dark ? 'dark' : 'light'}`);
  ok(!sideways, 'no sideways scroll at 375');
  const box = await page.locator('#map-app').boundingBox();
  ok(box && box.width <= 375 && box.y + box.height <= 781, `chooser fits the phone (${JSON.stringify(box)})`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `chooser-375-${dark ? 'dark' : 'light'}.png`) });
  await page.click('#map-app a[data-app="apple"]'); await wait(700);
  ok(/^https:\/\/maps\.apple\.com\/\?daddr=/.test(opened.at(-1) || ''), 'Apple Maps opened');
  await page.click('.menu-btn'); await wait(500);
  ok((await page.textContent('#sheet [data-map-app-label]')) === 'Apple Maps', 'menu row shows the choice');
  await page.click('#sheet [data-map-app="menu"]'); await wait(400);
  ok(await chooserOpen(page), 'menu row opens the chooser');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `settings-375-${dark ? 'dark' : 'light'}.png`) });
  await page.keyboard.press('Escape'); await wait(300);
  ok(await page.evaluate(() => !document.getElementById('sheet').hidden), 'Escape closes only the chooser, the menu sheet stays');
  await page.click('#sheet [data-map-app="menu"]'); await wait(400);
  await page.click('#map-app button[data-app=""]'); await wait(400);
  ok(await page.evaluate(() => localStorage.getItem('ebtn-maps')) === null, '"Ask me each time" clears the choice');
  ok((await page.textContent('#sheet [data-map-app-label]')) === 'Ask each time', 'menu row says Ask each time');
  await page.goto(BASE + '/my-stores/', { waitUntil: 'networkidle' });
  ok(/Map app for directions: Ask each time Change/.test(await page.textContent('.mapapp-set')), 'My stores has the setting');
  ok(!errors.length, `no page errors ${errors}`);
  await c.close();
}

// 4. Screenshots: computer dark, phone pop-up with the Change line
if (SHOTS) {
  for (const [width, dark] of [[1440, true], [375, false], [375, true], [1440, false]]) {
    const { c, page } = await ctx({ width, ua: width < 641 ? UA.iphone : UA.win, dark });
    await page.goto(BASE + PAGE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.setItem('ebtn-maps', 'waze'));
    await page.locator('.stores li button.sn').first().click(); await wait(800);
    await page.screenshot({ path: path.join(SHOTS, `popup-line-${width}-${dark ? 'dark' : 'light'}.png`) });
    if (width === 1440 && dark) {
      await page.keyboard.press('Escape'); await wait(300);
      await page.evaluate(() => localStorage.removeItem('ebtn-maps'));
      await page.locator('.stores li a.dir').first().click(); await wait(400);
      await page.screenshot({ path: path.join(SHOTS, 'chooser-1440-dark.png') });
    }
    await c.close();
  }
}

await browser.close();
server.kill();
console.log(fails.length ? `\n${fails.length} of ${n} failed` : `\nall ${n} passed`);
process.exit(fails.length ? 1 : 0);
