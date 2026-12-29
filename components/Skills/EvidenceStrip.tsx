import type { CSSProperties } from 'react';
import type { SkillEvidence } from 'utils/skillEvidence';

/** Neighbouring roles (or a change of role in the same month) read as one stretch */
function stretches(roles: SkillEvidence['roles']) {
  const sorted = [...roles].sort((a, b) => a.from - b.from);
  const merged: { from: number; to: number }[] = [];
  for (const { from, to } of sorted) {
    const last = merged[merged.length - 1];
    if (last && from <= last.to + 1) last.to = Math.max(last.to, to);
    else merged.push({ from, to });
  }
  return merged;
}

/**
 * When a skill was in use, drawn from the evidence: a line for each stretch
 * of roles that list it, and a mark for each project in the year it began.
 * Decorative: the counts and links beside it say the same in text.
 */
export function EvidenceStrip({ skill, span }: { skill: SkillEvidence; span: [number, number] }) {
  const [first, last] = span;
  const start = first * 12;
  const total = (last + 1 - first) * 12;
  const at = (month: number) => `${(((month - start) / total) * 100).toFixed(2)}%`;
  const width = (months: number) => `${((months / total) * 100).toFixed(2)}%`;
  const years = [...new Set(skill.projects.map((project) => project.year))].sort();

  return (
    <div className="skills__strip" aria-hidden="true">
      <span className="skills__strip-year">{first}</span>
      <div className="skills__strip-track">
        {stretches(skill.roles).map(({ from, to }) => (
          <span
            key={from}
            className="skills__strip-role"
            style={{ left: at(from), width: width(to - from + 1) }}
          />
        ))}
        {years.map((year) => (
          <span
            key={year}
            className="skills__strip-projects"
            style={{ left: at(year * 12 + 6) } as CSSProperties}
          >
            {skill.projects
              .filter((project) => project.year === year)
              .map(({ href }) => (
                <i key={href} />
              ))}
          </span>
        ))}
      </div>
      <span className="skills__strip-year">{last}</span>
    </div>
  );
}
