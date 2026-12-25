// Chain-in-state pages, the Restaurant Meals Program pages and the state incentive pages: thresholds, duplicate
// checks, slug collisions, the 404 index for them, and that a rendered page passes safety.mjs and the list-page
// requirements. Fixtures are built the real way (cleanRows, buildState, the quality bar).
import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanRows } from '../lib/clean.mjs';
import { TYPES, slugify } from '../lib/config.mjs';
import { layout } from '../lib/html.mjs';
import { buildState } from '../lib/model.mjs';
import { stateIndex } from '../lib/notfound.mjs';
import { chainStatePage, incentivePage, rmpNational, typePage, typeUrl } from '../lib/pages.mjs';
import {
  CHAIN_STATE_MIN, RMP_MIN, checkBar, chainStateSlug, newCut, pickChainStates, pickIncentivePage, pickTypePages,
} from '../lib/quality.mjs';
import { checkPage } from '../lib/safety.mjs';
import { parseMissing, suggest } from '../../assets/js/notfound-guess.js';

let id = 0;
const rows = (n, o) => Array.from({ length: n }, () => ({
  Record_ID: ++id, Store_Name: `Store ${id}`, Store_Street_Address: `${id} Main St`, Additonal_Address: null, City: 'ATLANTA',
  State: 'GA', Zip_Code: '30303', Zip4: null, County: 'FULTON', Store_Type: 'Grocery Store', Latitude: 33.7,
  Longitude: -84.4, Incentive_Program: null, Grantee_Name: null, ...o,
}));
const dg = (n, o = {}) => rows(n, { Store_Name: 'DOLLAR GENERAL', Store_Type: 'Other', ...o });

/** A state built like build.mjs builds it (type pages, incentive page, city lookup). */
function state(code, list) {
  const st = buildState(code, cleanRows(list), 15);
  st.typePages = pickTypePages(st, TYPES, st.cut);
  st.incPage = pickIncentivePage(st, st.cut);
  st.cityByKey = new Map(st.cities.map((c) => [c.key, c]));
  return st;
}
const chainOf = (states, name = 'Dollar General') => {
  const stores = states.flatMap((s) => s.stores.filter((x) => /^dollar general/i.test(x.n)));
  return { name, slug: slugify(name), stores, url: `/does-${slugify(name)}-take-ebt/`, rm: false };
};

test('chain-in-state: CHAIN_STATE_MIN, most of the chain, and a list the state already shows', () => {
  // Georgia: enough Dollar Generals spread over two big counties (a page). Alabama: one short of the minimum.
  // Tennessee: every Dollar General is in one small county whose page lists them all (a repeat).
  const ga = state('GA', [...rows(400, {}), ...rows(400, { County: 'DEKALB', City: 'DECATUR' }),
    ...dg(CHAIN_STATE_MIN, { City: 'ATLANTA' }), ...dg(10, { County: 'DEKALB', City: 'DECATUR' })]);
  const al = state('AL', [...rows(50, { State: 'AL', County: 'JEFFERSON', City: 'BIRMINGHAM' }), ...dg(CHAIN_STATE_MIN - 1, { State: 'AL', County: 'JEFFERSON', City: 'BIRMINGHAM' })]);
  const tn = state('TN', [...rows(3, { State: 'TN', County: 'LAKE', City: 'TIPTONVILLE' }), ...dg(CHAIN_STATE_MIN + 2, { State: 'TN', County: 'LAKE', City: 'TIPTONVILLE' }),
    ...rows(60, { State: 'TN', County: 'DAVIDSON', City: 'NASHVILLE' })]);
  const states = [ga, al, tn];
  const chain = chainOf(states);
  const cut = newCut();
  const by = pickChainStates(chain, states, cut);
  assert.equal(by.GA.hasPage, true);
  assert.equal(by.GA.url, '/georgia/dollar-general/');
  assert.equal(by.AL.hasPage, false);
  assert.equal(by.AL.why, 'chainStateThin');
  assert.equal(by.TN.why, 'chainStateDup');
  assert.deepEqual([cut.chainStateThin, cut.chainStateDup, cut.chainStateNational], [1, 1, 0]);
  // A chain that is mostly one state: its own page already is that state's page.
  const solo = chainOf([ga]);
  const cut2 = newCut();
  assert.equal(pickChainStates(solo, [ga], cut2).GA.why, 'chainStateNational');
  assert.equal(cut2.chainStateNational, 1);
});

