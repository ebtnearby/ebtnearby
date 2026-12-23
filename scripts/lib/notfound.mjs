// The smart 404 page (owner 2026-12-22: "an advanced 404 page like dotdecoded").
// GitHub Pages serves /404.html with HTTP status 404 for any missing path. This page stays a real 404:
// noindex,follow, no canonical, never in the sitemap, never redirects. In the browser, assets/js/notfound.js
// reads the missing address and lists "Did you mean" links (logic in assets/js/notfound-guess.js).
//
// Every guess points at a page that really exists in this build: the indexes below are made from the final
// page list (`pages`), not from the model, so a page type that stops being built drops out of the guesses.
//   /nf/<st>.json          one per state: counties, towns (a town with no page of its own points at the county
//                          page that lists it), ZIP codes (ZIP area page, else the town or county), other pages
//   /nf/towns/<a>.json     towns and counties by first letter, for an address with no state ("/atlanta/")
//   #nf-data (inline)      states, chains, national pages, store type names
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { SITE, TYPES, slugify } from './config.mjs';
import { esc } from './html.mjs';

const ASSETS = ['assets/js/notfound.js', 'assets/js/notfound-guess.js', 'assets/css/notfound.css'];

/** Version stamp of the 404 page's own files (they are not in build.mjs's asset list). */
function assetVersion(root) {
  return crypto.createHash('sha1').update(ASSETS.map((f) => fs.readFileSync(path.join(root, f))).join('')).digest('hex').slice(0, 10);
}

/** A place name, or '' when it reads the same as its slug ("fort-worth" -> "Fort Worth"): the client rebuilds it. */
const nameOf = (slug, name) => (slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') === name ? '' : name);

const built = (pages) => new Set(pages.filter((p) => p.path !== '/404.html').map((p) => p.path));

/** Short label from a page title: "About EBTNearby: data source, ..." -> "About EBTNearby". */
const shortTitle = (t) => t.replace(/\s*\([^)]*\)\s*$/, '').split(/: | \| |(?<=\?) /)[0].trim();

/** What the page itself carries inline (#nf-data): states, chains, national pages, store type names. */
export function inlineData(pages, states) {
  const have = built(pages);
  const s = states.filter((st) => have.has(st.url)).map((st) => [st.code, st.name, st.slug]);
  const ch = [], p = [];
  for (const pg of pages) {
    if (pg.path === '/404.html' || pg.path === '/' || pg.path.split('/').filter(Boolean).length !== 1) continue;
    const m = /^\/does-(.+)-take-ebt\/$/.exec(pg.path);
    if (m) ch.push([m[1], (/^Does (.+?) take EBT\?/.exec(pg.title) || [, m[1]])[1]]);
    else if (!states.some((st) => st.url === pg.path)) p.push([pg.path, shortTitle(pg.title)]);
  }
  const ty = TYPES.filter((t) => t.slug).map((t) => [t.slug, t.code, t.many]);
  return { s, ch, p, ty };
}

/**
 * One state's index. Targets are relative to the state page (`/georgia/`) and always land on something built: a
 * page, or the section of a page that lists a place with no page of its own (quality bar, quality.mjs).
 *   c: [[slug, name, target?]]  counties; no target = own page, '#taliaferro-county' = section of the state page
 *   t: [[slug, name, target?]]  towns; no target = own page, 'meriwether-county/#luthersville' = county section,
 *                               'allen-county/' = the county page that already lists the city (Fort Wayne)
 *   z: { zip: [town, target?] } the town with the most stores there, and its ZIP area page or section
 *   k: { slug: url }            store types, incentives, new and stopped: own page, or the section that lists them
 *                               (Restaurant Meals Program below RMP_MIN: its section of /restaurant-meals-program/)
 *   h: { chain-slug: slug }     chain-in-state pages (/alabama/dollar-general/), when built; the page slug differs
 *                               from the chain's only when a town or county took it (Speedway, IN: speedway-stores)
 * Names are '' when the slug spells them.
 */
