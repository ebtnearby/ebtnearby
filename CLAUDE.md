# EBTNearby

Where you can use EBT/SNAP: a pure static site (HTML, CSS, vanilla JS, JSON) on GitHub Pages, built once a
week by a GitHub Action from the public USDA SNAP retailer data. No server, no database, no framework, no npm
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
- **GitHub Pages, deployed by the weekly GitHub Action** (owner 2026-12-22: "the weekly has to be done on github").
  Pages source "GitHub Actions" (`upload-pages-artifact` + `deploy-pages`), custom domain ebtnearby.com, DNS on
  Cloudflare (proxied CNAME to `ebtnearby.github.io`). Limit 1 GB per site: the workflow stops at 950 MB
  (2026-12-22: 702 MB). No token or secret needed to deploy.
- **Weekly** (owner: "keep it weekly"), Mondays 09:00 UTC. Keep the **1 second pause** between API calls (owner).

## Files
| Path | What |
| --- | --- |
| `scripts/build.mjs` | The whole weekly pipeline (pull, guard, diff, model, pages, JSON, sitemap, RSS, PWA files) |
| `scripts/lib/config.mjs` | Constants: states (50 + DC + GU + VI), store types, limits, slugify |
| `scripts/lib/fetch.mjs` | ArcGIS pull: per state, 1,000 rows/call, polite backoff, `feedLastEdit()` |
| `scripts/lib/clean.mjs` | Name junk, title case, place names, home-farm rule |
| `scripts/lib/model.mjs` | State → counties → cities → ZIP areas; county labels; centroids; nearest |
| `scripts/lib/snapshot.mjs` | Last week's state: snapshot, 5% guard, diff, changes files, page hashes |
| `scripts/lib/html.mjs` | Layout (header, hero, search card, sidebar, footer, tab bar, sheet, pop-up), store cards, schema, FAQ |
| `scripts/lib/pages.mjs` | Every page type |
| `scripts/lib/chains.mjs` | Chain alias table for "Does ___ take EBT?" pages |
| `scripts/lib/census.mjs` | SNAP household share (ACS S2201); `normPlace`, `findCounty` (county matching) |
| `scripts/lib/foodaccess.mjs` | Food access line from `ebtnearby-data` (`food-access.json`) |
| `scripts/lib/embed.mjs` | The partner embed box `/embed/?zip=` |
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
The layer info (`.../FeatureServer/0?f=json`) has `editingInfo.dataLastEditDate`: when the data last changed.
States in the data: 50 + DC + GU + VI (53). Puerto Rico is not in it (it runs NAP, not SNAP).

## Weekly pipeline (`scripts/build.mjs`)
0. **Skip check** (`--if-changed`, used by the Monday scheduled run only; a run by hand always pulls, builds and deploys,
   so code changes ship with Actions > Weekly build > Run workflow): one call reads `dataLastEditDate`. If unchanged since the
   last pull, the same states, and the last pull is under 28 days old: exit 0 with `skip=true` (no pull, no deploy,
   no IndexNow). A full run still happens every 28 days so the "last 30 days" pages move on. If the date call
   fails, do a full pull.
1. **Pull** each state, one request at a time, at least 1 s apart. 429/503 or an ArcGIS rate error honors
   Retry-After and doubles the pause (max 10 s) for the rest of the run; other errors back off 2..60 s; 7 tries.
   Fails if a state comes back under 99.5% of the server's own count. Raw rows go to `.cache/raw/<ST>.json`.
2. **Guard:** abort when the total (over states both weeks have) is down more than 5% vs last week. Nothing is
   written or deployed; last week's site stays live. `--force` skips it (only after checking the source by hand).
3. **Diff** against last week's snapshot → `changes/<date>.json` (added, removed). A same-day re-run merges.
   A state with no snapshot yet (first pull) has no diff.
