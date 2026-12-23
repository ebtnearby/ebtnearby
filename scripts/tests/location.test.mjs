// The saved location (owner 2026-12-23: "their location can be saved so we dont keep asking ... sticky footer with an
// x to remove the location"). readLoc() from assets/js/site.js (between the "loc-store" markers, run in node:vm);
// every script reads one key through window.ebtnLoc / api.loc; the location and the place name never reach
// analytics. Browser checks: location.browser.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { ROOT } from '../lib/config.mjs';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SITE_JS = read('assets/js/site.js');
const part = SITE_JS.slice(SITE_JS.indexOf('// loc-store start'), SITE_JS.indexOf('// loc-store end'));
const box = {};
vm.runInNewContext(`${part}; this.readLoc = readLoc; this.LOC_DAYS = LOC_DAYS; this.LOC_KEY = LOC_KEY;`, box);
const { readLoc } = box;
const DAY = 864e5, NOW = Date.UTC(2026, 11, 23, 12);

test('readLoc: key, 30 days, rounding, the old this-visit value', () => {
  assert.equal(box.LOC_KEY, 'ebtn-loc');
  assert.equal(box.LOC_DAYS, 30);
  assert.deepEqual({ ...readLoc(JSON.stringify({ lat: 33.749, lon: -84.388, at: NOW - DAY, place: 'Fulton County, GA' }), NOW) },
    { lat: 33.749, lon: -84.388, at: NOW - DAY, place: 'Fulton County, GA' });
  assert.ok(readLoc(JSON.stringify({ lat: 1, lon: 2, at: NOW - 29.9 * DAY }), NOW), '29.9 days: kept');
  assert.equal(readLoc(JSON.stringify({ lat: 1, lon: 2, at: NOW - 30.1 * DAY }), NOW), null, '30.1 days: expired');
  assert.equal(readLoc(JSON.stringify({ lat: 1, lon: 2, at: NOW + 3 * DAY }), NOW), null, 'from the future: dropped');
  const old = readLoc(JSON.stringify({ lat: 33.749, lon: -84.388 }), NOW);
  assert.equal(old.at, NOW, 'the old sessionStorage value counts from now');
  assert.deepEqual({ ...readLoc(JSON.stringify({ lat: 33.74912, lon: -84.38871, at: NOW }), NOW) }, { lat: 33.749, lon: -84.389, at: NOW }, 'rounded to 3 decimals');
  for (const bad of [null, '', 'x', '{}', '[]', '{"lat":null,"lon":1}', '{"lat":"a","lon":1}', '{"lat":1}']) assert.equal(readLoc(bad, NOW), null, String(bad));
  assert.equal(readLoc(JSON.stringify({ lat: 1, lon: 2, at: NOW, place: 'x'.repeat(200) }), NOW).place.length, 80);
});

test('one store for every script: no script keeps the location in sessionStorage or its own key', () => {
  const near = read('assets/js/near.js'), map = read('assets/js/map.js'), chain = read('assets/js/chainnear.js');
  for (const [f, js] of [['site.js', SITE_JS], ['near.js', near], ['map.js', map], ['chainnear.js', chain]]) {
    assert.ok(!/sessionStorage\.setItem\((LOC|key|api\.locKey|'ebtn-loc')/.test(js), `${f}: no sessionStorage location`);
    assert.ok(!/locKey/.test(js), `${f}: no locKey`);
    assert.ok(!/Math\.round\(pos\.coords/.test(js), `${f}: rounding only in ebtnLoc.set`);
  }
  assert.match(near, /const loc = \(\) => api\.loc\(\)/);
  assert.match(map, /api\.loc\(\)/);
  assert.match(map, /api\.setLoc\(pos\.coords\.latitude, pos\.coords\.longitude\)/);
  assert.match(chain, /window\.ebtnLoc/);
  assert.match(chain, /L\.set\(pos\.coords\.latitude, pos\.coords\.longitude\)/);
  for (const js of [near, map, chain]) assert.match(js, /ebtn:loc/, 'listens for the location removed');
});

test('Near me from anywhere: the map reads the counties around the visitor; an explicit tap checks a saved point', () => {
  const map = read('assets/js/map.js');
  assert.match(map, /await api\.nearby\(me\)/, 'the map loads the county files nearest the visitor, not only its own');
  assert.match(map, /api\.refreshLoc\(have, again\)/, 'the map checks a saved point after drawing it');
  assert.match(SITE_JS, /nearby: \(me\) => nearbyStores\(me\), refreshLoc: \(have, force\) => refreshLoc\(have, force\)/);
  assert.match(SITE_JS, /if \(via !== 'chip'\) \{\s*refreshLoc\(have, again, true\)/, 'Near me checks a saved point; the chip opens it as it is');
  assert.match(SITE_JS, /state === 'granted'/, 'no prompt unless asked again');
  assert.match(SITE_JS, /const MOVED = 0\.5;/);
});

test('the location and the place name never go to analytics', () => {
  const all = ['site.js', 'near.js', 'map.js', 'chainnear.js'].map((f) => read(`assets/js/${f}`)).join('\n');
  for (const m of all.matchAll(/track\('([a-z_]+)', \{([^}]*)\}/g)) {
    assert.ok(!/(^|[{,]\s*)(lat|lon|lng|place|coords?|location)\b|:\s*(me|shown|cur|have)\s*[,}]|\.(place|lat|lon)\b/.test(m[2].trim()), `${m[1]}: ${m[2]}`);
  }
  assert.match(SITE_JS, /track\('near_me_forget', \{ via \}\)/);
  const ga = read('assets/js/ga.js');
  assert.match(ga, /el\.dataset\.gaText \|\| el\.getAttribute\('aria-label'\)/, 'ga.js uses data-ga-text first');
  assert.match(SITE_JS, /class="lchip-go" data-ga-text="Location chip"/, 'the chip (its label holds the place) has a fixed analytics label');
  assert.match(ga, /\['#loc-chip', 'loc_chip'\], \['#sbar', 'sticky_search'\]/);
});

test('the chip: 44px targets, an X with a label, a status line, colours from the variables', () => {
  assert.match(SITE_JS, /class="lchip-x" aria-label="Remove my location"/);
  assert.match(SITE_JS, /setAttribute\('role', 'status'\)/);
  const css = read('assets/css/site.css');
  const block = css.slice(css.indexOf('saved location chip (owner 2026-12-23)'));
  assert.match(block, /\.lchip button \{[^}]*min-height: 44px/);
  assert.match(block, /\.lchip-x \{[^}]*width: 44px/);
  assert.ok(!/#[0-9a-f]{3,6}\b/i.test(block.slice(0, block.indexOf('@media print'))), 'no fixed colours');
});

test('privacy page says how long the location stays and how to remove it', () => {
  const pages = read('scripts/lib/pages.mjs');
  assert.match(pages, /kept on your phone or computer for 30 days/);
  assert.match(pages, /tap the X next to it/);
  assert.ok(!/this visit only/i.test(pages + read('scripts/lib/html.mjs')));
});
