'use client';

import { useDeferredValue, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { EvidenceEntry } from 'components/ForRole/Evidence';
import { Greeting } from 'components/ForRole/Greeting';
import { bestSix, suggestEvidence } from 'utils/advertMatch';
import { evidenceById } from 'utils/evidence';
import { evidenceCode, lengthOf, roleHref, roleLimits, roleProblems, tidy } from 'utils/roleToken';

import { EvidencePicker } from './EvidencePicker';
import { Suggestions } from './Suggestions';

import type { ReactNode } from 'react';
import type { Evidence } from 'utils/evidence';
import type { RoleField } from 'utils/roleToken';
import type { ForRole } from '@/types';

import '../ForRole/ForRole.scss';
import './RoleBuilder.scss';

const never = () => () => {};
/** Where this site is, so a link made on a preview opens there */
const useOrigin = () =>
  useSyncExternalStore(
    never,
    () => window.location.origin,
    () => ''
  );

function Field({
  id,
  label,
  hint,
  error,
  count,
  limit,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  /** Characters so far, for a field with a limit worth showing */
  count?: number;
  limit?: number;
  children: ReactNode;
}) {
  return (
    <div className="role-builder__field">
      <p className="role-builder__label">
        <label htmlFor={id}>{label}</label>
        {limit !== undefined && (
          <span aria-hidden="true">
            {count} / {limit}
          </span>
        )}
      </p>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="role-builder__hint">
          {hint}
        </p>
      )}
      <p id={`${id}-error`} className="role-builder__error" role="alert">
        {error}
      </p>
    </div>
  );
}

/**
 * Makes the link for one job: who it is for, a line to greet them with, and
 * the evidence in order, picked by hand or suggested from the job advert.
 * All of it happens here in the page. The link is the only record of it.
 */
