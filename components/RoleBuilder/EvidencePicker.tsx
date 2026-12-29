import { useId, useRef, useState } from 'react';
import { Icon } from '@iconify/react';

import { roleLimits } from 'utils/roleToken';

import type { Evidence, EvidenceKind } from 'utils/evidence';

const groups: { title: string; kinds: EvidenceKind[] }[] = [
  { title: 'Projects', kinds: ['project'] },
  { title: 'Roles', kinds: ['role'] },
  { title: 'Skills', kinds: ['skill'] },
  { title: 'More', kinds: ['recommendation', 'cv'] },
];

/** The evidence that goes in the link, in order: moved, taken out and added to with plain buttons */
export function EvidencePicker({
  catalogue,
  chosen,
  reasons,
  error,
  onChange,
}: {
  catalogue: Evidence[];
  chosen: Evidence[];
  /** Why the advert suggested it, by id */
  reasons: Map<string, string>;
  error?: string;
  /** The new list, and what to tell a screen reader happened to it */
  onChange: (ids: string[], what: string) => void;
}) {
  const [toAdd, setToAdd] = useState('');
  const errorId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const ids = chosen.map(({ id }) => id);
  const full = chosen.length >= roleLimits.evidence.max;

  const move = (from: number, by: number) => {
    const to = from + by;
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next, `${chosen[from].name} is now ${to + 1} of ${ids.length}.`);
  };
  const remove = (index: number) => {
    onChange(
      ids.filter((_, i) => i !== index),
      `${chosen[index].name} is out of the list.`
    );
    // Its button has gone with it: on to the next one's, or the last's
    requestAnimationFrame(() => {
      const left = listRef.current?.querySelectorAll<HTMLElement>('.role-builder__remove');
      (left?.[Math.min(index, left.length - 1)] ?? selectRef.current)?.focus();
    });
  };
  const add = () => {
    const evidence = catalogue.find(({ id }) => id === toAdd);
    if (!evidence || full) return;
    onChange([...ids, toAdd], `${evidence.name} added at ${ids.length + 1}.`);
    setToAdd('');
  };

  return (
    <div className="role-builder__picker">
      <h3 className="role-builder__subhead">In this order</h3>
      <ol ref={listRef} className="role-builder__rows">
        {chosen.map(({ id, name, label }, i) => (
          <li key={id} className="role-builder__row">
            <span className="role-builder__number" aria-hidden="true">
              {i + 1}
            </span>
            <p>
              <span className="role-builder__name">{name}</span>
              <span className="role-builder__reason">{reasons.get(id) ?? label}</span>
            </p>
            <span className="role-builder__moves">
              <button
                type="button"
                className="role-builder__icon-button"
                aria-label={`Move ${name} up`}
                aria-disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <Icon icon="ph:arrow-up-bold" width={16} height={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="role-builder__icon-button"
                aria-label={`Move ${name} down`}
                aria-disabled={i === chosen.length - 1}
                onClick={() => move(i, 1)}
              >
                <Icon icon="ph:arrow-down-bold" width={16} height={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="role-builder__icon-button role-builder__remove"
                aria-label={`Remove ${name}`}
                onClick={() => remove(i)}
              >
                <Icon icon="ph:x-bold" width={16} height={16} aria-hidden="true" />
              </button>
            </span>
          </li>
        ))}
      </ol>
      <p id={errorId} className="role-builder__error" role="alert">
        {error}
      </p>
      <div className="role-builder__add">
        <select
          ref={selectRef}
          className="role-builder__input"
          aria-label="Something else to show"
          aria-invalid={!!error}
          aria-describedby={errorId}
          value={toAdd}
          onChange={(e) => setToAdd(e.target.value)}
        >
          <option value="">Something else to show…</option>
          {groups.map(({ title, kinds }) => (
            <optgroup key={title} label={title}>
              {catalogue
                .filter(({ id, kind }) => kinds.includes(kind) && !ids.includes(id))
                .map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <button
          type="button"
          className="btn btn--ghost"
          aria-disabled={!toAdd || full}
          onClick={add}
        >
          Add
        </button>
      </div>
      {full && (
        <p className="role-builder__hint">
          {roleLimits.evidence.max} is the most: take one out to add another.
        </p>
      )}
    </div>
  );
}
