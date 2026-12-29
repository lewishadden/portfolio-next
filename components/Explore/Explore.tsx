import Link from 'next/link';

import { ExploreItem } from '@/types';

import './Explore.scss';

/** Where to go next: the other pages as a plain list. Pointing at one plots its course in the sky */
export const Explore = ({
  label,
  title,
  items,
}: {
  label: string;
  title: string;
  items: ExploreItem[];
}) => (
  <section className="explore" aria-labelledby="explore-heading" data-world-section="explore">
    <p className="explore__label">{label}</p>
    <h2 id="explore-heading" className="explore__heading">
      {title}
    </h2>
    <ul className="explore__list">
      {items.map((item) => (
        <li key={item.href}>
          <Link href={item.href} className="explore__link">
            <span className="explore__title">{item.title}</span>
            <span className="explore__text">{item.text}</span>
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

export default Explore;
