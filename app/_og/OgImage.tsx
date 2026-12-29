import { readFile } from 'fs/promises';
import path from 'path';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';

import { brandMarkSvg } from '@/components/BrandMark/markGeometry';
import { personName, siteUrl } from '@/utils/seo';

import type { ReactElement } from 'react';
import type { Project } from '@/types';

/**
 * The share cards, drawn at build time (`_og` is a private folder, so nothing here is routed).
 * A page's card is its station's sky (app/_og/skies, made by scripts/generate-og-skies.mjs) with
 * the page's name on the dark side. A project's card is a real screenshot in a browser frame, or
 * its name set large when it has none worth showing.
 *
 * Cards are mostly seen about 600px wide, half the size they are drawn at: nothing is set
 * under 26px.
 *
 * Fonts are the site's own (Unbounded, Geist, Geist Mono, SIL OFL) as Latin WOFF subsets:
 * satori reads TTF, OTF and WOFF but not WOFF2, and JPEG and PNG but not WebP.
 */

export const ogSize = { width: 1200, height: 630 };
/** A photograph as a PNG weighs over 1MB, more than some apps will fetch for a preview */
export const ogContentType = 'image/jpeg';

export type OgStation = 'home' | 'about' | 'experience' | 'projects' | 'skills' | 'contact';

/** Each station's accent (the colour script in the photoreal universe spec) */
const accents: Record<OgStation, string> = {
  home: '#f5b971',
  about: '#f0c674',
  experience: '#7fd8b4',
  projects: '#a9cdf2',
  skills: '#f49aac',
  contact: '#8ecbf5',
};

const ink = '#f4f5fb';
const quiet = 'rgba(232, 235, 248, 0.86)';
const night = '5, 6, 13';
const margin = 72;
const host = new URL(siteUrl).host;

const display = { fontFamily: 'Unbounded', fontWeight: 700 } as const;
const mono = { fontFamily: 'Geist Mono', fontWeight: 500 } as const;

const ogDir = path.join(process.cwd(), 'app/_og');
const jpegUri = (data: Buffer) => `data:image/jpeg;base64,${data.toString('base64')}`;

let fonts: Promise<NonNullable<ConstructorParameters<typeof ImageResponse>[1]>['fonts']> | null =
  null;

function loadFonts() {
  const font = (file: string) => readFile(path.join(ogDir, 'fonts', file));
  fonts ??= Promise.all([
    font('Unbounded-Bold.woff'),
    font('Geist-Regular.woff'),
    font('GeistMono-Medium.woff'),
  ]).then(([unbounded, geist, geistMono]) => [
    { name: 'Unbounded', data: unbounded, weight: 700 as const, style: 'normal' as const },
    { name: 'Geist', data: geist, weight: 400 as const, style: 'normal' as const },
    { name: 'Geist Mono', data: geistMono, weight: 500 as const, style: 'normal' as const },
  ]);
  return fonts;
}

/** The LH orbital monogram, as the header draws it (satori reads SVG images) */
const markUri = `data:image/svg+xml;base64,${Buffer.from(
  brandMarkSvg({ size: 192, pad: 0.02 })
).toString('base64')}`;

/** Draws a card and re-encodes it: ImageResponse only writes PNG */
async function toCard(card: ReactElement) {
  const png = await new ImageResponse(card, {
    ...ogSize,
    fonts: await loadFonts(),
  }).arrayBuffer();
  const jpeg = await sharp(Buffer.from(png))
    .jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toBuffer();
  return new Response(new Uint8Array(jpeg), { headers: { 'Content-Type': ogContentType } });
}

/** The station's sky, full bleed, darkened by `shade` so the type reads */
async function Sky({ station, shade }: { station: OgStation; shade: string }) {
  const src = jpegUri(await readFile(path.join(ogDir, 'skies', `${station}.jpg`)));
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- satori markup, not a page */}
      <img src={src} {...ogSize} />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', backgroundImage: shade }} />
    </div>
  );
}

const Mark = ({ size }: { size: number }) => (
  // The mark's viewBox is square, with room above and below the letters
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- satori markup, not a page
  <img src={markUri} width={size} height={size} style={{ margin: `${-size * 0.18}px 0` }} />
);

/** One run of text: satori places words one by one, and the gaps between them come out uneven */
const oneRun = (text: string) => text.replaceAll(' ', '\u00a0');

/** Whose card it is. Apps print the address under a card, so his name says more here */
const Signature = ({ text = personName }: { text?: string }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 20, fontSize: 30, color: ink }}>
    <Mark size={80} />
    <div style={{ display: 'flex' }}>{oneRun(text)}</div>
  </div>
);

// Plain calls, not a component: satori wants one element back from those
const asLines = (lines: string[]) =>
  lines.map((line) => (
    <div key={line} style={{ display: 'flex' }}>
      {oneRun(line)}
    </div>
  ));

const frame = {
  position: 'relative',
  width: '100%',
  height: '100%',
  display: 'flex',
  backgroundColor: `rgb(${night})`,
  color: ink,
  fontFamily: 'Geist',
} as const;

export interface PageCard {
  station: OgStation;
  /** What this page is, above the title */
  label: string;
  /** Both broken into lines by hand */
  title: string[];
  text: string[];
}

