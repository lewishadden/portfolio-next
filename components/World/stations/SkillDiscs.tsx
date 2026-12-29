'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  LineLoop,
  MathUtils,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  ShaderMaterial,
  Sphere,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
} from 'three';

import { darkInks } from 'utils/skillLogos';

import { iconSvg, useIconCollections } from '../icons';
import { spawnPing } from '../Pings';
import { sunDirection } from '../sky';
import { useLite, useWide } from '../stationHooks';
import { queueUpload, useWarmupTask } from '../warmup';
import { focusOnPage, setWorldHover, worldStore, worldTip } from '../worldStore';
import { readingShare } from './GasGiant';
import { lanes, lens, lensGlsl } from './giantMaterials';

import type { IconifyJSON } from '@iconify/react';
import type { RefObject } from 'react';
import type { Camera, Group, Texture } from 'three';
import type { WorldTheme } from '../utils';
import type { Giant } from './GasGiant';

/* ------------------------------------------------------------------
   The toolkit, as a swarm of small machined discs riding the gaps in the
   giant's rings: one gap per category, each disc with a skill's logo in
   enamel on its face. They are lit by the same sun as everything else
   (and go dark in the giant's shadow), and throw shadows on the rings.
   One instanced draw, with every logo in one texture.
   ------------------------------------------------------------------ */

type SkillIcon = { name: string; icon: string; category: string };

interface Disc {
  skill: SkillIcon;
  lane: number;
  /** Its place along the lane, radians */
  at: number;
}

interface Swarm {
  discs: Disc[];
  /** Per lane: how far round it has turned, how far a guided turn has to go, discs in it */
  turn: number[];
  toGo: number[];
  counts: number[];
  /** Per disc, eased */
  size: number[];
  /** The skill the lanes last turned for */
  guided: string;
}

/** The most skills take the longest lane: each category to a gap, by size */
function buildSwarm(skills: SkillIcon[], categories: string[]) {
  const members = categories.map((category) => skills.filter((s) => s.category === category));
  const order = members
    .map((list, index) => ({ index, count: list.length }))
    .sort((a, b) => a.count - b.count);
  const laneOf: number[] = [];
  order.forEach(({ index }, rank) => (laneOf[index] = Math.min(rank, lanes.length - 1)));
  const counts = lanes.map(() => 0);
  const discs = members.flatMap((list, index) => {
    const lane = laneOf[index];
    counts[lane] = list.length;
    return list.map((skill, i) => ({ skill, lane, at: (i / list.length) * Math.PI * 2 }));
  });
  const swarm: Swarm = {
    discs,
    turn: lanes.map((_, k) => 0.6 + k * 1.9),
    toGo: lanes.map(() => 0),
    counts,
    size: discs.map(() => 1),
    guided: '',
  };
  return { swarm, laneOf };
}

/* ----------------------------------- Logos ----------------------------------- */

/** Logos per row of the atlas */
const columns = 8;
/** Logos whose art is a long word: drawn wider than the rest */
const wordmarks: Record<string, number> = {
  'devicon:nginx': 0.8,
  'logos:webdriverio': 0.86,
  'devicon:babel': 0.76,
  'devicon:amazonwebservices': 0.72,
  'devicon:cosmosdb-wordmark': 0.7,
};
const enamel = '#f1efe9';

/** A logo as an image for a dark disc: near-black parts are redrawn light */
function logoImage(collections: IconifyJSON[], icon: string) {
  const svg = iconSvg(collections, icon, enamel, 256);
  if (!svg) return Promise.resolve(null);
  const ink = darkInks[icon];
  const legible =
    ink === undefined
      ? svg
      : ink === null
        ? svg.replace('<svg ', `<svg fill="${enamel}" `)
        : svg.replaceAll(ink, enamel);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(legible)}`;
  return image.decode().then(
    () => image,
    () => null
  );
}

/** Every logo on one sheet, clear around the art (the disc's metal shows there) */
async function drawAtlas(collections: IconifyJSON[], discs: Disc[], cell: number) {
  const canvas = document.createElement('canvas');
  canvas.width = columns * cell;
  canvas.height = Math.ceil(discs.length / columns) * cell;
  const ctx = canvas.getContext('2d');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const images = await Promise.all(discs.map(({ skill }) => logoImage(collections, skill.icon)));
  if (!ctx) return texture;
  images.forEach((image, i) => {
    const x = (i % columns) * cell;
    const y = Math.floor(i / columns) * cell;
    if (image) {
      const size = cell * (wordmarks[discs[i].skill.icon] ?? 0.6);
      const pad = (cell - size) / 2;
      ctx.drawImage(image, x + pad, y + pad, size, size);
      return;
    }
    ctx.fillStyle = enamel;
    ctx.font = `600 ${cell * 0.3}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(discs[i].skill.name.slice(0, 2), x + cell / 2, y + cell / 2);
  });
  return texture;
}

