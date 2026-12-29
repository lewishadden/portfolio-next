/**
 * The visitor's office hours against the UK's, for the contact page. Pure
 * sums on a date and a time zone, so it needs no server, and the time zone
 * never leaves the browser.
 */

/** 9am to 6pm, in minutes past midnight, wherever it is said */
export const officeHours = { start: 9 * 60, end: 18 * 60 } as const;
const dayLength = 24 * 60;
const ukZone = 'Europe/London';

export interface Span {
  start: number;
  end: number;
}

export interface WorkingHours {
  /** Minutes the visitor's clock is ahead of the UK's today (negative when behind) */
  ahead: number;
  /** The visitor's office hours on a UK day, in UK minutes: two pieces when they run past midnight */
  theirs: Span[];
  /** Office hours in common, in UK minutes past midnight; null when there are none */
  shared: Span | null;
  /** UK minutes past midnight now */
  now: number;
}

/** Minutes a time zone is ahead of UTC at a moment (so summer time counts), or null for one this browser doesn't know */
function offsetAt(zone: string, time: Date) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    }).formatToParts(time);
    const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    const local = Date.UTC(
      read('year'),
      read('month') - 1,
      read('day'),
      read('hour'),
      read('minute')
    );
    const minutes = Math.round((local - Math.floor(time.getTime() / 60_000) * 60_000) / 60_000);
    return Number.isFinite(minutes) ? minutes : null;
  } catch {
    return null;
  }
}

const wrap = (minutes: number) => ((minutes % dayLength) + dayLength) % dayLength;

export function workingHours(zone: string, time: Date): WorkingHours | null {
  const uk = offsetAt(ukZone, time);
  const theirs = offsetAt(zone, time);
  if (uk === null || theirs === null) return null;
  const ahead = theirs - uk;
  const start = wrap(officeHours.start - ahead);
  const end = start + officeHours.end - officeHours.start;
  const spans =
    end > dayLength
      ? [
          { start: 0, end: end - dayLength },
          { start, end: dayLength },
        ]
      : [{ start, end }];
  const common = spans
    .map((span) => ({
      start: Math.max(span.start, officeHours.start),
      end: Math.min(span.end, officeHours.end),
    }))
    .filter((span) => span.end > span.start)
    // Half a world away both ends of the day can touch: the longer one counts
    .sort((a, b) => b.end - b.start - (a.end - a.start));
  return {
    ahead,
    theirs: spans,
    shared: common[0] ?? null,
    now: wrap(Math.floor(time.getTime() / 60_000) + uk),
  };
}

/** "9am", "12:30pm" */
export function clockTime(minutes: number) {
  const at = wrap(minutes);
  const hour = Math.floor(at / 60);
  const past = at % 60;
  return `${hour % 12 || 12}${past ? `:${String(past).padStart(2, '0')}` : ''}${hour < 12 ? 'am' : 'pm'}`;
}

/** "5 hours", "5 and a half hours", "45 minutes" */
function difference(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const past = minutes % 60;
  if (!hours) return past === 30 ? 'half an hour' : `${past} minutes`;
  if (past === 30) return `${hours} and a half hours`;
  const whole = `${hours} hour${hours === 1 ? '' : 's'}`;
  return past ? `${whole} ${past} minutes` : whole;
}

/** The overlap in plain words */
export function describeHours({ ahead, shared }: WorkingHours) {
  if (ahead === 0) {
    return `We’re on the same clock: 9am to 6pm here is 9am to 6pm for you.`;
  }
  const apart = `You’re ${difference(Math.abs(ahead))} ${ahead > 0 ? 'ahead of' : 'behind'} me`;
  if (!shared) return `${apart}, so our office hours never meet. Email suits us best.`;
  const mine = `${clockTime(shared.start)} to ${clockTime(shared.end)}`;
  const yours = `${clockTime(shared.start + ahead)} to ${clockTime(shared.end + ahead)}`;
  return `${apart}. We share ${mine} UK time, which is ${yours} for you.`;
}
