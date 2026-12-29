import {
  Bone,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Euler,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { letterH, letterL, markHeight, markWidth, ring } from 'components/BrandMark/markGeometry';

import type { Object3D, Texture } from 'three';

/* ------------------------------------------------------------------
   The astronaut's acting. The model (public/static/models/heroes) is one
   suit on a 28-bone skeleton in an A-pose; everything it does comes from
   here. A pose is written as where each limb points, in the model's own
   space (+X its left, +Y up, +Z the way it faces), and solved into bone
   rotations once, when the model loads. Each frame blends two poses and
   lays small movements on top: breath, weightless legs, hands that type
   in bursts, a glance up now and then, and a wave when greeted.
   ------------------------------------------------------------------ */

type Triple = [number, number, number];

interface Pose {
  /** Turns about the model's axes (radians), applied first and carried down the chain */
  turn?: Record<string, Triple>;
  /** Which way each limb points */
  aim: Record<string, Triple>;
}

/** The bone each limb points at */
const ends: Record<string, string> = {
  LeftUpLeg: 'LeftLeg',
  LeftLeg: 'LeftFoot',
  LeftFoot: 'LeftToeBase',
  RightUpLeg: 'RightLeg',
  RightLeg: 'RightFoot',
  RightFoot: 'RightToeBase',
  LeftArm: 'LeftForeArm',
  LeftForeArm: 'LeftHand',
  LeftHand: 'LeftHand_End',
  RightArm: 'RightForeArm',
  RightForeArm: 'RightHand',
  RightHand: 'RightHand_End',
};

const seated: Pose['aim'] = {
  LeftUpLeg: [0.3, -0.05, 1],
  LeftLeg: [-0.12, -1, 0.05],
  LeftFoot: [0, -0.5, 0.85],
  RightUpLeg: [-0.26, 0.12, 1],
  RightLeg: [0.1, -1, 0.28],
  RightFoot: [0, -0.62, 0.78],
  LeftArm: [0.4, -0.95, 0.45],
  LeftForeArm: [-0.55, -0.22, 1],
  LeftHand: [-0.3, -0.34, 1],
  RightArm: [-0.4, -0.95, 0.45],
  RightForeArm: [0.55, -0.18, 1],
  RightHand: [0.3, -0.36, 1],
};

export const poses = {
  /** Sitting on nothing, laptop on its knees */
  typing: {
    turn: {
      Hips: [-0.12, 0, 0],
      Spine02: [0.06, 0, 0],
      Spine01: [0.06, 0, 0],
      neck: [0.14, 0, 0],
      Head: [0.2, 0, 0],
    },
    aim: seated,
  },
  /** The same seat, one hand up */
  wave: {
    turn: { Hips: [-0.12, 0, 0], Head: [0.02, 0.1, 0.06] },
    aim: {
      ...seated,
      RightArm: [-0.9, 0.15, 0.35],
      RightForeArm: [-0.25, 1, 0.25],
      RightHand: [-0.1, 1, 0.1],
    },
  },
  /** On their feet, one hand up: for someone else's living room */
  greet: {
    turn: { Head: [0, 0.08, 0.05] },
    aim: {
      LeftUpLeg: [0.12, -1, 0.02],
      LeftLeg: [0.03, -1, -0.04],
      LeftFoot: [0.12, -0.42, 0.9],
      RightUpLeg: [-0.14, -1, 0.06],
      RightLeg: [-0.03, -1, -0.08],
      RightFoot: [-0.16, -0.42, 0.9],
      LeftArm: [0.42, -1, 0.05],
      LeftForeArm: [0.16, -1, 0.3],
      LeftHand: [0.02, -1, 0.25],
      RightArm: [-0.9, 0.15, 0.35],
      RightForeArm: [-0.25, 1, 0.25],
      RightHand: [-0.1, 1, 0.1],
    },
  },
  /** Weightless and letting go: the posture a relaxed body takes in orbit */
  drift: {
    turn: { Hips: [0.1, 0, 0], Head: [-0.1, 0.2, 0] },
    aim: {
      LeftUpLeg: [0.28, -0.85, 0.5],
      LeftLeg: [0.05, -0.9, -0.45],
      LeftFoot: [0, -0.8, 0.6],
      RightUpLeg: [-0.2, -0.95, 0.2],
      RightLeg: [-0.05, -0.8, -0.6],
      RightFoot: [0, -0.9, 0.4],
      LeftArm: [0.95, 0.05, 0.35],
      LeftForeArm: [0.65, 0.4, 0.7],
      LeftHand: [0.5, 0.3, 0.8],
      RightArm: [-0.85, -0.35, 0.45],
      RightForeArm: [-0.45, 0.25, 0.9],
      RightHand: [-0.3, 0.1, 0.9],
    },
  },
  /** Adrift, with one arm up to say hello */
  hail: {
    turn: { Hips: [0.1, 0, 0], Head: [0.02, 0.1, 0.06] },
    aim: {
      LeftUpLeg: [0.24, -0.9, 0.36],
      LeftLeg: [0.05, -0.9, -0.38],
      LeftFoot: [0, -0.8, 0.6],
      RightUpLeg: [-0.2, -0.95, 0.12],
      RightLeg: [-0.05, -0.85, -0.5],
      RightFoot: [0, -0.9, 0.4],
      LeftArm: [0.85, -0.35, 0.4],
      LeftForeArm: [0.55, 0.05, 0.85],
      LeftHand: [0.4, 0, 0.9],
      RightArm: [-0.9, 0.3, 0.3],
      RightForeArm: [-0.3, 1, 0.25],
      RightHand: [-0.1, 1, 0.1],
    },
  },
} satisfies Record<string, Pose>;

export type PoseName = keyof typeof poses;

const euler = new Euler();
const turnBy = new Quaternion();
const parent = new Quaternion();
const from = new Vector3();
const to = new Vector3();

/** Turns a bone about the model's axes, wherever its parents have carried it */
function turnInModel(bone: Object3D, rotation: Quaternion) {
  bone.parent!.getWorldQuaternion(parent);
  bone.quaternion.premultiply(parent).premultiply(rotation).premultiply(parent.invert());
  bone.updateMatrixWorld(true);
}

interface Rig {
  bones: Record<string, Bone>;
  names: string[];
  solved: Record<PoseName, Quaternion[]>;
  /** Each posed bone's parent rotation while seated, inverted: turns model axes into the bone's own */
  frames: Record<string, Quaternion>;
}

/** Solves every pose into bone rotations. The model must be upright, unrotated and unparented */
function solveRig(model: Object3D): Rig {
  const bones: Record<string, Bone> = {};
  model.traverse((child) => {
    if (child instanceof Bone) bones[child.name] = child;
  });
  const names = Object.keys(bones);
  const rest = names.map((name) => bones[name].quaternion.clone());
  const frames: Rig['frames'] = {};
  const solve = (pose: Pose) => {
    names.forEach((name, i) => bones[name].quaternion.copy(rest[i]));
    model.updateMatrixWorld(true);
    for (const [name, [x, y, z]] of Object.entries(pose.turn ?? {}))
      turnInModel(bones[name], turnBy.setFromEuler(euler.set(x, y, z)));
    for (const [name, aim] of Object.entries(pose.aim)) {
      const bone = bones[name];
      bone.getWorldPosition(from);
      bones[ends[name]].getWorldPosition(to).sub(from).normalize();
      turnInModel(bone, turnBy.setFromUnitVectors(to, from.fromArray(aim).normalize()));
    }
    return names.map((name) => bones[name].quaternion.clone());
  };
  const solved = {
    drift: solve(poses.drift),
    greet: solve(poses.greet),
    hail: solve(poses.hail),
    wave: solve(poses.wave),
    typing: solve(poses.typing),
  };
  for (const name of names)
    frames[name] = bones[name].parent!.getWorldQuaternion(new Quaternion()).invert();
  return { bones, names, solved, frames };
}

/** What the astronaut is doing this frame */
export interface Acting {
  /** Clock time, seconds */
  t: number;
  from: PoseName;
  to: PoseName;
  /** 0 `from`, 1 `to` */
  blend: number;
  /** Where the visitor is looking, -1..1: the head follows a little */
  yaw: number;
  pitch: number;
  /** 0..1: how hard the hands type, and how much a raised hand waves */
  typing: number;
  waving: number;
  /** 0..1: how much ambient life shows at all (0 holds the pose still) */
  life: number;
}

const axes = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
const axis = new Vector3();
const extra = new Quaternion();

/** Lays a small turn about one of the model's axes over whatever pose the bone is in */
function nudge(rig: Rig, name: string, about: keyof typeof axes, angle: number) {
  axis.copy(axes[about]).applyQuaternion(rig.frames[name]);
  rig.bones[name].quaternion.premultiply(extra.setFromAxisAngle(axis, angle));
}

/** A key press every so often: quick down, slower up */
const press = (x: number) => {
  const s = Math.sin(x);
  return s > 0 ? s * s : 0;
};

/** Looks up from the screen for a couple of seconds out of every eleven */
const glance = (t: number) => {
  const s = t % 11;
  return MathUtils.smoothstep(s, 6.5, 7.3) * (1 - MathUtils.smoothstep(s, 9.2, 10.1));
};

function act(rig: Rig, a: Acting) {
  const blend = MathUtils.clamp(a.blend, 0, 1);
  rig.names.forEach((name, i) =>
    rig.bones[name].quaternion.slerpQuaternions(rig.solved[a.from][i], rig.solved[a.to][i], blend)
  );
  const { t, life } = a;
  const breath = Math.sin(t * 1.15) * life;
  nudge(rig, 'Spine01', 'x', breath * 0.012);
  nudge(rig, 'LeftArm', 'z', breath * 0.014);
  nudge(rig, 'RightArm', 'z', breath * -0.014);
  // Legs hang free: slow, never quite together
  nudge(rig, 'LeftUpLeg', 'x', Math.sin(t * 0.47) * 0.05 * life);
  nudge(rig, 'LeftLeg', 'x', Math.sin(t * 0.61 + 1.1) * 0.09 * life);
  nudge(rig, 'RightUpLeg', 'x', Math.sin(t * 0.53 + 2.2) * 0.05 * life);
  nudge(rig, 'RightLeg', 'x', Math.sin(t * 0.58 + 0.4) * 0.1 * life);
  nudge(rig, 'RightFoot', 'x', Math.sin(t * 0.7) * 0.08 * life);
  // Bursts of typing, a pause to read, another burst
  const burst = MathUtils.smoothstep(Math.sin(t * 0.9) + Math.sin(t * 0.37), -0.5, 0.2);
  const keys = a.typing * burst * life;
  nudge(rig, 'LeftHand', 'x', press(t * 15.1) * 0.1 * keys);
  nudge(rig, 'RightHand', 'x', press(t * 13.3 + 1.7) * 0.1 * keys);
  nudge(rig, 'LeftForeArm', 'y', Math.sin(t * 2.3) * 0.03 * keys);
  nudge(rig, 'RightForeArm', 'y', Math.sin(t * 1.9 + 1) * 0.03 * keys);
  // The wave: from the elbow, the hand a beat behind
  nudge(rig, 'RightForeArm', 'z', Math.sin(t * 7.5) * 0.26 * a.waving);
  nudge(rig, 'RightHand', 'z', Math.sin(t * 7.5 - 0.7) * 0.2 * a.waving);
  // Looks up now and then, and follows the visitor a little
  const up = glance(t) * a.typing * life;
  nudge(rig, 'Head', 'y', a.yaw * 0.32 + up * 0.18);
  nudge(rig, 'Head', 'x', -a.pitch * 0.16 - up * 0.32);
}

/* ------------------------------------------------------------------
   Props: the laptop, and what is sewn onto the suit
   ------------------------------------------------------------------ */

function paint(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  return texture;
}

/** Woven name tape: the surname in the site's display face */
function nameTape(name: string) {
  const face =
    getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() ||
    'system-ui, sans-serif';
  const texture = paint(512, 128, () => undefined);
  const draw = () => {
    const ctx = (texture.image as HTMLCanvasElement).getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#20232c';
    ctx.fillRect(0, 0, 512, 128);
    // The weave
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    for (let y = 0; y < 128; y += 4) ctx.fillRect(0, y, 512, 2);
    ctx.strokeStyle = '#6b7080';
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 6]);
    ctx.strokeRect(9, 9, 494, 110);
    ctx.setLineDash([]);
    ctx.fillStyle = '#eef0f6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 64px ${face}`;
    const scale = Math.min(1, 440 / ctx.measureText(name).width);
    ctx.font = `700 ${Math.floor(64 * scale)}px ${face}`;
    ctx.fillText(name, 256, 68);
    texture.needsUpdate = true;
  };
  draw();
  document.fonts?.load(`700 64px ${face}`).then(draw, () => undefined);
  return texture;
}