test('chain-in-state slug never takes a town or county slug of the state', () => {
  const ind = state('IN', [...rows(30, { State: 'IN', County: 'MARION', City: 'SPEEDWAY' }), ...rows(30, { State: 'IN', County: 'MARION', City: 'SPEEDWAY STORES' }),
    ...rows(30, { State: 'IN', County: 'MARION', City: 'INDIANAPOLIS' })]);
  assert.equal(chainStateSlug(ind, 'speedway'), 'speedway-stores-2', 'speedway and speedway-stores are towns');
  assert.equal(chainStateSlug(ind, 'marion-county'), 'marion-county-stores');
  assert.equal(chainStateSlug(ind, 'supermarkets'), 'supermarkets-stores', 'reserved per-state slug');
  assert.equal(chainStateSlug(ind, 'dollar-general'), 'dollar-general');
  // A town with no page of its own still blocks the slug, so the URL does not move when it gets one.
  const small = state('IN', [...rows(3, { State: 'IN', County: 'MARION', City: 'SPEEDWAY' }), ...rows(40, { State: 'IN', County: 'MARION', City: 'INDIANAPOLIS' })]);
  assert.equal(small.cities.find((c) => c.name === 'Speedway').hasPage, false);
  assert.equal(chainStateSlug(small, 'speedway'), 'speedway-stores');
});

test('checkBar: a chain-in-state page needs its minimum and must not repeat the chain or the state', () => {
  assert.doesNotThrow(() => checkBar([{ path: '/georgia/dollar-general/', bar: { kind: 'chainState', n: CHAIN_STATE_MIN, chainShare: 0.2 } }]));
  assert.throws(() => checkBar([{ path: '/georgia/dollar-general/', bar: { kind: 'chainState', n: CHAIN_STATE_MIN - 1 } }]), /needs/);
  assert.throws(() => checkBar([{ path: '/georgia/dollar-general/', bar: { kind: 'chainState', n: 90, chainShare: 0.7 } }]), /repeats it/);
  assert.throws(() => checkBar([{ path: '/georgia/dollar-general/', bar: { kind: 'chainState', n: 90, dup: true } }]), /repeats a list/);
  assert.throws(() => checkBar([{ path: '/georgia/restaurant-meals-program/', bar: { kind: 'rmp', n: RMP_MIN - 1 } }]), /needs/);
});

