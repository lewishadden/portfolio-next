import { Color, Mesh, MeshStandardMaterial, Vector3 } from 'three';

import { hardwareMaterials } from '../hardware';
import { lamps } from './towerHardware';

import type { Material, Object3D } from 'three';
import type { WorldTheme } from '../utils';

/* ------------------------------------------------------------------
   The experience tower's modules: two scanned models dressed four ways,
   and lit. Work lamps are worked out in the materials themselves rather
   than added to the scene as lights, which would recompile every lit
   material in the world as the station mounts; they go through three's
   own lighting, so foil glints and paint doesn't.
   ------------------------------------------------------------------ */

/** Warm tungsten, so it reads as somebody's lamp beside the sun */
const lampColour = new Color('#ffdcae');

export interface Lit {
  /** 0 dark .. 1 at work */
  uLit: { value: number };
  /** Where its lamps are, in the world */
  uLampAt: { value: Vector3[] };
  /** What they are aimed at */
  uLampAim: { value: Vector3[] };
}

/** Shared by everything lamps shine on: how strong they are against the theme's sun */
const lampPower = { value: 1 };
/** How far the sun is taken down on what isn't being read */
const lampShade = { value: 0.5 };

export function setTowerTheme(theme: WorldTheme) {
  lampPower.value = theme === 'dark' ? 26 : 14;
  lampShade.value = theme === 'dark' ? 0.42 : 0.2;
}

export const createLit = (): Lit => ({
  uLit: { value: 0 },
  uLampAt: { value: lamps.map(() => new Vector3()) },
  uLampAim: { value: lamps.map(() => new Vector3(0, 1, 0)) },
});

/** Stands a set of lamps round a module's centre, in the world */
export function placeLamps(lit: Lit, [x, y, z]: readonly number[]) {
  lamps.forEach(({ at, aim }, i) => {
    lit.uLampAt.value[i].set(at[0] + x, at[1] + y, at[2] + z);
    lit.uLampAim.value[i].set(aim[0] - at[0], aim[1] - at[1], aim[2] - at[2]).normalize();
  });
}

const lampUniforms = /* glsl */ `
  uniform float uLit, uLampPower, uLampShade;
  uniform vec3 uLampAt[${lamps.length}];
  uniform vec3 uLampAim[${lamps.length}];
  uniform vec3 uLampColour;
`;

/** After the sun and sky: each lamp, through the same surface as they go through */
const lampChunk = /* glsl */ `
  #include <lights_fragment_begin>
  // Not being read, it falls back into the shade
  reflectedLight.directDiffuse *= 1.0 - uLampShade * (1.0 - uLit);
  reflectedLight.directSpecular *= 1.0 - uLampShade * (1.0 - uLit);
  if (uLit > 0.001) {
    for (int i = 0; i < ${lamps.length}; i++) {
      vec3 toLamp = (viewMatrix * vec4(uLampAt[i], 1.0)).xyz - geometryPosition;
      float away = max(length(toLamp), 0.12);
      vec3 beam = (viewMatrix * vec4(uLampAim[i], 0.0)).xyz;
      IncidentLight lamp;
      lamp.direction = toLamp / away;
      float cone = smoothstep(0.5, 0.94, dot(-lamp.direction, beam));
      lamp.color = uLampColour * (uLampPower * uLit * cone / (away * away));
      lamp.visible = true;
      RE_Direct(lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    }
  }
`;

