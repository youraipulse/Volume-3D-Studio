// Packs each public/env/*.hdr (Radiance RGBE) into a plain, lossless PNG so the page
// can ship it as a standard image.
//
// A Radiance pixel is 4 bytes: R, G, B mantissas + a shared exponent E. Putting E in the
// PNG alpha channel would get corrupted by the browser (canvas premultiplies alpha), so
// the PNG is twice as wide and fully opaque:
//     left half  = R G B mantissas
//     right half = E E E (exponent, as grey)
// The page decodes it back to floats (see envs.js → decodeRgbePng).
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'env');

/** Minimal Radiance .hdr reader → { width, height, rgbe: Uint8Array(w*h*4) }, top row first. */
function readHdr(buf) {
  let pos = 0;
  const line = () => {
    let s = '';
    while (pos < buf.length && buf[pos] !== 0x0a) s += String.fromCharCode(buf[pos++]);
    pos++;
    return s;
  };
  if (!line().startsWith('#?')) throw new Error('not a Radiance file');
  for (let l = line(); l !== ''; l = line()) {
    if (l.startsWith('FORMAT=') && l !== 'FORMAT=32-bit_rle_rgbe') throw new Error(`unsupported ${l}`);
  }
  const m = /-Y (\d+) \+X (\d+)/.exec(line());
  if (!m) throw new Error('unsupported orientation');
  const height = +m[1], width = +m[2];
  const rgbe = new Uint8Array(width * height * 4);
  const scan = new Uint8Array(width * 4);
  for (let y = 0; y < height; y++) {
    const isRle = width >= 8 && width < 32768 && buf[pos] === 2 && buf[pos + 1] === 2 && !(buf[pos + 2] & 0x80);
    if (!isRle) {
      // flat scanline
      rgbe.set(buf.subarray(pos, pos + width * 4), y * width * 4);
      pos += width * 4;
      continue;
    }
    if (((buf[pos + 2] << 8) | buf[pos + 3]) !== width) throw new Error('bad scanline width');
    pos += 4;
    // four planes (R, G, B, E), each run-length encoded
    for (let c = 0; c < 4; c++) {
      let x = 0;
      while (x < width) {
        let count = buf[pos++];
        if (count > 128) {
          count -= 128;
          const v = buf[pos++];
          for (let i = 0; i < count; i++) scan[(x++) * 4 + c] = v;
        } else {
          for (let i = 0; i < count; i++) scan[(x++) * 4 + c] = buf[pos++];
        }
      }
    }
    rgbe.set(scan, y * width * 4);
  }
  return { width, height, rgbe };
}

/** Write an 8-bit RGB PNG. */
function writePng(width, height, rgb) {
  const crcTable = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });
  const crc = (b) => {
    let c = -1;
    for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit, truecolour RGB
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0; // no filter
    rgb.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const name of await readdir(dir)) {
  if (!name.endsWith('.hdr')) continue;
  const { width, height, rgbe } = readHdr(await readFile(join(dir, name)));
  const W = width * 2;
  const rgb = Buffer.alloc(W * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      const l = (y * W + x) * 3;
      const r = (y * W + width + x) * 3;
      rgb[l] = rgbe[s]; rgb[l + 1] = rgbe[s + 1]; rgb[l + 2] = rgbe[s + 2];
      rgb[r] = rgb[r + 1] = rgb[r + 2] = rgbe[s + 3];
    }
  }
  const png = writePng(W, height, rgb);
  const out = name.replace(/\.hdr$/, '.rgbe.png');
  await writeFile(join(dir, out), png);
  console.log(`${out}  ${width}x${height}  ${(png.length / 1e6).toFixed(1)} MB`);
}
