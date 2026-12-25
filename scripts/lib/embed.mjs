// The embed box partner sites show: /embed/?zip=30303, in an iframe they paste themselves or one that
// /embed.js (assets/js/embed.js) inserts for them. Self-contained (inline CSS and JS), noindex, reads the same
// static JSON as the site. Lists up to `limit` stores (default 15) of a ZIP code or a county, groceries first,
// optionally one store type, light or dark; a search field takes another ZIP code or filters the list by name or
// town. Links to the full list on EBTNearby. Inside embed.js's frame it reports its height and the list's page to
// the partner page (postMessage), so the frame fits its content and the "Powered by EBTNearby" link points at the
// matching county page. With GA4 on it sends embed_view and embed_click through its own cookie-free sender
// (embedSender in analytics.mjs; never in the EEA, UK or Switzerland; never for our own /partners/ preview).
// Parameters: zip (5 digits), county (<state>/<county-slug>, e.g. georgia/fulton-county or ga/fulton-county),
// type (SM, GR, SS, FM, SP, CV, RM, OT or the type page slug, e.g. supermarkets), limit (1 to 50),
// theme (light, dark, auto), id and via (set by embed.js).
import { SITE, STATES, TYPES } from './config.mjs';
import { esc } from './html.mjs';
import { embedSender } from './analytics.mjs';

