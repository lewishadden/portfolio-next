/**
 * Builds the web versions of the gas giant's cloud map (a cylindrical 21:9
 * painting) that the skills station's planet wears (GasGiant.tsx):
 *
 *   hd/  desktop: 4096px wide
 *   sd/  phones and touch devices: 2048px wide
 *
 * The painting's left and right edges don't quite meet, so the strip past
 * the right edge is dissolved into the start of the left one: bands line up
 * by latitude, so a short dissolve hides the join. AVIF, full chroma.
 *
 * Usage:  node scripts/optimize-giant.mjs <giant.png> [out-dir]
 *   out-dir defaults to public/static/giant
 */
import { mkdirSync, statSync } from 'fs';
import path from 'path';

import sharp from 'sharp';

const root = new URL('..', import.meta.url).pathname;
const [source, outDir = path.join(root, 'public/static/giant')] = process.argv.slice(2);

if (!source) {
  console.error('Usage: node scripts/optimize-giant.mjs <giant.png> [out-dir]');
  process.exit(1);
}

const levels = {
  hd: { width: 4096, quality: 44 },
  sd: { width: 2048, quality: 42 },
};

/** Share of the width dissolved into the other end */
const overlap = 0.05;

const { data, info } = await sharp(source)
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
const strip = Math.round(width * overlap);
const wrapped = width - strip;
const looped = Buffer.alloc(wrapped * height * channels);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < wrapped; x++) {
    const at = (y * width + x) * channels;
    const past = (y * width + x + wrapped) * channels;
    // 0 at the join (all of the far strip), 1 once past the dissolve
    const t = Math.min(1, x / strip);
    const mix = t * t * (3 - 2 * t);
    for (let c = 0; c < channels; c++) {
      const own = data[at + c];
      looped[(y * wrapped + x) * channels + c] =
        x < strip ? Math.round(data[past + c] * (1 - mix) + own * mix) : own;
    }
  }
}

await Promise.all(
  Object.entries(levels).map(async ([level, { width: target, quality }]) => {
    mkdirSync(path.join(outDir, level), { recursive: true });
    const output = path.join(outDir, level, 'clouds.avif');
    // Two to one: the shader reads it as longitude by latitude
    await sharp(looped, { raw: { width: wrapped, height, channels } })
      .resize({ width: target, height: target / 2, fit: 'fill' })
      .avif({ quality, effort: 5, chromaSubsampling: '4:4:4' })
      .toFile(output);
    console.log(
      `${level}/${path.basename(output)}: ${(statSync(output).size / 1024).toFixed(0)} KB`
    );
  })
);

// Mean colour of each latitude, for the stand-in shown until the map has loaded
const rows = 24;
const means = await sharp(looped, { raw: { width: wrapped, height, channels } })
  .resize({ width: 1, height: rows, fit: 'fill', kernel: 'cubic' })
  .raw()
  .toBuffer();
console.log(
  'bands (top to bottom):',
  Array.from({ length: rows }, (_, i) => means.subarray(i * 3, i * 3 + 3).toString('hex')).join(' ')
);
