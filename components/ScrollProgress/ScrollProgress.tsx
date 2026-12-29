'use client';

import { Glyph } from '@/icons/Glyph';

import { useScrollProgress } from '@/hooks/useScrollProgress';
import { useScrollToTop } from '@/hooks/useScrollToTop';

import './ScrollProgress.scss';

const ringRadius = 21.5;
const ringLength = 2 * Math.PI * ringRadius;

/**
 * How far down the page you are: a hairline along the top edge, and on wide
 * screens a ring round the way back up, in the margin beside the copy. On
 * narrower ones the way back up is in the footer.
 */
export const ScrollProgress = () => {
  const { progress, showBackToTop } = useScrollProgress();
  const scrollToTop = useScrollToTop();

  return (
    <>
      <div className="scroll-progress" aria-hidden="true">
        <div className="scroll-progress__bar" style={{ transform: `scaleX(${progress / 100})` }} />
      </div>

      <button
        type="button"
        className={`back-to-top${showBackToTop ? ' back-to-top--visible' : ''}`}
        onClick={scrollToTop}
        aria-label={`Back to top (${Math.round(progress)}% scrolled)`}
        tabIndex={showBackToTop ? 0 : -1}
      >
        <svg className="back-to-top__ring" viewBox="0 0 44 44" aria-hidden="true">
          <circle
            cx="22"
            cy="22"
            r={ringRadius}
            strokeDasharray={ringLength}
            strokeDashoffset={ringLength * (1 - progress / 100)}
          />
        </svg>
        <Glyph name="up" />
        <span className="back-to-top__label" aria-hidden="true">
          Back to top
        </span>
      </button>
    </>
  );
};

export default ScrollProgress;
