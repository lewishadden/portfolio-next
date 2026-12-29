import {
  BufferAttribute,
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  ShaderChunk,
  UnsignedByteType,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { seededRandom } from './utils';

import type { BufferGeometry } from 'three';

/* ------------------------------------------------------------------
   Real hardware built in code: robot arms, screen housings, the yard's
   mast. Every piece carries its own finish in its vertices (colour,
   metalness, roughness, how deep its surface relief is), so a whole
   machine merges into one geometry and draws in one call, and all of it
   shares two programs' worth of material: machined and painted metal,
   and the quilted thermal blanket that booms are wrapped in.
   ------------------------------------------------------------------ */

export interface Finish {
  color: string;
  metal: number;
  rough: number;
  /** How deep the surface relief reads: scratches and dents, or a blanket's creases */
  relief: number;
}

export const finishes = {
  /** White paint over aluminium */
  paint: { color: '#d5d8dc', metal: 0.05, rough: 0.52, relief: 0.35 },
  /** Bare machined aluminium */
  alloy: { color: '#aab0b9', metal: 0.62, rough: 0.4, relief: 0.4 },
  /** Turned stainless: the joints' drums */
  steel: { color: '#b9b8b3', metal: 0.78, rough: 0.34, relief: 0.22 },
  /** Ground and polished steel: anything that slides */
  polished: { color: '#c3c8d0', metal: 0.9, rough: 0.2, relief: 0.12 },
  /** Dark anodised aluminium: joints and fittings */
  anodised: { color: '#4b515b', metal: 0.7, rough: 0.42, relief: 0.3 },
  /** Bead-blasted titanium: the screens' housings */
  titanium: { color: '#8f959f', metal: 0.45, rough: 0.38, relief: 0.14 },
  /** Black hard coat: bearings, jaws, lens hoods */
  black: { color: '#17191e', metal: 0.35, rough: 0.55, relief: 0.4 },
  /** Handrails and warning bands */
  amber: { color: '#c58a2c', metal: 0.1, rough: 0.5, relief: 0.3 },
  /** Kapton foil round pipes and boxes */
  foil: { color: '#c2954a', metal: 0.95, rough: 0.34, relief: 1.6 },
  /** The woven white blanket */
  blanket: { color: '#cfd0cc', metal: 0, rough: 0.86, relief: 1 },
} satisfies Record<string, Finish>;

const linear = new Color();

/**
 * Gives a primitive its finish. `size` is the real length its UVs span, in
 * world units, so the relief is the same scale on every part
 */
export function piece(
  geometry: BufferGeometry,
  finish: Finish,
  size: [number, number] = [0.5, 0.5]
): BufferGeometry {
  // Everything merged has to be indexed (extrusions are not)
  const part = geometry.index ? geometry : mergeVertices(geometry);
  const count = part.attributes.position.count;
  const color = new Float32Array(count * 3);
  const surface = new Float32Array(count * 3);
  linear.set(finish.color);
  for (let i = 0; i < count; i++) {
    linear.toArray(color, i * 3);
    surface.set([finish.metal, finish.rough, finish.relief], i * 3);
  }
  part.setAttribute('color', new BufferAttribute(color, 3));
  part.setAttribute('surface', new BufferAttribute(surface, 3));
  const uv = part.attributes.uv as BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * size[0], uv.getY(i) * size[1]);
  return part;
}

/** Merges finished pieces into one geometry and lets go of them */
export function assemble(parts: BufferGeometry[]) {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('Hardware pieces do not share their attributes');
  parts.forEach((part) => part.dispose());
  return merged;
}

/** Texture tiles per world unit */
const density = 1.4;
const tile = 256;

