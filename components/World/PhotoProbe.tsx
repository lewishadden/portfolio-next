'use client';

import { useFrame } from '@react-three/fiber';

import { deliverPicture, pictureWanted } from './photo';

/**
 * Hands photo mode the frame just drawn. The canvas doesn't keep its picture
 * between frames, so it has to be read in the same breath, after the
 * composer (and the stats) have finished with it
 */
export function PhotoProbe() {
  useFrame(({ gl }) => {
    if (!pictureWanted()) return;
    gl.domElement.toBlob((picture) => deliverPicture(picture), 'image/png');
  }, 3);
  return null;
}
