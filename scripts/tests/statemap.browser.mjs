// Headless Chrome check of the home state tile map (owner 2026-12-22): tooltips on hover, keyboard focus and touch,
// state_tile_hover once per state, the wave (running, paused on hover, off with reduced motion), no sideways scroll.
// Not part of `node scripts/test.mjs` (needs Playwright). Build with GA4 on first, then:
//   PLAYWRIGHT=/path/to/node_modules/playwright-core node scripts/tests/statemap.browser.mjs [screenshot dir]
// GA hits are answered locally (never sent). With a screenshot dir, saves 375 and 1440 px, light and dark.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pw = await import(process.env.PLAYWRIGHT || 'playwright-core');
const { chromium } = pw.chromium ? pw : pw.default;
const SHOTS = process.argv[2];
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const port = 8990 + Math.floor(Math.random() * 40);
const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 400));
const BASE = `http://localhost:${port}`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log(`not ok ${n} - ${m}`); } else console.log(`ok ${n} - ${m}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function ctx({ width = 1440, height = 900, dark = false, phone = false, reduced = false } = {}) {
  const c = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width, height }, userAgent: phone ? PHONE_UA : UA,
    colorScheme: dark ? 'dark' : 'light', reducedMotion: reduced ? 'reduce' : 'no-preference', hasTouch: phone, isMobile: phone });
  await c.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); try { localStorage.setItem('ebtn-consent', 'granted'); sessionStorage.setItem('ebtn-promo-peek', '1'); } catch { /* */ } });
  const hits = [];
  await c.route(/google-analytics\.com|googletagmanager|cloudflareinsights/, (r) => { hits.push(new URL(r.request().url())); r.fulfill({ status: 204, body: '' }); });
  await c.route(/tile\.openstreetmap\.org/, (r) => r.abort());
  const page = await c.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const ev = (en) => hits.filter((u) => u.searchParams.get('en') === en).map((u) => Object.fromEntries([...u.searchParams].filter(([k]) => /^ep/.test(k))));
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('.tilemap')?.dataset.tips === '1');
  return { c, page, ev, errors };
}
const tipText = (page) => page.evaluate(() => { const t = document.querySelector('.tl-tip'); return t && !t.hidden ? t.textContent : null; });
const expect = (page, st) => page.evaluate((s) => { const a = document.querySelector(`.tl[data-st="${s}"]`); return { name: JSON.parse(document.getElementById('kind-data').textContent)[s].n, n: Number(a.dataset.n).toLocaleString('en-US'), r: Number(a.dataset.r) }; }, st);
const play = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll('.tl')].flatMap((a) => a.getAnimations().filter((x) => x instanceof CSSAnimation).map((x) => x.playState)))]);
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const tipInside = (page) => page.evaluate(() => { const r = document.querySelector('.tl-tip').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
// Clip from the viewport (an element screenshot scrolls, which moves the hover). The side tab is told it has peeked.
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true, clip: await page.evaluate(() => { const r = document.getElementById('states').getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; }) }); };

// 1. Computer, light: wave runs, hover shows the numbers and pauses it, one event per state, keyboard focus, kinds
{
  const { page, ev, errors, c } = await ctx();
  await page.evaluate(() => document.getElementById('states').scrollIntoView({ block: 'center' })); await wait(300);
  ok((await play(page)).join() === 'running', 'wave running');
  const ys = await page.evaluate(async () => { const t = [...document.querySelectorAll('.tl')]; const f = () => t.map((a) => new DOMMatrix(getComputedStyle(a).transform).m42); const a = f(); await new Promise((r) => setTimeout(r, 700)); return [a, f()]; });
  ok(ys[0].some((y, i) => y !== ys[1][i]) && Math.min(...ys[0], ...ys[1]) >= -3.6, `tiles move, at most 3.5 px (min ${Math.min(...ys[0], ...ys[1]).toFixed(2)})`);
  await shot(page, 'desktop-light-wave');
  const tx = await expect(page, 'TX');
  await page.hover('.tl[data-st="TX"]'); await wait(150);
  const t1 = await tipText(page);
  ok(t1 && t1.includes(`${tx.name}:`) && t1.includes(`${tx.n} stores`) && t1.includes(`#${tx.r} in the US for stores`), `hover TX: ${t1}`);
  const ps = await play(page);
  ok(ps.join() === 'paused', `wave paused while the pointer is on the map (${ps})`);
  ok(await page.evaluate(() => !document.querySelector('.tl[data-st="TX"]').title), 'native title removed (no double tooltip)');
  await wait(500);
  await shot(page, 'desktop-light-hover-tx');
  await page.hover('.tl[data-st="CA"]'); await wait(600);
  ok((await tipText(page)).includes('#1 in the US for stores'), 'hover CA: #1');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.tl-tip .one')).backgroundColor) !== 'rgba(0, 0, 0, 0)', '#1 highlighted');
  await page.hover('.tl[data-st="TX"]'); await wait(600);
  await page.hover('.tl[data-st="NY"]'); await page.hover('.tl[data-st="NJ"]'); await page.hover('.tl[data-st="PA"]'); await wait(100);
  await page.mouse.move(5, 5); await wait(300);
  const hov = ev('state_tile_hover').map((p) => p['ep.state']);
  ok(hov.join() === 'TX,CA', `state_tile_hover once per state, after a dwell (${hov.join()})`);
  ok(await tipText(page) === null, 'tip hides when the pointer leaves');
  ok((await play(page)).join() === 'running', 'wave resumes');
  await page.focus('.tl[data-st="GA"]'); await wait(100);
  const ga = await expect(page, 'GA');
  const t2 = await tipText(page);
  ok(t2 && t2.includes(`${ga.name}:`) && t2.includes(`${ga.n} stores`), `keyboard focus GA: ${t2}`);
  const desc = await page.evaluate(() => { const a = document.querySelector('.tl[data-st="GA"]'); return document.getElementById(a.getAttribute('aria-describedby')).textContent; });
  ok(desc.includes(`${ga.n} stores`), `aria-describedby text: ${desc}`);
  await page.keyboard.press('Escape'); await wait(100);
  ok(await tipText(page) === null, 'Escape hides the tip');
  await page.click('.kind[data-kind="SM"]'); await wait(100);
  await page.hover('.tl[data-st="CA"]'); await wait(150);
  const t3 = await tipText(page);
  ok(/supermarkets/.test(t3) && /#\d in the US for supermarkets|supermarkets\.$|supermarkets\./.test(t3), `kind Supermarkets: ${t3}`);
  await page.focus('.tl[data-st="FL"]');
  await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')]);
  ok(new URL(page.url()).pathname.startsWith('/florida/'), `Enter opens the state (${new URL(page.url()).pathname})`);
  ok(!errors.length, `no page errors ${errors}`);
  await c.close();
}

// 2. Computer, dark: screenshot with a tip; no sideways scroll
{
  const { page, c } = await ctx({ dark: true });
  await page.evaluate(() => document.getElementById('states').scrollIntoView({ block: 'center' }));
  await page.hover('.tl[data-st="ME"]'); await wait(250);
  ok(await tipInside(page), 'dark: tip on an edge tile stays on screen');
  ok(await noSideways(page), 'dark 1440: no sideways scroll');
  await shot(page, 'desktop-dark-hover-me');
  await c.close();
}

// 3. Phone, light and dark: first tap shows the tip with an Open link, second tap opens; tip on screen; no sideways scroll
for (const dark of [false, true]) {
  const { page, ev, errors, c } = await ctx({ width: 375, height: 812, phone: true, dark });
  const tag = dark ? 'dark' : 'light';
  await page.evaluate(() => document.getElementById('states').scrollIntoView({ block: 'center' })); await wait(200);
  ok((await play(page)).join() === 'running', `phone ${tag}: wave running`);
  const promo = () => page.evaluate(() => {
    const root = document.getElementById('promo'), tab = root?.querySelector('.promo-tab');
    if (!tab) return null;
    const r = tab.getBoundingClientRect(), m = document.querySelector('.tilemap').getBoundingClientRect();
    const over = m.right > r.left && m.left < r.right && m.bottom > r.top && m.top < r.bottom;
    return { over, shown: getComputedStyle(root).visibility === 'visible' && !root.hidden };
  });
  const pm = await promo();
  ok(pm && !(pm.over && pm.shown), `phone ${tag}: the Grocery prices tab never covers the tile map (${JSON.stringify(pm)})`);
  await page.evaluate(() => scrollTo(0, 0)); await wait(300);
  const pt = await promo();
  ok(pt && (pt.over || pt.shown), `phone ${tag}: the tab is back once the map is not under it (${JSON.stringify(pt)})`);
  await page.evaluate(() => document.getElementById('states').scrollIntoView({ block: 'center' })); await wait(300);
  await shot(page, `phone-${tag}-wave`);
  const tx = await expect(page, 'TX');
  await page.tap('.tl[data-st="TX"]'); await wait(250);
  const t = await tipText(page);
  ok(new URL(page.url()).pathname === '/' && t && t.includes(`${tx.n} stores`), `phone ${tag}: first tap shows the tip (${t})`);
  ok(await page.locator('.tl-tip .tl-go').isVisible(), `phone ${tag}: Open link in the tip`);
  const go = await page.locator('.tl-tip .tl-go').boundingBox();
  ok(go.height >= 44, `phone ${tag}: Open link 44 px tall (${go.height})`);
  ok(await tipInside(page) && await noSideways(page), `phone ${tag}: tip on screen, no sideways scroll`);
  await shot(page, `phone-${tag}-tap-tx`);
  await page.tap('.tl[data-st="AK"]'); await wait(250);
  ok((await tipText(page)).includes('Alaska') && await tipInside(page), `phone ${tag}: tap another tile moves the tip (AK on screen)`);
  await page.tap('h1'); await wait(150);
  ok(await tipText(page) === null, `phone ${tag}: tap outside closes the tip`);
  await page.tap('.tl[data-st="TX"]'); await wait(200);
  await Promise.all([page.waitForNavigation(), page.tap('.tl[data-st="TX"]')]);
  ok(new URL(page.url()).pathname === '/texas/', `phone ${tag}: second tap opens Texas`);
  ok(ev('state_tile_hover').length >= 2, `phone ${tag}: state_tile_hover on tap`);
  ok(!errors.length, `phone ${tag}: no page errors ${errors}`);
  await c.close();
}

// 4. Reduced motion: still tiles, tip still works
{
  const { page, c } = await ctx({ reduced: true });
  ok((await play(page)).length === 0, 'reduced motion: no wave');
  await page.hover('.tl[data-st="TX"]'); await wait(100);
  ok(!!(await tipText(page)), 'reduced motion: tip still shows');
  await page.emulateMedia({ media: 'print', reducedMotion: 'no-preference' }); await wait(200);
  ok((await play(page)).length === 0, 'print: no wave');
  await c.close();
}

// 5. Contrast (WCAG AA) on the textured panel and in the tip: measured from computed colours, worst case texture.
{
  for (const dark of [false, true]) {
    const { page, c } = await ctx({ dark });
    await page.hover('.tl[data-st="NY"]'); await wait(200);
    const r = await page.evaluate(() => {
      const rgb = (s) => { const m = s.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
      const over = (top, a, base) => ({ r: top.r * a + base.r * (1 - a), g: top.g * a + base.g * (1 - a), b: top.b * a + base.b * (1 - a) });
      const L = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const cr = (x, y) => { const [a, b] = [L(x), L(y)].sort((p, q) => q - p); return (a + 0.05) / (b + 0.05); };
      const cs = (sel, p = 'color') => rgb(getComputedStyle(document.querySelector(sel))[p]);
      const white = { r: 255, g: 255, b: 255 };
      const panel = cs('.mapbox', 'backgroundColor');
      const dk = matchMedia('(prefers-color-scheme: dark)').matches;
      const worst = over(white, 1 - (1 - (dk ? 0.04 : 0.055)) * (1 - (dk ? 0.035 : 0.045)) * (1 - 0.07), panel); // lines + dots + grain where all three peak
      const tile = cs('.tl:not(.none)', 'backgroundColor');
      const glow = over(cs('.mapbox .hl'), 0.15, tile); // the gold sweep at its peak (.hl is var(--gold))
      const tip = cs('.tl-tip', 'backgroundColor');
      const hex = (v) => { const h = getComputedStyle(document.documentElement).getPropertyValue(v).trim(); return { r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) }; };
      return {
        heading: cr(white, worst), gold: cr(cs('.mapbox .hl'), worst), note: cr(over(white, 0.8, worst), worst),
        tile: cr(cs('.tl:not(.none)'), tile), tileGlow: cr(cs('.tl:not(.none)'), glow),
        tipText: cr(cs('.tl-tip .tc'), tip), tipMuted: cr(cs('.tl-tip .tr:not(.one)'), tip), one: cr(hex('--gold-ink'), hex('--gold')), // the #1 highlight
      };
    });
    const low = Object.entries(r).filter(([, v]) => v < 4.5);
    ok(!low.length, `${dark ? 'dark' : 'light'} contrast AA: ${Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
    await c.close();
  }
}

await browser.close();
server.kill();
console.log(`${n} checks, ${fails.length} failed`); for (const f of fails) console.log(' FAIL', f);
process.exit(fails.length ? 1 : 0);
