import type Lenis from 'lenis';

/* ------------------------------------------------------------------
   Back and Forward return to where each page was left; a new visit to a
   page starts at its top. Every history entry carries a key in its state,
   and its scroll position is kept under that key: an entry that already
   has a key when its page opens has been here before. Kept by entry, not
   by address, so two visits to the same page each keep their own place.
   The browser's own restoration can't do this: it scrolls the page being
   left, before the new one has replaced it.
   ------------------------------------------------------------------ */

const keyField = 'scrollKey';
const storageField = 'scroll-positions';
/** Entries remembered across a reload; the oldest go first */
const keepEntries = 50;

const positions = new Map<string, number>();

type EntryState = Record<string, unknown> | null;

/** The entry whose page is on screen (the address can already be the next one's) */
let shown: { key: string; path: string; state: EntryState } = { key: '', path: '', state: null };

const entryState = () => window.history.state as EntryState;

const entryKey = () => {
  const key = entryState()?.[keyField];
  return typeof key === 'string' ? key : '';
};

/** Marks the current entry; false if it isn't one the router wrote */
function markEntry(key: string) {
  const state = entryState();
  // The router reloads the page on returning to an entry whose state it doesn't know
  if (!state?.__NA) return false;
  window.history.replaceState({ ...state, [keyField]: key }, '');
  return true;
}

let loaded = false;

/** Brings back what was kept over a reload, once */
function load() {
  if (loaded) return;
  loaded = true;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageField) ?? '[]') as [string, number][];
    for (const [key, y] of saved) positions.set(key, y);
  } catch {
    // Blocked or unreadable: positions last until the next reload
  }
}

function save() {
  try {
    sessionStorage.setItem(storageField, JSON.stringify([...positions].slice(-keepEntries)));
  } catch {
    // Storage blocked: positions last until the next reload
  }
}

/**
 * The page of the current history entry has just replaced the last one.
 * Returns where it was scrolled to when it was left, or null for an entry
 * that hasn't been visited before.
 */
export function arrive(): number | null {
  load();
  const known = entryKey();
  const key = known || Math.random().toString(36).slice(2, 10);
  shown = {
    key: known || markEntry(key) ? key : '',
    path: window.location.pathname,
    state: entryState(),
  };
  return known ? (positions.get(known) ?? null) : null;
}

/** Notes how far the page on screen has been scrolled */
export function remember() {
  // Following a link to the page already open rewrites its entry without the key
  if (!entryKey() && window.location.pathname === shown.path) markEntry(shown.key);
  // Moving to another entry, whose page isn't on screen yet: this isn't its place
  if (shown.key && entryKey() === shown.key) positions.set(shown.key, window.scrollY);
}

/** Puts the page at `y` at once, whatever Lenis was doing (or if it is held still) */
export function scrollPageTo(y: number, lenis: Lenis | undefined) {
  if (lenis) {
    // It measures the page a moment after a change, and stops short at the old one's end
    lenis.resize();
    lenis.scrollTo(y, { immediate: true, force: true });
  } else {
    window.scrollTo({ top: y, behavior: 'instant' });
  }
}

/** Takes scroll restoration over from the browser while the page is open; returns the cleanup */
export function watchScroll(getLenis: () => Lenis | undefined) {
  const takeOver = () => {
    window.history.scrollRestoration = 'manual';
  };
  // A reload (or coming back from another site) starts with the browser's own, before the app runs
  const handBack = () => {
    save();
    window.history.scrollRestoration = 'auto';
  };
  // Between two places on the same page no page change follows to restore on
  const onSamePage = () => {
    if (window.location.pathname !== shown.path || entryKey() === shown.key) return;
    // A link within the page (the skip link) makes an entry the router knows nothing of,
    // and coming back to it from another page would leave that page showing: give it
    // the state of the page it is on
    if (!entryState()) {
      window.history.replaceState({ ...shown.state, [keyField]: undefined }, '');
    }
    const y = arrive();
    if (y !== null) scrollPageTo(y, getLenis());
  };
  takeOver();
  window.addEventListener('scroll', remember, { passive: true });
  window.addEventListener('popstate', onSamePage);
  window.addEventListener('hashchange', onSamePage);
  window.addEventListener('pagehide', handBack);
  window.addEventListener('pageshow', takeOver);
  return () => {
    handBack();
    window.removeEventListener('scroll', remember);
    window.removeEventListener('popstate', onSamePage);
    window.removeEventListener('hashchange', onSamePage);
    window.removeEventListener('pagehide', handBack);
    window.removeEventListener('pageshow', takeOver);
  };
}
