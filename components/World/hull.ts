import { Mesh, MeshStandardMaterial } from 'three';

import { stationPower } from './power';

import type { Object3D } from 'three';
import type { StationKey } from './routes';
import type { WorldTheme } from './utils';

/* ------------------------------------------------------------------
   Station hulls (image-to-3D, PBR textures), made to look lived in.

   Light: their windows and accent strips are painted into the colour
   texture, so they would only ever be as bright as white paint. This
   derives an emissive term from the colour itself: very bright warm
   pixels (windows) and saturated blue-side pixels (the light strips)
   glow; neutral panels and gold foil don't. Each hull follows its
   station's power (power.tsx): the strips with its charge, and the
   windows a patch at a time as the share lit rises, so they flick on.

   Age: how much sky each point can see is baked into the vertex colours
   (scripts/bake-occlusion.mjs). Seams, vents and undersides darken and
   gather warm grime there, and years of sun and scuffs vary how shiny the
   paint is, so the sun breaks up as it slides over a hull.
   ------------------------------------------------------------------ */

const wearNoise = /* glsl */ `
float wearHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float wear(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wearHash(i), wearHash(i + vec2(1.0, 0.0)), f.x),
    mix(wearHash(i + vec2(0.0, 1.0)), wearHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

const hullChunk = /* glsl */ `
#include <emissivemap_fragment>
{
  vec3 c = diffuseColor.rgb;
  float hi = max(max(c.r, c.g), c.b);
  float lo = min(min(c.r, c.g), c.b);
  float sat = (hi - lo) / max(hi, 1e-4);
  // Light strips: saturated, blue at least as strong as red
  float accent = smoothstep(0.45, 0.7, sat) * step(c.r, c.b) * smoothstep(0.25, 0.6, hi);
  // Windows: near-white, warm, a little saturated (paint is neither)
  float warm = smoothstep(0.9, 1.0, hi) * step(c.b + 0.08, c.r)
    * smoothstep(0.06, 0.25, sat) * (1.0 - smoothstep(0.55, 0.8, sat));
  #ifdef USE_MAP
    vec2 at = vMapUv;
  #else
    vec2 at = vec2(0.0);
  #endif
  float lit = step(wearHash(floor(at * 36.0)), hullWindows * 1.001);
  // The strips are small lamps, not neon: most of their colour goes to white
  vec3 lamp = mix(c, vec3(hi), 0.45);
  totalEmissiveRadiance += lamp * accent * hullAccentGlow * hullCharge;
  totalEmissiveRadiance += vec3(1.0, 0.74, 0.44) * warm * hullWindowGlow * lit;

  float scuffs = wear(at * 60.0) * 0.6 + wear(at * 210.0) * 0.4;
  roughnessFactor = clamp(roughnessFactor * mix(0.72, 1.28, scuffs), 0.08, 1.0);
  diffuseColor.rgb *= mix(0.93, 1.03, scuffs);
  #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
    float open = mix(vColor.r, 1.0, max(accent, warm));
    vec3 grime = mix(vec3(0.2, 0.17, 0.15), vec3(1.0), smoothstep(0.1, 0.92, open));
    diffuseColor.rgb *= mix(vec3(1.0), grime, hullAge);
    roughnessFactor = mix(roughnessFactor, 0.92, (1.0 - open) * 0.55 * hullAge);
  #endif
}
`;

const glowLevels: Record<WorldTheme, [number, number]> = {
  dark: [1.1, 3.4],
  light: [0.3, 0.7],
};

/** Shared by every hull, so a theme change is one write */
const glow = {
  hullAccentGlow: { value: glowLevels.dark[0] },
  hullWindowGlow: { value: glowLevels.dark[1] },
  /** How much of the baked occlusion and grime shows */
  hullAge: { value: 1 },
};

function patch(material: MeshStandardMaterial, station: StationKey) {
  if (material.userData.hull) return;
  material.userData.hull = true;
  const power = stationPower[station];
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glow, { hullCharge: power.charge, hullWindows: power.windows });
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform float hullAccentGlow, hullWindowGlow, hullCharge, hullWindows, hullAge;\n${wearNoise}\nvoid main() {`
      )
      // The occlusion is applied below, after it has been told apart from the lights
      .replace('#include <color_fragment>', '')
      .replace('#include <emissivemap_fragment>', hullChunk);
  };
  // Every hull shares one program (each with its own station's power)
  material.customProgramCacheKey = () => 'station-hull';
}

/** Glowing windows and strips following the station's power, and shadows */
function prepareHull(model: Object3D, station: StationKey) {
  model.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material instanceof MeshStandardMaterial) patch(material, station);
    }
  });
}

const preparers = new Map<StationKey, (model: Object3D) => void>();

/** A station's hull preparer: stable per station, as Model asks */
export function hullPreparer(station: StationKey) {
  let prepare = preparers.get(station);
  if (!prepare) {
    prepare = (model) => prepareHull(model, station);
    preparers.set(station, prepare);
  }
  return prepare;
}

/** Dimmer glow on the light theme, where bloom barely runs */
export function setHullTheme(theme: WorldTheme) {
  [glow.hullAccentGlow.value, glow.hullWindowGlow.value] = glowLevels[theme];
}
