'use client';

import { useMemo } from 'react';
import { BoxGeometry, CylinderGeometry } from 'three';

import { assemble, finishes, hardwareMaterials, piece } from './hardware';

import type { BufferGeometry } from 'three';
import type { GroupProps } from './types';

/**
 * The yard's mast: a square lattice of real metal along +Y. Bare longerons,
 * painted battens, a brace flat on every face, dark fittings where they
 * meet, and a run of pipes down one side. One draw call
 */
function mastGeometry(length: number, size: number, bay: number) {
  const parts: BufferGeometry[] = [];
  const half = size / 2;
  const count = Math.round(length / bay);
  const step = length / count;
  const corners = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ] as const;
  for (const [x, z] of corners)
    parts.push(
      piece(
        new CylinderGeometry(0.026, 0.026, length, 8).translate(x, length / 2, z),
        finishes.alloy,
        [0.16, length]
      )
    );
  const diagonal = Math.hypot(step, size);
  const tilt = Math.atan2(size, step);
  for (let i = 0; i <= count; i++) {
    const y = i * step;
    for (const [x, z] of corners)
      parts.push(piece(new BoxGeometry(0.075, 0.08, 0.075).translate(x, y, z), finishes.anodised));
    for (let side = 0; side < 4; side++) {
      const angle = (side * Math.PI) / 2;
      // Each face's rods are built facing +Z, then turned to their side of the mast
      parts.push(
        piece(
          new CylinderGeometry(0.017, 0.017, size, 6)
            .rotateZ(Math.PI / 2)
            .translate(0, y, half)
            .rotateY(angle),
          finishes.paint,
          [0.1, size]
        )
      );
      if (i === count) continue;
      parts.push(
        piece(
          new CylinderGeometry(0.012, 0.012, diagonal, 6)
            .rotateZ((i + side) % 2 ? tilt : -tilt)
            .translate(0, y + step / 2, half)
            .rotateY(angle),
          finishes.alloy,
          [0.08, diagonal]
        )
      );
    }
  }
  // Pipes and cables up the inside of the front face
  const runs = [
    { x: -0.07, radius: 0.026, kind: finishes.foil },
    { x: 0, radius: 0.02, kind: finishes.paint },
    { x: 0.055, radius: 0.014, kind: finishes.black },
  ];
  for (const { x, radius, kind } of runs)
    parts.push(
      piece(
        new CylinderGeometry(radius, radius, length, 8).translate(x, length / 2, half - 0.07),
        kind,
        [radius * 6.3, length]
      )
    );
  // A box of electronics or a tank every few bays
  for (let i = 2; i < count; i += 5) {
    const y = i * step + step / 2;
    const side = (i % 2) * 2 - 1;
    parts.push(
      piece(
        new BoxGeometry(0.16, step * 0.72, 0.26).translate(side * (half + 0.09), y, 0),
        i % 3 ? finishes.foil : finishes.paint,
        [0.4, 0.4]
      )
    );
  }
  return assemble(parts);
}

export function Mast({
  length,
  size = 0.46,
  bay = 0.5,
  ...props
}: GroupProps & { length: number; size?: number; bay?: number }) {
  const geometry = useMemo(() => mastGeometry(length, size, bay), [length, size, bay]);
  return (
    <group {...props}>
      <mesh
        geometry={geometry}
        material={hardwareMaterials().metal}
        castShadow
        receiveShadow
        dispose={null}
      />
    </group>
  );
}
