import { formsOf, techNames } from './techNames';

import type { Evidence } from './evidence';

/* ------------------------------------------------------------------
   Suggests evidence for a job advert, by plain matching: the technologies
   it names, what the job is about (leading a team, accessibility…) and
   the unusual words it shares with a project or a role. It runs in the
   builder's own page, nothing is sent anywhere, and every suggestion can
   say why it was made.
   ------------------------------------------------------------------ */

export interface Suggestion {
  evidence: Evidence;
  score: number;
  /** "Matches Next.js and TypeScript. Mentions payroll." */
  reason: string;
}

/** What a job can be about: how adverts put it, and how the roles and projects do */
const themes: { name: string; advert: RegExp; work: RegExp }[] = [
  {
    name: 'leading a team',
    advert: /\b(?:lead|leads|leading|leadership|mentor\w*|line manag\w+|head of)\b/i,
    work: /\b(?:led|lead|mentor\w*)\b/i,
  },
  { name: 'architecture', advert: /\barchitect\w*/i, work: /\barchitect\w*/i },
  {
    name: 'accessibility',
    advert: /\b(?:accessib\w+|wcag|a11y)\b/i,
    work: /\b(?:accessibility|wcag)\b/i,
  },
  {
    name: 'automated testing',
    advert: /\b(?:tdd|unit test\w*|automated test\w*|test automation|test coverage|e2e|qa)\b/i,
    work: /\b(?:automated test\w*|test suites?|test coverage)\b/i,
  },
  {
    name: 'modernising older systems',
    advert: /\b(?:legacy|migrat\w+|moderni[sz]\w+|re-?platform\w*)\b/i,
    work: /\b(?:legacy|migrat\w+|moderni[sz]\w+)\b/i,
  },
  { name: 'e-commerce', advert: /\be-?commerce\b/i, work: /\be-?commerce\b|\bshopify\b/i },
  {
    name: 'AI features',
    advert: /\b(?:AI|LLMs?|generative|machine learning)\b/,
    work: /\bAI\b/,
  },
  {
    name: 'working with stakeholders',
    advert: /\b(?:stakeholders?|product managers?|requirements)\b/i,
    work: /\b(?:stakeholders?|requirements)\b/i,
  },
  { name: 'dashboards', advert: /\bdashboards?|data visuali[sz]\w+/i, work: /\bdashboards?\b/i },
  { name: 'search engines', advert: /\bSEO\b/, work: /\bSEO\b/ },
];

/** Words every advert and every project has: they say nothing about the two together */
const common = new Set(
  (
    'about above across after allow automated along already always among around based become before being ' +
    'below better between beyond bring build building built business candidate career clean clear ' +
    'client clients close code company complete complex content create created creating current ' +
    'customer customers daily deliver delivered delivering delivery design designed designing ' +
    'develop developed developer developers developing development drive driving during each ' +
    'effective enable enabling engineer engineering engineers ensure ensuring enterprise ' +
    'environment environments established every existing experience experiences external feature ' +
    'features fields first focus focused following front full fully global great growing growth ' +
    'having helping high hiring implement implementing implemented improve improved including ' +
    'industry information initiatives innovative integrate interface internal involved join key ' +
    'knowledge large latest leading learn level looking maintain maintaining making manage ' +
    'managed management managing market members modern month multiple needs never number offer ' +
    'office online other others page pages passion passionate people performance place platform ' +
    'platforms position positive practice practices private process processes product production ' +
    'products professional project projects provide provided providing public quality quickly ' +
    'suite suites test tests testing tested documentation range real related remote report requirements responsible right role secure security senior ' +
    'service services several share should showing simple single site skills small software ' +
    'solution solutions specific stack standards start state strong success support supporting ' +
    'system systems taking team teams technical technologies technology their there these they ' +
    'thing things think third those three through throughout times together tools track training ' +
    'under understanding until update users using value various version visitors webpage website ' +
    'websites weekly where whether which while whole wider within without working works world ' +
    'would write writing written years yourself'
  ).split(' ')
);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Names that are ordinary words too: an advert has to give them their capital */
const ordinary = new Set(['Notion', 'Bootstrap', 'Flutter', 'Enzyme', 'Cookie Control', 'Stripe']);
const otherThings: Record<string, string> = { React: '(?!\\s+Native)' };

function namedIn(advert: string, tech: string) {
  const forms = formsOf(tech)
    .toSorted((a, b) => b.length - a.length)
    .map(escape)
    .join('|');
  const pattern = `(?<![\\p{L}\\p{N}.])(?:${forms})${otherThings[tech] ?? ''}(?![\\p{L}\\p{N}+#])`;
  return new RegExp(pattern, ordinary.has(tech) ? 'u' : 'iu').test(advert);
}

