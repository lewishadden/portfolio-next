import { Icon } from '@iconify/react';

import './ProjectArt.scss';

/**
 * A project without screenshots: its icon on a drafted sheet, set out on
 * circles and centre lines. Purely decorative. Fills its (positioned) parent.
 */
export function ProjectArt({
  icon,
  tone = 0,
  showIcon = true,
}: {
  icon?: string;
  /** 0–2: picks the sheet's colour */
  tone?: number;
  showIcon?: boolean;
}) {
  return (
    <span className={`proj-art proj-art--tone-${tone % 3}`} aria-hidden="true">
      <span className="proj-art__floor" />
      <span className="proj-art__orbit proj-art__orbit--outer" />
      <span className="proj-art__orbit proj-art__orbit--inner" />
      {showIcon && (
        <span className="proj-art__core">
          <Icon icon={icon || 'ph:code-bold'} />
        </span>
      )}
    </span>
  );
}

export default ProjectArt;
