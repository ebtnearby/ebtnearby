// EBTNearby service worker: makes the site installable and usable with a weak or no signal.
//  - Pages: network first, then the copy saved on the phone (every page visited is kept), then the home page.
//  - Store data (/data/*.json; on the data site, data.ebtnearby.com/<set>/data/): the saved copy at once, refreshed in the background, so a county you looked at
//    works offline. At most 40 data files are kept (oldest dropped) to stay small on cheap phones.
//  - Styles, script and icons: saved copy first (their URLs change with every release).
//  - Maps: map.js and Leaflet (/assets/js/map.js, /assets/vendor/leaflet/) are kept after the first time a map is
//    opened (the /assets/ rule). Map tiles come from another site and are never cached or prefetched here.
// Nothing personal is cached: no searches, no location. Build stamps VERSION.
const VERSION = '__VERSION__';
const DATA_ORIGIN = '__DATA_ORIGIN__'; // '' when the data is on this site (DATA_BASE=/)
const SHELL = `ebtn-shell-${VERSION}`, PAGES = 'ebtn-pages', DATA = 'ebtn-data';
const SHELL_FILES = ['/', '/manifest.webmanifest', '/assets/css/site.css?v=__VERSION__', '/assets/js/site.js?v=__VERSION__', '/assets/js/ga.js?v=__VERSION__',
  '/assets/icons/icon-192.png', '/assets/icons/favicon-32.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ebtn-shell-') && k !== SHELL).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function trim(name, max) {
  const c = await caches.open(name);
  const keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await c.delete(k);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET') return;
  // Store data: same site (/data/) or the data site (/<set>/data/, fetched with CORS, so the copy is readable).
  const isData = url.origin === location.origin ? url.pathname.startsWith('/data/') : (!!DATA_ORIGIN && url.origin === DATA_ORIGIN && url.pathname.includes('/data/'));
  if (url.origin !== location.origin && !isData) return;

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) { const c = await caches.open(PAGES); c.put(req, res.clone()); trim(PAGES, 60); }
        return res;
      } catch {
        return (await caches.match(req)) || (await caches.match('/')) || Response.error();
      }
    })());
    return;
  }
  if (isData) {
    e.respondWith((async () => {
      const c = await caches.open(DATA);
      const hit = await c.match(req);
      const fresh = fetch(req).then((res) => { if (res.ok) { c.put(req, res.clone()); trim(DATA, 40); } return res; }).catch(() => null);
      return hit || (await fresh) || Response.error();
    })());
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname === '/manifest.webmanifest') {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) caches.open(SHELL).then((c) => c.put(req, res.clone()));
      return res;
    })));
  }
});
