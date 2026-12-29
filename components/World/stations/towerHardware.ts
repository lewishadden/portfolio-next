import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Quaternion,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';

import { assemble, finishes, piece } from '../hardware';

import type { BufferGeometry } from 'three';
import type { Finish } from '../hardware';

/* ------------------------------------------------------------------
   What the experience tower is bolted together from, besides its modules
   and its mast: docking collars, decks with handrails, brackets, lamps,
   signs and each employer's own kit. Each builder returns one geometry in
   the shared hardware finishes, so each is one draw call.
   ------------------------------------------------------------------ */

const up = new Vector3(0, 1, 0);
const from = new Vector3();
const to = new Vector3();
const along = new Vector3();
const turn = new Quaternion();
const place = new Matrix4();
const unit = new Vector3(1, 1, 1);

type Point = [number, number, number];

/** A round bar between two points */
export function bar(a: Point, b: Point, radius: number, kind: Finish, sides = 8) {
  from.fromArray(a);
  to.fromArray(b);
  along.subVectors(to, from);
  const length = along.length();
  turn.setFromUnitVectors(up, along.divideScalar(length));
  place.compose(from.add(to).multiplyScalar(0.5), turn, unit);
  return piece(new CylinderGeometry(radius, radius, length, sides).applyMatrix4(place), kind, [
    radius * 6.3,
    length,
  ]);
}

const box = (size: Point, at: Point, kind: Finish) =>
  piece(new BoxGeometry(...size).translate(...at), kind, [
    Math.max(size[0], size[2]),
    Math.max(size[1], 0.2),
  ]);

/** A square-edged ring about the tower's axis */
function ring(
  inner: number,
  outer: number,
  low: number,
  high: number,
  kind: Finish,
  sides: number
) {
  const profile = [
    new Vector2(inner, low),
    new Vector2(outer, low),
    new Vector2(outer, high),
    new Vector2(inner, high),
    new Vector2(inner, low),
  ];
  // Hard edges: every corner of the profile twice
  const hard = profile.flatMap((point, i) =>
    i === 0 || i === profile.length - 1 ? [point] : [point, point.clone()]
  );
  return piece(new LatheGeometry(hard, sides), kind, [outer * 6.3, 0.6]);
}

/** Around the axis: `count` copies of a part built out along +X */
const round = (count: number, build: (angle: number, i: number) => BufferGeometry) =>
  Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    return build(angle, i).rotateY(angle);
  });

/** Where two modules dock: a clamped collar, its latches, and the seal between them */
export function collar(lite: boolean) {
  const sides = lite ? 28 : 56;
  return assemble([
    ring(0.5, 0.74, -0.2, 0.2, finishes.paint, sides),
    ring(0.5, 0.78, -0.2, -0.13, finishes.alloy, sides),
    ring(0.5, 0.78, 0.13, 0.2, finishes.alloy, sides),
    ring(0.5, 0.755, -0.022, 0.022, finishes.black, sides),
    ...round(12, () => box([0.075, 0.3, 0.1], [0.77, 0, 0], finishes.anodised)),
    ...round(12, () => box([0.05, 0.1, 0.05], [0.82, 0, 0], finishes.steel)),
  ]);
}

/** Half the way from one module to the next with the same employer: where their collars meet */
export const half = 2.15;

const deckRadius = 1.62;

/** A level's deck: open grating round the collar, with a handrail to clip onto */
export function deck(lite: boolean) {
  const sides = lite ? 36 : 72;
  const inner = 0.84;
  const outer = deckRadius;
  const rail = 0.46;
  const hoop = (radius: number, thick: number, y: number, kind: Finish) =>
    piece(
      new TorusGeometry(radius, thick, lite ? 5 : 8, sides).rotateX(Math.PI / 2).translate(0, y, 0),
      kind,
      [radius * 6.3, thick * 6.3]
    );
  const wires = lite ? 3 : 6;
  return assemble([
    ring(outer - 0.035, outer + 0.02, -0.075, 0.035, finishes.paint, sides),
    ring(inner, inner + 0.045, -0.05, 0.03, finishes.alloy, sides),
    ...Array.from({ length: wires }, (_, i) =>
      hoop(MathUtils.lerp(inner, outer, (i + 1) / (wires + 1)), 0.011, 0.018, finishes.alloy)
    ),
    ...round(lite ? 24 : 48, () =>
      box([outer - inner, 0.03, 0.014], [(outer + inner) / 2, 0, 0], finishes.anodised)
    ),
    // Beams under it, out from the collar
    ...round(8, () =>
      box([outer - 0.74, 0.09, 0.05], [(outer + 0.72) / 2, -0.06, 0], finishes.paint)
    ),
    ...round(16, () =>
      bar([outer - 0.01, 0, 0], [outer - 0.01, rail, 0], 0.014, finishes.alloy, 6)
    ),
    hoop(outer - 0.01, 0.017, rail, finishes.amber),
    hoop(outer - 0.01, 0.01, rail * 0.55, finishes.alloy),
  ]);
}

