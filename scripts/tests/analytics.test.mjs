// Analytics and consent (CLAUDE.md "Analytics and consent"): the browser sender assets/js/ga.js run in a small
// fake browser (node:vm), the build-time checks in safety.mjs, the page context, and the events table.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { ROOT } from '../lib/config.mjs';
import { layout } from '../lib/html.mjs';
import { checkAnalytics, checkPage } from '../lib/safety.mjs';
import { embedSender, gaHead, pageContext, withKinds } from '../lib/analytics.mjs';
import { embedPage } from '../lib/embed.mjs';

const GA = fs.readFileSync(path.join(ROOT, 'assets/js/ga.js'), 'utf8');
const SITE_JS = fs.readFileSync(path.join(ROOT, 'assets/js/site.js'), 'utf8');
const TID = 'G-TEST1234';

/** Runs ga.js in a fake page. Returns the hits it sent (as URLSearchParams), the cookie jar and the window. */
function browser({ owner = false, tz = 'America/New_York', saved = null, ua = 'Mozilla/5.0 (iPhone) Safari/604.1', webdriver = false, page = { page_type: 'county', page_state: 'GA' } } = {}) {
  const hits = [], jar = new Map(), ls = new Map([...(saved ? [['ebtn-consent', saved]] : []), ...(owner ? [['ebtn-owner', '1']] : [])]), on = {};
  const listen = (k, f) => { (on[k] ||= []).push(f); };
  const el = () => ({ setAttribute() {}, addEventListener: listen, querySelector: () => ({ focus() {} }), remove() { body.kids.pop(); }, dataset: {} });
  const body = { kids: [], append(x) { this.kids.push(x); }, classList: { add() {}, remove() {} } };
  const document = {
    currentScript: { dataset: { tid: TID, page: JSON.stringify(page) } }, visibilityState: 'visible', title: 'Stores', referrer: '',
    get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join('; '); },
    set cookie(s) { const [kv, ...attrs] = s.split(';'); const [k, v] = kv.split('='); if (attrs.some((a) => a.trim() === 'max-age=0')) jar.delete(k); else jar.set(k, v); },
    addEventListener: listen, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, createElement: el, body,
  };
  const ctx = {
    document, location: { href: 'https://ebtnearby.com/georgia/fulton-county/?q=4111111111111111&utm_source=share', hostname: 'ebtnearby.com', origin: 'https://ebtnearby.com', pathname: '/georgia/fulton-county/' },
    navigator: { userAgent: ua, webdriver, language: 'en-US', onLine: true, sendBeacon: (u) => { hits.push(new URL(u).searchParams); return true; } },
    screen: { width: 390, height: 844 }, localStorage: { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) },
    matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener: listen, removeEventListener() {},
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: tz }) }) }, URL, URLSearchParams, fetch: async () => {}, scrollY: 0, innerHeight: 800,
  };
  ctx.window = ctx;
  vm.runInNewContext(GA, ctx);
  return { hits, jar, ls, win: ctx, track: ctx.ebtnTrack, banner: () => body.kids.length };
}

test('mask: card numbers, phones, emails and PINs never leave; a 5-digit ZIP may', () => {
  const { mask } = browser().track;
  for (const card of ['4111 1111 1111 1111', '4111-1111-1111-1111', '4111111111111111', '5077 1234 5678 9012 345', '5077-1234-5678-9012-345', '6274851234567890123'])
    assert.equal(mask(card, 'search_term'), '[number]', card), assert.equal(mask(`card ${card} balance`), 'card [number] balance', card);
  assert.equal(mask('(404) 555-1234'), '[number]');
  assert.equal(mask('+1 404.555.1234'), '[number]');
  assert.equal(mask('case 123456'), 'case [number]');
  assert.equal(mask('me.you+x@mail.example.com wrote'), '[email] wrote');
  assert.equal(mask('30303', 'search_term'), '30303');
  assert.equal(mask('atlanta 30303', 'search_term'), 'atlanta 30303');
  assert.equal(mask('1234', 'search_term'), '[number]', 'a PIN-like query is masked');
  assert.equal(mask('my pin 1234', 'search_term'), 'my pin [number]');
  assert.equal(mask('3030', 'search_term'), '[number]', 'part of a ZIP is masked too (could be a PIN)');
  assert.equal(mask('30303-1234', 'search_term'), '[number]', 'ZIP+4 is 9 digits');
  assert.equal(mask('Fulton County'), 'Fulton County');
  assert.equal(mask('DOLLAR GENERAL 4371'), 'DOLLAR GENERAL 4371', 'store numbers in page text stay');
  assert.equal(mask('x'.repeat(150)).length, 100);
});

