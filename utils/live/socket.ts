import { liveProbe, readServerMessage } from './protocol';

import type { ClientMessage, LinkSide, LiveAddress, ServerMessage } from './protocol';

/* ----------------- The browser's end of the live socket ----------------- */

/** Said this often, so neither the server nor anything on the way thinks we have gone (ms) */
const pingEvery = 10_000;
/** How long opening a socket may take (ms) */
const openTime = 8_000;

export type LivePlace = LiveAddress & { socket: string };

/** An address found this recently is still good (ms) */
const fresh = 30_000;
let found: LivePlace | null = null;
let foundAt = 0;

/**
 * Asks the site whether there is a live layer, and where. Null when there is
 * none, we are offline or the answer makes no sense: nothing to try, and
 * nothing in the console.
 */
export async function findLive(): Promise<LivePlace | null> {
  if (!navigator.onLine) return null;
  if (found && performance.now() - foundAt < fresh) return found;
  found = await ask();
  foundAt = performance.now();
  return found;
}

/** The last address failed: ask again before the next try */
export function forgetLive() {
  found = null;
}

async function ask(): Promise<LivePlace | null> {
  try {
    const response = await fetch(liveProbe, { cache: 'no-store' });
    if (!response.ok) return null;
    const { socket, phoneOrigin } = (await response.json()) as Partial<LiveAddress>;
    if (typeof socket !== 'string') return null;
    const url = new URL(socket, window.location.href);
    if (url.hostname !== window.location.hostname) return null;
    url.protocol = url.protocol.replace('http', 'ws');
    return {
      socket: url.href,
      ...(typeof phoneOrigin === 'string' && { phoneOrigin }),
    };
  } catch {
    return null;
  }
}

export interface Wire {
  send: (message: ClientMessage) => void;
  close: () => void;
  /** Bytes still waiting to go out */
  buffered: () => number;
}

/**
 * Opens a socket. `first` is what it says as it opens. Every message is read
 * strictly; one that makes no sense is ignored. `onClose` is called once,
 * however it ends, unless we closed it.
 */
export function openWire(
  address: string,
  side: LinkSide | null,
  first: ClientMessage,
  onMessage: (message: ServerMessage) => void,
  onClose: () => void
): Wire {
  const socket = new WebSocket(address);
  let ours = false;
  let over = false;
  let said = performance.now();

  const ended = () => {
    if (over) return;
    over = true;
    window.clearInterval(ping);
    window.clearTimeout(patience);
    if (!ours) onClose();
  };
  const send = (message: ClientMessage) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    said = performance.now();
    socket.send(JSON.stringify(message));
  };
  const ping = window.setInterval(() => {
    if (performance.now() - said > pingEvery - 500) send({ t: 'ping' });
  }, pingEvery / 2);
  const patience = window.setTimeout(() => {
    if (socket.readyState === WebSocket.CONNECTING) {
      ended();
      socket.close();
    }
  }, openTime);

  socket.addEventListener('open', () => {
    // Closed while it was still opening
    if (over) socket.close();
    else send(first);
  });
  socket.addEventListener('message', (event) => {
    if (over) return;
    const message = readServerMessage(event.data, side);
    if (message) onMessage(message);
  });
  socket.addEventListener('close', ended);

  return {
    send,
    close() {
      ours = true;
      ended();
      // Closing one that is still opening writes a warning to the console: it closes as it opens
      if (socket.readyState === WebSocket.OPEN) socket.close(1000);
    },
    buffered: () => socket.bufferedAmount,
  };
}