/* ----------------------------------- Discs ----------------------------------- */

/** Radius of a disc's inlaid face, as a share of the disc */
const faceRadius = 0.84;

/** A coin, radius 1, facing +Z: flat inlaid face, raised rim, chamfered edge */
function coinGeometry(count: number) {
  const profile = [
    [0, -0.1],
    [0.93, -0.1],
    [1, -0.04],
    [1, 0.07],
    [0.965, 0.11],
    [0.9, 0.11],
    [0.875, 0.085],
    [faceRadius, 0.08],
    [0, 0.08],
  ].map(([r, y]) => new Vector2(r, y));
  const geometry = new LatheGeometry(profile, 56).rotateX(Math.PI / 2);
  const each = (value: (i: number) => number) =>
    new InstancedBufferAttribute(
      Float32Array.from({ length: count }, (_, i) => value(i)),
      1
    );
  geometry.setAttribute(
    'aCell',
    each((i) => i)
  );
  geometry.setAttribute(
    'aShow',
    each(() => 1)
  );
  geometry.setAttribute(
    'aLit',
    each(() => 1)
  );
  return geometry;
}

interface DiscUniforms {
  uAtlas: { value: Texture | null };
  uRows: { value: number };
  uToSun: { value: Vector3 };
  /** The giant: centre and radius, in the world */
  uGiant: { value: Vector4 };
}

