// Farmers market details (season, market days and hours, foods sold, how EBT is taken, listing date) from the
// USDA AMS farmers market directory, matched to SNAP Record_IDs in the separate repo ebtnearby/ebtnearby-markets,
// which publishes one file as a GitHub Release asset. This build downloads it (one request, no key), keeps it in
// .cache/state/markets.json and refreshes it at most every 30 days. Missing or broken file: no lines, never a failure.
// Only high-confidence matches of listings the markets filled in themselves are in the file (see that repo).
import fs from 'node:fs';
import path from 'node:path';

export const MARKETS_URL = process.env.MARKETS_URL
  || 'https://github.com/ebtnearby/ebtnearby-markets/releases/latest/download/markets.json';
const MAX_BYTES = 5 * 1024 * 1024;
export const STALE_YEARS = 2; // a listing older than this is marked "may be out of date"
export const SOURCE = 'USDA farmers market directory, filled in by the market';

export function validMarkets(d) {
  return !!d && typeof d === 'object' && typeof d.generated === 'string' && d.markets && typeof d.markets === 'object'
    && Object.keys(d.markets).length >= 100;
}

/** The published object (see the ebtnearby-markets README) or null. */
export async function loadMarkets(stateDir, today, { offline = false, log = () => {} } = {}) {
  const f = path.join(stateDir, 'markets.json');
  let have = null;
  try { have = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; } catch { have = null; }
  if (have && !validMarkets(have)) have = null;
  const fresh = have && (Date.parse(today) - Date.parse(have.fetchedAt)) / 864e5 < 30;
  if (fresh || offline) return have;
  try {
    const res = await fetch(MARKETS_URL, { headers: { 'User-Agent': 'EBTNearby-build/1.0' }, signal: AbortSignal.timeout(60000) });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error(`${buf.length} bytes, over the ${MAX_BYTES} limit`);
    const d = JSON.parse(buf.toString('utf8'));
    if (!validMarkets(d)) throw new Error('unexpected shape');
    const out = { ...d, fetchedAt: today };
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(f, JSON.stringify(out));
    log(`farmers markets: ${Object.keys(d.markets).length} directory listings (file ${d.generated})`);
    return out;
  } catch (e) {
    log(`farmers markets: not available (${e.message})${have ? ', keeping the saved copy' : ', lines left out'}`);
    return have;
  }
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monYear = (d) => `${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const clean = (s) => String(s ?? '').replace(/[\u2013\u2014]/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
const EBT = {
  booth: 'Pay with your EBT card at the market booth, per the listing',
  vendors: 'Some vendors take EBT cards themselves, per the listing',
  both: 'At the market booth and at some vendors, per the listing',
  yes: 'The listing says the market takes SNAP',
};

/** "June to October: Saturday 9 AM to 1 PM; November to May: Saturday 10 AM to noon" (two seasons at most). */
export function hoursText(seasons = []) {
  return seasons.slice(0, 2).map((s) => {
    const days = (s.days || []).slice(0, 4).map(clean).filter(Boolean).join(', ');
    const when = clean(s.when);
    return when && days ? `${when}: ${days}` : when || days;
  }).filter(Boolean).join('; ');
}

/** "fruit, vegetables, eggs, honey and more" (six at most). */
export function foodsText(foods = []) {
  const f = foods.map(clean).filter(Boolean);
  if (!f.length) return '';
  if (f.length > 6) return `${f.slice(0, 6).join(', ')} and more`;
  return f.length === 1 ? f[0] : `${f.slice(0, -1).join(', ')} and ${f[f.length - 1]}`;
}

/**
 * The compact form stored on a store and in its county JSON (`fm`):
 * { h: hours, f: foods, e: how EBT is taken, d: 'Aug 2025', o: 1 when possibly out of date, l: listing id }.
 * null when there is nothing to show. `today` is YYYY-MM-DD. Possibly out of date = listing over STALE_YEARS old.
 */
export function marketInfo(e, today) {
  if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(e.updated || '')) return null;
  const h = hoursText(e.seasons), f = foodsText(e.foods), ebt = EBT[e.ebt] || '';
  if (!h && !f) return null;
  const age = (Date.parse(today) - Date.parse(e.updated)) / (365.25 * 864e5);
  const out = { d: monYear(e.updated), l: String(e.listing) };
  if (h) out.h = h;
  if (f) out.f = f;
  if (ebt) out.e = ebt;
  if (age > STALE_YEARS) out.o = 1; // a dated season that ended shows its own year, so the date says it
  return out;
}

export const listingUrl = (id) => `https://www.usdalocalfoodportal.com/fe/flisting/?lid=${encodeURIComponent(id)}&directory_type=farmersmarket`;
export const listedText = (fm) => `Listing last updated ${fm.d} (${SOURCE}).`;
export const OLD_TEXT = 'May be out of date: check with the market before you go.';

/** Put `fm` on every matched farmers market (never on a home farm, `s.p`). Returns how many. */
export function attachMarkets(states, markets, today) {
  let n = 0;
  if (!markets?.markets) return 0;
  for (const st of states) for (const s of st.stores) {
    if (s.t !== 'FM' || s.p) continue;
    const fm = marketInfo(markets.markets[s.id], today);
    if (fm) { s.fm = fm; n++; }
  }
  return n;
}