/** Where the mast stands, off the modules' axis: the tower's spine and its services */
export const mastAt = { x: 2.05, z: -0.85, size: 0.62 };

/** Holds a collar to the mast: two beams, a diagonal, and the cables that go across with them */
export function bracket() {
  const { x, z, size } = mastAt;
  const near: Point = [x - size / 2, 0, z];
  return assemble([
    bar([0.6, 0.09, -0.24], [near[0], 0.09, z + 0.2], 0.036, finishes.paint, 10),
    bar([0.5, 0.09, -0.52], [near[0], 0.09, z - 0.2], 0.036, finishes.paint, 10),
    bar([0.72, -0.1, -0.36], [near[0], -0.42, z], 0.026, finishes.alloy),
    bar([0.7, 0.16, -0.36], [near[0], 0.16, z + 0.04], 0.018, finishes.foil, 6),
    bar([0.7, 0.165, -0.42], [near[0], 0.165, z - 0.03], 0.012, finishes.black, 6),
    box([0.12, 0.5, 0.56], [x - size / 2 - 0.02, -0.14, z], finishes.anodised),
    ...[-0.2, 0.2].map((dz) =>
      box([0.09, 0.12, 0.12], [x - size / 2 - 0.09, 0.09, z + dz], finishes.steel)
    ),
  ]);
}

/** Work lamps, one from the mast over each module's shoulder and one on its deck: where, and aimed where */
export const lamps: { at: Point; aim: Point }[] = [
  { at: [2.35, 1.75, 1.55], aim: [0.55, 0.15, 0.4] },
  { at: [-0.75, -2.1, 1.95], aim: [0.1, 0.2, 0.7] },
];
const lampLength = 0.2;

/** A flood lamp in its yoke, shining along +Y */
function lampHead(sides: number) {
  return [
    piece(
      new CylinderGeometry(0.125, 0.09, lampLength, sides, 1, true).translate(0, 0, 0),
      finishes.black,
      [0.7, lampLength]
    ),
    piece(new CylinderGeometry(0.09, 0.07, 0.06, sides).translate(0, -0.12, 0), finishes.anodised),
    piece(
      new TorusGeometry(0.125, 0.012, 6, sides).rotateX(Math.PI / 2).translate(0, 0.1, 0),
      finishes.alloy
    ),
    ...[-0.15, 0.15].map((x) => box([0.02, 0.22, 0.045], [x, -0.06, 0], finishes.alloy)),
    box([0.32, 0.02, 0.045], [0, -0.17, 0], finishes.alloy),
  ];
}

const aimed = ({ at, aim }: (typeof lamps)[number]) => {
  from.fromArray(at);
  to.fromArray(aim);
  turn.setFromUnitVectors(up, along.subVectors(to, from).normalize());
  return place.compose(from, turn, unit);
};

