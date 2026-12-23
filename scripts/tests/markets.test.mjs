// Farmers market directory details (scripts/lib/markets.mjs): wording, staleness, home farms, loader, built site.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { attachMarkets, foodsText, hoursText, listedText, loadMarkets, marketInfo, validMarkets } from '../lib/markets.mjs';
import { marketBlock, storeItem } from '../lib/html.mjs';

const E = { listing: '300002', updated: '2025-08-14', ebt: 'booth',
  seasons: [{ when: 'June to October', days: ['Saturday 9 AM to 1 PM', 'Wednesday 3 PM to 6:30 PM'] }],
  foods: ['fruit', 'vegetables', 'eggs'] };

test('hours and foods read plainly, with no dashes', () => {
  assert.equal(hoursText(E.seasons), 'June to October: Saturday 9 AM to 1 PM, Wednesday 3 PM to 6:30 PM');
  assert.equal(hoursText([{ when: null, days: ['Thursday 2 PM to 7 PM'] }, { when: 'Year round', days: [] }]), 'Thursday 2 PM to 7 PM; Year round');
  assert.equal(foodsText(['fruit']), 'fruit');
  assert.equal(foodsText(['fruit', 'eggs', 'honey']), 'fruit, eggs and honey');
  assert.equal(foodsText(['a', 'b', 'c', 'd', 'e', 'f', 'g']), 'a, b, c, d, e, f and more');
  assert.doesNotMatch(hoursText([{ when: 'May \u2013 June', days: [] }]), /[\u2013\u2014]/);
});

test('marketInfo: date, staleness after 2 years, nothing without hours or foods', () => {
  const fm = marketInfo(E, '2026-12-22');
  assert.deepEqual(fm, { d: 'Aug 2025', l: '300002', h: 'June to October: Saturday 9 AM to 1 PM, Wednesday 3 PM to 6:30 PM',
    f: 'fruit, vegetables and eggs', e: 'Pay with your EBT card at the market booth, per the listing' });
  assert.equal(marketInfo({ ...E, updated: '2021-01-18' }, '2026-12-22').o, 1);
  assert.equal(marketInfo({ ...E, updated: '2025-02-22', seasons: [{ when: 'Jun 1 to Oct 31, 2025', days: [], until: '2025-10-31' }] }, '2026-12-22').o, undefined, 'the season shows its own year');
  assert.equal(marketInfo({ ...E, updated: '2024-12-21' }, '2026-12-22').o, 1);
  assert.equal(marketInfo({ ...E, updated: '2024-12-24' }, '2026-12-22').o, undefined);
  assert.equal(marketInfo({ listing: '1', updated: '2025-01-01', ebt: 'booth' }, '2026-12-22'), null);
  assert.equal(marketInfo({ ...E, updated: null }, '2026-12-22'), null);
  assert.equal(listedText(fm), 'Listing last updated Aug 2025 (USDA farmers market directory, filled in by the market).');
});

test('attach: farmers markets only, never a home farm', () => {
  const stores = [{ id: 1, t: 'FM' }, { id: 2, t: 'FM', p: 1 }, { id: 3, t: 'SM' }];
  const n = attachMarkets([{ stores }], { markets: { 1: E, 2: E, 3: E } }, '2026-12-22');
  assert.equal(n, 1);
  assert.ok(stores[0].fm && !stores[1].fm && !stores[2].fm);
  assert.equal(attachMarkets([{ stores }], null, '2026-12-22'), 0);
});

test('card shows market days, foods, the listing date and the out of date note', () => {
  const s = { id: 9, n: 'Salem Farmers Market', a: '32 Derby Sq', ci: 'Salem', z: '01970', st: 'MA', t: 'FM', lat: 42.5, lon: -70.9,
    fm: marketInfo({ ...E, updated: '2021-06-01' }, '2026-12-22') };
  const html = storeItem(s);
  assert.match(html, /<b>Market days:<\/b> June to October: Saturday 9 AM to 1 PM/);
  assert.match(html, /<b>Sells:<\/b> fruit, vegetables and eggs/);
  assert.match(html, /Listing last updated Jun 2021 \(USDA farmers market directory, filled in by the market\)\./);
  assert.match(html, /May be out of date/);
  assert.equal(marketBlock(null), '');
  assert.doesNotMatch(storeItem({ ...s, fm: null }), /fmx/);
});

test('loader: missing file and offline mean no lines, never a throw', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ebtn-markets-'));
  assert.equal(await loadMarkets(dir, '2026-12-22', { offline: true }), null);
  assert.equal(validMarkets({ generated: '2026-12-22', markets: {} }), false);
  const good = { generated: '2026-12-01', markets: Object.fromEntries(Array.from({ length: 120 }, (_, i) => [i + 1, E])), fetchedAt: '2026-12-20' };
  fs.writeFileSync(path.join(dir, 'markets.json'), JSON.stringify(good));
  assert.equal(Object.keys((await loadMarkets(dir, '2026-12-22', { offline: true })).markets).length, 120);
  fs.writeFileSync(path.join(dir, 'markets.json'), '{broken');
  assert.equal(await loadMarkets(dir, '2026-12-22', { offline: true }), null);
});

// Built site (skipped without dist/): county JSON `fm` agrees with the cards, and only farmers markets carry it.
const DIST = path.join(path.dirname(new URL(import.meta.url).pathname), '../../dist');
test('built site: county JSON fm only on farmers markets, cards match', { skip: !fs.existsSync(path.join(DIST, 'data')) }, () => {
  let withFm = 0, cards = 0;
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(path.join(DIST, 'data'))) {
    if (!f.endsWith('.json') || /data\/(zip|places|counties)/.test(f)) continue;
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!j.fm) continue;
    const ti = j.f.indexOf('t'), pi = j.f.indexOf('p');
    const byId = new Map(j.r.map((r) => [r[0], r]));
    for (const [id, fm] of Object.entries(j.fm)) {
      const r = byId.get(Number(id));
      assert.ok(r, `${f}: fm for a store not in the file`);
      assert.equal(r[ti], 'FM');
      assert.ok(!r[pi], 'never on a home farm');
      assert.match(fm.d, /^[A-Z][a-z]{2} \d{4}$/);
      assert.ok(fm.h || fm.f);
      assert.doesNotMatch(JSON.stringify(fm), /[\u2013\u2014]/);
      withFm++;
      // the county page's card for this store (when the page lists it) carries the same details
      const page = path.join(DIST, j.url, 'index.html');
      if (!fs.existsSync(page)) continue;
      const html = fs.readFileSync(page, 'utf8');
      const at = html.indexOf(`<li data-id="${id}"`);
      if (at < 0) continue;
      const li = html.slice(at, html.indexOf('</li>', at));
      assert.match(li, /class="fmx"/, `${j.url}: card ${id} has no market details`);
      assert.ok(li.includes(`Listing last updated ${fm.d}`));
      cards++;
    }
  }
  if (withFm) assert.ok(cards > 50, `only ${cards} cards checked`);
});
