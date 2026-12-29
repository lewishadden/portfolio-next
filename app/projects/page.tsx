import { Projects } from 'components/Projects/Projects';
import { PageJsonLd } from 'components/Seo/PageJsonLd';

import { getPageContent } from 'utils/serverUtils';
import { absoluteUrl, pageMetadata } from 'utils/seo';
import { fillCounts } from 'utils/contentCounts';
import { projectPath } from 'utils/projectPaths';

import { ResumeData } from '@/types';

import type { Metadata } from 'next';

const title = 'Projects: React, Next.js and Azure Work';
const description = fillCounts(
  '{projectCount} projects up close, from an AI Chrome extension and websites for local businesses to payroll and insurance platforms. React, Next.js, TypeScript and Azure.'
);

export const metadata: Metadata = pageMetadata({ path: '/projects', title, description });

export default async function ProjectsPage() {
  const pageData: ResumeData = await getPageContent();
  const { projects } = pageData;

  const projectList = {
    '@type': 'ItemList',
    '@id': absoluteUrl('/projects/#list'),
    name: 'Projects by Lewis Hadden',
    numberOfItems: projects.items.length,
    itemListElement: projects.items.map(({ title, slug }, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: title.trim(),
      url: absoluteUrl(projectPath(slug)),
    })),
  };

  return (
    <>
      <PageJsonLd
        path="/projects"
        name="Projects"
        description={description}
        type="CollectionPage"
        mainEntity={projectList}
      />
      <Projects projects={projects} />
    </>
  );
}