/** An embroidered mission patch: a horizon, an orbit and the initials */
const missionPatch = () =>
  paint(256, 256, (ctx) => {
    ctx.fillStyle = '#e8e3d6';
    ctx.beginPath();
    ctx.arc(128, 128, 126, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(128, 128, 112, 0, Math.PI * 2);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, 16, 0, 240);
    sky.addColorStop(0, '#101a33');
    sky.addColorStop(0.62, '#27406e');
    sky.addColorStop(0.66, '#e39a5b');
    sky.addColorStop(0.7, '#0d1526');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#ffffff';
    for (const [x, y, r] of [
      [70, 60, 2.4],
      [182, 52, 3],
      [206, 104, 2],
      [48, 112, 2],
      [128, 36, 2.2],
    ])
      ctx.fillRect(x, y, r, r);
    ctx.strokeStyle = '#d9cfee';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(128, 122, 96, 28, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 92px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LH', 128, 124);
    ctx.restore();
  });

/** The LH mark, etched into the lid */
const lidMark = () =>
  paint(256, 192, (ctx) => {
    ctx.clearRect(0, 0, 256, 192);
    ctx.scale(256 / markWidth, 192 / markHeight);
    ctx.fillStyle = '#eef1f7';
    for (const [x, y, w, h] of [...letterL, ...letterH]) ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#eef1f7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(ring.cx, ring.cy, ring.rx, ring.ry, (ring.tilt * Math.PI) / 180, 0, Math.PI * 2);
    ctx.stroke();
  });

/** A quiet keyboard: dark keys on aluminium, a trackpad */
const keyboard = () =>
  paint(512, 356, (ctx) => {
    ctx.fillStyle = '#a9adb6';
    ctx.fillRect(0, 0, 512, 356);
    ctx.fillStyle = '#15171c';
    const rows = [14, 14, 13, 12, 12];
    rows.forEach((keys, row) => {
      const width = 452 / keys;
      for (let i = 0; i < keys; i++) ctx.fillRect(30 + i * width, 24 + row * 32, width - 4, 28);
    });
    for (const [x, w] of [
      [30, 104],
      [138, 236],
      [378, 104],
    ])
      ctx.fillRect(x, 184, w - 4, 28);
    ctx.fillStyle = '#9da1ab';
    ctx.fillRect(166, 232, 180, 106);
  });

/** White until a picture is on it: the same shader either way */
const blankScreen = () =>
  paint(2, 2, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 2, 2);
  });

