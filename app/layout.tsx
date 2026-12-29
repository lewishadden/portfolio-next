import './globals.scss';
import './theme-variables.scss';
import './page.scss';

import localFont from 'next/font/local';

import { ClientProviders } from '@/components/ClientProviders/ClientProviders';
import { PageTransition } from '@/components/PageTransition/PageTransition';
import { GoogleAnalyticsDeferred } from '@/components/GoogleAnalyticsDeferred/GoogleAnalyticsDeferred';
import { ThemeScript } from '@/components/ThemeScript/ThemeScript';
import { Header } from '@/components/Header/Header';
import { Footer } from '@/components/Footer/Footer';
import { World } from '@/components/World/World';
import { CommandPalette } from '@/components/CommandPalette/CommandPalette';
import { StatsOverlay } from '@/components/StatsOverlay/StatsOverlay';
import { RoamButton } from '@/components/RoamButton/RoamButton';
import { SiteOnly } from '@/components/SiteOnly/SiteOnly';
import { BootScreen } from '@/components/BootScreen/BootScreen';
import { ScrollProgress } from '@/components/ScrollProgress/ScrollProgress';
import { JsonLd } from '@/components/Seo/JsonLd';

import type { Metadata, Viewport } from 'next';

import content from '../content/content.json';
import {
  siteUrl,
  siteTitle,
  personName,
  personSchema,
  websiteSchema,
  siteDescription as description,
} from 'utils/seo';
import { fillCounts } from 'utils/contentCounts';
import { themeColors } from 'utils/themeColors';
import { Project } from '@/types';

import type { PaletteData } from '@/components/CommandPalette/CommandPalette';
import type { WorldContent } from '@/components/World/types';

// Self-hosted (app/_fonts, see its README) rather than next/font/google: builds
// then never depend on Google Fonts, whose responses can break Turbopack's font
// loader (vercel/next.js#99114). Each file is one variable font. Their stand-ins
// while they load are in theme-variables.scss: the ones next/font works out are
// up to 17% too wide, so lines broke differently and the page jumped on arrival.
const unbounded = localFont({
  src: './_fonts/Unbounded-Variable.woff2',
  weight: '400 800',
  variable: '--font-unbounded',
  display: 'swap',
  adjustFontFallback: false,
});

const geist = localFont({
  src: './_fonts/Geist-Variable.woff2',
  weight: '400 800',
  variable: '--font-geist',
  display: 'swap',
  adjustFontFallback: false,
});

const geistMono = localFont({
  src: './_fonts/GeistMono-Variable.woff2',
  weight: '400 600',
  variable: '--font-geist-mono',
  display: 'swap',
  adjustFontFallback: false,
});

// Serialisable slice of content.json the 3D world needs (project screens, skill badges)
const worldContent: WorldContent = {
  projects: content.projects.items.map((p) => ({
    title: p.title,
    slug: p.slug,
    icon: p.thumbnail,
    // Full-page captures first: they make the best "live" screens
    images: [...p.images]
      // Typed as the declared image shape: the type inferred from the JSON doesn't always
      // carry the optional `fullPage`
      .map((image: Project['images'][number]) => ({
        url: image.url,
        tall: image.fullPage === true,
        width: image.size.width,
      }))
      .sort((a, b) => Number(b.tall) - Number(a.tall))
      .slice(0, 4),
  })),
  film: content.home.film.map((act) => act.slug),
  skills: content.skills.icons.map((s) => ({ name: s.name, icon: s.class, category: s.category })),
  categories: content.skills.categories.map((c) => c.categoryKey),
  roles: content.experience.items.map(({ title, company, years }) => ({ title, company, years })),
  tour: fillCounts(content.tour.stops),
  cv: { url: content.about.cta.primary.url, name: content.about.cv.download },
};

// What the ⌘K palette can jump to and do
const email = content.contact.contactInfo.items.find((item) => item.name === 'Email')?.value ?? '';
const paletteData: PaletteData = {
  pages: content.global.navItems,
  projects: content.projects.items.map(({ title, slug }) => ({ title, slug })),
  email,
  cv: { url: content.about.cta.primary.url, name: content.about.cv.download },
  links: content.footer.social.map(({ name, url }) => ({ name, url })),
  whoami: `${personName}: senior full stack engineer, ${content.global.location}. Nine years shipping React, Next.js and cloud platforms. Open to senior and lead roles, freelance or permanent.`,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  minimumScale: 1,
  // By the OS setting. ThemeScript puts the visitor's own theme ahead of these
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: themeColors.light },
    { media: '(prefers-color-scheme: dark)', color: themeColors.dark },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `${siteTitle} | ${personName}`,
    template: `%s | ${personName}`,
  },
  description,
  authors: [
    {
      name: personName,
      url: siteUrl,
    },
  ],
  creator: personName,
  publisher: personName,
  applicationName: personName,
  category: 'Technology',
  classification: 'Portfolio',
  alternates: {
    canonical: '/',
  },
  // og:image / twitter:image come from the app/opengraph-image.tsx file convention
  openGraph: {
    type: 'website',
    url: siteUrl,
    siteName: personName,
    title: `${siteTitle} | ${personName}`,
    description,
    locale: 'en_GB',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${siteTitle} | ${personName}`,
    description,
    creator: '@lewishadden',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en-GB"
      data-theme="dark"
      suppressHydrationWarning
      className={`${unbounded.variable} ${geist.variable} ${geistMono.variable}`}
    >
      <head>
        <ThemeScript />
      </head>
      <body suppressHydrationWarning>
        <ClientProviders>
          <SiteOnly>
            <BootScreen />
            <a href="#main-content" className="skip-link">
              Skip to content
            </a>
            <World content={worldContent} />
            <ScrollProgress />
            <Header header={content.header} navItems={content.global.navItems} />
          </SiteOnly>
          <main id="main-content">
            <PageTransition>{children}</PageTransition>
          </main>
          <SiteOnly>
            <Footer
              footer={content.footer}
              navItems={content.global.navItems}
              email={email}
              builtYear={new Date().getFullYear()}
            />
            <CommandPalette data={paletteData} />
            <StatsOverlay />
            <RoamButton />
          </SiteOnly>
        </ClientProviders>
        <JsonLd graph={[personSchema, websiteSchema]} />
        <SiteOnly>
          <GoogleAnalyticsDeferred gaId={process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID || ''} />
        </SiteOnly>
      </body>
    </html>
  );
}
