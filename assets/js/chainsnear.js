// /chains/ "In <State>" row (owner 2026-12-25: "when location is set users should see chains in their state that
// takes ebt"). Loaded by the chains page's loader only when a location is saved (html.hloc) or one arrives
// (ebtn:loc). The state is the one of the nearest county (the same counties.json as Near me). One row of pills,
// fixed height, in a slot the page reserves while html.hloc is set, so nothing moves. Removed with the location.
// Privacy: the row is [data-private] (no ui_click: its links name the state); its only event is chains_near_click
// { link: 'chain' | 'state' }, never the state or a place.
function start(api) {
  const box = document.getElementById('chains-near'), names = JSON.parse(document.getElementById('chains-st')?.textContent || '{}');
  if (!box || box.dataset.on) return;
  box.dataset.on = '1';
  const { getJSON, miles, esc, num, track } = api;
  const root = document.documentElement;
  let seq = 0;
  async function draw(v) {
    const my = ++seq;
    if (!v) { box.innerHTML = ''; root.classList.remove('hloc'); return; }
    root.classList.add('hloc');
    let counties, by;
    try { [counties, by] = await Promise.all([getJSON('/data/counties.json'), getJSON('/data/chains-by-state.json')]); } catch { counties = null; }
    if (my !== seq) return;
    const near = counties && counties.map(([lat, lon, , , st]) => ({ st, d: miles(v, { lat, lon }) })).sort((a, b) => a.d - b.d)[0];
    const st = near && near.d <= 150 && names[near.st];
    const list = st && by[near.st];
    if (!list?.length) { box.innerHTML = ''; root.classList.remove('hloc'); return; }
    box.innerHTML = `<h2>Chains that take EBT in ${esc(st[0])}</h2><ul class="cn-chips">${list.map(([n, u, c]) => `<li><a href="${esc(u)}" data-cn="chain">${esc(n)} <b>${num(c)}</b></a></li>`).join('')}<li><a href="${esc(st[1])}" data-cn="state">All ${esc(st[0])} stores</a></li></ul>`;
  }
  box.addEventListener('click', (e) => { const a = e.target.closest('a[data-cn]'); if (a) track('chains_near_click', { link: a.dataset.cn }); });
  window.addEventListener('ebtn:loc', (e) => draw(e.detail).catch(() => {}));
  draw(api.loc()).catch(() => {});
}
const go = () => window.ebtnApi && start(window.ebtnApi);
if (window.ebtnApi) go(); else document.addEventListener('DOMContentLoaded', go);
