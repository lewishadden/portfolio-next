import {
  clampPose,
  codeAlphabet,
  codeLength,
  codeLife,
  maxShipSpeed,
  readClientMessage,
} from './protocol';

import type { ClientMessage, LinkSide, Pose, ServerMessage, ShipWire } from './protocol';

/* ------------------------------------------------------------------
   The live layer's server side, in one plain module: it knows nothing of
   Vercel, Next or `ws`, only of sockets with `send` and `close`, so the
   same code runs behind a Vercel Function (app/api/live/socket), a local
   server (localServer.ts) and the tests.

   Everything lives in this process's memory and goes with it. Nothing is
   stored or logged, and nothing about a connection (an address, a place, a
   browser) is even read. On Vercel each function instance is a sector of
   its own: visitors on different instances don't see each other, and two
   devices on different ones can't be introduced. New connections land on any
   of the instances in use, so the browsers see to it themselves: a desktop
   posts its code on several (utils/live/link), and a visitor alone in their
   sector looks in on another now and then (utils/live/sector).

   Nobody is trusted: a message that isn't exactly one of protocol.ts's ends
   its connection, every connection has an allowance of messages, positions
   are held to the world and to the speed a ship can do, and connections,
   rooms and codes are all capped.
   ------------------------------------------------------------------ */

export interface LiveSocket {
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
  /** Bytes waiting to go out */
  readonly bufferedAmount: number;
}

export interface LiveConnection {
  /** A message as it arrived: text, or anything else (which is refused) */
  receive: (data: unknown) => void;
  /** The socket closed, from either end */
  closed: () => void;
}

export interface HubOptions {
  now?: () => number;
  /** False: the test calls `tick` itself */
  timers?: boolean;
}

/** Connections at once on one server: far under the 1,024 files a Vercel instance may hold open */
export const maxConnections = 120;
/** You and a dozen others */
export const roomSize = 13;
export const maxRooms = 8;
/** Phones and desktops waiting to be introduced */
const maxWaiting = 40;

/** How often ships that moved are passed on (ms): twice as often as each says so, so none waits long */
const beat = 50;
/** How often quiet connections and old codes are looked for (ms) */
const sweepEvery = 1_000;
/** A connection has this long to say what it is for, and may go this long without a word (ms) */
const introTime = 5_000;
const silence = 25_000;
/** Past this much waiting to go out, a client misses beats; past the second, it is cut off (bytes) */
const slow = 32_000;
const stuck = 512_000;
/** Warning given before the platform ends the connection (ms) */
export const renewAhead = 25_000;

/** Messages a second each connection may keep up, and how many it may save up */
const allowance = { rate: 50, burst: 100 };
/** A phone and a desktop describe themselves a few times at most in one connection */
const maxSignals = 12;

/** Why a connection was closed, for the network panel; clients only look at the messages */
const refused = 1008;
const gone = 1001;

interface Member {
  key: string;
  id: string;
  room: Room | null;
  pose: Pose | null;
  at: number;
  /** Moved since the last beat */
  moved: boolean;
  /** Needs every ship, not only those that moved: new here, or fell behind */
  fresh: boolean;
  connection: Connection;
}

interface Room {
  members: Set<Member>;
  gone: string[];
}

interface Connection {
  socket: LiveSocket;
  open: boolean;
  since: number;
  heard: number;
  renewAt: number;
  tokens: number;
  tokensAt: number;
  signals: number;
  /** The connection's part in a link, once it has one */
  side: LinkSide | null;
  peer: Connection | null;
  /** Host: what it is waiting under, and the key that proves a code is its own */
  waiting: string;
  owner: string;
  waitingUntil: number;
  member: Member | null;
}

const letters = codeAlphabet.length;
/** The most a byte can be and still pick every letter equally often */
const fair = 256 - (256 % letters);

function randomFrom(length: number) {
  let out = '';
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (byte < fair && out.length < length) out += codeAlphabet[byte % letters];
    }
  }
  return out;
}