test('needsConsent: EEA, UK, Switzerland and unknown time zones are asked', () => {
  const { needsConsent } = browser().track;
  for (const tz of ['Europe/Berlin', 'Europe/London', 'Europe/Zurich', 'Europe/Dublin', 'Atlantic/Canary', 'Atlantic/Reykjavik', 'Asia/Nicosia', 'Indian/Reunion', 'America/Martinique', '', null])
    assert.equal(needsConsent(tz), true, String(tz));
  for (const tz of ['America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Pacific/Honolulu', 'Pacific/Guam', 'America/St_Thomas', 'America/Puerto_Rico', 'Asia/Tokyo'])
    assert.equal(needsConsent(tz), false, tz);
});

test('event parameters: numbers, masked text, no coordinates, search kind added', () => {
  const { params } = browser().track;
  const p = params('x', { results: 3, near_me: true, search_term: '4111 1111 1111 1111', record_id: '1234567', lat: 33.7, lon: -84.4, coords: '1,2', latitude: 1, empty: '', none: null });
  assert.deepEqual(JSON.parse(JSON.stringify(p)), {
    'ep.page_type': 'county', 'epn.results': '3', 'ep.near_me': 'yes', 'ep.search_term': '[number]', 'ep.record_id': '1234567',
    'ep.query_kind': 'number', 'epn.query_length': '19',
  });
  assert.equal(params('search', { search_term: '30303' })['ep.query_kind'], 'zip');
  assert.equal(params('search', { search_term: 'Macon' })['ep.query_kind'], 'place');
});

test('US visitor: sees the cookie banner (owner 2026-12-22) but is counted at once; page address without its query; no ads signals', () => {
  const b = browser();
  assert.equal(b.track.consent(), 'granted');
  assert.equal(b.banner(), 1, 'the banner shows on every first visit, US included');
  assert.equal(browser({ saved: 'granted' }).banner(), 0, 'no banner once a choice is saved');
  assert.equal(b.hits.length, 1);
  const h = b.hits[0];
  assert.equal(h.get('en'), 'page_view');
  assert.equal(h.get('tid'), TID);
  assert.equal(h.get('dl'), 'https://ebtnearby.com/georgia/fulton-county/?utm_source=share', 'query string dropped except utm');
  assert.equal(h.get('ep.page_state'), 'GA');
  assert.equal(h.get('npa'), '1');
  assert.equal(h.get('gcs'), 'G101');
  assert.ok(b.jar.has('_ga') && b.jar.has('_ga_TEST1234'));
  assert.equal(b.win.track, b.track, 'window.track is the tracker');
  b.track('ui_click', { click_text: 'Atlanta' });
  assert.equal(b.hits[1].get('en'), 'ui_click');
});

test('Europe: nothing sent and no cookie before Accept; Accept sends the queue; Decline drops it', () => {
  const a = browser({ tz: 'Europe/Berlin' });
  assert.equal(a.track.consent(), 'ask');
  assert.equal(a.banner(), 1);
  a.track('ui_click', { click_text: 'Fulton County' });
  assert.equal(a.hits.length, 0);
  assert.equal(a.jar.size, 0);
  a.track.setConsent('granted', 'banner');
  assert.deepEqual(a.hits.map((h) => h.get('en')), ['page_view', 'ui_click', 'consent_choice']);
  assert.equal(a.ls.get('ebtn-consent'), 'granted');

  const d = browser({ tz: 'Europe/London' });
  d.track('ui_click', {});
  d.track.setConsent('denied', 'banner');
  d.track('ui_click', {});
  assert.equal(d.hits.length, 0);
  assert.equal(d.jar.size, 0);
  assert.equal(d.ls.get('ebtn-consent'), 'denied');
});

