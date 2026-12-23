// Tell IndexNow (Bing, Yandex, Seznam, Naver...) about the URLs this week's build added or changed.
// Run after the deploy is live: the search engines fetch <key>.txt from the site to verify the key.
//   INDEXNOW_KEY=... node scripts/indexnow.mjs [--dry-run]
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, SITE } from './lib/config.mjs';

const key = process.env.INDEXNOW_KEY;
const dry = process.argv.includes('--dry-run');
const file = path.join(CACHE, 'changed-urls.json');
if (!key) { console.log('indexnow: INDEXNOW_KEY not set, skipped'); process.exit(0); }
if (!fs.existsSync(file)) { console.log('indexnow: no changed-urls.json (run the build first)'); process.exit(0); }
const urls = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!urls.length) { console.log('indexnow: nothing changed'); process.exit(0); }

const host = new URL(SITE.origin).host;
for (let i = 0; i < urls.length; i += 10000) {
  const body = { host, key, keyLocation: `${SITE.origin}/${key}.txt`, urlList: urls.slice(i, i + 10000) };
  if (dry) { console.log(`indexnow (dry run): would send ${body.urlList.length} URLs`); continue; }
  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body),
  });
  console.log(`indexnow: sent ${body.urlList.length} URLs, HTTP ${res.status}`);
  if (res.status >= 400 && res.status !== 429) process.exitCode = 1;
}
