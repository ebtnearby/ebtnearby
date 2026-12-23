// Headless Chrome check of the EBT deposit dates pages (not part of `node scripts/test.mjs`: needs Playwright).
// Build first (GA4 on), then:
//   PLAYWRIGHT=/path/to/node_modules/playwright-core node scripts/tests/deposit.browser.mjs
// Checks: picking by keyboard and by tap (aria-pressed, the live result, "Your day" on the calendar); two-digit and
// single-day states; nothing stored and no digit sent to GA (only deposit_pick with key_kind; no ui_click from the
// picker); the page without JavaScript (table and calendar there, buttons hidden); 44 px targets; no sideways
// scroll at 375 and 1440; WCAG AA contrast measured on the real pixels (text made transparent, background read
// from a screenshot: the middle of each box, 10th percentile) in light and dark. GA hits are answered locally, never sent.
import { spawn } from 'node:child_process';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const port = 8990 + Math.floor(Math.random() * 40);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const BASE = `http://localhost:${port}`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log(`not ok ${n} - ${m}`); } else console.log(`ok ${n} - ${m}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function ctx({ w = 1440, h = 900, scheme = 'light', js = true } = {}) {
  const c = await browser.newContext({ timezoneId: 'America/Chicago', viewport: { width: w, height: h }, userAgent: UA, colorScheme: scheme, javaScriptEnabled: js });
  await c.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  const hits = [];
  await c.route(/google-analytics\.com/, (r) => { hits.push(new URL(r.request().url())); r.fulfill({ status: 204, body: '' }); });
  const page = await c.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  return { c, page, hits, errors };
}
const storage = (page) => page.evaluate(() => JSON.stringify([Object.keys(localStorage).sort(), Object.keys(sessionStorage).filter((k) => k !== "ebtn-promo-peek").sort()])); // the side tab sets its peek key on its own

// 1. Nebraska: keyboard pick, result, calendar, privacy of storage and analytics
{
  const { c, page, hits, errors } = await ctx();
  await page.goto(BASE + '/nebraska/deposit-dates/', { waitUntil: 'networkidle' });
  await page.click('#consent button[data-choice="granted"]').catch(() => {});
  await wait(300);
  const before = await storage(page); // after the banner: the side tab's once-a-session peek key is set by then
  ok(await page.locator('#dep-find .dp-row').isVisible(), 'NE: the digit buttons show with JS');
  ok(!(await page.locator('.dp-nojs').count()), 'NE: the no-JS line is removed');
  await page.focus('#dep-find button[data-v="3"]');
  await page.keyboard.press('Enter'); await wait(200);
  ok(await page.getAttribute('#dep-find button[data-v="3"]', 'aria-pressed') === 'true', 'NE: Enter on 3 presses it');
  ok(await page.getAttribute('#dep-find button[data-v="1"]', 'aria-pressed') === 'false', 'NE: the others are not pressed');
  const out = await page.textContent('#dep-find .dp-out');
  ok(/Your day: the 2nd of every month/.test(out) && /Next deposit: .+, 20\d\d, by 8:00 a\.m\. Central Time\./.test(out), `NE: live result "${out.trim()}"`);
  ok(await page.locator('#dep-cal td.dc-mine').count() === 1, 'NE: your day marked on the calendar');
  const month = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'America/Chicago' });
  ok((await page.textContent('#dep-cal-title')).trim() === `${month} at a glance`, 'NE: calendar is the current month');
  await page.keyboard.press('Tab'); await page.keyboard.press('Space'); await wait(200);
  ok(await page.getAttribute('#dep-find button[data-v="4"]', 'aria-pressed') === 'true', 'NE: Tab then Space picks the next digit');
  await page.click('#dep-find button[data-v="9"]'); await wait(300);
  ok(/the 5th of every month/.test(await page.textContent('#dep-find .dp-out')), 'NE: tap 9, the 5th');
  ok(await storage(page) === before, 'NE: picking stores nothing in localStorage or sessionStorage');
  ok(!page.url().includes('?') && !page.url().includes('#'), 'NE: nothing put in the address');
  await wait(400);
  const pick = hits.filter((u) => u.searchParams.get('en') === 'deposit_pick');
  ok(pick.length === 3, `NE: deposit_pick sent per pick (${pick.length})`);
  ok(pick.every((u) => [...u.searchParams.keys()].filter((k) => /^epn?\./.test(k)).sort().join() === 'ep.key_kind,ep.page_type' && u.searchParams.get('ep.key_kind') === 'digit'), 'NE: deposit_pick carries only key_kind (and page_type)');
  const fromPicker = hits.filter((u) => u.searchParams.get('en') === 'ui_click' && /^(\d|Second|Last)/.test(u.searchParams.get('ep.click_text') || ''));
  ok(!fromPicker.length, 'NE: no ui_click from the picker buttons');
  const pv = hits.find((u) => u.searchParams.get('en') === 'page_view');
  ok(pv && pv.searchParams.get('ep.page_type') === 'deposit_dates' && pv.searchParams.get('ep.page_state') === 'NE', 'NE: page_view page_type deposit_dates');
  const targets = await page.$$eval('#dep-find button[data-v], .dep-others a, .acc summary', (els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  ok(targets.every((h) => h >= 44), `NE: tap targets 44 px or more (min ${Math.min(...targets)})`);
  ok(!errors.length, `NE: no page errors ${errors}`);
  await c.close();
}

// 2. Texas (two digits), Missouri (month + half), North Dakota (one day for everyone)
{
  const { c, page, errors } = await ctx({ w: 375, h: 812 });
  await page.goto(BASE + '/texas/deposit-dates/', { waitUntil: 'networkidle' });
  await page.click('#consent button[data-choice="denied"]').catch(() => {});
  await page.click('#dep-find .dp-row[data-step="0"] button[data-v="9"]'); await wait(100);
  ok(/other digit/.test(await page.textContent('#dep-find .dp-out')), 'TX: asks for the other digit');
  await page.click('#dep-find .dp-row[data-step="1"] button[data-v="9"]'); await wait(100);
  const tx = await page.textContent('#dep-find .dp-out');
  ok(/the 28th of every month/.test(tx) && /Check your notice/.test(tx), 'TX: 99 is the 28th, with the older-case note');
  await page.goto(BASE + '/missouri/deposit-dates/', { waitUntil: 'networkidle' });
  await page.click('#dep-find button[data-v="April"]'); await page.click('#dep-find button[data-v="L-Z"]'); await wait(100);
  ok(/the 7th of every month/.test(await page.textContent('#dep-find .dp-out')), 'MO: April, L to Z is the 7th');
  await page.goto(BASE + '/north-dakota/deposit-dates/', { waitUntil: 'networkidle' });
  ok(/Your day: the 1st of every month/.test(await page.textContent('#dep-find .dp-out')) && !(await page.locator('#dep-find button[data-v]').count()), 'ND: one day for everyone, no buttons');
  for (const p of ['/nebraska/deposit-dates/', '/texas/deposit-dates/', '/iowa/deposit-dates/', '/ebt-deposit-dates/']) {
    await page.goto(BASE + p, { waitUntil: 'networkidle' });
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `375 px: no sideways scroll on ${p}`);
  }
  ok(!errors.length, `phone: no page errors ${errors}`);
  await c.close();
}

// 3. Without JavaScript: the table and the calendar are plain HTML; the buttons stay hidden
{
  const { c, page } = await ctx({ js: false });
  await page.goto(BASE + '/nebraska/deposit-dates/');
  ok(await page.locator('table.dtab tbody tr').count() === 5, 'no JS: the full schedule table');
  ok(await page.locator('#dep-cal td.dc-dep').count() === 5, 'no JS: the calendar marks 5 deposit days');
  ok(!(await page.locator('#dep-find .dp-row').isVisible()), 'no JS: the buttons are hidden');
  ok(/full schedule below/.test(await page.textContent('#dep-find')), 'no JS: the card points to the table');
  await c.close();
}

// 4. Contrast on the real pixels, light and dark (AA: 4.5, large bold text 3)
function decodePng(buf) {
  let i = 8, w = 0, h = 0, bpp = 4, idat = [];
  while (i < buf.length) {
    const len = buf.readUInt32BE(i), type = buf.toString('ascii', i + 4, i + 8), data = buf.subarray(i + 8, i + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bpp = data[9] === 6 ? 4 : 3; } // RGBA or RGB, 8 bit
    if (type === 'IDAT') idat.push(data);
    i += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, cc = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      const p = a + b - cc, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - cc);
      const pr = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : cc][f];
      px[y * stride + x] = (row[x] + pr) & 255;
    }
  }
  return { w, h, px, bpp };
}
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const SAMPLES = ['.dp-lock span', '.dp-ask', '#dep-find button[data-v="1"]', '#dep-find button[data-v="3"]', '.dp-out .dp-day', '.dp-out .dp-next',
  '.dtab th', '.dtab td', '.dep-sched .source', '#dep-cal th', '#dep-cal td:not(.dc-dep):not(.dc-x) .dc-d', '#dep-cal td.dc-dep:not(.dc-mine) .dc-d',
  '#dep-cal td.dc-dep:not(.dc-mine) .dc-l', '#dep-cal td.dc-mine .dc-d', '.dc-legend', '.dep-faq summary', '.dep-faq details p', '.dep-others .note', '.dep-others .prows a span', '.dep-others .pill-dark'];
const HUB = ['.dep-hub a span', '.dep-hub a b', '.dep-hub small', 'p.note.dep-mid', 'p.source.dep-mid'];
for (const [url, list] of [['/nebraska/deposit-dates/', SAMPLES], ['/ebt-deposit-dates/', HUB]]) for (const scheme of ['light', 'dark']) for (const w of [1440, 375]) {
  const { c, page } = await ctx({ w, h: w === 375 ? 812 : 900, scheme });
  await page.goto(BASE + url, { waitUntil: 'networkidle' });
  await page.click('#consent button[data-choice="denied"]').catch(() => {});
  if (list === SAMPLES) { await page.click('#dep-find button[data-v="3"]'); await wait(200); }
  await page.addStyleTag({ content: '#promo, .scroll-btns, .tabbar, #sbar { display: none !important; }' });
  let worst = [99, ''];
  for (const sel of list) {
    const el = page.locator(sel).first();
    if (!(await el.count()) || !(await el.isVisible())) { if (!(w === 375 && sel.includes('.dc-l'))) ok(false, `${scheme} ${w}: ${sel} not found`); continue; } // calendar labels hide on phones
    await el.scrollIntoViewIfNeeded();
    const info = await el.evaluate((e) => { const s = getComputedStyle(e); return { color: s.color, size: parseFloat(s.fontSize), weight: Number(s.fontWeight) }; });
    const fg = info.color.match(/[\d.]+/g).slice(0, 3).map(Number);
    await el.evaluate((e) => { e.dataset.oc = e.style.color; e.style.setProperty('color', 'transparent', 'important'); e.querySelectorAll('*').forEach((k) => k.style.setProperty('color', 'transparent', 'important')); });
    const shot = decodePng(await el.screenshot());
    await el.evaluate((e) => { e.style.color = e.dataset.oc; e.querySelectorAll('*').forEach((k) => k.style.removeProperty('color')); });
    // The text sits on the pixels behind it: the ratio against every pixel of the box's middle (a 20% margin on
    // each side drops borders and rounded corners, where the page behind shows), 10th percentile (the grain and
    // dots are in every pixel).
    const rs = [], mx = Math.floor(shot.w * 0.2), my = Math.floor(shot.h * 0.2);
    for (let y = my; y < shot.h - my; y++) for (let x = mx; x < shot.w - mx; x++) {
      const i = (y * shot.w + x) * shot.bpp;
      rs.push(ratio(fg, [shot.px[i], shot.px[i + 1], shot.px[i + 2]]));
    }
    rs.sort((a, b) => a - b);
    const low = rs[Math.floor(rs.length * 0.1)];
    const need = info.size >= 24 || (info.size >= 18.66 && info.weight >= 700) ? 3 : 4.5;
    if (low < need) ok(false, `${scheme} ${w}: ${sel} contrast ${low.toFixed(2)} under ${need}`);
    if (low < worst[0]) worst = [low, sel];
  }
  ok(worst[0] >= 4.5, `${url} ${scheme} ${w}: contrast AA on real pixels, lowest ${worst[0].toFixed(2)} (${worst[1]})`);
  await c.close();
}

await browser.close();
server.kill();
console.log(fails.length ? `\n${fails.length} of ${n} failed:\n  ${fails.join('\n  ')}` : `\nall ${n} passed`);
process.exit(fails.length ? 1 : 0);
