import { Home } from 'components/Home/Home';
import { StatsStrip } from 'components/StatsStrip/StatsStrip';
import { Explore } from 'components/Explore/Explore';
import { JsonLd } from 'components/Seo/JsonLd';

import { getPageContent } from 'utils/serverUtils';
import {
  siteUrl,
  siteTitle,
  personName,
  personSchema,
  siteDescription,
  contentUpdated,
  websiteId,
} from 'utils/seo';

import { ResumeData } from '@/types';

// Google reads the profile from mainEntity itself, so it holds the whole Person, not a reference
const profilePageSchema = {
  '@type': 'ProfilePage',
  '@id': `${siteUrl}/#webpage`,
  url: siteUrl,
  name: `${siteTitle} | ${personName}`,
  description: siteDescription,
  inLanguage: 'en-GB',
  isPartOf: { '@id': websiteId },
  dateModified: new Date(contentUpdated).toISOString(),
  mainEntity: personSchema,
};

export default async function Page() {
  const pageData: ResumeData = await getPageContent();
  const { global, home } = pageData;

  return (
    <>
      <JsonLd graph={[profilePageSchema]} />
      <Home
        home={home}
        openToWork={global.openToWork}
        openToWorkText={global.openToWorkText}
        location={global.location}
      />
      <StatsStrip stats={home.stats} />
      <Explore label={home.exploreLabel} title={home.exploreTitle} items={home.explore} />
    </>
  );
}
