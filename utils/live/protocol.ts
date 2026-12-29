import { stationKeys } from '@/components/World/routes';

import type { StationKey } from '@/components/World/routes';

/* ------------------------------------------------------------------
   What travels between browsers and the live layer (utils/live/hub on the
   server), and the only things that may. Two features share it:

   - the sector: visitors in free roam at the same moment see each other as
     ships. A ship is a position and a heading; there is no field for text;
   - the link: a phone flies the desktop's camera. The server introduces the
     two, and carries the controls when they can't reach each other directly.

   Every message, at either end and whichever way it came, goes through the
   parsers here. They accept exactly the shapes below and rebuild them, so
   nothing unexpected is ever passed on: numbers are finite and clamped to
   the world, strings are of a known alphabet and length. Anything else is
   `null`, and whoever sent it is cut off.
   ------------------------------------------------------------------ */

/** Both ends must agree: a page from before a deployment that changed it is told there is no live layer */
export const liveVersion = 1;

/** Longest message the server reads (a WebRTC description is the longest by far) */
export const maxMessage = 12_000;
const maxDescription = 10_000;

/** Where a page asks whether there is a live layer, and for its socket (LiveAddress) */
export const livePath = '/api/live';
export const liveProbe = `${livePath}?v=${liveVersion}`;
export const liveSocketPath = '/api/live/socket';

/* ----------------- The world, as far as a ship may go ----------------- */

/** Free roam turns you back at 520 units from its centre (ExploreControls) */
export const worldCentre = [0, 0, -110] as const;
export const worldReach = 560;
/** Units a second: free roam's boost settles at 70 */
export const maxShipSpeed = 95;
export const maxPitch = 1.4;

/** x, y, z, yaw and pitch (radians) */
export type Pose = [number, number, number, number, number];

const round = (value: number, places: number) => {
  const scale = 10 ** places;
  // No -0, which would be longer to send
  return Math.round(value * scale) / scale || 0;
};
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Finite numbers only: `JSON.parse` lets 1e999 through as Infinity */
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** The nearest pose inside the world, at the precision ships are sent with */
export function clampPose([x, y, z, yaw, pitch]: Pose): Pose {
  const [cx, cy, cz] = worldCentre;
  const distance = Math.hypot(x - cx, y - cy, z - cz);
  const k = distance > worldReach ? worldReach / distance : 1;
  return [
    round(cx + (x - cx) * k, 2),
    round(cy + (y - cy) * k, 2),
    round(cz + (z - cz) * k, 2),
    round(wrapAngle(yaw), 3),
    round(clamp(pitch, -maxPitch, maxPitch), 3),
  ];
}

function readPose(value: unknown): Pose | null {
  if (!Array.isArray(value) || value.length !== 5 || !value.every(isNumber)) return null;
  // Absurd numbers would still survive the clamp: they mean a broken or hostile client
  if (value.some((n) => Math.abs(n) > 1e6)) return null;
  return clampPose(value as Pose);
}

/* ----------------- The phone's controls ----------------- */

export interface Stick {
  /** Counts up with every message: the direct route may deliver them out of order */
  n: number;
  /** Turn and pitch, -1..1 (right and down positive, as on the look stick) */
  x: number;
  y: number;
  /** Throttle, -1..1 (forward positive) */
  throttle: number;
  /** Rise and sink, -1..1 */
  lift: number;
  boost: boolean;
  dock: boolean;
}

/** Sent as an array: [n, x, y, throttle, lift, buttons] */
export type StickWire = [number, number, number, number, number, number];

export const packStick = (stick: Stick): StickWire => [
  stick.n,
  round(stick.x, 3),
  round(stick.y, 3),
  round(stick.throttle, 2),
  round(stick.lift, 2),
  (stick.boost ? 1 : 0) | (stick.dock ? 2 : 0),
];

function readStick(value: unknown): StickWire | null {
  if (!Array.isArray(value) || value.length !== 6 || !value.every(isNumber)) return null;
  const [n, x, y, throttle, lift, buttons] = value;
  if (!Number.isInteger(n) || n < 0 || n > 1e9 || ![0, 1, 2, 3].includes(buttons)) return null;
  const axis = (v: number, places: number) => round(clamp(v, -1, 1), places);
  return [n, axis(x, 3), axis(y, 3), axis(throttle, 2), axis(lift, 2), buttons];
}

export const unpackStick = ([n, x, y, throttle, lift, buttons]: StickWire): Stick => ({
  n,
  x,
  y,
  throttle,
  lift,
  boost: (buttons & 1) === 1,
  dock: (buttons & 2) === 2,
});

/* ----------------- Pairing codes and keys ----------------- */

