import { roleSpan } from 'components/Experience/timeline';
import { projectPath } from 'utils/projectPaths';

import type { ResumeData, SkillIcon } from '@/types';

/* ------------------------------------------------------------------
   What a skill has to show for itself: the projects and roles in
   content.json whose technologies name it. Nothing here is a claim of
   its own, so the page can't drift from the projects and roles behind it.
   ------------------------------------------------------------------ */

export interface ProjectEvidence {
  title: string;
  href: string;
  year: number;
}

export interface RoleEvidence {
  company: string;
  title: string;
  href: string;
  /** First and last month, counted from year 0 */
  from: number;
  to: number;
}

export interface SkillEvidence {
  name: string;
  icon: string;
  category: string;
  projects: ProjectEvidence[];
  roles: RoleEvidence[];
  /** Calendar months covered by those roles, overlaps counted once */
  months: number;
}

/** Same technology, however it was typed: case, spacing and punctuation don't count */
const normalise = (name: string) => name.toLowerCase().replace(/[^a-z0-9+#]/g, '');

/**
 * Other names content.json uses for a skill. Only ever the same thing by
 * another name, or a listing that spells it out ("Jest + Enzyme"): a skill
 * is never credited with something merely related to it.
 */
export const skillAliases: Record<string, string[]> = {
  HTML5: ['HTML'],
  SCSS: ['SCSS / CSS3'],
  'Tailwind CSS': ['Tailwind'],
  'Angular 8+': ['Angular'],
  NodeJS: ['Node.js'],
  'Cosmos DB': ['Azure CosmosDB'],
  // Every listing of these is on an Azure project or role
  'Azure Functions': ['Serverless Functions'],
  Jest: ['Jest + Enzyme'],
  Enzyme: ['Jest + Enzyme'],
  Cypress: ['Cypress IO'],
  'GitHub Actions': ['GitHub Workflows'],
  'CI/CD Pipelines': ['DevOps Pipelines'],
  DevOps: ['DevOps Pipelines'],
  ViteJS: ['Vite'],
  // The consent system built for Audi UK
  'Cookie Control': ['Cookies'],
  'Split Tunnel VPN': ['Split Tunnelling (VPN)'],
  Claude: ['Anthropic Claude'],
};

const namesOf = (skill: string) =>
  new Set([skill, ...(skillAliases[skill] ?? [])].map((name) => normalise(name)));

/** Calendar months covered by any of the spans */
function monthsCovered(spans: { from: number; to: number }[]) {
  const months = new Set<number>();
  for (const { from, to } of spans) for (let m = from; m <= to; m++) months.add(m);
  return months.size;
}

export function skillEvidence(
  { projects, experience }: Pick<ResumeData, 'projects' | 'experience'>,
  skill: Pick<SkillIcon, 'name' | 'class' | 'category'>
): SkillEvidence {
  const names = namesOf(skill.name);
  const named = (list: string[]) => list.some((name) => names.has(normalise(name)));

  const roles = experience.items.flatMap((item, i) => {
    const span = roleSpan(item.years);
    if (!span || !named([...item.mainTech, ...item.technologies])) return [];
    const { company, title } = item;
    return [{ company, title, href: `/experience#role-${i}`, from: span.start, to: span.end }];
  });
  return {
    name: skill.name,
    icon: skill.class,
    category: skill.category,
    projects: projects.items
      .filter((project) => named(project.technologies.map((tech) => tech.name)))
      .map(({ title, slug, startDate }) => ({
        title: title.trim(),
        href: projectPath(slug),
        year: Number(startDate),
      })),
    roles,
    months: monthsCovered(roles),
  };
}

/** How much there is to show: projects and roles count the same */
export const weight = ({ projects, roles }: SkillEvidence) => projects.length + roles.length;

/** Every skill with its evidence, most first (content.json's order where level) */
export const allSkillEvidence = (data: Pick<ResumeData, 'projects' | 'experience' | 'skills'>) =>
  data.skills.icons
    .map((skill) => skillEvidence(data, skill))
    .sort((a, b) => weight(b) - weight(a));

/** First and last calendar years with any evidence in them */
export function evidenceSpan(evidence: SkillEvidence[]): [number, number] {
  const years = evidence.flatMap(({ projects, roles }) => [
    ...projects.map((project) => project.year),
    ...roles.flatMap(({ from, to }) => [Math.floor(from / 12), Math.floor(to / 12)]),
  ]);
  return [Math.min(...years), Math.max(...years)];
}