function createDiscMaterial(rows: number) {
  const uniforms: DiscUniforms = {
    uAtlas: { value: null },
    uRows: { value: rows },
    uToSun: { value: sunDirection },
    uGiant: { value: new Vector4(0, 0, 0, 0) },
  };
  const material = new MeshStandardMaterial({
    color: '#2a2c33',
    metalness: 1,
    roughness: 0.4,
    transparent: true,
    // They ride tens of units off, where the fog would have them half gone
    fog: false,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace(
      'void main() {',
      /* glsl */ `
        attribute float aCell, aShow, aLit;
        varying vec3 vCoin, vPlace, vRound;
        varying float vCell, vShow, vLit;
        void main() {
          vCoin = position;
          vCell = aCell;
          vShow = aShow;
          vLit = aLit;
          mat3 turnedBy = mat3(viewMatrix) * mat3(modelMatrix) * mat3(instanceMatrix);
          vRound = turnedBy * vec3(-position.y, position.x, 0.0);
          vPlace = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`
    );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        /* glsl */ `
        uniform sampler2D uAtlas;
        uniform float uRows;
        uniform vec3 uToSun;
        uniform vec4 uGiant;
        varying vec3 vCoin, vPlace, vRound;
        varying float vCell, vShow, vLit;
        void main() {
          float across = length(vCoin.xy);
          float face = vCoin.z > 0.0 ? 1.0 - smoothstep(${faceRadius - 0.01}, ${faceRadius}, across) : 0.0;
          vec2 spot = clamp(vCoin.xy / ${(faceRadius * 2).toFixed(3)} + 0.5, 0.004, 0.996);
          vec2 cell = vec2(mod(vCell + 0.5, ${columns}.0) - 0.5, floor((vCell + 0.5) / ${columns}.0));
          vec4 logo = texture2D(uAtlas, vec2(
            (cell.x + spot.x) / ${columns}.0,
            1.0 - (cell.y + 1.0 - spot.y) / uRows
          )) * face;
          // Full sun, or the giant is in the way
          vec3 fromGiant = vPlace - uGiant.xyz;
          float towards = dot(fromGiant, uToSun);
          float miss = length(fromGiant - uToSun * towards);
          float sunlit = towards > 0.0 ? 1.0 : smoothstep(0.985, 1.015, miss / uGiant.w);`
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // Bare rim, dark anodised face with a fine scribed line round it, enamel logo
        float rim = smoothstep(${faceRadius - 0.004}, ${faceRadius + 0.02}, across);
        float hair = max(0.007, fwidth(across) * 0.75);
        float scribe = face * (1.0 - smoothstep(0.0, hair * 2.0, abs(across - 0.785)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.6, 0.58), max(rim, scribe * 0.5));
        vec3 paint = logo.a > 0.001 ? logo.rgb / logo.a : vec3(0.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, paint, logo.a);
        diffuseColor.a *= vShow;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(0.46, 0.24, rim), 0.42, logo.a);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        /* glsl */ `#include <metalnessmap_fragment>
        metalnessFactor = 1.0 - logo.a;`
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= sunlit;
        reflectedLight.directSpecular *= sunlit;
        // Turned on a lathe: the sun draws out into a bow tie across the face
        vec3 sunSide = normalize((viewMatrix * vec4(uToSun, 0.0)).xyz);
        vec3 halfway = normalize(sunSide + normalize(vViewPosition));
        float groove = dot(normalize(vRound + 1e-5), halfway);
        float sheen = pow(clamp(1.0 - groove * groove, 0.0, 1.0), 90.0);
        sheen *= smoothstep(0.02, 0.3, across) * face * (1.0 - logo.a) * max(dot(normal, sunSide), 0.0);
        reflectedLight.directSpecular += vec3(1.0, 0.93, 0.88) * sheen * 0.5 * sunlit;
        // Enamel is pale and a little glossy: never lost entirely, even in the dark
        reflectedLight.indirectDiffuse += diffuseColor.rgb * logo.a * mix(0.14, 0.26, sunlit);`
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `outgoingLight *= vLit;
        #include <opaque_fragment>`
      );
  };
  material.customProgramCacheKey = () => 'skill-disc';
  return { material, uniforms };
}

