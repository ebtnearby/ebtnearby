// Distance, "changed recently" and My stores alternatives (owner-approved 2026-12-22; CLAUDE.md "Distance, changes
// badges and text size"). An ES module loaded by site.js (last blocks) only when it is needed: a location shared this
// visit, store cards drawn in the search sheet or a map list, or My stores checked. The build imports the pure helpers
// below (scripts/lib/recent.mjs), so the build and the browser use one implementation (tests: client.test.mjs).
//  - Distance: once the visitor has shared a location (near me; rounded, kept on the device 30 days: site.js ebtnLoc), store cards
//    show the straight-line distance and lists offer "Sort by distance" (remembered for the visit). Home farms have no
//    map point, so no distance (near me skips them too). A sorted list carries data-near-list, which ga.js treats as a
//    near-me area (store clicks carry the type only). Only `distance_sort` { on, where } is sent, never a distance.
//  - Changes: cards drawn in the browser get the "New: added <date>" badge from the county JSON (`nw`; the build puts
//    it on the page's own cards). A saved store that left USDA's list gets "Stopped taking SNAP on <date>" (county
//    JSON `gone`) and the three nearest stores in its county that still take SNAP (same type first, then any).

// ---------------------------------------------------------------- pure helpers (no DOM)
const rad = Math.PI / 180;
export const miles = (a, b) => {
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
};
// "0.4 mi" (one decimal under 10 miles, never "0.0"), "12 mi" from 10 miles up.
export const fmtMiles = (d) => { const t = Math.max(0.1, Math.round(d * 10) / 10); return t < 10 ? `${t.toFixed(1)} mi` : `${Math.round(d)} mi`; };
// A usable map point: never a home farm (p = 1; their points are null in every JSON anyway).
export const hasPoint = (s) => !!s && !s.p && s.lat != null && s.lon != null && Number.isFinite(+s.lat) && Number.isFinite(+s.lon);
// Stable sort by distance from `me`; items without a point keep their order, last.
export const byDistance = (items, me, at = (x) => x) => items
  .map((x, i) => { const p = at(x); return { x, i, d: hasPoint(p) ? miles(me, p) : Infinity }; })
  .sort((a, b) => a.d - b.d || a.i - b.i);
// The k nearest stores that still take SNAP from a store that left the list: same type first, then any type.
// Never the gone store itself, never a home farm; a gone store with no point (a home farm) gets none.
export function alternatives(gone, stores, k = 3) {
  if (!hasPoint(gone)) return [];
  const all = stores.filter((s) => s.id !== gone.id && hasPoint(s)).map((s) => ({ s, d: miles(gone, s) }))
    .sort((a, b) => a.d - b.d || a.s.id - b.s.id);
  const same = all.filter((x) => x.s.t === gone.t).slice(0, k);
  return [...same, ...all.filter((x) => !same.includes(x)).slice(0, k - same.length)];
}
export const shortDay = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export const newBadge = (iso) => `New: added ${shortDay(iso)}`;
export const stopped = (iso) => `Stopped taking SNAP on ${shortDay(iso)}`;
export const NOTE = 'Distance is a straight line, not driving distance.';

