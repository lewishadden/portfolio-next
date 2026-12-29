import { useSyncExternalStore } from 'react';

import { worldStore } from '@/components/World/worldStore';

import { clampPose, createKey } from './protocol';
import { findLive, forgetLive, openWire } from './socket';

import type { Pose, ServerMessage } from './protocol';
import type { Wire } from './socket';

/* ------------------------------------------------------------------
   Other visitors, in free roam: this browser's side of the sector. While
   free roam is on (and the visitor hasn't switched it off) it says where
   this ship is ten times a second, and keeps the last few places each other
   ship was seen. World/Visitors draws them from here every frame, a
   moment behind, so they glide between the places rather than jump.

   What is sent: position, heading, and a random id made for this page load.
   Nothing is kept: not here, and not on the server.

   No three.js here: the HUD uses it too.
   ------------------------------------------------------------------ */

/** Ships are drawn this far in the past (ms): long enough to know where they went next */
export const renderDelay = 150;
/** Past its last known place a ship coasts on for this long before it holds (ms) */
const coast = 250;
/** How often our own place is sent (ms) */
const reportEvery = 100;
/** Parked this long, we stop holding a connection open until we move again (ms) */
const parkAfter = 180_000;
/** A page in the background gives up its connection after this (ms) */
const hiddenAfter = 10_000;
/** Waits between tries when the connection drops (ms); past the last, not again this time */
const retries = [1_000, 3_000, 8_000, 20_000];
/**
 * Alone this long, we look in on another server (ms): Vercel may have put
 * others on one that can't see ours, and a new connection lands on any of
 * them. Soon at first, for whoever is here already, then only now and then
 */
const hops = [3_000, 4_000, 6_000, 10_000, 20_000];
/** Places kept per ship */
const memory = 8;

interface Sample {
  /** The server's clock (ms) */
  at: number;
  pose: Pose;
}

export interface Ship {
  id: string;
  samples: Sample[];
  /** Left, or not heard of since we reconnected: it fades out where it is (World/Visitors) */
  gone: boolean;
}

/** Every ship to draw, including those fading out (Visitors forgets them once they have) */
export const ships = new Map<string, Ship>();

/** Most ships drawn at once: as many as a full sector has besides us */
export const maxShips = 12;

/**
 * Where each drawn ship is on screen, written every frame by World/Visitors
 * for the HUD: x and y -1..1 from the centre (y up), or only the way to turn
 * when it is out of view
 */
export const marks = Array.from({ length: maxShips }, () => ({
  on: false,
  inView: false,
  x: 0,
  y: 0,
  distance: 0,
}));

export interface SectorState {
  /**
   * 'off': not flying, or the visitor flies alone. 'parked': still for so long
   * that we let go of the connection until they move. 'none': can't connect
   */
  status: 'off' | 'connecting' | 'on' | 'parked' | 'none';
  /** Other ships here now */
  others: number;
}

const initial: SectorState = { status: 'off', others: 0 };
let state = initial;
const listeners = new Set<() => void>();

function set(next: Partial<SectorState>) {
  const status = next.status ?? state.status;
  const others = next.others ?? state.others;
  if (status === state.status && others === state.others) return;
  state = { status, others };
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useSector = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => initial
  );

/* ----------------- The connection ----------------- */

let wanted = false;
let parked = false;
let wire: Wire | null = null;
/** The one being opened: the first, or the one taking over from one about to run out */
let next: Wire | null = null;
/** Goes up whenever a connection being set up is no longer wanted */
let attempt = 0;
let failures = 0;
let retryTimer = 0;
let hiddenTimer = 0;
let reportTimer = 0;
let key = '';
/** Our clock less the server's, at its smallest: the least delayed message seen */
let offset = Infinity;
let sent: Pose | null = null;
let movedAt = 0;
/** When we last joined a server, or last had company, and how often we have hopped since */
let aloneSince = 0;
let hopped = 0;
/** Reconnected: ships the server doesn't mention again have gone, or all of them if it says nothing */
let recount = false;
let recountTimer = 0;
/** The server speaks of every ship it has within a beat or two of a welcome (ms) */
const recountTime = 1_500;

