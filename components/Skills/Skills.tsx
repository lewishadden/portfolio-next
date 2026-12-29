import Link from 'next/link';
import { Icon } from '@iconify/react';

import Magnet from 'components/Magnet/Magnet';
import { PageHead } from 'components/PageHead/PageHead';
import { Reveal, RevealGroup, RevealItem } from 'components/Motion/Reveal';
import { illustrations } from 'components/World/StationFallback';
import { weight } from 'utils/skillEvidence';
import { darkInks } from 'utils/skillLogos';

import { CategoryNav } from './CategoryNav';
import { EvidenceStrip } from './EvidenceStrip';

import type { SkillCategory } from '@/types';
import type { RoleEvidence, SkillEvidence } from 'utils/skillEvidence';

import './Skills.scss';

/** With this many projects and roles behind it, a skill gets a full row */
const leadWeight = 5;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Whole years the roles cover, once there is one to speak of */
const yearsOf = ({ months }: SkillEvidence) => Math.floor(months / 12);

/** One entry per company, newest first, linking to the latest role there */
function byCompany(roles: RoleEvidence[]) {
  const companies = new Map<string, { href: string; count: number }>();
  for (const { company, href } of roles) {
    const known = companies.get(company);
    if (known) known.count += 1;
    else companies.set(company, { href, count: 1 });
  }
  return [...companies].map(([company, entry]) => ({ company, ...entry }));
}

/** The brand's own logo, its near-black parts redrawn in the text colour on dark */
const Logo = ({ icon, size }: { icon: string; size: number }) => {
  const variant =
    darkInks[icon] === null
      ? ' skills__logo--bare'
      : icon === 'devicon:nextjs'
        ? ' skills__logo--black'
        : '';
  return (
    <span className={`skills__logo${variant}`} aria-hidden="true">
      <Icon icon={icon} width={size} height={size} />
    </span>
  );
};

