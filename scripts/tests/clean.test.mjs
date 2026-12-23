import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanName, cleanRow, cleanRows, looksLikeHomeFarm, placeName, titleCase } from '../lib/clean.mjs';
import { buildState, countyLabel } from '../lib/model.mjs';

test('titleCase fixes all-caps counties and cities', () => {
  assert.equal(titleCase('DEKALB'), 'DeKalb');
  assert.equal(titleCase('MCDUFFIE'), 'McDuffie');
  assert.equal(titleCase('Mc Rae Helena'), 'McRae Helena');
  assert.equal(titleCase("PRINCE GEORGE'S"), "Prince George's");
  assert.equal(titleCase("O'BRIEN"), "O'Brien");
  assert.equal(titleCase('WINSTON-SALEM'), 'Winston-Salem');
  assert.equal(titleCase('LAKE OF THE WOODS'), 'Lake of the Woods');
  assert.equal(titleCase('  stone   mountain '), 'Stone Mountain');
});

test('cleanName trims junk but keeps real store numbers', () => {
  assert.equal(cleanName('Welcome Foods Panola 0'), 'Welcome Foods Panola');
  assert.equal(cleanName('Butler AG Farm '), 'Butler AG Farm');
  assert.equal(cleanName('Hamb Ridge Farm NAFMNP'), 'Hamb Ridge Farm');
  assert.equal(cleanName('First Pinnacle Farms Llc FFAB'), 'First Pinnacle Farms Llc');
  assert.equal(cleanName('DOLLAR GENERAL 4371'), 'DOLLAR GENERAL 4371');
  assert.equal(cleanName('K K Enterprise 2'), 'K K Enterprise 2');
  assert.equal(cleanName('Store -'), 'Store');
  assert.equal(cleanName(''), 'Unnamed retailer');
});

test('home farms are detected only among farmers market records', () => {
  assert.equal(looksLikeHomeFarm('Jarriel Farms', 'Farmers and Markets'), true);
  assert.equal(looksLikeHomeFarm('Peachtree Road Farmers Market', 'Farmers and Markets'), false);
  assert.equal(looksLikeHomeFarm('Mingle On The Square', 'Farmers and Markets'), false);
  assert.equal(looksLikeHomeFarm('Jarriel Farms', 'Grocery Store'), false);
});

const row = (o) => ({
  Record_ID: 1, Store_Name: 'Test 0', Store_Street_Address: '1 Main St', Additonal_Address: 'Ste 2', City: 'ATLANTA',
  State: 'GA', Zip_Code: '3030', Zip4: '1234', County: 'FULTON', Store_Type: 'Supermarket', Latitude: 33.7, Longitude: -84.4,
  Incentive_Program: null, Grantee_Name: null, ...o,
});

test('cleanRow builds a public store', () => {
  const s = cleanRow(row());
  assert.equal(s.n, 'Test');
  assert.equal(s.a, '1 Main St, Ste 2');
  assert.equal(s.ci, 'Atlanta');
  assert.equal(s.co, 'Fulton');
  assert.equal(s.z, '03030');
  assert.equal(s.t, 'SM');
  assert.equal(s.p, 0);
});

test('a home farm keeps only city and county', () => {
  const s = cleanRow(row({ Store_Name: 'Brown Family Farm', Store_Type: 'Farmers and Markets' }));
  assert.equal(s.p, 1);
  assert.equal(s.a, '');
  assert.equal(s.z, '');
  assert.equal(s.z4, '');
  assert.equal(s.lat, null);
  assert.equal(s.lon, null);
  assert.equal(JSON.stringify(s).includes('Main St'), false);
});

test('a missing county is filled from the city', () => {
  const stores = cleanRows([row({ Record_ID: 1 }), row({ Record_ID: 2 }), row({ Record_ID: 3, County: null })]);
  assert.equal(stores.find((s) => s.id === 3).co, 'Fulton');
});

test('county labels', () => {
  assert.equal(countyLabel('Fulton', 'GA'), 'Fulton County');
  assert.equal(countyLabel('Orleans', 'LA'), 'Orleans Parish');
  assert.equal(countyLabel('Richmond City', 'VA'), 'Richmond City');
  assert.equal(countyLabel('Anything', 'DC'), 'District of Columbia');
  assert.equal(countyLabel('Alexandria', 'VA'), 'Alexandria City');
  assert.equal(countyLabel('Charles City', 'VA'), 'Charles City County');
  assert.equal(countyLabel('Richmond', 'VA'), 'Richmond County');
  assert.equal(countyLabel('Anchorage', 'AK'), 'Anchorage Municipality');
  assert.equal(countyLabel('Guam', 'GU'), 'Guam');
  assert.equal(countyLabel('Saint Croix', 'VI'), 'St. Croix');
});

test('place names', () => {
  assert.equal(placeName('PRINCE GEORGES'), "Prince George's");
  assert.equal(placeName('ST LOUIS CITY'), 'St. Louis City');
  assert.equal(placeName('PORT ST LUCIE'), 'Port St. Lucie');
  assert.equal(placeName('ST MARYS'), "St. Mary's");
});

test('city spellings merge into one page', () => {
  const stores = cleanRows([
    ...[1, 2, 3].map((i) => row({ Record_ID: i, City: 'Lafayette' })),
    ...[4, 5].map((i) => row({ Record_ID: i, City: 'La Fayette' })),
  ]);
  const st = buildState('GA', stores, 5);
  assert.equal(st.cities.length, 1);
  assert.equal(st.cities[0].name, 'Lafayette');
  assert.equal(st.cities[0].stores.length, 5);
  assert.ok(st.cities[0].stores.every((s) => s.ci === 'Lafayette'));
});