/** The line through a lane's discs, lit while its category is being read */
const createWire = () =>
  new ShaderMaterial({
    uniforms: { ...lens, uColor: { value: new Color() }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${lensGlsl}
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity * lens());
      }
    `,
    transparent: true,
    depthWrite: false,
  });

function circleGeometry(radius: number) {
  const points: number[] = [];
  for (let i = 0; i < 256; i++) {
    const a = (i / 256) * Math.PI * 2;
    points.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return geometry;
}

/* ----------------------------------- Motion ----------------------------------- */

const spot = new Vector3();
const world = new Vector3();
const toCamera = new Vector3();
const facing = new Vector3();
const side = new Vector3();
const above = new Vector3();
const cameraUp = new Vector3();
const nudge = new Vector3();
const matrix = new Matrix4();
const scaled = new Vector3();
const turnedBack = new Quaternion();

/** Whether the giant's bulk is between the eye and a point (planet radii, its own space) */
function hiddenByGiant(eye: Vector3, point: Vector3) {
  nudge.subVectors(point, eye);
  const length = nudge.length();
  nudge.divideScalar(length);
  const along = -eye.dot(nudge);
  if (along <= 0 || along >= length) return false;
  return eye.lengthSq() - along * along < 1;
}

/**
 * How visible a disc should be where it is on screen: faded right down
 * while it is behind the page's heading block (worldStore.copy), and gone
 * behind the list on wide layouts
 */
function clearOfCopy(ndc: Vector3, wide: boolean) {
  // Stacked: the heading's block takes in the stage they fly in, and the list comes over it
  if (!wide) return 1 - 0.9 * readingShare();
  // Down the page, its whole column is copy
  const column = MathUtils.lerp(1, MathUtils.smoothstep(ndc.x, 0.2, 0.27), readingShare());
  const copy = worldStore.copy;
  if (copy.right <= copy.left) return column;
  const margin = 0.05;
  const dx = Math.max(copy.left - margin - ndc.x, ndc.x - copy.right - margin, 0);
  const dy = Math.max(copy.bottom - margin - ndc.y, ndc.y - copy.top - margin, 0);
  return column * MathUtils.lerp(0.06, 1, MathUtils.smoothstep(Math.hypot(dx, dy), 0, 0.08));
}

const shortest = (angle: number) =>
  MathUtils.euclideanModulo(angle + Math.PI, Math.PI * 2) - Math.PI;

/**
 * Where on a lane a skill named on the page should come to: in open space
 * on the page's right (over the station on phones), in front of the giant,
 * and no further round than it needs to go
 */
function showAngle(
  group: Group,
  eye: Vector3,
  camera: Camera,
  radius: number,
  height: number,
  from: number,
  wide: boolean
) {
  let best = from;
  let least = Infinity;
  for (let i = 0; i < 72; i++) {
    const angle = from + (i / 72) * Math.PI * 2;
    spot.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    if (hiddenByGiant(eye, spot)) continue;
    group.localToWorld(world.copy(spot)).project(camera);
    if (world.z > 1 || Math.abs(world.x) > 0.94 || Math.abs(world.y) > 0.82) continue;
    const away = Math.hypot(world.x - (wide ? 0.62 : 0.1), (world.y - (wide ? -0.05 : 0.45)) * 0.7);
    const cost = away + Math.abs(shortest(angle - from)) * 0.08;
    if (cost < least) {
      least = cost;
      best = angle;
    }
  }
  return best;
}

interface Step {
  swarm: Swarm;
  mesh: InstancedMesh;
  lines: (LineLoop | null)[];
  giant: Giant;
  uniforms: DiscUniforms;
  camera: Camera;
  /** The skill pointed at in the world itself */
  pointed: string | null;
  laneOf: number[];
  categories: string[];
  radius: number;
  wide: boolean;
  still: boolean;
  t: number;
  dt: number;
}

/**
 * Carries the discs round. They answer the page as well as the pointer: the
 * skill a row is hovered or focused for (worldStore.skillHover) comes round
 * into view and swells, and while a category is being read
 * (worldStore.skillCategory) its lane lights up and the others fall quiet.
 */
function stepSwarm(step: Step) {
  const { swarm, mesh, lines, giant, uniforms, camera, pointed, radius, still, t, dt } = step;
  const { group, materials } = giant;
  const eye = materials.planet.uniforms.uEye.value as Vector3;
  const sun = materials.planet.uniforms.uSun.value as Vector3;
  const ease = (from: number, to: number, rate: number) =>
    still ? to : MathUtils.damp(from, to, rate, dt);

  group.getWorldPosition(world);
  uniforms.uGiant.value.set(world.x, world.y, world.z, group.scale.x);
  // On whichever side of the rings the camera is, passing through the gap as it crosses
  const height = radius * 0.95 * MathUtils.clamp(eye.y / 0.2, -1, 1);

  const named = pointed ?? worldStore.skillHover;
  const reading = step.categories.indexOf(worldStore.skillCategory);
  const readingLane = reading >= 0 ? step.laneOf[reading] : -1;
  const chosen = named ? swarm.discs.findIndex((disc) => disc.skill.name === named) : -1;
  const chosenLane = chosen >= 0 ? swarm.discs[chosen].lane : -1;

  // Bring the skill named on the page round to where it can be seen
  if (worldStore.skillHover !== swarm.guided) {
    swarm.guided = worldStore.skillHover;
    if (swarm.guided && !pointed && chosen >= 0) {
      const now = swarm.discs[chosen].at + swarm.turn[chosenLane];
      const to = showAngle(group, eye, camera, lanes[chosenLane], height, now, step.wide);
      swarm.toGo[chosenLane] = shortest(to - now);
    }
  }
  for (let k = 0; k < lanes.length; k++) {
    const move = still ? swarm.toGo[k] : swarm.toGo[k] * (1 - Math.exp(-2.8 * dt));
    swarm.toGo[k] -= move;
    // Kepler's way: the inner lanes go round faster. A lane holds still to be read or clicked
    const drift = still || k === chosenLane ? 0 : 0.034 / lanes[k] ** 1.5;
    swarm.turn[k] += move - drift * dt;
    const line = lines[k];
    if (line) {
      const { uOpacity } = (line.material as ShaderMaterial).uniforms;
      uOpacity.value = ease(uOpacity.value, k === readingLane || k === chosenLane ? 0.5 : 0, 5);
      line.visible = uOpacity.value > 0.01;
      line.position.y = height;
    }
    const lane = materials.rings.uniforms.uLanes.value[k] as Vector4;
    const count = Math.max(swarm.counts[k], 1);
    lane.set(
      lanes[k],
      swarm.turn[k],
      (Math.PI * 2) / count,
      swarm.counts[k] && eye.y > 0 ? radius : 0
    );
  }
  materials.rings.uniforms.uLift.value = Math.max(height, 0);

  cameraUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  group.getWorldQuaternion(turnedBack).invert();
  cameraUp.applyQuaternion(turnedBack);

  const show = mesh.geometry.getAttribute('aShow') as InstancedBufferAttribute;
  const lit = mesh.geometry.getAttribute('aLit') as InstancedBufferAttribute;
  swarm.discs.forEach((disc, i) => {
    const angle = disc.at + swarm.turn[disc.lane];
    const reach = lanes[disc.lane];
    const forward = i === chosen;
    swarm.size[i] = ease(swarm.size[i], forward ? 1.75 : 1, 8);
    spot.set(
      Math.cos(angle) * reach,
      height * (forward ? 1.5 : 1) + (still ? 0 : Math.sin(t * 0.5 + i * 2.4) * radius * 0.08),
      Math.sin(angle) * reach
    );
    // Half turned to us and half to the sun, rocking a little, so each glints in its own time
    toCamera.subVectors(eye, spot).normalize();
    facing
      .copy(toCamera)
      .multiplyScalar(forward ? 1.5 : 0.95)
      .addScaledVector(sun, 0.62);
    const rock = still ? 0 : t * 0.35;
    facing.x += Math.sin(rock + i * 1.7) * 0.11;
    facing.y += Math.cos(rock * 0.8 + i * 2.9) * 0.09;
    facing.normalize();
    side.crossVectors(cameraUp, facing).normalize();
    above.crossVectors(facing, side);
    matrix.makeBasis(side, above, facing);
    matrix.scale(scaled.setScalar(radius * swarm.size[i]));
    matrix.setPosition(spot);
    mesh.setMatrixAt(i, matrix);

    group.localToWorld(world.copy(spot)).project(camera);
    show.setX(i, ease(show.getX(i), clearOfCopy(world, step.wide), 8));
    const quiet = readingLane >= 0 && readingLane !== disc.lane && !forward;
    lit.setX(i, ease(lit.getX(i), forward ? 1.35 : quiet ? 0.42 : 1, 6));
  });
  mesh.instanceMatrix.needsUpdate = true;
  show.needsUpdate = lit.needsUpdate = true;
}

/** The discs and their lanes' lines: goes inside the giant's group (planet radii, rings in y = 0) */
export function SkillDiscs({
  theme,
  skills,
  categories,
  giantRef,
}: {
  theme: WorldTheme;
  skills: SkillIcon[];
  categories: string[];
  giantRef: RefObject<Giant | null>;
}) {
  const lite = useLite();
  const wide = useWide();
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const still = useThree((s) => s.frameloop === 'demand');
  const track = useWarmupTask();
  const collections = useIconCollections();
  const meshRef = useRef<InstancedMesh>(null);
  const linesRef = useRef<(LineLoop | null)[]>([]);
  const pointedRef = useRef<string | null>(null);
  const { swarm, laneOf } = useMemo(() => buildSwarm(skills, categories), [skills, categories]);
  const count = swarm.discs.length;
  const geometry = useMemo(() => coinGeometry(count), [count]);
  const { material, uniforms } = useMemo(
    () => createDiscMaterial(Math.ceil(count / columns)),
    [count]
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  const circles = useMemo(() => lanes.map(circleGeometry), []);
  const wires = useMemo(() => lanes.map(createWire), []);
  useEffect(
    () => () => {
      circles.forEach((circle) => circle.dispose());
      wires.forEach((wire) => wire.dispose());
    },
    [circles, wires]
  );
  useLayoutEffect(() => tintWires(wires, theme), [wires, theme]);

  // Every logo, drawn once the icon bundle is in: the discs show once it is on the GPU
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (!collections) return;
    let sheet: Texture | null = null;
    let gone = false;
    track(
      drawAtlas(collections, swarm.discs, lite ? 128 : 192).then(async (texture) => {
        sheet = texture;
        await queueUpload(gl, texture);
        if (gone) return texture.dispose();
        wearAtlas(uniforms, texture);
        setDrawn(true);
        invalidate();
      })
    );
    return () => {
      gone = true;
      sheet?.dispose();
    };
  }, [collections, swarm, lite, gl, uniforms, track, invalidate]);

  // Drawn on demand, nothing repaints when a row is pointed at: ask
  useEffect(() => {
    if (!still) return;
    const events = ['pointerover', 'pointerout', 'focusin', 'focusout'];
    events.forEach((event) => document.addEventListener(event, repaint, { passive: true }));
    // The page notes what is pointed at in listeners of its own: a frame later it has
    function repaint() {
      requestAnimationFrame(() => invalidate());
    }
    return () => events.forEach((event) => document.removeEventListener(event, repaint));
  }, [still, invalidate]);

  // One stable tooltip per skill (the tooltip store compares by identity)
  const tips = useMemo(
    () => swarm.discs.map(({ skill }) => ({ label: skill.name, sub: 'Click for the evidence' })),
    [swarm]
  );

  useFrame(({ camera, clock }, delta) => {
    const mesh = meshRef.current;
    const giant = giantRef.current;
    if (!mesh || !giant || !giant.group.visible) return;
    stepSwarm({
      swarm,
      mesh,
      lines: linesRef.current,
      giant,
      uniforms,
      camera,
      pointed: pointedRef.current,
      laneOf,
      categories,
      radius: wide ? 0.047 : 0.07,
      wide,
      still,
      t: still ? 0 : clock.elapsedTime,
      dt: Math.min(delta, 0.05),
    });
  });

  const point = (index: number | undefined) => {
    const name = index === undefined ? null : swarm.discs[index].skill.name;
    if (pointedRef.current === name) return;
    if (!pointedRef.current && name) setWorldHover(true);
    if (pointedRef.current && !name) setWorldHover(false);
    pointedRef.current = name;
    worldTip.set(index === undefined ? null : tips[index]);
    if (still) invalidate();
  };

  return (
    <>
      <instancedMesh
        ref={meshRef}
        key={count}
        args={[geometry, material, count]}
        visible={drawn}
        renderOrder={2}
        frustumCulled={false}
        boundingSphere={reach}
        onPointerMove={(e) => {
          e.stopPropagation();
          point(e.instanceId);
        }}
        onPointerOut={() => point(undefined)}
        onClick={(e) => {
          e.stopPropagation();
          spawnPing(e.point);
          if (e.instanceId !== undefined)
            focusOnPage(`skill:${swarm.discs[e.instanceId].skill.name}`);
        }}
      />
      {/* The giant's bulk stops the pointer reaching discs behind it */}
      <mesh visible={false} onPointerMove={(e) => e.stopPropagation()}>
        <sphereGeometry args={[1, 24, 16]} />
      </mesh>
      {circles.map((circle, k) => (
        <lineLoop
          key={k}
          ref={(line) => {
            linesRef.current[k] = line;
          }}
          geometry={circle}
          material={wires[k]}
          renderOrder={2}
          visible={false}
        />
      ))}
    </>
  );
}

/** Everywhere the discs go (the raycaster checks this first) */
const reach = new Sphere(new Vector3(), 2.4);

function wearAtlas(uniforms: DiscUniforms, texture: Texture) {
  uniforms.uAtlas.value = texture;
}

const wireColours: Record<WorldTheme, Color> = {
  dark: new Color('#ffe3d6').multiplyScalar(1.1),
  light: new Color('#6b2a3f'),
};
function tintWires(wires: ShaderMaterial[], theme: WorldTheme) {
  wires.forEach((wire) => wire.uniforms.uColor.value.copy(wireColours[theme]));
}