export function stateIndex(st, have, chains = []) {
  const ok = (url) => have.has(url.split('#')[0]);
  const rel = (url) => (url.startsWith(st.url) ? url.slice(st.url.length) : null);
  const place = (slug, name, url, fallback = '') => {
    if (url === `${st.url}${slug}/` && have.has(url)) return [slug, nameOf(slug, name)];
    const r = url && ok(url) ? rel(url) : null;
    return [slug, nameOf(slug, name), r ?? fallback];
  };
  const c = st.counties.map((x) => place(x.slug, x.label, x.url));
  const cBy = new Map(st.counties.map((x, i) => [x, c[i]]));
  const t = st.cities.map((city) => {
    const own = have.has(`${st.url}${city.slug}/`);
    const cc = cBy.get(city.county);
    const countyTarget = cc ? (cc.length === 2 ? `${cc[0]}/` : cc[2]) : '';
    // A city whose stores the county page already lists in full (it names the city in its title): the county page.
    const url = city.county?.mainCity === city && cc?.length === 2 ? city.county.url : city.url;
    return own ? [city.slug, nameOf(city.slug, city.name)] : place(slugify(city.name), city.name, url, countyTarget);
  });
  const ti = new Map(st.cities.map((city, i) => [city, i]));
  // ZIP code -> the town with the most stores there, and its ZIP area page or the section that lists it.
  const tally = new Map();
  for (const city of st.cities) for (const s of city.stores) if (s.z) {
    const m = tally.get(s.z) || tally.set(s.z, new Map()).get(s.z);
    m.set(city, (m.get(city) || 0) + 1);
  }
  const z = {};
  for (const [zip, m] of [...tally].sort(([a], [b]) => a.localeCompare(b))) {
    const [city] = [...m].sort((a, b) => b[1] - a[1])[0];
    const area = [...(city.zips || []), ...(city.smallZips || [])].find((x) => x.zip === zip);
    const r = area && ok(area.url) ? rel(area.url) : null;
    z[zip] = r != null ? [ti.get(city), r] : [ti.get(city)];
  }
  // Store types, incentives, new and stopped stores: the state's own page if built, else the section that lists them.
  const k = {};
  for (const ty of TYPES) {
    if (!ty.slug || !st.stores.some((s) => s.t === ty.code)) continue;
    const own = `${st.url}${ty.slug}/`;
    k[ty.slug] = have.has(own) ? own : ty.code === 'RM' ? `/restaurant-meals-program/#st-${st.slug}` : `${st.url}#type-${ty.slug}`;
  }
  if (st.stores.some((s) => s.inc)) {
    const u = have.has(`${st.url}snap-incentives/`) ? `${st.url}snap-incentives/` : `/snap-incentives/#st-${st.slug}`;
    if (ok(u)) k['snap-incentives'] = u;
  }
  for (const slug of ['new-snap-retailers', 'stopped-accepting-snap']) if (have.has(`${st.url}${slug}/`)) k[slug] = `${st.url}${slug}/`;
  for (const [slug, u] of Object.entries(k)) if (!ok(u)) delete k[slug];
  const h = {};
  for (const ch of chains) {
    const cs = ch.byState?.[st.code];
    if (cs?.hasPage && have.has(cs.url)) h[ch.slug] = cs.slug;
  }
  return Object.keys(h).length ? { c, t, z, k, h } : { c, t, z, k };
}

/** Towns and counties by first letter: { slug: [name, ST, target, ST, target, ...] }, the places with the most
 * stores first (places with a page before places listed on another page); target '=' is the place's own page,
 * otherwise the address under the state page (a county page, a section). */
