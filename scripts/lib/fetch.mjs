// Pull SNAP retailers from the public ArcGIS feed, one state at a time, 1,000 rows per call.
// Polite by design, so the feed never blocks us:
//  - one request at a time, never in parallel, at least SLEEP_MS apart;
//  - a 429/503 or an ArcGIS "too many requests" error honors Retry-After, then slows every later call
//    (the pause doubles, up to 10 s, for the rest of the run);
//  - other failures back off 2, 4, 8, 16, 32, 60 s with jitter before giving up;
//  - a plain User-Agent that names the project (no personal contact details).
import { API, PAGE_SIZE, SLEEP_MS } from './config.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pace = SLEEP_MS;          // current pause between calls; grows when the server pushes back
let lastCall = 0;

async function waitTurn() {
  const wait = lastCall + pace - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
}

function slowDown(why) {
  const before = pace;
  pace = Math.min(pace * 2, 10000);
  if (pace !== before) console.log(`  throttled (${why}): now ${pace / 1000} s between calls`);
}

async function query(params, tries = 7) {
  const url = `${API}?${new URLSearchParams({ f: 'json', ...params })}`;
  let last;
  for (let i = 0; i < tries; i++) {
    await waitTurn();
    let retryAfter = 0;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'EBTNearby-weekly-build/1.0' }, signal: AbortSignal.timeout(60000) });
      if (res.status === 429 || res.status === 503) {
        retryAfter = Number(res.headers.get('retry-after')) * 1000 || 0;
        slowDown(`HTTP ${res.status}`);
        throw new Error(`HTTP ${res.status}`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if (j.error) {
        if ([429, 503].includes(j.error.code) || /rate|too many|limit/i.test(j.error.message || '')) slowDown(`API ${j.error.code}`);
        throw new Error(`API error ${JSON.stringify(j.error)}`);
      }
      return j;
    } catch (e) {
      last = e;
      if (i === tries - 1) break;
      const backoff = Math.min(2000 * 2 ** i, 60000) + Math.random() * 1000;
      await sleep(Math.max(backoff, retryAfter));
    }
  }
  throw new Error(`Query failed after ${tries} tries: ${last?.message}`);
}

/** When the feed's data last changed (ms since 1970), from the layer info: one call. */
export async function feedLastEdit() {
  await waitTurn();
  const res = await fetch(`${API.replace(/\/query$/, '')}?f=json`, { headers: { 'User-Agent': 'EBTNearby-weekly-build/1.0' }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`layer info HTTP ${res.status}`);
  const j = await res.json();
  return j.editingInfo?.dataLastEditDate || j.editingInfo?.lastEditDate || null;
}

/** All rows for one state (attributes only). Throws when the pull is short of the server's own count. */
export async function fetchState(code, log = () => {}) {
  if (!/^[A-Z]{2}$/.test(code)) throw new Error(`Bad state code ${code}`);
  const where = `State='${code}'`;
  const { count } = await query({ where, returnCountOnly: 'true' });
  const byId = new Map();
  for (let offset = 0; ; ) {
    const j = await query({
      where, outFields: '*', returnGeometry: 'false', orderByFields: 'ObjectId',
      resultOffset: String(offset), resultRecordCount: String(PAGE_SIZE),
    });
    const rows = (j.features || []).map((f) => f.attributes);
    for (const r of rows) byId.set(r.Record_ID, r);
    offset += rows.length;
    log(`  ${code}: ${offset}/${count}`);
    if (!rows.length || (!j.exceededTransferLimit && rows.length < PAGE_SIZE)) break;
  }
  const rows = [...byId.values()];
  if (rows.length < count * 0.995) throw new Error(`${code}: pulled ${rows.length} of ${count} stores`);
  return rows;
}