/** A module's lamps with what holds them, about its centre */
export function lampRig(lite: boolean) {
  const { x, z, size } = mastAt;
  const [high, low] = lamps;
  const root: Point = [x + 0.1, high.at[1] - 0.35, z + size / 2];
  const elbow: Point = [high.at[0] + 0.12, high.at[1] + 0.12, 0.75];
  const sides = lite ? 14 : 24;
  return assemble([
    ...lamps.flatMap((lamp) => {
      const matrix = aimed(lamp).clone();
      return lampHead(sides).map((part) => part.applyMatrix4(matrix));
    }),
    // Out from the mast on a boom
    box([0.3, 0.3, 0.08], [root[0], root[1], root[2] + 0.03], finishes.anodised),
    bar(root, elbow, 0.036, finishes.paint, 10),
    bar(elbow, [high.at[0] + 0.02, high.at[1] + 0.12, high.at[2]], 0.028, finishes.paint, 10),
    piece(
      new CylinderGeometry(0.06, 0.06, 0.14, sides).translate(...elbow),
      finishes.steel,
      [0.4, 0.14]
    ),
    // Out from the collar below on a stay, then a short post
    bar([-0.27, -half, 0.7], [low.at[0] * 0.8, -half, 1.42], 0.024, finishes.paint),
    bar(
      [low.at[0] * 0.8, -half, 1.42],
      [low.at[0], low.at[1] - 0.1, low.at[2]],
      0.02,
      finishes.alloy
    ),
  ]);
}

/** The lamps' lenses, a separate mesh: they are what lights up */
export function lampLenses(lite: boolean) {
  const lenses = lamps.map((lamp) =>
    piece(
      new CylinderGeometry(0.112, 0.112, 0.012, lite ? 14 : 24).translate(0, 0.075, 0),
      finishes.paint
    ).applyMatrix4(aimed(lamp))
  );
  return assemble(lenses);
}

/** A folding radiator: white panels on scissor links, out along +X from the origin */
export function radiator(length: number, width: number, panels: number) {
  const parts: BufferGeometry[] = [];
  const each = length / panels;
  for (let i = 0; i < panels; i++) {
    const x = 0.32 + (i + 0.5) * each;
    // They never open quite flat
    const lean = (i % 2 ? 1 : -1) * 0.09;
    const panel = new BoxGeometry(each * 0.95, 0.035, width).rotateZ(lean).translate(x, 0, 0);
    parts.push(piece(panel, finishes.paint, [each, width]));
    for (const at of [-0.3, 0, 0.3]) {
      const pipe = new CylinderGeometry(0.012, 0.012, each * 0.92, 6)
        .rotateZ(Math.PI / 2 + lean)
        .translate(x, 0.028, at * width);
      parts.push(piece(pipe, finishes.alloy, [0.08, each]));
    }
    for (const side of [-1, 1]) {
      const hinge = new CylinderGeometry(0.026, 0.026, 0.1, 10)
        .rotateX(Math.PI / 2)
        .translate(0.32 + i * each, (i % 2 ? 1 : -1) * 0.045, side * width * 0.38);
      parts.push(piece(hinge, finishes.steel, [0.2, 0.1]));
    }
  }
  parts.push(bar([0, 0, -width * 0.38], [0.34, 0, -width * 0.38], 0.03, finishes.alloy));
  parts.push(bar([0, 0, width * 0.38], [0.34, 0, width * 0.38], 0.03, finishes.alloy));
  parts.push(box([0.1, 0.16, width * 0.9], [0.02, 0, 0], finishes.anodised));
  return assemble(parts);
}