test('a saved choice wins; Decline later deletes the cookies; bots are never counted', () => {
  assert.equal(browser({ tz: 'Europe/Paris', saved: 'granted' }).hits.length, 1);
  const no = browser({ saved: 'denied' });
  assert.equal(no.hits.length, 0);
  assert.equal(no.banner(), 0);
  const us = browser();
  assert.ok(us.jar.size);
  us.track.setConsent('denied', 'settings');
  assert.equal(us.jar.size, 0, 'cookies deleted');
  us.track('ui_click', {});
  assert.equal(us.hits.length, 1, 'only the page view from before');
  for (const o of [{ webdriver: true }, { ua: 'Mozilla/5.0 HeadlessChrome/131' }, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }, { ua: 'Chrome-Lighthouse' }]) {
    const b = browser({ ...o, tz: 'Europe/Berlin' });
    assert.equal(b.hits.length + b.banner(), 0, JSON.stringify(o));
  }
});

test('ga.js never reads the location, and site.js never passes coordinates to track()', () => {
  assert.ok(!/geolocation|\.coords\b/.test(GA), 'ga.js touches the location');
  assert.ok(!/googletagmanager|gtag\(/.test(GA + SITE_JS));
  for (const m of SITE_JS.matchAll(/\btrack\(('[a-z_]+'|on \?[^,]+),([^;]*?)\);/g))
    assert.ok(!/\blat\b|\blon\b|coords|\bme\b|\bpos\b|\.d\b|toFixed/.test(m[2]), `track(${m[1]}) passes a position: ${m[2]}`);
});

test('page context: type, state, county, city, ZIP, kind', () => {
  assert.deepEqual(pageContext('/georgia/fulton-county/', 'county'), { page_type: 'county', page_state: 'GA', page_county: 'fulton-county' });
  assert.deepEqual(pageContext('/texas/houston/77002/', 'zip'), { page_type: 'zip', page_state: 'TX', page_city: 'houston', page_zip: '77002' });
  assert.deepEqual(pageContext('/georgia/supermarkets/', 'type'), { page_type: 'type', page_state: 'GA', page_kind: 'supermarkets' });
  assert.deepEqual(pageContext('/does-aldi-take-ebt/', 'chain'), { page_type: 'chain', page_kind: 'aldi' });
  const P = withKinds({ countyPage: () => ({ path: '/a/b/' }), changesPage: () => ({ path: '/a/n/' }), somethingNewPage: () => ({ path: '/x/' }), helper: () => 3 });
  assert.equal(P.countyPage().kind, 'county');
  assert.equal(P.changesPage('added').kind, 'new');
  assert.equal(P.changesPage('removed').kind, 'stopped');
  assert.equal(P.somethingNewPage().kind, 'something_new');
  assert.equal(P.helper(), 3);
});

test('safety: Google tag scripts and other trackers fail the build; GA4 on needs the sender and Cookie settings', () => {
  const page = (ga4) => layout({ title: 'T', description: 'D', path: '/georgia/', main: '<h1>T</h1>', ga4, assetV: 'v1', kind: 'state' });
  checkPage('/georgia/', page(TID), { ga4: TID });
  checkPage('/georgia/', page(''), { ga4: '' });
  const ok = page(TID);
  assert.throws(() => checkAnalytics('/', ok.replace('</head>', '<script async src="https://www.googletagmanager.com/gtag/js?id=G-X"></script></head>'), { ga4: TID }), /googletagmanager/);
  assert.throws(() => checkAnalytics('/', ok.replace('</head>', '<script>gtag(\'config\',\'G-X\')</script></head>'), { ga4: TID }), /gtag/);
  assert.throws(() => checkAnalytics('/', ok.replace('</head>', '<script src="https://cdn.example.com/x.js"></script></head>'), { ga4: TID }), /outside script/);
  assert.throws(() => checkAnalytics('/', ok.replace('</head>', '<script src="https://www.clarity.ms/tag/x"></script></head>'), { ga4: TID }), /clarity/);
  assert.throws(() => checkAnalytics('/', ok.replace(gaHead({ ga4: TID, assetV: 'v1', path: '/georgia/', kind: 'state' }), ''), { ga4: TID }), /sender ga\.js is missing/);
  assert.throws(() => checkAnalytics('/', ok.replace('data-cookie-settings', ''), { ga4: TID }), /Cookie settings/);
  assert.throws(() => checkAnalytics('/', ok, { ga4: 'G-OTHER99' }), /build uses/);
  assert.throws(() => checkAnalytics('/', ok, { ga4: '' }), /GA4 is off/);
  checkAnalytics('/', ok.replace('</body>', '<script defer src="https://static.cloudflareinsights.com/beacon.min.js"></script></body>'), { ga4: TID });
  checkPage('/embed/', embedPage('v1', TID), { ga4: TID, embed: true });
  assert.ok(!embedSender(TID).includes('document.cookie'));
  assert.throws(() => checkAnalytics('/embed/', embedPage('v1', ''), { ga4: TID, embed: true }), /embed sender missing/);
});

test('every analytics event in code is in the CLAUDE.md table, and every row is sent', () => {
  const files = [];
  for (const d of ['assets/js', 'scripts/lib']) for (const f of fs.readdirSync(path.join(ROOT, d))) if (/\.(m?js)$/.test(f)) files.push(path.join(d, f));
  const inCode = new Map();
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/\b(?:track|send|ebtnTrack)\((?!en\b)([^{\n]{0,80})/g)) {
      const head = m[1].includes("',") ? m[1].slice(0, m[1].indexOf("',") + 1) : m[1];
      for (const [, name] of head.matchAll(/'([a-z][a-z0-9_]*)'/g)) (inCode.get(name) || inCode.set(name, new Set()).get(name)).add(f);
    }
  }
  const md = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  const start = md.indexOf('### Analytics events');
  assert.ok(start >= 0, 'CLAUDE.md has no "### Analytics events" section');
  const lines = md.slice(start).split('\n').slice(1);
  const first = lines.findIndex((l) => l.startsWith('|'));
  const rows = lines.slice(first, lines.findIndex((l, i) => i > first && !l.startsWith('|'))).slice(2);
  const inDoc = new Set();
  for (const row of rows) for (const [, name] of row.split('|')[1].matchAll(/`([a-z][a-z0-9_]*)`/g)) inDoc.add(name);
  const missing = [...inCode].filter(([n]) => !inDoc.has(n)).map(([n, w]) => `${n} (${[...w].join(', ')})`);
  assert.deepEqual(missing, [], 'sent but not in CLAUDE.md "Analytics events"');
  assert.deepEqual([...inDoc].filter((n) => !inCode.has(n)), [], 'in the table but no code sends it');
  assert.ok(inCode.size >= 30, `only ${inCode.size} events found: the scan is broken`);
});

