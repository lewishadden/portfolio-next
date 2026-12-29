import './SplitText.scss';

/**
 * Letter-by-letter rise, driven purely by CSS. Only on returning to the page
 * from another: on the first page of a visit the letters are simply there
 * (page.scss, html[data-navigated]). Screen readers get the plain string; the
 * animated letters are aria-hidden.
 */
export function SplitText({
  text,
  delay = 0,
  stagger = 45,
  className = '',
}: {
  text: string;
  /** ms before the first letter */
  delay?: number;
  /** ms between letters */
  stagger?: number;
  className?: string;
}) {
  const letters = Array.from(text);
  return (
    <span className={`split ${className}`}>
      <span className="sr-only">{text}</span>
      <span className="split__letters" aria-hidden="true">
        {letters.map((letter, i) => (
          <span
            key={i}
            className="split__char"
            style={
              {
                '--delay': `${delay + i * stagger}ms`,
              } as React.CSSProperties
            }
          >
            {letter === ' ' ? ' ' : letter}
          </span>
        ))}
      </span>
    </span>
  );
}

export default SplitText;
