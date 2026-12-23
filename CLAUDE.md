# EBTNearby

Where you can use EBT/SNAP: a pure static site (HTML, CSS, vanilla JS, JSON) on GitHub Pages, rebuilt by a
GitHub Action whenever the public USDA SNAP retailer data changes (only the changed states are pulled). No server, no database, no framework, no npm
dependencies, no AI. Live domain: ebtnearby.com (not deployed yet, see TODO.md).

**Who it is for:** people with an EBT card, mostly on a phone, often standing somewhere with a weak signal. Also
food banks, churches and caseworkers who print or embed lists. Write plainly, big text, short sentences.

## Read first
- **Hard rules:** the non-negotiables below. They are checked by `scripts/lib/safety.mjs` and the tests.
- **Before you change anything:** read TODO.md, then the section here for the area you touch.
- **Before you report done:** `node scripts/build.mjs --offline --states all` (needs `.cache/raw/`, see Local),
  then `node scripts/test.mjs` (all pass), then look at the page in the preview (`node scripts/serve.mjs`).
  Update this file and TODO.md in the same change.
- **Do not ask what is already decided here.** Ask the owner only for open items in TODO.md ("Owner decisions"),
  anything that costs money, changes hosting, or publishes a new kind of data.

## Rules that are never broken (owner spec, 2026-12-22)
- "Not affiliated with USDA or any state agency." in the **header and the footer** of every page (`SITE.disclaimer`).
  No USDA, FNS or state seals or logos. Nothing that looks like a government site.
- **Never collect EBT card numbers, PINs, balances or case numbers.** No balance-check forms. The only form on the
  site is the search card (`form#search`, no action, no method, one input `#q` with no `name`, so nothing is
  ever submitted) plus the pop-up's `method="dialog"` close form. `safety.mjs` fails the build on anything else.
- **Home farms:** a "Farmers and Markets" record whose name has no market word (`MARKET_WORDS` in `clean.mjs`)
  is treated as a farm or home vendor: no street address, ZIP, ZIP+4 or map point anywhere (pages, JSON, schema,
  snapshot). City and county only. Leans toward hiding.
- **No personal info in analytics** (owner 2026-12-22, "make sure ga4 tracks everything"; exact rules in
  "Analytics and consent"). GA4 records page views and what people tap, through our own sender `ga.js`. Never sent:
  latitude/longitude or any location of the visitor ("near me" sends only that it was used, the result count and
  the nearest county and state; stores from a near-me list are sent by type only); anything that could be an EBT
  card number, PIN, balance or case number (`mask()` turns every run of 6+ digits, emails and phone numbers into
  `[number]`/`[email]`; in search text every digit run that is not exactly a 5-digit ZIP is masked); the query
  string of the page address (only `utm_*` and `source` are kept). The search query is never put in a URL. No
  Google Signals, no ads features. EEA, UK and Swiss visitors are asked first; nothing is sent before Accept.
- **No page per store.** Store details open in a pop-up from the county JSON.
- **Store lists are plain HTML text** (Google must see them with JavaScript off).
- **No thin pages, same rule as DOTDecoded (owner 2026-12-22):** a page exists only with enough real, distinct
  data; below the bar it is not built and its stores are listed on the parent page; noindex only for utility
  views. Details in "Quality bar: no thin pages".
- Every list page: H1 with count and place, counts by type, the list, "Get directions", "Call the store to
  confirm", source and pull date, nearby places, a short FAQ, BreadcrumbList + ItemList schema.
- **Don't build** (feature PDF, section 7): store hours or phone numbers (not in the data), balance checkers or
  card/PIN fields, logins or email sign-ups, AI answers about eligibility, payday/cash-advance/gambling ads.
- **Out of scope (owner, 2026-12-22):** "Can I buy ___ with EBT?" pages, a Spanish version, and anything whose
  details change often: EBT deposit schedules, online SNAP retailers, SUN Bucks / Summer EBT. Do not add them.
- Never commit data or generated pages (`dist/`, `.cache/`). Never put a token in code; GitHub secrets only.

## Stack and why (owner decisions)
- **Node.js build, no Python** (owner 2026-12-22: "no python pure static"; same as DOTDecoded). Node 22+, `.mjs`,
  built-in `fetch`, `fs`, `crypto` only. Nothing runs on the site except static files.
- **GitHub Pages, deployed by the update GitHub Action** (owner 2026-12-22: "the weekly has to be done on github").
  Pages source "GitHub Actions" (`upload-pages-artifact` + `deploy-pages`), custom domain ebtnearby.com, DNS on
  Cloudflare (proxied CNAME to `ebtnearby.github.io`). Limit 1 GB per site: the workflow stops at 950 MB
  (2026-12-22: 702 MB). No token or secret needed to deploy.
