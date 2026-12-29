import { firstYear, formatRange } from 'components/Experience/timeline';

import { projectPath } from './projectPaths';
import { evidenceCode } from './roleToken';
import { mentions } from './techNames';

import type { TourStop } from 'components/World/worldMode';
import type { Recommendation, ResumeData } from '@/types';

/* ------------------------------------------------------------------
   The evidence a job application's page can show (/for/<company>): the
   projects, roles, skills, recommendation and CV in content.json, each
   with the one fact that matters and the page that proves it. Every word
   comes from content.json, or is counted from it. An id never changes
   meaning: links already sent name evidence by it (evidenceCode).
   ------------------------------------------------------------------ */

export type EvidenceKind = 'project' | 'role' | 'skill' | 'recommendation' | 'cv';

export interface Evidence {
  /** "project:drive-king", "role:adp-2025", "skill:Next.js", "recommendation:<name>", "cv" */
  id: string;
  kind: EvidenceKind;
  /** What it is, in a line: "Client site, 2026" */
  label: string;
  title: string;
  /** Its name on its own, in a list with the rest */
  name: string;
  fact: string;
  /** The fact is somebody else's words */
  quoted?: boolean;
  /** Technologies or a title, set small under the fact */
  detail: string;
  link: {
    href: string;
    text: string;
    /** The rest of the link's name, for whoever hears it out of context */
    more?: string;
    /** A file rather than a page */
    file?: boolean;
  };
  /** Where the tour goes for it */
  stop: Pick<TourStop, 'station' | 'focus'>;
  /** What a job advert is matched against (utils/advertMatch.ts) */
  match: {
    /** The technologies it is about, and those it only touches */
    main: string[];
    also: string[];
    words: string;
    /** Its last year, for putting recent work first */
    year: number;
  };
}

const list = (items: string[]) => new Intl.ListFormat('en-GB').format(items);
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Descriptions lead with the fact that matters */
const firstSentence = (text = '') => text.split(/(?<=[.!?])\s+(?=[A-Z])/)[0];

const lastYear = (text: string) => Math.max(...(text.match(/\d{4}/g) ?? ['0']).map(Number));

export const recommendationId = ({ name }: Recommendation) => `recommendation:${slugOf(name)}`;

function projectEvidence({ projects, home }: ResumeData): Evidence[] {
  return projects.items.map((project, index) => {
    const { slug, startDate, seoDescription, description, technologies } = project;
    const title = project.title.trim();
    const act = home.film.find((film) => film.slug === slug);
    const tech = technologies.map(({ name }) => name);
    return {
      id: `project:${slug}`,
      kind: 'project',
      label: act?.kicker ?? `Project, ${startDate}`,
      title,
      name: title,
      fact: act?.line ?? seoDescription,
      detail: tech.slice(0, 4).join(', '),
      link: { href: projectPath(slug), text: `Read about ${title}` },
      stop: { station: 'projects', focus: { on: 'project', index } },
      match: {
        main: tech,
        also: [],
        words: `${title} ${seoDescription} ${description}`,
        year: Number(startDate),
      },
    };
  });
}

function roleEvidence({ experience: { items } }: ResumeData): Evidence[] {
  return items.map((role, index) => {
    const { id, company, title, years, description = '', mainTech, technologies } = role;
    return {
      id: `role:${id}`,
      kind: 'role',
      label: `${title}, ${formatRange(years)}`,
      title: company,
      name: `${company}: ${title}`,
      fact: firstSentence(description),
      detail: mainTech.slice(0, 4).join(', '),
      link: {
        href: `/experience#role-${index}`,
        text: `See what I did at ${company}`,
        more: ` as ${title}`,
      },
      stop: { station: 'experience', focus: { on: 'role', index, count: items.length } },
      match: {
        main: mainTech,
        also: technologies,
        words: `${title} ${description}`,
        year: lastYear(years),
      },
    };
  });
}

