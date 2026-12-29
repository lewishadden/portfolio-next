/**
 * Crops the stations' sky plates to the size of a share card, as the JPEGs in
 * app/_og/skies that the Open Graph images are drawn on (satori can't read WebP).
 * They are read at build time and never served to visitors.
 *
 * Run after repainting a plate, with the folder that holds sky-<station>.png or .webp:
 *   node scripts/generate-og-skies.mjs <plates-dir>
 */
import { mkdir, readdir, stat } from 'fs/promises';
import path from 'path';
import sharp from 'sharp';

const [plates] = process.argv.slice(2);
if (!plates) throw new Error('Usage: node scripts/generate-og-skies.mjs <plates-dir>');

const out = path.join(import.meta.dirname, '..', 'app/_og/skies');
const card = { width: 1200, height: 630 };

/**
 * Each crop, as shares of the plate: how tall it is, and where its left and top edges sit in
 * the room that leaves (0 to 1). They keep the dark third under the type and the nebula right
 */
const crops = {
  home: { zoom: 1, x: 0.55, y: 0 },
  about: { zoom: 1, x: 0.25, y: 0 },
  experience: { zoom: 1, x: 0.05, y: 0 },
  projects: { zoom: 1, x: 0.5, y: 0 },
  skills: { zoom: 1, x: 0.4, y: 0 },
  contact: { zoom: 1, x: 0.8, y: 0 },
};

const files = await readdir(plates);
await mkdir(out, { recursive: true });
for (const [station, { zoom, x, y }] of Object.entries(crops)) {
  const file = files.find((name) => new RegExp(`^sky-${station}\\.(png|webp)$`).test(name));
  if (!file) throw new Error(`No sky-${station}.png or .webp in ${plates}`);
  const plate = sharp(path.join(plates, file));
  const { width, height } = await plate.metadata();
  const tall = Math.round(height * zoom);
  const wide = Math.round((tall * card.width) / card.height);
  const target = path.join(out, `${station}.jpg`);
  await plate
    .extract({
      left: Math.round((width - wide) * x),
      top: Math.round((height - tall) * y),
      width: wide,
      height: tall,
    })
    .resize(card)
    .jpeg({ quality: 84, mozjpeg: true })
    .toFile(target);
  console.log(`${station}.jpg ${Math.round((await stat(target)).size / 1024)}KB`);
}
