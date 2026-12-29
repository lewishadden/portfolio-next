import { stationForPath, stationPositions } from './routes';

/** How far apart two pages' stations are, in the world's own units (km, as the instruments count) */
export function rangeBetween(from: string, to: string) {
  const [ax, ay, az] = stationPositions[stationForPath(from)];
  const [bx, by, bz] = stationPositions[stationForPath(to)];
  return Math.round(Math.hypot(ax - bx, ay - by, az - bz));
}
