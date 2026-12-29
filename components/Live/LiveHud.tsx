'use client';

import { useEffect, useId, useRef, useState } from 'react';

import { unlockPointer } from '@/components/World/pointerLock';
import { codeLength } from '@/utils/live/protocol';
import { enterSector, leaveSector, useSector } from '@/utils/live/sector';
import { findLive } from '@/utils/live/socket';

import { phone, phoneActions, usePhone } from './phone';
import { QrCode } from './QrCode';
import { ShipMarks } from './ShipMarks';
import { privacySignal, setVisitors, useVisitors } from './visitors';

import type { LinkEnd } from '@/utils/live/link';
import type { SectorState } from '@/utils/live/sector';

import './Live.scss';

/** Opens the phone panel */
const phoneKey = 'KeyF';

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && !!target.closest('input, textarea, select, [contenteditable]');

/** Keys that press a button, which free roam has uses of its own for: dock, and rise */
const presses = (key: string) => key === 'Enter' || key === ' ';

/** Whether this site has a live layer. Until it answers, and if it hasn't, the HUD is as it always was */
function useLive() {
  const [here, setHere] = useState(false);
  useEffect(() => {
    let active = true;
    findLive().then((place) => {
      if (active) setHere(!!place);
    });
    return () => {
      active = false;
    };
  }, []);
  return here;
}

const endings: Record<Exclude<LinkEnd, ''>, string> = {
  over: 'The phone left.',
  unavailable: 'Couldn’t get a code from the site just now.',
  nobody: '',
  lost: 'The phone didn’t come back.',
  unused: 'Nobody used the code, so it was switched off.',
};

/** Where the phone goes: this site, or on a local run this machine's address on the network */
function flyAddress(phoneOrigin: string) {
  const { origin, hostname } = window.location;
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  return `${local && phoneOrigin ? phoneOrigin : origin}/fly`;
}

