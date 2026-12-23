// Share cards (lib/og.mjs, lib/png.mjs) and the partner widget files. Unit tests always; the built-site checks
// only when dist/ exists: every page's Open Graph tags, and each card file (1200x630 PNG, under 100 KB).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { DIST, ROOT, SITE } from '../lib/config.mjs';
import { OG_BASE, builtFile, filesInfo } from '../lib/files.mjs';
import { decodePNG, encodePNG, pngSize } from '../lib/png.mjs';
import { cardText, drawCard, mapPins, ogCard } from '../lib/og.mjs';

test('png: encode and decode give back the same pixels (gray, RGB, palette)', () => {
  const w = 7, h = 5, px = (n) => Buffer.from(Array.from({ length: w * h * n }, (_, i) => (i * 37) & 255));
  for (const n of [1, 3]) assert.deepEqual(decodePNG(encodePNG({ width: w, height: h, channels: n, data: px(n) })).data, px(n));
  const pal = [[0, 0, 0], [255, 0, 0], [0, 255, 0]], idx = Buffer.from(Array.from({ length: w * h }, (_, i) => i % 3));
  const d = decodePNG(encodePNG({ width: w, height: h, channels: 1, data: idx, palette: pal }));
  assert.deepEqual(d.data, idx); assert.deepEqual(d.palette, pal);
});

test('card text comes from the H1 (and the title for chains)', () => {
  assert.deepEqual(cardText({ path: '/georgia/fulton-county/', hero: { h1: '<span class="hl">581 stores</span> take EBT in Fulton County, GA' } }), { num: '581', text: 'stores take EBT in Fulton County, GA' });
  assert.deepEqual(cardText({ path: '/does-x-take-ebt/', main: '<h1>Does Dollar General take EBT?</h1>', title: "Does Dollar General take EBT? 21,206 locations in USDA's SNAP list" }), { num: '21,206', text: 'Dollar General locations take EBT' });
  assert.deepEqual(cardText({ path: '/chains/', main: "<h1>Which chains take EBT? 106 chains in USDA's SNAP list</h1>" }), { num: '106', text: "chains in USDA's SNAP list" });
  assert.equal(cardText({ path: '/', title: '' }, { total: 246590 }).num, '246,590');
  assert.equal(cardText({ path: '/about/', main: '<h1>About EBTNearby</h1>' }).num, undefined);
});

test('a card is a 1200x630 PNG under 100 KB, with and without a map, long names cut', () => {
  const pins = [{ label: 'Atlanta', n: 388, lat: 33.75, lon: -84.39 }, { label: 'Alpharetta', n: 54, lat: 34.07, lon: -84.29 }, { label: 'Union City', n: 25, lat: 33.58, lon: -84.54 }];
  for (const c of [{ num: '581', text: 'stores take EBT in Fulton County, GA', date: 'Dec 22, 2026', pins },
    { num: '246,590', text: 'stores take EBT nationwide', date: 'Dec 22, 2026', pins: [pins[0]] },
    { num: '1', text: `store takes EBT in ${'Very Long Place Name '.repeat(8)}`, date: 'Dec 22, 2026', pins: [] },
    { text: 'About EBTNearby', sub: 'A free, independent guide', date: 'Dec 22, 2026', pins: [] }]) {
    const png = drawCard(c);
    assert.deepEqual(pngSize(png), { width: 1200, height: 630 });
    assert.ok(png.length < 100 * 1024, `${png.length} bytes`);
    decodePNG(png); // valid
  }
});

test('map pins: biggest towns with a map point, at most 6; home farms (no point) left out', () => {
  const stores = [...Array(9)].map((_, i) => ({ ci: `Town ${i}`, st: 'GA', z: '30303', lat: 33 + i / 10, lon: -84, t: 'SM' }));
  stores.push({ ci: 'Farm Town', st: 'GA', lat: null, lon: null }, { ci: 'Town 0', st: 'GA', lat: 33, lon: -84 });
  const st = { url: '/georgia/', slug: 'georgia', stores, counties: [], cities: [] };
  const p = mapPins([st], []).get('/georgia/');
  assert.equal(p.length, 6);
  assert.equal(p[0].label, 'Town 0'); assert.equal(p[0].n, 2);
  assert.ok(!p.some((x) => x.label === 'Farm Town'));
  assert.ok(ogCard({ path: '/georgia/', hero: { h1: '11 stores take EBT in Georgia' } }, { pins: mapPins([st], []) }).url.startsWith(`${OG_BASE}og/georgia.png?v=`));
});

