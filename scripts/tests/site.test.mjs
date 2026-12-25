// Checks a built dist/ (skipped when there is none). Run after `node scripts/build.mjs`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DIST, SITE } from '../lib/config.mjs';
import { FILES_DIR, builtFile, filesInfo } from '../lib/files.mjs';

const has = fs.existsSync(path.join(DIST, 'index.html'));
const files = [];
const walk = (d, out) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name), out) : out.push(path.join(d, e.name)); return out; };
if (has) walk(DIST, files);
// The data site's files (lib/files.mjs): this build's data set, or dist/data/ when DATA_BASE=/.
const info = has ? filesInfo() : { split: false };
const dataFiles = has ? (info.split ? walk(path.join(FILES_DIR, info.ver), []) : files) : [];
const html = files.filter((f) => f.endsWith('.html'));
const read = (f) => fs.readFileSync(f, 'utf8');
const rel = (f) => `/${path.relative(DIST, f).replace(/index\.html$/, '')}`;

test('under the Cloudflare Pages file limit', { skip: !has && 'no dist/' }, () => {
  const counted = files.filter((f) => !f.startsWith(path.join(DIST, 'og') + path.sep)); // share cards are counted apart (build.mjs)
  assert.ok(counted.length < 20000, `${counted.length} files`);
  for (const f of files) assert.ok(fs.statSync(f).size < 25 * 1024 * 1024, `${f} over 25 MiB`);
});

