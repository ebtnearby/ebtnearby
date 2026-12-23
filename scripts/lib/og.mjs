// Share cards (Open Graph / Twitter), from the owner's design "Share card · county (1200x630)", 2026-12-22: one
// 1200x630 PNG per page. Green with a dot grid, the logo, a huge gold count, "stores take EBT in <Place>" in big
// cream type, "ebtnearby.com · USDA data, <date>", the disclaimer, and on the right a small map of the place: a
// dashed frame with the biggest towns (at most 6) as gold pins with their store counts, placed by the stores'
// own coordinates, and an N arrow. Pages with no map points get the same card without the map.
// Drawn in plain Node (zlib only): the bases and the font's glyphs were rendered once by Chrome
// (scripts/og-assets.mjs) and are committed in scripts/og/; here they are only composed and written as PNG.
//   cardText(page, ctx)     -> { num?, text, sub? }    what the card says, from the page's own H1
//   mapPins(states, chains) -> Map(path -> pins)       the towns (states, ZIP codes) a page's map shows
//   ogCard(page, ctx)       -> { file, url, alt, card }
//   writeCards(pages, ctx, dist) draws every card in worker threads, most important pages first, within
//                           OG_BUDGET_MB; a page past the budget shares its state's card. Sets p.share = { url, alt }.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { decodePNG, encodePNG } from './png.mjs';
import { SITE, TYPES } from './config.mjs';
import { OG_BASE } from './files.mjs';

export const OG_W = 1200, OG_H = 630, OG_FOOT = 570;
export const OG_MAP = { x: 700, y: 192, w: 400, h: 250 };
export const OG_COLORS = { bg: '#1d6a4b', box: '#2a7356', dot: '#2f7a5b', gold: '#f2b51e', cream: '#f4efe2', dark: '#1b3a2e' };
// Every size the card can use (og-assets.mjs renders exactly these). Bigger first; the first that fits wins.
export const OG_STYLES = [
  { id: 'n1', weight: 800, size: 210, set: 'digits' }, { id: 'n2', weight: 800, size: 170, set: 'digits' },
  { id: 'n3', weight: 800, size: 140, set: 'digits' }, { id: 'n4', weight: 800, size: 112, set: 'digits' },
  { id: 'n5', weight: 800, size: 92, set: 'digits' },
  { id: 'h1', weight: 700, size: 54 }, { id: 'h2', weight: 700, size: 47 }, { id: 'h3', weight: 700, size: 40 },
  { id: 'h4', weight: 700, size: 34 },
  { id: 'p1', weight: 800, size: 20, set: 'pins' }, { id: 'l1', weight: 700, size: 19 },
  { id: 'f1', weight: 400, size: 21 }, { id: 's1', weight: 400, size: 28 },
];
// Most the cards may take on disk (GitHub Pages allows 1 GB a site; the workflow stops at 950 MB). Past the
// budget, ZIP pages lose their own card first (they share their state's), then cities. See CLAUDE.md.
export const OG_BUDGET_MB = 220;
const LEFT = 72, TOP = 150, BOTTOM = 520;
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'og');
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const INKS = [hex(OG_COLORS.gold), hex(OG_COLORS.cream), hex(OG_COLORS.dark), [0xc9, 0xd8, 0xcf]];
const GOLD = 0, CREAM = 1, DARK = 2, SOFT = 3;

let F = null;
function assets() {
  if (F) return F;
  const meta = JSON.parse(fs.readFileSync(path.join(DIR, 'glyphs.json'), 'utf8'));
  const base = (f) => decodePNG(fs.readFileSync(path.join(DIR, f)));
  F = { S: meta.styles, atlas: decodePNG(fs.readFileSync(path.join(DIR, 'glyphs.png'))), map: base('base-map.png'), text: base('base-text.png') };
  return F;
}

