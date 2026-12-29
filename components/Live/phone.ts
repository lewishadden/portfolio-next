import { useSyncExternalStore } from 'react';

import { releaseStick, receiveStick } from '@/components/World/phoneStick';
import { worldMode } from '@/components/World/worldMode';
import {
  onCue,
  onDock,
  onDocking,
  worldBumpEvent,
  worldStore,
} from '@/components/World/worldStore';
import { createLink, idleLink } from '@/utils/live/link';
import { unpackStick } from '@/utils/live/protocol';

import type { StationKey } from '@/components/World/routes';
import type { Feel, FlightState } from '@/utils/live/protocol';

/* ------------------------------------------------------------------
   The desktop's end of a phone used as the flight stick: takes its
   controls to free roam, and sends back what it should feel and what it
   can dock at. The link outlasts the HUD: docking and leaving free roam
   both take the HUD away, and the phone should still be there to fly on.
   ------------------------------------------------------------------ */

/** Something is said at least this often, so the phone knows we are there (ms) */
const beat = 1_000;
/** Left free roam: the phone is let go after this long on a page (ms) */
const patience = 180_000;

/** Docks at the station in range; the HUD fills it in while it can be done */
export const phoneActions: { dock: (() => void) | null } = { dock: null };

let docking = false;

export const phone = createLink('host', (message) => {
  if (message.t !== 'stick') return;
  const stick = unpackStick(message.s);
  receiveStick(stick);
  // On the press, not for as long as it is held
  if (stick.dock && !docking) phoneActions.dock?.();
  docking = stick.dock;
});

export const usePhone = () => useSyncExternalStore(phone.subscribe, phone.get, () => idleLink);

const feel = (k: Feel, s: number) => phone.send({ t: 'feel', k, s });

function view() {
  const state: FlightState =
    worldMode.get().mode !== 'explore' ? 'page' : worldStore.docking ? 'docking' : 'flying';
  phone.send({ t: 'view', state, dock: state === 'flying' ? (worldStore.dock as StationKey) : '' });
}

/** What a linked phone hears about, until it is linked no longer */
function report() {
  let pageSince = 0;
  const timer = window.setInterval(() => {
    if (worldMode.get().mode === 'explore') pageSince = 0;
    else pageSince ||= performance.now();
    if (pageSince && performance.now() - pageSince > patience) phone.close();
    else view();
  }, beat);
  const onBump = (event: Event) => feel('bump', (event as CustomEvent<number>).detail);
  window.addEventListener(worldBumpEvent, onBump);
  const stops = [
    worldMode.subscribe(view),
    onDock(() => {
      view();
      if (worldStore.dock) feel('near', 0.4);
    }),
    onDocking(() => {
      view();
      if (worldStore.docking) feel('dock', 1);
    }),
    onCue((cue) => {
      if (cue === 'found' || cue === 'complete') feel('select', 0.7);
    }),
  ];
  view();
  return () => {
    window.clearInterval(timer);
    window.removeEventListener(worldBumpEvent, onBump);
    stops.forEach((stop) => stop());
  };
}

let stopReport: (() => void) | null = null;
phone.subscribe(() => {
  const { status } = phone.get();
  if (status === 'linked' && !stopReport) stopReport = report();
  else if (status !== 'linked' && stopReport) {
    stopReport();
    stopReport = null;
  }
  // A new code is for a new phone, whose count of messages starts over
  if (status === 'opening' || status === 'idle' || status === 'ended') releaseStick();
});
