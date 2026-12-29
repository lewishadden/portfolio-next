import { Reveal } from 'components/Motion/Reveal';

import type { Recommendation } from '@/types';

import './Recommendations.scss';

const dateLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** Recommendations quoted verbatim from LinkedIn, each set across the full width */
export function Recommendations({ items }: { items: Recommendation[] }) {
  if (!items.length) return null;
  return (
    <section className="recs" aria-labelledby="recs-heading" data-world-section="recommendations">
      <h2 id="recs-heading" className="sr-only">
        In their words
      </h2>
      {items.map((rec) => (
        <Reveal key={rec.name}>
          <figure className="recs__item">
            <blockquote className="recs__quote" cite={rec.source.url}>
              {rec.text.map((paragraph) => (
                <p key={paragraph.slice(0, 24)}>{paragraph}</p>
              ))}
            </blockquote>
            <figcaption className="recs__by">
              <b className="recs__name">{rec.name}</b>
              <span>
                {rec.title}, {rec.company}
              </span>
              <span className="recs__when">
                <time dateTime={rec.date}>{dateLabel(rec.date)}</time>. {rec.relationship}.
              </span>
              <a
                className="text-link recs__source"
                href={rec.source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                View on {rec.source.label}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </figcaption>
          </figure>
        </Reveal>
      ))}
    </section>
  );
}

export default Recommendations;
