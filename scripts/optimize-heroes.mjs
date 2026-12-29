/**
 * Builds the web versions of the hero models (raw image-to-3D exports, about
 * half a million triangles with 4096px textures) in two levels:
 *
 *   hd/  desktop
 *   sd/  phones and touch devices
 *
 * Same treatment as the station hulls (optimize-stations.mjs): simplified
 * within an error bound, meshopt geometry, KTX2 textures (ETC1S for colour
 * and occlusion/roughness/metalness, UASTC for normals). Skins and morphs
 * survive it, so the rigged astronaut goes through here too.
 *
 * Usage:  node scripts/optimize-heroes.mjs <raw-dir> [out-dir] [name …]
 *   raw-dir holds one GLB per hero (astronaut.glb, helmet.glb, …)
 *   out-dir defaults to public/static/models/heroes
 *   names limit the run to those models
 */
import { existsSync, mkdirSync, readdirSync, statSync } from 'fs';
import path from 'path';

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import {
  dedup,
  meshopt,
  prune,
  reorder,
  simplify,
  textureCompress,
  weld,
} from '@gltf-transform/functions';
import { ktx2 } from 'ktx2-encoder/gltf-transform';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const root = new URL('..', import.meta.url).pathname;
const [rawDir, outDir = path.join(root, 'public/static/models/heroes'), ...only] =
  process.argv.slice(2);

if (!rawDir) {
  console.error('Usage: node scripts/optimize-heroes.mjs <raw-dir> [out-dir] [name …]');
  process.exit(1);
}

/**
 * Triangles and texture size per level. Normal maps are half the colour's
 * size: they weigh most, and at the size heroes are seen the rest is lost
 */
const defaults = {
  hd: { triangles: 90_000, size: 2048, error: 0.0008 },
  sd: { triangles: 24_000, size: 1024, error: 0.004 },
};
const overrides = {
  astronaut: { hd: { triangles: 110_000 }, sd: { triangles: 36_000 } },
  gate: { hd: { triangles: 110_000 }, sd: { triangles: 30_000 } },
  asteroid: {
    hd: { triangles: 6_000, size: 1024, error: 0.02 },
    // Hundreds of them, a few pixels each: any shape will do. The scan's texture is in so
    // many islands that nothing collapses unless their seams may close
    sd: { triangles: 1_200, size: 512, error: 1, permissive: true },
  },
};

const etc1s = { isUASTC: false, qualityLevel: 230, compressionLevel: 2, generateMipmap: true };
const linear = { isInputSRGB: false, isSetKTX2SRGBTransferFunc: false, isPerceptual: false };

const imageDecoder = async (buffer) => {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

/** The simplifier, allowed to collapse across texture seams */
const permissiveSimplifier = Object.assign(Object.create(MeshoptSimplifier), {
  simplify: (indices, positions, stride, count, error, flags = []) =>
    MeshoptSimplifier.simplify(indices, positions, stride, count, error, [...flags, 'Permissive']),
});
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const kb = (file) => `${(statSync(file).size / 1024).toFixed(0)} KB`;

const countTriangles = (document) =>
  document
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
    .reduce((sum, p) => sum + (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3, 0);

const names = readdirSync(rawDir)
  .filter((file) => file.endsWith('.glb'))
  .map((file) => file.replace(/\.glb$/, ''))
  .filter((name) => !only.length || only.includes(name));

for (const name of names) {
  for (const level of Object.keys(defaults)) {
    const { triangles, size, error, permissive } = {
      ...defaults[level],
      ...overrides[name]?.[level],
    };
    const input = path.join(rawDir, `${name}.glb`);
    const output = path.join(outDir, level, `${name}.glb`);
    if (!existsSync(path.dirname(output))) mkdirSync(path.dirname(output), { recursive: true });

    const document = await io.read(input);
    const before = countTriangles(document);
    await document.transform(
      dedup(),
      weld(),
      simplify({
        simplifier: permissive ? permissiveSimplifier : MeshoptSimplifier,
        ratio: Math.min(1, triangles / before),
        error,
      }),
      // Resize losslessly first: the Basis encoder wants clean source pixels
      textureCompress({ encoder: sharp, targetFormat: 'png', resize: [size, size] }),
      textureCompress({
        encoder: sharp,
        targetFormat: 'png',
        slots: /^normalTexture$/,
        resize: [size / 2, size / 2],
      }),
      ktx2({ ...etc1s, slots: /^(baseColorTexture|emissiveTexture)$/, imageDecoder }),
      ktx2({
        ...etc1s,
        ...linear,
        slots: /^(metallicRoughnessTexture|occlusionTexture)$/,
        imageDecoder,
      }),
      ktx2({
        ...linear,
        isUASTC: true,
        isNormalMap: true,
        needSupercompression: true,
        enableRDO: true,
        rdoQualityLevel: 1.25,
        generateMipmap: true,
        slots: /^normalTexture$/,
        imageDecoder,
      }),
      prune(),
      reorder({ encoder: MeshoptEncoder }),
      meshopt({ encoder: MeshoptEncoder, level: 'high' })
    );
    document.createExtension(EXTMeshoptCompression).setRequired(true);
    await io.write(output, document);
    console.log(
      `${level}/${name}: ${Math.round(before / 1000)}k → ${Math.round(countTriangles(document) / 1000)}k triangles, ${kb(input)} → ${kb(output)}`
    );
  }
}
