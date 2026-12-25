// Makes the share-card assets in scripts/og/ (committed), from the owner's design "Share card · county
// (1200x630)", 2026-12-22: base-map.png and base-text.png (the card without its words: green with a dot grid,
// the logo, "ebtnearby.com ·", the disclaimer, and on base-map the dashed map frame with its N arrow) and
// glyphs.png + glyphs.json (Bricolage Grotesque, SIL OFL 1.1, rendered by Chrome at every size the card uses,
// with advances and kerning per size). The site build never runs this: it only reads the files
// (scripts/lib/og.mjs), so the build needs no browser and no npm package. Run it again only to change the
// card's look, font or sizes:
//   PLAYWRIGHT=<path to playwright-core> node scripts/og-assets.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG, decodePNG } from './lib/png.mjs';
import { OG_STYLES, OG_COLORS, OG_W, OG_H, OG_MAP, OG_FOOT } from './lib/og.mjs';
import { SITE } from './lib/config.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'og');
const pw = await import(process.env.PLAYWRIGHT || 'playwright-core');
const FONT = `data:font/ttf;base64,${fs.readFileSync(path.join(DIR, 'BricolageGrotesque.ttf')).toString('base64')}`;
const LATIN = 'ÀÁÂÃÄÅÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜÝàáâãäåçèéêëìíîïñòóôõöùúûüýÿ‘’“”·';
const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const SETS = { digits: '0123456789,. ', pins: '0123456789,.k ', text: ASCII + LATIN };
const C = OG_COLORS, M = OG_MAP;

const html = (map) => `<!DOCTYPE html><html><head><style>
@font-face { font-family: Bric; font-weight: 200 800; src: url(${FONT}); }
html, body { margin: 0; width: ${OG_W}px; height: ${OG_H}px; overflow: hidden; }
body { background: ${C.bg}; font-family: Bric; color: ${C.cream}; position: relative; }
.dots { position: absolute; inset: 0; }
.logo { position: absolute; left: 72px; top: 64px; display: flex; align-items: center; font-weight: 700; font-size: 31px; letter-spacing: -.6px; }
.logo span { color: ${C.gold}; }
.mark { width: 44px; height: 44px; border-radius: 12px; background: #fff; display: grid; place-items: center; margin-right: 12px; }
.mark img { display: block; width: 34px; height: 34px; }
.frame { position: absolute; left: ${M.x}px; top: ${M.y}px; width: ${M.w}px; height: ${M.h}px; box-sizing: border-box; background: ${C.box}; border: 3px dashed rgba(244, 239, 226, .85); }
.north { position: absolute; left: ${M.x + M.w - 30}px; top: ${M.y + M.h - 44}px; width: 16px; text-align: center; font-weight: 700; font-size: 12px; line-height: 1; }
.foot { position: absolute; left: 72px; top: ${OG_FOOT - 20}px; font-size: 21px; font-weight: 700; white-space: pre; }
.disc { position: absolute; right: 64px; top: ${OG_FOOT - 15}px; font-size: 16px; color: rgba(244, 239, 226, .62); }
</style></head><body>
<svg class="dots" width="${OG_W}" height="${OG_H}"><defs><pattern id="p" width="24" height="24" patternUnits="userSpaceOnUse"><rect x="11" y="11" width="2" height="2" fill="${C.dot}" shape-rendering="crispEdges"/></pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>
<div class="logo"><span class="mark"><img src="data:image/png;base64,${fs.readFileSync(path.join(DIR, '..', '..', 'assets', 'icons', 'icon-512.png')).toString('base64')}" alt=""></span>EBT<span>Nearby</span></div>
${map ? `<div class="frame"></div><div class="north"><svg viewBox="0 0 16 18" width="16" height="18"><path d="M8 1 14 16 8 12 2 16z" fill="${C.cream}"/></svg><br>N</div>` : ''}
<div class="foot">ebtnearby.com   ·</div>
<div class="disc">${SITE.disclaimer}</div>
<canvas id="c" width="600" height="400" style="display:none"></canvas>
</body></html>`;

const browser = await pw.chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: OG_W, height: OG_H }, deviceScaleFactor: 1 });
const ready = () => page.evaluate(() => Promise.all([400, 700, 800].map((w) => document.fonts.load(`${w} 40px Bric`))).then(() => document.fonts.ready));

