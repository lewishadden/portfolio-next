'use client';

import { useMemo, useRef } from 'react';
import Link from 'next/link';

import { PageHead } from 'components/PageHead/PageHead';
import { illustrations } from 'components/World/StationFallback';
import { Reveal } from 'components/Motion/Reveal';
import { focusOnPage } from 'components/World/worldStore';

import { ReplayClimb } from './ReplayClimb';
import { byEmployer, roleDuration, roleEnds, yearsSinceStart } from './timeline';
import { useRoleReading } from './useRoleReading';

import type { Experience as ExperienceProps } from '@/types';
import type { Employer, EmployerRole } from './timeline';

import './Experience.scss';

const slugOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** "Jan 2018 – Jul 2022", with machine-readable ends */
function Dates({ years }: { years: string }) {
  const [from, to] = roleEnds(years);
  return (
    <>
      <time dateTime={from.iso}>{from.text}</time>
      {to && (
        <>
          {' – '}
          <time dateTime={to.iso}>{to.text}</time>
        </>
      )}
    </>
  );
}

function Length({ years }: { years: string }) {
  const length = roleDuration(years);
  if (!length) return null;
  return (
    <span className="xp__length">
      <span aria-hidden="true">{length.short}</span>
      <span className="sr-only">{length.long}</span>
    </span>
  );
}

/** What it was built with: what mattered most, then the rest, as one quiet run of text */
function Stack({ role: { item } }: { role: EmployerRole }) {
  return (
    <div className="xp__stack">
      <ul className="xp__tech xp__tech--main" aria-label="Core stack">
        {item.mainTech.map((tech) => (
          <li key={tech}>{tech}</li>
        ))}
      </ul>
      {item.technologies.length > 0 && (
        <ul className="xp__tech" aria-label="Also used">
          {item.technologies.map((tech) => (
            <li key={tech}>{tech}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Role({ role, heading: Heading }: { role: EmployerRole; heading: 'h3' }) {
  const { item, index, promotedFrom } = role;
  const [from, to] = roleEnds(item.years);
  return (
    <li className="xp__post" data-role={index} data-world-target={`role:${index}`}>
      <p className="xp__when">
        <time className="xp__from" dateTime={from.iso}>
          <span className="xp__month">{from.month}</span>{' '}
          <span className="xp__year">{from.year}</span>
        </time>
        <span className="xp__to">
          {to && (
            <span>
              to <time dateTime={to.iso}>{to.text}</time>
            </span>
          )}
          <Length years={item.years} />
        </span>
      </p>
      <div className="xp__what">
        <Heading className="xp__role" id={`role-${index}`} tabIndex={-1}>
          {item.title}
        </Heading>
        {promotedFrom && (
          <p className="xp__promoted">
            <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false">
              <path
                d="M6 11V1.8M2.2 5.4 6 1.6l3.8 3.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
            Promoted from {promotedFrom}
          </p>
        )}
        {item.description && <p className="xp__desc">{item.description}</p>}
        <Stack role={role} />
      </div>
    </li>
  );
}

/** The way up inside one employer: a flight of steps, first role to last. Each leads to its entry below */
function Ladder({ employer }: { employer: Employer }) {
  const climbed = [...employer.roles].reverse();
  return (
    <ol className="xp__ladder" aria-label={`Promotions at ${employer.company}, first role to last`}>
      {climbed.map(({ item, index }, i) => (
        <li key={index} className="xp__rung" style={{ '--level': i } as React.CSSProperties}>
          <a
            href={`#role-${index}`}
            onClick={(e) => {
              e.preventDefault();
              focusOnPage(`role:${index}`);
              document.getElementById(`role-${index}`)?.focus({ preventScroll: true });
            }}
          >
            <span className="xp__rung-title">{item.title}</span>
            <time className="xp__rung-date" dateTime={roleEnds(item.years)[0].iso}>
              {roleEnds(item.years)[0].text}
            </time>
          </a>
        </li>
      ))}
    </ol>
  );
}

function EmployerEntry({ employer }: { employer: Employer }) {
  const { company, roles, years } = employer;
  const id = `at-${slugOf(company)}`;
  const promotions = roles.filter((role) => role.promotedFrom).length;
  return (
    <li className="xp__employer">
      <section aria-labelledby={id}>
        <Reveal y={24} data-ladder={promotions > 0 ? '' : undefined}>
          <header className="xp__employer-head">
            <h2 className="xp__name" id={id}>
              {company}
            </h2>
            {/* One role: its own dates say it */}
            {roles.length > 1 && (
              <p className="xp__span">
                <span>
                  <Dates years={years} />
                </span>
                <Length years={years} />
                <span>
                  {roles.length} roles
                  {promotions > 0 && `, ${promotions} promotion${promotions === 1 ? '' : 's'}`}
                </span>
              </p>
            )}
          </header>
          {promotions > 0 && <Ladder employer={employer} />}
        </Reveal>
        <ol className="xp__posts">
          {roles.map((role) => (
            <Role key={role.index} role={role} heading="h3" />
          ))}
        </ol>
      </section>
    </li>
  );
}

export const Experience = ({
  experience,
  updated,
}: {
  experience: ExperienceProps;
  /** When the content was last updated (ISO date): "years since" counts up to it */
  updated: string;
}) => {
  const { label, items } = experience;
  const rootRef = useRef<HTMLElement>(null);
  const companies = useMemo(() => items.map((item) => item.company), [items]);
  const employers = useMemo(() => byEmployer(items), [items]);
  useRoleReading(rootRef, companies);

  const total = yearsSinceStart(items, updated);
  const promoted = employers.flatMap(({ company, roles }) =>
    roles.filter((role) => role.promotedFrom).map(() => company)
  );

  return (
    <section id="experience" className="page xp" aria-labelledby="experience-heading" ref={rootRef}>
      <PageHead
        id="experience-heading"
        index="02"
        label={label}
        title="Work"
        accent="experience"
        illustration={illustrations.tower}
        sub="It began as a QA tester at IBM in January 2018. Four and a half years and three promotions later, on to lead and senior roles at Sopra Steria, ERGO Travel Insurance and ADP."
      >
        {total && (
          <dl className="xp__totals">
            <div>
              <dt>years since {total.since}</dt>
              <dd>{total.years}</dd>
            </div>
            <div>
              <dt>roles with {employers.length} employers</dt>
              <dd>{items.length}</dd>
            </div>
            {promoted.length > 0 && (
              <div>
                <dt>promotions at {[...new Set(promoted)].join(' and ')}</dt>
                <dd>{promoted.length}</dd>
              </div>
            )}
          </dl>
        )}
        <ReplayClimb items={items} />
      </PageHead>

      <ol className="xp__list">
        {employers.map((employer) => (
          <EmployerEntry key={employer.company} employer={employer} />
        ))}
      </ol>

      <div className="page-nav">
        <Link href="/projects" className="btn btn--primary">
          <span>See the projects</span>
        </Link>
        <Link href="/contact" className="btn btn--ghost">
          <span>Work together</span>
        </Link>
      </div>
    </section>
  );
};

export default Experience;
