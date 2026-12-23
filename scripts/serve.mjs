// Local preview of dist/, served the way Cloudflare Pages does (clean URLs, 404.html for missing paths).
//   node scripts/serve.mjs [port]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DIST } from './lib/config.mjs';

const port = Number(process.argv[2] || process.env.PORT || 8080);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(DIST, url);
  if (!f.startsWith(DIST)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    if (!url.endsWith('/')) { res.writeHead(301, { Location: `${url}/` }).end(); return; }
    f = path.join(f, 'index.html');
  }
  const ok = fs.existsSync(f) && fs.statSync(f).isFile();
  const file = ok ? f : path.join(DIST, '404.html');
  res.writeHead(ok ? 200 : 404, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => console.log(`EBTNearby preview: http://localhost:${port}/`));