test('Restaurant Meals Program under RMP_MIN: a section of the national page, not of the state page', () => {
  const nj = state('NJ', [...rows(40, { State: 'NJ', County: 'ESSEX', City: 'NEWARK' }), ...rows(RMP_MIN - 1, { State: 'NJ', County: 'ESSEX', City: 'NEWARK', Store_Type: 'Restaurant Meals Program', Store_Name: 'Diner' })]);
  const az = state('AZ', [...rows(400, { State: 'AZ', County: 'MARICOPA', City: 'PHOENIX' }), ...rows(RMP_MIN, { State: 'AZ', County: 'MARICOPA', City: 'PHOENIX', Store_Type: 'Restaurant Meals Program', Store_Name: 'Cafe' })]);
  const rm = TYPES.find((t) => t.code === 'RM');
  assert.equal(nj.typePages.has('RM'), false);
  assert.equal(nj.cut.rmpThin, 1);
  assert.equal(typeUrl(rm, nj), '/restaurant-meals-program/#st-new-jersey');
  assert.equal(az.typePages.has('RM'), true);
  assert.equal(typeUrl(rm, az), '/arizona/restaurant-meals-program/');
  const nat = rmpNational([az, nj], {});
  assert.match(nat.main, /id="st-new-jersey"/);
  assert.doesNotMatch(nat.main, /id="st-arizona"/);
  assert.match(nat.main, /does not list New Jersey among the states that run the program/);
  assert.match(nat.main, /fna\.usda\.gov\/snap\/retailer\/restaurant-meals-program/);
  const page = typePage(rm, az, { states: [az, nj] });
  assert.equal(page.bar.kind, 'rmp');
  assert.match(page.main, /Arizona is on USDA's list of states that run the program/);
  assert.match(page.main, /60 or older/);
  // The 404 index sends "restaurants" in New Jersey to that section.
  const have = new Set(['/new-jersey/', '/restaurant-meals-program/']);
  assert.equal(stateIndex(nj, have).k['restaurant-meals-program'], '/restaurant-meals-program/#st-new-jersey');
});

test('state incentive page: headline from what the list holds, grouped by program and county', () => {
  const ne = state('NE', [...rows(40, { State: 'NE', County: 'DOUGLAS', City: 'OMAHA' }),
    ...rows(4, { State: 'NE', County: 'DOUGLAS', City: 'OMAHA', Store_Type: 'Farmers and Markets', Store_Name: 'Omaha Farmers Market', Incentive_Program: 'GusNIP', Grantee_Name: 'Nebraska Double Up Food Bucks' }),
    ...rows(3, { State: 'NE', County: 'LANCASTER', City: 'LINCOLN', Incentive_Program: 'GusNIP', Grantee_Name: 'Community Crops Inc.' })]);
  assert.equal(ne.incPage, true);
  const p = incentivePage(ne, { states: [ne] });
  assert.match(p.main, /<h1>7 farmers markets and stores in Nebraska offer SNAP incentives<\/h1>/);
  assert.match(p.main, /Nebraska Double Up Food Bucks \(GusNIP\)/, 'a grantee that names a program is the program name');
  assert.match(p.main, /Grant holder in USDA's data: Community Crops Inc\./, 'an organization is only the grant holder');
  assert.match(p.main, /href="#inc-douglas-county"/);
  assert.match(p.main, /id="inc-douglas-county"/);
});

test('a rendered chain-in-state page passes safety.mjs and has every part of a list page', () => {
  const ga = state('GA', [...rows(400, {}), ...rows(400, { County: 'DEKALB', City: 'DECATUR' }),
    ...dg(CHAIN_STATE_MIN, { City: 'ATLANTA' }), ...dg(10, { County: 'DEKALB', City: 'DECATUR' })]);
  const al = state('AL', [...rows(50, { State: 'AL', County: 'JEFFERSON', City: 'BIRMINGHAM' }), ...dg(30, { State: 'AL', County: 'JEFFERSON', City: 'BIRMINGHAM' })]);
  const states = [ga, al];
  const chain = chainOf(states);
  chain.byState = pickChainStates(chain, states, newCut());
  const ctx = { states, chains: [chain] };
  const p = chainStatePage(chain, ga, ctx);
  const html = layout({ ...p, assetV: 'test', ga4: '' });
  assert.doesNotThrow(() => checkPage(p.path, html, { ga4: '' }));
  const n = CHAIN_STATE_MIN + 10;
  assert.match(html, new RegExp(`<h1>${n} <span class="h1w">Dollar General stores take EBT in Georgia</span></h1>`));
  for (const re of [/class="stores"/, /Directions/, /Call the store to confirm/, /Call yours to confirm/, /pulled \{\{PULLED\}\}|pulled [A-Z]/, /class="faq"/, /"@type":"BreadcrumbList"/, /"@type":"ItemList"/,
    /Dollar General in nearby states/, /Cities in Georgia with the most/, /id="chain-near"/, /Good to know/, /EBTNearby is not affiliated with Dollar General\. Names belong to their owners\./,
    /class="tl here"[^>]*>GA</, /class="tl has"[^>]*href="\/alabama\/dollar-general\/"/]) assert.match(html, re);
  assert.doesNotMatch(html.replace(/<footer[\s\S]*<\/footer>/, ''), /online/i, 'online EBT lives on /shop-online/, linked from the footer');
  assert.match(html, /<li><a href="\/does-dollar-general-take-ebt\/">Dollar General<\/a><\/li><li aria-current="page">Georgia<\/li>/);
  // Every #section link of the page finds its id.
  for (const [, idRef] of html.matchAll(/href="#([^"]+)"/g)) assert.match(html, new RegExp(`id="${idRef}"`), idRef);
  assert.doesNotThrow(() => checkBar([p]));
  // The 404 guesses the chain in the state, misspelled or with the state code.
  const have = new Set(['/georgia/', p.path]);
  const ix = stateIndex(ga, have, [chain]);
  assert.deepEqual(ix.h, { 'dollar-general': 'dollar-general' });
  const data = { s: [['GA', 'Georgia', 'georgia']], ch: [['dollar-general', 'Dollar General']], p: [], ty: [] };
  for (const path of ['/georgia/dolar-general/', '/ga/dollar-general/', '/dollar-general-georgia/']) {
    const g = parseMissing(path, data.s);
    assert.equal(suggest(g, data, { st: ix })[0].href, '/georgia/dollar-general/', path);
  }
});

// ------------------------------------------------------------------ built site (skipped without dist/)
import fs from 'node:fs';
import path from 'node:path';
import { DIST, SITE, STATES } from '../lib/config.mjs';
import { builtFile } from '../lib/files.mjs';

const built = fs.existsSync(path.join(DIST, 'index.html'));
const read = (p) => fs.readFileSync(path.join(DIST, p), 'utf8');

test('built: chain-in-state pages never take a town or county slug, are in the sitemap and linked from their chain', { skip: !built && 'no dist/' }, () => {
  const sitemap = read('sitemap.xml');
  const chainState = [];
  for (const st of STATES) {
    const dir = path.join(DIST, st.slug);
    if (!fs.existsSync(dir)) continue;
    const ix = JSON.parse(fs.readFileSync(builtFile(`/nf/${st.code.toLowerCase()}.json`), 'utf8'));
    const places = new Set([...ix.c, ...ix.t].map((e) => e[0]));
    for (const [chain, slug] of Object.entries(ix.h || {})) {
      assert.ok(!places.has(slug), `/${st.slug}/${slug}/ is also a place slug`);
      const p = `/${st.slug}/${slug}/`;
      const html = read(`${p.slice(1)}index.html`);
      assert.match(html, /chain_state|<h1>/);
      assert.ok(!/noindex/.test(html.slice(0, 3000)), `${p} noindex`);
      assert.ok(sitemap.includes(`<loc>${SITE.origin}${p}</loc>`), `${p} not in the sitemap`);
      assert.ok(read(`does-${chain}-take-ebt/index.html`).includes(`href="${p}"`), `${p} not linked from its chain page`);
      assert.ok(read(`${st.slug}/index.html`).includes(`href="${p}"`), `${p} not linked from the state page`);
      chainState.push(p);
    }
  }
  assert.ok(chainState.length > 100, `${chainState.length} chain-in-state pages`);
});

test('built: Restaurant Meals Program and incentive pages', { skip: !built && 'no dist/' }, () => {
  const nat = read('restaurant-meals-program/index.html');
  assert.match(nat, /fna\.usda\.gov\/snap\/retailer\/restaurant-meals-program/);
  assert.ok(read('sitemap.xml').includes(`${SITE.origin}/restaurant-meals-program/</loc>`));
  // Every state with RMP restaurants links to them: its own page or its section of the national page.
  for (const [, href] of read('index.html').matchAll(/"(\/restaurant-meals-program\/#st-[a-z-]+)"/g)) assert.match(nat, new RegExp(`id="${href.split('#')[1]}"`));
  for (const st of STATES) {
    const f = path.join(DIST, st.slug, 'snap-incentives', 'index.html');
    if (!fs.existsSync(f)) continue;
    const html = fs.readFileSync(f, 'utf8');
    assert.match(html, /offers? SNAP incentives<\/h1>/, st.slug);
    assert.ok(read(`${st.slug}/index.html`).includes(`href="/${st.slug}/snap-incentives/"`), `${st.slug} state page links its incentive page`);
  }
});

test('built: the Restaurant Meals Program keeps its capitals in every H1, lead, list head and share alt', { skip: !built && 'no dist/' }, () => {
  const bad = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!['og', 'data', 'assets', 'nf'].includes(e.name)) walk(p); } else if (e.name === 'index.html' && /restaurant Meals|restaurant meals program/.test(fs.readFileSync(p, 'utf8'))) bad.push(path.relative(DIST, p));
  } };
  walk(DIST);
  assert.deepEqual(bad.slice(0, 5), []);
  assert.match(read('virginia/restaurant-meals-program/index.html'), /Restaurant Meals Program restaurants by county/);
});
