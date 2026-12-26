// Every page type. Each returns { path, title, description, main, schema, noindex? }.
// build.mjs wraps it in layout(), hashes it for lastmod and writes it.
import { COUNTY_MIN, ZIP_MIN, dupOf, fullLists, sameShare } from './quality.mjs';
import { PAGE_LIST_MAX, INCENTIVES, RECENT_DAYS, SITE, STATES, TYPES, TYPE_LIST_MAX } from './config.mjs';
import { byName, cityKey, nearest, typeCounts } from './model.mjs';
import { findCounty, normPlace, snapShareLine } from './census.mjs';
import { COUNT_FLOOR, LILA_NOTE, accessLines, foodAccessLine, lramLine, roundCount } from './foodaccess.mjs';
import { chainStateNote, cityNote, countyNote, incUrl, stateNote, typeNote, zipNote } from './notes.mjs';
import {
  PULLED, appCard, icon, breadcrumbSchema, breadcrumbs, confirmNote, esc, faq, filters, groupHead, h1Count, lower, num, typeNoun,
  placeLinks, placeListSchema, plural, sideList, sourceLine, statTiles, storeItem, storeList, storeListSchema,
  typeCounts as typeCountsHtml,
} from './html.mjs';
import { mapPanel } from './html.mjs';
import { DATE_NOTE, changeOpts } from './recent.mjs';
import { depositUrl, hasDeposit } from './deposit.mjs';
import { hasHelp, helpOf, helpUrl } from './helpline.mjs';
import { SHOP_HUB, chainOnline, chainOnlineStates, faqSchema, hasShop, onlineCounts, shopHome, shopUrl } from './shop.mjs';
import { LOC_HEAD, depositHome, nearSlot } from './home.mjs';

/** Hero of a store-list page: "<gold>N stores</gold> take EBT in Place", the date line and type tiles. */
function listHero(crumbs, n, place, counts, state) {
  const all = n === 1 ? 'The 1 store is a USDA-authorized SNAP retailer' : `All ${num(n)} are USDA-authorized SNAP retailers`;
  return {
    crumbs,
    h1: h1Count(plural(n, 'store', 'stores'), `${n === 1 ? 'takes' : 'take'} EBT in ${place}`),
    sub: `${all} as of ${PULLED}. Tap a store for details or get directions.`,
    subShort: `USDA-authorized as of ${PULLED}.`,
    tiles: statTiles(counts, typeLinks(state)),
  };
}
const withCount = (list) => list.map((c) => ({ ...c, count: c.stores.length }));

/** Links from type codes to this state's type pages, or to the state page section that lists a small type. */
function typeLinks(state) {
  const links = {};
  for (const t of TYPES) if (t.slug) links[t.code] = typeUrl(t, state);
  return links;
}
// A state's Restaurant Meals Program restaurants below RMP_MIN are a section of the national RMP page, not of the state page.
export const typeUrl = (t, state) => (state.typePages?.has(t.code) ? `/${state.slug}/${t.slug}/`
  : t.code === 'RM' ? `/restaurant-meals-program/#st-${state.slug}` : `/${state.slug}/#type-${t.slug}`);

/** Where a state's new or stopped stores are listed: its own page, a section of the national page, or nowhere. */
function changesUrl(kind, state, n) {
  if (!n) return '';
  return state.changePages?.[kind] ? `/${state.slug}/${KIND[kind].slug}/` : `/${KIND[kind].slug}/#st-${state.slug}`;
}

function describeCounts(counts, max = 3) {
  const parts = TYPES.filter((t) => counts.get(t.code) > 0)
    .sort((a, b) => counts.get(b.code) - counts.get(a.code))
    .slice(0, max)
    .map((t) => `${num(counts.get(t.code))} ${typeNoun(t, counts.get(t.code))}`);
  return parts.join(', ');
}

/** Short FAQ built from the place's own numbers. */
function placeFaq(place, counts, state) {
  const rm = counts.get('RM') || 0, fm = counts.get('FM') || 0;
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const big = (counts.get('SM') || 0) + (counts.get('SS') || 0);
  return faq([
    [`How many stores take EBT in ${place}?`,
      `${num(total)} retailers in ${esc(place)} were authorized to accept SNAP EBT when the data was pulled on ${PULLED}: ${esc(describeCounts(counts, 4))}.`],
    [`Where can I buy groceries with EBT in ${place}?`,
      big ? `${plural(big, 'supermarket or super store is', 'supermarkets and super stores are')} on this list, and they usually carry the widest choice of SNAP-eligible food. Grocery, specialty and convenience stores also accept EBT for eligible food.`
        : 'No supermarkets or super stores are listed here. Grocery, specialty and convenience stores on this list accept EBT for eligible food.'],
    [`Can I use EBT at restaurants in ${place}?`,
      rm ? `${plural(rm, 'restaurant takes', 'restaurants take')} part in the Restaurant Meals Program here. It is only open to SNAP households where everyone is 60 or older, has a disability, or is homeless (and their spouses), in states that run it.`
        : `No Restaurant Meals Program restaurants are listed in ${esc(place)}. The program only runs in some states and only serves SNAP households that are elderly, disabled or homeless.`],
    [`Do farmers markets in ${place} accept EBT?`,
      fm ? `${plural(fm, 'farmers market or farm is', 'farmers markets and farms are')} authorized to accept SNAP here. Markets often run EBT at an information booth where you swipe your card for tokens.`
        : `No farmers markets are listed in ${esc(place)} right now. ${fmHint(state)}`],
    ['Can this site check my EBT balance?',
      'No. EBTNearby never asks for your card number, PIN or balance. Use the phone number on the back of your card or your state\'s official EBT website.'],
  ]);
}

/** Where to look for farmers markets in the state: its type page, its section of the state page, or none. */
function fmHint(state) {
  if (!state) return 'Check the state page for markets nearby.';
  const n = state.stores.filter((s) => s.t === 'FM').length;
  if (!n) return `USDA's list has no farmers markets in ${esc(state.name)} right now.`;
  const fm = TYPES.find((t) => t.code === 'FM');
  return `Check the <a href="${esc(typeUrl(fm, state))}">${esc(state.name)} farmers markets ${state.typePages?.has('FM') ? 'page' : 'list'}</a> for markets nearby.`;
}

/**
 * "Food access in <place>" section (#food-access) on county and state pages: households with no car and SNAP
 * households far from a SNAP store, and low income and low access census tracts (foodaccess.mjs). Area figures
 * only, never tied to a store. `lead` is an extra first line (the state's supermarket share). '' with no data.
 */
function accessSection(fa, rec, label, scope, lead = '') {
  const lines = [lead, ...accessLines(fa, rec, label)].filter(Boolean);
  if (!lines.length) return '';
  return `<section class="access" id="food-access"><h2>Food access in ${esc(label)}</h2>
<ul class="plain">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
<p class="note">${esc(LILA_NOTE)} These are figures for areas of the ${scope}, added up from census tracts. They say nothing about any one store. <a href="/food-deserts/">What these measures mean</a></p>
</section>`;
}

function crumbsFor(state, ...rest) {
  return [['Home', '/'], [state.name, state.url], ...rest];
}


// ---------------------------------------------------------------- state
export function statePage(state, ctx) {
  const counts = typeCounts(state.stores);
  const n = state.stores.length;
  const crumbs = [['Home', '/'], [state.name, state.url]];
  const counties = state.counties.map((c) => ({ ...c, count: c.stores.length }));
  const cities = state.cities.filter((c) => c.hasPage).sort((a, b) => b.stores.length - a.stores.length).slice(0, 40);
  const inc = state.stores.filter((s) => s.inc).length;
  const ch = ctx.changes.get(state.code) || { added: [], removed: [] };
  const hero = { ...listHero(crumbs, n, state.name, counts, state),
    sub: `As of ${PULLED}, ${num(n)} retailers in ${esc(state.name)} are authorized to accept SNAP on an EBT card, across ${plural(state.counties.length, 'county', 'counties')}. Pick your county or city.` };
  const li = (url, text) => `<li>${url ? `<a href="${esc(url)}">${text}</a>` : text}</li>`;
  // Below the quality bar (quality.mjs): small counties and small store types are listed here, not on pages.
  const small = state.counties.filter((c) => !c.hasPage);
  const folded = TYPES.filter((t) => t.slug && t.code !== 'RM' && !state.typePages.has(t.code)).map((t) => ({ t, list: state.stores.filter((s) => s.t === t.code) })).filter((x) => x.list.length);
  const main = `${ctx.census ? `<p class="context">${esc(snapShareLine(ctx.census, ctx.census.states[normPlace(state.name)], state.name))}</p>` : ''}
${stateNote(state, ctx)}
${confirmNote}
<ul class="jump">
  ${inc ? li(incUrl(state), `${plural(inc, 'store with a SNAP incentive program', 'stores with SNAP incentive programs')}`) : ''}
  ${counts.get('RM') ? li(typeUrl(TYPES.find((t) => t.code === 'RM'), state), `${plural(counts.get('RM'), 'restaurant', 'restaurants')} in the Restaurant Meals Program`) : ''}
  ${li(changesUrl('added', state, ch.added.length), `${num(ch.added.length)} new in the last ${RECENT_DAYS} days`)}
  ${li(changesUrl('removed', state, ch.removed.length), `${num(ch.removed.length)} stopped taking SNAP in the last ${RECENT_DAYS} days`)}
  ${li(`/${state.slug}/feed.xml`, 'RSS feed of new and closed stores')}
  ${hasDeposit(state.code) ? li(depositUrl(state), `When does EBT reload in ${esc(state.name)}? Deposit dates`) : ''}
  ${hasHelp(state.code) ? li(helpUrl(state), `EBT customer service: ${esc(helpOf(state.code).phone)}`) : ''}
  ${hasShop(ctx.online, state.code) ? li(shopUrl(state), `${plural(ctx.online.states[state.code].stores.length, 'store takes', 'stores take')} EBT online in ${esc(state.name)}`) : ''}
</ul>
${placeLinks('Stores that take EBT by county', counties)}
${placeLinks(`Chains that take EBT in ${state.name}`, chainsIn(state, ctx))}
${small.length ? `<section class="list"><h2>Stores in ${esc(state.name)}'s smaller ${state.code === 'LA' ? 'parishes' : 'counties'}</h2><p class="note">Places with fewer than ${COUNTY_MIN} stores are listed here instead of on a page of their own.</p>
${small.map((c) => groupHead(c.label, c.stores.length).replace('<h3 ', `<h3 id="${esc(c.slug)}" `) + storeList(c.stores, c.json)).join('\n')}</section>` : ''}
${folded.map(({ t, list }) => `<section class="list"><h2 id="type-${t.slug}">${esc(list.length === 1 ? t.one : t.many)} in ${esc(state.name)} <small>(${num(list.length)})</small></h2>${storeListByCounty(list, state)}</section>`).join('\n')}
${stateAccess(ctx.foodAccess, state)}
${sourceLine}`;
  const aside = `${sideList(`Top cities in ${state.name}`, withCount(cities.slice().sort((a, b) => b.stores.length - a.stores.length).slice(0, 12)), { grid: true })}${appCard}`;
  return {
    path: state.url, hero, aside, after: placeFaq(state.name, counts, state),
    title: `Where to use EBT in ${state.name}: ${num(n)} SNAP stores by county`,
    description: `${num(n)} stores in ${state.name} accept EBT (SNAP): ${describeCounts(counts)}. Find stores by county and city with addresses and directions. Updated when USDA updates its list.`,
    main,
    schema: [breadcrumbSchema(crumbs), placeListSchema(`Counties in ${state.name} with SNAP EBT stores`, counties)],
  };
}

/** Chains with a chain-in-state page in this state, most locations first. */
function chainsIn(state, ctx) {
  return (ctx.chains || []).map((c) => ({ c, cs: c.byState?.[state.code] })).filter((x) => x.cs?.hasPage)
    .sort((a, b) => b.cs.stores.length - a.cs.stores.length || a.c.name.localeCompare(b.c.name))
    .map(({ c, cs }) => ({ name: c.name, url: cs.url, count: cs.stores.length }));
}

/** The state's food access section, led by its supermarket share (same wording as county pages). */
function stateAccess(fa, state) {
  const rec = fa?.states?.[normPlace(state.name)];
  return rec ? accessSection(fa, rec, state.name, 'state', lramLine(fa, rec, state.name)) : '';
}