/** Pairing: a code to scan, and the same code to type */
function PhonePanel({ onClose }: { onClose: () => void }) {
  const { status, code, reason, phoneOrigin } = usePhone();
  const title = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The mouse may be locked to the view; the panel needs it, and the keyboard starts here
    unlockPointer();
    closeRef.current?.focus({ preventScroll: true });
    // Ahead of free roam's own keys: Escape closes the panel, not free roam, and
    // Enter and Space press the button they are on rather than docking or rising
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (presses(event.key) && ref.current?.contains(event.target as Node)) {
        event.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const half = codeLength / 2;
  const address = status === 'waiting' ? flyAddress(phoneOrigin) : '';
  return (
    <div ref={ref} className="live-panel glass" role="dialog" aria-labelledby={title}>
      <div className="live-panel__head">
        <h2 id={title} className="live-panel__title">
          Fly with your phone
        </h2>
        <button ref={closeRef} type="button" className="live-panel__close" onClick={onClose}>
          Close
        </button>
      </div>

      {status === 'waiting' ? (
        <>
          <QrCode
            text={`${address}#${code}`}
            label="QR code that opens the flight stick on your phone"
          />
          <p className="live-panel__text">
            Scan it with your phone’s camera. Tilt the phone to steer, thumb on the throttle.
          </p>
          <p className="live-panel__text live-panel__text--quiet">
            Can’t scan? Open <b>{address.replace(/^https?:\/\//, '')}</b> and type
          </p>
          <p className="live-panel__code">
            <span aria-hidden="true">
              {code.slice(0, half)} {code.slice(half)}
            </span>
            <span className="sr-only">{[...code].join(' ')}</span>
          </p>
          <p className="live-panel__text live-panel__text--quiet">
            Works once, and changes every two minutes.
          </p>
        </>
      ) : (
        <div className="live-panel__wait" role="status">
          {status === 'ended' ? (
            <>
              <p className="live-panel__text">{reason && endings[reason]}</p>
              <button type="button" className="btn btn--primary" onClick={() => phone.open()}>
                Show a new code
              </button>
            </>
          ) : (
            <p className="live-panel__text">Getting a code…</p>
          )}
        </div>
      )}
    </div>
  );
}

/** The phone's line in the HUD: how to connect one, and how the one connected is doing */
function PhoneLine({ onOpen }: { onOpen: () => void }) {
  const { status, route } = usePhone();
  const linked = status === 'linked';
  if (linked || status === 'lost') {
    return (
      <div className="live-hud__row">
        <p className="live-hud__label" role="status">
          {linked ? 'Phone connected' : 'Phone out of reach'}
          <span className="live-hud__note">
            {linked
              ? route === 'direct'
                ? 'Straight over your network'
                : 'By way of this site'
              : 'It picks up again when it wakes'}
          </span>
        </p>
        <button type="button" className="live-hud__button" onClick={() => phone.close()}>
          Disconnect
        </button>
      </div>
    );
  }
  return (
    <button type="button" className="live-hud__button" aria-haspopup="dialog" onClick={onOpen}>
      Fly with your phone <kbd>F</kbd>
    </button>
  );
}

/** "Here", not "flying": Vercel may put two visitors on servers that can't see each other (utils/live/hub) */
function company({ status, others }: SectorState) {
  if (status === 'none') return 'Can’t reach other visitors just now.';
  if (status === 'parked') return 'Parked: you’re out of sight until you move.';
  if (status !== 'on') return 'Looking for other visitors…';
  if (!others) return 'Nobody else is here right now.';
  return others === 1 ? 'One other visitor is here.' : `${others} other visitors are here.`;
}

/** Other visitors: whether any are here, what they can see, and the switch */
function VisitorsLine({ on }: { on: boolean }) {
  const sector = useSector();
  const note = useId();
  return (
    <div className="live-hud__visitors">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={note}
        className="live-hud__button"
        onClick={() => setVisitors(!on)}
      >
        Other visitors
        <span className="live-hud__state" aria-hidden="true">
          {on ? 'On' : 'Off'}
        </span>
      </button>
      <p id={note} className="live-hud__note">
        {on ? (
          <>
            <span role="status">{company(sector)}</span> Others can see where your ship is, and
            nothing else.
          </>
        ) : privacySignal() ? (
          'Off, as your browser asks sites not to share. You fly alone.'
        ) : (
          'You fly alone, and nobody sees your ship.'
        )}
      </p>
    </div>
  );
}

/**
 * Free roam's live half: other visitors as ships, and a phone as the flight
 * stick. Loaded with free roam rather than the page, and shown only where the
 * site has a live layer to talk to.
 */
export default function LiveHud({
  touch,
  onDock,
}: {
  touch: boolean;
  onDock: (() => void) | null;
}) {
  const live = useLive();
  const visitors = useVisitors();
  const { status } = usePhone();
  const [open, setOpen] = useState(false);
  const linked = status === 'linked' || status === 'lost';
  const lineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!live || !visitors) return;
    enterSector();
    return leaveSector;
  }, [live, visitors]);

  useEffect(() => {
    phoneActions.dock = onDock;
    return () => {
      phoneActions.dock = null;
    };
  }, [onDock]);

  const show = () => {
    if (status === 'idle' || status === 'ended') phone.open();
    setOpen(true);
  };
  const hide = () => {
    // Not connected yet: the code goes with the panel
    if (!linked) phone.close();
    setOpen(false);
    // Back to the button it came from, once that is there to take it
    requestAnimationFrame(() => lineRef.current?.querySelector('button')?.focus());
  };
  // Handlers change every render; the listeners below only need the latest
  const actions = useRef({ show, hide });
  useEffect(() => {
    actions.current = { show, hide };
  });
  const [close] = useState(() => () => actions.current.hide());

  useEffect(() => {
    if (!live || touch) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== phoneKey || event.repeat || typing(event.target)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      actions.current.show();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [live, touch]);

  if (!live) return null;
  return (
    <>
      <ShipMarks />
      {open && !linked ? (
        <PhonePanel onClose={close} />
      ) : (
        <div
          ref={lineRef}
          className={`live-hud glass${touch ? ' live-hud--touch' : ''}`}
          onKeyDown={(event) => {
            if (presses(event.key)) event.stopPropagation();
          }}
        >
          {/* A phone in the hand already has thumbsticks; this is for a screen across the desk */}
          {!touch && <PhoneLine onOpen={show} />}
          <VisitorsLine on={visitors} />
        </div>
      )}
    </>
  );
}
