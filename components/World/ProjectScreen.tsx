'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BufferAttribute,
  BoxGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  MathUtils,
  MeshBasicMaterial,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
  Vector4,
} from 'three';

import { bloomMaskLayer, maskBloom } from './bloomMask';
import { grades } from './Effects';
import { assemble, finishes, hardwareMaterials, piece } from './hardware';
import { iconSvg, useIconCollections } from './icons';
import { drawProjectArt } from './screenArt';
import { ScreenShots } from './screenShots';
import { palettes, setUniform } from './utils';
import { setWorldHover, worldTip } from './worldStore';

import type { Ref } from 'react';
import type { Mesh, Texture, WebGLRenderer } from 'three';
import type { Fit, ScreenProject } from './screenShots';
import type { GroupProps } from './types';
import type { WorldTheme } from './utils';

/* ------------------------------------------------------------------
   A project's screen: a real display in a machined housing, showing the
   project's own screenshots at their own colours. It loads, sharpens and
   plays them itself, keeps itself out of the bloom, and takes the pointer.
   Whatever holds it (the projects yard, the home page) places it like any
   group and says through a ScreenDrive how it is being looked at.
   ------------------------------------------------------------------ */

/** The display's size in world units, before any scaling */
export const screenSize = { width: 2.08, height: 1.3 };
export const screenAspect = screenSize.width / screenSize.height;
/** The display's corner radius, as a share of its height */
export const screenCorner = 0.045;
/** How far the housing reaches past the display, and its depth behind it (world units) */
export const housing = { lip: 0.024, depth: 0.075, front: 0.014 };

/**
 * How a screen is being looked at. A plain object its owner writes to (in a
 * frame callback, if it changes with the camera); the screen reads it every
 * frame, so nothing re-renders. The defaults suit a screen in plain view
 */
export interface ScreenDrive {
  /** Being read: its shots play, each from the top of its page. Off, it rests at the top of its first */
  live: boolean;
  /**
   * 0..1: how far down its first shot's page to be, for an owner that scrolls
   * it (it glides there in about 0.15s, and never moves on to another shot).
   * -1 leaves it to play itself. With reduced motion the canvas only draws
   * when asked to, so ask for a frame after changing it
   */
  scrub: number;
  /** How far its backlight is turned down behind another, 0 at full brightness .. 1 nearly dark */
  dim: number;
  /** Switched on; it lights up and goes dark over about half a second */
  power: boolean;
  /** 0..1: the display goes black, as a live site is laid over it */
  site: number;
  /** How wide it will be on the canvas in pixels, for sharp copies of its shots; 0 for none */
  sharp: number;
  /** Whose sharp copies load first, lowest number first */
  priority: number;
  /** Written by the screen: the pointer is over it */
  hovered: boolean;
}

export const createScreenDrive = (drive: Partial<ScreenDrive> = {}): ScreenDrive => ({
  live: false,
  scrub: -1,
  dim: 0,
  power: true,
  site: 0,
  sharp: 0,
  priority: 0,
  hovered: false,
  ...drive,
});

/* ---------------------------------- Playing its shots ---------------------------------- */

/** Seconds a shot that fits its screen stays up, and the crossfade between shots */
const holdTime = 4.5;
const fadeTime = 0.8;
/** A full page rests at its top, pans down at a reading pace and rests at the end (seconds, screens a second) */
const topHold = 1.8;
const endHold = 1.3;
const panPace = 0.42;
const panTimes = [3.5, 15] as const;
/** How quickly a scrubbed page follows: 95% of the way in 0.15 seconds */
const scrubRate = 20;
/** Longest a crossfade waits for the next shot's sharp copy before using its working copy */
const sharpWait = 3;
/** Seconds after it stops being read that a screen goes back to its first shot */
const resetAfter = 1.4;

/** Frame-rate independent exponential approach */
const approach = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

/** Constant pace with soft ends: a pan that starts and stops like a hand on a trackpad */
function panEase(x: number) {
  const soft = 0.12;
  const pace = 1 / (1 - soft);
  if (x < soft) return (pace * x * x) / (2 * soft);
  if (x > 1 - soft) return 1 - (pace * (1 - x) * (1 - x)) / (2 * soft);
  return pace * (x - soft / 2);
}

