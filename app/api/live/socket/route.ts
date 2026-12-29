import { getDeadline, upgradeWebSocket } from '@vercel/functions';

import { fromThisSite } from 'utils/live/address';
import { attach } from 'utils/live/attach';
import { sharedHub } from 'utils/live/hub';
import { maxMessage } from 'utils/live/protocol';

import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/** The most every Vercel plan allows (s). The hub warns each connection before it is up */
export const maxDuration = 300;

/**
 * The live layer's socket, on Vercel: `upgradeWebSocket` takes the
 * connection over from the platform and the hub (utils/live/hub) does the
 * rest. Off Vercel it can't, and a local server stands in (utils/live/localServer).
 */
export async function GET(request: NextRequest) {
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (process.env.LIVE === 'off' || !fromThisSite(request.headers.get('origin'), host)) {
    return new Response(null, { status: 403 });
  }
  const deadline = getDeadline()?.getTime() ?? Date.now() + maxDuration * 1000;
  try {
    return await upgradeWebSocket((ws) => attach(ws, sharedHub(), deadline - Date.now()), {
      maxPayload: maxMessage,
    });
  } catch {
    // Not a socket request, or not on Vercel
    return new Response(null, { status: 426, headers: { Upgrade: 'websocket' } });
  }
}