export function RoleBuilder({ catalogue, copy }: { catalogue: Evidence[]; copy: ForRole }) {
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [note, setNote] = useState('');
  const [advert, setAdvert] = useState('');
  const [chosen, setChosen] = useState(copy.evidence);
  /** Fields that have been filled in and left, or were wanted for a link */
  const [touched, setTouched] = useState<RoleField[]>([]);
  const [said, setSaid] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const baseId = useId();
  const origin = useOrigin();

  const link = {
    company: tidy(company),
    role: tidy(role),
    note: tidy(note),
    evidence: chosen.map(evidenceCode),
  };
  const problems = roleProblems(link);
  const href = roleHref(link);
  const url = href && `${origin}${href}`;
  const evidence = evidenceById(catalogue, chosen);

  const read = useDeferredValue(advert);
  const suggestions = useMemo(() => suggestEvidence(catalogue, read), [catalogue, read]);
  const reasons = new Map(suggestions.map((s) => [s.evidence.id, s.reason]));

  const touch = (field: RoleField) =>
    setTouched((fields) => (fields.includes(field) ? fields : [...fields, field]));
  const errorOf = (field: RoleField) => (touched.includes(field) ? problems[field] : undefined);
  const describe = (id: string, field: RoleField, hint = false) => ({
    id: `${baseId}-${id}`,
    'aria-invalid': !!errorOf(field),
    'aria-describedby': `${hint ? `${baseId}-${id}-hint ` : ''}${baseId}-${id}-error`,
    onBlur: () => touch(field),
  });

  /** The link, or null once whatever stops there being one has been shown */
  const wanted = () => {
    if (url) return url;
    setTouched(['company', 'role', 'note', 'evidence']);
    setSaid('There is something to put right first.');
    // Once the errors are in the page
    requestAnimationFrame(() =>
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    );
    return null;
  };
  const copyLink = () => {
    const text = wanted();
    if (!text) return;
    const byHand = () => {
      const field = form.current?.querySelector<HTMLInputElement>('.role-builder__url');
      field?.focus();
      field?.select();
      setSaid('The link is selected: copy it from here.');
    };
    if (!navigator.clipboard) byHand();
    else
      navigator.clipboard
        .writeText(text)
        .then(() => setSaid(`Copied: ${text.length} characters.`), byHand);
  };

  return (
    <section className="role-builder" aria-labelledby="role-builder-heading">
      <header className="role-builder__head">
        <h1 id="role-builder-heading" className="role-builder__title">
          A page for one job
        </h1>
        <p className="role-builder__intro">
          Say who it is for, choose what to show them, and copy the link into the application.
          Nothing is saved or sent: the link holds all of it.
        </p>
        <noscript>
          <p className="role-builder__intro">
            Making a link needs JavaScript. Opening one doesn’t.
          </p>
        </noscript>
      </header>

      <form
        ref={form}
        className="role-builder__form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          copyLink();
        }}
      >
        <fieldset className="role-builder__group">
          <legend className="role-builder__legend">Who it is for</legend>
          <Field id={`${baseId}-company`} label="Company" error={errorOf('company')}>
            <input
              {...describe('company', 'company')}
              className="role-builder__input"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              autoComplete="off"
              required
            />
          </Field>
          <Field id={`${baseId}-role`} label="Job title" error={errorOf('role')}>
            <input
              {...describe('role', 'role')}
              className="role-builder__input"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              autoComplete="off"
              required
            />
          </Field>
          <Field
            id={`${baseId}-note`}
            label="A line to greet them with (optional)"
            hint="Shown as a quotation. Plain words only: no web addresses."
            count={lengthOf(link.note)}
            limit={roleLimits.note}
            error={errorOf('note')}
          >
            <textarea
              {...describe('note', 'note', true)}
              className="role-builder__input role-builder__input--note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </Field>
        </fieldset>

        <fieldset className="role-builder__group">
          <legend className="role-builder__legend">What to show them</legend>
          <Field
            id={`${baseId}-advert`}
            label="Paste the job advert for suggestions (optional)"
            hint="It is compared with the site’s own projects, roles and skills, here in this page. It isn’t sent anywhere or put in the link."
          >
            <textarea
              id={`${baseId}-advert`}
              className="role-builder__input role-builder__input--advert"
              value={advert}
              onChange={(e) => setAdvert(e.target.value)}
              rows={5}
              aria-describedby={`${baseId}-advert-hint`}
              data-lenis-prevent
            />
          </Field>
          <Suggestions
            asked={read.trim().length > 2}
            suggestions={suggestions}
            chosen={chosen}
            full={chosen.length >= roleLimits.evidence.max}
            onAdd={(id) => {
              setChosen((ids) => [...ids, id]);
              setSaid('Added to the end of the list.');
            }}
            onUseBest={() => {
              const best = bestSix(suggestions, evidenceById(catalogue, copy.evidence)).map(
                ({ id }) => id
              );
              setChosen(best);
              setSaid(`The list is now the best ${best.length} for that advert.`);
            }}
          />
          <EvidencePicker
            catalogue={catalogue}
            chosen={evidence}
            reasons={reasons}
            error={problems.evidence}
            onChange={(ids, what) => {
              setChosen(ids);
              setSaid(what);
            }}
          />
        </fieldset>

        <div className="role-builder__link">
          <label htmlFor={`${baseId}-url`} className="role-builder__legend">
            The link
          </label>
          <input
            id={`${baseId}-url`}
            className="role-builder__input role-builder__url"
            value={url ?? ''}
            placeholder="Fill in the company and the job title"
            readOnly
            onFocus={(e) => e.target.select()}
          />
          <p className="role-builder__send">
            <button type="submit" className="btn btn--primary">
              <span>Copy the link</span>
            </button>
            {/* The page made is another visit: it opens as they will see it */}
            {href && (
              <a href={href} target="_blank" rel="noopener" className="for-role__link">
                Open the page
                <span className="sr-only"> (in a new tab)</span>
              </a>
            )}
          </p>
          <p className="role-builder__said" role="status">
            {said}
          </p>
        </div>
      </form>

      <section className="role-builder__preview" aria-labelledby="role-builder-preview">
        <h2 id="role-builder-preview" className="role-builder__legend">
          What they will see
        </h2>
        <div
          className="role-builder__sheet"
          tabIndex={0}
          role="group"
          aria-label="Preview"
          data-lenis-prevent
        >
          <Greeting
            copy={copy}
            link={
              link.company && link.role ? { ...link, note: problems.note ? '' : link.note } : null
            }
            preview
          />
          <ol className="for-role__list">
            {evidence.map((item, i) => (
              <EvidenceEntry key={item.id} evidence={item} number={i + 1} preview />
            ))}
          </ol>
        </div>
      </section>
    </section>
  );
}

export default RoleBuilder;
