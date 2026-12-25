// Change-driven build: what changed? -> pull only the changed states -> guard (abort on >5% drop) -> diff into a
// changes file -> clean -> JSON -> HTML -> sitemap (honest lastmod) -> list of changed URLs for IndexNow.
// Every page is rebuilt each run (unchanged states come from cached raw rows), so national totals stay right.
// Writes dist/ and .cache/state/ (+ .cache/raw/).
//
//   node scripts/build.mjs                 states from EBT_STATES (default GA): pull the states whose fingerprint
//                                          changed (all of them on a first run or every FULL_REFRESH_DAYS days)
//   node scripts/build.mjs --states GA,FL  these states;  --states all  every state + DC
//   node scripts/build.mjs --full          pull every state, changed or not
//   node scripts/build.mjs --offline       no calls at all: rebuild from .cache/raw/<ST>.json
//   node scripts/build.mjs --resume        pull every state, reusing files pulled in the last 24 hours
//   node scripts/build.mjs --force         skip the 5% drop guard (structural checks still run)
//   node scripts/build.mjs --date 2026-12-22   pretend the run happened on this day (tests)
//   node scripts/build.mjs --if-changed    stop early (exit 0, skip=true) when nothing needs a deploy: feed edit date
//                                          unchanged (or no state fingerprint changed), no full refresh due and no
//                                          entry aged out of the 30-day lists. Used by the scheduled workflow.
//   node scripts/build.mjs --if-changed --check   only that first check (one call), then exit: skip=true|false
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, DIST, FILE_LIMIT, MAP, ROOT, SITE, STATES, STATE_DIR, TYPES, slugify } from './lib/config.mjs';
import { cleanRows } from './lib/clean.mjs';
import { feedLastEdit, fetchState, stateFingerprints } from './lib/fetch.mjs';
import { FULL_REFRESH_DAYS, fingerprintRows, sameFingerprint, statesToPull } from './lib/fingerprint.mjs';
import { PULLED, layout } from './lib/html.mjs';
import { buildState } from './lib/model.mjs';
import * as PAGES from './lib/pages.mjs';
import { withKinds } from './lib/analytics.mjs';
import * as DEPOSIT_PAGES from './lib/deposit.mjs';
import * as SHOP_PAGES from './lib/shop.mjs';
import * as HELP_PAGES from './lib/helpline.mjs';
import { loadOnline, onlineDue } from './lib/online.mjs';
import { checkPage } from './lib/safety.mjs';
import { chainMin, chainOf } from './lib/chains.mjs';
import { cityKey } from './lib/model.mjs';
import { loadCensus } from './lib/census.mjs';
import { loadFoodAccess } from './lib/foodaccess.mjs';
import { attachMarkets, loadMarkets } from './lib/markets.mjs';
import { embedPage } from './lib/embed.mjs';
import { mapPins, writeCards } from './lib/og.mjs';
import { CHANGES_MIN, CITY_PAGE_MIN, checkBar, newCut, pickChainStates, pickIncentivePage, pickTypePages } from './lib/quality.mjs';
import { noteStats } from './lib/notes.mjs';
import { notFoundPage, writeNotFound } from './lib/notfound.mjs';
import {
  diffStores, guardDrop, loadMeta, loadPages, loadSnapshot, pruneChanges, recentChanges, saveChanges, saveMeta,
  savePages, saveSnapshot,
} from './lib/snapshot.mjs';
import { guardStates, windowMoved } from './lib/snapshot.mjs';
import { countyExtras, setRecent } from './lib/recent.mjs';
import { DATA_BASE, FILES_DIR, KEEP_SETS, SPLIT, onDataSite, treeHash } from './lib/files.mjs';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const flag = (n) => argv.includes(`--${n}`);
const log = (...a) => console.log(...a);
const P = withKinds(PAGES); // each page carries its page_type for analytics
const D = withKinds(DEPOSIT_PAGES); // deposit dates pages (page_type deposit_dates, deposit_index)
const H = withKinds(HELP_PAGES); // EBT customer service numbers (page_type ebt_help, ebt_help_index)
const S = withKinds(SHOP_PAGES); // stores that take EBT online (page_type shop_online, shop_online_index)

