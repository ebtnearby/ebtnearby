// EBTNearby client script. Plain JS, no libraries. Every page works without it (store lists are plain HTML).
// It adds: the bottom search bar and sheet (ZIP / city search, near me), the closest-by-type banner, the store
// pop-up (details, directions, save, report), type filters, My stores, share and print.
// Privacy: the location never leaves the browser. Lookups read static JSON files. The location is rounded
// (about 100 m) and kept on the device (localStorage `ebtn-loc`, 30 days, the X on the location chip removes it).
// Saved stores stay in localStorage.
// Analytics: track() hands events to the light GA4 sender (ga.js, window.ebtnTrack), which applies the consent
// rules and masks every string (card-like numbers, emails, phones). Near-me results never send a store's
// details or any distance-free position; only counts and the nearest county. Events: CLAUDE.md "Analytics events".
(() => {
  'use strict';
  const TYPES = {
    SM: 'Supermarket', SS: 'Super store', GR: 'Grocery store', FM: 'Farmers market or farm',
    SP: 'Specialty store', CV: 'Convenience store', RM: 'Restaurant Meals Program', OT: 'Other retailer',
  };
  const RANK = { SM: 0, GR: 1, SS: 2, FM: 3, SP: 4, RM: 5, CV: 6, OT: 7 };
  // SNAP incentive programs (extra money for fruits and vegetables). Same wording as html.mjs incentiveNote().
  const INC = { GusNIP: 'GusNIP', Waiver: 'a SNAP waiver program' };
  const LEAF = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M5 19C5 10 11 5 20 4c0 9-5 15-14 15zM5 19l7-7"/></svg>';
  const incNote = (s) => `This store is in a SNAP incentive program (${INC[s.inc] || s.inc}${s.g ? `, run by ${s.g}` : ''}). Ask at the register how it works here.`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n).toLocaleString('en-US');
  const $ = (id) => document.getElementById(id);
  // Every event goes through window.track (set by ga.js; consent and masking live there). No-op when GA4 is off.
  const track = (en, p) => { try { if (typeof window.track === 'function') window.track(en, p); } catch { /* never breaks the page */ } };
  // Store facts for events. In near-me results (sheet "Near you", the closest-by-type banner) only the type is sent.
  const stateOf = (json) => ((String(json || '').match(/^\/data\/([a-z]{2})\//) || [])[1] || '').toUpperCase() || undefined;
  const storeInfo = (el, id, t, json) => {
    const near = !!(window.ebtnNear && window.ebtnNear(el));
    return near ? { store_type: t, near_me: true } : { store_type: t, record_id: id ? String(id) : undefined, state: stateOf(json) };
  };
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  // ---- saved location (CLAUDE.md "Saved location"): localStorage ebtn-loc { lat, lon, at, place? }, rounded,
  // 30 days, one store for every script, never sent. Changes fire ebtn:loc on window.
  // loc-store start (run in node:vm by client.test.mjs)
  const LOC_KEY = 'ebtn-loc', LOC_DAYS = 30;
  const round3 = (n) => Math.round(Number(n) * 1000) / 1000;
  // null when broken or too old; no `at` = the old sessionStorage value, counted from now.
  function readLoc(raw, now) {
    let v = null;
    try { v = JSON.parse(raw); } catch { return null; }
    if (!v || typeof v !== 'object' || !Number.isFinite(+v.lat) || !Number.isFinite(+v.lon) || v.lat === null || v.lon === null) return null;
    const at = Number.isFinite(+v.at) && v.at !== null ? +v.at : now;
    if (now - at > LOC_DAYS * 864e5 || at - now > 864e5) return null;
    const out = { lat: round3(v.lat), lon: round3(v.lon), at };
    if (typeof v.place === 'string' && v.place) out.place = v.place.slice(0, 80);
    return out;
  }
  // loc-store end
  // The last "Closest to you" bar, kept beside the saved location so the inline script after #near-top
  // (html.mjs NEAR_TOP_FILL) draws it before first paint: no 80-146px jump when it arrives (owner 2026-12-25).
  const TOP_KEY = 'ebtn-near-top';
  const locFire = (v) => { try { window.dispatchEvent(new CustomEvent('ebtn:loc', { detail: v })); } catch { /* old browser */ } };
  const ebtnLoc = {
    get() {
      const now = Date.now();
      let raw = null;
      try { raw = localStorage.getItem(LOC_KEY); } catch { /* private mode */ }
      let v = raw == null ? null : readLoc(raw, now);
      if (raw != null && !v) { try { localStorage.removeItem(LOC_KEY); } catch { /* ignore */ } }
      if (!v) { // the old sessionStorage value: moved over once
        let old = null;
        try { old = sessionStorage.getItem(LOC_KEY); sessionStorage.removeItem(LOC_KEY); } catch { /* private mode */ }
        v = old == null ? null : readLoc(old, now);
        if (v) { try { localStorage.setItem(LOC_KEY, JSON.stringify(v)); } catch { /* private mode: lost after this page */ } }
      }
      return v;
    },
    set(lat, lon) {
      const v = { lat: round3(lat), lon: round3(lon), at: Date.now() };
      try { localStorage.setItem(LOC_KEY, JSON.stringify(v)); } catch { /* private mode */ }
      locFire(v);
      return v;
    },
    name(v, place) {
      const cur = ebtnLoc.get();
      if (!cur || !place || cur.lat !== v.lat || cur.lon !== v.lon || cur.place === place) return;
      cur.place = place;
      try { localStorage.setItem(LOC_KEY, JSON.stringify(cur)); } catch { /* private mode */ }
      locFire(cur);
    },
    clear() {
      try { localStorage.removeItem(LOC_KEY); localStorage.removeItem(TOP_KEY); sessionStorage.removeItem(LOC_KEY); } catch { /* ignore */ }
      locFire(null);
    },
  };
  window.ebtnLoc = ebtnLoc;
  window.addEventListener('storage', (e) => { if (e.key === LOC_KEY || e.key === null) locFire(ebtnLoc.get()); });

  // ------------------------------------------------------------ data
  const cache = new Map();
  // Store data and the 404 indexes live on the data site (data.ebtnearby.com), in the set this page was built with:
  // <html data-files>. Pages and JSON keep site paths (/data/...); only the fetch maps them.
  const FILES = document.documentElement.dataset.files || '/';
  const dataUrl = (u) => (/^\/(data|nf)\//.test(u) ? FILES + u.slice(1) : u);
  function getJSON(url) {
    if (!cache.has(url)) {
      cache.set(url, fetch(dataUrl(url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .catch((e) => { cache.delete(url); throw e; }));
    }
    return cache.get(url);
  }
  async function countyStores(url) {
    const d = await getJSON(url);
    return d.r.map((row) => { const o = Object.fromEntries(d.f.map((k, i) => [k, row[i]])); if (d.fm && d.fm[o.id]) o.fm = d.fm[o.id]; return o; });
  }
  // Farmers market directory details (county JSON `fm`, written by scripts/lib/markets.mjs): same text as html.mjs marketBlock().
  const FM_SRC = 'USDA farmers market directory, filled in by the market';
  const FM_OLD = 'May be out of date: check with the market before you go.';
  const fmListed = (fm) => `Listing last updated ${fm.d} (${FM_SRC}).`;
  const fmBlock = (fm) => (!fm ? '' : `<span class="fmx">${fm.h ? `<span><b>Market days:</b> ${esc(fm.h)}</span>` : ''}${fm.f ? `<span><b>Sells:</b> ${esc(fm.f)}</span>` : ''}<span class="fmd">${esc(fmListed(fm))}${fm.o ? ` <strong>${esc(FM_OLD)}</strong>` : ''}</span></span>`);
  const address = (s, st) => (s.p ? `${s.ci}, ${st}` : [s.a, s.ci, `${st} ${s.z}`.trim()].filter(Boolean).join(', '));
  function directions(s, st) {
    if (s.p) return '';
    const dest = s.a ? `${s.n}, ${address(s, st)}` : `${s.lat},${s.lon}`;
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
  }
  // The point and the street address, for the other map apps (last block of this file, "map app"). Home farms have no link.
  const dirData = (s, st) => `${s.lat != null ? ` data-ll="${esc(`${s.lat},${s.lon}`)}"` : ''}${s.a ? ` data-ad="${esc(address(s, st))}"` : ''}`;
  const NAV = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M21 3 3 10.5l7.5 3 3 7.5z"/></svg>';
  const BOOKMARK = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M6 3h12v18l-6-4.5L6 21z"/></svg>';
  const letter = (n) => (String(n).match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase();
  // Same card as the build's storeItem() in scripts/lib/html.mjs.
  function itemHTML(s, st, extra = '') {
    const dir = directions(s, st);
    return `<li data-id="${s.id}" data-t="${esc(s.t)}"><span class="av av-${esc(s.t)}" aria-hidden="true">${esc(letter(s.n))}</span>`
      + `<div class="si"><button type="button" class="sn">${esc(s.n)}</button>`
      + `<span class="ad">${esc(address(s, st))}${s.p ? ' <em>(small farm or home vendor: street address not shown)</em>' : ''}</span>`
      + (s.inc ? `<span class="tags"><span class="tt tt-${esc(s.t)}">${esc(TYPES[s.t] || '')}</span><span class="xp" title="${esc(incNote(s))}">${LEAF}Extra produce money</span></span>`
        : `<span class="tt tt-${esc(s.t)}">${esc(TYPES[s.t] || '')}</span>`)
      + `${fmBlock(s.fm)}${extra ? `<span class="seen">${esc(extra)}</span>` : ''}</div><div class="sa">`
      + (dir ? `<a class="dir" href="${esc(dir)}"${dirData(s, st)} target="_blank" rel="noopener nofollow">${NAV}<span class="lg">Directions</span><span class="sm">Get directions</span></a>` : '')
      + `<button type="button" class="bm" aria-pressed="${isSaved(s.id)}" aria-label="Save ${esc(s.n)} to My stores">${BOOKMARK}</button></div></li>`;
  }
  const miles = (a, b) => {
    const R = 3958.8, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  // Same as fmtMiles in near.js (client.test.mjs checks): "0.4 mi" under 10 miles, "12 mi" above.
  const fmtMi = (d) => { const t = Math.max(0.1, Math.round(d * 10) / 10); return t < 10 ? `${t.toFixed(1)} mi` : `${Math.round(d)} mi`; };

  // ------------------------------------------------------------ saved stores ("My stores")
  const SAVED = 'ebtn-saved';
  const saved = () => store.get(SAVED, []);
  const isSaved = (id) => saved().some((x) => x.id === id);
  // Saved-store count badge on the My stores links (header and phone tab bar). Big numbers show as 99+; the label says the real count.
  function syncCount() {
    const n = saved().length, show = n > 99 ? '99+' : String(n);
    document.querySelectorAll('.site-head nav a[href="/my-stores/"], .tabbar a[href="/my-stores/"]').forEach((a) => {
      let b = a.querySelector('.count');
      if (!n) { if (b) b.remove(); a.removeAttribute('aria-label'); return; }
      if (!b) { b = document.createElement('span'); b.className = 'count'; b.setAttribute('aria-hidden', 'true'); a.appendChild(b); }
      b.textContent = show; b.classList.toggle('wide', show.length > 1);
      a.setAttribute('aria-label', `My stores, ${n} saved`);
    });
  }
  syncCount();
  window.addEventListener('storage', (e) => { if (e.key === SAVED) syncCount(); });
  function toggleSaved(entry) {
    const list = saved();
    const i = list.findIndex((x) => x.id === entry.id);
    if (i >= 0) list.splice(i, 1); else list.unshift(entry);
    store.set(SAVED, list.slice(0, 50));
    syncCount();
    return i < 0;
  }
  async function renderSaved(el, { compact = false } = {}) {
    const list = saved();
    if (!list.length) {
      el.innerHTML = compact ? '' : '<p class="empty">No saved stores yet. Tap a store name, then Save to My stores.</p>';
      return;
    }
    el.innerHTML = `${compact ? '<h2>My stores</h2>' : ''}<ul class="stores">${list.map((x) => `<li data-saved="${x.id}"><span class="av av-${esc(x.t)}" aria-hidden="true">${esc(letter(x.n))}</span><div class="si"><a class="sn" href="${esc(x.url)}">${esc(x.n)}</a><span class="ad">${esc(x.ad)}</span><span class="tt tt-${esc(x.t)}">${esc(TYPES[x.t] || '')}</span><span class="seen">Checking the latest USDA list…</span></div></li>`).join('')}</ul>`;
    for (const x of list) {
      const li = el.querySelector(`li[data-saved="${x.id}"]`);
      try {
        // Still listed: the same card as every store list (Directions, pop-up, Saved toggle). Gone: a Remove button.
        const data = await getJSON(x.json);
        const s = (await countyStores(x.json)).find((r) => r.id === x.id);
        if (s) {
          li.outerHTML = itemHTML(s, data.st, 'Still in USDA\'s latest SNAP list').replace('<li ', `<li data-saved="${x.id}" data-json="${esc(x.json)}" `);
        } else {
          li.querySelector('.seen').textContent = 'No longer accepts SNAP: not in USDA\'s latest list';
          li.classList.add('gone');
          li.dataset.id = x.id;
          li.dataset.json = x.json;
          li.insertAdjacentHTML('beforeend', `<div class="sa"><button type="button" class="bm" aria-pressed="true" aria-label="Remove ${esc(x.n)} from My stores">${BOOKMARK}</button></div>`);
        }
      } catch {
        li.querySelector('.seen').textContent = '';
      }
    }
  }
  // 'ebtn:saved' tells the last block (distances, stop dates, nearest alternatives) that the check is done.
  const savedDone = (el) => el.dispatchEvent(new CustomEvent('ebtn:saved', { bubbles: true }));
  if ($('my-stores')) renderSaved($('my-stores')).then(() => { track('my_stores_view', { saved: saved().length, gone: document.querySelectorAll('#my-stores li.gone').length }); savedDone($('my-stores')); });
  if ($('my-stores-home')) renderSaved($('my-stores-home'), { compact: true }).then(() => savedDone($('my-stores-home')));

  // ------------------------------------------------------------ bookmark on each store card
  const syncMarks = () => {
    const ids = new Set(saved().map((x) => x.id));
    for (const b of document.querySelectorAll('li[data-id] .bm')) {
      const on = ids.has(Number(b.closest('li').dataset.id));
      b.setAttribute('aria-pressed', String(on));
    }
  };
  syncMarks();
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('.bm');
    if (!b) return;
    const li = b.closest('li[data-id]'), holder = li && li.closest('[data-json]');
    if (!holder) return;
    const id = Number(li.dataset.id);
    const info = { via: 'card', ...storeInfo(b, id, li.dataset.t, holder.dataset.json) };
    if (isSaved(id)) { toggleSaved({ id }); syncMarks(); track('store_unsave', { ...info, saved_count: saved().length }); return; }
    try {
      const data = await getJSON(holder.dataset.json);
      const s = (await countyStores(holder.dataset.json)).find((x) => x.id === id);
      if (!s) return;
      toggleSaved({ id: s.id, n: s.n, t: s.t, ad: address(s, data.st), json: holder.dataset.json, url: data.url });
      syncMarks();
      track('store_save', { ...info, saved_count: saved().length });
    } catch { /* offline: nothing saved */ }
  });

  // Directions (cards, banner, pop-up): which store kind, from where and which map app; the maps address is never sent.
  // The map app block (end of this file, window.ebtnMapApp) picks the app: the saved one, or it asks first. It calls
  // go(app) once the visitor is on the way (not when they cancel the chooser).
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a.dir, a.act.primary');
    if (!a) return;
    const li = a.closest('[data-id]'), holder = li && li.closest('[data-json]');
    const inPop = !!a.closest('#store-pop');
    const id = inPop ? Number(pop.dataset.id) : li && Number(li.dataset.id);
    const t = inPop ? pop.dataset.t : li && li.dataset.t;
    const info = { via: inPop ? 'popup' : 'card', click_area: window.ebtnArea ? window.ebtnArea(a) : undefined,
      ...(inPop && pop.dataset.near ? { store_type: t, near_me: true } : storeInfo(a, id, t, inPop ? pop.dataset.json : holder && holder.dataset.json)) };
    const go = (app) => track('directions_click', { ...info, app });
    if (window.ebtnMapApp) window.ebtnMapApp.open(a, e, go, info.via); else go('google');
  });

  // ------------------------------------------------------------ store pop-up
  const pop = $('store-pop');
  const REPORTED = 'ebtn-reported';
  const canReport = () => typeof window.ebtnTrack === 'function';
  let popAt = 0, popInfo = null;
  if (pop) pop.addEventListener('close', () => { if (popInfo) track('store_popup_close', { ...popInfo, seconds: Math.round((Date.now() - popAt) / 1000) }); popInfo = null; });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button.sn');
    if (!btn || !pop) return;
    const li = btn.closest('[data-id]');
    const holder = li && li.closest('[data-json]');
    if (!li || !holder) return;
    openStore(holder.dataset.json, Number(li.dataset.id), btn.textContent, { el: btn, t: li.dataset.t, via: 'list' });
  });
  // Opens the pop-up for one store of a county file: store names in lists (el = the name button), and map pins
  // in map.js (no el; via 'map_pin'). The type comes from the list item, or from the store record once loaded.
  async function openStore(json, id, name, { el = null, t = '', via = 'map_pin' } = {}) {
    const holder = { dataset: { json } };
    const info = el ? storeInfo(el, id, t, json) : { record_id: String(id), state: stateOf(json) };
    Object.assign(pop.dataset, { id, t, json, near: info.near_me ? '1' : '' });
    popAt = Date.now(); popInfo = info;
    const body = pop.querySelector('.pop-body');
    body.innerHTML = `<div class="grabber" aria-hidden="true"></div><h2 id="pop-title">${esc(name)}</h2><p>Loading details…</p>`;
    if (!pop.open) { if (typeof pop.showModal === 'function') pop.showModal(); else pop.setAttribute('open', ''); }
    try {
      const data = await getJSON(holder.dataset.json);
      const st = data.st;
      const s = (await countyStores(holder.dataset.json)).find((x) => x.id === id);
      if (!s) throw new Error('not found');
      if (!info.store_type) { info.store_type = s.t; pop.dataset.t = s.t; }
      track('store_popup_open', { ...info, found: true, via, click_area: el && window.ebtnArea ? window.ebtnArea(el) : 'map' });
      const dir = directions(s, st);
      const rows = [
        ['Type', TYPES[s.t]],
        ['Address', s.p ? `${s.ci}, ${data.county}, ${st} (small farm or home vendor: street address not shown)` : `${address(s, st)}${s.z4 ? `-${s.z4}` : ''}`],
        ['County', data.county],
        s.inc ? ['Extra produce money', incNote(s)] : null,
        s.fm && s.fm.h ? ['Market days', s.fm.h] : null,
        s.fm && s.fm.f ? ['Sells', s.fm.f] : null,
        s.fm && s.fm.e ? ['EBT at the market', s.fm.e] : null,
        ['Retailer record', String(s.id)],
      ].filter(Boolean);
      const entry = { id: s.id, n: s.n, t: s.t, ad: address(s, st), json: holder.dataset.json, url: data.url };
      const reported = store.get(REPORTED, []).includes(s.id);
      body.innerHTML = `<div class="grabber" aria-hidden="true"></div><h2 id="pop-title">${esc(s.n)}</h2>`
        + `<dl class="group">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
        + (s.fm ? `<p class="fmd">${esc(fmListed(s.fm))}${s.fm.o ? ` <strong>${esc(FM_OLD)}</strong>` : ''} <a href="https://www.usdalocalfoodportal.com/fe/flisting/?lid=${encodeURIComponent(s.fm.l)}&amp;directory_type=farmersmarket" target="_blank" rel="noopener nofollow">See the listing</a></p>` : '')
        + (s.lat != null && !s.p ? '<div class="pop-map"><button type="button" class="pop-map-open">Show on a map</button></div>' : '')
        + '<div class="actions">'
        + (dir ? `<a class="act primary" href="${esc(dir)}"${dirData(s, st)} target="_blank" rel="noopener nofollow">Get directions</a>` : '')
        + `<button type="button" class="act save-store" aria-pressed="${isSaved(s.id)}">${isSaved(s.id) ? 'Saved to My stores' : 'Save to My stores'}</button>`
        + '</div>'
        + (dir ? '<p class="mapapp-line" hidden></p>' : '')
        + '<p class="confirm"><strong>Call the store to confirm</strong> it still takes EBT before you go.</p>'
        + (canReport() ? `<div class="report">${reported ? '<p class="note">Thanks, you reported this store.</p>'
          : `<button type="button" class="linkish report-open">Report a problem with this store</button><div class="report-pick" hidden><p class="note">What is wrong? Only the store number and the reason you pick are sent.</p>${[
            ['closed', 'Store is closed'], ['no_ebt', 'Does not take EBT'], ['wrong_address', 'Wrong address'], ['wrong_type', 'Wrong store type'],
          ].map(([k, v]) => `<button type="button" class="act report-reason" data-reason="${k}">${v}</button>`).join('')}</div>`}</div>` : '')
        + `<p><a href="${esc(data.url)}">All stores in ${esc(data.county)}</a></p>`;
      if (window.ebtnMapApp) window.ebtnMapApp.paint(body);
      body.querySelector('.save-store').addEventListener('click', (ev) => {
        const on = toggleSaved(entry);
        track(on ? 'store_save' : 'store_unsave', { via: 'popup', ...info, saved_count: saved().length });
        ev.currentTarget.setAttribute('aria-pressed', String(on));
        ev.currentTarget.textContent = on ? 'Saved to My stores' : 'Save to My stores';
        syncMarks();
      });
      body.querySelector('.report-open')?.addEventListener('click', (ev) => { ev.currentTarget.hidden = true; body.querySelector('.report-pick').hidden = false; track('report_open', { record_id: String(s.id), state: st }); });
      for (const b of body.querySelectorAll('.report-reason')) {
        b.addEventListener('click', () => {
          track('report_store', { record_id: String(s.id), state: st, reason: b.dataset.reason });
          store.set(REPORTED, [...store.get(REPORTED, []), s.id].slice(-200));
          body.querySelector('.report').innerHTML = '<p class="note" role="status">Thanks, reported. We check reports against the next USDA update.</p>';
        });
      }
      // Store map: on tap, or at once when Leaflet is already loaded (the visitor opened a map on this page).
      const pm = body.querySelector('.pop-map');
      if (pm) {
        const show = () => loadMap().then((m) => m.storeMap(pm, s, mapApi)).catch(() => { pm.textContent = 'The map could not load. Use Get directions.'; });
        if (window.L) show(); else pm.querySelector('button').addEventListener('click', show);
      }
    } catch {
      track('store_popup_open', { ...info, found: false, via });
      body.insertAdjacentHTML('beforeend', '<p>Details could not load. The address on the page is current as of the last USDA update.</p>');
    }
  }
  if (pop) pop.addEventListener('click', (e) => { if (e.target === pop) pop.close(); });

  // ------------------------------------------------------------ maps (assets/js/map.js, loaded only on tap)
  // Nothing map-related loads with the page: no Leaflet, no tiles. "Show these stores on a map" (.smap) and the
  // pop-up's "Show on a map" import map.js, which loads the self-hosted Leaflet. Location stays in the browser.
  const ASSET_V = ((document.currentScript && document.currentScript.src) || '').split('v=')[1] || '';
  let mapMod = null;
  const loadMap = () => (mapMod ||= import(`/assets/js/map.js?v=${ASSET_V}`).catch((e) => { mapMod = null; throw e; }));
  // GA4: map_open { where: county|city|zip|store, stores }, map_pin_click { type }, through track() above. Never a location.
  const mapApi = { openStore, getJSON, countyStores, itemHTML, miles, esc, num, TYPES, RANK, track, loc: () => ebtnLoc.get(), setLoc: (lat, lon) => ebtnLoc.set(lat, lon),
    nearby: (me) => nearbyStores(me), refreshLoc: (have, force) => refreshLoc(have, force) };
  window.ebtnApi = mapApi; // also for the distance / changes / text size block at the end of this file
  for (const box of document.querySelectorAll('.smap')) {
    box.hidden = false;
    const b = box.querySelector('.smap-open');
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-expanded') === 'true') { loadMap().then((m) => m.closePlaceMap(box)); return; }
      b.disabled = true;
      b.querySelector('span').textContent = 'Loading the map…';
      loadMap().then((m) => m.openPlaceMap(box, mapApi)).catch(() => {
        b.disabled = false;
        b.querySelector('span').textContent = 'The map could not load. Try again';
      });
    });
  }

  // ------------------------------------------------------------ type filters (remembered)
  // The type chips pick one type (remembered in ebtn-type). The "Extra produce money" chip (only on lists with an
  // incentive store) is a toggle on top of that: both apply (a supermarket AND in an incentive program). "All"
  // clears both. The incentive toggle is never remembered: most lists have no such store.
  const TYPE_KEY = 'ebtn-type';
  for (const bar of document.querySelectorAll('.filters')) {
    bar.hidden = false;
    const incBtn = bar.querySelector('button[data-inc]');
    const scope = bar.parentElement;
    let none = null;
    const apply = (t, inc) => {
      const b = bar.querySelector(`button[data-t="${t}"]`) || bar.querySelector('button[data-t=""]');
      for (const x of bar.querySelectorAll('button[data-t]')) x.setAttribute('aria-pressed', String(x === b));
      if (incBtn) incBtn.setAttribute('aria-pressed', String(!!inc));
      let shown = 0;
      for (const li of scope.querySelectorAll('.stores li')) {
        li.hidden = (!!b.dataset.t && li.dataset.t !== b.dataset.t) || (!!inc && !li.querySelector('.xp'));
        if (!li.hidden) shown++;
      }
      for (const h of scope.querySelectorAll('.list h3')) {
        const ul = h.nextElementSibling;
        if (ul && ul.matches('.stores')) h.hidden = ![...ul.children].some((li) => !li.hidden);
      }
      if (incBtn) {
        if (!none) { none = document.createElement('p'); none.className = 'note f-none'; none.setAttribute('role', 'status'); bar.after(none); }
        none.hidden = !inc || shown > 0;
        none.textContent = inc && !shown ? 'No store of this type in this list is in a SNAP incentive program. Tap All to see every store.' : '';
      }
      return shown;
    };
    apply(store.get(TYPE_KEY, ''), false);
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-t], button[data-inc]');
      if (!b) return;
      const cur = bar.querySelector('button[data-t][aria-pressed="true"]');
      let t = cur ? cur.dataset.t : '', inc = incBtn ? incBtn.getAttribute('aria-pressed') === 'true' : false;
      if (b === incBtn) inc = !inc;
      else { t = b.dataset.t; if (!t) inc = false; store.set(TYPE_KEY, t); }
      const shown = apply(t, inc);
      track('filter_select', { store_type: t || 'all', incentive: inc, shown });
    });
  }

  // ------------------------------------------------------------ home: pick a kind of store, then a state
  const kindData = $('kind-data');
  if (kindData) {
    const data = JSON.parse(kindData.textContent);
    const box = document.querySelector('.mapbox');
    const NAMES = { '': 'All stores that take EBT', SM: 'Supermarkets', SS: 'Super stores', GR: 'Grocery stores', FM: 'Farmers markets', SP: 'Specialty stores', CV: 'Convenience stores', RM: 'Restaurant Meals Program', ON: 'Stores that take EBT online' };
    const pick = (k) => {
      for (const b of document.querySelectorAll('.kind')) b.setAttribute('aria-pressed', String(b.dataset.kind === k));
      box.querySelector('.kind-name').textContent = NAMES[k];
      const val = (st) => (k ? data[st][k] : [data[st][''], data[st].u]);
      for (const a of box.querySelectorAll('.tl')) {
        const [n, url] = val(a.dataset.st);
        a.href = url;
        a.title = `${data[a.dataset.st].n}: ${num(n)} ${k ? (k === 'RM' ? 'Restaurant Meals Program restaurants' : k === 'ON' ? 'stores take EBT online' : NAMES[k].toLowerCase()) : 'stores'}`;
        a.classList.toggle('none', !n);
      }
      const top = Object.keys(data).map((st) => [st, ...val(st)]).sort((x, y) => y[1] - x[1]).slice(0, 5);
      box.querySelector('.toplist').innerHTML = top.map(([st, n, url], i) =>
        `<li><a href="${esc(url)}"><span>${esc(data[st].n)}</span><b${i ? '' : ' class="hl"'}>${num(n)}</b></a></li>`).join('');
      const foot = box.querySelector('.map-foot');
      if (foot) { foot.querySelector('b').textContent = num(top[0][1]); foot.firstChild.textContent = `Most: ${data[top[0][0]].n} `; }
    };
    // After a pick, bring the tile map fully into view when it is cut off at the bottom (phones, short screens),
    // without pushing the picked card off the top. Smooth unless reduced motion.
    const showMap = () => {
      const m = box.querySelector('.tilemap').getBoundingClientRect();
      const cover = [...document.querySelectorAll('.tabbar, .sbar')].reduce((h, el) => (getComputedStyle(el).display !== 'none' ? Math.max(h, el.offsetHeight) : h), 0);
      const limit = innerHeight - cover - 8;
      const head = box.parentElement.querySelector('h2').getBoundingClientRect(), end = box.getBoundingClientRect().bottom;
      // The whole block (heading, cards, map card) fits: line the heading up with the top if any of it is cut off.
      // Otherwise bring the tiles into view without pushing the picked card off the top.
      const by = end - head.top <= limit - 4
        ? (head.top < -1 || end > limit ? head.top - 4 : 0)
        : Math.max(0, Math.min(m.bottom - limit, document.querySelector('.kind[aria-pressed="true"]').getBoundingClientRect().top - 8));
      if (by) scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    document.addEventListener('click', (e) => {
      const b = e.target.closest('.kind');
      if (b) { pick(b.dataset.kind); track('kind_pick', { kind: b.dataset.kind || 'all' }); showMap(); }
      if (e.target.closest('[data-open-states]')) { const d = document.querySelector('.allstates'); d.open = true; e.preventDefault(); d.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    });
  }

  // ------------------------------------------------------------ home: state tile tooltips (assets/js/statemap.js)
  // Imported only on the home page, after load; the wave and the texture are CSS (end of site.css).
  if (document.querySelector('.tilemap') && $('kind-data')) {
    import(`/assets/js/statemap.js?v=${ASSET_V}`).then((m) => m.init()).catch(() => { /* the tiles still link to each state */ });
  }

  // ------------------------------------------------------------ scroll to top / bottom
  // Only on pages longer than two screens. Up shows once you have scrolled down, down while there is more below.
  const toTop = $('to-top'), toEnd = $('to-end');
  if (toTop && toEnd) {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const go = (top) => window.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
    const pct = () => Math.round(100 * (window.scrollY + window.innerHeight) / document.documentElement.scrollHeight);
    toTop.addEventListener('click', () => { track('page_jump', { dir: 'top', from_pct: pct() }); go(0); });
    toEnd.addEventListener('click', () => { track('page_jump', { dir: 'bottom', from_pct: pct() }); go(document.documentElement.scrollHeight); });
    let raf = 0;
    const update = () => {
      raf = 0;
      const y = window.scrollY, h = window.innerHeight, max = document.documentElement.scrollHeight - h;
      const long = max > h;
      toTop.hidden = !long || y < h * 0.6;
      toEnd.hidden = !long || y > max - h * 0.6;
    };
    window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  // ------------------------------------------------------------ share and print
  const tools = document.querySelector('.tools');
  if (tools) {
    tools.hidden = false;
    tools.querySelector('.tool-print').addEventListener('click', () => window.print());
    tools.querySelector('.tool-share').addEventListener('click', async (e) => {
      const url = `${location.origin}${location.pathname}?utm_source=share`;
      const title = document.querySelector('h1')?.textContent || document.title;
      if (navigator.share) {
        try { await navigator.share({ title, text: title, url }); track('share', { method: 'web_share', outcome: 'shared' }); } catch { track('share', { method: 'web_share', outcome: 'cancelled' }); }
        return;
      }
      try { await navigator.clipboard.writeText(url); e.target.textContent = 'Link copied'; track('share', { method: 'clipboard', outcome: 'copied' }); } catch { prompt('Copy this link', url); track('share', { method: 'prompt', outcome: 'shown' }); }
    });
  }

  // ------------------------------------------------------------ bottom bar + sheet
  const sheet = $('sheet'), scrim = $('scrim'), sbody = $('sheet-body'), stitle = $('sheet-title');
  const form = $('search'), q = $('q'), goBtn = $('near-go'), top = $('near-top');
  if (!form || !sheet) return;
  document.body.classList.add('js');
  if (!('geolocation' in navigator)) goBtn.hidden = true;
  // Tab bar "Search": back to the search card and open it.
  for (const a of document.querySelectorAll('[data-focus-search]')) {
    a.addEventListener('click', (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); q.focus({ preventScroll: true }); });
  }

  const SHEETS = { Search: 'search', 'Near you': 'near_me', Menu: 'menu', 'Get the app': 'app' };
  const sheetName = (t = stitle.textContent) => SHEETS[t] || (/^ZIP /.test(t) ? 'zip' : 'other');
  let searched = false;
  function openSheet(title) {
    const was = sheet.hidden ? '' : sheetName();
    stitle.textContent = title;
    if (sheetName() !== was) track('sheet_open', { sheet: sheetName() });
    document.body.classList.toggle('sheet-open', sheetName() === 'search');
    if (sheet.hidden) {
      sheet.hidden = false; scrim.hidden = false;
      requestAnimationFrame(() => { sheet.classList.add('open'); scrim.classList.add('open'); });
    }
  }
  function closeSheet(how) {
    if (!sheet.hidden && typeof how === 'string') {
      track('sheet_close', { sheet: sheetName(), how });
      if (sheetName() === 'search' && q.value.trim() && !searched) track('search_abandon', { search_term: q.value, suggestions: picks.length });
    }
    sheet.classList.remove('open'); scrim.classList.remove('open');
    document.body.classList.remove('sheet-open');
    sheet.style.transform = '';
    setTimeout(() => { if (!sheet.classList.contains('open')) { sheet.hidden = true; scrim.hidden = true; } }, 320);
    q.blur();
  }
  sheet.querySelector('.sheet-done').addEventListener('click', () => closeSheet('done'));
  scrim.addEventListener('click', () => closeSheet('scrim'));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet('escape'); });
  // Drag the grabber or header down to dismiss, like an iOS sheet.
  let dragY = null;
  const head = sheet.querySelector('.sheet-head'), grab = sheet.querySelector('.grabber');
  for (const el of [head, grab]) {
    el.addEventListener('touchstart', (e) => { dragY = e.touches[0].clientY; sheet.style.transition = 'none'; }, { passive: true });
    el.addEventListener('touchmove', (e) => { if (dragY == null) return; const d = Math.max(0, e.touches[0].clientY - dragY); sheet.style.transform = `translateY(${d}px)`; }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (dragY == null) return;
      const d = e.changedTouches[0].clientY - dragY;
      sheet.style.transition = ''; dragY = null;
      if (d > 90) closeSheet('drag'); else sheet.style.transform = '';
    });
  }
  for (const b of document.querySelectorAll('[data-open-search]')) { b.hidden = false; b.addEventListener('click', () => q.focus()); }

  // ---- search
  let places = null, picks = [], active = -1;
  const loadPlaces = () => (places ||= getJSON('/data/places.json').then((d) => [
    ...d.t.map(([name, st, url, n]) => ({ label: `${name}, ${st}`, sub: 'City', url, n })),
    ...d.c.map(([label, st, url, n]) => ({ label: `${label}, ${st}`, sub: 'County', url, n })),
    ...d.s.map(([, name, url, n]) => ({ label: name, sub: 'State', url, n })),
  ]));
  const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const chevron = '<svg class="chev" viewBox="0 0 8 14" width="8" height="14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function startScreen() {
    const n = saved().length;
    sbody.innerHTML = '<ul class="group rows">'
      + (goBtn.hidden ? '' : `<li><button type="button" class="row" data-act="near"><span class="ico loc"></span><span class="grow">Stores near me<small>Uses your location on this phone only</small></span>${chevron}</button></li>`)
      + (n ? `<li><a class="row" href="/my-stores/"><span class="ico star"></span><span class="grow">My stores<small>${n} saved</small></span>${chevron}</a></li>` : '')
      + '</ul><p class="hint">Type a 5-digit ZIP code, or the first letters of a city or county.</p>';
  }
  async function suggest() {
    const v = norm(q.value);
    active = -1;
    if (!v) { startScreen(); return; }
    if (/^\d+$/.test(v)) {
      sbody.innerHTML = v.length < 5 ? '<p class="hint">Keep typing: ZIP codes have 5 digits.</p>'
        : `<ul class="group rows"><li><button type="button" class="row" data-act="zip"><span class="grow">Stores in ZIP ${esc(v)}</span>${chevron}</button></li></ul>`;
      return;
    }
    const all = await loadPlaces();
    const [word, stHint] = v.split(/ (?=[a-z]{2}$)/);
    picks = all.map((p) => {
      const n = norm(p.label);
      let score = n.startsWith(v) ? 3 : n.startsWith(word) ? 2 : n.split(' ').some((w) => w.startsWith(v)) ? 1 : n.includes(v) ? 0.5 : 0;
      if (score && stHint && !n.endsWith(` ${stHint}`) && word !== v) score = 0.4;
      return { p, score };
    }).filter((x) => x.score).sort((a, b) => b.score - a.score || b.p.n - a.p.n).slice(0, 10).map((x) => x.p);
    sbody.innerHTML = picks.length
      ? `<ul class="group rows" role="listbox">${picks.map((p, i) => `<li><a class="row" role="option" id="opt${i}" href="${esc(p.url)}"><span class="grow">${esc(p.label)}<small>${esc(p.sub)} · ${num(p.n)} stores</small></span>${chevron}</a></li>`).join('')}</ul>`
      : `<p class="hint">No city or county matches “${esc(q.value)}”. Check the spelling, or try a ZIP code.</p>`;
  }
  q.addEventListener('focus', () => { openSheet('Search'); loadPlaces(); suggest(); });
  q.addEventListener('input', () => { openSheet('Search'); suggest(); });
  q.addEventListener('keydown', (e) => {
    const rows = [...sbody.querySelectorAll('a.row[role="option"]')];
    if (!rows.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
      rows.forEach((r, i) => r.setAttribute('aria-selected', String(i === active)));
      q.setAttribute('aria-activedescendant', `opt${active}`);
      e.preventDefault();
    }
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = q.value.trim();
    searched = true;
    if (/^\d{5}$/.test(v)) return zipSearch(v, 'submit');
    if (active >= 0 && picks[active]) { track('search_select', { search_term: v, position: active + 1, place_type: picks[active].sub, link_path: picks[active].url, via: 'keyboard' }); location.href = picks[active].url; return; }
    await suggest();
    track('search', { search_term: v, results: picks.length, outcome: picks.length ? 'place' : 'no_results', via: 'submit' });
    if (picks.length) location.href = picks[0].url;
  });
  sbody.addEventListener('click', (e) => {
    const opt = e.target.closest('a.row[role="option"]');
    if (opt) {
      const i = [...sbody.querySelectorAll('a.row[role="option"]')].indexOf(opt);
      searched = true;
      track('search_select', { search_term: q.value, position: i + 1, place_type: picks[i] && picks[i].sub, link_path: opt.getAttribute('href'), via: 'tap' });
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'near') locate('sheet_row');
    if (b.dataset.act === 'zip') { searched = true; zipSearch(norm(q.value), 'row'); }
    if (b.dataset.act === 'forget') forget('sheet');
    if (b.dataset.act === 'update') locate('update');
  });

  async function zipSearch(zip, via) {
    openSheet(`ZIP ${zip}`);
    q.blur();
    sbody.innerHTML = '<p class="hint">Searching…</p>';
    let m;
    try { m = (await getJSON(`/data/zip/${zip.slice(0, 2)}.json`))[zip]; } catch { m = null; }
    if (!m) { track('search', { search_term: zip, results: 0, outcome: 'no_results', via }); sbody.innerHTML = `<p class="hint">No stores that take EBT list ZIP code ${esc(zip)}. Try your city name, or Stores near me.</p>`; return; }
    const groups = await Promise.all(m.map(async ([json, url, label]) => {
      const data = await getJSON(json);
      return { json, url, label, st: data.st, stores: (await countyStores(json)).filter((s) => s.z === zip).sort((a, b) => RANK[a.t] - RANK[b.t] || a.n.localeCompare(b.n)) };
    }));
    const total = groups.reduce((n, g) => n + g.stores.length, 0);
    track('search', { search_term: zip, results: total, counties: groups.length, outcome: total ? 'zip' : 'no_results', via });
    sbody.innerHTML = `<p class="count">${num(total)} ${total === 1 ? 'store takes' : 'stores take'} EBT in ${esc(zip)}</p>`
      + groups.map((g) => `<ul class="stores" data-json="${esc(g.json)}">${g.stores.map((s) => itemHTML(s, g.st)).join('')}</ul><p><a href="${esc(g.url)}">All stores in ${esc(g.label)}</a></p>`).join('')
      + '<p class="confirm"><strong>Call the store to confirm</strong> it still takes EBT before you go.</p>';
  }

  // ---- near me
  const TOP_TYPES = ['SS', 'SM', 'GR', 'FM', 'RM', 'SP', 'CV'];
  const savedLoc = () => ebtnLoc.get();

  async function nearbyStores(me) {
    const counties = (await getJSON('/data/counties.json'))
      .map(([lat, lon, json, label, st, url]) => ({ json, label, st, url, d: miles(me, { lat, lon }) }))
      .sort((a, b) => a.d - b.d).slice(0, 4);
    if (!counties.length || counties[0].d > 150) return { counties, found: [] };
    ebtnLoc.name(me, `${counties[0].label}, ${counties[0].st}`); // for the location chip, on the device only
    const found = [];
    for (const c of counties) {
      for (const s of await countyStores(c.json)) if (s.lat != null) found.push({ s, st: c.st, json: c.json, d: miles(me, s) });
    }
    return { counties, found: found.sort((a, b) => a.d - b.d) };
  }
  function banner(found, me) {
    if (!top) return;
    const chips = TOP_TYPES.map((t) => found.find((x) => x.s.t === t && x.d <= 30)).filter(Boolean);
    top.innerHTML = '<div class="wrap"><span class="near-top-h">Closest to you</span>' + chips.map((x) =>
      `<span class="chip" data-json="${esc(x.json)}" data-id="${x.s.id}"><b>${esc(TYPES[x.s.t])}</b> <button type="button" class="sn">${esc(x.s.n)}</button> <span class="mi">${fmtMi(x.d)}</span></span>`).join('') + '</div>';
    top.hidden = !chips.length;
    const cur = ebtnLoc.get(); // keep it only for the saved point, on this device (no place, no store id leaves it)
    if (cur && me && cur.lat === me.lat && cur.lon === me.lon) {
      try { localStorage.setItem(TOP_KEY, JSON.stringify({ lat: cur.lat, lon: cur.lon, h: chips.length ? top.innerHTML : '' })); } catch { /* private mode */ }
    }
  }
  let nearSeq = 0;
  async function showNear(me, { quiet = false } = {}) {
    const seq = quiet ? nearSeq : ++nearSeq;
    if (!quiet) { openSheet('Near you'); sbody.innerHTML = '<p class="hint">Finding stores near you…</p>'; }
    const { counties, found } = await nearbyStores(me);
    if (!quiet && seq !== nearSeq) return; // a newer point (a fresh position) is being drawn
    banner(found, me);
    // County level only: never the position, never a store.
    const c0 = counties[0], cached = !!me.cached;
    if (!quiet) track('near_me_result', { outcome: found.length ? 'found' : 'none', results: Math.min(found.length, 20), banner_types: top ? top.querySelectorAll('.chip').length : 0,
      nearest_state: found.length && c0 ? c0.st : undefined, nearest_county: found.length && c0 ? c0.url.split('/').filter(Boolean).pop() : undefined, cached });
    goBtn.classList.toggle('on', true);
    if (quiet) return;
    if (!found.length) { sbody.innerHTML = '<p class="hint">No stores on this site are near you yet. Try a ZIP code or city.</p>'; return; }
    const list = found.slice(0, 20);
    sbody.innerHTML = `<p class="count">${list.length} closest stores that take EBT</p><p class="dist-note">Distance is a straight line, not driving distance.</p>`
      + list.map((x) => `<ul class="stores" data-json="${esc(x.json)}">${itemHTML(x.s, x.st)}</ul>`).join('')
      + `<p><a href="${esc(counties[0].url)}">All stores in ${esc(counties[0].label)}, ${esc(counties[0].st)}</a></p>`
      + '<ul class="group rows">'
      + (me.cached ? '<li><button type="button" class="row" data-act="update"><span class="grow">Not where you are? Update my location<small>Asks your phone again</small></span></button></li>' : '')
      + '<li><button type="button" class="row danger" data-act="forget"><span class="grow">Forget my location</span></button></li></ul>';
  }
  // Can the browser give a position without showing a prompt? (Permissions API; unknown counts as no.)
  async function geoGranted() {
    try { return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch { return false; }
  }
  // An explicit Near me with a saved point: the saved point answers at once, then a fresh position is asked for
  // when the browser gives it without a prompt, or when force (the visitor asked again). Resolves the new saved
  // point (rounded by ebtnLoc.set) when the visitor is more than MOVED miles from the saved one, else null.
  // own: the caller draws the results itself (the ebtn:loc listener below skips them). Never rejects.
  const MOVED = 0.5;
  async function refreshLoc(have, force, own = false) {
    if (!('geolocation' in navigator) || (!force && !(await geoGranted()))) return null;
    const pos = await new Promise((res) => navigator.geolocation.getCurrentPosition(res, () => res(null), { maximumAge: 60000, timeout: 15000 }));
    if (!pos || miles(have, { lat: pos.coords.latitude, lon: pos.coords.longitude }) <= MOVED) return null;
    if (own) asking = true;
    const me = ebtnLoc.set(pos.coords.latitude, pos.coords.longitude);
    if (own) { asking = false; shown = me; }
    return me;
  }
  let taps = 0; // Near me taps on this page: a second one always asks the browser again

  function locate(via) {
    via = typeof via === 'string' ? via : 'button';
    const have = via === 'update' ? null : savedLoc(); // "Update my location": always a fresh position
    track('near_me_click', { via, cached: !!have });
    const again = taps++ > 0;
    if (have) {
      showNear({ ...have, cached: true });
      // The chip opens the saved point's results as they are; a Near me tap also checks where the visitor is now.
      if (via !== 'chip') {
        refreshLoc(have, again, true).then((me) => {
          if (!me) return;
          const open = !sheet.hidden && sheetName() === 'near_me';
          showNear(me, { quiet: !open }).catch(() => {});
        });
      }
      return;
    }
    openSheet('Near you');
    sbody.innerHTML = '<p class="hint">Asking your phone for your location… It stays on this device.</p>';
    navigator.geolocation.getCurrentPosition((pos) => {
      asking = true; const me = ebtnLoc.set(pos.coords.latitude, pos.coords.longitude); asking = false; shown = me;
      showNear(me).catch(() => { track('near_me_result', { outcome: 'load_failed' }); sbody.innerHTML = '<p class="hint">Stores could not load. Check your connection and try again.</p>'; });
    }, (err) => {
      track('near_me_result', { outcome: ['error', 'denied', 'unavailable', 'timeout'][err && err.code] || 'error' });
      sbody.innerHTML = '<p class="hint">Location is off or was not allowed. Type a ZIP code or city in the search bar instead.</p>';
    }, { maximumAge: 600000, timeout: 15000 });
  }
  // "Forget my location" and the chip's X; near.js, maps and chain panels follow ebtn:loc.
  function forget(via) {
    track('near_me_forget', { via });
    ebtnLoc.clear();
    if (!sheet.hidden && sheetName() === 'near_me') closeSheet('forget');
  }
  let shown = savedLoc(), asking = false;
  window.addEventListener('ebtn:loc', (e) => {
    const v = e.detail;
    if (asking) return; // locate() draws it
    if (!v) {
      shown = null;
      if (top) { top.hidden = true; top.innerHTML = ''; }
      goBtn.classList.remove('on');
      return;
    }
    // A location saved elsewhere (a map, a chain page): draw the banner for it.
    if (!shown || shown.lat !== v.lat || shown.lon !== v.lon) { shown = v; if (!goBtn.hidden) showNear(v, { quiet: true }).catch(() => {}); }
  });
  goBtn.addEventListener('click', () => locate('button'));
  window.ebtnNearMe = (via) => locate(via); // the location chip (sticky bar block below)
  window.ebtnForgetLoc = forget;

  // ---- get the app (PWA)
  // Every [data-get-app] button (sidebar card, menu sheet). Hidden once installed.
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let deferred = null;
  const hideApp = () => { document.body.classList.add('installed'); };
  if (standalone) hideApp();
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
  window.addEventListener('appinstalled', () => { hideApp(); deferred = null; track('app_installed', {}); });
  async function getApp(el) {
    const via = window.ebtnArea ? window.ebtnArea(el) : undefined;
    track('get_app_click', { via, method: deferred ? 'prompt' : ios ? 'ios_steps' : 'steps' });
    if (deferred) {
      deferred.prompt();
      const { outcome } = await deferred.userChoice;
      track('app_install_prompt', { outcome });
      if (outcome === 'accepted') hideApp();
      deferred = null;
      return;
    }
    openSheet('Get the app');
    sbody.innerHTML = '<p class="hint">Add EBTNearby to your Home Screen. It opens like an app, and the stores you viewed work with a weak signal. It is free and needs no account.</p>'
      + (ios ? '<ol class="steps"><li>Tap the <strong>Share</strong> button <svg viewBox="0 0 24 24" width="18" height="18" aria-label="Share icon" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg> in the browser toolbar.</li>'
        + '<li>Scroll down and tap <strong>Add to Home Screen</strong>.</li><li>Tap <strong>Add</strong>. EBTNearby appears on your Home Screen.</li></ol>'
        : '<ol class="steps"><li>Open your browser menu (the three dots or the menu button).</li><li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Confirm. EBTNearby appears with your other apps.</li></ol>');
  }
  document.addEventListener('click', (e) => { const g = e.target.closest('[data-get-app]'); if (g) getApp(g); });

  // ---- Email us ([data-email]: footer link, About page button). Spam-safe: the address is never in any page,
  // script or data file in plain form; it is put together from parts only when someone taps the link. The href
  // (/about/#contact) is the no-JS fallback, where a note says email needs JavaScript.
  const mailTo = () => ['mai', 'lto:', ['arti', 'vico', 'lab'].join(''), String.fromCharCode(64), ['gmail', 'com'].join('.'), '?subject=EBTNearby'].join('');
  document.addEventListener('click', (e) => { const m = e.target.closest('[data-email]'); if (!m) return; e.preventDefault(); location.href = mailTo(); });

  // ---- menu (phones): the header links plus Get app, as a sheet
  const menuBtn = document.querySelector('.menu-btn');
  if (menuBtn) {
    menuBtn.hidden = false;
    menuBtn.addEventListener('click', () => {
      track('menu_open', {});
      openSheet('Menu');
      const row = (href, label) => `<li><a class="row" href="${href}"><span class="grow">${label}</span>${chevron}</a></li>`;
      sbody.innerHTML = '<ul class="group rows">' + row('/', 'Home') + row('/#states', 'States') + row('/chains/', 'Chains that take EBT')
        + row('/my-stores/', 'My stores') + row('/ebt-card-safety/', 'Card safety') + row('/about/', 'About and privacy') + '</ul>'
        + `<ul class="group rows"><li><button type="button" class="row" data-map-app="menu"><span class="ico nav"></span><span class="grow">Map app for directions<small data-map-app-label>Ask each time</small></span>${chevron}</button></li></ul>`
        + (document.body.classList.contains('installed') ? '' : '<ul class="group rows"><li><button type="button" class="row" data-get-app><span class="ico app"></span><span class="grow">Get the app<small>Free, no account, works on a weak signal</small></span>' + chevron + '</button></li></ul>');
      if (window.ebtnMapApp) window.ebtnMapApp.paint(sbody);
    });
  }
  if (shown && !goBtn.hidden) showNear(shown, { quiet: true }).catch(() => {});

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const first = !navigator.serviceWorker.controller;
    navigator.serviceWorker.register('/sw.js').then((reg) => reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => { if (w.state === 'activated') track('sw_install', { kind: first ? 'first' : 'update' }); });
    })).catch(() => {});
  }
})();

// ============================================================ sticky search bar (computers and tablets, 2026-12-22)
// Owner: "we need some sticky footer search for the computer". From 641px up, once the page's own search card (or the
// home hero search) has scrolled out of view, the SAME form#search moves into a slim bar pinned to the bottom of the
// screen, and moves back when the card is in view again. Nothing is cloned: the site keeps exactly one form and one
// input #q (safety.mjs), and every listener above (sheet, suggestions, ZIP, near me) keeps working because it is the
// same element. A placeholder keeps the card's height, so nothing shifts. A field in use is never moved.
// Hidden on phones (the tab bar stays), while body.consent-open (cookie banner) and in print (CSS). "/" focuses the
// search. On list pages a "Show" button mirrors the page's type filter chips.
(() => {
  'use strict';
  const bar = document.getElementById('sbar'), form = document.getElementById('search'), q = document.getElementById('q');
  const sheet = document.getElementById('sheet'), body = document.body;
  if (!bar || !form || !q || !('IntersectionObserver' in window)) return;
  const wide = matchMedia('(min-width: 641px)');
  const inner = bar.querySelector('.sbar-in');
  // GA4, through the site's sender (ga.js, window.track; no-op when GA4 is off). Never the query text here:
  //   search_bar_open { via: 'sticky', how: 'click' | 'slash' }
  //   search_bar_use  { via: 'sticky', kind: 'submit' | 'pick' | 'near' | 'type', type? }
  const track = (name, params) => { try { if (typeof window.track === 'function') window.track(name, params); } catch { /* never break the page */ } };

  const slot = document.createElement('div');
  slot.className = 'sbar-slot';
  form.before(slot); slot.append(form);
  const dock = document.createElement('div');
  dock.className = 'sbar-dock';
  inner.append(dock);
  const docked = () => form.parentElement === dock;

  // ---- type picker: the page's own filter chips, as a menu that opens upward
  const chips = document.querySelector('.filters');
  if (chips) {
    const box = document.createElement('div');
    box.className = 'sbar-type';
    box.innerHTML = '<button type="button" class="sbar-type-btn" aria-haspopup="true" aria-expanded="false"><span>Show</span> <b></b></button><div class="sbar-menu" role="group" aria-label="Store types" hidden></div>';
    inner.append(box);
    const btn = box.firstChild, menu = box.lastChild;
    const label = () => {
      const on = chips.querySelector('button[data-t][aria-pressed="true"]') || chips.querySelector('button[data-t=""]');
      const inc = chips.querySelector('button[data-inc][aria-pressed="true"]');
      const type = on && on.dataset.t ? on.firstChild.textContent.trim() : 'All';
      btn.querySelector('b').textContent = inc ? (type === 'All' ? 'Extra produce money' : `${type}, extra produce money`) : type;
    };
    const close = (refocus) => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (refocus) btn.focus(); };
    const open = () => {
      menu.innerHTML = [...chips.querySelectorAll('button[data-t], button[data-inc]')].map((b) =>
        `<button type="button" ${b.hasAttribute('data-inc') ? 'data-inc class="f-inc"' : `data-t="${b.dataset.t}"`} aria-pressed="${b.getAttribute('aria-pressed') === 'true'}">${b.innerHTML}</button>`).join('');
      menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
      (menu.querySelector('[aria-pressed="true"]') || menu.firstChild).focus();
    };
    btn.addEventListener('click', () => (menu.hidden ? open() : close()));
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-t], button[data-inc]');
      if (!b) return;
      const inc = b.hasAttribute('data-inc');
      chips.querySelector(inc ? 'button[data-inc]' : `button[data-t="${b.dataset.t}"]`)?.click();
      label(); close(true);
      track('search_bar_use', { via: 'sticky', kind: 'type', type: inc ? 'incentive' : (b.dataset.t || 'all') });
    });
    menu.addEventListener('keydown', (e) => {
      const items = [...menu.querySelectorAll('button')], i = items.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.stopPropagation(); close(true); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); }
    });
    document.addEventListener('click', (e) => { if (!menu.hidden && !box.contains(e.target)) close(); });
    chips.addEventListener('click', () => setTimeout(label));
    label();
  }
  inner.insertAdjacentHTML('beforeend', '<span class="sbar-key" aria-hidden="true">Press <kbd>/</kbd> to search</span>');
  q.setAttribute('aria-keyshortcuts', '/');

  // ---- show / hide
  let out = false; // the card's spot is out of view
  const busy = () => form.contains(document.activeElement) || (sheet && !sheet.hidden);
  function dockIn() {
    if (docked()) return;
    slot.style.height = `${form.offsetHeight}px`;
    slot.style.marginTop = getComputedStyle(form).marginTop;
    dock.append(form);
    body.classList.add('sbar-on');
  }
  function dockOut() {
    if (!docked()) return;
    slot.append(form);
    slot.style.height = ''; slot.style.marginTop = '';
    body.classList.remove('sbar-on');
  }
  function sync() {
    const want = out && wide.matches && !body.classList.contains('consent-open');
    if (!busy()) (want ? dockIn : dockOut)();
    bar.classList.toggle('show', docked());
  }
  bar.hidden = false;
  new IntersectionObserver(([e]) => { out = !e.isIntersecting; sync(); }).observe(slot);
  wide.addEventListener('change', sync);
  form.addEventListener('focusout', () => setTimeout(sync, 0));
  if (sheet) new MutationObserver(() => { if (sheet.hidden) sync(); }).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
  let consent = body.classList.contains('consent-open');
  new MutationObserver(() => {
    const c = body.classList.contains('consent-open');
    if (c !== consent) { consent = c; sync(); }
  }).observe(body, { attributes: true, attributeFilter: ['class'] });

  // ---- "/" to search (not while typing somewhere or with a pop-up open)
  let how = 'click';
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || !wide.matches) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    how = 'slash';
    q.focus();
  });

  // ---- analytics hooks (see track above)
  q.addEventListener('focus', () => { if (docked()) track('search_bar_open', { via: 'sticky', how }); how = 'click'; });
  form.addEventListener('submit', () => { if (docked()) track('search_bar_use', { via: 'sticky', kind: 'submit' }); });
  document.getElementById('near-go')?.addEventListener('click', () => { if (docked()) track('search_bar_use', { via: 'sticky', kind: 'near' }); });
  sheet?.addEventListener('click', (e) => { if (docked() && e.target.closest('a.row[role="option"], [data-act="zip"]')) track('search_bar_use', { via: 'sticky', kind: 'pick' }); });
})();

// ============================================================ saved location chip (owner 2026-12-23, CLAUDE.md "Saved location")
// "Near Fulton County, GA" + X: in the sticky bar from 641px, above the tab bar on phones. Tap: near-me results; X:
// forget. Its label holds the place, so ga.js gets data-ga-text instead.
(() => {
  'use strict';
  const L = window.ebtnLoc, go = document.getElementById('near-go');
  if (!L || !go || go.hidden || typeof window.ebtnNearMe !== 'function') return;
  const body = document.body, wide = matchMedia('(min-width: 641px)');
  const chip = document.createElement('div');
  chip.id = 'loc-chip'; chip.className = 'lchip'; chip.hidden = true;
  chip.innerHTML = '<button type="button" class="lchip-go" data-ga-text="Location chip"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg><span class="lchip-t"></span></button>'
    + '<button type="button" class="lchip-x" aria-label="Remove my location" title="Remove my location"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/></svg></button>';
  const say = document.createElement('p');
  say.className = 'vh'; say.setAttribute('role', 'status');
  body.append(say);
  const [btn, x] = chip.children, text = btn.querySelector('.lchip-t');
  function place() {
    const dock = document.querySelector('#sbar .sbar-dock');
    if (wide.matches && dock) { if (chip.previousElementSibling !== dock) dock.after(chip); }
    else if (chip.parentElement !== body) body.append(chip);
  }
  function paint(v) {
    if (!v) { chip.hidden = true; body.classList.remove('has-loc'); return; }
    const label = v.place ? `Near ${v.place}` : 'Location saved';
    text.textContent = label;
    btn.title = label;
    btn.setAttribute('aria-label', `${label}: show stores near me`);
    chip.hidden = false;
    body.classList.add('has-loc');
  }
  btn.addEventListener('click', () => window.ebtnNearMe('chip'));
  x.addEventListener('click', () => {
    if (typeof window.ebtnForgetLoc === 'function') window.ebtnForgetLoc('chip'); else L.clear();
    say.textContent = 'Your location was removed from this device. Near me will ask again.';
    go.focus({ preventScroll: true });
  });
  window.addEventListener('ebtn:loc', (e) => { paint(e.detail); if (e.detail) say.textContent = ''; });
  wide.addEventListener('change', place);
  place();
  paint(L.get());
})();

// ------------------------------------------------------------ sister-site side tab (owner 2026-12-22, PricePrint)
// The tab and a <template> come from scripts/lib/promo.mjs; the drawer is built from the template on the first open.
// Tap or click pins it open; mouse hover and keyboard focus open it too. Escape, Close, a tap outside or the pointer
// leaving (when not pinned) tuck it back; focus returns to the tab. Dim at rest, full while the page scrolls. Peeks
// out once per browser session (never with reduced motion). Hidden over an open map or a state tile map (.away). Events: promo_open,
// promo_click (through window.track, so consent and masking apply).
(() => {
  'use strict';
  const root = document.getElementById('promo'), tpl = document.getElementById('promo-tpl');
  if (!root || !tpl) return;
  const tab = root.querySelector('.promo-tab');
  const track = (name, params) => { try { if (typeof window.track === 'function') window.track(name, params); } catch { /* never break the page */ } };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let panel = null, pinned = false, touched = false, leave = 0, quiet = false, openedAt = 0;
  const isOpen = () => root.classList.contains('open');
  const site = () => panel?.querySelector('[data-site]')?.dataset.site || 'priceprint';

  function open(via) {
    clearTimeout(leave);
    if (!panel) { root.append(tpl.content.cloneNode(true)); panel = document.getElementById('promo-panel'); }
    if (isOpen() && !root.classList.contains('closing')) return;
    root.classList.remove('closing');
    panel.hidden = false;
    root.classList.add('open');
    tab.setAttribute('aria-expanded', 'true');
    openedAt = Date.now();
    if (via !== 'peek') track('promo_open', { site: site(), placement: 'sidetab', via });
  }
  function close(refocus) {
    clearTimeout(leave);
    pinned = false;
    if (!isOpen()) return;
    tab.setAttribute('aria-expanded', 'false');
    const done = () => { root.classList.remove('open', 'closing'); if (!root.classList.contains('open')) panel.hidden = true; };
    if (still.matches) done();
    else { root.classList.add('closing'); root.addEventListener('animationend', done, { once: true }); setTimeout(() => { if (root.classList.contains('closing')) done(); }, 400); }
    if (refocus) { quiet = true; tab.focus({ preventScroll: true }); quiet = false; }
  }

  root.addEventListener('click', (e) => {
    touched = true;
    const go = e.target.closest('.promo-go');
    if (go) { track('promo_click', { site: go.dataset.site, placement: 'sidetab', seconds: Math.round((Date.now() - openedAt) / 1000) }); return; }
    if (e.target.closest('.promo-x')) { close(true); return; }
    if (!e.target.closest('.promo-tab')) return;
    if (isOpen() && pinned) close(false);
    else { open('tap'); pinned = true; }
  });
  root.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && !isOpen()) { touched = true; open('hover'); } });
  root.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse' || pinned || root.contains(e.relatedTarget)) return;
    clearTimeout(leave);
    leave = setTimeout(() => { if (!pinned && !root.contains(document.activeElement)) close(false); }, 400);
  });
  root.addEventListener('focusin', () => { if (!quiet && !isOpen() && tab.matches(':focus-visible')) { touched = true; open('focus'); } });
  root.addEventListener('focusout', (e) => { if (!pinned && e.relatedTarget && !root.contains(e.relatedTarget)) close(false); });
  document.addEventListener('pointerdown', (e) => { if (isOpen() && !root.contains(e.target)) close(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(root.contains(document.activeElement)); });

  // Full while the page moves, dim 1 s after it stops; hidden while an open map or a tile map sits under the tab.
  let rest = 0, raf = 0;
  const overMap = () => {
    raf = 0;
    const r = tab.getBoundingClientRect();
    const hit = [...document.querySelectorAll('.smap-map, .tilemap')].some((m) => {
      const b = m.getBoundingClientRect();
      return b.height > 0 && b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom;
    });
    root.classList.toggle('away', hit && !isOpen());
  };
  const moved = () => {
    root.classList.add('moving');
    clearTimeout(rest);
    rest = setTimeout(() => root.classList.remove('moving'), 1000);
    if (!raf) raf = requestAnimationFrame(overMap);
  };
  addEventListener('scroll', moved, { passive: true });
  addEventListener('resize', moved, { passive: true });
  document.addEventListener('click', () => setTimeout(overMap, 600));

  root.hidden = false;
  overMap();

  // One automatic peek per browser session, so the tab is noticed once and then stays out of the way.
  let peeked = true;
  try { peeked = sessionStorage.getItem('ebtn-promo-peek') === '1'; } catch { /* private mode */ }
  if (peeked || still.matches) return;
  setTimeout(() => {
    if (touched || document.hidden || !root.getClientRects().length || root.classList.contains('away')) return;
    try { sessionStorage.setItem('ebtn-promo-peek', '1'); } catch { /* private mode */ }
    open('peek');
    setTimeout(() => { if (!touched && !pinned) close(false); }, 4000);
  }, 2500);
})();

// ============================================================ map app for directions (owner 2026-12-22)
// Links stay Google in the HTML (no JS). First tap with no saved choice: the chooser (assets/js/mapapp.js, loaded on
// demand); later taps rewrite href to the saved app (localStorage ebtn-maps). CLAUDE.md "Directions: choose a map app".
(() => {
  'use strict';
  // mapapp-urls:start (pure: scripts/tests/mapapp.test.mjs runs this part in Node)
  const MAP_APPS = { google: 'Google Maps', apple: 'Apple Maps', waze: 'Waze', osm: 'OpenStreetMap' };
  /** d: { named: "Store, address" as in the Google link, ad: street address, ll: "lat,lon", p: home farm }. */
  function mapUrl(app, d) {
    if (!d || d.p || !(d.named || d.ll)) return '';
    const e = encodeURIComponent, to = d.named || d.ll, ad = d.ad || to;
    if (app === 'apple') return `https://maps.apple.com/?daddr=${e(to)}&dirflg=d`;
    if (app === 'waze') return d.ll ? `https://waze.com/ul?ll=${e(d.ll)}&navigate=yes` : `https://waze.com/ul?q=${e(ad)}&navigate=yes`;
    if (app === 'osm') return d.ll ? `https://www.openstreetmap.org/directions?route=${e(`;${d.ll}`)}` : `https://www.openstreetmap.org/directions?to=${e(ad)}`;
    return `https://www.google.com/maps/dir/?api=1&destination=${e(to)}`;
  }
  // mapapp-urls:end
  const KEY = 'ebtn-maps', COORDS = /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/;
  const V = ((document.currentScript && document.currentScript.src) || '').split('v=')[1] || '';
  const saved = () => { try { const v = localStorage.getItem(KEY); return MAP_APPS[v] ? v : ''; } catch { return ''; } };
  const save = (v) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* private mode */ } };
  // The first (Google) href is kept in data-g; the point is data-ll (links site.js draws) or read from the county file.
  function destOf(a) {
    if (!a.dataset.g) a.dataset.g = a.href;
    let to = '';
    try { to = new URL(a.dataset.g).searchParams.get('destination') || ''; } catch { /* not a maps link */ }
    const pt = COORDS.test(to), line = !pt && a.closest('li') && a.closest('li').querySelector('.ad');
    return { named: pt ? '' : to, ad: a.dataset.ad || (line ? line.textContent.trim() : ''), ll: COORDS.test(a.dataset.ll || '') ? a.dataset.ll : pt ? to : '' };
  }
  const asked = new WeakMap();
  function fillPoint(a) {
    const li = a.closest('li[data-id]'), holder = li && li.closest('[data-json]');
    if (a.dataset.ll || !holder) return Promise.resolve();
    if (!asked.has(a)) {
      asked.set(a, fetch((document.documentElement.dataset.files || '/') + holder.dataset.json.slice(1)).then((r) => r.json()).then((d) => {
        const at = (k) => d.f.indexOf(k), row = d.r.find((x) => x[at('id')] === Number(li.dataset.id));
        if (row && row[at('lat')] != null && !row[at('p')]) a.dataset.ll = `${row[at('lat')]},${row[at('lon')]}`;
      }).catch(() => {}));
    }
    return asked.get(a);
  }
  let mod = null, ui = null;
  const load = () => (mod ||= import(`/assets/js/mapapp.js?v=${V}`).then((m) => (ui = m)).catch((e) => { mod = null; throw e; }));
  const api = () => ({ MAP_APPS, mapUrl, destOf, fillPoint, saved, save, paint, track: window.track });
  // Before the tap: the chooser module (no choice yet) or the point (Waze, OpenStreetMap) starts loading.
  const warm = (e) => {
    const a = e.target.closest && e.target.closest('a.dir, a.act.primary, [data-map-app]');
    if (!a) return;
    const app = saved();
    if (!app || a.dataset.mapApp) load().catch(() => {});
    if (/^(waze|osm)$/.test(app) && a.matches('a.dir')) fillPoint(a);
  };
  document.addEventListener('pointerdown', warm, true);
  document.addEventListener('focusin', warm);
  // Called by the directions listener above on every tap; go(app) sends directions_click.
  function open(a, e, go, via) {
    const app = saved();
    if (app) { a.href = mapUrl(app, destOf(a)) || a.href; a.dataset.app = app; go(app); return; }
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { go(a.dataset.app || 'google'); return; }
    e.preventDefault();
    const show = () => ui.chooser({ a, go, via }, api());
    if (ui) show(); else load().then(show).catch(() => { go('google'); window.open(a.dataset.g || a.href, '_blank', 'noopener'); });
  }
  // "Opens in Waze. Change" under Get directions, and every label of the current choice.
  function paint(root = document) {
    const app = saved();
    for (const p of root.querySelectorAll('.mapapp-line')) {
      p.hidden = !app;
      p.innerHTML = app ? `Opens in ${MAP_APPS[app]}. <button type="button" class="linkish" data-map-app="change">Change</button>` : '';
    }
    for (const b of document.querySelectorAll('[data-map-app-label]')) b.textContent = app ? MAP_APPS[app] : 'Ask each time';
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-map-app]');
    if (b) load().then(() => ui.chooser({ via: b.dataset.mapApp, from: b }, api())).catch(() => {});
  });
  const mine = document.getElementById('my-stores');
  if (mine) {
    if (!document.querySelector('.mapapp-set')) mine.insertAdjacentHTML('beforebegin', '<p class="mapapp-set">Map app for directions: <b data-map-app-label>Ask each time</b> <button type="button" class="linkish" data-map-app="my_stores">Change</button></p>');
    paint();
  }
  window.ebtnMapApp = { open, paint };
})();

