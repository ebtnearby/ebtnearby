# EBTNearby

Where you can use EBT/SNAP: a pure static site (HTML, CSS, vanilla JS, JSON) on GitHub Pages, rebuilt by a GitHub
Action whenever the public USDA SNAP retailer data changes (checked every 6 hours; only the changed states are
pulled). No server, no database, no framework, no npm dependencies, no AI. Live at https://ebtnearby.com (repo
`ebtnearby/ebtnearby`). TODO.md is the short checklist.

**Who it is for:** people with an EBT card, mostly on a phone, often standing somewhere with a weak signal. Also
food banks, churches and caseworkers who print or embed lists. Write plainly, big text, short sentences.

## Read first (2 minutes)
- **Hard rules:** "Rules that are never broken" below. `scripts/lib/safety.mjs` checks them on every page during
  the build, and the tests check the rest. No dashes (em or en) or emojis in visible text.
- **Before you change anything:** read TODO.md (its "Work in progress" list names the branches being built right
  now), then the section here for the area you touch. Check `git log`, `git branch -a` and `git worktree list`:
  other agents may be working in their own worktrees. Add a TODO item if the work is new.
- **Analytics:** never add or change a GA4 loader without keeping the owner switch and the live-host check (see
  "Owner switch" under "Analytics and consent"); every page must load ga.js only through `gaHead`'s inline loader.
- **Work on a branch in its own worktree** ("Way of working"). Never push `main` without the owner's go.
- **Before you report done:** the "Before you push" checklist, then mark the TODO item done and bring this file up
  to date, in the same commit as the change.
- **Do not ask what is already decided here** ("Owner decisions" has the list with dates). Ask the owner only for
  the open items in TODO.md ("Owner decisions"), anything that costs money, changes hosting, or publishes a new
  kind of data.

## Way of working
- **One branch per change, in its own worktree:** `git worktree add <scratch>/ebt-<name> -b <name> main`. Never
  edit or build in the main checkout while others work; never touch another worktree.
- **Local data in a worktree:** copy `.cache/raw/` from the main checkout (or symlink it for read-only `--offline`
  builds) and keep a private `.cache/state/` in the worktree. For the last production state, download the newest
  release: `gh release download <state-YYYYMMDD-N> -R ebtnearby/ebtnearby -p state.tar.gz` and untar it into the
  worktree's `.cache/`. **Never write the main checkout's `.cache/` from a worktree build** (several helpers did on
  2026-12-22 and its `state/` stopped matching production).
- **Commits:** explicit paths only (`git add <file> ...`, never `git add -A` or `.`), never `.DS_Store`, never
  data or generated pages (`dist/`, `.cache/`), never a token. Messages say what changed and why and end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Check `git diff --cached --stat` before each commit.
- **Merging parallel branches:** merge one at a time into an integration branch, keep both sides' intent, run the
  whole checklist after the last merge. Docs (this file, TODO.md, README) merge by union, then are made coherent.
- **Push and deploy:** pushing `main` deploys nothing by itself (Pages is deployed by the update Action); a run by
  hand of "Update when USDA data changes" ships code changes. Both only with the owner's go.

## Before you push (one checklist)
1. `DATA_BASE=http://localhost:8766/ GA4_ID=G-FTBNMV7NS1 node scripts/build.mjs --offline --states all` (needs
   `.cache/raw/`, see Local; the local `DATA_BASE` makes the pages read the data set from `dist-files/` through
   `serve.mjs`, see "Data site"; never commit it). Read its `data site ...` line too. The
   build runs `safety.mjs` and `checkBar()` on every page and fails on a broken rule. Read its `plan:`, `cut:`,
   `pages by kind:` and `built ... pages, ... files` lines; report changes to them.
2. `node scripts/test.mjs`: every test passes (117 and 1 skipped on 2026-12-23).
3. Build once more **with GA4 off** (`DATA_BASE=http://localhost:8766/ node scripts/build.mjs --offline --states all`, no `GA4_ID`) and run
2. `node scripts/test.mjs`: every test passes (71 on 2026-12-22).
3. Build once more **with GA4 off** (`node scripts/build.mjs --offline --states all`, no `GA4_ID`) and run
   `node scripts/test.mjs` again: no page may load `ga.js` or talk to Google, and everything else must still work.
4. Browser checks (Playwright is not in the repo; a scratch `playwright-core` with the installed Chrome works):
   `PLAYWRIGHT=<path>/playwright-core node scripts/tests/map.browser.mjs` and
   `node scripts/tests/site.browser.mjs`, `node scripts/tests/mapapp.browser.mjs` and
   `node scripts/tests/client.browser.mjs [screenshot dir]`, `node scripts/tests/incentive.browser.mjs` and
   `node scripts/tests/embed.browser.mjs` (partner widget), `node scripts/tests/location.browser.mjs [screenshot dir]`
   (saved location and its chip), `node scripts/tests/markets.browser.mjs [screenshot dir]`
   (farmers market details; needs `.cache/state/markets.json`) (same variable; need the GA4-on build), and for the home
   tile map `node scripts/tests/statemap.browser.mjs [screenshot dir]` and the home deposit dates and "Near <county>"
   box `node scripts/tests/home.browser.mjs [screenshot dir]`. They answer tiles and GA hits locally. With a
   playwright-core outside a project, point `PLAYWRIGHT` at its `index.mjs`. In any other browser check, route
   `google-analytics.com` and `tile.openstreetmap.org` yourself. Each check starts `serve.mjs`, which also serves
   `dist-files/` on 8766 with CORS, so the data really comes from another origin (as in production); keep 8766 free.
   `PLAYWRIGHT=<path>/playwright-core node scripts/tests/map.browser.mjs`,
   `node scripts/tests/site.browser.mjs` and `node scripts/tests/deposit.browser.mjs` (same variable; need the
   GA4-on build; the deposit check also measures contrast on the real pixels). Both answer tiles and GA hits
   locally. In any other browser check, route `google-analytics.com` and `tile.openstreetmap.org` yourself.
5. Look at the pages you touched at **375 px and 1440 px, light and dark** (`node scripts/serve.mjs <port>`):
   no sideways scroll, nothing under the tab bar (phones) or the sticky search bar (computers), banner not over
   the search.
6. **Page weight**, first visit, gzip -9 of the HTML plus every script and stylesheet it loads, GA4 on, measured
   2026-12-23 on `data-split`: home 57.5 KB, Fulton County 52.4 KB, Atlanta 56.0 KB, 404 53.3 KB; of that site.css
   16.1, site.js 20.7, ga.js 7.3.
   A change that adds more than 1 KB gz to every page says so and why. Recorded additions (2026-12-22): the state
   map 0.9 KB to every page and 1.8 KB to the home HTML; client features (distance, badges, text size) about 2.2 KB
   (site.js +1.2, site.css +0.7, HTML +0.25); the incentive badge and chip 0.9 KB (site.js +0.67, site.css +0.24); map apps about 2.4 KB (site.js +2.1); chain pages site.css +0.9. Saved location and its chip (2026-12-23) about 2.3 KB (site.js +1.7, site.css +0.5, ga.js +0.07): the location store every script now shares, the chip and its CSS. Near me from anywhere (2026-12-23, `near-fix`): site.js +0.77 KB gz (the fresh-position check and "Update my location"); map.js +0.6 (loads only on tap).
   Maps (Leaflet, map.js and map.css, about 52 KB gz) and the tiles never count: they load only on tap; nor do
   `near.js` (5.3 KB gz, once a location is shared, cards are drawn in the sheet or a map, or on My stores),
   `mapapp.js`, `statemap.js` (home, after load) and `chainnear.js` (chain-in-state pages).
   Share-card tags add about 0.12 KB gz to every page's HTML (2026-12-22); the card PNGs load only when shared.
   Farmers market details (2026-12-22): +0.52 KB gz to every first visit (site.js +0.42, site.css +0.10); about
   0.2 KB gz more HTML on the 269 county pages with a matched market (largest +0.54, Clackamas County, OR).
7. No dashes: `grep -rlE '—|–|&mdash;|&ndash;' dist --include=*.html` prints nothing.
7b. Sizes: `dist/` (pages, under 950 MB) and the data site (cards + 3 sets, the build's `data site` line, under
   950 MB). Report changes.
8. Update this file and TODO.md in the same commit.

## Owner decisions (with dates; do not reopen)
- 2026-12-22 Rules below ("owner spec"); out of scope list; no Python, Node only; GitHub Pages deployed by the
  Action; keep the 1 s pause between API calls.
- 2026-12-22 Change-driven updates ("update only data that had changed"), replacing "keep it weekly": check every
  6 hours, pull only changed states, full refresh every 28 days. Visitor wording says "Updated when USDA updates
  its list", never weekly.
- 2026-12-22 No thin pages, like DOTDecoded: the quality bar. **City page minimum stays 15** (`CITY_PAGE_MIN`);
  revisit after two weeks of Search Console data.
- 2026-12-22 Smart 404 like DOTDecoded. Sticky search bar for computers ("sticky footer search for the computer").
- 2026-12-22 Maps "like the lawyer project": self-hosted Leaflet, loaded on tap. **Tiles stay on OpenStreetMap's
  free servers** with the attribution visible; switch providers only if traffic grows (one constant, `MAP`).
- 2026-12-22 Directions open in the visitor's map app (Google, Apple, Waze, OpenStreetMap), chosen on the first tap and
  remembered on the device; Google stays the link with JavaScript off ("Directions: choose a map app").
- 2026-12-22 GA4 tracks everything, with consent, through our own light sender (no gtag.js). **The cookie banner
  shows on every first visit everywhere, US included** (DOTDecoded's way); EEA/UK/CH send nothing before Accept,
  everyone else is counted unless they decline. **Searches keep going to GA4, masked** (digit runs other than a
  5-digit ZIP, emails, phones).
- 2026-12-22 **EBT deposit dates pages** (owner design "Deposit dates · Nebraska"): `/<state>/deposit-dates/` and
  the hub `/ebt-deposit-dates/`, facts only from each state agency's own page, rechecked every 6 months. This
  replaces "EBT deposit schedules" in the earlier out-of-scope list. See "Deposit dates".
- Still open: see TODO.md "Owner decisions".

## Rules that are never broken (owner spec, 2026-12-22)
- "Not affiliated with USDA or any state agency." in the **header and the footer** of every page (`SITE.disclaimer`).
  No USDA, FNS or state seals or logos. Nothing that looks like a government site.
- **Contact address: `hello@ebtnearby.com`** (owner 2026-12-25; it replaced the old ArtivicoLab Gmail address and the
  "never show the address" rule of 2026-12-23). Plain `mailto:` links, no JavaScript: the footer in `layout()` has
  "Email us" (subject "EBTNearby") and the address itself as a link (`translate="no"`); `aboutPage()` under `#contact`
  has the Email us button and "Our address: hello@ebtnearby.com". Use no other address anywhere:
  `grep -rI '@gmail' dist assets scripts` must print nothing. Cloudflare's Email Address Obfuscation may rewrite
  live mailto links to `/cdn-cgi/l/email-protection#...`, so check the built files, not the live HTML.
- **Never collect EBT card numbers, PINs, balances or case numbers.** No balance-check forms. The only form on the
  site is the search card (`form#search`, no action, no method, one input `#q` with no `name`, so nothing is
  ever submitted) plus the pop-up's `method="dialog"` close form. `safety.mjs` fails the build on anything else.
  The sticky search bar moves that same form; it never adds a second one.
- **Home farms:** a "Farmers and Markets" record whose name has no market word (`MARKET_WORDS` in `clean.mjs`)
  is treated as a farm or home vendor: no street address, ZIP, ZIP+4 or map point anywhere (pages, JSON, schema,
  snapshot, maps). City and county only. Leans toward hiding.
- **No personal info in analytics** (exact rules in "Analytics and consent"). GA4 records page views and what
  people tap, through our own sender `ga.js`. Never sent: the visitor's position (near me sends only that it was
  used, the result count and the nearest county and state; stores in any near-me list are sent by type only);
  anything that could be an EBT card number, PIN, balance or case number (`mask()`); the page address's query
  string (only `utm_*` and `source` kept). The search query is never put in a URL. No Google Signals, no ads.
  The cookie banner shows on every first visit; EEA, UK and Swiss visitors send nothing before Accept.
- **No page per store.** Store details open in a pop-up from the county JSON.
- **Store lists are plain HTML text** (Google must see them with JavaScript off). Maps are an extra, never the
  only way to see a store.
- **No thin pages, same rule as DOTDecoded:** a page exists only with enough real, distinct data; below the bar it
  is not built and its stores are listed on the parent page; noindex only for utility views ("Quality bar").
- Every list page: H1 with count and place, counts by type, the list, "Get directions", "Call the store to
  confirm", source and pull date, nearby places, a short FAQ, BreadcrumbList + ItemList schema.
- **Don't build** (feature PDF, section 7): store hours or phone numbers (not in the SNAP data; the one exception is
  farmers market days from the USDA farmers market directory, owner 2026-12-22, see "Farmers markets"), balance checkers or
  card/PIN fields, logins or email sign-ups, AI answers about eligibility, payday/cash-advance/gambling ads.
- **Out of scope:** "Can I buy ___ with EBT?" pages, a Spanish version, and anything whose details change often:
  SUN Bucks / Summer EBT. Do not add them. (Deposit schedules and online SNAP retailers were on this list; the owner
  approved them on 2026-12-22 and 2026-12-24, see "Deposit dates" and "Shop online".)
