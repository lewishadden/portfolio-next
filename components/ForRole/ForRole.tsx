import Link from 'next/link';

import { StationFallback, illustrations } from 'components/World/StationFallback';
import { evidenceByCode, evidenceById, evidenceCatalogue, tourOf } from 'utils/evidence';
import { fillCounts } from 'utils/contentCounts';
import { decodeRoleToken } from 'utils/roleToken';

import { EvidenceEntry } from './Evidence';
import { Greeting } from './Greeting';
import { TourButton } from './TourButton';

import contentJson from '../../content/content.json';

import type { ResumeData } from '@/types';

import './ForRole.scss';

// Imported, not read from disk: this page is drawn on request, by a server
// that has only what was bundled for it
export const content = fillCounts(contentJson as unknown as ResumeData);
export const catalogue = evidenceCatalogue(content);

/**
 * The page a hiring manager gets with an application (/for/<company>?t=…):
 * the evidence for that role in order, and a tour that flies to each piece.
 * All of it comes from the token; without one it can trust it is a good
 * general page. The server draws it whole, so it reads without JavaScript.
 */
export function ForRole({ token }: { token: unknown }) {
  const { forRole: copy, home, about, global } = content;
  const link = decodeRoleToken(token);
  const named = link ? evidenceByCode(catalogue, link.evidence) : [];
  // Nothing it named is here any more: the general choice is better than none
  const evidence = named.length ? named : evidenceById(catalogue, copy.evidence);
  const cv = about.cta.primary.url;

  return (
    <article className="for-role" aria-labelledby="for-role-heading">
      <header className="for-role__head">
        {/* On narrow screens the station floats in this space above the copy */}
        <div className="for-role__stage" aria-hidden="true" />
        <StationFallback src={illustrations.astronaut} />
        <p className="for-role__who">
          {home.name}, {home.titles[0].toLowerCase()}
        </p>
        <Greeting copy={copy} link={link} />
        <div className="for-role__actions">
          <TourButton stops={tourOf(evidence)} text={copy.tourText} />
          <a href={cv} className="for-role__link" target="_blank" rel="noopener">
            Open my CV
            <span className="sr-only"> (PDF, opens in a new tab)</span>
          </a>
          <Link href="/contact" className="for-role__link">
            Get in touch
          </Link>
        </div>
        {global.openToWork && (
          <p className="for-role__open">
            <span className="for-role__open-dot" aria-hidden="true" />
            {global.openToWorkText}
          </p>
        )}
      </header>

      <section className="for-role__evidence" aria-labelledby="for-role-evidence">
        <h2 id="for-role-evidence" className="for-role__heading">
          {copy.listTitle}
        </h2>
        <ol className="for-role__list">
          {evidence.map((item, i) => (
            <EvidenceEntry key={item.id} evidence={item} number={i + 1} />
          ))}
        </ol>
      </section>

      <section className="for-role__end" aria-labelledby="for-role-end">
        <h2 id="for-role-end" className="for-role__heading">
          {copy.endTitle}
        </h2>
        <p className="for-role__actions">
          <Link href="/contact" className="for-role__link">
            Get in touch
          </Link>
          <a href={cv} className="for-role__link" target="_blank" rel="noopener">
            Open my CV
            <span className="sr-only"> (PDF, opens in a new tab)</span>
          </a>
        </p>
        {link && <p className="for-role__provenance">{copy.provenance}</p>}
      </section>
    </article>
  );
}

export default ForRole;