const want = (opt('states') || process.env.EBT_STATES || 'GA').toUpperCase();
const CODES = want === 'ALL' ? STATES.map((s) => s.code) : want.split(',').map((s) => s.trim()).filter(Boolean);
for (const c of CODES) if (!STATES.some((s) => s.code === c)) throw new Error(`Unknown state ${c}`);
const TODAY = opt('date') || new Date().toISOString().slice(0, 10);
const PULLED_TEXT = new Date(`${TODAY}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

// ------------------------------------------------------------------ 0. what changed? (change-driven, see fingerprint.mjs)
const meta = loadMeta(STATE_DIR);
const setOutput = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
const rawFile = (c) => path.join(CACHE, 'raw', `${c}.json`);
const daysSince = (d) => (d ? (Date.parse(TODAY) - Date.parse(d)) / 864e5 : Infinity);
const skip = (why) => { log(`${why}: nothing to do`); setOutput('skip', 'true'); process.exit(0); };
let sourceEdit = meta.sourceEdit || null;
let serverFp = null;                       // this run's fingerprints from the server, when asked
let toPull = new Set(CODES);               // --resume: pull all, reusing files under 24 h old
if (flag('offline')) toPull = new Set();
else if (!flag('resume')) {
  sourceEdit = await feedLastEdit().catch((e) => { log(`feed date unknown (${e.message})`); return null; });
  log(`feed data last changed ${sourceEdit ? new Date(sourceEdit).toISOString().slice(0, 10) : 'unknown'}`);
  const haveAll = CODES.every((c) => meta.counts?.[c] != null && fs.existsSync(rawFile(c)));
  const fullDue = daysSince(meta.fullAt) >= FULL_REFRESH_DAYS;
  const moved = windowMoved(STATE_DIR, meta.builtAt, TODAY);
  const sameEdit = !!sourceEdit && sourceEdit === meta.sourceEdit && haveAll;
  // The monthly read of USDA's online retailer pages (lib/online.mjs) also needs a build.
  const shopDue = onlineDue(STATE_DIR, TODAY);
  if (flag('if-changed') && sameEdit && !fullDue && !moved && !shopDue) skip(`feed unchanged since the last run (${meta.pulledAt})`);
  if (flag('check')) { log('something to do'); setOutput('skip', 'false'); process.exit(0); }
  if (sameEdit && !fullDue && !flag('full')) {
    toPull = new Set();
    log(moved ? 'feed unchanged; the 30-day lists moved on: rebuild from cached rows' : 'feed unchanged: rebuild from cached rows');
  } else {
    serverFp = await stateFingerprints().catch((e) => { log(`fingerprints unknown (${e.message}): pull every state`); return null; });
    if (flag('full') || fullDue) log(flag('full') ? 'full pull (--full)' : `full refresh (last full pull ${meta.fullAt || 'never'})`);
    else {
      const { pull, reasons } = statesToPull(CODES, meta.fingerprints, serverFp, (c) => fs.existsSync(rawFile(c)));
      for (const c of pull) log(`  ${c}: ${reasons[c]}`);
      if (!pull.length && flag('if-changed') && !moved && !onlineDue(STATE_DIR, TODAY)) skip('feed date moved but no state changed');
      toPull = new Set(pull);
      log(`${pull.length} of ${CODES.length} states changed`);
    }
  }
}
setOutput('skip', 'false');

// ------------------------------------------------------------------ 1. pull the changed states, reuse the rest
const raw = new Map();
fs.mkdirSync(path.join(CACHE, 'raw'), { recursive: true });
for (const code of CODES) {
  const f = rawFile(code);
  const fresh = fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 864e5;
  if (!toPull.has(code) || (flag('resume') && fresh)) {
    if (!fs.existsSync(f)) throw new Error(`no cached rows ${f} (run without --offline)`);
    raw.set(code, JSON.parse(fs.readFileSync(f, 'utf8')));
  } else {
    log(`pull ${code}`);
    const rows = await fetchState(code, flag('verbose') ? log : () => {});
    // The pull must give the numbers the server gave just before it. If not, the data changed during the pull
    // (the saved pre-pull fingerprint makes the next run pull this state again) or the JS terms drifted.
    if (serverFp?.[code] && !sameFingerprint(fingerprintRows(rows), serverFp[code])) log(`  ${code}: warning: rows do not match the server fingerprint`);
    fs.writeFileSync(f, JSON.stringify(rows));
    raw.set(code, rows);
  }
  log(`  ${code}: ${raw.get(code).length} rows${toPull.has(code) ? '' : ' (cached)'}`);
}
const pulled = CODES.filter((c) => toPull.has(c));
const fingerprints = { ...(meta.fingerprints || {}) };
for (const c of pulled) fingerprints[c] = serverFp?.[c] || fingerprintRows(raw.get(c));

// ------------------------------------------------------------------ 2. guard on counts
const counts = Object.fromEntries(CODES.map((c) => [c, raw.get(c).length]));
if (flag('force')) log('guard: skipped (--force)');
else { log(guardDrop(meta.counts || {}, counts)); for (const l of guardStates(meta.counts || {}, counts, pulled)) log(l); }

// ------------------------------------------------------------------ 3. clean, diff, changes file
const cleaned = new Map(CODES.map((c) => [c, cleanRows(raw.get(c))]));
const noHistory = new Set();
const added = [], removed = [];
for (const code of CODES) {
  const prev = loadSnapshot(STATE_DIR, code);
  if (!prev) { noHistory.add(code); continue; }
  const d = diffStores(prev, cleaned.get(code));
  added.push(...d.added); removed.push(...d.removed);
  log(`  ${code}: ${d.added.length} new, ${d.removed.length} removed`);
}
if (noHistory.size < CODES.length) {
  // Same-day re-run: the snapshot already holds today's pull, so merge with the file instead of emptying it.
  const f = path.join(STATE_DIR, 'changes', `${TODAY}.json`);
  const old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { added: [], removed: [] };
  const merge = (a, b) => [...new Map([...a, ...b].map((s) => [s.id, s])).values()];
  saveChanges(STATE_DIR, TODAY, merge(old.added, added), merge(old.removed, removed));
}
pruneChanges(STATE_DIR, TODAY);
const recent = recentChanges(STATE_DIR, TODAY);

// ------------------------------------------------------------------ 4. model + file budget
const staticFiles = 24 + 131 + 3 + 53 + 54; // + /ebt-customer-service/ and 53 state pages; // + /shop-online/ and up to 52 state pages; // + the deposit hub page and assets/js/deposit.js, /food-deserts/; // + /my-stores/, chain pages and the chains index (about 140 today), /restaurant-meals-program/ // assets, robots, sitemap, _headers, places.json, key file, embed.js and root pages
// Chains with CHAIN_MIN+ locations get a "Does ___ take EBT?" page, and a chain-in-state page per state where it
// clears the bar (quality.mjs pickChainStates).
function findChains(states, cut) {
  const chainMap = new Map();
  for (const st of states) for (const s of st.stores) {
    const c = chainOf(s.n, s.st);
    if (c) (chainMap.get(c) || chainMap.set(c, []).get(c)).push(s);
  }
  const list = [...chainMap].filter(([name, l]) => l.length >= chainMin(name))
    .map(([name, l]) => ({ name, slug: slugify(name), stores: l, url: `/does-${slugify(name)}-take-ebt/`, rm: l.filter((s) => s.t === 'RM').length / l.length >= 0.5 }))
    .sort((a, b) => b.stores.length - a.stores.length);
  for (const c of list) c.byState = pickChainStates(c, states, cut);
  return list;
}
function plan(cityMin) {
  const states = CODES.map((c) => buildState(c, cleaned.get(c), cityMin));
  for (const s of states) {
    s.typePages = pickTypePages(s, TYPES, s.cut);
    s.incPage = pickIncentivePage(s, s.cut);
  }
  const chainCut = newCut();
  const chains = findChains(states, chainCut);
  const chainStates = chains.reduce((n, c) => n + Object.values(c.byState).filter((x) => x.hasPage).length, 0);
  const zips = new Set(states.flatMap((s) => s.stores.map((x) => x.z.slice(0, 2)).filter(Boolean)));
  // Per state: state page, type pages, incentive page, new + stopped pages (at most), feed, county JSON + pages,
  // city pages, ZIP pages.
  const files = staticFiles + 6 + zips.size + chainStates + states.reduce((n, s) =>
    n + 1 + (D.hasDeposit(s.code) ? 1 : 0) + s.typePages.size + (s.incPage ? 1 : 0) + 2 + 1 + s.counties.length + s.counties.filter((c) => c.hasPage).length
    + s.cities.filter((c) => c.hasPage).length + s.cities.reduce((k, c) => k + c.zips.length, 0), 0);
  return { states, files, chains, chainCut };
}
let cityMin = CITY_PAGE_MIN, built;
for (;;) {
  built = plan(cityMin);
  if (built.files <= FILE_LIMIT) break;
  cityMin++;
  log(`file budget: ${built.files} files planned, raising the city page minimum to ${cityMin} stores`);
}
const { states, chains } = built;
log(`plan: ${built.files} files, city pages need ${cityMin}+ stores`);

// Recent changes per state, county names resolved for display.
const changes = new Map(CODES.map((c) => [c, {
  added: recent.added.filter((s) => s.st === c),
  removed: recent.removed.filter((s) => s.st === c),
}]));
// Quality bar: what each threshold cut (quality.mjs). A state's new / stopped list below CHANGES_MIN is a
// section of the national page instead of its own page.
const cut = { ...built.chainCut };
for (const st of states) {
  for (const k of Object.keys(cut)) cut[k] += st.cut[k] || 0;
  const ch = changes.get(st.code);
  st.changePages = { added: ch.added.length >= CHANGES_MIN, removed: ch.removed.length >= CHANGES_MIN };
  cut.changesThin += (ch.added.length && !st.changePages.added) + (ch.removed.length && !st.changePages.removed);
}
for (const st of states) st.cityByKey = new Map(st.cities.map((c) => [c.key, c]));
const census = await loadCensus(STATE_DIR, TODAY, log);
const foodAccess = await loadFoodAccess(STATE_DIR, TODAY, { offline: flag('offline'), log });
const online = await loadOnline(STATE_DIR, CACHE, TODAY, { offline: flag('offline'), log });
const markets = await loadMarkets(STATE_DIR, TODAY, { offline: flag('offline'), log });
log(`farmers markets: ${attachMarkets(states, markets, TODAY)} cards get directory details`);
setRecent(recent, states); // "New: added" badges, stop dates and nearest alternatives (lib/recent.mjs)
const ctx = { online, census, foodAccess, changes, recentFrom: recent.from, firstPull: noHistory.size === CODES.length, chains, states, stateBy: new Map(states.map((s) => [s.code, s])) };

// ------------------------------------------------------------------ 5. render pages
const pages = [];
pages.push(P.homePage(states, ctx), P.aboutPage(), P.incentivesNational(states, ctx), P.rmpNational(states, ctx));
pages.push(P.changesNational('added', states, ctx), P.changesNational('removed', states, ctx));
pages.push(P.chainsIndex(chains, online, states), P.myStoresPage(), P.cardSafetyPage(), P.partnersPage());
// EBT deposit dates (lib/deposit.mjs, data from official state pages only): a hub and one page per state with data.
const depositStates = new Set(states.filter((s) => D.hasDeposit(s.code)).map((s) => s.code));
pages.push(D.depositIndex(states));
// Stores that take EBT online (lib/shop.mjs, USDA's lists read monthly by lib/online.mjs): none without a list.
if (online) pages.push(S.shopIndex(states, online));
pages.push(H.helplineIndex(states));
const helpStates = new Set(states.filter((s) => H.hasHelp(s.code)).map((s) => s.code));
const foodDeserts = P.foodDesertsPage(states, ctx); // null without the food access file
if (foodDeserts) pages.push(foodDeserts);
for (const c of chains) pages.push(P.chainPage(c, ctx));
for (const st of states) {
  const sctx = { ...ctx, firstPull: noHistory.has(st.code) };
  pages.push(P.statePage(st, sctx));
  if (depositStates.has(st.code)) pages.push(D.depositPage(st, depositStates, TODAY));
  if (helpStates.has(st.code)) pages.push(H.helplinePage(st, helpStates));
  if (S.hasShop(online, st.code)) pages.push(S.shopPage(st, online));
  for (const c of st.counties) if (c.hasPage) pages.push(P.countyPage(c, st, sctx));
  for (const c of st.cities) if (c.hasPage) pages.push(P.cityPage(c, st, sctx));
  for (const c of st.cities) for (const z of c.zips) pages.push(P.zipPage(z, c, st));
  for (const t of TYPES) if (t.slug && st.typePages.has(t.code)) pages.push(P.typePage(t, st, sctx));
  if (st.incPage) pages.push(P.incentivePage(st, sctx));
  for (const c of chains) if (c.byState[st.code]?.hasPage) pages.push(P.chainStatePage(c, st, sctx));
  if (st.changePages.added) pages.push(P.changesPage('added', st, changes.get(st.code).added, sctx));
  if (st.changePages.removed) pages.push(P.changesPage('removed', st, changes.get(st.code).removed, sctx));
}
// The smart 404 (lib/notfound.mjs) is made from the final page list, so its guesses point only at built pages.
pages.push(notFoundPage(pages, states, ROOT));
checkBar(pages);
const seen = new Set();
for (const p of pages) {
  if (seen.has(p.path)) throw new Error(`Two pages want ${p.path}`);
  seen.add(p.path);
}

// ------------------------------------------------------------------ 6. write dist
fs.rmSync(DIST, { recursive: true, force: true });
fs.rmSync(FILES_DIR, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
const writeIn = (dir) => (rel, body) => {
  const f = path.join(dir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
};
const write = writeIn(DIST);
// Data site (lib/files.mjs, CLAUDE.md "Data site"): /data/ and /nf/ go to dist-files/<ver>/ (written to _new/ first,
// renamed once their hash is known), /og/ to dist-files/og/. With DATA_BASE=/ everything stays in dist/ as before.
const SET_NEW = path.join(FILES_DIR, '_new');
const writeData = SPLIT ? writeIn(SET_NEW) : write;
const writeAny = (rel, body) => (onDataSite(rel) ? writeData : write)(rel, body);

// Assets, with a version stamp for cache busting.
const assetFiles = ['assets/css/site.css', 'assets/js/site.js', 'assets/js/ga.js', 'assets/js/deposit.js', 'assets/favicon.ico', 'assets/icons/favicon-16.png', 'assets/icons/favicon-32.png', 'assets/icons/favicon-96.png', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/maskable-512.png', 'assets/icons/apple-touch-icon.png', 'assets/sw.js'];
// Maps: loaded only when a visitor opens a map (site.js imports map.js, which loads Leaflet). Tile settings from config.
// Chain-in-state pages only: the "Near you right now" panel (pages.mjs chainStatePage stamps __ASSETV__).
assetFiles.push('assets/js/chainnear.js');
// Distance, badges on cards drawn in the browser, My stores alternatives: site.js imports near.js only when needed.
assetFiles.push('assets/js/near.js');
assetFiles.push('assets/js/mapapp.js', 'assets/js/map.js', 'assets/css/map.css', 'assets/vendor/leaflet/leaflet.js', 'assets/vendor/leaflet/leaflet.css', 'assets/vendor/leaflet/LICENSE');
assetFiles.push('assets/js/statemap.js'); // home tile map tooltips, imported by site.js on the home page only
assetFiles.push('assets/js/home.js', 'assets/js/chainsnear.js'); // home "Near <county>" box, imported by the home page's loader only with a saved location
const assetV = crypto.createHash('sha1').update(assetFiles.map((f) => fs.readFileSync(path.join(ROOT, f))).join('') + JSON.stringify(MAP)).digest('hex').slice(0, 10);
// The version shown as the header watermark and in the footer: build day plus the asset hash, so a stale copy is easy to spot.
const APP_VERSION = `${TODAY.replaceAll('-', '.')}.${assetV.slice(0, 4)}`;
const assetBody = (f) => (f === 'assets/js/map.js' ? fs.readFileSync(path.join(ROOT, f), 'utf8').replace('__MAP_CONFIG__', JSON.stringify(MAP)) : fs.readFileSync(path.join(ROOT, f)));
for (const f of assetFiles) if (f !== 'assets/sw.js') write(f, assetBody(f));
// PWA: service worker at the root (so it covers every page) and the web app manifest.
write('sw.js', fs.readFileSync(path.join(ROOT, 'assets/sw.js'), 'utf8').replaceAll('__VERSION__', assetV).replaceAll('__DATA_ORIGIN__', SPLIT ? new URL(DATA_BASE).origin : ''));
write('manifest.webmanifest', JSON.stringify({
  name: 'EBTNearby: stores that take EBT', short_name: 'EBTNearby', description: `Find stores that accept SNAP EBT near you. ${SITE.disclaimer}`,
  start_url: '/?source=app', scope: '/', display: 'standalone', orientation: 'portrait',
  background_color: '#f2f2f7', theme_color: '#1d4b3c', categories: ['food', 'shopping', 'utilities'],
  icons: [
    { src: '/assets/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/assets/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/assets/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}));

// Share cards (lib/og.mjs): one 1200x630 PNG per page under /og/, drawn in worker threads; sets p.share.
const og = await writeCards(pages, {
  total: states.reduce((n, s) => n + s.stores.length, 0), pins: mapPins(states, chains),
  date: new Date(`${TODAY}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
}, SPLIT ? FILES_DIR : DIST);

