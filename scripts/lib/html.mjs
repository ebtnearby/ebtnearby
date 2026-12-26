// HTML building blocks shared by every page. Everything that comes from data goes through esc().
// The page frame follows the owner's mockups (County page desktop + phone, 2026-12-22): green hero with the
// count in gold, a search card over the hero's bottom edge, store cards with an initials avatar, a sidebar
// (nearby places, Get the app), an FAQ accordion, a dark footer and, on phones, an iOS tab bar.
import { ITEMLIST_MAX, SITE, STATE_BY_CODE, TYPE_BY_CODE } from './config.mjs';
import { countyLabel } from './model.mjs';
import { chainOf } from './chains.mjs';
import { cookieLink, gaHead } from './analytics.mjs';
import { promoTab } from './promo.mjs';
import { newBadge } from './recent.mjs';
import { listedText, OLD_TEXT } from './markets.mjs';
import { textSizeControl, textSizeHead } from './textsize.mjs';

// Draws the last "Closest to you" bar (site.js banner, kept in localStorage ebtn-near-top) before first paint when it
// belongs to the saved location (same point, under 30 days old), so the page does not jump down when site.js
// redraws it (owner 2026-12-25: "fix the layout shift"). site.js replaces it with the fresh one in place.
const NEAR_TOP_FILL = `<script>(function(t){try{var l=JSON.parse(localStorage.getItem('ebtn-loc')),c=JSON.parse(localStorage.getItem('ebtn-near-top'));if(l&&c&&c.h&&l.lat===c.lat&&l.lon===c.lon&&Math.abs(Date.now()-l.at)<2592e6){t.innerHTML=c.h;t.hidden=false}}catch(e){}})(document.getElementById('near-top'))</script>`;

export const PULLED = '{{PULLED}}'; // replaced with the pull date after the page hash is taken

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = (n) => Number(n).toLocaleString('en-US');
export const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
/** Lower-case the first letter of a type name ("Grocery stores" -> "grocery stores"), but keep a name that
 * carries its own capitals after the first word ("Restaurant Meals Program restaurants" stays as is). */
