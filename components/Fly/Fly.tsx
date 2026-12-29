'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';

import { stationNames } from '@/components/World/routes';
import { createLink, idleLink } from '@/utils/live/link';
import { codeLength, packStick, readCode } from '@/utils/live/protocol';

import {
  askForMotion,
  centreControls,
  controls,
  keepAwake,
  readControls,
  steerByTilt,
} from './controls';

import type { PointerEvent, ReactNode } from 'react';
import type { StationKey } from '@/components/World/routes';
import type { LinkEnd, LinkState } from '@/utils/live/link';
import type { Feel, FlightState, PeerMessage } from '@/utils/live/protocol';

import './Fly.scss';

/** How often the controls are looked at, and how often they are sent when nothing changes (ms) */
const sendEvery = 33;
const sayAnyway = 250;

/** What each thing feels like, where a phone can vibrate: on and off times (ms), scaled by how hard */
const patterns: Record<Feel, number[]> = {
  bump: [70, 40, 45],
  dock: [30, 90, 30, 90, 140],
  near: [18],
  select: [25, 60, 25],
};

/* ----------------- The link ----------------- */

interface View {
  state: FlightState;
  dock: StationKey | '';
}

const flying: View = { state: 'flying', dock: '' };
let view = flying;
const viewListeners = new Set<() => void>();
const feelListeners = new Set<(feel: Feel, strength: number) => void>();

function setView(next: View) {
  if (next.state === view.state && next.dock === view.dock) return;
  view = next;
  viewListeners.forEach((listener) => listener());
}

const link = createLink('phone', (message: PeerMessage) => {
  if (message.t === 'view') setView({ state: message.state, dock: message.dock });
  else if (message.t === 'feel') feelListeners.forEach((on) => on(message.k, message.s));
});

const useLink = () => useSyncExternalStore(link.subscribe, link.get, () => idleLink);
const useView = () =>
  useSyncExternalStore(
    (listener) => {
      viewListeners.add(listener);
      return () => {
        viewListeners.delete(listener);
      };
    },
    () => view,
    () => flying
  );

let count = 0;

/** Says how the controls stand, thirty times a second while they move */
function useSending(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let last = '';
    let at = 0;
    const say = () => {
      const stick = packStick(readControls(count + 1));
      const [, ...rest] = stick;
      const now = performance.now();
      const text = rest.join();
      if (text === last && now - at < sayAnyway) return;
      last = text;
      at = now;
      count += 1;
      link.send({ t: 'stick', s: stick });
    };
    const timer = window.setInterval(say, sendEvery);
    // Put away: let go of everything while there is still time to say so
    const onHide = () => {
      if (document.hidden) {
        centreControls();
        say();
      } else link.check();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [active]);
}

/* ----------------- Controls ----------------- */

/** Holds a control for as long as a finger, or a key, is on it */
function useHold(set: (on: boolean) => void) {
  const release = () => set(false);
  useEffect(() => release, []); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      set(true);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onLostPointerCapture: release,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      set(true);
    },
    onKeyUp: release,
    onBlur: release,
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
  };
}

function HoldButton({
  className,
  label,
  onHold,
  children,
}: {
  className: string;
  label?: string;
  onHold: (on: boolean) => void;
  children: ReactNode;
}) {
  const [held, setHeld] = useState(false);
  const hold = useHold((on) => {
    setHeld(on);
    onHold(on);
  });
  return (
    <button
      type="button"
      className={`fly__hold ${className}`}
      aria-label={label}
      data-held={held || undefined}
      {...hold}
    >
      {children}
    </button>
  );
}

const setBoost = (on: boolean) => {
  controls.boost = on;
};
const setRise = (on: boolean) => {
  controls.lift = on ? 1 : 0;
};
const setSink = (on: boolean) => {
  controls.lift = on ? -1 : 0;
};
const setDock = (on: boolean) => {
  controls.dock = on;
};

/** Push up to fly ahead, down to back off; it springs back to nothing when let go */
function Throttle() {
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(0);
  const start = useRef(0);

  const change = (next: number) => {
    const throttle = Math.min(Math.max(next, -1), 1);
    controls.throttle = throttle;
    setValue(throttle);
  };
  const release = () => change(0);
  const reach = () => (ref.current?.clientHeight ?? 240) * 0.36;
  const percent = Math.round(value * 100);

  return (
    <div
      ref={ref}
      className="fly__throttle"
      role="slider"
      tabIndex={0}
      aria-label="Throttle"
      aria-orientation="vertical"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={percent > 0 ? `${percent}% ahead` : percent < 0 ? `${-percent}% back` : 'Off'}
      style={{ '--throttle': value } as React.CSSProperties}
      data-held={value !== 0 || undefined}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = event.clientY;
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          change((start.current - event.clientY) / reach());
        }
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onKeyDown={(event) => {
        const push = { ArrowUp: 1, ArrowDown: -1 }[event.key];
        if (!push) return;
        event.preventDefault();
        change(push);
      }}
      onKeyUp={release}
      onBlur={release}
    >
      <span className="fly__throttle-fill" aria-hidden="true" />
      <span className="fly__throttle-knob" aria-hidden="true" />
      <span className="fly__throttle-label" aria-hidden="true">
        Throttle
      </span>
    </div>
  );
}

