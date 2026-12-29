import Image from 'next/image';

/**
 * 2D render of a station's model, displayed only when the WebGL world is off
 * (no WebGL / Save-Data — see World.tsx). Hidden images are never fetched.
 */
export function StationFallback({ src, className = '' }: { src: string; className?: string }) {
  return (
    <Image
      src={src}
      alt=""
      aria-hidden="true"
      width={800}
      height={800}
      sizes="(min-width: 900px) 420px, 60vw"
      className={`station-fallback ${className}`}
    />
  );
}

/** scripts/generate-stills.mjs, optimize-earth.mjs and optimize-giant.mjs draw these from the world's own models */
export const illustrations = {
  gate: '/static/images/illustrations/gate.webp',
  spacewalk: '/static/images/illustrations/spacewalk.webp',
  tower: '/static/images/illustrations/tower.webp',
  earth: '/static/images/illustrations/earth.webp',
  giant: '/static/images/illustrations/giant.webp',
} as const;
