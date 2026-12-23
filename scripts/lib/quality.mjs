// Quality bar: no thin pages (owner 2026-12-22, same rule as DOTDecoded). A page exists only when it has enough
// real, distinct data to say something specific. Below the bar it is not built (never padded, never kept as a
// noindex shell): its stores are listed in a section of the parent page instead, and every link to it points
// at that section. noindex is only for utility views (my stores, embed, 404, an empty national change log).
// The build prints what each threshold cut (`cut:` line); CLAUDE.md "Quality bar" has the numbers and reasons.
import { PAGE_LIST_MAX, RESERVED, TYPE_LIST_MAX, slugify } from './config.mjs';

export const COUNTY_MIN = 5;        // county page: 5+ stores, else its stores are listed on the state page
export const CITY_PAGE_MIN = 15;    // city page: 15+ stores (the file budget may raise it), else on the county page
export const ZIP_MIN = 10;          // ZIP area of a big city: 10+ stores, else listed on the city page
export const CITY_SPLIT_MIN = 10;   // a town in a county too big for one list (PAGE_LIST_MAX): 10+ stores, the same
                                    // bar as a ZIP area, so the county's "smaller places" list stays near 300 stores
export const TYPE_MIN = 10;         // store type per state: 10+ stores, else listed on the state page
export const INCENTIVE_MIN = 5;     // state incentive page: 5+ stores, else a section of /snap-incentives/
export const CHANGES_MIN = 5;       // state new / stopped page: 5+ stores, else a section of the national page
export const RMP_MIN = 10;          // Restaurant Meals Program page per state: 10+ restaurants, else a section of
                                    // the national /restaurant-meals-program/ page
export const CHAIN_STATE_MIN = 15;  // chain-in-state page (/alabama/dollar-general/): 15+ locations, the same bar as a
                                    // city page (it is a slice of the state's list too); below it the chain page's state
                                    // row links to the state page
export const DUP_OVERLAP = 0.6;     // a list sharing this much with a list page kept before it is dropped

/** Share of two store lists that is the same stores, against the longer list (1 = the same list). */
export function sameShare(a, b) {
  if (!a.length || !b.length) return 0;
  const ids = new Set(a.map((s) => s.id));
  let n = 0;
  for (const s of b) if (ids.has(s.id)) n++;
  return n / Math.max(a.length, b.length);
}

/** Does a county page show every store of the county (so another page with the same stores repeats it)? */
export const listsAll = (county) => county.hasPage && county.stores.length <= PAGE_LIST_MAX;

/** Is this list the same as one already on a page that lists every store? Returns that page's list or null. */
export function dupOf(stores, lists) {
  return lists.find((l) => sameShare(stores, l) >= DUP_OVERLAP) || null;
}

/** Store type pages that clear the bar, for one state (after counties are decided). */
export function pickTypePages(state, types, cut) {
  const keep = new Set();
  const full = state.counties.filter(listsAll).map((c) => c.stores);
  for (const t of types) {
    if (!t.slug) continue;
    const list = state.stores.filter((s) => s.t === t.code);
    if (!list.length) continue;
    // The Restaurant Meals Program has its own minimum; below it the state's restaurants are a section of the
    // national RMP page (not of the state page).
    if (t.code === 'RM' ? list.length < RMP_MIN : list.length < TYPE_MIN) { cut[t.code === 'RM' ? 'rmpThin' : 'typeThin']++; continue; }
    // A type page that lists stores (not counties) and mostly repeats one county page adds nothing.
    if (list.length <= TYPE_LIST_MAX && dupOf(list, full)) { cut.typeDup++; continue; }
    keep.add(t.code);
  }
  return keep;
}

/** Does this state get its own incentive page? */
export function pickIncentivePage(state, cut) {
  const inc = state.stores.filter((s) => s.inc);
  if (!inc.length) return false;
  if (inc.length < INCENTIVE_MIN) { cut.incentiveThin++; return false; }
  const full = state.counties.filter(listsAll).map((c) => c.stores);
  const fm = state.typePages.has('FM') ? state.stores.filter((s) => s.t === 'FM') : [];
  if (fm.length && fm.length <= TYPE_LIST_MAX) full.push(fm);
  if (dupOf(inc, full)) { cut.incentiveDup++; return false; }
  return true;
}

/** Every store list a state's pages show in full: county pages, type pages that list stores, and the state
 * page's own sections (counties under COUNTY_MIN, store types without a page). A new list that repeats one of
 * them adds nothing. */