/** The card of one of the site's pages */
export async function renderPageCard({ station, label, title, text }: PageCard) {
  // Unbounded is wide: 16 characters at 80px is about 850px
  const size = Math.max(...title.map((line) => line.length)) > 13 ? 78 : 92;
  return toCard(
    <div style={frame}>
      {await Sky({
        station,
        shade: `linear-gradient(90deg, rgba(${night}, 0.86) 0%, rgba(${night}, 0.66) 40%, rgba(${night}, 0) 78%)`,
      })}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: 860,
          padding: `64px 0 60px ${margin}px`,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 28, color: accents[station], ...mono }}>
            {label}
          </div>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              marginTop: 26,
              fontSize: size,
              lineHeight: 1.1,
              letterSpacing: -4,
              ...display,
            }}
          >
            {asLines(title)}
          </div>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              marginTop: 30,
              fontSize: 36,
              lineHeight: 1.35,
              color: quiet,
            }}
          >
            {asLines(text)}
          </div>
        </div>
        <Signature text={title[0] === personName ? host : personName} />
      </div>
    </div>
  );
}

type ProjectImage = Project['images'][number];

/** The browser window the screenshot sits in, bleeding off the bottom of the card */
const shotFrame = { width: ogSize.width - margin * 2, bar: 46, top: 188 };

export interface Shot {
  image: ProjectImage;
  /** The end of the screenshot to keep: it is taller than the window */
  from?: 'top' | 'bottom';
}

/** One end of a screenshot, at the size it is drawn */
async function screenshot({ image: { url }, from = 'top' }: Shot) {
  const file = path.join(process.cwd(), 'public', url);
  const height = ogSize.height - shotFrame.top - shotFrame.bar;
  const { width } = shotFrame;
  return jpegUri(
    await sharp(file)
      .resize({ width, height, fit: 'cover', position: from })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
      .toBuffer()
  );
}

/** The first three technologies with names short enough for a card */
const cardTech = ({ technologies }: Project) =>
  technologies.filter(({ name }) => name.length <= 20).slice(0, 3);

/** Year and technologies: "2026 · Next.js · React · TypeScript" */
const Facts = ({ project }: { project: Project }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 28, ...mono }}>
    <div style={{ display: 'flex', color: accents.projects }}>{project.startDate}</div>
    {cardTech(project).map(({ name }) => (
      <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <div
          style={{ display: 'flex', width: 5, height: 5, borderRadius: 5, backgroundColor: quiet }}
        />
        {oneRun(name)}
      </div>
    ))}
  </div>
);

/** A project's card: `shot` in a browser window, or type alone without one */
export async function renderProjectCard(project: Project, shot?: Shot) {
  const title = project.title.trim();
  if (!shot) {
    return toCard(
      <div style={frame}>
        {await Sky({
          station: 'projects',
          shade: `linear-gradient(90deg, rgba(${night}, 0.8) 0%, rgba(${night}, 0.45) 60%, rgba(${night}, 0.1) 100%)`,
        })}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '100%',
            padding: `64px ${margin}px 60px`,
          }}
        >
          <Facts project={project} />
          <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 1000 }}>
            <div
              style={{
                display: 'flex',
                fontSize: 84,
                lineHeight: 1.06,
                letterSpacing: -4,
                ...display,
              }}
            >
              {title}
            </div>
            {/* What it is: the half of the search title after the name */}
            <div style={{ display: 'flex', marginTop: 24, fontSize: 40, color: quiet }}>
              {oneRun(project.seoTitle.split(': ')[1])}
            </div>
          </div>
          <Signature />
        </div>
      </div>
    );
  }

  const src = await screenshot(shot);
  const address = project.url && new URL(project.url).host.replace(/^www\./, '');
  return toCard(
    <div style={frame}>
      {await Sky({
        station: 'projects',
        shade: `linear-gradient(180deg, rgba(${night}, 0.72) 0%, rgba(${night}, 0.45) 100%)`,
      })}
      <div
        style={{
          position: 'absolute',
          left: margin,
          right: margin,
          top: 34,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              display: 'flex',
              fontSize: title.length > 20 ? 50 : 62,
              lineHeight: 1.2,
              letterSpacing: -2,
              ...display,
            }}
          >
            {title}
          </div>
          <Facts project={project} />
        </div>
        <Mark size={92} />
      </div>
      <div
        style={{
          position: 'absolute',
          left: margin,
          top: shotFrame.top,
          width: shotFrame.width,
          height: ogSize.height - shotFrame.top + 40,
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 18,
          overflow: 'hidden',
          backgroundColor: '#23262f',
          borderTop: '1px solid rgba(255, 255, 255, 0.22)',
          boxShadow: '0 -4px 60px rgba(0, 0, 0, 0.55)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            height: shotFrame.bar,
            padding: '0 20px',
          }}
        >
          {[0, 1, 2].map((dot) => (
            <div
              key={dot}
              style={{
                display: 'flex',
                width: 13,
                height: 13,
                borderRadius: 13,
                backgroundColor: '#50556a',
              }}
            />
          ))}
          {address && (
            <div style={{ display: 'flex', marginLeft: 14, fontSize: 26, color: '#ccd0df' }}>
              {address}
            </div>
          )}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- satori markup, not a page */}
        <img src={src} width={shotFrame.width} />
      </div>
    </div>
  );
}