- **Change-driven updates** (owner 2026-12-22: "update only data that had changed", replacing "keep it weekly"):
  `update.yml` checks every 6 hours with one call (the layer's `dataLastEditDate`); when it moved, one grouped
  statistics call fingerprints every state and only the changed states are pulled; nothing deploys when nothing
  changed; every state is pulled every 28 days as a safety net. See "Update pipeline". Keep the **1 second pause**
  between API calls (owner).

## Files
| Path | What |
| --- | --- |
| `scripts/build.mjs` | The whole update pipeline (check, pull changed states, guard, diff, model, pages, JSON, sitemap, RSS, PWA files) |
| `scripts/lib/config.mjs` | Constants: states (50 + DC + GU + VI), store types, limits, slugify |
| `scripts/lib/fetch.mjs` | ArcGIS pull: per state, 1,000 rows/call, polite backoff, `feedLastEdit()`, `stateFingerprints()` |
| `scripts/lib/fingerprint.mjs` | Per-state fingerprint terms (SQL + the same in JS), `statesToPull`, `FULL_REFRESH_DAYS` |
| `scripts/lib/clean.mjs` | Name junk, title case, place names, home-farm rule |
| `scripts/lib/model.mjs` | State → counties → cities → ZIP areas (quality bar applied); county labels; centroids; nearest |
| `scripts/lib/quality.mjs` | Quality bar: thresholds, duplicate check, `checkBar()` (fails the build on a thin page) |
| `scripts/lib/notes.mjs` | Place notes: sentences chosen by the page's own numbers |
| `scripts/lib/snapshot.mjs` | The last run's state: snapshot, 5% guards (total, per state), diff, changes files, 30-day window, page hashes |
| `scripts/lib/html.mjs` | Layout (header, hero, search card, sidebar, footer, tab bar, sticky search bar shell `#sbar`, sheet, pop-up), store cards, schema, FAQ |
| `scripts/lib/pages.mjs` | Every page type |
| `scripts/lib/chains.mjs` | Chain alias table for "Does ___ take EBT?" pages |
| `scripts/lib/census.mjs` | SNAP household share (ACS S2201); `normPlace`, `findCounty` (county matching) |
| `scripts/lib/foodaccess.mjs` | Food access line from `ebtnearby-data` (`food-access.json`) |
| `scripts/lib/embed.mjs` | The partner embed box `/embed/?zip=` |
| `scripts/lib/safety.mjs` | Hard-rule checks on every page |
| `scripts/lib/notfound.mjs` | The smart 404 page and its indexes (`/nf/`), made from the final page list |
| `assets/js/notfound.js`, `notfound-guess.js`, `assets/css/notfound.css` | 404 only: reads the missing address, "Did you mean" links (guess logic is pure, tested in Node) |
| `scripts/indexnow.mjs` | Pings IndexNow with changed URLs after deploy |
| `scripts/serve.mjs` | Local preview of `dist/` (clean URLs, 404.html) |
| `scripts/test.mjs`, `scripts/tests/*.test.mjs` | Unit tests + built-site checks (`node --test`; `site.test.mjs` also checks the sticky bar shell on every page) |
| `assets/js/site.js` (last block) | Sticky search bar for computers and tablets (see Client) |
| `assets/css/site.css`, `assets/js/site.js`, `assets/sw.js`, `assets/icons/` | The client files loaded with every page |
| `assets/js/map.js`, `assets/css/map.css` | Maps, imported by site.js only when a visitor opens one (see Maps) |
| `assets/vendor/leaflet/` | Self-hosted Leaflet 1.9.4 (BSD-2, `LICENSE` beside it), loaded by map.js only |
| `scripts/tests/map.browser.mjs` | Headless Chrome check of the maps (needs Playwright; not in `test.mjs`) |
| `.github/workflows/update.yml`, `tests.yml` | Update when USDA data changes (check every 6 h, build and deploy); tests on every push |
| `scripts/lib/safety.mjs` | Hard-rule checks on every page (incl. `checkAnalytics`: no Google tag or other tracker, sender + Cookie settings present) |
| `scripts/lib/analytics.mjs` | Build side of analytics: `withKinds` (page_type per page function), `pageContext`, `gaHead`, `cookieLink`, the embed's `embedSender` |
| `scripts/indexnow.mjs` | Pings IndexNow with changed URLs after deploy |
| `scripts/serve.mjs` | Local preview of `dist/` (clean URLs, 404.html) |
| `scripts/test.mjs`, `scripts/tests/*.test.mjs` | Unit tests + built-site checks (`node --test`) |
| `assets/css/site.css`, `assets/js/site.js`, `assets/js/ga.js`, `assets/sw.js`, `assets/icons/` | The only client files (`ga.js`: GA4 sender, banner, site-wide events) |
| `.github/workflows/weekly.yml`, `tests.yml` | Weekly build and deploy; tests on every push |

## Data source
`https://services1.arcgis.com/RLQu0rK7h4kbsBq5/arcgis/rest/services/snap_retailer_location_data/FeatureServer/0/query`
Public, no key. About 246,590 stores (2026-12-22). Max 1,000 rows per call: `where=State='GA'`,
`orderByFields=ObjectId`, `resultOffset`, `outFields=*`, `returnGeometry=false`, `f=json`; loop while
`exceededTransferLimit`. Fields: Record_ID, Store_Name, Store_Street_Address, Additonal_Address (misspelled in the
source), City, State, Zip_Code, Zip4, County (ALL CAPS), Store_Type, Latitude, Longitude, Incentive_Program
(`GusNIP`, `Waiver`), Grantee_Name. Store types: Convenience Store, Farmers and Markets, Grocery Store, Other,
Restaurant Meals Program, Specialty Store, Super Store, Supermarket.
The layer info (`.../FeatureServer/0?f=json`) has `editingInfo.dataLastEditDate`: when the data last changed
(2026-12-17T19:06Z on 2026-12-22). What the layer offers (checked 2026-12-22): capabilities `Query` only,
`hasStaticData: true`, no `editFieldsInfo`, editor tracking off, no change tracking or `extractChanges`, no
GlobalID, no edit-date field. It does support grouped statistics with SQL expressions (`supportsSqlExpression`,
`groupByFieldsForStatistics`), which `fingerprint.mjs` uses. ObjectId is not a stable key (use Record_ID).
States in the data: 50 + DC + GU + VI (53). Puerto Rico is not in it (it runs NAP, not SNAP).

## Update pipeline (`scripts/build.mjs`, change-driven)
The workflow `update.yml` checks every 6 hours. Only data that changed is pulled; every page is still rebuilt
(offline, under a minute) so national totals, chains and nearby lists stay right, and only pages whose content hash
changed get a new lastmod and go to IndexNow.
0. **Check** (`--if-changed`, scheduled runs; the `check` job runs it with `--check` and has no environment, so
   the many runs that end there leave no deployment record): one call reads `dataLastEditDate`. Unchanged since the
   last run, every state has cached rows, no full refresh due, and no entry aged out of the 30-day lists
   (`windowMoved`): exit 0 with `skip=true` (no pull, no deploy, no IndexNow). Feed unchanged but a 30-day entry
   aged out: rebuild from cached rows with no pulls and deploy.
1. **Which states changed** (`fingerprint.mjs`): the edit date says only that *something* changed (the layer is
   overwritten in place: no change tracking, no edit-date field). One grouped statistics call
   (`groupByFieldsForStatistics=State`, POST, about 15 s) returns per state: count, sum of Record_ID, exact map
   points, ZIP, every text field's length, and where digits and vowels first appear in name and street, each row
   weighted by `Record_ID mod 997 + 1`. A state whose numbers differ from the saved ones (or with no saved
   fingerprint or no cached rows) is pulled. Edit date moved but no state differs: nothing deploys. If the call
   fails, every state is pulled.
2. **Pull** only those states, one request at a time, at least 1 s apart. 429/503 or an ArcGIS rate error honors
   Retry-After and doubles the pause (max 10 s) for the rest of the run; other errors back off 2..60 s; 7 tries.
   Fails if a state comes back under 99.5% of the server's own count. A fresh pull is checked against the
   server's fingerprint (warning only: the saved pre-pull fingerprint makes the next run pull it again if the data
   moved mid-pull). Unchanged states load `.cache/raw/<ST>.json` from the state release.
3. **Full refresh** every 28 days (`FULL_REFRESH_DAYS`), and with `--full` (workflow input "full"): every state is
   pulled. Safety net for edits the fingerprint cannot see (a case-only change, or a letter swap that keeps every
   length and tracked position, e.g. "Bob's" to "Rob's").
4. **Guard:** per pulled state, abort when it is down more than 5% **and** at least 20 stores (`STATE_DROP_MIN`,
   so a 90-store territory losing 5 does not stop the site); the old total check (over states both runs have)
   still runs. Nothing is written or deployed; the last site stays live. `--force` skips it (only after checking
   the source by hand).
5. **Diff** against the last snapshot → `changes/<date>.json` (added, removed). Unchanged states diff to nothing,
   so the file is right when only some states were pulled. A same-day re-run merges.
   A state with no snapshot yet (first pull) has no diff.
6. **Clean** (`clean.mjs`), **model** (`model.mjs`), **render** (`pages.mjs`), write `dist/`.
7. **Honest lastmod:** each page's hash is taken over title + description + `main` with the pull date still a
   placeholder (`{{PULLED}}`), so a page's `<lastmod>` only moves when its content changes. Hashes live in
   `pages.json`. New or changed URLs → `.cache/changed-urls.json` → IndexNow after deploy.
8. **Save state** to `.cache/state/` (snapshot per state, meta with `sourceEdit`, `fingerprints`, `fullAt`,
   `builtAt`, `pulled`, pages.json, census.json) and `.cache/raw/`. The workflow tars both into a GitHub Release
   `state-<date>-<run>` (about 25 MB, 2026-12-22; the asset limit is 2 GB) **after** a successful deploy, keeps 8.

