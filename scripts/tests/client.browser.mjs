// Headless Chrome check of distance, "changed recently" badges, My stores alternatives and text size (owner-approved
// 2026-12-22). Not part of `node scripts/test.mjs` (needs Playwright). Build with GA4 on first, then:
//   PLAYWRIGHT=/path/to/playwright-core/index.mjs node scripts/tests/client.browser.mjs [screenshot dir]
// GA hits and map tiles are answered locally. Geolocation is a fake point in Atlanta. Badges and stop dates need a
// changes file in the last 30 days: on a build with none, those checks are skipped (said in the output).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
const SHOTS = process.argv[2] || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const port = 8990 + Math.floor(Math.random() * 40);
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
const { builtFile } = await import('../lib/files.mjs');
const json = (rel) => JSON.parse(fs.readFileSync(builtFile(rel), 'utf8')); // data may be on the data site's folder (dist-files/)

async function ctx({ width = 1440, height = 900, dark = false, init = {}, consent = 'granted' } = {}) {
  const c = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width, height }, userAgent: UA, colorScheme: dark ? 'dark' : 'light',
    geolocation: ME, permissions: ['geolocation'], isMobile: width < 641, hasTouch: width < 641 });
  await c.addInitScript(([store, consent]) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    if (sessionStorage.getItem('qb-init')) return;
    sessionStorage.setItem('qb-init', '1');
    if (consent) localStorage.setItem('ebtn-consent', consent);
    for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
  }, [init, consent]);
  const hits = [];
  await c.route(/google-analytics\.com|googletagmanager|cloudflareinsights/, (r) => { hits.push(r.request().url() + '\n' + (r.request().postData() || '')); r.fulfill({ status: 204, body: '' }); });
  await c.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  const page = await c.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const ev = (en) => hits.filter((h) => h.includes(`en=${en}&`) || h.includes(`en=${en}\n`) || new RegExp(`(^|[?&\\n])en=${en}(&|$)`, 'm').test(h));
  return { c, page, hits, ev, errors };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false }); };
const leaks = (hits) => hits.filter((h) => /33\.74|84\.38|33\.75|-84\.3|\d(\.\d)? mi\b|%20mi\b|straight/.test(decodeURIComponent(h)));

const fulton = json('data/ga/fulton-county.json');
const hasChanges = !!(fulton.nw && fulton.gone);
if (!hasChanges) console.log('# no changes file in the last 30 days for Fulton County: badge and stop date checks skipped');