// Client JSON: one file per county (store details for the pop-up and ZIP search), a places index and ZIP shards.
// `fm`: farmers market directory details by store id, only in counties that have any (lib/markets.mjs).
const marketExtras = (c) => { const fm = Object.fromEntries(c.stores.filter((s) => s.fm).map((s) => [s.id, s.fm])); return Object.keys(fm).length ? { fm } : {}; };
const FIELDS = ['id', 'n', 'a', 'ci', 'z', 'z4', 't', 'lat', 'lon', 'inc', 'g', 'p'];
const zipIndex = new Map();
const places = { v: 1, f: { s: ['code', 'name', 'url', 'n'], c: ['label', 'st', 'url', 'n', 'lat', 'lon', 'json'], t: ['name', 'st', 'url', 'n'] }, s: [], c: [], t: [] };
const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
for (const st of states) {
  places.s.push([st.code, st.name, st.url, st.stores.length]);
  for (const c of st.counties) {
    writeData(c.json.slice(1), JSON.stringify({ st: st.code, county: c.label, url: c.url, f: FIELDS, r: c.stores.map((s) => FIELDS.map((k) => s[k])), ...countyExtras(c, changes.get(st.code).removed), ...marketExtras(c) }));
    places.c.push([c.label, st.code, c.url, c.stores.length, r3(c.lat), r3(c.lon), c.json]);
    const perZip = new Map();
    for (const s of c.stores) if (s.z) perZip.set(s.z, (perZip.get(s.z) || 0) + 1);
    for (const [z, n] of perZip) {
      const shard = z.slice(0, 2);
      if (!zipIndex.has(shard)) zipIndex.set(shard, {});
      (zipIndex.get(shard)[z] ||= []).push([c.json, c.url, `${c.label}, ${st.code}`, n]);
    }
  }
  for (const city of st.cities) places.t.push([city.name, st.code, city.url, city.stores.length]);
}
writeData('data/places.json', JSON.stringify(places));
// Small county index for "near me" on every page: [lat, lon, json, label, state, url].
writeData('data/counties.json', JSON.stringify(places.c.filter((c) => c[4] != null).map(([label, st, url, , lat, lon, json]) => [lat, lon, json, label, st, url])));
// Chains in each state for the "Your area" box and /chains/ when a location is saved (owner 2026-12-25): per state
// code, up to 10 chains with locations there, most first: [name, url (chain-in-state page, else chain page), count].
{
  const byState = {};
  for (const c of chains) {
    const n = {};
    for (const s of c.stores) n[s.st] = (n[s.st] || 0) + 1;
    for (const [st, count] of Object.entries(n)) (byState[st] ||= []).push([c.name, c.byState?.[st]?.hasPage ? c.byState[st].url : c.url, count]);
  }
  for (const st of Object.keys(byState)) byState[st] = byState[st].sort((a, b) => b[2] - a[2] || a[0].localeCompare(b[0])).slice(0, 10);
  writeData('data/chains-by-state.json', JSON.stringify(byState));
}
for (const [shard, m] of zipIndex) writeData(`data/zip/${shard}.json`, JSON.stringify(m));

