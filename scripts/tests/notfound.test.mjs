// The smart 404: parsing and guesses (assets/js/notfound-guess.js), the indexes the build writes for it
// (scripts/lib/notfound.mjs), and, when dist/ exists, the built 404.html and real broken addresses.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DIST, ROOT, STATES } from '../lib/config.mjs';
import { builtFile } from '../lib/files.mjs';
import { buildState } from '../lib/model.mjs';
import { checkPage } from '../lib/safety.mjs';
import { notFoundPage, stateIndex, townLetters } from '../lib/notfound.mjs';
import { editDistance, matchChain, parseMissing, slugify, suggest } from '../../assets/js/notfound-guess.js';

// ------------------------------------------------------------------ fixtures: a small Georgia, built the real way
let id = 0;
const store = (ci, co, z, t = 'GR') => ({ id: ++id, n: `Store ${id}`, ci, co, z, t, st: 'GA', lat: 33.7, lon: -84.4 });
const rows = [
  ...Array.from({ length: 320 }, (_, i) => store('Atlanta', 'Fulton', i % 2 ? '30303' : '30310', i % 3 ? 'GR' : 'SM')),
  ...Array.from({ length: 6 }, () => store('Decatur', 'DeKalb', '30030', 'FM')),
  ...Array.from({ length: 2 }, () => store('Avondale Estates', 'DeKalb', '30002')),
  ...Array.from({ length: 7 }, () => store('St. Marys', 'Camden', '31558')),
  ...Array.from({ length: 5 }, () => store('Fort Valley', 'Peach', '31030', 'CV')),
  ...Array.from({ length: 3 }, () => store('Mount Vernon', 'Montgomery', '30445')),
  ...Array.from({ length: 20 }, () => store('Fort Wayne', 'Allen', '46802')),
  ...Array.from({ length: 3 }, () => store('New Haven', 'Allen', '46774')),
  ...Array.from({ length: 6 }, () => store('Manchester', 'Meriwether', '31816')),
  ...Array.from({ length: 2 }, () => store('Luthersville', 'Meriwether', '30251')),
];
// Built the real way (quality bar in model.mjs): Atlanta has ZIP pages, Decatur, St. Marys, Fort Valley and
// Luthersville are sections of their county page, Montgomery County a section of the state page, and Fort Wayne
// repeats Allen County's list, so Allen County's page stands for it.
const ga = buildState('GA', rows, 15);
const have = new Set(['/georgia/', ...ga.counties.filter((c) => c.hasPage).map((c) => c.url), ...ga.cities.filter((c) => c.hasPage).map((c) => c.url),
  ...ga.cities.flatMap((c) => c.zips.map((z) => z.url)), '/georgia/grocery-stores/', '/georgia/new-snap-retailers/']);
const ix = stateIndex(ga, have);
const data = {
  s: STATES.map((s) => [s.code, s.name, s.slug]),
  ch: [['walmart', 'Walmart'], ['dollar-general', 'Dollar General'], ['dollar-tree', 'Dollar Tree'], ['7-eleven', '7-Eleven'], ['food-city', 'Food City'], ['cvs', 'CVS'], ['aldi', 'Aldi']],
  p: [['/about/', 'About EBTNearby'], ['/chains/', 'Which stores take EBT?'], ['/snap-incentives/', 'SNAP incentive programs'], ['/new-snap-retailers/', 'New stores that accept EBT'],
    ['/stopped-accepting-snap/', 'Stores that stopped accepting EBT'], ['/my-stores/', 'My stores'], ['/ebt-card-safety/', 'EBT card scams and skimming'], ['/partners/', 'Free EBT store lists']],
  ty: [['supermarkets', 'SM', 'Supermarkets'], ['grocery-stores', 'GR', 'Grocery stores'], ['farmers-markets', 'FM', 'Farmers markets and farms'], ['convenience-stores', 'CV', 'Convenience stores'],
    ['restaurant-meals-program', 'RM', 'Restaurant Meals Program restaurants']],
};
const letters = townLetters([ga], have);
/** Run the guesser the way notfound.js does, with the fixture indexes. */
function guess(p) {
  const g = parseMissing(p, data.s);
  const ctx = {};
  if (g.zip && ix.z[g.zip]) ctx.zip = { st: 'GA' };
  const st = ctx.zip?.st || g.st;
  if (st === 'GA') ctx.st = ix;
  else if (!st) ctx.letters = Object.assign({}, ...Object.values(letters));
  return suggest(g, data, ctx);
}
const top = (p) => guess(p)[0]?.href;