// A base is stored as a palette image: every colour Chrome drew is a blend of two of the card's flat colours,
// so each is snapped to the nearest blend in 16 steps. That keeps the palette small, leaving room for what
// og.mjs adds, and keeps each card small.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ends = [C.bg, C.box, C.dot, C.gold, C.cream, C.dark].map(hex);
function quantize(shot) {
  const snap = new Map(), palette = [], index = new Map(), idx = Buffer.alloc(OG_W * OG_H);
  const near = (c) => {
    let best = null;
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) for (let t = 0; t <= 16; t++) {
      const m = ends[i].map((v, k) => Math.round(v + ((ends[j][k] - v) * t) / 16));
      const e = m.reduce((s, v, k) => s + (v - c[k]) ** 2, 0);
      if (!best || e < best.e) best = { e, m };
    }
    return best.m;
  };
  for (let i = 0, j = 0; i < shot.data.length; i += shot.channels, j++) {
    const key = (shot.data[i] << 16) | (shot.data[i + 1] << 8) | shot.data[i + 2];
    if (!snap.has(key)) {
      const m = near([shot.data[i], shot.data[i + 1], shot.data[i + 2]]), mk = m.join();
      if (!index.has(mk)) { index.set(mk, palette.length); palette.push(m); }
      snap.set(key, index.get(mk));
    }
    idx[j] = snap.get(key);
  }
  if (palette.length > 140) throw new Error(`base palette has ${palette.length} colours; keep it under 140 so the words fit`);
  return { width: OG_W, height: OG_H, channels: 1, data: idx, palette };
}
const sizes = [];
for (const map of [true, false]) {
  await page.setContent(html(map));
  await ready();
  const f = path.join(DIR, map ? 'base-map.png' : 'base-text.png');
  const q = quantize(decodePNG(await page.screenshot({ type: 'png' })));
  fs.writeFileSync(f, encodePNG(q));
  sizes.push(`${path.basename(f)} ${q.palette.length} colours ${fs.statSync(f).size} B`);
}
fs.rmSync(path.join(DIR, 'base.png'), { force: true });

// Glyph masks: white text on a clear canvas, so the alpha is the coverage. Advances and kerning are measured
// per size (the font's optical size axis changes the shapes and widths with the size).
const styles = OG_STYLES.map((s) => ({ ...s, chars: SETS[s.set || 'text'] }));
const measured = await page.evaluate(({ styles, ascii }) => {
  const cv = document.getElementById('c'), x = cv.getContext('2d', { willReadFrequently: true });
  const out = {};
  for (const s of styles) {
    const size = s.size, W = Math.ceil(size * 2.2), H = Math.ceil(size * 1.8), base = Math.ceil(size * 1.3), pad = Math.ceil(size * 0.4);
    cv.width = W; cv.height = H;
    x.font = `${s.weight} ${size}px Bric`; x.fontKerning = 'normal'; x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    const g = {}, adv = {}, kern = {};
    for (const ch of s.chars) adv[ch] = x.measureText(ch).width;
    const kc = [...s.chars].filter((c) => ascii.includes(c) && c !== ' ');
    for (const a of kc) for (const b of kc) {
      const k = x.measureText(a + b).width - adv[a] - adv[b];
      if (Math.abs(k) >= 0.3) kern[a + b] = Math.round(k * 10) / 10;
    }
    for (const ch of s.chars) {
      x.clearRect(0, 0, W, H);
      x.fillText(ch, pad, base);
      const d = x.getImageData(0, 0, W, H).data;
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) if (d[(yy * W + xx) * 4 + 3]) {
        if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy;
      }
      const a = [];
      if (x1 >= 0) for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) a.push(d[(yy * W + xx) * 4 + 3]);
      g[ch] = x1 < 0 ? { w: 0, h: 0, ox: 0, oy: 0, a } : { w: x1 - x0 + 1, h: y1 - y0 + 1, ox: x0 - pad, oy: y0 - base, a };
    }
    out[s.id] = { g, adv, kern };
  }
  return out;
}, { styles, ascii: ASCII });
await browser.close();

// Pack every glyph into one grayscale atlas (shelves, tallest first).
const all = [];
for (const s of styles) for (const [ch, g] of Object.entries(measured[s.id].g)) all.push({ s: s.id, ch, ...g });
all.sort((a, b) => b.h - a.h);
const AW = 2048;
let cx = 0, cy = 0, shelf = 0;
for (const g of all) {
  if (!g.w) { g.x = 0; g.y = 0; continue; }
  if (cx + g.w > AW) { cx = 0; cy += shelf + 1; shelf = 0; }
  g.x = cx; g.y = cy; cx += g.w + 1; shelf = Math.max(shelf, g.h);
}
const AH = cy + shelf;
const atlas = Buffer.alloc(AW * AH);
for (const g of all) for (let yy = 0; yy < g.h; yy++) for (let xx = 0; xx < g.w; xx++) atlas[(g.y + yy) * AW + g.x + xx] = g.a[yy * g.w + xx];
fs.writeFileSync(path.join(DIR, 'glyphs.png'), encodePNG({ width: AW, height: AH, channels: 1, data: atlas }));
const r1 = (v) => Math.round(v * 10) / 10;
const json = { font: 'Bricolage Grotesque (SIL OFL 1.1, OFL.txt)', styles: {} };
for (const s of styles) json.styles[s.id] = { size: s.size, weight: s.weight, g: {}, kern: measured[s.id].kern };
for (const g of all) json.styles[g.s].g[g.ch] = [g.x, g.y, g.w, g.h, g.ox, g.oy, r1(measured[g.s].adv[g.ch])];
fs.writeFileSync(path.join(DIR, 'glyphs.json'), JSON.stringify(json));
console.log(`${sizes.join('; ')}; glyphs.png ${AW}x${AH} ${fs.statSync(path.join(DIR, 'glyphs.png')).size} B, ${all.length} glyphs; glyphs.json ${fs.statSync(path.join(DIR, 'glyphs.json')).size} B`);
