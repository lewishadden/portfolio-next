import { Contact } from 'components/Contact/Contact';
import { PageJsonLd } from 'components/Seo/PageJsonLd';

import { getPageContent } from 'utils/serverUtils';
import { pageMetadata } from 'utils/seo';

import { ResumeData } from '@/types';

import type { Metadata } from 'next';

const title = 'Contact: Hire a Freelance React Developer';
const description =
  'Hire Lewis Hadden, a senior full stack engineer in Peterborough, UK. Available for freelance and permanent work, remote across the UK and EU.';

export const metadata: Metadata = pageMetadata({ path: '/contact', title, description });

export default async function ContactPage() {
  const pageData: ResumeData = await getPageContent();
  const { contact } = pageData;

  return (
    <>
      <PageJsonLd path="/contact" name="Contact" description={description} type="ContactPage" />
      <Contact contact={contact} />
    </>
  );
}