/** No 0 O 1 I L U: nothing to mistake for something else when typing it in, or to spell with */
export const codeAlphabet = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const codeLength = 6;
/** How long a pairing code can be used for, once (ms) */
export const codeLife = 120_000;

/** A code as typed: any case, with spaces or dashes; '' when it can't be one */
export function readCode(value: unknown) {
  if (typeof value !== 'string' || value.length > 32) return '';
  const code = value.toUpperCase().replace(/[\s-]/g, '');
  return code.length === codeLength && [...code].every((c) => codeAlphabet.includes(c)) ? code : '';
}

/** Keys are 128 random bits, made in the browser: base64url, 22 characters */
const keyShape = /^[\w-]{22}$/;
const isKey = (value: unknown): value is string =>
  typeof value === 'string' && keyShape.test(value);

export function createKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/* ----------------- Between a phone and a desktop ----------------- */

/** What the phone's vibration answers */
export const feels = ['bump', 'dock', 'near', 'select'] as const;
export type Feel = (typeof feels)[number];

/** What the desktop is doing: in free roam, docking, or back on a page */
export const flightStates = ['flying', 'docking', 'page'] as const;
export type FlightState = (typeof flightStates)[number];

/** Carried between the paired devices, directly or through the server */
export type PeerMessage =
  /** Phone → desktop */
  | { t: 'stick'; s: StickWire }
  /** Desktop → phone: something to feel, 0..1 hard */
  | { t: 'feel'; k: Feel; s: number }
  /** Desktop → phone: what it is doing, and the station in docking range ('' for none) */
  | { t: 'view'; state: FlightState; dock: StationKey | '' }
  /** Desktop → phone: where to meet again if they lose each other */
  | { t: 'key'; key: string }
  /** Either way: leaving on purpose, so don't wait */
  | { t: 'over' };

/** Which device a message comes from: each may only send its own kinds */
export type LinkSide = 'host' | 'phone';

/** One device's description of itself for a direct (WebRTC) connection */
export interface Signal {
  type: 'offer' | 'answer';
  sdp: string;
}

const isStation = (value: unknown): value is StationKey | '' =>
  value === '' || stationKeys.includes(value as StationKey);

function readPeer(data: Record<string, unknown>, from: LinkSide): PeerMessage | null {
  if (data.t === 'over') return { t: 'over' };
  if (from === 'phone') {
    const stick = data.t === 'stick' ? readStick(data.s) : null;
    return stick && { t: 'stick', s: stick };
  }
  switch (data.t) {
    case 'feel':
      return feels.includes(data.k as Feel) && isNumber(data.s)
        ? { t: 'feel', k: data.k as Feel, s: round(clamp(data.s, 0, 1), 2) }
        : null;
    case 'view':
      return isStation(data.dock) && flightStates.includes(data.state as FlightState)
        ? { t: 'view', state: data.state as FlightState, dock: data.dock }
        : null;
    case 'key':
      return isKey(data.key) ? { t: 'key', key: data.key } : null;
    default:
      return null;
  }
}

function readSignal(value: unknown, from: LinkSide): Signal | null {
  const signal = value as Partial<Signal> | null;
  // The desktop offers, the phone answers
  if (signal?.type !== (from === 'host' ? 'offer' : 'answer')) return null;
  const { sdp } = signal;
  return typeof sdp === 'string' && sdp.startsWith('v=0') && sdp.length <= maxDescription
    ? { type: signal.type, sdp }
    : null;
}

/* ----------------- To the server ----------------- */

/** The first message says what the connection is for, and it stays that */
export type ClientMessage =
  /** Join the sector. `key` is this visit's own random id; the server never passes it on */
  | { t: 'roam'; key: string }
  | { t: 'at'; p: Pose }
  /**
   * A desktop shows a pairing code: a new one (`code` empty), or the one it is
   * showing already, posted on another server too. `key` is its proof that the
   * code is its own, and later where the two meet again
   */
  | { t: 'host'; key: string; code: string }
  /** A desktop waits to be met again, under a key its phone has */
  | { t: 'meet'; key: string }
  /** A phone with a code, or a key it was given */
  | { t: 'join'; code: string; key: string }
  | { t: 'signal'; d: Signal }
  | { t: 'peer'; m: PeerMessage }
  | { t: 'ping' };