// ------------------------------------------------------------------ what the card says
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const plain = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/&[#a-z0-9]+;/gi, (e) => ENT[e] ?? ' ').replace(/\s+/g, ' ').trim();
const fmt = (n) => Number(n).toLocaleString('en-US');
/** Pin counts stay short: 1,052 -> 1.0k, 1,972 -> 1.9k, 30,002 -> 30k (rounded down, never more than the count). */
const short = (n) => (n < 1000 ? String(n) : n < 10000 ? `${(Math.floor(n / 100) / 10).toFixed(1)}k` : `${Math.floor(n / 1000)}k`);

/** "581 stores take EBT in Fulton County, GA" -> { num: '581', text: 'stores take EBT in Fulton County, GA' }. */
export function cardText(p, ctx = {}) {
  if (p.card) return p.card;
  if (p.path === '/') return { num: fmt(ctx.total || 0), text: 'stores take EBT nationwide' };
  const h1 = plain(p.hero?.h1 ?? (p.main || '').match(/<h1>([\s\S]*?)<\/h1>/)?.[1] ?? p.title);
  const chain = h1.match(/^Does (.+) take EBT\?$/), count = String(p.title).match(/\?\s*(\d[\d,]*) /);
  if (chain && count) return { num: count[1], text: `${chain[1]} locations take EBT` };
  const m = h1.replace(/^[^?]*\?\s*(?=\d)/, '').match(/^(\d[\d,]*)\s+(.+)$/); // "Which chains take EBT? 106 chains ..."
  if (m) return { num: m[1], text: m[2] };
  return { text: h1, sub: 'A free, independent guide to stores that take EBT' };
}

// ------------------------------------------------------------------ the map: towns from the stores' own points
/** Group stores by `key`, keep groups with a map point, biggest first: [{ label, n, lat, lon }] (at most 6). */
function pins(stores, key) {
  const g = new Map();
  for (const s of stores) {
    const k = key(s);
    if (!k) continue;
    const e = g.get(k) || g.set(k, { label: k, n: 0, lat: 0, lon: 0, pts: 0 }).get(k);
    e.n++;
    if (s.lat != null && s.lon != null) { e.lat += s.lat; e.lon += s.lon; e.pts++; }
  }
  return [...g.values()].filter((e) => e.pts).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, 6)
    .map((e) => ({ label: e.label, n: e.n, lat: Math.round((e.lat / e.pts) * 1e4) / 1e4, lon: Math.round((e.lon / e.pts) * 1e4) / 1e4 }));
}
/** Every page's map pins by path: towns for states, counties, type and incentive pages; ZIP codes for cities;
 * states for chains and home; towns for a chain in one state. ZIP pages and pages not listed here get the card without a map. */
export function mapPins(states = [], chains = []) {
  const out = new Map(), town = (s) => s.ci, st = (s) => s.st;
  out.set('/', pins(states.flatMap((x) => x.stores), st));
  for (const s of states) {
    out.set(s.url, pins(s.stores, town));
    for (const c of s.counties) if (c.hasPage) out.set(c.url, pins(c.stores, town));
    for (const c of s.cities) if (c.hasPage) out.set(c.url, pins(c.stores, (x) => x.z));
    for (const t of TYPES) if (t.slug && s.typePages?.has(t.code)) out.set(`/${s.slug}/${t.slug}/`, pins(s.stores.filter((x) => x.t === t.code), town));
    if (s.incPage) out.set(`/${s.slug}/snap-incentives/`, pins(s.stores.filter((x) => x.inc), town));
  }
  for (const c of chains) {
    out.set(c.url, pins(c.stores, st));
    for (const [code, cs] of Object.entries(c.byState || {})) if (cs.hasPage) out.set(cs.url, pins(c.stores.filter((x) => x.st === code), town));
  }
  return out;
}