4. **Clean** (`clean.mjs`), **model** (`model.mjs`), **render** (`pages.mjs`), write `dist/`.
5. **Honest lastmod:** each page's hash is taken over title + description + `main` with the pull date still a
   placeholder (`{{PULLED}}`), so a page's `<lastmod>` only moves when its content changes. Hashes live in
   `pages.json`. New or changed URLs → `.cache/changed-urls.json` → IndexNow after deploy.
6. **Save state** to `.cache/state/` (snapshot per state, meta with `sourceEdit`, pages.json, census.json).
   The workflow tars it into a GitHub Release `state-<date>-<run>` **after** a successful deploy, keeps 8.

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
| `/<state>/` | State: counts by type, SNAP household line, counties, top cities, incentives/new/stopped links |
| `/<state>/<county>-county/` | County. Over 300 stores: towns with their own page are linked, the rest listed |
| `/<state>/<city>/` | City (5+ stores). Over 300 stores: split into ZIP pages, list of ZIP links |
| `/<state>/<city>/<zip>/` | ZIP area of a big city (2,097 pages) |
| `/<state>/<type>/` | Store type per state; over 300 stores lists counties instead |
| `/<state>/snap-incentives/`, `/snap-incentives/` | GusNIP / Waiver stores |
| `/<state>/new-snap-retailers/`, `/<state>/stopped-accepting-snap/`, national | Last 30 days; noindex when empty |
| `/<state>/feed.xml` | RSS: new and closed stores |
| `/does-<chain>-take-ebt/`, `/chains/` | Chain pages (106 chains with 50+ locations) |
| `/ebt-card-safety/`, `/partners/`, `/about/`, `/my-stores/` (noindex), `/404.html`, `/embed/` (noindex) | |
- City slugs never take a reserved slug (type slugs, `snap-incentives`, ...) or a county slug: they get `-city`.
- **Light pages** (owner 2026-12-22, "break them down by town ... to make them light"): `PAGE_LIST_MAX = 300`
  for counties, cities and type pages. Largest page about 165 KB, median about 16 KB.
- **File budget:** `FILE_LIMIT = 19000` planned; the build raises the city minimum above 5 if needed and fails
  over 20,000 on disk (a leftover of the Cloudflare plan; GitHub Pages has no file cap, size is what counts). 2026-12-22: 14,231 pages, 17,534 files.
- Lists are ordered **real groceries first**: Supermarket, Grocery, Super store, Farmers market, Specialty,
  Restaurant Meals Program, Convenience, Other; then by name.
- Nearby: counties near a county, towns near a county/city/ZIP, ZIP codes near a ZIP (centroids of stores).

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
- **Near me:** location asked only on tap, rounded to 3 decimals (about 100 m), kept in `sessionStorage` for the
  visit. Nearest 4 counties from `/data/counties.json`, then their store JSON; 20 closest in the sheet and the
  **closest store of each type** (within 30 miles) in the banner under the header (`#near-top`).
