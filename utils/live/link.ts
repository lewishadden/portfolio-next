import { openDirect } from './direct';
import { createKey, readPeerMessage } from './protocol';
import { findLive, forgetLive, openWire } from './socket';

import type { Direct } from './direct';
import type { LinkSide, PeerMessage, ServerMessage } from './protocol';
import type { Wire } from './socket';

/* ------------------------------------------------------------------
   A phone and a desktop, linked. Both ends run this.

   The site's socket introduces them: the desktop is given a code, the
   phone says it, and the server ties the two connections together. The
   controls work from that moment, carried by the server, while the two
   look for a way to reach each other directly (direct.ts). If they find
   one, both let go of the server.

   Losing each other is expected: phones lock, Wi-Fi drops, and the
   platform ends every connection after five minutes. So once paired the
   desktop makes a key and hands it to the phone, and that is where they
   meet again, for up to a minute and a half, without a new code.

   On Vercel the two may land on different servers, which can't see each
   other. The phone then hears that nobody is waiting, and tries again on a
   new connection a few times before it says so.
   ------------------------------------------------------------------ */

export type LinkStatus =
  /** Not linked, nothing under way */
  | 'idle'
  | 'opening'
  /** Desktop: a code is showing. */
  | 'waiting'
  | 'linked'
  /** They lost each other, and are looking */
  | 'lost'
  /** Over: see `reason` */
  | 'ended';

export type LinkEnd =
  /** One of them left on purpose */
  | 'over'
  /** There is no live layer here, or no connection to it */
  | 'unavailable'
  /** Phone: nobody was waiting under that code */
  | 'nobody'
  /** They didn't find each other again */
  | 'lost'
  /** Desktop: nobody used the codes */
  | 'unused'
  | '';

export interface LinkState {
  status: LinkStatus;
  /** The pairing code to show, '' when there is none */
  code: string;
  /** How the controls travel: straight between the two, or through the site */
  route: 'direct' | 'site' | '';
  reason: LinkEnd;
  /** A local run: where a phone can reach this machine */
  phoneOrigin: string;
}

export const idleLink: LinkState = {
  status: 'idle',
  code: '',
  route: '',
  reason: '',
  phoneOrigin: '',
};

/** Not a word from the other device for this long: it has gone (ms). Both say something every second */
const silence = 3_500;
/** How long they look for each other again (ms) */
const reunion = 90_000;
/** Phone: waits between tries with a code nobody is under, on this server at least (ms) */
const codeTries = [400, 900, 1_600, 2_500, 4_000];
/** Waits between tries while looking for each other again (ms) */
const meetAgain = [500, 1_000, 2_000, 3_000];
/** Codes shown one after another before the desktop stops asking */
const maxCodes = 5;
/** The server is let go of once the direct way has held this long (ms) */
const settle = 1_500;

const pick = (waits: number[], i: number) => waits[Math.min(i, waits.length - 1)];

