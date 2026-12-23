// Home page extras (owner 2026-12-23: "the home page ... should have at least some [deposit dates] and when someone
// pin their location it should show them their stuff on the home page"). CLAUDE.md "Home: deposit dates and near you".
//  - depositHome(): the static "EBT deposit dates" section, for everyone (crawlable): the biggest states with a
//    deposit page, their window, and a link to the hub. Facts only from deposit-data.mjs (official state pages).
//  - nearSlot(): the empty #near-home box at the top of main, the inline data assets/js/home.js needs (each state's
//    deposit window and rule) and a tiny loader that imports home.js only when a location is saved or arrives.
//  - LOC_HEAD: an inline <head> script (home only) that adds html.hloc before first paint when a location is saved,
//    so the box's space is reserved and nothing the visitor is looking at moves when it fills in.
import { esc } from './html.mjs';
import { DEPOSIT_HUB, depositModel, depositUrl, hasDeposit } from './deposit.mjs';
import { ordinal } from '../../assets/js/deposit.js';

export const HOME_DEPOSIT_N = 8;
const win = (m) => (m.first === m.last ? `the ${ordinal(m.first)}` : `${ordinal(m.first)} to ${ordinal(m.last)}`);

// Same rule as site.js readLoc (localStorage ebtn-loc, finite lat/lon, at most 30 days old). Kept tiny.
export const LOC_HEAD = `<script>(function(d){try{var v=JSON.parse(localStorage.getItem('ebtn-loc'));if(v&&isFinite(v.lat)&&isFinite(v.lon)&&v.lat!==null&&v.lon!==null&&Math.abs(Date.now()-v.at)<2592e6)d.classList.add('hloc')}catch(e){}})(document.documentElement)</script>`;

/** "EBT deposit dates" on the home page: the HOME_DEPOSIT_N states with a page and the most stores. */
export function depositHome(states) {
  const withPage = states.filter((s) => hasDeposit(s.code));
  const top = [...withPage].sort((a, b) => b.stores.length - a.stores.length).slice(0, HOME_DEPOSIT_N);
  const tiles = top.map((s) => {
    const m = depositModel(s.code);
    return `<li><a href="${depositUrl(s)}"><span>${esc(s.name)}</span><b>${win(m)}</b><small>${m.key === 'single' ? 'Same day for everyone' : 'of every month'}</small></a></li>`;
  }).join('');
  return `<section class="dep-home" aria-labelledby="dep-home-h">
<div class="sec-head"><h2 id="dep-home-h">EBT deposit dates</h2><p class="steps-note">From each state agency's own page</p></div>
<p class="dep-home-lead">Each state loads SNAP benefits on its own days. Pick your state to find your day and your next deposit date.</p>
<ul class="dep-tiles">${tiles}</ul>
<p class="dep-home-more"><a class="pill-dark" href="${DEPOSIT_HUB}">All ${withPage.length} states with deposit dates</a> <span>Not listed? Your approval notice has your date, or call the number on the back of your card.</span></p>
</section>`;
}

/** Inline data for home.js: per state with a page, [window, rule or '', single day or 0]. */
function depositData(states) {
  const out = {};
  for (const s of states) {
    if (!hasDeposit(s.code)) continue;
    const m = depositModel(s.code);
    out[s.code] = [win(m), m.key === 'single' ? '' : m.rule, m.key === 'single' ? m.first : 0, depositUrl(s)];
  }
  return out;
}

/** The personal box (filled by assets/js/home.js), its data and the loader. __ASSETV__ is filled by build.mjs. */
export function nearSlot(states) {
  const data = JSON.stringify({ dep: depositData(states), hub: DEPOSIT_HUB }).replace(/</g, '\\u003c');
  return `<div id="near-home" class="nh-slot" data-private data-near-list></div>
<script type="application/json" id="home-data">${data}</script>
<script>(function(){var d=0;function go(){if(d)return;d=1;var s=document.createElement('script');s.type='module';s.src='/assets/js/home.js?v=__ASSETV__';document.head.appendChild(s)}if(document.documentElement.classList.contains('hloc'))go();addEventListener('ebtn:loc',function(e){if(e.detail)go()})})()</script>`;
}