// ============================================================ distance and changes loader, text size (2026-12-22)
// assets/js/near.js (distances, "Sort by distance", badges on cards drawn here, My stores stop dates and alternatives)
// loads only when needed: a location already shared this visit, a location arriving (the near-me banner is redrawn),
// store cards in the search sheet or a map list, or My stores checked ('ebtn:saved' from renderSaved).
(() => {
  'use strict';
  const api = window.ebtnApi;
  if (!api || !('MutationObserver' in window)) return;
  const V = ((document.currentScript && document.currentScript.src) || '').split('v=')[1] || '';
  let mod = null;
  const load = () => (mod ||= import(`/assets/js/near.js?v=${V}`).then((m) => m.start(api)).catch(() => { mod = null; return null; }));
  const hasLoc = () => !!api.loc();
  document.addEventListener('ebtn:saved', (e) => load().then((n) => n && n.mine(e.target).catch(() => {})));
  if (hasLoc()) { load(); return; }
  window.addEventListener('ebtn:loc', (e) => { if (e.detail) load(); });
  const watch = (el, opts, test) => { if (el) new MutationObserver((r, ob) => { if (test()) { ob.disconnect(); load(); } }).observe(el, opts); };
  const sbody = document.getElementById('sheet-body');
  watch(sbody, { childList: true }, () => !!sbody.querySelector('ul.stores'));
  watch(document.getElementById('near-top'), { childList: true }, hasLoc);
  for (const box of document.querySelectorAll('.smap')) watch(box, { childList: true, subtree: true }, () => !!box.querySelector('.smap-here ul.stores'));
})();

