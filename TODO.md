# TODO

Short checklist. Details and rules are in CLAUDE.md. Mark items done in the same change that does them.

## Work in progress (branches; each in its own worktree)
- `integrate` (2026-12-22): smart-404 (with index-policy), change-driven, maps, desktop-search and ga4-consent
  merged and wired together, visitor wording "updated when USDA updates its list", banner on every first visit.
  Waiting for the owner's review and go before it is pushed to `main`. The feature branches are superseded by it.
- `priceprint-tab` (2026-12-22): the PricePrint side tab, built on top of `integrate`. Waiting for review.
- `state-map` (2026-12-22): home state tile map texture, tooltips and wave, on top of `integrate`. Waiting for review.
- `more-pages` (2026-12-22, from `integrate`): chain-in-state pages (owner design), Restaurant Meals Program pages,
  state incentive pages by county and program. Waiting for review.
- `client-features` (2026-12-22): distance on results, "changed recently" badges, text size, on top of
  `integrate`. Waiting for review.
- `share-embed` (2026-12-22): share cards per page and the `/embed.js` partner widget, on top of `integrate`.
  Waiting for review.

- `markets` (2026-12-22, from `merge2`): farmers market days, foods and listing date on farmers market cards and
  the pop-up, from the new repo `ebtnearby/ebtnearby-markets` (local at `~/ebtnearby-markets`, on GitHub since 2026-12-23).
- `saved-location` (2026-12-23, from `main` at 1abd689): the visitor's rounded location stays on the device for 30
  days (no new prompt each visit) and shows as "Near <county>" with an X in the sticky search bar (above the tab bar
  on phones). See CLAUDE.md "Saved location".
- `near-fix` (2026-12-23, from `main` at 1c24485): "Stores near me" works from anywhere (owner: "the store near me
  on the map dont work when i am in another county or place"). The map reads the county files around the visitor,
  and an explicit Near me checks a saved location against a fresh one. Waiting for review. See CLAUDE.md "Maps".
- `data-split` (2026-12-23, from `merge2` at 7878c0d): JSON, 404 indexes and share cards move to the data site
  data.ebtnearby.com (repo `ebtnearby/ebtnearby-files`), like DOTDecoded. ebtnearby.com 842 MB -> 647 MB; data site
  about 266 MB with 3 data sets. Waiting for review and the owner steps below. See CLAUDE.md "Data site".

## Data site (owner steps, before the first deploy of `data-split`)
- [x] Cloudflare DNS record `data` (2026-12-23, owner): proxied, answers 404 until the data site is deployed.
      **Confirm its target is `ebtnearby.github.io`** (CNAME, proxied, like the apex); the proxy hides it from outside.
- [ ] Create the public repo **`ebtnearby/ebtnearby-files`** and copy into it the files of `data-site/` here
      (README.md, `.github/workflows/deploy.yml`, CNAME, `.nojekyll`, `robots.txt`, `.gitignore`); commit, push.
- [ ] In ebtnearby-files: Settings > Pages > Source **GitHub Actions**; Custom domain **`data.ebtnearby.com`**
      (Save; GitHub checks the DNS); tick **Enforce HTTPS** once the certificate is issued. Settings > Actions >
      General: allow actions (default). The environment `github-pages` is created by the first deploy.
- [ ] Token **`DATA_DISPATCH_TOKEN`**: GitHub, profile picture > Settings > Developer settings > Personal access
      tokens > Fine-grained tokens > Generate: name "ebtnearby files deploy", resource owner **ebtnearby**,
      expiry a year out, repository access **Only select repositories: ebtnearby-files**, permissions
      **Contents: Read and write** (Metadata read-only is added by itself). Then, in your own terminal (never in a
      chat): `gh secret set DATA_DISPATCH_TOKEN -R ebtnearby/ebtnearby` and paste it there.
      Check: `gh secret list -R ebtnearby/ebtnearby` shows the name.
- [ ] After `data-split` is merged to `main`: run "Update when USDA data changes" by hand. It publishes a
      `files-*` release, deploys the data site, waits for `https://data.ebtnearby.com/release.txt`, then deploys
      the pages. Check: `curl -sI https://data.ebtnearby.com/og/home.png` answers 200 with
      `access-control-allow-origin: *`; a county page's store pop-up and "Stores near me" work; the Facebook
      Sharing Debugger shows a card for a county page.
- [ ] Optional: Cloudflare Cache Rule for `data.ebtnearby.com/d*` (Edge TTL 1 month, Browser TTL 1 day); never
      for `/release.txt`. Security headers Transform Rule: leave `data.ebtnearby.com` out of `X-Frame-Options`
      changes (nothing is framed there) and never strip `Access-Control-Allow-Origin`.
- Rollback at any time: repo variable `DATA_BASE` = `/`, then run the update workflow by hand (one site, as before).
- `deposit-dates` (2026-12-22): EBT deposit dates pages from the owner's design (32 states and the hub
  `/ebt-deposit-dates/`), cut from `main`. Waiting for review. See CLAUDE.md "Deposit dates".
