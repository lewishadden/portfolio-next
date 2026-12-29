/**
 * Builds the maps of the Earth at the contact station (stations/Earth.tsx)
 * from three painted plates, checked against real coastlines:
 *
 *   day.avif     colour: land and sea floor, coastlines cut to the real ones
 *   data.avif    grey: 0 is sea; land starts at 0.2, city lights run up to 1
 *   clouds.avif  grey: cloud cover
 *
 *   hd/ desktop: 4096px wide    sd/ phones and touch devices: 2048px
 *
 * The plates are 21:9. Day and night cover 420 degrees of longitude (30 past
 * the date line on each side, so the 360 kept has no seam) and sit a few
 * pixels off the real map, which `registration` takes out. The clouds cover
 * 360 degrees edge to edge.
 *
 * It also draws illustrations/earth.webp, the still shown when 3D is off.
 *
 * Usage:  node scripts/optimize-earth.mjs <raw-dir> [out-dir]
 *   raw-dir holds earth-day.png, earth-night.png and earth-clouds.png
 *   out-dir defaults to public/static/earth
 */
import { mkdirSync, readFileSync, statSync } from 'fs';
import path from 'path';

import { geoEquirectangular, geoPath } from 'd3-geo';
import sharp from 'sharp';
import { feature } from 'topojson-client';

const root = new URL('..', import.meta.url).pathname;
const [rawDir, outDir = path.join(root, 'public/static/earth')] = process.argv.slice(2);

if (!rawDir) {
  console.error('Usage: node scripts/optimize-earth.mjs <raw-dir> [out-dir]');
  process.exit(1);
}

const width = 4096;
const height = 2048;
const perDegree = width / 360;

/**
 * Where a point of the real map is on each plate, in degrees off: a shift,
 * and how much it grows per degree of longitude (measured by matching the
 * plates' coastlines against the real ones, block by block)
 */
const registration = {
  day: { lng: -0.7, stretch: -0.004, lat: 0 },
  night: { lng: -0.7, stretch: 0, lat: -0.44 },
};

const clamp = (x, low = 0, high = 1) => Math.min(Math.max(x, low), high);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const latOf = (y) => 90 - (y + 0.5) / perDegree;
const lngOf = (x) => (x + 0.5) / perDegree - 180;

/** Blurs a 0..1 plane (as wide as the map, joined at its sides) */
async function blur(plane, degrees) {
  const pad = 128;
  const bytes = Buffer.alloc((width + pad * 2) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width + pad * 2; x++)
      bytes[y * (width + pad * 2) + x] =
        clamp(plane[y * width + ((x - pad + width) % width)]) * 255;
  const { data, info } = await sharp(bytes, {
    raw: { width: width + pad * 2, height, channels: 1 },
  })
    .blur(degrees * perDegree)
    .extract({ left: pad, top: 0, width, height })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = data[i * info.channels] / 255;
  return out;
}

/** Real coastlines, from Natural Earth (world-atlas), antialiased */
async function landMask() {
  const file = path.join(root, 'node_modules/world-atlas/land-50m.json');
  const atlas = JSON.parse(readFileSync(file, 'utf8'));
  const projection = geoEquirectangular()
    .scale(width / (2 * Math.PI))
    .translate([width / 2, height / 2])
    .precision(0.05);
  const d = geoPath(projection)(feature(atlas, atlas.objects.land));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%"/><path d="${d}" fill="#fff"/></svg>`;
  const { data, info } = await sharp(Buffer.from(svg))
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = data[i * info.channels] / 255;
  return out;
}

