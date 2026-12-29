import type { SVGProps } from 'react';

/**
 * The interface's own line icons: one hairline weight on a 20px grid, inline
 * so they are there from the first frame (the Iconify set arrives with the app)
 */
const glyphs = {
  arrow: <path d="M4 10h12m-4.5-4.5L16 10l-4.5 4.5" />,
  back: <path d="M16 10H4m4.5-4.5L4 10l4.5 4.5" />,
  up: <path d="M10 16V4M5.5 8.5 10 4l4.5 4.5" />,
  close: <path d="m5 5 10 10M15 5 5 15" />,
  download: <path d="M10 3.5v9M6 8.75l4 4 4-4M4 16.5h12" />,
  search: (
    <>
      <circle cx="9" cy="9" r="5.25" />
      <path d="m13 13 3.75 3.75" />
    </>
  ),
  world: (
    <path d="M10 2.75 16.25 6.4v7.2L10 17.25 3.75 13.6V6.4L10 2.75Zm0 7.25 6.1-3.5M10 10 3.9 6.5M10 10v7" />
  ),
  sound: (
    <path d="M3.5 8v4h2.75L10 15.25V4.75L6.25 8H3.5Zm9.25-.5a3.5 3.5 0 0 1 0 5m2-7.25a6.75 6.75 0 0 1 0 9.5" />
  ),
  mute: <path d="M3.5 8v4h2.75L10 15.25V4.75L6.25 8H3.5Zm9.75 0 4 4m0-4-4 4" />,
  moon: <path d="M16.25 11.75A6.75 6.75 0 0 1 8.25 3.75a6.75 6.75 0 1 0 8 8Z" />,
  sun: (
    <>
      <circle cx="10" cy="10" r="3.25" />
      <path d="M10 2.5v2m0 11v2m7.5-7.5h-2m-11 0h-2m12.8-5.3-1.4 1.4m-7.8 7.8-1.4 1.4m10.6 0-1.4-1.4M6.1 6.1 4.7 4.7" />
    </>
  ),
  /* Free roam: a craft banking off its orbit */
  roam: (
    <path d="M10.25 9.75 16.5 3.5l-3.25 12-3-5.75Zm0 0-5.75-3 12-3.25M3.25 11.5a7 7 0 0 0 5.25 5.25" />
  ),
} as const;

export type GlyphName = keyof typeof glyphs;

export function Glyph({
  name,
  size = 20,
  ...props
}: { name: GlyphName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {glyphs[name]}
    </svg>
  );
}