export const lower = (s) => (/^\S+ [A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
/** A store type as a counted noun: "1 grocery store", "3 Restaurant Meals Program restaurants". */
export const typeNoun = (t, n) => lower(n === 1 ? t.unit || t.one : t.many);
export const stateName = (code) => STATE_BY_CODE.get(code)?.name || code;

// ------------------------------------------------------------------ icons (inline, no downloads)
const I = {
  pin: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>',
  nav: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M21 3 3 10.5l7.5 3 3 7.5z"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM20 20l-4.8-4.8"/></svg>',
  bookmark: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/></svg>',
  map: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14"/></svg>',
  store: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M4 9h16l-1-5H5zM5 9v11h14V9M10 20v-6h4v6"/></svg>',
  menu: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16"/></svg>',
  leaf: '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M5 19C5 10 11 5 20 4c0 9-5 15-14 15zM5 19l7-7"/></svg>',
  download: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v11m0 0-4-4m4 4 4-4M5 17v3h14v-3"/></svg>',
};
export const icon = I;

// ------------------------------------------------------------------ stores
export function fullAddress(s) {
  if (s.p) return `${s.ci}, ${countyLabel(s.co, s.st)}, ${s.st}`;
  return [s.a, s.ci, `${s.st} ${s.z}`.trim()].filter(Boolean).join(', ');
}

export function directionsUrl(s) {
  if (s.p) return null;
  const dest = s.a ? `${s.n}, ${fullAddress(s)}` : `${s.lat},${s.lon}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}

/** Avatar letters: a chain's initials ("Dollar General" -> DG), otherwise the first letter of the name. */
export function initials(name) {
  const chain = chainOf(name);
  if (chain) return chain.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (String(name).match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase();
}

// ------------------------------------------------------------------ SNAP incentive badge
// GusNIP and Waiver programs give SNAP shoppers extra money for fruits and vegetables. The badge never names an
// amount or a program brand ("Double Up Food Bucks"...) the data does not give: only the program code and the
// grantee, as USDA lists them. site.js has the same wording (itemHTML, the pop-up).
export const INC_LABEL = 'Extra produce money';
const INC_PROG = { GusNIP: 'GusNIP', Waiver: 'a SNAP waiver program' };
export function incentiveNote(s) {
  const prog = INC_PROG[s.inc] || s.inc;
  const who = s.g ? `${prog}, run by ${s.g}` : prog;
  return `This store is in a SNAP incentive program (${who}). Ask at the register how it works here.`;
}
export const incentiveBadge = (s) =>
  `<span class="xp" title="${esc(incentiveNote(s))}">${I.leaf}${INC_LABEL}</span>`;

/** One store as a card. All text is plain HTML; the name opens the pop-up, the bookmark saves (site.js). */
/** Farmers market details on a card (USDA farmers market directory, matched by the ebtnearby-markets repo). */
export const marketBlock = (fm) => (!fm ? '' : '<span class="fmx">'
  + (fm.h ? `<span><b>Market days:</b> ${esc(fm.h)}</span>` : '')
  + (fm.f ? `<span><b>Sells:</b> ${esc(fm.f)}</span>` : '')
  + `<span class="fmd">${esc(listedText(fm))}${fm.o ? ` <strong>${esc(OLD_TEXT)}</strong>` : ''}</span></span>`);

export function storeItem(s, { seen = '', popup = true, gone = false, more = '' } = {}) {
  const type = TYPE_BY_CODE.get(s.t);
  const dir = directionsUrl(s);
  const name = popup ? `<button type="button" class="sn">${esc(s.n)}</button>` : `<span class="sn">${esc(s.n)}</span>`;
  return `<li${popup ? ` data-id="${s.id}"` : ''} data-t="${s.t}"${gone ? ' class="gone"' : ''}>`
    + `<span class="av av-${s.t}" aria-hidden="true">${esc(initials(s.n))}</span>`
    + `<div class="si">${name}<span class="ad">${esc(fullAddress(s))}${s.p ? ' <em>(small farm or home vendor: street address not shown)</em>' : ''}</span>`
    + (s.inc ? `<span class="tags"><span class="tt tt-${s.t}">${esc(type.one)}</span>${incentiveBadge(s)}</span>` : `<span class="tt tt-${s.t}">${esc(type.one)}</span>`)
    + `${newBadge(s)}${marketBlock(s.fm)}${seen ? `<span class="seen">${esc(seen)}</span>` : ''}${more}</div>`
    + '<div class="sa">'
    + (dir ? `<a class="dir" href="${esc(dir)}" target="_blank" rel="noopener nofollow">${I.nav}<span class="lg">Directions</span><span class="sm">Get directions</span></a>` : '')
    + (popup ? `<button type="button" class="bm" aria-pressed="false" aria-label="Save ${esc(s.n)} to My stores">${I.bookmark}</button>` : '')
    + '</div></li>';
}

// "Real groceries first": supermarkets and grocery stores lead every list, then by name.
const RANK = { SM: 0, GR: 1, SS: 2, FM: 3, SP: 4, RM: 5, CV: 6, OT: 7 };
export const groceriesFirst = (a, b) => (RANK[a.t] - RANK[b.t]) || a.n.localeCompare(b.n) || a.id - b.id;

export function storeList(stores, json, opts = {}) {
  stores = [...stores].sort(groceriesFirst);
  return `<ul class="stores"${json ? ` data-json="${esc(json)}"` : ''}>${stores.map((s) => storeItem(s, opts)).join('')}</ul>`;
}

/** A group label over a list: "BAYARD  2 stores". */
export const groupHead = (label, n, extra = '') =>
  `<h3 class="grp">${esc(label)} <small>${plural(n, 'store', 'stores')}</small>${extra}</h3>`;

// ------------------------------------------------------------------ counts
const SHORT = { SM: ['Supermarket', 'Supermarkets'], SS: ['Super store', 'Super stores'], GR: ['Grocery', 'Grocery'], FM: ['Farmers market', 'Farmers markets'], SP: ['Specialty', 'Specialty'], CV: ['Convenience', 'Convenience'], RM: ['Restaurant', 'Restaurants'], OT: ['Other', 'Other'] };
const ORDER = ['SM', 'GR', 'SS', 'FM', 'SP', 'RM', 'CV', 'OT'];

/** Hero tiles: up to 4 store types, groceries first. `links` maps a type code to its page. */
export function statTiles(counts, links = {}) {
  const tiles = ORDER.filter((c) => counts.get(c) > 0).slice(0, 4).map((c) => {
    const n = counts.get(c);
    const body = `<b>${num(n)}</b><span>${esc(SHORT[c][n === 1 ? 0 : 1])}</span>`;
    return links[c] ? `<a class="tile" href="${esc(links[c])}">${body}</a>` : `<div class="tile">${body}</div>`;
  });
  return tiles.length ? `<div class="tiles">${tiles.join('')}</div>` : '';
}

/** "Show  All 4  Supermarkets 1 ..." chips: counts by type in plain HTML; site.js makes them filter.
 *  `inc` = stores in a SNAP incentive program in this page's list: with 1 or more, an "Extra produce money N"
 *  toggle joins the row (it narrows whatever type is picked; "All" clears both). */
export function filters(counts, inc = 0) {
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const chips = ORDER.filter((c) => counts.get(c) > 0)
    .map((c) => `<button type="button" data-t="${c}">${esc(TYPE_BY_CODE.get(c).many)} <i>${num(counts.get(c))}</i></button>`);
  return `<div class="filters"><span>Show</span><button type="button" data-t="" aria-pressed="true">All <i>${num(total)}</i></button>${chips.join('')}${inc ? `<button type="button" class="f-inc" data-inc aria-pressed="false">${I.leaf}${INC_LABEL} <i>${num(inc)}</i></button>` : ''}</div>`;
}

/** "Show these stores on a map": hidden without JavaScript; site.js shows it and loads assets/js/map.js only on tap.
 *  `json` are the county files the map reads; `city` or `zip` narrow them to this page's stores. No map code or tile
 *  is in the page HTML. The plain list stays the way to see every store (the map is an extra). */
export function mapPanel(label, { json = [], city = '', zip = '' } = {}) {
  return `<div class="smap" data-map="${esc([...new Set(json)].join(' '))}" data-label="${esc(label)}"${city ? ` data-city="${esc(city)}"` : ''}${zip ? ` data-zip="${esc(zip)}"` : ''} hidden>`
    + `<button type="button" class="smap-open" aria-expanded="false">${I.map}<span>Show these stores on a map</span></button></div>`;
}

export const confirmNote =
  `<p class="confirm">${I.phone}<span><strong>Call the store to confirm</strong> it still takes EBT before you go. Stores can stop accepting SNAP at any time, and this list is updated when USDA updates its list.</span></p>`;

export const sourceLine =
  `<p class="source">Source: USDA Food and Nutrition Administration SNAP retailer location data (public ArcGIS feed), pulled ${PULLED}. Updated when USDA updates its list.</p>`;

/** Counts by type in the main column (home, chain pages): small cards, linked to type pages when given. */
export function typeCounts(counts, links = {}) {
  const items = ORDER.filter((c) => counts.get(c) > 0).map((c) => {
    const n = counts.get(c), t = TYPE_BY_CODE.get(c);
    const body = `<b>${num(n)}</b><span>${esc(n === 1 ? t.one : t.many)}</span>`;
    return `<li class="tc-${c}">${links[c] ? `<a href="${esc(links[c])}">${body}</a>` : body}</li>`;
  });
  return `<ul class="typecounts">${items.join('')}</ul>`;
}

// ------------------------------------------------------------------ place lists
/** "Scotts Bluff County" -> "Scotts Bluff" + a suffix that hides on phones. */
function placeName(p) {
  const label = p.label || p.name;
  const m = label.match(/^(.*?)( County| Parish| Borough| Census Area)$/);
  return m ? `${esc(m[1])}<span class="sfx">${esc(m[2])}</span>` : esc(label);
}

/** Sidebar list: rows, or a two-column grid of tiles (`grid`). */
export function sideList(title, places, { grid = false } = {}) {
  if (!places.length) return '';
  return `<section class="side"><h2>${esc(title)}</h2><ul class="${grid ? 'pgrid' : 'prows'}">${places
    .map((p) => `<li><a href="${esc(p.url)}"><span>${placeName(p)}</span><b>${num(p.count ?? p.stores.length)}</b></a></li>`)
    .join('')}</ul></section>`;
}

/** A list of places in the main column (counties of a state, ZIP codes of a city...). */
export function placeLinks(title, places) {
  if (!places.length) return '';
  return `<section><h2>${esc(title)}</h2><ul class="cols">${places
    .map((p) => `<li><a href="${esc(p.url)}"><span>${placeName(p)}</span><b>${num(p.count ?? p.stores.length)}</b></a></li>`)
    .join('')}</ul></section>`;
}

export const appCard = `<section class="appcard"><h2>Get the app</h2><p>Find EBT stores near you, save your favorites and get directions, even on a weak signal.</p><button type="button" class="btn-gold" data-get-app>${I.download}Get app</button></section>`;

export function faq(items) {
  return `<section class="faq"><h2>Questions</h2><div class="acc">${items
    .map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${a}</p></details>`)
    .join('')}</div></section>`;
}

// ------------------------------------------------------------------ hero
export function breadcrumbs(list) {
  return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${list
    .map(([name, url], i) => (i === list.length - 1 ? `<li aria-current="page">${esc(name)}</li>` : `<li><a href="${esc(url)}">${esc(name)}</a></li>`))
    .join('')}</ol></nav>`;
}

/** "<gold>4 stores</gold> take EBT in Morrill County, NE" (`hl` and `rest` are plain text). */
export const h1Count = (hl, rest) => `<span class="hl">${esc(hl)}</span> ${esc(rest)}`;

// ------------------------------------------------------------------ schema
export function breadcrumbSchema(list) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: list.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE.origin + url })),
  };
}

export function storeListSchema(name, stores) {
  return {
    '@context': 'https://schema.org', '@type': 'ItemList', name, numberOfItems: stores.length,
    itemListElement: [...stores].sort(groceriesFirst).slice(0, ITEMLIST_MAX).map((s, i) => ({
      '@type': 'ListItem', position: i + 1,
      item: {
        '@type': 'Store', name: s.n,
        address: {
          '@type': 'PostalAddress',
          ...(s.a ? { streetAddress: s.a } : {}),
          addressLocality: s.ci, addressRegion: s.st,
          ...(s.z ? { postalCode: s.z } : {}), addressCountry: 'US',
        },
      },
    })),
  };
}

export function placeListSchema(name, places) {
  return {
    '@context': 'https://schema.org', '@type': 'ItemList', name, numberOfItems: places.length,
    itemListElement: places.slice(0, ITEMLIST_MAX).map((p, i) => ({
      '@type': 'ListItem', position: i + 1, name: p.label || p.name, url: SITE.origin + p.url,
    })),
  };
}

/**
 * Pages that do not build their own hero: the leading breadcrumbs, H1 and lead paragraph of `main` move into
 * the hero, a leading count in the H1 ("1,204 supermarkets") turns gold, and the FAQ moves below the columns.
 */
export function liftHero(main, after = '') {
  const hero = {};
  main = main.replace(/^\s*(<nav class="crumbs"[\s\S]*?<\/nav>)/, (_, nav) => { hero.crumbs = nav; return ''; });
  main = main.replace(/^\s*<h1>([\s\S]*?)<\/h1>/, (_, h) => {
    hero.h1 = h.replace(/^([\d,]+ [a-z]+(?: [a-z]+ (?=take|takes|offer|offers|stopped|joined))?)/i, (m) => `<span class="hl">${m.trim()}</span>`);
    return '';
  });
  main = main.replace(/^\s*<p class="lead">([\s\S]*?)<\/p>/, (_, p) => { hero.sub = p; return ''; });
  main = main.replace(/<section class="faq">[\s\S]*?<\/section>/, (f) => { after = f + after; return ''; });
  if (hero.crumbs) hero.crumbsHtml = hero.crumbs;
  return { hero, main, after };
}

/** The one search form (safety.mjs: no action, no method, one input #q without a name). In the home hero it is
 * a pill with a gold "Near me" button and a privacy line; elsewhere a card over the hero's bottom edge. */
function searchForm(home) {
  if (home) return `<form id="search" class="searchhero" role="search" autocomplete="off">
    <label class="field">${I.search}<input id="q" type="search" enterkeyhint="search" placeholder="ZIP code or city" aria-label="Search stores by ZIP code or city" maxlength="60" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false"></label>
    <button type="button" id="near-go" class="btn-gold btn-near">${I.nav}<span class="lg">Near me</span><span class="sm">Use my location</span></button>
  </form>
  <p class="privacy"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/></svg>Your location stays on your phone. We never ask for your card number or PIN.</p>`;
  return `<form id="search" class="searchcard" role="search" autocomplete="off">
    <label class="field">${I.search}<input id="q" type="search" enterkeyhint="search" placeholder="ZIP code or city" aria-label="Search stores by ZIP code or city" maxlength="60" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false"></label>
    <button type="button" id="near-go" class="btn-loc" aria-label="Use my location">${I.nav}<span>Use my location</span></button>
    <button type="submit" class="btn-gold btn-search">Search</button>
  </form>`;
}

// ------------------------------------------------------------------ the page
/**
 * The full page. A page gives `hero` { crumbs, h1 (HTML), sub, subShort, tiles (HTML), cls (extra class: a
 * page with its own hero look, e.g. `cs` for chain-in-state pages), extra (HTML under the sub line) }, `main`, optional
 * `aside` (sidebar) and `after` (full width, e.g. the FAQ). Any of them may contain PULLED: build.mjs hashes
 * the page first (honest lastmod), then fills in the date.
 */
export function layout({ title, description, path, hero, main, aside = '', after = '', schema = [], noindex = false,
  assetV = '', beacon = '', ga4 = '', tools = false, feed = '', kind = '', appVersion = '', share = null, files = '/', js = '', head = '' }) {
  if (!hero) ({ hero, main, after } = liftHero(main, after));
  const canonical = SITE.origin + path;
  const ld = schema.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('');
  const analytics = beacon
    ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${esc(JSON.stringify({ token: beacon }))}'></script>`
    : '';
  const gtag = gaHead({ ga4, assetV, path, kind }); // light GA4 sender, no Google script (analytics.mjs)
  const tab = (href, ic, label, on) => `<a href="${href}"${on ? ' aria-current="page"' : ''}>${ic}<span>${label}</span></a>`;
  const sub = hero.sub ? `<p class="sub">${hero.subShort ? `<span class="lg">${hero.sub}</span><span class="sm">${hero.subShort}</span>` : hero.sub}</p>` : '';
  // data-files: where this page's data set lives (lib/files.mjs); every fetch of /data/ or /nf/ goes through it.
  return `<!DOCTYPE html>
<html lang="en" data-files="${esc(files)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${textSizeHead}${head}
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="format-detection" content="telephone=no">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex,follow">' : `<link rel="canonical" href="${esc(canonical)}">`}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:site_name" content="EBTNearby">
${share ? `<meta property="og:image" content="${esc(share.url)}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(share.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image:alt" content="${esc(share.alt)}">` : ''}
<meta name="theme-color" content="#1d4b3c">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/assets/icons/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="/assets/icons/favicon-96.png" sizes="96x96" type="image/png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="EBTNearby">
<link rel="stylesheet" href="/assets/css/site.css?v=${assetV}">
${feed ? `<link rel="alternate" type="application/rss+xml" title="${esc(title)}" href="${esc(feed)}">` : ''}
${gtag}
${ld}
</head>
<body>
<a class="skip" href="#main">Skip to the list</a>
<header class="site-head">
  <div class="wrap bar1">
    ${appVersion ? `<span class="ver" aria-hidden="true">v${appVersion}</span>` : ''}
    <a class="logo" href="/" aria-label="EBTNearby home"><span class="mark"><img src="/assets/icons/favicon-96.png" width="26" height="26" alt=""></span>EBT<span>Nearby</span></a>
    <nav aria-label="Main"><a href="/#states">States</a><a href="/chains/">Chains</a><a href="/my-stores/">My stores</a><a href="/about/">About</a></nav>
    ${textSizeControl()}
    <button type="button" class="menu-btn" aria-label="Menu" hidden>${I.menu}</button>
  </div>
  <p class="disclaimer"><span class="wrap">${esc(SITE.disclaimer)} Independent guide · we never ask for your card number or PIN.</span></p>
</header>
<aside id="near-top" class="near-top" aria-label="Closest stores by type" hidden></aside>${NEAR_TOP_FILL}
<section class="hero${hero.home ? ' home' : ''}${hero.cls ? ` ${hero.cls}` : ''}">
  <div class="wrap hero-in">
    <div class="hero-text">
      ${hero.crumbsHtml || (hero.crumbs ? breadcrumbs(hero.crumbs) : '')}
      <h1>${hero.h1 || esc(title)}</h1>
      ${sub}
      ${hero.extra || ''}
      ${hero.home ? searchForm(true) : ''}
    </div>
    ${hero.tiles || ''}
  </div>
</section>
${hero.home ? '' : `<div class="wrap">${searchForm(false)}</div>`}
<div class="wrap page${aside ? ' has-aside' : ''}">
  <main id="main">
${tools ? '<div class="tools" hidden><button type="button" class="tool-share">Share</button><button type="button" class="tool-print">Print</button></div><script>document.currentScript.previousElementSibling.hidden=false</script>' : ''}
${main}
<p class="print-only">From ebtnearby.com${esc(path)}. Data pulled ${PULLED}. Call the store to confirm before you go. ${esc(SITE.disclaimer)}</p>
  </main>
  ${aside ? `<aside class="sidebar">${aside}</aside>` : ''}
</div>
${after ? `<div class="wrap after">${after}</div>` : ''}
<footer class="site-foot">
  <div class="wrap foot-in">
    <div>
      <a class="logo" href="/"><span class="mark"><img src="/assets/icons/favicon-96.png" width="26" height="26" alt="" loading="lazy"></span>EBT<span>Nearby</span></a>
      <p><strong>${esc(SITE.disclaimer)}</strong> EBTNearby is an independent site. It is not a government website.</p>
      <p>We never ask for your EBT card number, PIN or balance. To check your balance, call the number on the back of your card or use your state's official EBT site.</p>
      <p class="made">Built with <svg class="heart" viewBox="0 0 24 24" width="16" height="16" role="img" aria-label="love"><path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.4C.9 8 3.1 4.5 6.6 4.5c2.1 0 3.6 1.2 4.4 2.5.8-1.3 2.3-2.5 4.4-2.5 3.5 0 5.7 3.5 4.2 7.1C19.5 16.4 12 21 12 21z"/></svg> by <a href="https://artivicolab.com/?utm_source=ebtnearby&amp;utm_medium=referral&amp;utm_campaign=footer" target="_blank" rel="noopener">ArtivicoLab</a></p>
    </div>
    <ul class="foot-links">
      <li><a href="/">Home</a></li><li><a href="/chains/">Chains that take EBT</a></li>
      <li><a href="/snap-incentives/">SNAP incentives</a></li><li><a href="/new-snap-retailers/">New stores</a></li>
      <li><a href="/stopped-accepting-snap/">Stopped taking SNAP</a></li><li><a href="/my-stores/">My stores</a></li>
      <li><a href="/ebt-deposit-dates/">EBT deposit dates</a></li><li><a href="/shop-online/">Shop online with EBT</a></li><li><a href="/ebt-customer-service/">EBT customer service</a></li><li><a href="/ebt-card-safety/">Card safety</a></li><li><a href="/partners/">For food banks</a></li><li><a href="/food-deserts/">Food deserts</a></li>
      <li><a href="/about/">About and privacy</a></li><li><a href="mailto:hello@ebtnearby.com?subject=EBTNearby">Email us</a></li><li><a href="mailto:hello@ebtnearby.com" translate="no">hello@ebtnearby.com</a></li>${cookieLink(ga4)}
    </ul>
  </div>
</footer>
<nav class="tabbar" aria-label="App">
  <a href="#q" data-focus-search>${I.search}<span>Search</span></a>
  ${tab('/#states', I.map, 'States', path === '/' || ['state', 'county', 'city', 'zip', 'type', 'incentive', 'deposit_dates'].includes(kind))}
  ${tab('/chains/', I.store, 'Chains', path.startsWith('/chains/') || path.startsWith('/does-') || kind === 'chain')}
  ${tab('/my-stores/', I.bookmark.replace('width="16" height="16"', 'width="22" height="22"'), 'My stores', path === '/my-stores/')}
  <button type="button" class="tab" data-get-app>${I.download}<span>Get app</span></button>
</nav>
<div id="sbar" class="sbar" hidden><div class="wrap sbar-in"></div></div>
<div class="scroll-btns"><button type="button" id="to-top" aria-label="Back to top" hidden><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="m6 15 6-6 6 6"/></svg></button><button type="button" id="to-end" aria-label="Go to the bottom of the page" hidden><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="m6 9 6 6 6-6"/></svg></button></div>
<div id="scrim" class="scrim" hidden></div>
<section id="sheet" class="sheet" hidden aria-labelledby="sheet-title">
  <div class="grabber" aria-hidden="true"></div>
  <div class="sheet-head"><h2 id="sheet-title">Search</h2><button type="button" class="sheet-done">Done</button></div>
  <div id="sheet-body" class="sheet-body" aria-live="polite"></div>
</section>
${promoTab()}
<dialog id="store-pop" aria-labelledby="pop-title"><div class="pop-body"></div><form method="dialog"><button class="pop-close" aria-label="Close">Close</button></form></dialog>
<script src="/assets/js/site.js?v=${assetV}" defer></script>
${js ? `<script type="module" src="/assets/js/${js}.js?v=${assetV}"></script>
` : ''}${analytics}
</body>
</html>
`;
}
