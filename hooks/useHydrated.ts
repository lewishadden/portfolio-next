import { useState, useSyncExternalStore } from 'react';

const subscribeNothing = () => () => {};
const yes = () => true;
const no = () => false;

/** False in the server's HTML and while hydrating it, then true: the app is running */
export const useHydrated = () => useSyncExternalStore(subscribeNothing, yes, no);

/**
 * Whether this component arrived in the server's HTML (it is being hydrated)
 * rather than being added since. What was served is already on screen, being
 * read: it must not hide itself to make an entrance.
 */
export function useServed() {
  const hydrated = useHydrated();
  const [served] = useState(!hydrated);
  return served;
}