function parse(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'string' || raw.length > maxMessage) return null;
  try {
    const data: unknown = JSON.parse(raw);
    return data !== null && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Reads a message to the server. `side` is the device's part in a link, once it has one */
export function readClientMessage(raw: unknown, side: LinkSide | null): ClientMessage | null {
  const data = parse(raw);
  if (!data) return null;
  switch (data.t) {
    case 'ping':
      return { t: 'ping' };
    case 'roam':
      return isKey(data.key) ? { t: 'roam', key: data.key } : null;
    case 'at': {
      const pose = readPose(data.p);
      return pose && { t: 'at', p: pose };
    }
    case 'host': {
      const code = readCode(data.code);
      if (code !== data.code || !isKey(data.key)) return null;
      return { t: 'host', key: data.key, code };
    }
    case 'meet':
      return isKey(data.key) ? { t: 'meet', key: data.key } : null;
    case 'join': {
      const code = readCode(data.code);
      if (code && data.key === '') return { t: 'join', code, key: '' };
      return data.code === '' && isKey(data.key) ? { t: 'join', code: '', key: data.key } : null;
    }
    case 'signal': {
      const signal = side && readSignal(data.d, side);
      return signal ? { t: 'signal', d: signal } : null;
    }
    case 'peer': {
      const inner = data.m as Record<string, unknown> | null;
      const message = side && inner && typeof inner === 'object' ? readPeer(inner, side) : null;
      return message ? { t: 'peer', m: message } : null;
    }
    default:
      return null;
  }
}

/* ----------------- From the server ----------------- */

/** `age`: how long before the message's `at` the ship was there (ms) */
export type ShipWire = [id: string, age: number, ...pose: Pose];

export type ServerMessage =
  /** In the sector */
  | { t: 'welcome' }
  /** Ships that moved since the last one, and any that left. `at`: the server's clock (ms) */
  | { t: 'ships'; at: number; s: ShipWire[]; gone: string[] }
  /** Waiting, under this pairing code ('' when under a key) */
  | { t: 'code'; code: string }
  /** The code ran out unused */
  | { t: 'expired' }
  | { t: 'paired' }
  /** Nobody is waiting under that code or key, on this server at least */
  | { t: 'nobody' }
  /** The other device's connection closed */
  | { t: 'left' }
  | { t: 'signal'; d: Signal }
  | { t: 'peer'; m: PeerMessage }
  /** No room on this server */
  | { t: 'full' }
  /** This connection ends soon: open the next one */
  | { t: 'renew' }
  /** `on`: this server's own random name, to tell apart the ones a deployment runs */
  | { t: 'pong'; on: string };

const idShape = /^[\w-]{4,12}$/;
const isId = (value: unknown): value is string => typeof value === 'string' && idShape.test(value);
/** More than a sector holds, with room to spare */
const maxShips = 64;

/** Reads a message from the server (or, for `peer`, from the other device through it) */
export function readServerMessage(raw: unknown, side: LinkSide | null): ServerMessage | null {
  const data = parse(raw);
  if (!data) return null;
  switch (data.t) {
    case 'welcome':
    case 'expired':
    case 'paired':
    case 'nobody':
    case 'left':
    case 'full':
    case 'renew':
      return { t: data.t };
    case 'pong':
      return isId(data.on) ? { t: 'pong', on: data.on } : null;
    case 'ships': {
      const { at, s, gone } = data;
      if (!isNumber(at) || !Array.isArray(s) || !Array.isArray(gone)) return null;
      if (s.length > maxShips || gone.length > maxShips || !gone.every(isId)) return null;
      const ships: ShipWire[] = [];
      for (const ship of s as unknown[]) {
        if (!Array.isArray(ship) || !isId(ship[0]) || !isNumber(ship[1])) return null;
        const pose = readPose(ship.slice(2));
        if (!pose) return null;
        ships.push([ship[0], clamp(ship[1], 0, 1e6), ...pose]);
      }
      return { t: 'ships', at, s: ships, gone };
    }
    case 'code': {
      const code = data.code === '' ? '' : readCode(data.code);
      return code === data.code ? { t: 'code', code } : null;
    }
    case 'signal': {
      const signal = side && readSignal(data.d, side === 'host' ? 'phone' : 'host');
      return signal ? { t: 'signal', d: signal } : null;
    }
    case 'peer': {
      const message = side && readPeerMessage(data.m, side === 'host' ? 'phone' : 'host');
      return message ? { t: 'peer', m: message } : null;
    }
    default:
      return null;
  }
}

/** Reads a message that came straight from the other device (parsed already, or as text) */
export function readPeerMessage(value: unknown, from: LinkSide): PeerMessage | null {
  const data = typeof value === 'string' ? parse(value) : (value as Record<string, unknown> | null);
  return data && typeof data === 'object' ? readPeer(data, from) : null;
}

/** What `GET /api/live` answers */
export interface LiveAddress {
  /** Where to open the socket, or null when there is no live layer here */
  socket: string | null;
  /** Local runs: the address a phone on the same network can reach this machine at */
  phoneOrigin?: string;
}
