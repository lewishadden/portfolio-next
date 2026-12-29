import Link from 'next/link';

import { StationFallback, illustrations } from 'components/World/StationFallback';
import { TourLink } from './TourLink';

import { Home as HomeProps } from '@/types';

import './Home.scss';

/** Who, what and one thing to do next; the scene does the rest */
export const Home = ({
  home,
  openToWork,
  openToWorkText,
}: {
  home: HomeProps;
  openToWork: boolean;
  openToWorkText: string;
}) => {
  const { name, titles, tagline, cta } = home;
  const [firstName, ...restName] = name.split(' ');

  return (
    <section id="home" className="hero" aria-labelledby="home-heading">
      {/* On narrow screens the astronaut floats in this space above the copy */}
      <div className="hero__stage" aria-hidden="true" />
      <StationFallback src={illustrations.astronaut} />

      <div className="hero__content">
        <p className="hero__role">{titles[0]}</p>
        <h1 id="home-heading" className="hero__name">
          <span className="hero__line">{firstName}</span>{' '}
          <span className="hero__line">{restName.join(' ')}</span>
        </h1>
        <p className="hero__tag">{tagline}</p>
        <div className="hero__ctas">
          <Link
            href={cta.primary.url}
            className="btn btn--primary"
            aria-label={cta.primary.ariaLabel}
          >
            <span>{cta.primary.text}</span>
          </Link>
          <Link
            href={cta.secondary.url}
            className="hero__link"
            aria-label={cta.secondary.ariaLabel}
          >
            {cta.secondary.text}
          </Link>
          <TourLink className="hero__link" />
        </div>
        {openToWork && (
          <p className="hero__open">
            <span className="hero__open-dot" aria-hidden="true" />
            {openToWorkText}
          </p>
        )}
      </div>
    </section>
  );
};

export default Home;