// ---------------------------------------------------------------- the page (site.js calls start(window.ebtnApi))
export function start(api) {
  const { getJSON, countyStores, esc, TYPES, track } = api;
  const SORT = 'ebtn-dsort', MAX_FILES = 8;
  const ses = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch { /* private mode */ } return null; };
  const loc = () => api.loc();
  const built = new WeakSet(document.querySelectorAll('li[data-id]')); // cards in the page HTML: badge already built
  const PT = new WeakMap(); // card -> store point
  const rows = new Map();
  const byId = (json) => rows.get(json) || rows.set(json, countyStores(json).then((l) => new Map(l.map((s) => [s.id, s])))
    .catch((e) => { rows.delete(json); throw e; })).get(json);
  const jsonOf = (li) => li.closest('[data-json]')?.dataset.json;
  const cards = (root) => [...root.querySelectorAll('ul.stores > li[data-id]')];
  const altsHtml = (alts, json) => `<div class="alts"><p>Nearest stores that still take SNAP:</p><ol>${alts.map(({ s, d }) =>
    `<li data-id="${s.id}" data-t="${esc(s.t)}" data-json="${esc(json)}"><button type="button" class="sn">${esc(s.n)}</button> <span>${esc(TYPES[s.t] || '')}, ${esc(fmtMiles(d))} away</span></li>`).join('')}</ol></div>`;

  // ---- badges on cards drawn in the browser (sheet, map list)
  async function badges(list) {
    for (const li of list) {
      if (built.has(li) || li.dataset.bx) continue;
      li.dataset.bx = '1';
      const json = jsonOf(li);
      let d = null;
      try { d = json && await getJSON(json); } catch { /* offline */ }
      const day = d && d.nw && d.nw[li.dataset.id];
      if (day && !li.querySelector('.badge-new')) li.querySelector('.tt')?.insertAdjacentHTML('afterend', `<span class="badge-new">${esc(newBadge(day))}</span>`);
    }
  }

  // ---- distance labels
  const label = (li, me) => {
    const si = li.querySelector('.si');
    if (!si) return;
    let el = si.querySelector(':scope > .dist');
    if (!el) { el = document.createElement('span'); el.className = 'dist'; si.append(el); }
    el.textContent = fmtMiles(miles(me, PT.get(li)));
  };
  // Which county files to read: all of them for up to MAX_FILES, else only those of the 4 counties nearest the visitor.
  async function filesFor(jsons, me) {
    if (jsons.size <= MAX_FILES) return jsons;
    try {
      const near = (await getJSON('/data/counties.json')).map(([lat, lon, json]) => ({ json, d: miles(me, { lat, lon }) }))
        .sort((a, b) => a.d - b.d).slice(0, 4).map((c) => c.json);
      return new Set(near.filter((j) => jsons.has(j)));
    } catch { return new Set(); }
  }
  async function distances(list, me) {
    const files = await filesFor(new Set(list.map(jsonOf).filter(Boolean)), me);
    const maps = new Map(await Promise.all([...files].map(async (j) => [j, await byId(j).catch(() => null)])));
    for (const li of list) {
      const m = maps.get(jsonOf(li)), s = m && m.get(Number(li.dataset.id));
      if (!hasPoint(s)) continue;
      PT.set(li, s);
      label(li, me);
    }
  }

  // ---- "Sort by distance": one button per list scope (the page's lists, ZIP results in the sheet, My stores)
  const home = new WeakMap(); // card -> [its list, index]
  function sortScope(scope, on) {
    const box = scope.querySelector('.dsort');
    const items = [...scope.querySelectorAll('ul.stores > li[data-id], ul.stores > li[data-saved]')];
    let out = scope.querySelector('ul.dsorted');
    if (on) {
      for (const li of items) if (!home.has(li)) home.set(li, [li.parentElement, [...li.parentElement.children].indexOf(li)]);
      if (!out) { out = document.createElement('ul'); out.className = 'stores dsorted'; out.dataset.nearList = '1'; box.after(out); }
      const ids = new Set();
      for (const { x: li } of byDistance(items.filter((li) => PT.has(li)), loc(), (li) => PT.get(li))) {
        const id = li.dataset.id || li.dataset.saved;
        if (ids.has(id)) continue;
        ids.add(id);
        if (li.dataset.id && !li.dataset.json) li.dataset.json = jsonOf(li) || '';
        out.append(li);
      }
      for (const ul of new Set(items.map((li) => home.get(li)[0]))) {
        if (ul === out || ul.querySelector(':scope > li')) continue;
        ul.hidden = true; ul.dataset.dhide = '1';
        const h = ul.previousElementSibling;
        if (h && /^H[34]$/.test(h.tagName) && !h.hidden) { h.hidden = true; h.dataset.dhide = '1'; }
        const sec = ul.closest('section.list');
        if (sec && !sec.contains(out) && !sec.querySelector('ul.stores:not([hidden]) > li')) { sec.hidden = true; sec.dataset.dhide = '1'; }
      }
    } else if (out) {
      const lists = new Set();
      for (const li of [...out.children]) { const [ul] = home.get(li) || []; if (ul) { ul.append(li); lists.add(ul); } }
      for (const ul of lists) [...ul.children].sort((a, b) => (home.get(a)?.[1] ?? 1e9) - (home.get(b)?.[1] ?? 1e9)).forEach((li) => ul.append(li));
      for (const el of scope.querySelectorAll('[data-dhide]')) { el.hidden = false; delete el.dataset.dhide; }
      out.remove();
    }
    box?.querySelector('button').setAttribute('aria-pressed', String(on));
  }
  function control(scope, where, ref, pos = 'afterend') {
    if (!ref || scope.querySelector('.dsort')) return;
    ref.insertAdjacentHTML(pos, `<div class="dsort"><button type="button" class="dsort-btn" aria-pressed="false">Sort by distance</button><span>${esc(NOTE)}</span></div>`);
    scope.querySelector('.dsort-btn').addEventListener('click', (e) => {
      const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
      ses(SORT, on ? '1' : '0');
      sortScope(scope, on);
      track('distance_sort', { on, where });
    });
    if (ses(SORT) === '1') sortScope(scope, true);
  }
  function clear(scope) {
    if (scope.querySelector('ul.dsorted')) sortScope(scope, false);
    scope.querySelectorAll('.dsort, .dist, .dist-note[data-x]').forEach((el) => el.remove());
  }
  // A list without its own button (near-me sheet list, map lists) gets the note once.
  const note = (box) => { if (box && box.querySelector('.dist') && !box.querySelector('.dist-note')) box.insertAdjacentHTML('afterbegin', `<p class="dist-note" data-x>${esc(NOTE)}</p>`); };

  // ---- the page's own lists
  const main = document.getElementById('main');
  const pageCards = () => (main ? cards(main).filter((li) => !li.closest('.smap, #my-stores, #my-stores-home')) : []);
  async function page() {
    const me = loc(), list = pageCards();
    if (!main || !list.length) return;
    if (!me) { clear(main); main.querySelectorAll('.smap-here .dist, .smap-here .dist-note').forEach((el) => el.remove()); return; }
    await distances(list, me);
    if (list.filter((li) => PT.has(li)).length < 2) return;
    const filters = main.querySelector('.filters'), first = list[0].parentElement;
    if (filters) control(main, 'page', filters);
    else control(main, 'page', first.closest('section.list') || first, 'beforebegin');
  }

  // ---- search sheet (near-me list, ZIP results)
  const sbody = document.getElementById('sheet-body'), stitle = document.getElementById('sheet-title');
  async function sheet() {
    const list = cards(sbody);
    if (!list.length) return;
    await badges(list);
    const me = loc();
    if (!me) return;
    await distances(list, me);
    if (/^ZIP /.test(stitle.textContent) && list.filter((li) => PT.has(li)).length > 1) control(sbody, 'search', sbody.querySelector('p.count'));
    else note(sbody);
  }

  // ---- map lists ("Stores near me", "stores at this spot")
  async function mapList(here) {
    const list = cards(here);
    await badges(list);
    const me = loc();
    if (me && list.length) { await distances(list, me); note(here); }
  }

  // ---- store pop-up: a Distance row
  const pop = document.getElementById('store-pop');
  async function popDist() {
    const me = loc(), dl = pop.querySelector('.pop-body dl.group');
    if (!me || !dl || dl.querySelector('[data-dist]')) return;
    const s = (await byId(pop.dataset.json).catch(() => new Map())).get(Number(pop.dataset.id));
    if (!hasPoint(s) || !dl.isConnected || dl.querySelector('[data-dist]')) return;
    dl.firstElementChild.insertAdjacentHTML('afterend', `<div data-dist><dt>Distance</dt><dd>${esc(fmtMiles(miles(me, s)))} (straight line, not driving distance)</dd></div>`);
  }

  // ---- My stores: distance, sort, and for stores that left the list the stop date and three alternatives
  async function mine(el) {
    const me = loc();
    let list = [];
    try { list = JSON.parse(localStorage.getItem('ebtn-saved')) || []; } catch { /* private mode */ }
    let fill = false;
    for (const li of el.querySelectorAll('li[data-saved]')) {
      const x = list.find((v) => String(v.id) === li.dataset.saved);
      if (!x) continue;
      let d, m;
      try { d = await getJSON(x.json); m = await byId(x.json); } catch { continue; }
      const s = m.get(x.id);
      if (s) {
        if (hasPoint(s)) {
          PT.set(li, s);
          if (me) label(li, me);
          if (x.la == null) { x.la = s.lat; x.lo = s.lon; fill = true; } // kept on the device, for alternatives if it ever leaves
        }
        continue;
      }
      const g = (d.gone || []).find((r) => r[0] === x.id);
      if (g) li.querySelector('.seen').textContent = stopped(g[1]);
      const at = g && g[3] != null ? { lat: g[3], lon: g[4] } : x.la != null ? { lat: x.la, lon: x.lo } : null;
      const alts = at ? alternatives({ id: x.id, t: x.t, ...at }, [...m.values()]) : [];
      if (alts.length && !li.querySelector('.alts')) li.querySelector('.si').insertAdjacentHTML('beforeend', altsHtml(alts, x.json));
    }
    if (fill) try { localStorage.setItem('ebtn-saved', JSON.stringify(list)); } catch { /* private mode */ }
    if (me && el.id === 'my-stores' && el.querySelectorAll('.dist').length > 1) control(el, 'my_stores', el.querySelector('ul.stores'), 'beforebegin');
  }

  // ---- wiring
  const soon = (fn) => { let t = 0; return (...a) => { if (!t) t = requestAnimationFrame(() => { t = 0; fn(...a); }); }; };
  if (sbody) new MutationObserver(soon(() => sheet().catch(() => {}))).observe(sbody, { childList: true });
  if (pop) new MutationObserver(soon(() => popDist().catch(() => {}))).observe(pop.querySelector('.pop-body'), { childList: true });
  for (const box of document.querySelectorAll('.smap')) {
    new MutationObserver((recs) => { for (const r of recs) if (r.target.classList?.contains('smap-here')) return mapList(r.target).catch(() => {}); })
      .observe(box, { childList: true, subtree: true });
  }
  // A location arriving or removed (site.js fires ebtn:loc: Near me, a map, a chain panel, "Forget my location", the X
  // on the location chip, another tab): distances are drawn or taken away everywhere. The banner is redrawn too.
  const top = document.getElementById('near-top');
  let had = !!loc();
  const resync = soon(() => {
    const now = !!loc();
    if (now === had && now) return;
    had = now;
    page().catch(() => {});
    for (const el of document.querySelectorAll('#my-stores, #my-stores-home')) { if (now) mine(el).catch(() => {}); else clear(el); }
    if (!now) {
      if (sbody) clear(sbody);
      document.querySelectorAll('.dist, [data-dist], .dist-note[data-x]').forEach((el) => el.remove());
    }
  });
  window.addEventListener('ebtn:loc', resync);
  if (top) new MutationObserver(resync).observe(top, { childList: true });
  if (had) page().catch(() => {});
  if (sbody) sheet().catch(() => {});
  for (const here of document.querySelectorAll('.smap-here')) mapList(here).catch(() => {});
  return { mine };
}