/** Lets lamps shine on a standard material, on top of whatever it already does to its shader */
function lightWithLamps(material: MeshStandardMaterial, lit: Lit) {
  const previous = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    Object.assign(shader.uniforms, lit, {
      uLampPower: lampPower,
      uLampShade: lampShade,
      uLampColour: { value: lampColour },
    });
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${lampUniforms}\nvoid main() {`)
      .replace('#include <lights_fragment_begin>', lampChunk);
  };
  material.customProgramCacheKey = () => `${key}+lamps`;
  return material;
}

/** The shared hardware metal, under lamps of its own */
export function litHardware(lit: Lit) {
  const { metal } = hardwareMaterials();
  const copy = metal.clone();
  copy.onBeforeCompile = metal.onBeforeCompile;
  copy.customProgramCacheKey = metal.customProgramCacheKey;
  return lightWithLamps(copy, lit);
}

/** How an employer's modules are finished */
export interface Livery {
  model: 'module-data' | 'module-power';
  /** The painted stripe */
  stripe: string;
  /** Foil: as scanned (gold), or aluminised */
  silver?: boolean;
}

const bodyUniforms = /* glsl */ `
  uniform vec3 uStripe;
  uniform float uSilver, uWindow, uWindowAt;
  uniform vec3 uCentre;
  varying vec3 vTowerWorld;
`;

/**
 * Repaints the scan's stripe, turns its foil silver, and finds what glows:
 * the racks behind the glass (by where the window is) and their little
 * lamps (by their colour). Colours here are linear
 */
const bodyChunk = /* glsl */ `
  #include <color_fragment>
  float rackGlow = 0.0;
  float ledGlow = 0.0;
  {
    vec3 c = diffuseColor.rgb;
    float hi = max(max(c.r, c.g), c.b);
    float lo = min(min(c.r, c.g), c.b);
    float sat = (hi - lo) / max(hi, 1e-4);
    float blue = smoothstep(0.55, 0.72, sat) * step(c.r * 1.8, c.b) * smoothstep(0.02, 0.06, hi);
    float orange = smoothstep(0.7, 0.85, sat) * (1.0 - smoothstep(0.3, 0.4, c.g / max(c.r, 1e-4)))
      * smoothstep(0.16, 0.3, c.r);
    float stripe = max(blue * uWindow, orange * (1.0 - uWindow));
    diffuseColor.rgb = mix(diffuseColor.rgb, uStripe * mix(0.75, 1.1, hi), stripe);
    float gold = smoothstep(0.35, 0.6, sat) * step(c.b * 1.6, c.r) * (1.0 - stripe) * uSilver;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(c, vec3(0.5, 0.46, 0.04)) * 1.25) * vec3(0.94, 0.98, 1.05), gold);
    // The window: round the module's side, and most of the way up it
    vec3 from = vTowerWorld - uCentre;
    float side = mod(atan(from.x, from.z) - uWindowAt + 3.14159265, 6.2831853) - 3.14159265;
    float inside = uWindow * smoothstep(0.3, 0.26, abs(side)) * smoothstep(1.24, 1.16, abs(from.y));
    rackGlow = inside * (1.0 - smoothstep(0.16, 0.34, lo));
    ledGlow = inside * smoothstep(0.3, 0.6, hi) * smoothstep(1.1, 1.3, c.b / max(c.r, 1e-3));
  }
`;

const glowChunk = /* glsl */ `
  #include <emissivemap_fragment>
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.92, 1.0, 1.06) * rackGlow * uLit * 3.2;
  totalEmissiveRadiance += vec3(0.75, 0.95, 1.0) * ledGlow * mix(0.35, 3.4, uLit);
`;

/** How far round the scans were made facing: the window, and the power module's front, look out along +X */
const scannedFacing = 1.79;
/** Turns a module so its front faces `facing` (radians round from +Z) */
export const turnTo = (facing: number) => facing - scannedFacing;

const prepared = new WeakMap<Material, true>();

/**
 * Dresses a module's model in its livery and hangs its lamps' light on it.
 * `centre` is in the world, `facing` where its front looks
 */
export function dressModule(
  model: Object3D,
  { livery, facing, lit, centre }: { livery: Livery; facing: number; lit: Lit; centre: Vector3 }
) {
  model.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const { material } = mesh;
    if (!(material instanceof MeshStandardMaterial) || prepared.has(material)) return;
    prepared.set(material, true);
    // Fabric and painted panels, not bare metal: the scan's guess at metalness is generous
    material.metalness = livery.model === 'module-data' ? 0.55 : 0.92;
    const own = {
      uStripe: { value: new Color(livery.stripe) },
      uSilver: { value: livery.silver ? 1 : 0 },
      uWindow: { value: livery.model === 'module-data' ? 1 : 0 },
      uWindowAt: { value: facing },
      uCentre: { value: centre },
    };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, own);
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying vec3 vTowerWorld;\nvoid main() {')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvTowerWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${bodyUniforms}\nvoid main() {`)
        .replace('#include <color_fragment>', bodyChunk)
        .replace('#include <emissivemap_fragment>', glowChunk);
    };
    material.customProgramCacheKey = () => 'tower-module';
    lightWithLamps(material, lit);
  });
}
