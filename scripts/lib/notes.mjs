// Place notes: two or three plain sentences built from the page's own numbers (DOTDecoded-style advice blocks).
// Each sentence is a template branch picked by a figure (grocery share against the state, convenience and
// dollar store share, rank, farmers markets and incentive programs); a figure that is missing drops its
// sentence. No invented facts: every number comes from USDA's list as pulled. The build prints how many
// distinct paragraphs and shapes (branch combinations) result.
import { chainOf } from './chains.mjs';
import { esc, lower, num, plural } from './html.mjs';
import { miles } from './model.mjs';

const FULL = new Set(['SM', 'SS', 'GR']);
const DOLLAR = new Set(['Dollar General', 'Family Dollar', 'Dollar Tree']);
const seen = { paragraphs: new Set(), shapes: new Set(), pages: 0 };

export const noteStats = () => ({ paragraphs: seen.paragraphs.size, shapes: seen.shapes.size, pages: seen.pages });

const ALL = new WeakMap();
const allStores = (ctx) => ALL.get(ctx.states) || ALL.set(ctx.states, ctx.states.flatMap((s) => s.stores)).get(ctx.states);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
/** A share as text: one decimal under 10% ("2.4%"), whole numbers above. */
const share = (a, b) => { const v = b ? (a / b) * 100 : 0; return `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)}%`; };
/** Five bands of a share against a reference share: much lower, lower, close, higher, much higher. */
function band(a, n, b, m) {
  const p = n ? a / n : 0, q = m ? b / m : 0;
  if (share(a, n) === share(b, m) || !q) return 'near';
  const r = p / q;
  if (r < 0.6) return 'much-low';
  if (r < 0.87) return 'low';
  if (r <= 1.15) return 'near';
  return r <= 1.4 ? 'high' : 'much-high';
}
const VS = { 'much-low': 'well below', low: 'below', near: 'close to', high: 'above', 'much-high': 'well above' };
const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
const link = (url, text) => `<a href="${esc(url)}">${esc(text)}</a>`;

function finish(parts, shape) {
  const html = parts.filter(Boolean).join(' ');
  if (!html) return '';
  seen.pages++;
  seen.paragraphs.add(html.replace(/<[^>]+>/g, ''));
  seen.shapes.add(shape.join('|'));
  return `<p class="context notes">${html}</p>`;
}

/** Grocery share sentence: none / lower / close / higher than the comparison area. */
function grocery(name, stores, ref, near, shape) {
  const n = stores.length;
  const g = stores.filter((s) => FULL.has(s.t)).length;
  const gr = ref.stores.filter((s) => FULL.has(s.t)).length;
  if (!g) {
    shape.push('g-none');
    const t = near ? ` The nearest place on this site that has one is ${link(near.url, near.label)}, about ${plural(Math.max(1, Math.round(near.d)), 'mile', 'miles')} away (center to center).` : '';
    if (t) shape.push('near');
    return `None of the ${plural(n, 'store', 'stores')} in ${esc(name)} is a supermarket, super store or grocery store in USDA's list.${t}`;
  }
  const b = band(g, n, gr, ref.stores.length);
  shape.push(`g-${b}`);
  return `${b === 'much-low' ? 'Only ' : ''}${share(g, n)} of the stores in ${esc(name)} are supermarkets, super stores or grocery stores, ${VS[b]} the ${share(gr, ref.stores.length)} across ${esc(ref.name)}.`;
}

/** Convenience and dollar store sentence. */
function quick(stores, shape) {
  const n = stores.length;
  const dollar = stores.filter((s) => DOLLAR.has(chainOf(s.n)));
  const q = stores.filter((s) => s.t === 'CV' || DOLLAR.has(chainOf(s.n))).length;
  if (n >= 5 && q / n >= 0.5) {
    shape.push('q-most');
    return `${num(q)} of the ${num(n)} (${pct(q, n)}%) are convenience or dollar stores: they take EBT for food, but choices are usually smaller than at a grocery store.`;
  }
  if (dollar.length) {
    shape.push('q-dollar');
    const names = [...DOLLAR].filter((c) => dollar.some((s) => chainOf(s.n) === c));
    return `${plural(dollar.length, 'store here is a dollar store', 'stores here are dollar stores')} (${names.join(', ').replace(/, ([^,]*)$/, ' or $1')}).`;
  }
  return '';
}

