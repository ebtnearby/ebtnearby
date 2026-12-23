// Turn raw ArcGIS rows into clean store records.
import { TYPE_BY_SRC } from './config.mjs';

// Whole-word fixes that title case alone gets wrong.
const SPECIAL = new Map(Object.entries({
  DEKALB: 'DeKalb', DESOTO: 'DeSoto', LAGRANGE: 'LaGrange', LAPORTE: 'LaPorte', LASALLE: 'LaSalle',
  DUPAGE: 'DuPage', LAFOURCHE: 'Lafourche', DEWITT: 'DeWitt', MCDUFFIE: 'McDuffie',
}));
const SMALL = new Set(['of', 'and', 'the', 'in', 'on', 'at', 'by']);

function capWord(w, first) {
  const up = w.toUpperCase();
  if (SPECIAL.has(up)) return SPECIAL.get(up);
  const lo = w.toLowerCase();
  if (!first && SMALL.has(lo)) return lo;
  if (/^(ii|iii|iv)$/.test(lo)) return up;
  return lo
    .replace(/^mc([a-z])/, (_, c) => `Mc${c.toUpperCase()}`)
    .replace(/^([od])'([a-z])/, (_, a, c) => `${a.toUpperCase()}'${c.toUpperCase()}`)
    .replace(/^([a-z])/, (c) => c.toUpperCase());
}

/** "DEKALB" -> "DeKalb", "PRINCE GEORGE'S" -> "Prince George's", "WINSTON-SALEM" -> "Winston-Salem". */
export function titleCase(s) {
  const words = String(s || '').replace(/\s+/g, ' ').trim().replace(/\bmc ([a-z])/gi, 'Mc$1').split(' ');
  return words
    .map((w, i) => w.split('-').map((p, j) => capWord(p, i === 0 && j === 0 || j > 0)).join('-'))
    .join(' ')
    .trim();
}

// Place names the feed abbreviates.
const PLACE_FIX = new Map(Object.entries({
  'Prince Georges': "Prince George's", 'Queen Annes': "Queen Anne's", 'St. Marys': "St. Mary's", 'De Kalb': 'DeKalb',
}));

/** County or city name: title case, "St" -> "St.", known abbreviations. */
export function placeName(s) {
  const t = titleCase(s).replace(/\b(St|Ste)\b(?!\.)/g, '$1.');
  return PLACE_FIX.get(t) || t;
}

/** Trim junk the feed carries in names: trailing " 0", program codes, stray punctuation, double spaces. */
export function cleanName(s) {
  let n = String(s || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) {
    n = n
      .replace(/\s+(FFAB|NAFMNP|NAFNMP|SFMNP|FMNP)$/i, '')
      .replace(/\s+0+$/, '')
      .replace(/[\s,;:#*\-]+$/, '')
      .trim();
  }
  return n || 'Unnamed retailer';
}

// A "Farmers and Markets" record whose name has none of these words is treated as a home farm or
// one-person vendor: its street address, ZIP and map point are not published (city and county only).
const MARKET_WORDS =
  /\b(markets?|mkt|marketplace|bazaar|pavilion|co-?op|cooperative|festival|plaza|square|downtown|main ?street|city of|county|association|church|school|university|college|campus|ymca|botanical|food hub|hub|mall|depot|c?fm|certified|growers|asn|assn)\b/i;

export function looksLikeHomeFarm(name, typeSrc) {
  return typeSrc === 'Farmers and Markets' && !MARKET_WORDS.test(name);
}

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** One raw row -> one store, or null when it cannot be placed. */
export function cleanRow(r) {
  const type = TYPE_BY_SRC.get(clean(r.Store_Type)) || TYPE_BY_SRC.get('Other');
  const name = cleanName(r.Store_Name);
  const city = placeName(r.City);
  const state = clean(r.State).toUpperCase();
  if (!city || !/^[A-Z]{2}$/.test(state)) return null;
  const priv = looksLikeHomeFarm(name, type.src);
  const zip = clean(r.Zip_Code).replace(/\D/g, '').slice(0, 5).padStart(5, '0');
  const lat = Number(r.Latitude), lon = Number(r.Longitude);
  const hasPoint = Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0);
  const street = [clean(r.Store_Street_Address), clean(r.Additonal_Address)].filter(Boolean).join(', ');
  return {
    id: Number(r.Record_ID),
    n: name,
    a: priv ? '' : street,
    ci: city,
    st: state,
    co: placeName(r.County),
    z: priv || zip === '00000' ? '' : zip,
    z4: priv ? '' : clean(r.Zip4).replace(/\D/g, '').slice(0, 4),
    t: type.code,
    lat: priv || !hasPoint ? null : Math.round(lat * 1e5) / 1e5,
    lon: priv || !hasPoint ? null : Math.round(lon * 1e5) / 1e5,
    inc: clean(r.Incentive_Program),
    g: clean(r.Grantee_Name),
    p: priv ? 1 : 0,
  };
}

/** Clean all rows: drop unplaceable ones, fill a missing county from the city's usual county. */
export function cleanRows(rows) {
  const stores = rows.map(cleanRow).filter(Boolean);
  const cityCounty = new Map();
  for (const s of stores) {
    if (!s.co) continue;
    const k = `${s.st}|${s.ci}`;
    const m = cityCounty.get(k) || new Map();
    m.set(s.co, (m.get(s.co) || 0) + 1);
    cityCounty.set(k, m);
  }
  for (const s of stores) {
    if (s.co) continue;
    const m = cityCounty.get(`${s.st}|${s.ci}`);
    s.co = m ? [...m].sort((a, b) => b[1] - a[1])[0][0] : 'Unknown';
  }
  return stores.sort((a, b) => a.id - b.id);
}
