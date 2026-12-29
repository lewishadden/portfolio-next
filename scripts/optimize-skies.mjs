/**
 * Builds the web versions of the painted sky plates (21:9 stills, one per
 * station plus the light theme's dawn) that Nebula.tsx wraps round the world:
 *
 *   hd/  desktop: 4096px wide
 *   sd/  phones and touch devices: 2048px wide
 *
 * AVIF, full chroma: WebP blocks up badly in the near-black gradients that
 * make up most of a night sky. A browser without AVIF keeps the plain sky.
 *
 * Usage:  node scripts/optimize-skies.mjs <raw-dir> [out-dir]
 *   raw-dir holds one image per plate, named sky-<plate>.png
 *   out-dir defaults to public/static/skies
 */
import { mkdirSync, readdirSync, statSync } from 'fs';
import path from 'path';

import sharp from 'sharp';

const root = new URL('..', import.meta.url).pathname;
const [rawDir, outDir = path.join(root, 'public/static/skies')] = process.argv.slice(2);

if (!rawDir) {
  console.error('Usage: node scripts/optimize-skies.mjs <raw-dir> [out-dir]');
  process.exit(1);
}

const levels = {
  hd: { width: 4096, quality: 58 },
  sd: { width: 2048, quality: 52 },
};

/** Dense with stars, which cost the most to store: a little less of everything */
const dense = { contact: { hd: 40, sd: 40 } };

const plates = readdirSync(rawDir).filter((file) => /^sky-[a-z]+\.png$/.test(file));
await Promise.all(
  Object.entries(levels).flatMap(([level, { width, quality }]) => {
    mkdirSync(path.join(outDir, level), { recursive: true });
    return plates.map(async (file) => {
      const lighter = dense[file.replace(/^sky-(.*)\.png$/, '$1')]?.[level];
      const output = path.join(outDir, level, file.replace(/^sky-(.*)\.png$/, '$1.avif'));
      await sharp(path.join(rawDir, file))
        .resize({ width })
        .avif({
          quality: lighter ?? quality,
          effort: 5,
          chromaSubsampling: lighter ? '4:2:0' : '4:4:4',
        })
        .toFile(output);
      console.log(
        `${level}/${path.basename(output)}: ${(statSync(output).size / 1024).toFixed(0)} KB`
      );
    });
  })
);