// ---------------------------------------------------------------- county
export function countyPage(county, state, ctx) {
  const counts = typeCounts(county.stores);
  const n = county.stores.length;
  const place = `${county.label}, ${state.code}`;
  const crumbs = crumbsFor(state, [county.label, county.url]);
  const byCity = new Map();
  for (const s of county.stores) {
    const k = cityKey(s.ci);
    if (!byCity.has(k)) byCity.set(k, []);
    byCity.get(k).push(s);
  }
  const groups = county.cities
    .map((city) => ({ city, stores: byCity.get(city.key) || [] }))
    .filter((g) => g.stores.length)
    .sort((a, b) => a.city.name.localeCompare(b.city.name));
  // Very large counties: cities that have their own page are linked, not listed store by store.
  const big = n > PAGE_LIST_MAX;
  const linked = big ? groups.filter((g) => g.city.hasPage) : [];
  const listed = big ? groups.filter((g) => !g.city.hasPage) : groups;
  const listedStores = listed.flatMap((g) => g.stores);
  const near = nearest(county, state.counties, 8).map((c) => ({ ...c, count: c.stores.length }));
  const cityPages = county.cities.filter((c) => c.hasPage).map((c) => ({ ...c, count: c.stores.length }));
  // A city that is most of this county has no page of its own (quality.mjs): say so where people look for it.
  const main1 = county.mainCity;
  const hero = listHero(crumbs, n, place, counts, state);
  if (main1) hero.sub = `${num(main1.stores.length)} of them are in ${esc(main1.name)}. ${hero.sub}`;
  const main = `${confirmNote}
${ctx.census ? `<p class="context">${esc(snapShareLine(ctx.census, findCounty(ctx.census.counties, county.label, state.name), county.label))}</p>` : ''}
${foodAccessLine(ctx.foodAccess, county.label, state.name) ? `<p class="context">${esc(foodAccessLine(ctx.foodAccess, county.label, state.name))}</p>` : ''}
${countyNote(county, state)}
${filters(counts, listedStores.filter((s) => s.inc).length)}
${mapPanel(county.label, { json: [county.json] })}
${big ? `${placeLinks(`Towns in ${county.label}`, linked.map((g) => ({ ...g.city, count: g.stores.length })))}<p class="note">${esc(county.label)} has ${num(n)} stores. To keep pages light, stores in these towns are listed on each town's page.</p>` : ''}
<section class="list" data-json="${esc(county.json)}">
<h2>${big ? `${num(listedStores.length)} stores in smaller places` : `All ${num(n)} stores in ${esc(county.label)}`}</h2>
${listed.map((g) => groupHead(g.city.name, g.stores.length, g.city.hasPage ? ` <a class="more" href="${esc(g.city.url)}">${esc(g.city.name)} page</a>` : '').replace('<h3 ', `<h3 id="${esc(g.city.slug)}" `) + storeList(g.stores, county.json)).join('\n')}
</section>
${accessSection(ctx.foodAccess, findCounty(ctx.foodAccess?.counties, county.label, state.name), county.label, state.code === 'LA' ? 'parish' : 'county')}
${sourceLine}`;
  const townsNear = withCount(nearest(county, state.cities.filter((c) => c.hasPage && !county.cities.includes(c)), 8));
  const aside = sideList('Counties nearby', near)
    + (big ? '' : sideList(`Towns in ${county.label}`, cityPages, { grid: true }))
    + sideList('Towns nearby', townsNear, { grid: true }) + appCard;
  return {
    path: county.url, hero, aside, after: placeFaq(place, counts, state),
    bar: { kind: 'county', n },
    tools: true,
    title: `Where to use EBT in ${place}${main1 ? ` (${main1.name})` : ''}: ${num(n)} SNAP stores`,
    description: `${num(n)} stores in ${county.label}, ${state.name}${main1 ? `, most of them in ${main1.name},` : ''} accept EBT (SNAP): ${describeCounts(counts)}. Addresses, store types and directions. Updated when USDA updates its list.`,
    main,
    schema: [breadcrumbSchema(crumbs), storeListSchema(`SNAP EBT stores in ${place}`, big ? listedStores : county.stores)],
  };
}

// ---------------------------------------------------------------- city
export function cityPage(city, state, ctx) {
  const counts = typeCounts(city.stores);
  const n = city.stores.length;
  const place = `${city.name}, ${state.code}`;
  const crumbs = crumbsFor(state, [city.county.label, city.county.url], [city.name, city.url]);
  const withPages = state.cities.filter((c) => c.hasPage);
  const near = nearest(city, withPages, 8).map((c) => ({ ...c, count: c.stores.length }));
  // Stores of one city can sit in several county files: group by county so each list knows its JSON.
  const split = city.zips.length > 0;
  const listed = split ? city.stores.filter((s) => !s.z) : city.stores;
  const byCounty = city.counties.map((c) => ({ c, stores: listed.filter((s) => s.countySlug === c.slug) })).filter((g) => g.stores.length);
  // ZIP codes below ZIP_MIN have no page of their own: they are listed here, one group each (#zip-<zip>).
  const smallZips = split ? city.smallZips : [];
  const zipGroup = (z) => city.counties.map((c) => ({ c, stores: z.stores.filter((s) => s.countySlug === c.slug) })).filter((g) => g.stores.length)
    .map((g, i) => (i ? '' : groupHead(`ZIP ${z.zip}`, z.stores.length).replace('<h3 ', `<h3 id="zip-${esc(z.zip)}" `)) + storeList(g.stores, g.c.json)).join('');
  const hero = listHero(crumbs, n, place, counts, state);
  const main = `${confirmNote}
${cityNote(city, state)}
${filters(counts, [...listed, ...smallZips.flatMap((z) => z.stores)].filter((s) => s.inc).length)}
${mapPanel(city.name, { json: city.counties.map((c) => c.json), city: city.name })}
${split ? `${placeLinks(`Stores in ${city.name} by ZIP code`, [...city.zips, ...city.smallZips].sort((a, b) => a.zip.localeCompare(b.zip)).map((z) => ({ ...z, name: z.zip, count: z.stores.length })))}<p class="note">${esc(city.name)} has ${num(n)} stores. To keep pages light, each ZIP code with ${ZIP_MIN} or more stores has its own list; smaller ones are listed below.</p>` : ''}
${smallZips.length ? `<section class="list"><h2>${num(smallZips.reduce((a, z) => a + z.stores.length, 0))} stores in smaller ZIP codes</h2>${smallZips.map(zipGroup).join('\n')}</section>` : ''}
<section class="list">
${listed.length ? `<h2>${split ? `${num(listed.length)} more without a ZIP code (small farms and home vendors)` : `All ${num(n)} stores in ${esc(city.name)}`}</h2>` : ''}
${byCounty.map((g) => (byCounty.length > 1 ? groupHead(`In ${g.c.label}`, g.stores.length) : '') + storeList(g.stores, g.c.json)).join('\n')}
</section>
${sourceLine}`;
  const aside = sideList(`${city.name} is in`, withCount(city.counties)) + sideList('Towns nearby', near, { grid: true }) + appCard;
  return {
    path: city.url, hero, aside, after: placeFaq(place, counts, state),
    bar: { kind: 'city', n, split: city.county.stores.length > PAGE_LIST_MAX, countyShare: city.county.stores.length <= PAGE_LIST_MAX && city.county.hasPage ? sameShare(city.stores, city.county.stores) : 0 },
    tools: true,
    title: `Where to use EBT in ${place}: ${num(n)} SNAP stores`,
    description: `${num(n)} stores in ${city.name}, ${state.name} accept EBT (SNAP): ${describeCounts(counts)}. Addresses, store types and directions. Updated when USDA updates its list.`,
    main,
    schema: [breadcrumbSchema(crumbs), split ? placeListSchema(`ZIP codes in ${place} with SNAP EBT stores`, city.zips) : storeListSchema(`SNAP EBT stores in ${place}`, city.stores)],
  };
}

// ---------------------------------------------------------------- ZIP area inside a big city
export function zipPage(z, city, state) {
  const counts = typeCounts(z.stores);
  const n = z.stores.length;
  const place = `${city.name}, ${state.code} ${z.zip}`;
  const crumbs = crumbsFor(state, [city.county.label, city.county.url], [city.name, city.url], [z.zip, z.url]);
  const byCounty = city.counties.map((c) => ({ c, stores: z.stores.filter((s) => s.countySlug === c.slug) })).filter((g) => g.stores.length);
  const nearZips = nearest(z, city.zips, 8).map((x) => ({ ...x, count: x.stores.length }));
  const nearTowns = nearest(z, state.cities.filter((c) => c.hasPage && c !== city), 8).map((c) => ({ ...c, count: c.stores.length }));
  const hero = listHero(crumbs, n, place, counts, state);
  const main = `${confirmNote}
${zipNote(z, city, state)}
${filters(counts, z.stores.filter((s) => s.inc).length)}
${mapPanel(`ZIP ${z.zip}`, { json: byCounty.map((g) => g.c.json), zip: z.zip })}
<section class="list">
<h2>All ${num(n)} stores in ${esc(z.zip)}</h2>
${byCounty.map((g) => storeList(g.stores, g.c.json)).join('\n')}
</section>
<p><a href="${esc(city.url)}">All ${num(city.stores.length)} stores in ${esc(city.name)}</a></p>
${sourceLine}`;
  const aside = sideList('ZIP codes nearby', nearZips.map((x) => ({ ...x, name: x.zip })), { grid: true }) + sideList('Towns nearby', nearTowns, { grid: true }) + appCard;
  return {
    path: z.url, hero, aside, after: placeFaq(place, counts, state),
    bar: { kind: 'zip', n },
    tools: true,
    title: `Where to use EBT in ${place}: ${num(n)} SNAP stores`,
    description: `${num(n)} stores in ZIP ${z.zip}, ${city.name}, ${state.name} accept EBT (SNAP): ${describeCounts(counts)}. Addresses and directions, updated when USDA updates its list.`,
    main,
    schema: [breadcrumbSchema(crumbs), storeListSchema(`SNAP EBT stores in ${place}`, z.stores)],
  };
}

// ---------------------------------------------------------------- store type (per state)
const TYPE_INTRO = {
  FM: 'Farmers markets and farms on this list are authorized to take SNAP. Many markets swipe your EBT card at a central booth and give you tokens to spend at stalls. Markets are often seasonal, so check before you go. For small farms and home vendors we show only the city and county, not a home address.',
  RM: 'The Restaurant Meals Program lets some SNAP households buy prepared meals at participating restaurants. It is only open to households where everyone is 60 or older, has a disability, or is homeless (and their spouses). Ask your SNAP office if you qualify.',
  SM: 'Supermarkets usually carry the widest range of SNAP-eligible food: fresh produce, meat, dairy, bread and staples.',
  SS: 'Super stores are large stores that sell groceries alongside other goods. EBT covers only the eligible food items.',
  GR: 'Grocery stores here are smaller food stores that are authorized to take SNAP EBT for eligible food.',
  SP: 'Specialty stores focus on one kind of food, such as meat, seafood, bakery goods or produce, and accept SNAP EBT for it.',
  CV: 'Convenience stores accept SNAP EBT for eligible food only. Prices are often higher and choices smaller than at grocery stores.',
};

// ---------------------------------------------------------------- Restaurant Meals Program
// Only what USDA's Restaurant Meals Program page says (read 2026-12-22): a state option; who qualifies; restaurants
// approved by the state and authorized by USDA; the card is coded by the state and declined for anyone else; the
// states that run it, with Illinois limited to Cook and Franklin counties. No other state rule is stated here.
export const RMP_URL = 'https://www.fna.usda.gov/snap/retailer/restaurant-meals-program';
export const RMP_STATES = { AZ: '', CA: '', IL: 'Cook and Franklin counties only', MD: '', MA: '', MI: '', NY: '', RI: '', VA: '' };
const RMP_CHECKED = 'December 2026';

const rmpListed = () => Object.entries(RMP_STATES).map(([c, limit]) => {
  const st = STATES.find((x) => x.code === c);
  return `${st.name}${limit ? ` (${limit})` : ''}`;
}).sort().join(', ').replace(/, ([^,]*)$/, ' and $1');

/** Plain explainer: who can use the program, that the state opts in, how the card works. `state` adds its line. */
function rmpAbout(state, n) {
  let line = '';
  if (state) {
    line = state.code in RMP_STATES
      ? `${esc(state.name)} is on USDA's list of states that run the program${RMP_STATES[state.code] ? ` (${esc(RMP_STATES[state.code])})` : ''}.`
      : `USDA's Restaurant Meals Program page does not list ${esc(state.name)} among the states that run the program (checked ${RMP_CHECKED}), although its retailer list has ${plural(n, 'restaurant', 'restaurants')} here. Ask your SNAP office before you count on it.`;
  }
  return `<section class="rmp-about">
<h2>Who can use the Restaurant Meals Program</h2>
<p>The Restaurant Meals Program lets some SNAP households buy prepared meals at restaurants with their EBT card. It is a state option: it runs only in states that choose to offer it, and only at restaurants the state approves and USDA authorizes. ${line}</p>
<p>You can use it if you get SNAP in a state that runs the program and everyone in your household is 60 or older, has a disability (gets disability or blindness payments, or disability retirement benefits from a government agency), or is homeless. The spouse of someone who qualifies can use it too.</p>
<h2>How to use your card</h2>
<p>If you qualify, your state sets up your EBT card so it works at restaurants in the program; for anyone else the card is declined. Ask the restaurant before you order whether it still takes EBT for meals.</p>
<p class="note">Source: <a href="${RMP_URL}" rel="noopener">USDA's Restaurant Meals Program page</a> (checked ${RMP_CHECKED}). States that run it, per that page: ${esc(rmpListed())}.</p>
</section>`;
}

