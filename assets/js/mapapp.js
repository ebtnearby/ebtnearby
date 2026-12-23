// EBTNearby map app chooser. An ES module that site.js imports only when it is needed: the first tap on a directions
// link with no saved choice, or a tap on Change / "Map app for directions" (CLAUDE.md "Directions: choose a map app").
// Owner 2026-12-22: "can we give people option on how to open the map instead of just google".
// A dialog of links and buttons, never a form or an input (safety.mjs): Google Maps, Apple Maps (first on iPhone,
// iPad and Mac), Waze, OpenStreetMap, "Remember my choice" (a switch button, on) and Cancel. In directions mode each
// app is a real link (new tab), so no pop-up blocker gets in the way. Escape, Cancel or the backdrop close it, Tab
// stays inside, focus goes back to what opened it. The choice stays on the device (localStorage ebtn-maps).
// Analytics, never the destination: map_app_choose { app: google|apple|waze|osm|ask, remembered, via }.
const SUB = { google: 'Works on every phone and computer', apple: 'Built into iPhone, iPad and Mac', waze: 'Driving, with traffic and alerts', osm: 'Free map, opens in the browser' };
const CHEV = '<svg class="chev" viewBox="0 0 8 14" width="8" height="14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const order = () => (/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? ['apple', 'google', 'waze', 'osm'] : ['google', 'apple', 'waze', 'osm']);
let dlg = null, opener = null;

function shell() {
  if (dlg) return dlg;
  dlg = document.createElement('dialog');
  dlg.id = 'map-app';
  dlg.className = 'mapapp';
  dlg.setAttribute('aria-labelledby', 'map-app-title');
  document.body.append(dlg);
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') e.stopPropagation(); // the dialog closes itself; a sheet under it stays open
    if (e.key !== 'Tab') return;
    const f = [...dlg.querySelectorAll('a[href], button')];
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  // Focus goes back to what opened it (or, when "Change" was redrawn, to the pop-up's Get directions).
  dlg.addEventListener('close', () => {
    const o = opener && opener.isConnected ? opener : document.querySelector('#store-pop[open] .mapapp-line button, #store-pop[open] a.act.primary');
    opener = null;
    if (o) o.focus({ preventScroll: true });
  });
  return dlg;
}

/** Directions mode (a = the tapped link, go = send directions_click and go) or settings mode (from = the Change button). */
export function chooser({ a = null, go = null, via, from = null }, api) {
  const { MAP_APPS, mapUrl, destOf, fillPoint, saved, save, paint } = api;
  const track = (n, p) => { try { if (typeof window.track === 'function') window.track(n, p); } catch { /* never break the page */ } };
  const d = shell(), now = saved();
  opener = from || a;
  const dest = a && destOf(a);
  const name = (app) => `<span class="grow">${MAP_APPS[app]}<small>${SUB[app]}</small></span>`;
  const mark = (on) => `<span class="mapapp-on" aria-hidden="true">${on ? 'Current' : ''}</span>`;
  const rows = order().map((app) => (a
    ? `<li><a class="row" data-app="${app}" href="${esc(mapUrl(app, dest))}" target="_blank" rel="noopener nofollow">${name(app)}${CHEV}</a></li>`
    : `<li><button type="button" class="row" data-app="${app}" aria-pressed="${now === app}">${name(app)}${mark(now === app)}</button></li>`)).join('');
  d.innerHTML = '<div class="pop-body"><div class="grabber" aria-hidden="true"></div>'
    + `<h2 id="map-app-title">${a ? 'Open directions in' : 'Map app for directions'}</h2>`
    + `<p class="note">${a ? 'Pick the map app you use.' : 'Get directions opens this app.'} Your choice stays on this device.</p>`
    + `<ul class="group rows">${rows}${a ? '' : `<li><button type="button" class="row" data-app="" aria-pressed="${!now}"><span class="grow">Ask me each time</span>${mark(!now)}</button></li>`}</ul>`
    + (a ? '<button type="button" class="mapapp-remember" role="switch" aria-checked="true"><span class="mapapp-sw" aria-hidden="true"></span>Remember my choice</button>' : '')
    + '<button type="button" class="pop-close mapapp-cancel">Cancel</button></div>';
  d.querySelector('.mapapp-cancel').addEventListener('click', () => d.close());
  const sw = d.querySelector('.mapapp-remember');
  if (sw) sw.addEventListener('click', () => sw.setAttribute('aria-checked', String(sw.getAttribute('aria-checked') !== 'true')));
  for (const el of d.querySelectorAll('[data-app]')) {
    el.addEventListener('click', () => {
      const app = el.dataset.app;
      if (a) {
        const keep = sw.getAttribute('aria-checked') === 'true';
        if (keep) save(app);
        track('map_app_choose', { app, remembered: keep, via });
        a.href = el.href; a.dataset.app = app;
        go(app);
        setTimeout(() => d.close(), 0); // after the link has opened the app
      } else {
        save(app);
        track('map_app_choose', { app: app || 'ask', remembered: !!app, via });
        d.close();
      }
      paint();
    });
  }
  // Build cards carry no point: once the county file answers, Waze and OpenStreetMap route to the point.
  if (a && !a.dataset.ll) fillPoint(a).then(() => { if (!d.open) return; const nd = destOf(a); for (const l of d.querySelectorAll('a[data-app]')) l.href = mapUrl(l.dataset.app, nd); });
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  d.querySelector('[data-app]').focus();
}
