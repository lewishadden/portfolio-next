'use client';

import { useSyncExternalStore } from 'react';

import './ArLaunch.scss';

const usdz = '/static/models/ar/astronaut.usdz';
const glb = '/static/models/ar/astronaut.glb';

type Viewer = 'none' | 'quicklook' | 'scene-viewer';

/** What this device can place a model in the room with */
function viewer(): Viewer {
  // Safari on iPhone and iPad says so itself
  if (document.createElement('a').relList.supports('ar')) return 'quicklook';
  // Android hands models to Google's Scene Viewer, which any recent phone has
  if (/android/i.test(navigator.userAgent) && window.matchMedia('(pointer: coarse)').matches)
    return 'scene-viewer';
  return 'none';
}

const never = () => () => {};

/** Android's link into Scene Viewer; where that's missing it opens the plain web viewer instead */
function sceneViewerLink(page: string) {
  const file = encodeURIComponent(new URL(glb, page).href);
  const fallback = encodeURIComponent(page);
  return (
    `intent://arvr.google.com/scene-viewer/1.0?file=${file}&mode=ar_preferred&resizable=false` +
    `&title=${encodeURIComponent('Lewis Hadden’s astronaut')}` +
    `#Intent;scheme=https;package=com.google.android.googlequicksearchbox;` +
    `action=android.intent.action.VIEW;S.browser_fallback_url=${fallback};end;`
  );
}

/** Opens Quick Look at once: Safari only does that for an AR link holding nothing but an image */
function openQuickLook() {
  const link = document.createElement('a');
  link.rel = 'ar';
  link.href = usdz;
  link.append(document.createElement('img'));
  link.click();
}

/**
 * Phones: stands the astronaut in the visitor's own room, life-size and
 * waving, in the phone's own AR viewer (nothing to install, no camera access
 * for the site). Not shown on devices that can't.
 */
export function ArLaunch() {
  const kind = useSyncExternalStore<Viewer>(never, viewer, () => 'none');
  if (kind === 'none') return null;
  return (
    <section className="ar" aria-labelledby="ar-heading">
      <h2 id="ar-heading" className="ar__title">
        Meet the astronaut
      </h2>
      <p className="ar__text">Stand them in your own room, life-size and waving.</p>
      <button
        type="button"
        className="btn btn--primary"
        onClick={() => {
          if (kind === 'quicklook') openQuickLook();
          else window.location.href = sceneViewerLink(window.location.href);
        }}
      >
        <span>View in your room</span>
      </button>
    </section>
  );
}

export default ArLaunch;