/** What used it, as links: projects by name, then companies */
const Evidence = ({ skill, labelled = false }: { skill: SkillEvidence; labelled?: boolean }) => (
  <div className="skills__evidence">
    {skill.projects.length > 0 && (
      <div className="skills__used">
        {labelled && (
          <span className="skills__used-label" aria-hidden="true">
            Built
          </span>
        )}
        <ul className="skills__links" aria-label={`Projects built with ${skill.name}`}>
          {skill.projects.map(({ title, href }) => (
            <li key={href}>
              <Link href={href} className="skills__link">
                {title}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    )}
    {skill.roles.length > 0 && (
      <div className="skills__used">
        {labelled && (
          <span className="skills__used-label" aria-hidden="true">
            Worked
          </span>
        )}
        <ul className="skills__links" aria-label={`Roles that used ${skill.name}`}>
          {byCompany(skill.roles).map(({ company, href, count }) => (
            <li key={company}>
              <Link href={href} className="skills__link skills__link--role">
                {company}
                {count > 1 && <span className="skills__times">, {plural(count, 'role')}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    )}
  </div>
);

const Lead = ({ skill, span }: { skill: SkillEvidence; span: [number, number] }) => {
  const years = yearsOf(skill);
  const facts: [number, string][] = [
    [skill.projects.length, 'project'],
    [skill.roles.length, 'role'],
    [years, 'year'],
  ];
  return (
    <Reveal as="li" className="skills__lead" y={28} data-world-target={`skill:${skill.name}`}>
      <Logo icon={skill.icon} size={40} />
      <h3 className="skills__lead-name">{skill.name}</h3>
      <p className="skills__facts">
        {facts
          .filter(([n]) => n > 0)
          .map(([n, word]) => (
            <span key={word} className="skills__fact">
              <b>{n}</b> {word}
              {n === 1 ? '' : 's'}
            </span>
          ))}
      </p>
      <EvidenceStrip skill={skill} span={span} />
      <Evidence skill={skill} labelled />
    </Reveal>
  );
};

const Entry = ({ skill }: { skill: SkillEvidence }) => {
  const years = yearsOf(skill);
  return (
    <RevealItem as="li" className="skills__entry" y={16} data-world-target={`skill:${skill.name}`}>
      <Logo icon={skill.icon} size={24} />
      <h3 className="skills__entry-name">{skill.name}</h3>
      {years > 0 && <span className="skills__entry-years">{plural(years, 'yr')}</span>}
      <Evidence skill={skill} />
    </RevealItem>
  );
};

const Category = ({
  category,
  skills,
  span,
}: {
  category: SkillCategory;
  skills: SkillEvidence[];
  span: [number, number];
}) => {
  const id = `skills-${category.categoryKey}`;
  const proven = skills.filter((skill) => weight(skill) > 0);
  const leads = proven.filter((skill) => weight(skill) >= leadWeight);
  const tail = proven.filter((skill) => weight(skill) < leadWeight);
  const also = skills.filter((skill) => weight(skill) === 0);
  return (
    <section
      className="skills__category"
      aria-labelledby={id}
      data-world-category={category.categoryKey}
    >
      <Reveal as="div" className="skills__head" y={20}>
        <h2 id={id} className="skills__title" tabIndex={-1}>
          {category.title}
        </h2>
        <p className="skills__count">
          {proven.length} of {skills.length} with work to show
        </p>
      </Reveal>

      {leads.length > 0 && (
        <ul className="skills__leads">
          {leads.map((skill) => (
            <Lead key={skill.name} skill={skill} span={span} />
          ))}
        </ul>
      )}

      {tail.length > 0 && (
        <RevealGroup as="ul" className="skills__tail" stagger={0.04}>
          {tail.map((skill) => (
            <Entry key={skill.name} skill={skill} />
          ))}
        </RevealGroup>
      )}

      {also.length > 0 && (
        <Reveal as="div" className="skills__also" y={16}>
          <h3 className="skills__also-label">Also used</h3>
          <ul className="skills__also-list">
            {also.map((skill) => (
              <li key={skill.name} data-world-target={`skill:${skill.name}`}>
                <Logo icon={skill.icon} size={16} />
                {skill.name}
              </li>
            ))}
          </ul>
        </Reveal>
      )}
    </section>
  );
};

export const Skills = ({
  label,
  categories,
  evidence,
  span,
}: {
  label: string;
  categories: SkillCategory[];
  /** Every skill with what used it, most first */
  evidence: SkillEvidence[];
  /** First and last year there is evidence from */
  span: [number, number];
}) => {
  const groups = categories.map((category) => ({
    category,
    skills: evidence.filter((skill) => skill.category === category.categoryKey),
  }));
  const proven = evidence.filter((skill) => weight(skill) > 0).length;

  return (
    <section id="skills" className="page skills" aria-labelledby="skills-heading">
      <PageHead
        id="skills-heading"
        index="04"
        label={label}
        title="Tech"
        accent="stack"
        illustration={illustrations.giant}
        sub={`${evidence.length} tools, and where they earned their place: ${proven} link to the projects and roles that used them.`}
      >
        <Reveal delay={0.24}>
          <CategoryNav
            items={groups.map(({ category, skills }) => ({
              id: `skills-${category.categoryKey}`,
              title: category.title,
              count: skills.length,
            }))}
          />
        </Reveal>
      </PageHead>

      <div className="skills__body">
        {groups.map(({ category, skills }) => (
          <Category key={category.categoryKey} category={category} skills={skills} span={span} />
        ))}
      </div>

      <Reveal as="div" className="page-nav skills__nav">
        <Magnet>
          <Link href="/contact" className="btn btn--primary">
            <Icon icon="ph:paper-plane-tilt-bold" width={18} height={18} aria-hidden="true" />
            <span>Get in touch</span>
            <Icon icon="ph:arrow-right-bold" width={16} height={16} aria-hidden="true" />
          </Link>
        </Magnet>
        <Magnet>
          <Link href="/projects" className="btn btn--ghost">
            <Icon icon="ph:cube-focus-bold" width={18} height={18} aria-hidden="true" />
            <span>View projects</span>
          </Link>
        </Magnet>
      </Reveal>
    </section>
  );
};

export default Skills;
