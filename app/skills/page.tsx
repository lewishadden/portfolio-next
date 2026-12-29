import { Skills } from 'components/Skills/Skills';
import { PageJsonLd } from 'components/Seo/PageJsonLd';

import { getPageContent } from 'utils/serverUtils';
import { pageMetadata } from 'utils/seo';
import { fillCounts } from 'utils/contentCounts';
import { allSkillEvidence, evidenceSpan } from 'utils/skillEvidence';

import { ResumeData } from '@/types';

import type { Metadata } from 'next';

const title = 'Skills: React, TypeScript, Node.js & Cloud';
const description = fillCounts(
  '{skillCount} technologies from nine years of production work: React, Next.js, TypeScript and Node.js, Azure and AWS, and the testing and DevOps tools around them.'
);

export const metadata: Metadata = pageMetadata({ path: '/skills', title, description });

export default async function SkillsPage() {
  const pageData: ResumeData = await getPageContent();
  const { label, categories } = pageData.skills;
  // Worked out here from the projects and roles, so the page never sees `level`
  const evidence = allSkillEvidence(pageData);

  return (
    <>
      <PageJsonLd path="/skills" name="Skills" description={description} />
      <Skills
        label={label}
        categories={categories}
        evidence={evidence}
        span={evidenceSpan(evidence)}
      />
    </>
  );
}
