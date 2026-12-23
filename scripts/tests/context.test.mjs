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
