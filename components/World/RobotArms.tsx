'use client';

import { useMemo } from 'react';
import {
  BoxGeometry,
  CylinderGeometry,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Quaternion,
  Vector2,
  Vector3,
} from 'three';

import { assemble, finishes, hardwareMaterials, piece } from './hardware';
import { housing, screenSize } from './ProjectScreen';

import type { BufferGeometry, Object3D } from 'three';
import type { Finish } from './hardware';

/* ------------------------------------------------------------------
   The station's robot arms, one to a screen: a collar that turns round
   the mast, a boom, an elbow, a forearm with a ram that slides out of it,
   and a jaw that holds the screen by its housing. Each is solved from
   where its screen is (two links and a hinge), so whatever moves a
   screen, its arm follows. Every arm is the same few parts, drawn as
   instances.
   ------------------------------------------------------------------ */

/**
 * World units: the boom's length; the forearm's housing, and the ram inside
 * it (bare tube, then the wrist's drive), which slides out to lengthen it
 */
const boomLength = 3.3;
const sheath = 2.2;
const ram = { tube: 2.1, wrist: 0.9 };
const ramLength = ram.tube + ram.wrist;
const forearmLengths = [ramLength + 0.1, sheath + ramLength - 0.15] as const;
/** How far the elbow stands off the line from shoulder to wrist: tucked in at rest, out as it extends */
const elbowOut = { rest: 1.75, extended: 2.35, from: 5.2, to: 6.5 };
/** From the mast's axis to the shoulder joint */
const shoulderReach = 0.56;
/** The wrist joint, in the screen's own frame: off the right-hand side of its housing */
const wristAt = new Vector3(screenSize.width / 2 + housing.lip + 0.33, 0.1, -0.03);
/** Which way the elbow bends: out to the screen's right, and up */
const bend = { side: 0.88, up: 0.5 };

const alongX = (geometry: BufferGeometry) => geometry.rotateZ(-Math.PI / 2);

/** A cylinder along X from `from` to `to` */
const rod = (from: number, to: number, radius: number, sides = 10, end = radius) =>
  alongX(new CylinderGeometry(end, radius, to - from, sides)).translate((from + to) / 2, 0, 0);

const pipe = (from: number, to: number, radius: number, kind: Finish, sides = 10, end = radius) =>
  piece(rod(from, to, radius, sides, end), kind, [radius * 6.3, to - from]);

/** A joint's barrel, across the arm, with a darker cap and a ring of bolts at each end */
function barrel(x: number, radius: number, width: number, body: Finish, sides: number) {
  const parts = [
    piece(
      new CylinderGeometry(radius, radius, width, sides).rotateX(Math.PI / 2).translate(x, 0, 0),
      body,
      [radius * 6.3, width]
    ),
    piece(
      new CylinderGeometry(radius * 0.8, radius * 0.8, width + 0.03, sides)
        .rotateX(Math.PI / 2)
        .translate(x, 0, 0),
      finishes.black,
      [radius * 5, 0.1]
    ),
    piece(
      new CylinderGeometry(radius * 0.36, radius * 0.36, width + 0.05, sides)
        .rotateX(Math.PI / 2)
        .translate(x, 0, 0),
      finishes.alloy,
      [radius * 3, 0.1]
    ),
  ];
  const bolts = 8;
  for (let i = 0; i < bolts; i++) {
    const angle = (i / bolts) * Math.PI * 2;
    parts.push(
      piece(
        new CylinderGeometry(0.01, 0.01, width + 0.042, 6)
          .rotateX(Math.PI / 2)
          .translate(x + Math.cos(angle) * radius * 0.6, Math.sin(angle) * radius * 0.6, 0),
        finishes.alloy,
        [0.05, 0.1]
      )
    );
  }
  return parts;
}

/** The blanket round a boom, cinched in where the bands hold it */
function sleeve(from: number, to: number, radius: number, bands: number[], sides: number) {
  const steps = 30;
  const profile = Array.from({ length: steps + 1 }, (_, i) => {
    const x = MathUtils.lerp(from, to, i / steps);
    const nearest = Math.min(...bands.map((band) => Math.abs(band - x)), x - from, to - x);
    const sag = 1 - Math.exp(-nearest * 9);
    // Never quite round, or quite straight
    const slack = 0.03 * Math.sin(x * 7.3) + 0.02 * Math.sin(x * 17.1);
    return new Vector2(radius * (0.9 + 0.13 * sag + slack * sag), x);
  });
  return piece(alongX(new LatheGeometry(profile, sides)).scale(1, 1, 1), finishes.blanket, [
    radius * 6.3,
    to - from,
  ]);
}

