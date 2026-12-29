import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

import { latLngToVector3 } from '../utils';

/* ------------------------------------------------------------------
   Where the real sun is over the real Earth, and how the contact
   station's globe is turned to show it. The terminator is worked out
   from the clock, so the Earth on the page is lit as the one outside is:
   at night the visitor sees Britain's city lights.
   ------------------------------------------------------------------ */

const { degToRad, euclideanModulo, lerp, radToDeg, smoothstep } = MathUtils;
const day = 86_400_000;
/** Noon on 1 January 2000, the epoch the sums below count from */
const epoch = Date.UTC(2000, 0, 1, 12);

/** Peterborough */
export const home = { lat: 52.57, lng: -0.24 };

export interface LatLng {
  lat: number;
  lng: number;
}

/** The point on Earth with the sun straight overhead (good to a few hundredths of a degree) */
export function subsolarPoint(time: number, out: LatLng = { lat: 0, lng: 0 }) {
  const days = (time - epoch) / day;
  const anomaly = degToRad(357.529 + 0.98560028 * days);
  const longitude = degToRad(
    280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)
  );
  const tilt = degToRad(23.439 - 0.00000036 * days);
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude));
  const sidereal = 280.46062 + 360.98564737 * days;
  out.lat = radToDeg(Math.asin(Math.sin(tilt) * Math.sin(longitude)));
  out.lng = euclideanModulo(radToDeg(ascension) - sidereal + 180, 360) - 180;
  return out;
}

/** How far round the globe the sun is kept as it goes behind it (degrees): just past its right-hand edge */
const beyond = 194;

/**
 * The point on Earth the camera looks straight down on at rest. Britain is
 * always on show, a little above the middle, and the view leans round it
 * with the time of day so that the light comes across the globe: from the
 * left through the afternoon and evening, never square on from behind the
 * camera (a flat, full Earth) at noon.
 *
 * Late in the evening the sun goes behind the globe. On the left it would
 * come out behind the page's headline, so it crosses over and rises past the
 * right-hand edge instead
 */
export function restingView(sun: LatLng, out: LatLng = { lat: 0, lng: 0 }) {
  // Hours past noon in Britain, as an angle
  const hour = euclideanModulo(-sun.lng, 360);
  const across = 2 + 21 * Math.cos(degToRad(hour));
  const behind = Math.max(across, Math.min(beyond - hour, 34));
  out.lat = 32;
  out.lng = lerp(across, behind, smoothstep(hour, 148, 152) * (hour > 300 ? 0 : 1));
  return out;
}

const yAxis = new Vector3(0, 1, 0);
const zAxis = new Vector3(0, 0, 1);
const across = new Vector3();
const upward = new Vector3();
const facing = new Vector3();
const onGlobe = new Matrix4();
const inWorld = new Matrix4();
const lean = new Quaternion();

function basis(towards: Vector3, out: Matrix4) {
  across.crossVectors(yAxis, towards).normalize();
  upward.crossVectors(towards, across);
  return out.makeBasis(across, upward, towards);
}

/**
 * Turns the globe so that `view` faces the camera (`towards`: the unit
 * vector from its centre to the camera) with north up, leaning a little
 */
export function faceGlobe(view: LatLng, towards: Vector3, roll: number, out: Quaternion) {
  basis(latLngToVector3(view.lat, view.lng, 1, facing), onGlobe);
  basis(towards, inWorld);
  out.setFromRotationMatrix(inWorld.multiply(onGlobe.transpose()));
  // After the turn: about the line of sight
  lean.setFromAxisAngle(zAxis.copy(towards), roll);
  return out.premultiply(lean);
}
