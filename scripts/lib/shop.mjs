// "Stores that take EBT online": the hub /shop-online/ and one page per state /shop-online/<state>/, from USDA's
// SNAP Online Retailers lists (lib/online.mjs, read once a month). CLAUDE.md "Shop online".
// Facts on these pages only from USDA's pages: the lists themselves and its "Stores Accepting SNAP Online" page
// (online SNAP in all 50 states and DC, not yet in Guam and the Virgin Islands; SNAP pays for eligible food only,
// never delivery, service or other fees; check the store's site for delivery to your address).
import { SITE } from './config.mjs';
import { breadcrumbSchema, breadcrumbs, esc, faq, h1Count, num, plural } from './html.mjs';
import { depositUrl, hasDeposit } from './deposit.mjs';
import { NYC, ONLINE_HUB_SOURCE, sourceUrl } from './online.mjs';

export const SHOP_HUB = '/shop-online/';
export const shopUrl = (state) => `${SHOP_HUB}${state.slug}/`;
/** True when the state has a list (and so a page). */
export const hasShop = (online, code) => !!online?.states?.[code]?.stores?.length;
export const WIDE = 10; // a store on this many state lists or more counts as "available in many states"

const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const key = (n) => n.toLowerCase();

/** On how many state lists each store name appears (NYC not counted: it repeats New York). */
function reach(online) {
  const m = new Map();
  for (const [k, s] of Object.entries(online.states)) {
    if (k === NYC) continue;
    for (const x of s.stores) m.set(key(x.n), (m.get(key(x.n)) || 0) + 1);
  }
  return m;
}

const storeLink = (s) => (s.u
  ? `<a href="${esc(s.u)}" target="_blank" rel="nofollow noopener noreferrer">${esc(s.n)}</a><small>${esc(host(s.u))}</small>`
  : `<span>${esc(s.n)}</span>`);
const storeList = (list) => `<ul class="shop-list">${list.map((s) => `<li>${storeLink(s)}</li>`).join('')}</ul>`;

/** The three facts every page states, from USDA's page. */
const FACTS = `<ul class="shop-facts">
<li><strong>SNAP pays for eligible food only.</strong> Delivery, service and other fees can't be paid with SNAP, so have another way to pay them.</li>
<li><strong>Check the store's website</strong> to see if it delivers to your address or offers pickup near you.</li>
<li><strong>Pay only on the store's own checkout page.</strong> Never type your EBT card number or PIN on a site you reached from a text, an ad or a link someone sent you.</li>
</ul>`;

const NOTE = `Not affiliated with USDA or any store. No store pays to be listed here.`;

export function shopIndex(states, online) {
  const crumbs = [['Home', '/'], ['Shop online with EBT', SHOP_HUB]];
  const withList = states.filter((s) => hasShop(online, s.code));
  const r = reach(online);
  const first = new Map();
  for (const s of withList) for (const x of online.states[s.code].stores) if (!first.has(key(x.n))) first.set(key(x.n), x);
  const wide = [...r].filter(([, n]) => n >= WIDE).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => ({ ...first.get(k), states: n }));
  const main = `${breadcrumbs(crumbs)}
<h1>Stores that take EBT online</h1>
<p class="lead">You can use SNAP EBT to buy groceries online in all 50 states and DC, at stores USDA approves for online SNAP. Guam and the US Virgin Islands do not have online SNAP yet. Pick your state to see its list.</p>
${FACTS}
<h2>Pick your state</h2>
<ul class="dep-hub shop-hub">${withList.map((s) => `<li><a href="${shopUrl(s)}"><span>${esc(s.name)}</span><b>${num(online.states[s.code].stores.length)}</b></a><small>stores and services</small></li>`).join('')}</ul>
${wide.length ? `<h2 id="many">Available in many states</h2><p class="note">On ${WIDE} or more state lists. Delivery areas differ, so check your state's list and the store's site.</p>
<ul class="shop-list">${wide.map((s) => `<li>${storeLink(s)}<em>${num(s.states)} states</em></li>`).join('')}</ul>` : ''}
<p class="source">From USDA's lists of SNAP online retailers (<a href="${ONLINE_HUB_SOURCE}" rel="noopener">Food and Nutrition Administration</a>), checked ${esc(day(online.checked))}. ${NOTE} ${esc(SITE.disclaimer)}</p>`;
  return {
    path: SHOP_HUB,
    title: 'Stores that take EBT online: SNAP online grocery shopping by state',
    description: `Where to shop online with SNAP EBT in all 50 states and DC: USDA's list of approved online stores for each state, with links. Checked ${day(online.checked)}.`,
    main,
    schema: [breadcrumbSchema(crumbs)],
  };
}