/** What both links share: bands round the blanket, a cable run with its clips */
function dressing(length: number, radius: number, bands: number[], sides: number) {
  const parts = bands.map((x) => pipe(x - 0.022, x + 0.022, radius * 1.02, finishes.alloy, sides));
  const top = radius + 0.024;
  parts.push(pipe(0.42, length - 0.42, 0.014, finishes.black, 6).translate(0, top, 0.03));
  parts.push(pipe(0.42, length - 0.42, 0.011, finishes.foil, 6).translate(0, top, -0.012));
  for (const x of bands)
    parts.push(
      piece(new BoxGeometry(0.06, 0.05, 0.1).translate(x, top - 0.004, 0.01), finishes.anodised)
    );
  return parts;
}

/** An astronaut's handrail, on stand-offs along the side */
function handrail(from: number, to: number, out: number) {
  const parts = [pipe(from, to, 0.012, finishes.amber, 6).translate(0, 0, out)];
  for (const x of [from + 0.03, (from + to) / 2, to - 0.03])
    parts.push(
      piece(new BoxGeometry(0.02, 0.02, 0.07).translate(x, 0, out - 0.035), finishes.alloy)
    );
  return parts;
}

function buildParts(lite: boolean) {
  const sides = lite ? 12 : 28;
  // Blankets have no hard edge to give their facets away
  const cloth = lite ? 12 : 18;
  const boom = boomLength;
  const boomBands = [0.42, 1.3, 2.15, boom - 0.5];
  const foreBands = [0.4, 1.2, sheath - 0.12];
  const thick = 0.112;
  const slim = 0.088;

  // Round the mast, with the yaw joint that carries the boom
  const ring = new LatheGeometry(
    [
      new Vector2(0.37, -0.09),
      new Vector2(0.46, -0.09),
      new Vector2(0.48, -0.06),
      new Vector2(0.48, 0.06),
      new Vector2(0.46, 0.09),
      new Vector2(0.37, 0.09),
      new Vector2(0.37, -0.09),
    ],
    lite ? 20 : 40
  );
  const collar = [
    piece(ring, finishes.anodised, [3, 0.4]),
    piece(new BoxGeometry(0.2, 0.14, 0.26).translate(0.46, 0, 0), finishes.anodised),
    piece(
      new CylinderGeometry(0.12, 0.12, 0.34, sides).translate(shoulderReach, 0, 0),
      finishes.steel,
      [0.75, 0.34]
    ),
    piece(
      new CylinderGeometry(0.09, 0.09, 0.4, sides).translate(shoulderReach, 0, 0),
      finishes.black,
      [0.6, 0.4]
    ),
  ];

  const boomMetal = [
    ...barrel(0, 0.15, 0.3, finishes.steel, sides),
    pipe(0.1, 0.36, 0.135, finishes.paint, sides, thick),
    pipe(0.34, 0.39, thick * 1.12, finishes.alloy, sides),
    pipe(boom - 0.42, boom - 0.37, thick * 1.12, finishes.alloy, sides),
    pipe(boom - 0.39, boom, thick * 1.02, finishes.paint, sides, 0.13),
    ...barrel(boom, 0.172, 0.33, finishes.steel, sides),
    // Gold seals either side of the seam, and a warning plate
    ...[-0.1, 0.1].map((z) =>
      piece(
        new CylinderGeometry(0.176, 0.176, 0.014, sides).rotateX(Math.PI / 2).translate(boom, 0, z),
        finishes.foil,
        [1.1, 0.02]
      )
    ),
    piece(new BoxGeometry(0.02, 0.05, 0.04).translate(boom + 0.17, 0, 0.13), finishes.amber),
    ...dressing(boom, thick, boomBands.slice(1, 3), sides),
    ...handrail(1.4, 2.05, thick + 0.075),
    // The elbow's camera
    piece(new BoxGeometry(0.15, 0.11, 0.12).translate(boom - 0.1, 0.21, 0.1), finishes.paint),
    piece(
      new CylinderGeometry(0.035, 0.04, 0.07, 14)
        .rotateX(Math.PI / 2)
        .translate(boom - 0.1, 0.215, 0.18),
      finishes.black
    ),
  ];

  const foreMetal = [
    // Turns on the elbow's drum: a dark band round its middle
    piece(
      new CylinderGeometry(0.179, 0.179, 0.13, sides).rotateX(Math.PI / 2),
      finishes.anodised,
      [1.1, 0.13]
    ),
    pipe(0.1, 0.36, 0.12, finishes.anodised, sides, slim),
    pipe(0.32, 0.36, slim * 1.12, finishes.alloy, sides),
    ...dressing(sheath + 0.1, slim, foreBands.slice(1, 2), sides),
    // The gland the ram slides through
    pipe(sheath - 0.12, sheath, slim * 1.16, finishes.anodised, sides),
    pipe(sheath, sheath + 0.03, slim * 0.98, finishes.black, sides),
  ];

  // The ram, measured back from the wrist joint: polished tube, roll drive, fork
  const back = -ram.wrist;
  const ramMetal = [
    pipe(-ramLength, back, slim * 0.66, finishes.polished, sides),
    pipe(back, back + 0.05, slim * 1.1, finishes.alloy, sides),
    pipe(back + 0.05, back + 0.4, slim * 0.98, finishes.paint, sides),
    pipe(back + 0.12, back + 0.165, slim * 1.01, finishes.amber, sides),
    pipe(back + 0.4, back + 0.46, slim * 1.14, finishes.black, sides),
    pipe(back + 0.46, -0.02, slim * 0.92, finishes.anodised, sides, 0.06),
    piece(
      new CylinderGeometry(0.086, 0.086, 0.08, sides).rotateX(Math.PI / 2),
      finishes.anodised,
      [0.54, 0.08]
    ),
  ];

  // The jaw, in the screen's frame: two fingers over its edge, a back plate and the last joint
  const edge = screenSize.width / 2 + housing.lip;
  const { x, y, z } = wristAt;
  const jaw = [
    piece(new BoxGeometry(0.07, 0.4, 0.13).translate(edge + 0.04, y, -0.03), finishes.paint),
    piece(
      new BoxGeometry(0.3, 0.4, 0.03).translate(edge - 0.07, y, -housing.depth - 0.03),
      finishes.anodised
    ),
    ...[-0.14, 0.14].flatMap((offset) => [
      piece(
        new BoxGeometry(0.075, 0.075, 0.022).translate(edge + 0.014, y + offset, 0.029),
        finishes.alloy
      ),
      piece(
        new BoxGeometry(0.03, 0.06, 0.012).translate(edge - 0.013, y + offset, 0.02),
        finishes.black
      ),
      piece(
        new CylinderGeometry(0.012, 0.012, 0.012, 8)
          .rotateX(Math.PI / 2)
          .translate(edge + 0.03, y + offset, 0.044),
        finishes.black
      ),
    ]),
    piece(rod(edge + 0.06, x - 0.06, 0.068, sides).translate(0, y, z), finishes.paint, [0.43, 0.2]),
    piece(
      rod(edge + 0.09, edge + 0.115, 0.074, sides).translate(0, y, z),
      finishes.amber,
      [0.43, 0.05]
    ),
    piece(
      new CylinderGeometry(0.078, 0.078, 0.16, sides).rotateX(Math.PI / 2).translate(x, y, z),
      finishes.black,
      [0.5, 0.16]
    ),
    piece(
      new CylinderGeometry(0.03, 0.03, 0.27, sides).rotateX(Math.PI / 2).translate(x, y, z),
      finishes.alloy,
      [0.2, 0.27]
    ),
  ];

  return {
    collar: assemble(collar),
    boom: assemble(boomMetal),
    boomSleeve: assemble([sleeve(0.38, boom - 0.41, thick, boomBands, cloth)]),
    forearm: assemble(foreMetal),
    forearmSleeve: assemble([sleeve(0.35, sheath - 0.11, slim, foreBands, cloth)]),
    ram: assemble(ramMetal),
    jaw: assemble(jaw),
  };
}