log(writeNotFound(writeAny, pages, states, ROOT, chains));
// The data set's version: a hash of its files, so pages built from it read exactly it (data-files on <html>).
let ver = '';
if (SPLIT) {
  ver = `d${treeHash([path.join(SET_NEW, 'data'), path.join(SET_NEW, 'nf')])}`;
  fs.renameSync(SET_NEW, path.join(FILES_DIR, ver));
}
const filesBase = SPLIT ? `${DATA_BASE}${ver}/` : '/';

const oldPages = loadPages(STATE_DIR);
const newPages = {};
const changed = [];
const beacon = process.env.CF_BEACON_TOKEN || '';
const ga4 = process.env.GA4_ID || '';
if (ga4 && !/^G-[A-Z0-9]{4,20}$/.test(ga4)) throw new Error('GA4_ID must look like G-XXXXXXX');
for (const p of pages) {
  const hash = crypto.createHash('sha1').update(`${p.title}\n${p.description}\n${JSON.stringify(p.hero || {})}\n${p.main}\n${p.aside || ''}\n${p.after || ''}`).digest('hex').slice(0, 16);
  const html = layout({ ...p, assetV, beacon, ga4, appVersion: APP_VERSION, files: filesBase }).replaceAll(PULLED, PULLED_TEXT).replaceAll('__ASSETV__', assetV);
  checkPage(p.path, html, { ga4 });
  write(p.path.endsWith('/') ? `${p.path}index.html` : p.path, html);
  if (p.noindex) continue;
  const prev = oldPages[p.path];
  const lastmod = prev && prev.h === hash ? prev.lastmod : TODAY;
  newPages[p.path] = { h: hash, lastmod };
  if (lastmod === TODAY && !(prev && prev.lastmod === TODAY && prev.h === hash)) changed.push(SITE.origin + p.path);
}