export function rmpNational(states, ctx) {
  const rm = TYPES.find((t) => t.code === 'RM');
  const rows = states.map((s) => ({ s, list: s.stores.filter((x) => x.t === 'RM').sort(byName) })).filter((r) => r.list.length);
  const total = rows.reduce((a, r) => a + r.list.length, 0);
  // States below RMP_MIN (or whose list repeats another page) get a section here, not a page.
  const small = rows.filter((r) => !r.s.typePages.has('RM'));
  const crumbs = [['Home', '/'], ['Restaurant Meals Program', '/restaurant-meals-program/']];
  const top = [...rows].sort((a, b) => b.list.length - a.list.length)[0];
  const main = `${breadcrumbs(crumbs)}
<h1>${num(total)} ${total === 1 ? 'restaurant takes' : 'restaurants take'} EBT through the Restaurant Meals Program</h1>
<p class="lead">As of ${PULLED}, USDA's list of SNAP retailers has ${plural(total, 'restaurant', 'restaurants')} in the Restaurant Meals Program, in ${plural(rows.length, 'state', 'states')}. Pick your state to see each restaurant with its address.</p>
${rmpAbout(null)}
${rows.length ? `<section><h2>By state</h2><ul class="cols places">${rows.map((r) => `<li><a href="${esc(typeUrl(rm, r.s))}"><span>${esc(r.s.name)}</span><b>${num(r.list.length)}</b></a></li>`).join('')}</ul></section>` : '<p>USDA\'s list has no Restaurant Meals Program restaurants right now.</p>'}
${small.length ? confirmNote : ''}
${small.map((r) => `<section class="list"><h2 id="st-${r.s.slug}">${esc(r.s.name)} <small>(${num(r.list.length)})</small></h2>${r.s.code in RMP_STATES ? '' : `<p class="note">USDA's Restaurant Meals Program page does not list ${esc(r.s.name)} among the states that run the program (checked ${RMP_CHECKED}). Ask your SNAP office before you count on it.</p>`}${storeListByCounty(r.list, r.s)}</section>`).join('\n')}
${sourceLine}`;
  return {
    path: '/restaurant-meals-program/',
    tools: true,
    title: `Restaurant Meals Program: ${num(total)} restaurants that take EBT, by state`,
    description: 'Restaurants that take SNAP EBT through the Restaurant Meals Program, by state: who can use it (elderly, disabled or homeless SNAP households), how the card works, and every restaurant in USDA\'s list.',
    main,
    after: faq([
      ['Who can use EBT at a restaurant?', 'Only SNAP households in a state that runs the Restaurant Meals Program, where everyone is 60 or older, has a disability, or is homeless. The spouse of someone who qualifies can use it too.'],
      ['Which states run the Restaurant Meals Program?', `Per USDA's page (checked ${RMP_CHECKED}): ${esc(rmpListed())}.`],
      ['Which state has the most Restaurant Meals Program restaurants?', top ? `${esc(top.s.name)}, with ${num(top.list.length)} as of ${PULLED}.` : 'None are listed right now.'],
      ['How do I know if my card works at a restaurant?', 'If you qualify, your state sets up your card for the program; otherwise it is declined at the restaurant. Ask the restaurant before you order.'],
    ]),
    schema: [breadcrumbSchema(crumbs), placeListSchema('States with Restaurant Meals Program restaurants', rows.map((r) => ({ name: r.s.name, url: typeUrl(rm, r.s) })))],
  };
}

export function typePage(type, state, ctx) {
  const stores = state.stores.filter((s) => s.t === type.code).sort(byName);
  const n = stores.length;
  const url = `/${state.slug}/${type.slug}/`;
  const rm = type.code === 'RM';
  const crumbs = crumbsFor(state, [rm ? 'Restaurant Meals Program' : type.many, url]);
  const counties = state.counties
    .map((c) => ({ ...c, count: c.stores.filter((s) => s.t === type.code).length }))
    .filter((c) => c.count);
  let list;
  if (n <= TYPE_LIST_MAX) {
    list = `<section class="list"><h2>All ${num(n)} ${esc(lower(type.many))} by county</h2>${counties
      .map((c) => `<h3>${esc(c.label)} <small>(${num(c.count)})</small> <a class="more" href="${esc(c.url)}">all stores in ${esc(c.label)}</a></h3>${storeList(c.stores.filter((s) => s.t === type.code), c.json)}`)
      .join('\n')}</section>`;
  } else {
    list = `<section><h2>${esc(type.many)} by county</h2><p>There are too many to list on one page. Pick a county to see each store with its address.</p><ul class="cols places">${counties
      .map((c) => `<li><a href="${esc(c.url)}"><span>${esc(c.label)}</span><b>${num(c.count)}</b></a></li>`)
      .join('')}</ul></section>`;
  }
  const others = TYPES.filter((t) => t !== type && t.slug && state.typePages.has(t.code))
    .map((t) => ({ name: t.many, url: `/${state.slug}/${t.slug}/`, count: state.stores.filter((s) => s.t === t.code).length }));
  const main = `${breadcrumbs(crumbs)}
${rm ? `<h1>${num(n)} ${n === 1 ? 'restaurant takes' : 'restaurants take'} EBT in ${esc(state.name)} through the Restaurant Meals Program</h1>
<p class="lead">As of ${PULLED}, ${plural(n, 'restaurant', 'restaurants')} in ${esc(state.name)} ${n === 1 ? 'is' : 'are'} authorized to accept SNAP EBT for prepared meals, in ${plural(counties.length, 'county', 'counties')}. Only some SNAP households can use them: see who below.</p>`
    : `<h1>${num(n)} ${esc(typeNoun(type, n))} ${n === 1 ? 'takes' : 'take'} EBT in ${esc(state.name)}</h1>
<p class="lead">As of ${PULLED}, ${num(n)} ${esc(typeNoun(type, n))} in ${esc(state.name)} ${n === 1 ? 'is' : 'are'} authorized to accept SNAP EBT, in ${plural(counties.length, 'county', 'counties')}. ${esc(TYPE_INTRO[type.code] || '')}</p>`}
${typeNote(type, state, ctx)}
${rm ? rmpAbout(state, n) : ''}
${confirmNote}
${list}
${placeLinks(`Other store types in ${state.name}`, others)}
${rm ? '<p><a href="/restaurant-meals-program/">Restaurant Meals Program in every state</a></p>' : ''}
${sourceLine}
${faq(rm ? [
    [`How many restaurants take EBT in ${state.name}?`, `${num(n)} in the Restaurant Meals Program, as of ${PULLED}. The county with the most is ${esc([...counties].sort((a, b) => b.count - a.count)[0]?.label || 'not listed')}.`],
    [`Who can use EBT at restaurants in ${state.name}?`, 'SNAP households where everyone is 60 or older, has a disability, or is homeless, and their spouses. Your state sets up your card for the program if you qualify.'],
    ['Can I use my EBT card at any restaurant?', 'No. Only restaurants in the program, listed here, can take EBT for meals, and only for people who qualify. Ask the restaurant before you order.'],
  ] : [
    [`How many ${lower(type.many)} take EBT in ${state.name}?`, `${num(n)}, as of ${PULLED}. The county with the most is ${esc([...counties].sort((a, b) => b.count - a.count)[0]?.label || 'not listed')}.`],
    [`Can I use my EBT card for everything at ${lower(type.many)}?`, 'No. SNAP covers food to eat at home, such as produce, meat, dairy, bread, snacks and seeds or plants that grow food. It does not cover alcohol, tobacco, vitamins, hot prepared food (outside the Restaurant Meals Program) or non-food items.'],
    ['How do I know a store still takes EBT?', 'Call the store before you go. This list is updated from public USDA data whenever USDA updates its list, but a store can stop accepting SNAP at any time.'],
  ])}`;
  return {
    path: url,
    tools: true,
    bar: { kind: rm ? 'rmp' : 'type', n },
    title: rm ? `Restaurant Meals Program in ${state.name}: ${num(n)} restaurants that take EBT` : `${type.many} that take EBT in ${state.name} (${num(n)})`,
    description: rm
      ? `${num(n)} restaurants in ${state.name} take SNAP EBT through the Restaurant Meals Program. Who can use it, how the card works, and each restaurant by county, updated when USDA updates its list.`
      : `${num(n)} ${lower(type.many)} in ${state.name} accept SNAP EBT. ${n <= TYPE_LIST_MAX ? 'Full list with addresses and directions' : 'Counts by county'}, updated when USDA updates its list.`,
    main,
    schema: [breadcrumbSchema(crumbs), n <= TYPE_LIST_MAX ? storeListSchema(`${type.many} that take EBT in ${state.name}`, stores) : placeListSchema(`${type.many} by county in ${state.name}`, counties)],
  };
}

// ---------------------------------------------------------------- incentives
// Grouped by the program in USDA's data (Incentive_Program: GusNIP, Waiver). Grantee_Name is the group that holds
// the grant: shown as its own line, and as the program's name only when the name itself names a program
// ("Double Up Food Bucks"); "Indiana Department of Health" is an organization, not a program.
const PROGRAM_WORDS = /\b(double up|food bucks|bucks|bonus|match|fresh rx|produce rx|prescription)\b/i;
function programName(s) {
  const base = INCENTIVES[s.inc] || s.inc;
  return s.g && PROGRAM_WORDS.test(s.g) ? `${s.g} (${s.inc})` : base;
}
const programKey = (s) => `${programName(s)}\u0000${s.g || ''}`;

/** "farmers markets and stores", "farmers markets" or "stores", from what the list holds. */
function incNoun(list) {
  const fm = list.filter((s) => s.t === 'FM').length;
  if (fm && fm < list.length) return 'farmers markets and stores';
  if (fm) return list.length === 1 ? 'farmers market' : 'farmers markets';
  return list.length === 1 ? 'store' : 'stores';
}

/** One program group: heading, grant holder line, stores by county (first time a county shows: id inc-<slug>). */
function programGroups(stores, state, ids, level = 'h2') {
  return [...groupBy(stores, programKey)].map(([, list]) => {
    const g = list[0].g;
    const by = programName(list[0]);
    return `<${level}>${esc(by)} <small>(${num(list.length)})</small></${level}>${g && !PROGRAM_WORDS.test(g) ? `<p class="note">Grant holder in USDA's data: ${esc(g)}.</p>` : ''}${storeListByCounty(list, state, ids)}`;
  }).join('\n');
}