test('every page: disclaimer twice, one H1, no agency images, no card forms', { skip: !has && 'no dist/' }, () => {
  for (const f of html) {
    const s = read(f);
    assert.ok(s.split(SITE.disclaimer).length - 1 >= 2, `${rel(f)} disclaimer`);
    assert.equal((s.match(/<h1[ >]/g) || []).length, 1, `${rel(f)} h1`);
    assert.ok(!/<img[^>]*(usda|fns)/i.test(s), `${rel(f)} agency image`);
    assert.ok(!/<(input|select|textarea|form)\b[^>]*name="[^"]*(card|pin|balance)/i.test(s), `${rel(f)} card field`); // not <meta name="twitter:card">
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
  for (const f of dataFiles.filter((x) => x.endsWith('.json') && x.includes(`${path.sep}data${path.sep}`) && !x.includes('zip') && !x.endsWith('places.json') && !x.endsWith('counties.json') && !x.endsWith('chains-by-state.json'))) {
    const d = JSON.parse(read(f));
    const i = Object.fromEntries(d.f.map((k, j) => [k, j]));
    for (const r of d.r) if (r[i.p]) assert.ok(!r[i.a] && !r[i.z] && r[i.lat] == null && r[i.lon] == null, `${f} ${r[i.id]}`);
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

// Maps (assets/js/map.js): nothing map-related in the page HTML, attribution kept, home farms never a point
// (the county JSON test above covers the coordinates the maps read).
test('maps: loaded only on tap, attribution present, map buttons point at real data', { skip: !has && 'no dist/' }, () => {
  const MAP_ASSET = /vendor\/leaflet|leaflet\.(js|css)|tile\.openstreetmap|\/assets\/js\/map\.js|\/assets\/css\/map\.css/;
  let boxes = 0;
  for (const f of html) {
    const s = read(f);
    assert.ok(!MAP_ASSET.test(s), `${rel(f)} references map code or tiles`);
    for (const m of s.matchAll(/<div class="smap" data-map="([^"]*)"[^>]*>/g)) {
      boxes++;
      assert.ok(/\bhidden\b/.test(m[0]), `${rel(f)} map button not hidden without JavaScript`);
      for (const j of m[1].split(' ')) assert.ok(fs.existsSync(builtFile(j, info)), `${rel(f)} map data ${j} missing`);
    }
  }
  assert.ok(boxes > 1000, `map buttons on county, city and ZIP pages (${boxes})`);
  const js = read(path.join(DIST, 'assets/js/map.js'));
  assert.ok(js.includes('https://www.openstreetmap.org/copyright') && js.includes('OpenStreetMap</a> contributors'), 'attribution text');
  assert.ok(!js.includes('__MAP_CONFIG__'), 'tile config stamped in');
  assert.ok(!/attributionControl:\s*false/.test(js), 'attribution control never turned off');
  assert.ok(/!p\.s\.p && p\.s\.lat != null/.test(js), 'map skips home farms');
  for (const f of ['assets/vendor/leaflet/leaflet.js', 'assets/vendor/leaflet/leaflet.css', 'assets/vendor/leaflet/LICENSE', 'assets/css/map.css']) assert.ok(fs.existsSync(path.join(DIST, f)), f);
  assert.ok(read(path.join(DIST, 'assets/vendor/leaflet/leaflet.js')).startsWith('/* @preserve\n * Leaflet 1.9.4'), 'Leaflet licence header kept');
  assert.ok(!/openstreetmap/.test(read(path.join(DIST, 'sw.js')).replace(/^\/\/.*$/gm, '')), 'service worker never handles tiles');
});

// Sticky search bar (computers and tablets, 2026-12-22): every page with the search form also has the empty bar
// shell that site.js moves that same form into. Exactly one form#search and one input on each, and the shell
// carries no form or field of its own (safety.mjs still passes unchanged).
test('sticky search bar shell on every page that has the search', { skip: !has && 'no dist/' }, async () => {
  const { checkPage } = await import('../lib/safety.mjs');
  const kinds = { home: 0, state: 0, county: 0, city: 0, chain: 0, other: 0 };
  for (const f of html) {
    const s = read(f), r = rel(f);
    if (r.startsWith('/embed/')) continue; // self-contained partner box, no site.js
    assert.equal((s.match(/<form\b[^>]*id="search"/g) || []).length, 1, `${r} one search form`);
    assert.equal((s.match(/<input\b/g) || []).length, 1, `${r} one input`);
    const shell = s.match(/<div id="sbar" class="sbar" hidden><div class="wrap sbar-in"><\/div><\/div>/);
    assert.ok(shell, `${r} sticky bar shell`);
    assert.ok(s.indexOf(shell[0]) > s.indexOf('</footer>'), `${r} bar after the footer`);
    checkPage(r, s, { ga4: (s.match(/data-tid="(G-[A-Z0-9]+)"/) || [])[1] || '' }); // the GA4 id this dist was built with
    const k = r === '/' ? 'home' : /^\/does-/.test(r) ? 'chain' : /-county\/$/.test(r) ? 'county' : /^\/[a-z-]+\/$/.test(r) ? 'state' : /^\/[a-z-]+\/[a-z0-9-]+\/$/.test(r) ? 'city' : 'other';
    kinds[k]++;
  }
  for (const [k, n] of Object.entries(kinds)) assert.ok(n > 0, `no ${k} page checked`);
});

test('sister-site side tab: on every page but the embed, hidden until JS, link with the UTM', { skip: !has && 'no dist/' }, async () => {
  const { PROMO_SITES, PROMO_UTM, promoUrl } = await import('../lib/promo.mjs');
  assert.ok(PROMO_SITES.length > 0);
  for (const s of PROMO_SITES) assert.doesNotMatch(`${s.name} ${s.text} ${s.cta}`, /[\u2013\u2014]/, `${s.id} dash`);
  let n = 0;
  for (const f of html) {
    const s = read(f), r = rel(f);
    if (r.startsWith('/embed/')) { assert.ok(!s.includes('id="promo"'), '/embed/ must not carry the side tab'); continue; }
    assert.equal((s.match(/<div id="promo" class="promo" hidden>/g) || []).length, 1, `${r} side tab`);
    assert.match(s, /<button type="button" class="promo-tab" aria-expanded="false" aria-controls="promo-panel">/, `${r} tab button`);
    const tpl = s.match(/<template id="promo-tpl">([\s\S]*?)<\/template>/);
    assert.ok(tpl, `${r} drawer template`);
    for (const site of PROMO_SITES) {
      const href = promoUrl(site).replace(/&/g, '&amp;');
      assert.ok(tpl[1].includes(`href="${href}" target="_blank" rel="noopener" data-site="${site.id}"`), `${r} ${site.id} link`);
      assert.ok(href.includes(PROMO_UTM.replace(/&/g, '&amp;')), `${r} UTM`);
    }
    assert.ok(s.indexOf('id="promo"') > s.indexOf('</footer>'), `${r} tab after the footer`);
    n++;
  }
  assert.ok(n > 100, `only ${n} pages checked`);
});

// Home state tile map (owner 2026-12-22): every tile carries its numbers and points at its own tooltip text; ranks
// agree with the counts (competition ranking, one #1); the rank line shows only for the top 5; the wave column is set.
test('home tile map: every tile has its numbers and a tooltip target, ranks are consistent', { skip: !has && 'no dist/' }, () => {
  const s = read(path.join(DIST, 'index.html'));
  const data = JSON.parse(s.match(/<script type="application\/json" id="kind-data">(.*?)<\/script>/s)[1]);
  const tiles = [...s.matchAll(/<a class="tl" data-st="([A-Z]{2})" data-n="(\d+)" data-r="(\d+)" href="[^"]+" title="[^"]+" aria-describedby="tip-\1" style="grid-area:\d+\/(\d+);--c:(\d+)">\1<\/a>/g)];
  assert.equal(tiles.length, (s.match(/class="tl"/g) || []).length, 'every tile has data-n, data-r, aria-describedby and --c');
  assert.ok(tiles.length >= 50, `${tiles.length} tiles`);
  const box = s.match(/<div class="tl-tips" hidden>(.*?)<\/div>/s);
  assert.ok(box, 'hidden tooltip texts');
  const counts = tiles.map((t) => Number(t[2]));
  for (const [, st, n, r, col, c] of tiles) {
    assert.equal(Number(c), Number(col) - 1, `${st} wave column`);
    assert.equal(Number(n), data[st][''], `${st} count matches kind-data`);
    assert.equal(Number(r), 1 + counts.filter((x) => x > Number(n)).length, `${st} rank`);
    const tip = box[1].match(new RegExp(`<span id="tip-${st}">(.*?)</span>(?=<span id="tip-|$)`, 's'));
    assert.ok(tip, `${st} tooltip text`);
    const text = tip[1].replace(/<[^>]+>/g, '');
    assert.ok(text.startsWith(`${data[st].n}: ${Number(n).toLocaleString('en-US')} store`), `${st}: ${text}`);
    assert.equal(text.includes(`#${r} in the US for stores.`), Number(r) <= 5, `${st} rank line only in the top 5`);
    for (const [, x] of text.matchAll(/#(\d+) for /g)) assert.ok(Number(x) <= 5, `${st} standout rank ${x} over 5`);
    assert.ok(!/—|–/.test(text), `${st} dash`);
  }
  assert.equal(tiles.filter((t) => t[3] === '1').length, 1, 'one #1 for stores');
  assert.equal((box[1].match(/ class="t[rx] one"/g) || []).length >= 1, true, '#1 highlighted');
});

test('data site: pages read their own data set, nothing of it left in dist/', { skip: !has && 'no dist/' }, () => {
  const want = info.split ? `${info.base}${info.ver}/` : '/';
  for (const f of html) assert.ok(read(f).includes(`<html lang="en" data-files="${want}">`), `${rel(f)} data-files`);
  if (!info.split) return;
  assert.match(info.tag, /^files-\d{8}-[0-9a-f]{8}$/);
  assert.match(info.ver, /^d[0-9a-f]{10}$/);
  for (const d of ['data', 'nf', 'og']) assert.ok(!fs.existsSync(path.join(DIST, d)), `dist/${d} must be on the data site`);
  for (const d of ['data/places.json', 'data/counties.json', 'nf/ga.json']) assert.ok(fs.existsSync(path.join(FILES_DIR, info.ver, d)), d);
  assert.ok(fs.existsSync(path.join(FILES_DIR, 'og', 'home.png')));
  // Every county file a page points at (lists, maps, chain-near panels) is in this set.
  const refs = new Set();
  for (const f of html) for (const m of read(f).matchAll(/data-json="(\/data\/[^"]+)"/g)) refs.add(m[1]);
  assert.ok(refs.size > 100);
  for (const j of refs) assert.ok(fs.existsSync(builtFile(j, info)), `${j} missing from the set`);
  const sw = read(path.join(DIST, 'sw.js'));
  assert.ok(sw.includes(`const DATA_ORIGIN = '${new URL(info.base).origin}'`), 'sw.js caches data from the data site');
  // Scripts that fetch data map site paths through data-files; none fetches /data/ or /nf/ as a bare path.
  for (const f of ['assets/js/site.js', 'assets/js/chainnear.js', 'assets/js/notfound.js']) {
    const s = read(path.join(DIST, f));
    assert.ok(s.includes('dataset.files'), `${f} reads data-files`);
    assert.ok(!/fetch\(\s*['`]\/(data|nf)\//.test(s), `${f} fetches a bare data path`);
  }
  assert.ok(read(path.join(DIST, 'embed/index.html')).includes("dataset.files"), 'embed box reads data-files');
});

test('food access: county and state sections name their source, link the explainer; /food-deserts/ lists the states', { skip: !has && 'no dist/' }, () => {
  const sections = html.map((f) => [f, read(f).match(/<section class="access" id="food-access">([\s\S]*?)<\/section>/)]).filter(([, m]) => m);
  const desert = path.join(DIST, 'food-deserts', 'index.html');
  if (!sections.length) return assert.equal(fs.existsSync(desert), false, 'no explainer without the food access data');
  for (const [f, m] of sections) {
    const items = [...m[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => x[1]);
    assert.ok(items.length, `${rel(f)}: empty food access section`);
    for (const li of items) assert.match(li, /Source: USDA Food Access Research Atlas[^.]*, 20\d\d\.$/, `${rel(f)}: line without source and year`);
    assert.ok(m[1].includes('href="/food-deserts/"'), `${rel(f)}: no link to the explainer`);
    assert.doesNotMatch(m[1], /is a food desert/, `${rel(f)}: labels a place a food desert`);
  }
  const d = read(desert);
  const states = [...d.matchAll(/<th scope="row"><a href="(\/[a-z-]+\/)#food-access">/g)].map((x) => x[1]);
  assert.ok(states.length >= 51, `explainer table has ${states.length} states`);
  for (const u of states) assert.ok(read(path.join(DIST, u, 'index.html')).includes('id="food-access"'), `${u} has no #food-access`);
});
