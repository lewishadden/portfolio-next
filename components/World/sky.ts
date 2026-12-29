import { Vector3 } from 'three';

/**
 * Fixed features of the sky, shared by everything lit by or drawn in it:
 * the sun (key light, shadows, sky glow, flare, the planet's terminator)
 * and the landmark planet and moon.
 */

/** Towards the sun: from the left and a little above, square on to the stations' cameras, so everything is half lit */
export const sunDirection = new Vector3(-0.8, 0.42, -0.08).normalize();

/** The giant planet hanging below the stations, and its moon (world space, never fogged) */
export const planet = { position: new Vector3(560, -470, -1050), radius: 150 };
export const moon = { position: new Vector3(820, -90, -1250), radius: 30 };
