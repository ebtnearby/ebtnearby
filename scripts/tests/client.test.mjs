// Distance, "changed recently" badges, nearest alternatives and text size (owner-approved 2026-12-22). The pure
// helpers are exported by assets/js/near.js, which lib/recent.mjs imports, so these tests cover the browser and the
// build at once. Built-site checks run when dist/ exists. Browser checks: client.browser.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT, SITE } from '../lib/config.mjs';
import { builtFile } from '../lib/files.mjs';
import { altsHtml, changeOpts, countyExtras, newBadge, nearby as N, setRecent } from '../lib/recent.mjs';
import { layout, storeItem } from '../lib/html.mjs';
import { textSizeControl, textSizeHead } from '../lib/textsize.mjs';
import { checkPage } from '../lib/safety.mjs';

const DIST = path.join(ROOT, 'dist');
const store = (id, t, lat, lon, extra = {}) => ({ id, n: `Store ${id}`, a: `${id} Main St`, ci: 'Atlanta', st: 'GA', co: 'Fulton', z: '30303', z4: '', t, lat, lon, inc: '', g: '', p: 0, ...extra });
const farm = (id, lat = null, lon = null) => store(id, 'FM', lat, lon, { p: 1, a: '', z: '' });

test('distance format: one decimal under 10 miles, whole miles above, never 0.0', () => {
  assert.equal(N.fmtMiles(0.43), '0.4 mi');
  assert.equal(N.fmtMiles(0.01), '0.1 mi');
  assert.equal(N.fmtMiles(0), '0.1 mi');
  assert.equal(N.fmtMiles(9.94), '9.9 mi');
  assert.equal(N.fmtMiles(9.96), '10 mi');
  assert.equal(N.fmtMiles(12.4), '12 mi');
  assert.equal(N.fmtMiles(150.6), '151 mi');
  // About 69 miles per degree of latitude.
  assert.ok(Math.abs(N.miles({ lat: 33, lon: -84 }, { lat: 34, lon: -84 }) - 69.1) < 0.2);
});

test('sort by distance: nearest first, stable on ties, stores with no point (home farms) last in their order', () => {
  const me = { lat: 33.75, lon: -84.39 };
  const list = [store(1, 'SM', 33.80, -84.39), farm(2), store(3, 'CV', 33.751, -84.39), store(4, 'GR', 33.80, -84.39), store(5, 'CV', null, null), farm(6, 33.75, -84.39)];
  assert.deepEqual(N.byDistance(list, me).map((x) => x.x.id), [3, 1, 4, 2, 5, 6]);
  assert.equal(N.byDistance(list, me).at(-1).d, Infinity);
  // Items that are not stores, with a point getter (site.js sorts list items this way).
  const cards = [{ k: 'a', p: list[0] }, { k: 'b', p: list[2] }];
  assert.deepEqual(N.byDistance(cards, me, (c) => c.p).map((x) => x.x.k), ['b', 'a']);
  assert.equal(N.hasPoint(farm(7, 33, -84)), false, 'a home farm never counts as a point, even if one slipped in');
});

test('nearest alternatives: three, same type first, never the stopped store or a home farm', () => {
  const gone = store(100, 'SM', 33.75, -84.39);
  const stores = [
    store(100, 'SM', 33.75, -84.39), // the same record must never be its own alternative
    store(1, 'CV', 33.7501, -84.39), store(2, 'SM', 33.76, -84.39), store(3, 'SM', 33.90, -84.39),
    farm(4, 33.7502, -84.39), farm(5), store(6, 'GR', 33.751, -84.39), store(7, 'SM', null, null),
  ];
  const alts = N.alternatives(gone, stores);
  assert.deepEqual(alts.map((x) => x.s.id), [2, 3, 1], 'both supermarkets first, then the nearest of any type');
  assert.ok(alts.every((x) => x.s.id !== 100 && !x.s.p && x.d > 0));
  assert.deepEqual(Array.from(N.alternatives(gone, stores.filter((s) => s.t !== 'SM' || s.id === 100)), (x) => x.s.id), [1, 6], 'no supermarket left: any type, nearest first');
  assert.equal(N.alternatives(farm(9), stores).length, 0, 'a stopped home farm has no point: no alternatives');
  assert.equal(N.alternatives(gone, [store(100, 'SM', 33.75, -84.39)]).length, 0);
  assert.equal(N.alternatives(gone, stores, 1).length, 1);
});

