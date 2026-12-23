// Headless Chrome check of the SNAP incentive badge and the "Extra produce money" filter chip (not part of
// `node scripts/test.mjs`: it needs Playwright). Build with GA4 on first, then:
//   PLAYWRIGHT=/path/to/node_modules/playwright-core node scripts/tests/incentive.browser.mjs
// Optional SHOTS=<dir> saves screenshots at 1440 and 375 px, light and dark.
// Checks: the chip filters to badge stores, combines with a type chip (AND), shows a note when nothing matches,
// "All" clears both; filter_select carries incentive yes/no; the sticky bar's Show menu has the chip; the pop-up
// explains the program; badge and chip text meet WCAG AA in light and dark. GA hits are answered locally.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright-core');
const port = 8990 + Math.floor(Math.random() * 40);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const BASE = `http://localhost:${port}`;
const PAGE = '/oklahoma/muskogee-county/';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log(`not ok ${n} - ${m}`); } else console.log(`ok ${n} - ${m}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open({ width = 1440, height = 900, dark = false } = {}) {
  const c = await browser.newContext({ timezoneId: 'America/Chicago', viewport: { width, height }, userAgent: UA, colorScheme: dark ? 'dark' : 'light' });
  await c.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    localStorage.setItem('ebtn-consent', 'granted'); localStorage.removeItem('ebtn-type');
    sessionStorage.setItem('ebtn-promo-peek', '1');
  });
  const hits = [];
  await c.route(/google-analytics\.com|googletagmanager|cloudflareinsights/, (r) => { hits.push(new URL(r.request().url())); r.fulfill({ status: 204, body: '' }); });
  await c.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 204, body: '' }));
  const page = await c.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + PAGE, { waitUntil: 'load' }); await wait(300);
  const ev = (en) => hits.filter((u) => u.searchParams.get('en') === en).map((u) => Object.fromEntries([...u.searchParams].filter(([k]) => /^ep/.test(k))));
  return { c, page, ev, errors };
}
const visible = (page) => page.evaluate(() => {
  const lis = [...document.querySelectorAll('main .list .stores li')].filter((li) => !li.hidden);
  return { n: lis.length, badges: lis.filter((li) => li.querySelector('.xp')).length, types: [...new Set(lis.map((li) => li.dataset.t))].sort().join(',') };
});

// Contrast of every badge and chip text against the colour actually behind it (computed styles, alpha flattened).
const contrast = (page) => page.evaluate(() => {
  const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0) { layers.push(c); if ((c[3] ?? 1) >= 1) break; } }
    let out = [255, 255, 255];
    for (const c of layers.reverse()) { const a = c[3] ?? 1; out = out.map((v, i) => v * (1 - a) + c[i] * a); }
    return out;
  };
  const ratio = (el) => { const a = lum(rgb(getComputedStyle(el).color)), b = lum(bgOf(el)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const r = {};
  const xp = document.querySelector('main .xp'); if (xp) r.badge = ratio(xp);
  const chip = document.querySelector('.filters [data-inc]');
  if (chip) { r.chip = ratio(chip); r.chipCount = ratio(chip.querySelector('i')); }
  return r;
});

try {
  for (const dark of [false, true]) {
    const { page, ev, errors, c } = await open({ dark });
    const mode = dark ? 'dark' : 'light';
    const all = await visible(page);
    const chipN = await page.$eval('.filters [data-inc] i', (i) => Number(i.textContent));
    ok(all.badges === 4 && chipN === 4, `${mode}: 4 badge stores, chip says ${chipN}`);
    const cr = await contrast(page);
    ok(cr.badge >= 4.5 && cr.chip >= 4.5 && cr.chipCount >= 4.5, `${mode}: AA contrast badge ${cr.badge?.toFixed(2)}, chip ${cr.chip?.toFixed(2)}, count ${cr.chipCount?.toFixed(2)}`);
    await page.click('.filters [data-inc]'); await wait(100);
    const pressed = await page.$eval('.filters [data-inc]', (b) => getComputedStyle(b).color + '|' + b.getAttribute('aria-pressed'));
    const crOn = await contrast(page);
    ok(pressed.endsWith('|true') && crOn.chip >= 4.5, `${mode}: pressed chip contrast ${crOn.chip.toFixed(2)}`);
    if (!dark) {
      const v = await visible(page);
      ok(v.n === 4 && v.badges === 4, `incentive chip shows only the 4 badge stores (${v.n})`);
      let fs1 = ev('filter_select').at(-1);
      ok(fs1 && fs1['ep.incentive'] === 'yes' && fs1['ep.store_type'] === 'all' && fs1['epn.shown'] === '4', `filter_select incentive=yes ${JSON.stringify(fs1)}`);
      await page.click('.filters button[data-t="SM"]'); await wait(100);
      const sm = await visible(page);
      ok(sm.n === 3 && sm.types === 'SM', `type + incentive combine (AND): ${sm.n} supermarkets`);
      fs1 = ev('filter_select').at(-1);
      ok(fs1['ep.store_type'] === 'SM' && fs1['ep.incentive'] === 'yes', 'filter_select keeps incentive with a type');
      await page.click('.filters button[data-t="CV"]'); await wait(100);
      const none = await page.evaluate(() => { const p = document.querySelector('.f-none'); return p && !p.hidden ? p.textContent : ''; });
      ok((await visible(page)).n === 0 && /Tap All/.test(none), 'no match: the note says so');
      await page.click('.filters button[data-t=""]'); await wait(100);
      const back = await visible(page);
      const incOff = await page.$eval('.filters [data-inc]', (b) => b.getAttribute('aria-pressed'));
      ok(back.n === 79 && incOff === 'false', '"All" clears type and incentive');
      fs1 = ev('filter_select').at(-1);
      ok(fs1['ep.incentive'] === 'no', 'filter_select incentive=no after All');
      ok(!await page.evaluate(() => !!localStorage.getItem('ebtn-type') && localStorage.getItem('ebtn-type') !== '""'), 'type memory back to all; incentive never stored');
      // pop-up explains it
      await page.click('main .stores li:has(.xp) .sn'); await wait(500);
      const pop = await page.$eval('#store-pop', (d) => d.textContent);
      ok(/Extra produce money/.test(pop) && /GusNIP, run by Hunger Free Oklahoma Inc\./.test(pop) && /Ask at the register/.test(pop), 'pop-up explains the program');
      await page.keyboard.press('Escape'); await wait(200);
      // sticky bar menu mirrors the chip
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2)); await wait(500);
      const hasBar = await page.$('.sbar-type-btn');
      if (hasBar && await hasBar.isVisible()) {
        await hasBar.click(); await wait(100);
        await page.click('.sbar-menu [data-inc]'); await wait(150);
        const lab = await page.$eval('.sbar-type-btn b', (b) => b.textContent);
        ok((await visible(page)).n === 4 && lab === 'Extra produce money', `sticky bar menu toggles the chip (${lab})`);
        const sb = ev('search_bar_use').at(-1);
        ok(sb && sb['ep.type'] === 'incentive', 'search_bar_use type=incentive');
        await page.evaluate(() => document.querySelector('.filters button[data-t=""]').click()); await wait(100);
      } else ok(false, 'sticky bar Show menu present');
    }
    ok(!errors.length, `${mode}: no JS errors ${errors.join('; ')}`);
    if (process.env.SHOTS) {
      fs.mkdirSync(process.env.SHOTS, { recursive: true });
      await page.evaluate(() => { document.querySelector('.filters button[data-t=""]').click(); window.scrollTo(0, 0); }); await wait(100);
      await page.evaluate(() => { const f = document.querySelector('.filters'); window.scrollTo(0, f.getBoundingClientRect().top + scrollY - 120); }); await wait(300);
      await page.screenshot({ path: path.join(process.env.SHOTS, `county-1440-${mode}.png`) });
      await page.click('.filters [data-inc]'); await wait(150);
      await page.screenshot({ path: path.join(process.env.SHOTS, `county-1440-${mode}-filtered.png`) });
      const p = await open({ width: 375, height: 812, dark });
      const ow = await p.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(ow <= 0, `375 ${mode}: no sideways scroll (${ow})`);
      await p.page.evaluate(() => { const f = document.querySelector('.filters'); f.scrollLeft = f.scrollWidth; window.scrollTo(0, f.getBoundingClientRect().top + scrollY - 80); }); await wait(300);
      await p.page.screenshot({ path: path.join(process.env.SHOTS, `county-375-${mode}.png`) });
      await p.page.click('.filters [data-inc]'); await wait(150);
      await p.page.evaluate(() => { const f = document.querySelector('.filters'); window.scrollTo(0, f.getBoundingClientRect().top + scrollY - 80); }); await wait(200);
      await p.page.screenshot({ path: path.join(process.env.SHOTS, `county-375-${mode}-filtered.png`) });
      await p.page.click('main .stores li:has(.xp) .sn'); await wait(500);
      await p.page.screenshot({ path: path.join(process.env.SHOTS, `popup-375-${mode}.png`) });
      await p.c.close();
    }
    await c.close();
  }
} finally {
  await browser.close(); server.kill();
}
if (fails.length) { console.log(`\n${fails.length} failed:\n- ${fails.join('\n- ')}`); process.exit(1); }
console.log(`\nall ${n} passed`);
