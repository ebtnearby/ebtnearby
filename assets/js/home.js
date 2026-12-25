// Home page "Near <county>" box (owner 2026-12-23: "when someone pin their location it should show them their stuff
// on the home page like the stores near them the deposit date and their state in the map should be highlighted").
// CLAUDE.md "Home: deposit dates and near you". Loaded as a module by the home page's small loader (lib/home.mjs)
// only when a location is saved on the device (html.hloc, set in <head>) or one arrives (ebtn:loc).
//  - Shows the closest stores (the same 4 nearest county files and straight-line distance as Near me), the state's
//    deposit window from the page's #home-data (the same facts as /<state>/deposit-dates/), links to the county and
//    state pages, and marks the state on the tile map (gold fill, white ring, "Your state: X" under the map heading,
//    and the tile's name says so).
//  - Follows ebtn:loc: redrawn for a new point, removed (and the space given back) when the location is removed.
//  - Privacy: the box is [data-private] (no ui_click from it: its links name the county) and [data-near-list] (store
//    taps carry the type only). Its only event is home_near_click { link }, never a place or a distance.
const css = `.nh { border: 1.5px solid #1d2a24; border-radius: 20px; background: #fffdf8; color: #1d2a24; padding: 1rem 1.15rem; margin: 0; }
.nh-top { display: flex; align-items: baseline; gap: .6rem; height: 2.4rem; overflow: hidden; }
.nh-kick { flex: none; margin: 0; font-size: .72rem; line-height: 1rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: #23614b; }
.nh h2 { margin: 0; min-width: 0; font-size: 1.5rem; line-height: 2.4rem; letter-spacing: -.03em; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nh h3 { margin: 0; height: 1.6rem; font-size: .8rem; line-height: 1.6rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #4b5a53; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nh-cols { display: grid; grid-template-columns: minmax(0, 1fr); gap: .9rem; margin-top: .5rem; }
@media (max-width: 479px) { .nh-kick { display: none; } }
.nh-list { list-style: none; margin: 0; padding: 0; }
.nh-list li { display: flex; align-items: center; gap: .6rem; height: 3.4rem; border-top: 1px solid rgba(29, 42, 36, .14); }
.nh-list li:nth-child(n+4) { display: none; }
.nh-si { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.nh-si .sn { display: block; max-width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 700; font-size: 1rem; line-height: 1.35rem; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.nh-si .sn:hover { color: #23614b; text-decoration: underline; }
.nh-meta { font-size: .85rem; line-height: 1.2rem; color: #4b5a53; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nh-meta b { color: #1d2a24; font-variant-numeric: tabular-nums; }
.nh .dir { flex: none; display: inline-flex; align-items: center; justify-content: center; gap: .35rem; min-width: 2.75rem; height: 2.75rem; padding: 0 .8rem; border-radius: .7rem; background: #1d2a24; color: #fff; font-weight: 700; font-size: .88rem; }
.nh .dir:hover { text-decoration: none; background: #23614b; }
.nh .dir span { white-space: nowrap; }
.nh-wait { height: 10.2rem; margin: 0; padding-top: .9rem; border-top: 1px solid rgba(29, 42, 36, .14); color: #4b5a53; font-size: .95rem; line-height: 1.35rem; }
.nh-foot { display: flex; align-items: center; gap: .75rem; height: 2.75rem; margin: 0; border-top: 1px solid rgba(29, 42, 36, .14); font-size: .85rem; line-height: 1.2rem; color: #4b5a53; white-space: nowrap; overflow: hidden; }
.nh-foot a { flex: none; max-width: 70%; font-weight: 700; color: #23614b; overflow: hidden; text-overflow: ellipsis; display: block; line-height: 2.75rem; }
.nh-foot span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.nh-dep { border-radius: 14px; background: #f6f1e4; padding: .7rem .9rem; height: 10.6rem; overflow: hidden; position: relative; }
.nh-dep h3 { padding-right: 6.2rem; }
.nh-cd { position: absolute; top: .7rem; right: .9rem; height: 1.6rem; line-height: 1.6rem; font-style: normal; font-weight: 800; font-size: .85rem; color: #23614b; white-space: nowrap; font-variant-numeric: tabular-nums; }
.nh-cd[data-st="soon"]::before, .nh-cd[data-st="open"]::before { content: ''; display: inline-block; width: .55rem; height: .55rem; border-radius: 50%; background: currentColor; margin-right: .4rem; vertical-align: .05rem; }
.nh-when { margin: .1rem 0 0; height: 1.9rem; font-size: 1rem; line-height: 1.9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nh-when b { font-size: 1.35rem; letter-spacing: -.02em; }
.nh-rule { margin: 0; height: 2.5rem; font-size: .85rem; line-height: 1.25rem; color: #4b5a53; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.nh-btn { display: inline-flex; align-items: center; height: 2.75rem; margin-top: .55rem; padding: 0 1rem; border-radius: 999px; background: #1d2a24; color: #fff; font-weight: 700; font-size: .9rem; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.nh-btn:hover { text-decoration: none; background: #23614b; }
.nh-links { display: flex; gap: .5rem; height: 2.75rem; }
.nh-links a { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; height: 2.75rem; padding: 0 .7rem; border: 1.5px solid #1d2a24; border-radius: 999px; color: #1d2a24; font-weight: 700; font-size: .88rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nh-links a:hover { text-decoration: none; background: #fff; }
.nh a:focus-visible, .nh button:focus-visible { outline: 3px solid #23614b; outline-offset: 2px; }
/* Chains in the visitor's state: one row of pills that scrolls sideways, fixed height (owner 2026-12-25). */
.nh-ch { grid-column: 1 / -1; min-width: 0; }
.nh-chips { list-style: none; margin: 0; padding: 0 0 2px; display: flex; gap: .5rem; height: 2.85rem; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.nh-chips::-webkit-scrollbar { display: none; }
.nh-chips li { flex: none; }
.nh-chips a { display: flex; align-items: center; gap: .45rem; height: 2.75rem; padding: 0 .9rem; border: 1.5px solid #1d2a24; border-radius: 999px; color: #1d2a24; font-weight: 700; font-size: .88rem; white-space: nowrap; }
.nh-chips a b { font-variant-numeric: tabular-nums; color: #23614b; }
.nh-chips a:hover { text-decoration: none; background: #fff; }
@media (min-width: 760px) {
  .nh { padding: 1.1rem 1.4rem 1.2rem; }
  .nh-cols { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); column-gap: 1.6rem; row-gap: .6rem; }
  .nh-stores { grid-row: span 2; }
  .nh-list li:nth-child(n+4) { display: flex; }
  .nh-wait { height: 17rem; }
}
@media (prefers-color-scheme: dark) {
  .nh { border-color: rgba(255, 255, 255, .3); background: var(--card); color: var(--ink); }
  .nh-kick, .nh-cd { color: var(--tint); }
  .nh h3, .nh-meta, .nh-wait, .nh-foot, .nh-rule { color: var(--ink-2); }
  .nh-meta b { color: var(--ink); }
  .nh-list li, .nh-wait, .nh-foot { border-color: rgba(255, 255, 255, .12); }
  .nh-si .sn:hover, .nh-foot a { color: var(--tint); }
  .nh .dir, .nh-btn { background: var(--g-600); }
  .nh .dir:hover, .nh-btn:hover { background: var(--g-500); }
  .nh-dep { background: #1d2b26; }
  .nh-links a { border-color: rgba(255, 255, 255, .3); color: var(--ink); }
  .nh-links a:hover { background: #1d2b26; }
  .nh-chips a { border-color: rgba(255, 255, 255, .3); color: var(--ink); }
  .nh-chips a b { color: var(--tint); }
  .nh-chips a:hover { background: #1d2b26; }
  .nh a:focus-visible, .nh button:focus-visible { outline-color: var(--gold); }
}
@media print { .nh { display: none; } }`;

