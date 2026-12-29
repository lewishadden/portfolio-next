import { ogContentType, ogSize, renderPageCard } from '@/app/_og/OgImage';

export const alt = 'Lewis Hadden: a page made for your role';
export const size = ogSize;
export const contentType = ogContentType;

/** One card for every link: a card with a company's name on it could be seen by anyone */
export default function OpenGraphImage() {
  return renderPageCard({
    station: 'home',
    label: 'Senior full stack engineer',
    title: ['Made for', 'your role'],
    text: ['The work closest to the job,', 'and a two-minute tour of it.'],
  });
}
