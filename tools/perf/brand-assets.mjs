#!/usr/bin/env node
/**
 * Sinh ban web nhe cua nhan dien F.R.E.Y.A. tu PNG goc 1254-2172 px (ADR-241). Lighthouse 21/12 do
 * favicon.png 867 KB, symbol 430 KB, wordmark 290 KB tai tren moi trang (1,6 MB trong ~3 MB).
 * Giu nguyen ti le canvas: SVG <image width/height> va mask CSS dung toa do canvas goc nen viewBox
 * va phan tram vi tri khong doi. PNG goc giu lai lam ban nguon.
 *
 *   node tools/perf/brand-assets.mjs
 *
 * sharp den gian tiep qua @huggingface/transformers cua apps/api; chi can khi sinh lai.
 */
import { mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

import sharp from 'sharp';

const DIR = 'apps/web/public/images/brand/freya';
const OUT = join(DIR, 'web');

/** [nguon, dich, chieu rong, dinh dang]: kich thuoc du cho cho hien thi lon nhat o DPR 3. */
const JOBS = [
  // Header: bieu tuong cao 30 px, cat 995/1254 canvas -> can ~113 px; 256 px du.
  ['symbol-espresso.png', 'symbol-espresso-256.webp', 256, 'webp'],
  // Hero: mask cao toi 828 px CSS tren may ban; giu 1254 px, chi doi sang WebP.
  ['symbol-espresso.png', 'symbol-espresso-1254.webp', 1254, 'webp'],
  // Quan tri: bieu tuong cao 40 px. Trang dang nhap: bieu tuong lon cao toi 440 px nen giu 1254 px.
  ['symbol-ivory.png', 'symbol-ivory-256.webp', 256, 'webp'],
  ['symbol-ivory.png', 'symbol-ivory-1254.webp', 1254, 'webp'],
  // Chu F.R.E.Y.A. cao 15 px, cat 349/724 canvas -> can ~93 px cao; 600x200 du.
  ['wordmark-espresso.png', 'wordmark-espresso-600.webp', 600, 'webp'],
  ['wordmark-ivory.png', 'wordmark-ivory-600.webp', 600, 'webp'],
  // Favicon tab 32-48 px va icon man hinh chinh iOS 180 px: PNG de moi trinh duyet doc duoc.
  ['favicon.png', 'favicon-48.png', 48, 'png'],
  ['favicon.png', 'apple-touch-icon-180.png', 180, 'png'],
];

await mkdir(OUT, { recursive: true });
for (const [src, dest, width, format] of JOBS) {
  const pipeline = sharp(join(DIR, src)).resize({ width, kernel: 'lanczos3' });
  const out = join(OUT, dest);
  await (
    format === 'webp'
      ? pipeline.webp({ quality: 90, alphaQuality: 100, effort: 6 })
      : pipeline.png({ compressionLevel: 9, palette: true, quality: 90 })
  ).toFile(out);
  const before = (await stat(join(DIR, src))).size;
  const after = (await stat(out)).size;
  console.log(`${dest}: ${(before / 1024).toFixed(0)} KB -> ${(after / 1024).toFixed(1)} KB`);
}
