// "Near you right now" on chain-in-state pages (/nebraska/dollar-general/), loaded only there.
// The page carries #cnear-data: the county files that hold this chain in this state, each with its centroid and
// the chain's record ids. With a location (the one the search sheet already saved for this visit, or asked for on
// tap, same rounding and sessionStorage key as site.js), it reads the nearest county files and lists the five
// closest locations of this chain, numbered, with Directions. The location never leaves the phone; analytics get
// only near_me_click and near_me_result (outcome and count), and the list is a near-me area (ga.js nearArea:
// `.smap-here[data-near]`), so its taps carry only the store type. Names open the normal store pop-up (site.js).
const box = document.getElementById('chain-near');
const raw = document.getElementById('cnear-data');
if (box && raw && 'geolocation' in navigator) {
  const data = JSON.parse(raw.textContent);
  const LOC = 'ebtn-loc';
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
  const saved = () => { try { const v = JSON.parse(sessionStorage.getItem(LOC)); return v && v.lat != null ? v : null; } catch { return null; } };
  const files = new Map();
  const FILES = document.documentElement.dataset.files || '/'; // the data site, see site.js dataUrl
  const getJSON = (u) => files.get(u) || files.set(u, fetch(FILES + u.slice(1)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })).get(u);

  async function show(me, cached) {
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
    track('near_me_result', { outcome: top.length ? 'found' : 'none', results: top.length, cached });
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
  const have = saved();
  if (have) show(have, true).catch(fail);
  btn.addEventListener('click', () => {
    const s = saved();
    track('near_me_click', { via: 'chain_panel', cached: !!s });
    if (s) { show(s, true).catch(fail); return; }
    msg.textContent = 'Asking your phone for your location… It stays on this device.';
    navigator.geolocation.getCurrentPosition((pos) => {
      const me = { lat: Math.round(pos.coords.latitude * 1000) / 1000, lon: Math.round(pos.coords.longitude * 1000) / 1000 };
      try { sessionStorage.setItem(LOC, JSON.stringify(me)); } catch { /* private mode */ }
      show(me, false).catch(fail);
    }, (err) => {
      track('near_me_result', { outcome: ['error', 'denied', 'unavailable', 'timeout'][err && err.code] || 'error' });
      msg.textContent = 'Location is off or was not allowed. Type a ZIP code or city in the search box instead.';
    }, { maximumAge: 600000, timeout: 15000 });
  });
}