export function incentivePage(state, ctx) {
  const stores = state.stores.filter((s) => s.inc).sort(byName);
  const n = stores.length;
  const url = `/${state.slug}/snap-incentives/`;
  const crumbs = crumbsFor(state, ['SNAP incentives', url]);
  const noun = incNoun(stores);
  const ids = new Set();
  const counties = [...groupBy(stores, (s) => s.countySlug)].map(([slug, list]) => ({ label: state.countyBySlug.get(slug).label, url: `#inc-${slug}`, count: list.length }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const list = programGroups(stores, state, ids);
  const main = `${breadcrumbs(crumbs)}
<h1>${num(n)} ${esc(noun)} in ${esc(state.name)} ${n === 1 ? 'offers' : 'offer'} SNAP incentives</h1>
<p class="lead">These retailers take part in a nutrition incentive program as of ${PULLED}. Incentive programs usually give extra money or discounts on fruits and vegetables when you pay with SNAP. Ask at the register or market booth how it works there.</p>
${typeCountsHtml(typeCounts(stores))}
${confirmNote}
${placeLinks(`SNAP incentive ${n === 1 ? 'store' : 'stores'} by county`, counties)}
<section class="list">${list}</section>
<p><a href="${esc(state.url)}">All stores that take EBT in ${esc(state.name)}</a> · <a href="/snap-incentives/">SNAP incentives in every state</a></p>
${sourceLine}
${faq([
    ['What is a SNAP incentive program?', 'A program that stretches SNAP dollars, usually for fruits and vegetables. Many are paid for by the federal Gus Schumacher Nutrition Incentive Program (GusNIP) and run by local groups.'],
    [`Which county in ${state.name} has the most?`, `${esc(counties[0].label)}, with ${plural(counties[0].count, 'store', 'stores')} as of ${PULLED}.`],
    ['Do I need to sign up?', 'Usually not. You pay with your EBT card and the store or market applies the incentive. Rules differ by program, so ask on site.'],
  ])}`;
  return {
    path: url,
    tools: true,
    bar: { kind: 'incentive', n },
    title: `SNAP incentives in ${state.name}: ${num(n)} ${noun} (${[...new Set(stores.map((s) => s.inc))].join(', ')})`,
    description: `${num(n)} ${noun} in ${state.name} offer SNAP nutrition incentives such as extra money for fruits and vegetables, by county and program. Addresses and directions, updated when USDA updates its list.`,
    main,
    schema: [breadcrumbSchema(crumbs), storeListSchema(`SNAP incentive stores in ${state.name}`, stores)],
  };
}

function groupBy(list, key) {
  const m = new Map();
  for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return m;
}

/** Stores grouped by county (h3 each). With `ids`, a county's first heading gets id inc-<slug>. */
function storeListByCounty(stores, state, ids = null) {
  const by = new Map();
  for (const s of stores) {
    if (!by.has(s.countySlug)) by.set(s.countySlug, []);
    by.get(s.countySlug).push(s);
  }
  return [...by].map(([slug, list]) => {
    const c = state.countyBySlug.get(slug);
    const id = ids && !ids.has(slug) ? (ids.add(slug), ` id="inc-${esc(slug)}"`) : '';
    return `<h3${id}>${esc(c.label)} <small>(${num(list.length)})</small></h3>${storeList(list, c.json)}`;
  }).join('');
}

export function incentivesNational(states, ctx) {
  const rows = states.map((s) => ({ s, n: s.stores.filter((x) => x.inc).length }));
  const withAny = rows.filter((r) => r.n);
  const total = withAny.reduce((a, r) => a + r.n, 0);
  // States below INCENTIVE_MIN (or whose list is the same as another page) get a section here, not a page.
  const small = withAny.filter((r) => !r.s.incPage);
  const crumbs = [['Home', '/'], ['SNAP incentives', '/snap-incentives/']];
  const main = `${breadcrumbs(crumbs)}
<h1>${num(total)} stores offer SNAP incentives</h1>
<p class="lead">Some SNAP retailers run nutrition incentive programs that give extra money for fruits and vegetables. As of ${PULLED}, the USDA retailer data lists ${num(total)} of them in the states this site covers.</p>
<dl class="defs">${Object.entries(INCENTIVES).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
${withAny.length
    ? `<section><h2>By state</h2><ul class="cols places">${withAny.map((r) => `<li><a href="${esc(incUrl(r.s))}"><span>${esc(r.s.name)}</span><b>${num(r.n)}</b></a></li>`).join('')}</ul></section>`
    : '<p>No stores in the states covered so far list an incentive program.</p>'}
${small.length ? confirmNote : ''}
${small.map((r) => { const list = r.s.stores.filter((x) => x.inc).sort(byName); return `<section class="list"><h2 id="st-${r.s.slug}">${esc(r.s.name)} <small>(${num(r.n)} ${esc(incNoun(list))})</small></h2>${programGroups(list, r.s, null, 'h3')}</section>`; }).join('\n')}
${sourceLine}`;
  return {
    path: '/snap-incentives/',
    title: `SNAP incentive programs: ${num(total)} stores with extra fruit and vegetable money`,
    description: 'Stores and farmers markets that offer SNAP nutrition incentives (GusNIP and others), by state. Updated from public USDA data when USDA updates its list.',
    main,
    after: faq([
      ['What is a SNAP incentive program?', 'A program that stretches SNAP dollars, usually for fruits and vegetables. Many are paid for by the federal Gus Schumacher Nutrition Incentive Program (GusNIP) and run by local groups.'],
      ['Which state has the most stores with an incentive program?', withAny.length ? `${esc([...withAny].sort((a, b) => b.n - a.n)[0].s.name)}, with ${num([...withAny].sort((a, b) => b.n - a.n)[0].n)} as of ${PULLED}.` : 'None are listed right now.'],
      ['Do I need to sign up?', 'Usually not. You pay with your EBT card and the store or market applies the incentive. Rules differ by program, so ask on site.'],
    ]),
    schema: [breadcrumbSchema(crumbs), placeListSchema('States with SNAP incentive stores', withAny.map((r) => ({ name: r.s.name, url: incUrl(r.s) })))],
  };
}

// ---------------------------------------------------------------- new and stopped
const KIND = {
  added: { slug: 'new-snap-retailers', h: (n, p) => `${num(n)} new ${n === 1 ? 'store' : 'stores'} started taking EBT in ${p}`, crumb: 'New SNAP retailers' },
  removed: { slug: 'stopped-accepting-snap', h: (n, p) => `${num(n)} ${n === 1 ? 'store' : 'stores'} stopped taking EBT in ${p}`, crumb: 'Stopped taking SNAP' },
};

const fmtDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function changesPage(kind, state, list, ctx) {
  const k = KIND[kind];
  const url = `/${state.slug}/${k.slug}/`;
  const crumbs = crumbsFor(state, [k.crumb, url]);
  const n = list.length;
  const firstWeek = ctx.firstPull;
  const intro = kind === 'added'
    ? `Stores in ${esc(state.name)} that appeared in the USDA SNAP retailer data in the last ${RECENT_DAYS} days (since ${fmtDay(ctx.recentFrom)}).`
    : `Stores in ${esc(state.name)} that dropped out of the USDA SNAP retailer data in the last ${RECENT_DAYS} days (since ${fmtDay(ctx.recentFrom)}). A store can leave the list because it closed, changed owners, or is no longer authorized. Some come back after renewing.`;
  const empty = `<p class="empty">${firstWeek ? 'This site started tracking changes with its first pull of the USDA list. Check back after USDA updates it.' : `None in the last ${RECENT_DAYS} days.`}</p>`;
  const main = `${breadcrumbs(crumbs)}
<h1>${k.h(n, esc(state.name))}</h1>
<p class="lead">${intro}</p>
${DATE_NOTE}
${kind === 'added' ? confirmNote : ''}
${n ? `<ul class="stores dated">${list.map((s) => storeItem(s, { popup: false, ...changeOpts(kind, s) })).join('')}</ul>` : empty}
<p><a href="${esc(state.url)}">All stores that take EBT in ${esc(state.name)}</a> · <a href="/${state.slug}/feed.xml">RSS feed of new and closed stores</a></p>
${sourceLine}`;
  return {
    path: url,
    tools: true,
    bar: { kind: 'changes', n },
    feed: `/${state.slug}/feed.xml`,
    title: `${kind === 'added' ? 'New stores that take EBT' : 'Stores that stopped taking EBT'} in ${state.name} (last ${RECENT_DAYS} days)`,
    description: `${num(n)} stores in ${state.name} ${kind === 'added' ? 'started' : 'stopped'} accepting SNAP EBT in the last ${RECENT_DAYS} days, from USDA retailer data.`,
    main,
    noindex: n === 0,
    schema: [breadcrumbSchema(crumbs)],
  };
}

export function changesNational(kind, states, ctx) {
  const k = KIND[kind];
  const url = `/${k.slug}/`;
  const crumbs = [['Home', '/'], [k.crumb, url]];
  const rows = states.map((s) => ({ s, list: (ctx.changes.get(s.code) || { added: [], removed: [] })[kind] }));
  const total = rows.reduce((a, r) => a + r.list.length, 0);
  // States below CHANGES_MIN get a section here instead of a page; "Most recent" covers the states with a page.
  const small = rows.filter((r) => r.list.length && !r.s.changePages?.[kind]);
  const latest = rows.filter((r) => r.s.changePages?.[kind]).flatMap((r) => r.list).sort((a, b) => b.seen.localeCompare(a.seen)).slice(0, 200);
  const dated = (list) => `<ul class="stores dated">${list.map((s) => storeItem(s, { popup: false, ...changeOpts(kind, s) })).join('')}</ul>`;
  const main = `${breadcrumbs(crumbs)}
<h1>${k.h(total, 'the last ' + RECENT_DAYS + ' days')}</h1>
<p class="lead">Changes in the USDA SNAP retailer data since ${fmtDay(ctx.recentFrom)}, found by comparing each new copy of USDA's list with the one before.</p>
${DATE_NOTE}
<section><h2>By state</h2><ul class="cols places">${rows.map((r) => { const u = changesUrl(kind, r.s, r.list.length); const body = `<span>${esc(r.s.name)}</span><b>${num(r.list.length)}</b>`; return `<li>${u ? `<a href="${esc(u)}">${body}</a>` : `<span class="row">${body}</span>`}</li>`; }).join('')}</ul></section>
${latest.length ? `<section class="list"><h2>Most recent</h2>${dated(latest)}</section>` : ''}
${small.map((r) => `<section class="list"><h2 id="st-${r.s.slug}">${esc(r.s.name)} <small>(${num(r.list.length)})</small></h2>${dated(r.list)}</section>`).join('\n')}
${total ? '' : `<p class="empty">${ctx.firstPull ? 'Tracking started with this site\'s first pull of the USDA list. Check back after USDA updates it.' : 'No changes in this period.'}</p>`}
${sourceLine}`;
  return {
    path: url,
    tools: true,
    title: `${kind === 'added' ? 'New stores that accept EBT' : 'Stores that stopped accepting EBT'} (last ${RECENT_DAYS} days)`,
    description: `${num(total)} stores ${kind === 'added' ? 'started' : 'stopped'} accepting SNAP EBT in the last ${RECENT_DAYS} days, by state. From USDA retailer data.`,
    main,
    noindex: total === 0,
    schema: [breadcrumbSchema(crumbs)],
  };
}

// ---------------------------------------------------------------- home, about (the 404 page is notfound.mjs)
// Tile map of the states (owner mockup "v2 Home"): [code, row, col]. Puerto Rico is not in the SNAP data.
const TILE_MAP = [
  ['AK', 0, 0], ['ME', 0, 11], ['VT', 1, 10], ['NH', 1, 11],
  ['WA', 2, 1], ['ID', 2, 2], ['MT', 2, 3], ['ND', 2, 4], ['MN', 2, 5], ['IL', 2, 6], ['WI', 2, 7], ['MI', 2, 8], ['NY', 2, 9], ['RI', 2, 10], ['MA', 2, 11],
  ['OR', 3, 1], ['NV', 3, 2], ['WY', 3, 3], ['SD', 3, 4], ['IA', 3, 5], ['IN', 3, 6], ['OH', 3, 7], ['PA', 3, 8], ['NJ', 3, 9], ['CT', 3, 10],
  ['CA', 4, 1], ['UT', 4, 2], ['CO', 4, 3], ['NE', 4, 4], ['MO', 4, 5], ['KY', 4, 6], ['WV', 4, 7], ['VA', 4, 8], ['MD', 4, 9], ['DE', 4, 10],
  ['AZ', 5, 2], ['NM', 5, 3], ['KS', 5, 4], ['AR', 5, 5], ['TN', 5, 6], ['NC', 5, 7], ['SC', 5, 8], ['DC', 5, 9],
  ['OK', 6, 4], ['LA', 6, 5], ['MS', 6, 6], ['AL', 6, 7], ['GA', 6, 8],
  ['HI', 7, 0], ['TX', 7, 4], ['FL', 7, 8], ['VI', 7, 11], ['GU', 8, 0],
];
const KIND_ICON = {
  '': '<path d="M4 9h16l-1-5H5zM5 9v11h14V9M10 20v-6h4v6"/>',
  SM: '<path d="M3 4h2l2.4 11h10.2L20 8H6.3"/><circle cx="9.5" cy="19.5" r="1.3" fill="currentColor"/><circle cx="16.5" cy="19.5" r="1.3" fill="currentColor"/>',
  SS: '<path d="M4 10h16l-2 10H6zM8 10l4-6 4 6M9 14v3M12 14v3M15 14v3"/>',
  GR: '<path d="M8 3h8v3H8zM7 6h10l-1 15H8zM9 11h6"/>',
  FM: '<path d="M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19l7-7"/>',
  SP: '<path d="M3 12V4h8l10 10-8 8zM7.5 7.5h.01"/>',
  CV: '<path d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2"/>',
  RM: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 3-3 7h3v11"/>',
};
const ONLINE_ICON = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M9 8h1l1.2 5h4l1-3.5H10.3M11 18h2"/></svg>';
// "Online too" is a faint watermark behind the chain (class on-wm; owner 2026-12-24: a text pill broke the cards).
const ON_VH = '<span class="vh">, also takes EBT online</span>';
const ON_IC = '<svg class="on-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>';
const kindIcon = (k) => `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${KIND_ICON[k]}</svg>`;
const KINDS = [['', 'Everything', 'Everything'], ['SM', 'Supermarkets', 'Supermarkets'], ['SS', 'Super stores', 'Super stores'], ['GR', 'Grocery stores', 'Grocery stores'],
  ['FM', 'Farmers markets and farms', 'Farmers markets'], ['SP', 'Specialty stores', 'Specialty stores'], ['CV', 'Convenience stores', 'Convenience'], ['RM', 'Restaurant Meals Program', 'Restaurants (RMP)']];

// Tooltip numbers for the state tile map (owner 2026-12-22): the store count and its national rank, plus one
// standout rank when it is in the top 5. Competition ranking (ties share a rank; zero is never ranked). Stores per
// person uses the 2020 Census population in the food access file (50 states and DC); left out without it.
export const TIP_TOP = 5;
export function rankBy(values) {
  const rows = [...values].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const rank = new Map();
  rows.forEach(([k, v], i) => rank.set(k, i && v === rows[i - 1][1] ? rank.get(rows[i - 1][0]) : i + 1));
  return rank;
}
export function stateTips(states, ctx) {
  const pop = (st) => ctx.foodAccess?.states?.[normPlace(st.name)]?.sramPop;
  const metrics = [
    { k: 'pc', label: 'stores per person', v: (st) => (pop(st) > 0 ? (st.stores.length / pop(st)) * 1e4 : 0), show: (v) => `${v.toFixed(1)} per 10,000 people` },
    { k: 'FM', label: 'farmers markets and farms', v: (st) => st.stores.filter((x) => x.t === 'FM').length, show: num },
    { k: 'inc', label: 'stores with a nutrition incentive', v: (st) => st.stores.filter((x) => x.inc).length, show: num },
    { k: 'RM', label: 'Restaurant Meals Program restaurants', v: (st) => st.stores.filter((x) => x.t === 'RM').length, show: num },
  ].map((m) => {
    const vals = new Map(states.map((st) => [st.code, m.v(st)]));
    return { ...m, vals, rank: rankBy(vals) };
  });
  const storeRank = rankBy(states.map((st) => [st.code, st.stores.length]));
  const out = new Map();
  for (const st of states) {
    const n = st.stores.length, r = storeRank.get(st.code);
    let best = null;
    for (const m of metrics) { const mr = m.rank.get(st.code); if (mr <= TIP_TOP && (!best || mr < best.r)) best = { ...m, r: mr }; }
    out.set(st.code, {
      n, r,
      line: r <= TIP_TOP ? `#${r} in the US for stores.` : '',
      x: best ? { k: best.k, r: best.r, text: `#${best.r} for ${best.label}: ${best.show(best.vals.get(st.code))}.` } : null,
    });
  }
  return out;
}
const tipHtml = (st, t) => `<span id="tip-${st.code}"><b>${esc(st.name)}:</b> <span class="tc">${plural(t.n, 'store', 'stores')}.</span> <span class="tr${t.r === 1 ? ' one' : ''}">${t.line}</span>${t.x ? ` <span class="tx${t.x.r === 1 ? ' one' : ''}" data-k="${t.x.k}">${esc(t.x.text)}</span>` : ''}</span>`;

export function homePage(states, ctx) {
  const total = states.reduce((a, s) => a + s.stores.length, 0);
  const counts = typeCounts(states.flatMap((s) => s.stores));
  const byCode = new Map(states.map((s) => [s.code, s]));
  // Per state: count and link for "Everything" and for each kind (its type page when it has one).
  const kindData = {};
  const oc = onlineCounts(ctx.online);
  const onChain = chainOnline(ctx.chains || [], ctx.online);
  for (const st of states) {
    const c = typeCounts(st.stores);
    const row = { n: st.name, u: st.url, '': st.stores.length };
    for (const [k] of KINDS) if (k) row[k] = [c.get(k) || 0, c.get(k) ? typeUrl(TYPES.find((t) => t.code === k), st) : st.url];
    if (oc) row.ON = [oc.by[st.code] || 0, hasShop(ctx.online, st.code) ? shopUrl(st) : SHOP_HUB];
    kindData[st.code] = row;
  }
  const top = [...states].sort((x, y) => y.stores.length - x.stores.length);
  const common = TYPES.filter((t) => counts.get(t.code)).sort((x, y) => counts.get(y.code) - counts.get(x.code))[0];
  const chains = ctx.chains || [];
  const statCard = (label, name, n, cls = '') => `<div class="stat ${cls}"><span><small>${label}</small><b>${esc(name)}</b></span><strong>${num(n)}</strong></div>`;
  const hero = {
    home: true,
    h1: 'Find stores that take EBT <span class="hl">near you</span>',
    sub: `<b>${num(total)}</b> SNAP retailers across all 50 states, DC and the territories. Updated from public USDA data when USDA updates its list.`,
    subShort: `<b>${num(total)}</b> SNAP retailers, updated when USDA updates its list.`,
    tiles: `<div class="stats">${common ? statCard('Most common', common.many, counts.get(common.code), 'light') : ''}${chains[0] ? statCard('Biggest chain', chains[0].name, chains[0].stores.length) : ''}${top[0] ? statCard('Most stores', top[0].name, top[0].stores.length) : ''}</div>`,
  };
  const tips = stateTips(states, ctx);
  const onMap = TILE_MAP.filter(([c]) => byCode.has(c));
  const tiles = onMap.map(([c, r, col]) => {
    const st = byCode.get(c), t = tips.get(c);
    return `<a class="tl" data-st="${c}" data-n="${t.n}" data-r="${t.r}" href="${esc(st.url)}" title="${esc(st.name)}: ${num(st.stores.length)} stores" aria-describedby="tip-${c}" style="grid-area:${r + 1}/${col + 1};--c:${col}">${c}</a>`;
  }).join('');
  const tipList = onMap.map(([c]) => tipHtml(byCode.get(c), tips.get(c))).join('');
  const topList = top.slice(0, 5).map((st, i) => `<li><a href="${esc(st.url)}"><span>${esc(st.name)}</span><b${i === 0 ? ' class="hl"' : ''}>${num(st.stores.length)}</b></a></li>`).join('');
  const chainRow = (c) => `<li><a href="${esc(c.url)}" title="${esc(c.name)}"${onChain.has(c.name) ? ' class="on-wm"' : ''}><span${c.name.length > 16 ? ' class="ln"' : ''}>${esc(c.name)}${onChain.has(c.name) ? ON_VH : ''}</span><b>${onChain.has(c.name) ? ON_IC : ''}${num(c.stores.length)}</b></a></li>`;
  // "Online" in "Pick a kind of store" (owner 2026-12-24): first, full width; the map then shows each state's
  // online list (USDA's SNAP Online Retailers) and the tiles link to /shop-online/<state>/.
  const onlineKind = oc ? `<button type="button" class="kind kind-online" data-kind="ON" aria-pressed="false">${ONLINE_ICON}<b><span class="lg">Shop online with EBT</span><span class="sm">Shop online</span></b><small>${num(oc.unique)}<span class="vh"> stores</span> online</small></button>` : '';
  const main = `${shopHome(states, ctx.online)}
${nearSlot(states)}
<div id="my-stores-home"></div>
<section class="kinds-sec">
<div class="sec-head"><h2><span class="lg">Browse by kind of store, then by state</span><span class="sm">Pick a kind of store</span></h2><p class="steps-note">1. pick a kind · 2. tap a state</p></div>
<div class="kinds" role="group" aria-label="Kind of store">${onlineKind}${KINDS.map(([k, label, short]) => `<button type="button" class="kind" data-kind="${k}" aria-pressed="${k === ''}">${kindIcon(k)}<b><span class="lg">${esc(label)}</span><span class="sm">${esc(short)}</span></b><small>${num(k ? counts.get(k) || 0 : total)}<span class="vh"> nationwide</span></small></button>`).join('')}</div>
<div class="mapbox" id="states">
  <div class="map-side">
    <p class="kicker">2. Tap a state</p>
    <h2 class="map-h"><span class="kind-name">All stores that take EBT</span> <span class="hl">in every state</span></h2>
    <p class="you-key"><span class="you-sw" aria-hidden="true"></span><span>Your state: <b></b></span></p>
    <p class="lg map-note">Point at a state for its numbers and rank. Click it to open its list.</p>
    <ol class="toplist lg">${topList}</ol>
    <details class="allstates"><summary>All 50 states, DC and territories →</summary><ul>${[...states].sort((x, y) => x.name.localeCompare(y.name)).map((st) => `<li><a href="${esc(st.url)}">${esc(st.name)}</a></li>`).join('')}</ul></details>
  </div>
  <div class="tilemap" aria-label="Map of states">${tiles}</div>
  <div class="tl-tips" hidden>${tipList}</div>
  <p class="map-foot sm">Most stores: ${esc(top[0]?.name || '')} <b class="hl">${num(top[0]?.stores.length || 0)}</b> <a href="#all-states" data-open-states>All states →</a></p>
  <script type="application/json" id="kind-data">${JSON.stringify(kindData).replace(/</g, '\\u003c')}</script>
</div>
</section>
${depositHome(states)}
${chains.length ? `<section class="chains-sec"><div class="chains-intro"><h2>Does it take EBT?</h2><p>The chains people ask about most, with how many of their stores are authorized. Tap one for every location. A phone next to the count means USDA also lists it for online SNAP; <a href="${SHOP_HUB}">see online stores</a>.</p><a class="pill-dark" href="/chains/">All ${num(chains.length)} chains</a></div><ul class="chainrows">${chains.slice(0, 10).map(chainRow).join('')}</ul><ul class="chainrows lg">${chains.slice(10, 20).map(chainRow).join('')}</ul></section>` : ''}
<div class="know">
<div>${faq([
    ['What can I buy with EBT?', 'SNAP pays for food to eat at home: fruits and vegetables, meat, fish, dairy, bread, cereal, snacks, non-alcoholic drinks, and seeds and plants that grow food. It does not pay for alcohol, tobacco, vitamins, medicine, hot foods or non-food items.'],
    ['Is this the official USDA store locator?', `No. ${esc(SITE.disclaimer)} EBTNearby republishes the public USDA retailer data in an easy-to-read format.`],
    ['Does EBTNearby ask for my card or PIN?', 'Never. Do not enter your EBT card number or PIN on any site that is not your state\'s official EBT portal. See <a href="/ebt-card-safety/">how to protect your card</a>.'],
  ]).replace('<h2>Questions</h2>', '<h2>Good to know</h2>').replace('class="faq"', 'class="faq flat"')}
${sourceLine}</div>
<section class="appcard big"><h2>Take it with you</h2><p>Save your stores, get directions, and keep your county's list on your phone even without signal.</p><button type="button" class="btn-gold" data-get-app>${icon.download}Get the app</button></section>
</div>`;
  return {
    path: '/', hero, head: LOC_HEAD,
    title: 'EBTNearby: where can I use EBT? Find SNAP stores near you',
    description: `Find ${num(total)} stores that take EBT (SNAP) by ZIP code, city or county: supermarkets, farmers markets, Restaurant Meals Program and more. Updated when USDA updates its list.`,
    main,
    schema: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: SITE.name, url: `${SITE.origin}/` },
      placeListSchema('States with stores that take SNAP EBT', top.map((st) => ({ name: st.name, url: st.url })))],
  };
}

