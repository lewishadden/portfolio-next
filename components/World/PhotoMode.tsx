'use client';

import { useEffect, useId, useRef, useState } from 'react';

import {
  linkToHere,
  looks,
  makePostcard,
  nearestCraft,
  photo,
  takePicture,
  usePhoto,
} from './photo';
import { unlockPointer } from './pointerLock';
import { emitCue, worldStore } from './worldStore';

import type { Look } from './photo';

import './PhotoMode.scss';

/** What the camera is looking at now, for a link back to it */
function currentView() {
  const { x, y, z, heading, fx, fy, fz } = worldStore.camera;
  const { fov, roll } = photo.get();
  const pitch = Math.atan2(fy, Math.hypot(fx, fz));
  return { x, y, z, yaw: -heading, pitch, roll, fov };
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Photo mode's controls: the lens, the tilt, a colour look, the shutter and
 * a link to the view. The scene stays clear above them; dragging it turns the
 * camera. P opens it from free roam (ExploreHud) and Escape or Done closes it.
 */
export function PhotoMode() {
  const { fov, roll, look } = usePhoto();
  const filter = `photo-${useId().replaceAll(/\W/g, '')}`;
  const shutterRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const { matrix } = looks[look];

  useEffect(() => {
    unlockPointer();
    shutterRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Leaves the photo, not free roam
      e.stopImmediatePropagation();
      photo.close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // The look, on the canvas itself
  useEffect(() => {
    const canvas = document.querySelector<HTMLElement>('.world__canvas');
    if (!canvas) return;
    canvas.style.filter = matrix ? `url(#${filter})` : '';
    return () => {
      canvas.style.filter = '';
    };
  }, [matrix, filter]);

  const shoot = async () => {
    if (busy) return;
    setBusy(true);
    setNote('');
    emitCue('select');
    const picture = await takePicture();
    const place = nearestCraft();
    const card = picture && (await makePostcard(picture, look, place).catch(() => null));
    if (card) {
      const name = `${place.toLowerCase().replaceAll(/\W+/g, '-')}.jpg`;
      const file = new File([card], name, { type: card.type });
      // Phones get their own share sheet, everything else a download
      const share = { files: [file], url: linkToHere(currentView()) };
      if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.(share)) {
        await navigator.share(share).catch(() => undefined);
        setNote('');
      } else {
        save(card, name);
        setNote('Postcard saved to your downloads');
      }
    } else setNote('That one didn’t come out. Try again.');
    setBusy(false);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(linkToHere(currentView()));
      setNote('Link copied. It opens on this exact view.');
    } catch {
      setNote('Your browser wouldn’t let me copy the link.');
    }
  };

  return (
    <div className="photo" role="region" aria-label="Photo mode">
      {matrix && (
        <svg width="0" height="0" aria-hidden="true" className="photo__filter">
          <filter id={filter} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={matrix.join(' ')} />
          </filter>
        </svg>
      )}
      <div className="photo__frame" aria-hidden="true" />
      <div className="photo__bar">
        <label className="photo__field">
          <span>Lens</span>
          <input
            type="range"
            min={14}
            max={70}
            step={1}
            value={fov}
            aria-valuetext={`${Math.round(fov)} degrees`}
            onChange={(e) => photo.set({ fov: Number(e.target.value) })}
          />
        </label>
        <label className="photo__field">
          <span>Tilt</span>
          <input
            type="range"
            min={-30}
            max={30}
            step={1}
            value={Math.round((roll * 180) / Math.PI)}
            aria-valuetext={`${Math.round((roll * 180) / Math.PI)} degrees`}
            onChange={(e) => photo.set({ roll: (Number(e.target.value) * Math.PI) / 180 })}
          />
        </label>
        <fieldset className="photo__looks">
          <legend className="sr-only">Look</legend>
          {(Object.keys(looks) as Look[]).map((key) => (
            <label key={key}>
              <input
                type="radio"
                name="photo-look"
                checked={look === key}
                onChange={() => photo.set({ look: key })}
              />
              <span>{looks[key].label}</span>
            </label>
          ))}
        </fieldset>
        <button
          ref={shutterRef}
          type="button"
          className="photo__shutter"
          onClick={shoot}
          disabled={busy}
        >
          Take the photo
        </button>
        <button type="button" className="photo__text" onClick={copyLink}>
          Copy link to view
        </button>
        <button type="button" className="photo__text" onClick={photo.close}>
          Done
        </button>
      </div>
      <p className="photo__note" role="status">
        {note}
      </p>
    </div>
  );
}