- Never commit data or generated pages (`dist/`, `dist-files/`, `.cache/`). Never put a token in code; GitHub secrets only.
  SUN Bucks / Summer EBT. Do not add them. (Deposit schedules and online SNAP retailers were on this list until the
  owner's decisions of 2026-12-22 and 2026-12-24; see "Deposit dates" and "Shop online".)
- Never commit data or generated pages (`dist/`, `.cache/`). Never put a token in code; GitHub secrets only.

## Stack and why
- **Node.js build, no Python** (owner: "no python pure static"; same as DOTDecoded). Node 22+, `.mjs`, built-in
  `fetch`, `fs`, `crypto`, `zlib` only. Nothing runs on the site except static files.
- **GitHub Pages, deployed by the update Action** (owner: "the weekly has to be done on github"). Pages source
  "GitHub Actions" (`upload-pages-artifact` + `deploy-pages`), custom domain ebtnearby.com, DNS on Cloudflare
  (proxied CNAME to `ebtnearby.github.io`). Limit 1 GB per site: the workflow stops at 950 MB.
- **Two Pages sites** (since 2026-12-23, like DOTDecoded): pages and assets on ebtnearby.com (647 MB), store JSON,
  404 indexes and share cards on **data.ebtnearby.com** (repo `ebtnearby/ebtnearby-files`, about 266 MB with 3
  data sets). The update Action needs the `DATA_DISPATCH_TOKEN` secret to deploy the data site. See "Data site".
- **Change-driven updates**: `update.yml` checks every 6 hours (cron `17 */6 * * *`) with one call; when the
  layer's edit date moved, one statistics call fingerprints every state and only the changed states are pulled;
  nothing deploys when nothing changed; every state is pulled every 28 days. See "Update pipeline".

## Files
| Path | What |
| --- | --- |
| `scripts/build.mjs` | The whole update pipeline (check, pull changed states, guard, diff, model, pages, JSON, sitemap, RSS, 404 indexes, PWA files) |
| `scripts/lib/home.mjs` | Home page "EBT deposit dates" section, the `#near-home` slot with its data and loader, `LOC_HEAD` ("Home: deposit dates and near you") |
| `assets/js/home.js` | The home "Near <county>" box and the state mark on the tile map, loaded only with a saved location |
| `scripts/lib/config.mjs` | Constants: states (50 + DC + GU + VI), store types, limits, `MAP` (tile provider), slugify |
| `scripts/lib/fetch.mjs` | ArcGIS pull: per state, 1,000 rows/call, polite backoff, `feedLastEdit()`, `stateFingerprints()` |
| `scripts/lib/fingerprint.mjs` | Per-state fingerprint terms (SQL + the same in JS), `statesToPull`, `FULL_REFRESH_DAYS` |
| `scripts/lib/snapshot.mjs` | The last run's state: snapshot, 5% guards (total, per state), diff, changes files, 30-day window, page hashes |
| `scripts/lib/clean.mjs` | Name junk, title case, place names, home-farm rule |
| `scripts/lib/model.mjs` | State → counties → cities → ZIP areas (quality bar applied); county labels; centroids; nearest |
| `scripts/lib/quality.mjs` | Quality bar: thresholds, duplicate check, `fullLists`, `pickChainStates`, `chainStateSlug`, `checkBar()` (fails the build on a thin page) |
| `scripts/lib/notes.mjs` | Place notes: sentences chosen by the page's own numbers |
| `scripts/lib/html.mjs` | `layout()` (head with `ga.js`, header, hero, search card, sidebar, footer, tab bar, `#sbar` shell, sheet, pop-up), store cards, `mapPanel()`, schema, FAQ |
| `scripts/lib/pages.mjs` | Every page type (also `RMP_STATES`, the USDA list of states that run the Restaurant Meals Program) |
| `scripts/lib/chains.mjs` | Chain alias table for "Does ___ take EBT?" pages |
| `scripts/lib/census.mjs` | SNAP household share (ACS S2201); `normPlace`, `findCounty` (county matching) |
| `scripts/lib/foodaccess.mjs` | Food access line from `ebtnearby-data` (`food-access.json`) |
| `scripts/lib/markets.mjs` | Farmers market days, foods, EBT way and listing date from `ebtnearby-markets` (`markets.json`): loader, `marketInfo`, `attachMarkets` |
| `scripts/lib/embed.mjs` | The partner embed box `/embed/?zip=` (also `county`, `type`, `limit`, `theme`; search field; reports its height to embed.js) |
| `scripts/lib/recent.mjs` | "Changed recently": new-store badges, stop dates, the 3 nearest alternatives of a stopped store, county JSON `nw` / `gone` |
| `scripts/lib/textsize.mjs` | Text size: the inline head script and the header control |
| `assets/js/embed.js` | Partner widget, written to `/embed.js`: inserts the embed box in an iframe sized to its content, plus "Powered by EBTNearby" (see "Partner widget") |
| `scripts/lib/og.mjs`, `scripts/lib/png.mjs` | Share cards: one 1200x630 PNG per page under `/og/`, drawn in worker threads in plain Node (see "Share cards"); minimal PNG encoder/decoder |
| `scripts/og-assets.mjs`, `scripts/og/` | Dev only (needs Playwright): renders the cards' bases and glyph atlas with Chrome into `scripts/og/` (committed, with Bricolage Grotesque and its OFL licence). The build only reads them |
| `scripts/lib/embed.mjs` | The partner embed box `/embed/?zip=` |
| `scripts/lib/deposit-data.mjs` | EBT deposit schedules per state (official sources, `checked` dates) and `SKIPPED` (states with no page, and why) |
| `scripts/lib/deposit.mjs` | The deposit dates pages: `depositModel` (expands and checks a state's table), `depositPage`, `depositIndex`, neighbors |
| `assets/js/deposit.js` | Deposit pages only (module): the "Find my day" picker, the month calendar; its date math is exported and shared with the build and tests |
| `scripts/lib/foodaccess.mjs` | Food access lines from `ebtnearby-data` (`food-access.json`): supermarket share, no-car and SNAP household counts, low income and low access tracts; `roundCount`, `COUNT_FLOOR` |
| `scripts/lib/embed.mjs` | The partner embed box `/embed/?zip=` |
| `scripts/lib/promo.mjs` | Sister-site side tab: `PROMO_SITES` (PricePrint today), `PROMO_UTM`, `promoTab()` (tab + drawer template) |
| `scripts/lib/notfound.mjs` | The smart 404 page and its indexes (`/nf/`), made from the final page list |
| `scripts/lib/analytics.mjs` | Build side of analytics: `withKinds` (page_type per page function), `pageContext`, `gaHead`, `cookieLink`, the embed's `embedSender` |
| `scripts/lib/safety.mjs` | Hard-rule checks on every page, including `checkAnalytics` and the map rule |
| `scripts/lib/files.mjs` | The data site: `DATA_BASE` (the one setting), `dist-files/` layout, set hash, `builtFile()` for tests (see "Data site") |
| `data-site/` | The files of the repo `ebtnearby/ebtnearby-files` (README, `deploy.yml`, CNAME, robots.txt): copy them there; not used by this site's build |
| `scripts/indexnow.mjs` | Pings IndexNow with changed URLs after deploy |
| `scripts/serve.mjs` | Local preview of `dist/` (clean URLs, 404.html with status 404); `node scripts/serve.mjs <port>`; also serves `dist-files/` with CORS on the port of a localhost `DATA_BASE` |
| `scripts/test.mjs`, `scripts/tests/*.test.mjs` | Unit tests + built-site checks (`node --test`) |
| `scripts/tests/pages.test.mjs` | Chain-in-state, RMP and incentive pages: thresholds, duplicates, slug collisions, 404 guesses, safety; built-site checks |
| `scripts/tests/markets.test.mjs`, `markets.browser.mjs` | Farmers market details: wording, staleness, home farms, loader, county JSON vs cards; cards, pop-up, AA, screenshots |
| `scripts/tests/map.browser.mjs`, `site.browser.mjs`, `statemap.browser.mjs`, `mapapp.browser.mjs`, `client.browser.mjs`, `incentive.browser.mjs`, `embed.browser.mjs`, `location.browser.mjs` | Headless Chrome checks (need Playwright; not in `test.mjs`) |
| `assets/css/site.css`, `assets/js/site.js`, `assets/sw.js`, `assets/icons/` (the owner's leaf logo set, 2026-12-25: favicon 16/32/96, apple-touch, 192, 512, maskable), `assets/favicon.ico` (also served at `/favicon.ico`) | Loaded with every page (site.js: search, sheet, near me, pop-up, filters, My stores, PWA; then the sticky search bar block, the sister-site side tab block and the map app block; `mapapp.js` is the chooser) |
| `assets/js/ga.js` | GA4 sender, cookie banner, site-wide events (only when `GA4_ID` is set) |
| `assets/js/statemap.js` | Home only: the state tile map tips (imported by site.js when `.tilemap` is on the page; its own CSS) |
| `assets/js/mapapp.js` | The map app chooser for directions, imported by site.js only when needed ("Directions: choose a map app") |
| `assets/js/chainnear.js` | Chain-in-state pages only: "Near you right now" (this chain's 5 closest locations, location kept on the phone) |
| `assets/js/near.js` | ES module, loaded by site.js only when needed: distances, Sort by distance, badges on cards drawn in the browser, My stores stop dates and alternatives; its pure helpers are imported by the build |
| `assets/js/map.js`, `assets/css/map.css`, `assets/vendor/leaflet/` | Maps, imported by site.js only on tap; self-hosted Leaflet 1.9.4 (BSD-2, `LICENSE` beside it) |
| `assets/js/notfound.js`, `notfound-guess.js`, `assets/css/notfound.css` | 404 only: reads the missing address, "Did you mean" links (guess logic is pure, tested in Node) |
| `.github/workflows/update.yml`, `tests.yml` | Update when USDA data changes (check every 6 h, build, deploy, save state); tests on every push |

## Deploy emails (owner 2026-12-25: "i want the email for success and failure")
- The last job of `update.yml`, `notify`, posts one comment per run on the open issue "Deploy results" (made on
  first use) that @-mentions `vars.NOTIFY_USER` (default `gradikay`); GitHub emails @mentions by default, no
  password or SMTP secret. It runs after every build that ran (succeeded, failed, cancelled; the failed job and step
  are named) and after a failed check. A scheduled check that found nothing to do sends nothing (4 runs a day).
  Keep the issue open. It never fails the run (`continue-on-error`).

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
| `/<state>/snap-incentives/`, `/snap-incentives/` | GusNIP / Waiver stores, H1 from what the list holds ("19 farmers markets and stores in Indiana offer SNAP incentives"), counts by county (`#inc-<county>`), grouped by program (`Incentive_Program`); `Grantee_Name` is shown as "Grant holder in USDA's data", and as the program name only when it names a program (`PROGRAM_WORDS`: Double Up, Food Bucks...); states under 5 are a section `#st-<state>` of the national page |
| `/<state>/restaurant-meals-program/`, `/restaurant-meals-program/` | Restaurant Meals Program (the RM type page): USDA explainer (state option, who qualifies, card coded by the state; source link), restaurants by county (counties with counts over 300). States under `RMP_MIN` 10 are a section `#st-<state>` of the national page, never of the state page |
| `/<state>/<chain>/` | Chain in a state (`chainStatePage`, owner design 2026-12-22), see "Chain pages" |
| `/<state>/new-snap-retailers/`, `/<state>/stopped-accepting-snap/`, national | Last 30 days; a state page only with 5+ stores, smaller states are a section `#st-<state>` of the national page; the national page is noindex when empty |
| `/<state>/feed.xml` | RSS: new and closed stores |
| `/does-<chain>-take-ebt/`, `/chains/` | Chain pages (106 chains with 50+ locations, plus 30 regional chains from 2 in `REGIONAL`) |
| `/<state>/deposit-dates/`, `/ebt-deposit-dates/` | When EBT reloads: the state's official schedule, a "Find my day" picker, the month calendar (50 states and territories on 2026-12-24, 18 of them from USDA's 2021 list); the hub lists every state with a page. See "Deposit dates" |
| `/<state>/ebt-customer-service/`, `/ebt-customer-service/` | The state's EBT card line from its own agency page (46 states on 2026-12-24), what the line is for, the PIN warning; the hub lists every state. See "EBT help lines" |
| `/shop-online/`, `/shop-online/<state>/` | Stores that take EBT online, from USDA's monthly-read lists. See "Shop online" |
| `/food-deserts/` | National explainer of USDA's food access measures (LRAM vs SRAM, distances, the no-car measure), nationwide figures and a by-state table linking each state's `#food-access`. Built only when the food access file has the household counts |
| `/ebt-card-safety/`, `/partners/`, `/about/`, `/my-stores/` (noindex), `/404.html`, `/embed/` (noindex) | |
| `https://data.ebtnearby.com/og/<page path>.png` (`og/home.png`, `og/georgia/fulton-county.png`) | Share card of each page, on the data site (not pages; not in the sitemap) |
| `https://data.ebtnearby.com/<set>/data/...`, `/<set>/nf/...` | Store JSON and 404 indexes, on the data site; pages and JSON still name them `/data/...`, `/nf/...` |
| `/embed.js` | Partner widget script |
- City slugs never take a reserved slug (type slugs, `snap-incentives`, ...) or a county slug: they get `-city`.
- Chain-in-state slugs (`chainStateSlug`) never take a reserved, county or town slug of that state (towns without a
  page count too, so the URL never moves): they get `-stores`, then `-stores-2`. Today only `/indiana/speedway-stores/`.
- **Light pages** (owner 2026-12-22, "break them down by town ... to make them light"): `PAGE_LIST_MAX = 300`
  for counties, cities and type pages. Largest page about 373 KB raw (Cook County, 41 KB gzipped).
- **File budget:** `FILE_LIMIT = 19000` planned; the build raises the city minimum above `CITY_PAGE_MIN` if needed
  and fails over 20,000 on disk (a leftover of the Cloudflare plan; GitHub Pages has no file cap, size is what
  counts). 2026-12-22 (integrated build): 7,889 pages, 11,281 files, 552 MB; with `more-pages`: 8,718 pages, 12,111 files, 661 MB.
  Share cards (one per page, about 157 MB at 8,718 pages, about 18 KB each) live on the data site (`dist-files/og/`);
  with `DATA_BASE=/` they are in `dist/og/` and counted apart: they must never make the planner cut city pages.
  counts). 2026-12-22 (integrated build): 7,889 pages, 11,281 files, 552 MB; with deposit dates 7,922 pages, 11,315 files.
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
- Restaurant Meals Program per state: `RMP_MIN` 10 (below: section `#st-<state>` of `/restaurant-meals-program/`;
  cut `rmpThin`, New Jersey's 1 in 2026-12-22 data).
- Chain in a state: `CHAIN_STATE_MIN` 15 (the city bar: it is a slice of the state's list too). Not built when the
  state holds `DUP_OVERLAP` or more of the chain (`chainStateNational`: the chain page already is that list, so it
  shows "<chain> in <state> by county" `#in-<state>` instead: Publix in Florida, H-E-B in Texas, 37 in all) or when
  the list repeats one the state's pages show in full (`fullLists`: county pages, type pages, the state page's
  sections; `chainStateDup`, none today). 2026-12-22: 828 pages, cut 763 thin, 37 national, 0 dup.
- noindex only for utility views: `/my-stores/`, `/embed/`, `/404.html`, and the national new / stopped pages
  while they are empty (they are linked from every footer). `checkBar()` fails the build on noindex anywhere else
  and on any built page under its minimum or repeating its county; `site.test.mjs` checks that noindex pages have
  no canonical and are not in the sitemap, that every other page has one self canonical and is in the sitemap,
  and that every `#section` link finds its id.
- 2026-12-22 data (cuts): `{"countyThin":245,"cityUnder5":12595,"cityThin":4638,"cityDup":676,"zipThin":664,
  "typeThin":9,"typeDup":0,"incentiveThin":3,"incentiveDup":0,"changesThin":0,"rmpThin":1,"chainStateThin":763,
  "chainStateNational":37,"chainStateDup":0}` (`cityUnder5` never had pages). Pages (branch `more-pages`): 2,891
  counties, 3,071 cities, 1,433 ZIP areas, 309 type pages + 9 RMP pages, 7 incentive pages, 828 chain-in-state
  pages; 8,714 in the sitemap (was 14,121, then 7,885), 4 noindex.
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

## Deposit dates (since 2026-12-22, owner design "Deposit dates · Nebraska")
- **Pages:** `/<state>/deposit-dates/` (H1 "When does EBT reload in <State>?") for each state in `DEPOSIT`
  (`scripts/lib/deposit-data.mjs`), and the hub `/ebt-deposit-dates/` (every state with a page, its window and
  what decides the day; the others named with "check your notice"). Hero: breadcrumbs, H1, a lead with the window,
  the time and the rule, a gold lock note, and the green "Find my day" card (`hero.tiles`). Main: "The full
  schedule" table with the source line, "<Month YYYY> at a glance" calendar, "Good to know" (benefits did not
  show up; weekends and holidays; where to spend it, with the state page and its store count; balance: no). Aside:
  "Other states" (neighbors with a page, `NEAR` in deposit.mjs) and "All states" (the hub). Linked from each state
  page's jump list and the footer ("EBT deposit dates"). Indexable, self canonical, in the sitemap; BreadcrumbList
  + FAQPage schema. page_type `deposit_dates` and `deposit_index`.
- **Facts (hard rule):** only from the state agency's own page (state DHHS/DSS/HHS site, its policy manual, rule
  or an official PDF), fetched on the day in `checked`, named in `source` (and `also`). Never a blog, a benefits
  app's site (Propel, Providers), a news site or memory. A state without such a page gets **no page**: it stays in
  `SKIPPED` with the reason. **Exception (owner 2026-12-24, "mention that the 21 states deposits are from 2021 and
  people should check"):** the 18 states with no such state page (AZ CA CO DE FL GU ID LA MA ME MN NH NJ NV NY OH VI
  WV) use USDA's national "SNAP Monthly Issuance Schedule for All States and Territories" (updated November 4, 2021),
  marked `usda2021: true` with `source: USDA_2021`. Such a page says so in the lead ("USDA's 2021 list:"), in a
  boxed note above the table (`.dp-old`: the schedule is from 2021, states can change their days, check the notice or
  the number on the back of the card), in its source line ("Copied from the 2021 list"), in its meta description, on
  its hub row, and in the picker's answer. Their notes (LA elderly/disabled, NY outside NYC only, NJ 7th digit and
  Warren County, ID and NV whose birth year) are USDA's own caveats. Still `SKIPPED`: MD (USDA goes by the first three
  letters of the last name and the state's sources disagree), PA (county and business days), WA (date on each
  notice). When a state's own page states its schedule, replace its 2021 entry with a normal one. Phone numbers and site
  names only when printed on an official page (the design's Nebraska SNAP line and ACCESSNebraska were not, so
  they are not shown). Weekend and holiday wording only when the official page says it (`weekend`); otherwise the
  page says the source does not say and to check with the number on the back of the card. Notes that change
  someone's date (IL and TX older cases, SC cases before 2012, HI direct deposit, NC no SSN) are shown under the
  table, and IL/TX add "If your case is older, your date may differ" to the picker's answer.