function count() {
  const others = [...ships.values()].filter((ship) => !ship.gone).length;
  if (others) {
    aloneSince = performance.now();
    hopped = 0;
  }
  set({ others });
}

/** The ships there are now: any others left while we weren't listening */
function onlyThese(here: Set<string>) {
  recount = false;
  window.clearTimeout(recountTimer);
  for (const ship of ships.values()) if (!here.has(ship.id)) ship.gone = true;
  count();
}

function readShips({ at, s, gone }: Extract<ServerMessage, { t: 'ships' }>) {
  // The least delayed message is the best guess at the server's clock; it may
  // creep up slowly, in case the way there really has become longer
  const delay = performance.now() - at;
  offset = Math.min(offset + 0.5, delay);
  if (recount) onlyThese(new Set(s.map(([id]) => id)));
  for (const [id, age, ...pose] of s) {
    const then = at - age;
    let ship = ships.get(id);
    if (!ship) {
      ship = { id, samples: [], gone: false };
      ships.set(id, ship);
    }
    ship.gone = false;
    const last = ship.samples[ship.samples.length - 1];
    if (last && then <= last.at) continue;
    // It was still, so nothing was sent: it sets off now, not back when it stopped
    if (last && then - last.at > reportEvery * 2.5) {
      ship.samples.push({ at: then - reportEvery, pose: last.pose });
    }
    ship.samples.push({ at: then, pose });
    if (ship.samples.length > memory) ship.samples.splice(0, ship.samples.length - memory);
  }
  for (const id of gone) {
    const ship = ships.get(id);
    if (ship) ship.gone = true;
  }
  count();
}

function receive(message: ServerMessage) {
  if (message.t === 'ships') readShips(message);
  else if (message.t === 'renew') void connect(true);
  else if (message.t === 'full') {
    // No place for us: fly alone this time, as if there were no live layer
    failures = retries.length;
    disconnect('none');
  }
}

/** Opens a connection, or with `renewing` the one that takes over from it */
async function connect(renewing = false) {
  if (!wanted || parked || next || (wire && !renewing)) return;
  const mine = ++attempt;
  if (!renewing) set({ status: 'connecting' });
  const address = await findLive();
  if (mine !== attempt || !wanted) return;
  if (!address) {
    if (!renewing) lost(true);
    return;
  }
  key ||= createKey();
  const opened = openWire(
    address.socket,
    null,
    { t: 'roam', key },
    (message) => {
      if (message.t === 'welcome') {
        const before = wire;
        if (next === opened) next = null;
        wire = opened;
        before?.close();
        failures = 0;
        aloneSince = performance.now();
        offset = Infinity;
        recount = true;
        window.clearTimeout(recountTimer);
        recountTimer = window.setTimeout(() => onlyThese(new Set()), recountTime);
        sent = null;
        for (const ship of ships.values()) ship.samples.splice(0, ship.samples.length - 1);
        rebaseShips();
        set({ status: 'on' });
        return;
      }
      if (wire === opened || message.t === 'full') receive(message);
    },
    () => {
      if (next === opened) next = null;
      else wire = null;
      // Another is there still, or on its way
      if (!wire && !next) lost();
    }
  );
  next = opened;
}

/** Another server has a clock of its own: ships hold where they are until it speaks of them */
function rebaseShips() {
  for (const ship of ships.values()) for (const sample of ship.samples) sample.at = -Infinity;
}

/** Couldn't connect, or the connection dropped. `absent`: there is nothing to connect to */
function lost(absent = false) {
  forgetLive();
  for (const ship of ships.values()) ship.gone = true;
  set({ others: 0 });
  const wait = retries[failures];
  failures += 1;
  if (!wanted || parked) return;
  if (absent && navigator.onLine) set({ status: 'none' });
  else if (wait === undefined) set({ status: 'none' });
  else {
    set({ status: 'connecting' });
    window.clearTimeout(retryTimer);
    // Spread out, so everyone a server dropped doesn't come back at once
    retryTimer = window.setTimeout(() => void connect(), wait * (0.7 + Math.random() * 0.6));
  }
}