API calls per run (1 s apart): feed unchanged 1; edit date moved but nothing differs 2 (repeats each check until
the next real change, since nothing is saved without a deploy); one state changed 2 + 1 + ceil(rows / 1,000)
(Georgia 12, Virgin Islands 4); all changed or a full refresh about 325 (about 6 min). A run by hand always builds and deploys
(ships code changes) and still pulls only changed states.

## Cleaning rules (all from real data, 2026-12-22)
- Names: strip trailing " 0" only. Trailing " 1", " 2", " 3" are real location numbers ("K K Enterprise 1/2/3").
  Strip program codes `FFAB`, `NAFMNP`, `NAFNMP`, `SFMNP`, `FMNP` and trailing punctuation. Names are otherwise
  kept as the feed has them (about 1,400 GA names are ALL CAPS, e.g. "DOLLAR GENERAL 4371"; left alone).
- Places (`placeName`): title case with `DeKalb`, `McX`, `O'X`, "Mc Rae" → "McRae", "St" → "St.", "Prince
  George's", "Queen Anne's", "St. Mary's", "DeKalb".
- **City spellings merge** (`cityKey`: slug without dashes): "La Fayette" + "Lafayette" are one city; the most used
  spelling names it and every store takes that spelling.
- Missing county: filled from the city's most common county.
- County labels (`countyLabel`): Louisiana "Parish"; Alaska mapped to official borough / census area /
  municipality / city and borough (`AK` table); Virginia independent cities the feed names without "City"
  (`VA_CITIES`) get "City", while "Charles City" and "James City" are counties; DC "District of Columbia";
  Guam "Guam"; Virgin Islands "St. Croix", "St. John", "St. Thomas".
- Home farms: about 3,565 nationwide. About 60 of them share a street address with a public store or market
  (vendors registered at the market). That is not a leak. Market abbreviations `CFM`, `FM`, `Certified`,
  `Growers`, `Asn` count as market words.

## Pages and URLs (clean paths, trailing slash)
| URL | Page |
| --- | --- |
| `/` | Home (mockup "v2 Home"): hero search, stat cards, kind picker + state tile map, top 20 chains, FAQ, app card |
| `/<state>/` | State: counts by type, SNAP household line, counties, top cities, incentives/new/stopped links; lists the stores of counties under 5 stores (`#<county-slug>`) and of store types under 10 (`#type-<slug>`) |
| `/<state>/<county>-county/` | County (5+ stores). Over 300 stores: towns with their own page are linked, the rest listed (`#<city-slug>`) |
| `/<state>/<city>/` | City (15+ stores, 10+ in a county over 300, not the same list as its county). Over 300 stores: split into ZIP pages; ZIP codes under 10 stores listed on it (`#zip-<zip>`) |
| `/<state>/<city>/<zip>/` | ZIP area of a big city, 10+ stores (1,433 pages) |
| `/<state>/<type>/` | Store type per state (10+ stores); over 300 stores lists counties instead |
| `/<state>/snap-incentives/`, `/snap-incentives/` | GusNIP / Waiver stores; states under 5 are a section `#st-<state>` of the national page |
| `/<state>/new-snap-retailers/`, `/<state>/stopped-accepting-snap/`, national | Last 30 days; a state page only with 5+ stores, smaller states are a section `#st-<state>` of the national page; the national page is noindex when empty |
| `/<state>/feed.xml` | RSS: new and closed stores |
| `/does-<chain>-take-ebt/`, `/chains/` | Chain pages (106 chains with 50+ locations) |
| `/ebt-card-safety/`, `/partners/`, `/about/`, `/my-stores/` (noindex), `/404.html`, `/embed/` (noindex) | |
- City slugs never take a reserved slug (type slugs, `snap-incentives`, ...) or a county slug: they get `-city`.
- **Light pages** (owner 2026-12-22, "break them down by town ... to make them light"): `PAGE_LIST_MAX = 300`
  for counties, cities and type pages. Largest page about 373 KB raw (Cook County, 41 KB gzipped).
- **File budget:** `FILE_LIMIT = 19000` planned; the build raises the city minimum above `CITY_PAGE_MIN` if needed
  and fails over 20,000 on disk (a leftover of the Cloudflare plan; GitHub Pages has no file cap, size is what
  counts). 2026-12-22: 7,889 pages, 11,192 files, 543 MB.
- Lists are ordered **real groceries first**: Supermarket, Grocery, Super store, Farmers market, Specialty,
  Restaurant Meals Program, Convenience, Other; then by name.
- Nearby: counties near a county, towns near a county/city/ZIP, ZIP codes near a ZIP (centroids of stores).

## Quality bar: no thin pages (owner rule 2026-12-22, same as DOTDecoded)
A page exists only with enough real, distinct data to say something specific. Below the bar it is **not built**
(never padded, never a noindex shell): its stores are listed in a section of the parent page, and every link to
it (place lists, search index `places.json`, near-me `counties.json`, chain pages, saved stores) points at that
section, e.g. `/georgia/#taliaferro-county`, `/georgia/meriwether-county/#luthersville`. Google's doorway-page
guidance is the reason: pages that only swap the place name over a handful of stores look like doorways, and they
were most of the site (8,385 city pages, median 11 stores). Thresholds sit at the top of `scripts/lib/quality.mjs`;
the build prints what each cut (`cut:` line) and the pages by kind; report those numbers when changing them.
- County: `COUNTY_MIN` 5 stores (cuts 245 of 3,136; median kept 29). Below it: section of the state page.
- City: `CITY_PAGE_MIN` 15 stores (`CITY_SPLIT_MIN` 10 inside a county over `PAGE_LIST_MAX`, so that county's
  "smaller places" list stays near 300 stores and Cook County about 373 KB). Below it: section of the county page.
- Same list (`DUP_OVERLAP` 0.6, `sameShare`: shared stores over the longer list): a city whose list is 60%+ the
  same as a county page that lists every store is dropped (Fort Wayne in Allen County, Lexington in Fayette
  County); the county page names it in its title and hero ("Allen County, IN (Fort Wayne)"). Store type and
  incentive pages get the same check against county pages and the farmers market page (cut none in 2026-12-22 data).
- ZIP area of a big city: `ZIP_MIN` 10 (below: section `#zip-<zip>` of the city page). Store type per state:
  `TYPE_MIN` 10 (below: section `#type-<slug>` of the state page). State incentive page: `INCENTIVE_MIN` 5;
  state new / stopped page: `CHANGES_MIN` 5 (below: section `#st-<state>` of the national page). RSS feeds are
  written for every state whatever the count.
- noindex only for utility views: `/my-stores/`, `/embed/`, `/404.html`, and the national new / stopped pages
  while they are empty (they are linked from every footer). `checkBar()` fails the build on noindex anywhere else
  and on any built page under its minimum or repeating its county; `site.test.mjs` checks that noindex pages have
  no canonical and are not in the sitemap, that every other page has one self canonical and is in the sitemap,
  and that every `#section` link finds its id.