export function aboutPage() {
  const crumbs = [['Home', '/'], ['About', '/about/']];
  const main = `${breadcrumbs(crumbs)}
<h1>About EBTNearby</h1>
<p class="lead">EBTNearby shows where you can use SNAP benefits (EBT cards), county by county and city by city.</p>
<h2>Not a government site</h2>
<p>${esc(SITE.disclaimer)} EBTNearby is independent. We do not decide which stores accept SNAP and cannot help with your case or benefits. Contact your state SNAP office for that.</p>
<h2 id="contact">Contact us</h2>
<p>Email us about wrong store information, a store that closed, or a problem with the site. We cannot help with SNAP cases or benefits; your state SNAP office can.</p>
<p><a class="btn-gold btn-mail" href="mailto:hello@ebtnearby.com?subject=EBTNearby">Email us</a></p>
<p>Our address: <a href="mailto:hello@ebtnearby.com" translate="no">hello@ebtnearby.com</a></p>
<h2>Where the data comes from</h2>
<p>We check the public SNAP retailer location data published by the USDA Food and Nutrition Administration several times a day, and download a state again only when USDA has changed it. We fix capitalization, trim stray characters from names, and compare the new data with the last copy to find stores that were added or removed. If the store count falls by more than 5% at once, we stop and keep the last good pages rather than publish a broken list. Data last pulled ${PULLED}.</p>
<p>Some county pages also show two figures that change about once a year: the share of households that get SNAP (Census Bureau, American Community Survey) and the share of people who live far from a supermarket or large grocery store (USDA Economic Research Service, Food Access Research Atlas). Far means more than 1 mile in a town, or more than 10 miles in the country, in a straight line.</p>
<p>County and state pages also have a "Food access" section from the same atlas: how many households have no car and live more than half a mile from a store that takes SNAP, how many SNAP households live far from one, and how many census tracts are low income and low access. These are figures for areas, never for a store. <a href="/food-deserts/">What these measures mean</a>.</p>
<p>Stores can stop accepting SNAP at any time. <strong>Call the store to confirm</strong> before you make a trip.</p>
<h2>Small farms</h2>
<p>Some farmers market records are individual farms or home-based vendors. For those, we show only the city and county, never a street address or map point.</p>
<h2 id="privacy">Privacy</h2>
<ul>
<li>We never ask for, collect or store EBT card numbers, PINs, balances or case numbers. This site has no balance checker and no login.</li>
<li>The ZIP and city search runs in your browser and never puts what you type in a page address. To learn which searches find nothing, we send the search words to Google Analytics, but first we remove every long number (6 digits or more), email address and phone number, so a card number, PIN or case number typed by mistake is never sent. A search of only numbers is sent only when it is a 5-digit ZIP code.</li>
<li>"Use my location" uses your location only on your device to sort nearby stores. It is never sent to us or to Google. We only count that it was used, how many stores it found and the nearest county. Stores from that list are counted by type only.</li>
<li>So we do not ask again on every visit, your location is rounded to about 100 meters and kept on your phone or computer for 30 days, with the name of the nearest county worked out on your device. It shows at the bottom of the screen as "Near" and the county name. To remove it, tap the X next to it (or "Forget my location" in the list of stores near you). After that, Near me asks again.</li>
<li>We use Google Analytics to see which pages and buttons help people: pages viewed, taps on links and buttons, how far you scroll, searches (cleaned as above) and page errors. It sets two cookies of this site (_ga, and one more whose name starts with _ga_) to tell visits apart. No ads and no Google signals. We send it with our own small script, so no Google code runs on your phone. Cloudflare, which delivers the site, may also count page views without cookies.</li>
<li>On your first visit a cookie notice names these two cookies. In Europe, the UK and Switzerland nothing is sent and no cookie is set until you tap Accept. Everywhere else visits are counted unless you tap Decline, on the notice or later under "Cookie settings" at the bottom of any page. You can change your choice there at any time, and Decline deletes the cookies.</li>
<li>Maps load only when you tap "Show these stores on a map" or "Show on a map". The map pictures come from OpenStreetMap's servers, which see your internet address and the part of the map shown, like any website you visit. Your location is never sent to them, but if you tap "Stores near me" on a map, the pictures shown are of the area around you.</li>
<li>"Report a problem" sends only the store's record number, its state and the reason you tap. Nothing you type.</li>
<li>Everything else this site keeps (your saved stores, your last store-type filter, your cookie choice, stores you reported, and pages kept for use with a weak signal) is stored only on your phone or computer and is never sent.</li>
<li>"My stores" are saved on your phone only. The app (Add to Home Screen) keeps pages you viewed on your phone so they open with a weak signal.</li>
</ul>`;
  return {
    path: '/about/',
    title: 'About EBTNearby: data source, privacy and disclaimer',
    description: 'How EBTNearby builds its list of stores that accept SNAP EBT, where the data comes from, and what we never collect.',
    main,
    schema: [breadcrumbSchema(crumbs)],
  };
}