test('badge and stop texts carry the date of the change', () => {
  assert.equal(N.shortDay('2026-12-17'), 'Dec 17, 2026');
  assert.equal(N.newBadge('2026-12-17'), 'New: added Dec 17, 2026');
  assert.equal(N.stopped('2026-12-01'), 'Stopped taking SNAP on Dec 1, 2026');
  assert.ok(!/[\u2013\u2014]/.test(N.newBadge('2026-12-17') + N.stopped('2026-12-17') + N.NOTE));
  // site.js formats the near-me banner itself (near.js loads later): same output.
  const src = fs.readFileSync(path.join(ROOT, 'assets/js/site.js'), 'utf8');
  const fmtMi = new Function(`${src.match(/const fmtMi = [^\n]+/)[0]} return fmtMi;`)();
  for (let d = 0; d < 40; d += 0.013) assert.equal(fmtMi(d), N.fmtMiles(d));
});

test('build side: badges on new cards, county JSON nw and gone (no point for farms), alternatives on the stopped page', () => {
  const live = [store(1, 'SM', 33.75, -84.39), store(2, 'SM', 33.76, -84.39), store(3, 'CV', 33.751, -84.39), farm(4)];
  const gone = [{ ...store(50, 'SM', 33.7505, -84.39), seen: '2026-12-17' }, { ...farm(51), seen: '2026-12-18' }];
  setRecent({ added: [{ ...live[1], seen: '2026-12-17' }], removed: gone }, [{ code: 'GA', stores: live }]);
  assert.match(storeItem(live[1]), /<span class="badge-new">New: added Dec 17, 2026<\/span>/);
  assert.ok(!storeItem(live[0]).includes('badge-new'));
  assert.equal(newBadge(live[0]), '');
  const county = { json: '/data/ga/fulton-county.json', stores: live };
  const x = countyExtras(county, gone);
  assert.deepEqual(x.nw, { 2: '2026-12-17' });
  assert.deepEqual(x.gone, [[50, '2026-12-17', 'SM', 33.7505, -84.39], [51, '2026-12-18', 'FM', null, null]]);
  assert.deepEqual(countyExtras({ json: '/data/ga/dekalb-county.json', stores: [live[0]] }, gone), {}, 'nothing new or gone: no extra keys');
  const o = changeOpts('removed', gone[0]);
  assert.equal(o.seen, 'Stopped taking SNAP on Dec 17, 2026');
  assert.equal(o.gone, true);
  const ids = [...o.more.matchAll(/data-id="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(ids, [1, 2, 3]);
  assert.ok(o.more.includes('data-json="/data/ga/fulton-county.json"'));
  assert.equal(changeOpts('removed', gone[1]).more, '', 'a stopped home farm lists no alternatives');
  assert.deepEqual(changeOpts('added', live[1]), {});
  assert.match(storeItem(gone[0], { popup: false, ...o }), /^<li data-t="SM" class="gone">.*Stopped taking SNAP on Dec 17, 2026.*class="alts"/);
  assert.equal(altsHtml([]), '');
  setRecent({ added: [], removed: [] }, []);
});

test('text size: inline head script before the stylesheet, header control with pressed states, passes safety', () => {
  assert.match(textSizeHead, /^<script>[^<]*localStorage\.getItem\('ebtn-text'\)[^<]*<\/script>$/);
  assert.ok(textSizeHead.length < 260, `head script is ${textSizeHead.length} bytes`);
  const c = textSizeControl();
  assert.deepEqual([...c.matchAll(/data-text-size="(\w+)" aria-pressed="(\w+)"/g)].map((m) => m.slice(1)), [['n', 'true'], ['l', 'false'], ['xl', 'false']]);
  assert.match(c, /Text size/);
  const html = layout({ title: 'T', description: 'D', path: '/x/', main: '<h1>T</h1>' });
  assert.ok(html.indexOf(textSizeHead) > 0 && html.indexOf(textSizeHead) < html.indexOf('/assets/css/site.css'), 'applied before the stylesheet: no flash');
  assert.ok(html.slice(html.indexOf('<header'), html.indexOf('</header>')).includes('class="tsize"'));
  assert.doesNotThrow(() => checkPage('/x/', html));
});

test('site.js: distances and the location never go to analytics; sorted lists are near-me areas', () => {
  const js = fs.readFileSync(path.join(ROOT, 'assets/js/site.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'assets/js/near.js'), 'utf8');
  const ga = fs.readFileSync(path.join(ROOT, 'assets/js/ga.js'), 'utf8');
  const calls = [...js.matchAll(/track\('(distance_sort|text_size)', \{([^}]*)\}/g)].map((m) => [m[1], m[2].trim()]);
  assert.deepEqual(calls.sort(), [['distance_sort', 'on, where'], ['text_size', 'size: SIZES[v]']]);
  assert.match(js, /out\.dataset\.nearList = '1'/);
  assert.match(ga, /\[data-near-list\]/);
  assert.match(ga, /closest\('\[data-id\], \[data-saved\], \.chip'\)/);
});

test('built site: head script and control on every page type, JSON extras well formed, stopped pages list alternatives', { skip: !fs.existsSync(path.join(DIST, 'index.html')) }, () => {
  for (const p of ['index.html', 'georgia/index.html', 'georgia/fulton-county/index.html', 'about/index.html', 'my-stores/index.html', '404.html', 'chains/index.html']) {
    const h = fs.readFileSync(path.join(DIST, p), 'utf8');
    assert.ok(h.includes(textSizeHead), `${p}: head script`);
    assert.ok(h.indexOf(textSizeHead) < h.indexOf('site.css'), `${p}: before the stylesheet`);
    assert.ok(h.includes('class="tsize"'), `${p}: header control`);
    assert.ok(h.includes(SITE.disclaimer));
  }
  const dataDir = builtFile('/data/');
  for (const st of fs.readdirSync(dataDir).filter((d) => /^[a-z]{2}$/.test(d))) {
    for (const f of fs.readdirSync(path.join(dataDir, st))) {
      const d = JSON.parse(fs.readFileSync(path.join(dataDir, st, f), 'utf8'));
      const ids = new Set(d.r.map((r) => r[0]));
      for (const [id, day] of Object.entries(d.nw || {})) { assert.ok(ids.has(Number(id)), `${st}/${f}: new store ${id} not in the file`); assert.match(day, /^\d{4}-\d{2}-\d{2}$/); }
      for (const g of d.gone || []) {
        assert.equal(g.length, 5);
        assert.ok(!ids.has(g[0]), `${st}/${f}: gone store ${g[0]} still listed`);
        if (g[3] != null) assert.ok(Number.isFinite(g[3]) && Number.isFinite(g[4]));
      }
    }
  }
  const stopped = path.join(DIST, 'stopped-accepting-snap/index.html');
  const h = fs.readFileSync(stopped, 'utf8');
  for (const m of h.matchAll(/<li data-id="(\d+)" data-t="\w+" data-json="([^"]+)">/g)) {
    const d = JSON.parse(fs.readFileSync(builtFile(m[2]), 'utf8'));
    const row = d.r.find((r) => r[0] === Number(m[1]));
    assert.ok(row, `alternative ${m[1]} is not in ${m[2]}`);
    assert.notEqual(row[d.f.indexOf('p')], 1, 'a home farm is never an alternative');
  }
});