- **Calendar reminder:** once a day is picked (or at once for single-day states), "Add a monthly reminder to my
  calendar" downloads `snap-benefits-day.ics` (`reminderIcs` in deposit.js): an all-day event on the next deposit
  day repeating monthly on that day of the month, with the state's deposit page as its link. Made on the phone from a
  Blob, nothing sent; event `deposit_reminder` with no params. It cannot follow weekend shifts or schedule changes.
- **Recheck every 6 months (next by 2027-06-22)**, and when a state announces a change (CT changed on
  2026-03-01): fetch each `source` again, update the table and `checked`. A state whose page disappears or stops
  stating the schedule moves to `SKIPPED`. Weaker sources to recheck first: OK (2011 news release, confirmed by a
  2023 one), VT (2023 news item), VA (VDSS schedule hosted on ConnectEBT), MT (undated card mailer).
- **Picker and privacy:** buttons only (digits, two rows of digits, letters, months then A to K / L to Z; one
  day states show the answer with no buttons), `aria-pressed`, the answer in an `aria-live` region, hidden until
  `deposit.js` runs (without JS the card points to the table; table and calendar are static HTML). Nothing is
  stored, nothing goes in the address, no input field (safety.mjs's one-input rule holds). The card has
  `data-private`: ga.js sends no `ui_click` for anything inside it, and `deposit_pick` carries only `key_kind`
  (never the digit, the day or how far away it is, which with the date would give the digit away).
- **Calendar:** drawn at build time for the build month (`calendarHtml`, shared with the browser); deposit.js
  redraws it for the visitor's current month and marks "Your day" after a pick. Dates are calendar days; next
  deposit math (`nextDeposit`) skips a month too short for the day (no state uses a day past the 28th).
- **Add or change a state:** fetch its official page, add the entry (schema at the top of deposit-data.mjs;
  `depositModel` throws on a missing or doubled key), remove it from `SKIPPED`, build, run
  `scripts/tests/deposit.test.mjs` and `deposit.browser.mjs`.
- **Weight:** deposit.js 2.9 KB gz, loaded only on these pages; site.css grew 1.3 KB gz (13.0 to 14.4 KB) for every page.
- **Countdowns (owner 2026-12-24: "ebt deposit dates timers, that show them when payment bout to hit"; "dont
  increase those card size ... or do like a watermark timer in the background"):** all in the visitor's browser
  from the same official days, counting to the START of the day on the visitor's own clock (the official `time`
  is said beside it where the state gives one; we never claim an hour the state does not). Math in deposit.js
  (`windowStatus`, `parts`, `shortLeft`, `startOf`, tested in deposit.test.mjs).
  - Deposit page card: before a pick, "Next <State> deposits start in 7 days 19 hr." (or "going out now") in place
    of the hint; after a pick (single-day states at once), a compact days/hrs/min/sec row under the answer, gold
    ring and "Almost here" under 24 hours, "Today is your day" on the day. The answer box is now
    `.dp-out > .dp-say[aria-live]`: the timers sit outside the live part and are `aria-hidden` (the answer says
    the date), so screen readers are not read every second. Nothing is stored or sent (the card is `data-private`).
  - Home tiles: `cdEl()` + the inline `DEP_TICK` script in home.mjs (every `[data-dcd="first,last"]`, every 30 s):
    "Now" while today is in the window, else "In 9d 19h" (dot under a day). Absolute in the tile's free right corner
    from 900 px; under 900 px a big faint watermark behind the text. aria-hidden, in the HTML empty, so no tile
    grows and nothing moves. The Near box shows the same at the right of its "<State> deposit dates" heading
    ("Going out now" / "In 11d 19h"; home.js calls `window.ebtnDepTick` after drawing); box heights unchanged.
  - Weight (gzip -9): deposit.js 2.8 to 4.4 KB, home.js 4.5 to 4.7 KB, site.css +0.5 KB, home HTML about +0.4 KB.

## Home: deposit dates and near you (owner 2026-12-23)
Owner: "why the home page does not have the ebt deposit dates??? it should have at least some and when someone pin
their location it should show them their stuff on the home page like the stores near them the deposit date and their
state in the map should be highlighted". Code: `scripts/lib/home.mjs` (build), `assets/js/home.js` (browser),
the "home: deposit dates and near you" block at the end of `site.css`.
- **"EBT deposit dates", for everyone** (static HTML, crawlable; `depositHome()`): after the kind cards and the
  state map, before the chains. The 8 states with a deposit page and the most stores (`HOME_DEPOSIT_N`), each a
  tile "Texas / 1st to 28th / of every month" linking its `/<state>/deposit-dates/`, then "All <N> states with
  deposit dates" (the hub) and "Not listed? Your approval notice has your date, or call the number on the back of
  your card." Facts only from `deposit-data.mjs` through `depositModel` (same windows as the hub). 4 across, 2 on
  phones; the kind cards' look (warm white, dark outline). It is after the map on purpose: phones keep the kind
  cards and the whole map card on the first screen.
- **"Near <county>", only with a saved location** (`window.ebtnLoc`, see "Saved location"): `#near-home` at the top
  of main (above My stores). Drawn by `home.js`: the closest stores (the 4 nearest county files of
  `/data/counties.json`, straight-line miles, home farms skipped, like Near me; 5 rows from 760 px, 3 on phones;
  name opens the store pop-up, Directions goes through the map app chooser), "All stores in <county>", the state's
  deposit window and rule with "Find my day in <State>" (a single-day state: "On the 1st of every month" and "See
  the <State> calendar"; a state without a page: "Check your notice", the hub's wording, and "Other states"), and
  "<State>: N stores" and "<ST> on the map". Its data is inline (`#home-data`: per state with a page `[window,
  rule, single day, url]`, about 0.8 KB gz). Title "Near <place>" (the saved place name, else the nearest county).
  More than 150 miles from any county: "No stores on this site are near your saved location".
- **Your state on the map:** the tile gets `.you` (gold fill and a white 2 px ring, so it is not the hover look
  alone; `aria-label` "GA, your state") and "Your state: Georgia" with the same swatch shows under the map heading
  (`.you-key`, every width).
- **No layout shift:** `LOC_HEAD` (inline in the home `<head>` only, `head` in `layout()`) adds `html.hloc` before
  the first paint when `ebtn-loc` is valid (same rule as `readLoc`: finite point, under 30 days). With it the slot
  keeps the box's exact height (`calc(34.6rem + 3px)`, from 760 px `calc(26.55rem + 3px)`; every size in the box is
  rem with nowrap, ellipsis or fixed line counts, so text size Large and Extra large scale both together) and the
  "Your state" line keeps its line. Without a location nothing is reserved and `home.js` never loads. A location
  that arrives on the page (Near me, a map, another tab) or the X removes it: the box appears or goes and the space
  with it (the visitor asked for it). **Change a size in the box, change the two `min-height`s** (the browser check
  compares the slot at DOMContentLoaded with the drawn box).
- **Loading:** a 0.3 KB inline loader in the home HTML imports `home.js` (4.4 KB gz, with its CSS injected) when
  `html.hloc` is set or on `ebtn:loc`; it reuses `window.ebtnApi` (county JSON cache, miles) and near.js's
  `fmtMiles` (same URL, so one copy). It follows `ebtn:loc` (new point: redrawn; null: removed).
- **Privacy:** the box is `[data-private]` (no `ui_click`: its links name the county) and `[data-near-list]`
  (store taps carry the type only). One event, `home_near_click` { `link` }. Nothing new is stored or sent.
- **Chains in your state** (owner 2026-12-25: "when location is set users should see chains in their state that takes
  ebt"): `data/chains-by-state.json` (build.mjs: per state, up to 10 chains with locations there, most first,
  `[name, chain-in-state page or chain page, count]`). The home box ends with one sideways-scrolling row of pills
  "Chains that take EBT in <State>" plus "All chains" (the reserved `.nh-slot` height grew to 39.875rem + 3px,
  31.5625rem + 3px from 760px, measured). `/chains/` gets the same row in `#chains-near` (`assets/js/chainsnear.js`,
  loaded like home.js only with a saved location; `LOC_HEAD` on that page reserves 6.4rem), state = nearest county.
- **Weight (2026-12-23, gzip -9):** home HTML +1.3 KB gz (deposit section 0.5, `#home-data` 0.8, loader and head
  script the rest); site.css +0.6 KB gz on every page (18.1 to 18.7: deposit tiles, the reserve, the tile mark).
  `home.js` 4.4 KB gz loads only with a saved location (like near.js).
- **Checks:** `PLAYWRIGHT=<path> node scripts/tests/home.browser.mjs [screenshot dir]` (GA4-on build): no location
  (8 tiles, nothing reserved, home.js not loaded); saved Atlanta at 390 and 1440, light and dark (title, stores,
  distances, 44 px Directions, Georgia window and link, county and state links, GA tile and key, slot height and the
  kind cards' offset the same at the first paint and after, contrast, no sideways scroll); pop-up and
  `home_near_click` events, no place or coordinate in any hit, no `ui_click` from the box; the X removes box, space
  and mark; a location arriving on the page (Los Angeles: California has no deposit page) and a new point (Rhode
  Island, one day); 320 px with extra large text. Contrast measured 2026-12-23: box 6.45:1 light, 6.62:1 dark;
  deposit section 4.95:1 light (the shared `--ink-2` lead), 7.28:1 dark; map key and tile 9.13:1.

## EBT help lines (`helpline.mjs`, `helpline-data.mjs`)
Owner 2026-12-24: "check the help line numbers and add after careful work". Each number is copied from the
state agency's own page (source name, URL and checked date in `helpline-data.mjs`); never from USDA's PDF, a
vendor site or a search result. 45 states matched USDA's list; Utah uses the state's 1-800-997-4444 (USDA's PDF
says 800-997-7414); AZ, CO, ME, MN, NH, NY and GU are `null` (their pages block scripts or print no number): no
page is built for them (too thin) and the hub says to use the number on the back of the card. TTY and hours only
where the same state page gives them. Every page says "Your state will never ask for your PIN by text or email"
and warns about fake support numbers. No portal or balance links. Linked from the state page jump list and the
footer. Recheck every 6 months (next by June 2027); update `checked` only after rereading the state page.

## Chain pages (`chains.mjs`)
Alias table of regexes on the lower-cased name, first match wins (put specific before general, e.g. Giant Eagle
before Giant Food). A page only with `CHAIN_MIN = 50` locations. **Regional chains** (2026-12-25, owner "build the regional store pages"): `REGIONAL`
in `chains.mjs`, stores people searched for by name in Search Console, get a page from `REGIONAL_MIN = 2`
(`chainMin`). Each pattern was checked by hand against USDA's names; a third element limits it to the chain's own
states (`chainOf(name, st)`: "Save Mart 12" in Maryland is not the California chain). Names shared by unrelated
independents (Bravo, Foodland, MegaMart, Galleria, Lucky) stay out. Add one only after counting its matches and
reading a sample of the names. Its state rows link to the chain-in-state page,
else the chain page's own `#in-<state>` county list (state is most of the chain), else the state page
(`chainStateLink`); state pages list "Chains that take EBT in <state>" (their chain-in-state pages).
**Chain page FAQ** (2026-12-25, from the first Search Console day: people search "does <chain> accept ebt",
"take food stamps", "take ebt online"): every one, accept food stamps, what to buy, online (stores only: the
real answer from USDA's online lists, `chainOnlineStates` in `shop.mjs`, the same word match as the chains
index phone icon; a chain on no list is told a delivery service may still carry it, never "no EBT online"),
cash back (SNAP never; cash benefits on the card maybe), PIN. Visible and in `FAQPage` JSON-LD with the same text.
**Chain in a state** (`/nebraska/dollar-general/`, owner design "Chain in state · Dollar General in Nebraska",
2026-12-22): breadcrumb Home > Chains > <chain> > <state>; a light hero (`hero.cls = 'cs'`) with the count huge
in `--tint` beside the H1 "<N> <chain> stores take EBT in <state>", the lead "<N> of <state>'s <total> SNAP
retailers are <chain> locations...", a gold `.confirm` "Stores are authorized one by one..."; on the right a dark
tile map card "<chain> · other states" (`TILE_MAP`: here gold, has the chain green and linked, none listed dim,
text 5.2:1 or more). "By county": two columns of counties with the chain's real count, linked to county pages.
"Near you right now" (sidebar, `assets/js/chainnear.js`, hidden without JS): with the saved location
(`window.ebtnLoc`, see "Saved location") or Use my location, reads the nearest county files (inline `#cnear-data`: county JSON, centroid, the
chain's record ids) and lists the 5 closest, numbered, with Directions; names open the store pop-up; a near-me area
(`.smap-here[data-near]`), so taps carry the store type only; the "ZIP code or city" link focuses the one search
box (no second input). Then the place note (`chainStateNote`), the full store list by county (pages over 300 stores
have only the county counts), cities with the most, and "Good to know" (FAQ: does every one take EBT, what can I
buy, which county has the most; "EBTNearby is not affiliated with <chain>"). No online EBT answer (out of scope).
Restaurant chains say "restaurants". Weight 2026-12-22: Nebraska Dollar General 23.9 KB gz HTML (63.1 KB first
visit with site.css, site.js, ga.js and chainnear.js 2.3 KB); the chain-page CSS block adds 0.9 KB gz to site.css. Wording: "locations in USDA's list", never "all
stores"; no logos; "EBTNearby is not affiliated with X". Fuel brands (Shell, BP, Exxon...) are left out on
purpose: the stations are independent. Restaurant chains (McDonald's, Subway, Jack in the Box...) are answered
"only some locations, through the Restaurant Meals Program" when most of the locations are type RM.
To find missing chains: count unmatched name stems over the snapshot (see git history of this section's change).

## Client (`assets/js/site.js`), on every page
- **Search card** under the hero (phones get the tab bar, whose Search tab jumps to it). Focus opens a bottom
  **sheet** (grabber, Done, drag down to close, grouped rows with chevrons): Stores near me, My stores,
  suggestions from `/data/places.json`, ZIP results from `/data/zip/<2 digits>.json` + county JSON.
- **Sticky search bar** (computers and tablets, 641 px and up): a slim bar pinned to the bottom of the screen, the
  "sticky search bar" block of `site.js` (after the main block) and the "sticky search bar" block of `site.css`. `layout()` writes only an empty shell
  after the footer, `<div id="sbar" class="sbar" hidden><div class="wrap sbar-in"></div></div>`. When the search
  card (or the home hero search) scrolls out of view, JS **moves the same `form#search`** into the bar and moves it
  back when the card's spot is in view again. Nothing is cloned (one form, one input `#q`), so every listener keeps
  working. A placeholder (`.sbar-slot`) keeps the card's height; a field in use (focused, or the sheet open) is
  never moved. While docked, `body.sbar-on` lifts the scroll buttons above it and opens the sheet right above it.
  On list pages a **Show** button mirrors the page's `.filters` chips as an upward menu (it clicks the real chip).
  **"/"** focuses the search (not while typing or with a pop-up open; `aria-keyshortcuts="/"`); a "Press / to
  search" hint shows from 1100 px. Hidden on phones (the tab bar stays), in print, and while the cookie banner is
  open (`body.consent-open`). `body.js .site-foot` gets extra bottom padding from 641 px, so the footer's last
  line and the last Get directions button are never under it. A left rail was considered and not needed.
- **Near me:** location asked only on tap (and only when none is saved, see "Saved location"), rounded to 3
  decimals (about 100 m). Nearest 4 counties from `/data/counties.json`, then their store JSON; 20 closest in
  the sheet and the **closest store of each type** (within 30 miles) in the banner under the header (`#near-top`).
- **Store pop-up** (`dialog#store-pop`, a bottom sheet on phones): `openStore(json, id, name, { el, t, via })`,
  called by store names in lists and by map pins. Details, "Show on a map", Get directions, Save to My stores,
  Report a problem (only when GA4 is on, i.e. `window.ebtnTrack` exists): `report_store` with `record_id`,
  `state`, `reason`. Nothing typed is ever sent. Reported stores remembered in localStorage (`ebtn-reported`).
- **My stores:** `localStorage` `ebtn-saved` (max 50). `/my-stores/` and home check each against the current
  county JSON and mark "No longer accepts SNAP" when it is gone from USDA's latest list; near.js then says when
  ("Stopped taking SNAP on <date>") and lists 3 alternatives (see "Distance, changes badges and text size").
- **Filters** remember the last type (`ebtn-type`; the map reads it too). **Share** (Web Share,
  `?utm_source=share`) and **Print**.
- **SNAP incentive badge and chip** (since 2026-12-22): a store with `inc` (GusNIP or Waiver; only 206 stores
  nationally on 2026-12-22, mostly Oklahoma via Hunger Free Oklahoma, Indiana, and 77 Waiver stores with no
  grantee) gets an outlined pill "Extra produce money" with a leaf icon beside its type pill (`.tags` > `.tt` +
  `.xp`), in `storeItem()` (html.mjs) and site.js `itemHTML()` (near-me sheet, the map's near list). Its `title`
  and the pop-up row say "This store is in a SNAP incentive program (GusNIP, run by <grantee>). Ask at the register
  how it works here." (`incentiveNote()`; Waiver reads "a SNAP waiver program"). Never an amount and never a
  program brand such as "Double Up Food Bucks" unless the grantee field names it. Saved stores (My stores) and the
  closest-by-type banner carry no badge. On county, city and ZIP pages `filters(counts, inc)` adds an
  "Extra produce money N" chip when the listed stores include at least one (N counts the stores in this page's
  list, so a big county counts only its "smaller places"). **How it combines:** it is a toggle on top of the type
  chips (AND: "Supermarkets" + chip = supermarkets in a program); "All" clears both; a type chip keeps it; when
  nothing matches, a note under the chips says so (`.f-none`). Only the type is remembered (`ebtn-type`); the
  toggle is per page view (most lists have no such store). The map ignores it (type only). The sticky bar's Show
  menu mirrors the chip. Event: `filter_select` with `incentive` yes/no. Colours: `--g-600`/`--g-500` on the card
  (light), `--tint` (dark); measured 7.28:1 light, 7.78:1 dark, count 5.59:1, pressed 8.99:1. Weight: +0.9 KB gz on
  every first visit (site.js +0.67, site.css +0.24), about 0.05 KB gz per badge in the page HTML (Muskogee County,
  4 badges + chip: +0.18). Tests: `incentive.test.mjs`, `incentive.browser.mjs`.
- **PWA / Get app** (sidebar card on desktop, tab bar and menu sheet on phones): `manifest.webmanifest`, icons in
  `assets/icons/`, `sw.js` at the root (built from `assets/sw.js` with the asset version): pages network-first
  with cached fallback, store data cached (max 40 files; same-site `/data/` or the data site's `/<set>/data/`,
  `DATA_ORIGIN` stamped by the build; CORS responses, so the copies are readable), assets cache first, map tiles never. Chrome/Android:
  `beforeinstallprompt`. iPhone: a sheet with the Add to Home Screen steps. Hidden when already installed.
- **Map app for directions:** the chooser and the saved choice (`ebtn-maps`): the last block of site.js and `mapapp.js`; see
  "Directions: choose a map app".
- **Analytics:** every event goes through `window.track` (site.js `track()`, the sticky bar, map.js through
  `mapApi.track`, notfound.js); without GA4 nothing is sent. See "Analytics events".
- **Asset version:** one hash over every asset file plus `MAP` (`assetV` in build.mjs), stamped into `?v=` and
  `sw.js`. A new asset file goes in `assetFiles` there (the 404 files have their own version in notfound.mjs).

## Saved location and the location chip (owner 2026-12-23)
Owner: "their location can be saved to so we dont keep asking for their location and it can show up on the sticky
footer with an x to remove the location".
- **One store** (`window.ebtnLoc` at the top of site.js; `api.loc()` / `api.setLoc()` for map.js and near.js;
  chainnear.js runs before site.js, so it starts on `DOMContentLoaded` when `ebtnLoc` is not there yet):
  `localStorage` `ebtn-loc` = `{ lat, lon, at, place? }`, rounded to 3 decimals (about 100 m) in `ebtnLoc.set()`
  only. **Kept 30 days** (`LOC_DAYS`) from when it was shared, not renewed by use (people move; a month-old point is
  stale): after that, or after the X, the next Near me asks the browser again. A value from before 2026-12-23 in
  `sessionStorage` (no `at`) is moved over once. Every change fires `ebtn:loc` on window (also from another tab, via
  the `storage` event); site.js (banner, near-me button), near.js (distances, sort), map.js ("You are here" and its
  list) and chainnear.js (its list) follow it. Everything that asks for a location (Near me, the sheet row, the map's
  Stores near me, the chain panel) uses the saved one first, so a saved location never prompts again.
- **A saved point is checked on an explicit tap** (fix 2026-12-23, owner: "the store near me on the map dont work
  when i am in another county or place"; before it a month-old Atlanta point answered Near me in Omaha with Atlanta
  stores and never asked): Near me (button, sheet row) and the map's Stores near me draw the saved point at once,
  then `refreshLoc()` in site.js asks the browser for a fresh position, but only when that cannot show a prompt
  (`navigator.permissions` says `granted`) or when the visitor taps a second time on the same page. A fresh point
  more than `MOVED` (0.5 mi) from the saved one replaces it (`ebtnLoc.set`, rounded, `at` renewed) and the results
  are drawn again (`nearSeq` keeps a slower first draw from overwriting them). When it was not checked, the sheet
  adds "Not where you are? Update my location" (`data-act="update"`, `near_me_click` via `update`), which always
  asks. The chip opens the saved point's results as they are (no browser call).
- **Place name**, worked out on the device: the nearest county centroid in `/data/counties.json` (the file Near me
  already reads), "Fulton County, GA", added by `ebtnLoc.name()` the first time `nearbyStores()` runs for that point
  (on the tap, or quietly on the next page). None within 150 miles (outside the US): "Location saved". No geocoder.
- **The chip** (site.js "saved location chip" block, CSS "saved location chip"): "Near Fulton County, GA" with a
  pin, plus an X button (`aria-label` "Remove my location"). From 641 px it sits in the sticky search bar right
  after the docked form, in place of the bar's Near me button (the chip opens the same results; the search field keeps
  the width it had before at 641 px); max 340 px from 1100 px, 260 px from 900 px, 180 px below, long names end in "...". On phones it floats
  just above the tab bar on the left (bottom 76 px, the scroll buttons' line; max width `100vw - 80px`, so never under
  them), hidden while the cookie banner or a sheet is open; the footer gets 56 px more bottom padding
  (`body.has-loc`) so nothing ends under it. Tapping the chip opens the near-me results for the saved point
  (`near_me_click` via `chip`, no prompt). The X deletes the key, closes a near-me sheet, empties the banner and every
  distance, says "Your location was removed from this device. Near me will ask again." in a `role="status"` line and
  moves focus to the Near me button (`near_me_forget` via `chip`; "Forget my location" in the sheet sends via
  `sheet`). 44 px targets (chip 48 px tall), focus ring `--tint` inside each button, colours from the variables.
- **Privacy:** never sent. ga.js drops lat/lon params; the place name is in no event (the chip's label carries it,
  so the chip has `data-ga-text="Location chip"` and ga.js reads `data-ga-text` before `aria-label`; click area
  `loc_chip`). `/about/#privacy` says it stays on the device 30 days and how to remove it.
- **Cost:** a returning visitor with a saved location now loads `counties.json`, the 4 nearest county files and
  near.js on every page view, as a same-visit page view did before (the banner and distances need them).
- **Checks:** `scripts/tests/location.test.mjs` (`readLoc` in node:vm: key, 30 days, rounding, old value; one store
  in every script; nothing about the location in any `track()` call; chip targets and labels; privacy wording) and
  `PLAYWRIGHT=<path> node scripts/tests/location.browser.mjs [screenshot dir]` (Near me saves it, a new page and a
  new tab reuse it with no prompt, the chip with its county at 390 and 1440, the X clears storage, chip, banner and
  distances, then Near me asks again; contrast of the chip in light and dark; no sideways scroll at 320).

## Distance, changes badges and text size (since 2026-12-22, owner-approved client features)
- **Distance** (`assets/js/near.js`): once the visitor has shared a location (near me; rounded to 3 decimals,
  saved on the device, see "Saved location"), every store card shows its straight-line distance ("0.4 mi": one
  decimal under 10 miles, never "0.0"; whole miles from 10): near-me sheet, ZIP results, the page's own lists
  (county, city, ZIP, type, state sections), the map's lists, the store pop-up (a Distance row) and My stores. Each list
  says once "Distance is a straight line, not driving distance." The near-me banner keeps its own `fmtMi` in site.js
  (same output, tested). Page lists read their county JSON files only with a location: all of them up to 8 files,
  else only those of the 4 counties nearest the visitor. Home farms have no point, so no distance (near me skips them).
- **Sort by distance** (page lists, ZIP results, My stores): one button with the note; on, the cards of the scope
  move into one `ul.stores.dsorted` (nearest first, duplicates once, stores without a point last) and their group
  headings and emptied sections hide; off puts every card back in its place. Remembered for the visit only
  (`sessionStorage` `ebtn-dsort`). A sorted list has `data-near-list`: ga.js treats it as a near-me area, so store
  clicks, saves, directions and pop-ups from it carry the store type only (`[data-saved]` cards too). Only
  `distance_sort` { `on`, `where` } is sent; never a distance or the location.
- **Changes badges** (`scripts/lib/recent.mjs`, from the changes files of the last 30 days): cards of stores added
  in the window get "New: added Dec 17, 2026" (built into the page by `storeItem`; cards drawn in the browser read
  the county JSON's `nw` { id: date }). The stopped-accepting-snap pages (state and national) say "Stopped taking
  SNAP on <date>" on each store and list the 3 nearest stores in its state that still take SNAP (same type first,
  then any; never the stopped record, never a home farm; a stopped home farm gets none), computed at build time,
  names open the pop-up. County JSON gets `gone` [id, date, type, lat, lon] (null point for a home farm); My stores
  uses it for the date and the 3 nearest alternatives in that county. A store that left before the window: the old
  "No longer accepts SNAP" text, and alternatives only if the device kept its point (near.js stores `la`/`lo` on a
  saved store while it is still listed). **Dates are honest**: the day this site's check saw the store appear in or
  leave USDA's list (said under each changes page's lead). The pure helpers (`miles`, `fmtMiles`, `byDistance`,
  `alternatives`, the texts) are exported by near.js and imported by recent.mjs: one implementation.
- **When near.js loads**: the last site.js block imports it when a location is already saved, when one arrives (the
  banner is redrawn), when store cards appear in the sheet or a map list, or when My stores finished its check
  (`ebtn:saved`). Nothing else on a first visit. It is under `/assets/` (cached by the service worker after use).
- **Text size** (`scripts/lib/textsize.mjs`, site.js last block, CSS "text size" at the end of site.css): "Text size"
  and three A buttons in the header (phones: the buttons only) and Normal / Large / Extra large in the phone menu
  sheet; `aria-pressed` on each. Stored in `localStorage` `ebtn-text` (`n`, `l`, `xl`) and applied before first paint
  by an inline script in `<head>` (before the stylesheet; it also adds `html.tjs`, which shows the control: hidden
  without JS). Large sets the root to 112.5%, extra large 125%; the px sizes (body 17px, the search field, the
  consent card) are set again there. Every rem-based size, padding and tap target grows. Checked at 375 and 1440 px,
  light and dark, all three sizes: home, state, county, city, ZIP, chain, my-stores, about, 404, stopped page, search
  sheet, pop-up, tab bar, sticky bar, side tab and the consent banner, no sideways scroll (`client.browser.mjs`).
  Event `text_size` { `size`: `normal`, `large`, `extra_large` }.
- **Tests:** `client.test.mjs` (format, sort, alternatives, badges, JSON extras, head script, events, built site);
  `client.browser.mjs` (distances shown and sorted, pop-up row, ZIP sort, map list, no position or distance in any
  GA hit, badges, My stores stop date and alternatives, text sizes on every page type, screenshots). Badge checks
  need a changes file in the last 30 days (a local fixture: a hand-made `.cache/state/changes/<date>.json` in the
  worktree's own state; never commit it).

## Sister-site side tab (since 2026-12-22, owner: "we need a pull to add priceprint for people to use")
- **What:** a vertical tab on the right edge, "Grocery prices", opening a small drawer about **PricePrint**
  (`https://priceprint.artivicolab.com/`, the owner's own free grocery price tracker: private, in the browser, no
  account): name, one plain sentence, a big gold "Open PricePrint" link (new tab, `rel="noopener"`, with
  `PROMO_UTM` = `utm_source=ebtnearby&utm_medium=referral&utm_campaign=sidetab`) and "Made by the team behind
  EBTNearby. Not part of SNAP or any government program."
- **Data:** `PROMO_SITES` in `scripts/lib/promo.mjs`. Another sister site = one more entry (plain text, no dashes);
  the drawer lists them in order. `PROMO_LABEL` is the tab text.
- **Weight:** `layout()` writes `promoTab()` after the sheet: the tab (`<div id="promo" hidden>`) and a
  `<template id="promo-tpl">` with the drawer, 0.37 KB gz in each page's HTML (Fulton County; home 0.41). site.js
  (last block, +1.38 KB gz) builds the drawer from the template on the first open; its CSS block is +0.72 KB gz.
  Both are cached after the first page, so a first visit is about 2.5 KB gz heavier and every later page 0.4 KB
  (measured 2026-12-22). Without JavaScript nothing shows. Not on `/embed/` (its own page).
- **Behaviour** (QuizBuffet's "More from us" tab and DOTDecoded's edge tabs, adapted): 44 px wide, 14 px bold
  label, `--tint` fill, floats over the text. Tap or click pins it open; mouse hover and keyboard focus open it;
  Escape, Close, a tap outside or the mouse leaving (not pinned) tuck it back, focus back on the tab.
  `aria-expanded`, `aria-controls`. **Dim at rest** (opacity .55), full while the page scrolls, on hover, focus and
  open. **Peeks** out for 4 s once per browser session (`sessionStorage` `ebtn-promo-peek`), never with reduced
  motion, never while hidden (so not under the first-visit cookie banner).
- **Never in the way:** its bottom edge is `max(--promo-bot, 30vh)`, and `--promo-bot` clears the scroll buttons
  plus the tab bar on phones (188 px) or the docked `#sbar` from 641 px (`body.sbar-on`, `--sbar-h` + 132 px).
  Hidden while `body.consent-open`, `body.sheet-open`, while any sheet or the store pop-up is open, over an open map
  or a state tile map (`.away`, site.js measures `.smap-map, .tilemap` against the tab on scroll, resize and after a
  click, so the map's zoom and attribution and the right column of tiles (VI, MA on a 375 px phone) stay usable; it
  comes back as soon as the map scrolls past), in print.
- **Analytics:** `promo_open` (not for the automatic peek) and `promo_click`, through `window.track`; clicks also
  count as `ui_click` with `click_area` `side_tab`.
## Directions: choose a map app (owner 2026-12-22: "can we give people option on how to open the map instead of just google")
- **No JS stays Google:** every Directions / Get directions link in the HTML is a Google Maps link (`directionsUrl()`
  in html.mjs; `directions()` in site.js for the cards and pop-up it draws), so cards work with JavaScript off.
  Home farms (`s.p`) never get a link in any app.
- **First tap with no saved choice** (cards, the pop-up, which the near-me banner and map pins open, the sheet's
  ZIP and near-me lists, the map's near-me list) opens a chooser: `dialog#map-app`, made by
  `assets/js/mapapp.js` (an ES module site.js imports on demand, warmed on pointerdown; 2.5 KB gz), links and buttons
  only, never a form or an input (safety.mjs). Google Maps, Apple Maps, Waze, OpenStreetMap (Apple first on
  iPhone, iPad and Mac, Google first elsewhere), "Remember my choice" (a `role="switch"` button, on), Cancel.
  Each app is a real link (new tab, `noopener nofollow`), so no pop-up blocker gets in the way. Escape, Cancel or
  the backdrop close it; Tab stays inside; focus goes back to the tapped link. A ctrl/cmd/middle click skips it.
- **Saved choice:** localStorage `ebtn-maps` (`google`, `apple`, `waze`, `osm`), on the device only. Later taps
  rewrite the link's `href` at click time and open that app. "Remember" off: used this once, asked again next time.
- **Change it:** the pop-up's line under Get directions "Opens in Apple Maps. Change" (only once a choice is saved),
  "Map app for directions" in the phone menu sheet, and a line above the list on `/my-stores/` (both also offer
  "Ask me each time", which clears it).
- **URLs** (`mapUrl()` between the `mapapp-urls` markers in site.js, tested in `mapapp.test.mjs`; checked against
  each app's docs 2026-12-22). Google and Apple keep the store name and address, as before; Waze and OSM use the
  point when the store has one (data-ll on links site.js draws; build cards read it from the county JSON on
  pointerdown when Waze/OSM is saved, else they use the street address):
  Google `https://www.google.com/maps/dir/?api=1&destination=<name, address>` (or `<lat>,<lon>` with no street);
  Apple `https://maps.apple.com/?daddr=<name, address>&dirflg=d` (the classic map links, which every iOS and macOS
  still opens; the iOS 18.4 `maps.apple.com/directions?destination=` form needs a newer phone);
  Waze `https://waze.com/ul?ll=<lat>%2C<lon>&navigate=yes`, else `?q=<address>&navigate=yes`;
  OpenStreetMap `https://www.openstreetmap.org/directions?route=%3B<lat>%2C<lon>`, else `?to=<address>` (geocoded).
- **Weight:** the hook in site.js (URL builder, saved choice, the Change line) adds about 2.1 KB gz to every first
  visit (site.css 0.3, ga.js 0.1); the chooser itself loads only when needed.
- **Checks:** `mapapp.test.mjs` (URLs, home farms, encoding, HTML stays Google) and
  `PLAYWRIGHT=<path>/playwright-core node scripts/tests/mapapp.browser.mjs` (GA4-on build; `SHOTS=<dir>` saves
  screenshots at 375 and 1440 px, light and dark): chooser on the first tap, Escape and focus, Tab trap, pick,
  remembered, Change, Remember off, menu and My stores rows, no form or input added, no destination in any hit.
- **Analytics:** `directions_click` carries `app`; `map_app_choose` {`app`, `remembered` (`yes`/`no`), `via`}. `ga.js` treats
  links to all four apps as `link_type` `directions` and never sends their URL.

## Maps (owner 2026-12-22: "a light map version like the one in the lawyer project")
Same approach as the contractors site (`js/shared/maps.mjs` there): self-hosted Leaflet, OpenStreetMap tiles, no
API key, loaded only when asked. **Nothing map-related loads with a page** (no Leaflet, no map.js, no tile): first
visit cost: the button styles and the hooks in site.js only (about 1.2 KB gz).
- **County, city and ZIP pages:** `mapPanel()` (html.mjs) writes a hidden `div.smap` with the county JSON files
  (`data-map`) and, on city/ZIP pages, `data-city` / `data-zip` to narrow them. site.js shows it; the button
  imports `assets/js/map.js`, which loads `leaflet.js`, `leaflet.css` and `map.css`. A county map shows the whole
  county (also the towns that have their own page). Dots coloured by store type (`--av-XX`), a legend, a grid
  clustering written in map.js (64 px cells, no plugin; from zoom 17 only same-spot stores group and a tap lists
  them), the page's type chips filter the map too. A dot opens the same store pop-up (`openStore` in site.js).
  "Stores near me" centers on the visitor (the same saved location as the search sheet, `api.loc()`; asks only when none is saved,
  then checks it, see "Saved location"), draws "You are here" locally and lists the 5 closest stores **to the
  visitor, wherever they are**: map.js calls `api.nearby(me)` (site.js `nearbyStores`, the 4 county files nearest
  the visitor from `/data/counties.json`, the same as the search sheet), adds their stores to the map as dots
  (deduplicated by file and id, home farms skipped), recentres on the visitor and the 5 closest, and links "All
  stores in <their county>" when that is not this map's county. Nothing within 30 miles: says so. Before
  2026-12-23 it only looked at this map's own stores, so from another county or state it showed an empty map and
  "You are N miles from the stores on this map". Los Angeles County (8,024 points,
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
- **Tiles and policy** (owner 2026-12-22: stay on OpenStreetMap's free tiles): the provider is one constant, `MAP` in `config.mjs` (URL, attribution, max zoom), stamped
  into map.js at build time and part of the asset version. OpenStreetMap's tile servers are free but for light use:
  the attribution "(c) OpenStreetMap contributors" (linked to the copyright page) must stay visible (never copy the
  contractors code that hides it), the Referer is sent (Referrer-Policy strict-origin-when-cross-origin), no
  prefetching or offline tiles. **Traffic risk:** if maps get heavy use, OSM can block the site; then switch `MAP.tiles`
  to another raster provider or a Cloudflare-cached proxy of a provider that allows it, and update the attribution.
  Providers that need an account or API key (MapTiler, Stadia Maps, Thunderforest, Mapbox) are an owner decision.
  The about page's privacy list says OSM's servers see the visitor's address and the map area shown.
- **Service worker:** map.js, map.css and Leaflet are under `/assets/`, so they are kept after the first use;
  tiles are cross-origin and never cached.
- **Analytics:** `map_open` (`where`: county, city, zip, store; `stores`: count) and `map_pin_click` (`type`),
  through `mapApi.track` (site.js `track()`, so `window.track`). Never a location. The "Stores near me" list
  (`.smap-here[data-near]`) is a near-me area: its stores are sent by type only.
- **Checks:** `safety.mjs` fails a page whose HTML references Leaflet, map.js, map.css or tiles; `maps.test.mjs`
  and `site.test.mjs` check the button, the stamped config, the attribution and the licence header;
  `PLAYWRIGHT=<path to playwright-core> node scripts/tests/map.browser.mjs` opens a county map and a pop-up in
  headless Chrome with every tile request answered by a 1x1 PNG, and checks Stores near me on the Fulton County map
  from Savannah, Omaha and Los Angeles, with an old saved Atlanta point (location allowed, and not yet allowed:
  no prompt on the first tap, a second tap asks), and the sheet's "Update my location", at 390 and 1440.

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
one) using inline JSON `#kind-data`; without JS the map links to state pages. The buttons are **kind cards** (owner
mockups "Kind of store cards", desktop + phone, then owner notes 2026-12-23): 4 across (2 across under 641px), warm
white `#fffdf8` with a thin `#1d2a24` outline, the national count big and bold over the label, and the kind's line
icon (`KIND_ICON`, our own drawings) as a large faint watermark on the right (aria-hidden, opacity .09; gold .2 on
the selected card; `--tint` .14 in dark). Height is the content only (72px at 1440, 51px at 390, 47px on phones
700px tall or less). The selected card (`aria-pressed="true"`, Everything by default) is filled `#1d2a24` with cream
text; dark mode uses `--card` and a `--g-600` fill. DOM order is label then count (accessible name "Supermarkets
19,673 nationwide", "nationwide" in `.vh`), CSS `order` shows the count first. Phone heading "Pick a kind of
store", short labels via `.lg`/`.sm`. **Cards are the map's filter:** the map card follows 8-10px below them and
its kicker reads "2. Tap a state". On phones the heading, the 8 cards and the whole map card fit one 390x844 screen
(block 623px of 781 above the tab bar; 585 of 604 at 375x667). After a pick, `showMap` in site.js lines the heading
up with the top when the whole block fits and part of it is off screen, else scrolls just enough to show the tiles
without pushing the picked card off the top (smooth unless reduced motion; the tab bar and the computer search bar
count as covered). `.map-foot` keeps 56px right padding so "All states" is never under the round scroll buttons.
Text contrast measured on the real pixels over the watermark (text made transparent, every pixel under each text
box, 320 to 1440, normal and extra large text, light and dark): 5.3:1 or better (selected card, dark, over the
gold watermark); plain cards 11.2 or better. Puerto Rico is left off (not in the
data). Then top 20 chains, a flat FAQ "Good to know" and the "Take it with you" app card.
**State tile map extras** (owner 2026-12-22, "the then tap a state section background should get a texture and we
should get a tool tip ... also make the state wave from left to right smooth and slowly"):
- *Texture:* `.mapbox` layers `--map-lines` (a stretched SVG of faint contour lines), `--grain-strong` and
  `--map-dots` (18 px dot grid); the dark scheme gets fainter lines and dots. Measured worst case (all three at their
  peak under the text): white 7.6 (dark 8.2), gold 4.7 (5.0), the 80% note 5.6 (5.9); keep the opacities at or
  below .055 lines / .045 dots or the small gold numbers drop under 4.5.
- *Tooltip numbers* are built in `stateTips()` (pages.mjs) and written into the page: each tile has `data-n` (stores),
  `data-r` (national rank, competition ranking: ties share a rank, zero is never ranked), `--c` (its column) and
  `aria-describedby="tip-XX"`, pointing at a hidden `<div class="tl-tips" hidden>` span: "Texas: 19,925 stores. #2
  in the US for stores." The rank line only for the top 5 (`TIP_TOP`); plus at most one standout, the best top 5
  rank among stores per person (2020 Census population from the food access file's `states[].sramPop`; 50 states
  and DC), farmers markets and farms, stores with a nutrition incentive, Restaurant Meals Program restaurants. A #1
  gets the gold `.one` pill. About 7 KB raw, 1.8 KB gz on home only. The `title` stays for no-JS visitors.
- *Tip* (`assets/js/statemap.js`, imported by site.js only when the page has the tile map; its CSS is injected from
  it, theme variables only): mouse hover or keyboard focus shows the tip; Escape, leaving the map or a tap outside
  hides it. **Touch:** the first tap shows the tip with a 44 px "Open Texas" link and does not navigate; a second
  tap on the same tile (or the link) opens the state. Chosen over showing the number inline because the 12-column
  tiles are about 25 px wide at 375 px. Keyboard Enter always opens at once. Picking a kind rewrites the count and
  rank line ("2,530 supermarkets. #1 in the US for supermarkets.") in the hidden span too, so screen readers hear
  the same, and hides the standout when it is that kind. It removes the native `title` so there is never a double tip.
- *Wave* (CSS only, end of site.css): each tile lifts 3.5 px and glows faintly gold (`::after`, opacity .15, behind
  the label) in turn by column (`animation-delay: var(--c) * .14s`), one sweep every 9 s. Transform and opacity
  only. Paused while the pointer is over the map, a tile has focus, a tip is open (`.tip-on`) or the map is off
  screen (`.off`, IntersectionObserver); none with reduced motion or in print.
- *Checks:* `site.test.mjs` (every tile has its numbers, tooltip target and column; ranks agree with the counts,
  one #1, rank lines only in the top 5), `context.test.mjs` (`rankBy`, `stateTips`), and
  `scripts/tests/statemap.browser.mjs` (hover, focus, touch, event once per state, wave running and paused, reduced
  motion and print, no sideways scroll, contrast, the Grocery prices tab hidden while the map is under it on a
  375 px phone and back once it is not; optional screenshot dir).
Header strip: "Not affiliated with USDA or any state agency. Independent guide · we never ask for your card
number or PIN." (the disclaimer sentence must stay exact: safety.mjs and the tests match it).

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
  that lists the ZIP; with a state, the chain-in-state page first (`/al/dolar-general/` -> `/alabama/dollar-general/`,
  index `h`), then the chain page (`does-wallmart-take-ebt`, `dollar-general`); restaurant words with no state ->
  `/restaurant-meals-program/`, with a state -> its RMP page or national section; towns and counties of the state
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
  [town, target?]; `k` type/incentive/new/stopped urls; `h` chain slug -> chain-in-state page slug; largest TX 18.7 KB gz) or, with no state, up to 3
  `/nf/towns/<a>.json` (largest 20.7 KB gz). Names are '' when the slug spells them. Never `places.json` (270 KB
  gz). `/nf/` is outside `/data/` so the store-JSON test and the service worker's data cache leave it alone.
- **Checks:** `scripts/tests/notfound.test.mjs`: parsing, chain matching, the indexes from a fixture state built
  with `buildState` (sections, small county, Fort Wayne case), 30 real-shaped addresses, at most 8, no duplicates,
  only indexed pages; with `dist/`: 404.html is `noindex,follow`, no canonical, no refresh or redirect, passes
  `safety.mjs`, one index per state, not in the sitemap, and real broken addresses guess pages (and `#ids`) that
  exist on disk. Headless Chrome (2026-12-22, integrated build): 33 broken addresses, all status 404 with their
  guesses, `not_found_view`/`not_found_click` sent through `window.track` (page_type `404`), no JS errors.

## Analytics and consent (since 2026-12-22, owner: "make sure ga4 tracks everything and add the consent")
Modeled on DOTDecoded's light sender (its CLAUDE.md "Analytics"), adapted here.
- **Sender**: no page loads Google's gtag.js (186 KB gz measured 2026-12-22, on every first visit, on phone data)
  or any other analytics script. `assets/js/ga.js` (6.8 KB gz, added by an inline loader in the head before `site.js`, only
  when `GA4_ID` is set) posts GA4 hits itself to `https://www.google-analytics.com/g/collect` (`v=2`, `tid`, `cid`
  from the first-party cookie `_ga`, session in `_ga_<id>` with 30 minutes idle, `_fv`, `_ss`, `seg`, `_et`, `_p`,
  `_s`, `ul`, `sr`, `dt`; `gcs=G101` and `npa=1`: no ads storage, no ads personalization). `dl` and `dr` are sent
  without their query string (only `utm_*` and `source` kept). Parameters: numbers as `epn.<k>`, booleans as
  `ep.<k>=yes|no`, text as `ep.<k>` after `mask()`, 100 characters at most; keys named like a position
  (`lat`, `lon`, `coords`, `location`...) are dropped. `sendBeacon`, else `fetch` keepalive. The measurement id
  and the page context come from its script element's `dataset.tid` and `dataset.page`, set by the inline loader
  that `gaHead` in analytics.mjs writes (`page_type` from the pages.mjs function that made the page via
  `withKinds`). The loader adds ga.js (`async = false`) after the owner switch check below; until it arrives,
  `window.track` is a stub that queues into `window.ebtnQ`, which ga.js flushes.
- **Owner switch** (owner 2026-12-25): opening any page with `?owner-gradi-7429` saves localStorage `ebtn-owner=1`
  in that browser, and from then on the inline loader returns before adding ga.js, so on that device ga.js is
  never downloaded and nothing is sent (no banner either). `?owner-gradi-7429=off` removes the flag. The embed
  box's sender checks the same key, and so does ga.js itself (same parameter too), so a page the browser cached
  before the loader existed (HTML `max-age=600`) or one opened later from an old cache also sends nothing. Nothing is shown to visitors; the parameter name is visible in page source,
  which is harmless (it only stops counting the browser that uses it). Constants `OWNER_PARAM`, `OWNER_KEY` in
  analytics.mjs; unit test "owner switch" in analytics.test.mjs;
  **only ebtnearby.com counts** (owner 2026-12-25: the localhost preview was counting him): the loader, ga.js and the
  embed sender send nothing on any other host unless localStorage `ebtn-ga-local` is set, which the browser tests
  (site.browser, home.browser) set in their init scripts so they still see GA4 hits; safety.mjs finds the sender by the loader's shape.
  **Rule for future work:** a new page, template, embed or any GA change must load ga.js only through `gaHead`
  (never a second `<script src=".../ga.js">` or any Google tag that skips the check); safety.mjs fails a page
  whose sender is not the loader. Links: https://ebtnearby.com/?owner-gradi-7429 (stop counting this browser),
  https://ebtnearby.com/?owner-gradi-7429=off (count it again). Verify: headless Chrome counts 0 requests to
  `/assets/js/ga.js` after the owner link and on localhost, 1 after `=off` (see the "owner switch" unit test).
- **Bots**: `navigator.webdriver`, HeadlessChrome, Lighthouse, PageSpeed, GTmetrix, Google's inspection tool and
  crawler user agents send nothing and see no banner.
- **Consent** (DOTDecoded's rules; banner everywhere since owner 2026-12-22): a saved choice in localStorage
  `ebtn-consent` wins, and then no banner shows. Without one, **every visitor sees the banner** on the first visit.
  In a time zone of the EEA, UK or Switzerland (`needsConsent()`: every `Europe/*` and `Arctic/*` zone, the
  Atlantic islands, Cyprus, the EU's outermost regions Reunion, Mayotte, Guadeloupe, Martinique, French Guiana,
  Saint-Martin; an unknown zone counts as asked) **nothing is sent and no cookie is set before Accept**: events
  wait in memory (at most 50), Accept sends them, Decline drops them. Everyone else is counted from the start (the
  banner informs and offers Decline). Decline, on the banner or later under "Cookie settings" (footer link
  `data-cookie-settings`, `/about/#privacy` without JS), stops sending and deletes `_ga` and `_ga_<id>`.
  Google judges the region by IP; a browser cannot, so the time zone stands in.
- **Banner** (`ga.js` `banner()`, CSS "cookie banner" at the end of site.css): says in plain words (owner 2026-12-22: cookie
  names confused readers, so they live on /about/#privacy only): "We use Google Analytics to count visits. It saves
  two small cookies for up to 2 years, with no name or card details.", then "Nothing is counted
  until you tap Accept." (EEA/UK/CH) or "Tap Decline to stop it.", and that saved stores, filters and offline
  pages stay on the device and are never sent. Two equal buttons (Decline, Accept), theme tokens for light and
  dark. Phones: a compact card (15.5 px text, 44 px buttons, about 190 px tall at 375 px) just above the tab bar,
  below the search card; the scroll buttons hide while it is open. Desktop: a card at the bottom left; the sticky
  search bar hides while it is open (`body.consent-open`). Hidden in print. `/about/#privacy` says all of this in
  plain words, plus what stays on the device and the map tiles: keep it true.
- **Masking** (`mask()` in ga.js, unit-tested; owner 2026-12-22: keep sending searches, masked): emails become `[email]`; a number is a run of digits where spaces,
  dots, dashes, brackets or a plus do not break the run (`4111 1111 1111 1111` is one run of 16). Runs of 6+
  digits become `[number]` in every text parameter (card, phone, case numbers, also in error messages and the
  404 path). In `search_term` every run that is not exactly 5 digits becomes `[number]` too: decided 2026-12-22,
  a 4-digit query (or "pin 1234") could be a PIN, and the search is for ZIP codes and places, so only a 5-digit
  ZIP is kept (a ZIP+4 is masked). Store numbers in page text ("DOLLAR GENERAL 4371") stay. `record_id` (the
  public USDA retailer number) is never masked.
- **Near me**: the position never leaves the phone. `near_me_result` sends the outcome, the count, how many types
  the banner shows, and the nearest county and state slug. In near-me areas (the "Near you" sheet, the
  closest-by-type banner, the map's "Stores near me" list and any list sorted by distance, `[data-near-list]`; `ga.js` `nearArea`) store events and clicks carry only `store_type` and `near_me=yes`: no store name,
  record number or distance. Google Maps URLs are never sent anywhere (they hold an address or a farm's point).
- **For other scripts**: `window.track(name, params)`, also named `window.ebtnTrack` (defined by ga.js; missing
  when GA4 is off, so call it as `typeof window.track === 'function' && window.track(...)`). Every module does:
  site.js `track()`, the sticky bar, map.js (through `mapApi.track`), notfound.js. While the banner is open
  `<body>` has the class `consent-open`. A script that runs before ga.js can push `[name, params]` to
  `window.ebtnQ`. `window.ebtnArea(el)` gives the page area of an element (`sticky_search` for the docked bar,
  `map` inside a map box), `window.ebtnNear(el)` whether it is in a near-me area.
- **Embed box** (`/embed/`, inside partner pages): its own tiny inline sender (`embedSender`): no cookie, a client
  id in the frame's own localStorage, never in the EEA/UK/CH time zones (no banner in a partner's page), never for
  bots, never for our own `/partners/` preview (parent host is ebtnearby.com). `/embed.js` itself sends nothing.
- **Optional Cloudflare Web Analytics** (`CF_BEACON_TOKEN`) is the only outside script `safety.mjs` allows
  (cookie-free). Not set today.
- **Guards**: `checkAnalytics` in safety.mjs fails the build when a page mentions `googletagmanager.com`,
  `gtag(`, a `GTM-` id, Google's `analytics.js`/`ga.js` URLs, a known tracker or ads host, or loads any outside
  script but the Cloudflare beacon; with GA4 on, when the ga.js tag is missing, has another id, loads after
  site.js, or the footer has no "Cookie settings"; the embed needs its consent and bot checks and no cookie.
  `scripts/tests/analytics.test.mjs` runs ga.js in a fake browser (US counted, Berlin and London nothing before
  Accept, queue on Accept, nothing after Decline, US sees the banner and is counted, saved choice wins, Decline
  deletes cookies, bots), tests
  `mask`, `needsConsent`, the parameter builder, the page context and the events table below.
- **Browser checks**: `scripts/tests/site.browser.mjs` (banner in the US and Berlin, counted or not before a
  choice, Decline deletes cookies, banner size and place on a phone, sticky bar hidden while it is open, map and
  bar events, near-me privacy). Any browser test: route `google-analytics.com` and answer 204 yourself, and
  remember ga.js ignores automated browsers (set a normal user agent and override `navigator.webdriver`).
- **GA4 side**: parameters show in reports only after they are registered under Admin > Custom definitions (owner
  task in TODO). Keep Google signals off in the property (Admin > Data collection), no Ads links.

### Analytics events (every `track()`/`send()` call; add a row with each new one)
`node --test scripts/tests/analytics.test.mjs` fails when code sends an event this table does not list, or the
table lists one no code sends. Every event also carries `page_type`. Every module sends through `window.track` (set by ga.js; the same function
as `window.ebtnTrack`), so consent, bot opt-out and masking always apply; without GA4 it is undefined and nothing is sent.
| Event | Sent by | Parameters |
|---|---|---|
| `page_view` | `ga.js`, once per page load (not while offline) | `page_type` (`home`, `state`, `county`, `city`, `zip`, `type`, `incentives`, `new`, `stopped`, `chain`, `chain_state`, `rmp` (national RMP page), `chains`, `my_stores`, `card_safety`, `partners`, `about`, `shop_online`, `shop_online_index`, `404`), `page_state` (code), `page_county`, `page_city`, `page_zip`, `page_kind` (store type slug on type pages, chain slug on chain and chain-in-state pages), `theme` (`light`/`dark`), `installed` (opened as the app), `connection` (`4g`, `3g`, `2g`, `slow-2g`; Chrome only), `list_count` (store cards on the page), `missing_path` (404 only, masked) |
| `scroll`, `user_engagement` | `ga.js` | `percent_scrolled` 25, 50, 75, 90 (pages at least 1.25 screens tall); engaged time in `_et` when the page is hidden |
| `ui_click` | `ga.js`, every link, button, summary and option | `click_kind` (`link`, `button`, `summary`), `click_area` (`map_app` for the map app chooser, `loc_chip` for the saved location chip, `header`, `hero`, `search`, `sticky_search`, `breadcrumbs`, `filters`, `map`, `list`, `main`, `sidebar`, `faq`, `after`, `footer`, `tabbar`, `sheet`, `popup`, `near_top`, `scroll_buttons`, `side_tab`, `tools`), `sheet` (in a sheet: `search`, `near_me`, `zip`, `menu`, `app`), `link_type` (`internal`, `hash`, `outbound`, `directions`, `tel`, `mailto`), `click_url` (internal: path; outbound: host and path; never for directions), `click_text` (label, masked; `store` for a store in a near-me area; a control's `data-ga-text` first, so the location chip sends "Location chip", never its place), `click_id`, `position` (place in its list, or tab number) |
| `page_view` | `ga.js`, once per page load (not while offline) | `page_type` (`home`, `state`, `county`, `city`, `zip`, `type`, `incentives`, `new`, `stopped`, `chain`, `chains`, `my_stores`, `card_safety`, `partners`, `about`, `deposit_dates`, `deposit_index`, `shop_online`, `shop_online_index`, `ebt_help`, `ebt_help_index`, `404`), `page_state` (code), `page_county`, `page_city`, `page_zip`, `page_kind` (store type slug on type pages, chain slug on chain pages), `theme` (`light`/`dark`), `installed` (opened as the app), `connection` (`4g`, `3g`, `2g`, `slow-2g`; Chrome only), `list_count` (store cards on the page), `missing_path` (404 only, masked) |
| `scroll`, `user_engagement` | `ga.js` | `percent_scrolled` 25, 50, 75, 90 (pages at least 1.25 screens tall); engaged time in `_et` when the page is hidden |
| `ui_click` | `ga.js`, every link, button, summary and option (not inside `[data-private]`: the deposit-day picker) | `click_kind` (`link`, `button`, `summary`), `click_area` (`header`, `hero`, `search`, `sticky_search`, `breadcrumbs`, `filters`, `map`, `list`, `main`, `sidebar`, `faq`, `after`, `footer`, `tabbar`, `sheet`, `popup`, `near_top`, `scroll_buttons`, `side_tab`, `tools`), `sheet` (in a sheet: `search`, `near_me`, `zip`, `menu`, `app`), `link_type` (`internal`, `hash`, `outbound`, `directions`, `tel`, `mailto`), `click_url` (internal: path; outbound: host and path; never for directions), `click_text` (label, masked; `store` for a store in a near-me area), `click_id`, `position` (place in its list, or tab number) |
| `faq_open`, `section_open` | `ga.js`, a `<details>` opened | `question`, `position`; other sections: `section`, `click_area` |
| `print`, `theme_change`, `js_error`, `confirm_note_view`, `offline_view` | `ga.js` | print: `list_count`; theme: `theme`; error: `error_message`, `error_source` (file:line; also promise rejections; at most 5 a page); confirm note: the "Call the store to confirm" box came on screen (once a page); offline: `pages` opened with no signal since the last hit (sent once back online) |
| `consent_choice` | `ga.js`, after Accept (a Decline is never sent) | `choice` (`granted`), `via` (`banner`, `settings`) |
| `store_popup_open`, `store_popup_close` | `site.js`, the store pop-up | `store_type`, `record_id`, `state` (or `near_me` instead of the last two), `found`, `via` (`list`, `map_pin`), `click_area` (`map` for a pin); close: `seconds` |
| `store_save`, `store_unsave` | `site.js`, bookmark on a card or Save in the pop-up | `via` (`card`, `popup`), `store_type`, `record_id`, `state` (or `near_me`), `saved_count` |
| `directions_click` | `site.js`, Directions on a card or Get directions in the pop-up, once the visitor is on the way (not when the map app chooser is cancelled) | `via`, `click_area`, `store_type`, `record_id`, `state` (or `near_me`), `app` (`google`, `apple`, `waze`, `osm`). Never the destination |
| `map_app_choose` | `mapapp.js` (the chooser, imported by site.js), a pick in the map app chooser | `app` (`google`, `apple`, `waze`, `osm`; `ask` for "Ask me each time"), `remembered` (saved on the device), `via` (`card`, `popup`: first tap on directions; `change`: the pop-up's Change; `menu`, `my_stores`: the settings rows). Never the destination |
| `report_open`, `report_store` | `site.js`, Report a problem in the pop-up | `record_id`, `state`; report: `reason` (`closed`, `no_ebt`, `wrong_address`, `wrong_type`) |
| `state_tile_hover` | `statemap.js`, home tile map: the tip shown for 400 ms (hover or keyboard focus) or a first tap; once per state per page view | `state` (code) |
| `filter_select`, `kind_pick` | `site.js`, type chips and the "Extra produce money" chip on lists; the home kind buttons | `store_type` (code or `all`; the type picked when the incentive chip is tapped), `incentive` (yes/no: the incentive chip is on), `shown` (cards left); `kind` (a store type code, `all`, or `ON` for the online card) |
| `search`, `search_select`, `search_abandon` | `site.js`, the search card and sheet | search (submit, ZIP row): `search_term` (masked), `query_kind` (`zip`, `number`, `place`, `place_number`), `query_length`, `results`, `counties` (ZIP), `outcome` (`zip`, `place`, `no_results`), `via` (`submit`, `row`); select: `search_term`, `position`, `place_type` (`City`, `County`, `State`), `link_path`, `via` (`tap`, `keyboard`); abandon (sheet closed with text and no search): `search_term`, `suggestions` |
| `near_me_click`, `near_me_result`, `near_me_forget` | `site.js`, Use my location / Near me; `chainnear.js` (chain-in-state panel) | click: `via` (`button`, `sheet_row`, `chain_panel`, `chip` for the saved location chip, `update` for "Update my location"), `cached`; forget: `via` (`sheet` "Forget my location", `chip` the X); result: `outcome` (`found`, `none`, `denied`, `unavailable`, `timeout`, `error`, `load_failed`), `results` (max 20), `banner_types`, `nearest_state`, `nearest_county` (slug), `cached`. Never a position or a distance |
| `sheet_open`, `sheet_close`, `menu_open` | `site.js`, the bottom sheet and the phone menu | `sheet` (`search`, `near_me`, `zip`, `menu`, `app`); close: `how` (`done`, `scrim`, `escape`, `drag`, `forget`) |
| `share`, `page_jump` | `site.js`, Share button; scroll buttons | `method` (`web_share`, `clipboard`, `prompt`), `outcome` (`shared`, `cancelled`, `copied`, `shown`); `dir` (`top`, `bottom`), `from_pct` |
| `get_app_click`, `app_install_prompt`, `app_installed`, `sw_install` | `site.js`, Get app (tab bar, sidebar, menu), the install prompt, the service worker | `via` (area), `method` (`prompt`, `ios_steps`, `steps`); `outcome` (`accepted`, `dismissed`); none; `kind` (`first`, `update`) |
| `my_stores_view` | `site.js`, `/my-stores/` after checking each saved store against the latest county JSON | `saved`, `gone` (no longer in USDA's list) |
| `search_bar_open`, `search_bar_use` | `site.js` (sticky search bar block), the sticky search bar from 641px, only while the form is docked | open: `via` (`sticky`), `how` (`click`, `slash`); use: `via` (`sticky`), `kind` (`submit`, `pick`, `near`, `type`), `type` (type code, `all`, or `incentive` for the "Extra produce money" chip; kind `type` only). Never the query text (the `search` event already carries it, masked) |
| `not_found_view`, `not_found_click` | `notfound.js`, the 404 page | view: `missing_path` (no query or hash; emails and 6+ digit runs masked), `guess_st`, `guess_kind` (first guess's kind or `none`), `suggestions`; click: `position`, `link_kind`, `link_path`, `missing_path` |
| `map_open`, `map_pin_click` | `map.js` (through site.js `mapApi.track`) | open: `where` (`county`, `city`, `zip`, `store`), `stores` (points on the map); pin: `type` (store type code). Never the visitor's position; stores in the map's "Stores near me" list are near-me (ga.js `nearArea`) |
| `promo_open`, `promo_click` | `site.js` (last block), the sister-site side tab | `site` (`priceprint`), `placement` (`sidetab`); open: `via` (`tap`, `hover`, `focus`; the automatic peek sends nothing); click: `seconds` since it opened |
| `distance_sort` | `near.js`, the Sort by distance button | `on` (yes/no), `where` (`page`, `search`, `my_stores`). Never a distance or the location |
| `text_size` | `site.js` (last block), Text size in the header or the menu sheet | `size` (`normal`, `large`, `extra_large`) |
| `deposit_pick` | `deposit.js`, a pick in "Find my day" on `/<state>/deposit-dates/` that gives a day | `key_kind` (`digit`, `digits2`, `letter`, `month-half`). Never the digit, letter, month, the day or the days until it |
| `deposit_reminder` | `deposit.js`, a tap on "Add a monthly reminder to my calendar" (shown once a day is picked) | none. Never the day |
| `home_near_click` | `home.js`, a link in the home page "Near <county>" box (the box is `[data-private]`, so it sends no `ui_click`; store names and Directions in it send `store_popup_open` / `directions_click` with the type only, `[data-near-list]`) | `link` (`deposit`, `deposit_hub` for a state without a deposit page, `county`, `state`, `map`, `chain`, `chains`). Never the place, the state or a distance |
| `chains_near_click` | `chainsnear.js`, a link in the `/chains/` "Chains that take EBT in <State>" row (shown only with a saved location; `[data-private]`) | `link` (`chain`, `state`). Never the state or a place |
| `embed_view`, `embed_click` | `embed.mjs` (inline, own sender) | `zip`, `county` (`<st>/<county-slug>` when given), `results` (-1 when the list failed), `zip_given`, `parent_host`, `via` (`script` through embed.js, `iframe` pasted by hand); click: `link` (`see_all`, `logo`), `parent_host`, `via` |

## Share cards (Open Graph / Twitter, since 2026-12-22, owner approved; look from the owner's design "Share card · county (1200x630)")
- **What:** every page (not `/embed/`) has its own 1200x630 PNG at `/og/<path>.png` (on the data site since
  2026-12-23: `https://data.ebtnearby.com/og/<path>.png`, see "Data site") and in its head `og:image`
  (with `?v=<hash of the card>`, so Facebook, X, iMessage refetch a card whose words changed), `og:image:type`,
  `og:image:width` 1200, `og:image:height` 630, `og:image:alt` (the card's words, the date, the disclaimer),
  `og:site_name`, `twitter:card` `summary_large_image`, `twitter:image:alt`. Written by `layout()` from `p.share`.
- **Look** (owner design): brand green with a faint dot grid, the logo (gold pin circle, "EBT" cream, "Nearby"
  gold), a huge gold count with "stores take EBT in <Place>, <ST>" in big cream bold beside it (above it when the
  number is wide), "ebtnearby.com · USDA data, <Mon D, YYYY>" at the bottom, and the disclaimer small at the
  bottom right (the owner spec wants it on every card; the design had no place for it). On the right a dashed
  map frame: the biggest towns (at most 6) as gold pins with their store counts (1.9k, 30k over 999) and names,
  placed by the mean of their stores' own coordinates, north up, pushed apart just enough to read, and an N
  arrow. No roads or rivers (nothing invented). A pin whose name cannot be placed is left out (a pin without a
  name would be misread). Map pins (`mapPins` in og.mjs): towns on state, county, type, incentive and chain-in-state
  pages (that chain's stores in the state only); ZIP codes on city pages; states on chain pages and home. ZIP pages, new/stopped, help pages and the 404 get the
  card without the map. Pages with no number (about, partners, card safety, My stores, 404) show their H1 and
  "A free, independent guide to stores that take EBT".
- **Wording** comes from the page's own H1 (`cardText`): "581 stores take EBT in Fulton County, GA"; chains
  "21,206 / Dollar General locations take EBT" (count from the title); home "246,590 / stores take EBT
  nationwide". A page can set `card: { num, text }` to override. No dashes.
  Type names go through `lower()`/`typeNoun()` (html.mjs): the first letter is lower-cased ("grocery stores") unless
  the name carries its own capitals after the first word, so "6,669 Restaurant Meals Program restaurants" keeps the
  program's name (one RMP store reads "1 Restaurant Meals Program restaurant", `unit` in `TYPES`). The H1, the card
  and the image alt all copy that wording.
- **How it is drawn (option chosen 2026-12-22):** plain Node, no npm package, no browser in the build. Chrome
  rendered, once, the two bases (with and without the map frame) and every glyph of Bricolage Grotesque (SIL OFL)
  at the card's sizes with advances and kerning per size (`scripts/og-assets.mjs`, dev only, output committed in
  `scripts/og/`: 7 KB + 6 KB bases, 232 KB atlas, 196 KB metrics). The build blends glyph masks and anti-aliased
  pin circles onto a base in 16 coverage steps, keeps it a palette PNG (1 byte a pixel) and deflates at level 6
  (level 9 was 9x slower for 10% less). Worker threads (cores minus one, at most 8).
- **Measured 2026-12-22 (all 53 places, 7,889 pages):** 7,889 cards, 6,447 with a map; 140 MB (median 18.6 KB,
  largest 27 KB, smallest 12 KB); build 17 s before, about 40 s after on an 8-core Mac (cards 11 s wall, 65 CPU
  seconds: on the 4-core runner about 22 s more). dist 566 MB -> 725 MB, under the 950 MB stop. Options
  measured and not taken: home, states, chains and help pages only (169 cards, 3.6 MB; per-page numbers were the
  point); Chrome in the workflow (needs the browser on every run and a cache carried between runs, since dist is
  rebuilt; slower, about 50 to 100 ms a card).
- **Budget guard:** `OG_BUDGET_MB` (220) in og.mjs. Cards are drawn most important first (home, states, chains,
  help; type, incentive, changes; counties; cities; ZIP areas); past the budget the rest share their state's card
  and the build log says how many (`share cards: ... N share their state's card`). Raise it only with room under
  950 MB. More pages (chain-in-state pages and the like) each add about 18 KB.
- **Changing the look:** edit `og-assets.mjs` (bases, sizes, font) and `OG_*` in og.mjs, run
  `PLAYWRIGHT=<path>/playwright-core node scripts/og-assets.mjs`, commit `scripts/og/`, rebuild and look at a few
  cards (`dist-files/og/georgia/fulton-county.png`, `dist-files/og/home.png`, a chain, a ZIP area).
- **Checks:** `og.test.mjs`: PNG round trip, card wording, a card is 1200x630 and under 100 KB with long names,
  map pins (6 biggest, home farms out); with `dist/`: every page has the tags, its card exists, is 1200x630 and
  under 100 KB.

## Partner widget `/embed.js` (since 2026-12-22, owner approved)
- **Paste:** `<script src="https://ebtnearby.com/embed.js" data-zip="30303" async></script>`; options
  `data-county="georgia/fulton-county"` (or `ga/fulton-county`), `data-type` (code `SM` or slug `supermarkets`),
  `data-limit` (1 to 50, default 15), `data-theme` (`light`, `dark`, `auto`). `/partners/` shows the code with a
  copy button (inline script on that page only, shown only when the clipboard API exists), the options, a live
  preview (5 stores) and the plain iframe code for sites that allow no scripts.
- **Iframe, not shadow DOM (decided 2026-12-22):** the script only inserts our `/embed/` page in an iframe right
  after its own tag and a "Powered by EBTNearby" line under it. The frame is our origin: it cannot read or change
  the partner page, our CSS and theirs never meet, the partner's CSP needs only `frame-src`, and the store list
  stays one code path (`embed.mjs`). Shadow DOM would put our code and fetches in their page for no SEO gain.
- **Sizing and backlink:** the box posts `{ ebtn: 'size', id, h, url, place }` to its parent (ResizeObserver);
  embed.js accepts it only from our origin and from that frame (`e.source`), sets the height (120 to 2400 px), and
  points "Powered by EBTNearby" (a normal, followed link, in the partner's own page so it counts as a backlink) at
  the county page that lists the ZIP (`url` must look like a site path). Before that it links the given county or
  the home page. The line also carries "Not affiliated with USDA or any state agency."
- **Box:** a search field (`#q`, no name, so `safety.mjs` allows it): 5 digits load that ZIP code, other text
  filters the list by store or town. Bad or missing ZIP: "Type a 5-digit ZIP code above". Unknown ZIP: "No stores
  in USDA's SNAP list". Several widgets on one page each get their own frame (`window.__ebtnEmbed` keeps one
  message listener).
- **Data:** the box (`/embed/` on ebtnearby.com) reads the store JSON from the data site through its own
  `data-files`, like every page; embed.js itself fetches nothing.
- **Privacy:** embed.js sets no cookie, uses no storage and sends nothing; the box keeps its cookie-free count
  (see "Analytics and consent"), not for our own preview. Size: 1.5 KB gz (budget 3 KB, tested).
- **Checks:** `og.test.mjs` (size, no storage or sending, message origin and source checks), `analytics.test.mjs`
  (the box page), `embed.browser.mjs` (three widgets on a fake partner page on another origin: ZIP, bad ZIP then
  typed, county + type + limit + dark; frame fits its content; Powered by link; no cookies; no errors; the
  partners page copy button and preview).

## Data site (since 2026-12-23, owner: "can we do like dotdecoded separate data from the site?")
**Why:** the build was 845 MB (GitHub Pages: 1 GB per site, the workflow stops at 950 MB), and only the HTML pages
must be on ebtnearby.com (store lists are plain HTML for Google). Measured 2026-12-23 (8,718 pages, all 53 places):
before, one site of 844 MB (pages 644 MB, `og/` 165 MB, `data/` 32 MB, `nf/` 2 MB, assets and the rest about 1 MB);
after, **ebtnearby.com 647 MB** (8,798 files) and **data.ebtnearby.com about 266 MB** (cards 165 MB + 3 data sets
of 34 MB). The per-state `feed.xml` files (one each, small) stay with the pages.
- **Where:** repo **`ebtnearby/ebtnearby-files`** (public, holds no data, only what `data-site/` here holds: README,
  `.github/workflows/deploy.yml`, CNAME, `.nojekyll`, `robots.txt`), GitHub Pages source "GitHub Actions", custom
  domain `data.ebtnearby.com`, Cloudflare CNAME `data` -> `ebtnearby.github.io` (proxied). Chosen over Pages on
  `ebtnearby/ebtnearby-data` (2026-12-23): that repo publishes slow context data as release assets with its own
  workflow; one Pages site per job keeps the two workflows and their tokens apart (the dispatch token can touch only
  `ebtnearby-files`), and a broken data deploy never blocks the context data. Fallback address
  `https://ebtnearby.github.io/ebtnearby-files/` works only while no custom domain is set there (GitHub redirects
  it to the custom domain), so it is a rollback step, not an automatic fallback.
- **Layout** (`scripts/lib/files.mjs`): the build writes `dist/` (pages, assets) and `dist-files/`:
  `<set>/data/...` (county JSON, `places.json`, `counties.json`, `zip/`), `<set>/nf/...` (404 indexes), `og/...`
  (cards), `files.json` (`tag`, `ver`, `base`, sizes). `<set>` (`ver`) is `d` + a hash of the set's files, so a
  run that changes no data reuses it; the release tag is `files-<YYYYMMDD>-<hash of set + cards>`.
- **One setting, `DATA_BASE`** (`files.mjs`): env `DATA_BASE`, else the committed `https://data.ebtnearby.com/`.
  The build writes `<html data-files="<DATA_BASE><set>/">` on every page (and `/embed/`); pages, JSON indexes and
  saved stores keep site paths (`/data/ga/fulton-county.json`), and every fetch maps them: site.js `dataUrl()` /
  `getJSON()` (search, near me, pop-up, maps through `mapApi.getJSON`, near.js, directions points),
  `chainnear.js`, `notfound.js`, the embed box. A new fetch of `/data/` or `/nf/` must go through `data-files`
  (`site.test.mjs` fails on a bare `fetch('/data/...')`). Cards: `og:image` is `<DATA_BASE>og/<path>.png?v=<card
  hash>` (`OG_BASE`), not versioned (the `?v=` already changes with the card). `sw.js` gets `DATA_ORIGIN` and caches
  data-site JSON like `/data/` before. CORS: GitHub Pages sends `Access-Control-Allow-Origin: *` on every file and
  Cloudflare passes it on; the browser checks run against a second local origin to prove it.
- **Publish order** (`update.yml`): build, tests, size checks (pages under 950 MB; cards + 3 sets under 950 MB) ->
  publish the release `files-*` on ebtnearby/ebtnearby (`data.tar.gz` = the `<set>/` folder, `og.tar`,
  `files.json`; `--latest=false`; skipped when it exists) -> if `<DATA_BASE>release.txt` is not that tag, send
  `ebtnearby-files` a `files-release` repository_dispatch (`DATA_DISPATCH_TOKEN`) and wait up to 30 min for
  `release.txt` -> only then deploy the pages -> save state -> IndexNow -> prune `state-*` (8) and `files-*` (newest
  5, never the served one). No token: the run fails at the data step with the manual commands and nothing goes live
  (the old pages keep reading their old set, which stays on the data site). The data site's deploy takes `og.tar`
  of the chosen release and `data.tar.gz` of it **and the 2 releases before it** (`KEEP_SETS` 3), writes
  `release.txt` and `versions.txt`, and fails over 950 MB. So between the data deploy and the pages deploy the old
  pages still find their set, and pages cached by browsers or the service worker keep working for two more updates.
- **Local** (scratch builds only, never commit a local value): `DATA_BASE=http://localhost:8766/ node
  scripts/build.mjs --offline --states all`, then `node scripts/serve.mjs 8765` serves `dist/` on 8765 and
  `dist-files/` on 8766 with CORS. A build without `DATA_BASE` points at the live data site, whose sets will not
  match a local build: `serve.mjs` says so. Tests find the files with `builtFile()` (reads `dist-files/files.json`).
- **Rollback:** (1) data host broken (DNS, Cloudflare, custom domain): set the repo variable `DATA_BASE` to `/` and run
  the update workflow by hand: the build puts `data/`, `nf/` and `og/` back in `dist/` (845 MB, under 950 MB; if a
  later build is over, lower `OG_BUDGET_MB`), skips the data-site steps and deploys one site as before 2026-12-23.
  Remove the variable to split again. (2) Only the custom domain broken: remove it in ebtnearby-files Settings >
  Pages, set `DATA_BASE` to `https://ebtnearby.github.io/ebtnearby-files/`, run the update workflow. (3) A bad data
  set: run the update workflow again from a good state (the pages and the set always go together; never point the
  data site at an older release alone, since its 3 sets would no longer include the live pages' set).
- **Cloudflare caching** (optional, owner): GitHub Pages sends `max-age=600`. A Cache Rule for
  `data.ebtnearby.com/d*` (sets never change once published) with Edge TTL 1 month and Browser TTL 1 day is safe;
  leave `/og/` (the `?v=` changes) and `/release.txt` (the workflow polls it, with a `?t=` buster) at the default.
  `_headers` is ignored by GitHub Pages on both sites.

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
  (`sram`), not shown as a share: it counts convenience and dollar stores as access, which understates the problem.
- **"Food access in <place>" section** (`#food-access`, since 2026-12-22) at the end of county pages (after the
  store list) and state pages, one line per figure, each ending "Source: USDA Food Access Research Atlas, <map>,
  <year>.", then one note defining low income and low access ("the measure often called a food desert"), saying
  the figures are for areas of the county or state, never a store, and linking `/food-deserts/`. Lines, in order
  (`accessLines` in foodaccess.mjs; field names from the data repo README):
  1. State pages only: the state's supermarket share, same wording as the county line (`lramLine`).
  2. No car (`sramHunvHalf`, ERS `SD_SRAM_lahunvhalf`, 2025 SRAM): "In Fulton County, about 11,000 households have
     no car and live more than half a mile from a store that takes SNAP (about 1 in 4 households there without a
     car)." The share is shown when the place has 100+ households without a car and it is 1 in 20 or more
     ("most" when 80%+). SRAM is used because it has the vehicle columns and counts the stores this site lists.
  3. SNAP households far (`sramSnapFar`: `SD_SRAM_lasnap1` in urban tracts, `SD_SRAM_lasnap10` in rural ones):
     "about 3,800 households that get SNAP live far from a store that takes SNAP: more than 1 mile away in a town,
     or more than 10 miles in the country."
  4. Low income and low access tracts, both maps (`lramLila`/`lramTracts`, `sramLila`/`sramTracts`, ERS
     `LILATracts_1And10`): "44 of the 202 census tracts in Fulton County meet USDA's low income and low access
     measure for supermarkets and large grocery stores. About 210,000 people live in them." Never "X County is a
     food desert": USDA flags tracts, not counties. 0, 1 and 2 tracts have their own wording.
  Rounding (`roundCount`): tens under 1,000, hundreds under 10,000, then two significant figures, "2.5 million".
  **Floor:** a household count under `COUNT_FLOOR` (25) is left out, as are 0 and missing (tract counts are ACS
  estimates with wide margins; 165 counties under 25 for no car, 1,240 for SNAP far). A file without the counts
  (older release) gives no lines and no `/food-deserts/` page. 2026-12-22: 2,886 of 2,891 county pages have the
  section (not: Skagway-Hoonah-Angoon, Guam, Virgin Islands), 2,851 the no-car line, 1,844 the SNAP line. Counties
  under `COUNTY_MIN` have no page and so no food access lines (the state page lists only their stores).
- **`/food-deserts/`** (`foodDesertsPage`, page_type `food_deserts`, linked from the footer, the about page and
  every `#food-access` section): the only food desert page. No page per county (they would be near-identical:
  thin pages). Phones show the state table as one card per state (CSS, no sideways scroll).
- **Refresh:** the data repo checks ERS on January 15 and July 15 and publishes only when the zips change; this
  build re-reads the file every 30 days. The ERS data is public domain (CC0).
- **County matching** (`findCounty` in census.mjs, used for the Census line too): exact key, then a loose key for
  the feed's spellings (Du Page, Miami Dade, Sainte Genevieve, Muhlenburg, "Nw Hills County"...), then without the
  ending when unique in the state; "city" is never dropped (Virginia). 3,118 of 3,135 counties get the line; not
  covered: Connecticut planning regions (the 2019 atlas has the old counties), 3 old Alaska areas, Bedford City VA,
  Guam, Virgin Islands.

## Farmers markets (owner 2026-12-22: "put it on its own repository so our site is not big just like data")
Market days and hours, foods sold, how EBT is taken and the listing date, from the **USDA AMS farmers market
directory** (usdalocalfoodportal.com, CC BY 4.0 on catalog.data.gov, self-reported by markets). The download and
matching run in the separate repo **ebtnearby/ebtnearby-markets** (its CLAUDE.md and README: sources, matching
rules, format), which publishes `markets.json` (about 220 KB) as a release asset monthly, only when it changed.
Read by `scripts/lib/markets.mjs` from `releases/latest/download/markets.json` (one request, no key; env
`MARKETS_URL` overrides), cached in `.cache/state/markets.json`, refreshed every 30 days, never in `--offline`
runs. Missing or broken file: no lines, the build never fails. Compatible with a move of the site's data files to
`data.ebtnearby.com`: it is a build-time read, nothing is fetched by visitors.
- **What is in the file:** only high-confidence matches (distance plus name, address as tie-breaker) of listings
  the market filled in itself. 74% of the directory (5,326 of 7,192 listings) was gathered from the web by USDA in
  March 2023 with no hours or products; those are never used, so "filled in by the market" stays true.
  2026-12-22: 7,033 SNAP farmers markets, 1,204 high matches (669 web-gathered, left out), 444 ambiguous (left
  out), 527 published, **481 cards** get details here (home farms, `s.p`, never do; a market with only an EBT note
  and no days or foods gets nothing).
- **Cards** (`marketBlock` in html.mjs and `fmBlock` in site.js, same text): "Market days: June to October:
  Saturday 9 AM to 1 PM", "Sells: fruit, vegetables, eggs and more" (foods only, six at most), "Listing last
  updated Dec 2020 (USDA farmers market directory, filled in by the market)." and, for a listing over 2 years old
  (`STALE_YEARS`), "May be out of date: check with the market before you go." (2026-12-22: most listings are
  2020 to 2023, so most cards carry it). A dated season shows its own year ("Apr 5 to Dec 13, 2025").
- **Pop-up:** rows Market days, Sells, EBT at the market ("Pay with your EBT card at the market booth, per the
  listing"), then the listing date line and "See the listing" (USDA page, new tab, `noopener nofollow`).
- **County JSON** `fm` { id: { h, f, e, d, l, o } }, only in the 325 county files that have one (+56 KB gz over
  all of them, at most 0.6 KB in one); `countyStores()` puts it on the store, so cards drawn in the browser show it.
- **No new pages:** the details make existing cards richer; a market page per listing would be thin.
- **Checks:** `markets.test.mjs`, `markets.browser.mjs` (37 checks: cards, old marker, pop-up rows and link, AA
  light 4.95 lowest and dark 7.43, no sideways scroll at 375 and 1440, listing id never in a GA hit).

## Secrets and variables
Secrets: `DATA_DISPATCH_TOKEN` (required since the data site, 2026-12-23): a fine-grained personal access token,
resource owner `ebtnearby`, repository access only `ebtnearby-files`, permission Contents read and write (Metadata
read-only is automatic); it sends the data site's repository_dispatch. The owner sets it in their own terminal with
`gh secret set DATA_DISPATCH_TOKEN -R ebtnearby/ebtnearby` and pastes it there, never into a chat; if one is pasted
into a chat anyway, set it with `printf '%s' ... | gh secret set ...`, never echo it into a file, log or commit, and
suggest regenerating it. It expires: when it does, the update run fails at "Deploy the data site" with the manual
commands; regenerate it (Settings > Developer settings > Fine-grained tokens) and set it again. The farmers market file needs no secret (env `MARKETS_URL` only to test another file). Optional: `INDEXNOW_KEY`, `CF_BEACON_TOKEN`, `CENSUS_API_KEY` (free; the Census API answers
`missing_key` without one and the SNAP household line is left out). The food access file needs no secret.
Variables: `DATA_BASE` (unset in production; `/` is the rollback, see "Data site"), `EBT_STATES` (`all`, set), `GA4_ID` (set to `G-FTBNMV7NS1`; turns on `ga.js`, the banner, Cookie
settings and the Report button).

## Local
    node scripts/build.mjs --states all           # check, then pull only changed states (first run: all, 5-8 min)
    node scripts/build.mjs --states all --full    # pull every state (about 325 calls)
    node scripts/build.mjs --if-changed --check   # only the check (one call): prints skip or "something to do"
    node scripts/build.mjs --offline --states all # rebuild from .cache/raw, no calls (under a minute)
    GA4_ID=G-FTBNMV7NS1 node scripts/build.mjs --offline --states all   # the same with GA4 on (as in production)
    node scripts/build.mjs --resume               # reuse states pulled in the last 24 h
    DATA_BASE=http://localhost:8766/ node scripts/build.mjs --offline --states all   # scratch builds: data site on 8766
    node scripts/serve.mjs 8765                   # http://localhost:8765/ (default port 8080), and dist-files/ on 8766
    node scripts/test.mjs
Every run writes `.cache/state/` (and `.cache/raw/` for pulled states) of the checkout it runs in; in a worktree
see "Way of working". To simulate a first run, delete that `.cache/state/`. Before trusting a local port, check
what answers there (`lsof -iTCP:<port> -sTCP:LISTEN`): another project may hold it. The preview server reads
`dist/` per request, so a rebuild while it runs can make it fail mid-check; restart it after a build.

## Adding a page type
Write it in `pages.mjs` (return `path`, `title`, `description`, `main`, `schema`, optional `noindex` (utility
views only), `tools`, `feed`, and `bar: { kind, n }` for a list page, with its minimum in `quality.mjs`
`checkBar()`); decide in `quality.mjs` when it is built and where its stores go below the bar; push it in
`build.mjs`; add its file count to `plan()` / `staticFiles`; link it from somewhere; give it a `page_type` (from
`withKinds`, or `KINDS` in analytics.mjs; a page made outside `P.` sets `kind` itself, like the 404); a list page
with map points gets `mapPanel()`. Then `site.test.mjs` must still pass (one H1; list pages need the count H1,
schema and FAQ; every page the search form and the `#sbar` shell).

## Pitfalls learned
- Layout shift (2026-12-25, owner: "fix the layout shift"; was 0.08 to 0.12 CLS on every page with a saved
  location): nothing may appear above the fold after first paint. (1) "Closest to you" (#near-top): site.js
  `banner()` keeps its HTML in localStorage `ebtn-near-top` {lat, lon, h} for the saved point (removed with the
  location by `ebtnLoc.clear()`), and the inline `NEAR_TOP_FILL` script in html.mjs right after the aside draws it
  before paint when the point matches. (2) The side tab: the panel is `position: absolute` and the tab moves with a
  transform only, so the peek never moves the tab's box. (3) Share/Print `.tools` is shown by an inline script right
  after it. Measured 0.002 or less at 390 and 1440 on home, state, county, chain, chains, help line pages, with and
  without a location (second load). (4) /my-stores/ (was 0.079 on phones, 0.036 on desktop): the "Map app for
  directions" line is in the page HTML (`hidden`, shown by an inline script right after it; site.js adds it only
  if missing) and an inline script in `#my-stores` writes the "No saved stores yet" line before paint; now 0.0014
  or less. A visitor with saved stores still sees the list grow once when it draws.
- **README rendered as the site on day one:** while Pages built from a branch, ebtnearby.com served README.md
  as its home page. Pages source must be "GitHub Actions"; never switch it back to a branch.
- **New domains look broken on public Wi-Fi:** DNSFilter and similar filters block newly registered domains.
  Test with `dig @1.1.1.1 ebtnearby.com` and `curl --resolve ebtnearby.com:443:<ip> https://ebtnearby.com/`
  before calling the site down.
- **GitHub Pages ignores `dist/_headers`** (Cloudflare Pages syntax, a leftover). Security headers
  (`X-Frame-Options: DENY` except `/embed/*`, nosniff, Referrer-Policy, Permissions-Policy) must come from
  Cloudflare Transform Rules (Rules > Transform Rules > Modify Response Header). GitHub Pages sets `max-age=600`.
- **Cloudflare SSL/TLS mode must be Full** (not Flexible): Flexible talks to GitHub over HTTP, and with GitHub's
  "Enforce HTTPS" every request redirects to itself.
- **OpenStreetMap tile policy:** the attribution stays visible, a Referer is sent, no prefetching, no offline
  tiles, no heavy use. Never copy map code that hides the attribution. Heavy use can get the site blocked: switch
  `MAP` (owner decision).
- **Never write the main checkout's `.cache/` from a worktree build**, and never trust it as production state:
  download the newest `state-*` release instead.
- Only " 0" is junk at the end of names; other trailing digits are store numbers.
- The feed spells some cities two ways and some Virginia cities without "City": see Cleaning rules.
- CSS: a background list needs one `background-repeat`/`background-size` value per layer, or the list repeats
  and gradients tile into visible blocks.
- `site.test.mjs` reads every `/data/**/*.json` store file; new index files (`places.json`, `counties.json`,
  `zip/`) must be excluded there (`/nf/` is outside `/data/` on purpose).
- **Data site:** `/data/`, `/nf/` and `/og/` are not in `dist/` (unless `DATA_BASE=/`): a test or check that reads
  them uses `builtFile()` from `files.mjs`, and a new browser fetch goes through `<html data-files>`. A new
  large non-page folder belongs there too (add its prefix to `onDataSite`).
- **Data site order:** never deploy pages whose set the data site does not serve (`release.txt`), and never point the
  data site at an old release by itself. "Newest release" means newest `publishedAt`, never `createdAt` (same pitfall
  as DOTDecoded).
- **CORS:** the pages fetch the data site across origins. GitHub Pages sends `Access-Control-Allow-Origin: *`; any
  other host for the data must do the same, or every search, pop-up and map breaks (the HTML lists still work).
- `safety.mjs` allows exactly one input (`#q`). A new input anywhere fails the build: that is on purpose.
- Built-site tests call `checkPage` with the GA4 id read from the page itself, so they pass on a GA4-on and a
  GA4-off build; a new test that calls `checkPage` on `dist/` pages must do the same.
- The guards compare only states both runs have, so adding a state never trips them.
- Fingerprint SQL (ArcGIS hosted, SQL Server rules): integer sums overflow and the whole query answers only
  "Unable to perform query", so every weighted term starts with `CAST(... AS FLOAT)`; values stay integers under
  2^53 so sums are exact in any order. `CHAR_LENGTH` ignores trailing spaces and `POSITION` is case-insensitive
  (the JS side copies both). `Zip4` has non-numeric values ("94ND", blanks), so it is never CAST. If a new term
  is added, check it matches `fingerprintRows` on all 53 states before relying on it (a mismatch only warns, but
  costs a re-pull).
- `assets/js/near.js` is imported by the build (`recent.mjs`): keep its top level free of DOM and `window` (only
  `start()` touches the page).
- Leaflet marker buttons answer Enter only for Leaflet's own popups: map.js listens for Enter/Space itself (`onPress`).
- The smart 404 pre-fills the search box with its guess: a browser check that types into `#q` there must clear it.
- A new `track()`/`send()` event must get a row in "Analytics events" (`analytics.test.mjs` fails otherwise).
- Never send a maps URL (Google, Apple, Waze, OpenStreetMap) or a store's distance from the visitor: directions links carry a store address or
  a farm's map point, and a near-me store pins down where the visitor is. `ga.js` drops maps URLs itself (all four apps).
- A test that serves a fake partner page from localhost must turn off Chrome's local network checks
  (`--disable-features=LocalNetworkAccessChecks,...`, see `embed.browser.mjs`): two local origins are otherwise
  refused. Real partners (public site to public site) never meet it.
- `site.test.mjs`'s card-field check looks at form fields only: `<meta name="twitter:card">` is not one.
- A share card's words come from the H1: a new page type with a count in its H1 gets a fitting card for free;
  give it map pins in `mapPins` (og.mjs) if it lists stores of one place.
- A browser check of a county or city must use a place that still has a page after the quality bar (Taliaferro
  County GA has none; Schley County GA, 5 stores, does).
- The browser checks share port 8766 for the data site. If another worktree's `serve.mjs` already holds it
  (`lsof -iTCP:8766 -sTCP:LISTEN`), the checks read that worktree's `dist-files/`, and back-to-back runs can hit a
  moment with no data server (pop-ups and embeds time out). Run them one at a time with a short pause.
- Since 2026-12-23 the location lives in `localStorage` (`ebtn-loc`): a browser check that must start without one
  needs a fresh context, and one that tests "no prompt" should count `Geolocation.prototype.getCurrentPosition`
  calls (see `location.browser.mjs`), not watch for a permission dialog (headless shows none).

## Shop online (`/shop-online/`, owner 2026-12-24, guide v9 section 18)

- **Data:** USDA's "SNAP Online Retailers" page for each state, `https://www.fna.usda.gov/snap/snap-online-retailers/<State name>`
  (50 states, DC and "New York City"; none for Guam or the Virgin Islands, which USDA says do not have online SNAP yet).
  `scripts/lib/online.mjs`: read once every 28 days (`ONLINE_EVERY_DAYS`, by `ran` in `.cache/state/online.json`),
  robots.txt first, 6 s between pages, User-Agent `EBTNearby.com monthly check` (USDA's Akamai edge answers 403 to a
  User-Agent with a URL in it). A page that fails keeps last month's list; timeouts and dropped connections get one
  slower retry. `--offline` never fetches. First full read 2026-12-24: 52 pages, 1,505 listings.
- **Pages:** `scripts/lib/shop.mjs`. `/shop-online/` (hub: state grid, stores on 10 or more state lists, source)
  and `/shop-online/<state>/` ("N stores take EBT online in X": stores in many states, then local and regional; NY
  adds USDA's New York City list), links to the state page, deposit page and hub, the USDA source page, a short FAQ
  with FAQPage schema. Facts only from USDA's pages: SNAP pays for eligible food only, delivery and other fees cannot
  be paid with SNAP, check the store's site for delivery, enter the card and PIN only on the store's own checkout.
  Store links open in a new tab, `rel="nofollow noopener noreferrer"`, tracking params stripped. Not affiliated, no
  paid placement. page_type `shop_online` / `shop_online_index`. Linked from the footer, each state page's jump
  list and the chain FAQ.
- **Owner email on changes:** `.cache/online-report.json` (date, pages read, added and removed per state, errors)
  is turned into a GitHub Issue by `scripts/online-issue.mjs` in the workflow ("Online stores update <date>" when a
  list changed or on the first read; "Online stores check problem <date>" when a page failed). The owner gets email by
  watching the repo (Watch > All Activity). `--dry-run` prints it. It never fails the run.
- The agency is the Food and Nutrition Administration at fna.usda.gov (renamed from FNS; old fns.usda.gov links redirect).
  Write the new name and domain everywhere.
- **On the home page (owner 2026-12-24: "it should be the main event", "pick a kind of store does not have online",
  "does it take ebt should have online on the list too"):** `shopHome()` is the FIRST section of the home page (dark
  green card: count of distinct online stores, a gold button to the hub that `home.js` turns into "See the N online
  stores in <state>" when a location is saved, the six states with the longest lists, and "In the most states").
  "Pick a kind of store" starts with a full-width "Shop online with EBT" card (`data-kind="ON"`, `kindData[st].ON` =
  [online list length, `/shop-online/<state>/`]); the map then counts online stores and links each tile to its
  online page. Chains USDA also lists for online SNAP get a phone icon next to their count and a faint "Online too" watermark behind the card in "Does it take EBT?" and on
  `/chains/` (`chainOnline()`: word-by-word name match, so "CVS" matches "CVS Banners" and "Target" never matches
  "Targeted"; a text pill was tried and broke the cards). This pushes the kind cards and map below the first phone screen, which the owner chose.