export function createLink(side: LinkSide, onMessage: (message: PeerMessage) => void) {
  let state = idleLink;
  const listeners = new Set<() => void>();
  const set = (next: Partial<LinkState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };

  let wire: Wire | null = null;
  /** Taking over from `wire`, which is about to run out */
  let next: Wire | null = null;
  let direct: Direct | null = null;
  let key = '';
  let codes = 0;
  /** When the other device last said anything */
  let heard = 0;
  let lostAt = 0;
  let watch = 0;
  let timer = 0;
  let settling = 0;
  /** Goes up whenever whatever was under way is off */
  let run = 0;

  const now = () => performance.now();

  function dropWires() {
    wire?.close();
    next?.close();
    wire = null;
    next = null;
  }

  function stop() {
    run += 1;
    window.clearTimeout(timer);
    window.clearTimeout(settling);
    window.clearInterval(watch);
    direct?.close();
    direct = null;
    dropWires();
  }

  function finish(reason: LinkEnd) {
    stop();
    key = '';
    set({ status: 'ended', reason, code: '', route: '' });
  }

  function send(message: PeerMessage) {
    const loose = message.t === 'stick';
    if (direct?.isOpen()) direct.send(JSON.stringify(message), loose);
    else if (wire && !(loose && wire.buffered() > 4_000)) wire.send({ t: 'peer', m: message });
  }

  function receive(message: PeerMessage) {
    heard = now();
    if (message.t === 'over') finish('over');
    else if (message.t === 'key') key = message.key;
    else onMessage(message);
  }

  /** The server has tied us to the other device, on `opened` */
  function paired(opened: Wire) {
    const before = wire;
    wire = opened;
    if (next === opened) next = null;
    before?.close();
    heard = now();
    lostAt = 0;
    window.clearInterval(watch);
    watch = window.setInterval(() => {
      if (now() - heard > silence) lose();
    }, 500);
    const already = direct?.isOpen() ?? false;
    set({ status: 'linked', code: '', reason: '', route: already ? 'direct' : 'site' });
    if (side === 'host') {
      key ||= createKey();
      send({ t: 'key', key });
      if (!already) goDirect();
    }
  }

  /** Looks for the direct way; `offer` is the desktop's, which the phone answers */
  function goDirect(offer?: Parameters<typeof openDirect>[2]) {
    direct?.close();
    direct = openDirect(
      side,
      {
        onSignal: (d) => wire?.send({ t: 'signal', d }),
        onOpen: () => {
          heard = now();
          set({ route: 'direct' });
          // The server has done its part
          settling = window.setTimeout(dropWires, settle);
        },
        onMessage: (text) => {
          const message = readPeerMessage(text, side === 'host' ? 'phone' : 'host');
          if (message) receive(message);
        },
        onClose: () => {
          direct = null;
          window.clearTimeout(settling);
          // Never opened, or it broke: the server still carries the controls if we still have it
          if (wire) set({ route: 'site' });
          else if (state.status === 'linked') lose();
        },
      },
      offer
    );
  }

  function lose() {
    if (state.status !== 'linked') return;
    if (!key) {
      finish('lost');
      return;
    }
    stop();
    lostAt = now();
    set({ status: 'lost', route: '' });
    void meet(0);
  }

  /** Opens a connection to be paired on, as `next`; `again` is called when it comes to nothing */
  async function reach(code: string, again: (nobody: boolean) => void) {
    const mine = run;
    const place = await findLive();
    if (mine !== run) return;
    if (!place) {
      again(false);
      return;
    }
    if (place.phoneOrigin) set({ phoneOrigin: place.phoneOrigin });
    let settled = false;
    const fail = (nobody: boolean) => {
      if (settled) return;
      settled = true;
      if (next === opened) next = null;
      opened.close();
      again(nobody);
    };
    const opened: Wire = openWire(
      place.socket,
      side,
      side === 'host' ? { t: 'host', key } : { t: 'join', code, key: code ? '' : key },
      (message) => {
        if (message.t === 'paired') {
          settled = true;
          paired(opened);
        } else if (message.t === 'nobody') fail(true);
        else if (message.t === 'full') fail(false);
        else if (opened === next || opened === wire) heed(opened, message);
      },
      () => {
        if (opened === wire) dropped();
        else {
          forgetLive();
          fail(false);
        }
      }
    );
    next = opened;
  }

  /** The connection carrying the link closed, or its other end did */
  function dropped() {
    wire = null;
    // Another is on its way to take over, or the direct way doesn't need it
    if (next || direct?.isOpen()) return;
    lose();
  }

  function heed(opened: Wire, message: ServerMessage) {
    switch (message.t) {
      case 'code':
        if (message.code) set({ status: 'waiting', code: message.code });
        break;
      case 'expired':
        // The next code; meeting again under a key just waits on
        if (!key && ++codes >= maxCodes) finish('unused');
        else opened.send({ t: 'host', key });
        break;
      case 'left':
        if (opened === wire) {
          opened.close();
          dropped();
        }
        break;
      case 'signal':
        if (message.d.type === 'offer') goDirect(message.d);
        else direct?.answer(message.d);
        break;
      case 'peer':
        receive(message.m);
        break;
      case 'renew':
        // Showing a code: start over with a new one. Linked: meet on a new connection first
        if (opened === next) {
          next = null;
          opened.close();
          void introduce();
        } else if (!direct?.isOpen()) void meet(0);
        break;
    }
  }

  /** Meets the other device under the key, on a new connection: after losing it, or before we would */
  async function meet(tries: number) {
    if (next) return;
    await reach('', () => {
      // Still linked: the old connection serves until it ends, which counts as losing each other
      if (state.status === 'linked' && tries > 4) return;
      if (state.status === 'lost' && now() - lostAt > reunion) {
        finish('lost');
        return;
      }
      timer = window.setTimeout(() => void meet(tries + 1), pick(meetAgain, tries));
    });
  }

  /** Desktop: asks for a code to show */
  async function introduce() {
    await reach('', () => {
      if (++codes >= maxCodes) finish('unavailable');
      else timer = window.setTimeout(() => void introduce(), 1_500);
    });
  }

  /** Phone: says the code, a few times over if nobody seems to be there */
  async function say(code: string, tries: number, everNobody: boolean) {
    await reach(code, (nobody) => {
      if (tries >= codeTries.length) finish(nobody || everNobody ? 'nobody' : 'unavailable');
      else {
        timer = window.setTimeout(
          () => void say(code, tries + 1, nobody || everNobody),
          codeTries[tries]
        );
      }
    });
  }

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Desktop: shows a code. Phone: uses one */
    open(code = '') {
      stop();
      key = '';
      codes = 0;
      set({ ...idleLink, status: 'opening' });
      if (side === 'host') void introduce();
      else void say(code, 0, false);
    },
    send,
    /** Leaves, telling the other device not to wait */
    close() {
      if (state.status === 'linked') {
        send({ t: 'over' });
        // Let it out before the connection goes
        const [last, lastDirect] = [wire, direct];
        wire = null;
        direct = null;
        window.setTimeout(() => {
          last?.close();
          lastDirect?.close();
        }, 150);
      }
      stop();
      key = '';
      set(idleLink);
    },
    /** The page is back in front: if the other device went quiet meanwhile, look for it now */
    check() {
      if (state.status === 'linked' && now() - heard > silence) lose();
    },
  };
}

export type Link = ReturnType<typeof createLink>;