- 2026-12-22 data (cuts): `{"countyThin":245,"cityUnder5":12595,"cityThin":4638,"cityDup":676,"zipThin":664,
  "typeThin":10,"typeDup":0,"incentiveThin":3,"incentiveDup":0,"changesThin":0}` (`cityUnder5` never had pages).
  Pages: 2,891 counties, 3,071 cities, 1,433 ZIP areas, 318 type pages, 7 incentive pages; 7,885 in the sitemap
  (was 14,121), 4 noindex.
- URLs that stop existing just 404 (the site was a day old; the sitemap had not been submitted). Never keep a
  noindex stub for them. The 404 page guesses the section that now lists the place (see "Not found page").
- **Place notes** (`notes.mjs`, the DOTDecoded advice-block idea): a short paragraph on state, county, city, ZIP
  and type pages, each sentence a template branch picked by the page's own numbers: grocery share (supermarkets,
  super stores, grocery stores) in five bands against the state (the city for a ZIP, the country for a state);
  with none, the nearest place with a page that has one and its distance center to center; convenience and dollar
  store share (dollar = Dollar General, Family Dollar, Dollar Tree by `chainOf`); rank among the state's counties
  (top 10) or states; city share of its county or how many counties it spans; farmers markets and incentive stores
  (linked). A missing figure drops its sentence; no invented facts. The build prints distinct paragraphs and
  shapes (2026-12-22: 7,766 paragraphs, 231 shapes).

