import type { Suggestion } from 'utils/advertMatch';

/** Enough to choose from without scrolling through everything */
const most = 8;

/** What the advert suggests, best first, each with why */
export function Suggestions({
  asked,
  suggestions,
  chosen,
  full,
  onAdd,
  onUseBest,
}: {
  /** There is an advert to go by */
  asked: boolean;
  suggestions: Suggestion[];
  chosen: string[];
  /** No room for more in the list */
  full: boolean;
  onAdd: (id: string) => void;
  onUseBest: () => void;
}) {
  if (!asked) return null;
  if (!suggestions.length) {
    return (
      <p className="role-builder__hint" role="status">
        Nothing in it matches the site’s projects, roles or skills.
      </p>
    );
  }
  return (
    <div className="role-builder__suggestions">
      <h3 className="role-builder__subhead">Suggested by the advert</h3>
      <ol className="role-builder__rows">
        {suggestions.slice(0, most).map(({ evidence: { id, name }, reason }) => {
          const added = chosen.includes(id);
          return (
            <li key={id} className="role-builder__row">
              <p>
                <span className="role-builder__name">{name}</span>
                <span className="role-builder__reason">{reason}</span>
              </p>
              <button
                type="button"
                className="role-builder__text-button"
                onClick={() => !added && !full && onAdd(id)}
                aria-disabled={added || full}
                aria-label={added ? `${name} is in the list` : `Add ${name}`}
              >
                {added ? 'Added' : 'Add'}
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" className="btn btn--ghost" onClick={onUseBest}>
        Use the best six
      </button>
    </div>
  );
}