// Embed box for partner sites (noindex, may be framed): /embed/?zip=30303
{ const html = embedPage(assetV, ga4, filesBase); checkPage('/embed/', html, { ga4, embed: true }); write('embed/index.html', html); }
// The partner widget: <script src="https://ebtnearby.com/embed.js" data-zip="30303" async> inserts that box in an
// iframe sized to its content, with a "Powered by EBTNearby" link (assets/js/embed.js; not versioned, partners
// link the bare address).
write('embed.js', fs.readFileSync(path.join(ROOT, 'assets/js/embed.js')));

// RSS per state: new and removed stores of the last 30 days.
const xmlEsc = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
for (const st of states) {
  const ch = changes.get(st.code);
  const items = [...ch.added.map((s) => ['New', s, `${st.url}new-snap-retailers/`]), ...ch.removed.map((s) => ['Stopped taking SNAP', s, `${st.url}stopped-accepting-snap/`])]
    .sort((a, b) => b[1].seen.localeCompare(a[1].seen)).slice(0, 200);
  write(`${st.slug}/feed.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${xmlEsc(`EBT stores in ${st.name}: new and closed`)}</title><link>${SITE.origin}${st.url}</link><description>${xmlEsc(`Stores that started or stopped accepting SNAP EBT in ${st.name}, from USDA data, updated when USDA updates its list. ${SITE.disclaimer}`)}</description><language>en-us</language>
${items.map(([what, s, link]) => `<item><title>${xmlEsc(`${what}: ${s.n}, ${s.ci}`)}</title><link>${SITE.origin}${link}</link><guid isPermaLink="false">${what === 'New' ? 'add' : 'rem'}-${s.id}-${s.seen}</guid><pubDate>${new Date(`${s.seen}T12:00:00Z`).toUTCString()}</pubDate></item>`).join('\n')}
</channel></rss>
`);
}