/** A high-gain dish facing +Z on a mount at the origin */
export function dish(radius: number, lite: boolean) {
  const sides = lite ? 28 : 56;
  const depth = radius * 0.36;
  const steps = 12;
  const bowl = Array.from({ length: steps + 1 }, (_, i) => {
    const r = (i / steps) * radius;
    return new Vector2(Math.max(r, 0.001), (r / radius) * (r / radius) * depth);
  });
  // Front face, then the same curve back down behind it
  const shell = [
    ...bowl,
    ...bowl
      .slice()
      .reverse()
      .map((point) => new Vector2(point.x, point.y - 0.03)),
  ];
  const feed: Point = [0, 0, radius * 0.95 + 0.28];
  return assemble([
    piece(
      new LatheGeometry(shell, sides).rotateX(Math.PI / 2).translate(0, 0, 0.28),
      finishes.paint,
      [radius * 6.3, radius]
    ),
    piece(
      new TorusGeometry(radius, 0.018, 6, sides).translate(0, 0, 0.28 + depth),
      finishes.alloy,
      [radius * 6.3, 0.1]
    ),
    // The feed, on three legs
    ...[0, 1, 2].map((i) => {
      const angle = (i / 3) * Math.PI * 2 + 0.4;
      return bar(
        [Math.cos(angle) * radius * 0.9, Math.sin(angle) * radius * 0.9, 0.28 + depth * 0.81],
        feed,
        0.013,
        finishes.alloy,
        6
      );
    }),
    piece(
      new CylinderGeometry(0.06, 0.09, 0.2, 14).rotateX(Math.PI / 2).translate(...feed),
      finishes.foil,
      [0.5, 0.2]
    ),
    // Behind it: ribs, the drive and its gimbal
    ...[0, 1, 2, 3, 4, 5].map((i) => {
      const angle = (i / 6) * Math.PI * 2;
      return bar(
        [Math.cos(angle) * 0.1, Math.sin(angle) * 0.1, 0.16],
        [Math.cos(angle) * radius * 0.7, Math.sin(angle) * radius * 0.7, 0.26 + depth * 0.45],
        0.016,
        finishes.anodised,
        6
      );
    }),
    piece(
      new CylinderGeometry(0.13, 0.13, 0.2, 18).rotateX(Math.PI / 2).translate(0, 0, 0.12),
      finishes.anodised,
      [0.8, 0.2]
    ),
    piece(new CylinderGeometry(0.1, 0.1, 0.34, 18), finishes.steel, [0.6, 0.34]),
  ]);
}

/** A sensor boom: what tests everything else. Out along +X, its cameras looking back at the tower */
export function inspectionBoom(length: number) {
  const tip = length;
  return assemble([
    box([0.12, 0.34, 0.34], [0.02, 0, 0], finishes.anodised),
    bar([0, 0.09, 0], [tip, 0.03, 0], 0.024, finishes.paint, 10),
    bar([0, -0.09, 0.08], [tip, -0.02, 0], 0.016, finishes.alloy),
    bar([0, -0.09, -0.08], [tip, -0.02, 0], 0.016, finishes.alloy),
    ...[0.25, 0.5, 0.75].map((t) =>
      box([0.03, 0.16 * (1.1 - t), 0.16 * (1.1 - t)], [tip * t, 0, 0], finishes.alloy)
    ),
    box([0.2, 0.2, 0.3], [tip, 0.02, 0], finishes.foil),
    ...[-0.08, 0.08].map((z) =>
      piece(
        new CylinderGeometry(0.052, 0.045, 0.14, 16)
          .rotateZ(Math.PI / 2)
          .translate(tip - 0.15, 0.03, z),
        finishes.black
      )
    ),
  ]);
}

/** A bank of aerials: whips and a flat panel, along +Y */
export function aerials() {
  return assemble([
    box([0.5, 0.05, 0.2], [0, 0, 0], finishes.anodised),
    bar([-0.18, 0, 0], [-0.2, 1.15, 0.02], 0.011, finishes.alloy, 6),
    bar([0, 0, 0], [0, 0.85, 0], 0.011, finishes.alloy, 6),
    bar([0.18, 0, 0], [0.2, 1.4, -0.02], 0.011, finishes.alloy, 6),
    box([0.03, 0.4, 0.26], [0, 0.35, 0.02], finishes.paint),
  ]);
}

/** Two links of the manipulator arm, each along +Y from its joint */
export function armLink(length: number, radius: number, sides: number) {
  return assemble([
    piece(
      new CylinderGeometry(radius * 1.35, radius * 1.35, radius * 3.4, sides).rotateX(Math.PI / 2),
      finishes.steel,
      [radius * 8.5, radius * 3.4]
    ),
    piece(
      new CylinderGeometry(radius * 1.05, radius * 1.05, radius * 3.7, sides).rotateX(Math.PI / 2),
      finishes.black,
      [radius * 6.3, radius * 3.7]
    ),
    piece(
      new CylinderGeometry(radius * 0.92, radius, length - radius * 2.4, sides).translate(
        0,
        length / 2,
        0
      ),
      finishes.paint,
      [radius * 6.3, length]
    ),
    ...[0.3, 0.7].map((t) =>
      piece(
        new CylinderGeometry(radius * 1.08, radius * 1.08, 0.05, sides).translate(0, length * t, 0),
        finishes.alloy,
        [radius * 6.5, 0.05]
      )
    ),
    bar(
      [radius * 1.2, length * 0.14, 0],
      [radius * 1.2, length * 0.86, 0],
      0.014,
      finishes.amber,
      6
    ),
    bar(
      [-radius * 1.12, length * 0.1, 0.03],
      [-radius * 1.12, length * 0.9, 0.03],
      0.012,
      finishes.black,
      6
    ),
  ]);
}