// ------------------------------------------------------------------ text
function width(text, st) {
  let w = 0, prev = '';
  for (const ch0 of text) { const ch = st.g[ch0] ? ch0 : '?'; w += st.g[ch][6] + (prev ? st.kern[prev + ch] || 0 : 0); prev = ch; }
  return w;
}
function wrap(text, st, max) {
  const lines = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const t = cur ? `${cur} ${word}` : word;
    if (cur && width(t, st) > max) { lines.push(cur); cur = word; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
/** The first style of `ids` whose wrap fits in `maxLines`; else the last one, cut with "...". */
function fit(text, ids, max, maxLines) {
  const { S } = assets();
  for (const id of ids) {
    const lines = wrap(text, S[id], max);
    if (lines.length <= maxLines && lines.every((l) => width(l, S[id]) <= max)) return { st: S[id], lines };
  }
  const st = S[ids[ids.length - 1]];
  const lines = wrap(text, st, max).slice(0, maxLines);
  let last = lines[maxLines - 1];
  while (last && width(`${last}...`, st) > max) last = last.slice(0, -1).trimEnd();
  lines[maxLines - 1] = `${last}...`;
  return { st, lines, cut: true };
}
const capH = (st) => st.size * 0.7;
const lineH = (st) => Math.round(st.size * 1.06);

/** Lay out the words: [{ st, text, x, base, ink }]. With a map the words keep left of it. */
function layoutWords(c, withMap) {
  const { S } = assets(), right = withMap ? OG_MAP.x - 44 : OG_W - 72, out = [];
  if (!c.num) { // a page without a number: its H1 big, the site line under it
    const h = fit(c.text, ['h1', 'h2', 'h3'], right - LEFT, 3), sub = S.s1;
    const total = capH(h.st) + (h.lines.length - 1) * lineH(h.st) + 34 + capH(sub);
    let y = Math.round((TOP + BOTTOM - total) / 2 + capH(h.st));
    for (const t of h.lines) { out.push({ st: h.st, text: t, x: LEFT, base: y, ink: CREAM }); y += lineH(h.st); }
    out.push({ st: sub, text: c.sub || '', x: LEFT, base: y - lineH(h.st) + 34 + Math.round(capH(sub)), ink: SOFT });
    return out;
  }
  // The number beside the words (the design), when both fit; else the number above them.
  for (const nid of ['n1', 'n2', 'n3']) {
    const n = S[nid], nw = width(c.num, n), col = right - LEFT - nw - 26;
    if (col < 300) continue;
    const h = fit(c.text, ['h1', 'h2', 'h3'], col, 4);
    if (h.cut) continue;
    const textH = capH(h.st) + (h.lines.length - 1) * lineH(h.st), blockH = Math.max(capH(n), textH);
    const top = Math.round((TOP + BOTTOM - blockH) / 2);
    out.push({ st: n, text: c.num, x: LEFT - Math.round(n.size * 0.03), base: Math.round(top + capH(n)), ink: GOLD });
    h.lines.forEach((t, i) => out.push({ st: h.st, text: t, x: LEFT + Math.round(nw) + 20, base: Math.round(top + capH(h.st) + i * lineH(h.st)), ink: CREAM }));
    return out;
  }
  const n = S[['n2', 'n3', 'n4', 'n5'].find((id) => width(c.num, S[id]) <= right - LEFT) || 'n5'];
  const h = fit(c.text, ['h2', 'h3', 'h4'], right - LEFT, 3);
  const blockH = capH(n) + 34 + capH(h.st) + (h.lines.length - 1) * lineH(h.st);
  const top = Math.round((TOP + BOTTOM - blockH) / 2);
  out.push({ st: n, text: c.num, x: LEFT - Math.round(n.size * 0.03), base: Math.round(top + capH(n)), ink: GOLD });
  h.lines.forEach((t, i) => out.push({ st: h.st, text: t, x: LEFT, base: Math.round(top + capH(n) + 34 + capH(h.st) + i * lineH(h.st)), ink: CREAM }));
  return out;
}

// ------------------------------------------------------------------ map layout
/** Place pins in the frame by longitude and latitude (north up, one scale for both), then their labels. */
function layoutMap(list) {
  const M = OG_MAP, { S } = assets(), P = S.p1, L = S.l1;
  const k = Math.cos((list.reduce((s, p) => s + p.lat, 0) / list.length) * Math.PI / 180);
  const xs = list.map((p) => p.lon * k), ys = list.map((p) => -p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sc = Math.min(x1 > x0 ? (M.w - 150) / (x1 - x0) : Infinity, y1 > y0 ? (M.h - 110) / (y1 - y0) : Infinity);
  const cx = M.x + M.w / 2, cy = M.y + M.h / 2 - 8, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const placed = [], boxes = [[M.x + M.w - 44, M.y + M.h - 56, M.x + M.w, M.y + M.h]]; // the N arrow's corner
  const hit = (b) => boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  list.forEach((p, i) => {
    const num = short(p.n), r = Math.max(19, Math.ceil(width(num, P) / 2) + 9);
    const x = cx + (Number.isFinite(sc) ? (xs[i] - mx) * sc : 0), y = cy + (Number.isFinite(sc) ? (ys[i] - my) * sc : 0);
    placed.push({ x, y, r, num, name: p.label });
  });
  // Towns closer than their pins: push the pins apart a little (a sketch map, not a survey), inside the frame.
  for (let it = 0; it < 80; it++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i], b = placed[j], need = a.r + b.r + 30; // room for a label between them
      let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= need) continue;
      if (d < 0.01) { dx = Math.cos(j * 2.4); dy = Math.sin(j * 2.4); d = 1; }
      const push = (need - d) / 2 + 0.5, ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
      moved = true;
    }
    for (const q of placed) {
      q.x = Math.min(Math.max(q.x, M.x + q.r + 10), M.x + M.w - q.r - 10);
      q.y = Math.min(Math.max(q.y, M.y + q.r + 10), M.y + M.h - q.r - 10);
    }
    if (!moved) break;
  }
  // Biggest first, each pin with its label (right, left, below, above) or not at all: a pin without a name
  // would be guessed wrong.
  const out = [];
  for (const q of placed) {
    q.x = Math.round(q.x); q.y = Math.round(q.y);
    const pb = [q.x - q.r, q.y - q.r, q.x + q.r, q.y + q.r];
    if (hit(pb)) continue;
    const lw = width(q.name, L);
    const spots = [[q.x + q.r + 8, q.y + 7], [q.x - q.r - 8 - lw, q.y + 7], [q.x - lw / 2, q.y + q.r + 21], [q.x - lw / 2, q.y - q.r - 9]];
    for (const [sx, base] of spots) {
      const lx = Math.round(sx), b = [lx - 3, base - 16, lx + lw + 3, base + 6];
      if (b[0] < M.x + 8 || b[2] > M.x + M.w - 8 || b[1] < M.y + 6 || b[3] > M.y + M.h - 6 || hit(b)) continue;
      boxes.push(pb, b);
      q.label = { x: lx, base: Math.round(base) };
      out.push(q);
      break;
    }
  }
  return out;
}

