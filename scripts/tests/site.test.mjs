// Checks a built dist/ (skipped when there is none). Run after `node scripts/build.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DIST, SITE } from '../lib/config.mjs';

const has = fs.existsSync(path.join(DIST, 'index.html'));
const files = [];
if (has) (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name)); })(DIST);
const html = files.filter((f) => f.endsWith('.html'));
const read = (f) => fs.readFileSync(f, 'utf8');
const rel = (f) => `/${path.relative(DIST, f).replace(/index\.html$/, '')}`;

test('under the Cloudflare Pages file limit', { skip: !has && 'no dist/' }, () => {
  assert.ok(files.length < 20000, `${files.length} files`);
  for (const f of files) assert.ok(fs.statSync(f).size < 25 * 1024 * 1024, `${f} over 25 MiB`);
});

test('every page: disclaimer twice, one H1, no agency images, no card forms', { skip: !has && 'no dist/' }, () => {
  for (const f of html) {
    const s = read(f);
    assert.ok(s.split(SITE.disclaimer).length - 1 >= 2, `${rel(f)} disclaimer`);
    assert.equal((s.match(/<h1[ >]/g) || []).length, 1, `${rel(f)} h1`);
    assert.ok(!/<img[^>]*(usda|fns)/i.test(s), `${rel(f)} agency image`);
    assert.ok(!/name="[^"]*(card|pin|balance)/i.test(s), `${rel(f)} card field`);
    assert.ok(!s.includes('{{PULLED}}'), `${rel(f)} placeholder left`);
  }
});

test('list pages: count in H1, store text in the HTML, breadcrumb and item list schema', { skip: !has && 'no dist/' }, () => {
  const lists = html.filter((f) => /\/[a-z-]+\/[a-z0-9-]+\/index\.html$/.test(f) && read(f).includes('class="stores"'));
  assert.ok(lists.length > 10);
  for (const f of lists) {
    const s = read(f);
    assert.match(s.replace(/<span class="hl">/g, ''), /<h1>[\d,]+ /, `${rel(f)} H1 count`);
    assert.match(s, /<span class="ad">[^<]+/, `${rel(f)} address text`);
    assert.match(s, /"@type":"BreadcrumbList"/, rel(f));
    assert.match(s, /"@type":"ItemList"/, rel(f));
    assert.match(s, /Call the store to confirm/, rel(f));
    assert.match(s, /pulled [A-Z][a-z]+ \d+, \d{4}/, rel(f));
    assert.match(s, /class="faq"/, rel(f));
  }
});

test('home farms never show a street address', { skip: !has && 'no dist/' }, () => {
  for (const f of files.filter((x) => x.endsWith('.json') && x.includes(`${path.sep}data${path.sep}`) && !x.includes('zip') && !x.endsWith('places.json') && !x.endsWith('counties.json'))) {
    const d = JSON.parse(read(f));
    const i = Object.fromEntries(d.f.map((k, j) => [k, j]));
    for (const r of d.r) if (r[i.p]) assert.ok(!r[i.a] && !r[i.z] && r[i.lat] == null, `${f} ${r[i.id]}`);
  }
});

test('sitemap lists only built pages, with dates', { skip: !has && 'no dist/' }, () => {
  const xml = read(path.join(DIST, 'sitemap.xml'));
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc><lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)];
  assert.ok(locs.length > 0);
  for (const [, loc] of locs) {
    const p = loc.slice(SITE.origin.length);
    assert.ok(fs.existsSync(path.join(DIST, p, 'index.html')), `${p} missing`);
  }
  assert.ok(fs.existsSync(path.join(DIST, '404.html')));
});

test('every internal link resolves', { skip: !has && 'no dist/' }, () => {
  const missing = new Set();
  for (const f of html) {
    for (const [, href] of read(f).matchAll(/href="(\/[^"#?]*)/g)) {
      const t = path.join(DIST, href);
      if (!(fs.existsSync(path.join(t, 'index.html')) || (fs.existsSync(t) && fs.statSync(t).isFile()))) missing.add(href);
    }
  }
  assert.deepEqual([...missing].slice(0, 10), []);
});

test('index policy: noindex pages are utility views, out of the sitemap, with no canonical; the rest are in it', { skip: !has && 'no dist/' }, () => {
  const xml = read(path.join(DIST, 'sitemap.xml'));
  const inMap = new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].slice(SITE.origin.length)));
  const utility = new Set(['/404.html', '/my-stores/', '/embed/', '/new-snap-retailers/', '/stopped-accepting-snap/']);
  const bad = [];
  for (const f of html) {
    const s = read(f), p = rel(f).replace(/^\/404\.html$/, '/404.html');
    const noindex = /<meta name="robots" content="noindex/.test(s);
    const canon = [...s.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1]);
    if (noindex) {
      if (!utility.has(p)) bad.push(`${p}: noindex on a content page`);
      if (inMap.has(p)) bad.push(`${p}: noindex but in the sitemap`);
      if (canon.length) bad.push(`${p}: noindex and a canonical`);
    } else {
      if (!inMap.has(p)) bad.push(`${p}: indexable but not in the sitemap`);
      if (canon.length !== 1 || canon[0] !== SITE.origin + p) bad.push(`${p}: canonical ${canon.join(' ') || 'missing'}`);
    }
  }
  assert.deepEqual(bad.slice(0, 10), []);
});

test('links to a section of another page (#place) find that section', { skip: !has && 'no dist/' }, () => {
  const ids = new Map();
  const idsOf = (p) => {
    if (!ids.has(p)) {
      const f = path.join(DIST, p, 'index.html');
      ids.set(p, fs.existsSync(f) ? new Set([...read(f).matchAll(/ id="([^"]+)"/g)].map((m) => m[1])) : new Set());
    }
    return ids.get(p);
  };
  const missing = new Set();
  for (const f of html) {
    for (const [, p, frag] of read(f).matchAll(/href="(\/[^"#?]*)#([^"]+)"/g)) if (!idsOf(p).has(frag)) missing.add(`${p}#${frag}`);
  }
  assert.deepEqual([...missing].slice(0, 10), []);
});
