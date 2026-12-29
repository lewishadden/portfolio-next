import { openDirect } from './direct';
import { codeLife, createKey, readPeerMessage } from './protocol';
import { findLive, forgetLive, openWire } from './socket';

import type { Direct } from './direct';
import type { ClientMessage, LinkSide, PeerMessage, ServerMessage } from './protocol';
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

   Vercel may put the two on different servers, which can't see each other,
   and each new connection lands on any of those in use. So the desktop keeps
   posting its code (or the key) on new connections while it waits, which
   covers them within seconds; the phone, told that nobody is waiting, tries
   again on a new connection a few times before it says so.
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
const codeTries = [300, 500, 800, 1_200, 1_800, 2_500, 3_000, 3_000];
/** Waits between tries while looking for each other again (ms) */
const meetAgain = [500, 1_000, 2_000, 3_000];
/** Desktop: waits between posting the same thing on another connection (ms), and how many it keeps */
const postAgain = [700, 1_500, 3_000, 5_000, 10_000];
const maxPosts = 4;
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
  /** Connections not paired yet, oldest first: a desktop's posts, or the phone's one try */
  let posts: Wire[] = [];
  let direct: Direct | null = null;
  let key = '';
  let codes = 0;
  /** When the other device last said anything */
  let heard = 0;
  let lostAt = 0;
  let watch = 0;
  let timer = 0;
  let settling = 0;
  /** When the code showing is due to be replaced */
  let fresh = 0;
  /** Goes up whenever whatever was under way is off */
  let run = 0;

  const now = () => performance.now();

  function dropPosts() {
    window.clearTimeout(timer);
    posts.forEach((post) => post.close());
    posts = [];
  }

  function dropWires() {
    dropPosts();
    wire?.close();
    wire = null;
  }

  function stop() {
    run += 1;
    window.clearTimeout(settling);
    window.clearTimeout(fresh);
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
    // It has been met: whatever else was posted comes down
    posts = posts.filter((post) => post !== opened);
    dropPosts();
    run += 1;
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
    if (side === 'host') post(0);
    else meet(0);
  }

  /**
   * Opens a connection to be paired on, saying `first`. `onOver` is called if
   * it comes to nothing: `nobody` when the server had nobody under that name.
   */
  async function reach(first: ClientMessage, onOver: (nobody: boolean) => void) {
    const mine = run;
    const place = await findLive();
    if (mine !== run) return;
    if (!place) {
      onOver(false);
      return;
    }
    if (place.phoneOrigin) set({ phoneOrigin: place.phoneOrigin });
    let settled = false;
    const over = (nobody: boolean) => {
      if (settled) return;
      settled = true;
      posts = posts.filter((post) => post !== opened);
      opened.close();
      onOver(nobody);
    };
    const opened: Wire = openWire(
      place.socket,
      side,
      first,
      (message) => {
        if (opened === wire || posts.includes(opened)) heed(opened, message, over);
      },
      () => {
        if (opened === wire) {
          wire = null;
          dropped();
        } else {
          forgetLive();
          over(false);
        }
      }
    );
    posts.push(opened);
    // The oldest has been up longest without being met: most likely nobody lands there any more
    if (posts.length > maxPosts) posts.shift()?.close();
  }

  /** The connection carrying the link has gone, or its other end has */
  function dropped() {
    // Others are up to take over from it, or the direct way doesn't need it
    if (posts.length || direct?.isOpen()) return;
    lose();
  }

  function heed(opened: Wire, message: ServerMessage, over: (nobody: boolean) => void) {
    switch (message.t) {
      case 'paired':
        paired(opened);
        break;
      case 'nobody':
      case 'full':
        over(message.t === 'nobody');
        break;
      case 'code':
        if (message.code && message.code !== state.code) showCode(message.code);
        break;
      case 'expired':
        over(false);
        break;
      case 'left':
        if (opened !== wire) break;
        wire = null;
        opened.close();
        dropped();
        break;
      case 'signal':
        if (message.d.type === 'offer') goDirect(message.d);
        else direct?.answer(message.d);
        break;
      case 'peer':
        receive(message.m);
        break;
      case 'renew':
        // Carrying the link: meet on new connections while this one still does. A post is just let go
        if (opened !== wire) over(false);
        else if (!direct?.isOpen()) {
          if (side === 'host') post(0);
          else meet(0);
        }
        break;
    }
  }

  /** Desktop: posts the code it shows, or else the key, on another connection, and again after a while */
  function post(tries: number) {
    const { status, code } = state;
    if (status === 'lost' && now() - lostAt > reunion) {
      finish('lost');
      return;
    }
    void reach(status === 'waiting' ? { t: 'host', key, code } : { t: 'meet', key }, () => {});
    timer = window.setTimeout(() => post(tries + 1), pick(postAgain, tries));
  }

  /** Desktop: a code to show. A new one every couple of minutes, until enough have gone unused */
  function introduce() {
    dropPosts();
    if (codes >= maxCodes) {
      finish('unused');
      return;
    }
    codes += 1;
    run += 1;
    const before = state.code;
    void reach({ t: 'host', key, code: '' }, () => {
      // It did its job, and has ended since: others have been posted
      if (state.code !== before) return;
      if (state.status === 'opening' && codes >= 3) finish('unavailable');
      else timer = window.setTimeout(introduce, 1_500);
    });
  }

  function showCode(code: string) {
    window.clearTimeout(fresh);
    fresh = window.setTimeout(() => {
      if (state.status === 'waiting') introduce();
    }, codeLife - 2_000);
    set({ status: 'waiting', code });
    timer = window.setTimeout(() => post(1), postAgain[0]);
  }

  /** Phone: looks for the desktop under the key, after losing it, or before it would */
  function meet(tries: number) {
    if (state.status === 'lost' && now() - lostAt > reunion) {
      finish('lost');
      return;
    }
    void reach({ t: 'join', code: '', key }, () => {
      timer = window.setTimeout(() => meet(tries + 1), pick(meetAgain, tries));
    });
  }

  /** Phone: says the code, a few times over if nobody seems to be there */
  function say(code: string, tries: number, everNobody: boolean) {
    void reach({ t: 'join', code, key: '' }, (nobody) => {
      const none = nobody || everNobody;
      if (tries >= codeTries.length) finish(none ? 'nobody' : 'unavailable');
      else timer = window.setTimeout(() => say(code, tries + 1, none), codeTries[tries]);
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
      if (side === 'host') {
        key = createKey();
        introduce();
      } else say(code, 0, false);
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
