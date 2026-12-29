import type { ForRole } from '@/types';

/** Who the page is for, in the link's own words, and what it is, in Lewis's */
export function Greeting({
  copy,
  link,
  preview = false,
}: {
  copy: ForRole;
  /** Null for a link that says nothing (or nothing that can be trusted) */
  link: { company: string; role: string; note: string } | null;
  preview?: boolean;
}) {
  const Heading = preview ? 'p' : 'h1';
  const long = !!link && link.company.length + link.role.length > 44;
  return (
    <>
      <Heading
        id={preview ? undefined : 'for-role-heading'}
        className={`for-role__title${long ? ' for-role__title--long' : ''}`}
      >
        {link ? (
          <>
            <span className="for-role__company">For {link.company}:</span>{' '}
            <span className="for-role__role">{link.role}</span>
          </>
        ) : (
          copy.title
        )}
      </Heading>
      {/* Only ever a quotation, and only ever text: it came with the link */}
      {link?.note && (
        <figure className="for-role__note">
          <blockquote>“{link.note}”</blockquote>
          <figcaption>{copy.noteCaption}</figcaption>
        </figure>
      )}
      <p className="for-role__intro">{link ? copy.intro : copy.introGeneral}</p>
    </>
  );
}
