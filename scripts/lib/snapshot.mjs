// The last run's state (snapshot, changes, page hashes, fingerprints) lives in .cache/state/, and the raw rows of
// every state in .cache/raw/. The workflow unpacks both from state.tar.gz on the newest GitHub Release "state-*".
// Neither is ever committed. Layout:
//   snapshot/<ST>.ndjson   one cleaned store per line, sorted by id
//   changes/<YYYY-MM-DD>.json   { date, added: [store], removed: [store] }
//   pages.json   { "/path/": { h: hash, lastmod: "YYYY-MM-DD" } }
//   meta.json    { pulledAt, builtAt, fullAt, sourceEdit, counts: { ST: n }, fingerprints: { ST: {...} }, pulled: [ST] }
import fs from 'node:fs';
import path from 'node:path';
import { DROP_LIMIT, RECENT_DAYS } from './config.mjs';

export const STATE_DROP_MIN = 20;   // the per-state guard needs at least this many fewer stores as well as 5%

const readJSON = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d);
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };

export function loadSnapshot(dir, code) {
  const f = path.join(dir, 'snapshot', `${code}.ndjson`);
  if (!fs.existsSync(f)) return null;
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

export function saveSnapshot(dir, code, stores) {
  const f = path.join(dir, 'snapshot', `${code}.ndjson`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, stores.map((s) => JSON.stringify(s)).join('\n') + '\n');
}

export const loadMeta = (dir) => readJSON(path.join(dir, 'meta.json'), { counts: {} });
export const saveMeta = (dir, m) => writeJSON(path.join(dir, 'meta.json'), m);
export const loadPages = (dir) => readJSON(path.join(dir, 'pages.json'), {});
export const savePages = (dir, p) => writeJSON(path.join(dir, 'pages.json'), p);

/**
 * Throw when this run has more than 5% fewer stores than the last run, over the states that both runs have.
 * Returns a short report line.
 */
export function guardDrop(prevCounts, curCounts, limit = DROP_LIMIT) {
  const common = Object.keys(curCounts).filter((c) => prevCounts[c] != null);
  if (!common.length) return 'guard: no earlier run to compare (first pull)';
  const prev = common.reduce((n, c) => n + prevCounts[c], 0);
  const cur = common.reduce((n, c) => n + curCounts[c], 0);
  const drop = prev ? (prev - cur) / prev : 0;
  const line = `guard: ${cur} stores vs ${prev} last run (${(drop * -100).toFixed(2)}%)`;
  if (drop > limit) throw new Error(`ABORT ${line}: more than ${limit * 100}% fewer stores. Nothing was published.`);
  return line;
}

/**
 * Per-state guard for the states this run pulled: throw when one of them has more than `limit` fewer stores than
 * the last run AND at least `minDrop` fewer (so a 90-store territory losing 5 stores does not stop the site).
 * Returns one report line per pulled state that has an earlier count.
 */
export function guardStates(prevCounts, curCounts, codes, limit = DROP_LIMIT, minDrop = STATE_DROP_MIN) {
  const lines = [];
  for (const c of codes) {
    const prev = prevCounts[c], cur = curCounts[c];
    if (prev == null || cur == null) continue;
    const drop = prev ? (prev - cur) / prev : 0;
    const line = `guard ${c}: ${cur} stores vs ${prev} (${(drop * -100).toFixed(2)}%)`;
    if (drop > limit && prev - cur >= minDrop) {
      throw new Error(`ABORT ${line}: more than ${limit * 100}% fewer stores. Nothing was published.`);
    }
    lines.push(line);
  }
  return lines;
}

/**
 * True when the "last 30 days" lists on `to` differ from those on `from` (an entry aged out), so the pages need a
 * rebuild even though the feed did not change. No earlier build date: true.
 */
export function windowMoved(dir, from, to, days = RECENT_DAYS) {
  if (!from) return true;
  if (from === to) return false;
  const key = (r) => JSON.stringify([r.added.map((s) => `${s.id}@${s.seen}`).sort(), r.removed.map((s) => `${s.id}@${s.seen}`).sort()]);
  return key(recentChanges(dir, from, days)) !== key(recentChanges(dir, to, days));
}

/** New and removed stores between two snapshots of one state. */
export function diffStores(prev, cur) {
  const before = new Map(prev.map((s) => [s.id, s]));
  const after = new Map(cur.map((s) => [s.id, s]));
  return {
    added: cur.filter((s) => !before.has(s.id)),
    removed: prev.filter((s) => !after.has(s.id)),
  };
}

export function saveChanges(dir, date, added, removed) {
  writeJSON(path.join(dir, 'changes', `${date}.json`), { date, added, removed });
}

/** Added and removed stores over the last RECENT_DAYS days, each with the date it was seen. */
export function recentChanges(dir, today, days = RECENT_DAYS) {
  const d = path.join(dir, 'changes');
  const from = new Date(Date.parse(today) - days * 864e5).toISOString().slice(0, 10);
  const added = [], removed = [];
  if (!fs.existsSync(d)) return { added, removed, from };
  for (const f of fs.readdirSync(d).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort()) {
    const date = f.slice(0, 10);
    if (date < from) continue;
    const c = readJSON(path.join(d, f), {});
    for (const s of c.added || []) added.push({ ...s, seen: date });
    for (const s of c.removed || []) removed.push({ ...s, seen: date });
  }
  // A store that left and came back within the window shows only its latest event.
  const lastAdd = new Map(added.map((s) => [s.id, s.seen]));
  const lastRem = new Map(removed.map((s) => [s.id, s.seen]));
  return {
    from,
    added: added.filter((s) => !(lastRem.get(s.id) > s.seen)).sort((a, b) => b.seen.localeCompare(a.seen) || a.n.localeCompare(b.n)),
    removed: removed.filter((s) => !(lastAdd.get(s.id) > s.seen)).sort((a, b) => b.seen.localeCompare(a.seen) || a.n.localeCompare(b.n)),
  };
}

/** Drop change files older than `keepDays` so the release asset stays small. */
export function pruneChanges(dir, today, keepDays = 120) {
  const d = path.join(dir, 'changes');
  if (!fs.existsSync(d)) return;
  const from = new Date(Date.parse(today) - keepDays * 864e5).toISOString().slice(0, 10);
  for (const f of fs.readdirSync(d)) if (f.slice(0, 10) < from) fs.rmSync(path.join(d, f));
}