/** The laptop's lid opens this far past upright (radians), and its size in metres */
export const lid = { tilt: 0.52, width: 0.352, height: 0.228 };
/** Where the laptop rests: on the knees, in the model's space */
const laptopAt: Triple = [0, 1.085, 0.565];

function buildLaptop() {
  const metal = new MeshStandardMaterial({ color: '#b4b8c2', metalness: 0.9, roughness: 0.36 });
  const deck = new MeshStandardMaterial({ map: keyboard(), metalness: 0.5, roughness: 0.5 });
  const bezel = new MeshStandardMaterial({ color: '#08090c', metalness: 0.2, roughness: 0.18 });
  const screen = new MeshBasicMaterial({ color: '#9fb4d8', map: blankScreen(), fog: false });
  const laptop = new Group();
  laptop.name = 'laptop';
  laptop.position.fromArray(laptopAt);
  laptop.rotation.x = 0.06;
  const base = new Mesh(new RoundedBoxGeometry(0.36, 0.013, 0.25, 3, 0.006), metal);
  const keys = new Mesh(new PlaneGeometry(0.345, 0.236), deck);
  keys.rotation.set(-Math.PI / 2, 0, Math.PI);
  keys.position.y = 0.0068;
  // The lid hinges on the far edge and faces the astronaut
  const hinge = new Group();
  hinge.position.set(0, 0.005, 0.122);
  hinge.rotation.x = lid.tilt;
  const back = new Mesh(new RoundedBoxGeometry(0.36, 0.24, 0.007, 3, 0.0034), metal);
  back.position.y = 0.12;
  const frame = new Mesh(new BoxGeometry(0.356, 0.236, 0.001), bezel);
  frame.position.set(0, 0.12, -0.0036);
  const display = new Mesh(new PlaneGeometry(lid.width, lid.height), screen);
  display.name = 'laptop-screen';
  display.rotation.y = Math.PI;
  display.position.set(0, 0.12, -0.0046);
  const etched = new MeshStandardMaterial({
    map: lidMark(),
    transparent: true,
    metalness: 1,
    roughness: 0.12,
    // Backlit, as those lids were
    emissive: '#cfe0ff',
    emissiveIntensity: 0.35,
  });
  etched.emissiveMap = etched.map;
  const mark = new Mesh(new PlaneGeometry(0.076, 0.057), etched);
  mark.position.set(0, 0.122, 0.0038);
  hinge.add(back, frame, display, mark);
  laptop.add(base, keys, hinge);
  return laptop;
}

