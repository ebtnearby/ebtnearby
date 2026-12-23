// Quality bar (quality.mjs): places below their minimum get no page and point at the parent's section.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanRows } from '../lib/clean.mjs';
import { TYPES } from '../lib/config.mjs';
import { buildState } from '../lib/model.mjs';
import {
  CITY_PAGE_MIN, COUNTY_MIN, TYPE_MIN, ZIP_MIN, checkBar, newCut, pickTypePages, sameShare,
} from '../lib/quality.mjs';

let id = 0;
const rows = (n, o) => Array.from({ length: n }, () => ({
  Record_ID: ++id, Store_Name: `Store ${id}`, Store_Street_Address: `${id} Main St`, Additonal_Address: null, City: 'ATLANTA',
  State: 'GA', Zip_Code: '30303', Zip4: null, County: 'FULTON', Store_Type: 'Convenience Store', Latitude: 33.7,
  Longitude: -84.4, Incentive_Program: null, Grantee_Name: null, ...o,
}));

test('a county under COUNTY_MIN has no page and links to its section of the state page', () => {
  const st = buildState('GA', cleanRows([...rows(COUNTY_MIN - 1, { County: 'TALIAFERRO', City: 'CRAWFORDVILLE' }), ...rows(40, {})]), CITY_PAGE_MIN);
  const c = st.counties.find((x) => x.slug === 'taliaferro-county');
  assert.equal(c.hasPage, false);
  assert.equal(c.url, '/georgia/#taliaferro-county');
  assert.equal(st.cut.countyThin, 1);
  assert.equal(st.cities.find((x) => x.name === 'Crawfordville').url, '/georgia/#taliaferro-county');
});

test('a small city is listed on its county page; a city that is most of its county repeats it', () => {
  const st = buildState('GA', cleanRows([
    ...rows(CITY_PAGE_MIN - 1, { City: 'EAST POINT' }), ...rows(CITY_PAGE_MIN, { City: 'COLLEGE PARK' }),
    ...rows(100, { County: 'COWETA', City: 'NEWNAN' }), ...rows(30, { County: 'COWETA', City: 'SENOIA' }),
  ]), CITY_PAGE_MIN);
  const by = (n) => st.cities.find((c) => c.name === n);
  assert.equal(by('East Point').hasPage, false);
  assert.equal(by('East Point').url, '/georgia/fulton-county/#east-point');
  assert.equal(by('College Park').hasPage, true, 'about half of Fulton: its own page');
  assert.equal(by('Newnan').hasPage, false, '77% of Coweta: same list as the county page');
  assert.equal(by('Senoia').hasPage, true);
  assert.equal(st.cut.cityThin, 1);
  assert.equal(st.cut.cityDup, 1);
});

test('ZIP codes of a big city under ZIP_MIN are listed on the city page', () => {
  const st = buildState('GA', cleanRows([
    ...rows(320, { Zip_Code: '30303' }), ...rows(ZIP_MIN - 1, { Zip_Code: '30304' }), ...rows(400, { County: 'DEKALB', City: 'DECATUR' }),
  ]), CITY_PAGE_MIN);
  const atl = st.cities.find((c) => c.name === 'Atlanta');
  assert.deepEqual(atl.zips.map((z) => z.zip), ['30303']);
  assert.deepEqual(atl.smallZips.map((z) => z.url), ['/georgia/atlanta/#zip-30304']);
});

test('store types under TYPE_MIN are folded into the state page', () => {
  const st = buildState('GA', cleanRows([...rows(400, {}), ...rows(TYPE_MIN - 1, { Store_Type: 'Farmers and Markets', Store_Name: 'Town Market' })]), CITY_PAGE_MIN);
  const cut = newCut();
  const keep = pickTypePages(st, TYPES, cut);
  assert.ok(keep.has('CV'));
  assert.ok(!keep.has('FM'));
  assert.equal(cut.typeThin, 1);
});

test('sameShare compares against the longer list', () => {
  const a = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.equal(sameShare(a, a), 1);
  assert.equal(sameShare(a.slice(0, 1), a), 1 / 3);
  assert.equal(sameShare(a, []), 0);
});

test('checkBar fails thin pages and noindex outside utility views', () => {
  assert.doesNotThrow(() => checkBar([{ path: '/georgia/atlanta/', bar: { kind: 'city', n: CITY_PAGE_MIN } }, { path: '/my-stores/', noindex: true }]));
  assert.throws(() => checkBar([{ path: '/georgia/x/', bar: { kind: 'city', n: CITY_PAGE_MIN - 1 } }]), /needs/);
  assert.throws(() => checkBar([{ path: '/georgia/x/', bar: { kind: 'city', n: 50, countyShare: 0.7 } }]), /county's list/);
  assert.throws(() => checkBar([{ path: '/georgia/fulton-county/', bar: { kind: 'county', n: COUNTY_MIN - 1 } }]), /needs/);
  assert.throws(() => checkBar([{ path: '/georgia/', noindex: true }]), /utility/);
});