type PartName = keyof ReturnType<typeof buildParts>;
const partNames: PartName[] = [
  'collar',
  'boom',
  'boomSleeve',
  'forearm',
  'forearmSleeve',
  'ram',
  'jaw',
];
/** Which of the arm's joints each part turns with */
type Joint = 'collar' | 'boom' | 'forearm' | 'ram' | 'jaw';
const jointOf: Record<PartName, Joint> = {
  collar: 'collar',
  boom: 'boom',
  boomSleeve: 'boom',
  forearm: 'forearm',
  forearmSleeve: 'forearm',
  ram: 'ram',
  jaw: 'jaw',
};

const built = new Map<boolean, ReturnType<typeof buildParts>>();
function armParts(lite: boolean) {
  let parts = built.get(lite);
  if (!parts) built.set(lite, (parts = buildParts(lite)));
  return parts;
}

const shoulder = new Vector3();
const elbow = new Vector3();
const wrist = new Vector3();
const span = new Vector3();
const pole = new Vector3();
const hinge = new Vector3();
const sideways = new Vector3();
const axisX = new Vector3();
const axisY = new Vector3();
const upward = new Vector3(0, 1, 0);
const unit = new Vector3(1, 1, 1);
const turn = new Quaternion();
const matrices: Record<Joint, Matrix4> = {
  collar: new Matrix4(),
  boom: new Matrix4(),
  forearm: new Matrix4(),
  ram: new Matrix4(),
  jaw: new Matrix4(),
};

