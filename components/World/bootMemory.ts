/**
 * When the world last finished loading (localStorage, ms). Within
 * `bootMemory` of it everything is in the browser's cache and the world is up
 * in a moment, so ThemeScript leaves out the progress mark (boot.ts). Kept
 * apart from boot.ts, which uses React hooks: the server-rendered
 * ThemeScript reads these.
 */
export const bootMemoryKey = 'world-loaded-at';
export const bootMemory = 30 * 60 * 1000;

/** Notes that the world has loaded, so the next visit soon after skips the mark */
export function rememberLoaded() {
  try {
    localStorage.setItem(bootMemoryKey, String(Date.now()));
  } catch {
    // Storage blocked: the mark shows every time
  }
}