export function townLetters(states, have) {
  const all = new Map();
  for (const st of states) {
    const ix = stateIndex(st, have);
    const put = (slug, name, target, n) => (all.get(slug) || all.set(slug, { name, list: [] }).get(slug)).list.push([st.code, target, n]);
    st.counties.forEach((county, i) => { const [slug, name, target] = ix.c[i]; put(slug, name, target ?? '=', target == null ? county.stores.length : county.stores.length / 10); });
    st.cities.forEach((city, i) => { const [slug, name, target] = ix.t[i]; put(slug, name, target ?? '=', target == null ? city.stores.length : city.stores.length / 10); });
  }
  const out = {};
  for (const [slug, { name, list }] of [...all].sort(([a], [b]) => a.localeCompare(b))) {
    const l = /^[a-z]/.test(slug) ? slug[0] : '0';
    (out[l] ||= {})[slug] = [name, ...list.sort((a, b) => b[2] - a[2]).slice(0, 4).flatMap(([c, t]) => [c, t])];
  }
  return out;
}

/** The 404 page (build.mjs adds it once every other page is known). */
export function notFoundPage(pages, states, root) {
  const v = assetVersion(root);
  const data = inlineData(pages, states);
  const have = built(pages);
  const link = (href, label) => (have.has(href) ? `<li><a href="${href}">${esc(label)}</a></li>` : '');
  const main = `<h1>We could not find that page</h1>
<p class="lead">The address may be mistyped, or the page has moved. A place with only a few stores has no page of its own: its stores are listed on its county or state page.</p>
<link rel="stylesheet" href="/assets/css/notfound.css?v=${v}">
<p class="nf-asked" hidden>You asked for <code id="nf-path"></code></p>
<section id="nf-did" class="nf-did" hidden aria-labelledby="nf-did-h"><h2 id="nf-did-h">Did you mean</h2><ol></ol><p class="nf-note" hidden></p></section>
<section class="nf-help"><h2>Find stores another way</h2>
<p>Type your ZIP code or city in the search box at the top of this page, or tap the location button to see stores near you.</p>
<ul class="nf-links">${link('/chains/', 'Chains that take EBT')}${link('/snap-incentives/', 'SNAP incentives (extra money for produce)')}${link('/new-snap-retailers/', 'New stores')}${link('/stopped-accepting-snap/', 'Stores that stopped taking SNAP')}${link('/my-stores/', 'My stores')}${link('/ebt-card-safety/', 'Protect your EBT card')}</ul></section>
<section><h2>Pick your state</h2>
<ul class="cols places nf-states">${states.filter((s) => have.has(s.url)).map((s) => `<li><a href="${esc(s.url)}">${esc(s.name)}</a></li>`).join('')}</ul></section>
<script type="application/json" id="nf-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script type="module" src="/assets/js/notfound.js?v=${v}"></script>`;
  return { path: '/404.html', title: `Page not found | ${SITE.name}`, description: 'Page not found.', main, noindex: true, schema: [], kind: '404' };
}

/** Write the 404's files: its JS and CSS, /nf/<st>.json and /nf/towns/<a>.json. Returns a log line with the sizes. */
export function writeNotFound(write, pages, states, root, chains = []) {
  const v = assetVersion(root);
  for (const f of ASSETS) write(f, fs.readFileSync(path.join(root, f), 'utf8').replaceAll('__NFV__', v));
  const have = built(pages);
  const indexes = states.map((st) => [st.code, stateIndex(st, have, chains)]);
  const gz = (s) => zlib.gzipSync(s, { level: 9 }).length;
  const sizes = [];
  for (const [code, ix] of indexes) {
    const s = JSON.stringify(ix);
    write(`nf/${code.toLowerCase()}.json`, s);
    sizes.push([code, gz(s)]);
  }
  const letters = Object.entries(townLetters(states, have)).map(([l, m]) => { const s = JSON.stringify(m); write(`nf/towns/${l}.json`, s); return gz(s); });
  sizes.sort((a, b) => b[1] - a[1]);
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
  return `404 index: ${sizes.length} state files (largest ${sizes[0][0]} ${kb(sizes[0][1])} gz), `
    + `${letters.length} town letter files (largest ${kb(Math.max(...letters))} gz)`;
}