const NAV = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M21 3 3 10.5l7.5 3 3 7.5z"/></svg>';
const SHOW = 5; // rows drawn; phones show the first 3 (CSS)

export function start(api) {
  const box = document.getElementById('near-home'), dataEl = document.getElementById('home-data');
  if (!box || !dataEl || box.dataset.on) return;
  box.dataset.on = '1';
  const { getJSON, countyStores, miles, esc, num, TYPES, track } = api;
  const root = document.documentElement;
  const data = JSON.parse(dataEl.textContent);
  const kinds = JSON.parse(document.getElementById('kind-data')?.textContent || '{}');
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  const V = new URL(import.meta.url).search;
  const helpers = import(`/assets/js/near.js${V}`);
  let seq = 0;

  const address = (s, st) => [s.a, s.ci, `${st} ${s.z || ''}`.trim()].filter(Boolean).join(', ');
  const dirUrl = (s, st) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(s.a ? `${s.n}, ${address(s, st)}` : `${s.lat},${s.lon}`)}`;
  const row = (x, fmtMiles) => `<li data-id="${x.s.id}" data-t="${esc(x.s.t)}" data-json="${esc(x.json)}"><div class="nh-si">`
    + `<button type="button" class="sn">${esc(x.s.n)}</button><span class="nh-meta">${esc(TYPES[x.s.t] || '')} · <b>${esc(fmtMiles(x.d))}</b></span></div>`
    + `<a class="dir" href="${esc(dirUrl(x.s, x.st))}" data-ll="${esc(`${x.s.lat},${x.s.lon}`)}"${x.s.a ? ` data-ad="${esc(address(x.s, x.st))}"` : ''} target="_blank" rel="noopener nofollow" aria-label="Directions to ${esc(x.s.n)}">${NAV}<span>Directions</span></a></li>`;

  function depositHtml(code, name) {
    const d = data.dep[code];
    if (!d) {
      return `<div class="nh-dep"><h3>${esc(name)} deposit dates</h3><p class="nh-when">Check your notice</p>`
        + `<p class="nh-rule">We have not found an official page with the whole ${esc(name)} schedule. Your approval notice lists your date, or call the number on the back of your card.</p>`
        + `<a class="nh-btn" href="${esc(data.hub)}" data-nh="deposit_hub">Other states</a></div>`;
    }
    const [when, rule, single, url, first, last] = d;
    return `<div class="nh-dep"><h3>${esc(name)} deposit dates</h3><p class="nh-when">${single ? `On <b>${esc(when)}</b> of every month` : `<b>${esc(when)}</b> of every month`}</p>`
      + `<em class="nh-cd" data-dcd="${first},${last}" data-o="Going out now" data-p="In" aria-hidden="true"></em>`
      + `<p class="nh-rule">${single ? 'Everyone in the state gets benefits on the same day.' : `Your day depends on ${esc(rule)}.`}</p>`
      + `<a class="nh-btn" href="${esc(url)}" data-nh="deposit">${single ? `See the ${esc(name)} calendar` : `Find my day in ${esc(name)}`}</a></div>`;
  }

  function chainsHtml(list, name) {
    if (!list?.length) return '';
    return `<div class="nh-ch"><h3>Chains that take EBT in ${esc(name)}</h3><ul class="nh-chips">${list.map(([n, u, c]) => `<li><a href="${esc(u)}" data-nh="chain">${esc(n)} <b>${num(c)}</b></a></li>`).join('')}<li><a href="/chains/" data-nh="chains">All chains</a></li></ul></div>`;
  }

  function frame(title, body) {
    return `<section class="nh" aria-labelledby="nh-h"><div class="nh-top"><p class="nh-kick">Your area</p><h2 id="nh-h">${esc(title)}</h2></div><div class="nh-cols">${body}</div></section>`;
  }

  function mark(code, name) {
    for (const t of document.querySelectorAll('.tl.you')) { t.classList.remove('you'); t.removeAttribute('aria-label'); }
    const key = document.querySelector('.you-key');
    if (key) { key.querySelector('b').textContent = name || ''; key.classList.toggle('on', !!name); }
    // "Shop online with EBT" at the top of the page: the button goes straight to this visitor's state list.
    const go = document.getElementById('shop-home-go'), shop = JSON.parse(document.getElementById('shop-data')?.textContent || '{}');
    if (go) {
      const x = code && shop[code];
      go.href = x ? x[0] : '/shop-online/';
      go.textContent = x ? `See the ${x[1]} online stores in ${x[2]}` : 'Find online stores in your state';
    }
    const t = code && document.querySelector(`.tl[data-st="${code}"]`);
    if (t) { t.classList.add('you'); t.setAttribute('aria-label', `${t.textContent}, your state`); }
  }

  async function draw(v) {
    const my = ++seq;
    if (!v) { box.innerHTML = ''; root.classList.remove('hloc'); mark(''); return; }
    root.classList.add('hloc');
    const place = v.place || 'your saved location';
    const waiting = frame(`Near ${place}`, `<div class="nh-stores"><h3>Closest stores</h3><p class="nh-wait">Finding stores near you…</p></div>`);
    if (!box.firstChild) box.innerHTML = waiting;
    let counties, fmtMiles;
    const chainsP = getJSON('/data/chains-by-state.json').catch(() => ({}));
    try {
      ({ fmtMiles } = await helpers);
      counties = (await getJSON('/data/counties.json'))
        .map(([lat, lon, json, label, st, url]) => ({ json, label, st, url, d: miles(v, { lat, lon }) }))
        .sort((a, b) => a.d - b.d).slice(0, 4);
    } catch { if (my === seq) { box.innerHTML = ''; root.classList.remove('hloc'); } return; }
    if (my !== seq) return;
    const c0 = counties[0];
    if (!c0 || c0.d > 150) {
      box.innerHTML = frame('Location saved', '<div class="nh-stores"><h3>Closest stores</h3><p class="nh-wait">No stores on this site are near your saved location. Search a ZIP code or city instead.</p></div>');
      mark('');
      return;
    }
    const st = kinds[c0.st] || { n: c0.st, u: '/' };
    mark(c0.st, st.n);
    const found = [];
    for (const c of counties) {
      try { for (const s of await countyStores(c.json)) if (!s.p && s.lat != null && s.lon != null) found.push({ s, st: c.st, json: c.json, d: miles(v, s) }); } catch { /* offline: fewer */ }
    }
    const chainsBy = await chainsP;
    if (my !== seq) return;
    found.sort((a, b) => a.d - b.d);
    const list = found.slice(0, SHOW);
    const stores = list.length
      ? `<ol class="nh-list">${list.map((x) => row(x, fmtMiles)).join('')}</ol>`
      : '<p class="nh-wait">Stores could not load. Check your connection and try again.</p>';
    const county = `${c0.label}, ${c0.st}`;
    box.innerHTML = frame(`Near ${v.place || county}`,
      `<div class="nh-stores"><h3>Closest stores</h3>${stores}<p class="nh-foot"><a href="${esc(c0.url)}" data-nh="county">All stores in ${esc(c0.label)}</a> <span>Straight line, not driving distance.</span></p></div>`
      + depositHtml(c0.st, st.n)
      + `<div class="nh-links"><a href="${esc(st.u)}" data-nh="state">${esc(st.n)}: ${num(st[''] || 0)} stores</a><a href="#states" data-nh="map">${esc(c0.st)} on the map</a></div>`
      + chainsHtml(chainsBy[c0.st], st.n));
    if (typeof window.ebtnDepTick === 'function') window.ebtnDepTick();
  }

  box.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-nh]');
    if (a) track('home_near_click', { link: a.dataset.nh });
  });
  window.addEventListener('ebtn:loc', (e) => draw(e.detail).catch(() => {}));
  draw(api.loc()).catch(() => {});
}

const go = () => window.ebtnApi && start(window.ebtnApi);
if (window.ebtnApi) go(); else document.addEventListener('DOMContentLoaded', go);