- **Store pop-up** (`dialog#store-pop`, a bottom sheet on phones): details, Get directions, Save to My stores,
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
table lists one no code sends. Every event also carries `page_type`. Other modules send through `window.track` (same function
as `window.ebtnTrack`); their rows say "through `window.track`" and the test checks them only one way until the
module is merged.
| Event | Sent by | Parameters |
|---|---|---|
| `page_view` | `ga.js`, once per page load (not while offline) | `page_type` (`home`, `state`, `county`, `city`, `zip`, `type`, `incentives`, `new`, `stopped`, `chain`, `chains`, `my_stores`, `card_safety`, `partners`, `about`, `404`), `page_state` (code), `page_county`, `page_city`, `page_zip`, `page_kind` (store type slug on type pages, chain slug on chain pages), `theme` (`light`/`dark`), `installed` (opened as the app), `connection` (`4g`, `3g`, `2g`, `slow-2g`; Chrome only), `list_count` (store cards on the page), `missing_path` (404 only, masked) |
| `scroll`, `user_engagement` | `ga.js` | `percent_scrolled` 25, 50, 75, 90 (pages at least 1.25 screens tall); engaged time in `_et` when the page is hidden |
| `ui_click` | `ga.js`, every link, button, summary and option | `click_kind` (`link`, `button`, `summary`), `click_area` (`header`, `hero`, `search`, `breadcrumbs`, `filters`, `list`, `main`, `sidebar`, `faq`, `after`, `footer`, `tabbar`, `sheet`, `popup`, `near_top`, `scroll_buttons`, `tools`), `sheet` (in a sheet: `search`, `near_me`, `zip`, `menu`, `app`), `link_type` (`internal`, `hash`, `outbound`, `directions`, `tel`, `mailto`), `click_url` (internal: path; outbound: host and path; never for directions), `click_text` (label, masked; `store` for a store in a near-me area), `click_id`, `position` (place in its list, or tab number) |
| `faq_open`, `section_open` | `ga.js`, a `<details>` opened | `question`, `position`; other sections: `section`, `click_area` |
| `print`, `theme_change`, `js_error`, `confirm_note_view`, `offline_view` | `ga.js` | print: `list_count`; theme: `theme`; error: `error_message`, `error_source` (file:line; also promise rejections; at most 5 a page); confirm note: the "Call the store to confirm" box came on screen (once a page); offline: `pages` opened with no signal since the last hit (sent once back online) |
| `consent_choice` | `ga.js`, after Accept (a Decline is never sent) | `choice` (`granted`), `via` (`banner`, `settings`) |
| `store_popup_open`, `store_popup_close` | `site.js`, the store pop-up | `store_type`, `record_id`, `state` (or `near_me` instead of the last two), `found`, `click_area`; close: `seconds` |
| `store_save`, `store_unsave` | `site.js`, bookmark on a card or Save in the pop-up | `via` (`card`, `popup`), `store_type`, `record_id`, `state` (or `near_me`), `saved_count` |
| `directions_click` | `site.js`, Directions on a card or Get directions in the pop-up | `via`, `click_area`, `store_type`, `record_id`, `state` (or `near_me`) |
| `report_open`, `report_store` | `site.js`, Report a problem in the pop-up | `record_id`, `state`; report: `reason` (`closed`, `no_ebt`, `wrong_address`, `wrong_type`) |
| `filter_select`, `kind_pick` | `site.js`, type chips on lists; the home kind buttons | `store_type` (code or `all`), `shown` (cards left); `kind` |
| `search`, `search_select`, `search_abandon` | `site.js`, the search card and sheet | search (submit, ZIP row): `search_term` (masked), `query_kind` (`zip`, `number`, `place`, `place_number`), `query_length`, `results`, `counties` (ZIP), `outcome` (`zip`, `place`, `no_results`), `via` (`submit`, `row`); select: `search_term`, `position`, `place_type` (`City`, `County`, `State`), `link_path`, `via` (`tap`, `keyboard`); abandon (sheet closed with text and no search): `search_term`, `suggestions` |
| `near_me_click`, `near_me_result`, `near_me_forget` | `site.js`, Use my location / Near me | click: `via` (`button`, `sheet_row`), `cached`; result: `outcome` (`found`, `none`, `denied`, `unavailable`, `timeout`, `error`, `load_failed`), `results` (max 20), `banner_types`, `nearest_state`, `nearest_county` (slug), `cached`. Never a position or a distance |
| `sheet_open`, `sheet_close`, `menu_open` | `site.js`, the bottom sheet and the phone menu | `sheet` (`search`, `near_me`, `zip`, `menu`, `app`); close: `how` (`done`, `scrim`, `escape`, `drag`, `forget`) |
| `share`, `page_jump` | `site.js`, Share button; scroll buttons | `method` (`web_share`, `clipboard`, `prompt`), `outcome` (`shared`, `cancelled`, `copied`, `shown`); `dir` (`top`, `bottom`), `from_pct` |
| `get_app_click`, `app_install_prompt`, `app_installed`, `sw_install` | `site.js`, Get app (tab bar, sidebar, menu), the install prompt, the service worker | `via` (area), `method` (`prompt`, `ios_steps`, `steps`); `outcome` (`accepted`, `dismissed`); none; `kind` (`first`, `update`) |
| `my_stores_view` | `site.js`, `/my-stores/` after the weekly check | `saved`, `gone` (no longer in USDA's list) |
| `search_bar_open`, `search_bar_use` | desktop sticky search bar (branch desktop-search), through `window.track` | open: `via` (`sticky`), `how` (`click`, `slash`); use: `via` (`sticky`), `kind` (`submit`, `pick`, `near`, `type`), `type` |
| `not_found_view`, `not_found_click` | 404 page module (branch smart-404), through `window.track` | its own parameters (masked like every text parameter) |
| `map_open`, `map_pin_click` | light map (branch maps), through `window.track` | its own parameters; never the visitor's position |
| `embed_view`, `embed_click` | `embed.mjs` (inline, own sender) | `zip`, `results` (-1 when the list failed), `zip_given`, `parent_host`; click: `link` (`see_all`, `logo`), `parent_host` |

### Secrets and variables
Secrets: none required. Optional: `INDEXNOW_KEY`, `CF_BEACON_TOKEN`, `CENSUS_API_KEY`. The food access file needs
no secret. Variables: `EBT_STATES` (`all`, set), `GA4_ID` (set to `G-FTBNMV7NS1`; turns on `ga.js`, the banner,
Cookie settings and the Report button). Census needs a free key (the API now answers `missing_key` without one);
the line is left out without it.

## Context data repository (owner 2026-12-22): `ebtnearby/ebtnearby-data`
Slow-changing context data is pulled and rolled up to counties in the public repo **ebtnearby/ebtnearby-data**
(its own CLAUDE.md and README), which publishes small JSON files as release assets. Large downloads never run in
the weekly build. Today: `food-access.json` (USDA ERS Food Access Research Atlas, tract level -> county; workflow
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
    node scripts/build.mjs --states all          # live pull (about 250 calls, 5-8 min)
    node scripts/build.mjs --offline --states all # rebuild from .cache/raw (under a minute)
    node scripts/build.mjs --resume               # reuse states pulled in the last 24 h
    node scripts/serve.mjs                        # http://localhost:8080/
    node scripts/test.mjs
Local runs write `.cache/state/` too; to simulate a first week, delete `.cache/state/`. Screenshots: drive the
installed Chrome over the DevTools protocol (headless, fake geolocation); there is no Playwright in the repo (a
scratch install of `playwright-core` with `channel: 'chrome'` works). **In every browser check, route
`google-analytics.com` and answer 204 yourself** (log the `/g/collect` URLs, never let a test hit reach GA4), and
remember `ga.js` ignores automated browsers: to see hits, set a normal user agent and override
`navigator.webdriver` to false in an init script. `GA4_ID=G-FTBNMV7NS1 node scripts/build.mjs ...` builds with GA4 on.

## Adding a page type
Write it in `pages.mjs` (return `path`, `title`, `description`, `main`, `schema`, optional `noindex`, `tools`,
`feed`), push it in `build.mjs` section 5, add its file count to `plan()` / `staticFiles`, link it from somewhere,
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
- The guard compares only states both weeks have, so adding a state never trips it.
- A new `track()`/`send()` event must get a row in "Analytics events" (`analytics.test.mjs` fails otherwise), and
  a new page function in `pages.mjs` gets its `page_type` from `withKinds` (add it to `KINDS` in analytics.mjs
  if the snake-case of its name is not a good report name).
- Never send a Google Maps URL or a store's distance from the visitor: directions links carry a store address or
  a farm's map point, and a near-me store pins down where the visitor is. `ga.js` drops maps URLs itself.