test('editDistance counts a swap of neighbours as one edit and stops early', () => {
  assert.equal(editDistance('georiga', 'georgia'), 1);
  assert.equal(editDistance('pensylvania', 'pennsylvania'), 1);
  assert.equal(editDistance('atlanta', 'atlanta'), 0);
  assert.ok(editDistance('abcdefgh', 'zzzzzzzz', 2) > 2);
});

test('slugify matches the build', () => {
  assert.equal(slugify("St. Mary's"), 'st-marys');
  assert.equal(slugify('Coeur d’Alene'), 'coeur-dalene');
});

test('parseMissing finds the state many ways', () => {
  const st = (p) => parseMissing(p, data.s).st;
  assert.equal(st('/georgia/atlanta/'), 'GA');
  assert.equal(st('/Georgia/Atlanta/'), 'GA');
  assert.equal(st('/ga/atlanta/'), 'GA');
  assert.equal(st('/atlanta-ga/'), 'GA');
  assert.equal(st('/georiga/'), 'GA');
  assert.equal(st('/pensylvania/philadelphia/'), 'PA');
  assert.equal(st('/new%20york/'), 'NY');
  assert.equal(st('/NewYork/'), 'NY');
  assert.equal(st('/stores-that-take-ebt-in-ohio/'), 'OH');
  assert.equal(st('/west-virginia/'), 'WV');
  assert.equal(st('/virgin-islands/'), 'VI');
  assert.equal(st('/dc/'), 'DC');
  // Codes that are words count only as a whole part: "bangor-me" is a hint, "sign-in" nothing.
  assert.equal(st('/bangor-me/'), null);
  assert.equal(parseMissing('/bangor-me/', data.s).hint, 'ME');
  assert.equal(st('/oh/columbus/'), 'OH');
  assert.equal(st('/atlanta/'), null);
});

test('parseMissing reads ZIP codes, kinds and topics, and ignores bot probes', () => {
  assert.equal(parseMissing('/30303/', data.s).zip, '30303');
  assert.equal(parseMissing('/georgia/atlanta/30303-1234/', data.s).zip, '30303');
  assert.deepEqual(parseMissing('/georgia/farmers-market/', data.s).kinds, ['FM']);
  assert.deepEqual(parseMissing('/florida/super-stores/', data.s).kinds, ['SS']);
  assert.deepEqual(parseMissing('/louisiana/new-orleans/', data.s).topics, []);
  assert.deepEqual(parseMissing('/texas/new-stores/', data.s).topics, ['new']);
  assert.deepEqual(parseMissing('/gusnip/', data.s).topics, ['inc']);
  assert.deepEqual(parseMissing('/closed-stores/', data.s).topics, ['closed']);
  assert.equal(parseMissing('/wp-admin/setup.php', data.s).junk, true);
  assert.deepEqual(parseMissing('/where-can-i-use-ebt-near-me/', data.s).rest, []);
});

test('matchChain finds chains in "does X take EBT" addresses and misspellings', () => {
  const c = (p) => matchChain(parseMissing(p, data.s).segs, data.ch)?.slug;
  assert.equal(c('/does-walmart-take-ebt'), 'walmart');
  assert.equal(c('/does-wallmart-take-ebt/'), 'walmart');
  assert.equal(c('/dollar-general/'), 'dollar-general');
  assert.equal(c('/does-dollar-generl-accept-ebt/'), 'dollar-general');
  assert.equal(c('/does-food-city-take-ebt/'), 'food-city');
  assert.equal(c('/does-7-eleven-take-ebt/'), '7-eleven');
  assert.equal(c('/georgia/atlanta/'), undefined);
});

test('stateIndex: every target is a built page or a section of one', () => {
  const t = (name) => ix.t.find((x) => x[0] === slugify(name));
  assert.deepEqual(t('Atlanta'), ['atlanta', '']);
  assert.equal(t('Avondale Estates')[2], 'dekalb-county/#avondale-estates');
  assert.equal(t('Luthersville')[2], 'meriwether-county/#luthersville');
  assert.equal(t('Fort Wayne')[2], 'allen-county/');
  assert.equal(t('Mount Vernon')[2], '#montgomery-county');
  assert.equal(ix.c.find((c) => c[0] === 'montgomery-county')[2], '#montgomery-county');
  assert.equal(ix.z['30303'][1], 'atlanta/30303/');
  assert.equal(ix.k['grocery-stores'], '/georgia/grocery-stores/');
  assert.equal(ix.k['farmers-markets'], '/georgia/#type-farmers-markets');
  for (const e of [...ix.c, ...ix.t]) if (e.length > 2) assert.ok(have.has(`/georgia/${e[2]}`.split('#')[0]), e.join(' '));
  // A county page that is not built: its towns fall back to the state page, never to a missing page.
  const fewer = new Set([...have].filter((p) => p !== '/georgia/dekalb-county/'));
  const ix2 = stateIndex(ga, fewer);
  assert.equal(ix2.t.find((x) => x[0] === 'avondale-estates')[2], '');
});

