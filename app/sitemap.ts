import { MetadataRoute } from 'next';

import { absoluteUrl, contentUpdated } from 'utils/seo';
import { projectPath } from 'utils/projectPaths';
import content from '../content/content.json';

export default function sitemap(): MetadataRoute.Sitemap {
  // Real content-change date (content.json global.contentUpdated), not the build time —
  // Google ignores lastmod once it detects inaccurate values.
  const lastModified = new Date(contentUpdated);

  const routes: Array<{
    path: string;
    priority: number;
    changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
    /** Pictures on the page worth finding in an image search, as paths in public/ */
    images?: string[];
  }> = [
    { path: '/', priority: 1, changeFrequency: 'weekly' },
    {
      path: '/about',
      priority: 0.9,
      changeFrequency: 'monthly',
      images: [content.about.image.url],
    },
    { path: '/experience', priority: 0.9, changeFrequency: 'monthly' },
    { path: '/projects', priority: 0.9, changeFrequency: 'monthly' },
    { path: '/skills', priority: 0.8, changeFrequency: 'monthly' },
    { path: '/contact', priority: 0.8, changeFrequency: 'yearly' },
    ...content.projects.items.map(({ slug, images }) => ({
      path: projectPath(slug),
      priority: 0.7,
      changeFrequency: 'yearly' as const,
      images: images.map(({ url }) => url),
    })),
  ];

  return routes.map(({ path, priority, changeFrequency, images }) => ({
    url: absoluteUrl(path),
    lastModified,
    changeFrequency,
    priority,
    ...(images?.length && { images: images.map(absoluteUrl) }),
  }));
}