/**
 * Finds the elbow for a shoulder and wrist: how far along the line between
 * them, and how far off it. The ram slides out to keep the elbow standing
 * off as the wrist moves away
 */
function bendElbow() {
  span.subVectors(wrist, shoulder);
  const distance = span.length();
  span.divideScalar(distance);
  pole.set(0, bend.up, 0).addScaledVector(sideways, bend.side);
  pole.addScaledVector(span, -pole.dot(span)).normalize();
  const extended = MathUtils.smoothstep(distance, elbowOut.from, elbowOut.to);
  const stand = MathUtils.lerp(elbowOut.rest, elbowOut.extended, extended);
  const past = distance - Math.sqrt(boomLength ** 2 - stand * stand);
  const forearm = MathUtils.clamp(Math.hypot(past, stand), ...forearmLengths);
  // A screen past its reach straightens the arm rather than tearing it off
  const reach = Math.min(distance, boomLength + forearm - 0.02);
  const along = (boomLength ** 2 - forearm ** 2 + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(boomLength ** 2 - along * along, 0));
  elbow.copy(shoulder).addScaledVector(span, along).addScaledVector(pole, off);
}

/** Lays a link along the line between two joints, its hinge across the arm's plane */
function layLink(matrix: Matrix4, from: Vector3, to: Vector3) {
  axisX.subVectors(to, from).normalize();
  axisY.crossVectors(hinge, axisX);
  matrix.makeBasis(axisX, axisY, hinge).setPosition(from);
}

/** Every arm's parts as instanced meshes; `solve` poses one of them, `commit` sends them all to the GPU */
export class ArmRig {
  readonly meshes: InstancedMesh[];

  constructor(count: number, lite: boolean) {
    const parts = armParts(lite);
    const { metal, blanket } = hardwareMaterials();
    this.meshes = partNames.map((name) => {
      const mesh = new InstancedMesh(parts[name], name.endsWith('Sleeve') ? blanket : metal, count);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      // Arms spread far past the first one's bounds
      mesh.frustumCulled = false;
      return mesh;
    });
  }

  /**
   * Poses arm `i` to hold `screen` (a group beside the rig, so in the same
   * frame), its collar at `height` up the mast (the Y axis)
   */
  solve(i: number, height: number, screen: Object3D) {
    sideways.set(1, 0, 0).applyQuaternion(screen.quaternion);
    wrist
      .copy(wristAt)
      .multiply(screen.scale)
      .applyQuaternion(screen.quaternion)
      .add(screen.position);
    // The collar turns to face the elbow, which then depends on the collar: twice is plenty
    shoulder.set(0, height, 0);
    for (let pass = 0; pass < 2; pass++) {
      bendElbow();
      const yaw = Math.atan2(-elbow.z, elbow.x);
      turn.setFromAxisAngle(upward, yaw);
      shoulder.set(shoulderReach, 0, 0).applyQuaternion(turn);
      shoulder.y = height;
    }
    bendElbow();
    hinge.crossVectors(span, pole).normalize();
    matrices.collar.compose(axisX.set(0, height, 0), turn, unit);
    layLink(matrices.boom, shoulder, elbow);
    layLink(matrices.forearm, elbow, wrist);
    matrices.ram.copy(matrices.forearm).setPosition(wrist);
    matrices.jaw.compose(screen.position, screen.quaternion, screen.scale);
    this.meshes.forEach((mesh, part) => mesh.setMatrixAt(i, matrices[jointOf[partNames[part]]]));
  }

  commit() {
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.meshes.forEach((mesh) => mesh.dispose());
  }
}

/** Draws an ArmRig; its owner poses the arms in a frame callback */
export function RobotArms({ rig }: { rig: ArmRig }) {
  return (
    <group dispose={null}>
      {rig.meshes.map((mesh) => (
        <primitive key={mesh.name} object={mesh} />
      ))}
    </group>
  );
}

/** A rig for `count` arms, kept while the count and the build stay the same */
export function useArmRig(count: number, lite: boolean) {
  return useMemo(() => new ArmRig(count, lite), [count, lite]);
}