// Sitemap with honest lastmod, robots, Cloudflare headers, IndexNow key file.
const urls = Object.entries(newPages).sort(([a], [b]) => a.localeCompare(b));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
  .map(([u, v]) => `<url><loc>${SITE.origin}${u}</loc><lastmod>${v.lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`);
write('favicon.ico', fs.readFileSync(path.join(ROOT, 'assets/favicon.ico'))); // owner's leaf logo, for browsers and bots that ask for /favicon.ico
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE.origin}/sitemap.xml\n`);
write('_headers', [
  '/*', '  X-Content-Type-Options: nosniff', '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Permissions-Policy: geolocation=(self), camera=(), microphone=(), payment=()', '  X-Frame-Options: DENY',
  '/assets/*', '  Cache-Control: public, max-age=31536000, immutable',
  '/sw.js', '  Cache-Control: no-cache',
  '/embed/*', '  ! X-Frame-Options', '  Content-Security-Policy: frame-ancestors *',
  '/manifest.webmanifest', '  Content-Type: application/manifest+json',
  '',
].join('\n'));
const key = process.env.INDEXNOW_KEY || '';
if (key) {
  if (!/^[a-zA-Z0-9-]{8,128}$/.test(key)) throw new Error('INDEXNOW_KEY must be 8 to 128 letters, digits or dashes');
  write(`${key}.txt`, key);
}

// File budget, measured on disk.
// Share cards (dist/og/) are counted apart: the 20,000 cap is a leftover of the Cloudflare plan (GitHub Pages has
// no file cap; size is what counts, see the workflow's 950 MB check), and they must never push the planner to
// cut city pages.
let fileCount = 0;
(function count(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? (d === DIST && e.name === 'og' ? 0 : count(path.join(d, e.name))) : fileCount++; })(DIST);
if (fileCount > 20000) throw new Error(`dist has ${fileCount} files: over Cloudflare Pages' 20,000 limit`);

