import { ogContentType, ogSize, renderPageCard } from './_og/OgImage';
import { personName } from '@/utils/seo';

export const alt = `${personName}, freelance React and Next.js developer in Peterborough, UK`;
export const size = ogSize;
export const contentType = ogContentType;

export default function OpenGraphImage() {
  return renderPageCard({
    station: 'home',
    label: 'Senior full stack engineer',
    title: [personName],
    text: ['Freelance React and Next.js developer', 'in Peterborough, UK. Remote, UK and EU.'],
  });
}
