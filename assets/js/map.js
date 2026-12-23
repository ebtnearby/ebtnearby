// EBTNearby maps. An ES module that site.js imports only when a visitor taps "Show these stores on a map" or the
// pop-up's "Show on a map". It loads the self-hosted Leaflet (assets/vendor/leaflet, BSD-2) the same way, so a page
// that never opens a map never downloads Leaflet or a single tile.
//  - Place map (county, city, ZIP pages): every store of the page with a map point, a dot coloured by store type,
//    a legend, a small grid clustering written here (no plugins), tap a dot for the store pop-up.
//  - Store map (pop-up): one pin on the store's spot.
// Rules: home farms (p = 1) never get a point (the build already drops their coordinates; this file skips them
// again). The visitor's location stays in the browser: it is only drawn as "You are here" on this device.
// Tiles: one provider, set in scripts/lib/config.mjs (MAP) and stamped in below at build time. The attribution
// control stays visible (tile usage policy). Tiles are never prefetched and the service worker does not cache them.
const CFG = __MAP_CONFIG__;
const V = new URL(import.meta.url).search;
const ORDER = ['SM', 'GR', 'SS', 'FM', 'SP', 'RM', 'CV', 'OT'];
const touch = matchMedia('(pointer: coarse)').matches;

let leaflet = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  const css = (href) => new Promise((res, rej) => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${href}${V}`, onload: res, onerror: rej }));
  });
  return (leaflet ||= Promise.all([
    css('/assets/vendor/leaflet/leaflet.css'),
    css('/assets/css/map.css'),
    new Promise((res, rej) => {
      const js = Object.assign(document.createElement('script'), { src: `/assets/vendor/leaflet/leaflet.js${V}`, onload: res, onerror: rej });
      document.head.append(js);
    }),
  ]).then(() => window.L).catch((e) => { leaflet = null; throw e; }));
}

function tiles(L, map, note) {
  let ok = 0, bad = 0;
  L.tileLayer(CFG.tiles, { maxZoom: CFG.maxZoom, attribution: CFG.attribution })
    .on('tileload', () => { ok++; })
    .on('tileerror', () => { if (++bad === 4 && !ok && note) note.hidden = false; })
    .addTo(map);
}

const dot = (L, t) => L.divIcon({ className: 'mpin', html: `<span class="mp mp-${t}"></span>`, iconSize: [36, 36], iconAnchor: [18, 18] });
const pin = (L) => L.divIcon({
  className: 'mpin-big',
  html: '<svg viewBox="0 0 28 38" width="28" height="38" aria-hidden="true"><path d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.6 14 37 14 37s12.5-14.4 12.5-23.7C26.5 6.4 21 1 14 1z" fill="var(--g-600, #1d4b3c)" stroke="#fff" stroke-width="2"/><circle cx="14" cy="13.5" r="4.6" fill="#f5c443"/></svg>',
  iconSize: [28, 38], iconAnchor: [14, 37],
});
const meIcon = (L) => L.divIcon({ className: 'mpin', html: '<span class="mp-me"></span>', iconSize: [30, 30], iconAnchor: [15, 15] });
const label = (m, text) => m.on('add', () => m.getElement()?.setAttribute('aria-label', text));
// Leaflet's marker buttons are focusable but only answer Enter with a Leaflet popup; we use our own pop-up.
const onPress = (m, go) => m.on('click', go).on('keydown', (e) => {
  if (e.originalEvent.key === 'Enter' || e.originalEvent.key === ' ') { e.originalEvent.preventDefault(); go(); }
});

// Wheel zoom only after the visitor clicks into the map (so page scrolling is never caught by it).
function calmWheel(map) {
  map.on('click focus', () => map.scrollWheelZoom.enable());
  map.on('mouseout blur', () => map.scrollWheelZoom.disable());
}

// The saved location (site.js ebtnLoc: rounded, on the device, 30 days): used first, asked only when there is none.
function askLoc(api) {
  const have = api.loc();
  if (have) return Promise.resolve(have);
  return new Promise((res, rej) => {
    if (!('geolocation' in navigator)) { rej(new Error('no geolocation')); return; }
    navigator.geolocation.getCurrentPosition((pos) => res(api.setLoc(pos.coords.latitude, pos.coords.longitude)), rej, { maximumAge: 600000, timeout: 15000 });
  });
}

// ------------------------------------------------------------------ store map (pop-up)
let popMap = null;
export async function storeMap(el, s, api) {
  if (s.p || s.lat == null) return;
  const L = await loadLeaflet();
  if (popMap) { popMap.remove(); popMap = null; }
  el.innerHTML = `<div class="pop-map-in" role="img" aria-label="Map showing where ${api.esc(s.n)} is"></div><p class="smap-off" hidden>Map pictures could not load. Use Get directions.</p>`;
  const box = el.firstChild;
  const map = L.map(box, { zoomControl: true, dragging: !touch, scrollWheelZoom: false, trackResize: false, keyboard: true });
  tiles(L, map, el.querySelector('.smap-off'));
  calmWheel(map);
  L.marker([s.lat, s.lon], { icon: pin(L), keyboard: false, interactive: false }).addTo(map);
  const me = api.loc();
  if (me && api.miles(me, s) <= 30) {
    L.marker([me.lat, me.lon], { icon: meIcon(L), keyboard: false, interactive: false }).addTo(map);
    map.fitBounds(L.latLngBounds([[me.lat, me.lon], [s.lat, s.lon]]), { padding: [28, 28], maxZoom: 16 });
  } else {
    map.setView([s.lat, s.lon], 16);
  }
  popMap = map;
  setTimeout(() => map.invalidateSize(), 60);
  api.track('map_open', { where: 'store', stores: 1 });
}

// ------------------------------------------------------------------ place map (county, city, ZIP pages)
// Grid clustering: dots that fall in the same 64 px square at the current zoom become one numbered circle.
// From zoom 17 only stores at the very same spot are grouped (a mall, a market hall).
const CELL = 64, FLAT = 17;
function groupsFor(map, pts) {
  const z = map.getZoom(), b = map.getBounds().pad(0.3), grid = new Map();
  for (const p of pts) {
    if (!b.contains(p.ll)) continue;
    let k;
    if (z >= FLAT) k = `${p.s.lat},${p.s.lon}`;
    else { const q = map.project(p.ll, z); k = `${Math.floor(q.x / CELL)}:${Math.floor(q.y / CELL)}`; }
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  }
  return [...grid.values()];
}

function listHere(api, list, title) {
  const byJson = new Map();
  for (const p of list) { if (!byJson.has(p.json)) byJson.set(p.json, []); byJson.get(p.json).push(p); }
  return `<h3>${api.esc(title)}</h3>` + [...byJson].map(([json, ps]) =>
    `<ul class="stores" data-json="${api.esc(json)}">${ps.map((p) => api.itemHTML(p.s, p.st)).join('')}</ul>`).join('');
}

export async function openPlaceMap(box, api) {
  const btn = box.querySelector('.smap-open');
  const done = () => {
    btn.disabled = false;
    btn.setAttribute('aria-expanded', 'true');
    btn.querySelector('span').textContent = 'Hide the map';
  };
  if (box._map) {
    box.querySelector('.smap-panel').hidden = false;
    done();
    box._map.invalidateSize();
    return;
  }
  const files = box.dataset.map.split(' ').filter(Boolean);
  const [L, sets] = await Promise.all([loadLeaflet(), Promise.all(files.map(async (json) => {
    const data = await api.getJSON(json);
    return { json, st: data.st, stores: await api.countyStores(json) };
  }))]);
  const { city, zip } = box.dataset;
  const all = [];
  for (const set of sets) {
    for (const s of set.stores) {
      if (city && s.ci !== city) continue;
      if (zip && s.z !== zip) continue;
      all.push({ s, json: set.json, st: set.st });
    }
  }
  // Never a point for a home farm (p), even if a future feed change left coordinates on one.
  const pts = all.filter((p) => !p.s.p && p.s.lat != null && p.s.lon != null).map((p) => ({ ...p, ll: L.latLng(p.s.lat, p.s.lon) }));
  const off = all.length - pts.length;
  const counts = new Map();
  for (const p of pts) counts.set(p.s.t, (counts.get(p.s.t) || 0) + 1);
  const where = box.dataset.label;

  const panel = document.createElement('div');
  panel.className = 'smap-panel';
  panel.innerHTML = `<div class="smap-bar"><p class="smap-h"><b>${api.num(pts.length)}</b> ${pts.length === 1 ? 'store' : 'stores'} on the map</p>`
    + ('geolocation' in navigator ? '<button type="button" class="smap-btn smap-near">Stores near me</button>' : '')
    + (touch ? '<button type="button" class="smap-btn smap-move" aria-pressed="false">Move the map</button>' : '') + '</div>'
    + `<div class="smap-map" role="region" aria-label="Map of stores that take EBT in ${api.esc(where)}. Every store is also in the list below."></div>`
    + '<p class="smap-off" hidden>Map pictures could not load (weak or no signal). The dots still work, and every store is in the list below.</p>'
    + `<ul class="smap-legend" aria-label="Colors on the map">${ORDER.filter((t) => counts.get(t)).map((t) => `<li data-t="${t}"><span class="mp mp-${t}" aria-hidden="true"></span>${api.esc(api.TYPES[t])} <i>${api.num(counts.get(t))}</i></li>`).join('')}</ul>`
    + `<p class="smap-note">${touch ? 'Pinch to zoom. Tap Move the map to drag it with one finger. ' : ''}Numbered circles are groups of stores: tap one to zoom in. Tap a dot for the store's details.`
    + `${off ? ` ${api.num(off)} ${off === 1 ? 'store has' : 'stores have'} no map point (small farms and home vendors are never shown on a map); ${off === 1 ? 'it is' : 'they are'} in the list.` : ''}</p>`
    + '<div class="smap-here" aria-live="polite"></div>';
  box.append(panel);
  const here = panel.querySelector('.smap-here');
  const el = panel.querySelector('.smap-map');

  const map = L.map(el, { zoomControl: true, dragging: !touch, scrollWheelZoom: false, keyboard: true, maxZoom: CFG.maxZoom });
  box._map = map;
  tiles(L, map, panel.querySelector('.smap-off'));
  calmWheel(map);
  if (pts.length) map.fitBounds(L.latLngBounds(pts.map((p) => p.ll)), { padding: [24, 24], maxZoom: 15 });
  else map.setView([39.5, -98.35], 4);

  // Same type filter as the page's chips ("Show All / Supermarkets ..."), remembered in localStorage.
  let only = '';
  try { only = JSON.parse(localStorage.getItem('ebtn-type')) || ''; } catch { /* none */ }
  const layer = L.layerGroup().addTo(map);
  let meMark = null;
  // Stores around the visitor from the county files nearest them (Stores near me), drawn with this map's own.
  const extra = [], seen = new Set(pts.map((p) => `${p.json}#${p.s.id}`));
  function draw() {
    layer.clearLayers();
    const both = extra.length ? pts.concat(extra) : pts;
    const shown = only ? both.filter((p) => p.s.t === only) : both;
    for (const li of panel.querySelectorAll('.smap-legend li')) li.classList.toggle('dim', !!only && li.dataset.t !== only);
    for (const g of groupsFor(map, shown)) {
      if (g.length === 1) {
        const p = g[0];
        const m = L.marker(p.ll, { icon: dot(L, p.s.t), title: p.s.n, keyboard: true, riseOnHover: true });
        label(m, `${p.s.n}, ${api.TYPES[p.s.t]}. Open details`);
        onPress(m, () => { api.track('map_pin_click', { type: p.s.t }); api.openStore(p.json, p.s.id, p.s.n); });
        layer.addLayer(m);
        continue;
      }
      const lat = g.reduce((n, p) => n + p.s.lat, 0) / g.length, lon = g.reduce((n, p) => n + p.s.lon, 0) / g.length;
      const big = g.length >= 100 ? 'l' : g.length >= 10 ? 'm' : 's';
      const m = L.marker([lat, lon], { icon: L.divIcon({ className: 'mpin', html: `<span class="mcl mcl-${big}">${api.num(g.length)}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }), keyboard: true });
      label(m, `${g.length} stores here. Zoom in`);
      onPress(m, () => {
        const b = L.latLngBounds(g.map((p) => p.ll));
        const same = b.getNorthEast().equals(b.getSouthWest());
        if (map.getZoom() >= FLAT || same) {
          delete here.dataset.near;
          here.innerHTML = listHere(api, g, `${g.length} stores at this spot`);
          here.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } else map.fitBounds(b, { padding: [40, 40], maxZoom: Math.min(map.getZoom() + 4, FLAT) });
      });
      layer.addLayer(m);
    }
  }
  map.on('moveend zoomend', draw);
  draw();
  for (const bar of document.querySelectorAll('.filters')) {
    bar.addEventListener('click', (e) => { const b = e.target.closest('button[data-t]'); if (b) { only = b.dataset.t; draw(); } });
  }

  panel.querySelector('.smap-move')?.addEventListener('click', (e) => {
    const on = !map.dragging.enabled();
    if (on) map.dragging.enable(); else map.dragging.disable();
    e.currentTarget.setAttribute('aria-pressed', String(on));
    e.currentTarget.textContent = on ? 'Done moving' : 'Move the map';
  });
  // Stores near me works from wherever the visitor is: the county files nearest them are read (site.js
  // nearbyStores, the same as the search sheet), their stores join the map, and it recentres on the 5 closest.
  async function showHere(me) {
    if (meMark) meMark.remove();
    meMark = L.marker([me.lat, me.lon], { icon: meIcon(L), title: 'You are here', keyboard: false, zIndexOffset: 1000 }).addTo(map);
    let around = null, found = [];
    try { ({ counties: [around] = [], found } = await api.nearby(me)); } catch { /* offline: this map's stores only */ }
    for (const f of found) {
      const k = `${f.json}#${f.s.id}`;
      if (f.s.p || seen.has(k)) continue;
      seen.add(k);
      extra.push({ s: f.s, json: f.json, st: f.st, ll: L.latLng(f.s.lat, f.s.lon) });
    }
    if (extra.length) draw();
    const near = pts.concat(extra).map((p) => ({ ...p, d: api.miles(me, p.s) })).sort((a, c) => a.d - c.d).slice(0, 5);
    if (!near.length || near[0].d > 30) {
      here.innerHTML = '<p class="hint">No stores on this site are within 30 miles of you. Try a ZIP code or city in the search box.</p>';
      map.setView([me.lat, me.lon], 11);
      return;
    }
    map.fitBounds(L.latLngBounds([[me.lat, me.lon], ...near.map((p) => p.ll)]), { padding: [30, 30], maxZoom: 16 });
    const away = around && around.d <= 150 && !files.includes(around.json);
    here.innerHTML = listHere(api, near, `${near.length} closest ${near.length === 1 ? 'store' : 'stores'} to you`)
      + (away ? `<p><a href="${api.esc(around.url)}">All stores in ${api.esc(around.label)}, ${api.esc(around.st)}</a></p>` : '');
  }
  let taps = 0; // a second tap on this page always asks the browser again
  panel.querySelector('.smap-near')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    here.dataset.near = '1'; // ga.js: stores listed here are near the visitor, so their details are never sent
    const have = api.loc(), again = taps++ > 0;
    here.innerHTML = have ? '<p class="hint">Finding stores near you…</p>' : '<p class="hint">Asking for your location. It stays on this device.</p>';
    try {
      await showHere(have || await askLoc(api));
      // A saved point answers at once; then check where the visitor is now (no prompt unless asked again).
      if (have) { const now = await api.refreshLoc(have, again); if (now) await showHere(now); }
    } catch {
      here.innerHTML = '<p class="hint">Location is off or was not allowed. The map and the list still show every store.</p>';
    }
    b.disabled = false;
  });
  // The location removed (the X on the location chip, "Forget my location"): "You are here" and its list go.
  window.addEventListener('ebtn:loc', (e) => {
    if (e.detail) return;
    if (meMark) { meMark.remove(); meMark = null; }
    if (here.dataset.near) { delete here.dataset.near; here.innerHTML = ''; }
  });

  done();
  setTimeout(() => map.invalidateSize(), 60);
  // Keep the opened map clear of a fixed bottom bar (the desktop search bar #sbar, the phone tab bar).
  const bars = [document.getElementById('sbar'), document.querySelector('.tabbar')]
    .filter((x) => x && getComputedStyle(x).position === 'fixed' && x.offsetHeight);
  const chip = document.getElementById('loc-chip'); // phones: the location chip floats just above the tab bar
  const chipUp = chip && !chip.hidden && getComputedStyle(chip).position === 'fixed' ? innerHeight - chip.getBoundingClientRect().top : 0;
  box.style.scrollMarginBottom = `${Math.max(0, chipUp, ...bars.map((x) => x.offsetHeight)) + 16}px`;
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  api.track('map_open', { where: zip ? 'zip' : city ? 'city' : 'county', stores: pts.length });
}

export function closePlaceMap(box) {
  const panel = box.querySelector('.smap-panel');
  if (panel) panel.hidden = true;
  const btn = box.querySelector('.smap-open');
  btn.setAttribute('aria-expanded', 'false');
  btn.querySelector('span').textContent = 'Show these stores on a map';
}
