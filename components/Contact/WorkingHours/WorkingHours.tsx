'use client';

import { useMemo, useSyncExternalStore } from 'react';

import { describeHours, officeHours, workingHours } from 'utils/workingHours';

import type { CSSProperties } from 'react';
import type { Span } from 'utils/workingHours';

import './WorkingHours.scss';

/** Checks the clock often enough for the marker to keep up with it */
function subscribe(onChange: () => void) {
  const id = window.setInterval(onChange, 15_000);
  return () => window.clearInterval(id);
}

/** The visitor's zone and the minute, as one string: it only changes when what is shown does */
const read = () =>
  `${Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''}|${Math.floor(Date.now() / 60_000)}`;
/** Nobody knows the visitor's zone on the server, so it shows nothing (nor does a page without JavaScript) */
const readOnServer = () => '';

const across = (minutes: number) => `${(minutes / (24 * 60)) * 100}%`;
const place = ({ start, end }: Span): CSSProperties => ({
  left: across(start),
  width: across(end - start),
});

/**
 * UK office hours beside the visitor's own, in words and as a slim strip of
 * the UK's day. Their time zone comes from the browser and stays in it.
 */
export function WorkingHours() {
  const moment = useSyncExternalStore(subscribe, read, readOnServer);
  const hours = useMemo(() => {
    if (!moment) return null;
    const [zone, minute] = moment.split('|');
    return workingHours(zone, new Date(Number(minute) * 60_000));
  }, [moment]);
  if (!hours) return null;

  const { shared, theirs, now, ahead } = hours;
  return (
    <section className="working-hours" aria-labelledby="working-hours-heading">
      <h2 id="working-hours-heading" className="contact__subtitle">
        Office hours
      </h2>
      <p className="working-hours__text">{describeHours(hours)}</p>
      {/* The sentence above says it all; this draws it */}
      <div className="working-hours__strip" aria-hidden="true">
        <div className="working-hours__row">
          <span className="working-hours__who">Me</span>
          <span className="working-hours__day">
            <span className="working-hours__span" style={place(officeHours)} />
          </span>
        </div>
        {ahead !== 0 && (
          <div className="working-hours__row">
            <span className="working-hours__who">You</span>
            <span className="working-hours__day">
              {theirs.map((span) => (
                <span key={span.start} className="working-hours__span" style={place(span)} />
              ))}
            </span>
          </div>
        )}
        <div className="working-hours__over">
          {shared && ahead !== 0 && (
            <span className="working-hours__shared" style={place(shared)} />
          )}
          <span className="working-hours__now" style={{ left: across(now) }} />
        </div>
        <div className="working-hours__scale">
          {['12am', '6am', '12pm', '6pm', '12am'].map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </div>
      </div>
      <p className="working-hours__note" aria-hidden="true">
        UK time. The line is now.
      </p>
    </section>
  );
}