test('suggest: real-shaped broken addresses, best guess first', () => {
  assert.equal(top('/georgia/atlanta-ga/'), '/georgia/atlanta/');
  assert.equal(top('/ga/atlanta/'), '/georgia/atlanta/');
  assert.equal(top('/georgia/atlnta/'), '/georgia/atlanta/');
  assert.equal(top('/georgia/fulton/'), '/georgia/fulton-county/');
  assert.equal(top('/georgia/fulton-co/'), '/georgia/fulton-county/');
  assert.equal(top('/georgia/de-kalb-county/'), '/georgia/dekalb-county/');
  assert.equal(top('/georgia/avondale-estates/'), '/georgia/dekalb-county/#avondale-estates');
  assert.equal(top('/georgia/luthersville/'), '/georgia/meriwether-county/#luthersville');
  assert.equal(top('/georgia/fort-wayne/'), '/georgia/allen-county/');
  assert.equal(top('/georgia/saint-marys/'), '/georgia/camden-county/#st-marys');
  assert.equal(top('/georgia/ft-valley/'), '/georgia/peach-county/#fort-valley');
  assert.equal(top('/georgia/mt-vernon/'), '/georgia/#montgomery-county');
  assert.equal(top('/30303/'), '/georgia/atlanta/30303/');
  assert.equal(top('/zip/30002/'), '/georgia/dekalb-county/#avondale-estates');
  assert.equal(top('/georgia/30030/'), '/georgia/dekalb-county/#decatur');
  assert.equal(top('/does-wallmart-take-ebt/'), '/does-walmart-take-ebt/');
  assert.equal(top('/dollar-general/'), '/does-dollar-general-take-ebt/');
  assert.equal(top('/georgia/farmers-market/'), '/georgia/#type-farmers-markets');
  assert.equal(top('/georgia/grocery/'), '/georgia/grocery-stores/');
  assert.equal(top('/georgia/new-stores/'), '/georgia/new-snap-retailers/');
  assert.equal(top('/gusnip/'), '/snap-incentives/');
  assert.equal(top('/closed-stores/'), '/stopped-accepting-snap/');
  assert.equal(top('/abuot/'), '/about/');
  assert.equal(top('/my-store/'), '/my-stores/');
  assert.equal(top('/chain/'), '/chains/');
  assert.equal(top('/atlanta/'), '/georgia/atlanta/');
  assert.equal(top('/decatur/'), '/georgia/dekalb-county/#decatur');
  assert.equal(top('/georiga/'), '/georgia/');
  assert.equal(top('/georgia/supermarkets/'), '/georgia/#type-supermarkets'); // no page in the fixture: its section
});