// 1. Distances: near me, page list, sort, pop-up, ZIP results; nothing about the location in any hit
{
  const { page, hits, ev, errors, c } = await ctx();
  await page.goto(BASE + '/georgia/atlanta/30303/', { waitUntil: 'networkidle' });
  ok(await page.locator('main .dist').count() === 0, 'no distance before the location is shared');
  await page.click('#near-go'); await page.waitForSelector('#sheet-body .stores .dist', { timeout: 15000 }); await wait(400);
  const sheet = await page.evaluate(() => ({ d: [...document.querySelectorAll('#sheet-body .dist')].map((e) => e.textContent), note: document.querySelectorAll('#sheet-body .dist-note').length }));
  ok(sheet.d.length >= 5 && sheet.d.every((t) => /^\d+(\.\d)? mi$/.test(t)), `near-me sheet shows distances (${sheet.d.slice(0, 4)})`);
  ok(sheet.note === 1, 'straight-line note once in the near-me sheet');
  await shot(page, 'near-sheet-1440');
  await page.click('.sheet-done'); await wait(600);
  await page.waitForSelector('main .dsort-btn', { timeout: 10000 });
  const before = await page.evaluate(() => ({ dist: document.querySelectorAll('main ul.stores > li .dist').length, cards: document.querySelectorAll('main ul.stores > li[data-id]').length, note: document.querySelector('main .dsort span')?.textContent }));
  ok(before.dist > 0 && before.dist <= before.cards, `page cards get distances (${before.dist} of ${before.cards})`);
  ok(before.note === 'Distance is a straight line, not driving distance.', 'note next to the sort button');
  await page.click('main .dsort-btn'); await wait(300);
  const sorted = await page.evaluate(() => {
    const ul = document.querySelector('main ul.dsorted');
    const d = [...ul.children].map((li) => li.querySelector('.dist')?.textContent).filter(Boolean).map((t) => parseFloat(t));
    return { near: ul.dataset.nearList, d, pressed: document.querySelector('main .dsort-btn').getAttribute('aria-pressed') };
  });
  ok(sorted.near === '1' && sorted.pressed === 'true', 'sorted list is a near-me area, button pressed');
  ok(sorted.d.length > 3 && sorted.d.every((x, i) => !i || x >= sorted.d[i - 1]), `sorted nearest first (${sorted.d.slice(0, 5)})`);
  const ds = ev('distance_sort');
  ok(ds.length === 1 && /ep\.on=yes/.test(ds[0]) && /ep\.where=page/.test(ds[0]), 'distance_sort { on: yes, where: page } sent');
  await page.locator('main ul.dsorted > li button.sn').first().click(); await page.waitForSelector('#store-pop [data-dist]', { timeout: 8000 });
  const pop = await page.locator('#store-pop [data-dist] dd').textContent();
  ok(/^\d+(\.\d)? mi \(straight line, not driving distance\)$/.test(pop), `pop-up Distance row (${pop})`);
  const po = ev('store_popup_open').pop() || '';
  ok(/near_me=yes/.test(po) && !/record_id/.test(po), 'a store opened from the sorted list sends its type only');
  await shot(page, 'popup-distance-1440');
  await page.keyboard.press('Escape'); await wait(300);
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('main ul.dsorted', { timeout: 10000 });
  ok(true, 'sort remembered for the visit (sorted again after reload)');
  await page.click('main .dsort-btn'); await wait(300);
  ok(await page.locator('main ul.dsorted').count() === 0 && await page.locator('main ul.stores [hidden][data-dhide], main [data-dhide]').count() === 0, 'sort off restores the page lists');
  // ZIP results in the sheet
  await page.fill('#q', '30303'); await page.press('#q', 'Enter'); await page.waitForSelector('#sheet-body .dsort-btn', { timeout: 10000 });
  ok(await page.locator('#sheet-body .stores .dist').count() > 3, 'ZIP results show distances and a sort button');
  await page.click('#sheet-body .dsort-btn'); await wait(300);
  const zd = await page.evaluate(() => [...document.querySelectorAll('#sheet-body ul.dsorted .dist')].map((e) => parseFloat(e.textContent)));
  ok(zd.length > 3 && zd.every((x, i) => !i || x >= zd[i - 1]), 'ZIP results sorted by distance');
  ok(/ep\.where=search/.test(ev('distance_sort').pop() || ''), 'distance_sort where=search');
  await shot(page, 'zip-sheet-sorted-1440');
  ok(leaks(hits).length === 0, `no position or distance in any of ${hits.length} GA hits ${leaks(hits).slice(0, 1)}`);
  ok(!errors.length, `no page errors ${errors}`);
  await c.close();
}

// 2. Map "Stores near me" list and the closest-by-type banner (phone)
{
  const { page, hits, errors, c } = await ctx({ width: 375, height: 760 });
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' });
  await page.click('#near-go'); await page.waitForSelector('#sheet-body .dist', { timeout: 15000 });
  await page.click('.sheet-done'); await wait(500);
  await shot(page, 'county-distances-375');
  await page.locator('.smap-open').first().click(); await page.waitForSelector('.smap-map .leaflet-marker-icon', { timeout: 15000 });
  await page.click('.smap-near'); await page.waitForSelector('.smap-here .stores li .dist', { timeout: 15000 }); await wait(400);
  const m = await page.evaluate(() => ({ d: [...document.querySelectorAll('.smap-here .dist')].map((e) => e.textContent), note: document.querySelectorAll('.smap-here .dist-note').length, seen: [...document.querySelectorAll('.smap-here .seen')].map((e) => e.textContent) }));
  ok(m.d.length > 0 && m.note === 1 && !m.seen.some((t) => /mi away/.test(t)), `map near list: distances, one note, no old text (${m.d})`);
  const chips = await page.evaluate(() => [...document.querySelectorAll('#near-top .chip > span')].map((e) => e.textContent));
  ok(chips.length > 0 && chips.every((t) => /^\d+(\.\d)? mi$/.test(t)), `banner distances use the same format (${chips.slice(0, 3)})`);
  await shot(page, 'map-near-375');
  ok(leaks(hits).length === 0, 'map: no position or distance in GA hits');
  ok(!errors.length, `map: no page errors ${errors}`);
  await c.close();
}