/** Tileable value noise, `cells` lattice cells across the tile */
function noiseField(seed: number, cellsX: number, cellsY: number) {
  const random = seededRandom(seed);
  const lattice = Float32Array.from({ length: cellsX * cellsY }, random);
  const ease = (x: number) => x * x * (3 - 2 * x);
  return (u: number, v: number) => {
    const x = u * cellsX;
    const y = v * cellsY;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const at = (i: number, j: number) =>
      lattice[(((j % cellsY) + cellsY) % cellsY) * cellsX + (((i % cellsX) + cellsX) % cellsX)];
    const fx = ease(x - x0);
    const fy = ease(y - y0);
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
    const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

/** Bakes a height field into a tile: its normal in rgb, wear (for roughness and grime) in alpha */
function reliefTile(
  height: (u: number, v: number) => number,
  wear: (u: number, v: number) => number,
  depth: number
) {
  const heights = new Float32Array(tile * tile);
  for (let y = 0; y < tile; y++)
    for (let x = 0; x < tile; x++) heights[y * tile + x] = height(x / tile, y / tile);
  const at = (x: number, y: number) => heights[((y + tile) % tile) * tile + ((x + tile) % tile)];
  const data = new Uint8Array(tile * tile * 4);
  for (let y = 0; y < tile; y++) {
    for (let x = 0; x < tile; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * depth;
      const dy = (at(x, y - 1) - at(x, y + 1)) * depth;
      const scale = 1 / Math.hypot(dx, dy, 1);
      const i = (y * tile + x) * 4;
      data[i] = 127.5 + dx * scale * 127.5;
      data[i + 1] = 127.5 + dy * scale * 127.5;
      data[i + 2] = 127.5 + scale * 127.5;
      data[i + 3] = Math.min(1, Math.max(0, wear(x / tile, y / tile))) * 255;
    }
  }
  const texture = new DataTexture(data, tile, tile, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Metal that has been handled: shallow dents, brushed grain, scuffs */
function metalTile() {
  const dents = noiseField(11, 7, 7);
  const waves = noiseField(12, 19, 19);
  const grain = noiseField(13, 128, 9);
  const grime = noiseField(14, 5, 5);
  const speck = noiseField(15, 40, 40);
  return reliefTile(
    (u, v) => dents(u, v) * 0.5 + waves(u, v) * 0.16 + grain(u, v) * 0.05,
    (u, v) => 0.55 * grime(u, v) + 0.3 * waves(u, v) + 0.25 * speck(u, v),
    5
  );
}

/** Multi-layer insulation: quilted squares, sagging between their seams and creased all over */
function blanketTile() {
  const folds = noiseField(21, 5, 11);
  const creases = noiseField(22, 13, 23);
  const weave = noiseField(23, 96, 96);
  const grime = noiseField(24, 6, 6);
  const quilts = 3;
  return reliefTile(
    (u, v) => {
      const seam = Math.min(
        Math.abs(Math.sin(u * quilts * Math.PI)),
        Math.abs(Math.sin(v * quilts * Math.PI))
      );
      const ridge = 1 - Math.abs(creases(u, v) * 2 - 1);
      return Math.sqrt(seam) * 0.5 + folds(u, v) * 0.55 + ridge * ridge * 0.3 + weave(u, v) * 0.03;
    },
    (u, v) => 0.6 * grime(u, v) + 0.4 * creases(u, v),
    9
  );
}

/**
 * Metalness, roughness, relief and grime come from the piece's finish and
 * the tile's wear, in place of the material's own
 */
function finish(material: MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute vec3 surface;\nvarying vec3 vSurface;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying vec3 vSurface;\nvoid main() {')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wear = texture2D(normalMap, vNormalMapUv).a;
        // Handling darkens it a little, unevenly
        diffuseColor.rgb *= mix(0.8, 1.04, smoothstep(0.2, 0.75, wear));`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = clamp(vSurface.y * mix(1.25, 0.8, wear), 0.08, 1.0);'
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.x;')
      .replace(
        '#include <normal_fragment_maps>',
        ShaderChunk.normal_fragment_maps.replace(
          /mapN\.xy \*= normalScale;/g,
          'mapN.xy *= normalScale * vSurface.z;'
        )
      );
  };
  material.customProgramCacheKey = () => 'hardware';
  return material;
}

function build() {
  const make = (map: DataTexture) => {
    map.repeat.setScalar(density);
    return finish(new MeshStandardMaterial({ vertexColors: true, normalMap: map }));
  };
  return { metal: make(metalTile()), blanket: make(blanketTile()) };
}

let shared: ReturnType<typeof build> | null = null;

/** The two hardware materials, shared by everything built from pieces (made on first use) */
export function hardwareMaterials() {
  shared ??= build();
  return shared;
}
