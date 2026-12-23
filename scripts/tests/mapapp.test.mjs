// Map app for directions (owner 2026-12-22): the URL builder in assets/js/site.js (the part between the
// "mapapp-urls" markers, run here in node:vm), the build's Google link (directionsUrl in html.mjs, the no-JS default),
// and the rules: home farms get no link, special characters are encoded, the HTML still has only Google links.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { ROOT } from '../lib/config.mjs';
import { directionsUrl, fullAddress, storeItem } from '../lib/html.mjs';

const SITE_JS = fs.readFileSync(path.join(ROOT, 'assets/js/site.js'), 'utf8');
const part = SITE_JS.slice(SITE_JS.indexOf('// mapapp-urls:start'), SITE_JS.indexOf('// mapapp-urls:end'));
const box = {};
vm.runInNewContext(`${part}; this.mapUrl = mapUrl; this.MAP_APPS = MAP_APPS;`, box);
const { mapUrl, MAP_APPS } = box;

const shop = { id: 1, n: 'Joe\'s Market & Deli', a: '12 Main St #3', ci: 'Atlanta', st: 'GA', z: '30303', t: 'GR', lat: 33.7491, lon: -84.3902, co: 'FULTON' };
const named = `${shop.n}, ${fullAddress(shop)}`;
const D = { named, ad: fullAddress(shop), ll: `${shop.lat},${shop.lon}` };

test('four apps, with the names the chooser shows', () => {
  assert.deepEqual(Object.keys(MAP_APPS), ['google', 'apple', 'waze', 'osm']);
});

test('Google: the same link the build writes (store name and address), and the point when there is no street', () => {
  assert.equal(mapUrl('google', D), directionsUrl(shop));
  assert.equal(mapUrl('google', D), `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(named)}`);
  const noStreet = { ...shop, a: '' };
  assert.equal(mapUrl('google', { named: '', ad: '', ll: '33.7491,-84.3902' }), directionsUrl(noStreet));
});

test('Apple: daddr with the store name and address, driving', () => {
  assert.equal(mapUrl('apple', D), `https://maps.apple.com/?daddr=${encodeURIComponent(named)}&dirflg=d`);
  assert.equal(mapUrl('apple', { ll: '33.7491,-84.3902' }), 'https://maps.apple.com/?daddr=33.7491%2C-84.3902&dirflg=d');
});

test('Waze: the point with navigate=yes, else the street address', () => {
  assert.equal(mapUrl('waze', D), 'https://waze.com/ul?ll=33.7491%2C-84.3902&navigate=yes');
  assert.equal(mapUrl('waze', { ...D, ll: '' }), `https://waze.com/ul?q=${encodeURIComponent(D.ad)}&navigate=yes`);
});

test('OpenStreetMap: a route to the point, else directions to the address', () => {
  assert.equal(mapUrl('osm', D), 'https://www.openstreetmap.org/directions?route=%3B33.7491%2C-84.3902');
  assert.equal(mapUrl('osm', { ...D, ll: '' }), `https://www.openstreetmap.org/directions?to=${encodeURIComponent(D.ad)}`);
});

test('special characters are encoded in every app (no raw &, #, space, double quote, comma or semicolon in a value)', () => {
  for (const app of Object.keys(MAP_APPS)) for (const d of [D, { ...D, ll: '' }]) {
    const u = new URL(mapUrl(app, d));
    const q = u.search.slice(1).split('&').map((kv) => kv.split('=')[1]);
    for (const v of q) assert.ok(!/[ &#",;]/.test(v), `${app}: ${u.search}`);
    assert.ok(!u.hash, `${app} has a hash`);
  }
  assert.ok(mapUrl('google', D).includes("Joe's%20Market%20%26%20Deli%2C%2012%20Main%20St%20%233"));
  assert.equal(new URL(mapUrl('apple', D)).searchParams.get('daddr'), named);
  assert.equal(new URL(mapUrl('waze', { ...D, ll: '' })).searchParams.get('q'), D.ad);
});

test('home farms get no directions in any app, and nothing without a destination', () => {
  const farm = { ...shop, n: 'Green Acres', a: '', z: '', p: 1, t: 'FM' };
  assert.equal(directionsUrl(farm), null);
  assert.ok(!storeItem(farm).includes('class="dir"'));
  for (const app of Object.keys(MAP_APPS)) {
    assert.equal(mapUrl(app, { ...D, p: 1 }), '');
    assert.equal(mapUrl(app, {}), '');
  }
});

test('the HTML keeps the Google link (works with JavaScript off) and no map app setting is written into pages', () => {
  const html = storeItem(shop);
  assert.ok(html.includes(`href="${directionsUrl(shop).replaceAll('&', '&amp;').replaceAll("'", '&#39;')}"`));
  assert.ok(!/apple\.com|waze\.com|openstreetmap\.org\/directions|data-map-app/.test(html));
});
