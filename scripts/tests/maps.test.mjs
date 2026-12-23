// Maps: unit checks that need no build (the built-site checks are in site.test.mjs, the browser check in
// map.browser.mjs).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { MAP, ROOT, SITE } from '../lib/config.mjs';
import { mapPanel } from '../lib/html.mjs';
import { checkPage } from '../lib/safety.mjs';

const frame = (body) => `<header>${SITE.disclaimer}</header>${body}<footer>${SITE.disclaimer}</footer>`;

test('safety: a page that loads map code or tiles fails', () => {
  assert.doesNotThrow(() => checkPage('/ok/', frame(mapPanel('Fulton County', { json: ['/data/ga/fulton-county.json'] }))));
  for (const bad of ['<script src="/assets/vendor/leaflet/leaflet.js"></script>', '<link rel="stylesheet" href="/assets/css/map.css">',
    '<img src="https://tile.openstreetmap.org/1/0/0.png">', '<script type="module" src="/assets/js/map.js"></script>']) {
    assert.throws(() => checkPage('/bad/', frame(bad)), /map code/);
  }
});

test('map button: hidden without JavaScript, only data paths, no duplicates', () => {
  const h = mapPanel('Atlanta', { json: ['/data/ga/fulton-county.json', '/data/ga/fulton-county.json', '/data/ga/dekalb-county.json'], city: 'Atlanta' });
  assert.match(h, /^<div class="smap" data-map="\/data\/ga\/fulton-county\.json \/data\/ga\/dekalb-county\.json" data-label="Atlanta" data-city="Atlanta" hidden>/);
  assert.ok(!/<script|leaflet/.test(h));
});

test('tile settings: one provider constant with OpenStreetMap attribution', () => {
  assert.match(MAP.tiles, /^https:\/\/.+\{z\}\/\{x\}\/\{y\}/);
  assert.match(MAP.attribution, /openstreetmap\.org\/copyright/);
  const src = fs.readFileSync(path.join(ROOT, 'assets/js/map.js'), 'utf8');
  assert.ok(src.includes('const CFG = __MAP_CONFIG__;'), 'map.js takes its tiles from config at build time');
  assert.ok(!src.includes('tile.openstreetmap'), 'no tile URL hard-coded in map.js');
  assert.ok(src.includes('attribution: CFG.attribution'));
});