/** Farmers markets and incentive programs. */
function fresh(stores, incUrl, shape) {
  const fm = stores.filter((s) => s.t === 'FM').length;
  const inc = stores.filter((s) => s.inc).length;
  if (fm) shape.push('fm');
  if (inc) shape.push('inc');
  const a = fm ? `${plural(fm, 'farmers market or farm takes', 'farmers markets and farms take')} SNAP here.` : '';
  const b = inc ? `${plural(inc, 'store here runs', 'stores here run')} a SNAP incentive program, usually extra money for fruits and vegetables (${link(incUrl, 'which ones')}).` : '';
  return [a, b].filter(Boolean).join(' ');
}

const areaWord = (st) => (st.code === 'LA' ? 'parishes' : st.code === 'AK' ? 'boroughs and census areas' : 'counties');

/** Nearest place from `list` (with `stores`, `url`, `label`, `lat`, `lon`) that has a supermarket or grocery store. */
export function nearestGrocery(place, list) {
  if (place.lat == null) return null;
  let best = null;
  for (const x of list) {
    if (x === place || x.lat == null || !x.stores.some((s) => FULL.has(s.t))) continue;
    const d = miles(place, x);
    if (!best || d < best.d) best = { url: x.url, label: x.label, d };
  }
  return best;
}

export function stateNote(state, ctx) {
  const shape = ['state'];
  const all = allStores(ctx);
  const rank = [...ctx.states].sort((a, b) => b.stores.length - a.stores.length).indexOf(state) + 1;
  const parts = [grocery(state.name, state.stores, { name: 'the country', stores: all }, null, shape)];
  if (ctx.states.length >= 10) {
    shape.push(rank === 1 ? 'r-1' : 'r-n');
    parts.push(rank === 1 ? `${esc(state.name)} has the most SNAP stores of the ${ctx.states.length} states and territories on this site.`
      : `Of the ${ctx.states.length} states and territories on this site, ${esc(state.name)} ranks ${ordinal(rank)} by number of SNAP stores.`);
  }
  parts.push(fresh(state.stores, incUrl(state), shape));
  return finish(parts, shape);
}

export function countyNote(county, state) {
  const shape = ['county'];
  const n = county.stores.length;
  const near = nearestGrocery(county, state.counties.filter((c) => c.hasPage).map((c) => ({ ...c, label: c.label, _c: c })).filter((c) => c._c !== county));
  const parts = [grocery(county.label, county.stores, { name: state.name, stores: state.stores }, near, shape), quick(county.stores, shape)];
  const m = state.counties.length;
  if (m >= 3) {
    const rank = state.counties.filter((c) => c.stores.length > n).length + 1;
    if (rank <= 10) {
      shape.push(rank === 1 ? 'r-1' : 'r-n');
      parts.push(`${esc(county.label)} has the ${rank === 1 ? '' : `${ordinal(rank)} `}most SNAP stores of ${esc(state.name)}'s ${num(m)} ${areaWord(state)}.`);
    }
  }
  parts.push(fresh(county.stores, incUrl(state), shape));
  return finish(parts, shape);
}

export function cityNote(city, state) {
  const shape = ['city'];
  const near = nearestGrocery(city, state.cities.filter((c) => c.hasPage && c !== city).map((c) => ({ ...c, label: c.name })));
  const parts = [grocery(city.name, city.stores, { name: state.name, stores: state.stores }, near, shape), quick(city.stores, shape)];
  const inCounty = city.stores.filter((s) => s.countySlug === city.county.slug).length;
  if (city.counties.length > 1) {
    shape.push('multi');
    parts.push(`Its stores are in ${plural(city.counties.length, 'county', 'counties')}; ${pct(inCounty, city.stores.length)}% are in ${esc(city.county.label)}.`);
  } else {
    shape.push('share');
    parts.push(`${esc(city.name)} has ${pct(inCounty, city.county.stores.length)}% of the ${num(city.county.stores.length)} stores in ${esc(city.county.label)}.`);
  }
  parts.push(fresh(city.stores, incUrl(state), shape));
  return finish(parts, shape);
}