// ---------------------------------------------------------------- food deserts (national explainer)
/**
 * /food-deserts/: what USDA's food access measures mean, nationwide figures and a by-state table linking each
 * state's #food-access section. One page only: county figures live on the county pages (no thin county pages).
 * Not built without the food access file.
 */
export function foodDesertsPage(states, ctx) {
  const fa = ctx.foodAccess;
  // Needs the household counts (food-access.json from ebtnearby-data 2026-12-22 on); an older file builds no page.
  if (!fa?.states || !Number.isFinite(fa.national?.sramHunvHalf)) return null;
  const crumbs = [['Home', '/'], ['Food deserts', '/food-deserts/']];
  const y = { lram: fa.sources?.lram?.year ?? 2019, sram: fa.sources?.sram?.year ?? 2025 };
  const n = fa.national;
  const tracts = (k, t) => (Number.isInteger(k) && Number.isInteger(t) ? `${num(k)} of ${num(t)}` : '');
  const rows = states.map((st) => ({ st, r: fa.states[normPlace(st.name)] })).filter((x) => x.r);
  const missing = states.filter((st) => !fa.states[normPlace(st.name)]).map((st) => st.name);
  const head = ['People far from a supermarket', 'Low income and low access census tracts', 'Households with no car, more than half a mile from a SNAP store'];
  const cell = (i, v) => `<td data-label="${esc(head[i])}">${v || '<span class="note">no data</span>'}</td>`;
  const table = `<div class="table-wrap"><table class="data">
<caption>Food access by state. Columns 2 and 3: supermarkets and large grocery stores, ${y.lram}. Column 4: stores that take SNAP, ${y.sram}.</caption>
<thead><tr><th scope="col">State</th>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.map(({ st, r }) => `<tr><th scope="row"><a href="${esc(st.url)}#food-access">${esc(st.name)}</a></th>${cell(0, r.lram != null ? `${Math.round(r.lram)}%` : '')}${cell(1, tracts(r.lramLila, r.lramTracts))}${cell(2, r.sramHunvHalf != null ? `about ${roundCount(r.sramHunvHalf)}` : '')}</tr>`).join('\n')}</tbody>
</table></div>`;
  const nat = [
    n.lram != null && `About ${Math.round(n.lram)}% of people in the United States live far from a supermarket or large grocery store: more than 1 mile away in a town, or more than 10 miles in the country (${y.lram}).`,
    n.sramHunvHalf && `About ${roundCount(n.sramHunvHalf)} households have no car and live more than half a mile from a store that takes SNAP (${y.sram}).`,
    n.sramSnapFar && `About ${roundCount(n.sramSnapFar)} households that get SNAP live more than 1 mile (in a town) or 10 miles (in the country) from a store that takes SNAP (${y.sram}).`,
    n.lramLila && `${num(n.lramLila)} of ${num(n.lramTracts)} census tracts are low income and low access under the supermarket measure, home to about ${roundCount(n.lramLilaPop)} people (${y.lram}).`,
    n.sramLila && `${num(n.sramLila)} of ${num(n.sramTracts)} census tracts are low income and low access when every store that takes SNAP counts, home to about ${roundCount(n.sramLilaPop)} people (${y.sram}).`,
  ].filter(Boolean);
  const main = `${breadcrumbs(crumbs)}
<h1>Food deserts: low income and low access areas by state</h1>
<p class="lead">"Food desert" is the common name for a low income area where many people live far from a store that sells a full range of food. The US Department of Agriculture measures it census tract by census tract. Here is what its measures mean, and the figures for every state.</p>
<h2>Nationwide</h2>
<ul class="plain">${nat.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
<h2>What USDA measures</h2>
<p>USDA's Economic Research Service publishes the Food Access Research Atlas. It looks at each census tract (a small area of about 4,000 people) and asks two things.</p>
<ul class="plain">
<li><strong>Low income.</strong> At least 20% of the people live in poverty, or the median family income is under 80% of the median for the state or the metro area around it.</li>
<li><strong>Low access.</strong> At least 500 people, or a third of the people, live far from the nearest store: more than 1 mile in a town (an urban tract) or more than 10 miles in the country (a rural tract), in a straight line.</li>
</ul>
<p>A tract that is both is <strong>low income and low access</strong>. This is the measure people mean by "food desert". The atlas also checks other distances: half a mile in towns with 10 miles in the country, and 1 mile in towns with 20 miles in the country.</p>
<h3>The no-car measure</h3>
<p>Distance matters most without a car. The atlas counts the households with no vehicle that live more than half a mile from the nearest store, in towns and in the country. A tract is flagged when at least 100 such households live there. EBTNearby shows how many of these households live in each county and state.</p>
<h3>Two maps, two answers</h3>
<ul class="plain">
<li><strong>Large Retailer Access Map (${y.lram}).</strong> Counts only supermarkets, supercenters and large grocery stores. This is the atlas most reports quote.</li>
<li><strong>SNAP-authorized Retailer Access Map (${y.sram}, new in 2026).</strong> Counts every store that takes SNAP (except farmers markets and delivery routes), the same stores this site lists. It finds far fewer low access areas, because a convenience store or dollar store counts as access even when it sells little fresh food.</li>
</ul>
<p>On county and state pages we show both. The share of people far from a supermarket uses the ${y.lram} map. The no-car and SNAP household counts use the ${y.sram} map, so they line up with the stores in our lists.</p>
<h2>By state</h2>
<p>Tap a state for its own figures, then a county for the county's.</p>
${table}
${missing.length ? `<p class="note">No figures for ${esc(missing.join(', '))}: the atlas covers the 50 states and the District of Columbia.</p>` : ''}
<h2>Read these numbers carefully</h2>
<ul class="plain">
<li>They describe areas, never a store. A county can have low access tracts and still have a supermarket in its main town.</li>
<li>USDA flags census tracts, not counties. We count the tracts in each county that meet the measure; we do not call a whole county a food desert.</li>
<li>Household and income figures come from Census surveys and are estimates. Small counts are left out (under ${COUNT_FLOOR} households).</li>
<li>Distances are in a straight line. The road trip is usually longer.</li>
</ul>
<p class="source">Source: USDA Economic Research Service, <a href="https://www.ers.usda.gov/data-products/food-access-research-atlas/download-the-data" rel="noopener">Food Access Research Atlas</a>, Large Retailer Access Map (${y.lram}) and SNAP-authorized Retailer Access Map (${y.sram}). Public domain (CC0). Added up from census tracts to counties and states by EBTNearby.</p>
${faq([
    ['Is my county a food desert?', 'USDA does not label counties. It flags census tracts. Open your county page and look for "Food access": it says how many of the county\'s tracts are low income and low access, and how many households have no car and live far from a store that takes SNAP.'],
    ['Why do the two maps disagree?', `The ${y.lram} map counts only supermarkets and large grocery stores. The ${y.sram} map counts every store that takes SNAP, including convenience and dollar stores, so far fewer places look low access on it.`],
    ['Does this mean the stores near me do not sell fresh food?', 'No. These figures are about distance in an area, not about any store. Call a store to ask what it carries, and check the list on your county page for supermarkets and grocery stores near you.'],
    ['How often do these numbers change?', `USDA updates the atlas every few years. The supermarket map is from ${y.lram} and the SNAP store map from ${y.sram}. We check for a new release twice a year.`],
  ])}`;
  return {
    path: '/food-deserts/',
    title: 'Food deserts by state: low income and low access areas (USDA data)',
    description: `What a food desert is in USDA's terms, households with no car far from a store that takes SNAP, and low income and low access census tracts for every state, from the Food Access Research Atlas.`,
    main,
    schema: [breadcrumbSchema(crumbs)],
  };
}

