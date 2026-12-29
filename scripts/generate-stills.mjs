/**
 * Renders the pictures the pages show when the 3D world is off (no WebGL,
 * Save-Data or the visitor's own choice; components/World/StationFallback)
 * from the same models the world uses, on a transparent ground:
 *
 *   gate.webp       home: the astronaut in the gate
 *   spacewalk.webp  about: the astronaut adrift
 *   tower.webp      experience: three of the tower's modules
 *
 * Skills and contact draw their own (optimize-giant.mjs, optimize-earth.mjs).
 *
 * Usage:  node scripts/generate-stills.mjs [name …]
 *   needs `npx playwright install chromium` (or PLAYWRIGHT_CHROMIUM_PATH), and the
 *   posed astronaut from scripts/generate-ar-model.mjs
 */
import { existsSync, readFileSync } from 'fs';
import path from 'path';

import { chromium } from '@playwright/test';
import sharp from 'sharp';

const root = new URL('..', import.meta.url).pathname;
const outDir = path.join(root, 'public/static/images/illustrations');
const only = process.argv.slice(2);
const names = ['gate', 'spacewalk', 'tower'].filter((name) => !only.length || only.includes(name));

/** Runs in the page: builds one still's scene and draws it once */
const drawing = `
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(2);
renderer.setSize(1000, 1000);
renderer.setClearColor(0, 0);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);

const scene = new T.Scene();
scene.environment = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.34;
const sun = new T.DirectionalLight('#fff0cf', 4.4);
sun.position.set(-6, 3.4, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new T.PointLight('#cfe0ff', 7);
fill.position.set(2.4, 0.4, 3);
scene.add(fill);

const loader = new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .setKTX2Loader(new KTX2Loader().setTranscoderPath('/static/basis/').detectSupport(renderer));

/** Loads a model, centred, \`height\` tall */
const put = async (url, height, at = [0, 0, 0], turn = [0, 0, 0], metalness) => {
  const { scene: model } = await loader.loadAsync(url);
  const box = new T.Box3().setFromObject(model);
  model.position.sub(box.getCenter(new T.Vector3()));
  const holder = new T.Group().add(model);
  holder.scale.setScalar(height / box.getSize(new T.Vector3()).y);
  holder.position.set(...at);
  holder.rotation.set(...turn);
  holder.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    if (metalness !== undefined) o.material.metalness = metalness;
  });
  scene.add(holder);
};

const hero = (name) => '/static/models/heroes/hd/' + name + '.glb';
const astronaut = '/static/models/ar/astronaut.glb';
const camera = new T.PerspectiveCamera(26, 1, 0.1, 50);
const stills = {
  async gate() {
    await put(hero('gate'), 4.2, [0, 0, -0.9], [0, -0.22, 0]);
    await put(astronaut, 2.7, [0.1, -0.1, 0.5], [0, -0.12, 0.05]);
    camera.position.set(-0.8, 0.4, 11.5);
  },
  async spacewalk() {
    await put(astronaut, 3.6, [0, 0, 0], [0.1, 0.34, -0.3]);
    camera.position.set(0, 0.2, 10.5);
  },
  async tower() {
    fill.color.set('#ffdcae');
    await put(hero('module-power'), 1.6, [0, 1.62, 0], [0, 0.2 - 1.79, 0], 0.92);
    await put(hero('module-data'), 1.6, [0, 0, 0], [0, 0.35 - 1.79, 0], 0.55);
    await put(hero('module-data'), 1.6, [0, -1.62, 0], [0, 0.55 - 1.79, 0], 0.55);
    camera.position.set(-2.4, 2.4, 10.6);
  },
};
await stills[document.title]();
camera.lookAt(0, 0, 0);
renderer.render(scene, camera);
window.drawn = true;
`;

const html = (name) => `<!doctype html><title>${name}</title>
<body style="margin:0;background:transparent">
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/":"/three/"}}</script>
<script type="module">${drawing}</script>`;

const types = { '.js': 'text/javascript', '.wasm': 'application/wasm' };

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  args: ['--enable-gpu', '--ignore-gpu-blocklist'],
});
for (const name of names) {
  const page = await browser.newPage({
    viewport: { width: 1000, height: 1000 },
    deviceScaleFactor: 2,
  });
  page.on('pageerror', (error) => console.error(`${name}: ${error.message}`));
  // Nothing leaves this machine: the page and everything it asks for come from the repo
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: html(name) });
    const file = path.join(
      root,
      pathname.startsWith('/static') ? 'public' : 'node_modules',
      pathname
    );
    if (!existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({
      body: readFileSync(file),
      contentType: types[path.extname(file)] ?? 'application/octet-stream',
    });
  });
  await page.goto('http://stills.test/');
  await page.waitForFunction(() => window.drawn, null, { timeout: 60_000 });
  const png = await page.screenshot({ omitBackground: true, type: 'png' });
  await page.close();
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  const { size } = await sharp(png)
    .trim()
    .resize({ width: 800, height: 800, fit: 'contain', background: clear })
    .webp({ quality: 86 })
    .toFile(path.join(outDir, `${name}.webp`));
  console.log(`${name}.webp: ${(size / 1024).toFixed(0)} KB`);
}
await browser.close();
