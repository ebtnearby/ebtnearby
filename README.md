# EBTNearby

A pure static site (HTML, CSS, vanilla JS, JSON) on GitHub Pages that shows where SNAP EBT is accepted.
A GitHub Action checks the public USDA SNAP retailer data every 6 hours and, when it changed, pulls only the
states that changed and rebuilds the static files with Node.js. No server, no database, no framework, no npm dependencies, no AI.

**Not affiliated with USDA or any state agency.** The site never collects EBT card numbers, PINs or balances.

## Commands (Node 22+)

    node scripts/build.mjs                  # live pull of EBT_STATES (default GA), writes dist/
    node scripts/build.mjs --states all     # every state + DC: pulls only states that changed (1 s apart)
    node scripts/build.mjs --states all --full   # pull every state (about 325 API calls)
    node scripts/build.mjs --offline        # rebuild from .cache/raw without pulling
    node scripts/serve.mjs                  # preview dist/ at http://localhost:8080/
    node scripts/test.mjs                   # unit tests, plus site checks when dist/ exists

## Update pipeline (scripts/build.mjs, change-driven)

0. Check the layer's edit date (one call). Unchanged: stop, nothing deploys.
1. Changed: one grouped statistics call fingerprints every state (count, ids, points, ZIPs, text lengths and
   character positions). Only states whose fingerprint changed are pulled from the ArcGIS feed (1,000 rows per
   call, 1 s between calls); the others come from the cached rows. Every state is pulled every 28 days anyway.
2. **Guard**: abort when a pulled state is down more than 5% (and 20+ stores) vs the last run. Nothing deploys.
3. Diff against the last snapshot: a changes file `changes/<date>.json` with new and removed stores.
4. Clean: title-case counties and cities, merge city spellings, trim junk from names (trailing " 0",
   program codes). "Farmers and Markets" records that look like home farms keep only city and county.
5. JSON per county (`/data/<st>/<county>.json`), places index, ZIP shards.
6. HTML pages, checked by `scripts/lib/safety.mjs` (disclaimer in header and footer, no card or PIN forms).
7. Share cards: one PNG per page in `/og/` (scripts/lib/og.mjs, worker threads, no browser; the font and
   bases were rendered once by `scripts/og-assets.mjs` and are committed in `scripts/og/`).
8. Sitemap with honest lastmod (a page's date changes only when its content hash changes), IndexNow list.
9. Quality bar (`scripts/lib/quality.mjs`): no thin pages. A place below its minimum gets no page; its stores
   are listed on the parent page. The build prints what each threshold cut.
10. File budget: the city page minimum rises above 15 stores if the site would pass 19,000 files (share cards not counted).

11. Data site: the JSON, the 404 indexes and the share cards are served from https://data.ebtnearby.com/ (repo
    `ebtnearby/ebtnearby-files`, files in `data-site/`), published before the pages; ebtnearby.com holds only pages
    and assets. See CLAUDE.md "Data site".

The last run's state (snapshot, raw rows, fingerprints, page hashes) is never committed: it is `state.tar.gz`
on the newest `state-*` GitHub Release.

## Pages

| URL | What |
| --- | --- |
| `/` | ZIP / city search (client side), Use my location, states |
| `/georgia/` | State: counts by type, counties, top cities; stores of counties under 5 stores |
| `/georgia/fulton-county/` | County (5+ stores): every store as plain HTML, grouped by city |
| `/georgia/atlanta/` | City (15+ stores, not the same list as its county) |
| `/georgia/farmers-markets/` etc. | Store type per state (10+ stores) |
| `/georgia/snap-incentives/`, `/snap-incentives/` | Incentive programs (GusNIP, Waiver) by county and program; state page with 5+ stores |
| `/georgia/new-snap-retailers/`, `/georgia/stopped-accepting-snap/` | Last 30 days of changes (state page with 5+, and national) |
| `/about/` | About and privacy |
| `/404.html` | Not found (a real 404, noindex): "Did you mean" links from the address (state, town, county, ZIP, chain, store type), pointing at the page or section that lists the place; the search box; every state |
| `/does-dollar-general-take-ebt/`, `/chains/` | Chain pages (alias table in scripts/lib/chains.mjs, 50+ locations) |
| `/nebraska/dollar-general/` | Chain in a state (15+ locations, not most of the chain): by county, near you, the list (828 pages) |
| `/arizona/restaurant-meals-program/`, `/restaurant-meals-program/` | Restaurant Meals Program: who can use it (USDA), restaurants by county; states under 10 are a section of the national page |
| `/my-stores/` | Saved stores (on the phone only), marked when they leave USDA's list |
| `/<state>/feed.xml` | RSS of new and closed stores |
| `/<state>/<city>/<zip>/` | ZIP areas (10+ stores) of cities with 300+ stores (keeps pages light) |
| `/partners/`, `/embed/`, `/embed.js` | For food banks: print, RSS, and the store box for other websites (`<script src="https://ebtnearby.com/embed.js" data-zip="30303" async></script>`) |
| `/og/<page>.png` | Share card of every page (1200x630, the page's count and a small map of its towns), drawn in plain Node |

No page per store: details open in a pop-up from the county JSON.

## On every page (assets/js/site.js)

- Search card: ZIP / city search (iOS-style sheet), Stores near me; phones get a tab bar (Search, States, Chains,
  My stores, Get app). Closest store of each type in a banner under the header once location is shared.
- Computers and tablets: the same search docks in a sticky bar at the bottom once the card scrolls away ("/" to search).
- Store pop-up: directions, Save to My stores, Report a problem (GA4 event `report_store`: record id, state,
  reason only; shown only when GA4_ID is set).
- Analytics (only with GA4_ID): our own light GA4 sender `assets/js/ga.js` (no gtag.js), a cookie banner on the
  first visit, masked searches, never the visitor's location. Events: CLAUDE.md "Analytics events".
- Filters remember the last type; lists put supermarkets and grocery stores first. Share and Print buttons.
- Service worker (assets/sw.js): pages and county data you viewed work offline.
- Maps (assets/js/map.js, loaded only on tap): "Show these stores on a map" on county, city and ZIP pages and
  "Show on a map" in the store pop-up. Self-hosted Leaflet 1.9.4 (assets/vendor/leaflet, BSD-2) with
  OpenStreetMap tiles; the tile provider is the `MAP` constant in scripts/lib/config.mjs. Home farms are never mapped.

## Setup (one time)

1. Repo Settings > Pages: source "GitHub Actions", custom domain ebtnearby.com (DNS: CNAME to `ebtnearby.github.io`).
2. Optional GitHub secrets: `INDEXNOW_KEY`
   (8+ letters/digits), `CF_BEACON_TOKEN` (cookie-free Cloudflare Web Analytics). Variable `GA4_ID`
   (optional) turns on GA4 (light first-party sender with a consent banner; see CLAUDE.md) and Report a problem.
3. GitHub variable `EBT_STATES`: `all` (every state, DC, Guam and the Virgin Islands).
4. Run the workflow by hand once (Actions > Update when USDA data changes). The first run pulls every state and
   has no diff and no guard.