export function createHub({ now = () => performance.now(), timers = true }: HubOptions = {}) {
  const connections = new Set<Connection>();
  const rooms = new Set<Room>();
  /** Desktops waiting to be met, by code or key */
  const waiting = new Map<string, Connection>();
  const started = now();
  const name = randomFrom(4);
  let sweepAt = 0;
  let beatTimer: ReturnType<typeof setInterval> | null = null;
  let sweepTimer: ReturnType<typeof setInterval> | null = null;

  const send = (connection: Connection, message: ServerMessage) => {
    if (!connection.open) return;
    if (connection.socket.bufferedAmount > stuck) {
      end(connection, refused, 'too slow');
      return;
    }
    connection.socket.send(JSON.stringify(message));
  };

  /** Forgets a connection, tells whoever it was with, and closes it */
  function end(connection: Connection, code = gone, reason = '') {
    if (!connection.open) return;
    connection.open = false;
    connections.delete(connection);
    stopWaiting(connection);
    leaveRoom(connection.member);
    connection.member = null;
    const { peer } = connection;
    connection.peer = null;
    if (peer) {
      peer.peer = null;
      send(peer, { t: 'left' });
    }
    connection.socket.close(code, reason);
    schedule();
  }

  function stopWaiting(connection: Connection) {
    if (waiting.get(connection.waiting) === connection) waiting.delete(connection.waiting);
    connection.waiting = '';
  }

  /* ----------------- The sector ----------------- */

  function leaveRoom(member: Member | null) {
    const room = member?.room;
    if (!member || !room) return;
    member.room = null;
    room.members.delete(member);
    if (member.pose) room.gone.push(member.id);
    if (!room.members.size) rooms.delete(room);
  }

  /** The fullest room with a place, so visitors meet; null when every one is full */
  function findRoom() {
    let best: Room | null = null;
    for (const room of rooms) {
      if (room.members.size < roomSize && room.members.size > (best?.members.size ?? 0))
        best = room;
    }
    if (best) return best;
    if (rooms.size >= maxRooms) return null;
    const room: Room = { members: new Set(), gone: [] };
    rooms.add(room);
    return room;
  }

  function roam(connection: Connection, key: string) {
    // The same visit on a new connection (the old one is about to run out, or
    // died without a word): the ship carries on where it is, under its own name
    for (const other of connections) {
      const member = other.member;
      if (!member || member.key !== key) continue;
      other.member = null;
      member.connection = connection;
      member.fresh = true;
      connection.member = member;
      send(connection, { t: 'welcome' });
      end(other, gone, 'replaced');
      return;
    }
    const room = findRoom();
    if (!room) {
      send(connection, { t: 'full' });
      end(connection, gone, 'full');
      return;
    }
    const member: Member = {
      key,
      id: randomFrom(8),
      room,
      pose: null,
      at: now(),
      moved: false,
      fresh: true,
      connection,
    };
    room.members.add(member);
    connection.member = member;
    send(connection, { t: 'welcome' });
  }

  /** Where a ship says it is, no further from where it was than a ship can fly */
  function move(member: Member, pose: Pose) {
    const t = now();
    const last = member.pose;
    if (last) {
      const [dx, dy, dz] = [pose[0] - last[0], pose[1] - last[1], pose[2] - last[2]];
      const distance = Math.hypot(dx, dy, dz);
      // Messages bunch up on the way: allow for a late one
      const reach = maxShipSpeed * (Math.min((t - member.at) / 1000, 2) + 0.15);
      if (distance > reach) {
        const k = reach / distance;
        pose = clampPose([last[0] + dx * k, last[1] + dy * k, last[2] + dz * k, pose[3], pose[4]]);
      }
    }
    member.at = t;
    if (last && last.every((value, i) => value === pose[i])) return;
    member.pose = pose;
    member.moved = true;
  }

  function passOnShips() {
    const t = now();
    const at = Math.round(t - started);
    for (const room of rooms) {
      const { members } = room;
      const ships = [...members].filter((member) => member.pose);
      for (const member of members) {
        // A client that can't keep up misses this beat, and gets every ship at the next
        if (member.connection.socket.bufferedAmount > slow) {
          member.fresh = true;
          continue;
        }
        const s: ShipWire[] = ships
          .filter((ship) => ship !== member && (ship.moved || member.fresh))
          .map((ship) => [ship.id, Math.round(t - ship.at), ...(ship.pose as Pose)]);
        if (s.length || room.gone.length) {
          send(member.connection, { t: 'ships', at, s, gone: room.gone });
        }
        member.fresh = false;
      }
      for (const ship of ships) ship.moved = false;
      room.gone = [];
    }
  }

  /* ----------------- A phone and a desktop ----------------- */

  /** Waits under a code (a new one if it is empty), or with none at all under the key itself */
  function wait(connection: Connection, key: string, code: string | null) {
    stopWaiting(connection);
    let place = code ?? key;
    while (!place || (!code && waiting.has(place) && place !== key)) {
      place = randomFrom(codeLength);
    }
    const before = waiting.get(place);
    if (before ? before.owner !== key : waiting.size >= maxWaiting) {
      send(connection, { t: 'full' });
      end(connection, gone, 'full');
      return;
    }
    connection.side = 'host';
    connection.owner = key;
    connection.waiting = place;
    connection.waitingUntil = now() + codeLife;
    waiting.set(place, connection);
    // The same desktop, on a newer connection
    if (before && before !== connection) end(before, gone, 'replaced');
    send(connection, { t: 'code', code: code === null ? '' : place });
  }

  function join(connection: Connection, name: string) {
    connection.side = 'phone';
    const found = waiting.get(name);
    if (!found || found.waitingUntil < now()) {
      // One guess a connection
      send(connection, { t: 'nobody' });
      end(connection, gone, 'nobody');
      return;
    }
    // Single use
    stopWaiting(found);
    found.peer = connection;
    connection.peer = found;
    send(found, { t: 'paired' });
    send(connection, { t: 'paired' });
  }

  /* ----------------- Messages ----------------- */

  /** Whether the connection may say something more now */
  function allowed(connection: Connection) {
    const t = now();
    connection.tokens = Math.min(
      allowance.burst,
      connection.tokens + ((t - connection.tokensAt) / 1000) * allowance.rate
    );
    connection.tokensAt = t;
    if (connection.tokens < 1) return false;
    connection.tokens -= 1;
    return true;
  }

  /** Does what a message asks; false when this connection has no business asking it */
  function handle(connection: Connection, message: ClientMessage): boolean {
    const { member, side, peer } = connection;
    const settled = !!member || !!side;
    switch (message.t) {
      case 'ping':
        send(connection, { t: 'pong', on: name });
        return true;
      case 'roam':
        if (settled) return false;
        roam(connection, message.key);
        return true;
      case 'at':
        if (!member) return false;
        move(member, message.p);
        return true;
      case 'host':
      case 'meet':
        // Again, once its code ran out or its phone left
        if (member || side === 'phone' || peer) return false;
        wait(connection, message.key, message.t === 'host' ? message.code : null);
        return true;
      case 'join':
        if (settled) return false;
        join(connection, message.code || message.key);
        return true;
      case 'signal':
        connection.signals += 1;
        if (connection.signals > maxSignals) return false;
        // Whoever it was for may have just left: that isn't this one's fault
        if (peer) send(peer, message);
        return true;
      case 'peer':
        // Controls are only worth having now: a phone that can't keep up misses some
        if (peer && peer.socket.bufferedAmount < slow) send(peer, message);
        return true;
    }
  }

  function sweep() {
    const t = now();
    sweepAt = t + sweepEvery;
    for (const connection of [...connections]) {
      const idle = !connection.member && !connection.side && t - connection.since > introTime;
      if (idle || t - connection.heard > silence) {
        end(connection, gone, 'quiet');
      } else if (connection.waiting && t > connection.waitingUntil) {
        stopWaiting(connection);
        send(connection, { t: 'expired' });
      } else if (t > connection.renewAt) {
        connection.renewAt = Infinity;
        send(connection, { t: 'renew' });
      }
    }
  }

  function tick() {
    passOnShips();
    if (now() >= sweepAt) sweep();
  }

  /** Timers run only while there is something to do, so an idle server costs nothing */
  function schedule() {
    if (!timers) return;
    const company = [...rooms].some((room) => room.members.size > 1 || room.gone.length);
    if (company && !beatTimer) {
      beatTimer = setInterval(() => {
        passOnShips();
        schedule();
      }, beat);
    } else if (!company && beatTimer) {
      clearInterval(beatTimer);
      beatTimer = null;
    }
    if (connections.size && !sweepTimer) sweepTimer = setInterval(sweep, sweepEvery);
    else if (!connections.size && sweepTimer) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }
  }

  /** Takes on a socket. `life`: how long the platform lets it live (ms) */
  function connect(socket: LiveSocket, life = Infinity): LiveConnection {
    const t = now();
    const connection: Connection = {
      socket,
      open: true,
      since: t,
      heard: t,
      renewAt: t + Math.max(life - renewAhead, renewAhead),
      tokens: allowance.burst,
      tokensAt: t,
      signals: 0,
      side: null,
      peer: null,
      waiting: '',
      owner: '',
      waitingUntil: 0,
      member: null,
    };
    connections.add(connection);
    if (connections.size > maxConnections) {
      send(connection, { t: 'full' });
      end(connection, gone, 'full');
    }
    schedule();
    return {
      receive(data) {
        if (!connection.open) return;
        connection.heard = now();
        const message = allowed(connection) ? readClientMessage(data, connection.side) : null;
        if (!message || !handle(connection, message)) end(connection, refused, 'refused');
        schedule();
      },
      closed: () => end(connection),
    };
  }

  return {
    connect,
    tick,
    counts: () => ({ connections: connections.size, rooms: rooms.size, waiting: waiting.size }),
  };
}

export type Hub = ReturnType<typeof createHub>;

const hubKey = Symbol.for('portfolio.live.hub');

/** This process's hub: one, however many times the module is loaded (the dev server reloads it) */
export function sharedHub(): Hub {
  const store = globalThis as { [hubKey]?: Hub };
  return (store[hubKey] ??= createHub());
}