// 3. Badges and My stores (stop date, alternatives, distance, sort)
if (hasChanges) {
  const newId = Object.keys(fulton.nw)[0], gone = fulton.gone.find((g) => g[3] != null);
  const f = fulton.f, row = fulton.r.find((r) => r[0] === Number(newId));
  const live = fulton.r.find((r) => r[f.indexOf('lat')] != null && !r[f.indexOf('p')] && r[0] !== Number(newId));
  const entry = (r) => ({ id: r[0], n: r[f.indexOf('n')], t: r[f.indexOf('t')], ad: 'x', json: '/data/ga/fulton-county.json', url: '/georgia/fulton-county/' });
  const saved = [entry(live), entry(row), { id: gone[0], n: 'Test gone', t: gone[2], ad: 'x', json: '/data/ga/fulton-county.json', url: '/georgia/fulton-county/' }];
  const { page, errors, c } = await ctx({ init: { 'ebtn-saved': JSON.stringify(saved) } });
  await page.goto(BASE + '/georgia/atlanta/', { waitUntil: 'networkidle' });
  const badges = await page.locator('main .badge-new').allTextContents();
  ok(badges.length > 0 && badges.every((t) => /^New: added [A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(t)), `badges on the city page (${badges[0]})`);
  await page.goto(BASE + '/my-stores/', { waitUntil: 'networkidle' }); await page.waitForSelector('#my-stores .alts li', { timeout: 10000 });
  const g = await page.evaluate((id) => { const li = document.querySelector(`#my-stores li[data-saved="${id}"]`); return { seen: li.querySelector('.seen').textContent, alts: li.querySelectorAll('.alts li').length, gone: li.classList.contains('gone') }; }, gone[0]);
  ok(g.gone && /^Stopped taking SNAP on [A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(g.seen) && g.alts === 3, `My stores: stop date and 3 alternatives (${g.seen})`);
  const altIds = await page.evaluate(() => [...document.querySelectorAll('#my-stores .alts li')].map((li) => Number(li.dataset.id)));
  ok(altIds.length === 3 && !altIds.includes(gone[0]) && altIds.every((id) => { const r = fulton.r.find((x) => x[0] === id); return r && !r[f.indexOf('p')]; }), 'alternatives exclude the stopped store and home farms');
  await page.locator('#my-stores .alts button.sn').first().click(); await page.waitForSelector('#store-pop[open] dl.group', { timeout: 8000 });
  ok(true, 'an alternative opens the store pop-up');
  await page.keyboard.press('Escape'); await wait(300);
  await shot(page, 'my-stores-gone-1440');
  // with a location: distances and sort on My stores
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' });
  await page.click('#near-go'); await page.waitForSelector('#sheet-body .dist', { timeout: 15000 });
  await page.goto(BASE + '/my-stores/', { waitUntil: 'networkidle' }); await page.waitForSelector('#my-stores .dsort-btn', { timeout: 10000 });
  ok(await page.locator('#my-stores li[data-saved] > .si > .dist').count() === 2, 'My stores: distance on the 2 stores still listed');
  const keep = await page.evaluate(() => JSON.parse(localStorage.getItem('ebtn-saved')).filter((x) => x.la != null).length);
  ok(keep === 2, 'saved stores still listed keep their point on the device for later alternatives');
  await shot(page, 'my-stores-distance-1440');
  ok(!errors.length, `My stores: no page errors ${errors}`);
  await c.close();
}

// 4. Text size: every page type, three sizes, 375 and 1440, light and dark; no sideways scroll
const zipPage = '/georgia/atlanta/30303/';
const PAGES = [['home', '/'], ['state', '/georgia/'], ['county', '/georgia/fulton-county/'], ['city', '/georgia/atlanta/'], ['zip', zipPage],
  ['chain', '/does-dollar-general-take-ebt/'], ['my-stores', '/my-stores/'], ['about', '/about/'], ['404', '/no-such-page/'], ['stopped', '/georgia/stopped-accepting-snap/']]
  .filter(([, u]) => u === '/no-such-page/' || fs.existsSync(path.join(DIST, u, 'index.html')));
for (const width of [375, 1440]) for (const dark of [false, true]) for (const size of ['n', 'l', 'xl']) {
  const { page, errors, c } = await ctx({ width, height: width < 641 ? 760 : 900, dark, init: size === 'n' ? {} : { 'ebtn-text': size } });
  const tag = `${width}-${dark ? 'dark' : 'light'}-${size}`;
  const wide = [];
  for (const [name, u] of PAGES) {
    await page.goto(BASE + u, { waitUntil: 'load' }); await wait(150);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, t: document.documentElement.dataset.text || 'n',
      pressed: [...document.querySelectorAll('.tsize [aria-pressed="true"]')].map((b) => b.dataset.textSize), fs: getComputedStyle(document.body).fontSize }));
    if (r.sw > r.w) wide.push(`${name} ${r.sw}>${r.w}`);
    if (r.t !== size || r.pressed.join() !== size) wide.push(`${name}: size ${r.t} pressed ${r.pressed}`);
    if (SHOTS && (size !== 'l') && ['home', 'county', 'zip', '404', 'my-stores', 'chain'].includes(name) && !(size === 'n' && dark)) await shot(page, `${name}-${tag}`);
  }
  // overlays: search sheet, pop-up, sticky bar or tab bar, side tab
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'load' }); await wait(200);
  await page.click('#q'); await wait(500);
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push('search sheet');
  if (SHOTS && size === 'xl') await shot(page, `sheet-${tag}`);
  await page.keyboard.press('Escape'); await wait(400);
  await page.locator('main ul.stores > li button.sn').first().click(); await page.waitForSelector('#store-pop[open] dl.group', { timeout: 8000 });
  const pr = await page.evaluate(() => { const d = document.getElementById('store-pop').getBoundingClientRect(); return d.right <= innerWidth + 1 && d.left >= -1 && document.getElementById('store-pop').scrollWidth <= document.getElementById('store-pop').clientWidth + 1; });
  if (!pr) wide.push('pop-up');
  if (SHOTS && size === 'xl') await shot(page, `popup-${tag}`);
  await page.keyboard.press('Escape'); await wait(300);
  await page.evaluate(() => scrollTo(0, 1400)); await wait(500);
  const fixed = await page.evaluate(() => [...document.querySelectorAll('.tabbar, #sbar.show, #promo .promo-tab')].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return [e.id || e.className, Math.round(b.left), Math.round(b.right), e.scrollWidth - e.clientWidth]; }));
  for (const [id, l, r] of fixed) if (l < -1 || r > (width + 1)) wide.push(`${id} outside the screen`);
  if (SHOTS && size === 'xl') await shot(page, `bars-${tag}`);
  if (width < 641) {
    await page.evaluate(() => scrollTo(0, 0)); await page.click('.menu-btn'); await wait(500);
    const m = await page.locator('#sheet-body .tsize-row button[aria-pressed="true"]').getAttribute('data-text-size');
    if (m !== size) wide.push(`menu sheet pressed ${m}`);
    if (SHOTS && size === 'xl') await shot(page, `menu-${tag}`);
  }
  ok(!wide.length, `text size ${tag}: ${PAGES.length} page types + sheet, pop-up, bars fit, no sideways scroll ${wide.join('; ')}`);
  ok(!errors.length, `text size ${tag}: no page errors ${errors}`);
  await c.close();
}