- `home-personal` (2026-12-23, from `preview-deposit` at 1472a7e): home page "EBT deposit dates" section for everyone,
  and with a saved location a "Near <county>" box (closest stores, the state's deposit dates, county and state
  links) plus the visitor's state marked on the tile map. Waiting for review. See CLAUDE.md "Home: deposit dates
  and near you".

- `deposit-timers` (2026-12-24, from `main` at 9fbe6d4): live countdowns to EBT deposits on the deposit pages
  (after a pick), the home deposit tiles and the "Near <county>" box, without growing any card. Waiting for review.
  See CLAUDE.md "Deposit dates", Countdowns.
- `chain-faq` (2026-12-25), done: chain pages get six FAQ answers (accept food stamps, real online SNAP answer from
  USDA's lists, cash back, PIN) with matching `FAQPage` JSON-LD. Then `regional-chains`: 30 regional
  chains people searched for get their own page (`REGIONAL` in chains.mjs, from 2 locations).
- `online-stores` (2026-12-24, from `main` at 2386270), done: owner guide v9 section 18 and "yeah mention that the 21
  states deposits are from 2021". `/shop-online/` and `/shop-online/<state>/` from USDA's 52 SNAP Online Retailers
  pages, read every 28 days (1,505 listings on the first read); a GitHub Issue on changes or failures
  (`scripts/online-issue.mjs`; owner: Watch > All Activity on the repo to get it by email). fns.usda.gov became
  fna.usda.gov and the agency name Food and Nutrition Administration everywhere. 18 more deposit pages from USDA's
  2021 national list, each marked "from 2021, check your notice" (MD, PA, WA still skipped). "Add a monthly reminder
  to my calendar" (.ics) on every deposit page. Next: tax help box, "Do I qualify?". EBT help line pages done 2026-12-25 (`helpline`, 46 states). Chains in your state with a saved location (home box, /chains/) done 2026-12-25 (`chains-near`).

## Go live (owner)
- [x] Create a GitHub repo and push (`ebtnearby/ebtnearby`, 2026-12-22).
- [x] Hosting: GitHub Pages from the update Action (owner 2026-12-22), custom domain ebtnearby.com set, DNS CNAMEs
      to `ebtnearby.github.io` on Cloudflare.
- [ ] Optional secrets: `INDEXNOW_KEY`, `CENSUS_API_KEY` (free), `CF_BEACON_TOKEN`.
- [ ] Security headers as Cloudflare Transform Rules (GitHub Pages ignores `_headers`; see CLAUDE.md Pitfalls).
- [ ] Cloudflare SSL/TLS mode Full; GitHub "Enforce HTTPS" once GitHub has a certificate.
- [x] GitHub variables: `EBT_STATES=all`, `GA4_ID` set to `G-FTBNMV7NS1` (2026-12-22; turns on Report a problem).
- [ ] Run "Update when USDA data changes" by hand once (first run: pulls every state, no diff, no guard).
- [ ] Spot-check 2 or 3 stores in the official USDA SNAP Retailer Locator (feed vs site already matched 10/10).
- [ ] Submit `https://ebtnearby.com/sitemap.xml` to Google Search Console and Bing Webmaster Tools.
- [ ] Redirect EBTFinder, EBTAround and TakesEBT to ebtnearby.com (Cloudflare redirect rule, 301, keep path).
- [ ] Watch Search Console for two weeks.
- [ ] **GA4 custom definitions** (owner, Admin > Custom definitions; event parameters do not show in reports
      until registered). Event-scoped dimensions (text): `page_type`, `page_state`, `page_county`, `page_city`,
      `page_zip`, `page_kind`, `theme`, `installed`, `connection`, `missing_path`, `click_kind`, `click_area`,
      `click_text`, `click_url`, `click_id`, `link_type`, `sheet`, `store_type`, `record_id`, `state`, `near_me`,
      `via`, `found`, `reason`, `outcome`, `query_kind`, `place_type`, `link_path`, `method`, `kind`, `how`, `dir`,
      `choice`, `question`, `section`, `nearest_state`, `nearest_county`, `cached`, `error_message`,
      `error_source`, `zip`, `zip_given`, `parent_host`, `link`, `type`. Metrics (numbers): `list_count`,
      `position`, `results`, `counties`, `query_length`, `suggestions`, `saved_count`, `shown`, `seconds`,
      `banner_types`, `pages`, `from_pct`, `saved`, `gone`. Built in already: `search_term`, `percent_scrolled`.
      Also: Admin > Data collection, keep Google signals off; no Google Ads link; a data filter or report filter on
      hostname ebtnearby.com keeps local test hits out.
- [ ] After the first deploy with `ga.js`: Realtime shows `page_view` and `ui_click` from a phone (US: before any
      choice, with the banner showing); from a Europe/* time zone nothing arrives before Accept.
- [ ] GA4 custom definitions for the merged parts too: dimensions `where`, `guess_st`, `guess_kind`, `link_kind`,
      `missing_path` (already listed), metric `stores`.

- [ ] **Farmers market repo** (2026-12-22): create `ebtnearby/ebtnearby-markets` on GitHub (public, like
      `ebtnearby-data`), push `~/ebtnearby-markets`, allow Actions to write (Settings > Actions > Workflow
      permissions: read and write), run `gh workflow run markets.yml -R ebtnearby/ebtnearby-markets` once and check
      the release `markets-*` holds `markets.json`. No key or secret needed. Then the site's next build reads it.
## Recheck
- [ ] EBT deposit dates (by 2027-06-22, then every 6 months): fetch each `source` in
      `scripts/lib/deposit-data.mjs`, update the tables and `checked`, retry the 21 `SKIPPED` states (several only
      failed on 403 or bot checks). Weak sources first: OK, VT, VA, MT.
- [ ] GA4 custom definition for `key_kind` (event `deposit_pick`).
- [ ] GA4 custom definition for `link` (event `home_near_click`).

## Check after the first live run
- [ ] The state release `state-*` was created and the second run diffs against it.
- [ ] Change-driven (2026-12-22): a scheduled run with an unchanged feed ends in the `check` job after one call;
      after USDA's next edit, the log lists which states changed and pulls only those (`N of 53 states changed`).
- [ ] The state release holds `raw/` (about 25 MB) and `meta.json` has `fingerprints` and `fullAt`.
- [ ] IndexNow answered 200/202; the key file `<key>.txt` is served.
- [ ] Get app: install prompt on Android Chrome; Add to Home Screen steps on iPhone; offline page opens.
- [ ] Report a problem events arrive in GA4 (`report_store`), with no personal data.
- [ ] Embed box works inside another site's iframe (`/embed/?zip=30303`).

## Next (from the feature PDF, owner-approved scope)
- [x] **PricePrint side tab** (owner 2026-12-22, "we need a pull to add priceprint for people to use"), done
      2026-12-22 on branch `priceprint-tab` (on top of `integrate`): "Grocery prices" tab on the right edge of every page
      but `/embed/`, drawer with the UTM link. See CLAUDE.md "Sister-site side tab".
- [x] **State tile map: texture, tooltips, wave** (owner 2026-12-22), done 2026-12-22 on branch `state-map`: textured
      panel (contour lines, dot grid, grain; AA contrast measured), a tip per state with its store count, its rank
      when top 5 and one top 5 standout (stores per person, farmers markets, incentive stores or RMP), first tap
      shows it on phones, `state_tile_hover` once per state; a slow left-to-right wave that pauses on hover, focus
      and off screen, none with reduced motion or in print. See CLAUDE.md "State tile map extras".
- [x] **Food access line** per county (feature PDF 5.2), done 2026-12-22: repo `ebtnearby/ebtnearby-data`
      publishes `food-access.json` (ERS Food Access Research Atlas, LRAM 2019 + SRAM 2025, rolled up to counties);
      county pages show the 2019 supermarket figure. See CLAUDE.md "Context data repository".
  - [ ] Consider moving the Census SNAP-household pull there too, so all yearly context data lives in one place.
  - [ ] Consider the 2025 SNAP-store figure (`sram`) for Connecticut planning regions, which have no 2019 figure.
- [x] **Distance on results** (owner-approved 2026-12-22), done 2026-12-22 on `client-features`: straight-line
      distance on every store card once a location is shared, "Sort by distance" (this visit only), never sent to
      analytics. See CLAUDE.md "Distance, changes badges and text size".
- [x] **"Changed recently" badges** (owner-approved 2026-12-22), done 2026-12-22: "New: added <date>" on cards,
      "Stopped taking SNAP on <date>" with the 3 nearest stores that still take SNAP on the stopped pages and in My
      stores.
- [x] **Text size toggle** (owner-approved 2026-12-22), done 2026-12-22: normal / large / extra large in the header
      and the phone menu sheet, kept on the device, applied before first paint.
- [ ] GA4 custom definitions for the client features: dimensions `on`, `size` (`where` already listed).
- [x] **SNAP incentive badge and filter** (2026-12-22, branch `incentive-badge`): "Extra produce money" pill on
      store cards with an incentive program, a matching chip in the type filter row (AND with the type), pop-up
      explains program and grantee; `filter_select` carries `incentive`. See CLAUDE.md Client.
  - [ ] Owner: register `incentive` as an event-scoped GA4 dimension.
  - [ ] Owner decision: the USDA historical retailer file (authorization dates) for "Accepting SNAP since <year>";
        research report 2026-12-22, nothing built.
- [x] **Share image per page** (owner approved 2026-12-22), done 2026-12-22 on branch `share-embed`: a 1200x630
      PNG per page from the owner's design (count, place, mini map of the biggest towns, date, disclaimer), drawn in
      plain Node; og:image, size, alt and twitter:card on every page. 7,889 cards, 140 MB. See CLAUDE.md "Share cards".
  - [ ] Check a few links in Facebook's Sharing Debugger and X after the first deploy (the cards are new URLs).
- [x] **Script embed widget** `/embed.js` (owner approved 2026-12-22), done 2026-12-22 on branch `share-embed`:
      iframe sized to content, "Powered by EBTNearby" backlink to the county page, ZIP/county/type/limit/theme,
      search field; `/partners/` code with a copy button and a live preview. See CLAUDE.md "Partner widget".
      (Since 2026-12-22 they do get the 2025 no-car, SNAP household and tract lines in "Food access".)
- [x] **Food access, part 2** (branch `food-access-2`, 2026-12-22, waiting for review): "Food access in <place>"
      section on county and state pages (no-car households and SNAP households far from a SNAP store, low income and
      low access tracts on both maps) and the national explainer `/food-deserts/`. Needs `ebtnearby-data` branch
      `food-access-2` published first (run its workflow with `force=true`: the ERS zips did not change, so the
      normal run would not publish the new fields). See CLAUDE.md "Context data repository".
  - [ ] Counties under `COUNTY_MIN` (245) have no page, so no food access lines; decide whether the state page
        section should name them.
- [ ] QR code on printed lists (needs a small QR encoder; the page address prints as text today).
- [ ] Store mix bar chart on county pages (counts only; never call it a score).
- [ ] Gentle QuizBuffet link on help pages only (card safety, partners, about); never on store lists.
- [ ] Watch the chain table: add chains that reach 50+ locations (count unmatched name stems).
- [x] **Choose a map app for directions** (owner 2026-12-22, "can we give people option on how to open the map
      instead of just google"), done 2026-12-22 on branch `map-apps`: chooser on the first tap (Google, Apple, Waze,
      OpenStreetMap; Apple first on Apple devices), remembered in `ebtn-maps`, Change in the pop-up, menu and My
      stores; Google stays the no-JS link; `directions_click` gets `app`, new `map_app_choose`. See CLAUDE.md
      "Directions: choose a map app".
  - [ ] GA4 custom definitions: dimension `app`, dimension `remembered`.
- [x] **Chain-in-state pages** (owner 2026-12-22), done 2026-12-22 on `more-pages`: `/<state>/<chain>/` for 828
      chain and state pairs (`CHAIN_STATE_MIN` 15; cut 763 thin, 37 most of the chain), owner design "Chain in
      state" (huge count, tile map of the other states, By county, Near you right now, Good to know). Slug yields to
      a town or county (`/indiana/speedway-stores/`). See CLAUDE.md "Chain pages".
- [x] **Restaurant Meals Program by state** (owner 2026-12-22), done 2026-12-22: `/<state>/restaurant-meals-program/`
      (9 states, `RMP_MIN` 10) with the USDA explainer, and `/restaurant-meals-program/` with every state and a
      section for the small ones (New Jersey, 1). Recheck USDA's list of RMP states when a state joins the data.
- [x] **SNAP incentives per state** (owner 2026-12-22), done 2026-12-22: headline from the list ("19 farmers markets
      and stores in Indiana offer SNAP incentives"), counts by county, grouped by program; the grantee is shown as
      grant holder (or as the program name only when it names one).
- [x] Sticky search bar for computers and tablets (owner 2026-12-22), done 2026-12-22: bottom bar with the same
      search form, near me, a store-type picker on list pages and a "/" shortcut; hides while the cookie banner is
      open; events through `window.track`. See CLAUDE.md Client.

- [x] **No thin pages** (owner 2026-12-22, "like dotdecoded.com"), done 2026-12-22: quality bar in
      `scripts/lib/quality.mjs` (county 5, city 15, ZIP 10, type 10, incentive 5, new/stopped 5, 60% same-list
      check); below the bar no page, stores listed on the parent page; place notes from each page's numbers;
      `checkBar()` and site tests. Sitemap 14,121 -> 7,885 URLs. See CLAUDE.md "Quality bar".
  - [ ] Two weeks after launch: check Search Console "Crawled, not indexed" for county and city pages near the
        minimums; raise `CITY_PAGE_MIN` (15, owner 2026-12-22) / `COUNTY_MIN` if many are refused.

## Owner decisions
- [ ] Per-state guard floor: a pulled state must drop 5% **and** 20+ stores to abort (`STATE_DROP_MIN`). Keep 20?
- [ ] Sticky search bar while the cookie banner is open (desktop): it hides until the visitor chooses, and since
      2026-12-22 every first visit shows the banner. Keep, or lift the banner above the bar and show both?
- Decided 2026-12-22 (recorded in CLAUDE.md "Owner decisions"): visitor wording "Updated when USDA updates its
  list" (done); cookie banner on every first visit, US included, naming `_ga` and `_ga_<id>` (done); keep sending
  searches to GA4, masked (as built); map tiles stay on OpenStreetMap's free servers (switch only if traffic
  grows, one constant `MAP`); city page minimum stays 15 (revisit after two weeks of Search Console).

## Out of scope (owner, 2026-12-22): do not build
- "Can I buy ___ with EBT?" pages. Spanish version.
- Anything that changes often: online SNAP retailers, SUN Bucks / Summer EBT. (Deposit schedules: built from the
  owner's design of 2026-12-22 under the rules in CLAUDE.md "Deposit dates".)
- Store hours or phone numbers, balance checkers or card/PIN fields, logins, AI answers, payday/gambling ads.

## Done (2026-12-22)
- [x] Smart 404 like DOTDecoded (2026-12-22): "Did you mean" links from the missing address (state, town or county,
  ZIP, chain, store type, incentives, new/closed), only to pages or sections this build made. See CLAUDE.md "Not found page".
- Maps (owner request 2026-12-22), done 2026-12-22: county, city and ZIP pages get "Show these stores on a map"
  (self-hosted Leaflet, OpenStreetMap, loaded only on tap, type colours, clustering, Stores near me); the store pop-up
  gets "Show on a map". Home farms never mapped. See CLAUDE.md "Maps".
- GA4 tracks everything, with consent (owner: "make sure ga4 tracks everything and add the consent"): light
  first-party sender `assets/js/ga.js` instead of gtag.js (186 KB gz less on every first visit), bot opt-out,
  DOTDecoded's consent rules (EEA/UK/CH asked first, nothing sent or stored before Accept; Cookie settings in the
  footer; Decline deletes the cookies), banner above the phone tab bar, light and dark; about 40 events (CLAUDE.md
  "Analytics events"); masking of card-like numbers, PINs, phones, emails; near me sends county level only;
  embed box counted cookie-free; about page privacy text rewritten; safety checks (no Google tag or other
  tracker, sender and Cookie settings on every page) and `analytics.test.mjs`. Browser-checked in headless
  Chrome: US counted (page view, clicks, filters, pop-up, directions, save, FAQ, scroll, search masked, ZIP,
  near me without coordinates, script error masked); Berlin nothing and no cookie before Accept, queue sent on
  Accept; London Decline sends nothing; Cookie settings Decline deletes cookies; bots send nothing; embed no cookie.
- Integration (2026-12-22, branch `integrate`): the five branches merged; every module tracks through
  `window.track`; map near-me list private; 404 page_type `404`; banner on every first visit naming the GA
  cookies; wording no longer says weekly; CLAUDE.md reworked into one guide (way of working, checklist, owner
  decisions, pitfalls). 64 tests; browser checks: maps 8, integration 26, sticky bar, consent, 404.
- Redesign from the owner mockups (County page desktop + phone): green hero with gold count, search card, store
  cards with avatar + bookmark, sidebar, FAQ accordion, dark footer, iOS tab bar on phones, menu sheet with Get app.
- Home page from the owner mockup "v2 Home": hero search, stat cards, kind picker + state tile map, chains, FAQ.
- Kind cards (2026-12-23, branch `kind-cards`, owner mockups "Kind of store cards" and notes): the home kind
  picker as 8 compact warm white cards (count, label, icon watermark) sitting right on the state map as its filter;
  phone fits heading, cards and map on one screen. Waiting for review.
- Node pipeline: pull (1 s pause, backoff), skip when the feed is unchanged, 5% guard, diff, honest
  lastmod, IndexNow, state as a GitHub Release.
- Change-driven updates (2026-12-22, owner: "update only data that had changed"): `update.yml` (was
  `weekly.yml`) checks every 6 hours, per-state fingerprints in one statistics call, pulls only changed states,
  raw rows in the state release, per-state 5% guard, full refresh every 28 days, tests in `fingerprint.test.mjs`.
- All 53 places (50 states, DC, Guam, Virgin Islands): 246,590 stores, 7,889 pages, 11,192 files (after the quality bar).
- County, city, ZIP-area, store type, incentive, new/stopped (+ RSS) pages; light pages (300-store cap).
- Cleaning: name junk, place names, city spelling merge, Virginia/Alaska/territory labels, home farms hidden.
- Chain pages (106) and chains index; card safety page; partners page; embed box; SNAP household line (needs key).
- iOS-style bottom bar with search sheet, near me, closest-by-type banner, Get app (PWA, offline).
- Store pop-up with directions, Save to My stores, Report a problem; filters remembered; groceries first;
  share and print; textured page body; dark mode.
- Checks: safety rules on every page, 64 tests, JavaScript-off list check, 10-store spot check vs the feed.
