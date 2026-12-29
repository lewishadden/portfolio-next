/**
 * Halves the resolution of a GLB's KTX2 textures by leaving out their largest
 * mip level. The file already holds every smaller size, so nothing is
 * re-encoded and nothing else changes.
 *
 * Usage:  node scripts/drop-top-mip.mjs [--slots normal,orm,color] [--over 1024] files…
 *   --slots  which textures (default normal)
 *   --over   only textures wider than this (default 1024), so a second run does nothing
 */
import { readFileSync, statSync, writeFileSync } from 'fs';

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { read, write } from 'ktx-parse';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const slots = option('slots', 'normal').split(',');
const over = Number(option('over', 1024));
if (!args.length) {
  console.error(
    'Usage: node scripts/drop-top-mip.mjs [--slots normal,orm,color] [--over 1024] files…'
  );
  process.exit(1);
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

const texturesOf = (material) => ({
  normal: material.getNormalTexture(),
  orm: material.getMetallicRoughnessTexture(),
  color: material.getBaseColorTexture(),
});

for (const file of args) {
  // Straight into the GLB's own bytes where it can be: only textures change
  const document = await io.readBinary(new Uint8Array(readFileSync(file)));
  const before = statSync(file).size;
  const chosen = new Set(
    document
      .getRoot()
      .listMaterials()
      .flatMap((material) => slots.map((slot) => texturesOf(material)[slot]))
      .filter(Boolean)
  );
  let changed = 0;
  for (const texture of chosen) {
    if (texture.getMimeType() !== 'image/ktx2') continue;
    const container = read(texture.getImage());
    if (container.pixelWidth <= over || container.levels.length < 2) continue;
    container.levels.shift();
    // ETC1S keeps a description of each level's slices beside its codebooks
    container.globalData?.imageDescs.shift();
    container.levelCount = container.levels.length;
    container.pixelWidth /= 2;
    container.pixelHeight /= 2;
    const image = write(container);
    // Reads back what a browser would: a file that is wrong throws here, not there
    const check = read(image);
    if (
      check.levels.length !== container.levels.length ||
      check.pixelWidth !== container.pixelWidth
    )
      throw new Error(`${file}: ${texture.getName()} did not survive`);
    texture.setImage(image);
    changed += 1;
  }
  if (!changed) {
    console.log(`${file}: nothing over ${over}`);
    continue;
  }
  writeFileSync(file, await io.writeBinary(document));
  const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;
  console.log(`${file}: ${changed} texture(s), ${kb(before)} → ${kb(statSync(file).size)}`);
}
