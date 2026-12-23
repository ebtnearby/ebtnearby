// Group one state's stores into counties and cities, with URLs and centroids.
import { PAGE_LIST_MAX, RESERVED, STATE_BY_CODE, TYPES, slugify } from './config.mjs';
import { CITY_SPLIT_MIN, COUNTY_MIN, ZIP_MIN, listsAll, newCut, sameShare, DUP_OVERLAP } from './quality.mjs';

const ENDINGS = /\b(county|parish|borough|census area|municipality|city and borough|city)$/i;

// Virginia independent cities that the feed names without "City".
const VA_CITIES = new Set(['Alexandria', 'Bristol', 'Buena Vista', 'Charlottesville', 'Chesapeake', 'Colonial Heights',
  'Covington', 'Danville', 'Emporia', 'Fredericksburg', 'Galax', 'Hampton', 'Harrisonburg', 'Hopewell', 'Lexington',
  'Lynchburg', 'Martinsville', 'Newport News', 'Norfolk', 'Norton', 'Petersburg', 'Portsmouth', 'Radford', 'Salem',
  'Staunton', 'Suffolk', 'Virginia Beach', 'Waynesboro', 'Williamsburg', 'Winchester']);
// Alaska: the feed's short names -> official borough, census area, municipality or city and borough.
const AK = {
  'Aleutians East': 'Aleutians East Borough', 'Aleutians West': 'Aleutians West Census Area',
  Anchorage: 'Anchorage Municipality', Bethel: 'Bethel Census Area', 'Bristol Bay': 'Bristol Bay Borough',
  Denali: 'Denali Borough', Dillingham: 'Dillingham Census Area', 'Fairbanks No Star': 'Fairbanks North Star Borough',
  Haines: 'Haines Borough', Juneau: 'Juneau City and Borough', 'Kenai Peninsula': 'Kenai Peninsula Borough',
  'Ketchikan Gateway': 'Ketchikan Gateway Borough', 'Kodiak Island': 'Kodiak Island Borough',
  Kusilvak: 'Kusilvak Census Area', 'Lake and Peninsula': 'Lake and Peninsula Borough',
  'Matanuska Susitna': 'Matanuska-Susitna Borough', Nome: 'Nome Census Area', 'North Slope': 'North Slope Borough',
  'Northwest Arctic': 'Northwest Arctic Borough', Petersburg: 'Petersburg Borough',
  'Prince of Wales Hyder': 'Prince of Wales-Hyder Census Area', 'Prince Wales Cutr': 'Prince of Wales-Outer Ketchikan Census Area',
  'Se Fairbanks': 'Southeast Fairbanks Census Area', Sitka: 'Sitka City and Borough',
  'Skagway Hoonah Angoon': 'Skagway-Hoonah-Angoon Census Area', 'Valdez Cordova': 'Valdez-Cordova Census Area',
  Wrangell: 'Wrangell City and Borough', 'Wrangell Peterbrg': 'Wrangell-Petersburg Census Area',
  Yakutat: 'Yakutat City and Borough', 'Yukon Koyukuk': 'Yukon-Koyukuk Census Area',
};

/** "Fulton" -> "Fulton County"; parishes, Alaska areas, Virginia cities, DC and the territories. */
export function countyLabel(name, code) {
  if (code === 'DC') return 'District of Columbia';
  if (code === 'GU') return 'Guam';
  if (code === 'VI') return name.replace(/^Saint /, 'St. ');
  if (code === 'AK') return AK[name] || `${name} Borough`;
  if (code === 'VA' && VA_CITIES.has(name)) return `${name} City`;
  if (code === 'VA' && /^(Charles|James) City$/.test(name)) return `${name} County`;
  if (ENDINGS.test(name)) return name;
  if (code === 'LA') return `${name} Parish`;
  return `${name} County`;
}

export function centroid(stores) {
  const pts = stores.filter((s) => s.lat != null);
  if (!pts.length) return { lat: null, lon: null };
  return {
    lat: pts.reduce((n, s) => n + s.lat, 0) / pts.length,
    lon: pts.reduce((n, s) => n + s.lon, 0) / pts.length,
  };
}

export function typeCounts(stores) {
  const m = new Map(TYPES.map((t) => [t.code, 0]));
  for (const s of stores) m.set(s.t, (m.get(s.t) || 0) + 1);
  return m;
}

/** Grouping key for a city: "La Fayette" and "Lafayette" are one city. */
export const cityKey = (name) => slugify(name).replace(/-/g, '');

export const byName = (a, b) => a.n.localeCompare(b.n) || a.id - b.id;

