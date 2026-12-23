// Headless Chrome check of the maps (not part of `node scripts/test.mjs`: it needs Playwright, which this repo does
// not install). Build first, then:
//   PLAYWRIGHT=/path/to/node_modules/playwright-core node scripts/tests/map.browser.mjs
// Uses the installed Chrome (channel "chrome"). Every tile request is answered with a 1x1 PNG, so no real tile
// server is hit. Checks: no map file loads with the page; the county map opens with dots and a visible
// OpenStreetMap attribution; a dot (mouse and keyboard) opens the store pop-up with its own map; "Stores near me"
// lists the closest stores from a fake location; on a phone the pop-up map loads only on tap.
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
  console.log(`\n${ok} checks passed`);
} finally {
  await browser.close();
  server.kill();
}
