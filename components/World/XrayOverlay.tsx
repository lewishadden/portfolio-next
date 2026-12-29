'use client';

import { useEffect, useRef } from 'react';

import { useWorldPreference } from '@/hooks/useWorldPreference';

import { isWideViewport } from './viewport';
import { worldMode } from './worldMode';
import { notePoints, sceneCost, useXray, xray, xrayNotes } from './xray';

import type { StationKey } from './routes';

import './XrayOverlay.scss';

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName));

/**
 * Alt+Shift+X turns the X-ray on and off anywhere, Escape turns it off. X by
 * itself does too, but not on a plain page: a single letter there is too easy
 * to say by mistake to a computer that listens (WCAG 2.1.4)
 */
export function useXrayKey(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || isTyping(e.target)) return;
      // (by its place on the keyboard: with Alt held, a Mac types another character)
      if (e.altKey) {
        if (e.shiftKey && e.code === 'KeyX') xray.toggle();
        return;
      }
      const single = xray.get() || worldMode.get().mode !== 'page';
      if (single && e.key.toLowerCase() === 'x') xray.toggle();
      else if (e.key === 'Escape' && xray.get()) xray.set(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      xray.set(false);
    };
  }, [active]);
}

const count = new Intl.NumberFormat('en-GB');

/**
 * The drawing's lettering: notes pinned to parts of the station, and a title
 * block with what the frame really costs. The notes are also there as plain
 * text for screen readers. Positions are written straight to the elements
 * each frame, so nothing re-renders.
 */
export function XrayOverlay({ station }: { station: StationKey }) {
  const on = useXray();
  const { enabled } = useWorldPreference();
  const notesRef = useRef<HTMLUListElement>(null);
  const costRef = useRef<HTMLParagraphElement>(null);
  const notes = xrayNotes[station] ?? [];
  useXrayKey(enabled);

  useEffect(() => {
    if (!on) return;
    let frame = 0;
    let counted = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const wide = isWideViewport(window.innerWidth, window.innerHeight);
      [...(notesRef.current?.children ?? [])].forEach((child, i) => {
        const at = notePoints[i];
        const element = child as HTMLElement;
        const shown = wide && !!at?.shown;
        element.dataset.shown = String(shown);
        if (shown) element.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`;
      });
      if (now - counted > 400 && costRef.current) {
        counted = now;
        const { calls, triangles, textures } = sceneCost();
        if (calls)
          costRef.current.textContent = `${count.format(triangles)} triangles, ${count.format(calls)} draw calls, ${count.format(textures)} textures this frame`;
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [on, station]);

  if (!on) return null;
  return (
    <aside className="xray" aria-label="How this scene is made">
      <ul ref={notesRef} className="xray__notes">
        {notes.map((note) => (
          <li key={note.title} className={`xray__note xray__note--${note.side}`}>
            <div>
              <b>{note.title}</b>
              <span>{note.text}</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="xray__block">
        <p ref={costRef} className="xray__cost" />
        <button type="button" className="xray__close" onClick={() => xray.set(false)}>
          Close X-ray <kbd>X</kbd>
        </button>
      </div>
    </aside>
  );
}
