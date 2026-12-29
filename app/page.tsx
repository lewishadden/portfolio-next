import { ArLaunch } from 'components/ArLaunch/ArLaunch';
import { Explore } from 'components/Explore/Explore';
import { Film } from 'components/Film/Film';
import { Home } from 'components/Home/Home';
import { Numbers } from 'components/Home/Numbers';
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
  const { global, home, projects } = pageData;
  const acts = home.film.map((act) => {
    const project = projects.items.find((item) => item.slug === act.slug);
    if (!project) throw new Error(`home.film names a project that does not exist: ${act.slug}`);
    return { ...act, title: project.title, url: project.url, image: project.images[0] };
  });

  return (
    <>
      <JsonLd graph={[profilePageSchema]} />
      <Home home={home} openToWork={global.openToWork} openToWorkText={global.openToWorkText} />
      <Film acts={acts} />
      <Numbers stats={home.stats} />
      <ArLaunch />
      <Explore label={home.exploreLabel} title={home.exploreTitle} items={home.explore} />
    </>
  );
}
