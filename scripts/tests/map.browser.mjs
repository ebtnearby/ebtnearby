// Headless Chrome check of the maps (not part of `node scripts/test.mjs`: it needs Playwright, which this repo does
// not install). Build first, then:
//   PLAYWRIGHT=/path/to/node_modules/playwright-core node scripts/tests/map.browser.mjs
// Uses the installed Chrome (channel "chrome"). Every tile request is answered with a 1x1 PNG, so no real tile
// server is hit. Checks: no map file loads with the page; the county map opens with dots and a visible
// OpenStreetMap attribution; a dot (mouse and keyboard) opens the store pop-up with its own map; "Stores near me"
// lists the closest stores from a fake location; on a phone the pop-up map loads only on tap; Stores near me on the
// Fulton County map from another county, another state and with an old saved location (390 and 1440), and the
// search sheet's Near me with an old saved location ("Update my location").
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
const port = 8800 + Math.floor(Math.random() * 150);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
const base = `http://localhost:${port}`;
const COUNTY = process.env.MAP_COUNTY || '/georgia/fulton-county/';
const SMALL = process.env.MAP_SMALL || '/georgia/schley-county/' // a small county that has a page (quality bar: 5+ stores);
const isMap = (u) => /leaflet|\/assets\/js\/map\.js|\/assets\/css\/map\.css|tile\.openstreetmap/.test(u);
let ok = 0;
const pass = (what) => { ok++; console.log(`ok ${ok} - ${what}`); };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  await new Promise((r) => setTimeout(r, 400));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, geolocation: { latitude: 33.749, longitude: -84.388 }, permissions: ['geolocation'] });
  let tiles = 0;
  await ctx.route(/tile\.openstreetmap\.org/, (route) => { tiles++; route.fulfill({ status: 200, contentType: 'image/png', body: PNG }); });
  await ctx.route(/google-analytics\.com|cloudflareinsights/, (route) => route.abort()); // never send test hits
  const page = await ctx.newPage();
  const seen = [];
  page.on('request', (r) => seen.push(r.url()));
  await page.goto(base + COUNTY, { waitUntil: 'networkidle' });
  assert.equal(seen.filter(isMap).length, 0, `map files loaded with the page: ${seen.filter(isMap)}`);
  pass('no Leaflet, map.js or tile request on first paint');

  await page.click('.smap-open');
  await page.waitForSelector('.smap-map .leaflet-marker-icon', { timeout: 15000 });
  const marks = await page.locator('.smap-map .leaflet-marker-icon').count();
  assert.ok(marks > 0);
  assert.ok(tiles > 0, 'tiles requested (routed)');
  pass(`county map open: ${marks} dots and clusters, ${tiles} tile requests answered locally`);
  const attr = page.locator('.smap-map .leaflet-control-attribution');
  assert.ok(await attr.isVisible(), 'attribution visible');
  assert.match(await attr.innerText(), /OpenStreetMap/);
  assert.equal(await attr.locator('a[href="https://www.openstreetmap.org/copyright"]').count(), 1);
  pass('OpenStreetMap attribution visible and linked');

  // Zoom until single dots show, then click one.
  for (let i = 0; i < 8 && !(await page.locator('.smap-map .mp').count()); i++) {
    await page.locator('.smap-map .mcl').first().click();
    await page.waitForTimeout(500);
  }
  const dot = page.locator('.smap-map .leaflet-marker-icon:has(.mp)').first();
  await dot.click();
  await page.waitForSelector('#store-pop[open] .pop-map-in.leaflet-container', { timeout: 10000 });
  assert.ok(await page.locator('#store-pop .leaflet-marker-icon').count() >= 1);
  pass(`dot opens the pop-up (${await page.locator('#pop-title').innerText()}) with its own map and pin`);
  await page.click('.pop-close');

  await dot.focus();
  assert.equal(await dot.getAttribute('tabindex'), '0');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#store-pop[open]', { timeout: 5000 });
  pass('dot reachable and opened with the keyboard');
  await page.click('.pop-close');

  await page.click('.smap-near');
  await page.waitForSelector('.smap-here .stores li', { timeout: 10000 });
  assert.ok(await page.locator('.smap-map .mp-me').count() === 1);
  pass(`Stores near me: you-are-here dot and ${await page.locator('.smap-here .stores li').count()} closest stores listed`);
  await page.close();

  const phone = await browser.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true });
  await phone.route(/tile\.openstreetmap\.org/, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await phone.route(/google-analytics\.com|cloudflareinsights/, (route) => route.abort());
  const p2 = await phone.newPage();
  const seen2 = [];
  p2.on('request', (r) => seen2.push(r.url()));
  await p2.goto(base + SMALL, { waitUntil: 'networkidle' });
  await p2.locator('.stores button.sn').first().click();
  await p2.waitForSelector('#store-pop[open] .pop-map-open', { timeout: 10000 });
  assert.equal(seen2.filter(isMap).length, 0, 'pop-up alone loads no map files');
  await p2.click('.pop-map-open');
  await p2.waitForSelector('#store-pop .pop-map-in.leaflet-container .leaflet-marker-icon', { timeout: 15000 });
  assert.ok(await p2.locator('#store-pop .leaflet-control-attribution').isVisible());
  pass('phone: pop-up map loads only on tap, with attribution');
  await p2.click('.pop-close');
  await p2.click('.smap-open');
  await p2.waitForSelector('.smap-map .leaflet-marker-icon');
  assert.equal(await p2.locator('.smap-map.leaflet-touch-drag').count(), 0, 'one-finger drag off on touch');
  await p2.click('.smap-move');
  assert.equal(await p2.locator('.smap-map.leaflet-touch-drag').count(), 1, 'Move the map turns drag on');
  pass('phone: one finger scrolls the page until Move the map is tapped');

  // Stores near me from wherever the visitor is (owner 2026-12-23: "the store near me on the map dont work when i
  // am in another county or place"): the Fulton County map, the visitor in another county, another state, or with
  // an old saved location somewhere else. getCurrentPosition calls are counted on the page.
  const PLACES = { savannah: [32.08, -81.09, /Savannah, GA 314/], omaha: [41.2565, -95.9345, /Omaha, NE 681/], la: [34.05, -118.24, /Los Angeles, CA 900/] };
  const ATL = { lat: 33.749, lon: -84.388 };
  async function nearCtx(vp, where, { saved = null, grant = true, open = true } = {}) {
    const [lat, lon] = PLACES[where];
    const c = await browser.newContext({ viewport: vp, isMobile: vp.width < 641, hasTouch: vp.width < 641, geolocation: { latitude: lat, longitude: lon }, ...(grant ? { permissions: ['geolocation'] } : {}) });
    await c.route(/tile\.openstreetmap\.org/, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
    await c.route(/google-analytics\.com|cloudflareinsights/, (route) => route.abort());
    await c.addInitScript((v) => {
      window.__geo = 0;
      const orig = Geolocation.prototype.getCurrentPosition;
      Geolocation.prototype.getCurrentPosition = function (...a) { window.__geo++; return orig.apply(this, a); };
      if (v && !sessionStorage.getItem('near-init')) { sessionStorage.setItem('near-init', '1'); localStorage.setItem('ebtn-loc', JSON.stringify({ ...v, at: Date.now() - 864e5, place: 'Fulton County, GA' })); }
    }, saved);
    const pg = await c.newPage();
    const errors = []; pg.on('pageerror', (e) => errors.push(e.message));
    await pg.goto(base + COUNTY, { waitUntil: 'networkidle' });
    if (open) { await pg.click('.smap-open'); await pg.waitForSelector('.smap-near', { timeout: 15000 }); }
    return { c, pg, errors };
  }
  const hereHas = (pg, re) => pg.waitForFunction((src) => new RegExp(src).test(document.querySelector('.smap-here')?.innerText || ''), re.source, { timeout: 15000 });
  const centre = (pg) => pg.evaluate(() => { const m = document.querySelector('.smap')._map; const c = m.getCenter(); return { lat: c.lat, lon: c.lng }; });
  const far = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) * 69;
  for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    for (const where of ['savannah', 'omaha', 'la']) {
      const { c, pg, errors } = await nearCtx(vp, where);
      const [lat, lon, re] = PLACES[where];
      await pg.click('.smap-near');
      await hereHas(pg, re);
      const items = await pg.locator('.smap-here .stores li').count();
      assert.equal(items, 5, `${where}: 5 closest stores listed`);
      assert.match(await pg.locator('.smap-here').innerText(), /closest stores to you/);
      assert.ok(far(await centre(pg), { lat, lon }) < 3, `${where}: map recentred on the visitor`);
      assert.equal(await pg.locator('.smap-map .mp-me').count(), 1, `${where}: You are here`);
      assert.ok(await pg.locator('.smap-here a[href$="-county/"], .smap-here a[href*="/"]').count() > 0, `${where}: link to the visitor's county`);
      const v = await pg.evaluate(() => JSON.parse(localStorage.getItem('ebtn-loc')));
      assert.ok(v && v.lat === Math.round(lat * 1000) / 1000 && v.lon === Math.round(lon * 1000) / 1000, `${where}: saved, rounded: ${JSON.stringify(v)}`);
      assert.deepEqual(errors, []);
      pass(`${vp.width}: Fulton map, visitor in ${where}: ${items} stores around them, map recentred, saved rounded`);
      await c.close();
    }
    // An old saved point (Atlanta) while the visitor is in Omaha, location allowed: the saved point answers first,
    // then a fresh position (no prompt) moves the list and the saved location to Omaha.
    {
      const { c, pg, errors } = await nearCtx(vp, 'omaha', { saved: ATL });
      await pg.click('.smap-near');
      await hereHas(pg, PLACES.omaha[2]);
      const v = await pg.evaluate(() => JSON.parse(localStorage.getItem('ebtn-loc')));
      assert.ok(v.lat === 41.257 && v.lon === -95.934, `saved location updated: ${JSON.stringify(v)}`);
      assert.ok(far(await centre(pg), { lat: 41.2565, lon: -95.9345 }) < 3, 'map recentred on Omaha');
      assert.equal(await pg.evaluate(() => window.__geo), 1);
      // The search sheet's Near me on the next page uses Omaha too.
      await pg.goto(base + '/', { waitUntil: 'networkidle' });
      await pg.click('#near-go');
      await pg.waitForSelector('#sheet-body .stores', { timeout: 15000 });
      assert.match(await pg.locator('#sheet-body').innerText(), PLACES.omaha[2]);
      assert.deepEqual(errors, []);
      pass(`${vp.width}: saved Atlanta, visitor in Omaha: a fresh position wins (map, saved location, search sheet)`);
      await c.close();
    }
    // Location not allowed yet (the browser would prompt): the first tap uses the saved point without asking; a
    // second tap asks the browser again.
    {
      const { c, pg } = await nearCtx(vp, 'omaha', { saved: ATL, grant: false });
      await pg.click('.smap-near');
      await hereHas(pg, /Atlanta, GA/);
      await pg.waitForTimeout(600);
      assert.equal(await pg.evaluate(() => window.__geo), 0, 'first tap: no prompt');
      await pg.waitForSelector('.smap-near:not([disabled])');
      await pg.click('.smap-near');
      await pg.waitForFunction(() => window.__geo === 1, null, { timeout: 5000 });
      pass(`${vp.width}: location not allowed yet: saved point first with no prompt, a second tap asks again`);
      await c.close();
    }
    // The search sheet: saved Atlanta, visitor in Savannah, location allowed: Near me shows Savannah; the sheet
    // offers "Update my location" when it answered from a saved point that was not checked.
    {
      const { c, pg } = await nearCtx(vp, 'savannah', { saved: ATL, open: false });
      await pg.click('#near-go');
      await pg.waitForFunction(() => /Savannah, GA/.test(document.getElementById('sheet-body')?.innerText || ''), null, { timeout: 15000 });
      pass(`${vp.width}: search sheet Near me: a stale saved point is replaced by a fresh one`);
      await c.close();
    }
    {
      const { c, pg } = await nearCtx(vp, 'savannah', { saved: ATL, grant: false, open: false });
      await pg.click('#near-go');
      await pg.waitForSelector('#sheet-body [data-act="update"]', { timeout: 15000 });
      assert.equal(await pg.evaluate(() => window.__geo), 0);
      await c.grantPermissions(['geolocation']);
      await pg.click('#sheet-body [data-act="update"]');
      await pg.waitForFunction(() => /Savannah, GA/.test(document.getElementById('sheet-body')?.innerText || ''), null, { timeout: 15000 });
      assert.equal(await pg.evaluate(() => JSON.parse(localStorage.getItem('ebtn-loc')).lat), 32.08);
      pass(`${vp.width}: "Update my location" asks again and saves the new point`);
      await c.close();
    }
  }
  console.log(`\n${ok} checks passed`);
} finally {
  await browser.close();
  server.kill();
}
