// Food access lines on county and state pages (USDA ERS Food Access Research Atlas): the share of people who
// live far from a supermarket (2019), households with no car far from a SNAP store, SNAP households far from one
// (2025), and census tracts that are low income and low access (both maps). Wording tested in context.test.mjs. The rollup from census tracts to counties runs in the separate repo
// ebtnearby/ebtnearby-data, which publishes one small file as a GitHub Release asset. This build downloads it
// (one request, no key), keeps it in .cache/state/food-access.json (part of the state release) and
// refreshes it at most every 30 days. If the file is missing or broken, the line is left out; never fails the build.
import fs from 'node:fs';
import path from 'node:path';
import { findCounty } from './census.mjs';

export const FOOD_ACCESS_URL = process.env.FOOD_ACCESS_URL
  || 'https://github.com/ebtnearby/ebtnearby-data/releases/latest/download/food-access.json';
const MAX_BYTES = 5 * 1024 * 1024;

export function validFoodAccess(d) {
  return !!d && typeof d === 'object' && Number.isInteger(d.sources?.lram?.year)
    && d.counties && typeof d.counties === 'object' && Object.keys(d.counties).length >= 1000;
}

/** The published object (see ebtnearby-data README) or null. */
export async function loadFoodAccess(stateDir, today, { offline = false, log = () => {} } = {}) {
  const f = path.join(stateDir, 'food-access.json');
  let have = null;
  try { have = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; } catch { have = null; }
  if (have && !validFoodAccess(have)) have = null;
  // A saved copy from before the household counts (no national.sramHunvHalf) is refetched at once, not after 30 days.
  const current = have && have.national?.sramHunvHalf != null;
  const fresh = current && (Date.parse(today) - Date.parse(have.fetchedAt)) / 864e5 < 30;
  if (fresh || offline) return have;
  try {
    const res = await fetch(FOOD_ACCESS_URL, { headers: { 'User-Agent': 'EBTNearby-build/1.0' }, signal: AbortSignal.timeout(60000) });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error(`${buf.length} bytes, over the ${MAX_BYTES} limit`);
    const d = JSON.parse(buf.toString('utf8'));
    if (!validFoodAccess(d)) throw new Error('unexpected shape');
    const out = { ...d, fetchedAt: today };
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(f, JSON.stringify(out));
    log(`food access: ${Object.keys(d.counties).length} counties (atlas ${d.sources.lram.year}, file ${d.generated})`);
    return out;
  } catch (e) {
    log(`food access: not available (${e.message})${have ? ', keeping the saved copy' : ', line left out'}`);
    return have;
  }
}

/** Plain-language line for a county page, or ''. */
export function foodAccessLine(fa, label, stateName) {
  return lramLine(fa, findCounty(fa?.counties, label, stateName), label);
}

/** The supermarket line for any record of the file (county or state), or ''. Wording unchanged since 2026-12-22. */
export function lramLine(fa, rec, label) {
  const p = rec?.lram;
  if (p == null || !Number.isFinite(p)) return '';
  const src = ` Source: USDA Food Access Research Atlas, ${fa.sources.lram.year}.`;
  const store = 'a supermarket or large grocery store';
  if (p < 1) return `Almost everyone in ${label} lives near ${store}: within 1 mile in a town, or 10 miles in the country.${src}`;
  const far = `more than 1 mile away in a town, or more than 10 miles in the country`;
  if (p >= 99.5) return `Almost everyone in ${label} lives far from ${store}: ${far}.${src}`;
  const r = Math.round(p);
  const oneIn = p >= 3 && p <= 40 ? ` (about 1 in ${Math.round(100 / p)})` : '';
  return `About ${r}% of people in ${label}${oneIn} live far from ${store}: ${far}.${src}`;
}

// ---------------------------------------------------------------- household counts and low income, low access
// From the 2025 SNAP-authorized Retailer Access Map (SRAM) unless the line says otherwise. Every figure is for an
// area (a county or a state, summed from census tracts), never for a store.

/** Counts under this are left out: small tract counts are survey estimates with wide margins (ACS). */
export const COUNT_FLOOR = 25;

