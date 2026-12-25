// EBTNearby analytics: a light first-party GA4 sender, the cookie banner and the site-wide events.
// No Google script is downloaded (gtag.js is about 186 KB gz, too much on a weak phone signal). This file posts
// the same GA4 hits gtag.js would to GA4's collect endpoint. Loaded with `defer` before site.js, only when GA4 is
// on; the measurement id and the page context come from its own script tag (data-tid, data-page).
// Rules (CLAUDE.md "Analytics and consent"):
// - Consent (owner 2026-12-22): the banner shows on every first visit everywhere, until a choice is saved
//   (localStorage `ebtn-consent`; a saved choice wins). A visitor whose time zone is in the EEA, UK or Switzerland
//   gets nothing sent and no cookie set before Accept (events wait in memory; Accept sends them, Decline drops
//   them). Everyone else is counted from the start unless they tap Decline (on the banner or later under "Cookie
//   settings" in the footer). Decline stops sending and deletes the GA cookies. Bots and test browsers are never
//   counted and never see the banner.
// - Never sent: the visitor's location, anything that could be a card number, PIN, balance or case number
//   (every string goes through mask()), the page address's query string (only utm_* and source are kept).
// - No ads features, no Google signals: nothing here calls an ads endpoint or sets an ads cookie.
// Other scripts call window.ebtnTrack(name, params). Every event is listed in CLAUDE.md "Analytics events".
(() => {
  'use strict';
  const me = document.currentScript;
  const TID = me && me.dataset.tid;
  if (!TID || window.ebtnTrack) return;
  // Owner switch (CLAUDE.md "Owner switch"): also checked here, so a page cached before the loader existed stops too.
  try {
    const own = new URLSearchParams(location.search).get('owner-gradi-7429');
    if (own !== null) { if (own === 'off') localStorage.removeItem('ebtn-owner'); else localStorage.setItem('ebtn-owner', '1'); }
    if (localStorage.getItem('ebtn-owner')) return;
    // Only the live site counts: localhost previews and copies send nothing (tests set ebtn-ga-local to opt in).
    if (!/(^|\.)ebtnearby\.com$/.test(location.hostname) && !localStorage.getItem('ebtn-ga-local')) return;
  } catch { /* storage blocked: count as usual */ }
  let PAGE = {};
  try { PAGE = JSON.parse(me.dataset.page || '{}'); } catch { /* no context */ }
  const END = 'https://www.google-analytics.com/g/collect';
  const KEY = 'ebtn-consent';
  const SES = 'ga_' + TID.slice(2);
  const ASKED = /^(Europe\/|Arctic\/|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe)|Asia\/(Nicosia|Famagusta)|Indian\/(Reunion|Mayotte)|America\/(Guadeloupe|Martinique|Cayenne|Marigot))/;
  const P = Math.floor(Math.random() * 2147483647); // page load id
  const DOMAIN = /(^|\.)ebtnearby\.com$/.test(location.hostname) ? ';domain=ebtnearby.com' : '';
  const ua = navigator.userAgent || '';
  const BOT = navigator.webdriver === true || /HeadlessChrome|Lighthouse|PageSpeed|GTmetrix|InspectionTool|Prerender|[a-z]bot\/|bingbot|googlebot|crawl|spider|slurp|facebookexternalhit/i.test(ua);
  const RAW = new Set(['record_id']); // public USDA record numbers: never masked
  let n = 0, mem = '', et = 0, since = document.visibilityState === 'visible' ? Date.now() : 0, seen = 0, queue = [];

  /** True when the time zone is in the EEA, UK or Switzerland region (asked before counting). Unknown: asked. */
  function needsConsent(tz) {
    try { return ASKED.test((tz === undefined ? Intl.DateTimeFormat().resolvedOptions().timeZone : tz) || 'Europe/'); } catch { return true; }
  }

  /**
   * Masks what could be personal: emails, then numbers. A number is a run of digits where spaces, dots, dashes,
   * brackets or a plus between them do not break the run ("4111 1111 1111 1111" is one run of 16). Runs of 6 or
   * more digits become [number] everywhere (card, phone, case numbers). In `search_term` every run that is not
   * exactly 5 digits (a ZIP code) becomes [number] too, so a 4-digit PIN typed into the search is never sent.
   */
  function mask(v, key) {
    let s = String(v ?? '').replace(/\s+/g, ' ').trim();
    s = s.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]');
    const min = key === 'search_term' ? 1 : 6;
    s = s.replace(/[+(]?\d(?:[\s().+-]{0,3}\d)*\)?/g, (m) => {
      const k = (m.match(/\d/g) || []).length;
      return k >= 6 || (k >= min && k !== 5) ? '[number]' : m;
    });
    return s.slice(0, 100);
  }

  /** What kind of search: a 5-digit ZIP, part of one (or a PIN-like number), a long number, a place name. */
  function queryInfo(raw) {
    const s = String(raw ?? '').trim();
    const kind = !s ? 'empty' : /^\d{5}$/.test(s) ? 'zip' : /^[\d\s().+-]+$/.test(s) ? 'number' : /\d/.test(s) ? 'place_number' : 'place';
    return { query_kind: kind, query_length: s.length };
  }

  /** The URL parameters of one event: numbers as epn.<k>, the rest masked as ep.<k>, empty ones left out. */
  function params(en, p) {
    const out = {};
    const all = { page_type: PAGE.page_type, ...(p || {}) };
    if (all.search_term != null && all.query_kind == null) Object.assign(all, queryInfo(all.search_term));
    for (const [k, v] of Object.entries(all)) {
      if (v == null || v === '' || /^(lat|lon|lng|latitude|longitude|coords?|location|accuracy)$/i.test(k)) continue;
      if (typeof v === 'number' && isFinite(v)) out['epn.' + k] = String(v);
      else if (typeof v === 'boolean') out['ep.' + k] = v ? 'yes' : 'no';
      else out['ep.' + k] = RAW.has(k) ? String(v).slice(0, 100) : mask(v, k);
    }
    return out;
  }

  // Page address without its query string, except campaign tags; the referrer without its query.
  const clean = (u) => {
    try {
      const x = new URL(u);
      const keep = [...x.searchParams].filter(([k]) => /^(utm_[a-z]+|source)$/.test(k));
      return x.origin + mask(x.pathname) + (keep.length ? '?' + new URLSearchParams(keep) : '');
    } catch { return ''; }
  };

  const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  let consent = saved();
  if (consent !== 'granted' && consent !== 'denied') consent = needsConsent() ? 'ask' : 'granted';
  if (BOT) consent = 'bot';

  const getC = (k) => (document.cookie.match(new RegExp('(?:^|; )_' + k + '=([^;]*)')) || [])[1];
  const setC = (k, v) => { document.cookie = `_${k}=${v};path=/;max-age=63072000;samesite=lax${DOMAIN}`; };
  const engaged = () => et + (since ? Date.now() - since : 0);

  function hit(en, p) {
    const now = Date.now();
    let cid = (getC('ga') || '').match(/^GA1\.\d\.(\d+\.\d+)$/)?.[1] || mem, fv = 0;
    if (!cid) { cid = `${Math.floor(Math.random() * 2147483647)}.${Math.floor(now / 1000)}`; fv = 1; }
    mem = cid;
    const s = (getC(SES) || '').match(/^GS1\.1\.(\d+)\.(\d+)\.(\d)\.(\d+)/);
    let sid = +s?.[1], sct = +s?.[2] || 0, seg = +s?.[3] || 0, ss = 0;
    if (!s || now - s[4] * 1000 > 18e5) { sid = Math.floor(now / 1000); sct++; seg = 0; ss = 1; }
    if (en === 'page_view' && !ss) seg = 1;
    const ms = engaged(); if (ms >= 1e4) seg = 1;
    setC('ga', 'GA1.1.' + cid);
    setC(SES, `GS1.1.${sid}.${sct}.${seg}.${Math.floor(now / 1000)}.0.0.0`);
    const q = new URLSearchParams({ v: 2, tid: TID, _p: P, gcs: 'G101', npa: 1, cid, ul: (navigator.language || '').toLowerCase(), sr: `${screen.width}x${screen.height}`, _s: ++n, sid, sct, seg, dl: clean(location.href), dt: document.title, en });
    const dr = document.referrer && clean(document.referrer);
    if (dr) q.set('dr', dr);
    if (fv) q.set('_fv', 1);
    if (ss) q.set('_ss', 1);
    if (ms - seen > 0 && n > 1) q.set('_et', ms - seen);
    seen = ms;
    for (const [k, v] of Object.entries(params(en, p))) q.set(k, v);
    const url = END + '?' + q;
    try { if (navigator.sendBeacon && navigator.sendBeacon(url)) return; } catch { /* fall back below */ }
    fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true }).catch(() => {});
  }

  /** Sends one event, or keeps it until the visitor answers the banner. Never throws. */
  function track(en, p) {
    try {
      if (consent === 'granted') hit(en, p);
      else if (consent === 'ask' && queue.length < 50) queue.push([en, p]);
    } catch { /* analytics never breaks the page */ }
  }

  /** The visitor's answer: 'granted' sends what the page kept, 'denied' drops it and deletes the cookies. */
  function setConsent(choice, via) {
    if (BOT) return;
    consent = choice === 'granted' ? 'granted' : 'denied';
    try { localStorage.setItem(KEY, consent); } catch { /* storage blocked: this page only */ }
    const q = queue; queue = [];
    if (consent === 'granted') { q.forEach(([en, p]) => track(en, p)); track('consent_choice', { choice: 'granted', via }); }
    else for (const k of ['ga', SES]) for (const d of [DOMAIN, '']) document.cookie = `_${k}=;path=/;max-age=0${d}`;
  }

  // ---- banner (phone first; sits above the tab bar, never over it)
  function banner(via) {
    if (BOT) return;
    const old = document.getElementById('consent');
    if (old) { old.querySelector('button').focus(); return; }
    const box = document.createElement('section');
    box.id = 'consent'; box.className = 'consent'; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Cookie choice');
    // Says plainly which cookies: GA4's two first-party cookies; everything else stays on the device.
    const first = consent === 'ask' ? 'Nothing is counted until you tap Accept.' : 'Tap Decline to stop it.';
    box.innerHTML = `<p>We use Google Analytics to count visits. It saves two small cookies for up to 2 years, with no name or card details. ${first} `
      + 'Saved stores, filters and offline pages stay on this device and are never sent. <a href="/about/#privacy">How we use data</a></p>'
      + '<div class="consent-btns"><button type="button" data-choice="denied">Decline</button><button type="button" class="on" data-choice="granted">Accept</button></div>';
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-choice]');
      if (!b) return;
      setConsent(b.dataset.choice, via);
      box.remove();
      document.body.classList.remove('consent-open');
    });
    document.body.append(box);
    document.body.classList.add('consent-open');
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('[data-cookie-settings]')) return;
    e.preventDefault();
    banner('settings');
  });

  // ---- site-wide events
  const clip = (v, k = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, k);
  const dark = matchMedia('(prefers-color-scheme: dark)');
  // Directions links of the other map apps (site.js "map app" block): like Google Maps links, their address is never sent.
  const MAPS = /^(maps\.apple\.com\/|(www\.)?waze\.com\/ul|www\.openstreetmap\.org\/directions)/;
  const AREAS = [['#consent', 'consent'], ['#map-app', 'map_app'], ['#store-pop', 'popup'], ['#sheet', 'sheet'], ['.tabbar', 'tabbar'], ['#near-top', 'near_top'],
    ['.scroll-btns', 'scroll_buttons'], ['#promo', 'side_tab'], ['#loc-chip', 'loc_chip'], ['#sbar', 'sticky_search'], ['.site-head', 'header'], ['.site-foot', 'footer'], ['.crumbs', 'breadcrumbs'], ['#search', 'search'],
    ['.hero', 'hero'], ['.faq', 'faq'], ['.sidebar', 'sidebar'], ['.filters', 'filters'], ['.smap', 'map'], ['.stores', 'list'], ['.tools', 'tools'], ['main', 'main'], ['.after', 'after']];
  const SHEETS = { Search: 'search', 'Near you': 'near_me', Menu: 'menu', 'Get the app': 'app' };
  const sheetName = () => { const t = document.getElementById('sheet-title')?.textContent || ''; return SHEETS[t] || (/^ZIP /.test(t) ? 'zip' : 'other'); };
  /** Where on the page an element is: header, hero, list, sidebar, footer, tabbar, sheet, popup... */
  const areaOf = (el) => (AREAS.find(([s]) => el.closest(s)) || [, 'other'])[1];
  /** Near-me results (sheet, banner, the map's "Stores near me" list, any list sorted by distance: [data-near-list])
   *  reveal roughly where the visitor is: their store details are never sent. */
  const nearArea = (el) => !!el.closest('#near-top, .smap-here[data-near], [data-near-list]') || (!!el.closest('#sheet') && sheetName() === 'near_me');
  window.ebtnArea = areaOf;
  window.ebtnNear = nearArea;

  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('a, button, summary, [role="option"]');
    if (!el || el.closest('#consent, [data-private]')) return; // [data-private]: the deposit-day picker, whose buttons are a digit or letter of an SSN or case number
    const area = areaOf(el), near = nearArea(el);
    const p = { click_kind: el.tagName === 'A' ? 'link' : el.tagName.toLowerCase(), click_area: area, click_id: el.id || undefined };
    if (area === 'sheet') p.sheet = sheetName();
    if (el.tagName === 'A' && el.href) {
      let u = null; try { u = new URL(el.href, location.href); } catch { /* bad href */ }
      if (u) {
        p.link_type = /^(tel|mailto|sms):$/.test(u.protocol) ? u.protocol.slice(0, -1)
          : (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith('/maps')) || MAPS.test(u.hostname + u.pathname) ? 'directions'
            : u.origin === location.origin ? (u.pathname === location.pathname && u.hash ? 'hash' : 'internal') : 'outbound';
        // Maps links carry a store address or a farm's map point: never sent. Outbound: host and path only.
        if (p.link_type === 'internal' || p.link_type === 'hash') p.click_url = u.pathname + u.hash;
        else if (p.link_type === 'outbound') p.click_url = u.hostname + u.pathname;
      }
    }
    const store = el.closest('[data-id], [data-saved], .chip');
    // data-ga-text: a fixed label for controls whose own label holds something personal (the location chip's place).
    p.click_text = near && store ? 'store' : clip(p.link_type === 'directions' ? 'Directions' : el.dataset.gaText || el.getAttribute('aria-label') || el.textContent);
    const li = el.closest('li');
    if (li && li.parentElement && /^(UL|OL)$/.test(li.parentElement.tagName)) p.position = [...li.parentElement.children].indexOf(li) + 1;
    else if (area === 'tabbar') p.position = [...el.parentElement.children].indexOf(el) + 1;
    track('ui_click', p);
  }, true);

  // FAQ and other open/close sections, opened by the visitor (the first FAQ item starts open and fires a toggle
  // on load: only a toggle right after a click on its summary counts). toggle does not bubble: capture.
  let tapped = null;
  document.addEventListener('click', (e) => { const sm = e.target.closest && e.target.closest('summary'); tapped = sm ? sm.parentElement : null; }, true);
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.tagName !== 'DETAILS' || !d.open || d !== tapped) return;
    tapped = null;
    const q = clip(d.querySelector('summary')?.textContent, 100);
    if (d.closest('.faq')) track('faq_open', { question: q, position: [...d.parentElement.children].indexOf(d) + 1 });
    else track('section_open', { section: q, click_area: areaOf(d) });
  }, true);

  addEventListener('beforeprint', () => track('print', { list_count: document.querySelectorAll('li[data-id]').length }));
  dark.addEventListener?.('change', () => track('theme_change', { theme: dark.matches ? 'dark' : 'light' }));

  // Script errors, at most 5 a page, with the file and line.
  let errs = 0;
  const err = (message, source) => { if (errs++ < 5) track('js_error', { error_message: clip(message, 150), error_source: clip(source, 120) }); };
  addEventListener('error', (e) => { if (e.message) err(e.message, e.filename && `${e.filename.replace(location.origin, '')}:${e.lineno}`); });
  addEventListener('unhandledrejection', (e) => err(`promise: ${e.reason && e.reason.message || e.reason}`, e.reason && e.reason.stack && e.reason.stack.split('\n')[1]));

  // "Call the store to confirm" seen on screen (once a page).
  const note = document.querySelector('main .confirm');
  if (note && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); track('confirm_note_view', {}); } });
    io.observe(note);
  }

  // Scroll depth 25/50/75/90 on pages at least 1.25 screens tall.
  let depth = 0;
  const onScroll = () => {
    const d = document.documentElement, at = (scrollY + innerHeight) / d.scrollHeight;
    if (d.scrollHeight <= innerHeight * 1.25) return;
    for (const p of [25, 50, 75, 90]) if (depth < p && at >= p / 100) { depth = p; track('scroll', { percent_scrolled: p }); }
    if (depth >= 90) removeEventListener('scroll', onScroll);
  };
  addEventListener('scroll', onScroll, { passive: true });

  // Engaged time: counted while visible; sent as user_engagement when the page is hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { since = Date.now(); return; }
    if (since) { et += Date.now() - since; since = 0; }
    if (n && consent === 'granted' && et - seen > 0) track('user_engagement');
  });

  // Pages opened with no signal (served by the service worker): counted, sent once back online.
  const OFF = 'ebtn-offline';
  const offline = () => { try { return +localStorage.getItem(OFF) || 0; } catch { return 0; } };
  const flushOffline = () => {
    const k = offline();
    if (!k || !navigator.onLine || consent !== 'granted') return;
    try { localStorage.removeItem(OFF); } catch { /* ignore */ }
    track('offline_view', { pages: k });
  };
  if (navigator.onLine === false) { try { localStorage.setItem(OFF, String(offline() + 1)); } catch { /* ignore */ } }
  addEventListener('online', flushOffline);

  // ---- the page view
  const ctx = { ...PAGE, theme: dark.matches ? 'dark' : 'light',
    installed: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    connection: navigator.connection && navigator.connection.effectiveType, list_count: document.querySelectorAll('li[data-id]').length };
  if (PAGE.page_type === '404') ctx.missing_path = location.pathname;
  track.mask = mask; track.needsConsent = needsConsent; track.queryInfo = queryInfo; track.params = params;
  track.consent = () => consent; track.setConsent = setConsent;
  window.ebtnTrack = track;
  if (typeof window.track !== 'function') window.track = track; // the name other modules call
  if (navigator.onLine !== false) track('page_view', ctx);
  flushOffline();
  for (const [en, p] of window.ebtnQ || []) track(en, p);
  window.ebtnQ = { push: ([en, p]) => track(en, p) };
  // First visit (no saved choice): the banner, everywhere (owner 2026-12-22). In the EEA, UK and CH it also gates sending.
  if (consent === 'ask' || (consent === 'granted' && saved() !== 'granted')) banner('banner');
})();
