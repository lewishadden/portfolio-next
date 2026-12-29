/* ------------------------------------------------------------------
   One technology, however it is written: content.json lists "NodeJS"
   under skills and "Node.js" under a role, and a job advert may ask for
   "node". Only ever the same thing by another name, never something
   merely related to it.
   ------------------------------------------------------------------ */

/** The name to show, then the ways content.json and job adverts write it */
const otherNames: Record<string, string[]> = {
  React: ['React.js', 'ReactJS'],
  'Next.js': ['NextJS', 'Next JS'],
  'Node.js': ['NodeJS', 'Node JS', 'Node'],
  'Angular 8+': ['Angular', 'AngularJS'],
  ViteJS: ['Vite', 'Vite.js'],
  'Tailwind CSS': ['Tailwind', 'TailwindCSS'],
  HTML5: ['HTML', 'HTML 5'],
  SCSS: ['SCSS / CSS3', 'Sass'],
  CSS: ['CSS3', 'CSS 3'],
  'Material UI': ['MUI'],
  'REST API': ['REST APIs', 'RESTful', 'RESTful API', 'RESTful APIs'],
  AWS: ['Amazon Web Services'],
  Azure: ['Microsoft Azure'],
  'Azure Functions': ['Serverless Functions'],
  'Cosmos DB': ['CosmosDB', 'Azure CosmosDB', 'Azure Cosmos DB'],
  PostgreSQL: ['Postgres'],
  MongoDB: ['Mongo'],
  Jest: ['Jest + Enzyme'],
  Enzyme: ['Jest + Enzyme'],
  Cypress: ['Cypress IO', 'Cypress.io'],
  'React Testing Library': ['Testing Library', 'RTL'],
  'Cucumber / Gherkin': ['Cucumber', 'Gherkin'],
  'GitHub Actions': ['GitHub Workflows'],
  'CI/CD Pipelines': [
    'CI/CD',
    'CI / CD',
    'CICD',
    'DevOps Pipelines',
    'Continuous Integration',
    'Continuous Delivery',
    'Continuous Deployment',
  ],
  'Adobe Experience Manager': ['AEM'],
  'Micro-Frontends': [
    'Micro-Frontend',
    'Micro Frontends',
    'Micro Frontend',
    'Micro Front Ends',
    'Micro-Front-Ends',
    'Microfrontends',
  ],
  'Split Tunnel VPN': ['Split Tunnelling (VPN)'],
  'Cookie Control': ['Cookies'],
  Claude: ['Anthropic Claude', 'Anthropic'],
  JIRA: ['Jira'],
};

const normalise = (name: string) => name.toLowerCase().replace(/[^a-z0-9+#]/g, '');

const shownAs = new Map<string, string[]>();
for (const [name, others] of Object.entries(otherNames)) {
  for (const form of new Set([name, ...others].map(normalise))) {
    shownAs.set(form, [...(shownAs.get(form) ?? []), name]);
  }
}

/** The names a listing stands for: "Jest + Enzyme" is both */
export const techNames = (listed: string) => shownAs.get(normalise(listed)) ?? [listed];

/** Every way a technology is written, by the name it is shown as */
export const formsOf = (name: string) => [name, ...(otherNames[name] ?? [])];

/** Whether a list of technologies has this one in it */
export function mentions(listed: string[], name: string) {
  const wanted = techNames(name);
  return listed.some((item) =>
    techNames(item).some((known) => wanted.some((want) => normalise(known) === normalise(want)))
  );
}
