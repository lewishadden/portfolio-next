import { StatItem } from '@/types';

/** The career in four figures, set large on the sky */
export const Numbers = ({ stats }: { stats: StatItem[] }) => (
  <section className="numbers" aria-label="In numbers" data-world-section="numbers">
    <dl className="numbers__list">
      {stats.map((stat) => (
        <div key={stat.label} className="numbers__item">
          <dt className="numbers__label">{stat.label}</dt>
          <dd className="numbers__value">
            {stat.value}
            {stat.suffix}
          </dd>
        </div>
      ))}
    </dl>
  </section>
);

export default Numbers;