export function shopPage(state, online) {
  const list = online.states[state.code];
  const r = reach(online);
  const name = state.name;
  const wide = list.stores.filter((s) => (r.get(key(s.n)) || 0) >= WIDE);
  const local = list.stores.filter((s) => (r.get(key(s.n)) || 0) < WIDE);
  const nyc = state.code === 'NY' ? (online.states[NYC]?.stores || []).filter((s) => !list.stores.some((x) => key(x.n) === key(s.n))) : [];
  const crumbs = [['Home', '/'], ['Shop online', SHOP_HUB], [name, shopUrl(state)]];
  const n = list.stores.length;
  const has = (re) => list.stores.find((s) => re.test(s.n));
  const qa = [];
  for (const [label, re] of [['Amazon', /^amazon$/i], ['Walmart', /^walmart$/i], ['Aldi', /^aldi\b/i]]) {
    qa.push([`Can I use EBT on ${label} in ${name}?`, has(re)
      ? `Yes. USDA lists ${esc(has(re).n)} as an online SNAP retailer in ${esc(name)}. Check its site to see if it delivers to your address.`
      : `${esc(label)} is not on USDA's online SNAP list for ${esc(name)} as of ${esc(day(list.checked))}.`]);
  }
  qa.push(['Can I pay for delivery with SNAP?', 'No. SNAP pays for eligible food only. Delivery, service and other fees have to be paid another way.']);
  qa.push(['Can this site check my EBT balance?', 'No. EBTNearby never asks for your card number, PIN or balance. Use the phone number on the back of your card or your state\'s official EBT website.']);
  const links = [`<li><a href="${esc(state.url)}">Shop in person: ${num(state.stores.length)} stores take EBT in ${esc(name)}</a></li>`,
    hasDeposit(state.code) ? `<li><a href="${esc(depositUrl(state))}">When does EBT reload in ${esc(name)}? Deposit dates</a></li>` : '',
    `<li><a href="${SHOP_HUB}">Online stores in other states</a></li>`].join('');
  const main = `${FACTS}
${wide.length ? `<section><h2>Stores in many states</h2>${storeList(wide)}</section>` : ''}
${local.length ? `<section><h2>${wide.length ? 'Local and regional stores' : 'Stores'}</h2>${storeList(local)}</section>` : ''}
${nyc.length ? `<section><h2>Also listed for New York City</h2><p class="note">USDA keeps a separate list for New York City. These are on it and not on the New York State list.</p>${storeList(nyc)}</section>` : ''}
<ul class="jump">${links}</ul>
<p class="source">From USDA's <a href="${esc(sourceUrl(name))}" rel="noopener">${esc(name)} SNAP online retailers page</a>${nyc.length ? ` and its <a href="${esc(sourceUrl('New York City'))}" rel="noopener">New York City page</a>` : ''} (Food and Nutrition Administration), checked ${esc(day(list.checked))}. Store links go where USDA's list points. ${NOTE}</p>`;
  return {
    path: shopUrl(state),
    hero: { crumbs, h1: h1Count(plural(n, 'store', 'stores'), `${n === 1 ? 'takes' : 'take'} EBT online in ${name}`),
      sub: `USDA's list of stores and services that accept SNAP EBT online in ${esc(name)}, checked ${esc(day(list.checked))}. Tap a store to open its website.` },
    main, after: faq(qa),
    title: `Stores that take EBT online in ${name}: ${n} SNAP online retailers`,
    description: `${n} stores accept SNAP EBT online in ${name}, from USDA's list${has(/^amazon$/i) ? ', including Amazon' : ''}${has(/^walmart$/i) ? ' and Walmart' : ''}. Links to each store, delivery fee rules and safety tips.`,
    schema: [breadcrumbSchema(crumbs), faqSchema(qa)],
  };
}