// ---- text size: normal, large, extra large (header and the phone menu sheet)
(() => {
  'use strict';
  const KEY = 'ebtn-text', SIZES = { n: 'normal', l: 'large', xl: 'extra_large' };
  const html = document.documentElement;
  const track = (name, params) => { try { if (typeof window.track === 'function') window.track(name, params); } catch { /* never break the page */ } };
  const cur = () => (SIZES[html.dataset.text] ? html.dataset.text : 'n');
  const sync = () => { for (const b of document.querySelectorAll('[data-text-size]')) b.setAttribute('aria-pressed', String(b.dataset.textSize === cur())); };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-text-size]');
    const v = b && b.dataset.textSize;
    if (!v || !SIZES[v] || v === cur()) return;
    if (v === 'n') delete html.dataset.text; else html.dataset.text = v;
    try { localStorage.setItem(KEY, v); } catch { /* private mode: this page only */ }
    sync();
    track('text_size', { size: SIZES[v] });
    window.dispatchEvent(new Event('resize'));
  });
  // The phone menu sheet: the same three choices, in words, under the links (added after site.js fills the sheet).
  const menuBtn = document.querySelector('.menu-btn'), sbody = document.getElementById('sheet-body');
  if (menuBtn && sbody) menuBtn.addEventListener('click', () => {
    sbody.insertAdjacentHTML('beforeend', '<div class="group tsize-row" role="group" aria-labelledby="tsize-h"><span id="tsize-h">Text size</span><span class="tsize-opts">'
      + Object.entries({ n: 'Normal', l: 'Large', xl: 'Extra large' }).map(([k, v]) => `<button type="button" data-text-size="${k}" aria-pressed="false">${v}</button>`).join('') + '</span></div>');
    sync();
  });
  sync();
})();
