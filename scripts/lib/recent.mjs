// "Changed recently" on store cards (owner-approved 2026-12-22), from the changes files the build already keeps (last
// RECENT_DAYS days, snapshot.mjs recentChanges). Honest dates: the day this site's check saw the store appear in, or
// leave, USDA's list.
//  - New: cards of stores added in the window get "New: added Dec 17, 2026" (storeItem in html.mjs calls newBadge()).
//  - Stopped: on the stopped-accepting-snap pages each store says "Stopped taking SNAP on <date>" and lists the three
//    nearest stores in its state that still take SNAP (same type first, then any), computed here at build time.
//  - County JSON gets `nw` ({ id: date } for new stores) and `gone` ([id, date, type, lat, lon] for stores that left),
//    so near.js can badge cards drawn in the browser and tell My stores when and where a saved store stopped.
// Distance math and the alternatives rule come from assets/js/near.js (the browser module), so the build and the
// browser use one implementation (tested in scripts/tests/client.test.mjs).
import * as nearby from '../../assets/js/near.js';
import { countyLabel } from './model.mjs';
import { slugify, TYPE_BY_CODE } from './config.mjs';

export { nearby };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ADDED = new Map(); // id -> date
const GONE = new Map();  // id -> { date, alts: [{ s, d, json }] }
const jsonOf = (s) => `/data/${s.st.toLowerCase()}/${slugify(countyLabel(s.co, s.st))}.json`;

/** Call once per build, after the model: `recent` from recentChanges(), `states` from buildState(). */
export function setRecent(recent, states) {
  ADDED.clear(); GONE.clear();
  for (const s of recent.added) ADDED.set(s.id, s.seen);
  const byCode = new Map(states.map((st) => [st.code, st]));
  for (const s of recent.removed) {
    const st = byCode.get(s.st);
    const alts = st ? nearby.alternatives(s, st.stores).map(({ s: a, d }) => ({ s: a, d, json: jsonOf(a) })) : [];
    GONE.set(s.id, { date: s.seen, alts });
  }
}

/** Under the changes pages' lead: what the dates mean. */
export const DATE_NOTE = '<p class="note">Each date is the day this site saw the store appear in, or leave, USDA\'s SNAP retailer list (it checks for USDA updates every few hours).</p>';

/** The badge on a card ('' when the store is not new). */
export const newBadge = (s) => (ADDED.has(s.id) ? `<span class="badge-new">${esc(nearby.newBadge(ADDED.get(s.id)))}</span>` : '');

/** storeItem options for a card on the changes pages: the stop date and the alternatives for a removed store. */
export function changeOpts(kind, s) {
  if (kind !== 'removed') return {};
  const g = GONE.get(s.id) || { date: s.seen, alts: [] };
  return { seen: nearby.stopped(g.date), gone: true, more: altsHtml(g.alts) };
}

/** Same markup as site.js altsHtml: a store name opens the pop-up (data-json on the item itself). */
export function altsHtml(alts) {
  if (!alts.length) return '';
  return `<div class="alts"><p>Nearest stores that still take SNAP:</p><ol>${alts.map(({ s, d, json }) =>
    `<li data-id="${s.id}" data-t="${s.t}" data-json="${esc(json)}"><button type="button" class="sn">${esc(s.n)}</button> <span>${esc(TYPE_BY_CODE.get(s.t)?.one || '')}, ${esc(nearby.fmtMiles(d))} away</span></li>`).join('')}</ol></div>`;
}

/** Extra keys for one county JSON: `nw` and `gone` (only when not empty, so most files do not change). */
export function countyExtras(county, removed) {
  const nw = {};
  for (const s of county.stores) if (ADDED.has(s.id)) nw[s.id] = ADDED.get(s.id);
  const gone = removed.filter((s) => jsonOf(s) === county.json).map((s) => [s.id, s.seen, s.t, s.p ? null : s.lat ?? null, s.p ? null : s.lon ?? null]);
  return { ...(Object.keys(nw).length ? { nw } : {}), ...(gone.length ? { gone } : {}) };
}
