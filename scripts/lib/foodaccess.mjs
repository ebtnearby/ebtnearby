// Food access line on county pages: share of people who live far from a supermarket or large grocery store
// (USDA ERS Food Access Research Atlas). The rollup from census tracts to counties runs in the separate repo
// ebtnearby/ebtnearby-data, which publishes one small file as a GitHub Release asset. This build downloads it
// (one request, no key), keeps it in .cache/state/food-access.json (part of the weekly state release) and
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
  const fresh = have && (Date.parse(today) - Date.parse(have.fetchedAt)) / 864e5 < 30;
  if (fresh || offline) return have;
  try {
    const res = await fetch(FOOD_ACCESS_URL, { headers: { 'User-Agent': 'EBTNearby-weekly-build/1.0' }, signal: AbortSignal.timeout(60000) });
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
  const c = findCounty(fa?.counties, label, stateName);
  const p = c?.lram;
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