/** Where a skill has been used, going by the technologies each role and project lists */
function usedIn(name: string, { experience, projects }: ResumeData) {
  const companies = experience.items
    .filter(({ mainTech, technologies }) => mentions([...mainTech, ...technologies], name))
    .map(({ company }) => company);
  const work = projects.items
    .filter(({ technologies }) =>
      mentions(
        technologies.map((tech) => tech.name),
        name
      )
    )
    .map(({ title }) => title.trim())
    // Cookie Control is a project and a skill: it says nothing to have used it in itself
    .filter((title) => title !== name);
  return { companies: [...new Set(companies)], work };
}

function skillFact(name: string, category: string, content: ResumeData) {
  const { companies, work } = usedIn(name, content);
  const on =
    work.length > 2 ? `${work.length} of the projects on this site` : work.length && list(work);
  if (companies.length && on) return `Used at ${list(companies)}, and in ${on}.`;
  if (companies.length) return `Used at ${list(companies)}.`;
  if (on) return `Used in ${on}.`;
  return `Part of the toolkit, under ${category}.`;
}

function skillsEvidence(content: ResumeData): Evidence[] {
  const { icons, categories } = content.skills;
  return icons.map(({ name, category }) => {
    const title = categories.find(({ categoryKey }) => categoryKey === category)?.title ?? '';
    return {
      id: `skill:${name}`,
      kind: 'skill',
      label: 'Skill',
      title: name,
      name,
      fact: skillFact(name, title, content),
      detail: title,
      link: {
        href: `/skills#skill-${encodeURIComponent(name)}`,
        text: `See ${name} among the skills`,
      },
      stop: { station: 'skills', focus: { on: 'skill', name, category } },
      match: { main: [name], also: [], words: '', year: 0 },
    };
  });
}

/** A recommendation is quoted word for word: its shortest paragraph, whole */
function recommendationEvidence({ about }: ResumeData): Evidence[] {
  return (about.recommendations ?? []).map((recommendation) => {
    const { name, title, company, date, text } = recommendation;
    return {
      id: recommendationId(recommendation),
      kind: 'recommendation',
      label: 'Recommendation',
      title: name,
      name: `Recommendation: ${name}, ${company}`,
      fact: text.reduce((short, paragraph) =>
        paragraph.length < short.length ? paragraph : short
      ),
      quoted: true,
      detail: `${title}, ${company}`,
      link: { href: '/about#recs-heading', text: 'Read the whole recommendation' },
      stop: { station: 'about', focus: { on: 'recommendations' } },
      match: { main: [], also: [], words: text.join(' '), year: lastYear(date) },
    };
  });
}

function cvEvidence({ about, experience }: ResumeData): Evidence {
  const roles = experience.items.length;
  return {
    id: 'cv',
    kind: 'cv',
    label: 'PDF',
    title: 'My CV',
    name: 'CV',
    fact: `The whole history on paper: ${roles} roles since ${firstYear(experience.items)}.`,
    detail: '',
    link: { href: about.cta.primary.url, text: 'Open my CV', file: true },
    stop: { station: 'contact' },
    match: { main: [], also: [], words: '', year: 0 },
  };
}

/** Everything a link can point at */
export const evidenceCatalogue = (content: ResumeData): Evidence[] => [
  ...projectEvidence(content),
  ...roleEvidence(content),
  ...skillsEvidence(content),
  ...recommendationEvidence(content),
  cvEvidence(content),
];

/** The evidence a link's codes name, in its order; one that no longer exists is left out */
export const evidenceByCode = (catalogue: Evidence[], codes: string[]) =>
  codes.flatMap((code) => catalogue.find(({ id }) => evidenceCode(id) === code) ?? []);

export const evidenceById = (catalogue: Evidence[], ids: string[]) =>
  ids.flatMap((id) => catalogue.find((evidence) => evidence.id === id) ?? []);

/** The tour's stops, one for each piece of evidence */
export const tourOf = (evidence: Evidence[]): TourStop[] =>
  evidence.map(({ label, title, fact, quoted, link, stop }) => ({
    ...stop,
    label,
    title,
    text: quoted ? `“${fact}”` : fact,
    link: { href: link.href, text: link.text, file: link.file },
  }));
