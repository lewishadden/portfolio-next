import { NextResponse } from 'next/server';

import { isLocalHost, onVercel } from 'utils/live/address';
import { localLivePort, networkAddress } from 'utils/live/localServer';
import { liveSocketPath, liveVersion } from 'utils/live/protocol';

import type { LiveAddress } from 'utils/live/protocol';
import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

const answer = (address: LiveAddress) =>
  NextResponse.json(address, { headers: { 'Cache-Control': 'no-store' } });

/**
 * Whether there is a live layer here, and where its socket is. Pages ask
 * before they open one: a socket that fails to open writes an error to the
 * browser's console, which nothing can stop, while this answers quietly.
 * `LIVE=off` in the environment switches the whole layer off.
 */
export async function GET(request: NextRequest) {
  const version = request.nextUrl.searchParams.get('v');
  if (process.env.LIVE === 'off' || version !== String(liveVersion)) {
    return answer({ socket: null });
  }
  if (onVercel()) return answer({ socket: liveSocketPath });

  // A local run (utils/live/localServer). Anywhere else, there is no way to take on a socket
  const host = request.headers.get('host');
  if (!isLocalHost(host)) return answer({ socket: null });
  try {
    const { hostname, port } = new URL(`http://${host}`);
    const network = networkAddress();
    return answer({
      socket: `ws://${hostname}:${await localLivePort()}/`,
      ...(network && { phoneOrigin: `http://${network}${port && `:${port}`}` }),
    });
  } catch {
    return answer({ socket: null });
  }
}