const strip = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
export function faqSchema(items) {
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) };
}

/**
 * The home page's main event (owner 2026-12-24: "it should be the main event"): first section of the home page.
 * Static and crawlable; home.js swaps the button for the visitor's own state when a location is saved
 * (data-shop: { code: [url, count, name] }).
 */
export function shopHome(states, online) {
  if (!online?.checked) return '';
  const withList = states.filter((s) => hasShop(online, s.code));
  const r = reach(online);
  const first = new Map();
  for (const s of withList) for (const x of online.states[s.code].stores) if (!first.has(key(x.n))) first.set(key(x.n), x);
  const wide = [...r].filter(([, n]) => n >= WIDE).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([k, n]) => ({ ...first.get(k), states: n }));
  const top = [...withList].sort((a, b) => online.states[b.code].stores.length - online.states[a.code].stores.length || a.name.localeCompare(b.name)).slice(0, 6);
  const data = Object.fromEntries(withList.map((s) => [s.code, [shopUrl(s), online.states[s.code].stores.length, s.name]]));
  return `<section class="shop-home" aria-labelledby="shop-home-h">
<div class="shop-home-text">
<p class="kicker">New · from USDA's lists</p>
<h2 id="shop-home-h">Shop online <span class="hl">with EBT</span></h2>
<p class="shop-home-lead"><b>${num(r.size)} stores</b> take SNAP EBT online across all 50 states and DC. Pick your state to see its list, then check each store's site for delivery to your address. Delivery fees can't be paid with SNAP.</p>
<p class="shop-home-cta"><a class="btn-gold" id="shop-home-go" href="${SHOP_HUB}">Find online stores in your state</a></p>
<p class="shop-home-states">${top.map((s) => `<a href="${shopUrl(s)}">${esc(s.name)} <b>${num(online.states[s.code].stores.length)}</b></a>`).join('')}<a href="${SHOP_HUB}">All states &rarr;</a></p>
</div>
${wide.length ? `<div class="shop-home-wide"><h3>In the most states</h3><ul>${wide.map((s) => `<li><a href="${SHOP_HUB}#many"><span>${esc(s.n)}</span><b>${num(s.states)}</b></a></li>`).join('')}</ul><p class="note">Number of states where USDA lists it. Checked ${esc(day(online.checked))}.</p></div>` : ''}
<script type="application/json" id="shop-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
</section>`;
}

/** Online store counts for the home page's "Pick a kind of store": { unique stores nationwide, per state code }. */
export function onlineCounts(online) {
  if (!online?.checked) return null;
  const by = {};
  for (const [k, s] of Object.entries(online.states)) if (k !== NYC) by[k] = s.stores.length;
  return { unique: reach(online).size, by };
}

// Chain names against USDA's online store names ("CVS" matches "CVS Banners", "Hy-Vee" matches "HyVee",
// "Whole Foods Market" matches "Whole Foods"). Word-by-word, so "Target" never matches "Targeted".
const words = (n) => n.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019.-]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
const starts = (a, b) => b.length <= a.length && b.every((w, i) => a[i] === w);
/** State codes where USDA lists this chain for online SNAP, in USDA's order (no New York City duplicate). */
export function chainOnlineStates(name, online) {
  if (!online?.checked) return [];
  const cw = words(name);
  return Object.entries(online.states).filter(([k]) => k !== NYC)
    .filter(([, s]) => s.stores.some((x) => { const ow = words(x.n); return starts(ow, cw) || (ow.length >= 2 && starts(cw, ow)) || ow.join('') === cw.join(''); }))
    .map(([k]) => k);
}

/** Map chain name -> number of states where USDA lists it for online SNAP (only chains with at least one). */
export function chainOnline(chains, online) {
  const out = new Map();
  for (const c of chains) {
    const n = chainOnlineStates(c.name, online).length;
    if (n) out.set(c.name, n);
  }
  return out;
}
