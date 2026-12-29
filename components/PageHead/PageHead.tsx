import { StationReadout } from 'components/StationReadout/StationReadout';
import { StationFallback } from 'components/World/StationFallback';

import type { ReactNode } from 'react';

/**
 * Shared page header: a caption saying where the camera is, the title and a
 * line under it. `stage` leaves room beside (wide) or above (narrow) the copy
 * for the page's 3D station (or its 2D render when WebGL is off).
 */
export function PageHead({
  id,
  title,
  accent,
  sub,
  stage = true,
  center = false,
  illustration,
  children,
}: {
  /** id for the <h1>, referenced by the section's aria-labelledby */
  id: string;
  title: string;
  /** The rest of the title */
  accent?: string;
  sub?: ReactNode;
  stage?: boolean;
  center?: boolean;
  /** 2D render of the station, shown only when the WebGL world is off */
  illustration?: string;
  children?: ReactNode;
  /** No longer shown: the title says it. Still passed by pages not yet moved over */
  index?: string;
  label?: string;
}) {
  return (
    <>
      {illustration && <StationFallback src={illustration} />}
      <header
        className={`page-head${stage ? ' page-head--stage' : ''}${center ? ' page-head--center' : ''}`}
      >
        {stage && <div className="page-head__stage" aria-hidden="true" />}
        <StationReadout />
        <h1 id={id} className="page-title">
          {[title, accent].filter(Boolean).join(' ')}
        </h1>
        {sub && <p className="page-sub">{sub}</p>}
        {children}
      </header>
    </>
  );
}

export default PageHead;
