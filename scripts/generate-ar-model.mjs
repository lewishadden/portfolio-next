/**
 * Builds the astronaut for augmented reality, life-size and waving:
 *
 *   public/static/models/ar/astronaut.usdz  iPhone and iPad (Quick Look)
 *   public/static/models/ar/astronaut.glb   Android (Scene Viewer)
 *
 * Neither viewer reads KTX2 textures or meshopt geometry, or can run the
 * poses in components/World/astronaut.ts, so this loads the site's own lite
 * model in a real browser, strikes the pose, bakes the skin into plain
 * geometry and exports that. Run it after the model or the pose changes.
 *
 * Usage:  node scripts/generate-ar-model.mjs
 *   Set PLAYWRIGHT_CHROMIUM_PATH to use a Chromium other than Playwright's own.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

import { chromium } from '@playwright/test';
import ts from 'typescript';

const root = new URL('..', import.meta.url).pathname;
const out = path.join(root, 'public/static/models/ar');

const transpile = (file) =>
  ts.transpileModule(readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;

const page$ = /* html */ `<!doctype html><script type="importmap">{"imports":{
  "three":"/node_modules/three/build/three.module.js",
  "three/":"/node_modules/three/",
  "components/BrandMark/markGeometry":"/ts/components/BrandMark/markGeometry.ts"
}}</script><script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import * as textureUtils from 'three/examples/jsm/utils/WebGLTextureUtils.js';
import { Astronaut } from '/ts/components/World/astronaut.ts';

const renderer = new THREE.WebGLRenderer();
const loader = new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .setKTX2Loader(new KTX2Loader().setTranscoderPath('/public/static/basis/').detectSupport(renderer));
const { scene } = await loader.loadAsync('/public/static/models/heroes/sd/astronaut.glb');

const astronaut = new Astronaut('HADDEN', false);
astronaut.prepare(scene);
astronaut.act({ t: 0.2, from: 'drift', to: 'greet', blend: 1, yaw: 0, pitch: 0, typing: 0, waving: 0, life: 0 });
scene.updateMatrixWorld(true);

// Bake every mesh, skinned or sewn on, into plain geometry in metres
const baked = new THREE.Group();
const point = new THREE.Vector3();
const paint = async (texture, space = THREE.NoColorSpace) => {
  if (!texture) return null;
  const plain = texture.isCompressedTexture ? textureUtils.decompress(texture, 1024, renderer) : texture;
  plain.colorSpace = space;
  return plain;
};
const meshes = [];
scene.traverse((child) => child.isMesh && meshes.push(child));
for (const mesh of meshes) {
  const geometry = new THREE.BufferGeometry();
  const source = mesh.geometry;
  const count = source.attributes.position.count;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++)
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).toArray(positions, i * 3);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) uv.set([source.attributes.uv.getX(i), source.attributes.uv.getY(i)], i * 2);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(Array.from(source.index.array));
  geometry.computeVertexNormals();
  const from = mesh.material;
  const material = new THREE.MeshStandardMaterial({
    map: await paint(from.map, THREE.SRGBColorSpace),
    normalMap: await paint(from.normalMap),
    roughness: from.roughnessMap ? 1 : from.roughness,
    metalness: from.metalnessMap ? 1 : from.metalness,
  });
  if (from.roughnessMap) material.roughnessMap = material.metalnessMap = await paint(from.roughnessMap);
  baked.add(new THREE.Mesh(geometry, material));
}
// Standing on the floor
const box = new THREE.Box3().setFromObject(baked);
baked.position.y = -box.min.y;
baked.updateMatrixWorld(true);
console.log('height', (box.max.y - box.min.y).toFixed(2), 'm');

const base64 = (buffer) => {
  let text = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
};
const usdz = await new USDZExporter().parseAsync(baked, {
  ar: { anchoring: { type: 'plane' }, planeAnchoring: { alignment: 'horizontal' } },
  maxTextureSize: 1024,
  quickLookCompatible: true,
});
const glb = await new GLTFExporter().parseAsync(baked, { binary: true, maxTextureSize: 1024 });
window.files = { usdz: base64(usdz), glb: base64(glb) };
</script>`;

const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  args: ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
page.on('console', (message) => message.type() !== 'warning' && console.log(message.text()));
page.on('pageerror', (error) => console.error(error));
await page.route('**/*', (route) => {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: page$ });
  if (pathname.startsWith('/ts/'))
    return route.fulfill({ contentType: 'text/javascript', body: transpile(pathname.slice(4)) });
  const file = path.join(root, pathname);
  if (!existsSync(file)) return route.fulfill({ status: 404 });
  const type = file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
  return route.fulfill({
    contentType: file.endsWith('.wasm') ? 'application/wasm' : type,
    body: readFileSync(file),
  });
});
await page.goto('http://ar.test/');
await page.waitForFunction(() => window.files, null, { timeout: 50_000 });
const files = await page.evaluate(() => window.files);
await browser.close();

mkdirSync(out, { recursive: true });
for (const [extension, data] of Object.entries(files)) {
  const bytes = Buffer.from(data, 'base64');
  writeFileSync(path.join(out, `astronaut.${extension}`), bytes);
  console.log(`ar/astronaut.${extension}: ${(bytes.length / 1024).toFixed(0)} KB`);
}
