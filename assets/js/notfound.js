// The 404 page (404.html, written by build.mjs through scripts/lib/notfound.mjs; GitHub Pages serves it with
// status 404 for any missing path). Reads the missing address, guesses what the visitor wanted
// (notfound-guess.js) and lists "Did you mean" links. Never redirects.
// Loads at most: the ZIP shard for a ZIP code (/data/zip/<2 digits>.json, already used by the search), the
// guessed state's /nf/<st>.json, or, with no state, up to 3 first-letter files /nf/towns/<a>.json.
// Privacy: GA4 gets the missing path only (no query string, no hash; emails and long digit runs masked), the
// kind and position of a tapped guess. Nothing typed is sent. Events only when the site's GA4 sender (ga.js) is on.
import { parseMissing, suggest } from './notfound-guess.js?v=__NFV__';

const $ = (id) => document.getElementById(id);
const data = (() => { try { return JSON.parse($('nf-data').textContent); } catch { return {}; } })();
const FILES = document.documentElement.dataset.files || '/'; // the data site (scripts/lib/files.mjs)
const getJSON = (url) => fetch(FILES + url.slice(1)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
// Through the site's analytics sender (assets/js/ga.js, window.track): consent and masking apply; no-op when GA4 is off.
const track = (name, params) => { try { if (typeof window.track === 'function') window.track(name, params); } catch { /* never breaks the page */ } };
const missing = location.pathname.replace(/[\w.+-]+(@|%40)[\w-]+\.[\w.]+/g, '[email]').replace(/\d{6,}/g, '[n]').slice(0, 100);

let shown = '';
try { shown = decodeURI(location.pathname); } catch { shown = location.pathname; }
if ($('nf-path')) { $('nf-path').textContent = shown.slice(0, 120); $('nf-path').parentElement.hidden = false; }

async function run() {
  const g = parseMissing(location.pathname, data.s || []);
  const ctx = {};
  // A ZIP code names its state through the ZIP shard the search already uses: [json, url, label, n] per county.
  if (g.zip) {
    const shard = await getJSON(`/data/zip/${g.zip.slice(0, 2)}.json`);
    const rows = (shard && shard[g.zip]) || [];
    const top = [...rows].sort((a, b) => b[3] - a[3])[0];
    const st = top && (/^\/data\/([a-z]{2})\//.exec(top[0]) || [])[1];
    if (st) ctx.zip = { st: st.toUpperCase(), zip: g.zip };
  }
  const st = ctx.zip?.st || g.st;
  if (st) ctx.st = await getJSON(`/nf/${st.toLowerCase()}.json`);
  else if (g.rest.length && g.rest.length <= 4) {
    const letters = [...new Set(g.cityWords.map((w) => w[0][0]))].filter((l) => /^[a-z]$/.test(l)).slice(0, 3);
    const files = await Promise.all(letters.map((l) => getJSON(`/nf/towns/${l}.json`)));
    ctx.letters = Object.assign({}, ...files.filter(Boolean));
  }
  const list = suggest(g, data, ctx);
  const q = $('q');
  if (q && !q.value && list.query) q.value = list.query;
  track('not_found_view', { missing_path: missing, guess_st: st || undefined, guess_kind: list[0]?.kind || 'none', suggestions: list.length });
  const box = $('nf-did');
  if (!box) return;
  const ol = box.querySelector('ol');
  for (const s of list) {
    const li = document.createElement('li'), a = document.createElement('a');
    a.href = s.href;
    a.dataset.kind = s.kind;
    a.append(s.label);
    if (s.why) { const why = document.createElement('span'); why.className = 'why'; why.textContent = s.why; a.append(why); }
    li.append(a);
    ol.append(li);
  }
  const note = box.querySelector('.nf-note');
  if (list.query && note) {
    note.textContent = list.zipMissing
      ? `No store in USDA's list has ZIP code ${list.query}. Check the number, or type your city in the search box above.`
      : /^\d{5}$/.test(list.query)
      ? `We put ZIP ${list.query} in the search box above. Tap the box to see its stores.`
      : `We put "${list.query}" in the search box above. Tap the box to see matching places, or fix the spelling.`;
    note.hidden = false;
  }
  if (!list.length && !list.query) return;
  if (!list.length) ol.hidden = true;
  box.hidden = false;
  box.addEventListener('click', (e) => {
    const a = e.target.closest?.('a');
    if (!a) return;
    const u = new URL(a.href, location.href);
    track('not_found_click', { position: [...ol.querySelectorAll('a')].indexOf(a) + 1, link_kind: a.dataset.kind, link_path: u.pathname.slice(0, 100), missing_path: missing });
  });
}
run();