/** How many screens tall a full-page capture is at full width; 1 for a shot that fits */
function screensTall(texture: Texture) {
  if ((texture.userData.fit as Fit) !== 'page') return 1;
  const { width, height } = texture.image as { width: number; height: number };
  return Math.max(1, (height / Math.max(width, 1)) * screenAspect);
}

const panTime = (texture: Texture) =>
  MathUtils.clamp((screensTall(texture) - 1) / panPace, panTimes[0], panTimes[1]);

/** How long a shot is up for, once it has faded in */
const showTime = (texture: Texture) =>
  screensTall(texture) > 1 ? topHold + panTime(texture) + endHold : holdTime;

/** How far down its page a shot is, 0..1, `s` seconds after it went up. An only shot glides back up and goes again */
function panAt(texture: Texture, s: number, alone: boolean) {
  if (screensTall(texture) <= 1) return 0;
  const down = panTime(texture);
  if (!alone) return panEase(MathUtils.clamp((s - topHold) / down, 0, 1));
  const back = 1.8;
  const at = s % (topHold + down + endHold + back);
  if (at < topHold + down + endHold) return panEase(MathUtils.clamp((at - topHold) / down, 0, 1));
  return 1 - MathUtils.smootherstep((at - topHold - down - endHold) / back, 0, 1);
}

/**
 * A logo's plate, as in the project gallery: inset 18% / 24% of the screen,
 * the logo padded inside it by 8% / 6% of the plate's width
 */
const logoPlate = { inset: [0.18, 0.24], padding: [0.08, 0.06] };

/**
 * Writes where a shot sits on its screen (`rect`: bottom-left corner and
 * size, in the screen's UV) and returns how it is framed (uPlate). As in the
 * project gallery: full-page captures fill the width, `pan` of the way down
 * them, logos sit on a white plate, and the rest fit whole, never stretched.
 * One a little wider than the screen hangs from the top, and its last row
 * runs on below it, as a page shorter than its window does
 */
function frameShot(rect: Vector4, texture: Texture, pan: number) {
  const { width, height } = texture.image as { width: number; height: number };
  const aspect = width / Math.max(height, 1);
  const fit = texture.userData.fit as Fit;
  const tall = screensTall(texture);
  if (tall > 1) {
    rect.set(0, (1 - pan) * (1 - tall), 1, tall);
    return 0;
  }
  // The box it fits in, in units of the screen's height
  let [x, y, w, h] = [0, 0, screenAspect, 1];
  if (fit === 'logo') {
    const [insetX, insetY] = logoPlate.inset;
    w = screenAspect * (1 - 2 * insetX);
    h = 1 - 2 * insetY;
    const padX = logoPlate.padding[0] * w;
    const padY = logoPlate.padding[1] * w;
    x = screenAspect * insetX + padX;
    y = insetY + padY;
    w -= 2 * padX;
    h -= 2 * padY;
  }
  const fitW = Math.min(w, h * aspect);
  const fitH = fitW / aspect;
  if (fit === 'whole' && aspect > screenAspect) {
    rect.set(0, 1 - fitH, 1, fitH);
    return -1;
  }
  rect.set((x + (w - fitW) / 2) / screenAspect, y + (h - fitH) / 2, fitW / screenAspect, fitH);
  return fit === 'logo' ? 1 : 0;
}

/** Where a screen is in playing its shots (its own clock: demand frames can be seconds apart) */
interface Playback {
  time: number;
  shotAt: number;
  fadeAt: number;
  restedAt: number;
  pan: number;
  live: boolean;
  /** Display brightness, 0 off .. 1 on */
  power: number;
  dim: number;
  hover: number;
}

/**
 * Runs one screen's shots for a frame. While it is being read each shot
 * starts at the top of its page, pans down it, and crossfades to the next;
 * otherwise it settles back at the top of the first. `still` (reduced
 * motion) holds the first shot's top
 */
