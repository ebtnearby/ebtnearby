// Headless Chrome check of the partner widget /embed.js (not part of `node scripts/test.mjs`: it needs
// Playwright, which this repo does not install). Build first, then:
//   PLAYWRIGHT=/path/to/node_modules/playwright-core node scripts/tests/embed.browser.mjs
// A fake partner site on another origin (http://127.0.0.1:<port>/partner-test/, answered by the test itself;
// a public host name could not load a script from localhost) carries three widgets: a ZIP code, a
// bad ZIP code, and a county with a store type, limit and dark theme. Checks: each gets its own frame sized to
// its content, a "Powered by EBTNearby" link that ends on the county page, the bad ZIP asks for a ZIP and then
// works when one is typed, options apply, no cookie anywhere, no script error; and the /partners/ page shows the
// code, a copy button and a live preview.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const port = 8800 + Math.floor(Math.random() * 150);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
const base = `http://localhost:${port}`;
let ok = 0;
const pass = (what) => { ok++; console.log(`ok ${ok} - ${what}`); };
const partner = `<!DOCTYPE html><html><head><title>Food bank</title></head><body><h1>Our food bank</h1>
<p>Stores near our pantry:</p>
<script src="${base}/embed.js" data-zip="30303" async></script>
<p>Another box:</p>
<script src="${base}/embed.js" data-zip="abc" async></script>
<script src="${base}/embed.js" data-county="georgia/fulton-county" data-type="supermarkets" data-limit="5" data-theme="dark" async></script>
<p id="end">The end.</p></body></html>`;

// Both origins are this machine: Chrome's local network checks would block the partner page's script tag, which a
// real partner (public site to public site) never meets, so they are off for this test only.
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests'] });
try {
  await new Promise((r) => setTimeout(r, 400));
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 3000 } });
  await ctx.route(/google-analytics\.com|cloudflareinsights|tile\.openstreetmap\.org/, (route) => route.fulfill({ status: 204, body: '' }));
  const partnerUrl = `http://127.0.0.1:${port}/partner-test/`;
  await ctx.route(partnerUrl, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: partner }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
  await page.goto(partnerUrl, { waitUntil: 'networkidle' });
  const boxes = page.locator('.ebtn-embed');
  await page.waitForFunction(() => document.querySelectorAll('.ebtn-embed iframe').length === 3);
  assert.equal(await boxes.count(), 3);
  assert.equal(await page.evaluate(() => document.querySelector('.ebtn-embed').previousElementSibling.tagName), 'SCRIPT');
  pass('three script tags, three boxes, each right after its own tag');

  const frames = await Promise.all([0, 1, 2].map(async (i) => (await boxes.nth(i).locator('iframe').elementHandle()).contentFrame()));
  await frames[0].waitForSelector('#list li');
  await page.waitForFunction(() => /fulton-county/.test(document.querySelectorAll('.ebtn-embed a')[0].href));
  const h0 = await page.evaluate(() => document.querySelectorAll('.ebtn-embed iframe')[0].getBoundingClientRect().height);
  const inner0 = await frames[0].evaluate(() => Math.ceil(document.documentElement.getBoundingClientRect().height));
  assert.ok(Math.abs(h0 - inner0) <= 3 && h0 !== 460, `frame ${h0} px, content ${inner0} px`);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ebtn-embed a')[0].getAttribute('href')), `${base}/georgia/fulton-county/`);
  assert.match(await boxes.nth(0).innerText(), /Powered by EBTNearby\. Not affiliated with USDA or any state agency\./);
  assert.ok((await frames[0].locator('#list li').count()) > 0 && (await frames[0].locator('#list li').count()) <= 15);
  assert.match(await frames[0].locator('#h').innerText(), /30303/);
  pass(`ZIP 30303: ${await frames[0].locator('#list li').count()} stores, frame fits its content (${h0} px), Powered by links to the county page`);

  await frames[1].waitForFunction(() => /5-digit ZIP/.test(document.getElementById('msg').textContent));
  assert.equal(await frames[1].locator('#list li').count(), 0);
  await frames[1].fill('#q', '30303');
  await frames[1].waitForSelector('#list li');
  await page.waitForFunction(() => /fulton-county/.test(document.querySelectorAll('.ebtn-embed a')[1].href));
  await frames[1].fill('#q', 'zzzz no such store');
  await frames[1].waitForFunction(() => /No store matches/.test(document.getElementById('msg').textContent));
  await frames[1].fill('#q', '00000');
  await frames[1].waitForFunction(() => /No stores in USDA's SNAP list/.test(document.getElementById('msg').textContent));
  pass('bad ZIP asks for one; typing 30303 loads it; a name filter with no match says so; an unknown ZIP says so');

  await frames[2].waitForSelector('#list li');
  const types = await frames[2].locator('#list li span').allInnerTexts();
  assert.ok(types.length > 0 && types.length <= 5, `${types.length} rows`);
  assert.ok(types.every((t) => t.startsWith('Supermarket')), types.join(' | '));
  assert.match(await frames[2].locator('#h').innerText(), /supermarkets in Fulton County, GA/);
  assert.equal(await frames[2].evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(22, 33, 29)');
  pass('county + type + limit + dark theme apply');

  const cookies = await ctx.cookies();
  assert.equal(cookies.length, 0, JSON.stringify(cookies));
  assert.equal(await page.locator('#end').innerText(), 'The end.');
  assert.deepEqual(errors, []);
  pass('no cookies, partner page left alone, no script errors');

  // The partners page: code, copy button, live preview.
  const p2 = await ctx.newPage();
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await p2.goto(`${base}/partners/`, { waitUntil: 'networkidle' });
  assert.match(await p2.locator('#code-script').innerText(), /<script src="https:\/\/ebtnearby\.com\/embed\.js" data-zip="30303" async><\/script>/);
  await p2.click('[data-copy="code-script"]');
  await p2.waitForFunction(() => document.querySelector('[data-copy="code-script"]').textContent === 'Copied');
  assert.match(await p2.evaluate(() => navigator.clipboard.readText()), /embed\.js" data-zip="30303"/);
  const pf = await (await p2.locator('.embed-preview iframe').elementHandle()).contentFrame();
  await pf.waitForSelector('#list li');
  pass('partners page: code shown, copy button copies it, live preview lists stores');
} finally {
  await browser.close();
  server.kill();
}
console.log(`${ok} embed browser checks passed`);