// ---------------------------------------------------------------- chains
export function chainPage(chain, ctx) {
  const n = chain.stores.length;
  const counts = typeCounts(chain.stores);
  const rm = (counts.get('RM') || 0) / n >= 0.5;
  const crumbs = [['Home', '/'], ['Chains', '/chains/'], [chain.name, chain.url]];
  // A state row links to the chain-in-state page when there is one; when the state is most of the chain (its
  // page would repeat this one) to the county list below; else to the state page.
  const byState = ctx.states.map((s) => {
    const cs = chain.byState?.[s.code];
    const url = cs?.why === 'chainStateNational' ? `#in-${s.slug}` : chainStateLink(chain, s) || s.url;
    return { ...s, url, label: s.name, count: chain.stores.filter((x) => x.st === s.code).length };
  }).filter((s) => s.count);
  const mostly = ctx.states.filter((s) => chain.byState?.[s.code]?.why === 'chainStateNational');
  const byCity = new Map();
  for (const s of chain.stores) {
    const st = ctx.stateBy.get(s.st);
    const city = st.cityByKey.get(cityKey(s.ci));
    const k = city.url + city.name;
    if (!byCity.has(k)) byCity.set(k, { label: `${city.name}, ${s.st}`, url: city.url, count: 0 });
    byCity.get(k).count++;
  }
  const cities = [...byCity.values()].sort((a, b) => b.count - a.count).slice(0, 30);
  const answer = rm
    ? `Only some locations, through the Restaurant Meals Program. ${num(n)} ${esc(chain.name)} locations are in USDA's list of retailers authorized to accept SNAP EBT as of ${PULLED}, in ${plural(byState.length, 'state', 'states')}. The program only serves SNAP households where everyone is 60 or older, has a disability, or is homeless (and their spouses), in states that run it. A location that is not in USDA's list cannot take EBT.`
    : `${num(n)} ${esc(chain.name)} locations are in USDA's list of retailers authorized to accept SNAP EBT as of ${PULLED}, in ${plural(byState.length, 'state', 'states')}. That is a count of locations in USDA's list, not a promise about every store: call yours to confirm.`;
  const onl = chainOnlineStates(chain.name, ctx.online).map((c) => ctx.stateBy.get(c)).filter(Boolean);
  const checked = ctx.online?.checked ? new Date(`${ctx.online.checked}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
  const listText = (l) => (l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
  const onlineAnswer = onl.length
    ? `Yes, ${onl.length >= 51 ? 'in all 50 states and DC' : `in ${plural(onl.length, 'state', 'states')}`}. As of ${esc(checked)}, USDA lists ${esc(chain.name)} as an online SNAP retailer${onl.length >= 51 ? ' everywhere online SNAP runs' : onl.length <= 12 ? `: ${esc(listText(onl.map((x) => x.name)))}` : `, including ${esc(listText(onl.slice(0, 5).map((x) => x.name)))}`}. Check its site to see if it delivers or offers pickup at your address. See <a href="${SHOP_HUB}">stores that take EBT online</a> for your state's full list.`
    : checked
      ? `USDA's online SNAP lists do not name ${esc(chain.name)} as of ${esc(checked)}, so you cannot pay with EBT on its own site. A delivery service on your state's list may still carry it near you: see <a href="${SHOP_HUB}">stores that take EBT online</a>.`
      : `This page covers in-store SNAP. For online SNAP, see <a href="${SHOP_HUB}">stores that take EBT online</a>, USDA's list for each state.`;
  const qa = [
    [`Does every ${chain.name} take EBT?`, rm
      ? 'No. Restaurants can only take EBT through the Restaurant Meals Program, and only the locations in USDA\'s list are authorized.'
      : `Not necessarily. This page counts ${esc(chain.name)} locations in USDA's list of SNAP retailers. Stores are authorized one by one, so call your location to confirm.`],
    [`Does ${chain.name} accept food stamps?`, `Food stamps is the old name for SNAP, and EBT is the card SNAP is paid on, so it is the same question. ${rm ? `Only through the Restaurant Meals Program: ${num(n)} ${esc(chain.name)} locations are in USDA's list, for people who qualify.` : `${num(n)} ${esc(chain.name)} locations are in USDA's list of SNAP retailers as of ${PULLED}.`}`],
    [`What can I buy with EBT at ${chain.name}?`, rm
      ? 'Prepared meals, if you qualify for the Restaurant Meals Program in your state. Ask your SNAP office whether you qualify.'
      : 'SNAP-eligible food only: fruits, vegetables, meat, dairy, bread, snacks and non-alcoholic drinks. Not alcohol, tobacco, vitamins, hot foods or non-food items.'],
    ...(rm ? [] : [[`Can I use EBT online at ${chain.name}?`, onlineAnswer],
      [`Can I get cash back with EBT at ${chain.name}?`, 'Not from SNAP: SNAP pays only for food. If your state also puts cash benefits (such as TANF) on your EBT card, some stores give cash back from that balance. Ask the cashier.']]),
    ['Do I need my PIN to pay with EBT?', 'Yes. You swipe or insert your card and type your PIN on the keypad yourself. Store staff never need your PIN, and no one should ask for it by phone, text or email. See <a href="/ebt-card-safety/">how to protect your card</a>.'],
  ];
  const main = `${breadcrumbs(crumbs)}
<h1>Does ${esc(chain.name)} take EBT?</h1>
<p class="lead answer">${answer}</p>
${typeCountsHtml(counts)}
${confirmNote}
<section><h2>${esc(chain.name)} locations that take EBT, by state</h2><ul class="cols places">${byState.map((s) => `<li><a href="${esc(s.url)}"><span>${esc(s.name)}</span><b>${num(s.count)}</b></a></li>`).join('')}</ul></section>
${mostly.map((st) => `<section><h2 id="in-${st.slug}">${esc(chain.name)} in ${esc(st.name)} by county</h2><p class="note">${pctText(chain.byState[st.code].share)} of ${esc(chain.name)}'s locations in USDA's list are in ${esc(st.name)}. Each county page lists every store there.</p><ul class="cols places">${countyCounts(chain.byState[st.code].stores, st).map((c) => `<li><a href="${esc(c.url)}"><span>${esc(c.label)}</span><b>${num(c.count)}</b></a></li>`).join('')}</ul></section>`).join('\n')}
${placeLinks(`Cities with the most ${chain.name} locations that take EBT`, cities)}
${sourceLine}
${faq(qa)}
<p class="note">EBTNearby is not affiliated with ${esc(chain.name)}. Names belong to their owners.</p>`;
  return {
    path: chain.url,
    title: `Does ${chain.name} take EBT? ${num(n)} locations in USDA's SNAP list`,
    description: rm
      ? `${chain.name} takes EBT only at some locations, through the Restaurant Meals Program: ${num(n)} in USDA's list. Who qualifies, and where.`
      : `${num(n)} ${chain.name} locations accept SNAP EBT in USDA's retailer list, in ${byState.length} states. Counts by state and city, updated when USDA updates its list.`,
    main,
    schema: [breadcrumbSchema(crumbs), placeListSchema(`${chain.name} locations that take EBT, by state`, byState), faqSchema(qa)],
  };
}

/** A share as text: one decimal under 10% ("2.4%"), whole numbers above. */
const pctText = (x) => { const v = x * 100; return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)}%`; };

/** Counties of `stores` in one state, most first: { label, slug, url, json, count, stores }. */
function countyCounts(stores, state) {
  const by = new Map();
  for (const s of stores) (by.get(s.countySlug) || by.set(s.countySlug, []).get(s.countySlug)).push(s);
  return [...by].map(([slug, list]) => { const c = state.countyBySlug.get(slug); return { label: c.label, slug, url: c.url, json: c.json, count: list.length, stores: list }; })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

// ---------------------------------------------------------------- chain in a state (/alabama/dollar-general/)
// Owner design "Chain in state · Dollar General in Nebraska" (2026-12-22): a light hero with a huge count beside
// the H1, the lead line, a gold "authorized one by one" note, a dark tile map of the other states; "By county"
// (counts linking to county pages) beside "Near you right now" (assets/js/chainnear.js: the closest locations of
// this chain from the visitor's location, kept on the phone); the full list as plain HTML; "Good to know".

/** Where a state row of a chain points: its chain-in-state page, the chain page's county list, or the state page. */
export function chainStateLink(chain, st) {
  const cs = chain.byState?.[st.code];
  if (!cs) return '';
  return cs.hasPage ? cs.url : cs.why === 'chainStateNational' ? `${chain.url}#in-${st.slug}` : st.url;
}

/** Dark tile map card: this state (gold), states with the chain (linked), none listed (dim). */
function chainTileMap(chain, state, ctx) {
  const byCode = new Map(ctx.states.map((s) => [s.code, s]));
  const have = ctx.states.filter((s) => chain.byState?.[s.code]).length;
  const tiles = TILE_MAP.filter(([c]) => byCode.has(c)).map(([c, r, col]) => {
    const st = byCode.get(c), cs = chain.byState?.[c];
    const pos = `style="grid-area:${r + 1}/${col + 1}"`;
    if (st === state) return `<span class="tl here" ${pos} title="${esc(st.name)}: you are here">${c}</span>`;
    if (!cs) return `<span class="tl none" ${pos} title="${esc(st.name)}: none listed">${c}</span>`;
    return `<a class="tl has" ${pos} href="${esc(chainStateLink(chain, st))}" title="${esc(`${st.name}: ${num(cs.stores.length)} ${chain.name}`)}">${c}</a>`;
  }).join('');
  return `<div class="cs-map" aria-label="${esc(chain.name)} in other states">
<p class="cs-map-h"><span>${esc(chain.name)} · other states</span><span>${plural(have, 'state', 'states')}</span></p>
<div class="tilemap">${tiles}</div>
<p class="cs-legend"><span class="k here">You are here</span><span class="k has">Has ${esc(chain.name)}</span><span class="k none">None listed</span></p>
</div>`;
}

export function chainStatePage(chain, state, ctx) {
  const cs = chain.byState[state.code];
  const stores = [...cs.stores].sort(byName);
  const n = stores.length;
  const counts = typeCounts(stores);
  const unit = chain.rm ? ['restaurant', 'restaurants'] : ['store', 'stores'];
  const units = n === 1 ? unit[0] : unit[1];
  const crumbs = [['Home', '/'], ['Chains', '/chains/'], [chain.name, chain.url], [state.name, cs.url]];
  const counties = countyCounts(stores, state);
  const big = n > PAGE_LIST_MAX;
  const stN = state.stores.length;
  const cityBy = new Map();
  for (const s of stores) {
    const city = state.cityByKey.get(cityKey(s.ci));
    if (city) cityBy.set(city, (cityBy.get(city) || 0) + 1);
  }
  const cities = [...cityBy].sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name)).slice(0, 12).map(([c, k]) => ({ name: c.name, url: c.url, count: k }));
  const hero = {
    cls: 'cs',
    crumbs,
    h1: `${num(n)} <span class="h1w">${esc(`${chain.name} ${units} ${n === 1 ? 'takes' : 'take'} EBT in ${state.name}`)}</span>`,
    sub: `${num(n)} of ${esc(state.name)}'s ${num(stN)} SNAP retailers ${n === 1 ? 'is a' : 'are'} ${esc(chain.name)} ${n === 1 ? 'location' : 'locations'}, in USDA's list as of ${PULLED}. Pick your county to see the ones near you.`,
    extra: `<p class="confirm">${icon.phone}<span><strong>${chain.rm ? 'Restaurants' : 'Stores'} are authorized one by one.</strong> This is a count of locations in USDA's list, not a promise about every ${unit[0]}. Call yours to confirm.</span></p>`,
    tiles: chainTileMap(chain, state, ctx),
  };
  // Near you: the county files (with this chain's record ids) the panel reads, nearest first in the browser.
  const near = counties.map((c) => { const k = state.countyBySlug.get(c.slug); return [c.json, k.lat == null ? null : Math.round(k.lat * 1000) / 1000, k.lon == null ? null : Math.round(k.lon * 1000) / 1000, c.stores.map((s) => s.id)]; });
  const nearPanel = `<section class="side cnear smap-here" id="chain-near" data-near hidden aria-labelledby="cnear-h">
<h2 id="cnear-h">Near you right now</h2>
<p class="note cnear-msg" aria-live="polite">The ${esc(chain.name)} ${unit[1]} in ${esc(state.name)} closest to you. Your location stays on your phone.</p>
<ol class="cnear-list"></ol>
<div class="cnear-acts"><button type="button" class="btn-gold cnear-loc">${icon.nav}<span>Use my location</span></button><a class="cnear-q" href="#q" data-focus-search>${icon.search}<span>ZIP code or city</span></a></div>
<script type="application/json" id="cnear-data">${JSON.stringify({ chain: chain.name, state: state.name, unit: unit[1], c: near }).replace(/</g, '\\u003c')}</script>
<script type="module" src="/assets/js/chainnear.js?v=__ASSETV__"></script>
</section>`;
  const byCounty = `<section class="cs-counties"><h2>By county</h2><p class="note">${esc(state.code === 'LA' ? 'Parishes' : 'Counties')} with at least one ${esc(chain.name)} that takes EBT. Tap one for addresses and directions.</p>
<ul class="cols">${[...counties].sort((a, b) => a.label.localeCompare(b.label)).map((c) => `<li><a href="${esc(c.url)}"><span>${esc(c.label)}</span><b>${num(c.count)}</b></a></li>`).join('')}</ul></section>`;
  const list = big
    ? `<p class="note">${num(n)} locations are too many for one light page: each county page above lists every store there, with addresses and directions.</p>`
    : `<section class="list"><h2>All ${num(n)} ${esc(chain.name)} ${units} in ${esc(state.name)}</h2>
${counties.map((c) => groupHead(c.label, c.count, ` <a class="more" href="${esc(c.url)}">All stores in ${esc(c.label)}</a>`).replace('<h3 ', `<h3 id="${esc(c.slug)}" `) + storeList(c.stores, c.json)).join('\n')}
</section>`;
  const main = `${byCounty}
${chainStateNote(chain, state, ctx)}
${[...counts.values()].filter(Boolean).length > 1 && !big ? filters(counts) : ''}
${list}
${placeLinks(`Cities in ${state.name} with the most ${chain.name} ${unit[1]}`, cities)}
<p><a href="${esc(chain.url)}">Does ${esc(chain.name)} take EBT? All ${num(chain.stores.length)} locations</a> · <a href="${esc(state.url)}">All ${num(stN)} stores that take EBT in ${esc(state.name)}</a></p>
${sourceLine}`;
  const others = ctx.states.filter((s) => s !== state && chain.byState[s.code]);
  const nearStates = nearest(state, others, 6).map((s) => ({ name: s.name, url: chainStateLink(chain, s), count: chain.byState[s.code].stores.length }));
  const otherChains = chainsIn(state, ctx).filter((c) => c.url !== cs.url).slice(0, 8);
  const aside = nearPanel + sideList(`${chain.name} in nearby states`, nearStates) + sideList(`Other chains in ${state.name}`, otherChains) + appCard;
  const gtk = faq([
    [`Does every ${chain.name} in ${state.name} take EBT?`, chain.rm
      ? `No. Restaurants can only take EBT through the Restaurant Meals Program, for SNAP households where everyone is 60 or older, has a disability, or is homeless (and their spouses). ${num(n)} ${esc(state.name)} locations are in USDA's list of authorized SNAP retailers.`
      : `Not necessarily. ${num(n)} ${esc(state.name)} locations are in USDA's list of authorized SNAP retailers. Stores are authorized one by one, so check your county's list or call the store.`],
    [`What can I buy with EBT at ${chain.name}?`, chain.rm
      ? 'Prepared meals, if you qualify for the Restaurant Meals Program. Ask your SNAP office whether you qualify.'
      : 'SNAP-eligible food to eat at home: fruits and vegetables, meat, fish, dairy, bread, cereal, snacks and non-alcoholic drinks. Not alcohol, tobacco, vitamins, medicine, hot foods or non-food items such as paper goods, cleaning supplies or pet food.'],
    [`Which county in ${state.name} has the most?`, `${esc(counties[0].label)}, with ${plural(counties[0].count, unit[0], unit[1])} as of ${PULLED}.`],
  ]).replace('<h2>Questions</h2>', `<div class="gtk-head"><h2>Good to know</h2><p>Using SNAP at ${esc(chain.name)} in ${esc(state.name)}.</p><p class="note">EBTNearby is not affiliated with ${esc(chain.name)}. Names belong to their owners.</p></div>`).replace('class="faq"', 'class="faq" data-gtk');
  return {
    path: cs.url, hero, aside, after: gtk,
    bar: { kind: 'chainState', n, chainShare: cs.share, dup: !!dupOf(stores, fullLists(state)) },
    tools: true,
    title: `${chain.name} that takes EBT in ${state.name}: ${num(n)} ${units}`,
    description: `${num(n)} ${chain.name} ${units} in ${state.name} accept SNAP EBT in USDA's retailer list, by county${big ? '' : ' with addresses and directions'}. Updated when USDA updates its list.`,
    main,
    schema: [breadcrumbSchema(crumbs), big ? placeListSchema(`${chain.name} in ${state.name} by county`, counties) : storeListSchema(`${chain.name} ${unit[1]} that take EBT in ${state.name}`, stores)],
  };
}