/** "about" figure: tens under 1,000, hundreds under 10,000, then two significant figures; millions as "2.5 million". */
export function roundCount(n) {
  if (!Number.isFinite(n) || n < 0) return null;
  if (n === 0) return '0';
  if (n >= 1e6) return `${(Math.round(n / 1e5) / 10).toLocaleString('en-US')} million`;
  const step = n < 1000 ? 10 : n < 10000 ? 100 : 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.max(step, Math.round(n / step) * step).toLocaleString('en-US');
}

const srcOf = (fa, m) => {
  const s = fa.sources?.[m];
  const map = m === 'sram' ? 'SNAP-authorized Retailer Access Map' : 'Large Retailer Access Map';
  return ` Source: USDA Food Access Research Atlas, ${map}, ${s?.year ?? (m === 'sram' ? 2025 : 2019)}.`;
};
const count = (v) => (Number.isFinite(v) && v >= COUNT_FLOOR ? v : null);
const oneIn = (part, whole) => {
  if (!(whole >= 100) || !(part > 0)) return '';
  const r = whole / part;
  if (r < 1.25) return 'most';
  return r <= 20 ? `about 1 in ${Math.round(r)}` : '';
};

/** Households with no vehicle more than 1/2 mile from a SNAP store (SD_SRAM_lahunvhalf), or ''. */
export function noCarLine(fa, rec, label) {
  const n = count(rec?.sramHunvHalf);
  if (n == null) return '';
  const share = oneIn(n, rec.sramHunv);
  const of = share === 'most' ? ' (most of the households there without a car)' : share ? ` (${share} households there without a car)` : '';
  return `In ${label}, about ${roundCount(n)} households have no car and live more than half a mile from a store that takes SNAP${of}.${srcOf(fa, 'sram')}`;
}

/** SNAP households more than 1 mile (town) or 10 miles (country) from a SNAP store (SD_SRAM_lasnap1 / lasnap10), or ''. */
export function snapFarLine(fa, rec, label) {
  const n = count(rec?.sramSnapFar);
  if (n == null) return '';
  return `In ${label}, about ${roundCount(n)} households that get SNAP live far from a store that takes SNAP: more than 1 mile away in a town, or more than 10 miles in the country.${srcOf(fa, 'sram')}`;
}

/**
 * Census tracts flagged low income and low access at 1 and 10 miles (LILATracts_1And10), for one map, or ''.
 * Says what share of the area's tracts meet the measure; never calls the place itself a food desert.
 */
export function lilaLine(fa, rec, label, m) {
  const t = rec?.[`${m}Tracts`], k = rec?.[`${m}Lila`];
  if (!Number.isInteger(t) || t < 1 || !Number.isInteger(k) || k < 0 || k > t) return '';
  const measure = `USDA's low income and low access measure for ${m === 'sram' ? 'stores that take SNAP' : 'supermarkets and large grocery stores'}`;
  const n = (v) => v.toLocaleString('en-US');
  let s;
  if (t === 1) s = `The one census tract in ${label} ${k ? 'meets' : 'does not meet'} ${measure}`;
  else if (t === 2 && k !== 1) s = k ? `Both census tracts in ${label} meet ${measure}` : `Neither of the 2 census tracts in ${label} meets ${measure}`;
  else if (k === 0) s = `None of the ${n(t)} census tracts in ${label} meet ${measure}`;
  else if (k === t) s = `All ${n(t)} census tracts in ${label} meet ${measure}`;
  else s = `${n(k)} of the ${n(t)} census tracts in ${label} ${k === 1 ? 'meets' : 'meet'} ${measure}`;
  const pop = rec[`${m}LilaPop`];
  const people = k > 0 && k < t && pop >= COUNT_FLOOR ? ` About ${roundCount(pop)} people live in ${k === 1 ? 'it' : 'them'}.` : '';
  return `${s}.${people}${srcOf(fa, m)}`;
}

/** What "low income and low access" means, said once under the lines (ERS definition, LILATracts_1And10). */
export const LILA_NOTE = 'Low income and low access: a low income census tract where at least 500 people, or a third of the people, live more than 1 mile from the nearest store of that kind in a town, or more than 10 miles in the country. It is the measure often called a food desert.';

/** The lines of the food access section for a county or state record, in order (empty ones dropped). */
export function accessLines(fa, rec, label) {
  if (!fa || !rec) return [];
  return [noCarLine(fa, rec, label), snapFarLine(fa, rec, label), lilaLine(fa, rec, label, 'lram'), lilaLine(fa, rec, label, 'sram')].filter(Boolean);
}