export function zipNote(z, city, state) {
  const shape = ['zip'];
  const near = nearestGrocery(z, city.zips.map((x) => ({ ...x, label: `ZIP ${x.zip}` })));
  const parts = [grocery(`ZIP ${z.zip}`, z.stores, { name: city.name, stores: city.stores }, near, shape), quick(z.stores, shape)];
  shape.push('share');
  parts.push(`ZIP ${esc(z.zip)} has ${pct(z.stores.length, city.stores.length)}% of the ${num(city.stores.length)} stores in ${esc(city.name)}.`);
  parts.push(fresh(z.stores, incUrl(state), shape));
  return finish(parts, shape);
}

export function typeNote(type, state, ctx) {
  const shape = ['type'];
  const all = allStores(ctx);
  const n = state.stores.filter((s) => s.t === type.code).length;
  const nat = all.filter((s) => s.t === type.code).length;
  const b = band(n, state.stores.length, nat, all.length);
  shape.push(b);
  const many = type.code === 'RM' ? type.many : lower(type.many); // a program name keeps its capitals
  const parts = [`${esc(type.many)} are ${share(n, state.stores.length)} of the SNAP stores in ${esc(state.name)}, ${VS[b]} the ${share(nat, all.length)} nationwide.`];
  const counties = state.counties.map((c) => ({ c, k: c.stores.filter((s) => s.t === type.code).length })).filter((x) => x.k);
  if (state.counties.length >= 3) {
    shape.push(counties.length === state.counties.length ? 'every' : 'some');
    parts.push(counties.length === state.counties.length
      ? `Every one of ${esc(state.name)}'s ${num(state.counties.length)} ${areaWord(state)} has at least one.`
      : `${num(counties.length)} of ${esc(state.name)}'s ${num(state.counties.length)} ${areaWord(state)} have ${many}; the others have none in USDA's list.`);
  }
  return finish(parts, shape);
}

/** Chain in a state: its share of the state's stores against its share nationwide, its rank among the state's
 * chains, how many counties it reaches and the county with the most. */
export function chainStateNote(chain, state, ctx) {
  const shape = ['chain'];
  const all = allStores(ctx);
  const cs = chain.byState[state.code];
  const n = cs.stores.length;
  const b = band(n, state.stores.length, chain.stores.length, all.length);
  shape.push(b);
  const parts = [`${esc(chain.name)} has ${share(n, state.stores.length)} of the ${num(state.stores.length)} SNAP stores in ${esc(state.name)}, ${VS[b]} its ${share(chain.stores.length, all.length)} share nationwide.`];
  const ranked = (ctx.chains || []).map((c) => c.byState?.[state.code]?.stores.length || 0).filter(Boolean).sort((x, y) => y - x);
  const rank = ranked.filter((k) => k > n).length + 1;
  if (ranked.length >= 3 && rank <= 10) {
    shape.push(rank === 1 ? 'r-1' : 'r-n');
    parts.push(rank === 1 ? `No other chain has as many locations in ${esc(state.name)}'s list.` : `It is the ${ordinal(rank)} largest chain in ${esc(state.name)}'s list.`);
  }
  const by = new Map();
  for (const s of cs.stores) by.set(s.countySlug, (by.get(s.countySlug) || 0) + 1);
  const m = state.counties.length;
  const [topSlug, topN] = [...by].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
  const top = state.countyBySlug.get(topSlug);
  if (m >= 3) {
    shape.push(by.size === m ? 'every' : by.size === 1 ? 'one' : 'some');
    parts.push(by.size === 1
      ? `All of them are in ${link(top.url, top.label)}.`
      : `Its locations are in ${by.size === m ? `every one of ${esc(state.name)}'s ${num(m)}` : `${num(by.size)} of ${esc(state.name)}'s ${num(m)}`} ${areaWord(state)}; ${link(top.url, top.label)} has the most (${num(topN)}).`);
  }
  parts.push(`${esc(state.name)} has ${share(n, chain.stores.length)} of ${esc(chain.name)}'s ${num(chain.stores.length)} locations in USDA's list.`);
  return finish(parts, shape);
}

/** Where a state's incentive stores are listed: its own page or its section of the national page. */
export const incUrl = (state) => (state.incPage ? `/${state.slug}/snap-incentives/` : `/snap-incentives/#st-${state.slug}`);