function play(
  material: ShaderMaterial,
  shots: ScreenShots,
  at: Playback,
  drive: ScreenDrive,
  still: boolean,
  dt: number
) {
  // Scrubbed, its owner's scroll says where on the first page it is
  const scrubbed = drive.scrub >= 0;
  const live = !still && !scrubbed && (drive.live || drive.hovered) && drive.site < 0.01;
  if (live !== at.live) {
    at.live = live;
    at.shotAt = at.time;
    at.restedAt = at.time;
  }
  const alone = shots.count < 2;
  const current = shots.copy(shots.index);

  if (shots.next >= 0) {
    const incoming = shots.copy(shots.next);
    if (!incoming) return;
    const mix = Math.min((at.time - at.fadeAt) / fadeTime, 1);
    const from = scrubbed ? drive.scrub : 0;
    setUniform(material, 'uPlateB', frameShot(material.uniforms.uRectB.value, incoming, from));
    setUniform(material, 'uMix', mix * mix * (3 - 2 * mix));
    if (mix < 1) return;
    shots.index = shots.next;
    shots.next = -1;
    at.pan = from;
    at.shotAt = at.time;
    at.restedAt = at.time;
    setUniform(material, 'uMap', incoming);
    (material.uniforms.uRect.value as Vector4).copy(material.uniforms.uRectB.value);
    setUniform(material, 'uPlate', material.uniforms.uPlateB.value);
    setUniform(material, 'uMix', 0);
    return;
  }
  if (!current) return;

  const shown = at.time - at.shotAt;
  const target = scrubbed ? Math.min(drive.scrub, 1) : live ? panAt(current, shown, alone) : 0;
  // Eased, so a screen left part way down its page glides back up rather than jumping
  const rate = scrubbed ? scrubRate : live ? 9 : 3;
  at.pan = still ? target : approach(at.pan, target, rate, dt);
  setUniform(material, 'uPlate', frameShot(material.uniforms.uRect.value, current, at.pan));
  if (alone || (still && !scrubbed)) return;

  let upcoming = -1;
  if (live) {
    const next = (shots.index + 1) % shots.count;
    shots.load(next);
    const over = shown - showTime(current);
    const sharp = drive.sharp <= 0 || shots.sharpReady(next) || over > sharpWait;
    if (over > 0 && shots.ready(next) && sharp) upcoming = next;
  } else if (shots.index !== 0 && (scrubbed || at.time - at.restedAt > resetAfter)) upcoming = 0;
  if (upcoming < 0) return;
  shots.next = upcoming;
  at.fadeAt = at.time;
  setUniform(material, 'uMapB', shots.copy(upcoming));
}

/* ------------------------------------- The display ------------------------------------- */

const displayVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const displayFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uMapB;
  uniform float uHasMap;
  uniform float uMix;
  // Where each shot sits on the screen (UV): xy its bottom-left corner, zw its size
  uniform vec4 uRect;
  uniform vec4 uRectB;
  // 1 for a logo, which sits on a white plate; -1 for a shot that runs on below its end
  uniform float uPlate;
  uniform float uPlateB;
  uniform float uPower;
  uniform float uLight;
  uniform float uSite;
  // The lens it is seen through: the tone curve's knee, the vignette's darkness and offset
  uniform vec3 uLens;
  uniform vec2 uResolution;
  varying vec2 vUv;

  const float aspect = ${screenAspect.toFixed(4)};

  float roundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  // A shot framed the way the project gallery frames it: the shot in its
  // rect (a logo over its white plate), and around it a heavily blurred
  // copy of it, like the gallery's ambient glow
  vec3 shot(sampler2D map, vec4 rect, float plate) {
    vec2 uv = (vUv - rect.xy) / rect.zw;
    // Read a little sharper than the mip chain would have it: this is text
    vec4 img = texture2D(map, clamp(uv, 0.0, 1.0), -0.6);
    if (plate < -0.5) return uv.y < 0.0 ? texture2D(map, vec2(uv.x, 0.004), 2.0).rgb : img.rgb;
    vec4 haze = texture2D(map, vUv, 6.0);
    vec3 back = mix(vec3(0.012, 0.014, 0.02), haze.rgb, 0.5 * haze.a);
    if (plate > 0.5) {
      vec2 extent = vec2(${(0.5 - logoPlate.inset[0]).toFixed(3)}, ${(0.5 - logoPlate.inset[1]).toFixed(3)});
      float d = roundedBox((vUv - 0.5) * vec2(aspect, 1.0), extent * vec2(aspect, 1.0), 0.04);
      back = mix(back, vec3(1.0), 0.94 * step(d, 0.0));
    }
    vec2 inside = step(0.0, uv) * step(uv, vec2(1.0));
    return mix(back, img.rgb, img.a * inside.x * inside.y);
  }

  // The picture is graded after it is drawn: highlights roll off and the
  // corners darken. That is right for the world and wrong for a page of
  // someone's work, so the display gives back beforehand what the lens will
  // take, and a white page comes out white. Only near-white may go past 1,
  // where the tone curve bleeds colour towards white
  vec3 throughLens(vec3 c) {
    float knee = uLens.x;
    float far = distance(gl_FragCoord.xy / uResolution, vec2(0.5)) * (uLens.y + uLens.z);
    float corner = 1.0 - smoothstep(uLens.z * 0.799, 0.8, far);
    c /= max(corner, 0.3);
    float peak = max(max(c.r, c.g), c.b);
    if (peak <= knee) return c;
    float room = 1.0 - knee;
    float white = min(min(c.r, c.g), c.b) / peak;
    float most = mix(0.63, 0.985, smoothstep(0.75, 0.95, white));
    float share = min((peak - knee) / room, most);
    return c * (knee - room * log(1.0 - share)) / peak;
  }

  void main() {
    vec3 img = uHasMap > 0.5 ? shot(uMap, uRect, uPlate) : vec3(0.004, 0.005, 0.008);
    if (uMix > 0.0) img = mix(img, shot(uMapB, uRectB, uPlateB), uMix);

    // Lighting up, the picture opens from a bright line across the middle
    float off = 1.0 - uPower;
    float line = abs(vUv.y - 0.5) * 2.0;
    float open = 1.0 - smoothstep(uPower * 1.25 - 0.25, uPower * 1.25, line);
    float flare = off * uPower * 4.0 * exp(-line * line * 220.0 * (0.15 + uPower));
    vec3 col = img * open * uLight * (1.0 - uSite) + vec3(0.75, 0.86, 1.0) * flare * 0.8;

    // Glass that is off is not quite black; the dark margin panels have round their picture
    col = max(col, vec3(0.0025, 0.003, 0.0045));
    float d = roundedBox((vUv - 0.5) * vec2(aspect, 1.0), vec2(aspect, 1.0) * 0.5, ${screenCorner.toFixed(3)});
    col *= 1.0 - 0.94 * smoothstep(-0.009, -0.006, d);
    gl_FragColor = vec4(throughLens(col), 1.0);
  }
