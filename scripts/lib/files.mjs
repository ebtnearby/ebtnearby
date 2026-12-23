// The data site (see CLAUDE.md "Data site"): store JSON (/data/), the 404 indexes (/nf/) and the share cards (/og/)
// are not part of the ebtnearby.com Pages artifact. The build writes them to dist-files/ and the update workflow
// publishes them to https://data.ebtnearby.com/ (repo ebtnearby/ebtnearby-files) BEFORE the pages go live.
//
//   dist-files/<ver>/data/...   store JSON, places, counties, ZIP shards (versioned: <ver> = hash of data + nf)
//   dist-files/<ver>/nf/...     404 indexes
//   dist-files/og/...           share cards (not versioned: each og:image URL carries ?v=<card hash>)
//   dist-files/files.json       { tag, ver, base, og } for the workflow and the tests
//
// Pages keep their site paths ("/data/ga/fulton-county.json") everywhere: in HTML, in the JSON indexes, in saved
// stores. Only the fetch maps them, through <html data-files="<DATA_BASE><ver>/">, so a page always reads the data
// set it was built with, and the data site keeps the 3 newest sets for pages still cached somewhere.
//
// DATA_BASE is the one setting: env DATA_BASE (scratch builds: http://localhost:8766/, never committed), else the
// committed production value. DATA_BASE=/ is the old layout (everything on ebtnearby.com, nothing in dist-files):
// the rollback, see CLAUDE.md.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DIST, ROOT, SITE } from './config.mjs';

export const DATA_HOST = 'https://data.ebtnearby.com/';
export const DATA_REPO = 'ebtnearby/ebtnearby-files';
export const DATA_FALLBACK = 'https://ebtnearby.github.io/ebtnearby-files/'; // only once the custom domain is removed there
export const KEEP_SETS = 3;               // data sets the data site keeps (the newest and the 2 before it)
export const FILES_DIR = path.join(ROOT, 'dist-files');
const norm = (b) => (b === '/' ? '/' : `${b.replace(/\/+$/, '')}/`);
export const DATA_BASE = norm(process.env.DATA_BASE || DATA_HOST);
export const SPLIT = DATA_BASE !== '/';

/** Where share cards are served from (og:image is absolute). */
export const OG_BASE = SPLIT ? DATA_BASE : `${SITE.origin}/`;

/** Site paths that live on the data site. */
export const onDataSite = (rel) => /^\/?(data|nf|og)\//.test(rel);

/** Hash of every file under the given folders (sorted paths + bytes). */
export function treeHash(dirs, len = 10) {
  const h = crypto.createHash('sha1');
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name), r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(p, r); else { h.update(r); h.update('\0'); h.update(fs.readFileSync(p)); }
    }
  };
  for (const d of dirs) if (fs.existsSync(d)) walk(d, path.basename(d));
  return h.digest('hex').slice(0, len);
}

/** What the last build wrote: { split, tag, ver, base, og } (split false = everything is in dist/). */
export function filesInfo() {
  const f = path.join(FILES_DIR, 'files.json');
  if (!fs.existsSync(f) || !fs.existsSync(path.join(DIST, 'index.html'))) return { split: false, base: '/', ver: '' };
  // A dist built after the files dir (same-origin build) wins: same-origin builds delete dist-files, but be safe.
  return { split: true, ...JSON.parse(fs.readFileSync(f, 'utf8')) };
}

/** The local file behind a site path ("/data/ga/x.json", "nf/ga.json", "/og/home.png"), wherever the build put it. */
export function builtFile(rel, info = filesInfo()) {
  const r = rel.replace(/^\//, '');
  if (!info.split || !onDataSite(r)) return path.join(DIST, r);
  return r.startsWith('og/') ? path.join(FILES_DIR, r) : path.join(FILES_DIR, info.ver, r);
}