function disconnect(status: SectorState['status']) {
  attempt += 1;
  window.clearTimeout(retryTimer);
  window.clearTimeout(recountTimer);
  wire?.close();
  next?.close();
  wire = null;
  next = null;
  sent = null;
  for (const ship of ships.values()) ship.gone = true;
  set({ status, others: 0 });
}

/** Ten times a second: says where we are, if that has changed */
function report() {
  const patience = hops[Math.min(hopped, hops.length - 1)];
  if (wire && !state.others && performance.now() - aloneSince > patience) {
    aloneSince = performance.now();
    hopped += 1;
    void connect(true);
  }
  const { x, y, z, heading, fy } = worldStore.camera;
  const pose = clampPose([x, y, z, heading, Math.asin(Math.min(Math.max(fy, -1), 1))]);
  if (sent?.every((value, i) => value === pose[i])) {
    if (!parked && performance.now() - movedAt > parkAfter) {
      parked = true;
      disconnect('parked');
    }
    return;
  }
  // Parked, with the connection let go: moving again takes it back up
  const waking = parked && !!sent;
  sent = pose;
  movedAt = performance.now();
  if (waking) {
    parked = false;
    void connect();
  }
  if (wire && wire.buffered() < 2_000) wire.send({ t: 'at', p: pose });
}

function onVisibility() {
  window.clearTimeout(hiddenTimer);
  if (document.hidden) {
    hiddenTimer = window.setTimeout(() => disconnect('connecting'), hiddenAfter);
  } else retryNow();
}

/** Something changed for the better: try again at once, with the count of failures cleared */
function retryNow() {
  if (!wanted || parked || wire) return;
  failures = 0;
  window.clearTimeout(retryTimer);
  void connect();
}

/** Joins the sector: free roam has begun, and the visitor is happy to be seen */
export function enterSector() {
  if (wanted) return;
  wanted = true;
  parked = false;
  failures = 0;
  hopped = 0;
  movedAt = performance.now();
  reportTimer = window.setInterval(report, reportEvery);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', retryNow);
  void connect();
}

export function leaveSector() {
  if (!wanted) return;
  wanted = false;
  window.clearInterval(reportTimer);
  window.clearTimeout(hiddenTimer);
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('online', retryNow);
  disconnect('off');
}

/* ----------------- Where a ship is now ----------------- */

const turnBetween = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** The moment ships are drawn at, on the server's clock */
export const sectorTime = () => performance.now() - offset - renderDelay;

/**
 * Where a ship is at `t` (sectorTime), written into `out`; its yaw rate
 * (radians a second) is returned, for banking. Past its last known place it
 * coasts a moment, so a late message doesn't stop it dead, then holds.
 */
export function shipAt({ samples }: Ship, t: number, out: Pose) {
  const last = samples.length - 1;
  let i = last;
  while (i > 0 && samples[i].at > t) i -= 1;
  const from = samples[i];
  const to = samples[Math.min(i + 1, last)];
  const before = samples[Math.max(last - 1, 0)];
  let [a, b, k] = [from, to, 0];
  if (to !== from && t > from.at) k = Math.min((t - from.at) / (to.at - from.at), 1);
  else if (
    i === last &&
    before !== from &&
    from.at - before.at < reportEvery * 2.5 &&
    t > from.at
  ) {
    // Coasting: on from the last two places
    [a, b] = [before, from];
    k = 1 + Math.min(t - from.at, coast) / (from.at - before.at);
  }
  if (!Number.isFinite(k)) k = 0;
  for (let axis = 0; axis < 5; axis++) {
    const start = a.pose[axis];
    const change = axis === 3 ? turnBetween(start, b.pose[axis]) : b.pose[axis] - start;
    out[axis] = start + change * k;
  }
  const seconds = (b.at - a.at) / 1000;
  return a !== b && seconds > 0 && t - b.at < coast
    ? turnBetween(a.pose[3], b.pose[3]) / seconds
    : 0;
}
