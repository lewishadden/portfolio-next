import type { Hub } from './hub';
import type { WebSocket } from 'ws';

/** Hands a `ws` socket to the hub. `life`: how long the platform lets it live (ms) */
export function attach(ws: WebSocket, hub: Hub, life?: number) {
  const connection = hub.connect(
    {
      send: (data) => {
        if (ws.readyState === ws.OPEN) ws.send(data);
      },
      close: (code, reason) => ws.close(code, reason),
      get bufferedAmount() {
        return ws.bufferedAmount;
      },
    },
    life
  );
  ws.on('message', (data, isBinary) => connection.receive(isBinary ? null : data.toString()));
  ws.on('close', connection.closed);
  // A message over the limit, or a broken frame: `ws` closes it, and there is nothing to report
  ws.on('error', connection.closed);
}
