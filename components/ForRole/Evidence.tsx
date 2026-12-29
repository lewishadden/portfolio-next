import Link from 'next/link';

import type { Evidence } from 'utils/evidence';

function EvidenceLink({ link }: { link: Evidence['link'] }) {
  const { href, text, more, file } = link;
  if (file) {
    return (
      <a href={href} className="for-role__link" target="_blank" rel="noopener">
        {text}
        <span className="sr-only"> (PDF, opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link href={href} className="for-role__link">
      {text}
      {more && <span className="sr-only">{more}</span>}
    </Link>
  );
}

/** One piece of evidence: what it is, the fact that matters and the page that proves it */
export function EvidenceEntry({
  evidence,
  number,
  preview = false,
}: {
  evidence: Evidence;
  number: number;
  /** In the builder: nothing in it leads anywhere */
  preview?: boolean;
}) {
  const { label, title, fact, quoted, detail, link } = evidence;
  const Title = preview ? 'p' : 'h3';
  return (
    <li className="for-role__entry">
      <span className="for-role__number" aria-hidden="true">
        {number}
      </span>
      <div className="for-role__about">
        <p className="for-role__label">{label}</p>
        <Title className="for-role__name">{title}</Title>
        {quoted ? (
          <blockquote className="for-role__fact">“{fact}”</blockquote>
        ) : (
          <p className="for-role__fact">{fact}</p>
        )}
        {detail && <p className="for-role__detail">{detail}</p>}
        {preview ? (
          <span className="for-role__link">{link.text}</span>
        ) : (
          <EvidenceLink link={link} />
        )}
      </div>
    </li>
  );
}
