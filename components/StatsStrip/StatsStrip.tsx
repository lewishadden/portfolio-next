'use client';

import { RevealGroup, RevealItem } from 'components/Motion/Reveal';

import { useCountUp } from '@/hooks/useCountUp';
import { StatItem } from '@/types';

import './StatsStrip.scss';

const Stat = ({ value, suffix, label }: StatItem) => {
  const [count, ref] = useCountUp<HTMLElement>(value);

  return (
    <RevealItem className="stats__item">
      <dd className="stats__value" ref={ref}>
        {count}
        {suffix}
      </dd>
      <dt className="stats__label">{label}</dt>
    </RevealItem>
  );
};

/** The numbers, along one hairline */
export const StatsStrip = ({ stats }: { stats: StatItem[] }) => (
  <section className="stats" aria-label="Key stats" data-world-section="stats">
    <RevealGroup as="dl" className="stats__list">
      {stats.map((stat) => (
        <Stat key={stat.label} {...stat} />
      ))}
    </RevealGroup>
  </section>
);

export default StatsStrip;