const singular = (word: string) => word.toLowerCase().replace(/(?<=[^s])s$/, '');

/** The telling words of a text: not the common ones, nor any that a theme or a technology covers */
const wordsOf = (text: string, covered: Set<string>) =>
  new Set(
    (text.match(/\p{L}[\p{L}-]{4,}/gu) ?? [])
      .filter((word) => !themes.some(({ advert, work }) => advert.test(word) || work.test(word)))
      .map(singular)
      .filter((word) => !common.has(word) && !common.has(`${word}s`) && !covered.has(word))
  );

const list = (items: string[]) => new Intl.ListFormat('en-GB').format(items);

/** Rare enough among the evidence to mean something when an advert says it too */
const rareWord = 3;
const maxWords = 3;

export function suggestEvidence(catalogue: Evidence[], advert: string): Suggestion[] {
  if (advert.trim().length < 3) return [];
  const techs = (names: string[]) => [...new Set(names.flatMap(techNames))];

  // The technologies the advert names, and how much each says: one that all the work uses, less
  const uses = new Map<string, number>();
  for (const { match } of catalogue) {
    for (const tech of techs([...match.main, ...match.also]))
      uses.set(tech, (uses.get(tech) ?? 0) + 1);
  }
  const worth = new Map(
    [...uses]
      .filter(([tech]) => namedIn(advert, tech))
      .map(([tech, count]) => [tech, Math.min(1.5, Math.max(0.6, 3 / Math.sqrt(count)))])
  );

  const covered = new Set(
    [...uses.keys()].flatMap(formsOf).flatMap((form) => form.split(/[^\p{L}]+/u).map(singular))
  );
  const work = catalogue.filter(({ match }) => match.words);
  const seen = new Map<string, number>();
  for (const { match } of work)
    for (const word of wordsOf(match.words, covered)) seen.set(word, (seen.get(word) ?? 0) + 1);
  const wanted = wordsOf(advert, covered);
  const newest = Math.max(...catalogue.map(({ match }) => match.year));

  return catalogue
    .map((evidence): Suggestion => {
      const { kind, match } = evidence;
      const main = techs(match.main).filter((tech) => worth.has(tech));
      const also = techs(match.also).filter((tech) => worth.has(tech) && !main.includes(tech));
      const about = themes.filter((theme) => theme.work.test(match.words));
      const shared = about.filter((theme) => theme.advert.test(advert)).map(({ name }) => name);
      const words = [...wordsOf(match.words, covered)]
        .filter((word) => wanted.has(word) && (seen.get(word) ?? 0) <= rareWord)
        .slice(0, maxWords);

      const sum = (names: string[]) => names.reduce((total, tech) => total + worth.get(tech)!, 0);
      const points = sum(main) + 0.5 * sum(also) + 1.4 * shared.length + 0.8 * words.length;
      // A skill has only itself to match: how much of the work uses it decides between two
      const practice =
        kind === 'skill' && main.length ? Math.sqrt(uses.get(main[0]) ?? 1) * 0.5 : 0;
      const recent = points && match.year ? Math.max(0, 1 - (newest - match.year) / 8) : 0;

      const named = [...main, ...also].slice(0, 4);
      const mentioned = [...shared, ...words].slice(0, 3);
      return {
        evidence,
        score: points + practice + recent,
        reason: [
          named.length && `Matches ${list(named)}.`,
          mentioned.length && `Mentions ${list(mentioned)}.`,
        ]
          .filter(Boolean)
          .join(' '),
      };
    })
    .filter(({ reason }) => reason)
    .sort((a, b) => b.score - a.score);
}

/**
 * The best six to send: mostly work, one skill, and a colleague's word to
 * finish. An advert with little in common is made up with the `usual` ones
 */
export function bestSix(suggestions: Suggestion[], usual: Evidence[]): Evidence[] {
  const room: Partial<Record<Evidence['kind'], number>> = { project: 3, role: 2, skill: 1 };
  const picked = suggestions
    .map(({ evidence }) => evidence)
    .filter(({ kind }) => {
      const left = room[kind] ?? 0;
      room[kind] = left - 1;
      return left > 0;
    });
  const word = usual.find(({ kind }) => kind === 'recommendation');
  const rest = usual.filter((evidence) => evidence !== word && !picked.includes(evidence));
  const six = [...picked, ...rest].slice(0, word ? 5 : 6);
  return word ? [...six, word] : six;
}