## Chain pages (`chains.mjs`)
Alias table of regexes on the lower-cased name, first match wins (put specific before general, e.g. Giant Eagle
before Giant Food). A page only with `CHAIN_MIN = 50` locations. Wording: "locations in USDA's list", never "all
stores"; no logos; "EBTNearby is not affiliated with X". Fuel brands (Shell, BP, Exxon...) are left out on
purpose: the stations are independent. Restaurant chains (McDonald's, Subway, Jack in the Box...) are answered
"only some locations, through the Restaurant Meals Program" when most of the locations are type RM.
To find missing chains: count unmatched name stems over the snapshot (see git history of this section's change).

## Client (`assets/js/site.js`), on every page
- **Search card** under the hero (replaced the sticky bottom bar with the mockup redesign; phones get the tab bar,
  whose Search tab jumps to it). Focus opens a bottom **sheet** (grabber, Done,
  drag down to close, grouped rows with chevrons): Stores near me, My stores, suggestions from `/data/places.json`,
  ZIP results from `/data/zip/<2 digits>.json` + county JSON.
- **Sticky search bar** (computers and tablets, 641px and up; owner 2026-12-22: "we need some sticky footer search for
  the computer"): a slim bar pinned to the bottom of the screen, the last block of `site.js` plus the "sticky search
  bar" block at the end of `site.css`. `layout()` writes only an empty shell after the tab bar,
  `<div id="sbar" class="sbar" hidden><div class="wrap sbar-in"></div></div>`. When the search card (or the home hero
  search) scrolls out of view, JS **moves the same `form#search`** into the bar, and moves it back when the card's
  spot is in view again. Nothing is cloned, so the site still has exactly one form and one input `#q` and
  `safety.mjs` is unchanged; every listener (sheet, suggestions, ZIP search, near me) keeps working. A placeholder
  (`.sbar-slot`) keeps the card's height, so nothing shifts; a field in use (focused, or the sheet open) is never
  moved. While the bar is on, `body.sbar-on` lifts the scroll buttons above it and opens the sheet right above it
  (the bar sits over the scrim, so you see what you type). On list pages a **Show** button mirrors the page's
  `.filters` chips as an upward menu (it clicks the real chip, so the remembered type works the same). **"/"**
  focuses the search (not while typing or with a pop-up open; `aria-keyshortcuts="/"`); a "Press / to search" hint
  shows from 1100px. Hidden: on phones (the tab bar stays), in print, and while `body.consent-open` is set (the
  cookie banner must add that class while it is open). Without JS the shell stays `hidden`. `body.js .site-foot`
  gets extra bottom padding from 641px, so the footer's last line and the last Get directions button are never
  under the bar. Colors only from the CSS variables (light and dark). Analytics hooks (no query text, ever):
  `search_bar_open` `{via:'sticky', how:'click'|'slash'}` and `search_bar_use`
  `{via:'sticky', kind:'submit'|'pick'|'near'|'type', type?}`, sent through `window.track` when it exists, else
  `gtag`, else nothing. A left rail was considered for very wide screens and not needed: the bar's content stays in
  the 1120px column at every width.
- **Near me:** location asked only on tap, rounded to 3 decimals (about 100 m), kept in `sessionStorage` for the
  visit. Nearest 4 counties from `/data/counties.json`, then their store JSON; 20 closest in the sheet and the
  **closest store of each type** (within 30 miles) in the banner under the header (`#near-top`).
- **Store pop-up** (`dialog#store-pop`, a bottom sheet on phones): details, Get directions, Save to My stores,
  Report a problem (only when GA4 is on): event `report_store` with `record_id`, `state`, `reason`
  (`closed`, `no_ebt`, `wrong_address`, `wrong_type`). Nothing typed is ever sent. Remembered in localStorage.
- **My stores:** `localStorage` `ebtn-saved` (max 50). `/my-stores/` and home check each against the current
  Report a problem (only when GA4 is on, i.e. `window.ebtnTrack` exists): event `report_store` with `record_id`,
  `state`, `reason` (`closed`, `no_ebt`, `wrong_address`, `wrong_type`). Nothing typed is ever sent. Remembered in
  localStorage.
- **My stores:** `localStorage` `ebtn-saved` (max 50). `/my-stores/` and home check each against this week's
  county JSON and mark "No longer accepts SNAP" when gone.
- **Filters** remember the last type (`ebtn-type`). **Share** (Web Share, `?utm_source=share`) and **Print**.
- **PWA / Get app** (owner asked for Get app; now the sidebar card on desktop and the menu sheet on phones): `manifest.webmanifest`, icons in
  `assets/icons/` (rendered from the logo with headless Chrome), `sw.js` at the root (built from `assets/sw.js`
  with the asset version): pages network-first with cached fallback, `/data/` cached (max 40 files), assets cache
  first. Chrome/Android: `beforeinstallprompt`. iPhone: a sheet with the Add to Home Screen steps. Hidden when
  already installed.

## Maps (owner 2026-12-22: "a light map version like the one in the lawyer project")
Same approach as the contractors site (`js/shared/maps.mjs` there): self-hosted Leaflet, OpenStreetMap tiles, no
API key, loaded only when asked. **Nothing map-related loads with a page** (no Leaflet, no map.js, no tile): first
visit weight went from 24.4 KB to 25.6 KB gz on Fulton County (button styles and the hooks in site.js only).
- **County, city and ZIP pages:** `mapPanel()` (html.mjs) writes a hidden `div.smap` with the county JSON files
  (`data-map`) and, on city/ZIP pages, `data-city` / `data-zip` to narrow them. site.js shows it; the button
  imports `assets/js/map.js`, which loads `leaflet.js`, `leaflet.css` and `map.css`. A county map shows the whole
  county (also the towns that have their own page). Dots coloured by store type (`--av-XX`), a legend, a grid
  clustering written in map.js (64 px cells, no plugin; from zoom 17 only same-spot stores group and a tap lists
  them), the page's type chips filter the map too. A dot opens the same store pop-up (`openStore` in site.js).
  "Stores near me" centers on the visitor (same rounded location and `sessionStorage` key as the search sheet),
  draws "You are here" locally and lists the 5 closest stores on this map. Los Angeles County (8,024 points,
  910 KB JSON, 262 KB gz) opens in about 0.1 s after the data arrives.
- **Store pop-up:** "Show on a map" (only for stores with a point, never home farms) loads a small map with a pin;
  when Leaflet is already loaded (a map was opened on this page), it shows at once.
- **Home farms:** their coordinates are already null in every JSON (clean.mjs); map.js also skips `p = 1` rows.
  `site.test.mjs` checks both. The note under the map counts the stores without a point.
- **Not the only way:** the plain HTML list stays the full text alternative; the map region's label says so.
  Hidden in print.
- **Phones and keyboard:** on touch, one finger scrolls the page and pinch zooms; "Move the map" turns on
  one-finger drag. Wheel zoom only after clicking into the map. Dots and clusters are focusable buttons (Enter or
  Space). Buttons 44 px or more. Dark mode inverts and dims the tiles (CSS filter). map.js keeps the opened map
  clear of a fixed bottom bar (`#sbar` on computers, the tab bar on phones).
- **Tiles and policy:** the provider is one constant, `MAP` in `config.mjs` (URL, attribution, max zoom), stamped
  into map.js at build time and part of the asset version. OpenStreetMap's tile servers are free but for light use:
  the attribution "(c) OpenStreetMap contributors" (linked to the copyright page) must stay visible (never copy the
  contractors code that hides it), the Referer is sent (Referrer-Policy strict-origin-when-cross-origin), no
  prefetching or offline tiles. **Traffic risk:** if maps get heavy use, OSM can block the site; then switch `MAP.tiles`
  to another raster provider or a Cloudflare-cached proxy of a provider that allows it, and update the attribution.
  Providers that need an account or API key (MapTiler, Stadia Maps, Thunderforest, Mapbox) are an owner decision.
- **Service worker:** map.js, map.css and Leaflet are under `/assets/`, so they are kept after the first use;
  tiles are cross-origin and never cached.
- **Analytics:** `map_open` (`where`: county, city, zip, store; `stores`: count) and `map_pin_click` (`type`), sent
  through `window.track()` when it exists. Never a location.
- **Checks:** `safety.mjs` fails a page whose HTML references Leaflet, map.js, map.css or tiles; `maps.test.mjs`
  and `site.test.mjs` check the button, the stamped config, the attribution and the licence header;
  `PLAYWRIGHT=<path to playwright-core> node scripts/tests/map.browser.mjs` opens a county map and a pop-up in
  headless Chrome with every tile request answered by a 1x1 PNG.

## Look (owner mockups "County page · desktop/phone", 2026-12-22)
Every page: dark green header (gold pin logo, nav; hamburger on phones) with a darker disclaimer strip; a green
**hero** (breadcrumbs, H1 with the count in gold `.hl`, a date line, type tiles on desktop); a white **search card**
over the hero's bottom edge (`#q`, Use my location, Search; on phones the field + a gold location button);
two columns (main + sidebar: Counties nearby rows, Towns nearby tiles, Get the app card); the FAQ as an
accordion (`<details>`, first open) below; a dark green footer. Phones: iOS **tab bar** (Search, States, Chains,
My stores, Get app; owner 2026-12-22): tabs are at least 68px, so under about 340px the bar scrolls sideways;
Get app hides once installed and is also in the hamburger menu sheet. **Scroll buttons** (`#to-top`, `#to-end`,
bottom right, above the tab bar on phones): only on pages longer than two screens; up shows after scrolling down,
down while there is more below. Hidden in print. Store cards: initials avatar colored by type (chain
initials via `chainOf`, e.g. DG), name, address, type pill, Directions + bookmark (saves to My stores).
Pages return `hero`, `main`, `aside`, `after`; a page without `hero` gets one lifted from its leading
breadcrumbs/H1/lead (`liftHero` in html.mjs). Body stays textured (grain + dotted paper), never flat (owner).
Sheets and the store pop-up keep the iOS feel (bottom sheets on phones, centered panels on desktop). Dark mode.
Print: plain list, data date at the bottom. No emojis in visible text.
**Home** (owner mockup "v2 Home", 2026-12-22): the search sits inside the hero (`hero.home`: pill field + gold
"Near me"), stat cards (most common type, biggest chain, most stores), "Browse by kind of store, then by state":
8 kind buttons switch a state **tile map** (`TILE_MAP` in pages.mjs; links go to the state type page when there is
one) using inline JSON `#kind-data`; without JS the map links to state pages. Puerto Rico is left off (not in the
data). Then top 20 chains, a flat FAQ "Good to know" and the "Take it with you" app card.
Header strip: "Not affiliated with USDA or any state agency. Independent guide · we never ask for your card
number or PIN." (the disclaimer sentence must stay exact: safety.mjs and the tests match it).

## Analytics and secrets
Secrets: none required. Optional: `INDEXNOW_KEY`, `CF_BEACON_TOKEN`,
`CENSUS_API_KEY` (optional). The food access file needs no secret. Variables: `EBT_STATES` (`all`, set), `GA4_ID` (set to `G-FTBNMV7NS1` (optional,
`G-XXXX`; turns on GA4 cookie-free and the Report button). Census needs a free key (the API now answers
`missing_key` without one); the line is left out without it.
GA4 events (only when `GA4_ID` is set; `window.gtag` is checked first): `report_store` (`record_id`, `state`, `reason`),
`not_found_view` (`missing_path`, `guess_st`, `guess_kind`, `suggestions`), `not_found_click` (`position`, `link_kind`,
`link_path`, `missing_path`). The 404 events carry the path only: never the query string or hash, emails and digit
runs of 6+ masked, cut to 100 characters. Nothing typed is ever sent.

## Not found page (404, since 2026-12-22, owner: "an advanced 404 page like dotdecoded")
- **Stays a real 404:** `/404.html`, which GitHub Pages serves with status 404 for any missing path (`serve.mjs`
  does the same locally). `noindex,follow`, no canonical, never in the sitemap, never redirects (no meta refresh,
  no `location.replace`). Root-absolute links, so it works at any depth. The only form is the normal search card.
- **Built from the final page list:** `notFoundPage()` in `scripts/lib/notfound.mjs` is pushed by `build.mjs` after
  every other page (and before `checkBar`), and `writeNotFound()` writes its files. Every guess is a built page or
  a `#section` of one, taken from the model's own `url` fields (quality bar: a place with no page points at the
  section that lists it) and checked against the built paths. Never hard-code a page list in the guesser.
- **Without JS:** H1 "We could not find that page", the search card, help links (only those built) and every state.
- **Guesses** (`assets/js/notfound.js` loads `notfound-guess.js`; at most 8 "Did you mean" links, best first):
  `parseMissing(path, states)` finds the state (slug or name in any case, `%20`, "newyork"; a whole part that is a
  code, `/ga/atlanta/`; a code at the end of a part, `atlanta-ga`, except codes that are words, `in`, `or`, `me`,
  `oh`..., which only hint the town search, `bangor-me`; a name 1 or 2 edits off, `georiga`), a 5-digit ZIP, store
  type words, incentive words (gusnip, incentive, bucks), new/closed words, page words (about, privacy, scam,
  balance, partners, saved) and the words left. `suggest()`: the ZIP area page or section, then the town or county
  that lists the ZIP; the chain page (`does-wallmart-take-ebt`, `dollar-general`); towns and counties of the state
  (edit distance with neighbour swaps, `saint/st`, `fort/ft`, `mount/mt`, "county" optional, prefixes): own page,
  else the section that lists it (`/georgia/luthersville/` -> `/georgia/meriwether-county/#luthersville`, a small
  county -> `/georgia/#taliaferro-county`), a city the county page repeats -> the county page
  (`/indiana/fort-wayne/` -> `/indiana/allen-county/`); the state's type, incentive, new or stopped page or section,
  else the national one; the state page ("No town or county matches ..." when nothing matched); with no state,
  towns and counties by name in every state (places with a page and most stores first); national pages 1 or 2
  edits off (`/abuot/`, `/my-store/`). A town listed in a section ranks 1.2 edits worse, so a feed misspelling folded
  into its county ("Los Angles") never beats the real city page. The ZIP or unexplained words go **into the search
  box** (never into a URL). Bot probes (`wp-admin`, `.env`, login) get no guesses.
- **Data (light):** inline `#nf-data` (states, chains, national pages, type names; page about 5.4 KB gz). A ZIP
  reads `/data/zip/<2>.json` (the search's own shard) to find its state. Then one `/nf/<st>.json` (`c` counties and
  `t` towns `[slug, name or '', target?]`, no target = own page, else an address under the state page; `z` ZIP ->
  [town, target?]; `k` type/incentive/new/stopped urls; largest TX 18.7 KB gz) or, with no state, up to 3
  `/nf/towns/<a>.json` (largest 20.7 KB gz). Names are '' when the slug spells them. Never `places.json` (270 KB
  gz). `/nf/` is outside `/data/` so the store-JSON test and the service worker's data cache leave it alone.
- **Checks:** `scripts/tests/notfound.test.mjs`: parsing, chain matching, the indexes from a fixture state built
  with `buildState` (sections, small county, Fort Wayne case), 30 real-shaped addresses, at most 8, no duplicates,
  only indexed pages; with `dist/`: 404.html is `noindex,follow`, no canonical, no refresh or redirect, passes
  `safety.mjs`, one index per state, not in the sitemap, and real broken addresses guess pages (and `#ids`) that
  exist on disk. Headless Chrome (2026-12-22, merged with the quality bar): 33 broken addresses, all status 404
  with their guesses, `not_found_view`/`not_found_click` in `dataLayer`, no JS errors, no sideways scroll at 375 px.
## Analytics and consent (since 2026-12-22, owner: "make sure ga4 tracks everything and add the consent")
Modeled on DOTDecoded's light sender (its CLAUDE.md "Analytics"), adapted here.
- **Sender**: no page loads Google's gtag.js (186 KB gz measured 2026-12-22, on every first visit, on phone data)
  or any other analytics script. `assets/js/ga.js` (6.8 KB gz, `defer`, in the head before `site.js`, only
  when `GA4_ID` is set) posts GA4 hits itself to `https://www.google-analytics.com/g/collect` (`v=2`, `tid`, `cid`
  from the first-party cookie `_ga`, session in `_ga_<id>` with 30 minutes idle, `_fv`, `_ss`, `seg`, `_et`, `_p`,
  `_s`, `ul`, `sr`, `dt`; `gcs=G101` and `npa=1`: no ads storage, no ads personalization). `dl` and `dr` are sent
  without their query string (only `utm_*` and `source` kept). Parameters: numbers as `epn.<k>`, booleans as
  `ep.<k>=yes|no`, text as `ep.<k>` after `mask()`, 100 characters at most; keys named like a position
  (`lat`, `lon`, `coords`, `location`...) are dropped. `sendBeacon`, else `fetch` keepalive. The measurement id
  and the page context come from the script tag (`data-tid`, `data-page`, written by `gaHead` in analytics.mjs;
  `page_type` from the pages.mjs function that made the page via `withKinds`).
- **Bots**: `navigator.webdriver`, HeadlessChrome, Lighthouse, PageSpeed, GTmetrix, Google's inspection tool and
  crawler user agents send nothing and see no banner.
- **Consent (same rules as DOTDecoded)**: a saved choice in localStorage `ebtn-consent` wins. Without one, a visitor
  whose time zone is in the EEA, UK or Switzerland (`needsConsent()`: every `Europe/*` and `Arctic/*` zone, the
  Atlantic islands, Cyprus, the EU's outermost regions Reunion, Mayotte, Guadeloupe, Martinique, French Guiana,
  Saint-Martin; an unknown zone counts as asked) sees the banner and **nothing is sent and no cookie is set before
  Accept**: the page's events wait in memory (at most 50), Accept sends them, Decline drops them. Everyone else
  is counted at once and sees no banner (US visitors on phones: no cover over the list); they can decline under
  "Cookie settings" (footer link `data-cookie-settings`, falls back to `/about/#privacy` without JS). Decline
  deletes `_ga` and `_ga_<id>`. Google judged the region by IP; a browser cannot, so the time zone stands in.
- **Banner** (`ga.js` `banner()`, CSS "cookie banner" at the end of site.css): 17px text, two equal 48px
  buttons (Decline, Accept), theme tokens so light and dark both work. Phones: a card just above the tab bar
  (`bottom: 68px`), so the tab bar's buttons stay usable; the scroll buttons hide while it is open. Desktop: a
  card at the bottom left. Hidden in print. `/about/#privacy` says all of this in plain words: keep it true.
- **Masking** (`mask()` in ga.js, unit-tested): emails become `[email]`; a number is a run of digits where spaces,
  dots, dashes, brackets or a plus do not break the run (`4111 1111 1111 1111` is one run of 16). Runs of 6+
  digits become `[number]` in every text parameter (card, phone, case numbers, also in error messages and the
  404 path). In `search_term` every run that is not exactly 5 digits becomes `[number]` too: decided 2026-12-22,
  a 4-digit query (or "pin 1234") could be a PIN, and the search is for ZIP codes and places, so only a 5-digit
  ZIP is kept (a ZIP+4 is masked). Store numbers in page text ("DOLLAR GENERAL 4371") stay. `record_id` (the
  public USDA retailer number) is never masked.
- **Near me**: the position never leaves the phone. `near_me_result` sends the outcome, the count, how many types
  the banner shows, and the nearest county and state slug. In near-me areas (the "Near you" sheet and the
  closest-by-type banner) store events and clicks carry only `store_type` and `near_me=yes`: no store name,
  record number or distance. Google Maps URLs are never sent anywhere (they hold an address or a farm's point).
- **For other scripts**: `window.track(name, params)`, also named `window.ebtnTrack` (defined by ga.js; missing
  when GA4 is off, so call it as `window.track && window.track(...)`). While the banner is open `<body>` has the
  class `consent-open` (the desktop search bar and the map hide or move on it). A script that runs before ga.js can push `[name, params]` to
  `window.ebtnQ`. `window.ebtnArea(el)` gives the page area of an element, `window.ebtnNear(el)` whether it is in
  a near-me area. site.js wraps it as `track()`.
- **Embed box** (`/embed/`, inside partner pages): its own tiny inline sender (`embedSender`): no cookie, a client
  id in the frame's own localStorage, never in the EEA/UK/CH time zones (no banner in a partner's page), never for
  bots.
- **Optional Cloudflare Web Analytics** (`CF_BEACON_TOKEN`) is the only outside script `safety.mjs` allows
  (cookie-free). Not set today.
- **Guards**: `checkAnalytics` in safety.mjs fails the build when a page mentions `googletagmanager.com`,
  `gtag(`, a `GTM-` id, Google's `analytics.js`/`ga.js` URLs, a known tracker or ads host, or loads any outside
  script but the Cloudflare beacon; with GA4 on, when the ga.js tag is missing, has another id, loads after
  site.js, or the footer has no "Cookie settings"; the embed needs its consent and bot checks and no cookie.
  `scripts/tests/analytics.test.mjs` runs ga.js in a fake browser (US counted, Berlin and London nothing before
  Accept, queue on Accept, nothing after Decline, saved choice wins, Decline deletes cookies, bots), tests
  `mask`, `needsConsent`, the parameter builder, the page context and the events table below.
- **Browser check** (2026-12-22, headless Chrome through playwright-core, GA requests routed and answered 204):
  see TODO.md Done for what was checked. Any browser test: block or fulfil `google-analytics.com` yourself.
- **GA4 side**: parameters show in reports only after they are registered under Admin > Custom definitions (owner
  task in TODO). Keep Google signals off in the property (Admin > Data collection), no Ads links.

### Analytics events (every `track()`/`send()` call; add a row with each new one)
`node --test scripts/tests/analytics.test.mjs` fails when code sends an event this table does not list, or the
table lists one no code sends. Every event also carries `page_type`. Every module sends through `window.track` (set by ga.js; the same function
as `window.ebtnTrack`), so consent, bot opt-out and masking always apply; without GA4 it is undefined and nothing is sent.
| Event | Sent by | Parameters |
|---|---|---|
| `page_view` | `ga.js`, once per page load (not while offline) | `page_type` (`home`, `state`, `county`, `city`, `zip`, `type`, `incentives`, `new`, `stopped`, `chain`, `chains`, `my_stores`, `card_safety`, `partners`, `about`, `404`), `page_state` (code), `page_county`, `page_city`, `page_zip`, `page_kind` (store type slug on type pages, chain slug on chain pages), `theme` (`light`/`dark`), `installed` (opened as the app), `connection` (`4g`, `3g`, `2g`, `slow-2g`; Chrome only), `list_count` (store cards on the page), `missing_path` (404 only, masked) |
| `scroll`, `user_engagement` | `ga.js` | `percent_scrolled` 25, 50, 75, 90 (pages at least 1.25 screens tall); engaged time in `_et` when the page is hidden |
| `ui_click` | `ga.js`, every link, button, summary and option | `click_kind` (`link`, `button`, `summary`), `click_area` (`header`, `hero`, `search`, `sticky_search`, `breadcrumbs`, `filters`, `map`, `list`, `main`, `sidebar`, `faq`, `after`, `footer`, `tabbar`, `sheet`, `popup`, `near_top`, `scroll_buttons`, `tools`), `sheet` (in a sheet: `search`, `near_me`, `zip`, `menu`, `app`), `link_type` (`internal`, `hash`, `outbound`, `directions`, `tel`, `mailto`), `click_url` (internal: path; outbound: host and path; never for directions), `click_text` (label, masked; `store` for a store in a near-me area), `click_id`, `position` (place in its list, or tab number) |
| `faq_open`, `section_open` | `ga.js`, a `<details>` opened | `question`, `position`; other sections: `section`, `click_area` |
| `print`, `theme_change`, `js_error`, `confirm_note_view`, `offline_view` | `ga.js` | print: `list_count`; theme: `theme`; error: `error_message`, `error_source` (file:line; also promise rejections; at most 5 a page); confirm note: the "Call the store to confirm" box came on screen (once a page); offline: `pages` opened with no signal since the last hit (sent once back online) |
| `consent_choice` | `ga.js`, after Accept (a Decline is never sent) | `choice` (`granted`), `via` (`banner`, `settings`) |
| `store_popup_open`, `store_popup_close` | `site.js`, the store pop-up | `store_type`, `record_id`, `state` (or `near_me` instead of the last two), `found`, `via` (`list`, `map_pin`), `click_area` (`map` for a pin); close: `seconds` |
| `store_save`, `store_unsave` | `site.js`, bookmark on a card or Save in the pop-up | `via` (`card`, `popup`), `store_type`, `record_id`, `state` (or `near_me`), `saved_count` |
| `directions_click` | `site.js`, Directions on a card or Get directions in the pop-up | `via`, `click_area`, `store_type`, `record_id`, `state` (or `near_me`) |
| `report_open`, `report_store` | `site.js`, Report a problem in the pop-up | `record_id`, `state`; report: `reason` (`closed`, `no_ebt`, `wrong_address`, `wrong_type`) |
| `filter_select`, `kind_pick` | `site.js`, type chips on lists; the home kind buttons | `store_type` (code or `all`), `shown` (cards left); `kind` |
| `search`, `search_select`, `search_abandon` | `site.js`, the search card and sheet | search (submit, ZIP row): `search_term` (masked), `query_kind` (`zip`, `number`, `place`, `place_number`), `query_length`, `results`, `counties` (ZIP), `outcome` (`zip`, `place`, `no_results`), `via` (`submit`, `row`); select: `search_term`, `position`, `place_type` (`City`, `County`, `State`), `link_path`, `via` (`tap`, `keyboard`); abandon (sheet closed with text and no search): `search_term`, `suggestions` |
| `near_me_click`, `near_me_result`, `near_me_forget` | `site.js`, Use my location / Near me | click: `via` (`button`, `sheet_row`), `cached`; result: `outcome` (`found`, `none`, `denied`, `unavailable`, `timeout`, `error`, `load_failed`), `results` (max 20), `banner_types`, `nearest_state`, `nearest_county` (slug), `cached`. Never a position or a distance |
| `sheet_open`, `sheet_close`, `menu_open` | `site.js`, the bottom sheet and the phone menu | `sheet` (`search`, `near_me`, `zip`, `menu`, `app`); close: `how` (`done`, `scrim`, `escape`, `drag`, `forget`) |
| `share`, `page_jump` | `site.js`, Share button; scroll buttons | `method` (`web_share`, `clipboard`, `prompt`), `outcome` (`shared`, `cancelled`, `copied`, `shown`); `dir` (`top`, `bottom`), `from_pct` |
| `get_app_click`, `app_install_prompt`, `app_installed`, `sw_install` | `site.js`, Get app (tab bar, sidebar, menu), the install prompt, the service worker | `via` (area), `method` (`prompt`, `ios_steps`, `steps`); `outcome` (`accepted`, `dismissed`); none; `kind` (`first`, `update`) |
| `my_stores_view` | `site.js`, `/my-stores/` after checking each saved store against the latest county JSON | `saved`, `gone` (no longer in USDA's list) |
| `search_bar_open`, `search_bar_use` | `site.js` (last block), the sticky search bar from 641px, only while the form is docked | open: `via` (`sticky`), `how` (`click`, `slash`); use: `via` (`sticky`), `kind` (`submit`, `pick`, `near`, `type`), `type` (type code or `all`, kind `type` only). Never the query text (the `search` event already carries it, masked) |
| `not_found_view`, `not_found_click` | `notfound.js`, the 404 page | view: `missing_path` (no query or hash; emails and 6+ digit runs masked), `guess_st`, `guess_kind` (first guess's kind or `none`), `suggestions`; click: `position`, `link_kind`, `link_path`, `missing_path` |
| `map_open`, `map_pin_click` | `map.js` (through site.js `mapApi.track`) | open: `where` (`county`, `city`, `zip`, `store`), `stores` (points on the map); pin: `type` (store type code). Never the visitor's position; stores in the map's "Stores near me" list are near-me (ga.js `nearArea`) |
| `embed_view`, `embed_click` | `embed.mjs` (inline, own sender) | `zip`, `results` (-1 when the list failed), `zip_given`, `parent_host`; click: `link` (`see_all`, `logo`), `parent_host` |

### Secrets and variables
Secrets: none required. Optional: `INDEXNOW_KEY`, `CF_BEACON_TOKEN`, `CENSUS_API_KEY`. The food access file needs
no secret. Variables: `EBT_STATES` (`all`, set), `GA4_ID` (set to `G-FTBNMV7NS1`; turns on `ga.js`, the banner,
Cookie settings and the Report button). Census needs a free key (the API now answers `missing_key` without one);
the line is left out without it.

## Context data repository (owner 2026-12-22): `ebtnearby/ebtnearby-data`
Slow-changing context data is pulled and rolled up to counties in the public repo **ebtnearby/ebtnearby-data**
(its own CLAUDE.md and README), which publishes small JSON files as release assets. Large downloads never run in
the site build. Today: `food-access.json` (USDA ERS Food Access Research Atlas, tract level -> county; workflow
there twice a year, publishes only when ERS's zips change). Read here by `scripts/lib/foodaccess.mjs` from
`releases/latest/download/food-access.json` (one request, no key; override with env `FOOD_ACCESS_URL`), cached
in `.cache/state/food-access.json`, refreshed every 30 days, never in `--offline` runs. Missing or broken file:
the line is left out, the build never fails.
- **County pages** show the 2019 supermarket figure (`lram`): "About 30% of people in Fulton County (about 1 in
  3) live far from a supermarket or large grocery store: more than 1 mile away in a town, or more than 10 miles in
  the country. Source: USDA Food Access Research Atlas, 2019." The file also has the 2025 SNAP-store figure
  (`sram`), not shown: it counts convenience and dollar stores as access.
- **County matching** (`findCounty` in census.mjs, used for the Census line too): exact key, then a loose key for
  the feed's spellings (Du Page, Miami Dade, Sainte Genevieve, Muhlenburg, "Nw Hills County"...), then without the
  ending when unique in the state; "city" is never dropped (Virginia). 3,118 of 3,135 counties get the line; not
  covered: Connecticut planning regions (the 2019 atlas has the old counties), 3 old Alaska areas, Bedford City VA,
  Guam, Virgin Islands.

## Local
    node scripts/build.mjs --states all          # check, then pull only changed states (first run: all, 5-8 min)
    node scripts/build.mjs --states all --full   # pull every state (about 325 calls)
    node scripts/build.mjs --if-changed --check  # only the check (one call): prints skip or "something to do"
    node scripts/build.mjs --offline --states all # rebuild from .cache/raw (under a minute)
    node scripts/build.mjs --resume               # reuse states pulled in the last 24 h
    node scripts/serve.mjs                        # http://localhost:8080/
    node scripts/test.mjs
Local runs write `.cache/state/` too; to simulate a first run, delete `.cache/state/`. Screenshots: drive the
installed Chrome over the DevTools protocol (headless, fake geolocation); there is no Playwright here.
Local runs write `.cache/state/` too; to simulate a first week, delete `.cache/state/`. Screenshots: drive the
installed Chrome over the DevTools protocol (headless, fake geolocation); there is no Playwright in the repo (a
scratch install of `playwright-core` with `channel: 'chrome'` works). **In every browser check, route
`google-analytics.com` and answer 204 yourself** (log the `/g/collect` URLs, never let a test hit reach GA4), and
remember `ga.js` ignores automated browsers: to see hits, set a normal user agent and override
`navigator.webdriver` to false in an init script. `GA4_ID=G-FTBNMV7NS1 node scripts/build.mjs ...` builds with GA4 on.

## Adding a page type
Write it in `pages.mjs` (return `path`, `title`, `description`, `main`, `schema`, optional `noindex` (utility
views only), `tools`, `feed`, and `bar: { kind, n }` for a list page, with its minimum in `quality.mjs`
`checkBar()`), decide in `quality.mjs` when it is built and where its stores go below the bar, push it in `build.mjs` section 5, add its file count to `plan()` / `staticFiles`, link it from somewhere,
and make sure `site.test.mjs` still passes (one H1; list pages need the count H1, schema and FAQ).

## Pitfalls learned
- Only " 0" is junk at the end of names; other trailing digits are store numbers.
- The feed spells some cities two ways and some Virginia cities without "City": see Cleaning rules.
- CSS: a background list needs one `background-repeat`/`background-size` value per layer, or the list repeats
  and gradients tile into visible blocks.
- `dist/_headers` is Cloudflare Pages syntax and **GitHub Pages ignores it**. Security headers (`X-Frame-Options:
  DENY` except `/embed/*`, nosniff, Referrer-Policy, Permissions-Policy) must come from Cloudflare Transform Rules
  (Rules > Transform Rules > Modify Response Header) on the proxied domain. GitHub Pages sets `max-age=600` on all files.
- `site.test.mjs` reads every `/data/**/*.json` store file; new index files (`places.json`, `counties.json`,
  `zip/`) must be excluded there.
- `safety.mjs` allows exactly one input (`#q`). A new input anywhere fails the build: that is on purpose.
- The guard compares only states both runs have, so adding a state never trips it.
- Fingerprint SQL (ArcGIS hosted, SQL Server rules): integer sums overflow and the whole query answers only
  "Unable to perform query", so every weighted term starts with `CAST(... AS FLOAT)`; values stay integers under
  2^53 so sums are exact in any order. `CHAR_LENGTH` ignores trailing spaces and `POSITION` is case-insensitive
  (the JS side copies both). `Zip4` has non-numeric values ("94ND", blanks), so it is never CAST. If a new term
  is added, check it matches `fingerprintRows` on all 53 states before relying on it (a mismatch only warns, but
  costs a re-pull).
- Leaflet marker buttons answer Enter only for Leaflet's own popups: map.js listens for Enter/Space itself (`onPress`).
  The sticky search bar respects this by moving the one form, never by adding a second one.
- The guard compares only states both weeks have, so adding a state never trips it.
- A new `track()`/`send()` event must get a row in "Analytics events" (`analytics.test.mjs` fails otherwise), and
  a new page function in `pages.mjs` gets its `page_type` from `withKinds` (add it to `KINDS` in analytics.mjs
  if the snake-case of its name is not a good report name).
- Never send a Google Maps URL or a store's distance from the visitor: directions links carry a store address or
  a farm's map point, and a near-me store pins down where the visitor is. `ga.js` drops maps URLs itself.