`;

/** The lens every display looks through, and the canvas it lands on: shared, so a change is one write */
const lens = {
  uLens: { value: new Vector3(grades.dark.knee, palettes.dark.vignette, 0.28) },
  uResolution: { value: new Vector2(1, 1) },
};

/** Matches the displays to the theme's grade (Effects) */
function setLens(theme: WorldTheme) {
  lens.uLens.value.set(grades[theme].knee, palettes[theme].vignette, 0.28);
}
const followCanvas = (gl: WebGLRenderer) => gl.getDrawingBufferSize(lens.uResolution.value);

function createDisplay() {
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: null },
      uMapB: { value: null },
      uHasMap: { value: 0 },
      uMix: { value: 0 },
      uRect: { value: new Vector4(0, 0, 1, 1) },
      uRectB: { value: new Vector4(0, 0, 1, 1) },
      uPlate: { value: 0 },
      uPlateB: { value: 0 },
      uPower: { value: 0 },
      uLight: { value: 1 },
      uSite: { value: 0 },
      ...lens,
    },
    vertexShader: displayVertex,
    fragmentShader: displayFragment,
  });
}

/* ------------------------------------- The housing ------------------------------------- */

/** A rounded rectangle, centred */
function roundedRect(width: number, height: number, radius: number) {
  const x = width / 2 - radius;
  const y = height / 2 - radius;
  const shape = new Shape();
  shape.absarc(x, y, radius, 0, Math.PI / 2);
  shape.absarc(-x, y, radius, Math.PI / 2, Math.PI);
  shape.absarc(-x, -y, radius, Math.PI, Math.PI * 1.5);
  shape.absarc(x, -y, radius, Math.PI * 1.5, Math.PI * 2);
  shape.closePath();
  return shape;
}

/** The display's face, its UVs spanning the whole screen */
function displayGeometry() {
  const { width, height } = screenSize;
  const geometry = new ShapeGeometry(roundedRect(width, height, screenCorner * height), 14);
  const position = geometry.attributes.position;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = position.getX(i) / width + 0.5;
    uv[i * 2 + 1] = position.getY(i) / height + 0.5;
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}

/** The lamp's place on the housing: low on its right-hand side */
const lampAt = { x: screenSize.width / 2 - 0.1, y: -screenSize.height / 2 - housing.lip / 2 };

/** A thin machined frame with chamfered edges, a ribbed back and the lamp's seat */
function housingGeometry() {
  const { width, height } = screenSize;
  const { lip, depth, front } = housing;
  const radius = screenCorner * height;
  const chamfer = 0.007;
  const outer = roundedRect(
    width + 2 * (lip - chamfer),
    height + 2 * (lip - chamfer),
    radius + lip - chamfer
  );
  // The opening is a hair smaller than the display, so no gap ever shows
  const inner = 0.004 - chamfer;
  outer.holes.push(roundedRect(width - 2 * inner, height - 2 * inner, radius - inner));
  const frame = new ExtrudeGeometry(outer, {
    depth: depth + front - 2 * chamfer,
    bevelEnabled: true,
    bevelThickness: chamfer,
    bevelSize: chamfer,
    bevelSegments: 3,
    curveSegments: 12,
  });
  frame.translate(0, 0, -depth + chamfer);
  const parts = [piece(frame, finishes.titanium, [1, 1])];
  parts.push(
    piece(
      new BoxGeometry(width * 0.99, height * 0.99, depth * 0.7).translate(0, 0, -depth * 0.55),
      finishes.black,
      [2, 1.3]
    )
  );
  // Cooling fins and stiffeners across the back
  for (let i = 0; i < 9; i++)
    parts.push(
      piece(
        new BoxGeometry(0.018, height * 0.72, 0.03).translate((i - 4) * 0.19, 0, -depth - 0.012),
        finishes.alloy,
        [0.05, 1]
      )
    );
  parts.push(
    piece(
      new CylinderGeometry(0.0125, 0.0125, 0.006, 24)
        .rotateX(Math.PI / 2)
        .translate(lampAt.x, lampAt.y, front),
      finishes.black,
      [0.05, 0.05]
    )
  );
  return assemble(parts);
}

function buildParts() {
  return {
    display: displayGeometry(),
    housing: housingGeometry(),
    lamp: new CylinderGeometry(0.0075, 0.0075, 0.004, 20).rotateX(Math.PI / 2),
  };
}
let shared: ReturnType<typeof buildParts> | null = null;
/** Every screen's geometry, made on first use */
function screenParts() {
  shared ??= buildParts();
  return shared;
}

const lampColours = {
  off: new Color('#0a0c10'),
  standby: new Color('#5a3a14'),
  on: new Color('#d6ecff').multiplyScalar(1.6),
  site: new Color('#6dffa8').multiplyScalar(1.8),
};

/** Keeps the display out of bloom, so it shows at its own brightness */
function DisplayMask() {
  const ref = useRef<Mesh>(null);
  useEffect(() => (ref.current ? maskBloom(ref.current) : undefined), []);
  return <mesh ref={ref} geometry={screenParts().display} layers={bloomMaskLayer} />;
}

/** Whether a group will be drawn: it and everything above it visible */
function shown(group: Group | null) {
  if (!group) return false;
  for (let node: Group['parent'] = group; node; node = node.parent) if (!node.visible) return false;
  return true;
}

function setHovered(drive: ScreenDrive, on: boolean) {
  drive.hovered = on;
  setWorldHover(on);
}

export interface ProjectScreenProps extends Omit<GroupProps, 'children' | 'ref'> {
  /** Its group, to place it from a frame callback */
  ref?: Ref<Group>;
  /** The project it shows (WorldContent's slice of content.json) */
  project: ScreenProject;
  /** Which of the art's colour pairs a project without screenshots gets */
  tone?: number;
  theme: WorldTheme;
  /** How it is being looked at; keep the same object, and write to it */
  drive: ScreenDrive;
  /** What a click does; without it the screen ignores the pointer */
  onOpen?: (point: Vector3) => void;
  /** Second line of the label that follows the pointer over it */
  hint?: string;
}

/**
 * One project's screen. The display faces +Z, centred on the group's origin
 * and `screenSize` big, with its housing round and behind it
 */
export function ProjectScreen({
  ref,
  project,
  tone = 0,
  theme,
  drive,
  onOpen,
  hint = 'Click to open the project',
  ...props
}: ProjectScreenProps) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  // On-demand rendering (reduced motion) snaps instead of easing
  const still = useThree((s) => s.frameloop === 'demand');
  const innerRef = useRef<Group>(null);
  const parts = screenParts();

  const [material, lamp] = useMemo(
    () => [createDisplay(), new MeshBasicMaterial({ color: lampColours.off })],
    []
  );
  const shots = useMemo(
    () => new ScreenShots(gl, project, material, invalidate),
    [gl, project, material, invalidate]
  );
  useEffect(() => {
    shots.start();
    return () => shots.stop();
  }, [shots]);
  useEffect(
    () => () => {
      material.dispose();
      lamp.dispose();
    },
    [material, lamp]
  );
  useEffect(() => setLens(theme), [theme]);

  // A project with no screenshots shows its art, drawn once the icons are in
  const icons = useIconCollections();
  useEffect(() => {
    if (!icons || project.images.length) return;
    const svg = iconSvg(icons, project.icon || 'ph:code-bold', '#ffffff', 256);
    shots.placeholder(drawProjectArt(svg, tone, screenAspect));
  }, [icons, project, tone, shots]);

  const playback = useRef<Playback>({
    time: 0,
    shotAt: 0,
    fadeAt: 0,
    restedAt: 0,
    pan: 0,
    live: false,
    power: 0,
    dim: 0,
    hover: 0,
  });

  useFrame((_, delta) => {
    if (!shown(innerRef.current)) return;
    const at = playback.current;
    const dt = Math.min(delta, 0.05);
    at.time += dt;
    followCanvas(gl);
    if (drive.sharp > 0) shots.sharpen(drive.sharp, drive.priority, drive.live && drive.scrub < 0);
    play(material, shots, at, drive, still, dt);
    const lit = drive.power && shots.copy(shots.index) ? 1 : 0;
    at.power = still ? lit : MathUtils.clamp(at.power + (lit ? dt / 0.55 : -dt / 0.25), 0, 1);
    at.dim = still ? drive.dim : approach(at.dim, drive.dim, 6, dt);
    at.hover = still ? 0 : approach(at.hover, drive.hovered ? 1 : 0, 8, dt);
    setUniform(material, 'uPower', at.power);
    setUniform(material, 'uSite', drive.site);
    // A screen that recedes turns its backlight down; pointed at, it comes back up
    setUniform(material, 'uLight', 1 - 0.86 * at.dim * (1 - at.hover));
    lamp.color
      .copy(lampColours.standby)
      .lerp(lampColours.on, at.power * (1 - 0.7 * at.dim))
      .lerp(lampColours.site, drive.site);
  });

  const tip = useMemo(() => ({ label: project.title.trim(), sub: hint }), [project.title, hint]);
  const leave = () => {
    if (!drive.hovered) return;
    setHovered(drive, false);
    if (worldTip.get() === tip) worldTip.set(null);
  };
  const pointer = onOpen && {
    onPointerOver: (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      if (drive.hovered) return;
      setHovered(drive, true);
      worldTip.set(tip);
    },
    onPointerOut: leave,
    onClick: (e: { stopPropagation: () => void; point: Vector3 }) => {
      e.stopPropagation();
      onOpen(e.point);
    },
  };

  return (
    <group ref={ref} {...props} dispose={null}>
      <group ref={innerRef}>
        <mesh geometry={parts.display} material={material} {...pointer} />
        <DisplayMask />
        <mesh
          geometry={parts.housing}
          material={hardwareMaterials().metal}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={parts.lamp}
          material={lamp}
          position={[lampAt.x, lampAt.y, housing.front + 0.003]}
        />
      </group>
    </group>
  );
}