test('map pins on a chain-in-state page: that chain\'s towns in that state only; type names keep a program\'s capitals', async () => {
  const mk = (ci, st, i) => ({ ci, st, z: '68000', lat: 41 + i / 10, lon: -100, t: 'SS' });
  const chain = { url: '/does-dollar-general-take-ebt/', stores: [mk('Kearney', 'NE', 1), mk('Kearney', 'NE', 2), mk('Alliance', 'NE', 3), mk('Ames', 'IA', 4)],
    byState: { NE: { hasPage: true, url: '/nebraska/dollar-general/' }, IA: { hasPage: false, url: '' } } };
  const m = mapPins([], [chain]);
  assert.deepEqual(m.get('/nebraska/dollar-general/').map((x) => [x.label, x.n]), [['Kearney', 2], ['Alliance', 1]]);
  assert.equal(m.get('/does-dollar-general-take-ebt/').length, 2);
  assert.equal(cardText({ path: '/nebraska/dollar-general/', hero: { h1: '153 <span class="h1w">Dollar General stores take EBT in Nebraska</span>' } }).text, 'Dollar General stores take EBT in Nebraska');
  const { lower, typeNoun } = await import('../lib/html.mjs');
  const { TYPES } = await import('../lib/config.mjs');
  const rm = TYPES.find((t) => t.code === 'RM'), gr = TYPES.find((t) => t.code === 'GR');
  assert.equal(lower(rm.many), 'Restaurant Meals Program restaurants');
  assert.equal(typeNoun(rm, 1), 'Restaurant Meals Program restaurant');
  assert.equal(typeNoun(gr, 2), 'grocery stores');
  assert.equal(lower('Farmers markets and farms'), 'farmers markets and farms');
});

test('embed.js is small (under 3 KB gzipped) and never touches cookies or storage', () => {
  const js = fs.readFileSync(path.join(ROOT, 'assets/js/embed.js'));
  assert.ok(zlib.gzipSync(js, { level: 9 }).length < 3072, `${zlib.gzipSync(js, { level: 9 }).length} B gz`);
  assert.ok(!/document\.cookie|localStorage|sessionStorage|sendBeacon|fetch\(/.test(js), 'embed.js must not store or send anything');
  assert.ok(/e\.origin !== origin/.test(js) && /e\.source !== x\.f\.contentWindow/.test(js), 'messages checked by origin and frame');
});

const has = fs.existsSync(path.join(DIST, 'index.html'));
test('every page has share tags and its card exists (1200x630 PNG, under 100 KB)', { skip: !has && 'no dist/' }, () => {
  const html = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.html') && html.push(path.join(d, e.name)); })(DIST);
  const checked = new Set();
  const fi = filesInfo(), ogBase = fi.split ? fi.base : `${SITE.origin}/`; // where this build put the cards
  let n = 0;
  for (const f of html) {
    if (f === path.join(DIST, 'embed', 'index.html')) continue; // the partner box inside other sites
    const s = fs.readFileSync(f, 'utf8'), where = path.relative(DIST, f);
    const img = s.match(/<meta property="og:image" content="([^"]+)">/);
    assert.ok(img, `${where}: og:image`);
    for (const t of ['<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">', '<meta name="twitter:card" content="summary_large_image">', '<meta property="og:image:type" content="image/png">'])
      assert.ok(s.includes(t), `${where}: ${t}`);
    assert.match(s, /<meta property="og:image:alt" content="[^"]{20,}">/, `${where}: og:image:alt`);
    const u = new URL(img[1].replace(/&amp;/g, '&'));
    assert.equal(u.href.split('?')[0].startsWith(`${ogBase}og/`), true, `${where}: card on the data site (${ogBase})`);
    const cardPath = u.href.split('?')[0].slice(ogBase.length - 1);
    if (checked.has(cardPath)) continue;
    checked.add(cardPath);
    const png = builtFile(cardPath);
    assert.ok(fs.existsSync(png), `${where}: ${cardPath} missing`);
    const b = fs.readFileSync(png);
    assert.deepEqual(pngSize(b), { width: 1200, height: 630 }, cardPath);
    assert.ok(b.length < 100 * 1024, `${cardPath} ${b.length} bytes`);
    n++;
  }
  assert.ok(n > 0);
});

test('embed.js is built at the site root', { skip: !has && 'no dist/' }, () => {
  assert.ok(fs.existsSync(path.join(DIST, 'embed.js')));
  const html = fs.readFileSync(path.join(DIST, 'partners', 'index.html'), 'utf8');
  assert.ok(html.includes('&lt;script src=&quot;https://ebtnearby.com/embed.js&quot; data-zip=&quot;30303&quot; async&gt;'), 'copy-paste code');
  assert.ok(html.includes('<script src="/embed.js" data-zip="30303" data-limit="5" async></script>'), 'live preview');
});
