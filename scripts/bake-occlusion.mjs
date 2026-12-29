/**
 * Bakes ambient occlusion into models as vertex colours (COLOR_0): how much
 * of the sky each vertex can see. The world has no ambient-occlusion pass,
 * so without this seams, vents and undersides are lit as if they were flat.
 * hull.ts reads it as occlusion plus the grime that gathers there; plain
 * glTF materials simply multiply it in.
 *
 * Rewrites the files in place. Safe to run twice: it replaces COLOR_0.
 *
 * Usage:  node scripts/bake-occlusion.mjs [--strength 0.6] <file.glb …>
 *   strength scales the darkening: 1 for hulls (hull.ts shapes it further),
 *   about 0.6 for heroes, whose materials use it as it is
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Matrix4, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const files = process.argv.slice(2);
const flag = files.indexOf('--strength');
const strength = flag < 0 ? 1 : Number(files.splice(flag, 2)[1]);
if (!files.length) {
  console.error('Usage: node scripts/bake-occlusion.mjs <file.glb …>');
  process.exit(1);
}

const rays = 40;
/** How far a surface can shade another, as a share of the model's size */
const reach = 0.16;

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** Cosine-weighted directions about +Z (a Fibonacci spiral, so evenly spread) */
const spiral = Array.from({ length: rays }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / rays);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return new Vector3(r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r));
});

/** Every primitive in world space, as one triangle soup to cast rays against */
function gather(document) {
  const parts = [];
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const matrix = new Matrix4().fromArray(node.getWorldMatrix());
    for (const primitive of mesh.listPrimitives()) parts.push({ primitive, matrix });
  }
  const point = new Vector3();
  const positions = [];
  const index = [];
  for (const { primitive, matrix } of parts) {
    const base = positions.length / 3;
    const attribute = primitive.getAttribute('POSITION');
    const element = [];
    for (let i = 0; i < attribute.getCount(); i++) {
      point.fromArray(attribute.getElement(i, element)).applyMatrix4(matrix);
      positions.push(point.x, point.y, point.z);
    }
    const indices = primitive.getIndices();
    if (indices) for (const i of indices.getArray()) index.push(base + i);
    else for (let i = 0; i < attribute.getCount(); i++) index.push(base + i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  geometry.computeBoundingBox();
  return { parts, geometry };
}

for (const file of files) {
  const started = performance.now();
  const document = await io.read(file);
  const { parts, geometry } = gather(document);
  const bvh = new MeshBVH(geometry);
  const size = geometry.boundingBox.getSize(new Vector3());
  const far = size.length() * reach;
  const lift = size.length() * 0.0008;
  const buffer = document.getRoot().listBuffers()[0];

  const position = new Vector3();
  const normal = new Vector3();
  const tangent = new Vector3();
  const bitangent = new Vector3();
  const ray = new Ray();
  let sum = 0;
  let count = 0;

  for (const { primitive, matrix } of parts) {
    const at = primitive.getAttribute('POSITION');
    const facing = primitive.getAttribute('NORMAL');
    if (!facing) continue;
    const occlusion = new Uint8Array(at.getCount() * 4);
    const element = [];
    for (let i = 0; i < at.getCount(); i++) {
      position.fromArray(at.getElement(i, element)).applyMatrix4(matrix);
      normal.fromArray(facing.getElement(i, element)).transformDirection(matrix);
      tangent.set(Math.abs(normal.x) > 0.8 ? 0 : 1, Math.abs(normal.x) > 0.8 ? 1 : 0, 0);
      bitangent.crossVectors(normal, tangent).normalize();
      tangent.crossVectors(bitangent, normal);
      ray.origin.copy(position).addScaledVector(normal, lift);
      let shaded = 0;
      for (const d of spiral) {
        ray.direction
          .set(0, 0, 0)
          .addScaledVector(tangent, d.x)
          .addScaledVector(bitangent, d.y)
          .addScaledVector(normal, d.z);
        const hit = bvh.raycastFirst(ray, 2, 0, far);
        if (hit) shaded += 1 - hit.distance / far;
      }
      const open = 1 - (shaded / rays) * strength;
      sum += open;
      count++;
      const value = Math.round(open * 255);
      occlusion.set([value, value, value, 255], i * 4);
    }
    primitive.setAttribute(
      'COLOR_0',
      document
        .createAccessor()
        .setType('VEC4')
        .setArray(occlusion)
        .setNormalized(true)
        .setBuffer(buffer)
    );
  }
  await io.write(file, document);
  console.log(
    `${file}: ${count} vertices, mean ${(sum / count).toFixed(2)}, ${((performance.now() - started) / 1000).toFixed(1)}s`
  );
}
