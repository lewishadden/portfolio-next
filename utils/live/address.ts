/* ----------------- Who may connect, and where to ----------------- */

/**
 * Whether a page on `host` is the one asking. Browsers let any site open a
 * socket to any other, so the server has to check. `anyPort`: a local run's
 * socket is on a port of its own.
 */
export function fromThisSite(origin: string | null, host: string | null, anyPort = false) {
  if (!origin || !host) return false;
  try {
    const page = new URL(origin);
    const here = new URL(`${page.protocol}//${host}`);
    return anyPort ? page.hostname === here.hostname : page.host === here.host;
  } catch {
    return false;
  }
}

const privateHost =
  /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[\w-]+\.local)$/i;

/** This machine, or one on the same network: where a local run is opened from */
export function isLocalHost(host: string | null) {
  return !!host && privateHost.test(host.replace(/:\d+$/, ''));
}

/** Vercel runs the site, so its functions can take on sockets (the second test: with system variables hidden) */
export const onVercel = () =>
  !!process.env.VERCEL || Symbol.for('@vercel/request-context') in globalThis;
