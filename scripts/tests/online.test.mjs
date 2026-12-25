// Stores that take EBT online: the USDA page parser, robots.txt rules, the monthly diff and refresh (with a fake
// fetch, no network), and, when dist/ exists, the built pages.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DIST } from '../lib/config.mjs';
import {
  ONLINE_PAGES, cleanUrl, diffOnline, loadOnline, onlineDue, parseRetailers, reportMarkdown, robotsAllow, robotsRules,
} from '../lib/online.mjs';

const li = (href, name) => `<li><div>\n  <a href="${href}" target="_blank" class="external-link-popup" rel="noopener noreferrer">${name}\n    <img src="/x.svg" alt="External Website">\n  </a>\n</div>\n</li>`;
const page = (items) => `<html><main><div class="views-field views-field-field-snap-online-retailers"><p class="views-label">Retailers in your State Accepting SNAP Payments Online: </p><div class="field-content"><ul>${items.join('')}</ul></div></div></main></html>`;

test('parser: names and links from the USDA markup, tracking removed, one per name, sorted', () => {
  const html = page([li('https://www.walmart.com/', 'Walmart'), li('https://www.doordash.com/business/cvs-1/?srsltid=abc&x=1', 'CVS Banners'),
    li('https://www.amazon.com/', 'Amazon'), li('https://www.amazon.com/', 'amazon'), li('https://orderonline.rouses.com/', 'Rouse&#039;s Markets'), '<li>Local Farm</li>']);
  assert.deepEqual(parseRetailers(html), [
    { n: 'Amazon', u: 'https://www.amazon.com/' }, { n: 'CVS Banners', u: 'https://www.doordash.com/business/cvs-1/?x=1' },
    { n: 'Local Farm', u: '' }, { n: "Rouse's Markets", u: 'https://orderonline.rouses.com/' }, { n: 'Walmart', u: 'https://www.walmart.com/' },
  ]);
  assert.equal(parseRetailers('<html><main>New layout</main></html>'), null, 'layout change: null, keep last list');
  assert.equal(cleanUrl('javascript:alert(1)'), '');
  assert.equal(cleanUrl('https://x.com/?utm_source=a&utm_medium=b'), 'https://x.com/');
});

test('robots.txt: only User-agent * rules, prefixes and wildcards', () => {
  const rules = robotsRules('# hi\nUser-agent: Googlebot\nDisallow: /snap/\n\nUser-agent: *\nDisallow: /admin/\nDisallow: /search?\nDisallow: /*/media/oembed\n');
  assert.deepEqual(rules, ['/admin/', '/search?', '/*/media/oembed']);
  assert.ok(robotsAllow(rules, '/snap/snap-online-retailers/Texas'));
  assert.ok(!robotsAllow(rules, '/admin/x'));
  assert.ok(!robotsAllow(rules, '/search?q=1'));
  assert.ok(!robotsAllow(rules, '/es/media/oembed'));
  assert.ok(!robotsAllow(robotsRules('User-agent: *\nDisallow: /snap/snap-online'), '/snap/snap-online-retailers/Texas'));
});

test('52 USDA pages: 50 states, DC and New York City', () => {
  assert.equal(ONLINE_PAGES.length, 52);
  assert.ok(ONLINE_PAGES.some((p) => p.key === 'DC') && ONLINE_PAGES.some((p) => p.key === 'NYC'));
  assert.ok(!ONLINE_PAGES.some((p) => p.key === 'GU' || p.key === 'VI'));
});

test('diff: added and removed by name per state', () => {
  const prev = { states: { TX: { stores: [{ n: 'Walmart' }, { n: 'Fresh Thyme' }] }, GA: { stores: [{ n: 'Aldi' }] } } };
  const next = { states: { TX: { stores: [{ n: 'walmart' }, { n: 'Aldi' }] }, GA: { stores: [{ n: 'Aldi' }] } } };
  const d = diffOnline(prev, next);
  assert.deepEqual(d.changed, [{ key: 'TX', name: 'Texas', added: ['Aldi'], removed: ['Fresh Thyme'] }]);
  assert.equal(d.same, 1);
  assert.match(reportMarkdown({ ...d, first: false, errors: [], read: 52, pages: 52, total: 3 }), /\*\*Texas\*\*: added Aldi; removed Fresh Thyme/);
});

test('refresh: polite order, a failed page keeps last month, report written, not due again for 28 days', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'online-'));
  const state = path.join(dir, 'state');
  fs.mkdirSync(state);
  fs.writeFileSync(path.join(state, 'online.json'), JSON.stringify({ ran: '2026-11-01', checked: '2026-11-01', states: { TX: { stores: [{ n: 'Old', u: '' }], checked: '2026-11-01' } } }));
  const seen = [];
  const fake = async (url, opt) => {
    seen.push([url, opt.headers['User-Agent']]);
    if (url.endsWith('/robots.txt')) return { status: 200, text: async () => 'User-agent: *\nDisallow: /admin/\n' };
    if (url.endsWith('/Texas')) return { status: 403, text: async () => 'denied' };
    return { status: 200, text: async () => page([li('https://www.walmart.com/', 'Walmart')]) };
  };
  assert.ok(onlineDue(state, '2026-12-24'));
  const d = await loadOnline(state, dir, '2026-12-24', { fetchImpl: fake, gap: 0 });
  assert.equal(seen[0][0], 'https://www.fna.usda.gov/robots.txt', 'robots.txt first');
  assert.equal(seen.length, 53);
  assert.ok(seen.every(([, ua]) => ua === 'EBTNearby.com monthly check'));
  assert.deepEqual(d.states.TX.stores, [{ n: 'Old', u: '' }], 'Texas failed: last list kept');
  assert.equal(d.states.GA.stores[0].n, 'Walmart');
  const r = JSON.parse(fs.readFileSync(path.join(dir, 'online-report.json'), 'utf8'));
  assert.equal(r.read, 51);
  assert.deepEqual(r.errors.map((e) => [e.key, e.error]), [['TX', 'HTTP 403']]);
  assert.ok(!onlineDue(state, '2027-01-20') && onlineDue(state, '2027-01-21'));
  assert.equal(await loadOnline(state, dir, '2027-01-02', { fetchImpl: () => { throw new Error('no call when not due'); } }).then((x) => x.checked), '2026-12-24');
});

const has = fs.existsSync(path.join(DIST, 'shop-online', 'index.html'));
test('built: hub and state pages, linked from the state page and footer, store links nofollow', { skip: !has && 'no /shop-online/ in dist' }, () => {
  const hub = fs.readFileSync(path.join(DIST, 'shop-online', 'index.html'), 'utf8');
  assert.match(hub, /all 50 states and DC/);
  assert.match(hub, /Food and Nutrition Administration/);
  const tx = fs.readFileSync(path.join(DIST, 'shop-online', 'texas', 'index.html'), 'utf8');
  assert.match(tx, /take EBT online in Texas/);
  assert.match(tx, /Delivery, service and other fees can't be paid with SNAP/);
  for (const m of tx.matchAll(/<ul class="shop-list">([\s\S]*?)<\/ul>/g)) for (const a of m[1].matchAll(/<a [^>]*>/g)) assert.match(a[0], /rel="nofollow noopener noreferrer"/);
  assert.match(fs.readFileSync(path.join(DIST, 'texas', 'index.html'), 'utf8'), /href="\/shop-online\/texas\/"/);
  assert.match(fs.readFileSync(path.join(DIST, 'about', 'index.html'), 'utf8'), /href="\/shop-online\/"/);
  assert.ok(!/fns\.usda\.gov/.test(hub + tx));
});