export function chainsIndex(chains, online, states = []) {
  const onChain = chainOnline(chains, online);
  const crumbs = [['Home', '/'], ['Chains', '/chains/']];
  const main = `${breadcrumbs(crumbs)}
<h1>Which chains take EBT? ${num(chains.length)} chains in USDA's SNAP list</h1>
<p class="lead">Store chains with 50 or more locations in USDA's list of SNAP retailers, as of ${PULLED}. Pick one to see where its locations take EBT.</p>
${onChain.size ? `<p class="note">A phone next to the count means USDA also lists it for online SNAP in at least one state. <a href="${SHOP_HUB}">Stores that take EBT online</a>.</p>` : ''}
<section id="chains-near" class="cn-slot" data-private aria-live="polite"></section>
<script type="application/json" id="chains-st">${JSON.stringify(Object.fromEntries(states.map((s) => [s.code, [s.name, s.url]]))).replace(/</g, '\\u003c')}</script>
<script>(function(){var d=0;function go(){if(d)return;d=1;var s=document.createElement('script');s.type='module';s.src='/assets/js/chainsnear.js?v=__ASSETV__';document.head.appendChild(s)}if(document.documentElement.classList.contains('hloc'))go();addEventListener('ebtn:loc',function(e){if(e.detail)go()})})()</script>
<ul class="cols places">${[...chains].sort((a, b) => a.name.localeCompare(b.name)).map((c) => `<li><a href="${esc(c.url)}" title="${esc(c.name)}"${onChain.has(c.name) ? ' class="on-wm"' : ''}><span${c.name.length > 16 ? ' class="ln"' : ''}>${esc(c.name)}${onChain.has(c.name) ? ON_VH : ''}</span><b>${onChain.has(c.name) ? ON_IC : ''}${num(c.stores.length)}</b></a></li>`).join('')}</ul>
${sourceLine}`;
  return {
    path: '/chains/', head: LOC_HEAD,
    title: `Which stores take EBT? ${chains.length} chains that accept SNAP`,
    description: 'Dollar General, Walgreens, 7-Eleven, Aldi, Walmart and more: how many locations of each chain accept SNAP EBT, by state.',
    main,
    schema: [breadcrumbSchema(crumbs), placeListSchema('Chains that take EBT', chains.map((c) => ({ ...c, label: c.name })))],
  };
}

export function myStoresPage() {
  const crumbs = [['Home', '/'], ['My stores', '/my-stores/']];
  return {
    path: '/my-stores/',
    noindex: true,
    title: 'My stores | EBTNearby',
    description: 'Stores you saved on this phone.',
    main: `${breadcrumbs(crumbs)}
<h1>My stores</h1>
<p class="lead">Stores you saved are kept on this phone only, never on our servers. If a saved store leaves USDA's list, it is marked here.</p>
<p class="mapapp-set" hidden>Map app for directions: <b data-map-app-label>Ask each time</b> <button type="button" class="linkish" data-map-app="my_stores">Change</button></p><script>document.currentScript.previousElementSibling.hidden=false</script>
<div id="my-stores"><noscript><p>My stores needs JavaScript.</p></noscript><script>document.currentScript.insertAdjacentHTML('beforebegin','<p class="empty">No saved stores yet. Tap a store name, then Save to My stores.</p>')</script></div>`,
    schema: [],
  };
}

// ---------------------------------------------------------------- card safety (general advice that does not go stale)
export function cardSafetyPage() {
  const crumbs = [['Home', '/'], ['EBT card safety', '/ebt-card-safety/']];
  const main = `${breadcrumbs(crumbs)}
<h1>Protect your EBT card from scams and skimming</h1>
<p class="lead">Thieves steal SNAP benefits by copying cards at store card readers and by tricking people into giving their card number and PIN. These steps help keep your benefits safe.</p>
<h2>How the scams work</h2>
<ul class="plain">
<li><strong>Skimming.</strong> A hidden device on a store's card reader copies your card, and a camera or fake keypad records your PIN. The thief makes a copy of your card and spends your benefits.</li>
<li><strong>Fake balance sites and ads.</strong> Websites and search ads that look official ask for your card number and PIN "to check your balance". They keep what you type.</li>
<li><strong>Texts and calls.</strong> A message says your card is locked or your benefits are on hold, and asks you to call a number or reply with your card number or PIN.</li>
</ul>
<h2>How to protect your card</h2>
<ul class="plain">
<li>Never give your PIN to anyone, and never type your card number or PIN on a site you reached from an ad, a text or a link.</li>
<li>Check your balance only with the phone number on the back of your card or your state's official EBT website or app.</li>
<li>Change your PIN often, and right away if you think someone saw it.</li>
<li>Cover the keypad when you enter your PIN. Before you swipe, look for a card reader that is loose, bulky or looks different from usual.</li>
<li>If your state's EBT app lets you lock your card, keep it locked between shopping trips.</li>
<li>Check your transaction history often. If you see purchases you did not make, call the number on the back of your card and contact your state SNAP office right away.</li>
</ul>
<p class="confirm"><strong>EBTNearby will never ask for your card number, PIN or balance.</strong> This site has no balance checker and no login. Anyone who asks for them is not us.</p>
<p>Official information: <a href="https://www.fna.usda.gov/snap/ebt" rel="noopener">USDA's EBT page</a> and the <a href="https://www.fna.usda.gov/snap/state-directory" rel="noopener">directory of state SNAP agencies</a>.</p>`;
  return {
    path: '/ebt-card-safety/',
    title: 'EBT card scams and skimming: how to protect your SNAP benefits',
    description: 'How EBT skimming, fake balance check sites and scam texts work, and simple steps to protect your card and PIN.',
    main,
    schema: [breadcrumbSchema(crumbs)],
  };
}

// ---------------------------------------------------------------- partners: print, embed, feeds
export function partnersPage() {
  const crumbs = [['Home', '/'], ['For food banks and caseworkers', '/partners/']];
  const script = `<script src="${SITE.origin}/embed.js" data-zip="30303" async></script>`;
  const frame = `<iframe src="${SITE.origin}/embed/?zip=30303" title="Stores that take EBT near 30303" width="100%" height="460" style="border:0" loading="lazy"></iframe>
<p><a href="${SITE.origin}/georgia/fulton-county/">Stores that take EBT in Fulton County, GA, from EBTNearby</a></p>`;
  const copy = (id, label) => `<button type="button" class="copy-btn" data-copy="${id}" hidden>${label}</button>`;
  const main = `${breadcrumbs(crumbs)}
<h1>Free EBT store lists for food banks, churches and caseworkers</h1>
<p class="lead">Use EBTNearby's lists of stores that accept SNAP EBT with the people you serve. Everything is free, needs no account, and is updated from public USDA data whenever USDA updates its list.</p>
<h2>Print a one-page list</h2>
<p>Open any county, city or ZIP code page and tap <strong>Print</strong> at the top. The printout shows each store's name, address and type, the date of the data, and the page address so people can find the full list later.</p>
<h2 id="embed">Add a store box to your website</h2>
<p>Paste this one line into your page where the box should go, and change <strong>30303</strong> to your ZIP code. The box lists the stores in that ZIP code, supermarkets and grocery stores first, and visitors can type another ZIP code or a store name. It fits its own height, works on phones, and needs no account or key.</p>
<pre class="code" id="code-script"><code>${esc(script)}</code></pre>
${copy('code-script', 'Copy the code')}
<p>Options, added to the same tag:</p>
<ul>
<li><code>data-county="georgia/fulton-county"</code> lists a whole county instead of a ZIP code (copy the part of the county page's address after ebtnearby.com).</li>
<li><code>data-type="supermarkets"</code> shows one kind of store: supermarkets, grocery-stores, super-stores, farmers-markets, specialty-stores, convenience-stores or restaurant-meals-program.</li>
<li><code>data-limit="10"</code> sets how many stores show (1 to 50, 15 if left out).</li>
<li><code>data-theme="dark"</code> for a dark page, or <code>auto</code> to follow the visitor's phone.</li>
</ul>
<p>The box runs in a frame on our site, so it cannot read or change your page and sets no cookies. It counts how often it is seen, without cookies, and never in Europe. Under it, a "Powered by EBTNearby" line links to the full list for your county.</p>
<h3>Live preview</h3>
<p>The box for 30303, shortened to 5 stores here with <code>data-limit="5"</code>:</p>
<div class="embed-preview">${script.replace(SITE.origin, '').replace(' async', ' data-limit="5" async')}</div>
<details><summary>No scripts allowed on your site? Use a plain frame</summary>
<pre class="code" id="code-frame"><code>${esc(frame)}</code></pre>
${copy('code-frame', 'Copy the frame code')}
</details>
<script>document.querySelectorAll('[data-copy]').forEach((b) => { if (!navigator.clipboard) return; b.hidden = false; b.addEventListener('click', () => navigator.clipboard.writeText(document.getElementById(b.dataset.copy).textContent).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy again'; }, 2000); }, () => {})); });</script>
<h2>Follow new and closed stores</h2>
<p>Each state has an RSS feed of stores that started or stopped taking SNAP, for example <a href="/georgia/feed.xml">Georgia's feed</a>. Add it to a feed reader to keep your handouts current.</p>
<h2>Help people stay safe</h2>
<p>Share our <a href="/ebt-card-safety/">EBT card safety page</a>: how skimming and fake balance sites work, and how to protect a card.</p>
<p class="note">${esc(SITE.disclaimer)} We do not decide which stores accept SNAP and cannot help with individual cases.</p>`;
  return {
    path: '/partners/',
    title: 'Free EBT store lists for food banks and caseworkers: print, embed, RSS',
    description: 'Printable lists of stores that take EBT, a free store box for your website, and RSS feeds of new and closed SNAP stores.',
    main,
    schema: [breadcrumbSchema(crumbs)],
  };
}
