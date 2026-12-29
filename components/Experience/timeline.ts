import type { ExperienceItem } from '@/types';

const monthNames = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

/** Splits "Jan 2025 - Jun 2026" (hyphen, en or em dash) into its two ends */
const splitRange = (years: string) => years.split(/\s*[-–—]\s*/).filter(Boolean);

/** "Jan 2025" → an absolute month count, or null when it can't be parsed */
const toMonthIndex = (value: string): number | null => {
  const match = /^([a-z]{3})[a-z]*\.?\s+(\d{4})$/i.exec(value.trim());
  if (!match) return null;
  const month = monthNames.indexOf(match[1].toLowerCase());
  return month < 0 ? null : Number(match[2]) * 12 + month;
};

/** A role's first and last months (as absolute month counts), null for open-ended or unparseable ranges */
export const roleSpan = (years: string): { start: number; end: number } | null => {
  const [from, to] = splitRange(years);
  if (!from || !to) return null;
  const start = toMonthIndex(from);
  const end = toMonthIndex(to);
  return start === null || end === null || end < start ? null : { start, end };
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Inclusive, as LinkedIn counts: { short: "1 yr 6 mos", long: "1 year 6 months" } */
const describeMonths = (total: number) => {
  const y = Math.floor(total / 12);
  const mo = total % 12;
  const short = [y && plural(y, 'yr'), mo && plural(mo, 'mo')].filter(Boolean).join(' ');
  const long = [y && plural(y, 'year'), mo && plural(mo, 'month')].filter(Boolean).join(' ');
  return { short, long };
};

/**
 * Inclusive length of a role, e.g. { short: "1 yr 6 mos", long: "1 year 6 months" }.
 * Returns null for open-ended or unparseable ranges.
 */
export const roleDuration = (years: string): { short: string; long: string } | null => {
  const span = roleSpan(years);
  if (!span) return null;

  return describeMonths(span.end - span.start + 1);
};

/** A role's start or end in parts: "Jan 2025" → { month: "Jan", year: "2025", iso: "2025-01" } */
export const roleEnds = (years: string) =>
  splitRange(years).map((text) => {
    const [month = '', year = ''] = text.split(/\s+/);
    const at = monthNames.indexOf(month.slice(0, 3).toLowerCase()) + 1;
    return { text, month, year, iso: at ? `${year}-${String(at).padStart(2, '0')}` : year };
  });

export interface EmployerRole {
  item: ExperienceItem;
  /** Position from the top of the whole timeline: the role's module on the 3D tower */
  index: number;
  /** The title it was a step up from: same employer, starting the month the last one ended */
  promotedFrom?: string;
}

export interface Employer {
  company: string;
  /** Newest first */
  roles: EmployerRole[];
  /** Their whole time there, "Jan 2018 - Jul 2022" */
  years: string;
}

/** Gathers the timeline (newest first) into one entry per employer */
export const byEmployer = (items: ExperienceItem[]): Employer[] => {
  const employers: Employer[] = [];
  items.forEach((item, index) => {
    const previous = items[index + 1];
    const handedOver =
      previous?.company === item.company &&
      splitRange(previous.years)[1] === splitRange(item.years)[0];
    const role: EmployerRole = {
      item,
      index,
      promotedFrom: handedOver ? previous.title : undefined,
    };
    const current = employers.at(-1);
    if (current?.company === item.company) current.roles.push(role);
    else employers.push({ company: item.company, roles: [role], years: item.years });
  });
  return employers.map((employer) => {
    const from = splitRange(employer.roles.at(-1)!.item.years)[0];
    const to = splitRange(employer.roles[0].item.years)[1];
    return { ...employer, years: `${from} - ${to}` };
  });
};

/**
 * Whole years from the first role's first month to `until` (an ISO date),
 * counted from the timeline itself
 */
export const yearsSinceStart = (items: ExperienceItem[], until: string) => {
  const starts = items.map((item) => splitRange(item.years)[0]);
  const [first] = starts
    .map((text) => ({ text, at: toMonthIndex(text) }))
    .filter((start): start is { text: string; at: number } => start.at !== null)
    .sort((a, b) => a.at - b.at);
  if (!first) return null;
  const [year, month] = until.split('-').map(Number);
  return { years: Math.floor((year * 12 + month - first.at) / 12), since: longMonth(first.text) };
};

/** "Jan 2018" → "January 2018" */
export const longMonth = (text: string) => {
  const at = toMonthIndex(text);
  if (at === null) return text;
  return new Date(Date.UTC(Math.floor(at / 12), at % 12)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

/** Normalises the separator to a spaced en dash: "Jan 2025 – Jun 2026" */
export const formatRange = (years: string) => splitRange(years).join(' – ');

/** Earliest four-digit year mentioned across every role */
export const firstYear = (items: ExperienceItem[]) => {
  const years = items.flatMap((item) => (item.years.match(/\d{4}/g) ?? []).map(Number));
  return years.length ? Math.min(...years) : null;
};
