// Local preview of dist/, served the way GitHub Pages does (clean URLs, 404.html with status 404 for missing paths).
//   node scripts/serve.mjs [port]
// When the build wrote a data site (dist-files/, see lib/files.mjs) with a localhost DATA_BASE
// (DATA_BASE=http://localhost:8766/ node scripts/build.mjs ...), the same command also serves dist-files/ on that
// port, with Access-Control-Allow-Origin: * like GitHub Pages, so the pages read their data across origins as in
// production. If that port is taken (another preview already serves it), it says so and serves dist/ only.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DIST } from './lib/config.mjs';
import { FILES_DIR, filesInfo } from './lib/files.mjs';

const port = Number(process.argv[2] || process.env.PORT || 8080);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function site(root, { cors = false, notFound = null } = {}) {
  return http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(root, url);
    if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
      if (!url.endsWith('/')) { res.writeHead(301, { Location: `${url}/` }).end(); return; }
      f = path.join(f, 'index.html');
    }
    const ok = fs.existsSync(f) && fs.statSync(f).isFile();
    const head = { 'Cache-Control': 'no-store', ...(cors ? { 'Access-Control-Allow-Origin': '*' } : {}) };
    if (!ok && !notFound) { res.writeHead(404, { ...head, 'Content-Type': 'text/plain' }).end('not found'); return; }
    const file = ok ? f : notFound;
    res.writeHead(ok ? 200 : 404, { ...head, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
}

site(DIST, { notFound: path.join(DIST, '404.html') }).listen(port, () => console.log(`EBTNearby preview: http://localhost:${port}/`));

const info = filesInfo();
if (info.split) {
  const u = new URL(info.base);
  if (/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) {
    site(FILES_DIR, { cors: true }).on('error', (e) => console.log(`data site port ${u.port}: ${e.code} (already served?)`))
      .listen(Number(u.port), () => console.log(`EBTNearby data site preview: ${info.base} (dist-files/, CORS *)`));
  } else console.log(`pages read their data from ${info.base}${info.ver}/ (not local; build with DATA_BASE=http://localhost:8766/ to preview data)`);
}