test('suggest: no more than 8, no duplicates, only indexed pages, search box words', () => {
  for (const p of ['/georgia/', '/georgia/a/', '/georgia/atlanta/30303/farmers-new-gusnip-walmart/', '/x/', '/']) {
    const list = guess(p);
    assert.ok(list.length <= 8, p);
    assert.equal(new Set(list.map((s) => s.href)).size, list.length, p);
    for (const s of list) {
      const u = s.href.replace(/#.*$/, '') || '/';
      assert.ok(u === '/' || have.has(u) || data.p.some(([x]) => x === u) || /^\/does-[a-z0-9-]+-take-ebt\/$/.test(u), `${p} -> ${u}`);
    }
  }
  const miss = guess('/georgia/smallville/');
  assert.equal(miss[0].href, '/georgia/');
  assert.match(miss[0].why, /No town or county matches "smallville"/);
  assert.equal(miss.query, 'smallville');
  assert.equal(guess('/30303/').query, '30303');
  assert.equal(guess('/99999/').zipMissing, true);
  assert.equal(guess('/georgia/atlanta/').query, '');
  assert.deepEqual([...guess('/wp-admin/')], []);
  assert.equal(guess('/wp-admin/').query, '');
  assert.equal(guess('/qq1/').query, '');
});

// ------------------------------------------------------------------ the built site
const has = fs.existsSync(path.join(DIST, '404.html')) && fs.existsSync(builtFile('/nf/'));

test('site: 404.html stays a real 404 (noindex, no canonical, no redirect) and passes the safety checks', { skip: !has && 'no dist/' }, () => {
  const html = fs.readFileSync(path.join(DIST, '404.html'), 'utf8');
  assert.match(html, /<meta name="robots" content="noindex,follow">/);
  assert.ok(!/rel="canonical"/.test(html), 'canonical');
  assert.ok(!/http-equiv="refresh"/i.test(html), 'meta refresh');
  for (const f of ['assets/js/notfound.js', 'assets/js/notfound-guess.js']) {
    assert.ok(!/location\.(replace|assign)|location\.href\s*=/.test(fs.readFileSync(path.join(DIST, f), 'utf8')), `${f} redirects`);
  }
  checkPage('/404.html', html, { ga4: (html.match(/data-tid="(G-[A-Z0-9]+)"/) || [])[1] || '' }); // the GA4 id this dist was built with
  const data2 = JSON.parse(html.match(/id="nf-data">(.*?)<\/script>/)[1]);
  assert.ok(data2.s.length >= 50 && data2.ch.length > 10);
  for (const [code] of data2.s) assert.ok(fs.existsSync(builtFile(`/nf/${code.toLowerCase()}.json`)), code);
  assert.ok(!fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8').includes('/404.html'), 'in the sitemap');
  assert.match(html, /<script type="module" src="\/assets\/js\/notfound\.js\?v=[0-9a-f]{10}">/);
  assert.ok(!fs.readFileSync(path.join(DIST, 'assets/js/notfound.js'), 'utf8').includes('__NFV__'));
  // The page the build writes is the one notFoundPage() makes (nothing else overwrote it).
  assert.ok(notFoundPage([], [], ROOT).main.includes('id="nf-did"'));
});

test('site: real broken addresses guess pages that exist on disk', { skip: !has && 'no dist/' }, () => {
  const html = fs.readFileSync(path.join(DIST, '404.html'), 'utf8');
  const d = JSON.parse(html.match(/id="nf-data">(.*?)<\/script>/)[1]);
  const rd = (f) => { try { return JSON.parse(fs.readFileSync(builtFile(f), 'utf8')); } catch { return null; } };
  const run = (p) => {
    const g = parseMissing(p, d.s);
    const ctx = {};
    if (g.zip) {
      const rows = rd(`data/zip/${g.zip.slice(0, 2)}.json`)?.[g.zip] || [];
      const st = [...rows].sort((a, b) => b[3] - a[3])[0]?.[0].split('/')[2];
      if (st) ctx.zip = { st: st.toUpperCase() };
    }
    const st = ctx.zip?.st || g.st;
    if (st) ctx.st = rd(`nf/${st.toLowerCase()}.json`);
    else if (g.rest.length) ctx.letters = Object.assign({}, ...[...new Set(g.cityWords.map((w) => w[0][0]))].slice(0, 3).map((l) => rd(`nf/towns/${l}.json`) || {}));
    return suggest(g, d, ctx);
  };
  // A guess is a built page, or a section of one: the #id must be on that page.
  const exists = (href) => {
    const [u, id] = href.split('#');
    if (u === '/' && !id) return true;
    const f = path.join(DIST, u, 'index.html');
    return fs.existsSync(f) && (!id || fs.readFileSync(f, 'utf8').includes(`id="${id}"`));
  };
  const cases = {
    '/georgia/atlanta-ga/': '/georgia/atlanta/', '/georiga/': '/georgia/', '/30303/': null, '/does-wallmart-take-ebt/': '/does-walmart-take-ebt/',
    '/georgia/farmers-market/': '/georgia/farmers-markets/', '/texas/new-stores/': null, '/california/los-angles/': '/california/los-angeles/',
    '/springfield/': null, '/fl/miami/': '/florida/miami/', '/abuot/': '/about/', '/georgia/fulton/': '/georgia/fulton-county/',
    '/georgia/luthersville/': '/georgia/meriwether-county/#luthersville', '/indiana/fort-wayne/': '/indiana/allen-county/',
    '/georgia/avondale-estates/': null, '/zip/30002/': null, '/georgia/farmers-markets/': null, '/texas/new-snap-retailers/': null,
  };
  for (const [p, want] of Object.entries(cases)) {
    const list = run(p);
    assert.ok(list.length, p);
    if (want) assert.equal(list[0].href, want, p);
    for (const s of list) assert.ok(exists(s.href), `${p} -> ${s.href}`);
  }
});
