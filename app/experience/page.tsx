import { Experience } from 'components/Experience/Experience';
import { PageJsonLd } from 'components/Seo/PageJsonLd';

import { getPageContent } from 'utils/serverUtils';
import { pageMetadata } from 'utils/seo';

import { ResumeData } from '@/types';

import type { Metadata } from 'next';

const title = 'Experience: React, Next.js, AWS and Azure';
const description =
  'Nine years in software: from QA tester at IBM to leading teams at IBM, Sopra Steria and ERGO, then building features for ADP’s RUN payroll platform.';

export const metadata: Metadata = pageMetadata({ path: '/experience', title, description });

export default async function ExperiencePage() {
  const pageData: ResumeData = await getPageContent();
  const { experience, global } = pageData;

  return (
    <>
      <PageJsonLd path="/experience" name="Experience" description={description} />
      <Experience experience={experience} updated={global.contentUpdated} />
    </>
  );
}