/** The arm's hand: a wrist, two fingers and a lamp's worth of fittings, along +Y */
export function armHand(sides: number) {
  return assemble([
    piece(
      new CylinderGeometry(0.11, 0.11, 0.26, sides).rotateX(Math.PI / 2),
      finishes.steel,
      [0.7, 0.26]
    ),
    piece(
      new CylinderGeometry(0.085, 0.1, 0.3, sides).translate(0, 0.18, 0),
      finishes.anodised,
      [0.6, 0.3]
    ),
    piece(new CylinderGeometry(0.105, 0.105, 0.05, sides).translate(0, 0.33, 0), finishes.amber),
    ...[-1, 1].map((side) => box([0.05, 0.22, 0.08], [side * 0.08, 0.44, 0], finishes.black)),
  ]);
}

/** The open berth at the top: a docking ring with its guides up, waiting for the next module */
export function berth(lite: boolean) {
  const sides = lite ? 28 : 56;
  return assemble([
    ring(0.5, 0.74, -0.16, 0.16, finishes.paint, sides),
    ring(0.5, 0.79, 0.1, 0.18, finishes.alloy, sides),
    ring(0.02, 0.52, 0.02, 0.06, finishes.black, sides),
    ring(0.24, 0.3, 0.05, 0.1, finishes.alloy, sides),
    ...round(3, () => box([0.05, 0.4, 0.26], [0.66, 0.3, 0], finishes.alloy)),
    ...round(12, () => box([0.075, 0.2, 0.1], [0.77, 0, 0], finishes.anodised)),
  ]);
}

/** A sign plate on the mast, its bolts and its brackets */
export const signSize = { width: 1, height: 0.53 };
export function signPlate() {
  const { width, height } = signSize;
  return assemble([
    box([width + 0.06, height + 0.06, 0.03], [0, 0, -0.02], finishes.anodised),
    ...[-1, 1].flatMap((sx) => [
      box([0.05, height * 0.8, 0.14], [sx * 0.24, 0, -0.1], finishes.alloy),
    ]),
  ]);
}

/**
 * What is painted on a role's sign: the year it began, stencilled, and for
 * a run of roles in one place a bar for every level reached
 */
export function signTexture(year: string, level: number, levels: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 272;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const face =
    getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() ||
    'system-ui, sans-serif';
  const draw = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#d9d7cf';
    ctx.fillRect(0, 0, 512, 272);
    ctx.fillStyle = '#17191e';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = `600 ${levels > 1 ? 118 : 132}px ${face}`;
    const middle = levels > 1 ? 104 : 142;
    const width = ctx.measureText(year).width;
    const squeeze = Math.min(1, 440 / width);
    ctx.save();
    ctx.translate(256, middle);
    ctx.scale(squeeze, 1);
    ctx.fillText(year, 0, 0);
    ctx.restore();
    // Level: painted for each one reached, outlined for those still above
    if (levels > 1) {
      const gap = 14;
      const each = (440 - gap * (levels - 1)) / levels;
      for (let i = 0; i < levels; i++) {
        ctx.fillStyle = i < level ? '#1f5f4c' : 'rgba(23, 25, 30, 0.16)';
        ctx.fillRect(36 + i * (each + gap), 200, each, 34);
      }
    }
    // Years of sun and gloves
    ctx.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 90; i++) {
      const x = (i * 197.3) % 512;
      const y = (i * 83.7) % 272;
      ctx.fillStyle = `rgba(226, 224, 216, ${0.25 + ((i * 37) % 10) / 22})`;
      ctx.fillRect(x, y, 2 + ((i * 13) % 16), 1 + ((i * 7) % 2));
    }
    texture.needsUpdate = true;
  };
  draw();
  document.fonts?.load(`600 118px ${face}`).then(draw, () => undefined);
  return texture;
}
