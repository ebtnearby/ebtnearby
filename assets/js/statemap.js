// Home page state tile map: tooltips with each state's numbers (owner 2026-12-22). Imported by site.js only when
// the page has the tile map. Each tile's numbers are in the page (hidden #tip-XX, also the tile's
// aria-describedby). Mouse hover or keyboard focus shows them in a tip; on touch the first tap shows the tip with
// an Open link and a second tap on the same tile opens the state. Picking a kind rewrites the count and rank line.
// state_tile_hover: once per state per page view, after the tip has been shown for 400 ms (at once on touch), so
// sweeping the mouse across the map sends nothing. The wave is CSS only; .tip-on and .off (map out of view) pause it.
const $ = (id) => document.getElementById(id);
const num = (n) => Number(n).toLocaleString('en-US');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Tip styles: theme colours only (light and dark through the CSS variables). Print hides .tl-tip in site.css.
const CSS = `.tl-tip { position: absolute; z-index: 6; left: 0; top: 0; width: max-content; max-width: min(260px, calc(100% - 16px)); padding: 10px 12px; border-radius: 12px; border: 1px solid var(--sep); background: var(--card); color: var(--ink); box-shadow: 0 8px 26px rgba(0, 0, 0, .28); font-size: .9rem; line-height: 1.35; pointer-events: none; animation: tip-in .15s ease-out; }
.tl-tip.pin { pointer-events: auto; }
.tl-tip > b, .tl-tip > span { display: block; }
.tl-tip > span:empty { display: none; }
.tl-tip > b { font-size: 1rem; }
.tl-tip .tc { font-weight: 700; }
.tl-tip .tr, .tl-tip .tx { color: var(--ink-2); font-size: .85rem; margin-top: 2px; }
.tl-tip .one { display: table; color: var(--gold-ink); background: var(--gold); border-radius: 6px; padding: 1px 7px; font-weight: 800; margin-top: 4px; }
.tl-go { display: flex; align-items: center; justify-content: center; min-height: 44px; margin-top: 8px; padding: 0 14px; border-radius: 10px; background: var(--tint); color: var(--tint-ink); font-weight: 800; }
.tl-go:hover { text-decoration: none; }
@keyframes tip-in { from { opacity: 0; transform: translateY(3px); } }
@media (prefers-reduced-motion: reduce) { .tl-tip { animation: none; } }`;
const track = (en, p) => { try { if (typeof window.track === 'function') window.track(en, p); } catch { /* never breaks the page */ } };

export function init() {
  const tmap = document.querySelector('.tilemap');
  if (!tmap || !$('kind-data') || tmap.dataset.tips) return;
  tmap.dataset.tips = '1';
  const data = JSON.parse($('kind-data').textContent);
  const box = tmap.closest('.mapbox');
  const NOUN = { '': ['store', 'stores'], SM: ['supermarket', 'supermarkets'], SS: ['super store', 'super stores'], GR: ['grocery store', 'grocery stores'], FM: ['farmers market or farm', 'farmers markets and farms'], SP: ['specialty store', 'specialty stores'], CV: ['convenience store', 'convenience stores'], RM: ['Restaurant Meals Program restaurant', 'Restaurant Meals Program restaurants'], ON: ['store online', 'stores online'] };
  const tiles = [...tmap.querySelectorAll('.tl')];
  const extra = new Map(tiles.map((a) => { const x = $(`tip-${a.dataset.st}`)?.querySelector('.tx'); return [a.dataset.st, x ? x.textContent : '']; }));
  const relabel = (k) => {
    const n = (st) => (k ? data[st][k][0] : data[st]['']);
    const rows = Object.keys(data).map((st) => [st, n(st)]).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
    const rank = {};
    rows.forEach(([st, v], i) => { rank[st] = i && v === rows[i - 1][1] ? rank[rows[i - 1][0]] : i + 1; });
    const [one, many] = NOUN[k] || NOUN[''];
    for (const a of tiles) {
      const st = a.dataset.st, d = $(`tip-${st}`);
      a.removeAttribute('title');
      if (!d) continue;
      d.querySelector('.tc').textContent = `${num(n(st))} ${n(st) === 1 ? one : many}.`;
      const tr = d.querySelector('.tr');
      tr.textContent = rank[st] <= 5 ? `#${rank[st]} in the US for ${many}.` : '';
      tr.classList.toggle('one', rank[st] === 1);
      const x = d.querySelector('.tx');
      if (x) x.textContent = k && x.dataset.k === k ? '' : extra.get(st);
    }
  };
  relabel((document.querySelector('.kind[aria-pressed="true"]') || {}).dataset?.kind || '');
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.append(css);
  const tip = document.createElement('div');
  tip.className = 'tl-tip';
  tip.hidden = true;
  box.append(tip);
  let cur = null, pinned = false, touch = false, dwell = 0;
  const seen = new Set();
  const hide = () => { clearTimeout(dwell); cur = null; pinned = false; tip.hidden = true; tmap.classList.remove('tip-on'); };
  const show = (a, pin) => {
    const st = a.dataset.st, d = $(`tip-${st}`);
    if (!d) return;
    cur = a; pinned = pin;
    tip.innerHTML = d.innerHTML + (pin ? `<a class="tl-go" href="${esc(a.getAttribute('href'))}">Open ${esc(data[st].n)} →</a>` : '');
    tip.classList.toggle('pin', pin);
    tip.hidden = false;
    tmap.classList.add('tip-on');
    const b = box.getBoundingClientRect(), r = a.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const left = Math.max(8, Math.min(r.left - b.left + r.width / 2 - w / 2, b.width - w - 8));
    const above = r.top - b.top - h - 8;
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(above >= 4 ? above : r.bottom - b.top + 8)}px`;
    clearTimeout(dwell);
    if (!seen.has(st)) dwell = setTimeout(() => { seen.add(st); track('state_tile_hover', { state: st }); }, pin ? 0 : 400);
  };
  tmap.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse'; });
  tmap.addEventListener('pointerover', (e) => { const a = e.target.closest('.tl'); if (e.pointerType === 'mouse' && a && a !== cur) show(a, false); });
  tmap.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pinned && !tmap.contains(document.activeElement)) hide(); });
  tmap.addEventListener('focusin', (e) => { const a = e.target.closest('.tl'); if (a && !touch) show(a, false); });
  tmap.addEventListener('focusout', (e) => { if (!pinned && !tmap.contains(e.relatedTarget)) hide(); });
  tmap.addEventListener('click', (e) => {
    const a = e.target.closest('.tl');
    if (!a || !touch || e.detail === 0 || (a === cur && pinned)) return; // keyboard, mouse or a second tap: open
    e.preventDefault();
    show(a, true);
  });
  document.addEventListener('keydown', (e) => { touch = false; if (e.key === 'Escape' && !tip.hidden) hide(); });
  document.addEventListener('pointerdown', (e) => { if (!tip.hidden && !tmap.contains(e.target) && !tip.contains(e.target)) hide(); });
  document.addEventListener('click', (e) => { const b = e.target.closest('.kind'); if (b) { hide(); relabel(b.dataset.kind); } });
  let wide = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== wide) { wide = window.innerWidth; hide(); } });
  if ('IntersectionObserver' in window) new IntersectionObserver(([en]) => tmap.classList.toggle('off', !en.isIntersecting)).observe(tmap);
}