async function readPlate(name) {
  const { data, info } = await sharp(path.join(rawDir, `earth-${name}.png`))
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

/** One channel of a plate at a point in its own pixels, bilinear */
function tap({ data, w, h }, px, py, channel) {
  const x = clamp(px, 0, w - 1.001);
  const y = clamp(py, 0, h - 1.001);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const at = (i, j) => data[((y0 + j) * w + x0 + i) * 3 + channel];
  return lerp(lerp(at(0, 0), at(1, 0), fx), lerp(at(0, 1), at(1, 1), fx), fy);
}

/** Lays a 420-degree plate over the real map, crossfading where its ends meet */
function project(plate, { lng: shift, stretch, lat: rise }) {
  const out = new Float32Array(width * height * 3);
  const scale = plate.w / 420;
  const overlap = 12;
  for (let y = 0; y < height; y++) {
    const py = ((90 - latOf(y) - rise) / 180) * plate.h;
    for (let x = 0; x < width; x++) {
      const lng = lngOf(x);
      const near = 180 - Math.abs(lng);
      const other = near < overlap ? 0.5 * (1 - near / overlap) : 0;
      const column = (degrees) => (degrees + shift + stretch * (degrees + 30) + 210) * scale;
      const here = column(lng);
      const there = column(lng - Math.sign(lng) * 360);
      for (let c = 0; c < 3; c++) {
        let value = tap(plate, here, py, c);
        if (other > 0) value = lerp(value, tap(plate, there, py, c), other);
        out[(y * width + x) * 3 + c] = value / 255;
      }
    }
  }
  return out;
}

/**
 * Colours for one side of the coast only: pixels of the other kind near it
 * are painted over from the nearest good ones, so land runs right up to the
 * real coastline and the sea starts there
 */
async function spread(colour, good) {
  const levels = [];
  for (const degrees of [0.15, 0.4, 1.1]) {
    const weight = await blur(good, degrees);
    const channels = [];
    for (let c = 0; c < 3; c++) {
      const plane = new Float32Array(good.length);
      for (let i = 0; i < plane.length; i++) plane[i] = colour[i * 3 + c] * good[i];
      channels.push(await blur(plane, degrees));
    }
    levels.push({ weight, channels });
  }
  const out = Float32Array.from(colour);
  for (let i = 0; i < good.length; i++) {
    if (good[i] >= 1) continue;
    let left = 1 - good[i];
    for (let c = 0; c < 3; c++) out[i * 3 + c] = colour[i * 3 + c] * good[i];
    for (const { weight, channels } of levels) {
      const share = left * smoothstep(0.02, 0.25, weight[i]);
      if (weight[i] > 0.008)
        for (let c = 0; c < 3; c++) out[i * 3 + c] += (channels[c][i] / weight[i]) * share;
      if (weight[i] > 0.008) left -= share;
    }
    for (let c = 0; c < 3; c++) out[i * 3 + c] += colour[i * 3 + c] * left;
  }
  return out;
}

async function buildDay(land) {
  const colour = project(await readPlate('day'), registration.day);
  // Within this of the coast the plate and the real map may disagree; further inland, dark water is a lake
  const coast = await blur(land, 0.55);
  const landGood = new Float32Array(land.length);
  const seaGood = new Float32Array(land.length);
  for (let i = 0; i < land.length; i++) {
    const [r, g, b] = [colour[i * 3], colour[i * 3 + 1], colour[i * 3 + 2]];
    const dry = Math.max(r, g) > b * 0.95 || r > 0.55;
    const inland = coast[i] > 0.985;
    const offshore = coast[i] < 0.015;
    landGood[i] = land[i] > 0.5 && (dry || inland) ? 1 : 0;
    seaGood[i] = land[i] < 0.5 && (!dry || offshore) ? 1 : 0;
  }
  const dry = await spread(colour, landGood);
  const wet = await spread(colour, seaGood);
  const out = Buffer.alloc(land.length * 3);
  for (let i = 0; i < land.length; i++) {
    const lat = Math.abs(latOf(Math.floor(i / width)));
    // From orbit the sea is near black and barely shows its floor; the shelves keep a hint of turquoise
    const [wr, wg, wb] = [wet[i * 3], wet[i * 3 + 1], wet[i * 3 + 2]];
    const luma = wr * 0.25 + wg * 0.55 + wb * 0.2;
    const shelf = smoothstep(0.2, 0.5, luma);
    const sea = [
      lerp(0.022, 0.09, shelf) + wr * 0.12,
      lerp(0.07, 0.25, shelf) + wg * 0.16,
      lerp(0.155, 0.35, shelf) + wb * 0.16,
    ];
    // Sea ice towards the pole, with a ragged edge
    const turn = (lngOf(i % width) * Math.PI) / 180;
    const edge =
      77 + 2.4 * Math.sin(turn * 3) + 1.5 * Math.sin(turn * 7 + 1) + 0.8 * Math.sin(turn * 19 + 2);
    const ice = smoothstep(edge, edge + 1.6, lat) * 0.94;
    for (let c = 0; c < 3; c++) {
      const water = lerp(sea[c], 0.84 + c * 0.02, ice);
      out[i * 3 + c] = clamp(lerp(water, dry[i * 3 + c], land[i])) * 255;
    }
  }
  return sharp(out, { raw: { width, height, channels: 3 } });
}

async function buildData(land) {
  const night = project(await readPlate('night'), registration.night);
  const out = Buffer.alloc(land.length);
  for (let i = 0; i < land.length; i++) {
    const [r, g, b] = [night[i * 3], night[i * 3 + 1], night[i * 3 + 2]];
    // The lights are warm; the moonlit ground under them is grey
    const light = clamp((r * 0.6 + g * 0.4 - 0.2) / 0.78) * smoothstep(1.02, 1.3, r / (b + 1e-3));
    const glow = clamp(light + 0.25 * smoothstep(0.85, 1, r) * smoothstep(0.8, 1, g));
    out[i] = land[i] * lerp(0.2, 1, glow) * 255;
  }
  return sharp(out, { raw: { width, height, channels: 1 } });
}

/**
 * The cloud plate starts on the Greenwich meridian, and its two sides don't
 * quite meet there: near the join it fades into sky from further along
 */
async function buildClouds() {
  const plate = await readPlate('clouds');
  const at = (turn, y) => tap(plate, (((turn % 360) + 360) % 360) * (plate.w / 360), y, 1) / 255;
  const out = Buffer.alloc(width * height);
  for (let y = 0; y < height; y++) {
    const py = ((90 - latOf(y)) / 180) * plate.h;
    for (let x = 0; x < width; x++) {
      const lng = lngOf(x);
      const join = 1 - smoothstep(0.5, 7, Math.abs(lng));
      const cover = join > 0 ? lerp(at(lng, py), at(lng + 128, py), join) : at(lng, py);
      // Lifts the thin veils, which the plate leaves almost black
      out[y * width + x] = Math.pow(clamp((cover - 0.015) / 0.94), 0.82) * 255;
    }
  }
  return sharp(out, { raw: { width, height, channels: 1 } });
}

const levels = {
  hd: { width, day: 62, data: 60, clouds: 45 },
  sd: { width: 2048, day: 56, data: 56, clouds: 43 },
};

const land = await landMask();
const maps = {
  day: await buildDay(land),
  data: await buildData(land),
  clouds: await buildClouds(),
};

for (const [level, { width: size, ...quality }] of Object.entries(levels)) {
  mkdirSync(path.join(outDir, level), { recursive: true });
  for (const [name, image] of Object.entries(maps)) {
    const output = path.join(outDir, level, `${name}.avif`);
    const scaled = image.clone().resize({ width: size });
    await (name === 'day' ? scaled : scaled.toColourspace('b-w'))
      .avif({
        quality: quality[name],
        effort: 5,
        chromaSubsampling: name === 'day' ? '4:2:0' : '4:4:4',
      })
      .toFile(output);
    console.log(`${level}/${name}.avif: ${(statSync(output).size / 1024).toFixed(0)} KB`);
  }
}

/**
 * The still: the same globe, drawn here pixel by pixel with a shorter
 * version of the station's shading (stations/earthMaterial.ts), the light
 * from the left and evening over Asia
 */
async function drawStill() {
  const size = 800;
  const samples = 2;
  const globe = 0.94;
  const planes = {};
  for (const [name, image] of Object.entries(maps)) {
    const channels = name === 'day' ? 3 : 1;
    const { data, info } = await image.clone().raw().toBuffer({ resolveWithObject: true });
    planes[name] = (u, v, c = 0) => {
      const x = ((Math.floor(u * width) % width) + width) % width;
      const y = clamp(Math.floor(v * height), 0, height - 1);
      return data[(y * width + x) * info.channels + Math.min(c, channels - 1)] / 255;
    };
  }
  const linear = (value) => value ** 2.2;
  const radians = Math.PI / 180;
  const view = { lat: 30 * radians, lng: 14 * radians, roll: 0.14 };
  const sun = [-0.82, 0.24, 0.52];
  const air = [0.16, 0.38, 1];
  const out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0, 0];
      for (let s = 0; s < samples * samples; s++) {
        const x = (((px + ((s % samples) + 0.5) / samples) / size) * 2 - 1) / globe;
        const y = (1 - ((py + (Math.floor(s / samples) + 0.5) / samples) / size) * 2) / globe;
        const r = Math.hypot(x, y);
        if (r >= 1) {
          // The thin line of air past the edge
          const lit = smoothstep(-0.2, 0.22, (x * sun[0] + y * sun[1]) / r);
          const density = Math.exp(-(r - 1) / 0.007);
          const rim = air.map((c) => (1 - Math.exp(-c * density * 2.2)) * lit * 0.6);
          rim.forEach((c, i) => (sum[i] += c));
          sum[3] += Math.max(...rim);
          continue;
        }
        const z = Math.sqrt(1 - r * r);
        const up = x * sun[0] + y * sun[1] + z * sun[2];
        // Back through the lean and the tilt to a place on the map
        const rx = x * Math.cos(view.roll) + y * Math.sin(view.roll);
        const ry = y * Math.cos(view.roll) - x * Math.sin(view.roll);
        const lat = Math.asin(clamp(ry * Math.cos(view.lat) + z * Math.sin(view.lat), -1, 1));
        const lng = view.lng + Math.atan2(rx, z * Math.cos(view.lat) - ry * Math.sin(view.lat));
        const u = lng / (2 * Math.PI) + 0.5;
        const v = 0.5 - lat / Math.PI;
        const day = 0.5 * (up + Math.sqrt(up * up + 0.0035));
        const thickness = 1 / (Math.max(up, 0) + 0.055);
        // Clear over Britain, as in the station
        const away = Math.hypot(lat - 0.917, (lng + 0.004) * Math.cos(lat));
        const clear = lerp(0.22, 1, smoothstep(0.07, 0.24, away));
        const cover = smoothstep(0.02, 0.85, planes.clouds(u, v) * clear);
        const city = Math.max(planes.data(u, v) - 0.2, 0) / 0.8;
        const night = 1 - smoothstep(-0.13, 0.02, up);
        const lamps = [1, 0.5 + 0.24 * city, 0.15 + 0.27 * city];
        for (let i = 0; i < 3; i++) {
          const light = Math.exp(-[0.016, 0.05, 0.115][i] * thickness);
          const ground = linear(planes.day(u, v, i)) * 1.3 * day * light;
          const veil = 1 - Math.exp((-air[i] * 0.054) / (z + 0.09));
          let value = ground + lamps[i] * (city * 0.6 + city * city * 1.4) * night;
          value = lerp(value, light * day * 1.05, cover * 0.94);
          value =
            value * (1 - veil * 0.7) +
            veil * [0.82, 0.92, 1][i] * smoothstep(-0.12, 0.8, up) * 0.85;
          sum[i] += value;
        }
        sum[3] += 1;
      }
      const at = (py * size + px) * 4;
      const alpha = clamp(sum[3] / samples ** 2);
      for (let i = 0; i < 3; i++)
        out[at + i] = alpha ? clamp(sum[i] / samples ** 2 / alpha) ** (1 / 2.2) * 255 : 0;
      out[at + 3] = alpha * 255;
    }
  }
  const output = path.join(root, 'public/static/images/illustrations/earth.webp');
  await sharp(out, { raw: { width: size, height: size, channels: 4 } })
    .webp({ quality: 86, alphaQuality: 90 })
    .toFile(output);
  console.log(`illustrations/earth.webp: ${(statSync(output).size / 1024).toFixed(0)} KB`);
}
await drawStill();
