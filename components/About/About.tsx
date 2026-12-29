import Image from 'next/image';
import Link from 'next/link';

import { PageHead } from 'components/PageHead/PageHead';
import { Recommendations } from 'components/Recommendations/Recommendations';
import { illustrations } from 'components/World/StationFallback';
import { Reveal } from 'components/Motion/Reveal';
import { Glyph } from '@/icons/Glyph';

import { About as AboutProps } from '@/types';

import './About.scss';

/**
 * An editorial spread rather than a set of panels: the introduction set large
 * on the quiet side of the sky with the portrait beside it, what Lewis is
 * good at as a list, and a colleague's words across the full width.
 */
export const About = ({
  about,
  openToWork,
  name,
  location,
}: {
  about: AboutProps;
  openToWork: boolean;
  name: string;
  location: string;
}) => {
  const { image, title, description, highlights, cta, cv, recommendations } = about;

  return (
    <section id="about" className="page about" aria-labelledby="about-heading">
      <PageHead
        id="about-heading"
        title={title}
        accent="me"
        illustration={illustrations.spacewalk}
        sub={`Senior full stack engineer in ${location}, shipping production software since 2018.`}
      />

      <div className="about__spread">
        <div className="about__story">
          <div className="about__copy" dangerouslySetInnerHTML={{ __html: description }} />
          <div className="about__actions">
            <a
              href={cta.primary.url}
              download={cv.download}
              className="btn btn--primary"
              aria-label={cta.primary.ariaLabel}
            >
              {cta.primary.text}
              <Glyph name="download" size={18} />
            </a>
            <Link
              href={cta.secondary.url}
              className="btn btn--ghost"
              aria-label={cta.secondary.ariaLabel}
            >
              {cta.secondary.text}
            </Link>
          </div>
        </div>

        <figure className="about__portrait">
          <div className="about__frame">
            <Image
              src={image.url}
              className="about__img"
              width={image.size.width}
              height={image.size.height}
              alt={`Portrait of ${name}`}
              sizes="(min-width: 1240px) 640px, (min-width: 900px) 54vw, 130vw"
              priority
            />
          </div>
          <figcaption className="about__caption">
            <span>
              {name}, {location}
            </span>
            {openToWork && <span className="about__open">{about.openToWorkText}</span>}
          </figcaption>
        </figure>
      </div>

      <Reveal as="section" className="about__strengths" aria-labelledby="strengths-heading">
        <h2 id="strengths-heading" className="sr-only">
          Strengths
        </h2>
        <dl className="about__list">
          {highlights.map((highlight) => (
            <div key={highlight.title} className="about__row">
              <dt>{highlight.title}</dt>
              <dd>{highlight.sub}</dd>
            </div>
          ))}
        </dl>
      </Reveal>

      {recommendations && <Recommendations items={recommendations} />}

      <Reveal className="page-nav">
        <Link href="/experience" className="btn btn--ghost">
          View experience
          <Glyph name="arrow" size={18} />
        </Link>
        <Link href="/projects" className="btn btn--ghost">
          See projects
        </Link>
      </Reveal>
    </section>
  );
};

export default About;
