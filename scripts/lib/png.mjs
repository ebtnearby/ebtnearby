// Minimal PNG encoder and decoder (Node's zlib only, no npm package). Enough for the share cards: 8-bit
// grayscale (1 channel), RGB (3), RGBA (4) and palette (1 channel of indexes plus `palette`), not interlaced.
// Used by og.mjs and scripts/og-assets.mjs.
import zlib from 'node:zlib';

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf, c = 0xffffffff) {
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return c;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE((crc32(td) ^ 0xffffffff) >>> 0);
  return Buffer.concat([len, td, crc]);
}
const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const COLOR = { 1: 0, 3: 2, 4: 6 };

/**
 * Filter every row (the smaller of Sub and Up by the usual sum-of-bytes rule; palette images: None, as the PNG
 * spec advises) and deflate. `data` is w*h*channels bytes; with `palette` ([[r, g, b], ...], at most 256) it is
 * one index per pixel.
 */
export function encodePNG({ width: w, height: h, channels: ch, data, palette }, level = 9) {
  const stride = w * ch;
  const raw = Buffer.alloc((stride + 1) * h);
  if (palette) for (let y = 0; y < h; y++) data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  else for (let y = 0; y < h; y++) {
    const o = y * (stride + 1), r = y * stride, p = r - stride;
    let sub = 0, up = 0;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? data[r + x - ch] : 0, b = y ? data[p + x] : 0;
      const s = (data[r + x] - a) & 255, u = (data[r + x] - b) & 255;
      sub += s < 128 ? s : 256 - s; up += u < 128 ? u : 256 - u;
    }
    const useUp = y && up <= sub;
    raw[o] = useUp ? 2 : 1;
    for (let x = 0; x < stride; x++) {
      const pred = useUp ? data[p + x] : (x >= ch ? data[r + x - ch] : 0);
      raw[o + 1 + x] = (data[r + x] - pred) & 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = palette ? 3 : COLOR[ch]; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const plte = palette ? [chunk('PLTE', Buffer.from(palette.flat()))] : [];
  return Buffer.concat([SIG, chunk('IHDR', ihdr), ...plte, chunk('IDAT', zlib.deflateSync(raw, { level, memLevel: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Decode an 8-bit, non-interlaced grayscale, RGB, RGBA or palette PNG to { width, height, channels, data, palette? }. */
export function decodePNG(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG');
  let off = 8, w = 0, h = 0, ch = 0, palette;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('latin1', off + 4, off + 8), d = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      w = d.readUInt32BE(0); h = d.readUInt32BE(4);
      ch = { 0: 1, 2: 3, 3: 1, 6: 4 }[d[9]];
      if (d[8] !== 8 || !ch || d[12]) throw new Error('PNG: only 8-bit gray, RGB, RGBA or palette, not interlaced');
    } else if (type === 'PLTE') palette = Array.from({ length: len / 3 }, (_, i) => [d[i * 3], d[i * 3 + 1], d[i * 3 + 2]]);
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch, out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], i = y * (stride + 1) + 1, r = y * stride, p = r - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[r + x - ch] : 0, b = y ? out[p + x] : 0, c = y && x >= ch ? out[p + x - ch] : 0;
      let v = raw[i + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[r + x] = v & 255;
    }
  }
  return { width: w, height: h, channels: ch, data: out, ...(palette ? { palette } : {}) };
}

/** Width and height from a PNG's header (for the tests). */
export function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
