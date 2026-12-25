// Stores that take EBT online: USDA's "SNAP Online Retailers" list, one plain page per state
// (https://www.fna.usda.gov/snap/snap-online-retailers/<State>), plus a separate New York City page.
// Owner decision 2026-12-24 (Deposit Days Guide v9, section 18): read those 52 pages once a month, politely.
// CLAUDE.md "Shop online".
//  - Polite: robots.txt is read first and every page path checked against it; an honest User-Agent naming the site;
//    one page every ONLINE_GAP_MS; only these pages; no login, proxy or fake headers.
//  - Kept in .cache/state/online.json (part of the state release, like census.json). A page that fails (HTTP error,
//    or the list's markup is gone) keeps last month's list for that state and is reported; the build never fails.
//  - Each run that read something writes .cache/online-report.json; the workflow turns it into a GitHub Issue
//    ("Online stores update <date>" when lists changed, "Online stores check problem <date>" on errors).
import fs from 'node:fs';
import path from 'node:path';
import { STATES } from './config.mjs';

export const ONLINE_ORIGIN = 'https://www.fna.usda.gov';
export const ONLINE_PATH = '/snap/snap-online-retailers/';
export const ONLINE_HUB_SOURCE = `${ONLINE_ORIGIN}/snap/online`;
// USDA's edge (Akamai) refuses a User-Agent that carries a web address (403, 2026-12-24), so it names the site only.
export const ONLINE_UA = 'EBTNearby.com monthly check';
export const ONLINE_EVERY_DAYS = 28;
export const ONLINE_GAP_MS = 6000;
export const NYC = 'NYC';
// USDA says online SNAP works in all 50 states and DC; Guam and the Virgin Islands have no page yet.
export const ONLINE_PAGES = [
  ...STATES.filter((s) => !['GU', 'VI'].includes(s.code)).map((s) => ({ key: s.code, name: s.name })),
  { key: NYC, name: 'New York City' },
];
export const sourceUrl = (name) => `${ONLINE_ORIGIN}${ONLINE_PATH}${encodeURIComponent(name)}`;

const decode = (s) => s.replace(/&#0*39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
const text = (h) => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** A retailer link as USDA gives it, minus tracking (srsltid, utm_*, fbclid, gclid). '' if not http(s). */
export function cleanUrl(u) {
  try {
    const url = new URL(decode(u));
    if (!/^https?:$/.test(url.protocol)) return '';
    for (const k of [...url.searchParams.keys()]) if (/^(srsltid|utm_\w+|fbclid|gclid|msclkid)$/i.test(k)) url.searchParams.delete(k);
    return url.toString();
  } catch { return ''; }
}

/**
 * The retailers on one USDA state page: [{ n: name, u: url or '' }], sorted, one per name. null when the list's
 * markup is not there (layout change: keep last month's list). [] when the list is there and empty.
 */
export function parseRetailers(html) {
  const at = html.indexOf('views-field-field-snap-online-retailers');
  if (at < 0) return null;
  const rest = html.slice(at);
  const ul = /<ul\b[^>]*>([\s\S]*?)<\/ul>/.exec(rest);
  const end = rest.search(/<\/div>\s*<\/div>/);
  if (!ul || (end >= 0 && ul.index > end)) return /Accepting SNAP Payments Online/.test(rest.slice(0, 800)) ? [] : null;
  const out = new Map();
  for (const li of ul[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)) {
    const a = /<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(li[1]);
    // House rule: no em or en dashes on the site; USDA writes "House of Meats – Starr Ave".
    const n = text(a ? a[2] : li[1]).replace(/\s*[\u2013\u2014]\s*/g, ', ');
    if (!n || n.length > 120) continue;
    if (!out.has(n.toLowerCase())) out.set(n.toLowerCase(), { n, u: a ? cleanUrl(a[1]) : '' });
  }
  return [...out.values()].sort((x, y) => x.n.localeCompare(y.n, 'en', { sensitivity: 'base' }));
}

/** Disallow rules for User-agent: * (and for agents naming EBTNearby), as path prefixes with * wildcards. */
export function robotsRules(txt) {
  const rules = [];
  let mine = false, lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const [, k, v] = m;
    if (k.toLowerCase() === 'user-agent') {
      const hit = v === '*' || /ebtnearby/i.test(v);
      mine = lastWasAgent ? mine || hit : hit;
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (mine && k.toLowerCase() === 'disallow' && v) rules.push(v);
  }
  return rules;
}
export const robotsAllow = (rules, p) => !rules.some((r) => new RegExp(`^${r.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`).test(p));

/** Per state: what was added and removed between two lists (by name, case ignored). */
export function diffOnline(prev, next) {
  const changed = [];
  let same = 0;
  for (const { key, name } of ONLINE_PAGES) {
    const a = prev?.states?.[key]?.stores, b = next.states?.[key]?.stores;
    if (!b || !a) continue;
    const had = new Set(a.map((s) => s.n.toLowerCase())), has = new Set(b.map((s) => s.n.toLowerCase()));
    const added = b.filter((s) => !had.has(s.n.toLowerCase())).map((s) => s.n);
    const removed = a.filter((s) => !has.has(s.n.toLowerCase())).map((s) => s.n);
    if (added.length || removed.length) changed.push({ key, name, added, removed });
    else same++;
  }
  return { changed, same };
}

const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);