/**
 * One state's counties, cities and ZIP areas, with the quality bar (quality.mjs) applied: a place below its
 * minimum, or a city whose stores are most of its county's list, gets no page and its `url` points at the
 * section of the parent page that lists it (`/georgia/#taliaferro-county`, `/georgia/meriwether-county/#luthersville`).
 * What the bar cut is counted in `state.cut`.
 */
export function buildState(code, stores, cityMin) {
  const st = STATE_BY_CODE.get(code);
  const lc = code.toLowerCase();
  const state = { ...st, url: `/${st.slug}/`, stores, counties: [], cities: [], cut: newCut() };

  const counties = new Map();
  for (const s of stores) {
    const label = countyLabel(s.co, code);
    const slug = slugify(label);
    if (!counties.has(slug)) {
      counties.set(slug, {
        name: s.co, label, slug, url: `/${st.slug}/${slug}/`, json: `/data/${lc}/${slug}.json`, stores: [],
      });
    }
    const c = counties.get(slug);
    c.stores.push(s);
    s.countySlug = slug;
  }
  for (const c of counties.values()) {
    c.hasPage = c.stores.length >= COUNTY_MIN;
    if (!c.hasPage) { c.url = `/${st.slug}/#${c.slug}`; state.cut.countyThin++; }
  }
  const taken = new Set([...RESERVED, ...counties.keys()]);

  const cities = new Map();
  for (const s of stores) {
    const k = cityKey(s.ci);
    if (!cities.has(k)) cities.set(k, { key: k, stores: [], spellings: new Map() });
    const c = cities.get(k);
    c.stores.push(s);
    c.spellings.set(s.ci, (c.spellings.get(s.ci) || 0) + 1);
  }
  for (const city of cities.values()) {
    // The most used spelling names the city; every store then carries that spelling.
    city.name = [...city.spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    delete city.spellings;
    for (const s of city.stores) s.ci = city.name;
    let slug = slugify(city.name);
    if (taken.has(slug)) slug = `${slug}-city`;
    city.slug = slug;
    const tally = new Map();
    for (const s of city.stores) tally.set(s.countySlug, (tally.get(s.countySlug) || 0) + 1);
    city.counties = [...tally].sort((a, b) => b[1] - a[1]).map(([k]) => counties.get(k));
    city.county = city.counties[0];
    // A city whose list is mostly the same stores as a county page that lists every store would repeat that
    // page (Fort Wayne and Allen County). The county page then names the city in its title (`mainCity`).
    const dup = listsAll(city.county) && sameShare(city.stores, city.county.stores) >= DUP_OVERLAP;
    if (dup && city.stores.length >= cityMin) city.county.mainCity = city;
    const min = city.county.stores.length > PAGE_LIST_MAX ? Math.min(cityMin, CITY_SPLIT_MIN) : cityMin;
    city.hasPage = city.stores.length >= min && !dup;
    if (!city.hasPage) state.cut[city.stores.length < 5 ? 'cityUnder5' : city.stores.length < min ? 'cityThin' : 'cityDup']++;
    city.url = city.hasPage ? `/${st.slug}/${slug}/` : (city.county.hasPage ? `${city.county.url}#${slug}` : city.county.url);
    Object.assign(city, centroid(city.stores));
    city.stores.sort(byName);
    // A big city is split into ZIP areas, each with its own light page when it has ZIP_MIN+ stores; the smaller
    // ZIP codes are listed on the city page (`smallZips`, url `#zip-<zip>`).
    city.zips = [];
    city.smallZips = [];
    if (city.hasPage && city.stores.length > PAGE_LIST_MAX) {
      const by = new Map();
      for (const s of city.stores) if (s.z) (by.get(s.z) || by.set(s.z, []).get(s.z)).push(s);
      for (const [zip, list] of [...by].sort(([a], [b]) => a.localeCompare(b))) {
        const big = list.length >= ZIP_MIN;
        if (!big) state.cut.zipThin++;
        (big ? city.zips : city.smallZips).push({
          zip, name: `ZIP ${zip}`, stores: list, url: big ? `${city.url}${zip}/` : `${city.url}#zip-${zip}`, ...centroid(list),
        });
      }
    }
  }
  for (const c of counties.values()) {
    Object.assign(c, centroid(c.stores));
    c.stores.sort(byName);
    c.cities = [...cities.values()].filter((x) => x.counties.includes(c));
  }

  state.counties = [...counties.values()].sort((a, b) => a.label.localeCompare(b.label));
  state.cities = [...cities.values()].sort((a, b) => a.name.localeCompare(b.name));
  state.countyBySlug = counties;
  Object.assign(state, centroid(stores));
  return state;
}

/** Miles between two points. */
export function miles(a, b) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function nearest(place, list, k) {
  if (place.lat == null) return [];
  return list
    .filter((x) => x !== place && x.lat != null)
    .map((x) => ({ x, d: miles(place, x) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, k)
    .map((o) => o.x);
}
