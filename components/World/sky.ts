import { Vector3 } from 'three';

/**
 * Towards the sun, shared by everything it lights: from the left and a
 * little above, square on to the stations' cameras, so everything is half
 * lit, half in shadow. The skies painted for each station are in skies.ts.
 */
export const sunDirection = new Vector3(-0.8, 0.42, -0.08).normalize();
