# TODO

Short checklist. Details and rules are in CLAUDE.md. Mark items done in the same change that does them.

## Go live (owner)
- [x] Create a GitHub repo and push (`ebtnearby/ebtnearby`, 2026-12-22).
- [x] Hosting: GitHub Pages from the weekly Action (owner 2026-12-22), custom domain ebtnearby.com set, DNS CNAMEs
      to `ebtnearby.github.io` on Cloudflare.
- [ ] Optional secrets: `INDEXNOW_KEY`, `CENSUS_API_KEY` (free), `CF_BEACON_TOKEN`.
- [ ] Security headers as Cloudflare Transform Rules (GitHub Pages ignores `_headers`; see CLAUDE.md Pitfalls).
- [ ] Cloudflare SSL/TLS mode Full; GitHub "Enforce HTTPS" once GitHub has a certificate.
- [x] GitHub variables: `EBT_STATES=all`, `GA4_ID` set to `G-FTBNMV7NS1` (2026-12-22; turns on Report a problem).
- [ ] Run "Weekly build" by hand once (first run: no diff, no guard).
- [ ] Spot-check 2 or 3 stores in the official USDA SNAP Retailer Locator (feed vs site already matched 10/10).
- [ ] Submit `https://ebtnearby.com/sitemap.xml` to Google Search Console and Bing Webmaster Tools.
- [ ] Redirect EBTFinder, EBTAround and TakesEBT to ebtnearby.com (Cloudflare redirect rule, 301, keep path).
- [ ] Watch Search Console for two weeks.

## Check after the first live run
- [ ] The state release `state-*` was created and the second run diffs against it.
- [ ] IndexNow answered 200/202; the key file `<key>.txt` is served.
- [ ] Get app: install prompt on Android Chrome; Add to Home Screen steps on iPhone; offline page opens.
- [ ] Report a problem events arrive in GA4 (`report_store`), with no personal data.
- [ ] Embed box works inside another site's iframe (`/embed/?zip=30303`).

## Next (from the feature PDF, owner-approved scope)
- [x] **Food access line** per county (feature PDF 5.2), done 2026-12-22: repo `ebtnearby/ebtnearby-data`
      publishes `food-access.json` (ERS Food Access Research Atlas, LRAM 2019 + SRAM 2025, rolled up to counties);
      county pages show the 2019 supermarket figure. See CLAUDE.md "Context data repository".
  - [ ] Consider moving the Census SNAP-household pull there too, so all yearly context data lives in one place.
  - [ ] Consider the 2025 SNAP-store figure (`sram`) for Connecticut planning regions, which have no 2019 figure.
- [ ] QR code on printed lists (needs a small QR encoder; the page address prints as text today).
- [ ] Store mix bar chart on county pages (counts only; never call it a score).
- [ ] Gentle QuizBuffet link on help pages only (card safety, partners, about); never on store lists.
- [ ] Watch the chain table: add chains that reach 50+ locations (count unmatched name stems).
- [x] Sticky search bar for computers and tablets (owner 2026-12-22), done 2026-12-22: bottom bar with the same
      search form, near me, a store-type picker on list pages and a "/" shortcut. See CLAUDE.md Client.
  - [ ] At merge with the consent banner: it must set `body.consent-open` while open; wire `search_bar_open` /
        `search_bar_use` to `track()` (see CLAUDE.md Client).

## Owner decisions
- None open.

## Out of scope (owner, 2026-12-22): do not build
- "Can I buy ___ with EBT?" pages. Spanish version.
- Anything that changes often: EBT deposit schedules, online SNAP retailers, SUN Bucks / Summer EBT.
- Store hours or phone numbers, balance checkers or card/PIN fields, logins, AI answers, payday/gambling ads.

## Done (2026-12-22)
- Redesign from the owner mockups (County page desktop + phone): green hero with gold count, search card, store
  cards with avatar + bookmark, sidebar, FAQ accordion, dark footer, iOS tab bar on phones, menu sheet with Get app.
- Home page from the owner mockup "v2 Home": hero search, stat cards, kind picker + state tile map, chains, FAQ.
- Weekly Node pipeline: pull (1 s pause, backoff), skip when the feed is unchanged, 5% guard, diff, honest
  lastmod, IndexNow, state as a GitHub Release.
- All 53 places (50 states, DC, Guam, Virgin Islands): 246,590 stores, 14,231 pages, 17,534 files.
- County, city, ZIP-area, store type, incentive, new/stopped (+ RSS) pages; light pages (300-store cap).
- Cleaning: name junk, place names, city spelling merge, Virginia/Alaska/territory labels, home farms hidden.
- Chain pages (106) and chains index; card safety page; partners page; embed box; SNAP household line (needs key).
- iOS-style bottom bar with search sheet, near me, closest-by-type banner, Get app (PWA, offline).
- Store pop-up with directions, Save to My stores, Report a problem; filters remembered; groceries first;
  share and print; textured page body; dark mode.
- Checks: safety rules on every page, 18 tests, JavaScript-off list check, 10-store spot check vs the feed.
