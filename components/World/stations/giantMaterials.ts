import {
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';

import { skies } from '../skies';
import { seededRandom } from '../utils';

import type { WorldTheme } from '../utils';

/* ------------------------------------------------------------------
   The ringed gas giant over the skills station.

   Everything is worked out in the giant's own space: its rings lie flat in
   the y = 0 plane, its poles are on y, and its equator has radius 1. The
   sun, the shadow it throws across the rings and the lines the rings draw
   on it are all solved in the two fragment shaders, so there is no shadow
   map and no extra pass, and the shadows are as sharp as the screen.

   The rings' make-up (how thick each of thousands of fine bands is) is one
   row of texels both shaders read; its mipmaps are what keep the bands
   from shimmering when they are finer than a pixel.
   ------------------------------------------------------------------ */

/** Pole to pole over equator: gas giants spin fast enough to bulge */
export const flattening = 0.935;

/** The ring row's extent, in planet radii */
export const ringInner = 1.2;
export const ringOuter = 2.1;

/**
 * Gaps swept clear in the rings, one per skill category, from the inside
 * out: the skills' discs ride above them
 */
export const lanes = [1.35, 1.575, 1.745, 1.91] as const;
const laneHalfWidths = [0.012, 0.0085, 0.024, 0.0125];

interface Zone {
  from: number;
  to: number;
  /** How opaque: optical depth, looking straight through */
  depth: number;
  /** How much that varies from band to band */
  vary: number;
  /** Reflectance and warmth (0 grey, 1 tan) */
  albedo: number;
  warmth: number;
}

/** Saturn's order: a faint inner ring, the dense bright one, the division, the outer ring */
const zones: Zone[] = [
  { from: 1.235, to: 1.47, depth: 0.1, vary: 1.05, albedo: 0.42, warmth: 0.75 },
  { from: 1.47, to: 1.706, depth: 1.6, vary: 0.62, albedo: 0.9, warmth: 0.6 },
  { from: 1.706, to: 1.784, depth: 0.1, vary: 0.8, albedo: 0.44, warmth: 0.5 },
  { from: 1.784, to: 2.02, depth: 0.5, vary: 0.3, albedo: 0.6, warmth: 0.38 },
  { from: 2.052, to: 2.058, depth: 0.16, vary: 0.4, albedo: 0.6, warmth: 0.3 },
];

/** Narrow clearings besides the lanes: [radius, half width] */
const gaps: [number, number][] = [
  [1.442, 0.005],
  [1.503, 0.0018],
  [1.632, 0.0024],
  [1.681, 0.0014],
  [1.832, 0.0014],
  [1.997, 0.003],
];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Smooth 1D noise, -1..1, a new value every whole number */
function createNoise(seed: number) {
  const random = seededRandom(seed);
  const values = Array.from({ length: 4096 }, () => random() * 2 - 1);
  return (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    return (
      values[i & 4095] * (1 - f * f * (3 - 2 * f)) + values[(i + 1) & 4095] * f * f * (3 - 2 * f)
    );
  };
}

/** One row of texels: r optical depth (square root, over 3), g reflectance, b warmth */
export function createRingRow(size: number) {
  const noise = createNoise(7);
  const fine = createNoise(23);
  const data = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const r = ringInner + ((i + 0.5) / size) * (ringOuter - ringInner);
    // From broad swathes down to single texels
    const broad = noise(r * 23) * 0.6 + noise(r * 61 + 40) * 0.4;
    const bands = noise(r * 170 + 11) * 0.34 + noise(r * 420 + 90) * 0.4 + fine(r * 980) * 0.4;
    const grooves = fine(r * 2100 + 7) * 0.4 + fine(r * 4000 + 70) * 0.3;
    let depth = 0;
    let albedo = 0.6;
    let warmth = 0.5;
    for (const zone of zones) {
      const inside = smooth(zone.from, zone.from + 0.004, r) * smooth(zone.to, zone.to - 0.003, r);
      if (inside <= 0) continue;
      const swing = (broad * 0.7 + bands * 1.1 + grooves * 0.8) * zone.vary;
      depth = Math.max(depth, inside * zone.depth * Math.exp(swing));
      albedo = zone.albedo * (1 + 0.14 * broad + 0.2 * bands + 0.2 * grooves);
      warmth = zone.warmth + broad * 0.38 + bands * 0.2;
    }
    for (const [at, half] of gaps) depth *= smooth(half * 0.6, half, Math.abs(r - at));
    // The lanes keep a whisper of dust, so they read as swept and not as cut out
    lanes.forEach((lane, k) => {
      const half = laneHalfWidths[k];
      const clear = smooth(half * 0.86, half, Math.abs(r - lane));
      depth = depth * clear + 0.014 * (1 - clear);
    });
    data[i * 4] = Math.round(255 * Math.sqrt(Math.min(1, depth / 3)));
    data[i * 4 + 1] = Math.round(255 * Math.min(1, Math.max(0, albedo)));
    data[i * 4 + 2] = Math.round(255 * Math.min(1, Math.max(0, warmth)));
    data[i * 4 + 3] = 255;
  }
  const texture = new DataTexture(data, size, 1, RGBAFormat);
  texture.colorSpace = NoColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  // Not anisotropic: a single row has no short side to go by, so it would sample unfiltered
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The cloud map's mean colour at each latitude, north to south
 * (scripts/optimize-giant.mjs prints them): plain bands until the map has
 * loaded, and all there is in a browser without AVIF
 */
const latitudes =
  '676d75 5b5e65 666060 807773 8a7d79 968782 ada39d bbafab 987b77 9f7e75 b5a7a2 c7beb7 b2a096 8a605b 997770 ad9e98 aa9d98 9e8d86 907f78 7d7470 676567 67676d 5e6671 606a78'.split(
    ' '
  );

export function createBands() {
  const data = new Uint8Array(
    // Texture rows run from the south pole up
    [...latitudes].reverse().flatMap((hex) => {
      const value = parseInt(hex, 16);
      return [value >> 16, (value >> 8) & 255, value & 255, 255];
    })
  );
  const texture = new DataTexture(data, 1, latitudes.length, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * A graduated filter over the lens, for everything out here: where it starts
 * and ends across the frame (0..1) and how much light it takes there, so the
 * page's side of the frame stays dark (GasGiant.tsx sets it every frame).
 * The text over it is only readable because of this: check its contrast
 * against the drawn scene before letting more light through
 */
export const lens = {
  uFilter: { value: new Vector3(0, 1, 0) },
  uFrame: { value: new Vector2(1, 1) },
};

export const lensGlsl = /* glsl */ `
  uniform vec3 uFilter;
  uniform vec2 uFrame;
  // sharp 1: all of the way from start to end; more: that much sooner
  float lens(float sharp) {
    float from = uFilter.x;
    float to = mix(from, uFilter.y, 1.0 / sharp);
    return mix(1.0 - uFilter.z, 1.0, smoothstep(from, to, gl_FragCoord.x / uFrame.x));
  }
`;

/** Shared by the giant and its rings, in the giant's own space */
const spaceGlsl = /* glsl */ `
  uniform vec3 uEye;
  uniform vec3 uSun;
  uniform vec3 uKey;
  uniform float uLight;
  uniform float uFade;
  uniform sampler2D uRow;
  const float inner = ${ringInner.toFixed(3)};
  const float outer = ${ringOuter.toFixed(3)};
  const float flattening = ${flattening.toFixed(4)};

  // r optical depth, g reflectance, b warmth
  vec3 ringAt(float radius) {
    // A touch blurrier than the screen asks for: hairline gaps would crawl
    vec3 row = texture2D(uRow, vec2((radius - inner) / (outer - inner), 0.5), 0.25).rgb;
    row.r = row.r * row.r * 3.0;
    row.r *= step(inner, radius) * step(radius, outer);
    return row;
  }

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
`;

const giantVertex = /* glsl */ `
  uniform float uFlat;
  varying vec2 vUv;
  varying vec3 vPos;
  void main() {
    vUv = uv;
    vPos = position * vec3(1.0, uFlat, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }
`;

const giantFragment = /* glsl */ `
  ${lensGlsl}
  ${spaceGlsl}
  uniform sampler2D uMap;
  uniform float uTime;
  uniform vec3 uSky;
  varying vec2 vUv;
  varying vec3 vPos;

  // Where the jets change speed, as latitude 0..1 from the south pole, and
  // how fast each stretch of cloud drifts (turns a second)
  const int jets = 8;
  // Turns the map so the great storm starts out towards dusk, and drifts
  // into the light from there
  const float storm = 0.545;
  // The map's gradients, taken once outside any branch
  vec2 dx, dy;

  float jetEdge(int i) {
    if (i == 0) return 0.13;
    if (i == 1) return 0.275;
    if (i == 2) return 0.44;
    if (i == 3) return 0.545;
    if (i == 4) return 0.632;
    if (i == 5) return 0.725;
    return 0.862;
  }
  float jetSpeed(int i) {
    if (i == 0) return 0.00020;
    if (i == 1) return 0.00052;
    if (i == 2) return 0.00030;
    if (i == 3) return 0.00108;
    if (i == 4) return 0.00074;
    if (i == 5) return 0.00026;
    if (i == 6) return 0.00048;
    return 0.00016;
  }

  // Slow eddies: the curl of a few crossed waves, so clouds wind round and
  // never pile up. x and y in turns of longitude and latitude
  vec2 eddies(vec2 at, float t) {
    vec2 p = at * vec2(6.2831853, 3.14159265);
    float a = 14.0 * p.x + 9.0 * sin(5.0 * p.y + 0.7) + t * 0.05;
    float b = 31.0 * p.y + 3.0 * sin(7.0 * p.x + 1.9) - t * 0.04;
    float c = 23.0 * p.x - 37.0 * p.y + t * 0.03;
    vec2 flow = vec2(cos(b) * sin(a) + 0.6 * cos(c), -cos(a) * sin(b) * 0.55 + 0.35 * cos(c));
    return flow;
  }

  // Clouds carried along the eddies for a while, twice, half a cycle apart:
  // each copy fades out before it has stretched far enough to show
  vec3 clouds(vec2 at, float t) {
    vec2 flow = eddies(at, t) * vec2(0.0034, 0.0030);
    float cycle = t / 46.0;
    float one = fract(cycle);
    float two = fract(cycle + 0.5);
    float share = abs(1.0 - 2.0 * one);
    vec3 a = textureGrad(uMap, at - flow * (one - 0.5), dx, dy).rgb;
    vec3 b = textureGrad(uMap, at - flow * (two - 0.5), dx, dy).rgb;
    return mix(a, b, share);
  }

  // Each jet carries its own clouds round at its own speed; only a thin
  // seam of shear is shared, so nothing ever winds up however long you look
  vec3 surface(vec2 at, int jet) {
    float lat = at.y;
    float t = uTime;
    vec3 col = clouds(vec2(at.x + storm + jetSpeed(jet) * t, lat), t);
    const float shear = 0.011;
    if (jet < jets - 1) {
      float edge = jetEdge(jet);
      if (lat > edge - shear) {
        vec3 next = clouds(vec2(at.x + storm + jetSpeed(jet + 1) * t, lat), t);
        col = mix(col, next, 0.5 * smoothstep(edge - shear, edge, lat));
      }
    }
    if (jet > 0) {
      float edge = jetEdge(jet - 1);
      if (lat < edge + shear) {
        vec3 next = clouds(vec2(at.x + storm + jetSpeed(jet - 1) * t, lat), t);
        col = mix(col, next, 0.5 * smoothstep(edge + shear, edge, lat));
      }
    }
    return col;
  }

  void main() {
    vec3 n = normalize(vPos / vec3(1.0, flattening * flattening, 1.0));
    vec3 v = normalize(uEye - vPos);
    float mu = clamp(dot(n, v), 0.0, 1.0);
    float sun = dot(n, uSun);

    // Mapped upside down: the great storm rides the north, clear of the rings
    vec2 at = vec2(vUv.x, 1.0 - vUv.y);
    dx = dFdx(at);
    dy = dFdy(at);
    int jet = 0;
    for (int i = 0; i < jets - 1; i++) if (at.y > jetEdge(i)) jet = i + 1;
    vec3 albedo = surface(at, jet);
    float luma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));

    // Cloud tops stand a little proud: raking light picks out their edges
    vec3 east = normalize(vec3(n.z, 0.0, -n.x) + 1e-5);
    vec3 north = cross(n, east);
    vec2 toSun = vec2(-dot(uSun, east), -dot(uSun, north) * 2.0) * 0.0011;
    vec2 top = at + vec2(storm + jetSpeed(jet) * uTime, 0.0);
    float here = dot(textureGrad(uMap, top, dx, dy).rgb, vec3(0.333));
    float there = dot(textureGrad(uMap, top + toSun, dx, dy).rgb, vec3(0.333));
    float relief = clamp((here - there) * 5.0, -0.5, 0.5);

    // Deeper colour than the flat map: film, not a scan
    albedo = mix(vec3(luma), albedo, 1.28);
    albedo = max(albedo, 0.0) * mix(0.62, 1.32, smoothstep(0.08, 0.52, luma));

    // Day, dusk and night. The air carries light past the edge and lets it go
    // slowly, where bare rock would cut to black
    float day = clamp((sun + 0.13) / 1.13, 0.0, 1.0);
    day *= 1.24 * day / (day + 0.24);
    float dusk = smoothstep(0.0, 0.34, day);
    vec3 light = uKey * day * mix(vec3(1.0, 0.56, 0.36), vec3(1.0), dusk);
    light *= 1.0 + relief * (1.0 - 0.6 * day) * smoothstep(0.0, 0.1, day);

    // The rings' shadow: follow the light back up to their plane
    float reach = -vPos.y / uSun.y;
    vec3 ring = ringAt(length((vPos + uSun * max(reach, 0.0)).xz));
    if (reach > 0.0) light *= exp(-ring.r / max(abs(uSun.y), 0.05) * 0.8) * 0.94 + 0.06;

    vec3 col = albedo * light;
    // The limb falls away: light slants through more haze there
    col *= mix(0.42, 1.0, smoothstep(0.0, 0.62, mu));
    // Haze: thin, lit, and only where the air is seen edge on
    float haze = exp(-mu * 9.0);
    col = mix(col, uKey * vec3(0.62, 0.66, 0.78) * day * 0.62, haze * 0.62);
    // Night: sunlight off the rings, on the side of them the sun is on
    float ringshine = smoothstep(-0.1, 0.55, n.y * sign(uSun.y)) * (1.0 - day);
    col += albedo * uKey * vec3(1.0, 0.86, 0.74) * ringshine * 0.012;
    col += albedo * uSky * 0.05;

    // By day the giant hangs behind the sky: its night side is all but lost in it
    float shown = smoothstep(0.0, 0.42, day);
    float alpha = mix(1.0, mix(0.34, 0.92, shown), uLight);
    col = mix(col, mix(uSky * 0.72, mix(col, uSky, 0.3), shown), uLight);
    // The edge of a sphere is a pixel wide
    alpha *= smoothstep(0.0, max(fwidth(mu) * 1.4, 1e-4), mu);
    // On the page's side it falls into shade: into the dark, or into the sky
    float shade = lens(4.0);
    gl_FragColor = vec4(col * mix(shade, 1.0, uLight), alpha * uFade * mix(1.0, shade, uLight));
  }
`;

const ringVertex = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ringFragment = /* glsl */ `
  ${lensGlsl}
  ${spaceGlsl}
  uniform float uTime;
  uniform vec3 uSky;
  // The discs riding each lane: radius, first disc's angle, angle between them, their size
  uniform vec4 uLanes[${lanes.length}];
  uniform float uLift;
  varying vec3 vPos;

  // Henyey-Greenstein, 1 at a right angle: how light turns through dust
  float phase(float c, float g) {
    float g2 = g * g;
    float d = max(1.0 + g2 - 2.0 * g * c, 1e-3);
    float s = 1.0 + g2;
    return (s * sqrt(s)) / (d * sqrt(d));
  }

  void main() {
    float radius = length(vPos.xz);
    float blur = fwidth(radius);
    vec3 ring = ringAt(radius);
    float angle = atan(vPos.z, vPos.x);

    // Up close: ice and gravel, combed out along the orbit
    vec2 grain = vec2(radius * 420.0, angle * 150.0 + uTime * 0.02);
    float close = 1.0 - smoothstep(0.35, 1.1, blur * 420.0);
    if (close > 0.0) {
      vec2 cell = floor(grain);
      vec2 f = fract(grain);
      f = f * f * (3.0 - 2.0 * f);
      float g = mix(
        mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
        mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x),
        f.y
      );
      ring.r *= 1.0 + (g - 0.5) * 0.9 * close;
    }
    // Sparkle a pixel wide, so the plane never looks printed
    ring.g *= 1.0 + (hash(floor(gl_FragCoord.xy)) - 0.5) * 0.1;
    // Broad unevenness round the ring
    ring.g *= 1.0 + 0.05 * sin(angle * 3.0 + radius * 9.0) + 0.03 * sin(angle * 7.0 - radius * 23.0);

    vec3 v = normalize(uEye - vPos);
    float mu = max(abs(v.y), 0.03);
    float mu0 = max(abs(uSun.y), 0.03);
    float depth = ring.r;
    float solid = 1.0 - exp(-depth / mu);

    // A slab of ice boulders, each lit once: bright where the sun and the
    // eye are on the same side of it, only what filters through from below
    float lit = mu0 / (mu0 + mu) * (1.0 - exp(-depth * (1.0 / mu + 1.0 / mu0)));
    float spread = mu0 - mu;
    spread = abs(spread) < 0.01 ? 0.01 : spread;
    float under = mu0 / spread * (exp(-depth / mu0) - exp(-depth / mu));
    float near = smoothstep(-0.015, 0.015, v.y * sign(uSun.y));
    float turn = dot(-uSun, v);
    float scatter = 0.82 * phase(turn, -0.32) + 0.18 * phase(turn, 0.62);
    vec3 tint = mix(vec3(0.86, 0.87, 0.92), vec3(1.0, 0.84, 0.68), ring.b);
    vec3 col = tint * ring.g * mix(max(under, 0.0), lit, near) * scatter * 1.42;

    // The giant's shadow: how close the ray to the sun comes to it
    vec3 squash = vec3(1.0, 1.0 / flattening, 1.0);
    vec3 s = normalize(uSun * squash);
    float along = dot(vPos, s);
    float miss = length(vPos - s * along);
    float soft = 0.004 + 0.007 * max(-along, 0.0) + blur;
    float day = along > 0.0 ? 1.0 : smoothstep(1.0 - soft, 1.0 + soft, miss);
    // Its last light comes through the air round the edge, reddened
    vec3 light = uKey * mix(vec3(1.0, 0.5, 0.3) * day, vec3(1.0), smoothstep(0.0, 1.0, day)) * day;

    // Shadows of the discs, thrown long by the low sun
    vec2 down = uSun.xz / max(uSun.y, 0.05);
    vec2 lifted = vPos.xz + down * uLift;
    float turnAt = atan(lifted.y, lifted.x);
    vec2 axis = normalize(uSun.xz + 1e-5);
    for (int i = 0; i < ${lanes.length}; i++) {
      vec4 lane = uLanes[i];
      if (lane.w <= 0.0) continue;
      float k = floor((turnAt - lane.y) / lane.z + 0.5);
      float a = lane.y + k * lane.z;
      vec2 off = lifted - lane.x * vec2(cos(a), sin(a));
      float d = length(vec2(dot(off, axis) * uSun.y, dot(off, vec2(-axis.y, axis.x)))) / lane.w;
      light *= mix(0.42, 1.0, smoothstep(0.55, 1.15, d));
    }

    col *= light;
    // Planet-shine and skylight keep the shadowed stretch off pure black
    col += tint * ring.g * solid * (uSky * 0.03 + uKey * 0.004);
    // By day they are pale arcs in the haze
    float alpha = solid * mix(1.0, 0.72, uLight);
    vec3 pale = tint * ring.g * mix(uSky * 0.6, vec3(0.92, 0.84, 0.8), day);
    col = mix(col, pale * alpha, uLight);
    // Premultiplied: thin dust can glow without hiding what is behind it
    gl_FragColor = vec4(col, alpha) * uFade * lens(1.0);
  }
`;

const bitsOfSky: Record<WorldTheme, string> = { dark: '#5a3a58', light: '#c9d6ea' };

export interface GiantMaterials {
  /** Depth only, drawn before anything else: what is behind the giant never shows through it */
  mask: ShaderMaterial;
  planet: ShaderMaterial;
  rings: ShaderMaterial;
  row: DataTexture;
  bands: DataTexture;
}

/** Built once and retuned for the theme, so switching themes never compiles anything */
export function createGiantMaterials(lite: boolean): GiantMaterials {
  const row = createRingRow(lite ? 2048 : 4096);
  const bands = createBands();
  const shared = {
    uEye: { value: new Vector3(0, 0, 4) },
    uSun: { value: new Vector3(-1, 0.3, 0).normalize() },
    uKey: { value: new Color() },
    uSky: { value: new Color() },
    uLight: { value: 0 },
    uFade: { value: 1 },
    ...lens,
    uTime: { value: 0 },
    uRow: { value: row },
  };
  const uFlat = { value: flattening };
  return {
    row,
    bands,
    mask: new ShaderMaterial({
      uniforms: { uFlat },
      vertexShader: giantVertex,
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
      colorWrite: false,
    }),
    planet: new ShaderMaterial({
      uniforms: { ...shared, uMap: { value: bands as Texture }, uFlat },
      vertexShader: giantVertex,
      fragmentShader: giantFragment,
      // Fades in as the camera comes
      transparent: true,
    }),
    rings: new ShaderMaterial({
      uniforms: {
        ...shared,
        uLanes: { value: lanes.map((radius) => new Vector4(radius, 0, 1, 0)) },
        uLift: { value: 0.06 },
      },
      vertexShader: ringVertex,
      fragmentShader: ringFragment,
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  };
}

export function themeGiant({ planet }: GiantMaterials, theme: WorldTheme) {
  const sky = skies[theme].skills;
  const { uKey, uSky, uLight } = planet.uniforms;
  // Sunlight as it leaves a white surface square on to it
  uKey.value.set(sky.key).multiplyScalar(sky.keyIntensity / Math.PI);
  uSky.value.set(bitsOfSky[theme]);
  uLight.value = theme === 'light' ? 1 : 0;
}

export function disposeGiant(materials: GiantMaterials) {
  materials.mask.dispose();
  materials.planet.dispose();
  materials.rings.dispose();
  materials.row.dispose();
  materials.bands.dispose();
}