// ------------------------------------------------------------------ drawing
/**
 * Draw the card and encode it. A base is a palette image (scripts/og/); every pixel the words and pins cover
 * blends its ink over the colour under it in 16 steps, and each new blend becomes a palette entry (a 257th
 * colour would take the nearest entry). One byte a pixel keeps a card about 20 KB and quick to compress.
 */
export function drawCard(c) {
  const A = assets(), base = c.pins?.length ? A.map : A.text;
  const img = Buffer.from(base.data), palette = base.palette.slice(), blends = new Map();
  const blend = (under, ink, a16) => {
    const key = (under << 12) | (ink << 5) | a16;
    let i = blends.get(key);
    if (i !== undefined) return i;
    const u = palette[under], q = INKS[ink], m = u.map((v, j) => Math.round(v + ((q[j] - v) * a16) / 16));
    i = palette.findIndex((p) => p[0] === m[0] && p[1] === m[1] && p[2] === m[2]);
    if (i < 0 && palette.length < 256) { i = palette.length; palette.push(m); }
    if (i < 0) { let e = Infinity; palette.forEach((p, j) => { const d = (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2 + (p[2] - m[2]) ** 2; if (d < e) { e = d; i = j; } }); }
    blends.set(key, i);
    return i;
  };
  const put = (x, y, ink, a16) => {
    if (a16 > 0 && x >= 0 && x < OG_W && y >= 0 && y < OG_H) { const o = y * OG_W + x; img[o] = blend(img[o], ink, Math.min(16, a16)); }
  };
  const text = (st, s, x, y, ink) => {
    let pen = x, prev = '';
    for (const ch0 of s) {
      const ch = st.g[ch0] ? ch0 : '?';
      pen += prev ? st.kern[prev + ch] || 0 : 0;
      const [gx, gy, gw, gh, ox, oy, adv] = st.g[ch];
      const px = Math.round(pen) + ox, py = y + oy;
      for (let yy = 0; yy < gh; yy++) for (let xx = 0; xx < gw; xx++) {
        put(px + xx, py + yy, ink, ((A.atlas.data[(gy + yy) * A.atlas.width + gx + xx] * 16 + 127) / 255) | 0);
      }
      pen += adv;
      prev = ch;
    }
  };
  const disc = (cx, cy, r, ink) => { // a filled circle, edge coverage from the distance to its centre
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      put(x, y, ink, Math.round(Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x - cx, y - cy))) * 16));
    }
  };
  for (const w of layoutWords(c, !!c.pins?.length)) text(w.st, w.text, w.x, w.base, w.ink);
  text(A.S.f1, `USDA data, ${c.date || ''}`, 258, OG_FOOT, CREAM);
  if (c.pins?.length) for (const p of layoutMap(c.pins)) {
    disc(p.x, p.y, p.r, DARK);
    disc(p.x, p.y, p.r - 3, GOLD);
    text(A.S.p1, p.num, Math.round(p.x - width(p.num, A.S.p1) / 2), p.y + 7, DARK);
    text(A.S.l1, p.name, p.label.x, p.label.base, CREAM);
  }
  return encodePNG({ width: OG_W, height: OG_H, channels: 1, data: img, palette }, 6); // level 6: 4 ms; 9: 37 ms for 10% less
}