/** Fixes something to a bone at a point given in the model's rest pose */
function sew(bone: Bone, piece: Object3D, at: Triple, facing: Triple) {
  piece.position.fromArray(at);
  piece.lookAt(at[0] + facing[0], at[1] + facing[1], at[2] + facing[2]);
  bone.attach(piece);
}

/**
 * One astronaut. `prepare` goes to <Model>, which hands over its own copy of
 * the suit; `act` poses it each frame. Nothing happens before it has loaded.
 */
export class Astronaut {
  private rig: Rig | null = null;
  laptop: Group | null = null;
  /** The laptop's display, for the opening shot */
  screen: Mesh | null = null;
  private picture: Texture | null = null;

  constructor(
    private readonly name: string,
    private readonly withLaptop: boolean
  ) {}

  prepare = (model: Object3D) => {
    const suit = model;
    // Solve at the model's own size, before <Model>'s centring and scaling
    const { position, scale } = suit;
    const [p, s] = [position.clone(), scale.clone()];
    position.set(0, 0, 0);
    scale.set(1, 1, 1);
    suit.updateMatrixWorld(true);
    suit.traverse((child) => {
      const mesh = child as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // A skinned mesh's bounds are its rest pose's: it sits and waves outside them
      mesh.frustumCulled = false;
    });
    const bone = (name: string) => suit.getObjectByName(name) as Bone;
    const cloth = (map: Texture) =>
      new MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 });
    const tape = new Mesh(new PlaneGeometry(0.105, 0.027), cloth(nameTape(this.name)));
    sew(bone('Spine'), tape, [0, 1.437, 0.3155], [0, 0, 1]);
    const patch = new Mesh(new CircleGeometry(0.036, 40), cloth(missionPatch()));
    sew(bone('LeftArm'), patch, [0.392, 1.385, 0.075], [0.8, 0.42, 0.42]);
    this.rig = solveRig(suit);
    if (this.withLaptop) {
      this.laptop = buildLaptop();
      this.laptop.traverse((child) => {
        child.castShadow = true;
      });
      this.screen = this.laptop.getObjectByName('laptop-screen') as Mesh;
      suit.add(this.laptop);
      // It may have loaded before the suit did
      if (this.picture) this.show(this.picture);
    }
    position.copy(p);
    scale.copy(s);
  };

  /** Puts a picture on the laptop's display */
  show(picture: Texture) {
    this.picture = picture;
    if (!this.screen) return;
    const material = this.screen.material as MeshBasicMaterial;
    material.map = picture;
    material.color.set('#ffffff');
  }

  act(acting: Acting) {
    if (this.rig) act(this.rig, acting);
  }
}
