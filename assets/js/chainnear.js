// "Near you right now" on chain-in-state pages (/nebraska/dollar-general/), loaded only there.
// The page carries #cnear-data: the county files that hold this chain in this state, each with its centroid and
// the chain's record ids. With a location (the one already saved on the device, or asked for on tap; site.js
// window.ebtnLoc keeps it: rounded, localStorage, 30 days), it reads the nearest county files and lists the five
// closest locations of this chain, numbered, with Directions. The location never leaves the phone; analytics get
// only near_me_click and near_me_result (outcome and count), and the list is a near-me area (ga.js nearArea:
// `.smap-here[data-near]`), so its taps carry only the store type. Names open the normal store pop-up (site.js).
// This module runs before site.js (document order), so it starts once site.js has set window.ebtnLoc.
const box = document.getElementById('chain-near');
const raw = document.getElementById('cnear-data');
const start = () => {
  const L = window.ebtnLoc;
  if (!L) return;
  const data = JSON.parse(raw.textContent);
  const list = box.querySelector('.cnear-list');
  const msg = box.querySelector('.cnear-msg');
  const btn = box.querySelector('.cnear-loc');
  const track = (n, p) => { if (typeof window.track === 'function') window.track(n, p); };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rad = Math.PI / 180;
  const miles = (a, b) => {
    const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
    return 2 * 3958.8 * Math.asin(Math.sqrt(h));
  };
  const saved = () => L.get();
  const files = new Map();
  const FILES = document.documentElement.dataset.files || '/'; // the data site, see site.js dataUrl
  const getJSON = (u) => files.get(u) || files.set(u, fetch(FILES + u.slice(1)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })).get(u);

  async function show(me, cached, quiet) {
    msg.textContent = 'Finding the closest ones…';
    const counties = data.c.filter((c) => c[1] != null).map((c) => ({ json: c[0], ids: new Set(c[3]), d: miles(me, { lat: c[1], lon: c[2] }) }))
      .sort((a, b) => a.d - b.d).slice(0, 4);
    const found = [];
    for (const c of counties) {
      const d = await getJSON(c.json);
      const i = Object.fromEntries(d.f.map((k, j) => [k, j]));
      for (const r of d.r) {
        if (!c.ids.has(r[i.id]) || r[i.lat] == null || r[i.p]) continue;
        found.push({ json: c.json, st: d.st, id: r[i.id], n: r[i.n], a: r[i.a], ci: r[i.ci], z: r[i.z], t: r[i.t], d: miles(me, { lat: r[i.lat], lon: r[i.lon] }) });
      }
    }
    found.sort((a, b) => a.d - b.d);
    const top = found.slice(0, 5);
    if (!quiet) track('near_me_result', { outcome: top.length ? 'found' : 'none', results: top.length, cached });
    if (!top.length || top[0].d > 150) {
      list.innerHTML = '';
      msg.textContent = `No ${data.chain} in ${data.state} is near you. Try a ZIP code or city.`;
      return;
    }
    msg.textContent = `The ${top.length} ${data.chain} ${data.unit} in ${data.state} closest to you (straight line). Your location stays on your phone.`;
    list.innerHTML = top.map((s, k) => {
      const ad = [s.a, s.ci, `${s.st} ${s.z || ''}`.trim()].filter(Boolean).join(', ');
      const dir = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${s.n}, ${ad}`)}`;
      return `<li data-json="${esc(s.json)}"><span class="cnear-n" aria-hidden="true">${k + 1}</span><div class="cnear-s" data-id="${s.id}" data-t="${esc(s.t)}">`
        + `<button type="button" class="sn">${esc(s.n)}</button><span class="ad">${esc(ad)}</span><span class="cnear-d">${s.d.toFixed(1)} mi away</span>`
        + `<a class="dir" href="${esc(dir)}" target="_blank" rel="noopener nofollow">Directions</a></div></li>`;
    }).join('');
  }
  const fail = () => { track('near_me_result', { outcome: 'load_failed' }); msg.textContent = 'Stores could not load. Check your connection and try again.'; };

  box.hidden = false;
  const first = msg.textContent;
  let asking = false;
  // Saved somewhere else on this page (Near me, a map): list them; removed (the X on the location chip): back to the start.
  window.addEventListener('ebtn:loc', (e) => {
    if (asking) return;
    if (e.detail) { if (!list.children.length) show(e.detail, true, true).catch(fail); return; }
    list.innerHTML = ''; msg.textContent = first;
  });
  const have = saved();
  if (have) show(have, true).catch(fail);
  btn.addEventListener('click', () => {
    const s = saved();
    track('near_me_click', { via: 'chain_panel', cached: !!s });
    if (s) { show(s, true).catch(fail); return; }
    msg.textContent = 'Asking your phone for your location… It stays on this device.';
    navigator.geolocation.getCurrentPosition((pos) => {
      asking = true; const me = L.set(pos.coords.latitude, pos.coords.longitude); asking = false;
      show(me, false).catch(fail);
    }, (err) => {
      track('near_me_result', { outcome: ['error', 'denied', 'unavailable', 'timeout'][err && err.code] || 'error' });
      msg.textContent = 'Location is off or was not allowed. Type a ZIP code or city in the search box instead.';
    }, { maximumAge: 600000, timeout: 15000 });
  });
};
if (box && raw && 'geolocation' in navigator) {
  if (window.ebtnLoc) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
}
