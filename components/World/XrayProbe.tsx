'use client';

import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';

import { stationPositions } from './stations';
import { notePoints, xray, xrayNotes } from './xray';

import type { StationKey } from './stations';

const point = new Vector3();

/** Projects the current station's X-ray notes onto the screen for the overlay */
export function XrayProbe({ station }: { station: StationKey }) {
  const invalidate = useThree((state) => state.invalidate);
  // Drawn on demand (reduced motion), nothing else asks for the frames the
  // drawing comes and goes in, or for the one its cost is counted on
  useEffect(() => xray.subscribe(() => invalidate(60)), [invalidate]);

  useFrame(({ camera, size }) => {
    if (!xray.get()) return;
    const notes = xrayNotes[station] ?? [];
    notePoints.length = notes.length;
    notes.forEach((note, i) => {
      point
        .fromArray(note.at)
        .add({
          x: stationPositions[station][0],
          y: stationPositions[station][1],
          z: stationPositions[station][2],
        })
        .project(camera);
      const x = (point.x * 0.5 + 0.5) * size.width;
      const y = (0.5 - point.y * 0.5) * size.height;
      const shown = point.z < 1 && x > 40 && x < size.width - 40 && y > 90 && y < size.height - 60;
      notePoints[i] = { x, y, shown };
    });
  });
  return null;
}
