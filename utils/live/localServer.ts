import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

import { WebSocketServer } from 'ws';

import { fromThisSite } from './address';
import { attach } from './attach';
import { sharedHub } from './hub';
import { maxMessage } from './protocol';

import type { AddressInfo } from 'node:net';

/* ------------------------------------------------------------------
   The live layer off Vercel: `next dev`, `next start` and the tests.
   Next has no way to hand an upgrade request to a route (on Vercel,
   upgradeWebSocket does it through the platform), so the first page to
   ask for the live layer starts this small server beside it, on a free
   port of its own, with the same hub behind it. Never used on Vercel.
   ------------------------------------------------------------------ */

const serverKey = Symbol.for('portfolio.live.local');

function start(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer((_, response) => {
      response.writeHead(426).end();
    });
    const sockets = new WebSocketServer({
      server,
      maxPayload: maxMessage,
      verifyClient: ({ origin, req }: { origin: string; req: { headers: { host?: string } } }) =>
        fromThisSite(origin, req.headers.host ?? null, true),
    });
    sockets.on('connection', (ws) => attach(ws, sharedHub()));
    sockets.on('error', reject);
    server.listen(0, () => {
      // It lives as long as the site's own server, and doesn't keep it from stopping
      server.unref();
      resolve((server.address() as AddressInfo).port);
    });
  });
}

/** The port the local live server is on, starting it if need be */
export function localLivePort(): Promise<number> {
  const store = globalThis as { [serverKey]?: Promise<number> };
  return (store[serverKey] ??= start());
}

/** This machine's address on its network, for a phone to open; '' when it has none */
export function networkAddress() {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const { family, internal, address } of addresses ?? []) {
      if (family === 'IPv4' && !internal && !address.startsWith('169.254.')) return address;
    }
  }
  return '';
}