test('owner switch: ?owner-gradi-7429 saves the flag and ga.js is never added; =off removes it', () => {
  const code = gaHead({ ga4: TID, assetV: 'v1', path: '/georgia/', kind: 'state' }).replace(/^<script>|<\/script>$/g, '');
  const ls = new Map();
  const run = (search, hostname = 'ebtnearby.com') => {
    const added = [];
    const ctx = { location: { search, hostname }, URLSearchParams, localStorage: { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, v), removeItem: (k) => ls.delete(k) },
      document: { createElement: () => ({ dataset: {} }), head: { appendChild: (s) => added.push(s) } } };
    ctx.window = ctx;
    vm.runInNewContext(code, ctx);
    return added;
  };
  assert.equal(run('').length, 1, 'visitors get ga.js');
  assert.equal(run('', 'localhost').length, 0, 'localhost previews never load ga.js');
  assert.equal(run('').at(0).dataset.tid, TID);
  assert.equal(run('?owner-gradi-7429').length, 0, 'owner visit');
  assert.equal(ls.get('ebtn-owner'), '1');
  assert.equal(run('').length, 0, 'flag remembered');
  assert.equal(run('?owner-gradi-7429=off').length, 1, 'off loads it again');
  assert.ok(!ls.has('ebtn-owner'));
  assert.ok(embedSender(TID).includes("localStorage.getItem('ebtn-owner')"), 'embed box skips the owner too');
  assert.ok(browser({ saved: 'granted' }).hits.length > 0, 'ga.js counts a visitor');
  const o = browser({ saved: 'granted', owner: true });
  assert.equal(o.hits.length, 0, 'ga.js itself sends nothing for the owner (a page cached before the loader)');
  assert.equal(o.track, undefined);
});