/**
 * How the ship is being steered: a horizon that leans with the phone, or,
 * without motion, a stick to drag. Drawn from the controls every frame.
 */
function Attitude({ touch }: { touch: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      el.style.setProperty('--x', controls.x.toFixed(3));
      el.style.setProperty('--y', controls.y.toFixed(3));
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  // A bump or a dock shows as well as buzzes: iPhones don't let a page vibrate
  useEffect(() => {
    const onFeel = (feel: Feel, strength: number) => {
      ref.current?.animate(
        [{ boxShadow: `0 0 0 ${feel === 'near' ? 3 : 8}px var(--fly-accent)` }, {}],
        { duration: 500 + strength * 300, easing: 'ease-out' }
      );
      try {
        navigator.vibrate?.(
          patterns[feel].map((time, i) => (i % 2 ? time : Math.round(time * (0.5 + strength / 2))))
        );
      } catch {
        // Not allowed until the page has been touched
      }
    };
    feelListeners.add(onFeel);
    return () => {
      feelListeners.delete(onFeel);
    };
  }, []);

  const steer = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const [x, y] = [
      (event.clientX - box.left - box.width / 2) / (box.width * 0.36),
      (event.clientY - box.top - box.height / 2) / (box.height * 0.36),
    ];
    const length = Math.max(Math.hypot(x, y), 1);
    controls.x = x / length;
    controls.y = y / length;
  };
  const release = () => {
    controls.x = 0;
    controls.y = 0;
  };

  if (!touch) {
    return (
      <div ref={ref} className="fly__attitude" aria-hidden="true">
        <span className="fly__horizon" />
        <span className="fly__wings" />
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className="fly__attitude fly__attitude--stick"
      role="application"
      aria-label="Steering stick: drag it, or use the arrow keys"
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        steer(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) steer(event);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onKeyDown={(event) => {
        const way = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[event.key];
        if (!way) return;
        event.preventDefault();
        [controls.x, controls.y] = way;
      }}
      onKeyUp={release}
      onBlur={release}
    >
      <span className="fly__knob" aria-hidden="true" />
    </div>
  );
}

/** Flying: the controls, and what the ship across the room is up to */
function Cockpit({ state, byTouch }: { state: LinkState; byTouch: boolean }) {
  const { state: flight, dock } = useView();
  const [touch, setTouch] = useState(byTouch);
  /** The sensors never said a word, so touch wasn't a choice */
  const [missing, setMissing] = useState(byTouch);
  const tilt = useRef<ReturnType<typeof steerByTilt> | null>(null);
  const linked = state.status === 'linked';

  useEffect(() => keepAwake(), []);
  useEffect(() => {
    if (touch) return;
    const steering = steerByTilt(() => {
      setMissing(true);
      setTouch(true);
    });
    tilt.current = steering;
    return () => {
      steering.stop();
      tilt.current = null;
      controls.x = 0;
      controls.y = 0;
    };
  }, [touch]);

  const doing = !linked
    ? 'Looking for your computer…'
    : flight === 'docking'
      ? 'Docking'
      : flight === 'page'
        ? 'Docked. Start free roam on your computer to fly on.'
        : 'Connected';

  return (
    <div className="fly__cockpit" data-idle={!linked || flight !== 'flying' || undefined}>
      <div className="fly__bar">
        <p className="fly__status" role="status" data-lost={!linked || undefined}>
          {doing}
        </p>
        <button type="button" className="fly__quiet" onClick={leave}>
          Exit
        </button>
      </div>

      <div className="fly__centre">
        <Attitude key={touch ? 'touch' : 'tilt'} touch={touch} />
        {missing && touch && (
          <p className="fly__note">This phone isn’t sharing its motion, so steer by touch.</p>
        )}
        <div className="fly__choices">
          {!touch && (
            <button type="button" className="fly__quiet" onClick={() => tilt.current?.level()}>
              Set level
            </button>
          )}
          {!missing && (
            <button type="button" className="fly__quiet" onClick={() => setTouch(!touch)}>
              {touch ? 'Steer by tilting' : 'Steer by touch'}
            </button>
          )}
        </div>
        {dock && linked && (
          <HoldButton className="fly__dock" onHold={setDock}>
            Dock at {stationNames[dock].page}
          </HoldButton>
        )}
      </div>

      <Throttle />

      <div className="fly__right">
        <HoldButton className="fly__lift" onHold={setRise}>
          Rise
        </HoldButton>
        <HoldButton className="fly__boost" onHold={setBoost}>
          Boost
        </HoldButton>
        <HoldButton className="fly__lift" onHold={setSink}>
          Sink
        </HoldButton>
      </div>
    </div>
  );
}

/* ----------------- Getting there ----------------- */

function leave() {
  link.close();
  centreControls();
  setView(flying);
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

const endings: Record<Exclude<LinkEnd, '' | 'unused'>, string> = {
  over: 'Your computer ended the flight.',
  unavailable: 'Couldn’t reach the site. Check this phone is online, then try again.',
  nobody:
    'No computer is waiting with that code. Each one works once, for two minutes: check it still matches, or get a new one.',
  lost: 'Your computer went quiet and didn’t come back.',
};

/** Typing the code in, for a phone that didn't scan it */
function CodeForm({ site, reason }: { site: string; reason: LinkEnd }) {
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);
  const input = useId();
  const error = useId();
  const ended = reason && reason !== 'unused' ? endings[reason] : '';

  return (
    <form
      className="fly__form"
      onSubmit={(event) => {
        event.preventDefault();
        const code = readCode(text);
        setWrong(!code);
        if (code) link.open(code);
      }}
    >
      <h1 className="fly__title">Flight stick</h1>
      <p className="fly__text">
        This phone can fly the ship on your computer. There, open <b>{site}</b>, press Free roam,
        then the F key. It shows a code.
      </p>
      {ended && (
        <p className="fly__alert" role="alert">
          {ended}
        </p>
      )}
      <label className="fly__label" htmlFor={input}>
        Code
      </label>
      <input
        id={input}
        className="fly__input"
        value={text}
        onChange={(event) => {
          setText(event.target.value.toUpperCase());
          setWrong(false);
        }}
        inputMode="text"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        maxLength={codeLength + 2}
        aria-invalid={wrong}
        aria-describedby={wrong ? error : undefined}
      />
      {wrong && (
        <p id={error} className="fly__alert" role="alert">
          Codes are {codeLength} letters and numbers, as shown on your computer.
        </p>
      )}
      <button type="submit" className="fly__go">
        Connect
      </button>
      {/* A full load, so the site starts as it would for anyone arriving */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="fly__quiet" href="/">
        Look round the site instead
      </a>
    </form>
  );
}

/** Connected, not yet flying: one tap to ask for motion, keep the screen on and set level */
function Ready({ onStart }: { onStart: (byTouch: boolean) => void }) {
  const start = async () => {
    // Out of the way of the browser's bars, where a phone allows it (iPhones don't)
    void document.documentElement
      .requestFullscreen?.({ navigationUI: 'hide' })
      .catch(() => undefined);
    onStart(!(await askForMotion()));
  };
  return (
    <div className="fly__form">
      <h1 className="fly__title">Connected</h1>
      <p className="fly__text">
        Hold the phone as you would a games controller, either way round. How you hold it when you
        tap is straight ahead.
      </p>
      <ul className="fly__list">
        <li>Lean it to turn, tip it to climb and dive</li>
        <li>Left thumb: throttle</li>
        <li>Right thumb: boost, rise and sink</li>
      </ul>
      <button type="button" className="fly__go" onClick={start}>
        Start flying
      </button>
      <button type="button" className="fly__quiet" onClick={() => onStart(true)}>
        Steer by touch instead
      </button>
    </div>
  );
}

/**
 * A phone as the flight stick for free roam on a computer. Opened by the QR
 * code free roam shows, with the pairing code after the # (which browsers
 * never send to a server), or by typing the code in.
 */
export function Fly({ site }: { site: string }) {
  const state = useLink();
  const [started, setStarted] = useState(false);
  const [byTouch, setByTouch] = useState(false);

  useEffect(() => {
    const read = () => {
      const code = readCode(window.location.hash.slice(1));
      if (!code) return;
      // Used once: a reload must not try it again, nor the history keep it
      window.history.replaceState(null, '', window.location.pathname);
      link.open(code);
    };
    read();
    // Another code scanned while this page is already open
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const { status } = state;
  // From the moment they are paired, or the computer would think this phone had gone
  useSending(status === 'linked');
  const paired = status === 'linked' || status === 'lost';
  // Over: the next flight starts from the beginning
  if (started && !paired) setStarted(false);

  return (
    <div className="fly">
      {paired && started ? (
        <Cockpit state={state} byTouch={byTouch} />
      ) : paired ? (
        <Ready
          onStart={(touch) => {
            setByTouch(touch);
            setStarted(true);
          }}
        />
      ) : status === 'opening' ? (
        <div className="fly__form">
          <h1 className="fly__title">Flight stick</h1>
          <p className="fly__text" role="status">
            Connecting to your computer…
          </p>
          <button type="button" className="fly__quiet" onClick={leave}>
            Cancel
          </button>
        </div>
      ) : (
        <CodeForm site={site} reason={state.reason} />
      )}
    </div>
  );
}