// What the workflow publishes to the data site (lib/files.mjs): tag = build day + hash of this data set and the
// cards, so a run that changed nothing there reuses the release the data site already serves.
let filesLine = 'data site: off (DATA_BASE=/), /data/, /nf/ and /og/ are in dist/';
if (SPLIT) {
  const mb = (d) => { let n = 0; (function walk(x) { for (const e of fs.readdirSync(x, { withFileTypes: true })) e.isDirectory() ? walk(path.join(x, e.name)) : (n += fs.statSync(path.join(x, e.name)).size); })(d); return n / 1e6; };
  const setMB = mb(path.join(FILES_DIR, ver)), ogMB = mb(path.join(FILES_DIR, 'og'));
  const tag = `files-${TODAY.replaceAll('-', '')}-${treeHash([path.join(FILES_DIR, ver), path.join(FILES_DIR, 'og')], 8)}`;
  fs.writeFileSync(path.join(FILES_DIR, 'files.json'), JSON.stringify({ tag, ver, base: DATA_BASE, set: setMB, og: ogMB, keep: KEEP_SETS }));
  filesLine = `data site ${DATA_BASE}: ${tag}, set ${ver} ${setMB.toFixed(1)} MB (data + nf), cards ${ogMB.toFixed(1)} MB; `
    + `about ${(ogMB + KEEP_SETS * setMB).toFixed(0)} MB served with ${KEEP_SETS} sets`;
}

