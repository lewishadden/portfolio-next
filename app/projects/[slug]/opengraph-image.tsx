import { ogContentType, ogSize, renderProjectCard } from '@/app/_og/OgImage';
import { getPageContent } from '@/utils/serverUtils';

import type { Project, ResumeData } from '@/types';

export const size = ogSize;
export const contentType = ogContentType;

// Prerendered with the pages: the renderer reads its assets from disk at build time
export const dynamicParams = false;

/** Where the top of a project's first screenshot isn't its best card */
const picks: Record<string, { index: number; from?: 'bottom' } | null> = {
  // The cookie banner, along the bottom of the page
  'cookie-control': { index: 1, from: 'bottom' },
  // Only a sign-in button on an empty page: the name says more
  'sanctions-checker': null,
};

/** A logo says nothing about the work, and is far wider than any screenshot */
const isLogo = ({ size: { width, height } }: Project['images'][number]) => width / height > 2.2;

const getProjects = async () => ((await getPageContent()) as ResumeData).projects.items;

export async function generateStaticParams() {
  return (await getProjects()).map(({ slug }) => ({ slug }));
}

export default async function OpenGraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const projects = await getProjects();
  const project = projects.find((p) => p.slug === slug) ?? projects[0];
  const pick = slug in picks ? picks[slug] : { index: 0 };
  const image = pick && project.images[pick.index];
  return renderProjectCard(
    project,
    image && !isLogo(image) ? { image, from: pick.from } : undefined
  );
}