export function fullLists(state) {
  const out = state.counties.filter(listsAll).map((c) => c.stores);
  for (const code of state.typePages || []) {
    const l = state.stores.filter((s) => s.t === code);
    if (l.length <= TYPE_LIST_MAX) out.push(l);
  }
  const onState = state.stores.filter((s) => {
    const c = state.countyBySlug.get(s.countySlug);
    return (c && !c.hasPage) || (s.t !== 'RM' && s.t !== 'OT' && !state.typePages?.has(s.t));
  });
  if (onState.length) out.push(onState);
  return out;
}

/**
 * URL slug of a chain-in-state page. It must never take a county or town slug of that state (a town named
 * after a chain: Speedway, Indiana), nor a reserved per-state slug: then `-stores` is added, then a number.
 * Towns without a page count too, so the URL does not move when a town later gets one.
 */
export function chainStateSlug(state, chainSlug) {
  const taken = new Set([...RESERVED, ...state.counties.map((c) => c.slug), ...state.cities.map((c) => c.slug)]);
  for (const c of state.cities) taken.add(slugify(c.name));
  if (!taken.has(chainSlug)) return chainSlug;
  for (let i = 1; ; i++) {
    const s = i === 1 ? `${chainSlug}-stores` : `${chainSlug}-stores-${i}`;
    if (!taken.has(s)) return s;
  }
}

/**
 * Chain-in-state pages of one chain: { [code]: { stores, slug, url, hasPage, why } } for every state with a
 * location. A page needs CHAIN_STATE_MIN+ locations, must not be most of the chain itself (the chain's own page
 * would repeat it: Publix in Florida, H-E-B in Texas) and must not repeat a list the state's pages already show.
 */
export function pickChainStates(chain, states, cut) {
  const by = new Map();
  for (const s of chain.stores) (by.get(s.st) || by.set(s.st, []).get(s.st)).push(s);
  const out = {};
  for (const st of states) {
    const stores = by.get(st.code);
    if (!stores) continue;
    const slug = chainStateSlug(st, chain.slug);
    let why = '';
    if (stores.length < CHAIN_STATE_MIN) why = 'chainStateThin';
    else if (stores.length / chain.stores.length >= DUP_OVERLAP) why = 'chainStateNational';
    else if (dupOf(stores, fullLists(st))) why = 'chainStateDup';
    if (why) cut[why]++;
    out[st.code] = { stores, slug, url: `/${st.slug}/${slug}/`, hasPage: !why, why, share: stores.length / chain.stores.length };
  }
  return out;
}

const NOINDEX_OK = new Set(['/404.html', '/my-stores/', '/embed/', '/new-snap-retailers/', '/stopped-accepting-snap/']);

/**
 * Fails the build when a built page breaks the bar: a list page under its minimum, a city that repeats its
 * county, or noindex on anything but a utility view. `pages` are pages.mjs results ({ path, noindex, bar }).
 */
export function checkBar(pages) {
  const min = { county: COUNTY_MIN, zip: ZIP_MIN, type: TYPE_MIN, rmp: RMP_MIN, incentive: INCENTIVE_MIN, changes: CHANGES_MIN, chainState: CHAIN_STATE_MIN };
  const bad = [];
  for (const p of pages) {
    if (p.noindex && !NOINDEX_OK.has(p.path)) bad.push(`${p.path}: noindex is only for utility views`);
    const b = p.bar;
    if (!b) continue;
    const need = b.kind === 'city' ? (b.split ? CITY_SPLIT_MIN : CITY_PAGE_MIN) : min[b.kind];
    if (need == null) bad.push(`${p.path}: unknown page kind ${b.kind}`);
    else if (b.n < need) bad.push(`${p.path}: ${b.n} stores, a ${b.kind} page needs ${need}`);
    if (b.kind === 'chainState' && b.chainShare >= DUP_OVERLAP) bad.push(`${p.path}: ${Math.round(b.chainShare * 100)}% of the chain, its own page repeats it`);
    if (b.kind === 'chainState' && b.dup) bad.push(`${p.path}: repeats a list of the state's pages`);
    if (b.kind === 'city' && b.countyShare >= DUP_OVERLAP) bad.push(`${p.path}: ${Math.round(b.countyShare * 100)}% of its county's list`);
  }
  if (bad.length) throw new Error(`Quality bar: ${bad.length} pages break it, e.g.\n  ${bad.slice(0, 10).join('\n  ')}`);
}

export const newCut = () => ({
  countyThin: 0, cityUnder5: 0, cityThin: 0, cityDup: 0, zipThin: 0, typeThin: 0, typeDup: 0, incentiveThin: 0, incentiveDup: 0,
  changesThin: 0, rmpThin: 0, chainStateThin: 0, chainStateNational: 0, chainStateDup: 0,
});
