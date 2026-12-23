// The embed box partner sites put in an iframe: /embed/?zip=30303. Self-contained (inline CSS and JS),
// noindex, reads the same static JSON as the site. Lists up to 15 stores in the ZIP, groceries first, and
// links to the full county list on EBTNearby. With GA4 on it sends embed_view and embed_click through its own
// cookie-free sender (embedSender in analytics.mjs; never in the EEA, UK or Switzerland).
import { SITE } from './config.mjs';
import { esc } from './html.mjs';
import { embedSender } from './analytics.mjs';

export function embedPage(assetV = '', ga4 = '') {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Stores that take EBT | EBTNearby</title>
<style>
  body { margin: 0; font: 15px/1.4 -apple-system, BlinkMacSystemFont, system-ui, sans-serif; color: #111; background: #fff; }
  header, footer { padding: 8px 12px; font-size: 12px; color: #555; }
  header { background: #0e5c4a; color: #fff; display: flex; justify-content: space-between; gap: 8px; }
  header a { color: #fff; font-weight: 700; text-decoration: none; }
  h1 { font-size: 16px; margin: 10px 12px 4px; }
  ul { list-style: none; margin: 0; padding: 0 12px; }
  li { padding: 8px 0; border-bottom: 1px solid #eee; }
  li b { display: block; }
  li span { color: #555; font-size: 13px; }
  a { color: #0e7c61; }
  .more { display: block; margin: 10px 12px; font-weight: 600; }
</style>
</head>
<body>
<header><a href="${SITE.origin}/" target="_blank" rel="noopener">EBTNearby</a><span>${esc(SITE.disclaimer)}</span></header>
<h1 id="h">Stores that take EBT</h1>
<ul id="list"></ul>
<a class="more" id="more" href="${SITE.origin}/" target="_blank" rel="noopener">See all stores on EBTNearby</a>
<footer>${esc(SITE.disclaimer)} Call the store to confirm it takes EBT. Data from USDA, updated when USDA updates its list.</footer>
<script>
(async () => {
  ${embedSender(ga4)}
  let host = ''; try { host = new URL(document.referrer).hostname; } catch {}
  document.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) send('embed_click', { link: a.id === 'more' ? 'see_all' : 'logo', parent_host: host }); });
  const T = { SM: 'Supermarket', SS: 'Super store', GR: 'Grocery store', FM: 'Farmers market or farm', SP: 'Specialty store', CV: 'Convenience store', RM: 'Restaurant Meals Program', OT: 'Other retailer' };
  const R = { SM: 0, GR: 1, SS: 2, FM: 3, SP: 4, RM: 5, CV: 6, OT: 7 };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const zip = (new URLSearchParams(location.search).get('zip') || '').replace(/\\D/g, '').slice(0, 5);
  const h = document.getElementById('h'), list = document.getElementById('list'), more = document.getElementById('more');
  if (zip.length !== 5) { h.textContent = 'Add ?zip= and a 5-digit ZIP code to the address.'; send('embed_view', { zip_given: 'no', parent_host: host }); return; }
  h.textContent = 'Stores that take EBT in ' + zip;
  try {
    const m = (await (await fetch('/data/zip/' + zip.slice(0, 2) + '.json')).json())[zip];
    if (!m) { list.innerHTML = '<li>No stores in USDA\\'s SNAP list for this ZIP code.</li>'; send('embed_view', { zip, results: 0, parent_host: host }); return; }
    const out = [];
    for (const [json, url] of m) {
      const d = await (await fetch(json)).json();
      more.href = url + '?utm_source=embed';
      for (const r of d.r) { const s = Object.fromEntries(d.f.map((k, i) => [k, r[i]])); if (s.z === zip) out.push([s, d.st]); }
    }
    out.sort((a, b) => R[a[0].t] - R[b[0].t] || a[0].n.localeCompare(b[0].n));
    list.innerHTML = out.slice(0, 15).map(([s, st]) => '<li><b>' + esc(s.n) + '</b><span>' + esc(T[s.t]) + ' · ' + esc([s.a, s.ci, st + ' ' + s.z].filter(Boolean).join(', ')) + '</span></li>').join('');
    send('embed_view', { zip, results: out.length, parent_host: host });
    more.textContent = out.length > 15 ? 'See all ' + out.length + ' stores on EBTNearby' : 'See these stores on EBTNearby';
  } catch { list.innerHTML = '<li>The list could not load.</li>'; send('embed_view', { zip, results: -1, parent_host: host }); }
})();
</script>
</body>
</html>
`;
}
