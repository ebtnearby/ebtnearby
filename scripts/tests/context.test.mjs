import assert from 'node:assert/strict';
import test from 'node:test';
import { findCounty } from '../lib/census.mjs';
import { foodAccessLine, validFoodAccess } from '../lib/foodaccess.mjs';

const table = {
  'dupage county|illinois': 1, 'miamidade county|florida': 2, 'ste genevieve county|missouri': 3,
  'st john the baptist parish|louisiana': 4, 'muhlenberg county|kentucky': 5,
  'northwest hills planning region|connecticut': 6, 'lower connecticut river valley planning region|connecticut': 7,
  'capitol planning region|connecticut': 8, 'richmond city|virginia': 9, 'richmond county|virginia': 10,
  'la crosse county|wisconsin': 11, 'fulton county|georgia': 12,
};

test('findCounty matches the USDA feed spellings to official county names', () => {
  assert.equal(findCounty(table, 'Fulton County', 'Georgia'), 12);
  assert.equal(findCounty(table, 'Du Page County', 'Illinois'), 1);
  assert.equal(findCounty(table, 'Miami Dade County', 'Florida'), 2);
  assert.equal(findCounty(table, 'Sainte Genevieve County', 'Missouri'), 3);
  assert.equal(findCounty(table, 'St. John Baptist Parish', 'Louisiana'), 4);
  assert.equal(findCounty(table, 'Muhlenburg County', 'Kentucky'), 5);
  assert.equal(findCounty(table, 'Nw Hills County', 'Connecticut'), 6);
  assert.equal(findCounty(table, 'Lower Ct River Vly County', 'Connecticut'), 7);
  assert.equal(findCounty(table, 'Capitol County', 'Connecticut'), 8);
  assert.equal(findCounty(table, 'Lacrosse County', 'Wisconsin'), 11);
});

test('findCounty never mixes up a Virginia city and county, or states', () => {
  assert.equal(findCounty(table, 'Richmond City', 'Virginia'), 9);
  assert.equal(findCounty(table, 'Richmond County', 'Virginia'), 10);
  assert.equal(findCounty(table, 'Fulton County', 'Ohio'), undefined);
  assert.equal(findCounty(table, 'Guam', 'Guam'), undefined);
  assert.equal(findCounty(null, 'Fulton County', 'Georgia'), undefined);
});

const counties = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`c${i} county|x`, { lram: 10 }]));
const fa = { sources: { lram: { year: 2019 } }, counties: {
  ...counties,
  'fulton county|georgia': { lram: 29.5 }, 'new york county|new york': { lram: 0 },
  'loving county|texas': { lram: 100 }, 'nome census area|alaska': { lram: 64.2 },
} };

test('foodAccessLine is plain and names its source and year', () => {
  assert.equal(validFoodAccess(fa), true);
  assert.equal(foodAccessLine(fa, 'Fulton County', 'Georgia'),
    'About 30% of people in Fulton County (about 1 in 3) live far from a supermarket or large grocery store: more than 1 mile away in a town, or more than 10 miles in the country. Source: USDA Food Access Research Atlas, 2019.');
  assert.match(foodAccessLine(fa, 'New York County', 'New York'), /^Almost everyone in New York County lives near/);
  assert.match(foodAccessLine(fa, 'Loving County', 'Texas'), /^Almost everyone in Loving County lives far/);
  assert.match(foodAccessLine(fa, 'Nome Census Area', 'Alaska'), /^About 64% of people in Nome Census Area live far/);
  assert.equal(foodAccessLine(fa, 'Guam', 'Guam'), '');
  assert.equal(foodAccessLine(null, 'Fulton County', 'Georgia'), '');
  assert.equal(validFoodAccess({ counties: {} }), false);
});

test('state tile ranks: competition ranking, zero never ranked; one standout only when top 5', async () => {
  const { rankBy, stateTips } = await import('../lib/pages.mjs');
  assert.deepEqual([...rankBy([['a', 5], ['b', 9], ['c', 5], ['d', 0], ['e', 1]])], [['b', 1], ['a', 2], ['c', 2], ['e', 4]]);
  const mk = (code, name, n, fm = 0) => ({ code, name, stores: Array.from({ length: n }, (_, i) => ({ t: i < fm ? 'FM' : 'GR' })) });
  const states = [mk('AA', 'Aa', 60, 1), mk('BB', 'Bb', 50), mk('CC', 'Cc', 40), mk('DD', 'Dd', 30), mk('EE', 'Ee', 20), mk('FF', 'Ff', 10, 3), mk('GG', 'Gg', 5)];
  const tips = stateTips(states, { foodAccess: { states: { aa: { sramPop: 600000 }, gg: { sramPop: 1000 } } } });
  assert.equal(tips.get('AA').line, '#1 in the US for stores.');
  assert.equal(tips.get('FF').line, '');
  assert.equal(tips.get('FF').x.text, '#1 for farmers markets and farms: 3.');
  assert.equal(tips.get('GG').x.text, '#1 for stores per person: 50.0 per 10,000 people.');
  assert.equal(tips.get('BB').x, null);
});

// ---------------------------------------------------------------- household counts and low income, low access
import { COUNT_FLOOR, LILA_NOTE, accessLines, lilaLine, noCarLine, roundCount, snapFarLine } from '../lib/foodaccess.mjs';

const fa2 = { sources: { lram: { year: 2019 }, sram: { year: 2025 } } };
const SRAM = 'Source: USDA Food Access Research Atlas, SNAP-authorized Retailer Access Map, 2025.';
const LRAM = 'Source: USDA Food Access Research Atlas, Large Retailer Access Map, 2019.';

