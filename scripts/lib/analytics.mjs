// Build side of analytics (CLAUDE.md "Analytics and consent"). The page carries one script tag for the light
// GA4 sender assets/js/ga.js (no Google script), with the measurement id and the page context it sends with
// page_view: page_type, page_state (code), page_county, page_city, page_zip, page_kind (store type or chain).
// The page type comes from the pages.mjs function that made the page (withKinds), so county and city pages
// are told apart without guessing from the path.
import { STATES } from './config.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BY_SLUG = new Map(STATES.map((s) => [s.slug, s.code]));
const KINDS = {
  homePage: 'home', aboutPage: 'about', notFoundPage: '404', incentivesNational: 'incentives', chainsIndex: 'chains',
  myStoresPage: 'my_stores', cardSafetyPage: 'card_safety', partnersPage: 'partners', foodDesertsPage: 'food_deserts', chainPage: 'chain', statePage: 'state',
  countyPage: 'county', cityPage: 'city', zipPage: 'zip', typePage: 'type', incentivePage: 'incentives',
  depositPage: 'deposit_dates', depositIndex: 'deposit_index', shopPage: 'shop_online', shopIndex: 'shop_online_index', helplinePage: 'ebt_help', helplineIndex: 'ebt_help_index',
};
const snake = (name) => name.replace(/(Page|National|Index)$/, '').replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Wraps every page function of pages.mjs so the page it returns carries `kind` (its page_type). */
export function withKinds(mod) {
  const out = {};
  for (const [name, fn] of Object.entries(mod)) {
    if (typeof fn !== 'function') { out[name] = fn; continue; }
    out[name] = (...args) => {
      const p = fn(...args);
      if (!p || typeof p !== 'object' || typeof p.path !== 'string' || p.kind) return p;
      const kind = /^changes/.test(name) ? (args[0] === 'added' ? 'new' : 'stopped') : KINDS[name] || snake(name);
      return { ...p, kind };
    };
  }
  return out;
}

/** The page context sent with page_view. */
export function pageContext(path, kind = '') {
  const seg = path.split('/').filter(Boolean);
  const ctx = { page_type: kind || (path === '/' ? 'home' : 'other') };
  const st = BY_SLUG.get(seg[0]);
  if (st) ctx.page_state = st;
  if (kind === 'shop_online' && BY_SLUG.get(seg[1])) ctx.page_state = BY_SLUG.get(seg[1]);
  if (kind === 'county') ctx.page_county = seg[1];
  if (kind === 'city' || kind === 'zip') ctx.page_city = seg[1];
  if (kind === 'zip') ctx.page_zip = seg[2];
  if (kind === 'type' || kind === 'chain_state') ctx.page_kind = seg[1];
  if (kind === 'chain') ctx.page_kind = (path.match(/^\/does-(.+)-take-ebt\/$/) || [])[1];
  return ctx;
}

/** The owner switch (CLAUDE.md "Owner switch"): `?owner-gradi-7429` saves this flag, `?owner-gradi-7429=off` removes it. */
export const OWNER_PARAM = 'owner-gradi-7429';
export const OWNER_KEY = 'ebtn-owner';

/**
 * The head tag: a tiny inline loader that adds ga.js (with the id and the page context) unless this browser
 * carries the owner flag, which it checks first, so on the owner's devices ga.js is never even downloaded.
 * Events sent before ga.js arrives wait in window.ebtnQ (ga.js flushes it). Empty when GA4 is off.
 */
export function gaHead({ ga4, assetV, path, kind }) {
  if (!ga4) return '';
  const js = (v) => JSON.stringify(String(v)).replace(/</g, '\\u003c');
  return `<script>(function(){var k=${js(OWNER_KEY)};try{var m=new URLSearchParams(location.search).get(${js(OWNER_PARAM)});if(m!==null){if(m==='off')localStorage.removeItem(k);else localStorage.setItem(k,'1')}if(localStorage.getItem(k))return;if(!/(^|\\.)ebtnearby\\.com$/.test(location.hostname)&&!localStorage.getItem('ebtn-ga-local'))return}catch(e){}window.ebtnQ=window.ebtnQ||[];if(typeof window.track!=='function')window.track=function(n,p){window.ebtnQ.push([n,p])};var s=document.createElement('script');s.src=${js(`/assets/js/ga.js?v=${assetV}`)};s.dataset.tid=${js(ga4)};s.dataset.page=${js(JSON.stringify(pageContext(path, kind)))};s.async=false;document.head.appendChild(s)})()</script>`;
}

/** Footer link to change the cookie choice later (ga.js opens the banner; without JS it goes to the privacy text). */
export const cookieLink = (ga4) => (ga4 ? '<li><a href="/about/#privacy" data-cookie-settings>Cookie settings</a></li>' : '');

/**
 * The embed box's own tiny sender: one embed_view per load and embed_click on its links, no cookie (it lives in
 * a partner's page), a client id in the frame's own storage, never in the EEA, UK or Switzerland (no banner
 * there) and never for bots. Same endpoint and masking rules as ga.js (only a 5-digit ZIP and counts are sent).
 */
export function embedSender(ga4) {
  if (!ga4) return 'const send = () => {};';
  return `const send = (en, p) => { try {
    if (localStorage.getItem('${OWNER_KEY}')) return;
    if (!/(^|\\.)ebtnearby\\.com$/.test(location.hostname) && !localStorage.getItem('ebtn-ga-local')) return;
    if (navigator.webdriver || /HeadlessChrome|Lighthouse|[a-z]bot\\/|crawl|spider/i.test(navigator.userAgent)) return;
    if (/^(Europe\\/|Arctic\\/|Atlantic\\/(Reykjavik|Canary|Madeira|Azores|Faroe)|Asia\\/(Nicosia|Famagusta)|Indian\\/(Reunion|Mayotte)|America\\/(Guadeloupe|Martinique|Cayenne|Marigot))/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/')) return;
    let cid = localStorage.getItem('ebtn-embed-cid');
    if (!cid) { cid = Math.floor(Math.random() * 2147483647) + '.' + Math.floor(Date.now() / 1000); localStorage.setItem('ebtn-embed-cid', cid); }
    const q = new URLSearchParams({ v: 2, tid: '${esc(ga4)}', gcs: 'G101', npa: 1, cid, sid: Math.floor(Date.now() / 1000), sct: 1, _s: 1, dl: location.origin + location.pathname, dt: document.title, en, 'ep.page_type': 'embed' });
    for (const [k, v] of Object.entries(p)) if (v != null && v !== '') q.set((typeof v === 'number' ? 'epn.' : 'ep.') + k, String(v).slice(0, 100));
    navigator.sendBeacon('https://www.google-analytics.com/g/collect?' + q);
  } catch {} };`;
}