/** Where a page's card goes. The ?v= stamp changes with the card, so share previews refetch a changed card. */
export function ogCard(p, ctx = {}) {
  const c = { ...cardText(p, ctx), date: ctx.date || '', pins: ctx.pins?.get(p.path) || [] };
  const rel = p.path === '/' ? 'home' : p.path.replace(/^\/|\/$/g, '').replace(/\.html$/, '');
  const v = crypto.createHash('sha1').update(JSON.stringify(c)).digest('hex').slice(0, 8);
  const words = c.num ? `${c.num} ${c.text}` : c.text;
  return { card: c, file: `og/${rel}.png`, url: `${OG_BASE}og/${rel}.png?v=${v}`, alt: `${words}. EBTNearby, USDA data${c.date ? `, ${c.date}` : ''}. ${SITE.disclaimer}` };
}

// ------------------------------------------------------------------ writing every card
// Which pages keep their own card first when the budget runs out (lower first).
function priority(p) {
  if (p.path === '/' || !p.bar) return p.path.split('/').length <= 3 ? 0 : 1; // home, states, chains, help pages
  return { incentive: 2, type: 2, changes: 2, county: 3, city: 4, zip: 5 }[p.bar.kind] ?? 3;
}

/** Draw and write every page's card (worker threads), set p.share; returns numbers for the build log. */
export async function writeCards(pages, ctx, dist, { budgetMB = OG_BUDGET_MB, threads } = {}) {
  const t0 = Date.now();
  const items = pages.map((p, i) => ({ p, i, c: ogCard(p, ctx), pri: priority(p) })).sort((a, b) => a.pri - b.pri || a.i - b.i);
  const n = threads || Math.max(1, Math.min(8, (os.availableParallelism?.() || os.cpus().length) - 1));
  const CHUNK = 200, chunks = [];
  for (let i = 0; i < items.length; i += CHUNK) chunks.push(items.slice(i, i + CHUNK));
  let bytes = 0, next = 0, maps = 0;
  const own = new Set();
  await Promise.all(Array.from({ length: Math.min(n, chunks.length) }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { ogWorker: true, dist } });
    const send = () => {
      if (next >= chunks.length || bytes > budgetMB * 1048576) { w.terminate().then(resolve); return; }
      const chunk = chunks[next++];
      w.once('message', (sizes) => { chunk.forEach((it, k) => { bytes += sizes[k]; own.add(it); maps += it.c.card.pins.length ? 1 : 0; }); send(); });
      w.postMessage(chunk.map((it) => ({ card: it.c.card, file: it.c.file })));
    };
    w.on('error', reject);
    send();
  })));
  const byPath = new Map(items.map((it) => [it.p.path, it]));
  let shared = 0;
  for (const it of items) {
    let c = it.c;
    if (!own.has(it)) { shared++; const st = byPath.get(`/${it.p.path.split('/')[1]}/`); c = (st && own.has(st) ? st : byPath.get('/')).c; }
    it.p.share = { url: c.url, alt: c.alt };
  }
  return { cards: own.size, maps, shared, mb: bytes / 1048576, seconds: (Date.now() - t0) / 1000, threads: n };
}

// Worker side: draw the cards it is sent, write them under dist, answer their sizes.
if (!isMainThread && workerData?.ogWorker) {
  parentPort.on('message', (list) => {
    parentPort.postMessage(list.map(({ card, file }) => {
      const png = drawCard(card), f = path.join(workerData.dist, file);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, png);
      return png.length;
    }));
  });
}