test('roundCount: tens under 1,000, hundreds under 10,000, then two figures; millions in words', () => {
  assert.deepEqual([0, 25, 74, 123, 995, 1004, 4567, 10966, 98789, 123456, 2483853].map(roundCount),
    ['0', '30', '70', '120', '1,000', '1,000', '4,600', '11,000', '99,000', '120,000', '2.5 million']);
  assert.equal(roundCount(NaN), null);
  assert.equal(roundCount(-1), null);
});

test('noCarLine: area wording with source and year; left out when missing, 0 or under the floor', () => {
  assert.equal(COUNT_FLOOR, 25);
  assert.equal(noCarLine(fa2, { sramHunvHalf: 118, sramHunv: 900 }, 'Morrill County'),
    `In Morrill County, about 120 households have no car and live more than half a mile from a store that takes SNAP (about 1 in 8 households there without a car). ${SRAM}`);
  assert.equal(noCarLine(fa2, { sramHunvHalf: 74, sramHunv: 88 }, 'Morrill County'),
    `In Morrill County, about 70 households have no car and live more than half a mile from a store that takes SNAP. ${SRAM}`, 'no share under 100 households without a car');
  assert.match(noCarLine(fa2, { sramHunvHalf: 150, sramHunv: 160 }, 'X County'), /\(most of the households there without a car\)/);
  assert.doesNotMatch(noCarLine(fa2, { sramHunvHalf: 16177, sramHunv: 378260 }, 'Cook County'), /1 in/, 'no "1 in 23"');
  for (const v of [undefined, null, 0, 24, NaN]) assert.equal(noCarLine(fa2, { sramHunvHalf: v, sramHunv: 500 }, 'X County'), '');
  assert.equal(noCarLine(fa2, { sramHunvHalf: 25, sramHunv: 50 }, 'X County').includes('about 30 households'), true);
  assert.equal(noCarLine(fa2, null, 'X County'), '');
});

test('snapFarLine: town and country distances, floor and missing', () => {
  assert.equal(snapFarLine(fa2, { sramSnapFar: 3817 }, 'Fulton County'),
    `In Fulton County, about 3,800 households that get SNAP live far from a store that takes SNAP: more than 1 mile away in a town, or more than 10 miles in the country. ${SRAM}`);
  assert.equal(snapFarLine(fa2, { sramSnapFar: 0 }, 'X County'), '');
  assert.equal(snapFarLine(fa2, { sramSnapFar: 12 }, 'X County'), '');
  assert.equal(snapFarLine(fa2, {}, 'X County'), '');
});

test('lilaLine: counts tracts that meet the measure; never calls the place a food desert', () => {
  assert.equal(lilaLine(fa2, { lramTracts: 202, lramLila: 44, lramLilaPop: 209915 }, 'Fulton County', 'lram'),
    `44 of the 202 census tracts in Fulton County meet USDA's low income and low access measure for supermarkets and large grocery stores. About 210,000 people live in them. ${LRAM}`);
  assert.equal(lilaLine(fa2, { sramTracts: 34, sramLila: 1, sramLilaPop: 5532 }, 'Clarke County', 'sram'),
    `1 of the 34 census tracts in Clarke County meets USDA's low income and low access measure for stores that take SNAP. About 5,500 people live in it. ${SRAM}`);
  assert.match(lilaLine(fa2, { sramTracts: 11, sramLila: 0, sramLilaPop: 0 }, 'X County', 'sram'), /^None of the 11 census tracts in X County meet /);
  assert.match(lilaLine(fa2, { sramTracts: 1, sramLila: 0 }, 'X County', 'sram'), /^The one census tract in X County does not meet /);
  assert.match(lilaLine(fa2, { lramTracts: 1, lramLila: 1, lramLilaPop: 5042 }, 'X County', 'lram'), /^The one census tract in X County meets [^.]*\. Source/, 'no "people live in it" when it is the whole county');
  assert.match(lilaLine(fa2, { sramTracts: 2, sramLila: 2 }, 'X County', 'sram'), /^Both census tracts in X County meet /);
  assert.match(lilaLine(fa2, { sramTracts: 2, sramLila: 0 }, 'X County', 'sram'), /^Neither of the 2 census tracts in X County meets /);
  assert.match(lilaLine(fa2, { sramTracts: 5, sramLila: 5 }, 'X County', 'sram'), /^All 5 census tracts/);
  for (const r of [{}, { sramTracts: 0, sramLila: 0 }, { sramTracts: 3, sramLila: 4 }, { sramTracts: 3 }]) assert.equal(lilaLine(fa2, r, 'X', 'sram'), '');
  for (const l of [lilaLine(fa2, { sramTracts: 5, sramLila: 5 }, 'X County', 'sram'), LILA_NOTE]) assert.doesNotMatch(l, /X County is a food desert/);
  assert.match(LILA_NOTE, /often called a food desert/);
});

test('accessLines: an older file (shares only) gives no lines; every line carries source and year', () => {
  assert.deepEqual(accessLines(fa2, { lram: 29.5, sram: 14.3 }, 'Fulton County'), []);
  assert.deepEqual(accessLines(null, { sramHunvHalf: 100 }, 'X'), []);
  const lines = accessLines(fa2, { sramHunvHalf: 10966, sramHunv: 46458, sramSnapFar: 3817, lramTracts: 202, lramLila: 44, lramLilaPop: 209915, sramTracts: 326, sramLila: 6, sramLilaPop: 28118 }, 'Fulton County');
  assert.equal(lines.length, 4);
  for (const l of lines) assert.match(l, /Source: USDA Food Access Research Atlas, (SNAP-authorized|Large) Retailer Access Map, 20\d\d\.$/);
  for (const l of lines) assert.doesNotMatch(l, /[\u2013\u2014]/);
});
