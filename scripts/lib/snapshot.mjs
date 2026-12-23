// Last week's state (snapshot, changes, page hashes) lives in .cache/state/, unpacked from the newest
// GitHub Release "state-*" by the workflow. It is never committed. Layout:
//   snapshot/<ST>.ndjson   one cleaned store per line, sorted by id
//   changes/<YYYY-MM-DD>.json   { date, added: [store], removed: [store] }
//   pages.json   { "/path/": { h: hash, lastmod: "YYYY-MM-DD" } }
//   meta.json    { pulledAt, counts: { ST: n } }
import fs from 'node:fs';
import path from 'node:path';
import { DROP_LIMIT, RECENT_DAYS } from './config.mjs';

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
 * Throw when this pull has more than 5% fewer stores than last week, over the states that both weeks have.
 * Returns a short report line.
 */
export function guardDrop(prevCounts, curCounts, limit = DROP_LIMIT) {
  const common = Object.keys(curCounts).filter((c) => prevCounts[c] != null);
  if (!common.length) return 'guard: no earlier week to compare (first pull)';
  const prev = common.reduce((n, c) => n + prevCounts[c], 0);
  const cur = common.reduce((n, c) => n + curCounts[c], 0);
  const drop = prev ? (prev - cur) / prev : 0;
  const line = `guard: ${cur} stores vs ${prev} last week (${(drop * -100).toFixed(2)}%)`;
  if (drop > limit) throw new Error(`ABORT ${line}: more than ${limit * 100}% fewer stores. Nothing was published.`);
  return line;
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
