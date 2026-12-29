'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { easing } from 'maath';
import {
  BackSide,
  Color,
  DataTexture,
  Fog,
  ImageBitmapLoader,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MirroredRepeatWrapping,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector3,
  Vector4,
} from 'three';

import { skies, skyUrl } from './skies';
import { sunDirection, sunOver } from './sky';
import { queueUpload, useWarmupTask } from './warmup';
import { worldStore } from './worldStore';

import type { WebGLRenderer, WebGLRenderTarget } from 'three';
import type { StationKey } from './routes';
import type { Sky } from './skies';
import type { WorldTheme } from './utils';

/* ------------------------------------------------------------------
   Deep sky. Each station sits under its own painted plate (skies.ts):
   a 21:9 still wrapped over the half of the sky its camera faces and
   mirrored round the other half, so it has no seam and free roam can
   look anywhere. Towards the poles it settles into the station's base
   colour. The real stars are drawn in front (Starfield).

   Moving to another station dissolves from one plate to the next while
   the camera flies. The same sky lights the scene: each plate is
   filtered into an environment map, so metal and gold foil reflect the
   nebula they are actually sitting in.
   ------------------------------------------------------------------ */

/** Reads a sky plate in a direction; shared with anything that shows sky through itself */
export const plateGlsl = /* glsl */ `
  // at: yaw, pitch, exposure, dim behind
  vec3 plate(sampler2D map, vec4 at, vec3 base, vec3 dir) {
    float lon = atan(dir.x, -dir.z) - at.x;
    lon = mod(lon + 3.14159265, 6.2831853) - 3.14159265;
    float lat = asin(clamp(dir.y, -1.0, 1.0)) - at.y;
    // Half the sky wide, and as tall as 21:9 makes it (77 degrees)
    vec3 col = textureLod(map, vec2(0.5 + lon / 3.14159265, 0.5 + lat / 1.3464), 0.0).rgb;
    float behind = smoothstep(1.2, 2.6, abs(lon));
    float pole = smoothstep(0.62, 1.25, abs(lat));
    return mix(col * at.z * mix(1.0, at.w, behind), base, pole);
  }
`;

const domeVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const domeFragment = /* glsl */ `
  uniform sampler2D uFrom, uTo;
  uniform vec4 uFromAt, uToAt;
  uniform vec3 uFromBase, uToBase;
  uniform float uMix;
  uniform vec3 uSun;
  uniform vec3 uGlow;
  varying vec3 vDir;
  ${plateGlsl}

  float dither(vec2 pixel) {
    return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))) - 0.5;
  }

  void main() {
    vec3 dir = normalize(vDir);
    vec3 col = vec3(0.0);
    if (uMix < 1.0) col = plate(uFrom, uFromAt, uFromBase, dir) * (1.0 - uMix);
    if (uMix > 0.0) col += plate(uTo, uToAt, uToBase, dir) * uMix;
    // Glow around the sun
    float sun = clamp(dot(dir, uSun), 0.0, 1.0);
    float s4 = sun * sun * sun * sun;
    float s16 = s4 * s4 * s4 * s4;
    col += uGlow * (s16 * s16 * s16 * 0.5 + s4 * sun * sun * 0.016);
    // Eight-bit plates band in the near-black; a pixel of noise hides it
    col += dither(gl_FragCoord.xy) * (0.004 + 0.02 * col);
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

/** A single dark pixel, shown until a plate has loaded (and if it never does) */
function createBlank() {
  const texture = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}
const blank = createBlank();

/**
 * The sky on show, for materials that look through to it (the home gate).
 * `map` and `at` go into plateGlsl's `plate()`
 */
export const skyView = {
  map: { value: blank as Texture },
  at: { value: new Vector4(0, 0, 1, 1) },
  base: { value: new Color('#04060c') },
};

const bitmapLoader = new ImageBitmapLoader().setOptions({
  imageOrientation: 'flipY',
  premultiplyAlpha: 'none',
  colorSpaceConversion: 'none',
});

interface Loaded {
  map: Texture;
  environment: WebGLRenderTarget | null;
  used: number;
}

/** Plates and their environment maps; only the last few stay on the GPU */
const loaded = new Map<string, Promise<Loaded>>();
const keep = 3;
let uses = 0;
/** The canvas they were made for: a lost context takes the environment maps with it */
let madeFor: WebGLRenderer | null = null;

/** Loads any plate (the gate shows the next station's), uploading it on a quiet frame */
export function loadPlate(gl: WebGLRenderer, url: string): Promise<Loaded> {
  if (madeFor !== gl) {
    madeFor = gl;
    loaded.clear();
  }
  let entry = loaded.get(url);
  if (!entry) {
    entry = bitmapLoader.loadAsync(url).then(async (bitmap) => {
      const map = new Texture(bitmap);
      map.colorSpace = SRGBColorSpace;
      map.flipY = false;
      map.wrapS = map.wrapT = MirroredRepeatWrapping;
      map.minFilter = map.magFilter = LinearFilter;
      map.generateMipmaps = false;
      map.needsUpdate = true;
      await queueUpload(gl, map);
      return { map, environment: null, used: 0 };
    });
    entry.catch(() => loaded.delete(url));
    loaded.set(url, entry);
  }
  return entry.then((sky) => {
    sky.used = ++uses;
    return sky;
  });
}

/** Plates on show somewhere other than the sky */
const held = new Set<string>();

/**
 * Keeps a plate while something else shows it (the home gate looks out on
 * another station's sky, however many the visitor has been under since).
 * Returns the release
 */
export function holdPlate(url: string) {
  held.add(url);
  return () => {
    held.delete(url);
  };
}

/** Lets go of plates not seen for a while, never one of `showing` */
async function trim(showing: Texture[]) {
  if (loaded.size <= keep) return;
  const entries = await Promise.all(
    [...loaded].map(async ([url, entry]) => ({ url, sky: await entry.catch(() => null) }))
  );
  entries
    .filter(({ url, sky }) => sky && !held.has(url) && !showing.includes(sky.map))
    .sort((a, b) => a.sky!.used - b.sky!.used)
    .slice(0, Math.max(0, loaded.size - keep))
    .forEach(({ url, sky }) => {
      loaded.delete(url);
      sky!.map.dispose();
      (sky!.map.image as ImageBitmap | null)?.close?.();
      sky!.environment?.dispose();
    });
}

const placement = (sky: Sky, out: Vector4) => out.set(sky.yaw, sky.pitch, sky.exposure, 0.55);

function createDomeMaterial() {
  return new ShaderMaterial({
    uniforms: {
      uFrom: { value: blank },
      uTo: { value: blank },
      uFromAt: { value: new Vector4(0, 0, 1, 1) },
      uToAt: { value: new Vector4(0, 0, 1, 1) },
      uFromBase: { value: new Color('#04060c') },
      uToBase: { value: new Color('#04060c') },
      uMix: { value: 1 },
      uSun: { value: sunDirection },
      uGlow: { value: new Color('#ffe6c7') },
    },
    vertexShader: domeVertex,
    fragmentShader: domeFragment,
    side: BackSide,
    depthWrite: false,
    fog: false,
  });
}

/**
 * Filters a plate (plus the sun as a bright disc) into the environment map,
 * so metal and painted hulls reflect the sky they sit in
 */
function buildEnvironment(
  renderer: WebGLRenderer,
  map: Texture,
  sky: Sky,
  theme: WorldTheme,
  station: StationKey
) {
  const scene = new Scene();
  const geometry = new SphereGeometry(10, 48, 24);
  const material = createDomeMaterial();
  material.uniforms.uTo.value = map;
  placement(sky, material.uniforms.uToAt.value);
  // Reflections see it brighter than the eye does, as film exposed for the hull would
  material.uniforms.uToAt.value.z = sky.reflection * (theme === 'dark' ? 1.5 : 1);
  material.uniforms.uToBase.value.set(sky.base);
  scene.add(new Mesh(geometry, material));

  const panel = new SphereGeometry(1, 16, 8);
  const sunMaterial = new MeshBasicMaterial({
    color: new Color(sky.key).multiplyScalar(theme === 'light' ? 22 : 40),
  });
  const sun = new Mesh(panel, sunMaterial);
  sun.position.copy(sunOver(station, theme)).multiplyScalar(8);
  sun.scale.setScalar(0.9);
  scene.add(sun);

  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0, 0.1, 30);
  generator.dispose();
  geometry.dispose();
  material.dispose();
  panel.dispose();
  sunMaterial.dispose();
  return target;
}

/** Seconds a dissolve between two skies takes */
const dissolveTime = 1.6;

/** Puts a loaded sky up: at once the first time, else as a dissolve from the one on show */
function present(
  material: ShaderMaterial,
  scene: Scene,
  state: DissolveState,
  sky: Sky,
  loadedSky: Loaded,
  cut: boolean
) {
  const u = material.uniforms;
  const first = u.uTo.value === blank;
  u.uFrom.value = u.uTo.value;
  u.uFromAt.value.copy(u.uToAt.value);
  u.uFromBase.value.copy(u.uToBase.value);
  u.uTo.value = loadedSky.map;
  placement(sky, u.uToAt.value);
  u.uToBase.value.set(sky.base);
  state.mix = first || cut ? 1 : 0;
  u.uMix.value = state.mix;
  // Reflections change over half-way through, when neither sky is itself
  state.environment = loadedSky.environment?.texture ?? null;
  if (state.mix === 1) settle(material, scene, state);
}

function settle(material: ShaderMaterial, scene: Scene, state: DissolveState) {
  const u = material.uniforms;
  if (state.environment) {
    applyEnvironment(scene, state.environment);
    state.environment = null;
  }
  skyView.map.value = u.uTo.value;
  skyView.at.value.copy(u.uToAt.value);
  skyView.base.value.copy(u.uToBase.value);
}

interface DissolveState {
  mix: number;
  environment: Texture | null;
}

function stepDissolve(material: ShaderMaterial, scene: Scene, state: DissolveState, delta: number) {
  if (state.mix < 1) {
    const before = state.mix;
    state.mix = Math.min(1, state.mix + Math.min(delta, 0.05) / dissolveTime);
    const x = state.mix;
    material.uniforms.uMix.value = x * x * (3 - 2 * x);
    if (before < 0.5 && state.mix >= 0.5) settle(material, scene, state);
    if (state.mix >= 1) void trim([material.uniforms.uTo.value, skyView.map.value]);
  }
  // Distance fades into the colour of the sky behind it
  if (scene.fog instanceof Fog)
    easing.dampC(scene.fog.color, material.uniforms.uToBase.value, 0.4, delta);
}

function applyEnvironment(scene: Scene, texture: Texture) {
  scene.environment = texture;
  scene.environmentIntensity = 1;
}

/** The sky dome: always centred on the camera, so effectively at infinity */
export function Nebula({
  theme,
  station,
  lite,
  cut,
}: {
  theme: WorldTheme;
  station: StationKey;
  lite: boolean;
  /** Change skies at once instead of dissolving (reduced motion) */
  cut: boolean;
}) {
  const meshRef = useRef<Mesh>(null);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const track = useWarmupTask();
  const [material] = useState(createDomeMaterial);
  const state = useRef<DissolveState>({ mix: 1, environment: null });
  const sky = skies[theme][station];
  const glow = useMemo(
    () => new Color('#ffe6c7').multiplyScalar(theme === 'dark' ? 1 : 0.3),
    [theme]
  );

  // A same-sized stand-in, so everything compiles against the final
  // environment's shader variant before the first plate has loaded
  useEffect(() => {
    if (scene.environment) return;
    const generator = new PMREMGenerator(gl);
    const placeholder = generator.fromScene(new Scene(), 0, 0.1, 30);
    generator.dispose();
    applyEnvironment(scene, placeholder.texture);
  }, [gl, scene]);

  useEffect(() => {
    let current = true;
    track(
      loadPlate(gl, skyUrl(sky.plate, lite)).then((next) => {
        if (!current) return;
        next.environment ??= buildEnvironment(gl, next.map, sky, theme, station);
        material.uniforms.uGlow.value.copy(glow);
        present(material, scene, state.current, sky, next, cut);
        invalidate();
      })
    );
    return () => {
      current = false;
    };
  }, [gl, scene, material, sky, theme, station, lite, cut, glow, track, invalidate]);

  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ camera }, delta) => {
    meshRef.current?.position.copy(camera.position);
    stepDissolve(material, scene, state.current, delta);
  });

  return (
    <mesh ref={meshRef} material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[900, 48, 32]} />
    </mesh>
  );
}

const here = new Vector3();

/** The station whose sky free roam is under: the nearest, with a margin so it doesn't flicker */
export function nearestStation(
  current: StationKey,
  positions: Record<StationKey, [number, number, number]>
) {
  const { x, y, z } = worldStore.camera;
  let best = current;
  let bestDistance = here.fromArray(positions[current]).distanceTo({ x, y, z }) * 0.8;
  for (const key of Object.keys(positions) as StationKey[]) {
    const distance = here.fromArray(positions[key]).distanceTo({ x, y, z });
    if (distance < bestDistance) {
      best = key;
      bestDistance = distance;
    }
  }
  return best;
}