export function embedPage(assetV = '', ga4 = '', files = '/') {
  const states = Object.fromEntries(STATES.map((s) => [s.slug, s.code.toLowerCase()]));
  const types = Object.fromEntries(TYPES.filter((t) => t.slug).map((t) => [t.slug, t.code]));
  const many = Object.fromEntries(TYPES.map((t) => [t.code, t.many.toLowerCase().replace('restaurant meals program', 'Restaurant Meals Program')]));
  return `<!DOCTYPE html>
<html lang="en" data-files="${esc(files)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Stores that take EBT | EBTNearby</title>
<style>
  :root { --bg: #fff; --ink: #15251f; --ink2: #5d6b65; --line: #e6ebe8; --link: #0e7c61; --head: #123327; --gold: #f5c443; --field: #f3f5f4; }
  :root[data-theme="dark"] { --bg: #16211d; --ink: #eef3f0; --ink2: #a3b1ab; --line: #26332e; --link: #5cc595; --head: #0d1512; --field: #0d1512; }
  @media (prefers-color-scheme: dark) { :root[data-theme="auto"] { --bg: #16211d; --ink: #eef3f0; --ink2: #a3b1ab; --line: #26332e; --link: #5cc595; --head: #0d1512; --field: #0d1512; } }
  html { background: var(--bg); }
  body { margin: 0; font: 15px/1.4 -apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, sans-serif; color: var(--ink); background: var(--bg); }
  header { padding: 8px 12px; font-size: 12px; background: var(--head); color: #fff; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  header a { color: #fff; font-weight: 800; font-size: 15px; text-decoration: none; white-space: nowrap; }
  header a span { color: var(--gold); }
  header a { display: inline-flex; align-items: center; gap: 6px; }
  header a img { flex: none; background: #fff; border-radius: 5px; padding: 2px; }
  header small { color: rgba(255, 255, 255, .8); text-align: right; }
  .find { padding: 10px 12px 0; }
  #q { box-sizing: border-box; width: 100%; height: 42px; border: 1px solid var(--line); border-radius: 10px; padding: 0 12px; font: inherit; font-size: 16px; color: var(--ink); background: var(--field); }
  h1 { font-size: 16px; margin: 10px 12px 4px; }
  #msg { margin: 0 12px; color: var(--ink2); font-size: 13px; }
  #msg:empty { display: none; }
  ul { list-style: none; margin: 0; padding: 0 12px; }
  li { padding: 8px 0; border-bottom: 1px solid var(--line); }
  li b { display: block; }
  li span { color: var(--ink2); font-size: 13px; }
  a { color: var(--link); }
  .more { display: block; margin: 10px 12px; font-weight: 600; }
  footer { padding: 4px 12px 10px; font-size: 12px; color: var(--ink2); }
</style>
</head>
<body>
<header><a id="logo" href="${SITE.origin}/" target="_blank" rel="noopener"><img src="${SITE.origin}/assets/icons/favicon-96.png" width="20" height="20" alt="">EBT<span>Nearby</span></a><small>${esc(SITE.disclaimer)}</small></header>
<div class="find"><input id="q" type="search" placeholder="Another ZIP code, or a store or town" aria-label="Type a 5-digit ZIP code to see its stores, or a store or town name to filter the list" maxlength="40" autocomplete="off" enterkeyhint="search"></div>
<h1 id="h">Stores that take EBT</h1>
<p id="msg" role="status"></p>
<ul id="list"></ul>
<a class="more" id="more" href="${SITE.origin}/" target="_blank" rel="noopener">See all stores on EBTNearby</a>
<footer>${esc(SITE.disclaimer)} Call the store to confirm it takes EBT. Data from USDA, updated when USDA updates its list.</footer>
<script>
(() => {
  ${embedSender(ga4)}
  const P = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
  const D = document.documentElement.dataset.files || '/'; // the data site (lib/files.mjs)
  const ST = ${JSON.stringify(states)}, TY = ${JSON.stringify(types)}, MANY = ${JSON.stringify(many)};
  const T = { SM: 'Supermarket', SS: 'Super store', GR: 'Grocery store', FM: 'Farmers market or farm', SP: 'Specialty store', CV: 'Convenience store', RM: 'Restaurant Meals Program', OT: 'Other retailer' };
  const R = { SM: 0, GR: 1, SS: 2, FM: 3, SP: 4, RM: 5, CV: 6, OT: 7 };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const theme = P.get('theme'); document.documentElement.dataset.theme = /^(dark|auto)$/.test(theme) ? theme : 'light';
  const t0 = (P.get('type') || '').trim(), type = T[t0.toUpperCase()] ? t0.toUpperCase() : TY[t0.toLowerCase()] || '';
  const limit = Math.min(50, Math.max(1, parseInt(P.get('limit'), 10) || 15));
  const id = (P.get('id') || '').slice(0, 20), via = P.get('via') === 'script' ? 'script' : 'iframe';
  let host = ''; try { host = new URL(document.referrer).hostname; } catch {}
  const mine = host === location.hostname; // our own /partners/ preview: not counted
  const track = (en, p) => { if (!mine) send(en, { ...p, parent_host: host, via }); };
  const h = $('h'), list = $('list'), more = $('more'), msg = $('msg'), q = $('q');
  let all = [], place = '', url = '', seen = false;
  const size = () => { if (parent !== window) parent.postMessage({ ebtn: 'size', id, h: Math.ceil(document.documentElement.getBoundingClientRect().height), url, place }, '*'); };
  new ResizeObserver(size).observe(document.body);
  document.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) track('embed_click', { link: a.id === 'more' ? 'see_all' : 'logo' }); });
  const show = (filter = '') => {
    const f = filter.trim().toLowerCase(), rows = f ? all.filter(([s]) => (s.n + ' ' + s.ci).toLowerCase().includes(f)) : all;
    list.innerHTML = rows.slice(0, limit).map(([s, st]) => '<li><b>' + esc(s.n) + '</b><span>' + esc(T[s.t]) + ' · ' + esc([s.a, s.ci, st + ' ' + (s.z || '')].filter(Boolean).join(', ')) + '</span></li>').join('');
    msg.textContent = f && !rows.length ? 'No store matches "' + filter.trim() + '" here.' : '';
    more.textContent = all.length > limit ? 'See all ' + all.length + ' stores on EBTNearby' : 'See these stores on EBTNearby';
    size();
  };
  const fail = (text, zip, results) => { all = []; list.innerHTML = ''; msg.textContent = text; size(); if (!seen) { seen = true; track('embed_view', { zip, results, zip_given: zip ? 'yes' : 'no' }); } };
  const keep = (s) => !type || s.t === type;
  async function load({ zip, county }) {
    const kind = type ? MANY[type] : 'stores';
    try {
      const out = [];
      if (zip) {
        h.textContent = 'EBT ' + kind + ' in ' + zip;
        const m = (await (await fetch(D + 'data/zip/' + zip.slice(0, 2) + '.json')).json())[zip];
        if (!m) return fail('No stores in USDA\\'s SNAP list for ZIP code ' + zip + '. Try a nearby ZIP code.', zip, 0);
        for (const [json, u, label] of m) {
          const d = await (await fetch(D + json.slice(1))).json();
          if (!url) { url = u; place = label; }
          for (const r of d.r) { const s = Object.fromEntries(d.f.map((k, i) => [k, r[i]])); if (s.z === zip && keep(s)) out.push([s, d.st]); }
        }
      } else {
        const d = await (await fetch(D + 'data/' + county + '.json')).json();
        url = d.url; place = d.county + ', ' + d.st;
        h.textContent = 'EBT ' + kind + ' in ' + place;
        for (const r of d.r) { const s = Object.fromEntries(d.f.map((k, i) => [k, r[i]])); if (keep(s)) out.push([s, d.st]); }
      }
      out.sort((a, b) => R[a[0].t] - R[b[0].t] || a[0].n.localeCompare(b[0].n));
      all = out; more.href = url + '?utm_source=embed';
      show(q.value.length === 5 && /^\\d+$/.test(q.value) ? '' : q.value);
      if (!out.length) msg.textContent = 'No ' + kind + ' in USDA\\'s SNAP list here.';
      if (!seen) { seen = true; track('embed_view', { zip: zip || '', results: out.length, zip_given: zip ? 'yes' : 'no', county: county || '' }); }
    } catch { fail('The list could not load. Check the connection and try again.', zip || '', -1); }
  }
  q.addEventListener('input', () => { const v = q.value.trim(); if (/^\\d{5}$/.test(v)) { url = ''; load({ zip: v }); } else if (!/^\\d{1,4}$/.test(v)) show(v); });
  const zip = (P.get('zip') || '').replace(/\\D/g, '').slice(0, 5);
  const c = (P.get('county') || '').toLowerCase().match(/^([a-z-]+)\\/([a-z0-9-]+)$/);
  const county = c && (ST[c[1]] || (Object.values(ST).includes(c[1]) ? c[1] : '')) ? (ST[c[1]] || c[1]) + '/' + c[2] : '';
  if (zip.length === 5) load({ zip });
  else if (county) load({ county });
  else { h.textContent = 'Stores that take EBT'; fail('Type a 5-digit ZIP code above to see the stores that take EBT there.', '', 0); }
})();
</script>
</body>
</html>
`;
}
