// Share of households that get SNAP, by county and state: Census ACS 5-year table S2201, variable
// S2201_C04_001E ("Percent households receiving food stamps/SNAP"). Needs a free key (CENSUS_API_KEY).
// Changes once a year, so it is kept in .cache/state/census.json (part of the weekly state release) and
// refreshed at most every 60 days. Without a key, or if the API fails, pages simply leave the line out.
import fs from 'node:fs';
import path from 'node:path';

const VAR = 'S2201_C04_001E';
export const normPlace = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

// County matching for yearly context tables keyed "normPlace(county)|normPlace(state)" (Census, food access).
// The USDA feed spells some counties its own way ("Du Page", "Miami Dade", "Sainte Genevieve", "St. John Baptist",
// "Muhlenburg", Connecticut regions as "Nw Hills County"). Exact key first, then a loose key (no spaces,
// saint/sainte, abbreviations, known misspellings), then the loose key without its ending (county, parish,
// planning region...) when only one county in the state has it. "City" is never dropped: Virginia has both
// "Richmond city" and "Richmond County".
const FEED_SPELLING = { muhlenburg: 'muhlenberg', chikasaw: 'chickasaw', brisco: 'briscoe' };
const WORD = { sainte: 'ste', saint: 'st', the: '', ct: 'connecticut', vly: 'valley', nw: 'northwest' };
const ENDING = / (county|parish|planning region|borough|census area|municipality|city and borough)$/;
const loose = (s) => normPlace(s).split(' ').map((w) => FEED_SPELLING[w] ?? WORD[w] ?? w).filter(Boolean).join(' ');
const squash = (s) => s.replace(/ /g, '');
const indexes = new WeakMap();

function indexOf(table) {
  let ix = indexes.get(table);
  if (ix) return ix;
  ix = { loose: new Map(), bare: new Map() };
  for (const key of Object.keys(table)) {
    const [county, state] = key.split('|');
    const l = loose(county);
    ix.loose.set(`${squash(l)}|${state}`, key);
    const b = `${squash(l.replace(ENDING, ''))}|${state}`;
    ix.bare.set(b, ix.bare.has(b) ? null : key);
  }
  indexes.set(table, ix);
  return ix;
}

/** The table's value for a county (label as the site shows it, full state name), or undefined. */
export function findCounty(table, label, stateName) {
  if (!table) return undefined;
  const st = normPlace(stateName);
  const exact = table[`${normPlace(label)}|${st}`];
  if (exact !== undefined) return exact;
  const ix = indexOf(table);
  const l = loose(label);
  const key = ix.loose.get(`${squash(l)}|${st}`) ?? ix.bare.get(`${squash(l.replace(ENDING, ''))}|${st}`);
  return key ? table[key] : undefined;
}

async function pull(year, geo, key) {
  const url = `https://api.census.gov/data/${year}/acs/acs5/subject?get=NAME,${VAR}&for=${geo}&key=${encodeURIComponent(key)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'EBTNearby-weekly-build/1.0' }, redirect: 'manual', signal: AbortSignal.timeout(60000) });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const rows = await res.json();
  return rows.slice(1).map(([name, pct]) => [name, Number(pct)]).filter(([, p]) => Number.isFinite(p) && p >= 0);
}

/** { year, counties: { "fulton county|georgia": 12.3 }, states: { georgia: 13.1 } } or null. */
export async function loadCensus(stateDir, today, log = () => {}) {
  const f = path.join(stateDir, 'census.json');
  const have = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
  const key = process.env.CENSUS_API_KEY;
  const fresh = have && (Date.parse(today) - Date.parse(have.fetchedAt)) / 864e5 < 60;
  if (fresh || !key) return have;
  const now = Number(today.slice(0, 4));
  for (const year of [now - 1, now - 2, now - 3]) {
    try {
      const counties = Object.fromEntries((await pull(year, 'county:*', key)).map(([name, p]) => {
        const [county, state] = name.split(/,\s*/);
        return [`${normPlace(county)}|${normPlace(state)}`, p];
      }));
      const states = Object.fromEntries((await pull(year, 'state:*', key)).map(([name, p]) => [normPlace(name), p]));
      const out = { year, fetchedAt: today, counties, states };
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(f, JSON.stringify(out));
      log(`census: ACS ${year - 4} to ${year}, ${Object.keys(counties).length} counties`);
      return out;
    } catch (e) {
      log(`census: ${year} not available (${e.message})`);
    }
  }
  return have;
}

/** "About 14% of households in Fulton County get SNAP (Census ACS 2019 to 2023)." or ''. */
export function snapShareLine(census, pct, place) {
  if (!census || pct == null) return '';
  const r = Math.round(pct);
  const oneIn = pct >= 3 ? ` (about 1 in ${Math.round(100 / pct)})` : '';
  return `About ${r}% of households in ${place} get SNAP benefits${oneIn}, according to the Census Bureau's American Community Survey, ${census.year - 4} to ${census.year}.`;
}
