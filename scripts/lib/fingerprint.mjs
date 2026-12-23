// Per-state fingerprints of the USDA layer, so a run pulls only the states whose data changed.
//
// The layer has no change tracking (capabilities "Query" only, hasStaticData true, no edit-date field, no
// extractChanges), so we ask it for a few sums per state in ONE grouped statistics call
// (groupByFieldsForStatistics=State) and compare them with the sums saved by the last run.
//
// Each term is written twice, once as ArcGIS SQL and once as JavaScript over raw rows, and the two give the same
// numbers (checked on all 53 states, 2026-12-22). That lets the tests prove which edits a term catches, and lets
// a run check a fresh pull against the server's own numbers.
//
// What the terms see: the store count, the set of Record_IDs, exact map points, exact ZIP codes, the length of
// every text field, and where digits and vowels first appear in the name and street (so "Dollar General 4371" ->
// "4372" or "1241 Panola Rd" -> "1243" is caught). Every row is weighted by (Record_ID mod 997) + 1, so two
// stores swapping values still changes the sum. Not seen: an edit that keeps every length and every tracked
// position (a case change, "Bob's" -> "Rob's"). The full refresh every FULL_REFRESH_DAYS days covers those.
//
// Every value is an integer stored in a double. All sums stay under 2^53 (largest today about 4e12), so they
// are exact and do not depend on the order the server adds rows in.

export const FULL_REFRESH_DAYS = 28;   // pull every state at least this often, changed or not

const W_SQL = 'CAST(MOD(Record_ID,997)+1 AS FLOAT)';
const w = (r) => (r.Record_ID % 997) + 1;

// Server CHAR_LENGTH ignores trailing spaces; POSITION is case-insensitive (1-based, 0 when absent).
const lenSql = (f) => `CHAR_LENGTH(COALESCE(${f},''))`;
const len = (s) => (s == null ? 0 : String(s).replace(/ +$/, '').length);
const posSql = (f, chars) => chars.split('').map((c, i) => `${i + 1}*POSITION('${c}' IN COALESCE(${f},''))`).join('+');
const pos = (s, chars) => {
  const u = s == null ? '' : String(s).toUpperCase();
  return chars.split('').reduce((n, c, i) => n + (i + 1) * (u.indexOf(c) + 1), 0);
};
const DV = '0123456789AEIOU';

/** name -> [ArcGIS SQL expression summed per state, the same value for one raw row in JS] */
export const TERMS = {
  ids: ['CAST(Record_ID AS FLOAT)', (r) => r.Record_ID],
  lat: ['ROUND(Latitude*1000000,0)', (r) => Math.round(r.Latitude * 1e6)],
  lon: ['ROUND(Longitude*1000000,0)', (r) => Math.round(r.Longitude * 1e6)],
  ta: [`${W_SQL}*(${lenSql('Store_Name')}+128*${lenSql('Store_Street_Address')}+16384*${lenSql('Additonal_Address')})`,
    (r) => w(r) * (len(r.Store_Name) + 128 * len(r.Store_Street_Address) + 16384 * len(r.Additonal_Address))],
  tb: [`${W_SQL}*(${lenSql('City')}+128*${lenSql('County')}+16384*${lenSql('Store_Type')})`,
    (r) => w(r) * (len(r.City) + 128 * len(r.County) + 16384 * len(r.Store_Type))],
  tc: [`${W_SQL}*(${lenSql('Incentive_Program')}+128*${lenSql('Grantee_Name')}+16384*${lenSql('Zip4')})`,
    (r) => w(r) * (len(r.Incentive_Program) + 128 * len(r.Grantee_Name) + 16384 * len(r.Zip4))],
  td: [`${W_SQL}*(${posSql('Store_Type', 'MKGR')}+64*(${posSql('City', 'AEIOURST')})+8192*(${posSql('Incentive_Program', 'G')}))`,
    (r) => w(r) * (pos(r.Store_Type, 'MKGR') + 64 * pos(r.City, 'AEIOURST') + 8192 * pos(r.Incentive_Program, 'G'))],
  zip: [`${W_SQL}*CAST(Zip_Code AS INTEGER)`, (r) => w(r) * parseInt(r.Zip_Code, 10)],
  z4: [`${W_SQL}*(${posSql('Zip4', '0123456789')})`, (r) => w(r) * pos(r.Zip4, '0123456789')],
  nd: [`${W_SQL}*(${posSql('Store_Name', DV)})`, (r) => w(r) * pos(r.Store_Name, DV)],
  sd: [`${W_SQL}*(${posSql('Store_Street_Address', DV)})`, (r) => w(r) * pos(r.Store_Street_Address, DV)],
};

/** The outStatistics parameter for the grouped call. */
export const OUT_STATISTICS = JSON.stringify([
  { statisticType: 'count', onStatisticField: 'Record_ID', outStatisticFieldName: 'n' },
  ...Object.entries(TERMS).map(([k, [sql]]) => ({ statisticType: 'sum', onStatisticField: sql, outStatisticFieldName: k })),
]);

/** The server's answer as { ST: { n, ids, ... } }. */
export function parseFingerprints(json) {
  const out = {};
  for (const f of json.features || []) {
    const { State, ...rest } = f.attributes;
    if (State) out[State] = Object.fromEntries(['n', ...Object.keys(TERMS)].map((k) => [k, rest[k] ?? null]));
  }
  return out;
}

/** The same fingerprint computed from raw rows of one state (what the server would answer for them). */
export function fingerprintRows(rows) {
  const fp = { n: rows.length };
  for (const [k, [, js]] of Object.entries(TERMS)) {
    let s = 0;
    for (const r of rows) { const v = js(r); if (Number.isFinite(v)) s += v; }
    fp[k] = s;
  }
  return fp;
}

export const sameFingerprint = (a, b) => !!a && !!b && ['n', ...Object.keys(TERMS)].every((k) => a[k] === b[k]);

/**
 * Which states to pull. A state is pulled when its fingerprint differs from the saved one, when there is no saved
 * fingerprint or no cached raw rows for it, or when the server fingerprints are unknown (then every state).
 * Returns { pull: [codes], reasons: { ST: why } }.
 */
export function statesToPull(codes, saved = {}, current, hasRaw = () => true) {
  const reasons = {};
  for (const c of codes) {
    if (!current) reasons[c] = 'no fingerprints from the server';
    else if (!current[c]) reasons[c] = 'not in the server fingerprints';
    else if (!saved[c]) reasons[c] = 'first fingerprint';
    else if (!hasRaw(c)) reasons[c] = 'no cached rows';
    else if (!sameFingerprint(saved[c], current[c])) {
      const d = ['n', ...Object.keys(TERMS)].filter((k) => saved[c][k] !== current[c][k]);
      reasons[c] = `changed (${d.join(', ')})`;
    }
  }
  return { pull: codes.filter((c) => reasons[c]), reasons };
}
