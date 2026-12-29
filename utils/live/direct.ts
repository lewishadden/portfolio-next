import type { LinkSide, Signal } from './protocol';

/* ------------------------------------------------------------------
   The straight way between a phone and a desktop: two WebRTC data
   channels, one that drops what comes late (the controls, thirty times a
   second) and one that doesn't (everything else).

   No STUN or TURN server is used, so nothing outside the site hears of
   either device. That means it works when the two can reach each other
   themselves, as on the same home Wi-Fi; otherwise it quietly never opens
   and the controls go on travelling through the site's socket.
   ------------------------------------------------------------------ */

/** How long to look for this device's own addresses (ms): they come at once without a STUN server */
const gatherTime = 1_500;
/** Not open by now: it isn't going to be (ms) */
const openTime = 10_000;
/** Longest message either channel may carry */
const maxText = 512;
/** Controls queueing up behind this much are dropped: newer ones are coming (bytes) */
const backlog = 1_500;

export interface Direct {
  /** The other device's description */
  answer: (signal: Signal) => void;
  send: (text: string, loose: boolean) => void;
  isOpen: () => boolean;
  close: () => void;
}

export interface DirectEvents {
  /** This device's description, for the other one */
  onSignal: (signal: Signal) => void;
  onOpen: () => void;
  onMessage: (text: string) => void;
  /** It never opened, or it closed (not called once we close it) */
  onClose: () => void;
}

/** Resolves once every address has been found, or it has taken long enough */
function gathered(connection: RTCPeerConnection) {
  return new Promise<void>((resolve) => {
    if (connection.iceGatheringState === 'complete') {
      resolve();
      return;
    }
    const timer = window.setTimeout(resolve, gatherTime);
    connection.addEventListener('icegatheringstatechange', () => {
      if (connection.iceGatheringState !== 'complete') return;
      window.clearTimeout(timer);
      resolve();
    });
  });
}

/** Starts a connection: the desktop offers one, the phone answers `offer`. Null where there is no WebRTC */
export function openDirect(side: LinkSide, events: DirectEvents, offer?: Signal): Direct | null {
  if (typeof RTCPeerConnection === 'undefined') return null;
  let connection: RTCPeerConnection;
  try {
    connection = new RTCPeerConnection({ iceServers: [] });
  } catch {
    return null;
  }
  // Both ends make both channels under the same numbers, so there is nothing to negotiate
  const loose = connection.createDataChannel('stick', {
    negotiated: true,
    id: 0,
    ordered: false,
    maxRetransmits: 0,
  });
  const sure = connection.createDataChannel('link', { negotiated: true, id: 1 });
  let over = false;
  let opened = false;

  const close = () => {
    if (over) return;
    over = true;
    window.clearTimeout(patience);
    connection.close();
  };
  const fail = () => {
    if (over) return;
    close();
    events.onClose();
  };
  const patience = window.setTimeout(() => {
    if (!opened) fail();
  }, openTime);
  const isOpen = () => !over && loose.readyState === 'open' && sure.readyState === 'open';

  for (const channel of [loose, sure]) {
    channel.addEventListener('open', () => {
      if (opened || !isOpen()) return;
      opened = true;
      window.clearTimeout(patience);
      events.onOpen();
    });
    channel.addEventListener('message', ({ data }) => {
      if (!over && typeof data === 'string' && data.length <= maxText) events.onMessage(data);
    });
    channel.addEventListener('close', fail);
  }
  connection.addEventListener('connectionstatechange', () => {
    if (connection.connectionState === 'failed') fail();
  });

  const describe = async () => {
    try {
      if (offer) await connection.setRemoteDescription(offer);
      await connection.setLocalDescription();
      await gathered(connection);
      const { localDescription } = connection;
      if (over || !localDescription) return;
      events.onSignal({ type: side === 'host' ? 'offer' : 'answer', sdp: localDescription.sdp });
    } catch {
      fail();
    }
  };
  void describe();

  return {
    answer: (signal) => {
      if (over || connection.signalingState !== 'have-local-offer') return;
      connection.setRemoteDescription(signal).catch(fail);
    },
    send: (text, isLoose) => {
      if (!isOpen()) return;
      if (isLoose && loose.bufferedAmount > backlog) return;
      (isLoose ? loose : sure).send(text);
    },
    isOpen,
    close,
  };
}