/** True when the monthly check is due (never ran, or ONLINE_EVERY_DAYS since the last attempt). No network. */
export function onlineDue(stateDir, today) {
  const have = read(path.join(stateDir, 'online.json'));
  return !have?.ran || daysBetween(have.ran, today) >= ONLINE_EVERY_DAYS;
}

/**
 * The saved lists, refreshed first when due (or `force`) and not `offline`:
 * { ran, checked, states: { <key>: { stores: [{ n, u }], checked } } } or null when nothing was ever read.
 */
export async function loadOnline(stateDir, cacheDir, today, { offline = false, force = false, log = () => {}, fetchImpl = fetch, gap = ONLINE_GAP_MS } = {}) {
  const f = path.join(stateDir, 'online.json');
  const have = read(f);
  if (offline || (!force && !onlineDue(stateDir, today))) return have;
  const get = async (url, ms = 30000) => {
    const res = await fetchImpl(url, { headers: { 'User-Agent': ONLINE_UA, Accept: 'text/html,text/plain' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    return res.text();
  };
  const next = { ran: today, checked: have?.checked || null, states: { ...(have?.states || {}) } };
  const errors = [];
  let rules = null;
  try { rules = robotsRules(await get(`${ONLINE_ORIGIN}/robots.txt`)); } catch (e) { errors.push({ key: 'robots', name: 'robots.txt', error: e.message }); }
  let ok = 0;
  if (rules) {
    for (const [i, { key, name }] of ONLINE_PAGES.entries()) {
      const url = sourceUrl(name);
      if (!robotsAllow(rules, new URL(url).pathname)) { errors.push({ key, name, error: 'robots.txt disallows this page' }); continue; }
      if (i) await new Promise((r) => setTimeout(r, gap));
      try {
        const stores = parseRetailers(await get(url));
        if (!stores) throw new Error('the retailer list is not on the page (layout changed?)');
        next.states[key] = { stores, checked: today };
        ok++;
      } catch (e) { errors.push({ key, name, error: e.message }); }
    }
    // One more try, slower, for pages that timed out or dropped the connection (Ohio timed out once on 2026-12-24).
    // An HTTP error or a changed layout is not retried: asking again would not change the answer.
    for (const e of errors.filter((x) => x.key !== 'robots' && !/^HTTP |layout/.test(x.error))) {
      await new Promise((r) => setTimeout(r, gap));
      try {
        const stores = parseRetailers(await get(sourceUrl(e.name), 60000));
        if (!stores) continue;
        next.states[e.key] = { stores, checked: today };
        ok++;
        errors.splice(errors.indexOf(e), 1);
      } catch { /* keep the first error */ }
    }
  }
  if (ok) next.checked = today;
  const first = !have?.checked;
  const diff = first ? { changed: [], same: 0 } : diffOnline(have, next);
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(f, JSON.stringify(next));
  const total = Object.values(next.states).reduce((n, s) => n + s.stores.length, 0);
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(path.join(cacheDir, 'online-report.json'), JSON.stringify({ date: today, first, read: ok, pages: ONLINE_PAGES.length, total, ...diff, errors }));
  log(`online stores: read ${ok} of ${ONLINE_PAGES.length} USDA pages, ${total} listings; ${first ? 'first check' : `${diff.changed.length} changed, ${diff.same} unchanged`}${errors.length ? `; ${errors.length} problems (last lists kept): ${errors.slice(0, 3).map((e) => `${e.name}: ${e.error}`).join('; ')}` : ''}`);
  return next.checked ? next : null;
}

/** Markdown body for the GitHub Issue the workflow opens (scripts/online-issue.mjs). */
export function reportMarkdown(r) {
  const lines = [];
  if (r.first) lines.push(`First check: ${r.read} of ${r.pages} USDA pages read, ${r.total} listings.`);
  for (const c of r.changed) {
    const parts = [];
    if (c.added.length) parts.push(`added ${c.added.join(', ')}`);
    if (c.removed.length) parts.push(`removed ${c.removed.join(', ')}`);
    lines.push(`- **${c.name}**: ${parts.join('; ')}`);
  }
  if (!r.first) lines.push('', `${r.changed.length} changed, ${r.same} unchanged.`);
  if (r.errors.length) {
    lines.push('', `**Problems** (last month's list kept for these; the site still built):`);
    for (const e of r.errors) lines.push(`- ${e.name}: ${e.error}`);
  }
  lines.push('', `Source: ${ONLINE_HUB_SOURCE}`);
  return lines.join('\n');
}
