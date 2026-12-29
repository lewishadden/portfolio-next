'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';

import { useSound } from 'components/Sound/sound';
import {
  bootState,
  bootSteps,
  clearBoot,
  finishBoot,
  onBoot,
  useBootPhase,
} from 'components/World/boot';

import { useHydrated } from '@/hooks/useHydrated';
import { useWorldPreference } from '@/hooks/useWorldPreference';

import './BootScreen.scss';

/** Past this the mark bows out; the world still shows whenever it is ready (ms) */
const patience = 45_000;
/** How long the mark takes to fade (BootScreen.scss) (ms) */
const fadeTime = 900;

/**
 * The 3D world getting ready, on a full page load (see World/boot). Not a
 * screen: the page is there to read from its first frame, over a still
 * starfield, and this is a hairline in the space where the station is about
 * to appear, following what is really loading. When the world is ready the
 * line completes and the scene fades up in its place. It also offers sound,
 * whose click lets the audio start with the camera's opening move.
 *
 * It scrolls away with the top of the page rather than following along, and
 * never takes a pointer or key press meant for the page.
 */
export function BootScreen() {
  const phase = useBootPhase();
  const rootRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();
  const { enabled, supported } = useWorldPreference();
  const { on: sound, setSound } = useSound();
  // Offered unless sound was already on; once chosen here, it stays to show it's on
  const [choseSound, setChoseSound] = useState(false);
  const offerSound = hydrated && (!sound || choseSound);

  // No world this visit: nothing to wait for
  const noWorld = hydrated && !(enabled && supported);
  useEffect(() => {
    if (noWorld) clearBoot();
  }, [noWorld]);

  useEffect(() => {
    if (phase === 'gone') return;
    if (phase === 'leaving') {
      const id = window.setTimeout(clearBoot, fadeTime);
      return () => window.clearTimeout(id);
    }
    const root = rootRef.current;
    // Loaded a moment ago, so there is no mark to complete: it shows as soon as it's ready
    if (!root || document.documentElement.dataset.boot !== 'loading') {
      const check = () => {
        if (bootState().ready) finishBoot();
      };
      check();
      return onBoot(check);
    }
    const status = root.querySelector<HTMLElement>('[data-step]');
    const percent = root.querySelector<HTMLElement>('[data-percent]');
    const bar = root.querySelector<HTMLElement>('[role="progressbar"]');
    let shown = 0;
    let reported = 0;
    let since = performance.now();
    let step = -1;
    let last = since;
    let frame = 0;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const { progress, ready, step: current } = bootState();
      if (progress !== reported) {
        reported = progress;
        since = now;
      }
      // Between reports, creep a little further on so it never sits still
      const creep = ready ? 0 : 0.1 * (1 - Math.exp(-(now - since) / 2500));
      const target = ready ? 1 : Math.min(progress + creep, 0.97);
      shown += (target - shown) * (1 - Math.exp(-(ready ? 14 : 4) * dt));
      if (ready && shown > 0.99) shown = 1;
      root.style.setProperty('--progress', shown.toFixed(4));
      const whole = Math.floor(shown * 100);
      if (percent && percent.textContent !== `${whole}%`) {
        percent.textContent = `${whole}%`;
        bar?.setAttribute('aria-valuenow', String(whole));
      }
      if (status && current !== step) {
        step = current;
        status.textContent = bootSteps[current];
      }
      if (shown === 1) {
        cancelAnimationFrame(frame);
        finishBoot();
      }
    };
    frame = requestAnimationFrame(tick);
    const bowOut = window.setTimeout(() => {
      root.dataset.late = '';
    }, patience);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(bowOut);
    };
  }, [phase]);

  if (phase === 'gone') return null;

  return (
    <div ref={rootRef} className="boot">
      <div className="boot__mark">
        <div
          className="boot__track"
          role="progressbar"
          aria-label="Loading the 3D world"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
        />
        <p className="boot__status" aria-hidden="true">
          <span data-step="">{bootSteps[0]}</span>
          <span className="boot__percent" data-percent="">
            0%
          </span>
        </p>
        {offerSound && (
          <button
            type="button"
            className="boot__sound"
            aria-pressed={sound}
            onClick={() => {
              setChoseSound(true);
              setSound(!sound);
            }}
          >
            <Icon
              icon={sound ? 'ph:speaker-high' : 'ph:speaker-simple-x'}
              width={16}
              height={16}
              aria-hidden="true"
            />
            {sound ? 'Sound is on' : 'Play with sound'}
          </button>
        )}
      </div>
    </div>
  );
}

export default BootScreen;
