import {
  BackSide,
  CustomBlending,
  DataTexture,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RedFormat,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';

import type { Texture } from 'three';

/* ------------------------------------------------------------------
   The Earth, in two materials: the globe (ground, sea, city lights,
   clouds and the air in front of them) and the thin line of air past its
   edge. Everything is worked out in the globe's own space with a radius
   of 1: `uEye` is the camera, `uSun` points at the sun.

   Colours are premultiplied. On the dark theme the globe is solid; on
   the light one it hangs in a daylight sky, which drowns out its unlit
   side as it does the moon's.
   ------------------------------------------------------------------ */

/** Sunlight after the air it crossed: warm where the sun is low, red as it sets */
const sunlightGlsl = /* glsl */ `
  uniform vec3 uEye, uSun;
  uniform float uDaylight, uFade;

  const vec3 airColour = vec3(0.16, 0.38, 1.0);

  vec3 sunlight(float up) {
    float air = 1.0 / (max(up, 0.0) + 0.055);
    return exp(-vec3(0.016, 0.05, 0.115) * air);
  }
`;

const globeVertex = /* glsl */ `
  varying vec3 vPos;
  varying vec2 vUv;
  void main() {
    vPos = position;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const globeFragment = /* glsl */ `
  uniform sampler2D uDay, uData, uClouds;
  uniform float uReady, uDrift, uHover, uSignal, uPulse;
  uniform vec3 uHome, uUp;
  varying vec3 vPos;
  varying vec2 vUv;
  ${sunlightGlsl}

  // How high the clouds float (far higher than real ones, or their shadows would not show)
  const float cloudHeight = 0.0055;

  float speckle(vec2 cell) {
    return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
  }

  // Wind on the water, 0..1: long streaks east to west, broken up at three sizes
  float windAt(vec2 at) {
    float sum = 0.0;
    float size = 0.5;
    for (int i = 0; i < 3; i++) {
      vec2 cell = floor(at);
      vec2 f = at - cell;
      f = f * f * (3.0 - 2.0 * f);
      sum += size * mix(
        mix(speckle(cell), speckle(cell + vec2(1.0, 0.0)), f.x),
        mix(speckle(cell + vec2(0.0, 1.0)), speckle(cell + vec2(1.0, 1.0)), f.x),
        f.y
      );
      at = at * 2.3 + 17.0;
      size *= 0.5;
    }
    return sum / 0.875;
  }

  void main() {
    vec3 p = normalize(vPos);
    vec3 v = normalize(uEye - p);
    float up = dot(p, uSun);
    float facing = clamp(dot(p, v), 0.0, 1.0);

    // Moves along the ground, as moves across the map
    vec3 east = normalize(vec3(p.z, 0.0, -p.x) + vec3(1e-5, 0.0, 0.0));
    vec3 north = cross(p, east);
    float shrink = max(length(p.xz), 0.05);
    #define onMap(d) (vec2(dot(d, east) / (6.2831853 * shrink), dot(d, north) / 3.14159265))

    vec3 ground = texture2D(uDay, vUv).rgb;
    float data = texture2D(uData, vUv).r;
    ground = mix(vec3(0.004, 0.016, 0.05), ground, uReady);
    float sea = 1.0 - smoothstep(0.04, 0.15, data) * uReady;

    // There is always a break in the clouds over Britain: it is what the page is about
    float off = length(p - uHome);
    float clear = mix(0.22, 1.0, smoothstep(0.07, 0.24, off)) * uReady;

    // Clouds: seen a little above the ground, throwing their shadow away from the sun
    vec2 sky = vUv + vec2(uDrift, 0.0);
    vec2 seen = sky + onMap(v) * cloudHeight / max(facing, 0.25);
    vec2 sunward = onMap(uSun);
    float cloud = texture2D(uClouds, seen).r * clear;
    float shade = texture2D(uClouds, sky + sunward * cloudHeight / max(up, 0.16), 1.0).r * clear;
    float thicker = texture2D(uClouds, seen + sunward * 0.0045, 0.5).r * clear;

    // The day side: a soft step into night, the light reddening on the way
    float day = 0.5 * (up + sqrt(up * up + 0.0035));
    vec3 light = sunlight(up);
    vec3 col = ground * 1.2 * day * light * (1.0 - 0.62 * smoothstep(0.1, 0.8, shade));

    // The sun on the sea: a broad sheen, never a point, broken up where the wind roughens the water
    vec3 h = normalize(uSun + v);
    float nh = clamp(dot(p, h), 0.0, 1.0);
    float wind = windAt(vUv * vec2(70.0, 90.0));
    float rough = mix(0.012, 0.045, wind);
    float spread = nh * nh * (rough - 1.0) + 1.0;
    float grazing = 1.0 - clamp(dot(v, h), 0.0, 1.0);
    float mirror = 0.02 + 0.98 * grazing * grazing * grazing * grazing * grazing;
    float glint = rough / (3.14159265 * spread * spread) * mirror * mix(0.35, 1.0, smoothstep(0.25, 0.7, wind));
    col += light * vec3(1.0, 0.84, 0.62) * min(glint * 0.7, 0.6) * sea * smoothstep(-0.02, 0.4, up)
      * (1.0 - 0.9 * smoothstep(0.05, 0.5, shade));

    // City lights, out by day and dimmed by cloud
    float city = max(data - 0.2, 0.0) / 0.8 * uReady;
    float night = 1.0 - smoothstep(-0.13, 0.02, up);
    vec3 lamps = mix(vec3(1.0, 0.36, 0.09), vec3(1.0, 0.74, 0.42), smoothstep(0.05, 0.75, city));
    col += lamps * (city * 0.55 + city * city * 1.5) * night * (1.0 - uDaylight);
    // Just enough moonlight to tell land from sea
    col += (ground * vec3(0.5, 0.62, 1.0) * 0.022 + vec3(0.0006, 0.001, 0.002)) * night;

    // Cloud tops: rounded by the light, thin ones letting the ground through
    float cover = smoothstep(0.02, 0.85, cloud);
    float relief = clamp((cloud - thicker) * 1.5, -0.5, 0.45);
    float top = 0.5 * (up + sqrt(up * up + 0.006));
    vec3 white = light * top * (1.08 + relief * (1.0 - 0.6 * top)) + vec3(0.0022, 0.003, 0.005) * night;
    col = mix(col, white, cover * 0.94);

    // The air in front: next to nothing looking straight down, a pale blue veil towards the edge
    float air = 1.0 / (facing + 0.09);
    vec3 veil = 1.0 - exp(-airColour * vec3(0.4, 0.36, 0.3) * 0.15 * air);
    float dusk = smoothstep(-0.12, 0.8, up) + 0.16 * smoothstep(-0.2, 0.05, up) * smoothstep(0.35, 0.0, up);
    vec3 glow = mix(vec3(1.0, 0.42, 0.16) * 0.55, vec3(0.82, 0.92, 1.0), smoothstep(-0.05, 0.28, up));
    col = col * (1.0 - veil * 0.7) + veil * glow * dusk * 0.85;

    // In daylight it is seen through a bright sky, as the moon is: the air lifts its
    // colours, thicker towards the edge and the horizon, and hides what the sun doesn't reach
    float low = 0.5 - 0.5 * dot(p, uUp);
    float haze = 0.2 + 0.5 * (1.0 - facing) * (1.0 - facing) + 0.22 * low * low;
    vec3 aired = mix(col * 1.5, vec3(0.6, 0.655, 0.8), clamp(haze, 0.0, 1.0));
    col = mix(col, aired, uDaylight);
    float solid = mix(1.0, smoothstep(0.02, 0.5, up) * smoothstep(0.0, 0.3, facing), uDaylight);

    // Peterborough: a small lamp in a hairline ring, always a couple of pixels wide
    float pixel = max(fwidth(off), 1e-5);
    float lampSize = max(0.0045, pixel * 1.15);
    float x = off / lampSize;
    float lamp = exp(-x * x) + 0.1 * exp(-x * 0.5);
    float ringAt = mix(0.031, 0.04, uHover);
    float ring = smoothstep(pixel, 0.0, abs(off - ringAt)) * mix(0.42 + 0.4 * uDaylight, 1.0, uHover);
    // A message landing: ripples run out from the lamp
    float ripple = smoothstep(pixel * 2.2, 0.0, abs(off - 0.031 - uPulse * 0.16)) * (1.0 - uPulse) * uSignal;
    float front = smoothstep(0.0, 0.12, facing);
    vec3 lampColour = mix(vec3(1.0, 0.8, 0.56), vec3(1.0, 0.95, 0.88), exp(-x * x));
    vec3 marker = mix(vec3(0.95, 0.97, 1.0), vec3(0.6, 0.06, 0.02), uDaylight);
    col = mix(col, marker, clamp(ring + ripple, 0.0, 1.0) * front * 0.85);
    col = mix(col, mix(lampColour, marker, uDaylight) * (1.5 - 0.6 * uDaylight), clamp(lamp, 0.0, 1.0) * front);
    solid = max(solid, clamp(lamp + ring, 0.0, 1.0) * front * uDaylight);
    solid *= uFade;
    gl_FragColor = vec4(max(col, 0.0) * solid, solid);
  }
`;

/** Radius of the shell the air is drawn on, and the height over which it thins by a factor of e */
export const airShell = 1.06;
const airHeight = 0.0046;

const airVertex = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position * ${airShell.toFixed(3)};
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }
`;

const airFragment = /* glsl */ `
  varying vec3 vPos;
  ${sunlightGlsl}
  void main() {
    vec3 ray = normalize(vPos - uEye);
    // Where the line of sight comes closest to the ground, and how high it is there
    vec3 nearest = uEye - ray * dot(uEye, ray);
    float reach = length(nearest);
    float high = max(reach - 1.0, 0.0) / ${airHeight.toFixed(4)};
    float up = dot(nearest / max(reach, 1e-4), uSun);
    // Thick low down, where every colour scatters; only blue does higher up
    float density = exp(-high) * smoothstep(8.0, 4.0, high);
    vec3 scatter = 1.0 - exp(-airColour * density * 2.6);
    float lit = smoothstep(-0.2, 0.22, up);
    vec3 sun = mix(vec3(1.0, 0.36, 0.1), vec3(1.0, 0.97, 0.94), smoothstep(-0.1, 0.24, up));
    // Looking towards the sun, the air ahead of it flares
    float ahead = clamp(dot(ray, uSun), 0.0, 1.0);
    ahead *= ahead;
    float flare = 0.42 + 1.6 * ahead * ahead * ahead;
    vec3 col = scatter * sun * lit * flare + scatter * vec3(0.05, 0.16, 0.12) * 0.05;
    float cover = max(col.r, max(col.g, col.b)) * mix(0.35, 0.5, uDaylight);
    gl_FragColor = vec4(col * mix(1.0, 0.45, uDaylight), clamp(cover, 0.0, 1.0)) * uFade;
  }
`;

/** One dark pixel, until a map has loaded (and if it never does: the globe is then plain sea) */
function blankMap(colour: boolean): Texture {
  const map: Texture = colour
    ? new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
    : new DataTexture(new Uint8Array([0]), 1, 1, RedFormat);
  if (colour) map.colorSpace = SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

const blending = {
  transparent: true,
  premultipliedAlpha: true,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const;

/**
 * The Earth's materials. They share their uniforms, and never change with
 * the theme (`uDaylight` does), so nothing recompiles
 */
export function createEarthMaterials(homeDirection: Vector3) {
  const shared = {
    uEye: { value: new Vector3(0, 0, 5) },
    uSun: { value: new Vector3(-1, 0, 0) },
    /** 1 on the light theme */
    uDaylight: { value: 0 },
    /** 0 far away, so the globe doesn't pop in at the edge of sight */
    uFade: { value: 1 },
  };
  const uniforms = {
    ...shared,
    uDay: { value: blankMap(true) },
    uData: { value: blankMap(false) },
    uClouds: { value: blankMap(false) },
    /** 0..1 as the maps fade in */
    uReady: { value: 0 },
    /** How far the clouds have drifted east, in turns */
    uDrift: { value: 0 },
    /** The marker: its ring opens as it is pointed at; ripples run out from it as a message lands */
    uHome: { value: homeDirection },
    /** Straight up, for the light theme's haze */
    uUp: { value: new Vector3(0, 1, 0) },
    uHover: { value: 0 },
    uSignal: { value: 0 },
    uPulse: { value: 0 },
  };
  return {
    uniforms,
    globe: new ShaderMaterial({
      uniforms,
      vertexShader: globeVertex,
      fragmentShader: globeFragment,
      depthWrite: true,
      ...blending,
    }),
    air: new ShaderMaterial({
      uniforms: shared,
      vertexShader: airVertex,
      fragmentShader: airFragment,
      side: BackSide,
      depthWrite: false,
      ...blending,
    }),
  };
}

export type EarthMaterials = ReturnType<typeof createEarthMaterials>;