// 5. The consent banner at extra large on a phone, and the text_size event
{
  const { page, ev, c } = await ctx({ width: 375, height: 760, consent: '', init: { 'ebtn-text': 'xl' } });
  await page.goto(BASE + '/georgia/fulton-county/', { waitUntil: 'networkidle' });
  const b = await page.evaluate(() => { const e = document.getElementById('consent'); const r = e.getBoundingClientRect(); return { top: r.top, right: r.right, sw: document.documentElement.scrollWidth, w: innerWidth }; });
  ok(b.right <= b.w + 1 && b.sw <= b.w && b.top > 200, `consent banner fits at extra large (${JSON.stringify(b)})`);
  await shot(page, 'consent-375-light-xl');
  await page.click('#consent button[data-choice="granted"]'); await wait(300);
  await page.click('.menu-btn'); await wait(400);
  await page.click('#sheet-body .tsize-row [data-text-size="l"]'); await wait(300);
  const t = ev('text_size');
  ok(t.length === 1 && /ep\.size=large/.test(t[0]), 'text_size { size: large } sent from the menu sheet');
  ok(await page.evaluate(() => document.documentElement.dataset.text === 'l' && localStorage.getItem('ebtn-text') === 'l'), 'choice applied and kept on the device');
  await c.close();
}

await browser.close();
server.kill();
console.log(fails.length ? `\n${fails.length} of ${n} failed` : `\nall ${n} passed`);
process.exit(fails.length ? 1 : 0);