// ------------------------------------------------------------------ 7. save state for the next run
for (const code of CODES) saveSnapshot(STATE_DIR, code, cleaned.get(code).map(({ countySlug, ...s }) => s));
saveMeta(STATE_DIR, { pulledAt: TODAY, builtAt: TODAY, fullAt: pulled.length === CODES.length ? TODAY : meta.fullAt || null, sourceEdit, counts: { ...(meta.counts || {}), ...counts }, fingerprints, pulled, cityMin });
savePages(STATE_DIR, newPages);
fs.writeFileSync(path.join(CACHE, 'changed-urls.json'), JSON.stringify(changed));

const ns = noteStats();
log(`cut: ${JSON.stringify(cut)}`);
const kinds = {};
for (const p of pages) { const k = p.bar?.kind || 'other'; kinds[k] = (kinds[k] || 0) + 1; }
log(`pages by kind: ${JSON.stringify(kinds)}`);
log(`place notes: ${ns.paragraphs} distinct paragraphs, ${ns.shapes} shapes over ${ns.pages} pages`);
log(`indexable: ${pages.filter((p) => !p.noindex).length} pages in the sitemap, ${pages.filter((p) => p.noindex).length} noindex`);
log(filesLine);
log(`share cards (${SPLIT ? 'dist-files/og/' : 'dist/og/, not in the file count'}): ${og.cards} drawn, ${og.maps} with a map (${og.mb.toFixed(1)} MB, ${og.seconds.toFixed(1)} s on ${og.threads} threads), ${og.shared} share their state's card`);
log(`built ${pages.length} pages, ${fileCount} files in dist/; ${changed.length} new or changed URLs; `
  + `${added.length} stores added, ${removed.length} removed since the last run`);
